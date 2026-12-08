/* Motor WebGL del recorrido: UN canvas, una malla de pantalla completa y un shader.
   Imagen (v3 «selva continua»): una CADENA de cuadros encajados (escenas.ts). En la posición t, el
   cuadro floor(t) llena la pantalla ampliado Z^(t mod 1) y, dentro de su centro, se dibuja el
   siguiente (Z veces más chico) con un borde fundido: la cámara se mete en la selva sin cortes. Solo
   en un salto largo (menú, tecla Fin) se disuelven dos posiciones de la cadena, guiado por profundidad.
   Paralaje del puntero y empuje por velocidad: el MISMO desplazamiento en pantalla para los dos
   cuadros (calculado con su profundidad combinada), así nunca se ven dobles.
   Mantiene solo las texturas que se le piden y sobrevive a la pérdida del contexto. Sin dependencias.
   Capas 3D (también dentro del shader): por escena, un título grande en un plano a profundidad dT
   que se oculta donde la selva está más cerca que dT, y Mongli de plastilina a profundidad dS con
   sombra de contacto. Se colocan con la cámara de su escena (camA/camB) y se ocultan con la
   profundidad de lo que se ve.
   Efectos (todos se apagan con movimiento reducido): títulos que entran letra por letra (suben, se
   despliegan desde la línea base y pasan de borrosos a nítidos), cambio de enfoque guiado por
   profundidad con aberración cromática leve en el paso entre escenas, y un destello banana desde el
   fondo del camino (el centro de la cadena). */

import { nivelesCadena, type Cam } from "./camara";
import { visTitulo, type Titulo } from "./capas";

export type Want = {
  key: string;
  /** Cuadro de la cadena (imagen + profundidad). Las capas de una escena (título, Mongli) no llevan. */
  img?: string;
  dep?: string;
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
  /** 1 = siempre al frente (sin oclusión por profundidad). */
  sF: number;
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
  sF: 0,
  sA: 0,
  shS: 0,
  shE: new Float32Array(4),
  tint: new Float32Array([1, 1, 1]),
});

export type DrawArgs = {
  /** Capas (título y Mongli) de la escena a y, si m > 0, de la b. */
  a: string;
  b: string | null;
  m: number;
  /** Posición en la cadena de lo que se ve. En un salto, tb es el destino y m la disolvencia de ta a tb. */
  ta: number;
  tb?: number | null;
  /** Empuje por velocidad (cuadros de cadena por cuadro de animación, suavizado): lo cercano se abre. */
  vel?: number;
  camA: Cam;
  camB: Cam;
  ptr: [number, number];
  oA?: Over | null;
  oB?: Over | null;
  /** Apertura del paso de cámara (0–1, = sin(π·m); 0 apaga enfoque, aberración y destello). */
  ap?: number;
};

/** Cuadros de la cadena: cuántos hay, factor de zoom entre uno y el siguiente y su clave en el motor. */
export type Cadena = {
  n: number;
  z: number;
  /** Claves del cuadro i: la de la banda actual y la de la otra (respaldo al girar la pantalla). */
  claves: (i: number) => readonly [string, string];
  /** Niveles (s, o) con que se guardó cada cuadro respecto al centro del anterior (tono.ts). */
  tono: readonly (readonly [number, number])[];
};

type Pix = ImageBitmap | HTMLImageElement;
/** Lo que se decodifica por escena: imagen, profundidad y Mongli. */
type Job = "img" | "dep" | "spr";
/** no = no hace falta; espera = en cola; curso = bajando/decodificando; listo = decodificado o subido. */
type St = "no" | "espera" | "curso" | "listo" | "error";
export type TipoTex = "img" | "prof" | "titulo" | "mongli";
export type TexInfo = { key: string; tipo: TipoTex; w: number; h: number; formato: "RGBA8" | "R8"; mips: boolean; bytes: number };
export type Subida = { key: string; tipo: TipoTex; ms: number };

type Entry = {
  key: string;
  state: "loading" | "decoded" | "ready" | "error";
  dead?: boolean;
  /** Aborta las descargas de la escena si sale de la lista antes de llegar. */
  ac: AbortController;
  url: Record<Job, string | undefined>;
  st: Record<Job, St>;
  img?: Pix;
  dep?: Pix;
  tex?: WebGLTexture | null;
  depTex?: WebGLTexture | null;
  w: number;
  h: number;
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
  /** Cuándo quedó lista la imagen (un cuadro que llega tarde entra fundido, nunca de golpe). */
  listoAt?: number;
  sAt: number;
  /** Cuánto pedía verse el título (sin el fundido de carga) y en qué dibujo (`nDibujo`): si al
      subirlo no se estaba pidiendo en el último dibujo, no hace falta el fundido. */
  tPide: number;
  tPideN: number;
};

const FUNDIDO_CAPA = 350;
const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Capas de una escena que aún no se piden: ninguna textura (solo para fijar los uniformes). */
const SIN_CAPAS = { tAt: 0, sAt: 0, tLE: new Float32Array(9).fill(2), tLP: [1, 0.5, 0.5] } as unknown as Entry;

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
/* Cadena: uCad = (zoom del cuadro A, zoom del B o factor de encaje Z, 1 = encajado / 0 = salto,
   presencia del B). uCov/uCovB = "cover" de cada cuadro (en un salto pueden ser de bandas distintas); uBor = ancho del borde fundido del encajado. */
uniform vec4 uCad;
uniform vec2 uCov,uCovB,uTexA,uTexB,uPtr;
/* Niveles de cada cuadro en la exposición de la cámara (escala, desplazamiento): la "exposición" pasa
   de un cuadro al siguiente poco a poco y el encajado no deja costura. */
uniform vec2 uGrA,uGrB;
uniform float uBor,uVel;
/* Cámaras de las capas de cada escena (título y Mongli) y su mezcla. */
uniform vec2 uPanA,uPanB;
uniform float uZoomA,uZoomB,uDollyA,uDollyB,uMix,uAsp,uZ0;
uniform mat3 uTHA,uTHB,uSHA,uSHB,uLEA,uLEB;
uniform vec4 uTLA,uTLB,uSLA,uSLB,uSEA,uSEB,uLPA,uLPB,uAux;
uniform vec3 uSTA,uSTB;
/* Grano de película (antes un SVG feTurbulence a pantalla completa con mix-blend-overlay): uGr = fuerza,
   frecuencia (por px CSS) y desplazamiento de la semilla; uGr2 = 1/DPR del canvas, sesgo del ruido
   (el SVG aclaraba un poco) y refuerzo en zonas claras (el SVG iba encima de la sombra y la viñeta). */
uniform vec4 uGr;
uniform vec3 uGr2;
const float MAXOFF=0.02;
/* Ruido de valor cromático (3 canales independientes, 2 octavas): hash33 sin seno. */
vec3 h3(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
vec3 vn3(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h3(i),h3(i+vec2(1.,0.)),f.x),mix(h3(i+vec2(0.,1.)),h3(i+vec2(1.,1.)),f.x),f.y);}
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
/* Desplazamiento de paralaje de las capas para algo a profundidad d (coordenadas de su cámara). */
vec2 par(vec2 c,vec2 pan,float dolly,float d){return lim(uPtr*(d-.45)-(c-.5-pan)*dolly*(d-.5));}
/* Coordenadas del plano "en reposo" (alto de pantalla = 1, centro = 0) de un punto de la imagen. */
vec2 plano(vec2 q,vec2 cov){return (q-.5)/cov*uZ0*vec2(uAsp,1.);}
float dentro(vec2 t){vec2 b=step(vec2(0.),t)*step(t,vec2(1.));return b.x*b.y;}
/* Cuadro encajado: 1 adentro, 0 afuera, con un borde fundido de ancho b (coordenadas de textura). */
float nido(vec2 c,float b){
  if(b<=0.)return dentro(c);
  vec2 e=smoothstep(vec2(0.),vec2(b),c)*smoothstep(vec2(0.),vec2(b),1.-c);
  return e.x*e.y;
}
/* Índice de la letra bajo x (8 bordes interiores; los que no se usan valen 2). */
float letra(mat3 E,float x){
  return step(E[0][1],x)+step(E[0][2],x)+step(E[1][0],x)+step(E[1][1],x)+step(E[1][2],x)+step(E[2][0],x)+step(E[2][1],x)+step(E[2][2],x);
}
/* Color de un cuadro. En el paso de cámara (uAux.z > 0): enfoque guiado por profundidad (centro + 3
   lecturas a 120°, rotadas con IGN) y aberración cromática leve hacia las orillas. */
vec3 foto(sampler2D img,vec2 uv,float d,float foc,float zoom,float n){
  if(uAux.z<=0.)return texture2D(img,uv,-.5).rgb;
  float coc=clamp(abs(d-foc)*uAux.z*2.2,0.,1.);
  vec2 r=coc*.005*vec2(1./uAsp,1.)*uCov/zoom;
  float b=-.5+2.5*coc;
  vec2 o=(vUv-.5)*.004*uAux.z*uCov/zoom;
  vec3 c=vec3(texture2D(img,uv+o,b).r,texture2D(img,uv,b).g,texture2D(img,uv-o,b).b);
  float a=n*6.2831853;
  c+=texture2D(img,uv+vec2(cos(a),sin(a))*r,b).rgb;
  c+=texture2D(img,uv+vec2(cos(a+2.0943951),sin(a+2.0943951))*r,b).rgb;
  c+=texture2D(img,uv+vec2(cos(a+4.1887902),sin(a+4.1887902))*r,b).rgb;
  return c*.25;
}
/* Título y Mongli de una escena sobre el color ya hecho. ds = profundidad nítida de lo que se ve. */
vec3 capas(vec3 col,sampler2D tit,sampler2D spr,float zoom,vec2 pan,float dolly,
  mat3 TH,vec4 TL,mat3 SH,vec4 SL,vec4 SE,vec3 ST,mat3 LE,vec4 LP,float blur,float ds){
  vec2 c=(vUv-.5)*uCov/zoom+.5+pan;
  if(TL.y>0.){
    vec3 h=TH*vec3(plano(c+par(c,pan,dolly,TL.x),uCov),1.);
    vec2 t0=h.xy/(abs(h.z)>1e-5?h.z:1e-5);
    TGRAD
    if(h.z>0.){
      vec2 t=t0;
      // el título nunca queda tapado por plantas: siempre al frente (el halo lo despega del fondo)
      float vis=TL.y;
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
    vec2 P=plano(c+par(c,pan,dolly,SL.x),uCov);
    float vis=SL.y*(SL.w>.5?1.:1.-smoothstep(SL.x-.04,SL.x+.04,ds));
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
  return col;
}
void main(){
  float n=ign();
  vec2 q=vUv-.5;
  bool nest=uCad.z>0.;
  float zA=uCad.x;
  // zoom efectivo del cuadro B: encajado, Z veces más chico que A; en un salto, el suyo
  float zB=nest?zA/uCad.y:uCad.y;
  vec2 cA=q*uCov/zA+.5;
  vec2 cB=q*uCovB/zB+.5;
  float wB=uCad.w>0.?uCad.w:0.;
  // profundidad combinada con el encajado sin desplazar (de ella sale el desplazamiento)
  float wD=nest?wB*nido(cB,uBor):wB;
  float dA=depthAt(uDepA,cA,uTexA);
  float dB=wD>0.?depthAt(uDepB,cB,uTexB):dA;
  float d=nest?mix(dA,dB,wD):dA;
  // paralaje del puntero y empuje por velocidad en PANTALLA (el mismo para los dos cuadros)
  vec2 o=lim(uPtr*(d-.45)-q*uVel*(d-.5));
  vec2 uvA=clamp(cA+o*uCov*uZ0/zA,vec2(.001),vec2(.999));
  vec2 cBo=cB+o*uCovB*uZ0/zB;
  // el borde fundido del encajado va con lo que de verdad se muestra (ya desplazado)
  if(nest&&wB>0.)wB*=nido(cBo,uBor);
  vec2 uvB=clamp(cBo,vec2(.001),vec2(.999));
  float foc=mix(.45,.85,uMix);
  vec3 col=foto(uImgA,uvA,d,foc,zA,n)*uGrA.x+uGrA.y;
  float k=0.;
  if(wB>0.){
    vec3 b=foto(uImgB,uvB,nest?d:dB,foc,zB,n)*uGrB.x+uGrB.y;
    if(nest)k=wB;
    else{
      // salto: disolvencia guiada por profundidad entre dos lugares del camino
      const float soft=.24;
      float th=wB*(1.+2.*soft)-soft;
      k=smoothstep(mix(dA,dB,.3)-soft,mix(dA,dB,.3)+soft,th);
    }
    col=mix(col,b,k);
  }
  col=clamp(col,0.,1.);
  // profundidad nítida de lo que se ve (el borde de la oclusión cae en el borde del objeto), tramada
  // para que el borde no haga escalones de 8 bits
  float ds=mix(texture2D(uDepA,uvA).r,k>0.?texture2D(uDepB,uvB).r:0.,k)+(n-.5)/255.;
  if(uTLA.y>0.||uSLA.y>0.)col=capas(col,uTitA,uSprA,uZoomA,uPanA,uDollyA,uTHA,uTLA,uSHA,uSLA,uSEA,uSTA,uLEA,uLPA,uAux.x,ds);
  if(uMix>0.&&(uTLB.y>0.||uSLB.y>0.))col=capas(col,uTitB,uSprB,uZoomB,uPanB,uDollyB,uTHB,uTLB,uSHB,uSLB,uSEB,uSTB,uLEB,uLPB,uAux.y,ds);
  if(uAux.z>0.){
    // destello banana desde el fondo del camino (el centro de la cadena; aditivo tipo "screen")
    vec2 dq=(vUv-vec2(.5,.47))*vec2(uAsp,1.);
    float g=.7*exp(-dot(dq,dq)/.09)+.5*exp(-dq.y*dq.y/.0009)*exp(-dq.x*dq.x/.6);
    col=1.-(1.-col)*(1.-.2*uAux.z*g*vec3(1.,.8,.38));
  }
  if(uGr.x>0.){
    // grano: mezcla "overlay" (como mix-blend-overlay) con ruido cromático en px CSS
    vec2 qg=gl_FragCoord.xy*uGr2.x*uGr.y+uGr.zw;
    vec3 gn=clamp(vn3(qg)*.6667+vn3(qg*2.03+vec2(5.1,9.3))*.3333+uGr2.y,0.,1.);
    col=clamp(col,0.,1.);
    vec3 ov=mix(2.*col*gn,1.-2.*(1.-col)*(1.-gn),step(.5,col));
    col=mix(col,ov,uGr.x*(1.+uGr2.z*smoothstep(.35,.85,dot(col,vec3(.2126,.7152,.0722)))));
  }
  gl_FragColor=vec4(col,1.);
}`;

/* Decodifica fuera del hilo principal: fetch → blob → createImageBitmap (en Chrome no traba cuadros).
   Sin resizeWidth (el reescalado del navegador pierde calidad). Respaldo: <img> + decode() donde no
   exista createImageBitmap con opciones. */
async function decode(url: string, job: Job, signal: AbortSignal, alta: boolean, stats: { n: number; ms: number }): Promise<Pix> {
  // Con alfa (Mongli) se premultiplica al decodificar: el filtrado lineal no deja halos oscuros.
  const opts: ImageBitmapOptions = job === "dep" ? { colorSpaceConversion: "none", premultiplyAlpha: "none" } : { premultiplyAlpha: job === "spr" ? "premultiply" : "none" };
  if (typeof createImageBitmap === "function") {
    try {
      const res = await fetch(url, { signal, priority: alta ? "high" : "low" } as RequestInit);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      signal.throwIfAborted();
      const t0 = performance.now();
      const bm = await createImageBitmap(blob, opts);
      stats.n++;
      stats.ms += performance.now() - t0;
      if (signal.aborted) {
        bm.close();
        signal.throwIfAborted();
      }
      return bm;
    } catch (e) {
      if (signal.aborted) throw e;
      /* seguimos con <img> */
    }
  }
  const im = new Image();
  im.decoding = "async";
  im.src = url;
  await im.decode();
  signal.throwIfAborted();
  return im;
}

const close = (p?: Pix) => {
  if (p && "close" in p) p.close();
};
const dims = (p: TexImageSource): [number, number] => ("naturalWidth" in p ? [p.naturalWidth, p.naturalHeight] : [(p as { width: number }).width, (p as { height: number }).height]);

/** Bitmaps decodificados (o decodificándose) a la vez: una imagen grande y su profundidad. */
const PRESUPUESTO = 19e6;
/** Bytes estimados del bitmap de un trabajo (antes de decodificarlo), por el nivel en la clave. */
const estimar = (key: string, job: Job) => {
  if (job === "spr") return 567 * 720 * 4;
  const px = 2048 * 1152;
  return job === "img" ? px * 4 : px; // profundidad: la mitad por lado
};
/** Subidas de precarga solo si el cuadro lleva menos de esto (ms). */
const PRECARGA_MS = 6;

/* Con <Activity> el canvas sobrevive al salir de la ruta: al desmontar se pierde el contexto a
   propósito (libera el búfer y las texturas en la GPU) y al volver se restaura con la misma extensión. */
const perdidos = new WeakMap<HTMLCanvasElement, { ext: WEBGL_lose_context; despachado: boolean }>();
/** Desplazamientos de la semilla del grano (px CSS), 4 pasos como el antiguo steps(4). */
const SEMILLAS: [number, number][] = [
  [0, 0],
  [-57.3, 38.1],
  [41.7, -63.9],
  [-29.1, -17.7],
];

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
  /** Escenas cuyo título tiene textura (las demás la sueltan aunque sigan residentes). */
  private tits: string[] = [];
  private lost = false;
  private cleanup: (() => void)[] = [];
  /** Trabajos de decodificación en curso: imágenes grandes (máx. 1) y profundidad o Mongli (máx. 2). */
  private curso = { grande: 0, chica: 0 };
  /** En el cuadro anterior se subió algo grande (imagen, profundidad o título). */
  private grande = false;
  /** Cuadros seguidos en que la precarga no encontró hueco. */
  private esperaPrecarga = 0;
  private tex = new Map<WebGLTexture, TexInfo>();
  private gpuPico = 0;
  /** Veces que se reasignó el tamaño del canvas (para pruebas). */
  reallocs = 0;
  /** Lado máximo de una textura en este GPU. */
  maxTex = 2048;
  /** Decodificaciones hechas (createImageBitmap) y su tiempo total. */
  readonly decodes = { n: 0, ms: 0 };
  /** Últimas subidas a la GPU con su tiempo de CPU (para pruebas). */
  readonly subidas: Subida[] = [];
  /** Grano: fuerza, frecuencia, sesgo y refuerzo en claros (calibrados contra el SVG anterior:
      desviación y autocorrelación dentro de ±15 % en zonas oscuras, medias y claras), semilla (0–3)
      y DPR del canvas. */
  readonly grano = { A: 0.028, f: 1.15, b: 0.3, k: 0.2 };
  semilla = 0;
  dpr = 1;
  dprNativo = 1;
  /** Lo que recibió el shader en el último cuadro (para pruebas): escenas, mezcla y opacidad
      efectiva [títuloA, MongliA, títuloB, MongliB] (ya con su fundido de carga). */
  drawnA: string | null = null;
  drawnB: string | null = null;
  drawnM = 0;
  readonly efectivo = new Float32Array(4);
  /** La cadena de cuadros (la pone el controlador; la clave depende de la banda h/v). */
  cadena: Cadena = { n: 1, z: 2, claves: (i) => [`c${i}`, `c${i}`], tono: [] };
  /** Peso del encajado (0–1): se apaga poco a poco antes de un salto y vuelve después, así el centro
      nunca cambia de golpe (en el salto cada lado se dibuja sin su encajado). */
  private encaje = 1;
  private encajeT = 0;
  /** Cuadros de la cadena del último dibujo: exterior, encajado (−1 = ninguno), sus claves y posición. */
  readonly drawnCad = { a: -1, b: -1, ka: "", kb: "", t: 0 };
  /** Número de dibujos hechos (para saber qué capas se pedían en el último). */
  private nDibujo = 0;
  /** El último cuadro llevaba alguna capa a medio fundido de carga. */
  private partial = false;
  /** Contexto perdido a propósito por el montaje anterior, aún sin despachar el evento: se restaura después. */
  private restaurar: WEBGL_lose_context | null = null;

  constructor(
    private cv: HTMLCanvasElement,
    private opts: {
      preserve?: boolean;
      onLost?: () => void;
      onRestored?: () => void;
      /** Llegó algo decodificado (hay que despertar el bucle para subirlo). */
      onCarga?: () => void;
      /** Si un <img> de respaldo baja la misma URL, se espera a que termine (luego sale de caché). */
      esperar?: (url: string) => Promise<void> | null;
    } = {},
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

    const onLost = (e: Event) => {
      e.preventDefault();
      this.lost = true;
      if (this.restaurar) {
        // la pérdida a propósito del montaje anterior (React monta dos veces en desarrollo): se
        // restaura en cuanto termina de despacharse el evento
        const ext = this.restaurar;
        this.restaurar = null;
        window.setTimeout(() => ext.restoreContext(), 0);
        return;
      }
      // Las texturas ya no existen: las escenas que tenían alguna se vuelven a pedir al restaurarse
      // (las que solo estaban bajando siguen y se suben después).
      for (const [k, en] of this.entries) {
        if (!en.tex && !en.depTex && !en.titleTex && !en.sprTex) continue;
        en.tex = en.depTex = en.titleTex = en.sprTex = null;
        this.kill(en);
        this.entries.delete(k);
      }
      this.tex.clear();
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

    // Con <Activity> de Next el mismo canvas se reutiliza al volver a la ruta: su contexto viene
    // perdido a propósito (dispose). Se restaura y se espera "webglcontextrestored".
    if (this.gl?.isContextLost()) {
      this.lost = true;
      const rec = perdidos.get(cv);
      if (rec) {
        perdidos.delete(cv);
        // solo se puede restaurar cuando el evento de la pérdida ya se despachó
        if (rec.despachado) rec.ext.restoreContext();
        else this.restaurar = rec.ext;
      }
    } else if (this.gl && !this.init()) this.gl = null;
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
    const names = ["uImgA", "uDepA", "uImgB", "uDepB", "uTitA", "uTitB", "uSprA", "uSprB", "uCad", "uCov", "uCovB", "uBor", "uVel", "uGrA", "uGrB", "uPanA", "uPanB", "uPtr", "uTexA", "uTexB", "uZoomA", "uZoomB", "uDollyA", "uDollyB", "uMix", "uAsp", "uZ0", "uAux", "uGr", "uGr2"];
    for (const x of ["A", "B"]) for (const n of ["uTH", "uTL", "uSH", "uSL", "uSE", "uST", "uLE", "uLP"]) names.push(n + x);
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

  /** Pide estas escenas (en orden de prioridad) y libera todas las demás (aborta lo que bajaba). */
  want(list: Want[]) {
    this.wanted = list;
    for (const [k, en] of this.entries) {
      if (list.some((w) => w.key === k)) continue;
      this.kill(en);
      this.entries.delete(k);
    }
    for (const w of list) {
      if (this.entries.has(w.key)) continue;
      // las capas de una escena (título y Mongli) no llevan imagen: quedan "listas" desde ya
      const foto = !!w.img && !!w.dep;
      const en: Entry = {
        key: w.key,
        state: foto ? "loading" : "ready",
        ac: new AbortController(),
        url: { img: w.img, dep: w.dep, spr: w.sprite },
        st: { img: foto ? "espera" : "no", dep: foto ? "espera" : "no", spr: w.sprite ? "espera" : "no" },
        w: 1,
        h: 1,
        luz: w.luz ?? [0.5, 0.3],
        tAsp: 0.3,
        tLE: new Float32Array(9).fill(2),
        tLP: [1, 0.5, 0.5],
        titleFn: w.title,
        spriteUrl: w.sprite,
        sprState: w.sprite ? "loading" : undefined,
        tAt: 0,
        sAt: 0,
        tPide: 0,
        tPideN: -1,
      };
      this.entries.set(w.key, en);
    }
    this.programar();
  }

  /** Escenas cuyo título debe tener textura (en orden). Los demás se borran y se rehacen al pedirse. */
  titulos(keys: readonly string[]) {
    this.tits = keys.slice();
    if (!this.gl || this.lost) return;
    for (const [k, en] of this.entries) {
      if (!en.titleTex || keys.includes(k)) continue;
      this.borrar(en.titleTex);
      en.titleTex = null;
      en.titleStale = false;
    }
  }

  /** Lanza los trabajos de la cola en orden de prioridad: 1 imagen grande y hasta 2 chicas a la vez,
      sin pasar de PRESUPUESTO bytes de bitmaps vivos (decodificados o decodificándose). */
  private programar() {
    if (!this.gl) return;
    for (let i = 0; i < this.wanted.length; i++) {
      const en = this.entries.get(this.wanted[i].key);
      if (!en || en.dead) continue;
      for (const job of ["img", "dep", "spr"] as const) {
        if (en.st[job] !== "espera") continue;
        const grande = job === "img";
        if (grande ? this.curso.grande >= 1 : this.curso.chica >= 2) continue;
        const vivos = this.vivos();
        // presupuesto de bitmaps vivos, pero nunca se atora: si no hay nada en curso ni nada decodificado
        // esperando subirse, el siguiente trabajo entra aunque se pase
        const libre = this.curso.grande + this.curso.chica === 0 && !this.hayBitmaps();
        if (vivos > 0 && vivos + estimar(en.key, job) > PRESUPUESTO && !libre) continue;
        this.lanzar(en, job, i === 0);
      }
    }
  }

  /** Hay algún bitmap decodificado sin subir (siempre se puede subir: no espera a otra pieza). */
  private hayBitmaps() {
    for (const en of this.entries.values()) if (!en.dead && (en.img || en.dep || en.spr)) return true;
    return false;
  }

  /** Bytes de bitmaps vivos: decodificados sin subir + estimación de lo que se decodifica. */
  private vivos() {
    let b = 0;
    for (const en of this.entries.values()) {
      for (const job of ["img", "dep", "spr"] as const) {
        const p = job === "img" ? en.img : job === "dep" ? en.dep : en.spr;
        if (p) {
          const [w, h] = dims(p);
          b += w * h * 4;
        } else if (en.st[job] === "curso") b += estimar(en.key, job);
      }
    }
    return b;
  }

  private lanzar(en: Entry, job: Job, alta: boolean) {
    const url = en.url[job]!;
    const grande = job === "img";
    en.st[job] = "curso";
    if (grande) this.curso.grande++;
    else this.curso.chica++;
    const sig = en.ac.signal;
    (async () => {
      const w = this.opts.esperar?.(url);
      if (w) {
        // la <img> de respaldo puede no avisar nunca (se le quitó el src): tope de 4 s y respeta el aborto
        let t = 0;
        let alAbortar = () => {};
        await Promise.race([
          w,
          new Promise<void>((r) => {
            t = window.setTimeout(r, 4000);
            alAbortar = () => r();
            sig.addEventListener("abort", alAbortar, { once: true });
          }),
        ]);
        window.clearTimeout(t);
        sig.removeEventListener("abort", alAbortar);
      }
      sig.throwIfAborted();
      return decode(url, job, sig, alta, this.decodes);
    })()
      .then((p) => {
        if (en.dead) return close(p);
        en.st[job] = "listo";
        if (job === "img") {
          en.img = p;
          [en.w, en.h] = dims(p);
        } else if (job === "dep") en.dep = p;
        else {
          en.spr = p;
          en.sprState = "decoded";
        }
        if (en.st.img === "listo" && en.st.dep === "listo" && en.state === "loading") en.state = "decoded";
      })
      .catch(() => {
        if (en.dead) return;
        en.st[job] = "error";
        if (job === "spr") {
          // sin Mongli no pasa nada: la escena sigue
          en.sprState = "error";
          return;
        }
        // se reintenta la próxima vez que se pida: la entrada muere (y con ella lo que ya había
        // llegado), así ningún ImageBitmap queda sin cerrar
        en.state = "error";
        this.kill(en);
        if (this.entries.get(en.key) === en) this.entries.delete(en.key);
      })
      .finally(() => {
        if (grande) this.curso.grande--;
        else this.curso.chica--;
        this.programar();
        this.opts.onCarga?.();
      });
  }

  /** La entrada muere: aborta lo que bajaba, cierra sus bitmaps y borra sus texturas. */
  private kill(en: Entry) {
    en.dead = true;
    en.ac.abort();
    close(en.img);
    close(en.dep);
    close(en.spr);
    en.img = en.dep = en.spr = undefined;
    for (const t of [en.tex, en.depTex, en.titleTex, en.sprTex]) this.borrar(t);
    en.tex = en.depTex = en.titleTex = en.sprTex = null;
  }

  private borrar(t: WebGLTexture | null | undefined) {
    if (!t) return;
    this.tex.delete(t);
    if (this.gl && !this.lost) this.gl.deleteTexture(t);
  }

  /* Sube una textura. WebGL2: almacenamiento inmutable con toda la cadena de mipmaps (texStorage2D)
     + texSubImage2D + generateMipmap; la profundidad en UN canal (R8). WebGL1: texImage2D (sin
     mipmaps en texturas que no son potencia de 2; la profundidad como LUMINANCE). */
  private upload(pix: TexImageSource, tipo: TipoTex, key: string, premul = false) {
    const gl = this.gl!;
    const t0 = performance.now();
    const [w, h] = dims(pix);
    const r8 = tipo === "prof";
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // (para ImageBitmap se ignora: ya viene premultiplicado desde createImageBitmap)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premul);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, r8 ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.gl2) {
      const g = gl as WebGL2RenderingContext;
      const levels = Math.floor(Math.log2(Math.max(w, h, 1))) + 1;
      g.texStorage2D(g.TEXTURE_2D, levels, r8 ? g.R8 : g.RGBA8, w, h);
      g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, w, h, r8 ? g.RED : g.RGBA, g.UNSIGNED_BYTE, pix);
      // los mipmaps se usan con sesgos de −0.5 a +3 (enfoque, halo del título, profundidad suave)
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    } else {
      const f = r8 ? gl.LUMINANCE : gl.RGBA;
      gl.texImage2D(gl.TEXTURE_2D, 0, f, f, gl.UNSIGNED_BYTE, pix);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    if (t) {
      const mips = this.gl2;
      this.tex.set(t, { key, tipo, w, h, formato: r8 ? "R8" : "RGBA8", mips, bytes: Math.round(w * h * (r8 ? 1 : 4) * (mips ? 4 / 3 : 1)) });
      let total = 0;
      for (const i of this.tex.values()) total += i.bytes;
      this.gpuPico = Math.max(this.gpuPico, total);
    }
    this.subidas.push({ key, tipo, ms: Math.round((performance.now() - t0) * 100) / 100 });
    if (this.subidas.length > 300) this.subidas.shift();
    if (tipo !== "mongli") this.grande = true;
    return t;
  }

  /** Bytes estimados de las texturas residentes (w·h·bpp·4/3 con mipmaps). */
  get gpu() {
    let bytes = 0;
    const texturas: TexInfo[] = [];
    for (const i of this.tex.values()) {
      bytes += i.bytes;
      texturas.push(i);
    }
    let residentes = 0;
    for (const en of this.entries.values()) if (en.tex || en.depTex) residentes++;
    return { bytes, pico: this.gpuPico, residentes, texturas };
  }

  /** Estado de la cola (para pruebas): decodificando, decodificado sin subir y bytes vivos. */
  get cola() {
    let espera = 0;
    let porSubir = 0;
    for (const en of this.entries.values()) {
      for (const job of ["img", "dep", "spr"] as const) if (en.st[job] === "espera") espera++;
      if (en.img) porSubir++;
      if (en.dep) porSubir++;
      if (en.spr) porSubir++;
    }
    return { curso: this.curso.grande + this.curso.chica, espera, porSubir, vivos: this.vivos() };
  }

  /* Sube a la GPU como mucho UNA cosa por llamada: la imagen en un cuadro, la profundidad en el
     siguiente y el título o Mongli en otro. Lo que hace falta en pantalla (`urgentes`) no espera; la
     precarga solo si el cuadro lleva menos de PRECARGA_MS y en el anterior no se subió nada grande. */
  pump(t0: number, urgentes: readonly (string | null)[]): boolean {
    const antes = this.grande;
    this.grande = false;
    if (!this.ok) return false;
    for (const k of urgentes) if (k && this.subeEscena(this.entries.get(k))) return true;
    for (const k of urgentes) if (k && this.subeCapas(this.entries.get(k))) return true;
    // (si la precarga lleva muchos cuadros esperando un hueco, entra igual: nunca se queda atorada)
    if ((antes || performance.now() - t0 >= PRECARGA_MS) && ++this.esperaPrecarga < 30) return false;
    this.esperaPrecarga = 0;
    for (const w of this.wanted) if (this.subeEscena(this.entries.get(w.key))) return true;
    for (const w of this.wanted) if (this.subeCapas(this.entries.get(w.key))) return true;
    return false;
  }

  private subeEscena(en: Entry | undefined) {
    if (!en || en.dead) return false;
    if (en.img && !en.tex) {
      en.tex = this.upload(en.img, "img", en.key);
      close(en.img);
      en.img = undefined;
    } else if (en.dep && !en.depTex) {
      en.depTex = this.upload(en.dep, "prof", en.key);
      close(en.dep);
      en.dep = undefined;
    } else return false;
    if (en.tex && en.depTex) {
      en.state = "ready";
      en.listoAt = performance.now();
    }
    this.programar();
    return true;
  }

  private subeCapas(en: Entry | undefined) {
    if (!en || en.dead) return false;
    // Mongli sube en cuanto llega (no retiene su bitmap esperando a la escena); el título sí espera
    if (en.sprState === "decoded" && en.spr) {
      // un <img> de respaldo sí respeta UNPACK_PREMULTIPLY_ALPHA_WEBGL
      en.sprTex = this.upload(en.spr, "mongli", en.key, !("close" in en.spr));
      close(en.spr);
      en.spr = undefined;
      en.sprState = "ready";
      en.sAt = performance.now();
      this.programar();
      return true;
    }
    if (en.state !== "ready") return false;
    if (en.titleFn && (!en.titleTex || en.titleStale) && this.tits.includes(en.key)) {
      const t = en.titleFn();
      if (!t) return false;
      en.tAsp = t.cv.height / Math.max(1, t.cv.width);
      en.tLE.set(t.bordes);
      en.tLP = [t.n, t.base, t.alto];
      const old = en.titleTex;
      en.titleTex = this.upload(t.cv, "titulo", en.key, true);
      t.liberar();
      this.borrar(old);
      // un título re-rasterizado (más nítido) reemplaza al viejo sin volver a fundirse. Y el fundido
      // solo hace falta si el título ya se estaba pidiendo a la vista (llegó tarde: aparecería de
      // golpe). Si estaba oculto (escena sin dibujar o título por entrar), sus seguidores ya lo hacen
      // entrar a su paso: fundirlo además retrasaba ~200 ms la primera letra al volver a una escena.
      if (!en.titleStale) {
        const now = performance.now();
        const pide = en.tPide > 0.001 && en.tPideN === this.nDibujo;
        en.tAt = pide ? now : now - FUNDIDO_CAPA;
      }
      en.titleStale = false;
      return true;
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

  /** Falta algo por llegar o por subir (escena, Mongli o título): para saber si todo está estable. */
  pending() {
    for (const en of this.entries.values()) {
      if (en.state === "loading" || en.state === "decoded") return true;
      if (en.sprState === "loading" || en.sprState === "decoded") return true;
      if (en.titleStale) return true;
    }
    return false;
  }

  /** Hay algo ya decodificado (o un título pedido) esperando subirse: el bucle sigue corriendo.
      Lo que todavía baja no lo mantiene despierto: al llegar avisa con onCarga. */
  porSubir() {
    if (!this.ok) return false;
    for (const en of this.entries.values()) {
      if (en.dead) continue;
      if ((en.img && !en.tex) || (en.dep && !en.depTex)) return true;
      if (en.sprState === "decoded" && en.spr) return true;
      if (en.state !== "ready") continue;
      if (en.titleFn && (!en.titleTex || en.titleStale) && this.tits.includes(en.key)) return true;
    }
    return false;
  }

  /** Cuadro de la cadena listo para la posición t: el suyo o, si aún no llega, el ancestro más cercano
      (hasta 2 pasos: se ve más ampliado, nunca un hueco). null si no hay ninguno. */
  private cuadro(t: number): { i: number; en: Entry; b: 0 | 1 } | null {
    const C = this.cadena;
    const i = Math.max(0, Math.min(C.n - 1, Math.floor(t)));
    // primero la banda actual (el cuadro o un ancestro); si no hay, la otra (se acaba de girar)
    for (const b of [0, 1] as const)
      for (let j = i; j >= Math.max(0, i - 2); j--) {
        const en = this.entries.get(C.claves(j)[b]);
        if (en && en.state === "ready" && en.tex && en.depTex) return { i: j, en, b };
      }
    return null;
  }

  /** ¿Se puede dibujar la posición t de la cadena? (su cuadro o un ancestro cercano está en la GPU) */
  listoT(t: number) {
    return this.ok && !!this.cuadro(t);
  }

  draw(d: DrawArgs): boolean {
    if (!this.ok) return false;
    const gl = this.gl!;
    const C = this.cadena;
    const fA = this.cuadro(d.ta);
    if (!fA) return false;
    const salto = d.tb != null && d.m > 0;
    let llegando = false;
    {
      const now = performance.now();
      const paso = this.encajeT ? Math.min(100, now - this.encajeT) / 220 : 1;
      this.encajeT = now;
      // con un salto pedido (tb) el encajado se va; sin salto, vuelve
      this.encaje = d.tb != null ? Math.max(0, this.encaje - paso) : Math.min(1, this.encaje + paso);
      if (this.encaje > 0 && this.encaje < 1) llegando = true;
    }
    let fB: { i: number; en: Entry; b: 0 | 1 } | null = null;
    // posición dentro del cuadro exterior (con un ancestro de respaldo puede pasar de 1)
    const u = Math.max(0, d.ta - fA.i);
    const zA = this.z0 * Math.pow(C.z, u);
    let zB = C.z;
    let wB = 0;
    let bor = 0;
    if (salto) {
      fB = this.cuadro(d.tb!);
      if (fB) {
        zB = this.z0 * Math.pow(C.z, Math.max(0, d.tb! - fB.i));
        wB = d.m;
      }
    } else if (fA.i + 1 < C.n) {
      // el encajado, de la misma banda que el exterior (misma geometría)
      const en = this.entries.get(C.claves(fA.i + 1)[fA.b]);
      if (en && en.state === "ready" && en.tex && en.depTex) {
        fB = { i: fA.i + 1, en, b: fA.b };
        const f = Math.min(1, u);
        // el encajado entra fundido al empezar el cuadro (si viene de un respaldo, ya está completo)
        // y su borde fundido se cierra al final: al cambiar de cuadro, el nuevo ya cubre la pantalla
        wB = (u > 1 ? 1 : smooth(0, 0.3, f)) * this.encaje;
        // si acaba de llegar (la cámara ya iba adentro), entra con un fundido corto
        const kl = Math.min(1, (performance.now() - (en.listoAt ?? 0)) / FUNDIDO_CAPA);
        if (kl < 1) {
          wB *= kl;
          llegando = true;
        }
        bor = 0.12 * (1 - smooth(0.75, 1, f));
      }
    }
    const Ao = this.entries.get(d.a);
    const Bo = d.b && d.m > 0 ? this.entries.get(d.b) : undefined;
    const useB = !!Bo;
    this.drawnA = d.a;
    this.drawnB = null;
    this.drawnM = 0;
    this.drawnCad.a = fA.i;
    this.drawnCad.b = wB > 0 && fB ? fB.i : -1;
    this.drawnCad.ka = fA.en.key;
    this.drawnCad.kb = wB > 0 && fB ? fB.en.key : "";
    this.drawnCad.t = d.ta;
    this.partial = llegando;
    this.nDibujo++;
    const W = this.cv.width;
    const H = this.cv.height;
    const e = fA.en;
    const ca = W / H;
    const ia = e.w / e.h;
    const cov: [number, number] = ca > ia ? [1, ia / ca] : [ca / ia, 1];
    // paso del filtro de profundidad a su resolución NOMINAL (1024×576 / 576×1024)
    const tx = (en: Entry): [number, number] => (en.w < en.h ? [2.4 / 576, 2.4 / 1024] : [2.4 / 1024, 2.4 / 576]);
    const bind = (unit: number, t: WebGLTexture | null | undefined) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t ?? null);
    };
    const U = this.U;
    const Fb = fB && wB > 0 ? fB.en : e;
    bind(0, e.tex);
    bind(1, e.depTex);
    bind(2, Fb.tex);
    bind(3, Fb.depTex);
    const oA = (Ao && d.oA) || this.none;
    const oB = (useB && d.oB) || this.none;
    bind(4, Ao?.titleTex ?? this.empty);
    bind(5, (useB && Bo!.titleTex) || this.empty);
    bind(6, Ao?.sprTex ?? this.empty);
    bind(7, (useB && Bo!.sprTex) || this.empty);
    this.lay("A", oA, Ao, !!Ao, 0);
    this.lay("B", oB, Bo, useB, 2);
    const ap = d.ap ?? 0;
    gl.uniform4f(U.uAux, this.gl2 ? 2 * oA.tSal : 0, this.gl2 && useB ? 2 * oB.tSal : 0, ap, 0);
    gl.uniform4f(U.uCad, zA, salto ? zB : C.z, salto ? 0 : 1, fB ? wB : 0);
    gl.uniform2fv(U.uCov, cov);
    const ib = Fb.w / Fb.h;
    gl.uniform2fv(U.uCovB, ca > ib ? [1, ib / ca] : [ca / ib, 1]);
    gl.uniform1f(U.uBor, bor);
    gl.uniform1f(U.uVel, d.vel ?? 0);
    gl.uniform2fv(U.uGrA, nivelesCadena(C.tono, C.n, d.ta, fA.i));
    gl.uniform2fv(U.uGrB, fB ? nivelesCadena(C.tono, C.n, salto ? d.tb! : d.ta, fB.i) : [1, 0]);
    gl.uniform1f(U.uAsp, W / H);
    gl.uniform1f(U.uZ0, this.z0);
    gl.uniform2fv(U.uTexA, tx(e));
    gl.uniform2fv(U.uTexB, tx(Fb));
    gl.uniform1f(U.uZoomA, d.camA.zoom);
    gl.uniform1f(U.uZoomB, d.camB.zoom);
    gl.uniform2fv(U.uPanA, d.camA.pan);
    gl.uniform2fv(U.uPanB, d.camB.pan);
    gl.uniform1f(U.uDollyA, d.camA.dolly);
    gl.uniform1f(U.uDollyB, d.camB.dolly);
    gl.uniform2fv(U.uPtr, d.ptr);
    gl.uniform1f(U.uMix, useB ? d.m : 0);
    const sm = SEMILLAS[this.semilla & 3];
    // el SVG se dibujaba a la densidad nativa; el canvas puede ir a menos (tope 2) y el compositor lo
    // escala: la frecuencia se ajusta para que el grano mida lo mismo en pantalla
    // (la fuerza no se compensa: medido contra el SVG, compensarla lo dejaba +51 % más fuerte en 390@3)
    const esc = Math.max(1, this.dprNativo / Math.max(0.5, this.dpr));
    gl.uniform4f(U.uGr, this.grano.A, this.grano.f * esc, sm[0], sm[1]);
    gl.uniform3f(U.uGr2, 1 / Math.max(0.5, this.dpr), this.grano.b, this.grano.k);
    if (useB) {
      this.drawnB = d.b;
      this.drawnM = d.m;
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }

  /** Uniformes de las capas (título y Mongli) de una escena (x = "A" o "B"). */
  private lay(x: "A" | "B", o: Over, en0: Entry | undefined, on0: boolean, slot: number) {
    const gl = this.gl!;
    const U = this.L[x];
    const on = on0 && !!en0;
    const en = en0 ?? SIN_CAPAS;
    const now = performance.now();
    const kt = Math.min(1, (now - en.tAt) / FUNDIDO_CAPA);
    const ks = Math.min(1, (now - en.sAt) / FUNDIDO_CAPA);
    const tA = on && en.titleTex ? o.tA * kt : 0;
    const sA = on && en.sprTex ? o.sA * ks : 0;
    // lo que de verdad se ve del título: su opacidad por la de la primera letra
    this.efectivo[slot] = tA * visTitulo(o.tE);
    if (on && en0) {
      en.tPide = o.tA * visTitulo(o.tE);
      en.tPideN = this.nDibujo;
    }
    this.efectivo[slot + 1] = sA;
    if (on && ((en.titleTex && kt < 1) || (en.sprTex && ks < 1))) this.partial = true;
    gl.uniformMatrix3fv(U.uTH, false, o.tH);
    // El halo usa un mipmap borroso (sesgo 3): en WebGL1 no hay mipmaps de texturas NPOT y saldría
    // como una copia nítida de las letras (letras dobles). Ahí se omite.
    gl.uniform4f(U.uTL, o.tD, tA, o.sheen, this.gl2 ? o.tSh : 0);
    gl.uniformMatrix3fv(U.uLE, false, en.tLE);
    gl.uniform4f(U.uLP, o.tE, en.tLP[0], en.tLP[1], en.tLP[2]);
    gl.uniformMatrix3fv(U.uSH, false, o.sH);
    gl.uniform4f(U.uSL, o.sD, sA, o.shS * ks, o.sF);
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
    for (const en of this.entries.values()) this.kill(en);
    this.entries.clear();
    this.wanted = [];
    const gl = this.gl;
    if (gl && !this.lost) {
      if (this.empty) gl.deleteTexture(this.empty);
      if (this.prog) gl.deleteProgram(this.prog);
      if (this.buf) gl.deleteBuffer(this.buf);
    }
    this.empty = null;
    this.prog = null;
    this.buf = null;
    this.tex.clear();
    this.cleanup.forEach((f) => f());
    // El canvas (y su contexto) sobrevive al ocultar la ruta con <Activity>: se achica el búfer y se
    // pierde el contexto a propósito, así la GPU suelta todo mientras se está en otra página. Al volver,
    // el constructor lo restaura con la misma extensión.
    this.cv.width = this.cv.height = 1;
    if (gl && !gl.isContextLost()) {
      const ext = gl.getExtension("WEBGL_lose_context");
      if (ext) {
        // sin preventDefault el contexto ya no se podría restaurar
        const rec = { ext, despachado: false };
        this.cv.addEventListener(
          "webglcontextlost",
          (e) => {
            e.preventDefault();
            rec.despachado = true;
          },
          { once: true },
        );
        perdidos.set(this.cv, rec);
        ext.loseContext();
      }
    }
  }
}
