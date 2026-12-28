/*
 * Avisos de Etherfuse (POST /api/v1/webhooks/etherfuse): firma, repetidos y confirmación con una consulta. Con las rutas
 * de verdad, las migraciones de verdad y la red simulada (globalThis.fetch).
 *   TEST_DATABASE_URL=postgres://… tsx --test tests/etherfuse-webhook.test.ts   # contra un Postgres de verdad
 */
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { inRequest } from "./next-request"; // antes que las rutas
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { GET as notAllowed, POST as receive } from "../src/app/api/v1/webhooks/etherfuse/route";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { setDatabase, type Database, type Row } from "../src/lib/server/db";
import { canonicalJson, signatureIsValid, webhookSecrets } from "../src/lib/server/etherfuse-webhook";
import { resetSettlementState } from "../src/lib/server/settlement";
import { FakeEtherfuse, KEY, ORG } from "./etherfuse-fake";
import { testDatabase, type TestDatabase } from "./test-db";

const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const newSecret = () => `${randomBytes(32).toString("base64url")}=`;
const SECRET = newSecret();
const ENV = ["MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "ETHERFUSE_WEBHOOK_SECRET", "MONGLI_TESTNET_SECRET"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

type Json = Record<string, unknown>;
type Body = Json & { error?: { code: string; message: string } };
let db: TestDatabase;
let ef: FakeEtherfuse;
let n = 0;
let errors: string[] = [];

before(async () => {
  db = await testDatabase();
});
after(() => db.close());

beforeEach(async () => {
  // Las de la prueba anterior no ocupan lugar entre las que esperan su depósito.
  await db.sql("update ramp_orders set status = 'failed', failure_code = 'prueba_terminada' where status in ('quote_created', 'awaiting_deposit')");
  process.env.MONGLI_KEY_SECRET = "secreto-de-prueba-0123456789abcdefghij";
  process.env.ETHERFUSE_API_KEY = KEY;
  process.env.ETHERFUSE_WEBHOOK_SECRET = SECRET;
  process.env.MONGLI_TESTNET_SECRET = Keypair.random().secret();
  ef = new FakeEtherfuse(DEST);
  n++;
  ef.seq = n * 1000;
  errors = [];
  resetSettlementState();
  clearCache();
  setDatabase(db);
  mock.method(globalThis, "fetch", ef.fetch);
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

/* ------------------------------------------------------------------ */
/* Lo que hace Etherfuse                                               */
/* ------------------------------------------------------------------ */

const sign = (body: unknown, secret = SECRET) =>
  `sha256=${createHmac("sha256", Buffer.from(secret, "base64url")).update(canonicalJson(body)).digest("hex")}`;

/** Cada entrega tiene su propio hash: la base no acepta el mismo en dos órdenes. */
const hashOf = (o: { ref: string }) => createHash("sha256").update(o.ref).digest("hex");
const complete = (o: { ref: string }) => ef.advance(o.ref, "completed", { deliveryTransactionId: hashOf(o) });

/** El aviso de una orden tal como está ahora en el sandbox de mentira. */
async function notice(orderId: string, over: Json = {}): Promise<Json> {
  const order = await (await ef.fetch(`https://api.sand.etherfuse.com/organization/${ORG}/order/${orderId}`, { headers: { authorization: KEY } })).json();
  ef.calls.pop(); // esta consulta no la hizo nuestro servidor
  return { event: "orderUpdated", eventId: randomUUID(), occurredAt: new Date().toISOString(), order, ...over };
}

const post = async (raw: string, signature: string | null, headers: Record<string, string> = {}) => {
  const request = new Request("http://localhost/api/v1/webhooks/etherfuse", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": `198.51.100.${n}`, ...(signature === null ? {} : { "x-signature": signature }), ...headers },
    body: raw,
  });
  const r = await inRequest(() => receive(request));
  return { http: r.status, headers: r.headers, body: (await r.json()) as Body };
};
const deliver = (event: Json, signature: string | null = sign(event)) => post(JSON.stringify(event), signature);

/* ------------------------------------------------------------------ */
/* Lo que hace quien usa la rampa                                      */
/* ------------------------------------------------------------------ */

const rampHeaders = { "content-type": "application/json", authorization: `Bearer ${createKeyPair("secreto-de-prueba-0123456789abcdefghij").secretKey}`, get "x-real-ip"() { return `198.51.100.${n}`; } };

async function newOrder(amountMxn: number): Promise<{ id: string; ref: string; token: string }> {
  const r = await inRequest(() =>
    create(new Request("http://localhost/api/v1/ramp/orders", { method: "POST", headers: { ...rampHeaders, "idempotency-key": randomUUID() }, body: JSON.stringify({ amountMxn, destination: DEST }) })),
  );
  const b = (await r.json()) as Json;
  assert.equal(r.status, 201, JSON.stringify(b));
  return { id: String(b.id), ref: String(b.providerOrderId), token: String(b.token) };
}
const call = (route: typeof simulate, o: { id: string; token: string }, method: string) =>
  inRequest(() => route(new Request(`http://localhost/api/v1/ramp/orders/${o.id}`, { method, headers: { "x-real-ip": `198.51.100.${n}`, "x-order-token": o.token } }), { params: Promise.resolve({ id: o.id }) }));

const row = async (o: { id: string }): Promise<Row> => (await db.sql("select * from ramp_orders where public_id = $1", [o.id]))[0];
const history = async (o: { id: string }) =>
  (await db.sql("select to_status, actor from ramp_order_events e join ramp_orders o on o.id = e.ramp_order_id where o.public_id = $1 order by e.id", [o.id])).map((r) => `${r.to_status}:${r.actor}`);
const eventRow = async (event: Json): Promise<Row | undefined> => (await db.sql("select * from etherfuse_events where event_id = $1", [event.eventId]))[0];

function failing(when: (sql: string) => boolean): Database {
  return {
    async connect() {
      const c = await db.connect();
      return {
        ...c,
        query: async (text, params) => {
          if (when(text)) throw new Error("Connection terminated unexpectedly");
          return c.query(text, params);
        },
      };
    },
  };
}

describe("JSON canónico (RFC 8785)", () => {
  it("el ejemplo de la norma sale igual, byte por byte", () => {
    const input = String.raw`{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"\/","literals":[null,true,false]}`;
    const expected = String.raw`{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\u000f\nA'B\"\\\\\"/"}`;
    assert.equal(canonicalJson(JSON.parse(input)), expected);
  });

  it("ordena por unidades UTF-16, también las llaves que parecen números", () => {
    const input = String.raw`{"\u20ac":"Euro Sign","\r":"Carriage Return","\ufb33":"Hebrew Letter Dalet With Dagesh","1":"One","\ud83d\ude00":"Emoji: Grinning Face","\u0080":"Control","\u00f6":"Latin Small Letter O With Diaeresis","10":"Ten","9":"Nine"}`;
    const order = Object.values(JSON.parse(canonicalJson(JSON.parse(input)).replace(/"(1|10|9)":/g, '"n$1":')) as object);
    assert.deepEqual(order, ["Carriage Return", "One", "Ten", "Nine", "Control", "Latin Small Letter O With Diaeresis", "Euro Sign", "Emoji: Grinning Face", "Hebrew Letter Dalet With Dagesh"]);
  });
});

describe("Firma del aviso", () => {
  it("sin firma o con una que no coincide: 401, y no se guarda ni se consulta nada", async () => {
    const o = await newOrder(100);
    complete(o);
    const event = await notice(o.ref);
    const good = sign(event);
    ef.calls = [];
    const forged = [
      null,
      "",
      "sha256=",
      good.slice(7), // sin el prefijo
      good.toUpperCase(),
      `${good}0`,
      `sha256=${"0".repeat(64)}`,
      `sha256=${"ñ".repeat(32)}`, // en UTF-8 mide lo mismo que una buena
      sign(event, newSecret()),
      sign({ ...event, occurredAt: "2026-01-01T00:00:00Z" }), // firma buena, pero de otro aviso
    ];
    for (const signature of forged) {
      const r = await deliver(event, signature);
      assert.equal(r.http, 401, String(signature));
      assert.equal(r.body.error?.code, "invalid_signature");
    }
    assert.equal(ef.calls.length, 0);
    assert.equal(await eventRow(event), undefined);
    assert.equal((await row(o)).status, "awaiting_deposit");
    assert.equal((await deliver(event)).http, 200, "con la firma buena sí pasa");
  });

  it("cambiar un solo dato del aviso firmado: 401", async () => {
    const o = await newOrder(101);
    const event = await notice(o.ref);
    const signature = sign(event);
    const order = event.order as Json;
    assert.equal((await deliver({ ...event, order: { ...order, status: "completed" } }, signature)).http, 401);
    assert.equal((await deliver({ ...event, extra: 1 }, signature)).http, 401);
    assert.equal((await deliver(event, signature)).http, 200);
  });

  it("la firma es del JSON canónico: el orden de las llaves y los espacios no importan", async () => {
    const o = await newOrder(102);
    const event = await notice(o.ref);
    const flipped = Object.fromEntries(Object.entries(event).reverse());
    assert.notEqual(JSON.stringify(flipped), JSON.stringify(event));
    assert.equal((await post(JSON.stringify(flipped, null, 2), sign(event))).http, 200);
  });

  it("varios secretos separados por comas: vale el de cualquier suscripción", async () => {
    const other = newSecret();
    process.env.ETHERFUSE_WEBHOOK_SECRET = `${SECRET}, ${other}`;
    const o = await newOrder(103);
    const event = await notice(o.ref);
    assert.equal((await deliver(event, sign(event, other))).http, 200);
    const next = await notice(o.ref);
    assert.equal((await deliver(next, sign(next, SECRET))).http, 200);
    assert.equal((await deliver(event, sign(event, newSecret()))).http, 401);
  });

  it("sin secreto, o con algo que no es un secreto: 503 y nunca lo acepta", async () => {
    const event = { event: "orderUpdated", eventId: randomUUID(), occurredAt: new Date().toISOString(), order: {} };
    for (const value of [undefined, "", " , ", "corto", `${SECRET},corto`, "+".repeat(43)]) {
      if (value === undefined) delete process.env.ETHERFUSE_WEBHOOK_SECRET;
      else process.env.ETHERFUSE_WEBHOOK_SECRET = value;
      const r = await deliver(event, `sha256=${createHmac("sha256", "").update(canonicalJson(event)).digest("hex")}`);
      assert.equal(r.http, 503, String(value));
      assert.equal(r.body.error?.code, "not_configured");
      assert.ok(!r.body.error?.message.includes(SECRET));
    }
    assert.throws(() => webhookSecrets({}));
  });

  it("cuerpos que no son un aviso: 400, 401 o 413, nunca 500", async () => {
    assert.equal((await post("no es json", "sha256=00")).body.error?.code, "invalid_json");
    assert.equal((await post("[]", "sha256=00")).body.error?.code, "invalid_body");
    assert.equal((await post(`{"a":${"[".repeat(30_000)}${"]".repeat(30_000)}}`, "sha256=00")).http, 401);
    assert.equal((await post(JSON.stringify({ a: "x".repeat(70_000) }), "sha256=00")).http, 413);
    assert.equal(signatureIsValid({}, "", [SECRET]), false);
    assert.equal(notAllowed(new Request("http://localhost/")).status, 405);
    assert.deepEqual(errors, []);
  });

  it("un aviso firmado sin los datos esperados: 400, que Etherfuse no reintenta", async () => {
    const o = await newOrder(104);
    const event = await notice(o.ref);
    for (const over of [{ eventId: "x" }, { occurredAt: "ayer" }, { order: null }, { order: { id: "x", status: "funded" } }, { order: { id: o.ref } }]) {
      const r = await deliver({ ...event, ...over });
      assert.equal(r.http, 400, JSON.stringify(over));
      assert.equal(r.body.error?.code, "invalid_event");
    }
  });
});

describe("El aviso mueve la orden", () => {
  it("de principio a fin, sin que nadie la consulte: llega a completed con su hash", async () => {
    const o = await newOrder(110);
    assert.equal((await call(simulate, o, "POST")).status, 200);
    ef.advance(o.ref, "funded");
    const funded = await notice(o.ref);
    assert.deepEqual((await deliver(funded)).body, { received: true, status: "sending" });
    complete(o);
    const completed = await notice(o.ref);
    assert.deepEqual((await deliver(completed)).body, { received: true, status: "completed" });

    const r = await row(o);
    assert.deepEqual([r.status, r.provider_status, r.stellar_tx_hash], ["completed", "completed", hashOf(o)]);
    assert.ok(r.completed_at);
    assert.equal((await history(o)).at(-1), "completed:aviso_etherfuse");
    const e = (await eventRow(completed)) as Row;
    assert.deepEqual([e.reported_status, e.confirmed_status, e.deliveries], ["completed", "completed", 1]);
    assert.ok(e.confirmed_at);
    assert.deepEqual(errors, []);
  });

  it("guarda lo que Etherfuse contesta al consultarla, no lo que dice el aviso", async () => {
    const o = await newOrder(111);
    const early = await notice(o.ref); // decía «created»
    complete(o);
    assert.equal((await deliver(early)).body.status, "completed");
    const e = (await eventRow(early)) as Row;
    assert.deepEqual([e.reported_status, e.confirmed_status], ["created", "completed"]);
    assert.equal((await row(o)).status, "completed");
  });

  it("avisos en desorden: uno viejo que llega al final no regresa la orden", async () => {
    const o = await newOrder(112);
    ef.advance(o.ref, "funded");
    const funded = await notice(o.ref);
    complete(o);
    assert.equal((await deliver(await notice(o.ref))).http, 200);
    const before = await history(o);
    assert.equal((await deliver(funded)).body.status, "completed");
    assert.deepEqual(await history(o), before);
    assert.equal((await row(o)).provider_status, "completed");
  });

  it("una consulta que se atrasó no pisa el estado del proveedor de una orden ya terminada", async () => {
    const o = await newOrder(113);
    complete(o);
    await deliver(await notice(o.ref));
    ef.advance(o.ref, "funded"); // lo que leyó antes quien apenas va a escribir
    await call(status, o, "GET");
    const r = await row(o);
    assert.deepEqual([r.status, r.provider_status], ["completed", "completed"]);
  });

  it("completada sin hash todavía: sigue en camino, y el siguiente aviso la cierra", async () => {
    const o = await newOrder(114);
    ef.advance(o.ref, "completed", { deliveryTransactionId: null });
    assert.equal((await deliver(await notice(o.ref))).http, 200);
    assert.deepEqual([(await row(o)).status, (await row(o)).provider_status], ["sending", "completed"]);
    complete(o);
    await deliver(await notice(o.ref));
    assert.deepEqual([(await row(o)).status, (await row(o)).stellar_tx_hash], ["completed", hashOf(o)]);
  });

  it("fallida, devuelta, cancelada y vencida", async () => {
    const cases = [
      { mxn: 120, to: "failed", extra: { failure: { code: "fulfillmentFailed", message: "x" } }, status: "failed", code: "fulfillment_failed" },
      { mxn: 121, to: "refunded", extra: {}, status: "refunded", code: null },
      { mxn: 122, to: "canceled", extra: { cancelReason: "requested" }, status: "expired", code: null },
      { mxn: 123, to: "canceled", extra: { cancelReason: "fundingDeadlinePassed" }, status: "expired", code: null },
      { mxn: 124, to: "canceled", extra: { cancelReason: "sourceAssetNotHeld" }, status: "failed", code: "source_asset_not_held" },
    ] as const;
    for (const c of cases) {
      const o = await newOrder(c.mxn);
      ef.advance(o.ref, c.to, c.extra);
      const r = await deliver(await notice(o.ref));
      assert.deepEqual(r.body, { received: true, status: c.status }, String(c.mxn));
      const saved = await row(o);
      assert.deepEqual([saved.status, saved.failure_code, saved.provider_status], [c.status, c.code, c.to]);
    }
    assert.deepEqual(errors, []);
  });

  it("una orden sin confirmar y con el plazo vencido también llega a completed", async () => {
    const o = await newOrder(125);
    // Como si el proceso se hubiera caído entre crearla en Etherfuse y confirmarla, hace más de 25 minutos.
    await db.sql("alter table ramp_orders disable trigger user");
    await db.sql("update ramp_orders set status = 'quote_created', created_at = created_at - interval '40 minutes', quote_expires_at = quote_expires_at - interval '40 minutes' where public_id = $1", [o.id]);
    await db.sql("alter table ramp_orders enable trigger user");
    complete(o);
    assert.deepEqual((await deliver(await notice(o.ref))).body, { received: true, status: "completed" });
    assert.deepEqual((await history(o)).slice(-5).map((h) => h.split(":")[0]), ["expired", "deposit_received", "converting", "sending", "completed"]);
    assert.deepEqual(errors, []);
  });
});

describe("Avisos repetidos", () => {
  it("el mismo eventId dos veces: 200, sin volver a consultar ni cambiar nada", async () => {
    const o = await newOrder(130);
    complete(o);
    const event = await notice(o.ref);
    await deliver(event);
    const before = [await row(o), await history(o)];
    ef.calls = [];
    for (let i = 0; i < 2; i++) assert.deepEqual((await deliver(event)).body, { received: true, duplicate: true });
    assert.equal(ef.calls.length, 0);
    assert.deepEqual([await row(o), await history(o)], before);
    assert.equal((await eventRow(event))?.deliveries, 3);
  });

  it("el mismo aviso varias veces al mismo tiempo: un solo cambio de estado", async () => {
    const o = await newOrder(131);
    complete(o);
    const event = await notice(o.ref);
    const all = await Promise.all(Array.from({ length: 5 }, () => deliver(event)));
    assert.deepEqual(all.map((r) => r.http), [200, 200, 200, 200, 200]);
    assert.equal((await history(o)).filter((h) => h.startsWith("completed")).length, 1);
    const e = (await eventRow(event)) as Row;
    assert.deepEqual([e.deliveries, e.confirmed_status], [5, "completed"]);
    assert.deepEqual(errors, []);
  });

  it("otro eventId con el mismo estado sí se procesa", async () => {
    const o = await newOrder(132);
    await deliver(await notice(o.ref));
    ef.calls = [];
    assert.deepEqual((await deliver(await notice(o.ref))).body, { received: true, status: "awaiting_deposit" });
    assert.equal(ef.calls.length, 1);
  });
});

describe("Avisos que no son para esta base", () => {
  it("de una orden que no está aquí: 200 para que no insista, sin consultar ni guardar", async () => {
    const o = await newOrder(140);
    const event = await notice(o.ref);
    (event.order as Json).id = randomUUID();
    ef.calls = [];
    assert.deepEqual((await deliver(event)).body, { received: true, ignored: "unknown_order" });
    assert.equal(ef.calls.length, 0);
    assert.equal(await eventRow(event), undefined);
  });

  it("de otro tipo: 200 y no hace nada", async () => {
    const event = { event: "kycUpdated", eventId: randomUUID(), occurredAt: new Date().toISOString(), organizationId: ORG, kyc: { status: "approved" } };
    assert.deepEqual((await deliver(event)).body, { received: true, ignored: "event_type" });
  });
});

describe("Si algo falla, Etherfuse lo vuelve a intentar", () => {
  /** Los códigos que Etherfuse no reintenta (docs.etherfuse.com/webhooks#delivery-and-retries). */
  const retried = (http: number) => http >= 300 && ![400, 401, 403, 404, 405, 410, 422].includes(http);

  it("Etherfuse no contesta la consulta: el aviso queda sin confirmar y el reintento lo aplica", async () => {
    const o = await newOrder(150);
    complete(o);
    const event = await notice(o.ref);
    ef.forced.push({ match: `/order/${o.ref}`, reply: "timeout" });
    const lost = await deliver(event);
    assert.ok(retried(lost.http), String(lost.http));
    assert.equal(lost.body.error?.code, "provider_unavailable");
    const e = (await eventRow(event)) as Row;
    assert.deepEqual([e.confirmed_at, e.confirmed_status, e.reported_status], [null, null, "completed"]);
    assert.equal((await row(o)).status, "awaiting_deposit");
    assert.deepEqual((await deliver(event)).body, { received: true, status: "completed" });
    assert.equal((await eventRow(event))?.deliveries, 2);
  });

  it("la consulta va atrás del aviso: no se da por confirmado y se reintenta", async () => {
    const o = await newOrder(151);
    complete(o);
    const event = await notice(o.ref);
    ef.advance(o.ref, "funded");
    const early = await deliver(event);
    assert.ok(retried(early.http));
    assert.equal(early.body.error?.code, "event_not_confirmed");
    assert.equal((await eventRow(event))?.confirmed_at, null);
    complete(o);
    assert.equal((await deliver(event)).body.status, "completed");
  });

  it("el aviso trae el hash y la consulta todavía no: no se pierde, el reintento completa la orden", async () => {
    const o = await newOrder(154);
    complete(o);
    const event = await notice(o.ref);
    ef.advance(o.ref, "completed", { deliveryTransactionId: null });
    const early = await deliver(event);
    assert.ok(retried(early.http));
    assert.equal(early.body.error?.code, "event_not_confirmed");
    complete(o);
    assert.equal((await deliver(event)).body.status, "completed");
    assert.equal((await row(o)).stellar_tx_hash, hashOf(o));
  });

  it("la consulta dice que la orden no existe: se reintenta, no es un 404", async () => {
    const o = await newOrder(155);
    complete(o);
    const event = await notice(o.ref);
    const order = ef.orders.get(o.ref);
    ef.orders.delete(o.ref);
    const early = await deliver(event);
    assert.ok(retried(early.http), String(early.http));
    assert.equal(early.body.error?.code, "event_not_confirmed");
    assert.ok(order);
    ef.orders.set(o.ref, order);
    assert.equal((await deliver(event)).body.status, "completed");
  });

  it("la base se cae al recibirlo o al confirmarlo: 503, y el reintento lo aplica una sola vez", async () => {
    const o = await newOrder(152);
    complete(o);
    const event = await notice(o.ref);
    for (const when of ["insert into etherfuse_events", "update ramp_orders set status", "set confirmed_at"]) {
      setDatabase(failing((sql) => sql.includes(when)));
      const r = await deliver(event);
      assert.equal(r.http, 503, when);
      assert.equal(r.body.error?.code, "database_unavailable");
      assert.equal((await row(o)).status, "awaiting_deposit", "el estado y la confirmación entran juntos o no entran");
      assert.equal((await eventRow(event))?.confirmed_at ?? null, null, when);
    }
    setDatabase(db);
    assert.deepEqual((await deliver(event)).body, { received: true, status: "completed" });
    assert.equal((await history(o)).filter((h) => h.startsWith("completed")).length, 1);
  });

  it("un servidor sin base: 503, no un 200 que pierda el aviso", async () => {
    const o = await newOrder(153);
    const event = await notice(o.ref);
    setDatabase(null);
    const r = await deliver(event);
    assert.equal(r.http, 503);
    assert.equal(r.body.error?.code, "not_configured");
  });

  it("muchos avisos seguidos de la misma IP no chocan con el límite por minuto de la API", async () => {
    const event = { event: "kycUpdated", eventId: randomUUID() };
    const all = [];
    for (let i = 0; i < 100; i++) all.push((await deliver(event)).http);
    assert.deepEqual(new Set(all), new Set([200]));
  });
});
