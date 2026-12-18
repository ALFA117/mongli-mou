/*
 * Errores de la API en inglés con Accept-Language: en. El code no cambia; las páginas de Mongli.mou
 * (Sec-Fetch-Site: same-origin) siguen recibiendo el español y traducen en el navegador.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, handle, methodNotAllowed } from "../src/lib/server/http";
import { MENSAJES_EN, quiereIngles } from "../src/lib/server/mensajes-en";

const req = (headers: Record<string, string> = {}) =>
  new Request("https://mongli-mou.vercel.app/api/v1/x", { headers: { "x-forwarded-for": "203.0.113.77", ...headers } });

describe("Idioma de los errores de la API", () => {
  it("lee la etiqueta con mayor q de Accept-Language", () => {
    assert.equal(quiereIngles(req({ "accept-language": "en-US,en;q=0.9" })), true);
    assert.equal(quiereIngles(req({ "accept-language": "es-MX,es;q=0.9,en;q=0.8" })), false);
    assert.equal(quiereIngles(req({ "accept-language": "es;q=0.5, en;q=0.9" })), true);
    assert.equal(quiereIngles(req({ "accept-language": "eng" })), false);
    assert.equal(quiereIngles(req()), false);
  });

  it("las páginas propias siguen en español aunque el navegador pida inglés", () => {
    assert.equal(quiereIngles(req({ "accept-language": "en-US", "sec-fetch-site": "same-origin" })), false);
  });

  it("handle() responde en inglés con el mismo code", async () => {
    const h = handle(async () => {
      throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
    });
    const en = await h(req({ "accept-language": "en" }));
    const bodyEn = await en.json();
    assert.equal(en.status, 404);
    assert.equal(bodyEn.error.code, "order_not_found");
    assert.equal(bodyEn.error.message, MENSAJES_EN.order_not_found);
    assert.equal(en.headers.get("content-language"), "en");

    const es = await h(req());
    const bodyEs = await es.json();
    assert.equal(bodyEs.error.code, "order_not_found");
    assert.match(bodyEs.error.message, /^No existe una orden/);
    assert.equal(es.headers.get("content-language"), "es");
  });

  it("un code sin traducción conserva el mensaje en español", async () => {
    const h = handle(async () => {
      throw new ApiError(400, "codigo_sin_traduccion", "Mensaje en español.");
    });
    const body = await (await h(req({ "accept-language": "en" }))).json();
    assert.equal(body.error.message, "Mensaje en español.");
  });

  it("405 en inglés conserva el método permitido", async () => {
    const r = methodNotAllowed("POST")(req({ "accept-language": "en" }));
    assert.equal((await r.json()).error.message, "Method not allowed. Use POST.");
    assert.equal(r.headers.get("allow"), "POST");
  });

  it("todos los mensajes en inglés están escritos y no tienen español", () => {
    for (const [code, m] of Object.entries(MENSAJES_EN)) {
      assert.ok(m.length > 10, code);
      assert.doesNotMatch(m, /[áéíóúñ¿¡«»]/i, code);
    }
  });
});
