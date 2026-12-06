/* Títulos del recorrido: sin "asomos" al subir con inercia y con el ritmo acordado intacto.
   Simulación determinista (reloj simulado, cuadro a cuadro) con las mismas funciones del controlador:
   ver tests/cine-sim.ts. "Asomo" = un título oculto que aparece (> 0.01) y se vuelve a ocultar con un
   pico < 0.5 en menos de 400 ms. Antes del arreglo, subir con inercia daba asomos de 0.13–0.38 durante
   115–220 ms (el título entraba en cuanto la inercia bajaba del umbral de flick y se iba con su franja
   de entrada). */

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { asomos, cargar, inercia, simulador, type Cuadro, type Sim } from "./cine-sim";

type Mods = Awaited<ReturnType<typeof cargar>>;
let M: Mods;
let sim: Sim;
const P = 900;

before(async () => {
  M = await cargar();
  sim = simulador(M, P);
});

const fantasmas = (cs: Cuadro[]) => asomos(cs).filter((a) => a.pico < 0.5 && a.ms < 400);

/** Barrido de flicks (velocidad en pantallas/s; negativa = hacia arriba) desde reposo. */
function barrido(signo: number, dt = 1000 / 60, quieto = false) {
  const casos: { nombre: string; cs: Cuadro[] }[] = [];
  for (let j0 = 1; j0 <= 6; j0++)
    for (const u0 of [0.05, 0.3, 0.6, 0.9])
      for (const v0 of [2, 4, 8, 12])
        for (const tau of [250, 500, 1000]) {
          const cs = sim.correr(inercia(sim.yDe(j0, u0), signo * v0, tau, P, 1500), 7000, dt, quieto).filter((c) => c.t > 1500);
          casos.push({ nombre: `escena ${j0} u=${u0} v=${signo * v0} tau=${tau} dt=${dt.toFixed(1)}`, cs });
        }
  return casos;
}

describe("títulos: sin asomos al subir con inercia", () => {
  it("los flicks que antes asomaban un título ya no lo hacen", () => {
    // (escena, u, pantallas/s, tau): antes 0.375 / 217 ms, 0.375 / 217 ms y 0.213 / 150 ms
    for (const [j0, u0, v0, tau] of [
      [2, 0.3, -8, 500],
      [5, 0.7, -10, 500],
      [3, 0.7, -8, 700],
    ]) {
      const cs = sim.correr(inercia(sim.yDe(j0, u0), v0, tau, P, 1500), 6000).filter((c) => c.t > 1500);
      assert.deepEqual(fantasmas(cs), [], `escena ${j0} u=${u0} v=${v0} tau=${tau}`);
    }
  });

  for (const fps of [30, 60, 120]) {
    it(`barrido de flicks hacia arriba y hacia abajo a ${fps} fps: ningún asomo`, () => {
      for (const signo of [-1, 1]) {
        for (const { nombre, cs } of barrido(signo, 1000 / fps)) assert.deepEqual(fantasmas(cs), [], nombre);
      }
    });
  }
});

describe("títulos: ritmo acordado", () => {
  it("entrada ≥ 0.75 s, salida ≥ 0.5 s, nunca dos títulos y todo llega a su objetivo", () => {
    const NS = M.escenas.SCENES.length;
    for (const signo of [-1, 1]) {
      for (const { nombre, cs } of barrido(signo)) {
        for (let i = 1; i < cs.length; i++) {
          const a = cs[i - 1];
          const b = cs[i];
          const dt = b.t - a.t;
          let vistos = 0;
          for (let j = 0; j < NS; j++) {
            if (b.ef[j] > 0.02) vistos++;
            // mientras la escena sigue dibujada, el seguidor nunca va más rápido que su piso de tiempo
            if (a.drawn[j] && b.drawn[j]) {
              assert.ok(Math.abs(b.e[j] - a.e[j]) <= dt / M.seg.MS.e + 1e-9, `${nombre}: e de ${j} demasiado rápido en t=${b.t}`);
              assert.ok(Math.abs(b.sal[j] - a.sal[j]) <= dt / M.seg.MS.sal + 1e-9, `${nombre}: sal de ${j} demasiado rápido en t=${b.t}`);
            }
          }
          assert.ok(vistos <= 1, `${nombre}: dos títulos a la vez en t=${b.t}`);
        }
        const fin = cs[cs.length - 1];
        for (let j = 0; j < NS; j++) assert.ok(Math.abs(fin.ef[j] - fin.efObj[j]) < 0.01, `${nombre}: el título ${j} no llegó a su objetivo`);
      }
    }
  });

  it("un título oculto entra en cuanto el scroll se detiene en su franja de entrada", () => {
    // flick hacia arriba que termina dentro de la franja de entrada de la escena 3
    for (const uf of [0.06, 0.1, 0.15]) {
      const y0 = sim.yDe(4, 0.5);
      const y1 = sim.yDe(3, uf);
      const tau = 200;
      const cs = sim.correr(inercia(y0, (y1 - y0) / P / (tau / 1000), tau, P, 500), 4000);
      const fin = cs[cs.length - 1];
      assert.ok(fin.efObj[3] > 0.5, "el objetivo final muestra el título");
      assert.ok(Math.abs(fin.ef[3] - fin.efObj[3]) < 0.01, `u=${uf}: el título se quedó en ${fin.ef[3]}`);
    }
  });

  it("con movimiento reducido (sin amortiguar) tampoco asoma al detener un flick hacia arriba", () => {
    for (const { nombre, cs } of barrido(-1, 1000 / 60, true)) {
      // (con movimiento reducido el scroll no se suaviza: un título puede cruzar entero a la vista
      // si el scroll pasa por su escena; aquí solo se exige que no asome al FRENAR, ya con el scroll quieto)
      const quieto = cs.findIndex((c, i) => i > 0 && c.y === cs[i - 1].y && cs.slice(i).every((d) => d.y === c.y));
      assert.deepEqual(fantasmas(cs.slice(Math.max(0, quieto))), [], nombre);
    }
  });
});

describe("títulos: sin asomos cuando la imagen de la escena llega tarde", () => {
  // QA: flick hacia arriba desde la escena 3 (u=0.7, −14 pantallas/s, tau 500 ms) con la imagen de la escena 1
  // llegando tarde (el motor sostenía la vecina): «LIANAS» subía a ~0.15–0.29 y se iba en 330–500 ms, porque su
  // objetivo caía más lento que el umbral y la visibilidad (letra por letra) caía más rápido que `e`.
  it("el caso del QA ya no asoma", () => {
    for (const hasta of [3000, 3100, 3200, 3300]) {
      const cs = sim.correr(inercia(sim.yDe(3, 0.7), -14, 500, P, 1500), 7000, 1000 / 60, false, { escena: 1, hastaMs: hasta }).filter((c) => c.t > 1500);
      assert.deepEqual(asomos(cs).filter((a) => a.pico < 0.5 && a.ms < 600), [], `imagen de la escena 1 hasta ${hasta} ms`);
    }
  });
  it("barrido: flicks hacia arriba con la imagen de la escena anterior llegando tarde, sin asomos nuevos", () => {
    for (const j0 of [2, 3, 4, 6])
      for (const u0 of [0.3, 0.7])
        for (const v0 of [8, 14])
          for (let hasta = 1800; hasta <= 4200; hasta += 300) {
            const cs = sim.correr(inercia(sim.yDe(j0, u0), -v0, 500, P, 1500), 7000, 1000 / 60, false, { escena: j0 - 2 >= 0 ? j0 - 2 : 0, hastaMs: hasta }).filter((c) => c.t > 1500);
            assert.deepEqual(asomos(cs).filter((a) => a.pico < 0.5 && a.ms < 600), [], `escena ${j0} u=${u0} v=-${v0} tarde hasta ${hasta}`);
          }
  });
});

describe("pasoSeg: un título oculto no empieza a entrar si su objetivo va cayendo", () => {
  /** Dos cuadros de la escena 2 sola, con su objetivo de entrada en e0 y luego en e1. */
  function dosCuadros(e0: number, e1: number) {
    const { camara, seg } = M;
    const NS = M.escenas.SCENES.length;
    const S = seg.nuevoSeg();
    const obj = Array.from({ length: NS }, () => camara.nuevoRitmo());
    const drawn = new Uint8Array(NS);
    drawn[2] = 1;
    const fac = new Float64Array(NS);
    fac[2] = 1;
    const E = { dt: 1000 / 60, piso: true, obj, drawn, fac, fuera: -1, otroTit: 0, lag: 0, vel: 0 };
    obj[2].e = e0;
    seg.pasoSeg(S, E); // primer cuadro dibujada: el título empieza oculto (e = 0)
    obj[2].e = e1;
    seg.pasoSeg(S, E);
    return S.eF[2];
  }
  it("objetivo quieto: entra a su paso", () => assert.ok(dosCuadros(0.6, 0.6) > 0));
  it("objetivo subiendo: entra a su paso", () => assert.ok(dosCuadros(0.5, 0.6) > 0));
  it("objetivo cayendo: espera oculto", () => assert.equal(dosCuadros(0.6, 0.5), 0));
});
