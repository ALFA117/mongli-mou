/* Seguidores con piso de tiempo (matemática pura, sin DOM): llevan cada capa (título, tarjetas,
   Mongli) y la mezcla de escenas hacia su objetivo (camara.ts → ritmo) sin pasar de una velocidad
   máxima, así un flick o un salto nunca "se come" una transición. Lo usan el controlador y las
   pruebas (el juez de ritmo simula cuadro a cuadro con estas mismas funciones).

   Reglas:
   - Una escena que no se dibuja toma su objetivo al instante (no se ve). Al volver a dibujarse, su
     título y sus tarjetas empiezan ocultos y entran animados.
   - Nunca dos títulos a la vez: un título no puede ganar visibilidad mientras otro (de la otra escena
     de la mezcla, o el que se va en un salto) se vea todavía.
   - Sin "fantasmas": en pleno flick, o si al avanzar el título ya debería irse, no empieza a entrar;
     y ningún título gana visibilidad por encima de la que pide su objetivo. Un título oculto tampoco
     empieza a entrar si va de salida en cualquier sentido: si su objetivo cae (al subir por su franja
     de entrada o al bajar por la de salida), entraría para irse enseguida.
     Igual con las tarjetas: una tarjeta oculta cuya ventana ya pasó se salta (no entra para irse).
   - Tarjetas: nunca dos a la vista a la vez (aunque sean de escenas distintas), y cada una se apaga
     con su escena (factor de la escena).
   - La mezcla no deja ir a una escena mientras sus capas sigan a la vista más de lo que su
     objetivo pide (primero se van título y tarjetas, a su paso; luego la imagen).
   - Mongli: nunca junto a una tarjeta que no sea la suya y nunca más que su objetivo. */

import { clamp, opTarjeta, PRIMERA, type Ritmo } from "./camara";
import { visTitulo } from "./capas";
import { CARDS, CON_MONGLI, SCENES } from "./escenas";

/** ms mínimos por unidad de cada transición (no dependen de los fps). */
export const MS = { mezcla: 450, e: 750, sal: 500, tarjeta: 350, mongli: 400 } as const;

export const seguir = (x: number, obj: number, dt: number, ms: number) => x + clamp(obj - x, -dt / ms, dt / ms);

/** Visibilidad de un título (0–1, sin su opacidad máxima): la de su primera letra por (1 − salida). */
export const visT = (e: number, sal: number) => (e > 0 ? visTitulo(e) * (1 - sal) : 0);

const NS = SCENES.length;
const NC = CARDS.length;
/** Retraso del scroll (pantallas) a partir del cual "se está moviendo" y a partir del cual es un flick. */
const MUEVE = 0.05;
const FLICK = 0.25;
const VEL_FLICK = 4;
/** Visibilidad por debajo de la cual un título cuenta como oculto. */
const OCULTO = 0.01;
/** Caída del objetivo (unidades de e o de sal por segundo) a partir de la cual un título va de salida. */
const CAE = 0.5;
/** Objetivo por debajo del cual cualquier caída (por lenta que sea) frena la entrada de un título oculto. */
const BAJO = 0.3;

export type Seg = {
  eF: Float64Array;
  salF: Float64Array;
  mgF: Float64Array;
  /** Opacidad final de Mongli por escena (seguidor con tope). */
  mgA: Float64Array;
  /** p (0–2) seguido de cada tarjeta y su opacidad final (con el factor de su escena). */
  pF: Float64Array;
  cardA: Float64Array;
  /** Tarjeta saltada en un flick: 1 = se quedó oculta "después" (p = 2), −1 = "antes" (p = 0). */
  salto: Int8Array;
  drawnPrev: Uint8Array;
  /** Objetivo (e, sal) de cada título en el cuadro anterior (NaN al inicio): para saber si cae. */
  eT: Float64Array;
  salT: Float64Array;
  prohibida: boolean;
  /** Todo llegó a su objetivo. */
  conv: boolean;
};

export const nuevoSeg = (): Seg => ({
  eF: new Float64Array(NS),
  salF: new Float64Array(NS),
  mgF: new Float64Array(NS),
  mgA: new Float64Array(NS),
  pF: new Float64Array(NC),
  cardA: new Float64Array(NC),
  salto: new Int8Array(NC),
  drawnPrev: new Uint8Array(NS),
  eT: new Float64Array(NS).fill(NaN),
  salT: new Float64Array(NS).fill(NaN),
  prohibida: false,
  conv: true,
});

export type Entrada = {
  dt: number;
  /** false: los seguidores toman el objetivo al instante (pruebas deterministas). */
  piso: boolean;
  obj: Ritmo[];
  /** Escenas que se dibujan en este cuadro. */
  drawn: Uint8Array;
  /** Factor (0–1) de las tarjetas de cada escena: se apagan con su escena. */
  fac: Float64Array;
  /** Escena que se va con un fundido (salto o escena sostenida): sus seguidores se congelan. −1 si no. */
  fuera: number;
  /** Visibilidad (0–1) del título que se va con ese fundido. */
  otroTit: number;
  /** Retraso del scroll suavizado respecto al real, en pantallas (> 0 = avanzando). */
  lag: number;
  /** Velocidad del scroll real en pantallas por segundo (opcional; detecta un flick desde el primer cuadro). */
  vel?: number;
};

const eN = new Float64Array(NS);
const sN = new Float64Array(NS);
const pPrev = new Float64Array(NC);

/** Un cuadro de los seguidores (sin allocations). */
export function pasoSeg(S: Seg, E: Entrada) {
  const { dt, piso, obj, drawn, fac, fuera } = E;
  const dir = E.lag > MUEVE ? 1 : E.lag < -MUEVE ? -1 : 0;
  const flick = Math.abs(E.lag) > FLICK || Math.abs(E.vel ?? 0) > VEL_FLICK;
  let ok = true;

  /* títulos y Mongli */
  for (let j = 0; j < NS; j++) {
    const T = obj[j];
    eN[j] = S.eF[j];
    sN[j] = S.salF[j];
    if (j === fuera && !drawn[j]) continue; // congelada: se va con su fundido
    if (!drawn[j] || !piso) {
      eN[j] = T.e;
      sN[j] = T.sal;
      S.mgF[j] = T.mongli;
      continue;
    }
    if (!S.drawnPrev[j]) {
      // al volver a dibujarse, el título entra animado (tras un salto o un flick)
      eN[j] = 0;
      sN[j] = T.sal;
    } else {
      eN[j] = seguir(S.eF[j], T.e, dt, MS.e);
      sN[j] = seguir(S.salF[j], T.sal, dt, MS.sal);
      // sin fantasmas: no empieza a entrar si (avanzando) ya debería irse; un título casi oculto no
      // empieza a aparecer mientras el scroll va rápido (aparecería a medias y se iría); y ninguno
      // gana visibilidad por encima de su objetivo (p. ej. al volver rápido: "des-salir" para luego
      // recoger las letras). Espera con lo que le sube y deja avanzar lo que le baja.
      if (S.eF[j] <= 0 && eN[j] > 0 && dir > 0 && T.sal > 0) eN[j] = 0;
      const vO = visT(S.eF[j], S.salF[j]);
      const tope = flick && vO < 0.05 ? vO : Math.max(vO, visT(T.e, T.sal));
      if (visT(eN[j], sN[j]) > tope + 1e-9) {
        if (eN[j] > S.eF[j]) eN[j] = S.eF[j];
        if (sN[j] < S.salF[j]) sN[j] = S.salF[j];
      }
      // oculto y de salida (en cualquier sentido, sin depender de `dir` ni del flick): no empieza a
      // entrar. Si no, al terminar la inercia hacia arriba el título "se asomaba" (~0.1–0.4 de
      // opacidad durante 150–220 ms) y se iba con su franja de entrada.
      if (vO < OCULTO && visT(eN[j], sN[j]) > vO + 1e-9) {
        // con el objetivo ya bajo, cualquier caída cuenta: un título que reaparece tarde (su imagen llegó
        // tarde y el motor sostenía la vecina) alcanzaría ese objetivo y se iría con él aunque caiga lento
        const k = (CAE * dt) / 1000;
        const vT = visT(T.e, T.sal);
        // también cuenta la caída de la visibilidad que pide el objetivo (la entrada letra por letra la
        // hace más empinada que la de `e`), y con el objetivo ya bajo cualquier caída cuenta
        const vCae = visT(S.eT[j], S.salT[j]) - vT;
        if (S.eT[j] - T.e > k || T.sal - S.salT[j] > k || vCae > k || (vT < BAJO && vCae > 1e-6)) {
          if (eN[j] > S.eF[j]) eN[j] = S.eF[j];
          if (sN[j] < S.salF[j]) sN[j] = S.salF[j];
        }
      }
    }
    S.mgF[j] = seguir(S.mgF[j], T.mongli, dt, MS.mongli);
  }
  // nunca dos títulos: el que gana visibilidad espera mientras otro se vea
  if (piso) {
    for (let x = 0; x < NS; x++) {
      if (!drawn[x] || !S.drawnPrev[x]) continue;
      const vOld = visT(S.eF[x], S.salF[x]);
      const vNew = visT(eN[x], sN[x]);
      if (vNew <= vOld + 1e-9 || vNew <= 0.01) continue;
      let otro = E.otroTit;
      for (let o = 0; o < NS; o++) {
        if (o === x || !drawn[o]) continue;
        otro = Math.max(otro, visT(S.eF[o], S.salF[o]), visT(eN[o], sN[o]));
      }
      if (otro > 0.01) {
        eN[x] = Math.min(eN[x], S.eF[x]);
        sN[x] = Math.max(sN[x], S.salF[x]);
        ok = false;
      }
    }
  }
  for (let j = 0; j < NS; j++) {
    S.eF[j] = eN[j];
    S.salF[j] = sN[j];
    S.eT[j] = obj[j].e;
    S.salT[j] = obj[j].sal;
    if (drawn[j] && piso) {
      const T = obj[j];
      if (Math.abs(S.eF[j] - T.e) > 0.001 || Math.abs(S.salF[j] - T.sal) > 0.001 || Math.abs(S.mgF[j] - T.mongli) > 0.001) ok = false;
    }
  }

  /* tarjetas */
  for (let i = 0; i < NC; i++) {
    const j = CARDS[i].scene;
    const T = obj[j].tarjetas[CARDS[i].k] ?? 0;
    pPrev[i] = S.pF[i];
    if (j === fuera && !drawn[j]) {
      S.cardA[i] = opTarjeta(S.pF[i]) * fac[j];
      continue;
    }
    if (!drawn[j] || !piso) {
      S.pF[i] = T;
      S.salto[i] = 0;
      pPrev[i] = T;
      S.cardA[i] = drawn[j] ? opTarjeta(T) * fac[j] : 0;
      continue;
    }
    if (!S.drawnPrev[j]) {
      // vuelve a dibujarse: la tarjeta empieza oculta del lado por el que llega el scroll
      S.salto[i] = 0;
      if (T <= 0 || T >= 2) S.pF[i] = T;
      else if (dir >= 0) {
        S.pF[i] = T < 1.5 ? 0 : 2;
        if (T >= 1.5) S.salto[i] = 1;
      } else {
        S.pF[i] = T > 0.5 ? 2 : 0;
        if (T <= 0.5) S.salto[i] = -1;
      }
      pPrev[i] = S.pF[i];
    } else {
      // una tarjeta oculta cuya ventana ya pasó (flick) se salta: no entra para irse enseguida
      if (S.salto[i] === 1 && (T >= 2 || T <= 1 || dir <= 0)) S.salto[i] = 0;
      if (S.salto[i] === -1 && (T <= 0 || T >= 1 || dir >= 0)) S.salto[i] = 0;
      if (!S.salto[i]) {
        if (dir > 0 && S.pF[i] <= 0 && T >= 1.5) {
          // (de oculta a oculta: no es un cruce, el freno de abajo no la toca)
          S.pF[i] = pPrev[i] = 2;
          if (T < 2) S.salto[i] = 1;
        } else if (dir < 0 && S.pF[i] >= 2 && T <= 0.5) {
          S.pF[i] = pPrev[i] = 0;
          if (T > 0) S.salto[i] = -1;
        } else {
          let Tg = T;
          // si ya se le pasó la ventana y apenas asomaba, se retira (y luego se salta) en vez de
          // terminar de entrar para irse enseguida
          if (dir > 0 && T >= 1.5 && S.pF[i] > 0 && S.pF[i] <= 0.39) Tg = 0;
          else if (dir < 0 && T <= 0.5 && S.pF[i] < 2 && S.pF[i] >= 1.61) Tg = 2;
          // una escena que todavía no se ve del todo (entra con un salto) no adelanta sus tarjetas
          // ocultas: entrarían sin verse y luego aparecerían de golpe
          if (fac[j] < 0.999 && (S.pF[i] <= 0 || S.pF[i] >= 2)) Tg = S.pF[i];
          S.pF[i] = seguir(S.pF[i], Tg, dt, MS.tarjeta);
        }
      }
    }
    if (S.salto[i] || Math.abs(S.pF[i] - T) > 0.001) ok = false;
    S.cardA[i] = opTarjeta(S.pF[i]) * fac[j];
  }
  // nunca dos tarjetas a la vez (aunque sean de escenas distintas): una tarjeta solo pasa a su tramo
  // "a la vista" (p entre 0.39 y 1.61, opacidad > 0.34) si ninguna otra está en el suyo; si no, espera
  // en el borde. Por diseño las ventanas nunca se cruzan, así que siempre termina por pasar.
  if (piso) {
    for (let b = 0; b < NC; b++) {
      const sube = pPrev[b] <= 0.39 && S.pF[b] > 0.39;
      const baja = pPrev[b] >= 1.61 && S.pF[b] < 1.61;
      if (!sube && !baja) continue;
      let otra = false;
      for (let a = 0; a < NC && !otra; a++) {
        if (a === b || S.pF[a] <= 0.39 || S.pF[a] >= 1.61) continue;
        const ja = CARDS[a].scene;
        otra = ja === fuera && !drawn[ja] ? S.cardA[a] > 0.25 : drawn[ja] === 1;
      }
      if (otra) {
        S.pF[b] = sube ? 0.39 : 1.61;
        S.cardA[b] = opTarjeta(S.pF[b]) * fac[CARDS[b].scene];
        ok = false;
      }
    }
  }

  /* Mongli: nunca junto a una tarjeta que no sea la suya; y nunca más que su objetivo */
  let prohibida = false;
  for (let i = 0; i < NC; i++) if (!CON_MONGLI.has(i) && S.cardA[i] > 0.001) prohibida = true;
  S.prohibida = prohibida;
  for (let j = 0; j < NS; j++) {
    if (prohibida) S.mgF[j] = 0;
    S.mgA[j] = prohibida ? 0 : Math.min(S.mgF[j], obj[j].mongli);
  }
  S.drawnPrev.set(drawn);
  S.conv = ok;
}

/**
 * Cuánto se ven las capas de la escena j (título o alguna tarjeta) POR ENCIMA de lo que pide su
 * objetivo (0 si van al día). Mientras sea > 0 la escena no se va de la mezcla.
 */
export function exceso(S: Seg, obj: Ritmo[], j: number): number {
  if (j < 0 || j >= NS || !S.drawnPrev[j]) return 0;
  const T = obj[j];
  let x = visT(S.eF[j], S.salF[j]) - visT(T.e, T.sal);
  const c0 = PRIMERA[j];
  if (c0 >= 0) {
    for (let q = 0; q < SCENES[j].tarjetas.length; q++) {
      const i = c0 + q;
      x = Math.max(x, opTarjeta(S.pF[i]) - opTarjeta(T.tarjetas[q] ?? 0));
    }
  }
  return Math.max(0, x);
}

/** Mezcla mostrada (coordenada continua lo + m) con piso de tiempo y "trinquete" tras un salto. */
export type Mezcla = { xS: number; trinquete: number };
export const nuevaMezcla = (): Mezcla => ({ xS: -1, trinquete: 0 });

/**
 * Un cuadro de la mezcla. Devuelve la escena destino si hay que SALTAR (scroll muy lejos: una sola
 * disolvencia desde lo que se veía) o −1. Tras un salto que cae a media disolvencia, la mezcla no
 * retrocede (se vería la escena de la que se venía) hasta que el scroll siga o cambie de sentido.
 */
export function pasoMezcla(M: Mezcla, xT: number, dt: number, saltoScroll: boolean, piso: boolean, enSalto: boolean, lag: number, S: Seg, obj: Ritmo[]): number {
  if (M.xS < 0 || !piso) {
    M.xS = xT;
    M.trinquete = 0;
    return -1;
  }
  if (enSalto) return -1;
  const x0 = M.xS;
  const lo0 = Math.floor(x0 + 1e-9);
  const hi0 = Math.ceil(x0 - 1e-9);
  const D = Math.max(0, Math.min(NS - 1, Math.round(xT)));
  // salta si el destino está lejos y no es ninguna de las dos escenas que ya se mezclan
  const lejos = (Math.abs(xT - x0) > 1 || saltoScroll) && D !== lo0 && D !== hi0;
  if (lejos && lo0 === hi0) {
    const dir = Math.sign(xT - x0);
    M.xS = D;
    M.trinquete = (xT - D) * dir < -1e-6 ? dir : 0;
    return D;
  }
  if (M.trinquete) {
    if ((xT - x0) * M.trinquete >= 0 || lag * M.trinquete < -0.02) M.trinquete = 0;
    else return -1;
  }
  let x = seguir(x0, xT, dt, MS.mezcla);
  if (x > x0) {
    // avanza: la escena que se va (floor) se queda mientras sus capas sigan a la vista (con margen:
    // la imagen no "se come" el final de la salida del título)
    x = Math.min(x, Math.max(x0, lo0 + 1 - Math.min(1, 3 * exceso(S, obj, lo0))));
    // con un salto pendiente, primero termina la mezcla en curso (y desde ahí salta)
    if (lejos) x = Math.min(x, lo0 + 1);
  } else if (x < x0) {
    x = Math.max(x, Math.min(x0, hi0 - 1 + Math.min(1, 3 * exceso(S, obj, hi0))));
    if (lejos) x = Math.max(x, hi0 - 1);
  }
  M.xS = x;
  return -1;
}

/** La mezcla llegó (o se sostiene a propósito con el trinquete). */
export const mezclaQuieta = (M: Mezcla, xT: number) => M.trinquete !== 0 || Math.abs(M.xS - xT) <= 0.001;
