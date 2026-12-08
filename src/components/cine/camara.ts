/* Matemática pura del recorrido (sin DOM): del scroll a "qué escena, cuánto zoom, cuánta mezcla" y a
   los OBJETIVOS de cada capa (título, brillo, tarjetas, Mongli).

   Ritmo: todas las escenas miden lo mismo en el scroll (--cine-L = 260svh; la portada --cine-L0 = 160svh).
   P = 1 pantalla (100svh) en px. Coordenada de escena s = j + u: j = escena (0 = portada … 6 = e6) y
   u ∈ [0, 1) la posición dentro de ella; el final empieza en s = 7. Todos los tiempos de RITMO van en u,
   así que no dependen del número de tarjetas (antes una escena de 1 tarjeta pasaba en 1.64 pantallas y
   una de 2 en 2.64). La disolvencia entre escenas se mide en px (±TR·P alrededor del límite). */

import { CADENA, CARDS, PARADA, SCENES } from "./escenas";

/** Media anchura (en pantallas) de la disolvencia entre dos escenas, centrada en el límite. */
export const TR = 0.35;
/** Largo de cada escena y de la portada, en pantallas (valores por defecto de --cine-L y --cine-L0). */
export const LARGO = 2.6;
export const LARGO0 = 1.6;
/** Zoom base: deja margen para la deriva y el paralaje sin ver los bordes de la imagen. */
export const Z0 = 1.05;
/** Avance de cámara dentro de una escena (≈ 0.045 por pantalla). */
export const ZOOM = 0.15;
/** Zoom de paso: la cámara empuja justo en la transición. */
export const PASO = 0.07;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lin = (a: number, b: number, x: number) => clamp((x - a) / (b - a));

/** Ventanas del ritmo (en u de la escena). [entra0, entra1, sale0, sale1] para tarjetas y Mongli. */
export const RITMO = {
  titulo: { entra: [0.02, 0.2] as const, sale: [0.8, 0.98] as const },
  brillo: [0.4, 0.62] as const,
  tarjetas: {
    1: [[0.135, 0.29, 0.71, 0.865]],
    2: [
      [0.1, 0.25, 0.37, 0.52],
      // la salida de T2 mide 0.15u (0.39 pantallas), como las demás transiciones de tarjeta
      [0.46, 0.61, 0.715, 0.865],
    ],
  } as Record<number, (readonly [number, number, number, number])[]>,
  /** Portada: salidas con el scroll (la entrada es la intro por tiempo). */
  portada: { h1: [0.18, 0.46] as const, mongli: [0.3, 0.55] as const, titulo: [0.62, 0.92] as const },
  /** e6: título y escenario se apagan juntos. */
  apagado: [0.8, 0.98] as const,
};

/* ---------- coordenada de escena ---------- */

/** Interpolación por tramos entre los "tops" (px del documento) de cada escena y del final. */
export function sceneCoord(y: number, tops: number[]): number {
  const n = tops.length;
  if (n === 0) return 0;
  if (y <= tops[0]) return 0;
  for (let i = 0; i < n - 1; i++) {
    if (y < tops[i + 1]) return i + (y - tops[i]) / Math.max(1, tops[i + 1] - tops[i]);
  }
  const last = n > 1 ? tops[n - 1] - tops[n - 2] : 1;
  return n - 1 + (y - tops[n - 1]) / Math.max(1, last);
}

/** Inversa de sceneCoord: de coordenada de escena a px del documento. */
export function sceneY(s: number, tops: number[]): number {
  const n = tops.length;
  if (n === 0) return 0;
  if (s <= 0) return tops[0];
  const i = Math.min(Math.floor(s), n - 1);
  const next = i < n - 1 ? tops[i + 1] : tops[n - 1] + (n > 1 ? tops[n - 1] - tops[n - 2] : 1);
  return tops[i] + (s - i) * (next - tops[i]);
}

/** u (sin recortar) de la escena j para el scroll y. */
export function uDe(j: number, y: number, tops: number[]): number {
  if (tops.length < j + 2) return 0;
  return (y - tops[j]) / Math.max(1, tops[j + 1] - tops[j]);
}

/* ---------- cadena «selva continua» ---------- */

/** Frenado de la cámara a media escena (0 = avance parejo; 0.75 = a media escena va a 1/4 de la
    velocidad media y en el paso entre escenas a 1.75×): da tiempo de leer y luego se mete. */
export const FRENO = 0.75;
/** A media escena la cámara va un poco pasada de su cuadro de parada (en cuadros; igual que el modo quieto). */
const PASADA = 0.25;
/** t donde la escena j se ve quieta (su parada) y t donde la escena j empieza: a medio camino entre dos
    paradas (con paradas cada 2 cuadros, PARADA[j] − 0.75). La última sale 1 cuadro más allá de su parada. */
const quietaT = (j: number) => PARADA[j] + PASADA;
function inicioT(j: number): number {
  const N = SCENES.length;
  if (j <= 0) return 0;
  if (j >= N) return quietaT(N - 1) + 1;
  return (quietaT(j - 1) + quietaT(j)) / 2;
}

/**
 * Posición t en la cadena (en cuadros: el cuadro floor(t) llena la pantalla ampliado CADENA.z^(t mod 1))
 * para la coordenada de escena s = j + u. Continua y creciente: la cámara nunca salta ni retrocede.
 * Portada: sale casi quieta y acelera hacia las lianas. Escena j: de inicioT(j) a inicioT(j+1), pasando
 * por su parada a media escena (lenta: tarjetas) y rápida en el paso a la siguiente. Las paradas pueden
 * estar a distinta distancia: cada mitad de la escena se estira por separado.
 */
export function cadenaT(s: number): number {
  const N = SCENES.length;
  const fin = CADENA.n - 1 - 1e-3;
  if (!(s > 0)) return 0;
  const j = Math.floor(s);
  const u = s - j;
  if (j === 0) return inicioT(1) * u * u;
  if (j >= N) return Math.min(fin, inicioT(N) + 0.5 * (s - N));
  const a = inicioT(j);
  const m = quietaT(j);
  const b = inicioT(j + 1);
  const h = u + (FRENO / (2 * Math.PI)) * Math.sin(2 * Math.PI * u);
  return Math.min(fin, h < 0.5 ? a + (m - a) * 2 * h : m + (b - m) * 2 * (h - 0.5));
}

/* ---------- cámara ---------- */

export type Cam = { zoom: number; pan: [number, number]; dolly: number };
export type Frame = { a: number; b: number; m: number; camA: Cam; camB: Cam };

/** Cámara de la escena j: avanza de tops[j] − TR·P (la portada desde tops[0]) a tops[j+1] + TR·P. */
export function camaraEscena(j: number, y: number, tops: number[], P: number, quiet: boolean): Cam {
  if (quiet || tops.length < j + 2) return { zoom: Z0, pan: [0, 0], dolly: 0 };
  const lo = j === 0 ? tops[0] : tops[j] - TR * P;
  const hi = tops[j + 1] + TR * P;
  const t = clamp((y - lo) / Math.max(1, hi - lo));
  const zoom = Z0 + ZOOM * t;
  const margin = 0.5 - 0.5 / zoom;
  const [dx, dy] = SCENES[j].deriva;
  return { zoom, pan: [dx * t * 0.5 * margin, dy * t * 0.5 * margin], dolly: 0.05 * t };
}

/** Empuje de la cámara en la transición: la que sale y la que entra se acercan un poco más. */
export function paso(camA: Cam, camB: Cam, m: number, quiet: boolean) {
  if (quiet) return;
  camA.zoom += PASO * m;
  camB.zoom += PASO * (1 - m);
}

export type Mix = { a: number; b: number; m: number };

/** Escenas y mezcla (objetivo) para el scroll y, sin cámaras (escribe en `out`: sin allocations). */
export function mezclaAt(y: number, tops: number[], P: number, out: Mix = { a: 0, b: 0, m: 0 }): Mix {
  const N = SCENES.length;
  out.a = out.b = 0;
  out.m = 0;
  if (tops.length >= N + 1 && P > 0) {
    let j = 0;
    while (j < N - 1 && y >= tops[j + 1]) j++;
    out.a = out.b = j;
    const w = TR * P;
    if (j < N - 1 && y > tops[j + 1] - w) {
      out.b = j + 1;
      out.m = smooth(-TR, TR, (y - tops[j + 1]) / P);
    } else if (j > 0 && y < tops[j] + w) {
      out.a = j - 1;
      out.m = smooth(-TR, TR, (y - tops[j]) / P);
    }
  }
  return out;
}

/** Escenas, mezcla (objetivo) y cámaras para el scroll y. tops: 7 escenas + el final (8 valores). */
export function frameAt(y: number, tops: number[], P: number, quiet = false): Frame {
  const { a, b, m } = mezclaAt(y, tops, P);
  const camA = camaraEscena(a, y, tops, P, quiet);
  const camB = camaraEscena(b, y, tops, P, quiet);
  if (b !== a) paso(camA, camB, m, quiet);
  return { a, b, m, camA, camB };
}

/** Escena dominante (la que se ve más) para el scroll y. */
const mixTmp: Mix = { a: 0, b: 0, m: 0 };
export const sceneAt = (y: number, tops: number[], P: number) => {
  const f = mezclaAt(y, tops, P, mixTmp);
  return f.m > 0.5 ? f.b : f.a;
};

/* ---------- objetivos de cada escena ---------- */

/** Objetivos de una escena para un u dado (sin suavizar: el controlador los sigue con límite de velocidad). */
export type Ritmo = {
  /** Entrada del título (0–1, lineal; cada letra lleva su propia curva). */
  e: number;
  /** Salida del título hacia la cámara (0–1). */
  sal: number;
  /** Posición del brillo sobre el título (−0.6 fuera a la izquierda … 1.8 fuera a la derecha). */
  sheen: number;
  /** p de cada tarjeta de la escena: 0 = antes, 1 = plena, 2 = ya salió. */
  tarjetas: number[];
  /** Opacidad de Mongli (0 sin Mongli o fuera de su ventana). */
  mongli: number;
  /** Avance del vuelo de Mongli (0–1, con curva) si vuela. */
  vuelo: number;
  /** Lejanía de Mongli (1 = en su lugar; > 1 = más al fondo). */
  mk: number;
  /** Solo portada: salida del h1 y DESLIZA (0–1). */
  h1: number;
};

export const nuevoRitmo = (): Ritmo => ({ e: 0, sal: 0, sheen: -0.6, tarjetas: [0, 0], mongli: 0, vuelo: 0, mk: 1, h1: 0 });

/** p (0–2) de una ventana [entra0, entra1, sale0, sale1] para u: lineal dentro de cada tramo. */
export const pDe = (w: readonly [number, number, number, number], u: number) => (u < w[2] ? lin(w[0], w[1], u) : 1 + lin(w[2], w[3], u));

/** Opacidad de una tarjeta para su p (la misma curva en WebGL, CSS y movimiento reducido). */
export const opTarjeta = (p: number) => (p <= 1 ? smooth(0, 1, p) : 1 - smooth(1, 2, p));

/**
 * Objetivos de la escena j en u (u sin recortar: antes de la escena todo está "antes", después todo
 * "ya salió"). `intro` (0–1) es la entrada por tiempo de la portada. Escribe en `out` (sin allocations).
 */
export function ritmo(j: number, u: number, intro: number, out: Ritmo = nuevoRitmo()): Ritmo {
  const N = SCENES.length;
  const sc = SCENES[j];
  const T = RITMO.titulo;
  if (j === 0) {
    const P0 = RITMO.portada;
    out.e = intro;
    out.sal = smooth(P0.titulo[0], P0.titulo[1], u);
    out.sheen = -0.6 + 2.4 * clamp(0.5 * intro + 0.5 * lin(0, 0.6, u));
    out.h1 = smooth(P0.h1[0], P0.h1[1], u);
  } else {
    out.e = lin(T.entra[0], T.entra[1], u);
    out.sal = j === N - 1 ? 0 : smooth(T.sale[0], T.sale[1], u);
    out.sheen = -0.6 + 2.4 * smooth(RITMO.brillo[0], RITMO.brillo[1], u);
    out.h1 = 0;
  }
  // (una escena con más tarjetas de las previstas no truena: las que sobran no se muestran)
  const ws = RITMO.tarjetas[sc.tarjetas.length] ?? [];
  out.tarjetas.length = sc.tarjetas.length;
  for (let k = 0; k < sc.tarjetas.length; k++) out.tarjetas[k] = ws[k] ? pDe(ws[k], u) : 0;
  const mg = sc.mongli;
  out.mongli = 0;
  out.vuelo = 0;
  out.mk = 1;
  if (mg) {
    const [a0, a1, b0, b1] = mg.ventana;
    const sale = smooth(b0, b1, u);
    const entra = j === 0 ? smooth(0.35, 1, intro) : smooth(a0, a1, u);
    out.mongli = entra * (1 - sale);
    const f = mg.fondo;
    if (f) out.mk = 1 + (f[0] - 1) * (1 - entra) + (f[1] - 1) * sale;
    // vuelo: avanza sin detenerse en el centro (x = 2u − 1; t = 0.5 + 0.5·x·(0.45 + 0.55·x²))
    const x = 2 * lin(a0, b1, u) - 1;
    out.vuelo = 0.5 + 0.5 * x * (0.45 + 0.55 * x * x);
  }
  return out;
}

/** Fase legible de la escena j en u (solo para pruebas: crea texto). */
export function faseDe(j: number, u: number): string {
  const r = ritmo(j, u, 1);
  const parts: string[] = [];
  const tramo = (x: number) => (x <= 0 ? "" : x < 1 ? "entra" : x < 2 ? (x === 1 ? "plena" : "sale") : "");
  if (j === 0) {
    if (r.h1 > 0 && r.h1 < 1) parts.push("h1 sale");
    if (r.sal > 0 && r.sal < 1) parts.push("título sale");
  } else {
    if (r.e > 0 && r.e < 1) parts.push("título entra");
    else if (r.e >= 1 && r.sal === 0) parts.push("título pleno");
    if (r.sal > 0 && r.sal < 1) parts.push("título sale");
    if (r.sheen > -0.6 && r.sheen < 1.8) parts.push("brillo");
  }
  r.tarjetas.forEach((p, k) => {
    const t = tramo(p);
    if (t) parts.push(`tarjeta ${k + 1} ${t}`);
  });
  if (r.mongli > 0) parts.push(r.mongli < 0.999 ? "Mongli a medias" : "Mongli");
  return parts.join(" · ") || "quieto";
}

/** Índice global de la primera tarjeta de cada escena (−1 si no tiene). */
export const PRIMERA = SCENES.map((_, j) => CARDS.findIndex((c) => c.scene === j));

/**
 * Niveles (escala, desplazamiento) con que se muestra el cuadro k de la cadena cuando la cámara está
 * en t. El cuadro j se guardó como s_j·x + o_j del centro del j−1 (tono[j]); acumulados, el cuadro k
 * está en la "exposición" N_k = n_k∘…∘n_1 del cuadro 0. La cámara en t usa la exposición del cuadro
 * i = ⌊t⌋ y pasa a la del i+1 con f = t − i: G(t) = n_{i+1}^(f)∘N_i, y el cuadro k se ve con
 * G(t)∘N_k⁻¹. Así, en cualquier t, el encajado y el exterior coinciden en su borde.
 */
export function nivelesCadena(tono: readonly (readonly [number, number])[], n: number, t: number, k: number): [number, number] {
  let Si = 1;
  let Oi = 0;
  let Sk = 1;
  let Ok = 0;
  const tt = Math.max(0, Math.min(n - 1, t));
  const i = Math.min(n - 1, Math.floor(tt));
  let S = 1;
  let O = 0;
  for (let j = 0; j <= Math.max(i, k); j++) {
    if (j > 0) {
      const [s, o] = tono[j] ?? [1, 0];
      S = s * S;
      O = s * O + o;
    }
    if (j === i) [Si, Oi] = [S, O];
    if (j === k) [Sk, Ok] = [S, O];
  }
  const f = tt - i;
  const [s1, o1] = i + 1 < n ? (tono[i + 1] ?? [1, 0]) : [1, 0];
  const sf = 1 + (s1 - 1) * f;
  const of = o1 * f;
  return [(sf * Si) / Sk, sf * (Oi - (Si * Ok) / Sk) + of];
}

