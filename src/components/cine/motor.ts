/* Motor WebGL del recorrido: UN canvas, una malla de pantalla completa y un shader que dibuja la
   escena activa (imagen + profundidad) con "cover", avance de cámara, paralaje por profundidad
   muy sutil (con tope) y la disolvencia guiada por profundidad hacia la siguiente escena.
   Mantiene solo las texturas que se le piden (actual, anterior y siguiente) y sobrevive a la
   pérdida del contexto. Sin dependencias. */

import type { Cam } from "./camara";

export type Want = { key: string; img: string; dep: string };
export type DrawArgs = { a: string; b: string | null; m: number; camA: Cam; camB: Cam; ptr: [number, number] };

type Pix = ImageBitmap | HTMLImageElement;
type Entry = {
  state: "loading" | "decoded" | "ready" | "error";
  dead?: boolean;
  img?: Pix;
  dep?: Pix;
  tex?: WebGLTexture | null;
  depTex?: WebGLTexture | null;
  w: number;
  h: number;
};

const VS = `attribute vec2 p;varying vec2 vUv;
void main(){vUv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;

const FS = (hi: boolean) => `precision ${hi ? "highp" : "mediump"} float;
varying vec2 vUv;
uniform sampler2D uImgA,uDepA,uImgB,uDepB;
uniform vec2 uCovA,uCovB,uPanA,uPanB,uPtr,uTexA,uTexB;
uniform float uZoomA,uZoomB,uDollyA,uDollyB,uMix;
const float MAXOFF=0.02;
float depthAt(sampler2D d,vec2 c,vec2 t){
  float s=texture2D(d,c,1.5).r*.4;
  s+=texture2D(d,c+vec2(t.x,0.),1.5).r*.15;
  s+=texture2D(d,c-vec2(t.x,0.),1.5).r*.15;
  s+=texture2D(d,c+vec2(0.,t.y),1.5).r*.15;
  s+=texture2D(d,c-vec2(0.,t.y),1.5).r*.15;
  return s;
}
vec3 scene(sampler2D img,sampler2D dep,vec2 cov,float zoom,vec2 pan,float dolly,vec2 tx,out float d){
  vec2 c=(vUv-.5)*cov/zoom+.5+pan;
  d=depthAt(dep,c,tx);
  vec2 off=uPtr*(d-.45)-(c-.5-pan)*dolly*(d-.5);
  float L=length(off);
  if(L>MAXOFF)off*=MAXOFF/L;
  return texture2D(img,clamp(c+off,vec2(.001),vec2(.999))).rgb;
}
void main(){
  float dA;
  vec3 a=scene(uImgA,uDepA,uCovA,uZoomA,uPanA,uDollyA,uTexA,dA);
  if(uMix<=0.){gl_FragColor=vec4(a,1.);return;}
  float dB;
  vec3 b=scene(uImgB,uDepB,uCovB,uZoomB,uPanB,uDollyB,uTexB,dB);
  float d=mix(dA,dB,.3);
  const float soft=.24;
  float th=uMix*(1.+2.*soft)-soft;
  float k=smoothstep(d-soft,d+soft,th);
  gl_FragColor=vec4(mix(a,b,k),1.);
}`;

/* Decodifica fuera del hilo principal: fetch → blob → createImageBitmap (en Chrome no traba cuadros).
   Respaldo: <img> + decode() donde no exista createImageBitmap con opciones. */
async function decode(url: string, depth: boolean): Promise<Pix> {
  const opts: ImageBitmapOptions = depth ? { colorSpaceConversion: "none", premultiplyAlpha: "none" } : { premultiplyAlpha: "none" };
  if (typeof createImageBitmap === "function") {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      return await createImageBitmap(await res.blob(), opts);
    } catch {
      /* seguimos con <img> */
    }
  }
  const im = new Image();
  im.decoding = "async";
  im.src = url;
  await im.decode();
  return im;
}

const close = (p?: Pix) => {
  if (p && "close" in p) p.close();
};

export class Motor {
  private gl: WebGLRenderingContext | null = null;
  private gl2 = false;
  private prog: WebGLProgram | null = null;
  private buf: WebGLBuffer | null = null;
  private U: Record<string, WebGLUniformLocation | null> = {};
  private entries = new Map<string, Entry>();
  private wanted: Want[] = [];
  private lost = false;
  private cleanup: (() => void)[] = [];
  /** Veces que se reasignó el tamaño del canvas (para pruebas). */
  reallocs = 0;

  constructor(
    private cv: HTMLCanvasElement,
    private opts: { preserve?: boolean; onLost?: () => void; onRestored?: () => void } = {},
  ) {
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: !!opts.preserve,
      powerPreference: "default",
    };
    const g2 = cv.getContext("webgl2", attrs) as WebGL2RenderingContext | null;
    this.gl = g2 ?? (cv.getContext("webgl", attrs) as WebGLRenderingContext | null);
    this.gl2 = !!g2;
    // Con <Activity> de Next el mismo canvas se reutiliza al volver a la ruta: su contexto puede
    // venir perdido. Entonces esperamos "webglcontextrestored" en vez de rendirnos.
    if (this.gl?.isContextLost()) this.lost = true;
    else if (this.gl && !this.init()) this.gl = null;

    const onLost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
      // Las texturas ya no existen: se vuelven a pedir al restaurarse.
      for (const [k, en] of this.entries) if (en.state === "ready") this.entries.delete(k);
      this.opts.onLost?.();
    };
    const onRestored = () => {
      this.lost = false;
      if (this.gl && this.init()) {
        this.want(this.wanted);
        this.opts.onRestored?.();
      }
    };
    cv.addEventListener("webglcontextlost", onLost);
    cv.addEventListener("webglcontextrestored", onRestored);
    this.cleanup.push(() => {
      cv.removeEventListener("webglcontextlost", onLost);
      cv.removeEventListener("webglcontextrestored", onRestored);
    });
  }

  get ok() {
    return !!this.gl && !!this.prog && !this.lost;
  }

  /** Hay contexto pero está perdido: puede volver con "webglcontextrestored". */
  get waiting() {
    return !!this.gl && this.lost;
  }

  private init(): boolean {
    const gl = this.gl!;
    const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const fs = sh(gl.FRAGMENT_SHADER, FS(!!hp && hp.precision > 0));
    const pr = gl.createProgram();
    if (!vs || !fs || !pr) return false;
    gl.attachShader(pr, vs);
    gl.attachShader(pr, fs);
    gl.linkProgram(pr);
    // Los shaders ya quedaron enlazados en el programa: se liberan aquí.
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) {
      gl.deleteProgram(pr);
      return false;
    }
    gl.useProgram(pr);
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const lp = gl.getAttribLocation(pr, "p");
    gl.enableVertexAttribArray(lp);
    gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
    this.U = {};
    for (const n of ["uImgA", "uDepA", "uImgB", "uDepB", "uCovA", "uCovB", "uPanA", "uPanB", "uPtr", "uTexA", "uTexB", "uZoomA", "uZoomB", "uDollyA", "uDollyB", "uMix"]) {
      this.U[n] = gl.getUniformLocation(pr, n);
    }
    gl.uniform1i(this.U.uImgA, 0);
    gl.uniform1i(this.U.uDepA, 1);
    gl.uniform1i(this.U.uImgB, 2);
    gl.uniform1i(this.U.uDepB, 3);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.prog = pr;
    return true;
  }

  /** Tamaño del búfer en píxeles reales. Devuelve true si se reasignó (y hay que dibujar ya). */
  resize(w: number, h: number) {
    if (this.cv.width === w && this.cv.height === h) return false;
    this.cv.width = w;
    this.cv.height = h;
    this.reallocs++;
    this.gl?.viewport(0, 0, w, h);
    return true;
  }

  /** Pide estas escenas (en orden de prioridad) y libera todas las demás. */
  want(list: Want[]) {
    this.wanted = list;
    const keep = new Set(list.map((w) => w.key));
    for (const [k, en] of this.entries) {
      if (keep.has(k)) continue;
      en.dead = true;
      this.free(en);
      this.entries.delete(k);
    }
    for (const w of list) {
      if (this.entries.has(w.key)) continue;
      const en: Entry = { state: "loading", w: 1, h: 1 };
      this.entries.set(w.key, en);
      Promise.all([decode(w.img, false), decode(w.dep, true)])
        .then(([img, dep]) => {
          if (en.dead) {
            close(img);
            close(dep);
            return;
          }
          en.img = img;
          en.dep = dep;
          en.w = img.width;
          en.h = img.height;
          en.state = "decoded";
        })
        .catch(() => {
          en.state = "error";
          // se reintenta la próxima vez que se pida
          if (this.entries.get(w.key) === en) this.entries.delete(w.key);
        });
    }
  }

  private free(en: Entry) {
    close(en.img);
    close(en.dep);
    en.img = en.dep = undefined;
    if (this.gl && !this.lost) {
      if (en.tex) this.gl.deleteTexture(en.tex);
      if (en.depTex) this.gl.deleteTexture(en.depTex);
    }
    en.tex = en.depTex = null;
  }

  private upload(pix: Pix, depth: boolean) {
    const gl = this.gl!;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, depth ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pix);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.gl2) {
      // WebGL2 permite mipmaps en texturas que no son potencia de 2: sin parpadeo al reducir.
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    return t;
  }

  /** Sube a la GPU como mucho UNA escena decodificada por llamada (para no trabar un cuadro). */
  pump(): boolean {
    if (!this.ok) return false;
    for (const en of this.entries.values()) {
      if (en.state !== "decoded" || !en.img || !en.dep) continue;
      en.tex = this.upload(en.img, false);
      en.depTex = this.upload(en.dep, true);
      close(en.img);
      close(en.dep);
      en.img = en.dep = undefined;
      en.state = "ready";
      return true;
    }
    return false;
  }

  ready(key: string | null) {
    return !!key && this.entries.get(key)?.state === "ready";
  }

  pending() {
    for (const en of this.entries.values()) if (en.state === "loading" || en.state === "decoded") return true;
    return false;
  }

  draw(d: DrawArgs): boolean {
    if (!this.ok) return false;
    const gl = this.gl!;
    const A = this.entries.get(d.a);
    if (!A || A.state !== "ready") return false;
    const B = d.b && d.m > 0 ? this.entries.get(d.b) : undefined;
    const useB = !!B && B.state === "ready";
    const W = this.cv.width;
    const H = this.cv.height;
    const cov = (e: Entry): [number, number] => {
      const ca = W / H;
      const ia = e.w / e.h;
      return ca > ia ? [1, ia / ca] : [ca / ia, 1];
    };
    const tx = (e: Entry): [number, number] => [2.4 / (e.w / 2), 2.4 / (e.h / 2)];
    const bind = (unit: number, t: WebGLTexture | null | undefined) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t ?? null);
    };
    const U = this.U;
    bind(0, A.tex);
    bind(1, A.depTex);
    const Bx = useB ? B! : A;
    bind(2, Bx.tex);
    bind(3, Bx.depTex);
    gl.uniform2fv(U.uCovA, cov(A));
    gl.uniform2fv(U.uCovB, cov(Bx));
    gl.uniform2fv(U.uTexA, tx(A));
    gl.uniform2fv(U.uTexB, tx(Bx));
    gl.uniform1f(U.uZoomA, d.camA.zoom);
    gl.uniform1f(U.uZoomB, d.camB.zoom);
    gl.uniform2fv(U.uPanA, d.camA.pan);
    gl.uniform2fv(U.uPanB, d.camB.pan);
    gl.uniform1f(U.uDollyA, d.camA.dolly);
    gl.uniform1f(U.uDollyB, d.camB.dolly);
    gl.uniform2fv(U.uPtr, d.ptr);
    gl.uniform1f(U.uMix, useB ? d.m : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** Luminancia (0–255) de 5 puntos del búfer: centro y cuatro cuartos. Solo para pruebas. */
  sample(): number[] {
    if (!this.ok) return [];
    const gl = this.gl!;
    const W = this.cv.width;
    const H = this.cv.height;
    const px = new Uint8Array(4);
    const pts: [number, number][] = [
      [0.5, 0.5],
      [0.25, 0.25],
      [0.75, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
    ];
    return pts.map(([x, y]) => {
      gl.readPixels(Math.floor(x * W), Math.floor(y * H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return Math.round(0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]);
    });
  }

  dispose() {
    for (const en of this.entries.values()) {
      en.dead = true;
      this.free(en);
    }
    this.entries.clear();
    // El canvas (y su contexto) sobrevive al ocultar la ruta con <Activity>: sin esto cada visita
    // dejaba un programa y un búfer huérfanos en la GPU.
    if (this.gl && !this.lost) {
      if (this.prog) this.gl.deleteProgram(this.prog);
      if (this.buf) this.gl.deleteBuffer(this.buf);
    }
    this.prog = null;
    this.buf = null;
    this.cleanup.forEach((f) => f());
  }
}
