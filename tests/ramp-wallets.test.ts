/*
 * Lo que rodea a una orden de Etherfuse: registrar la wallet de prueba, cancelar para liberar un monto, cotizar y mostrar la
 * evidencia. Con las rutas de verdad y la red simulada (globalThis.fetch).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { inRequest } from "./next-request"; // antes que las rutas
import { GET as quoteRoute } from "../src/app/api/v1/quote/route";
import { POST as cancel } from "../src/app/api/v1/ramp/orders/[id]/cancel/route";
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { POST as register } from "../src/app/api/v1/ramp/wallets/route";
import { walletProofText } from "../src/lib/ramp-wallet";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { collectEtherfuseEvidence, getEtherfuseEvidence, SPRINT_WINDOW } from "../src/lib/server/etherfuse-evidence";
import { MENSAJES_EN } from "../src/lib/server/mensajes-en";
import { createOrder } from "../src/lib/server/orders";
import { defaultSettlementDeps } from "../src/lib/server/settlement";
import { accountExists, MAINNET_VERIFY_BURST, resetDexStateForTests } from "../src/lib/server/stellar";
import { FIN_SPRINT, INICIO_SPRINT } from "../scripts/metricas-cierre.mjs";
import { FakeEtherfuse, HASH, KEY, USDC } from "./etherfuse-fake";

const SECRET = "secreto-de-prueba-0123456789abcdefghij";
const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const ENV = ["MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "VERCEL_ENV"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
/** Un navegador en nuestra página, que no lleva llave. */
const PAGE = { "sec-fetch-site": "same-origin" };

type Body = Record<string, unknown> & { error?: { code: string; message: string } };
let ef: FakeEtherfuse;
let ip = 0;

beforeEach(() => {
  process.env.MONGLI_KEY_SECRET = SECRET;
  process.env.ETHERFUSE_API_KEY = KEY;
  delete process.env.VERCEL_ENV;
  ef = new FakeEtherfuse(DEST);
  ip++;
  clearCache();
  resetDexStateForTests(); // el tope de consultas a Horizon mainnet es por proceso
  mock.method(globalThis, "fetch", ef.fetch as typeof fetch);
  mock.method(console, "error", () => {});
  mock.method(defaultSettlementDeps, "sleep", async () => {});
});
afterEach(() => {
  mock.restoreAll();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const read = async (r: Response) => ({ http: r.status, headers: r.headers, body: (await r.json()) as Body });
const req = (path: string, body: unknown, extra: Record<string, string> = {}) =>
  new Request(`http://localhost/api/v1/ramp/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-real-ip": `198.51.100.${ip}`, ...PAGE, ...extra }, body: JSON.stringify(body) });
const ctx = (id: unknown) => ({ params: Promise.resolve({ id: String(id) }) });

const trusted = () => [
  { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC.slice(5), balance: "0.0000000", limit: "922337203685.4775807", is_authorized: true },
  { asset_type: "native", balance: "9999.0000000" },
];
/** Wallet recién creada en la página: existe en testnet y ya tiene trustline. */
const fresh = () => {
  const kp = Keypair.random();
  ef.accounts.set(kp.publicKey(), trusted());
  return kp;
};
const sign = (kp: Keypair, text = walletProofText(kp.publicKey())) => Buffer.from(kp.signMessage(text)).toString("base64");
const registerWallet = async (body: Record<string, unknown>, extra: Record<string, string> = {}) => read(await inRequest(() => register(req("wallets", body, extra))));
const enroll = (kp: Keypair) => registerWallet({ address: kp.publicKey(), signature: sign(kp) });
const order = async (extra: Record<string, unknown> = {}) => read(await inRequest(() => create(req("orders", { amountMxn: 100, destination: DEST, provider: "etherfuse_sandbox", ...extra }, { "idempotency-key": randomUUID() }))));
const act = async (route: typeof cancel, name: string, b: Body, extra: Record<string, string> = {}) => read(await inRequest(() => route(req(`orders/${b.id}/${name}`, { token: b.token }, extra), ctx(b.id))));
const get = async (b: Body) => read(await inRequest(() => status(new Request(`http://localhost/api/v1/ramp/orders/${b.id}`, { headers: { "x-order-token": String(b.token) } }), ctx(b.id))));

describe("POST /ramp/wallets", () => {
  it("registra una wallet nueva, espera a que quede lista y ya se le puede crear una orden", async () => {
    const kp = fresh();
    assert.equal((await order({ destination: kp.publicKey() })).body.error?.code, "destination_not_registered");
    const r = await enroll(kp);
    assert.equal(r.http, 201, JSON.stringify(r.body));
    assert.equal(r.body.ready, true);
    assert.equal(r.body.reused, false);
    assert.equal(r.body.address, kp.publicKey());
    const sent = ef.calls.find((c) => c.path.endsWith("/payment_account"))?.body;
    assert.deepEqual(sent?.accountDetails, { kind: "address", address: kp.publicKey(), chain: "stellar" });
    assert.equal(sent?.kind, "wallet");
    const o = await order({ destination: kp.publicKey() });
    assert.equal(o.http, 201, JSON.stringify(o.body));
  });

  it("repetir devuelve la misma sin registrarla otra vez ni gastar cupo", async () => {
    process.env.VERCEL_ENV = "production";
    const kp = fresh();
    assert.equal((await enroll(kp)).http, 201);
    for (let i = 0; i < 15; i++) {
      const again = await enroll(kp);
      assert.equal(again.http, 200);
      assert.equal(again.body.reused, true);
    }
    assert.equal(ef.count("POST /organization"), 1);
    assert.equal((await enroll(fresh())).http, 201, "queda cupo para otra");
  });

  it("si tarda en quedar lista, responde ready: false en lugar de fallar", async () => {
    ef.walletDelay = 1000;
    const r = await enroll(fresh());
    assert.equal(r.http, 201);
    assert.equal(r.body.ready, false);
  });

  it("sin prueba de que la llave es de quien la registra: 400 y Etherfuse ni se entera", async () => {
    const kp = fresh();
    const other = fresh();
    const cases: unknown[] = [undefined, "", 7, "x", "A".repeat(86) + "==", sign(other), sign(kp, "otro texto"), sign(kp, walletProofText(other.publicKey())), Buffer.from(kp.sign(Buffer.from(walletProofText(kp.publicKey())))).toString("base64")];
    for (const signature of cases) {
      const r = await registerWallet({ address: kp.publicKey(), signature });
      assert.equal(r.http, 400, String(signature));
      assert.equal(r.body.error?.code, "invalid_wallet_signature");
    }
    assert.equal(ef.calls.length, 0);
  });

  it("rechaza lo que no es una cuenta G…, y una llave secreta sin repetirla", async () => {
    const kp = Keypair.random();
    const leaked = await registerWallet({ address: kp.secret(), signature: sign(kp) });
    assert.equal(leaked.body.error?.code, "secret_key_detected");
    assert.ok(!JSON.stringify(leaked.body).includes(kp.secret()));
    assert.equal((await registerWallet({ address: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", signature: "" })).body.error?.code, "invalid_address");
    assert.equal((await registerWallet({})).body.error?.code, "missing_address");
    for (const code of ["invalid_address", "missing_address"]) assert.ok(MENSAJES_EN[code], `${code} tiene mensaje en inglés`);
    assert.equal(ef.calls.length, 0);
  });

  it("solo wallets de prueba: existen en testnet, con trustline, y no en la red principal", async () => {
    const reject = async (kp: Keypair, http: number, code: string) => {
      const r = await enroll(kp);
      assert.equal(r.body.error?.code, code);
      assert.equal(r.http, http);
    };
    await reject(Keypair.random(), 400, "destination_not_found");
    const bare = Keypair.random();
    ef.accounts.set(bare.publicKey(), [{ asset_type: "native", balance: "10000.0000000" }]);
    await reject(bare, 400, "no_trustline");
    const personal = fresh();
    ef.mainnet.add(personal.publicKey());
    await reject(personal, 400, "mainnet_wallet_rejected");
    ef.mainnetDown = true; // si no se puede saber, no se registra
    await reject(fresh(), 503, "horizon_unavailable");
    assert.equal(ef.wallets.length, 0);
  });

  it("una respuesta perdida se reintenta y no duplica; la de otra organización se explica", async () => {
    ef.forced.push({ match: "/payment_account", skip: 1, reply: "lands" }); // la primera es la lista
    const r = await enroll(fresh());
    assert.equal(r.http, 201, JSON.stringify(r.body));
    assert.equal(ef.wallets.length, 1);
    const kp = fresh();
    ef.taken.add(kp.publicKey());
    const taken = await enroll(kp);
    assert.equal(taken.http, 409);
    assert.equal(taken.body.error?.code, "wallet_unavailable");
  });

  it("límite por IP, y un registro que falla devuelve el cupo", async () => {
    process.env.VERCEL_ENV = "production";
    const bad = fresh();
    ef.taken.add(bad.publicKey());
    const enrollNow = (kp: Keypair) => {
      resetDexStateForTests();
      return enroll(kp);
    };
    for (let i = 0; i < 14; i++) assert.equal((await enrollNow(bad)).http, 409);
    for (let i = 0; i < 12; i++) assert.equal((await enrollNow(fresh())).http, 201);
    const over = await enrollNow(fresh());
    assert.equal(over.http, 429);
    assert.equal(over.body.error?.code, "wallet_registration_limited");
    assert.ok(Number(over.headers.get("retry-after")) > 0);
  });

  it("sin cupo de consultas a Horizon mainnet no registra: 503 con Retry-After", async () => {
    for (let i = 0; i < MAINNET_VERIFY_BURST; i++) assert.equal(await accountExists(fresh().publicKey(), "mainnet"), false);
    const kp = fresh();
    const r = await enroll(kp);
    assert.equal(r.http, 503);
    assert.equal(r.body.error?.code, "horizon_unavailable");
    assert.ok(Number(r.headers.get("retry-after")) > 0);
    assert.ok(!ef.wallets.some((w) => w.address === kp.publicKey()));
  });

  it("tope de wallets en la organización", async () => {
    ef.wallets = Array.from({ length: 299 }, (_, i) => ({ id: `dddddddd-0000-4000-8000-${String(i).padStart(12, "0")}`, address: Keypair.random().publicKey(), pending: 0 }));
    const r = await enroll(fresh());
    assert.equal(r.http, 503);
    assert.equal(r.body.error?.code, "wallet_limit_reached");
    assert.equal(r.headers.get("retry-after"), null, "esperar no libera espacio");
  });

  it("con una sk_test_ también, desde cualquier servidor; sin ella, solo desde nuestra página", async () => {
    const { secretKey, publishableKey } = createKeyPair(SECRET);
    const kp = fresh();
    const body = { address: kp.publicKey(), signature: sign(kp) };
    const server = { "sec-fetch-site": "" };
    for (const [headers, http, code] of [
      [server, 401, "missing_api_key"],
      [{ ...server, authorization: "Bearer sk_test_inventada" }, 401, "invalid_api_key"],
      [{ ...server, authorization: `Bearer ${publishableKey}` }, 403, "publishable_key_not_allowed"],
    ] as const) {
      const r = await registerWallet(body, headers);
      assert.deepEqual([r.http, r.body.error?.code], [http, code]);
    }
    assert.equal(ef.calls.length, 0);
    assert.equal((await registerWallet(body, { ...server, authorization: `Bearer ${secretKey}` })).http, 201);
  });

  it("no se llama desde otra página web, y sin llave de Etherfuse responde 503", async () => {
    const kp = fresh();
    assert.equal((await registerWallet({ address: kp.publicKey(), signature: sign(kp) }, { "sec-fetch-site": "cross-site" })).http, 403);
    delete process.env.ETHERFUSE_API_KEY;
    assert.equal((await enroll(kp)).body.error?.code, "not_configured");
  });
});

describe("Montos ocupados", () => {
  it("una orden sin depósito guarda su monto: la segunda recibe 409 y no se cancela la primera", async () => {
    const old = (await order()).body;
    const o = ef.orders.get(String(old.providerOrderId));
    assert.ok(o);
    o.createdAt = Date.now() - 20 * 60_000;
    const next = await order();
    assert.equal(next.http, 409, JSON.stringify(next.body));
    assert.equal(next.body.error?.code, "amount_in_use");
    assert.equal(ef.count("/cancel"), 0);
    assert.equal(ef.count("GET /orders"), 0);
    assert.equal((await act(simulate, "simulate-deposit", old)).body.status, "sending", "quien la creó todavía puede pagarla");
  });

  it("cancelar libera el monto; con el depósito hecho ya no se puede", async () => {
    const a = (await order()).body;
    const c = await act(cancel, "cancel", a);
    assert.equal(c.http, 200, JSON.stringify(c.body));
    assert.equal(c.body.cancelRequested, true);
    assert.equal(c.body.status, "expired", "espera a que Etherfuse la muestre cancelada");
    assert.equal((await get(a)).body.status, "expired");
    const again = await act(cancel, "cancel", a);
    assert.equal(again.http, 200, "repetirlo no falla");
    assert.equal(ef.count("/cancel"), 1);

    const b = await order();
    assert.equal(b.http, 201);
    assert.equal((await act(simulate, "simulate-deposit", b.body)).body.status, "sending");
    const late = await act(cancel, "cancel", b.body);
    assert.equal(late.http, 409);
    assert.equal(late.body.error?.code, "order_not_cancelable");
    assert.equal(ef.count("/cancel"), 1, "con el depósito hecho ni siquiera se le pide a Etherfuse");
  });

  it("un depósito recién aceptado no regresa a «esperando» ni se cancela, aunque Etherfuse tarde en mostrarlo", async () => {
    const a = (await order()).body;
    ef.slowDeposit = true;
    assert.equal((await act(simulate, "simulate-deposit", a)).body.status, "sending");
    assert.equal(ef.orders.get(String(a.providerOrderId))?.funding, undefined);
    assert.equal((await get(a)).body.status, "sending");
    assert.equal((await act(cancel, "cancel", a)).body.error?.code, "order_not_cancelable");
    const again = await act(simulate, "simulate-deposit", a);
    assert.deepEqual([again.body.status, again.body.reused], ["sending", true]);
    assert.equal(ef.count("fiat_received"), 1);
    assert.equal(ef.count("/cancel"), 0);
    ef.advance(String(a.providerOrderId), "canceled", { cancelReason: "fundingDeadlinePassed" });
    assert.equal((await get(a)).body.status, "expired", "manda lo que diga Etherfuse");
  });

  it("cancelar pide el token de esa orden, desde nuestro sitio y solo si es de Etherfuse", async () => {
    const a = (await order()).body;
    assert.equal((await act(cancel, "cancel", { ...a, token: "ord_falso" })).http, 401);
    assert.equal((await act(cancel, "cancel", a, { "sec-fetch-site": "cross-site" })).http, 403);
    const own = createOrder(SECRET, { amountMxn: 100, asset: "XLM", amountOut: 5, xlmPerUsdc: 2, usdMxn: 20, feesMxn: 0, dest: DEST });
    const r = await act(cancel, "cancel", { id: own.payload.id, token: own.token });
    assert.equal(r.body.error?.code, "provider_cancel_not_supported");
    assert.equal(ef.count("/cancel"), 0);
  });
});

describe("GET /quote?provider=etherfuse_sandbox", () => {
  const quote = async (query: string) => read(await inRequest(() => quoteRoute(new Request(`http://localhost/api/v1/quote?${query}`, { headers: { "x-real-ip": `198.51.100.${ip}` } }))));

  it("trae el precio y la comisión de Etherfuse, con caché y sin crear órdenes", async () => {
    const q = await quote("amount=100&to=USDC&provider=etherfuse_sandbox");
    assert.equal(q.http, 200, JSON.stringify(q.body));
    assert.equal(q.body.provider, "etherfuse_sandbox");
    assert.equal(q.body.amountOut, 5.0029225);
    assert.deepEqual(q.body.fees, { etherfuseBps: 20, totalMxn: 0.2 });
    assert.equal(q.body.warnings, undefined);
    await quote("amount=100&to=USDC&provider=etherfuse_sandbox");
    assert.equal(ef.count("/quote"), 1);
    assert.equal((await quote("amount=200&provider=etherfuse_sandbox")).http, 200);
    assert.equal(ef.count("/payment_accounts"), 1, "las cuentas se leen una vez");
    assert.equal(ef.orders.size, 0);
  });

  it("rechaza lo que el sandbox no hace", async () => {
    for (const [query, code] of [
      ["amount=100&to=XLM&provider=etherfuse_sandbox", "provider_asset_not_supported"],
      ["from=USDC&to=MXN&amount=5&provider=etherfuse_sandbox", "provider_asset_not_supported"],
      ["amount=500.01&provider=etherfuse_sandbox", "amount_too_high"],
      ["amount=49&provider=etherfuse_sandbox", "amount_too_low"],
      ["amount=100&provider=otro", "invalid_provider"],
    ]) {
      assert.equal((await quote(query)).body.error?.code, code, query);
    }
    assert.equal(ef.calls.length, 0);
  });
});

describe("Evidencia de Etherfuse", () => {
  const deps = () => ef.deps();
  const put = (n: number, o: Partial<Parameters<FakeEtherfuse["orders"]["set"]>[1]>) => {
    const id = `42d1e6c3-d853-453f-ab56-${String(n).padStart(12, "0")}`;
    ef.orders.set(id, { id, status: "completed", memo: `mongli:onr_test_${"abcdefghjkmn".slice(0, 11)}${"23456789"[n % 8]}`, amount: "100", out: "5.0029225", hash: n.toString(16).padStart(64, "0"), extra: {}, createdAt: IN_SPRINT + n, ...o });
    return id;
  };
  const IN_SPRINT = Date.parse("2027-01-15T18:00:00Z");

  it("cuenta solo las órdenes de nuestra API y revisa cada entrega en Horizon", async () => {
    put(1, { hash: HASH });
    put(2, { memo: null, hash: HASH }); // compra a mano en el panel
    put(3, { status: "created", hash: null });
    put(4, { status: "completed", hash: null });
    put(5, { hash: HASH, extra: { destination: { amount: "48.91", asset: "MXN", rail: "spei" } } }); // venta
    const e = await collectEtherfuseEvidence(deps());
    assert.deepEqual(e.counts, { created: 3, completed: 1, verified: 1, outside: 0 });
    assert.equal(e.items.length, 1);
    assert.deepEqual(
      { hash: e.items[0].hash, ledger: e.items[0].ledger, verified: e.items[0].verified, mxn: e.items[0].amountMxn, usdc: e.items[0].amountUsdc, to: e.items[0].destination },
      { hash: HASH, ledger: 6391073, verified: true, mxn: "100", usdc: "5.0029225", to: "GBLQ...WDVJ" },
    );
    assert.equal(e.truncated, false);
  });

  it("una transacción que no pagó Etherfuse no cuenta, y sin Horizon no se afirma nada", async () => {
    // Otro hash que el de arriba: las entregas revisadas se recuerdan.
    const other = "d".repeat(64);
    put(1, { hash: other });
    const next = ef.fetch;
    let feeAccount: string | null = null;
    const d = { ...deps(), fetch: (async (input: string, init?: RequestInit) => {
      if (!input.endsWith(`/transactions/${other}`)) return next(input, init);
      return feeAccount === null ? new Response("", { status: 503 }) : Response.json({ hash: other, successful: true, ledger: 7, created_at: "2026-12-22T22:37:02Z", source_account: DEST, fee_account: feeAccount });
    }) as typeof fetch };
    const down = await collectEtherfuseEvidence(d);
    assert.equal(down.items[0].verified, null);
    assert.deepEqual(down.counts, { created: 1, completed: 1, verified: 0, outside: 0 });
    feeAccount = DEST;
    const claimed = await collectEtherfuseEvidence(d);
    assert.equal(claimed.items[0].verified, false);
    assert.equal(claimed.counts.verified, 0);
  });

  it("si alguien crea una orden mientras se leen las páginas, ninguna se cuenta dos veces", async () => {
    for (let n = 1; n <= 150; n++) put(n, { hash: HASH });
    const next = ef.fetch;
    const d = { ...deps(), fetch: (async (input: string, init?: RequestInit) => {
      const response = await next(input, init);
      if (input.includes("pageNumber=0")) put(151, { hash: HASH }); // la última de la página 0 pasa a la página 1
      return response;
    }) as typeof fetch };
    assert.equal((await collectEtherfuseEvidence(d)).counts.completed, 150);
  });

  it("una orden con un estado nuevo no tira la lista", async () => {
    put(1, { hash: HASH });
    put(2, { status: "teleported", hash: null });
    assert.equal((await collectEtherfuseEvidence(deps())).counts.created, 1);
  });

  it("solo cuentan las creadas en el sprint, de 100 a 500 MXN; las demás completadas van aparte", async () => {
    const from = Date.parse(SPRINT_WINDOW.from);
    const to = Date.parse(SPRINT_WINDOW.to);
    const yes = [put(1, { hash: HASH, createdAt: from, amount: "100" }), put(2, { hash: HASH, createdAt: to - 1, amount: "500" })];
    const no = [
      put(3, { hash: HASH, createdAt: from - 1 }),
      put(4, { hash: HASH, createdAt: to }),
      put(5, { hash: HASH, amount: "99.99" }),
      put(6, { hash: HASH, amount: "500.01" }),
      put(7, { hash: HASH, extra: { createdAt: null } }),
    ];
    put(8, { status: "created", hash: null });
    put(9, { status: "created", hash: null, createdAt: from - 1 });
    const e = await collectEtherfuseEvidence(deps());
    assert.deepEqual(e.counts, { created: 3, completed: 2, verified: 2, outside: 5 });
    assert.deepEqual(e.items.map((i) => i.providerOrderId).sort(), yes.sort());
    assert.deepEqual(e.outside.map((i) => i.providerOrderId).sort(), no.sort());
    assert.ok(e.outside.every((i) => i.verified));
    assert.deepEqual(e.window, { from: "2027-01-04T06:00:00Z", to: "2027-02-03T06:00:00Z", minMxn: 100, maxMxn: 500 });
    assert.deepEqual([SPRINT_WINDOW.from, SPRINT_WINDOW.to], [INICIO_SPRINT, FIN_SPRINT], "el mismo rango que scripts/metricas-cierre.mjs");
  });

  it("muestra hasta 100 que cuentan y 50 que no; solo las primeras vuelven un mínimo los conteos", async () => {
    for (let n = 1; n <= 51; n++) put(n, { hash: HASH, createdAt: Date.parse(SPRINT_WINDOW.from) - n });
    for (let n = 101; n <= 200; n++) put(n, { hash: HASH });
    const e = await collectEtherfuseEvidence(deps());
    assert.deepEqual([e.counts.completed, e.items.length, e.counts.outside, e.outside.length, e.truncated], [100, 100, 51, 50, false]);
    put(201, { hash: HASH });
    const more = await collectEtherfuseEvidence(deps());
    assert.deepEqual([more.counts.completed, more.items.length, more.truncated], [101, 100, true]);
  });

  it("recorre las páginas con tope y avisa si faltó", async () => {
    for (let n = 1; n <= 5001; n++) put(n, { status: "created", hash: null });
    const e = await collectEtherfuseEvidence(deps());
    assert.equal(e.counts.created, 5000);
    assert.equal(e.truncated, true);
    assert.equal(ef.count("GET /orders"), 50);
  });

  it("sin llave no hay evidencia que mostrar", async () => {
    assert.equal(await getEtherfuseEvidence(ef.deps({})), null);
    assert.equal(ef.calls.length, 0);
  });
});
