/* Simulador determinista del recorrido (solo pruebas): reproduce, cuadro a cuadro y con un reloj
   simulado, lo que hace el controlador con el scroll (amortiguación, mezcla con piso de tiempo y
   seguidores) usando las MISMAS funciones de src/components/cine. No hay DOM ni WebGL: la opacidad
   "efectiva" de cada título se calcula como en motor.ts (TITULO_A · (1 − sal) · visTitulo(e)).

   escenas.ts importa los .webp de Mongli (Next los convierte en URL); en node se sustituyen con un
   gancho de carga, por eso los módulos se cargan con import() dinámico desde cargar(). */

import * as nodeModule from "node:module";

type Hooks = {
  registerHooks?: (h: {
    load?: (url: string, ctx: unknown, next: (url: string, ctx: unknown) => unknown) => unknown;
  }) => unknown;
};

let registrado = false;
function ganchoWebp() {
  if (registrado) return;
  registrado = true;
  const reg = (nodeModule as unknown as Hooks).registerHooks;
  if (!reg) throw new Error("Este node no tiene module.registerHooks (hace falta node ≥ 22.15)");
  reg({
    load(url, ctx, next) {
      if (url.endsWith(".webp")) return { format: "module", source: 'export default { src: "/x.webp", width: 1, height: 1 };', shortCircuit: true };
      return next(url, ctx);
    },
  });
}

export async function cargar() {
  ganchoWebp();
  const camara = await import("../src/components/cine/camara");
  const capas = await import("../src/components/cine/capas");
  const seg = await import("../src/components/cine/seguidores");
  const escenas = await import("../src/components/cine/escenas");
  return { camara, capas, seg, escenas };
}

type Mods = Awaited<ReturnType<typeof cargar>>;

/** Constantes del controlador (controlador.ts) que la simulación necesita. */
export const SUAVE = 0.12;
const SALTO = 1;
const RESTO = 0.15;

export type Cuadro = {
  t: number;
  y: number;
  ySm: number;
  /** Opacidad efectiva de cada título (0 si su escena no se dibuja). */
  ef: number[];
  /** Opacidad que pediría el objetivo (sin piso de tiempo) para cada título dibujado. */
  efObj: number[];
  drawn: number[];
  e: number[];
  sal: number[];
  xS: number;
  /** El scroll provocó un salto (una sola disolvencia). */
  salto: boolean;
};

/** Imagen que llega tarde: hasta `hastaMs` el motor no dibuja `escena` (sostiene la vecina en su lugar). */
export type Tarde = { escena: number; hastaMs: number };

export type Sim = {
  P: number;
  tops: number[];
  /** y (px) de la escena j en su posición u. */
  yDe: (j: number, u: number) => number;
  /** Corre la simulación: `scroll(t)` da scrollY (px) en el ms t; `dt` ms por cuadro. Con
      `quieto` (movimiento reducido) el scroll no se amortigua, como en el controlador. */
  correr: (scroll: (t: number) => number, ms: number, dt?: number, quieto?: boolean, tarde?: Tarde) => Cuadro[];
};

/** Simulador con una pantalla de P px (las escenas miden LARGO·P y la portada LARGO0·P). */
export function simulador(M: Mods, P = 900): Sim {
  const { camara, capas, seg } = M;
  const NS = (M.escenas.SCENES as unknown[]).length;
  const tops = [0];
  for (let j = 0; j < NS; j++) tops.push(tops[j] + (j === 0 ? camara.LARGO0 : camara.LARGO) * P);
  const yDe = (j: number, u: number) => tops[j] + u * (tops[j + 1] - tops[j]);

  function correr(scroll: (t: number) => number, ms: number, dt = 1000 / 60, quieto = false, tarde?: Tarde): Cuadro[] {
    const S = seg.nuevoSeg();
    const Mz = seg.nuevaMezcla();
    const obj = Array.from({ length: NS }, () => camara.nuevoRitmo());
    const mix = { a: 0, b: 0, m: 0 };
    const drawn = new Uint8Array(NS);
    const fac = new Float64Array(NS);
    const out: Cuadro[] = [];
    let ySm = scroll(0);
    let yPrev = -1;
    for (let t = 0; t <= ms; t += dt) {
      const y = scroll(t);
      const k = quieto ? 1 : 1 - Math.pow(1 - SUAVE, dt / 16.667);
      let snapped = false;
      if (!quieto && Math.abs(y - ySm) > P * SALTO) {
        ySm = y - Math.sign(y - ySm) * P * RESTO;
        snapped = true;
      }
      ySm += (y - ySm) * k;
      if (Math.abs(y - ySm) < 0.25) ySm = y;
      const lag = (y - ySm) / P;
      const f = camara.mezclaAt(ySm, tops, P, mix);
      for (let j = 0; j < NS; j++) camara.ritmo(j, camara.uDe(j, ySm, tops), 1, obj[j]);
      const xT = f.b !== f.a ? f.a + f.m : f.a;
      const D = seg.pasoMezcla(Mz, xT, dt, snapped, true, false, lag, S, obj);
      const lo = Math.min(NS - 1, Math.floor(Mz.xS + 1e-9));
      let mS = Math.max(0, Math.min(1, Mz.xS - lo));
      if (mS < 1e-4) mS = 0;
      const hi = mS > 0 && lo + 1 < NS ? lo + 1 : -1;
      if (hi < 0) mS = 0;
      drawn.fill(0);
      fac.fill(0);
      drawn[lo] = 1;
      fac[lo] = Math.min(1, 2 * (1 - mS));
      if (hi >= 0) {
        drawn[hi] = 1;
        fac[hi] = Math.min(1, 2 * mS);
      }
      if (tarde && t < tarde.hastaMs && drawn[tarde.escena]) {
        // sin su imagen, la escena no se dibuja: el motor sostiene la vecina (como `held` en motor.ts)
        drawn[tarde.escena] = 0;
        const vecina = tarde.escena === lo ? hi : lo;
        if (vecina >= 0) {
          drawn[vecina] = 1;
          fac[vecina] = 1;
        }
      }
      const vel = yPrev >= 0 ? (1000 * (y - yPrev)) / dt / P : 0;
      yPrev = y;
      seg.pasoSeg(S, { dt, piso: true, obj, drawn, fac, fuera: -1, otroTit: 0, lag, vel });
      const ef: number[] = [];
      const efObj: number[] = [];
      for (let j = 0; j < NS; j++) {
        ef.push(drawn[j] ? capas.TITULO_A * seg.visT(S.eF[j], S.salF[j]) : 0);
        efObj.push(drawn[j] ? capas.TITULO_A * seg.visT(obj[j].e, obj[j].sal) : 0);
      }
      out.push({ t, y, ySm, ef, efObj, drawn: Array.from(drawn), e: Array.from(S.eF), sal: Array.from(S.salF), xS: Mz.xS, salto: D >= 0 });
    }
    return out;
  }
  return { P, tops, yDe, correr };
}

/** Scroll con inercia (como el de un trackpad o un flick en el celular): velocidad v0 (pantallas/s,
    negativa = hacia arriba) que decae con constante tau (ms); empieza en t0 desde y0. */
export const inercia = (y0: number, v0: number, tau: number, P: number, t0 = 0) => (t: number) =>
  t <= t0 ? y0 : Math.round(y0 + ((v0 * P) / 1000) * tau * (1 - Math.exp(-(t - t0) / tau)));

/** Episodios en que un título aparece (> 0.01) y vuelve a ocultarse: su pico y su duración (ms). */
export function asomos(cs: Cuadro[], umbral = 0.01) {
  const NS = cs[0]?.ef.length ?? 0;
  const r: { j: number; t0: number; ms: number; pico: number }[] = [];
  for (let j = 0; j < NS; j++) {
    let t0 = -1;
    let pico = 0;
    // un título que ya se veía al empezar no cuenta como asomo (primero tiene que ocultarse)
    let oculto = (cs[0]?.ef[j] ?? 0) <= umbral;
    for (const c of cs) {
      const v = c.ef[j];
      if (!oculto) {
        oculto = v <= umbral;
        continue;
      }
      if (t0 < 0 && v > umbral) {
        t0 = c.t;
        pico = v;
      } else if (t0 >= 0) {
        pico = Math.max(pico, v);
        if (v <= umbral) {
          r.push({ j, t0, ms: c.t - t0, pico });
          t0 = -1;
        }
      }
    }
  }
  return r;
}
