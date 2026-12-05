/* Capas 3D del recorrido (sin DOM salvo el canvas 2D del título): títulos grandes que pasan por
   detrás de lo cercano y Mongli de plastilina metido en la escena. Aquí solo se calcula, cuadro a
   cuadro y SIN allocations, la pose de cada capa a partir del mismo valor suavizado del scroll que
   mueve la cámara; el shader (motor.ts) las compone con la imagen y su mapa de profundidad.

   Plano "en reposo": coordenadas de pantalla con la cámara al inicio de la escena, en unidades del
   alto de pantalla y con el centro en 0 (x a la derecha, y hacia abajo). Cada capa es un rectángulo
   en 3D (centro, giro y distancia) proyectado con una cámara de foco FOCO; el shader recibe la
   homografía inversa (pantalla → coordenadas de la textura). */

import { TRANS, clamp, smooth } from "./camara";
import { SCENES, SPANS, type LugarMongli, type LugarRotulo, type Pt } from "./escenas";
import type { Over } from "./motor";

const FOCO = 1.6;
/** Opacidad máxima del título (deja respirar la imagen). */
const TITULO_A = 0.94;

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/* Matriz 3×3 en fila mayor (reutilizada). */
const S = new Float64Array(9);
const I = new Float64Array(9);

/**
 * Homografía inversa de un rectángulo w×h centrado en (cx, cy) del plano en reposo, alejado k veces
 * (k > 1 = más al fondo y más chico, encogiéndose hacia su propio centro) y girado rx, ry, rz
 * (radianes). Escribe en `out` (columna mayor, para uniformMatrix3fv) la matriz que lleva un punto
 * (x, y, 1) del plano a (u, v, w) con (u/w, v/w) = coordenadas de la textura (0–1).
 */
export function homografia(out: Float32Array, cx: number, cy: number, w: number, h: number, k: number, rx: number, ry: number, rz: number, espejo = false) {
  const ca = Math.cos(rx), sa = Math.sin(rx);
  const cb = Math.cos(ry), sb = Math.sin(ry);
  const cg = Math.cos(rz), sg = Math.sin(rz);
  // e1 = Rz·Ry·Rx·(1,0,0) ; e2 = Rz·Ry·Rx·(0,1,0)
  const e1x0 = cb, e1y0 = 0, e1z = -sb;
  const e2x0 = sb * sa, e2y0 = ca, e2z = cb * sa;
  const e1x = cg * e1x0 - sg * e1y0, e1y = sg * e1x0 + cg * e1y0;
  const e2x = cg * e2x0 - sg * e2y0, e2y = sg * e2x0 + cg * e2y0;
  const Cx = cx * k, Cy = cy * k, Cz = FOCO * k;
  // S = diag(f,f,1)·[e1 e2 C]   (pantalla ∝ S·(u,v,1))
  S[0] = FOCO * e1x; S[1] = FOCO * e2x; S[2] = FOCO * Cx;
  S[3] = FOCO * e1y; S[4] = FOCO * e2y; S[5] = FOCO * Cy;
  S[6] = e1z; S[7] = e2z; S[8] = Cz;
  // inversa por adjunta
  const a = S[0], b = S[1], c = S[2], d = S[3], e = S[4], f = S[5], g = S[6], hh = S[7], i = S[8];
  const A = e * i - f * hh, B = -(d * i - f * g), C = d * hh - e * g;
  const det = a * A + b * B + c * C || 1e-9;
  const r = 1 / det;
  I[0] = A * r; I[1] = -(b * i - c * hh) * r; I[2] = (b * f - c * e) * r;
  I[3] = B * r; I[4] = (a * i - c * g) * r; I[5] = -(a * f - c * d) * r;
  I[6] = C * r; I[7] = -(a * hh - b * g) * r; I[8] = (a * e - b * d) * r;
  // T = [[±1/w,0,.5],[0,1/h,.5],[0,0,1]] · I   → columna mayor
  const sx = (espejo ? -1 : 1) / w, sy = 1 / h;
  for (let col = 0; col < 3; col++) {
    const r0 = I[col], r1 = I[3 + col], r2 = I[6 + col];
    out[col * 3] = sx * r0 + 0.5 * r2;
    out[col * 3 + 1] = sy * r1 + 0.5 * r2;
    out[col * 3 + 2] = r2;
  }
}

/* ---------- título: rasterizado a un canvas 2D compartido ---------- */

let rcv: HTMLCanvasElement | null = null;
const PESO = 700;

const fontOf = (fs: number, family: string) => `${PESO} ${fs}px ${family}`;

type Ctx2 = CanvasRenderingContext2D & { fontStretch?: string; letterSpacing?: string };

function prep(ctx: Ctx2, fs: number, family: string) {
  ctx.font = fontOf(fs, family);
  if ("fontStretch" in ctx) ctx.fontStretch = "semi-condensed";
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${Math.round(fs * 0.01)}px`;
}

/** Ancho del texto (en px) por cada px de tamaño de fuente: para el respaldo DOM. */
export function anchoPorPx(word: string, family: string): number {
  rcv ??= document.createElement("canvas");
  const ctx = rcv.getContext("2d") as Ctx2 | null;
  if (!ctx) return 0.6 * word.length;
  prep(ctx, 100, family);
  const m = ctx.measureText(word);
  return (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100;
}

/**
 * Dibuja la palabra en crema con un leve degradado y brillo banana. Devuelve el canvas compartido
 * (se sube a la GPU de inmediato, así que se puede reutilizar para el siguiente título).
 */
export function rasterizar(word: string, vertical: boolean, family: string): HTMLCanvasElement | null {
  rcv ??= document.createElement("canvas");
  const ctx0 = rcv.getContext("2d") as Ctx2 | null;
  if (!ctx0) return null;
  const maxW = vertical ? 1024 : 2048;
  let fs = vertical ? 200 : 340;
  prep(ctx0, fs, family);
  let m = ctx0.measureText(word);
  const pad = () => Math.ceil(fs * 0.22);
  let tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  if (tw + 2 * pad() > maxW) {
    fs = Math.floor((fs * (maxW - 8)) / (tw + 2 * pad()));
    prep(ctx0, fs, family);
    m = ctx0.measureText(word);
    tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  }
  const p = pad();
  const asc = m.actualBoundingBoxAscent;
  const desc = m.actualBoundingBoxDescent;
  rcv.width = Math.min(maxW, Math.ceil(tw + 2 * p));
  rcv.height = Math.ceil(asc + desc + 2 * p);
  // cambiar el tamaño reinicia el contexto
  const ctx = rcv.getContext("2d") as Ctx2;
  prep(ctx, fs, family);
  ctx.textBaseline = "alphabetic";
  ctx.clearRect(0, 0, rcv.width, rcv.height);
  const x = p + m.actualBoundingBoxLeft;
  const y = p + asc;
  const g = ctx.createLinearGradient(0, p, 0, p + asc + desc);
  g.addColorStop(0, "#fffaf0");
  g.addColorStop(0.55, "#f4efe2");
  g.addColorStop(1, "#ffe08a");
  // halo banana muy leve y luego la letra nítida encima
  ctx.shadowColor = "rgba(255, 205, 70, 0.32)";
  ctx.shadowBlur = fs * 0.09;
  ctx.fillStyle = g;
  ctx.fillText(word, x, y);
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.fillText(word, x, y);
  return rcv;
}

/* ---------- pose de cada capa ---------- */

/** Forma de la pantalla: horizontal, vertical (celular) o apaisada baja (celular girado). */
export type Forma = "h" | "v" | "b";

/** Lugar del título de la escena j para la forma de pantalla. */
export function lugarRotulo(j: number, forma: Forma): LugarRotulo {
  const R = SCENES[j].rotulo;
  return forma === "v" ? R.v : forma === "b" ? R.b : R.h;
}

/** Lugar de Mongli en la escena j para la forma de pantalla (la apaisada baja usa la horizontal). */
export function lugarMongli(j: number, forma: Forma): LugarMongli {
  const mg = SCENES[j].mongli!;
  return forma === "v" ? mg.v : forma === "b" ? (mg.b ?? mg.h) : mg.h;
}

/** Lo que se expone en window.__cine (para pruebas). */
export type CapaStats = { escena: string; titulo: string; tA: number; mongli: string | null; sA: number; mezcla: number };

const bez = (p: [Pt, Pt, Pt, Pt], t: number, k: 0 | 1) => {
  const u = 1 - t;
  return u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k];
};
const dbez = (p: [Pt, Pt, Pt, Pt], t: number, k: 0 | 1) => {
  const u = 1 - t;
  return 3 * u * u * (p[1][k] - p[0][k]) + 6 * u * t * (p[2][k] - p[1][k]) + 3 * t * t * (p[3][k] - p[2][k]);
};

/** Ventanas (en diapositivas) en las que se ve Mongli, precalculadas por escena (sin allocations
    por cuadro): [entra0, entra1, sale0, sale1] absolutos en VENT[4j … 4j+3]. */
const VENT = new Float64Array(SCENES.length * 4);
SCENES.forEach((sc, j) => {
  const mg = sc.mongli;
  if (!mg) return;
  const a = SPANS[j].first + mg.tarjeta;
  for (let k = 0; k < 4; k++) VENT[j * 4 + k] = a + mg.ventana[k];
});

/** Opacidad de Mongli en la escena j (0 fuera de su ventana). `intro` solo cuenta en la portada. */
export function alfaMongli(j: number, s: number, intro: number): number {
  if (!SCENES[j]?.mongli) return 0;
  const v = j * 4;
  const ain = j === 0 ? smooth(0.35, 1, intro) : smooth(VENT[v], VENT[v + 1], s);
  return ain * (1 - smooth(VENT[v + 2], VENT[v + 3], s));
}

/**
 * Llena `o` con la pose de las capas de la escena j para la coordenada suavizada s.
 * Devuelve true si algo se anima solo (flote de Mongli o entrada de la portada): hay que redibujar.
 */
export function poseCapas(o: Over, j: number, s: number, now: number, intro: number, forma: Forma, asp: number, quiet: boolean, tAsp: number): boolean {
  const sc = SCENES[j];
  const N = SCENES.length;
  const lo = SPANS[j].first - 0.5 - TRANS;
  const hi = SPANS[j].last + 0.5 + TRANS;
  let anim = false;

  /* título */
  const R = sc.rotulo;
  const L = lugarRotulo(j, forma);
  let wP = L.w * asp;
  let hP = wP * tAsp;
  if (hP > L.h) {
    hP = L.h;
    wP = hP / Math.max(0.01, tAsp);
  }
  const cx = (L.x - 0.5) * asp;
  const cy = L.y - 0.5;
  o.tD = L.d ?? R.d;
  o.tSh = 0.32;
  if (quiet) {
    homografia(o.tH, cx, cy, wP, hP, 1, 0, 0, 0);
    o.tA = TITULO_A;
    o.sheen = -9;
  } else {
    const ent = j === 0 ? intro : smooth(lo, lo + 0.85, s);
    const sal = j === N - 1 ? 0 : smooth(hi - 0.62, hi, s);
    const e = easeOut(ent);
    // entra desde el fondo (lejos, inclinado hacia atrás y un poco abajo), se queda y sale hacia la cámara
    const k = (1 + 1.5 * (1 - e)) * (1 - 0.1 * sal);
    const rx = 0.62 * (1 - e) - 0.22 * sal;
    const side = L.x < 0.45 ? -1 : L.x > 0.55 ? 1 : 0;
    const ry = (0.18 * (1 - e) + 0.1 * sal) * (side || (j % 2 ? 1 : -1));
    const dy = 0.07 * (1 - e) - 0.04 * sal;
    homografia(o.tH, cx, cy + dy, wP, hP, k, rx, ry, 0);
    o.tA = TITULO_A * Math.min(1, ent * 1.4) * (1 - sal);
    const prog = j === 0 ? 0.6 * intro + 0.8 * clamp(s / Math.max(0.1, hi)) : clamp((s - lo) / (hi - lo));
    o.sheen = -0.6 + 2.4 * prog;
    if (j === 0 && intro < 1) anim = true;
  }

  /* Mongli */
  const mg = sc.mongli;
  o.sA = 0;
  if (mg) {
    const a = alfaMongli(j, s, quiet ? 1 : intro);
    if (a > 0.001) {
      const ML = lugarMongli(j, forma);
      const h = ML.alto;
      const w = h * mg.asp;
      let x = ML.c[0];
      let y = ML.c[1];
      let rz = 0;
      let k = 1;
      let bob = 0;
      if (!quiet) {
        const ph = j * 1.7;
        bob = Math.sin(now * 0.0017 + ph) * 0.008;
        rz = Math.sin(now * 0.0011 + ph) * 0.035;
        if (ML.vuelo) {
          const a0 = VENT[j * 4];
          const u = clamp((s - a0) / (VENT[j * 4 + 3] - a0));
          const t = 0.5 + 4 * Math.pow(u - 0.5, 3);
          x = bez(ML.vuelo, t, 0);
          y = bez(ML.vuelo, t, 1);
          const ang = Math.atan2(dbez(ML.vuelo, t, 1), dbez(ML.vuelo, t, 0) * asp);
          rz = clamp(ang * 0.45, -0.5, 0.3) + rz * 0.6;
        } else if (j !== 0 || intro < 1) {
          // llega desde un poco más al fondo
          const ain = j === 0 ? smooth(0.35, 1, intro) : smooth(VENT[j * 4], VENT[j * 4 + 1], s);
          k = 1 + 0.35 * (1 - easeOut(ain));
        }
        anim = true;
      }
      const pcx = (x - 0.5) * asp;
      const pcy = y - 0.5;
      homografia(o.sH, pcx, pcy - bob, w, h, k, 0, 0, rz, !!mg.espejo);
      o.sD = ML.d ?? mg.d;
      o.sA = a;
      // sombra de contacto: se queda en el "suelo" y se aclara cuando Mongli sube
      o.shS = mg.sombra * (1 - clamp(bob * 25, 0, 0.35));
      o.shE[0] = pcx;
      o.shE[1] = pcy + (h * 0.46) / k;
      o.shE[2] = (w * 0.36) / k;
      o.shE[3] = (h * 0.05) / k;
      o.tint[0] = mg.tinte[0];
      o.tint[1] = mg.tinte[1];
      o.tint[2] = mg.tinte[2];
    }
  }
  return anim;
}
