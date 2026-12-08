/* Prueba del sistema (dic 2026): montos enormes, red en la rampa, raíz de /api/v1 e idioma. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../src/lib/server/http";
import { parseQuoteParams, parseQuoteRequest } from "../src/lib/server/quote";
import { parseCreateOrderBody } from "../src/lib/server/orders";
import { enIngles } from "../src/components/layout/Nav";

const err = (fn: () => unknown, code: string) =>
  assert.throws(fn, (e: unknown) => e instanceof ApiError && e.status === 400 && e.code === code);

describe("Montos fuera de rango", () => {
  it("un depósito enorme es amount_too_high, no «no es un número»", () => {
    err(() => parseQuoteParams(new URLSearchParams("amount=1000000000")), "amount_too_high");
    err(() => parseQuoteParams(new URLSearchParams("amount=999999999999999999999")), "amount_too_high");
  });
  it("demasiados decimales lo dice con claridad", () => {
    assert.throws(
      () => parseQuoteParams(new URLSearchParams("amount=500.1234567")),
      (e: unknown) => e instanceof ApiError && e.code === "invalid_amount" && /6 decimales/.test(e.message),
    );
  });
  it("un retiro enorme también es amount_too_high", () => {
    err(() => parseQuoteRequest(new URLSearchParams("from=XLM&amount=1234567890")), "amount_too_high");
    err(() => parseQuoteRequest(new URLSearchParams("from=USDC&amount=10000000000")), "amount_too_high");
  });
  it("sigue rechazando hexadecimal y exponentes", () => {
    err(() => parseQuoteParams(new URLSearchParams("amount=0x1F4")), "invalid_amount");
    err(() => parseQuoteParams(new URLSearchParams("amount=5e2")), "invalid_amount");
    err(() => parseQuoteRequest(new URLSearchParams("from=USDC&amount=1.234")), "invalid_amount");
  });
  it("los montos válidos no cambian", () => {
    assert.equal(parseQuoteParams(new URLSearchParams("amount=500.123")).amountMxn, 500.12);
  });
});

describe("Rampa: solo testnet", () => {
  const base = { amountMxn: 50, asset: "XLM", destination: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };
  const code = (body: Record<string, unknown>) => {
    const r = parseCreateOrderBody(body);
    return "ok" in r && r.ok === false ? r.code : "ok";
  };
  it("mainnet responde mainnet_not_supported", () => assert.equal(code({ ...base, network: "mainnet" }), "mainnet_not_supported"));
  it("otra red responde invalid_network", () => assert.equal(code({ ...base, network: "banana" }), "invalid_network"));
  it("testnet o sin red pasa", () => {
    assert.equal(code({ ...base, network: "testnet" }), "ok");
    assert.equal(code(base), "ok");
  });
});

describe("Raíz de /api/v1", () => {
  it("responde 404 en JSON, no la página HTML", async () => {
    const mod = await import("../src/app/api/v1/[[...slug]]/route");
    const res = await mod.GET(new Request("http://localhost/api/v1", { headers: { "x-real-ip": "192.0.2.77" } }), {
      params: Promise.resolve({}),
    });
    assert.equal(res.status, 404);
    assert.match(res.headers.get("content-type") ?? "", /application\/json/);
    assert.equal((await res.json()).error.code, "not_found");
  });
});

describe("Idioma", () => {
  it("inglés es el idioma por omisión y español va bajo /es", () => {
    assert.equal(enIngles("/"), true);
    assert.equal(enIngles("/rampas"), true);
    assert.equal(enIngles("/en"), true);
    assert.equal(enIngles("/es"), false);
    assert.equal(enIngles("/es/rampas"), false);
    assert.equal(enIngles("/estado"), true, "/estado no es /es");
    assert.equal(enIngles(null), true);
  });
  it("ruta() pone /es solo a páginas, no a la API ni a archivos", async () => {
    const { ruta, partirRuta, otroIdioma, alternos } = await import("../src/lib/i18n");
    assert.equal(ruta("en", "/rampas"), "/rampas");
    assert.equal(ruta("es", "/rampas"), "/es/rampas");
    assert.equal(ruta("es", "/"), "/es");
    assert.equal(ruta("es", "/#productos"), "/es#productos");
    assert.equal(ruta("es", "/desarrolladores#quote"), "/es/desarrolladores#quote");
    assert.equal(ruta("es", "/api/v1/status"), "/api/v1/status");
    assert.equal(ruta("es", "/openapi.json"), "/openapi.json");
    assert.equal(ruta("es", "/brand/mono-saluda.webp"), "/brand/mono-saluda.webp");
    assert.equal(ruta("es", "https://t.me/alfa_edg"), "https://t.me/alfa_edg");
    assert.equal(ruta("es", "#x"), "#x");
    assert.equal(ruta("es", "/en"), "/en", "/en solo existe en inglés");
    assert.equal(ruta("es", "/en#quickstart"), "/en#quickstart");
    assert.equal(ruta("es", "/estado"), "/es/estado");
    assert.deepEqual(partirRuta("/es/desarrolladores/sdk"), { lang: "es", path: "/desarrolladores/sdk" });
    assert.deepEqual(partirRuta("/estado"), { lang: "en", path: "/estado" });
    assert.deepEqual(otroIdioma("/rampas"), { lang: "es", href: "/es/rampas" });
    assert.deepEqual(otroIdioma("/es/rampas"), { lang: "en", href: "/rampas" });
    assert.deepEqual(otroIdioma("/es"), { lang: "en", href: "/" });
    assert.deepEqual(otroIdioma("/en"), { lang: "es", href: "/es" }, "la página para revisores solo existe en inglés");
    assert.deepEqual(alternos("es", "/precios"), {
      canonical: "/es/precios",
      languages: { en: "/precios", "es-MX": "/es/precios", "x-default": "/precios" },
    });
  });
});

describe("IP del cliente", () => {
  it("solo confía en los encabezados detrás de un proxy de confianza", async () => {
    const { confiarEnProxy } = await import("../src/lib/server/http");
    assert.equal(confiarEnProxy({ NODE_ENV: "production" }), false);
    assert.equal(confiarEnProxy({ NODE_ENV: "production", VERCEL: "1" }), true);
    assert.equal(confiarEnProxy({ NODE_ENV: "production", VERCEL_ENV: "production" }), true);
    assert.equal(confiarEnProxy({ NODE_ENV: "production", TRUST_PROXY: "1" }), true);
    assert.equal(confiarEnProxy({ NODE_ENV: "development" }), true);
  });
});
