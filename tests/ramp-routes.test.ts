/*
 * Las tres rutas de /api/v1/ramp/orders de punta a punta, con la red simulada (globalThis.fetch).
 * Órdenes de Etherfuse: crear → simular el depósito → consultar hasta el hash. Y que las órdenes de siempre no lo tocan.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { inRequest } from "./next-request"; // antes que las rutas
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { createOrder, ORDER_TTL_MS, ORDERS_PER_HOUR_PER_IP } from "../src/lib/server/orders";
import { resetSettlementState } from "../src/lib/server/settlement";
import { FakeEtherfuse, HASH, KEY } from "./etherfuse-fake";

const SECRET = "secreto-de-prueba-0123456789abcdefghij";
const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const HOT = Keypair.random();
const ENV = ["MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "MONGLI_TESTNET_SECRET", "VERCEL_ENV"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

type Body = Record<string, unknown> & { error?: { code: string; message: string }; settlement: Record<string, unknown>; payment: Record<string, unknown> };
let ef: FakeEtherfuse;
let ip = 0;

beforeEach(() => {
  process.env.MONGLI_KEY_SECRET = SECRET;
  process.env.ETHERFUSE_API_KEY = KEY;
  process.env.MONGLI_TESTNET_SECRET = HOT.secret();
  ef = new FakeEtherfuse(DEST);
  ip++;
  resetSettlementState();
  clearCache();
  mock.method(globalThis, "fetch", ef.fetch as typeof fetch);
  mock.method(console, "error", () => {});
});
afterEach(() => {
  mock.restoreAll();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const headers = (extra: Record<string, string> = {}) => ({ "x-real-ip": `192.0.2.${ip}`, ...extra });
const APP = createKeyPair(SECRET);
/** Lo que manda un navegador desde nuestra propia página. */
const PAGE = { "sec-fetch-site": "same-origin" };
const read = async (r: Response) => ({ http: r.status, headers: r.headers, body: (await r.json()) as Body });
const post = async (body: Record<string, unknown>, extra: Record<string, string> = {}) =>
  read(await inRequest(() => create(new Request("http://localhost/api/v1/ramp/orders", { method: "POST", headers: headers({ "content-type": "application/json", "idempotency-key": randomUUID(), ...extra }), body: JSON.stringify(body) }))));
const order = (extra: Record<string, unknown> = {}, headers: Record<string, string> = { authorization: `Bearer ${APP.secretKey}` }) =>
  post({ amountMxn: 100, destination: DEST, provider: "etherfuse_sandbox", ...extra }, headers);
const ctx = (id: unknown) => ({ params: Promise.resolve({ id: String(id) }) });
const get = async (b: Body) => read(await inRequest(() => status(new Request(`http://localhost/api/v1/ramp/orders/${b.id}`, { headers: headers({ "x-order-token": String(b.token) }) }), ctx(b.id))));
const deposit = async (b: Body, extra: Record<string, string> = {}) =>
  read(await inRequest(() => simulate(new Request(`http://localhost/api/v1/ramp/orders/${b.id}/simulate-deposit`, { method: "POST", headers: headers({ "x-order-token": String(b.token), ...extra }) }), ctx(b.id))));

describe("Orden de Etherfuse, de la creación al hash", () => {
  it("crear → depósito → sending → completed con el hash que entregó Etherfuse", async () => {
    const created = await order();
    assert.equal(created.http, 201, JSON.stringify(created.body));
    const b = created.body;
    assert.equal(b.provider, "etherfuse_sandbox");
    assert.equal(b.status, "awaiting_deposit");
    assert.equal(b.providerStatus, "created");
    assert.equal(b.amountOut, 5.0029225);
    assert.equal(b.feesMxn, 0.2);
    assert.equal(b.payment.clabe, null, "Etherfuse todavía no da la CLABE y no inventamos una");
    assert.equal(b.payment.reference, "1000599");
    assert.equal(b.settlement.hash, undefined);
    assert.equal(ef.orders.get(String(b.providerOrderId))?.memo, `mongli:${b.id}`);

    assert.equal((await get(b)).body.status, "awaiting_deposit");

    const dep = await deposit(b);
    assert.equal(dep.http, 200, JSON.stringify(dep.body));
    assert.equal(dep.body.status, "sending");
    assert.equal(dep.body.reused, false);
    assert.equal(dep.body.settlement.hash, undefined, "no hay hash hasta que Etherfuse entregue");

    const id = String(b.providerOrderId);
    ef.advance(id, "funded");
    assert.equal((await get(b)).body.status, "sending");
    ef.advance(id, "completed");
    const done = (await get(b)).body;
    assert.equal(done.status, "completed");
    assert.equal(done.settlement.hash, HASH);
    assert.equal(done.settlement.ledger, 6391073);
    assert.equal(done.settlement.signedByEtherfuse, true);
    assert.equal(done.settlement.amount, "5.0029225");
    assert.equal(done.settlement.to, DEST);
    assert.match(String(done.settlement.explorerUrl), new RegExp(HASH));

    const again = await deposit(b);
    assert.equal(again.body.status, "completed");
    assert.equal(again.body.reused, true);
    assert.equal(ef.count("fiat_received"), 1, "el depósito se avisa una sola vez");
  });

  it("la llave no aparece en ninguna respuesta", async () => {
    const created = await order();
    const all = [created, await deposit(created.body), await get(created.body)];
    ef.forced.push({ match: "GET", reply: "timeout" });
    const failed = await get(created.body);
    assert.deepEqual([...all, failed].map((r) => r.http), [201, 200, 200, 503]);
    assert.ok(!JSON.stringify([...all, failed].map((r) => [r.body, [...r.headers]])).includes("llave-de-mentira"));
  });

  it("dos clics al mismo tiempo avisan un solo depósito", async () => {
    const b = (await order()).body;
    const [x, y] = await Promise.all([deposit(b), deposit(b)]);
    assert.deepEqual([x.body.status, y.body.status], ["sending", "sending"]);
    assert.deepEqual([x.body.reused, y.body.reused].sort(), [false, true]);
    assert.equal(ef.count("fiat_received"), 1);
  });

  it("si se pierde la respuesta del depósito pero sí entró, responde sending", async () => {
    const b = (await order()).body;
    ef.forced.push({ match: "fiat_received", reply: "lands" });
    const dep = await deposit(b);
    assert.equal(dep.http, 200);
    assert.equal(dep.body.status, "sending");
  });

  it("si el depósito no entró, avisa el error y se puede repetir", async () => {
    const b = (await order()).body;
    ef.forced.push({ match: "fiat_received", reply: "timeout" });
    const dep = await deposit(b);
    assert.equal(dep.http, 503);
    assert.equal(dep.body.error?.code, "provider_unavailable");
    assert.equal(dep.headers.get("retry-after"), "10");
    assert.equal((await deposit(b)).body.status, "sending");
  });

  it("si falla justo cuando la orden vence, el error no se cuenta como depósito", async () => {
    const b = (await order()).body;
    const real = Date.now;
    let late = false;
    mock.method(Date, "now", () => real() + (late ? ORDER_TTL_MS + 1000 : 0));
    // Vence mientras se espera la respuesta que nunca llega.
    const next = ef.fetch;
    mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
      if (input.endsWith("/fiat_received")) {
        late = true;
        throw new TypeError("fetch failed");
      }
      return next(input, init);
    }) as typeof fetch);
    const dep = await deposit(b);
    assert.equal(dep.http, 503);
    assert.equal(dep.body.error?.code, "provider_unavailable");
    assert.equal((await get(b)).body.status, "expired");
  });

  it("si Etherfuse la cancela mientras se deposita, tampoco cuenta como depósito", async () => {
    const b = (await order()).body;
    const next = ef.fetch;
    mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
      if (input.endsWith("/fiat_received")) {
        ef.advance(String(b.providerOrderId), "canceled", { cancelReason: "sourceAssetNotHeld" });
        throw new TypeError("fetch failed");
      }
      return next(input, init);
    }) as typeof fetch);
    assert.equal((await deposit(b)).http, 503);
    const after = (await get(b)).body;
    assert.equal(after.status, "failed");
    assert.equal(after.failureCode, "sourceAssetNotHeld");
  });

  it("depósito aceptado: sending aunque la orden tarde en mostrarlo o no se pueda leer", async () => {
    const slow = (await order()).body;
    ef.slowDeposit = true;
    assert.equal((await deposit(slow)).body.status, "sending");
    ef.slowDeposit = false;
    const unreadable = (await order({ amountMxn: 101 })).body;
    ef.forced.push({ match: `GET /organization/`, skip: 1, reply: "timeout" });
    const dep = await deposit(unreadable);
    assert.equal(dep.http, 200, JSON.stringify(dep.body));
    assert.equal(dep.body.status, "sending");
    assert.equal(ef.forced.length, 0, "la lectura que falló fue la de después del depósito");
  });

  it("límite por IP: un depósito que falla devuelve el cupo; al agotarse, 429 sin llamar a Etherfuse", async () => {
    process.env.VERCEL_ENV = "production"; // el límite de verdad; en desarrollo es 5 veces mayor
    const limit = ORDERS_PER_HOUR_PER_IP; // no es el de nuestra cuenta de testnet (6): aquí paga Etherfuse
    // Firmadas aquí: crear tantas por la ruta chocaría antes con el límite de creación.
    const orders = Array.from({ length: limit + 1 }, (_, i) => {
      const etherfuseOrderId = `42d1e6c3-d853-453f-ab56-${String(i + 1).padStart(12, "0")}`;
      ef.orders.set(etherfuseOrderId, { id: etherfuseOrderId, status: "created", memo: null, amount: "100", out: "5.0029225", hash: null, extra: {} });
      const { payload, token } = createOrder(SECRET, { amountMxn: 100, asset: "USDC", amountOut: 5, xlmPerUsdc: null, usdMxn: 20, feesMxn: 0, dest: DEST, etherfuseOrderId });
      return { id: payload.id, token } as unknown as Body;
    });
    for (let i = 0; i < limit + 2; i++) {
      ef.forced.push({ match: "fiat_received", reply: "timeout" });
      assert.equal((await deposit(orders[0])).http, 503);
    }
    const before = ef.count("fiat_received");
    for (const o of orders.slice(0, limit)) assert.equal((await deposit(o)).body.status, "sending");
    const over = await deposit(orders[limit]);
    assert.equal(over.http, 429);
    assert.equal(over.body.error?.code, "settlement_limited");
    assert.ok(Number(over.headers.get("retry-after")) > 0);
    assert.equal(ef.count("fiat_received"), before + limit);
    assert.equal((await deposit(orders[0])).body.reused, true, "consultar una ya depositada no gasta cupo");
  });

  it("el plazo se cuenta desde antes de llamar a Etherfuse, y los datos bancarios se pasan tal cual", async () => {
    const real = Date.now;
    const start = real();
    let skew = 0;
    mock.method(Date, "now", () => real() + skew);
    const next = ef.fetch;
    mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
      skew += 20_000; // cada llamada tarda
      return next(input, init);
    }) as typeof fetch);
    ef.bankDetails = true;
    const b = (await order()).body;
    assert.ok(Date.parse(String(b.expiresAt)) <= start + ORDER_TTL_MS + 5_000, String(b.expiresAt));
    assert.equal(b.payment.clabe, "646180000000000000");
    assert.equal(b.payment.bankName, "Etherfuse Sandbox Bank");
    assert.equal(b.payment.beneficiary, "Etherfuse Sandbox");
  });

  it("claimable, failed, refunded y sin hash se cuentan como son", async () => {
    const b = (await order()).body;
    const id = String(b.providerOrderId);
    ef.advance(id, "claimable");
    const claimable = (await get(b)).body;
    assert.equal(claimable.status, "sending");
    assert.equal(claimable.providerStatus, "claimable");
    assert.match(String(claimable.statusText), /reclam/);
    ef.advance(id, "failed", { failure: { code: "fulfillmentFailed", message: "x" } });
    const failed = (await get(b)).body;
    assert.equal(failed.status, "failed");
    assert.equal(failed.failureCode, "fulfillmentFailed");
    ef.advance(id, "refunded");
    assert.equal((await get(b)).body.status, "refunded");
    ef.advance(id, "completed", { deliveryTransactionId: null });
    const noHash = (await get(b)).body;
    assert.equal(noHash.status, "completed");
    assert.equal(noHash.settlement.hash, undefined);
  });

  it("un hash sin la firma de Etherfuse se marca, y sin Horizon no se afirma nada", async () => {
    const b = (await order()).body;
    ef.hash = "d".repeat(64);
    ef.advance(String(b.providerOrderId), "completed");
    ef.feeAccount = DEST;
    ef.horizonDown = true;
    const s = (await get(b)).body.settlement;
    assert.equal(s.signedByEtherfuse, null);
    assert.equal(s.hash, ef.hash);
    ef.horizonDown = false;
    assert.equal((await get(b)).body.settlement.signedByEtherfuse, false);
    ef.horizonDown = true;
    assert.equal((await get(b)).body.settlement.signedByEtherfuse, false, "una entrega confirmada no se vuelve a buscar");
  });

  it("vencida sin depósito: expired al consultar y 410 al simular", async () => {
    const b = (await order()).body;
    const real = Date.now;
    mock.method(Date, "now", () => real() + ORDER_TTL_MS + 1000);
    assert.equal((await get(b)).body.status, "expired");
    const dep = await deposit(b);
    assert.equal(dep.http, 410);
    assert.equal(dep.body.error?.code, "order_expired");
    assert.equal(ef.count("fiat_received"), 0);
  });
});

describe("Crear una orden de Etherfuse: lo que se rechaza", () => {
  const rejects = async (extra: Record<string, unknown>, http: number, code: string, headers?: Record<string, string>) => {
    const r = await order(extra, headers);
    assert.equal(r.http, http, JSON.stringify(r.body));
    assert.equal(r.body.error?.code, code);
    assert.equal(ef.orders.size, 0, "no se creó nada en Etherfuse");
  };

  it("antes de llamar a Etherfuse: activo, webhook y monto", async () => {
    await rejects({ asset: "XLM" }, 400, "provider_asset_not_supported");
    const key = { authorization: `Bearer ${createKeyPair(SECRET).secretKey}` };
    await rejects({ webhookUrl: "http://localhost:9/x" }, 400, "provider_webhook_not_supported", key); // sin base
    await rejects({ webhookUrl: "http://localhost:9/x" }, 401, "missing_api_key", PAGE);
    await rejects({ amountMxn: 500.01 }, 400, "amount_too_high");
    await rejects({ amountMxn: 49 }, 400, "amount_too_low");
    await rejects({ provider: "otro" }, 400, "invalid_provider");
    assert.equal(ef.calls.length, 0);
  });

  it("wallet que no existe, sin trustline, llena o sin registrar", async () => {
    const other = Keypair.random().publicKey();
    await rejects({ destination: other }, 400, "destination_not_found");
    ef.accounts.set(other, ef.accounts.get(DEST) as Record<string, unknown>[]);
    await rejects({ destination: other }, 400, "destination_not_registered");
    ef.accounts.set(DEST, [{ asset_type: "native", balance: "100.0000000" }]);
    await rejects({}, 400, "no_trustline");
    ef.accounts.set(DEST, [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", balance: "9.0000000", limit: "10.0000000" }]);
    await rejects({}, 400, "trustline_full");
  });

  it("wallet registrada que todavía no puede recibir", async () => {
    ef.walletReady = false;
    await rejects({}, 503, "destination_not_ready");
  });

  it("CLABE sin lista o llave ausente: 503 not_configured", async () => {
    ef.bankReady = false;
    await rejects({}, 503, "not_configured");
    delete process.env.ETHERFUSE_API_KEY;
    await rejects({}, 503, "not_configured");
  });

  it("mismo monto en espera: 409 amount_in_use, también en inglés", async () => {
    assert.equal((await order()).http, 201);
    const second = await order({}, { authorization: `Bearer ${APP.secretKey}`, "accept-language": "en" });
    assert.equal(second.http, 409);
    assert.equal(second.body.error?.code, "amount_in_use");
    assert.match(String(second.body.error?.message), /^Another order/);
    assert.equal((await order({ amountMxn: 101 })).http, 201);
  });
});

describe("Las órdenes de siempre no tocan Etherfuse", () => {
  /** Lo mínimo para crear una orden self_test: tipo de cambio, DEX y cuentas. */
  const withQuotes = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://open.er-api.com")) return Response.json({ result: "success", rates: { MXN: 20 } });
    if (url.startsWith("https://horizon.stellar.org/accounts/")) return new Response("{}", { status: 404 });
    if (url.startsWith("https://horizon.stellar.org/paths/strict-send")) return Response.json({ _embedded: { records: [{ source_amount: "100", destination_amount: "10", path: [] }] } });
    if (url.startsWith("https://horizon-testnet.stellar.org/accounts/") && !url.includes(DEST)) return new Response("{}", { status: 404 });
    return ef.fetch(input, init);
  }) as typeof fetch;

  it("sin provider, un depósito a USDC lo procesa Etherfuse y dice por qué si no puede", async () => {
    const r = await post({ amountMxn: 100, destination: DEST }, PAGE);
    assert.equal(r.http, 201, JSON.stringify(r.body));
    assert.equal(r.body.provider, "etherfuse_sandbox");
    assert.equal(ef.orders.size, 1);
    const big = await post({ amountMxn: 5000, destination: DEST }, PAGE);
    assert.equal(big.body.error?.code, "amount_too_high");
    assert.match(String(big.body.error?.message), /self_test/);
  });

  it("sin llave de Etherfuse, un depósito a USDC da error: nuestra cuenta no lo paga sin que se le pida", async () => {
    delete process.env.ETHERFUSE_API_KEY;
    mock.method(globalThis, "fetch", withQuotes);
    for (const headers of [PAGE, { authorization: `Bearer ${APP.secretKey}` }] as Record<string, string>[]) {
      const r = await post({ amountMxn: 100, destination: DEST }, headers);
      assert.equal(r.http, 503, JSON.stringify(r.body));
      assert.equal(r.body.error?.code, "not_configured");
      assert.equal(r.headers.get("retry-after"), null, "esperar no lo arregla");
    }
    assert.equal(ef.calls.length, 0);
  });

  it("una orden de Etherfuse pide una sk_test_, salvo desde nuestra página", async () => {
    const pk = { authorization: `Bearer ${APP.publishableKey}` };
    for (const [headers, http, code] of [
      [{}, 401, "missing_api_key"],
      [{ "sec-fetch-site": "same-site" }, 401, "missing_api_key"], // otro subdominio
      [{ "sec-fetch-site": "none", origin: "http://localhost", host: "localhost" }, 401, "missing_api_key"], // con el encabezado, manda el encabezado
      [{ origin: "https://otra.example", host: "localhost" }, 401, "missing_api_key"],
      [{ authorization: "Bearer sk_test_inventada" }, 401, "invalid_api_key"],
      [{ authorization: "Bearer sk_test_inventada", ...PAGE }, 401, "invalid_api_key"],
      [pk, 403, "publishable_key_not_allowed"],
      [{ ...pk, ...PAGE }, 403, "publishable_key_not_allowed"],
    ] as [Record<string, string>, number, string][]) {
      const r = await order({}, headers);
      assert.deepEqual([r.http, r.body.error?.code], [http, code], JSON.stringify(headers));
      if (http === 401) assert.equal(r.headers.get("www-authenticate"), "Bearer");
    }
    assert.equal(ef.calls.length, 0, "ni se le pregunta a Etherfuse");
    const why = await order({}, { "accept-language": "en" });
    assert.match(String(why.body.error?.message), /sk_test_.*self_test/);
    assert.equal((await order({}, PAGE)).http, 201);
    assert.equal((await order({ amountMxn: 101 }, { origin: "http://localhost:3000", host: "localhost:3000" })).http, 201, "un navegador que no manda Sec-Fetch-Site");
  });

  it("nuestra cuenta: con provider self_test o con XLM, y sin llave de nadie", async () => {
    mock.method(globalThis, "fetch", withQuotes);
    for (const [key, extra] of [[KEY, { provider: "self_test" }], [KEY, { asset: "XLM" }], [undefined, { provider: "self_test" }], [undefined, { asset: "XLM" }]] as const) {
      if (key) process.env.ETHERFUSE_API_KEY = key;
      else delete process.env.ETHERFUSE_API_KEY;
      const r = await post({ amountMxn: 5000, destination: DEST, ...extra });
      assert.equal(r.http, 201, JSON.stringify(r.body));
      assert.equal(r.body.provider, "self_test");
      assert.match(String(r.body.payment.clabe), /^999180/);
      assert.equal(r.body.settlement.from, HOT.publicKey());
      assert.equal(r.body.providerOrderId, undefined);
      const st = await get(r.body);
      assert.equal(st.body.status, "awaiting_deposit");
    }
    assert.equal(ef.calls.length, 0);
  });

  it("un token no sirve para el id de otra orden", async () => {
    const b = (await order()).body;
    const { payload } = createOrder(SECRET, { amountMxn: 100, asset: "USDC", amountOut: 5, xlmPerUsdc: null, usdMxn: 20, feesMxn: 0, dest: DEST });
    const r = await get({ ...b, id: payload.id });
    assert.equal(r.http, 401);
    assert.equal(r.body.error?.code, "invalid_order_token");
  });

  it("simular un depósito desde otra página web se rechaza", async () => {
    const b = (await order()).body;
    const r = await deposit(b, { "sec-fetch-site": "cross-site" });
    assert.equal(r.http, 403);
    assert.equal(ef.count("fiat_received"), 0);
  });
});
