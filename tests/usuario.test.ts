/* Lo que la persona escribe y lo que conserva al recargar: montos con coma y la orden de depósito guardada. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { comoRetomar, GRACIA_MS, ordenVigente } from "../src/components/ramp/orden-guardada";
import { leerMonto } from "../src/lib/montos";

describe("leerMonto", () => {
  const valor = (t: string) => {
    const m = leerMonto(t);
    return m.ok ? m.valor : m.motivo;
  };
  it("acepta punto decimal y comas de miles bien puestas", () => {
    for (const [t, v] of [["500", "500"], ["50.50", "50.50"], ["1,000", "1000"], ["12,345.67", "12345.67"], ["1,234,567", "1234567"], ["$ 1,250.5", "1250.5"], [" 25 ", "25"], ["50.", "50"], [".5", "0.5"]])
      assert.equal(valor(t), v, t);
  });
  it("no adivina una coma que puede ser decimal", () => {
    for (const t of ["50,50", "99,99", "123,4", "1,00", "2,5", "1234,567", "1,0000", "1.000,50", ",5", "1,,000"]) assert.equal(valor(t), "coma", t);
  });
  it("rechaza signos, letras y vacío en vez de borrarlos", () => {
    for (const t of ["-500", "+5", "5e3", "1 000", "1.2.3", "abc", ".", "$"]) assert.notEqual(leerMonto(t).ok, true, t);
    assert.equal(valor("  "), "vacio");
  });
});

describe("Orden de depósito guardada", () => {
  const ahora = 1_800_000_000_000;
  const orden = { id: "onr_test_3b2t4qgxhy78", token: "t.k", deadline: ahora + 60_000 };
  it("se retoma si está completa y vigente, y solo conserva id, token y vencimiento", () => {
    assert.deepEqual(ordenVigente(JSON.stringify({ ...orden, secreta: "S…" }), ahora), orden);
    assert.deepEqual(ordenVigente(JSON.stringify({ ...orden, deadline: ahora - GRACIA_MS }), ahora)?.id, orden.id, "recién vencida: el pago puede estar confirmándose");
  });
  it("se ignora si no hay, está rota, le falta algo o venció hace rato", () => {
    for (const t of [null, "", "{", "null", "[]", "3"]) assert.equal(ordenVigente(t, ahora), null, String(t));
    for (const mal of [{ id: "../keys" }, { id: 5 }, { token: "" }, { deadline: null }, { deadline: ahora - GRACIA_MS - 1 }])
      assert.equal(ordenVigente(JSON.stringify({ ...orden, ...mal }), ahora), null, JSON.stringify(mal));
  });
  it("el servidor decide en qué paso sigue", () => {
    assert.equal(comoRetomar(200, { status: "awaiting_deposit", depositAccepted: true }), "pagar");
    assert.equal(comoRetomar(200, { status: "awaiting_deposit", depositAccepted: false }), "confirmar");
    assert.equal(comoRetomar(200, { status: "sending" }), "confirmar");
    assert.equal(comoRetomar(200, { status: "completed", settlement: { hash: "a" } }), "recibo");
    assert.equal(comoRetomar(200, { status: "expired" }), "olvidar");
    assert.equal(comoRetomar(200, null), "olvidar");
  });
  it("la olvida si no existe o el token no vale, y la conserva si la falla es pasajera", () => {
    for (const s of [400, 401, 404, 410]) assert.equal(comoRetomar(s, null), "olvidar", String(s));
    for (const s of [429, 500, 502, 503]) assert.equal(comoRetomar(s, null), "despues", String(s));
  });
});
