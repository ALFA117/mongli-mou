/* Cadena de cuadros de la selva (recorrido v3): la posición avanza continua con el scroll y frena a
   media escena, y las URLs llevan su revisión. */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { cargar } from "./cine-sim";

let M: Awaited<ReturnType<typeof cargar>>;
before(async () => {
  M = await cargar();
});

test("cadenaT: empieza en 0, nunca retrocede, sin saltos y sin pasarse del último cuadro", () => {
  const { cadenaT } = M.camara;
  const { CADENA, SCENES } = M.escenas;
  const N = SCENES.length;
  let prev = cadenaT(0);
  assert.equal(prev, 0);
  for (let s = 0.001; s <= N + 2; s += 0.001) {
    const t = cadenaT(s);
    assert.ok(t >= prev - 1e-9, `retrocede en s=${s}`);
    assert.ok(t - prev < 0.01, `salta en s=${s}: ${prev} → ${t}`);
    assert.ok(t < CADENA.n - 1, `se pasa del último cuadro en s=${s}`);
    prev = t;
  }
});

test("cadenaT: a media escena la cámara va despacio, cerca de su cuadro de parada", () => {
  const { cadenaT } = M.camara;
  const { PARADA, SCENES } = M.escenas;
  for (let j = 1; j < SCENES.length; j++) {
    const t = cadenaT(j + 0.5);
    assert.ok(Math.abs(t - PARADA[j]) < 0.5, `escena ${j}: t=${t}, parada ${PARADA[j]}`);
    const v = (cadenaT(j + 0.51) - cadenaT(j + 0.49)) / 0.02;
    const v0 = (cadenaT(j + 0.01) - cadenaT(j)) / 0.01;
    assert.ok(v < v0, `escena ${j}: no frena a la mitad`);
  }
});

test("cuadros: claves y URLs con revisión; la imagen de cada escena es su cuadro de parada", () => {
  const { CADENA, PARADA, SCENES, claveCuadro, urlCuadro, urlCuadroProf, urlImg } = M.escenas;
  assert.equal(claveCuadro(3, "h"), "c03-h");
  assert.equal(urlCuadro(12, "v"), `${CADENA.dir}/c12-${CADENA.rev}-v.webp`);
  assert.equal(urlCuadroProf(0, "h"), `${CADENA.dir}/c00-${CADENA.rev}-h-prof.webp`);
  SCENES.forEach((sc, j) => assert.equal(urlImg(sc.id, "h2560"), urlCuadro(PARADA[j], "h")));
  assert.equal(PARADA.length, SCENES.length);
});

test("niveles: el encajado y el exterior coinciden en su borde en cualquier t, y cada cuadro se ve tal cual en su t entero", () => {
  const { nivelesCadena } = M.camara;
  const tono = [[1, 0], [1.6, -0.5], [1.3, -0.2], [0.9, 0.05], [2, -0.9]] as const;
  const n = tono.length;
  const ap = ([s, o]: [number, number], x: number) => s * x + o;
  for (let t = 0; t < n - 1; t += 0.037) {
    const i = Math.floor(t);
    const A = nivelesCadena(tono, n, t, i);
    const B = nivelesCadena(tono, n, t, i + 1);
    // un pixel x del centro de A se guardó en B como s·x + o: los dos deben verse igual
    for (const x of [0.05, 0.3, 0.7, 0.95]) {
      const y = tono[i + 1][0] * x + tono[i + 1][1];
      assert.ok(Math.abs(ap(A, x) - ap(B, y)) < 1e-9, `t=${t} x=${x}`);
    }
  }
  for (let k = 0; k < n; k++) {
    const [s, o] = nivelesCadena(tono, n, k, k);
    assert.ok(Math.abs(s - 1) < 1e-9 && Math.abs(o) < 1e-9, `cuadro ${k} en su t`);
  }
  // continuo al cruzar un entero (el exterior pasa a ser el encajado de antes)
  for (let k = 1; k < n - 1; k++) {
    const antes = nivelesCadena(tono, n, k - 1e-7, k);
    const despues = nivelesCadena(tono, n, k, k);
    assert.ok(Math.abs(antes[0] - despues[0]) < 1e-5 && Math.abs(antes[1] - despues[1]) < 1e-5, `salto en t=${k}`);
  }
});
