/*
 * Errores de la API en inglés con Accept-Language: en. El code no cambia; las páginas de Mongli.mou
 * (Sec-Fetch-Site: same-origin) siguen recibiendo el español y traducen en el navegador.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { requireSandboxAmount } from "../src/lib/server/etherfuse";
import { ApiError, handle, methodNotAllowed, readStringField } from "../src/lib/server/http";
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
    const res = await h(req({ "accept-language": "en" }));
    const body = await res.json();
    assert.equal(body.error.message, "Mensaje en español.");
    assert.equal(res.headers.get("content-language"), "es", "Content-Language dice el idioma del texto que va, no el pedido");
  });

  it("los missing_/invalid_<campo> de readStringField también van en inglés (email, clabe, curp, rfc, address, url, token…)", async () => {
    const campos = ["email", "clabe", "curp", "rfc", "address", "url", "token", "destination"];
    const casos: Array<[string, unknown, RegExp]> = [
      ["missing", {}, /^The «(\w+)» field is missing\.$/],
      ["invalid", { valor: 5 }, /^The «(\w+)» field must be a string in quotes\.$/],
      ["invalid", { valor: "x".repeat(400) }, /^The «(\w+)» field is too long\.$/],
    ];
    for (const campo of campos) {
      for (const [tipo, cuerpo, esperado] of casos) {
        const json = "valor" in (cuerpo as object) ? { [campo]: (cuerpo as { valor: unknown }).valor } : {};
        const h = handle(async (r) => readStringField(r, campo, "etiqueta en español", 320));
        const res = await h(
          new Request("https://mongli-mou.vercel.app/api/v1/x", {
            method: "POST",
            headers: { "x-forwarded-for": "203.0.113.78", "content-type": "application/json", "accept-language": "en" },
            body: JSON.stringify(json),
          }),
        );
        const body = await res.json();
        assert.equal(res.status, 400, `${tipo}_${campo}`);
        assert.equal(body.error.code, `${tipo}_${campo}`);
        if (body.error.message !== MENSAJES_EN[body.error.code]) {
          const m = esperado.exec(body.error.message);
          assert.ok(m, `${body.error.code}: «${body.error.message}» no está en inglés`);
          assert.equal(m[1], campo);
        }
        assert.doesNotMatch(body.error.message, /[áéíóúñ¿¡]|Falta|campo/, body.error.code);
        assert.equal(res.headers.get("content-language"), "en", body.error.code);
      }
    }
  });

  it("un invalid_* con su propio texto (no el de readStringField) no se traduce con la regla genérica", async () => {
    const h = handle(async () => {
      throw new ApiError(400, "invalid_cosa_rara", "La cosa no sirve por otra razón.");
    });
    const res = await h(req({ "accept-language": "en" }));
    assert.equal((await res.json()).error.message, "La cosa no sirve por otra razón.");
    assert.equal(res.headers.get("content-language"), "es");
  });

  it("el tope de Etherfuse dice cuánto es y qué hacer, también en inglés", async () => {
    const h = handle(async () => requireSandboxAmount(600));
    const en = await (await h(req({ "accept-language": "en" }))).json();
    assert.equal(en.error.code, "amount_too_high");
    assert.match(en.error.message, /up to 500 MXN per order.*self_test/);
    assert.match((await (await h(req())).json()).error.message, /hasta 500 MXN por orden/);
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
