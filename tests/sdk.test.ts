/**
 * Pruebas del SDK de TypeScript (packages/mongli-js) con fetch simulado: no sale nada a la red.
 * La verificación de webhooks se compara contra firmas hechas con el código del servidor
 * (src/lib/server/webhooks.ts), para garantizar que los dos usan el mismo algoritmo.
 */

import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { readFileSync } from "node:fs";
import {
  DEFAULT_BASE_URL,
  DEFAULT_MOVEMENT_TIMEOUT_MS,
  DEFAULT_TIMEOUT_MS,
  SDK_VERSION,
  Mongli,
  MongliError,
  parseErrorBody,
  signWebhook as sdkSign,
  verifyWebhook as sdkVerify,
  walletProofText as sdkProofText,
  WebhookVerificationError,
} from "../packages/mongli-js/src/index";
import { SDK_VERSION as DOCS_SDK_VERSION } from "../src/components/devdocs/sdk/snippets";
import { walletProofText } from "../src/lib/ramp-wallet";
import { deriveWebhookSecret, signWebhook as serverSign, verifyWebhook as serverVerify } from "../src/lib/server/webhooks";
import { errorCodes } from "../src/components/devdocs/spec";

const SK = "sk_test_eyJ2IjoxLCJhcHAiOiJhcHBfcHJ1ZWJhIn0.firmaFalsa";
const PK = "pk_test_eyJ2IjoxLCJhcHAiOiJhcHBfcHJ1ZWJhIn0.firmaFalsa";
const G = "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown; signal?: AbortSignal | null };
type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; raw?: string };

/** fetch falso: guarda cada llamada y responde con la cola (la última se repite). */
function fakeFetch(replies: (Reply | ((call: Call) => Reply | Promise<Reply>))[]) {
  const calls: Call[] = [];
  const fn = async (input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
    const call: Call = {
      url: String(input),
      method: init?.method ?? "GET",
      headers,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      signal: init?.signal,
    };
    calls.push(call);
    const next = replies[Math.min(calls.length - 1, replies.length - 1)];
    const r = typeof next === "function" ? await next(call) : next;
    const text = r.raw ?? (r.body === undefined ? "" : JSON.stringify(r.body));
    return new Response(text, { status: r.status ?? 200, headers: { "content-type": "application/json", ...(r.headers ?? {}) } });
  };
  return { fetch: fn as typeof fetch, calls };
}

const ok = (body: unknown = { ok: true }): Reply => ({ status: 200, body });
const apiError = (status: number, code: string, message: string, headers?: Record<string, string>): Reply => ({
  status,
  body: { error: { code, message } },
  headers,
});

async function rejects(p: Promise<unknown>, check: (e: MongliError) => void) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof MongliError, `se esperaba MongliError y llegó ${String(e)}`);
    check(e);
    return true;
  });
}

const HASH = "ab".repeat(32);
const PAY_ID = `pay_${HASH}`;
const CLM_ID = `clm_${HASH}`;
const PAYMENT = {
  ok: true,
  object: "payment",
  mode: "test",
  network: "testnet",
  real: true,
  id: PAY_ID,
  status: "completed",
  asset: "XLM",
  amount: "10.0000000",
  destination: G,
  operation: "payment",
  hash: HASH,
  explorerUrl: `https://stellar.expert/explorer/testnet/tx/${HASH}`,
};

describe("SDK · configuración", () => {
  it("la versión coincide en package.json, el código y la documentación", () => {
    const pkg = JSON.parse(readFileSync(new URL("../packages/mongli-js/package.json", import.meta.url), "utf8"));
    assert.equal(pkg.name, "@mongli-mou/sdk");
    assert.equal(pkg.license, "Apache-2.0");
    assert.deepEqual(pkg.dependencies ?? {}, {}, "sin dependencias de runtime");
    assert.equal(SDK_VERSION, pkg.version);
    assert.equal(DOCS_SDK_VERSION, pkg.version);
  });

  it("usa la URL pública por omisión y normaliza baseUrl", () => {
    assert.equal(new Mongli().baseUrl, DEFAULT_BASE_URL);
    assert.equal(new Mongli({ baseUrl: "http://localhost:3017" }).baseUrl, "http://localhost:3017/api/v1");
    assert.equal(new Mongli({ baseUrl: "https://ejemplo.mx/api/v1/" }).baseUrl, "https://ejemplo.mx/api/v1");
  });

  it("rechaza http fuera de localhost (la llave viajaría en claro)", () => {
    assert.throws(() => new Mongli({ baseUrl: "http://ejemplo.mx" }), (e: MongliError) => e.code === "insecure_base_url");
  });

  it("rechaza llaves live: todo es testnet", () => {
    assert.throws(() => new Mongli({ apiKey: "sk_live_abc" }), (e: MongliError) => e.code === "live_key_rejected" && e.status === 0);
    assert.throws(() => new Mongli({ apiKey: "pk_live_abc" }), (e: MongliError) => e.code === "live_key_rejected");
    assert.throws(() => new Mongli({ apiKey: "hola" }), (e: MongliError) => e.code === "invalid_api_key");
  });

  it("lee MONGLI_SECRET_KEY del entorno si no se pasa apiKey", () => {
    const prev = process.env.MONGLI_SECRET_KEY;
    process.env.MONGLI_SECRET_KEY = SK;
    try {
      assert.equal(new Mongli().keyKind, "secret");
    } finally {
      if (prev === undefined) delete process.env.MONGLI_SECRET_KEY;
      else process.env.MONGLI_SECRET_KEY = prev;
    }
  });
});

describe("SDK · navegador", () => {
  const g = globalThis as { window?: unknown };
  afterEach(() => {
    delete g.window;
  });

  it("lanza un error claro si detecta window y la llave es sk_", () => {
    g.window = { document: {} };
    assert.throws(
      () => new Mongli({ apiKey: SK }),
      (e: MongliError) => e.code === "secret_key_in_browser" && /navegador/.test(e.message),
    );
  });

  it("permite pk_ en el navegador y la manda donde la API la acepta", async () => {
    g.window = { document: {} };
    const f = fakeFetch([ok({ ok: true, clabe: "002180012345678906" })]);
    const m = new Mongli({ apiKey: PK, fetch: f.fetch });
    await m.verify.clabe("002180012345678906");
    assert.equal(f.calls[0].headers.authorization, `Bearer ${PK}`);
  });

  it("con pk_ no llama endpoints privados (error local, sin red)", async () => {
    const f = fakeFetch([ok()]);
    const m = new Mongli({ apiKey: PK, fetch: f.fetch });
    await rejects(m.me(), (e) => assert.equal(e.code, "publishable_key_not_allowed"));
    await rejects(m.payments.create({ destination: G, asset: "XLM", amount: "1" }), (e) => assert.equal(e.code, "publishable_key_not_allowed"));
    assert.equal(f.calls.length, 0);
  });

  it("también en un Web Worker: una sk_ se rechaza", () => {
    // Revisión: con WorkerGlobalScope e importScripts (un Worker del navegador), la sk_test se aceptaba.
    const w = globalThis as { WorkerGlobalScope?: unknown; importScripts?: unknown };
    w.WorkerGlobalScope = function WorkerGlobalScope() {};
    w.importScripts = () => {};
    try {
      assert.throws(() => new Mongli({ apiKey: SK }), (e: MongliError) => e.code === "secret_key_in_browser");
      assert.equal(new Mongli({ apiKey: PK }).keyKind, "publishable");
    } finally {
      delete w.WorkerGlobalScope;
      delete w.importScripts;
    }
    // Sin importScripts (Node, Cloudflare Workers, Deno) sigue siendo servidor.
    assert.equal(new Mongli({ apiKey: SK }).keyKind, "secret");
  });

  it("React Native y Expo (navigator.product = ReactNative, sin document): una sk_ se rechaza y no se lee el entorno", () => {
    // Auditoría clientes-6: en una app móvil existe window pero no document, y la sk_test pasaba sin aviso.
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const prev = process.env.MONGLI_SECRET_KEY;
    Object.defineProperty(globalThis, "navigator", { value: { product: "ReactNative" }, configurable: true, writable: true });
    g.window = {};
    process.env.MONGLI_SECRET_KEY = SK;
    try {
      assert.throws(() => new Mongli({ apiKey: SK }), (e: MongliError) => e.code === "secret_key_in_browser" && /React Native/.test(e.message));
      assert.equal(new Mongli().keyKind, null, "en una app no se toma la sk_test del entorno");
      assert.equal(new Mongli({ apiKey: PK }).keyKind, "publishable");
    } finally {
      if (original) Object.defineProperty(globalThis, "navigator", original);
      else delete (globalThis as { navigator?: unknown }).navigator;
      if (prev === undefined) delete process.env.MONGLI_SECRET_KEY;
      else process.env.MONGLI_SECRET_KEY = prev;
    }
    assert.equal(new Mongli({ apiKey: SK }).keyKind, "secret", "de vuelta en Node es servidor");
  });

  it("Electron: la ventana (renderer) rechaza una sk_; el proceso principal no", () => {
    const versions = Object.getOwnPropertyDescriptor(process, "versions")!;
    const p = process as unknown as { type?: string };
    Object.defineProperty(process, "versions", { ...versions, value: { ...process.versions, electron: "33.0.0" } });
    try {
      p.type = "renderer";
      assert.throws(() => new Mongli({ apiKey: SK }), (e: MongliError) => e.code === "secret_key_in_browser");
      p.type = "browser"; // así llama Electron a su proceso principal
      assert.equal(new Mongli({ apiKey: SK }).keyKind, "secret");
    } finally {
      delete p.type;
      Object.defineProperty(process, "versions", versions);
    }
  });

  it("sin llave, los endpoints privados fallan antes de salir a la red", async () => {
    const prev = process.env.MONGLI_SECRET_KEY;
    delete process.env.MONGLI_SECRET_KEY;
    try {
      const f = fakeFetch([ok()]);
      await rejects(new Mongli({ fetch: f.fetch }).webhooks.secret(), (e) => assert.equal(e.code, "missing_api_key"));
      assert.equal(f.calls.length, 0);
    } finally {
      if (prev !== undefined) process.env.MONGLI_SECRET_KEY = prev;
    }
  });
});

describe("SDK · cabeceras y rutas", () => {
  it("verify.* manda JSON, la llave y el cliente", async () => {
    const f = fakeFetch([ok({ ok: true })]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch, baseUrl: "http://localhost:3017" });
    await m.verify.email("ana@ejemplo.mx");
    await m.verify.rfc("GODE561231GR8");
    await m.verify.curp("GODE561231MDFMZM01");
    await m.verify.stellar(G);
    const [email, rfc, curp, stellar] = f.calls;
    assert.equal(email.url, "http://localhost:3017/api/v1/verify/email");
    assert.equal(email.method, "POST");
    assert.equal(email.headers["content-type"], "application/json");
    assert.equal(email.headers.authorization, `Bearer ${SK}`);
    assert.match(email.headers["x-mongli-client"], /^mongli-js\/\d+\.\d+\.\d+$/);
    assert.equal(email.headers["idempotency-key"], undefined, "verificar no mueve dinero");
    assert.deepEqual(email.body, { email: "ana@ejemplo.mx" });
    assert.deepEqual(rfc.body, { rfc: "GODE561231GR8" });
    assert.deepEqual(curp.body, { curp: "GODE561231MDFMZM01" });
    assert.deepEqual(stellar.body, { address: G, network: "testnet" });
  });

  it("quote arma la query de depósito y de retiro con montos en texto", async () => {
    const f = fakeFetch([ok({ ok: true, direction: "onramp" })]);
    const m = new Mongli({ fetch: f.fetch });
    await m.quote({ amount: "500", to: "XLM" });
    await m.quote({ amount: "25.50", from: "USDC" });
    assert.equal(new URL(f.calls[0].url).search, "?amount=500&to=XLM");
    assert.equal(new URL(f.calls[1].url).search, "?from=USDC&to=MXN&amount=25.50");
    assert.equal(f.calls[0].method, "GET");
    await rejects(m.quote({ amount: 500 as unknown as string }), (e) => assert.equal(e.code, "invalid_amount"));
  });

  it("los endpoints públicos no reciben la llave", async () => {
    const f = fakeFetch([ok()]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    await m.keys.create();
    await m.status();
    await m.network();
    await m.ramp.evidence();
    for (const c of f.calls) assert.equal(c.headers.authorization, undefined, c.url);
    assert.deepEqual(
      f.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`),
      ["POST /api/v1/keys", "GET /api/v1/status", "GET /api/v1/network", "GET /api/v1/ramp/evidence"],
    );
  });

  it("me y webhooks.secret, test y deliveries llevan la sk_test", async () => {
    const f = fakeFetch([ok()]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    await m.me();
    await m.webhooks.secret();
    await m.webhooks.test({ url: "https://tuapp.mx/webhooks", type: "ramp.order.completed" });
    await m.webhooks.deliveries();
    await m.webhooks.deliveries({ order: "onr_test_aqgdrf2b7zqf" });
    assert.match(f.calls[3].url, /\/webhooks\/deliveries$/);
    assert.match(f.calls[4].url, /\/webhooks\/deliveries\?order=onr_test_aqgdrf2b7zqf$/);
    for (const c of f.calls) assert.equal(c.headers.authorization, `Bearer ${SK}`);
    assert.deepEqual(f.calls[2].body, { url: "https://tuapp.mx/webhooks", type: "ramp.order.completed" });
  });

  it("ramp.orders: monto en texto, token en encabezado (no en la URL)", async () => {
    const f = fakeFetch([ok({ ok: true, id: "onr_test_aqgdrf2b7zqf", token: "ord_x" })]);
    const m = new Mongli({ fetch: f.fetch });
    await m.ramp.orders.create({ amountMxn: "200.00", asset: "XLM", destination: G });
    await m.ramp.orders.get("onr_test_aqgdrf2b7zqf", "ord_abc");
    await m.ramp.orders.simulateDeposit("onr_test_aqgdrf2b7zqf", "ord_abc");
    const [create, get, simulate] = f.calls;
    assert.deepEqual(create.body, { amountMxn: "200.00", asset: "XLM", destination: G });
    assert.match(create.headers["idempotency-key"], /^[0-9a-f-]{36}$/, "repetir la creación no debe crear otra orden");
    assert.equal(new URL(get.url).pathname, "/api/v1/ramp/orders/onr_test_aqgdrf2b7zqf");
    assert.equal(new URL(get.url).search, "");
    assert.equal(get.headers["x-order-token"], "ord_abc");
    assert.equal(new URL(simulate.url).pathname, "/api/v1/ramp/orders/onr_test_aqgdrf2b7zqf/simulate-deposit");
    assert.deepEqual(simulate.body, { token: "ord_abc" });
    assert.match(simulate.headers["idempotency-key"], /^[0-9a-f-]{36}$/, "simular liquida en testnet: lleva Idempotency-Key");
  });

  it("Etherfuse: provider, registro de wallet, cancelar y cotizar", async () => {
    const f = fakeFetch([ok({ ok: true, id: "onr_test_aqgdrf2b7zqf", token: "ord_x" })]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    await m.ramp.orders.create({ amountMxn: "200", destination: G });
    await m.ramp.orders.create({ amountMxn: "200", destination: G, provider: "etherfuse_sandbox" });
    await m.ramp.wallets.register({ address: G, signature: "ZmlybWE=" });
    await m.ramp.orders.cancel("onr_test_aqgdrf2b7zqf", "ord_abc");
    await m.quote({ amount: "200", provider: "etherfuse_sandbox" });
    const [sinProvider, conProvider, wallet, cancel, quote] = f.calls;
    assert.deepEqual(sinProvider.body, { amountMxn: "200", asset: "USDC", destination: G }, "sin provider decide la API");
    assert.deepEqual(conProvider.body, { amountMxn: "200", asset: "USDC", destination: G, provider: "etherfuse_sandbox" });
    assert.equal(new URL(wallet.url).pathname, "/api/v1/ramp/wallets");
    assert.deepEqual(wallet.body, { address: G, signature: "ZmlybWE=" });
    assert.equal(new URL(cancel.url).pathname, "/api/v1/ramp/orders/onr_test_aqgdrf2b7zqf/cancel");
    assert.deepEqual(cancel.body, { token: "ord_abc" });
    for (const c of [sinProvider, conProvider, wallet]) assert.equal(c.headers.authorization, `Bearer ${SK}`, "Etherfuse pide la llave de la app");
    assert.equal(cancel.headers.authorization, undefined, "cancelar solo usa el token de la orden");
    assert.deepEqual(Object.fromEntries(new URL(quote.url).searchParams), { amount: "200", to: "USDC", provider: "etherfuse_sandbox" });

    const enviadas = f.calls.length;
    const semilla = "S".padEnd(56, "A");
    await rejects(m.ramp.wallets.register({ address: semilla, signature: "x" }), (e) => assert.equal(e.code, "secret_key_detected"));
    await rejects(m.ramp.wallets.register({ address: G, signature: semilla }), (e) => assert.equal(e.code, "secret_key_detected"));
    await rejects(m.ramp.orders.create({ amountMxn: "200", destination: G, provider: "etherfuse" as "self_test" }), (e) => assert.equal(e.code, "invalid_provider"));
    await rejects(m.quote({ amount: "20", from: "USDC", provider: "etherfuse_sandbox" } as never), (e) => assert.equal(e.code, "provider_asset_not_supported"));
    assert.equal(f.calls.length, enviadas);
  });

  it("walletProofText es el mismo texto que comprueba el servidor", () => {
    assert.equal(sdkProofText(G), walletProofText(G));
  });

  it("valida antes de salir a la red", async () => {
    const f = fakeFetch([ok()]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    await rejects(m.ramp.orders.create({ amountMxn: 500 as unknown as string, destination: G }), (e) => {
      assert.equal(e.code, "invalid_amount");
      assert.match(e.message, /texto/);
    });
    await rejects(m.ramp.orders.create({ amountMxn: "500.123", destination: G }), (e) => assert.equal(e.code, "invalid_amount"));
    await rejects(m.payments.create({ destination: G, asset: "XLM", amount: "0.00" }), (e) => assert.equal(e.code, "invalid_amount"));
    await rejects(m.payments.create({ destination: G, asset: "BTC" as "XLM", amount: "1" }), (e) => assert.equal(e.code, "invalid_asset"));
    await rejects(m.ramp.orders.get("onr_test_aqgdrf2b7zqf", "abc"), (e) => assert.equal(e.code, "invalid_order_token"));
    await rejects(
      m.ramp.orders.create({ amountMxn: "500", destination: "S".padEnd(56, "A") }),
      (e) => assert.equal(e.code, "secret_key_detected"),
    );
    // Revisión: verify.stellar mandaba la semilla S… a la red y el servidor respondía 400 cuando ya había viajado.
    await rejects(m.verify.stellar("S".padEnd(56, "A")), (e) => assert.equal(e.code, "secret_key_detected"));
    await rejects(m.verify.stellar(` ${"s".padEnd(56, "a")} `), (e) => assert.equal(e.code, "secret_key_detected"));
    // Retiro en USDC: hasta 2 decimales, como el servidor (antes el SDK dejaba pasar 7 y el servidor respondía 400).
    await rejects(m.quote({ amount: "25.1234567", from: "USDC" }), (e) => assert.equal(e.code, "invalid_amount"));
    assert.equal(f.calls.length, 0);
  });
});

describe("SDK · idempotencia", () => {
  it("payments.create genera una Idempotency-Key UUID distinta en cada llamada", async () => {
    const f = fakeFetch([ok(PAYMENT)]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    const pago = await m.payments.create({ destination: G, asset: "XLM", amount: "10.00" });
    await m.payments.create({ destination: G, asset: "XLM", amount: "10.00", webhookUrl: "https://tuapp.mx/hook" });
    assert.equal(pago.id, PAY_ID);
    assert.equal(pago.replayed, false);
    assert.equal(f.calls[0].url, `${DEFAULT_BASE_URL}/payments`);
    assert.deepEqual(f.calls[0].body, { destination: G, asset: "XLM", amount: "10.00" });
    assert.deepEqual(f.calls[1].body, { destination: G, asset: "XLM", amount: "10.00", webhookUrl: "https://tuapp.mx/hook" });
    const [k1, k2] = f.calls.map((c) => c.headers["idempotency-key"]);
    assert.match(k1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(k1, k2);
  });

  it("respeta la Idempotency-Key propia y la valida", async () => {
    const f = fakeFetch([ok(PAYMENT)]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    await m.payments.create({ destination: G, asset: "USDC", amount: "1.5" }, { idempotencyKey: "pedido 123" });
    assert.equal(f.calls[0].headers["idempotency-key"], "pedido 123", "como el servidor: espacios solo en medio");
    for (const bad of [" pedido", "pedido ", "ñandú", "", "x".repeat(256)]) {
      await rejects(m.payments.create({ destination: G, asset: "USDC", amount: "1" }, { idempotencyKey: bad }), (e) =>
        assert.equal(e.code, "invalid_idempotency_key"),
      );
    }
    await rejects(m.payments.get(PAY_ID, { idempotencyKey: "k" }), (e) => assert.equal(e.code, "invalid_idempotency_key"));
    assert.equal(f.calls.length, 1);
  });

  it("una respuesta repetida (Idempotent-Replayed) se marca con replayed: true", async () => {
    const f = fakeFetch([{ status: 200, body: PAYMENT, headers: { "Idempotent-Replayed": "true" } }]);
    const pago = await new Mongli({ apiKey: SK, fetch: f.fetch }).payments.create({ destination: G, asset: "XLM", amount: "10" });
    assert.equal(pago.replayed, true);
  });

  it("claims.create lleva Idempotency-Key y claims/payments.get usan la sk_test", async () => {
    const f = fakeFetch([{ status: 201, body: { ok: true, object: "claim", id: CLM_ID, status: "pending" } }]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch });
    const saldo = await m.claims.create({ destination: G, asset: "XLM", amount: "5", expiresInDays: 3 });
    assert.equal(saldo.status, "pending");
    await m.claims.get(CLM_ID);
    await m.payments.get(PAY_ID);
    assert.equal(new URL(f.calls[0].url).pathname, "/api/v1/claims");
    assert.deepEqual(f.calls[0].body, { destination: G, asset: "XLM", amount: "5", expiresInDays: 3 });
    assert.ok(f.calls[0].headers["idempotency-key"]);
    assert.equal(new URL(f.calls[1].url).pathname, `/api/v1/claims/${CLM_ID}`);
    assert.equal(new URL(f.calls[2].url).pathname, `/api/v1/payments/${PAY_ID}`);
    for (const c of f.calls) assert.equal(c.headers.authorization, `Bearer ${SK}`);
    assert.equal(f.calls[1].headers["idempotency-key"], undefined);
    await rejects(m.claims.create({ destination: G, asset: "XLM", amount: "5", expiresInDays: 31 }), (e) =>
      assert.equal(e.code, "invalid_expires_in_days"),
    );
  });

  it("los ids se codifican en la ruta", async () => {
    const f = fakeFetch([ok()]);
    await new Mongli({ apiKey: SK, fetch: f.fetch }).payments.get("../me");
    assert.equal(new URL(f.calls[0].url).pathname, "/api/v1/payments/..%2Fme");
  });
});

describe("SDK · contrato de errores de /payments (auditoría clientes-5)", () => {
  type Examples = Record<string, { value: { error: { code: string } } }>;
  const openapi = JSON.parse(readFileSync("public/openapi.json", "utf8"));
  const codes = (path: string, status: string) =>
    Object.values((openapi.paths[path].post.responses[status]?.content["application/json"].examples ?? {}) as Examples).map((x) => x.value.error.code);

  it("POST /payments documenta no_trustline y trustline_full como 400 (revisión previa) y como 409 (la red rechaza el envío)", () => {
    for (const status of ["400", "409"]) {
      assert.ok(codes("/payments", status).includes("no_trustline"), `${status} no_trustline`);
      assert.ok(codes("/payments", status).includes("trustline_full"), `${status} trustline_full`);
    }
    // /claims no necesita trustline para crear el saldo.
    assert.ok(!codes("/claims", "409").includes("no_trustline"));
    assert.ok(!codes("/claims", "400").includes("no_trustline"));
  });

  it("los 503 de la cuenta caliente aparecen en pagos, saldos reclamables y simulate-deposit", () => {
    for (const path of ["/payments", "/claims", "/ramp/orders/{id}/simulate-deposit"]) {
      for (const code of ["friendbot_unavailable", "mainnet_account_rejected"]) assert.ok(codes(path, "503").includes(code), `${path} ${code}`);
    }
  });

  it("la tabla de errores (ES y EN) tiene el 409 no_trustline · trustline_full", () => {
    for (const lang of ["es", "en"] as const) {
      const row = errorCodes(lang).find((e) => e.http === 409 && e.code === "no_trustline · trustline_full");
      assert.ok(row, lang);
      assert.match(row.when, lang === "es" ? /code, no con el status/ : /code, not the status/);
    }
  });
});

describe("SDK · errores", () => {
  it("entiende el formato actual { error: { code, message } }", async () => {
    const f = fakeFetch([apiError(400, "invalid_clabe_format", "La CLABE debe tener exactamente 18 dígitos (solo números).")]);
    await rejects(new Mongli({ fetch: f.fetch }).verify.clabe("123"), (e) => {
      assert.equal(e.status, 400);
      assert.equal(e.code, "invalid_clabe_format");
      assert.equal(e.message, "La CLABE debe tener exactamente 18 dígitos (solo números).");
      assert.equal(e.detail, e.message);
      assert.deepEqual(e.toProblem(), {
        type: "about:blank",
        title: "Solicitud inválida",
        status: 400,
        detail: "La CLABE debe tener exactamente 18 dígitos (solo números).",
        code: "invalid_clabe_format",
      });
    });
  });

  it("entiende RFC 9457 (application/problem+json)", async () => {
    const problem = {
      type: "https://mongli-mou.vercel.app/errors/idempotency_mismatch",
      title: "Idempotency-Key reusada",
      status: 422,
      detail: "Reusaste una Idempotency-Key con un cuerpo distinto.",
      instance: "/api/v1/payments",
    };
    const f = fakeFetch([{ status: 422, body: problem, headers: { "content-type": "application/problem+json" } }]);
    await rejects(new Mongli({ apiKey: SK, fetch: f.fetch }).payments.create({ destination: G, asset: "XLM", amount: "1" }), (e) => {
      assert.equal(e.status, 422);
      assert.equal(e.code, "idempotency_mismatch", "sin `code`, se toma del último segmento de `type`");
      assert.equal(e.title, "Idempotency-Key reusada");
      assert.equal(e.instance, "/api/v1/payments");
      assert.ok(e.idempotencyKey);
    });
    assert.equal(f.calls.length, 1, "un 422 no se reintenta");
    assert.equal(parseErrorBody(409, { type: "about:blank", title: "x", detail: "y", code: "idempotency_in_progress" }).code, "idempotency_in_progress");
  });

  it("un error sin JSON da http_<status> y un mensaje en español", async () => {
    const f = fakeFetch([{ status: 404, raw: "<html>no</html>", headers: { "content-type": "text/html" } }]);
    await rejects(new Mongli({ fetch: f.fetch }).status(), (e) => {
      assert.equal(e.code, "http_404");
      assert.match(e.message, /HTTP 404/);
    });
  });

  it("expone Retry-After y los X-RateLimit-*", async () => {
    const f = fakeFetch([
      apiError(429, "rate_limited", "Demasiadas solicitudes.", {
        "Retry-After": "42",
        "X-RateLimit-Limit": "60",
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": "1796433790",
      }),
    ]);
    await rejects(new Mongli({ fetch: f.fetch, maxRetries: 0 }).verify.email("a@b.mx"), (e) => {
      assert.equal(e.retryAfter, 42);
      assert.deepEqual(e.rateLimit, { limit: 60, remaining: 0, reset: 1796433790 });
    });
  });

  it("una respuesta 200 que no es JSON es invalid_response", async () => {
    const f = fakeFetch([{ status: 200, raw: "hola", headers: { "content-type": "text/plain" } }]);
    await rejects(new Mongli({ fetch: f.fetch }).status(), (e) => assert.equal(e.code, "invalid_response"));
  });

  it("la red caída da network_error con status 0", async () => {
    const m = new Mongli({
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await rejects(m.status(), (e) => {
      assert.equal(e.status, 0);
      assert.equal(e.code, "network_error");
      assert.ok(e.cause instanceof TypeError);
    });
  });
});

describe("SDK · reintentos", () => {
  const fast = { retryBaseDelayMs: 1 };

  it("reintenta un 503 en un POST con Idempotency-Key, con la MISMA llave", async () => {
    const f = fakeFetch([apiError(503, "horizon_unavailable", "Horizon no respondió."), apiError(502, "settlement_failed", "x"), ok(PAYMENT)]);
    const m = new Mongli({ apiKey: SK, fetch: f.fetch, ...fast });
    const pago = await m.payments.create({ destination: G, asset: "XLM", amount: "10.00" });
    assert.equal(pago.status, "completed");
    assert.equal(f.calls.length, 3);
    const keys = new Set(f.calls.map((c) => c.headers["idempotency-key"]));
    assert.equal(keys.size, 1);
  });

  it("reintenta 429 respetando Retry-After corto", async () => {
    const f = fakeFetch([apiError(429, "rate_limited", "x", { "Retry-After": "0" }), ok({ ok: true, components: [] })]);
    await new Mongli({ fetch: f.fetch, ...fast }).status();
    assert.equal(f.calls.length, 2);
  });

  it("ramp.orders.create dice en replayed si la orden ya existía", async () => {
    const f = fakeFetch([ok({ ok: true, id: "onr_test_aqgdrf2b7zqf" }), { ...ok({ ok: true, id: "onr_test_aqgdrf2b7zqf" }), headers: { "Idempotent-Replayed": "true" } }]);
    const m = new Mongli({ fetch: f.fetch });
    const crear = () => m.ramp.orders.create({ amountMxn: "200", destination: G }, { idempotencyKey: "pedido-1" });
    assert.equal((await crear()).replayed, false);
    assert.equal((await crear()).replayed, true);
    assert.deepEqual(f.calls.map((c) => c.headers["idempotency-key"]), ["pedido-1", "pedido-1"]);
  });

  it("no reintenta los POST en los que el servidor ignora la Idempotency-Key, aunque se la pases", async () => {
    // Revisión: con 503, 503, 200 cada uno llamaba 3 veces (llaves, órdenes y webhooks de prueba duplicados).
    const cases: [string, (m: Mongli) => Promise<unknown>][] = [
      ["keys.create", (m) => m.keys.create({ idempotencyKey: "k1" })],
      ["webhooks.test", (m) => m.webhooks.test({ url: "https://example.com/wh" }, { idempotencyKey: "k1" })],
      ["verify.email", (m) => m.verify.email("ana@example.com", { idempotencyKey: "k1" })],
    ];
    for (const [name, call] of cases) {
      const f = fakeFetch([apiError(503, "horizon_unavailable", "x"), apiError(503, "horizon_unavailable", "x"), ok({ ok: true })]);
      await rejects(call(new Mongli({ apiKey: SK, fetch: f.fetch, ...fast })), (e) => assert.equal(e.status, 503));
      assert.equal(f.calls.length, 1, `${name} no debe reintentarse`);
    }
  });

  it("ramp.orders.create, simulateDeposit, payments.create y claims.create sí se reintentan con su llave", async () => {
    const calls: [string, (m: Mongli) => Promise<unknown>][] = [
      ["ramp.orders.create", (m) => m.ramp.orders.create({ amountMxn: "200", destination: G })],
      ["simulateDeposit", (m) => m.ramp.orders.simulateDeposit("onr_test_aqgdrf2b7zqf", "ord_x", { idempotencyKey: "k1" })],
      ["payments.create", (m) => m.payments.create({ destination: G, asset: "XLM", amount: "1" }, { idempotencyKey: "k1" })],
      ["claims.create", (m) => m.claims.create({ destination: G, asset: "XLM", amount: "1" })],
    ];
    for (const [name, call] of calls) {
      const f = fakeFetch([apiError(503, "horizon_unavailable", "x"), ok({ ok: true })]);
      await call(new Mongli({ apiKey: SK, fetch: f.fetch, ...fast }));
      assert.equal(f.calls.length, 2, name);
      assert.equal(f.calls[0].headers["idempotency-key"], f.calls[1].headers["idempotency-key"], name);
    }
  });

  it("422 idempotency_mismatch (misma llave, otro cuerpo) llega como MongliError y no se reintenta", async () => {
    const f = fakeFetch([
      apiError(422, "idempotency_mismatch", "Ya usaste esta Idempotency-Key con otro cuerpo (destino, activo, monto o días distintos). Para un movimiento nuevo usa una llave nueva."),
    ]);
    await rejects(new Mongli({ apiKey: SK, fetch: f.fetch, ...fast }).payments.create({ destination: G, asset: "XLM", amount: "2" }, { idempotencyKey: "pago-1" }), (e) => {
      assert.equal(e.status, 422);
      assert.equal(e.code, "idempotency_mismatch");
      assert.equal(e.idempotencyKey, "pago-1");
    });
    assert.equal(f.calls.length, 1);
  });

  it("no reintenta 4xx distintos de 429 (salvo 409 idempotency_in_progress)", async () => {
    const f = fakeFetch([apiError(409, "no_liquidity", "El DEX de testnet no tiene liquidez suficiente.")]);
    await rejects(new Mongli({ apiKey: SK, fetch: f.fetch, ...fast }).payments.create({ destination: G, asset: "XLM", amount: "1" }), (e) =>
      assert.equal(e.code, "no_liquidity"),
    );
    assert.equal(f.calls.length, 1);
    const t = fakeFetch([apiError(409, "no_trustline", "La red rechazó el USDC de prueba.")]);
    await rejects(new Mongli({ apiKey: SK, fetch: t.fetch, ...fast }).payments.create({ destination: G, asset: "USDC", amount: "1" }), (e) => {
      assert.equal(e.status, 409);
      assert.equal(e.code, "no_trustline");
    });
    assert.equal(t.calls.length, 1, "reintentar no arregla la trustline");
  });

  it("409 idempotency_in_progress se reintenta con la MISMA llave y respeta Retry-After", async () => {
    // Auditoría clientes-3: tras un timeout, el segundo intento choca con el primero que sigue en curso.
    const f = fakeFetch([apiError(409, "idempotency_in_progress", "Otra petición con esta Idempotency-Key sigue en curso.", { "Retry-After": "1" }), ok(PAYMENT)]);
    const started = Date.now();
    const pago = await new Mongli({ apiKey: SK, fetch: f.fetch, ...fast }).payments.create({ destination: G, asset: "XLM", amount: "1" });
    assert.equal(pago.id, PAY_ID);
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[0].headers["idempotency-key"], f.calls[1].headers["idempotency-key"]);
    assert.ok(Date.now() - started >= 950, "esperó lo que pidió Retry-After");

    // Si sigue en curso después de maxRetries, llega el error con la llave para repetir más tarde.
    const busy = fakeFetch([apiError(409, "idempotency_in_progress", "x", { "Retry-After": "0" })]);
    await rejects(new Mongli({ apiKey: SK, fetch: busy.fetch, ...fast }).payments.create({ destination: G, asset: "XLM", amount: "1" }, { idempotencyKey: "pago-9" }), (e) => {
      assert.equal(e.code, "idempotency_in_progress");
      assert.equal(e.idempotencyKey, "pago-9");
      assert.equal(e.attempts, 3);
    });
    assert.equal(busy.calls.length, 3);
  });

  it("una red caída en un pago se reintenta con la MISMA llave; en un POST que no mueve dinero, no", async () => {
    const down = (): Reply => {
      throw new TypeError("fetch failed");
    };
    const f = fakeFetch([down, down, ok(PAYMENT)]);
    const pago = await new Mongli({ apiKey: SK, fetch: f.fetch, ...fast }).payments.create({ destination: G, asset: "XLM", amount: "1" });
    assert.equal(pago.id, PAY_ID);
    assert.equal(f.calls.length, 3);
    assert.equal(new Set(f.calls.map((c) => c.headers["idempotency-key"])).size, 1);

    const k = fakeFetch([down, ok()]);
    await rejects(new Mongli({ fetch: k.fetch, ...fast }).keys.create(), (e) => assert.equal(e.code, "network_error"));
    assert.equal(k.calls.length, 1, "crear llaves dos veces no es seguro");

    const g = fakeFetch([down, ok({ ok: true, components: [] })]);
    await new Mongli({ fetch: g.fetch, ...fast }).status();
    assert.equal(g.calls.length, 2, "un GET sí se repite");
  });

  it("no espera si Retry-After pide más del máximo (límites por hora)", async () => {
    const f = fakeFetch([apiError(429, "settlement_limited", "Intenta en 40 min.", { "Retry-After": "2400" }), ok()]);
    const started = Date.now();
    await rejects(new Mongli({ fetch: f.fetch, ...fast }).ramp.orders.simulateDeposit("onr_test_aqgdrf2b7zqf", "ord_x"), (e) => {
      assert.equal(e.code, "settlement_limited");
      assert.equal(e.retryAfter, 2400);
    });
    assert.equal(f.calls.length, 1);
    assert.ok(Date.now() - started < 1_000);
  });

  it("se rinde después de maxRetries y dice cuántos intentos hizo", async () => {
    const f = fakeFetch([apiError(500, "internal_error", "Ocurrió un error inesperado.")]);
    await rejects(new Mongli({ fetch: f.fetch, maxRetries: 3, ...fast }).network(), (e) => {
      assert.equal(e.code, "internal_error");
      assert.equal(e.attempts, 4);
    });
    assert.equal(f.calls.length, 4);
  });

  it("maxRetries: 0 por petición apaga los reintentos", async () => {
    const f = fakeFetch([apiError(503, "x", "y"), ok()]);
    await rejects(new Mongli({ fetch: f.fetch, ...fast }).status({ maxRetries: 0 }), (e) => assert.equal(e.status, 503));
    assert.equal(f.calls.length, 1);
  });
});

describe("SDK · tiempo máximo y cancelación", () => {
  const hang = (call: Call) =>
    new Promise<Reply>((_, reject) => {
      call.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    });

  it("corta con AbortSignal al pasar timeoutMs", async () => {
    const f = fakeFetch([hang]);
    const started = Date.now();
    await rejects(new Mongli({ fetch: f.fetch, timeoutMs: 30, retryBaseDelayMs: 1 }).status(), (e) => {
      assert.equal(e.code, "timeout");
      assert.equal(e.status, 0);
    });
    assert.ok(Date.now() - started < 2_000);
    assert.equal(f.calls.length, 2, "un timeout se reintenta una sola vez");
  });

  it("el timeout de un pago se reintenta una vez con la MISMA llave y, si sigue, dice qué Idempotency-Key reusar", async () => {
    const f = fakeFetch([hang]);
    await rejects(
      new Mongli({ apiKey: SK, fetch: f.fetch, retryBaseDelayMs: 1, maxRetries: 5 }).payments.create(
        { destination: G, asset: "XLM", amount: "1" },
        { timeoutMs: 20, idempotencyKey: "pago-77" },
      ),
      (e) => {
        assert.equal(e.code, "timeout");
        assert.equal(e.idempotencyKey, "pago-77");
        assert.equal(e.attempts, 2);
        assert.match(e.message, /pago-77/);
      },
    );
    assert.equal(f.calls.length, 2, "aunque maxRetries sea 5, un timeout se repite una sola vez");
    assert.deepEqual(f.calls.map((c) => c.headers["idempotency-key"]), ["pago-77", "pago-77"]);
  });

  it("auditoría clientes-3: un pago con timeout y llave automática no paga dos veces (el reintento usa la misma llave)", async () => {
    // El servidor sí procesó el primer intento: el reintento con la misma llave recibe el original (replay).
    const f = fakeFetch([hang, { status: 200, body: PAYMENT, headers: { "Idempotent-Replayed": "true" } }]);
    const pago = await new Mongli({ apiKey: SK, fetch: f.fetch, retryBaseDelayMs: 1 }).payments.create(
      { destination: G, asset: "XLM", amount: "5" },
      { timeoutMs: 20 },
    );
    assert.equal(pago.replayed, true);
    assert.equal(f.calls.length, 2);
    assert.ok(f.calls[0].headers["idempotency-key"]);
    assert.equal(f.calls[0].headers["idempotency-key"], f.calls[1].headers["idempotency-key"]);
  });

  it("un timeout al crear una orden se reintenta una vez con la misma llave; en los demás POST no se reintenta", async () => {
    const f = fakeFetch([hang]);
    const mongli = new Mongli({ fetch: f.fetch, timeoutMs: 20, retryBaseDelayMs: 1 });
    await rejects(mongli.ramp.orders.create({ amountMxn: "200", destination: G }), (e) => assert.equal(e.code, "timeout"));
    assert.equal(f.calls.length, 2);
    assert.equal(f.calls[0].headers["idempotency-key"], f.calls[1].headers["idempotency-key"]);
    await rejects(mongli.keys.create(), (e) => assert.equal(e.code, "timeout"));
    assert.equal(f.calls.length, 3);
  });

  it("cancelar durante la espera entre reintentos lanza aborted", async () => {
    const f = fakeFetch([apiError(503, "horizon_unavailable", "x", { "Retry-After": "5" }), ok()]);
    const ctrl = new AbortController();
    const p = new Mongli({ fetch: f.fetch }).status({ signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 20);
    await rejects(p, (e) => assert.equal(e.code, "aborted"));
    assert.equal(f.calls.length, 1);
  });

  it("timeoutMs fuera de rango (más de 2^31 − 1 ms) se rechaza en vez de cancelar al instante", async () => {
    // Revisión: con timeoutMs: 3e9, status() lanzaba «timeout» al instante (setTimeout se desborda).
    for (const timeoutMs of [3e9, 2_147_483_648, Infinity, 0, -1]) {
      assert.throws(() => new Mongli({ timeoutMs }), (e: MongliError) => e.code === "invalid_option", String(timeoutMs));
    }
    const f = fakeFetch([ok({ ok: true })]);
    await rejects(new Mongli({ fetch: f.fetch }).status({ timeoutMs: 3e9 }), (e) => assert.equal(e.code, "invalid_option"));
    assert.equal(f.calls.length, 0);
    await new Mongli({ fetch: f.fetch, timeoutMs: 2_147_483_647 }).status();
    assert.equal(f.calls.length, 1);
  });

  it("por omisión, los métodos que mueven dinero esperan 130 s (el peor caso del servidor) y los demás 60 s", async () => {
    assert.equal(DEFAULT_TIMEOUT_MS, 60_000);
    assert.equal(DEFAULT_MOVEMENT_TIMEOUT_MS, 130_000);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const f = fakeFetch([hang]);
      // Sin reintentos: aquí solo se mide el tiempo máximo de un intento.
      const m = new Mongli({ apiKey: SK, fetch: f.fetch, maxRetries: 0 });
      let pagoDone = false;
      let statusDone = false;
      const pago = m.payments.create({ destination: G, asset: "XLM", amount: "1" }).catch((e: MongliError) => ((pagoDone = true), e));
      const status = m.status().catch((e: MongliError) => ((statusDone = true), e));
      await new Promise((r) => setImmediate(r));
      mock.timers.tick(60_001);
      await new Promise((r) => setImmediate(r));
      assert.equal(statusDone, true, "status se corta a los 60 s");
      assert.equal(pagoDone, false, "el pago sigue esperando a los 60 s");
      mock.timers.tick(70_000);
      const e = (await pago) as MongliError;
      assert.equal(e.code, "timeout");
      assert.ok(e.idempotencyKey);
      assert.equal(((await status) as MongliError).code, "timeout");
      // Si eliges un timeoutMs, aplica a todo.
      const short = new Mongli({ apiKey: SK, fetch: fakeFetch([hang]).fetch, timeoutMs: 1_000, maxRetries: 0 });
      const p2 = short.payments.create({ destination: G, asset: "XLM", amount: "1" }).catch((err: MongliError) => err);
      await new Promise((r) => setImmediate(r));
      mock.timers.tick(1_001);
      assert.equal(((await p2) as MongliError).code, "timeout");
    } finally {
      mock.timers.reset();
    }
  });

  it("respeta la señal del usuario", async () => {
    const f = fakeFetch([hang]);
    const ctrl = new AbortController();
    const p = new Mongli({ fetch: f.fetch }).status({ signal: ctrl.signal });
    ctrl.abort();
    await rejects(p, (e) => assert.equal(e.code, "aborted"));
  });
});

describe("SDK · webhooks (contra las firmas del servidor)", () => {
  const secret = deriveWebhookSecret("secreto-de-servidor-para-pruebas-0123456789", "app_e8k2QQ6CZBBCTSUY");
  const body = JSON.stringify({
    type: "ramp.order.completed",
    timestamp: "2026-12-05T05:54:51.634Z",
    data: { app: "app_e8k2QQ6CZBBCTSUY", livemode: false, simulated: true, id: "ord_test_x", note: "ñandú ✓" },
  });
  const now = 1_796_450_091_000;
  const ts = Math.floor(now / 1000);
  const id = "msg_NPDo2B91xYmf";
  const headersFor = (signature: string, timestamp = ts) => ({
    "webhook-id": id,
    "webhook-timestamp": String(timestamp),
    "webhook-signature": signature,
  });

  it("produce exactamente la misma firma que el servidor", async () => {
    assert.equal(await sdkSign(secret, id, ts, body), serverSign(secret, id, ts, body));
  });

  it("acepta un webhook firmado por el servidor (texto, bytes, Headers)", async () => {
    const sig = serverSign(secret, id, ts, body);
    const evento = await sdkVerify(body, headersFor(sig), secret, { now });
    assert.equal(evento.type, "ramp.order.completed");
    assert.equal(evento.data.simulated, true);
    await sdkVerify(new TextEncoder().encode(body), new Headers(headersFor(sig)), secret, { now });
    const m = new Mongli({ webhookSecret: secret });
    const e2 = await m.webhooks.verify(body, new Headers(headersFor(sig)), undefined, { now });
    assert.deepEqual(e2, JSON.parse(body));
  });

  it("acepta si una de varias firmas coincide (rotación)", async () => {
    const sig = serverSign(secret, id, ts, body);
    await sdkVerify(body, headersFor(`v1,AAAA${sig.slice(7)} ${sig}`), secret, { now });
  });

  it("el servidor acepta lo que firma el SDK", async () => {
    const sig = await sdkSign(secret, id, ts, body);
    assert.deepEqual(serverVerify(secret, headersFor(sig), body, { now }), JSON.parse(body));
  });

  const cases: [string, () => Promise<unknown>, string][] = [
    ["cuerpo alterado", async () => sdkVerify(body.replace("completed", "created"), headersFor(serverSign(secret, id, ts, body)), secret, { now }), "invalid_signature"],
    ["otro secreto", async () => sdkVerify(body, headersFor(serverSign(deriveWebhookSecret("otro-secreto-de-servidor-0123456789", "app_x"), id, ts, body)), secret, { now }), "invalid_signature"],
    ["firma sin padding (no canónica)", async () => sdkVerify(body, headersFor(serverSign(secret, id, ts, body).replace(/=+$/, "")), secret, { now }), "invalid_signature"],
    ["versión distinta de v1", async () => sdkVerify(body, headersFor(serverSign(secret, id, ts, body).replace("v1,", "v2,")), secret, { now }), "invalid_signature"],
    ["más de 5 min de viejo", async () => sdkVerify(body, headersFor(serverSign(secret, id, ts - 301, body), ts - 301), secret, { now }), "timestamp_too_old"],
    ["del futuro", async () => sdkVerify(body, headersFor(serverSign(secret, id, ts + 301, body), ts + 301), secret, { now }), "timestamp_too_new"],
    ["timestamp no numérico", async () => sdkVerify(body, { ...headersFor("v1,x"), "webhook-timestamp": "1e9" }, secret, { now }), "invalid_timestamp"],
    ["sin encabezados", async () => sdkVerify(body, {}, secret, { now }), "missing_headers"],
    ["secreto inválido", async () => sdkVerify(body, headersFor(serverSign(secret, id, ts, body)), "whsec_corto", { now }), "invalid_secret"],
    ["sin secreto en el cliente", async () => new Mongli().webhooks.verify(body, headersFor("v1,x")), "invalid_secret"],
  ];
  for (const [name, run, code] of cases) {
    it(`rechaza: ${name} → ${code}`, async () => {
      await assert.rejects(run(), (e: unknown) => e instanceof WebhookVerificationError && e.code === code);
    });
  }

  it("un cuerpo firmado que no es JSON es invalid_body", async () => {
    const raw = "no es json";
    await assert.rejects(
      sdkVerify(raw, headersFor(serverSign(secret, id, ts, raw)), secret, { now }),
      (e: unknown) => e instanceof WebhookVerificationError && e.code === "invalid_body",
    );
  });

  it("acepta justo en el borde de 5 min", async () => {
    await sdkVerify(body, headersFor(serverSign(secret, id, ts - 300, body), ts - 300), secret, { now });
  });
});
