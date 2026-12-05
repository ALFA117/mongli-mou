/* Matemática pura del recorrido (sin DOM): del scroll a "qué escena, cuánto zoom, cuánta mezcla".
   s = coordenada de diapositiva (0 = portada centrada, 1 = primera tarjeta centrada, …). */

import { SCENES, SPANS } from "./escenas";

/** Media anchura (en diapositivas) de la transición entre dos escenas. */
export const TRANS = 0.32;
/** Zoom base: deja margen para la deriva y el paralaje sin ver los bordes de la imagen. */
export const Z0 = 1.05;
/** Avance de cámara dentro de una escena (1.00 → ~1.12 sobre el zoom base). */
export const ZOOM = 0.12;
/** Zoom de paso durante la transición. */
export const PASO = 0.05;

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Interpolación por tramos entre los "tops" de cada diapositiva (en px del documento). */
export function slideCoord(y: number, tops: number[]): number {
  const n = tops.length;
  if (n === 0) return 0;
  if (y <= tops[0]) return 0;
  for (let i = 0; i < n - 1; i++) {
    if (y < tops[i + 1]) return i + (y - tops[i]) / Math.max(1, tops[i + 1] - tops[i]);
  }
  const last = n > 1 ? tops[n - 1] - tops[n - 2] : 1;
  return n - 1 + (y - tops[n - 1]) / Math.max(1, last);
}

/** Inversa de slideCoord: de coordenada de diapositiva a px del documento. */
export function slideY(s: number, tops: number[]): number {
  const n = tops.length;
  if (n === 0) return 0;
  if (s <= 0) return tops[0];
  const i = Math.min(Math.floor(s), n - 1);
  const next = i < n - 1 ? tops[i + 1] : tops[n - 1] + (n > 1 ? tops[n - 1] - tops[n - 2] : 1);
  return tops[i] + (s - i) * (next - tops[i]);
}

export type Cam = { zoom: number; pan: [number, number]; dolly: number };
export type Frame = { a: number; b: number; m: number; camA: Cam; camB: Cam };

/** Límite (en diapositivas) entre la escena j y la j+1. */
const boundary = (j: number) => SPANS[j].last + 0.5;

function camera(j: number, s: number, quiet: boolean): Cam {
  if (quiet) return { zoom: Z0, pan: [0, 0], dolly: 0 };
  const lo = j === 0 ? 0 : SPANS[j].first - 0.5 - TRANS;
  const hi = SPANS[j].last + 0.5 + TRANS;
  const t = clamp((s - lo) / (hi - lo));
  const zoom = Z0 + ZOOM * t;
  const margin = 0.5 - 0.5 / zoom;
  const [dx, dy] = SCENES[j].deriva;
  return { zoom, pan: [dx * t * 0.5 * margin, dy * t * 0.5 * margin], dolly: 0.05 * t };
}

/** Estado de la cámara para una coordenada s ya suavizada. */
export function frameAt(s: number, quiet = false): Frame {
  const N = SCENES.length;
  let a = 0;
  while (a < N - 1 && s >= boundary(a) + TRANS) a++;
  let b = a;
  let m = 0;
  if (a < N - 1 && s > boundary(a) - TRANS) {
    b = a + 1;
    m = smooth(boundary(a) - TRANS, boundary(a) + TRANS, s);
  }
  const camA = camera(a, s, quiet);
  const camB = camera(b, s, quiet);
  if (!quiet && b !== a) {
    camA.zoom += PASO * m;
    camB.zoom += PASO * (1 - m);
  }
  return { a, b, m, camA, camB };
}

/** Escena dominante (la que se ve más) para una coordenada s. */
export const sceneAt = (s: number) => {
  const f = frameAt(s, true);
  return f.m > 0.5 ? f.b : f.a;
};

/** Fracción del scroll que la tarjeta "frena": se mueve al 60 % de la página (más tiempo abajo). */
export const FRENO = 0.4;

/**
 * Opacidad y desplazamiento (px) de la tarjeta de la diapositiva i; ih = alto de la ventana.
 * La tarjeta va más lenta que la página y, al salir hacia arriba, se apaga antes de cruzar la zona
 * del título grande de la escena (entra desde abajo, donde no estorba).
 */
export function cardAt(s: number, i: number, quiet = false, ih = 800) {
  if (quiet) return { o: 1, dy: 0 };
  const d = s - i;
  const o = d > 0 ? 1 - smooth(0.16, 0.34, d) : 1 - smooth(0.2, 0.46, -d);
  return { o, dy: d * ih * FRENO };
}
