/* Correcciones de la revisión adversarial (5-dic-2026): largo de webhookUrl normalizada, forma única de
   ramp.order.completed, caché de /evidence, /quote, 501 con el método recibido, SDK (webhookUrl en la rampa
   y evidence()) y el comando de instalación sin marcador. Sin red: Horizon se simula. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { Mongli } from "../packages/mongli-js/src/index";
import { rampCompletedData } from "../src/app/api/v1/ramp/_shared";
import { SDK_INSTALL } from "../src/components/devdocs/sdk/snippets";
import { clearCache } from "../src/lib/server/cache";
import { getAllEvidence } from "../src/lib/server/evidence";
import { ApiError } from "../src/lib/server/http";
import { createOrder, ORDER_TOKEN_MAX_LENGTH, verifyOrderToken, WEBHOOK_URL_MAX_LENGTH } from "../src/lib/server/orders";
import { parseQuoteRequest, quoteWarnings } from "../src/lib/server/quote";
import type { Settlement, SettlementDeps } from "../src/lib/server/settlement";
import { buildSampleEvent } from "../src/lib/server/webhooks";
import { REPO_URL } from "../src/lib/site";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();
const APP = "app_revisionFix01";
const TESTNET = "https://horizon-testnet.stellar.org";

const baseOrder = {
  amountMxn: 500,
  asset: "USDC" as const,
  amountOut: 25.12,
  xlmPerUsdc: 5.1,
  usdMxn: 19.76,
  feesMxn: 3.5,
  dest: DEST,
};

beforeEach(() => clearCache());

describe("1 · webhookUrl: el largo se mide ya normalizada y el token siempre se puede verificar", () => {
  it("la reproducción de la revisión (é × 150) crece al normalizar por encima del máximo", () => {
    const raw = "https://example.com/" + "é".repeat(150);
    assert.ok(raw.length <= WEBHOOK_URL_MAX_LENGTH, "la URL original pasa el primer filtro");
    const normalized = new URL(raw).toString();
    assert.ok(normalized.length > WEBHOOK_URL_MAX_LENGTH, `normalizada mide ${normalized.length}: la ruta responde 400 invalid_webhook_url`);
  });

  it("con la URL más larga permitida (320 ya normalizada) el token cabe y se verifica", () => {
    const url = "https://hooks.example.com/" + "a".repeat(WEBHOOK_URL_MAX_LENGTH - "https://hooks.example.com/".length);
    assert.equal(url.length, WEBHOOK_URL_MAX_LENGTH);
    const { token } = createOrder(SECRET, { ...baseOrder, webhookUrl: url, app: APP }, T0);
    assert.ok(token.length <= ORDER_TOKEN_MAX_LENGTH, `token de ${token.length} caracteres`);
    const info = verifyOrderToken(token, SECRET, T0 + 1000);
    assert.ok(info.ok);
    assert.equal(info.ok && info.order.webhookUrl, url);
  });

  it("crear y verificar usan el mismo límite: una URL de 321 no se acepta en el token", () => {
    const url = "https://hooks.example.com/" + "a".repeat(WEBHOOK_URL_MAX_LENGTH + 1 - "https://hooks.example.com/".length);
    const { token } = createOrder(SECRET, { ...baseOrder, webhookUrl: url, app: APP }, T0);
    const info = verifyOrderToken(token, SECRET, T0 + 1000);
    assert.equal(info.ok, false);
  });
});

describe("2 · ramp.order.completed: el evento real tiene la misma forma que el ejemplo", () => {
  const settlement: Settlement = {
    orderId: "onr_test_aqgdrf2b7zqf",
    memo: "mongli:onr_test_aqgdrf2b7zqf",
    hash: "a".repeat(64),
    ledger: 7000,
    createdAt: new Date(T0 + 60_000).toISOString(),
    to: DEST,
    asset: "USDC",
    amount: "25.1200000",
    sourceAmountXlm: "5.0000000",
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}`,
  };
  const { payload } = createOrder(SECRET, { ...baseOrder, webhookUrl: "https://hooks.example.com/x", app: APP }, T0, "onr_test_aqgdrf2b7zqf");
  const hot = { publicKey: HOT.publicKey(), horizon: TESTNET } as Parameters<typeof rampCompletedData>[2];

  it("mismas llaves (y mismos tipos) en data, salvo app y livemode que agrega el envío", () => {
    const sample = buildSampleEvent("ramp.order.completed", APP, T0).data as Record<string, unknown>;
    const real = rampCompletedData(payload, settlement, hot) as Record<string, unknown>;
    const { app: _a, livemode: _l, ...sampleRest } = sample;
    void _a;
    void _l;
    assert.deepEqual(Object.keys(real).sort(), Object.keys(sampleRest).sort());
    for (const k of ["source", "destination", "settlement"]) {
      assert.deepEqual(Object.keys(real[k] as object).sort(), Object.keys(sampleRest[k] as object).sort(), k);
    }
  });

  it("un receptor hecho con el ejemplo lee destination.amount, el hash y los avisos en el evento real", () => {
    const real = rampCompletedData(payload, settlement, hot);
    assert.equal(real.destination.amount, "25.1200000");
    assert.equal(real.destination.asset, "USDC");
    assert.equal(real.destination.address, DEST);
    assert.equal(real.settlement?.hash, "a".repeat(64));
    assert.equal(real.completedAt, settlement.createdAt);
    assert.equal(real.simulated, false, "el evento real no es de ejemplo");
    assert.equal(real.simulatedDeposit, true, "el SPEI sí es simulado");
    assert.equal(real.id, "onr_test_aqgdrf2b7zqf");
    const sample = buildSampleEvent("ramp.order.completed", APP, T0).data;
    assert.match(String(sample.id), /^onr_test_[a-z2-9]{12}$/, "el ejemplo usa el mismo prefijo de id que la API");
  });
});

describe("8 · /evidence: una sola lectura de Horizon para cualquier ?limit=", () => {
  function deps() {
    let requests = 0;
    const src = new Account(HOT.publicKey(), "100");
    const tx = new TransactionBuilder(src, { fee: "100", networkPassphrase: Networks.TESTNET })
      .setTimeout(0)
      .addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "1" }))
      .addMemo(Memo.text("mongli:onr_test_aqgdrf2b7zqf"))
      .build();
    tx.sign(HOT);
    const record = {
      hash: Buffer.from(tx.hash()).toString("hex"),
      ledger: 1,
      created_at: new Date(T0).toISOString(),
      source_account: HOT.publicKey(),
      successful: true,
      memo_type: "text",
      memo: "mongli:onr_test_aqgdrf2b7zqf",
      envelope_xdr: tx.toXDR(),
    };
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    const d: SettlementDeps = {
      env: { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "test" } as NodeJS.ProcessEnv,
      now: () => T0,
      sleep: async () => {},
      persistSecret: async () => {},
      fetch: (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.startsWith("https://horizon.stellar.org/accounts/")) return new Response("{}", { status: 404 });
        if (url.includes("/transactions")) {
          requests++;
          return json({ _embedded: { records: [record, record, record] } });
        }
        return json({ id: HOT.publicKey(), sequence: "1", balances: [{ asset_type: "native", balance: "5000" }] });
      }) as typeof fetch,
    };
    return { d, count: () => requests };
  }

  it("limit 1, 2 y 50 comparten la caché; cada uno recibe sus items", async () => {
    const h = deps();
    const a = await getAllEvidence(1, h.d);
    const b = await getAllEvidence(2, h.d);
    const c = await getAllEvidence(50, h.d);
    assert.equal(h.count(), 1, "variar ?limit= no vuelve a leer Horizon");
    assert.equal(a.items.length, 1);
    assert.equal(b.items.length, 2);
    assert.equal(c.items.length, 3);
    assert.equal(a.counts.total, 3, "los conteos no dependen de limit");
  });
});

describe("10 · /quote y 501", () => {
  it("amount=500&amountMxn=500.0 es el mismo monto: no hay conflicto", () => {
    const req = parseQuoteRequest(new URLSearchParams("amount=500&amountMxn=500.0&to=USDC"));
    assert.equal(req.direction, "onramp");
    assert.equal(req.direction === "onramp" && req.amountMxn, 500);
  });

  it("valores distintos siguen en 400 conflicting_amount", () => {
    assert.throws(
      () => parseQuoteRequest(new URLSearchParams("amount=500&amountMxn=600")),
      (e: unknown) => e instanceof ApiError && e.code === "conflicting_amount" && e.status === 400,
    );
  });

  it("en el retiro, amountMxn aparece en warnings (no se ignora en silencio)", () => {
    const params = new URLSearchParams("from=USDC&to=MXN&amount=25&amountMxn=500");
    const req = parseQuoteRequest(params);
    assert.equal(req.direction, "offramp");
    const w = quoteWarnings(params, req.direction);
    assert.ok(w.some((x) => x.includes("amountMxn")), JSON.stringify(w));
    assert.deepEqual(quoteWarnings(new URLSearchParams("amount=500&amountMxn=500"), "onramp"), []);
  });

  it("GET a un endpoint beta que es POST: el 501 dice el método recibido y el planeado", async () => {
    const mod = await import("../src/app/api/v1/[[...slug]]/route");
    const res = await mod.GET(new Request("http://localhost/api/v1/customers", { headers: { "x-real-ip": "192.0.2.91" } }), {
      params: Promise.resolve({ slug: ["customers"] }),
    });
    assert.equal(res.status, 501);
    const body = (await res.json()) as { error: { message: string } };
    assert.match(body.error.message, /recibimos GET/);
    assert.match(body.error.message, /\(POST, beta/);
    assert.doesNotMatch(body.error.message, /^POST \/api/);
  });
});

describe("3 y 4 · SDK y documentación del SDK", () => {
  it("ramp.orders.create con webhookUrl manda la sk_test y el campo; sin webhookUrl también la manda, si la hay", async () => {
    const calls: { headers: Headers; body: unknown; url: string }[] = [];
    const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ ok: true, id: "onr_test_aqgdrf2b7zqf" }), { status: 201, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const SK = "sk_test_eyJ2IjoxLCJhcHAiOiJhcHBfcHJ1ZWJhIn0.firmaFalsa";
    const m = new Mongli({ apiKey: SK, fetch: fetchFn });
    await m.ramp.orders.create({ amountMxn: "200", asset: "XLM", destination: DEST, webhookUrl: "https://hooks.example.com/mongli" });
    await m.ramp.orders.create({ amountMxn: "200", asset: "XLM", destination: DEST });
    assert.equal(calls[0].headers.get("authorization"), `Bearer ${SK}`);
    assert.deepEqual(calls[0].body, { amountMxn: "200", asset: "XLM", destination: DEST, webhookUrl: "https://hooks.example.com/mongli" });
    assert.equal(calls[1].headers.get("authorization"), `Bearer ${SK}`);
    assert.deepEqual(calls[1].body, { amountMxn: "200", asset: "XLM", destination: DEST });
  });

  it("ramp.orders.create con webhookUrl y sin sk_test falla antes de salir a la red", async () => {
    let called = false;
    const m = new Mongli({ fetch: (async () => ((called = true), new Response("{}"))) as unknown as typeof fetch });
    await assert.rejects(m.ramp.orders.create({ amountMxn: "200", destination: DEST, webhookUrl: "https://hooks.example.com/x" }), /sk_test_/);
    assert.equal(called, false);
  });

  it("mongli.evidence() llama GET /api/v1/evidence con limit", async () => {
    const urls: string[] = [];
    const m = new Mongli({
      fetch: (async (input: string | URL | Request) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ ok: true, counts: { total: 0 } }), { status: 200, headers: { "content-type": "application/json" } });
      }) as typeof fetch,
    });
    await m.evidence({ limit: 20 });
    await m.evidence();
    assert.equal(new URL(urls[0]).pathname, "/api/v1/evidence");
    assert.equal(new URL(urls[0]).searchParams.get("limit"), "20");
    assert.equal(new URL(urls[1]).search, "");
    await assert.rejects(m.evidence({ limit: 500 }), /limit/);
  });

  it("sin REPO_URL el comando de instalación no muestra git clone ni un marcador", () => {
    if (REPO_URL) {
      assert.match(SDK_INSTALL, new RegExp(`git clone ${REPO_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
      return;
    }
    assert.doesNotMatch(SDK_INSTALL, /git clone/);
    assert.doesNotMatch(SDK_INSTALL, /<URL|\[REPO/);
    assert.match(SDK_INSTALL, /\/en#quickstart/);
  });
});
