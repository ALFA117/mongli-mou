/* Widget de rampa: qué errores del POST simulate-deposit se esperan y confirman en vez de mostrarse como error. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONFIRM_CODES, esperarTrasSimular, TRANSIENT_CODES } from "../src/components/ramp/confirmacion";

describe("Rampa: esperar y confirmar tras simular el depósito", () => {
  it("429 lookups_limited del POST no es un error final: se espera su Retry-After y se confirma", () => {
    assert.equal(esperarTrasSimular("lookups_limited"), true);
    assert.ok(TRANSIENT_CODES.has("lookups_limited"), "y al confirmar, el GET limitado se reintenta");
  });
  it("settlement_pending y horizon_lagging siguen esperando; un error del cliente se muestra", () => {
    for (const c of CONFIRM_CODES) assert.equal(esperarTrasSimular(c), true, c);
    for (const c of ["order_expired", "invalid_token", "settlement_limited", "not_found"]) assert.equal(esperarTrasSimular(c), false, c);
  });
});
