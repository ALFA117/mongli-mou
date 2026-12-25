/* USU-01: si se pierde la respuesta de un pago con passkey, la pantalla no puede ofrecer pagar otra vez a ciegas. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aStroops, estadoDelEnvio, revisarPago, segundosQueFaltan, VENTANA_MS, type PagoPendiente } from "../src/lib/passkey/envio";

const HASH = "a".repeat(64);
const pago: PagoPendiente = { to: "G", amount: "2.5", montoStroops: aStroops("2.5"), antes: aStroops("100"), desde: 1_000_000 };

describe("¿Pudo salir el envío?", () => {
  it("sin respuesta, 504, 500 o con hash: quizá salió", () => {
    assert.equal(estadoDelEnvio(null, false), "quiza");
    assert.equal(estadoDelEnvio(504, false), "quiza");
    assert.equal(estadoDelEnvio(500, false, "internal_error"), "quiza");
    assert.equal(estadoDelEnvio(408, false), "quiza");
    assert.equal(estadoDelEnvio(400, false, "x", HASH), "quiza");
    assert.equal(estadoDelEnvio(200, false), "quiza");
  });
  it("un rechazo del patrocinador antes de enviar: no salió", () => {
    assert.equal(estadoDelEnvio(429, false, "sponsor_wallet_limit"), "no");
    assert.equal(estadoDelEnvio(400, false, "invalid_auth"), "no");
    assert.equal(estadoDelEnvio(503, false, "sponsor_low"), "no");
  });
  it("éxito: salió", () => assert.equal(estadoDelEnvio(200, true, undefined, HASH), "si"));
});

describe("Revisar el pago en la red", () => {
  it("el saldo bajó justo el monto: pagado, aunque sea enseguida", () => {
    assert.equal(revisarPago(pago, aStroops("97.5"), pago.desde + 1), "pagado");
  });
  it("sin cambios y dentro de la ventana: esperar, nunca «no salió»", () => {
    for (const t of [0, 1, 60_000, VENTANA_MS - 1]) assert.equal(revisarPago(pago, pago.antes, pago.desde + t), "espera");
    assert.equal(segundosQueFaltan(pago, pago.desde + VENTANA_MS - 1_500), 2);
  });
  it("sin cambios y ya vencido: no salió", () => {
    assert.equal(revisarPago(pago, pago.antes, pago.desde + VENTANA_MS), "no_salio");
  });
  it("el saldo cambió por otra cosa: no se afirma nada", () => {
    assert.equal(revisarPago(pago, aStroops("197.5"), pago.desde + VENTANA_MS), "otro_movimiento");
    assert.equal(revisarPago(pago, aStroops("95"), pago.desde + VENTANA_MS), "otro_movimiento");
  });
});

describe("aStroops", () => {
  it("no pierde decimales", () => {
    assert.equal(aStroops("0.0000001"), BigInt(1));
    assert.equal(aStroops("1"), BigInt(10_000_000));
    assert.equal(aStroops("123456789.1234567"), BigInt("1234567891234567"));
  });
});
