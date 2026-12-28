/*
 * Órdenes guardadas en la base y sin duplicados: la misma Idempotency-Key devuelve la misma orden, también si el proceso
 * se cae a la mitad. Con las rutas de verdad, las migraciones de verdad y la red simulada (globalThis.fetch).
 *   TEST_DATABASE_URL=postgres://… tsx --test tests/ramp-orders-db.test.ts   # contra un Postgres de verdad
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { inRequest } from "./next-request"; // antes que las rutas
import { POST as cancel } from "../src/app/api/v1/ramp/orders/[id]/cancel/route";
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { setDatabase, type Database, type Row } from "../src/lib/server/db";
import { PENDING_ORDERS_PER_APP, PENDING_ORDERS_TOTAL } from "../src/lib/server/order-store";
import { ORDER_TTL_MS, ORDERS_PER_HOUR_PER_IP } from "../src/lib/server/orders";
import { defaultSettlementDeps, resetSettlementState } from "../src/lib/server/settlement";
import { FakeEtherfuse, HASH, KEY } from "./etherfuse-fake";
import { testDatabase, type TestDatabase } from "./test-db";

const SECRET = "secreto-de-prueba-0123456789abcdefghij";
const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const ENV = ["MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "MONGLI_TESTNET_SECRET"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

type Body = Record<string, unknown> & { error?: { code: string; message: string }; settlement: Record<string, unknown> };
let db: TestDatabase;
let ef: FakeEtherfuse;
let ip = 0;
/** La app de esta prueba. */
let app = createKeyPair(SECRET);
let errors: string[] = [];

before(async () => {
  db = await testDatabase();
});
after(() => db.close());

beforeEach(async () => {
  // Las de la prueba anterior no ocupan lugar entre las que esperan su depósito.
  await db.sql("update ramp_orders set status = 'failed', failure_code = 'prueba_terminada' where status in ('quote_created', 'awaiting_deposit')");
  app = createKeyPair(SECRET);
  process.env.MONGLI_KEY_SECRET = SECRET;
  process.env.ETHERFUSE_API_KEY = KEY;
  process.env.MONGLI_TESTNET_SECRET = Keypair.random().secret();
  ef = new FakeEtherfuse(DEST);
  ip++;
  ef.seq = ip * 1000; // Etherfuse nunca repite ids
  errors = [];
  resetSettlementState();
  clearCache();
  setDatabase(db);
  mock.method(globalThis, "fetch", net);
  mock.method(defaultSettlementDeps, "sleep", async () => {});
  mock.method(console, "error", (line: unknown) => errors.push(String(line)));
});
afterEach(() => {
  setDatabase(undefined);
  mock.restoreAll();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** Etherfuse y Horizon de mentira, más lo que pide la cotización de una orden self_test. */
const net = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("https://open.er-api.com")) return Response.json({ result: "success", rates: { MXN: 20 } });
  if (url.startsWith("https://horizon.stellar.org/paths/strict-send")) return Response.json({ _embedded: { records: [{ source_amount: "100", destination_amount: "10", path: [] }] } });
  if (url.startsWith("https://horizon-testnet.stellar.org/accounts/") && !url.includes(DEST)) return new Response("{}", { status: 404 });
  return ef.fetch(input, init);
}) as typeof fetch;

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
/** Un navegador en nuestra página: sin llave. */
const PAGE = { authorization: "", "sec-fetch-site": "same-origin" };
const ANON = { authorization: "" };
const headers = (extra: Record<string, string> = {}): Record<string, string> =>
  Object.fromEntries(Object.entries({ "x-real-ip": `198.51.100.${ip}`, "content-type": "application/json", ...bearer(app.secretKey), ...extra }).filter(([, v]) => v !== ""));
const read = async (r: Response) => ({ http: r.status, headers: r.headers, body: (await r.json()) as Body, replayed: r.headers.get("idempotent-replayed") === "true" });
const send = async (key: string | null, body: Record<string, unknown> = {}, extra: Record<string, string> = {}) =>
  read(
    await inRequest(() =>
      create(
        new Request("http://localhost/api/v1/ramp/orders", {
          method: "POST",
          headers: headers({ ...(key === null ? {} : { "idempotency-key": key }), ...extra }),
          body: JSON.stringify({ amountMxn: 100, destination: DEST, ...body }),
        }),
      ),
    ),
  );
const on = async (route: typeof simulate, b: Body, path: string, method: string) =>
  read(await inRequest(() => route(new Request(`http://localhost/api/v1/ramp/orders/${b.id}${path}`, { method, headers: headers({ ...ANON, "x-order-token": String(b.token), "content-type": "" }) }), { params: Promise.resolve({ id: String(b.id) }) })));
const get = (b: Body) => on(status, b, "", "GET");
const deposit = (b: Body) => on(simulate, b, "/simulate-deposit", "POST");

const row = async (b: Body): Promise<Row> => (await db.sql("select * from ramp_orders where public_id = $1", [b.id]))[0];
const history = async (b: Body) =>
  (await db.sql("select to_status from ramp_order_events e join ramp_orders o on o.id = e.ramp_order_id where o.public_id = $1 order by e.id", [b.id])).map((r) => r.to_status);
const count = async (where = "true") => Number((await db.sql(`select count(*) as n from ramp_orders where ${where}`))[0].n);

/** La base de siempre, pero falla cuando `when` reconoce la consulta: antes de ejecutarla o después. */
function failing(when: (sql: string) => boolean, moment: "before" | "after" = "before"): Database {
  return {
    async connect() {
      const c = await db.connect();
      return {
        ...c,
        query: async (text, params) => {
          const fails = when(text);
          const rows = fails && moment === "before" ? [] : await c.query(text, params);
          if (fails) throw new Error("Connection terminated unexpectedly");
          return rows;
        },
      };
    },
  };
}

describe("La misma Idempotency-Key devuelve la misma orden", () => {
  it("repetir la petición: 200, Idempotent-Replayed, el mismo id, token y orden de Etherfuse", async () => {
    const key = randomUUID();
    const first = await send(key);
    assert.equal(first.http, 201, JSON.stringify(first.body));
    assert.equal(first.replayed, false);
    const again = await send(key);
    assert.equal(again.http, 200);
    assert.equal(again.replayed, true);
    assert.deepEqual(again.body, first.body, "la respuesta completa es igual, con el token");
    assert.equal(ef.orders.size, 1);
    assert.equal(ef.count("POST /organization/11111111-2222-4333-8444-555555555555/quote"), 1);
  });

  it("queda guardada con sus montos, su orden de Etherfuse y su historial", async () => {
    const b = (await send(randomUUID(), { amountMxn: "137.50" })).body;
    const r = await row(b);
    assert.equal(Number(r.fiat_amount_minor), 13750);
    assert.equal(Number(r.crypto_amount_minor), Math.round(Number(b.amountOut) * 1e7));
    assert.equal(r.provider, "etherfuse_sandbox");
    assert.equal(r.provider_ref, b.providerOrderId);
    assert.equal(r.destination_address, DEST);
    assert.equal(r.customer_id, null);
    assert.equal(r.client_app, app.app);
    assert.equal(r.mode, "test");
    assert.equal((r.quote_expires_at as Date).toISOString(), b.expiresAt);
    assert.deepEqual(await history(b), ["quote_created", "awaiting_deposit"]);
    const everything = JSON.stringify([await db.sql("select * from ramp_orders"), await db.sql("select id::text, key, recovery_point, response_body from idempotency_keys")]);
    assert.ok(!everything.includes("ord_"), "el token no se guarda");
  });

  it("al repetirla después del depósito trae el estado de ahora, y la base llega hasta completed con su hash", async () => {
    const key = randomUUID();
    const b = (await send(key, { amountMxn: 102 })).body;
    assert.equal((await deposit(b)).body.status, "sending");
    assert.deepEqual(await history(b), ["quote_created", "awaiting_deposit", "deposit_received", "converting", "sending"]);
    ef.advance(String(b.providerOrderId), "completed", { deliveryTransactionId: null });
    assert.equal((await get(b)).body.status, "completed");
    assert.equal((await row(b)).status, "sending", "sin hash todavía no se da por entregada");
    ef.advance(String(b.providerOrderId), "completed");
    const again = await send(key, { amountMxn: 102 });
    assert.equal(again.body.id, b.id);
    assert.equal(again.body.status, "completed");
    assert.equal(again.body.settlement.hash, HASH);
    const r = await row(b);
    assert.equal(r.status, "completed");
    assert.equal(r.stellar_tx_hash, HASH);
    assert.equal(r.provider_status, "completed");
    // Una lectura atrasada no la regresa.
    ef.advance(String(b.providerOrderId), "funded");
    await get(b);
    assert.equal((await row(b)).status, "completed");
    assert.deepEqual(errors, []);
  });

  it("con otro monto, destino, activo o proveedor: 422 y no se crea nada", async () => {
    const key = randomUUID();
    await send(key, { amountMxn: 103 });
    for (const other of [{ amountMxn: 104 }, { amountMxn: 103, destination: Keypair.random().publicKey() }, { amountMxn: 103, asset: "XLM" }, { amountMxn: 103, provider: "self_test" }]) {
      const r = await send(key, other, { "accept-language": "en" });
      assert.equal(r.http, 422, JSON.stringify(other));
      assert.equal(r.body.error?.code, "idempotency_mismatch");
      assert.match(String(r.body.error?.message), /^That Idempotency-Key/);
    }
    assert.equal((await send(key, { amountMxn: "103.00" })).http, 200, "el mismo monto escrito de otra forma sí es la misma petición");
    assert.equal(ef.orders.size, 1);
  });

  it("sin llave o con una inválida: 400, antes de tocar nada", async () => {
    const n = await count();
    assert.equal((await send(null)).body.error?.code, "missing_idempotency_key");
    assert.equal((await send(" ")).body.error?.code, "missing_idempotency_key");
    assert.equal((await send("x".repeat(256))).body.error?.code, "invalid_idempotency_key");
    assert.equal(ef.calls.length, 0);
    assert.equal(await count(), n);
  });

  it("peticiones iguales al mismo tiempo: una sola orden", async () => {
    const key = randomUUID();
    const all = await Promise.all(Array.from({ length: 6 }, () => send(key, { amountMxn: 105 })));
    const ok = all.filter((r) => r.http < 300);
    const waiting = all.filter((r) => r.http >= 300);
    assert.ok(ok.length >= 1);
    assert.equal(ok.filter((r) => r.http === 201).length, 1);
    assert.equal(new Set(ok.map((r) => r.body.id)).size, 1);
    for (const r of waiting) {
      assert.equal(r.http, 409);
      assert.equal(r.body.error?.code, "idempotency_in_progress");
      assert.equal(r.headers.get("retry-after"), "2");
    }
    assert.equal(ef.orders.size, 1);
    assert.equal(await count("fiat_amount_minor = 10500"), 1);
    assert.equal((await send(key, { amountMxn: 105 })).body.id, ok[0].body.id);
  });

  it("una orden self_test también: mismo token, sin volver a cotizar, y cada app tiene sus llaves", async () => {
    const key = "pedido-1";
    const sk = [createKeyPair(SECRET), createKeyPair(SECRET)].map((k) => ({ app: k.app, auth: bearer(k.secretKey) }));
    const body = { amountMxn: 5000, asset: "XLM" };
    const anon = await send(key, body, ANON);
    assert.equal(anon.http, 201, JSON.stringify(anon.body));
    assert.equal(anon.body.provider, "self_test");
    assert.equal((await row(anon.body)).client_app, null);
    assert.deepEqual((await send(key, body, ANON)).body, anon.body);
    const a = await send(key, body, sk[0].auth);
    const b = await send(key, { ...body, amountMxn: 600 }, sk[1].auth);
    assert.deepEqual([a.http, b.http], [201, 201]);
    assert.equal(new Set([anon.body.id, a.body.id, b.body.id]).size, 3);
    assert.equal((await row(a.body)).client_app, sk[0].app);
    assert.equal((await row(a.body)).provider, "sandbox");
    assert.equal((await send(key, body, sk[0].auth)).body.id, a.body.id);
  });

  it("una sk_test inválida se rechaza en lugar de ignorarse; una pk_test cuenta como sin llave si paga nuestra cuenta", async () => {
    for (const body of [{}, { asset: "XLM" }]) {
      const r = await send(randomUUID(), body, bearer("sk_test_no-es-una-llave"));
      assert.equal(r.http, 401);
    }
    const pk = bearer(app.publishableKey);
    assert.equal((await send(randomUUID(), { amountMxn: 106 }, pk)).body.error?.code, "publishable_key_not_allowed");
    assert.equal(ef.calls.length, 0);
    const own = await send(randomUUID(), { amountMxn: 106, asset: "XLM" }, pk);
    assert.equal(own.http, 201, JSON.stringify(own.body));
    assert.equal((await row(own.body)).client_app, null);
  });

  it("repetir no gasta cupo, y sigue funcionando con el cupo agotado", async () => {
    const key = randomUUID();
    const body = { amountMxn: 5000, asset: "XLM" };
    const first = await send(key, body);
    for (let i = 0; i < 5; i++) assert.equal((await send(key, body)).http, 200);
    for (let i = 1; i < ORDERS_PER_HOUR_PER_IP; i++) assert.equal((await send(randomUUID(), body)).http, 201, `orden ${i + 1}`);
    const n = await count();
    const over = await send(randomUUID(), body);
    assert.equal(over.http, 429);
    assert.equal(over.body.error?.code, "order_creation_limited");
    assert.ok(Number(over.headers.get("retry-after")) > 3000);
    assert.equal((await send(key, body)).body.id, first.body.id);
    assert.equal(await count(), n);
  });
});

describe("Tope de órdenes que esperan su depósito", () => {
  const full = async (n: number, amountMxn: number, extra?: Record<string, string>) => {
    const out: Body[] = [];
    for (let i = 0; i < n; i++) {
      const r = await send(randomUUID(), { amountMxn: amountMxn + i }, extra);
      assert.equal(r.http, 201, JSON.stringify(r.body));
      out.push(r.body);
    }
    return out;
  };
  const refused = (r: Awaited<ReturnType<typeof send>>) => {
    assert.equal(r.http, 429, JSON.stringify(r.body));
    assert.equal(r.body.error?.code, "pending_orders_limit");
    const wait = Number(r.headers.get("retry-after"));
    assert.ok(wait > 23 * 60 && wait <= 25 * 60, `Retry-After: ${wait}`);
  };

  it("3 por app: la cuarta espera, otra app no, y repetir una llave sigue funcionando", async () => {
    const key = randomUUID();
    const first = (await send(key, { amountMxn: 150 })).body;
    await full(PENDING_ORDERS_PER_APP - 1, 151);
    const fourth = randomUUID();
    const over = await send(fourth, { amountMxn: 153 });
    refused(over);
    assert.match(String(over.body.error?.message), /3 órdenes esperando su depósito/);
    assert.match(String((await send(fourth, { amountMxn: 153 }, { "accept-language": "en" })).body.error?.message), /^There are already 3 orders/);
    assert.equal(ef.orders.size, 3, "no se creó en Etherfuse");
    assert.equal(await count("fiat_amount_minor = 15300"), 0);
    assert.equal((await send(key, { amountMxn: 150 })).body.id, first.id);
    assert.equal((await send(randomUUID(), { amountMxn: 154 }, bearer(createKeyPair(SECRET).secretKey))).http, 201);
    assert.equal((await send(randomUUID(), { amountMxn: 153, asset: "XLM" })).http, 201, "las que paga nuestra cuenta no cuentan");
    await deposit(first);
    assert.equal((await send(fourth, { amountMxn: 153 })).http, 201, "la misma llave sirve cuando hay lugar");
  });

  it("dejan de contar con el depósito hecho, canceladas o vencidas", async () => {
    const [a, b, c] = await full(3, 160);
    refused(await send(randomUUID(), { amountMxn: 163 }));
    assert.equal((await deposit(a)).body.status, "sending");
    await full(1, 163);

    refused(await send(randomUUID(), { amountMxn: 164 }));
    const canceled = await on(cancel, b, "/cancel", "POST");
    assert.deepEqual([canceled.http, canceled.body.status], [200, "expired"], "responde cuando Etherfuse ya la canceló");
    assert.equal((await row(b)).status, "expired");
    await full(1, 164);

    refused(await send(randomUUID(), { amountMxn: 165 }));
    await db.sql("alter table ramp_orders disable trigger user");
    await db.sql("update ramp_orders set created_at = created_at - interval '26 minutes', quote_expires_at = quote_expires_at - interval '26 minutes' where public_id = $1", [c.id]);
    await db.sql("alter table ramp_orders enable trigger user");
    assert.equal((await row(c)).status, "awaiting_deposit", "nadie ha vuelto a leerla");
    await full(1, 165);
  });

  it("si Etherfuse tarda en cancelarla, la orden sigue ocupando su lugar hasta que de verdad lo esté", async () => {
    const [a] = await full(3, 170);
    const real = ef.orders.get(String(a.providerOrderId));
    assert.ok(real);
    mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
      const r = await net(input, init);
      if (input.endsWith("/cancel")) real.canceling = 100;
      return r;
    }) as typeof fetch);
    const r = await on(cancel, a, "/cancel", "POST");
    assert.deepEqual([r.http, r.body.status, r.body.cancelRequested], [200, "awaiting_deposit", true]);
    refused(await send(randomUUID(), { amountMxn: 173 }));
    real.canceling = 0;
    assert.equal((await get(a)).body.status, "expired");
    await full(1, 173);
  });

  it("20 entre todas", async () => {
    let amount = 200;
    for (let left = PENDING_ORDERS_TOTAL; left > 0; left -= PENDING_ORDERS_PER_APP) {
      ip = 100 + left; // el cupo por hora es aparte
      await full(Math.min(left, PENDING_ORDERS_PER_APP), amount, bearer(createKeyPair(SECRET).secretKey));
      amount += PENDING_ORDERS_PER_APP;
    }
    const over = await send(randomUUID(), { amountMxn: amount });
    refused(over);
    assert.match(String(over.body.error?.message), /20 órdenes de prueba/);
    refused(await send(randomUUID(), { amountMxn: amount }, PAGE));
    assert.equal(ef.orders.size, PENDING_ORDERS_TOTAL);
  });

  it("varias al mismo tiempo no se cuelan", async () => {
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => send(randomUUID(), { amountMxn: 230 + i })));
    assert.deepEqual(all.map((r) => r.http).sort(), [201, 201, 201, 429, 429, 429]);
    assert.equal(ef.orders.size, 3);
  });

  it("desde nuestra página cuentan por conexión, y la IP no se guarda", async () => {
    const from = (host: number) => ({ ...PAGE, "x-real-ip": `203.0.113.${host}` });
    const one = await full(3, 240, from(7));
    refused(await send(randomUUID(), { amountMxn: 243 }, from(7)));
    const [other] = await full(1, 244, from(8));
    const [a, b, c] = [(await row(one[0])).client_app, (await row(one[2])).client_app, (await row(other)).client_app];
    assert.match(String(a), /^app_web[0-9a-f]{24}$/);
    assert.equal(a, b);
    assert.notEqual(a, c);
    const everything = JSON.stringify(await Promise.all(["ramp_orders", "idempotency_keys", "ramp_order_events"].map((t) => db.sql(`select * from ${t}`))));
    assert.ok(!everything.includes("203.0.113."), "ninguna tabla tiene la IP");
  });
});

describe("Si algo falla a la mitad, el reintento no duplica", () => {
  it("Etherfuse la creó pero su respuesta se perdió: el reintento devuelve esa misma", async () => {
    const key = randomUUID();
    for (let i = 0; i < 3; i++) ef.forced.push({ match: "/order", reply: i === 0 ? "lands" : "timeout" });
    ef.forced.push({ match: "GET /organization/11111111-2222-4333-8444-555555555555/order/", reply: "timeout" });
    const lost = await send(key, { amountMxn: 110 });
    assert.equal(lost.http, 503);
    assert.equal(ef.orders.size, 1);
    const again = await send(key, { amountMxn: 110 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.equal(ef.orders.size, 1, "no se creó otra");
    assert.equal(again.body.providerOrderId, [...ef.orders.keys()][0]);
    assert.equal(ef.orders.get(String(again.body.providerOrderId))?.memo, `mongli:${again.body.id}`);
    assert.equal((await send(key, { amountMxn: 110 })).body.token, again.body.token);
  });

  it("no llegó a Etherfuse: el reintento la crea con la misma cotización", async () => {
    const key = randomUUID();
    for (let i = 0; i < 4; i++) ef.forced.push({ match: "/order", reply: "timeout" });
    assert.equal((await send(key, { amountMxn: 111 })).http, 503);
    assert.equal(ef.orders.size, 0);
    assert.equal(await count("fiat_amount_minor = 11100"), 1);
    assert.equal((await send(key, { amountMxn: 111 })).http, 201);
    assert.equal(ef.count("/quote"), 1);
    assert.equal(await count("fiat_amount_minor = 11100"), 1);
  });

  it("no llegó y la cotización ya venció: se descarta y se crea otra", async () => {
    const key = randomUUID();
    for (let i = 0; i < 4; i++) ef.forced.push({ match: "/order", reply: "timeout" });
    assert.equal((await send(key, { amountMxn: 112 })).http, 503);
    ef.now += 130_000;
    const again = await send(key, { amountMxn: 112 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.equal(ef.count("/quote"), 2);
    const rows = await db.sql("select status, failure_code from ramp_orders where fiat_amount_minor = 11200 order by created_at");
    assert.deepEqual(rows.map((r) => [r.status, r.failure_code]), [["failed", "quote_expired"], ["awaiting_deposit", null]]);
  });

  it("se retoma cuando ya venció su plazo: se descarta y se crea otra", async () => {
    const key = randomUUID();
    ef.forced.push({ match: "/order", reply: "lands" }, { match: "/order", reply: "timeout" }, { match: "/order", reply: "timeout" }, { match: "/order", reply: "timeout" });
    assert.equal((await send(key, { amountMxn: 113 })).http, 503);
    const [old] = ef.orders.keys();
    ef.advance(old, "canceled", { cancelReason: "fundingDeadlinePassed" });
    const again = await send(key, { amountMxn: 113 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.notEqual(again.body.providerOrderId, old);
  });

  it("Etherfuse dijo que no (monto ocupado): la orden queda fallida y la misma llave sirve después", async () => {
    const other = await send(randomUUID(), { amountMxn: 114 });
    const key = randomUUID();
    assert.equal((await send(key, { amountMxn: 114 })).body.error?.code, "amount_in_use");
    assert.equal(await count("fiat_amount_minor = 11400 and status = 'failed' and failure_code = 'pending_order_same_amount'"), 1);
    ef.advance(String(other.body.providerOrderId), "canceled", { cancelReason: "requested" });
    const again = await send(key, { amountMxn: 114 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.equal(again.replayed, false);
  });

  it("si no se creó nada, la misma llave sirve con el monto corregido; ya con orden, no", async () => {
    await send(randomUUID(), { amountMxn: 116 });
    const key = randomUUID();
    assert.equal((await send(key, { amountMxn: 116 })).body.error?.code, "amount_in_use");
    const fixed = await send(key, { amountMxn: 116.01 });
    assert.equal(fixed.http, 201, JSON.stringify(fixed.body));
    const again = await send(key, { amountMxn: 116.01 });
    assert.deepEqual([again.http, again.replayed, again.body.id], [200, true, fixed.body.id]);
    assert.equal((await send(key, { amountMxn: 116 })).body.error?.code, "idempotency_mismatch");
    assert.deepEqual(errors, []);
  });

  it("un rechazo que se puede arreglar (wallet sin registrar) no quema la llave", async () => {
    const key = randomUUID();
    const destination = Keypair.random().publicKey();
    ef.accounts.set(destination, ef.accounts.get(DEST) as Record<string, unknown>[]);
    mock.method(globalThis, "fetch", ef.fetch as typeof fetch);
    assert.equal((await send(key, { amountMxn: 115, destination })).body.error?.code, "destination_not_registered");
    ef.wallets.push({ id: "cccccccc-0000-4000-8000-000000000099", address: destination, pending: 0 });
    assert.equal((await send(key, { amountMxn: 115, destination })).http, 201);
  });

  it("la base se cae al confirmar: 503, y al volver sigue siendo la misma orden", async () => {
    const key = randomUUID();
    setDatabase(failing((sql) => sql.includes("set status = 'awaiting_deposit'")));
    const lost = await send(key, { amountMxn: 116 });
    assert.equal(lost.http, 503);
    assert.equal(lost.body.error?.code, "database_unavailable");
    assert.equal(lost.headers.get("retry-after"), "5");
    assert.equal(ef.orders.size, 1);
    setDatabase(db);
    const again = await send(key, { amountMxn: 116 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.equal(ef.orders.size, 1);
  });

  it("la confirmación sí entró pero su respuesta se perdió: el reintento la reconoce", async () => {
    const key = randomUUID();
    let n = 0;
    setDatabase(failing((sql) => sql === "commit" && ++n === 3, "after")); // 1 = apartar la llave, 2 = guardar, 3 = confirmar
    assert.equal((await send(key, { amountMxn: 117 })).http, 503);
    setDatabase(db);
    const again = await send(key, { amountMxn: 117 });
    assert.equal(again.http, 200);
    assert.equal(again.replayed, true);
    assert.equal(ef.orders.size, 1);
  });

  it("la base no responde al crear: 503 sin llamar a Etherfuse; consultar una orden sigue funcionando", async () => {
    const b = (await send(randomUUID(), { amountMxn: 118 })).body;
    const calls = ef.count("/quote");
    setDatabase({ connect: () => Promise.reject(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })) });
    const r = await send(randomUUID(), { amountMxn: 119 });
    assert.equal(r.http, 503);
    assert.equal(r.body.error?.code, "database_unavailable");
    assert.equal(ef.count("/quote"), calls);
    assert.equal((await get(b)).body.status, "awaiting_deposit");
    assert.equal((await deposit(b)).body.status, "sending");
    setDatabase(db);
    await get(b);
    assert.equal((await row(b)).status, "sending", "se pone al día en la siguiente lectura");
  });

  it("el proceso que la apartó se cayó: mientras no vence, 409; después, el reintento la retoma", async () => {
    const key = randomUUID();
    // Se cae justo después de crearla en Etherfuse: no confirma ni suelta el apartado.
    setDatabase(failing((sql) => sql.includes("set status = 'awaiting_deposit'") || sql.includes("locked_at = null")));
    assert.equal((await send(key, { amountMxn: 120 })).http, 503);
    setDatabase(db);
    assert.equal((await send(key, { amountMxn: 120 })).body.error?.code, "idempotency_in_progress");
    await db.sql("update idempotency_keys set locked_at = locked_at - interval '10 minutes' where locked_at is not null");
    const again = await send(key, { amountMxn: 120 });
    assert.equal(again.http, 201, JSON.stringify(again.body));
    assert.equal(ef.orders.size, 1);
  });

  it("dos dueños de la misma llave (el primero solo iba lento): se crea una sola orden", async () => {
    const key = randomUUID();
    let slow: Promise<Awaited<ReturnType<typeof send>>> | null = null;
    let resume = () => {};
    const paused = new Promise<void>((r) => (resume = r));
    let first = true;
    mock.method(globalThis, "fetch", (async (input: string, init?: RequestInit) => {
      if (first && input.endsWith("/quote")) {
        first = false;
        await paused; // el primero se queda aquí más de lo que dura su apartado
      }
      return net(input, init);
    }) as typeof fetch);
    slow = send(key, { amountMxn: 121 });
    while (first) await new Promise((r) => setTimeout(r, 5));
    await db.sql("update idempotency_keys set locked_at = locked_at - interval '10 minutes' where locked_at is not null");
    const second = await send(key, { amountMxn: 121 });
    assert.equal(second.http, 201, JSON.stringify(second.body));
    resume();
    const late = await slow;
    assert.equal(late.http, 409, JSON.stringify(late.body));
    assert.equal(ef.orders.size, 1);
    assert.equal(await count("fiat_amount_minor = 12100"), 1);
    assert.equal((await send(key, { amountMxn: 121 })).body.id, second.body.id);
  });
});

describe("Estados que Etherfuse puede dar", () => {
  it("failed, refunded y expired se anotan por el camino que permite la base", async () => {
    const make = async (amountMxn: number) => (await send(randomUUID(), { amountMxn })).body;
    const failed = await make(130);
    ef.advance(String(failed.providerOrderId), "failed", { failure: { code: "fulfillmentFailed", message: "x" } });
    await get(failed);
    assert.deepEqual([(await row(failed)).status, (await row(failed)).failure_code], ["failed", "fulfillment_failed"]);

    const refunded = await make(131);
    ef.advance(String(refunded.providerOrderId), "refunded");
    await get(refunded);
    assert.deepEqual(await history(refunded), ["quote_created", "awaiting_deposit", "deposit_received", "refund_pending", "refunded"]);

    const canceled = await make(132);
    await on(cancel, canceled, "/cancel", "POST");
    await get(canceled);
    assert.equal((await row(canceled)).status, "expired");

    const late = await make(133);
    const real = Date.now;
    mock.method(Date, "now", () => real() + ORDER_TTL_MS + 1000);
    await get(late);
    assert.equal((await row(late)).status, "expired");
    ef.advance(String(late.providerOrderId), "funded"); // el depósito sí había llegado
    await get(late);
    assert.equal((await row(late)).status, "sending");

    const lost = await make(134); // el depósito entró, pero la siguiente lectura ya la encuentra fallida
    mock.method(Date, "now", () => real() + 3 * ORDER_TTL_MS);
    await get(lost);
    assert.equal((await row(lost)).status, "expired");
    ef.advance(String(lost.providerOrderId), "failed", { failure: { code: "fulfillmentFailed", message: "x" } });
    await get(lost);
    assert.deepEqual((await history(lost)).slice(-3), ["expired", "deposit_received", "failed"]);
    assert.deepEqual(errors, []);
  });
});
