/* Saldo del patrocinador de comisiones en GET /api/v1/status (D3-03a), con Horizon simulado: sano, bajo pero pagando,
   sin fondos, sin cuenta, Horizon caído y sin configurar. Nada de esto toca la red.
   Uso: pnpm exec tsx --test tests/estado-patrocinador.test.ts */
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Keypair } from "@stellar/stellar-sdk";
import { IdiomaProvider } from "../src/components/i18n/Idioma";
import { ComponentCard, detalle } from "../src/components/live/StatusBoard";
import { clearCache } from "../src/lib/server/cache";
import type { SettlementDeps } from "../src/lib/server/settlement";
import { sponsorKeypair } from "../src/lib/server/sponsor";
import { getStatus, probeSponsor, SPONSOR_MIN_XLM, SPONSOR_STOP_XLM } from "../src/lib/server/status";

const TESTNET = "https://horizon-testnet.stellar.org";
/** Secreto inventado para esta prueba: su cuenta patrocinadora no existe en ninguna red. */
const ENV = { NODE_ENV: "test", MONGLI_KEY_SECRET: "prueba-estado-patrocinador-0123456789-xyz" } as NodeJS.ProcessEnv;
const SPONSOR = sponsorKeypair(ENV)!.publicKey();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const cuenta = (balance: string) => json(200, { id: "x", sequence: "1", balances: [{ asset_type: "native", balance }] });

function deps(responder: () => Response | Promise<Response>, env = ENV) {
  const urls: string[] = [];
  const d: SettlementDeps = {
    fetch: (async (url: string | URL | Request) => {
      urls.push(String(url));
      return responder();
    }) as typeof fetch,
    env,
    now: () => 1_000,
    sleep: async () => {},
    persistSecret: async () => assert.fail("la sonda no guarda llaves"),
  };
  return { d, urls };
}

describe("probeSponsor", () => {
  it("los umbrales son los de la política: 1,000 XLM sano y 21 XLM para dejar de pagar", () => {
    assert.equal(SPONSOR_MIN_XLM, 1000);
    assert.equal(SPONSOR_STOP_XLM, 21);
  });

  it("con 1,000 XLM o más: ok, y solo hace un GET de la cuenta patrocinadora en testnet", async () => {
    for (const [saldo, detail] of [["1000.0000000", "1,000 XLM"], ["10009.9143779", "10,009 XLM"]]) {
      const { d, urls } = deps(() => cuenta(saldo));
      assert.deepEqual(await probeSponsor(d), { ok: true, latencyMs: 0, canPay: true, detail });
      assert.deepEqual(urls, [`${TESTNET}/accounts/${SPONSOR}`]);
    }
  });

  it("debajo de 1,000 XLM: ok=false, pero todavía puede pagar", async () => {
    for (const saldo of ["999.9999999", "21.0000000"]) {
      const p = await probeSponsor(deps(() => cuenta(saldo)).d);
      assert.equal(p.ok, false);
      assert.equal(p.canPay, true);
      assert.match(p.detail, /^\d+ XLM \(menos de 1,000 XLM: sigue pagando/);
    }
  });

  it("debajo de 21 XLM: ya no puede pagar y lo dice", async () => {
    const p = await probeSponsor(deps(() => cuenta("20.9999999")).d);
    assert.equal(p.ok, false);
    assert.equal(p.canPay, false);
    assert.match(p.detail, /^20 XLM .*sponsor_low/);
  });

  it("Horizon caído, con error, sin JSON o con saldo ilegible: ok=false sin lanzar", async () => {
    const casos: (() => Response)[] = [
      () => { throw new TypeError("fetch failed"); },
      () => json(500, {}),
      () => new Response("<html>", { status: 200 }),
      () => json(200, {}),
      () => cuenta("no-es-un-numero"),
    ];
    for (const c of casos) {
      const p = await probeSponsor(deps(c).d);
      assert.equal(p.ok, false);
      assert.equal(p.canPay, null);
      assert.ok(p.detail);
    }
  });

  it("cuenta inexistente: ok=false y no la crea (ningún llamado a Friendbot)", async () => {
    const { d, urls } = deps(() => json(404, {}));
    const p = await probeSponsor(d);
    assert.equal(p.ok, false);
    assert.equal(p.canPay, null);
    assert.equal(urls.length, 1);
  });

  it("en producción sin MONGLI_KEY_SECRET: ok=false sin tocar la red", async () => {
    const { d, urls } = deps(() => cuenta("5000"), { NODE_ENV: "production" } as NodeJS.ProcessEnv);
    const p = await probeSponsor(d);
    assert.equal(p.ok, false);
    assert.equal(p.canPay, false);
    assert.equal(urls.length, 0);
  });

  it("el detalle no trae la dirección ni la llave, y se traduce completo al inglés", async () => {
    for (const r of [() => cuenta("5000"), () => cuenta("500"), () => cuenta("5"), () => json(404, {}), () => json(503, {})]) {
      const { detail } = await probeSponsor(deps(r).d);
      assert.doesNotMatch(detail, /[GS][A-Z2-7]{55}/);
      // La tarjeta separa el saldo del paréntesis antes de traducir.
      const resto = detail.replace(/^[\d,.]+ XLM/, "").trim().replace(/^\((.*)\)$/, "$1");
      if (resto) assert.notEqual(detalle("en", resto), resto, `sin traducción: ${resto}`);
    }
  });
});

describe("getStatus (GET /api/v1/status) con el componente sponsor", () => {
  const TREASURY = Keypair.random();
  const real = globalThis.fetch;
  const antes = { key: process.env.MONGLI_KEY_SECRET, hot: process.env.MONGLI_TESTNET_SECRET };
  let sponsorResponde: () => Response;

  beforeEach(() => {
    clearCache();
    process.env.MONGLI_KEY_SECRET = ENV.MONGLI_KEY_SECRET;
    process.env.MONGLI_TESTNET_SECRET = TREASURY.secret();
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === `${TESTNET}/accounts/${SPONSOR}`) return sponsorResponde();
      if (url === `${TESTNET}/accounts/${TREASURY.publicKey()}`) return cuenta("5000.0000000");
      if (url.includes("/ledgers")) {
        const closed_at = new Date().toISOString();
        return json(200, { _embedded: { records: [{ sequence: 7, closed_at, protocol_version: 30, base_fee_in_stroops: 100, base_reserve_in_stroops: 5_000_000 }] } });
      }
      if (url.includes("soroban")) return json(200, { jsonrpc: "2.0", id: 1, result: { status: "healthy", latestLedger: 7 } });
      if (url.includes("friendbot")) return json(400, {});
      return json(200, { result: "success", date: "2026-12-24", rates: { MXN: 19.8 } });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = real;
    for (const [k, v] of [["MONGLI_KEY_SECRET", antes.key], ["MONGLI_TESTNET_SECRET", antes.hot]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    clearCache();
  });

  const consulta = async () => {
    const res = await getStatus();
    return { ok: res.ok, sponsor: res.components.find((c) => c.id === "sponsor")!, components: res.components };
  };

  it("saldo sano: aparece al final, todo ok y sin campos internos", async () => {
    sponsorResponde = () => cuenta("10009.9143779");
    const r = await consulta();
    assert.deepEqual(r.components.filter((c) => !c.ok), []);
    assert.equal(r.ok, true);
    assert.equal(r.components.length, 8);
    assert.equal(r.components.at(-1)!.id, "sponsor");
    assert.deepEqual(Object.keys(r.sponsor).sort(), ["detail", "id", "latencyMs", "name", "ok"]);
  });

  it("saldo bajo que aún paga, Horizon con error o cuenta por crear: el componente avisa y el ok general sigue", async () => {
    for (const r of [() => cuenta("500"), () => json(503, {}), () => json(404, {})]) {
      clearCache();
      sponsorResponde = r;
      const s = await consulta();
      assert.equal(s.sponsor.ok, false);
      assert.equal(s.ok, true);
    }
  });

  it("sin saldo para pagar: el ok general sí baja", async () => {
    sponsorResponde = () => cuenta("5");
    const s = await consulta();
    assert.equal(s.sponsor.ok, false);
    assert.equal(s.ok, false);
  });

  it("el ejemplo de la documentación (y del OpenAPI) trae los mismos componentes que la respuesta", async () => {
    const { endpoints } = await import("../src/components/devdocs/spec");
    const ejemplo = endpoints("es").find((e) => e.id === "status")!.response as { components: { id: string }[] };
    sponsorResponde = () => cuenta("5000");
    assert.deepEqual(ejemplo.components.map((c) => c.id), (await consulta()).components.map((c) => c.id));
  });
});

describe("Tarjeta de un componente en /estado", () => {
  const pinta = (lang: "es" | "en", ok: boolean, aviso: boolean, id = "fx_primary") =>
    renderToStaticMarkup(
      createElement(
        IdiomaProvider,
        { lang } as ComponentProps<typeof IdiomaProvider>,
        createElement(ComponentCard, { c: { id, name: id, ok, latencyMs: ok ? 120 : null, detail: "HTTP 503" }, aviso }),
      ),
    );

  it("falla con el servicio en pie: amarillo y sin nada en rojo, en los dos idiomas", () => {
    for (const [lang, etiqueta] of [["es", "Con aviso"], ["en", "Warning"]] as const) {
      const html = pinta(lang, false, true);
      assert.ok(html.includes(etiqueta), `${lang}: falta «${etiqueta}»`);
      assert.match(html, /bg-banana-soft text-banana-fg/);
      assert.doesNotMatch(html, /danger/);
      assert.doesNotMatch(pinta(lang, false, true, "sponsor"), /danger/);
    }
  });

  it("falla que sí tumba el servicio: rojo; y lo que funciona no cambia aunque otro componente avise", () => {
    for (const [lang, falla, bien] of [["es", "Con fallas", "Operando"], ["en", "Failing", "Operational"]] as const) {
      const html = pinta(lang, false, false);
      assert.ok(html.includes(falla));
      assert.match(html, /bg-danger-soft text-danger/);
      assert.ok(pinta(lang, true, true).includes(bien));
      assert.doesNotMatch(pinta(lang, true, true), /danger|bg-banana-soft/);
    }
  });
});
