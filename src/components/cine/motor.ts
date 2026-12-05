/* Motor WebGL del recorrido: UN canvas, una malla de pantalla completa y un shader que dibuja la
   escena activa (imagen + profundidad) con "cover", avance de cámara, paralaje por profundidad
   muy sutil (con tope) y la disolvencia guiada por profundidad hacia la siguiente escena.
   Mantiene solo las texturas que se le piden (actual, anterior y siguiente) y sobrevive a la
   pérdida del contexto. Sin dependencias.
   Capas 3D (también dentro del shader, así nunca se desfasan de la imagen): por escena, un título
   grande en un plano a profundidad dT que se oculta donde la escena está más cerca que dT, y Mongli
   de plastilina a profundidad dS con sombra de contacto. Ambos se mueven con el mismo paralaje que
   la imagen y se disuelven con su escena.
   Efectos (todos se apagan con movimiento reducido): títulos que entran letra por letra (suben, se
   despliegan desde la línea base y pasan de borrosos a nítidos), cambio de enfoque guiado por
   profundidad con aberración cromática leve durante el paso de cámara, y un destello banana desde la
   fuente de luz de cada imagen. */

import type { Cam } from "./camara";
import { visTitulo, type Titulo } from "./capas";

export type Want = {
  key: string;
  img: string;
  dep: string;
  /** Rasteriza el título (canvas 2D) o devuelve null si aún no se puede (fuentes sin cargar). */
  title?: () => Titulo | null;
  /** PNG/WebP con alfa de Mongli para esta escena. */
  sprite?: string;
  /** Fuente de luz de la imagen (0–1) para el destello del paso de cámara. */
  luz?: [number, number];
};

/** Estado de las capas de una escena para un cuadro (objetos reutilizados: sin allocations). */
export type Over = {
  /** Título: homografía inversa (columna mayor), profundidad, opacidad, posición del brillo, sombra. */
  tH: Float32Array;
  tD: number;
  tA: number;
  sheen: number;
  tSh: number;
  /** Entrada letra por letra (0–1; 1 = todas en su lugar) y salida (0–1, solo para la borrosidad). */
  tE: number;
  tSal: number;
  /** Mongli: homografía inversa, profundidad, opacidad, sombra de contacto y su elipse, tinte. */
  sH: Float32Array;
  sD: number;
  sA: number;
  shS: number;
  shE: Float32Array;
  tint: Float32Array;
};
export const newOver = (): Over => ({
  tH: new Float32Array(9),
  tD: 0.6,
  tA: 0,
  sheen: -9,
  tSh: 0,
  tE: 1,
  tSal: 0,
  sH: new Float32Array(9),
  sD: 0.7,
  sA: 0,
  shS: 0,
  shE: new Float32Array(4),
  tint: new Float32Array([1, 1, 1]),
});

export type DrawArgs = {
  a: string;
  b: string | null;
  m: number;
  camA: Cam;
  camB: Cam;
  ptr: [number, number];
  oA?: Over | null;
  oB?: Over | null;
  /** Apertura del paso de cámara (0–1, = sin(π·m); 0 apaga enfoque, aberración y destello). */
  ap?: number;
};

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
  /** Tamaño real del mapa de profundidad (no se supone la mitad de la imagen). */
  dw: number;
  dh: number;
  luz: [number, number];
  titleFn?: () => Titulo | null;
  titleTex?: WebGLTexture | null;
  /** El título se volverá a rasterizar (cambió mucho el ancho): se sigue viendo el viejo mientras. */
  titleStale?: boolean;
  /** alto/ancho del título rasterizado */
  tAsp: number;
  /** Bordes de letras (mat3) y [n, línea base, alto de letra] del título rasterizado. */
  tLE: Float32Array;
  tLP: [number, number, number];
  spriteUrl?: string;
  sprState?: "loading" | "decoded" | "ready" | "error";
  spr?: Pix;
  sprTex?: WebGLTexture | null;
  /** Momento en que se subió cada capa: entra con un fundido corto (nunca aparece de golpe). */
  tAt: number;
  sAt: number;
};

const FUNDIDO_CAPA = 350;

/* Con WebGL2 los shaders se compilan como GLSL ES 3.00 (textureGrad y derivadas sin extensiones):
   el título se muestrea con las derivadas de su plano SIN el desplazamiento de cada letra, así el
   nivel de mipmap no salta en la costura entre dos letras (salía una línea vertical borrosa). */
const VS1 = `attribute vec2 p;varying vec2 vUv;
void main(){vUv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;
const VS = (gl2: boolean) => (gl2 ? "#version 300 es\n" + VS1.replace("attribute", "in").replace("varying", "out") : VS1);

const FS = (hi: boolean, gl2: boolean) => {
  const src = FS1(hi, gl2);
  if (!gl2) return src;
  return "#version 300 es\n" + src.replace("varying vec2 vUv;", "in vec2 vUv;\nout vec4 fragColor;").replace(/texture2D\(/g, "texture(").replace(/gl_FragColor/g, "fragColor");
};

const FS1 = (hi: boolean, gl2: boolean) => `precision ${hi ? "highp" : "mediump"} float;
${gl2 ? "#define TGRAD vec2 gx=dFdx(t0),gy=dFdy(t0);\n#define TIT(s,p,b) textureGrad(s,p,gx*exp2(b),gy*exp2(b))" : "#define TGRAD\n#define TIT(s,p,b) texture2D(s,p,b)"}
varying vec2 vUv;
uniform sampler2D uImgA,uDepA,uImgB,uDepB,uTitA,uTitB,uSprA,uSprB;
uniform vec2 uCovA,uCovB,uPanA,uPanB,uPtr,uTexA,uTexB,uLzA,uLzB;
uniform float uZoomA,uZoomB,uDollyA,uDollyB,uMix,uAsp,uZ0;
uniform mat3 uTHA,uTHB,uSHA,uSHB,uLEA,uLEB;
uniform vec4 uTLA,uTLB,uSLA,uSLB,uSEA,uSEB,uLPA,uLPB,uAux;
uniform vec3 uSTA,uSTB;
const float MAXOFF=0.02;
/* Ruido de gradiente entrelazado (IGN): rota las lecturas del desenfoque y trama la oclusión. */
float ign(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
float depthAt(sampler2D d,vec2 c,vec2 t){
  float s=texture2D(d,c,1.5).r*.4;
  s+=texture2D(d,c+vec2(t.x,0.),1.5).r*.15;
  s+=texture2D(d,c-vec2(t.x,0.),1.5).r*.15;
  s+=texture2D(d,c+vec2(0.,t.y),1.5).r*.15;
  s+=texture2D(d,c-vec2(0.,t.y),1.5).r*.15;
  return s;
}
vec2 lim(vec2 o){float L=length(o);return L>MAXOFF?o*(MAXOFF/L):o;}
/* Desplazamiento de paralaje para algo a profundidad d (el mismo que usa la imagen). */
vec2 par(vec2 c,vec2 pan,float dolly,float d){return lim(uPtr*(d-.45)-(c-.5-pan)*dolly*(d-.5));}
/* Coordenadas del plano "en reposo" (alto de pantalla = 1, centro = 0) de un punto de la imagen. */
vec2 plano(vec2 q,vec2 cov){return (q-.5)/cov*uZ0*vec2(uAsp,1.);}
float dentro(vec2 t){vec2 b=step(vec2(0.),t)*step(t,vec2(1.));return b.x*b.y;}
/* Índice de la letra bajo x (8 bordes interiores; los que no se usan valen 2). */
float letra(mat3 E,float x){
  return step(E[0][1],x)+step(E[0][2],x)+step(E[1][0],x)+step(E[1][1],x)+step(E[1][2],x)+step(E[2][0],x)+step(E[2][1],x)+step(E[2][2],x);
}
/* Color de la imagen. En el paso de cámara (uAux.z > 0): enfoque guiado por profundidad (centro + 3
   lecturas a 120°, rotadas con IGN) y aberración cromática leve hacia las orillas. */
vec3 foto(sampler2D img,vec2 uv,float d,float foc,vec2 cov,float zoom,float n){
  if(uAux.z<=0.)return texture2D(img,uv,-.5).rgb;
  float coc=clamp(abs(d-foc)*uAux.z*2.2,0.,1.);
  vec2 r=coc*.005*vec2(1./uAsp,1.)*cov/zoom;
  float b=-.5+2.5*coc;
  vec2 o=(vUv-.5)*.004*uAux.z*cov/zoom;
  vec3 c=vec3(texture2D(img,uv+o,b).r,texture2D(img,uv,b).g,texture2D(img,uv-o,b).b);
  float a=n*6.2831853;
  c+=texture2D(img,uv+vec2(cos(a),sin(a))*r,b).rgb;
  c+=texture2D(img,uv+vec2(cos(a+2.0943951),sin(a+2.0943951))*r,b).rgb;
  c+=texture2D(img,uv+vec2(cos(a+4.1887902),sin(a+4.1887902))*r,b).rgb;
  return c*.25;
}
vec3 scene(sampler2D img,sampler2D dep,sampler2D tit,sampler2D spr,vec2 cov,float zoom,vec2 pan,float dolly,vec2 tx,
  mat3 TH,vec4 TL,mat3 SH,vec4 SL,vec4 SE,vec3 ST,mat3 LE,vec4 LP,float blur,float foc,float n,out float d){
  vec2 c=(vUv-.5)*cov/zoom+.5+pan;
  d=depthAt(dep,c,tx);
  vec2 uv=clamp(c+par(c,pan,dolly,d),vec2(.001),vec2(.999));
  vec3 col=foto(img,uv,d,foc,cov,zoom,n);
  if(TL.y>0.||SL.y>0.){
    // profundidad de lo que se ve en este píxel (nítida: el borde de la oclusión cae en el borde del
    // objeto), tramada para que el borde no haga escalones de 8 bits
    float ds=texture2D(dep,uv).r+(n-.5)/255.;
    if(TL.y>0.){
      vec3 h=TH*vec3(plano(c+par(c,pan,dolly,TL.x),cov),1.);
      vec2 t0=h.xy/(abs(h.z)>1e-5?h.z:1e-5);
      TGRAD
      if(h.z>0.){
        vec2 t=t0;
        float vis=TL.y*(1.-smoothstep(TL.x-.04,TL.x+.04,ds));
        float lb=blur;
        if(LP.x<1.){
          // letra i: entra con retraso, sube, se despliega desde la línea base (como un giro en X)
          // y pasa de borrosa a nítida
          float ei=clamp((LP.x-letra(LE,t.x)*.4/max(1.,LP.y-1.))/.6,0.,1.);
          float q=1.-ei;
          float ee=1.-q*q*q;
          float ys=t.y-.3*LP.w*(1.-ee);
          t.y=LP.z+(ys-LP.z)/max(.08,cos(1.25*(1.-ee)));
          vis*=smoothstep(0.,.6,ei);
          lb+=3.*(1.-ee);
        }
        // halo oscuro muy suave, un poco por debajo de las letras: las despega del fondo
        vec2 ts=t-vec2(0.,.035);
        col*=1.-dentro(ts)*TIT(tit,ts,3.).a*TL.w*vis;
        vec4 tc=dentro(t)*TIT(tit,t,lb);
        // (sin pow: con base negativa es indefinido en GLSL ES y algunos GPU de Android dan NaN)
        float q2=(t.x+t.y*.3-TL.z)*5.;
        float br=exp(-q2*q2)*.4;
        col=col*(1.-tc.a*vis)+(tc.rgb+tc.a*br*vec3(1.,.84,.4))*vis;
      }
    }
    if(SL.y>0.){
      vec2 P=plano(c+par(c,pan,dolly,SL.x),cov);
      float vis=SL.y*(1.-smoothstep(SL.x-.04,SL.x+.04,ds));
      if(SL.z>0.){
        float e=length((P-SE.xy)/SE.zw);
        col*=1.-(1.-smoothstep(.15,1.,e))*SL.z*SL.y*(1.-smoothstep(SL.x,SL.x+.08,ds));
      }
      vec3 h=SH*vec3(P,1.);
      if(h.z>0.){
        vec2 t=h.xy/h.z;
        vec4 sc=dentro(t)*texture2D(spr,t);
        col=col*(1.-sc.a*vis)+sc.rgb*ST*vis;
      }
    }
  }
  return col;
}
void main(){
  float n=ign();
  float dA;
  vec3 col=scene(uImgA,uDepA,uTitA,uSprA,uCovA,uZoomA,uPanA,uDollyA,uTexA,uTHA,uTLA,uSHA,uSLA,uSEA,uSTA,uLEA,uLPA,uAux.x,mix(.45,.85,uMix),n,dA);
  if(uMix>0.){
    float dB;
    vec3 b=scene(uImgB,uDepB,uTitB,uSprB,uCovB,uZoomB,uPanB,uDollyB,uTexB,uTHB,uTLB,uSHB,uSLB,uSEB,uSTB,uLEB,uLPB,uAux.y,mix(.1,.45,uMix),n,dB);
    float d=mix(dA,dB,.3);
    const float soft=.24;
    float th=uMix*(1.+2.*soft)-soft;
    float k=smoothstep(d-soft,d+soft,th);
    col=mix(col,b,k);
  }
  if(uAux.z>0.){
    // destello banana desde la fuente de luz de cada imagen (aditivo tipo "screen")
    vec2 LA=(uLzA-.5-uPanA)*uZoomA/uCovA+.5;
    vec2 LB=(uLzB-.5-uPanB)*uZoomB/uCovB+.5;
    vec2 dq=(vUv-mix(LA,LB,uMix))*vec2(uAsp,1.);
    float g=.7*exp(-dot(dq,dq)/.09)+.5*exp(-dq.y*dq.y/.0009)*exp(-dq.x*dq.x/.6);
    col=1.-(1.-col)*(1.-.2*uAux.z*g*vec3(1.,.8,.38));
  }
  gl_FragColor=vec4(col,1.);
}`;

/* Decodifica fuera del hilo principal: fetch → blob → createImageBitmap (en Chrome no traba cuadros).
   Respaldo: <img> + decode() donde no exista createImageBitmap con opciones. */
async function decode(url: string, depth: boolean, alpha = false): Promise<Pix> {
  // Con alfa (Mongli) se premultiplica al decodificar: el filtrado lineal no deja halos oscuros.
  const opts: ImageBitmapOptions = depth
    ? { colorSpaceConversion: "none", premultiplyAlpha: "none" }
    : { premultiplyAlpha: alpha ? "premultiply" : "none" };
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
  /** Textura 1×1 transparente para las capas que no hay (nunca se muestrea una unidad vacía). */
  private empty: WebGLTexture | null = null;
  private none = newOver();
  private U: Record<string, WebGLUniformLocation | null> = {};
  /** Uniformes de las capas de cada lado (precalculados: sin crear textos en cada cuadro). */
  private L: Record<"A" | "B", Record<"uTH" | "uTL" | "uLE" | "uLP" | "uSH" | "uSL" | "uSE" | "uST", WebGLUniformLocation | null>> = { A: {} as never, B: {} as never };
  private entries = new Map<string, Entry>();
  private wanted: Want[] = [];
  private lost = false;
  private cleanup: (() => void)[] = [];
  /** Veces que se reasignó el tamaño del canvas (para pruebas). */
  reallocs = 0;
  /** Lado máximo de una textura en este GPU. */
  maxTex = 2048;
  /** Lo que recibió el shader en el último cuadro (para pruebas): escenas, mezcla y opacidad
      efectiva [títuloA, MongliA, títuloB, MongliB] (ya con su fundido de carga). */
  drawnA: string | null = null;
  drawnB: string | null = null;
  drawnM = 0;
  readonly efectivo = new Float32Array(4);
  /** El último cuadro llevaba alguna capa a medio fundido de carga. */
  private partial = false;

  constructor(
    private cv: HTMLCanvasElement,
    private opts: { preserve?: boolean; onLost?: () => void; onRestored?: () => void } = {},
    /** Zoom base de la cámara: el plano de las capas se define con la cámara en reposo. */
    private z0 = 1,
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
      for (const [k, en] of this.entries) {
        if (en.state !== "ready") continue;
        en.dead = true;
        close(en.spr);
        en.spr = undefined;
        en.tex = en.depTex = en.titleTex = en.sprTex = null;
        this.entries.delete(k);
      }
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
    const vs = sh(gl.VERTEX_SHADER, VS(this.gl2));
    const fs = sh(gl.FRAGMENT_SHADER, FS(!!hp && hp.precision > 0, this.gl2));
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
    const names = ["uImgA", "uDepA", "uImgB", "uDepB", "uTitA", "uTitB", "uSprA", "uSprB", "uCovA", "uCovB", "uPanA", "uPanB", "uPtr", "uTexA", "uTexB", "uZoomA", "uZoomB", "uDollyA", "uDollyB", "uMix", "uAsp", "uZ0", "uAux"];
    for (const x of ["A", "B"]) for (const n of ["uTH", "uTL", "uSH", "uSL", "uSE", "uST", "uLE", "uLP", "uLz"]) names.push(n + x);
    this.U = {};
    for (const n of names) this.U[n] = gl.getUniformLocation(pr, n);
    const capa = (x: string) => ({ uTH: this.U["uTH" + x], uTL: this.U["uTL" + x], uLE: this.U["uLE" + x], uLP: this.U["uLP" + x], uSH: this.U["uSH" + x], uSL: this.U["uSL" + x], uSE: this.U["uSE" + x], uST: this.U["uST" + x] });
    this.L = { A: capa("A"), B: capa("B") };
    ["uImgA", "uDepA", "uImgB", "uDepB", "uTitA", "uTitB", "uSprA", "uSprB"].forEach((n, i) => gl.uniform1i(this.U[n], i));
    this.empty = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.empty);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this.maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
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
      const en: Entry = { state: "loading", w: 1, h: 1, dw: 1, dh: 1, luz: w.luz ?? [0.5, 0.3], tAsp: 0.3, tLE: new Float32Array(9).fill(2), tLP: [1, 0.5, 0.5], titleFn: w.title, spriteUrl: w.sprite, tAt: 0, sAt: 0 };
      this.entries.set(w.key, en);
      if (w.sprite) {
        en.sprState = "loading";
        decode(w.sprite, false, true)
          .then((p) => {
            if (en.dead) return close(p);
            en.spr = p;
            en.sprState = "decoded";
          })
          .catch(() => {
            // sin Mongli no pasa nada: la escena sigue
            en.sprState = "error";
          });
      }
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
          en.dw = Math.max(1, dep.width);
          en.dh = Math.max(1, dep.height);
          en.state = "decoded";
        })
        .catch(() => {
          en.state = "error";
          // se reintenta la próxima vez que se pida: la entrada muere (y con ella su Mongli, si llega
          // después o ya había llegado), así ningún ImageBitmap queda sin cerrar
          en.dead = true;
          close(en.spr);
          en.spr = undefined;
          if (this.entries.get(w.key) === en) this.entries.delete(w.key);
        });
    }
  }

  private free(en: Entry) {
    close(en.img);
    close(en.dep);
    close(en.spr);
    en.img = en.dep = en.spr = undefined;
    if (this.gl && !this.lost) {
      for (const t of [en.tex, en.depTex, en.titleTex, en.sprTex]) if (t) this.gl.deleteTexture(t);
    }
    en.tex = en.depTex = en.titleTex = en.sprTex = null;
  }

  private upload(pix: TexImageSource, depth: boolean, premul = false) {
    const gl = this.gl!;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // (para ImageBitmap se ignora: ya viene premultiplicado desde createImageBitmap)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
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

  /** Sube a la GPU como mucho UNA cosa por llamada (escena, Mongli o título) para no trabar un cuadro. */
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
    for (const en of this.entries.values()) {
      if (en.state !== "ready") continue;
      if (en.sprState === "decoded" && en.spr) {
        // un <img> de respaldo sí respeta UNPACK_PREMULTIPLY_ALPHA_WEBGL
        en.sprTex = this.upload(en.spr, false, !("close" in en.spr));
        close(en.spr);
        en.spr = undefined;
        en.sprState = "ready";
        en.sAt = performance.now();
        return true;
      }
      if (en.titleFn && (!en.titleTex || en.titleStale)) {
        const t = en.titleFn();
        if (!t) continue;
        en.tAsp = t.cv.height / Math.max(1, t.cv.width);
        en.tLE.set(t.bordes);
        en.tLP = [t.n, t.base, t.alto];
        const old = en.titleTex;
        en.titleTex = this.upload(t.cv, false, true);
        if (old) this.gl!.deleteTexture(old);
        // un título re-rasterizado (más nítido) reemplaza al viejo sin volver a fundirse
        if (!en.titleStale) en.tAt = performance.now();
        en.titleStale = false;
        return true;
      }
    }
    return false;
  }

  /** Vuelve a rasterizar los títulos (el ancho del canvas cambió mucho): el viejo se ve mientras. */
  invalidarTitulos() {
    for (const en of this.entries.values()) if (en.titleTex) en.titleStale = true;
  }

  /** El título de la escena ya está en la GPU (sin crear objetos: se llama en cada cuadro). */
  titleReady(key: string | null) {
    return !!key && !!this.entries.get(key)?.titleTex;
  }

  spriteReady(key: string | null) {
    return !!key && !!this.entries.get(key)?.sprTex;
  }

  ready(key: string | null) {
    return !!key && this.entries.get(key)?.state === "ready";
  }

  /** Falta algo por llegar o por subir (escena o Mongli): el bucle no debe dormirse todavía. */
  pending() {
    for (const en of this.entries.values()) {
      if (en.state === "loading" || en.state === "decoded") return true;
      if (en.sprState === "loading" || en.sprState === "decoded") return true;
      if (en.titleStale) return true;
    }
    return false;
  }

  draw(d: DrawArgs): boolean {
    if (!this.ok) return false;
    const gl = this.gl!;
    const A = this.entries.get(d.a);
    if (!A || A.state !== "ready") return false;
    this.drawnA = d.a;
    this.drawnB = null;
    this.drawnM = 0;
    this.partial = false;
    const B = d.b && d.m > 0 ? this.entries.get(d.b) : undefined;
    const useB = !!B && B.state === "ready";
    const W = this.cv.width;
    const H = this.cv.height;
    const cov = (e: Entry): [number, number] => {
      const ca = W / H;
      const ia = e.w / e.h;
      return ca > ia ? [1, ia / ca] : [ca / ia, 1];
    };
    const tx = (e: Entry): [number, number] => [2.4 / e.dw, 2.4 / e.dh];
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
    const oA = d.oA ?? this.none;
    const oB = (useB && d.oB) || this.none;
    bind(4, A.titleTex ?? this.empty);
    bind(5, (useB && Bx.titleTex) || this.empty);
    bind(6, A.sprTex ?? this.empty);
    bind(7, (useB && Bx.sprTex) || this.empty);
    this.lay("A", oA, A, true, 0);
    this.lay("B", oB, Bx, useB, 2);
    const ap = useB ? (d.ap ?? 0) : 0;
    gl.uniform4f(U.uAux, this.gl2 ? 2 * oA.tSal : 0, this.gl2 && useB ? 2 * oB.tSal : 0, ap, 0);
    gl.uniform2fv(U.uLzA, A.luz);
    gl.uniform2fv(U.uLzB, Bx.luz);
    gl.uniform1f(U.uAsp, W / H);
    gl.uniform1f(U.uZ0, this.z0);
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
    if (useB) {
      this.drawnB = d.b;
      this.drawnM = d.m;
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** Uniformes de las capas (título y Mongli) de una escena (x = "A" o "B"). */
  private lay(x: "A" | "B", o: Over, en: Entry, on: boolean, slot: number) {
    const gl = this.gl!;
    const U = this.L[x];
    const now = performance.now();
    const kt = Math.min(1, (now - en.tAt) / FUNDIDO_CAPA);
    const ks = Math.min(1, (now - en.sAt) / FUNDIDO_CAPA);
    const tA = on && en.titleTex ? o.tA * kt : 0;
    const sA = on && en.sprTex ? o.sA * ks : 0;
    // lo que de verdad se ve del título: su opacidad por la de la primera letra
    this.efectivo[slot] = tA * visTitulo(o.tE);
    this.efectivo[slot + 1] = sA;
    if (on && ((en.titleTex && kt < 1) || (en.sprTex && ks < 1))) this.partial = true;
    gl.uniformMatrix3fv(U.uTH, false, o.tH);
    // El halo usa un mipmap borroso (sesgo 3): en WebGL1 no hay mipmaps de texturas NPOT y saldría
    // como una copia nítida de las letras (letras dobles). Ahí se omite.
    gl.uniform4f(U.uTL, o.tD, tA, o.sheen, this.gl2 ? o.tSh : 0);
    gl.uniformMatrix3fv(U.uLE, false, en.tLE);
    gl.uniform4f(U.uLP, o.tE, en.tLP[0], en.tLP[1], en.tLP[2]);
    gl.uniformMatrix3fv(U.uSH, false, o.sH);
    gl.uniform4f(U.uSL, o.sD, sA, o.shS * ks, 0);
    gl.uniform4fv(U.uSE, o.shE);
    gl.uniform3fv(U.uST, o.tint);
  }

  /** Alguna capa recién subida sigue entrando (hay que seguir dibujando): por tiempo, o porque el
      último cuadro dibujado todavía la llevaba a medias (así el bucle nunca duerme con una capa
      a opacidad parcial, aunque los cuadros lleguen espaciados). */
  settling() {
    if (this.partial) return true;
    const now = performance.now();
    for (const en of this.entries.values()) {
      if (now - en.tAt < FUNDIDO_CAPA || now - en.sAt < FUNDIDO_CAPA) return true;
    }
    return false;
  }

  /** Alto/ancho del título rasterizado de la escena (0.3 si aún no está). */
  tAsp(key: string) {
    const en = this.entries.get(key);
    return en?.titleTex ? en.tAsp : 0.3;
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
    if (this.gl && !this.lost && this.empty) this.gl.deleteTexture(this.empty);
    this.empty = null;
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
