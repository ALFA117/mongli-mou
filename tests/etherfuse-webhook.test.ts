/*
 * Avisos de Etherfuse (POST /api/v1/webhooks/etherfuse): firma, repetidos, la consulta que los confirma después de
 * responder y el reloj que retoma lo que falle (POST /api/v1/webhooks/deliver). Con las rutas de verdad, las migraciones
 * de verdad y la red simulada (globalThis.fetch).
 *   TEST_DATABASE_URL=postgres://… tsx --test tests/etherfuse-webhook.test.ts   # contra un Postgres de verdad
 */
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { dropAfter, inRequest, runAfter } from "./next-request"; // antes que las rutas
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { POST as clock } from "../src/app/api/v1/webhooks/deliver/route";
import { GET as notAllowed, POST as receive } from "../src/app/api/v1/webhooks/etherfuse/route";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { setDatabase, type Database, type Row } from "../src/lib/server/db";
import { canonicalJson, signatureIsValid, webhookSecrets } from "../src/lib/server/etherfuse-webhook";
import { takeUnwatched } from "../src/lib/server/order-store";
import { resetSettlementState } from "../src/lib/server/settlement";
import { FakeEtherfuse, KEY, ORG } from "./etherfuse-fake";
import { testDatabase, type TestDatabase } from "./test-db";

const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const newSecret = () => `${randomBytes(32).toString("base64url")}=`;
const SECRET = newSecret();
const CLOCK = "reloj-de-prueba-0123456789";
const ENV = ["CRON_SECRET", "MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "ETHERFUSE_WEBHOOK_SECRET", "MONGLI_TESTNET_SECRET"] as const;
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
  // Ni el reloj pregunta por ellas.
  await owner("update ramp_orders set quote_expires_at = quote_expires_at - interval '3 days', created_at = created_at - interval '3 days'");
  await db.sql("update etherfuse_events set confirmed_at = now(), confirmed_status = 'prueba_terminada' where confirmed_at is null");
  process.env.MONGLI_KEY_SECRET = "secreto-de-prueba-0123456789abcdefghij";
  process.env.ETHERFUSE_API_KEY = KEY;
  process.env.ETHERFUSE_WEBHOOK_SECRET = SECRET;
  process.env.CRON_SECRET = CLOCK;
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
/** Lo que recibe Etherfuse. La consulta de la orden queda para después: runAfter(). */
const answer = (event: Json, signature: string | null = sign(event)) => post(JSON.stringify(event), signature);
/** El aviso completo: la respuesta y lo que se hace después de darla. */
const deliver = async (event: Json, signature?: string | null) => {
  const r = await answer(event, signature);
  await runAfter();
  return r;
};

/** Una vuelta del reloj. `minutes`: como si las órdenes llevaran ese tiempo sin novedad. */
const tick = async (minutes = 2) => {
  await owner("update ramp_orders set updated_at = now() - make_interval(mins => $1)", [minutes]);
  const r = await inRequest(() => clock(new Request("http://localhost/api/v1/webhooks/deliver", { method: "POST", headers: { authorization: `Bearer ${CLOCK}`, "x-real-ip": `198.51.100.${n}` } })));
  const body = (await r.json()) as Body;
  assert.equal(r.status, 200, JSON.stringify(body));
  await runAfter();
  return Number(body.checked);
};

/** Cambia algo que la API no puede cambiar, para poner la prueba en situación. */
async function owner(text: string, params?: unknown[]) {
  await db.sql("alter table ramp_orders disable trigger user");
  await db.sql(text, params);
  await db.sql("alter table ramp_orders enable trigger user");
}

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
    assert.deepEqual((await deliver(funded)).body, { received: true });
    assert.equal((await row(o)).status, "sending");
    complete(o);
    const completed = await notice(o.ref);
    assert.deepEqual((await deliver(completed)).body, { received: true });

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
    await deliver(early);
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
    await deliver(funded);
    assert.equal((await eventRow(funded))?.confirmed_status, "completed");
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
      await deliver(await notice(o.ref));
      const saved = await row(o);
      assert.deepEqual([saved.status, saved.failure_code, saved.provider_status], [c.status, c.code, c.to], String(c.mxn));
    }
    assert.deepEqual(errors, []);
  });

  it("una orden sin confirmar y con el plazo vencido también llega a completed", async () => {
    const o = await newOrder(125);
    // Como si el proceso se hubiera caído entre crearla en Etherfuse y confirmarla, hace más de 25 minutos.
    await owner("update ramp_orders set status = 'quote_created', created_at = created_at - interval '40 minutes', quote_expires_at = quote_expires_at - interval '40 minutes' where public_id = $1", [o.id]);
    complete(o);
    await deliver(await notice(o.ref));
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
    const all = await Promise.all(Array.from({ length: 5 }, () => answer(event)));
    assert.deepEqual(all.map((r) => r.http), [200, 200, 200, 200, 200]);
    await Promise.all([runAfter(), runAfter(), runAfter()]);
    assert.equal((await history(o)).filter((h) => h.startsWith("completed")).length, 1);
    const e = (await eventRow(event)) as Row;
    assert.deepEqual([e.deliveries, e.confirmed_status], [5, "completed"]);
    assert.deepEqual(errors, []);
  });

  it("otro eventId con el mismo estado sí se procesa", async () => {
    const o = await newOrder(132);
    await deliver(await notice(o.ref));
    ef.calls = [];
    const other = await notice(o.ref);
    assert.deepEqual((await deliver(other)).body, { received: true });
    assert.equal(ef.calls.length, 1);
    assert.equal((await eventRow(other))?.confirmed_status, "created");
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

describe("Primero se responde y después se confirma", () => {
  it("la respuesta sale antes de preguntarle nada a Etherfuse, con el aviso ya guardado", async () => {
    const o = await newOrder(150);
    complete(o);
    const event = await notice(o.ref);
    ef.calls = [];
    assert.deepEqual([(await answer(event)).body, ef.calls.length], [{ received: true }, 0]);
    const e = (await eventRow(event)) as Row;
    assert.deepEqual([e.reported_status, e.confirmed_at, e.confirmed_status], ["completed", null, null]);
    assert.equal((await row(o)).status, "awaiting_deposit");
    await runAfter();
    assert.equal((await row(o)).status, "completed");
    assert.equal((await eventRow(event))?.confirmed_status, "completed");
  });

  it("la base se cae al guardarlo: 503, que Etherfuse reintenta, y no queda nada a medias", async () => {
    const o = await newOrder(151);
    complete(o);
    const event = await notice(o.ref);
    setDatabase(failing((sql) => sql.includes("insert into etherfuse_events")));
    const r = await deliver(event);
    assert.deepEqual([r.http, r.body.error?.code], [503, "database_unavailable"]);
    assert.equal(await eventRow(event), undefined);
    setDatabase(db);
    await deliver(event);
    assert.equal((await row(o)).status, "completed");
  });

  it("un servidor sin base, o sin la llave de Etherfuse: 503, no un 200 que pierda el aviso", async () => {
    const o = await newOrder(152);
    const event = await notice(o.ref);
    setDatabase(null);
    assert.deepEqual([(await deliver(event)).body.error?.code, (await deliver(event)).http], ["not_configured", 503]);
    setDatabase(db);
    delete process.env.ETHERFUSE_API_KEY;
    assert.deepEqual([(await deliver(event)).body.error?.code, (await deliver(event)).http], ["not_configured", 503]);
    assert.equal(await eventRow(event), undefined);
  });

  it("si Etherfuse lo repite antes de que se confirme, se vuelve a preguntar", async () => {
    const o = await newOrder(153);
    complete(o);
    const event = await notice(o.ref);
    ef.forced.push({ match: `/order/${o.ref}`, reply: "timeout" });
    await deliver(event);
    assert.equal((await row(o)).status, "awaiting_deposit");
    assert.deepEqual((await deliver(event)).body, { received: true });
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.deliveries], ["completed", 2]);
  });

  it("muchos avisos seguidos de la misma IP no chocan con el límite por minuto de la API", async () => {
    const event = { event: "kycUpdated", eventId: randomUUID() };
    const all = [];
    for (let i = 0; i < 100; i++) all.push((await deliver(event)).http);
    assert.deepEqual(new Set(all), new Set([200]));
  });
});

describe("El reloj retoma lo que no se confirmó", () => {
  it("Etherfuse no contestó la consulta: el aviso queda sin confirmar y la siguiente vuelta lo aplica", async () => {
    const o = await newOrder(160);
    complete(o);
    const event = await notice(o.ref);
    ef.forced.push({ match: `/order/${o.ref}`, reply: "timeout" });
    assert.equal((await deliver(event)).http, 200);
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_at], ["awaiting_deposit", null]);
    assert.equal(await tick(0), 0, "hace menos de un minuto que cambió");
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_status], ["completed", "completed"]);
    assert.equal((await history(o)).at(-1), "completed:reloj");
    assert.equal(await tick(), 0, "ya no hay nada que preguntar");
    assert.deepEqual(errors, []);
  });

  it("el proceso se cayó después de responder: el aviso no se pierde", async () => {
    const o = await newOrder(161);
    complete(o);
    const event = await notice(o.ref);
    await answer(event);
    dropAfter();
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_status], ["completed", "completed"]);
  });

  it("la base se cae al confirmarlo: el estado y la confirmación entran juntos o no entran", async () => {
    const o = await newOrder(162);
    complete(o);
    const event = await notice(o.ref);
    for (const when of ["update ramp_orders set status", "set confirmed_at"]) {
      setDatabase(failing((sql) => sql.includes(when)));
      assert.equal((await deliver(event)).http, 200, when);
      assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_at], ["awaiting_deposit", null], when);
    }
    setDatabase(db);
    await tick();
    assert.equal((await history(o)).filter((h) => h.startsWith("completed")).length, 1);
    assert.equal((await eventRow(event))?.confirmed_status, "completed");
  });

  it("la consulta va atrás del aviso: no se da por confirmado hasta que Etherfuse muestre lo mismo", async () => {
    for (const [mxn, says, shows] of [[163, "completed", "funded"], [164, "funded", "created"], [165, "refunded", "failed"]] as const) {
      const o = await newOrder(mxn);
      const extra = (status: string) => (status === "completed" ? { deliveryTransactionId: hashOf(o) } : status === "failed" ? { failure: { code: "x", message: "x" } } : {});
      ef.advance(o.ref, says, extra(says));
      const event = await notice(o.ref);
      ef.advance(o.ref, shows, extra(shows));
      await deliver(event);
      assert.equal((await eventRow(event))?.confirmed_at, null, says);
      await tick();
      assert.equal((await eventRow(event))?.confirmed_at, null, `${says}: sigue atrás`);
      ef.advance(o.ref, says, extra(says));
      await tick();
      assert.equal((await eventRow(event))?.confirmed_status, says);
      assert.equal((await row(o)).status, says === "funded" ? "sending" : says);
    }
  });

  it("el aviso trae el hash y la consulta todavía no: la orden sigue abierta y el reloj la completa", async () => {
    const o = await newOrder(166);
    complete(o);
    const event = await notice(o.ref);
    ef.advance(o.ref, "completed", { deliveryTransactionId: null });
    // Vencida hace días: por su fecha ya no se miraría, así que solo la sostiene el aviso sin confirmar.
    await owner("update ramp_orders set status = 'sending', created_at = created_at - interval '3 days', quote_expires_at = quote_expires_at - interval '3 days' where public_id = $1", [o.id]);
    await deliver(event);
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_at], ["sending", null]);
    complete(o);
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await row(o)).stellar_tx_hash], ["completed", hashOf(o)]);
    assert.equal((await eventRow(event))?.confirmed_status, "completed");
  });

  it("la consulta dice que la orden no existe: se sigue preguntando, y al día se deja", async () => {
    const o = await newOrder(167);
    complete(o);
    const event = await notice(o.ref);
    const order = ef.orders.get(o.ref);
    assert.ok(order);
    ef.orders.delete(o.ref);
    await deliver(event);
    assert.equal(await tick(), 1);
    assert.equal((await eventRow(event))?.confirmed_at, null);
    await db.sql("update etherfuse_events set received_at = received_at - interval '25 hours' where event_id = $1", [event.eventId]);
    assert.equal(await tick(), 0);
    await db.sql("update etherfuse_events set received_at = received_at + interval '25 hours' where event_id = $1", [event.eventId]);
    ef.orders.set(o.ref, order);
    await tick();
    assert.equal((await row(o)).status, "completed");
  });

  it("un aviso que llega días después también se retoma: su plazo cuenta desde que llegó", async () => {
    const o = await newOrder(168);
    complete(o);
    await deliver(await notice(o.ref));
    await owner("update ramp_orders set created_at = created_at - interval '5 days', quote_expires_at = quote_expires_at - interval '5 days' where public_id = $1", [o.id]);
    const late = await notice(o.ref);
    ef.forced.push({ match: `/order/${o.ref}`, reply: "timeout" });
    await deliver(late);
    assert.equal((await eventRow(late))?.confirmed_at, null);
    assert.equal(await tick(), 1);
    assert.equal((await eventRow(late))?.confirmed_status, "completed");
  });

  it("una lectura de antes del aviso no lo confirma", async () => {
    const o = await newOrder(169);
    ef.advance(o.ref, "funded");
    const event = await notice(o.ref);
    await answer(event);
    dropAfter();
    await db.sql("update etherfuse_events set received_at = clock_timestamp() + interval '1 minute' where event_id = $1", [event.eventId]);
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await eventRow(event))?.confirmed_at], ["sending", null]);
    await db.sql("update etherfuse_events set received_at = clock_timestamp() where event_id = $1", [event.eventId]);
    await tick();
    assert.equal((await eventRow(event))?.confirmed_status, "funded");
  });
});

describe("El sondeo: órdenes de las que nunca llegó un aviso", () => {
  it("una orden sin webhookUrl y sin avisos pasa a completed con el reloj", async () => {
    const o = await newOrder(180);
    assert.equal((await call(simulate, o, "POST")).status, 200);
    assert.equal((await row(o)).webhook_url, null);
    complete(o);
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await row(o)).stellar_tx_hash], ["completed", hashOf(o)]);
    assert.equal((await history(o)).at(-1), "completed:reloj");
    assert.equal((await db.sql("select 1 from etherfuse_events e join ramp_orders o on o.id = e.ramp_order_id where o.public_id = $1", [o.id])).length, 0);
  });

  it("la que espera su depósito se mira cada 5 minutos: una cancelación tardía libera su lugar", async () => {
    const o = await newOrder(181);
    assert.equal(await tick(4), 0);
    assert.equal(await tick(6), 1);
    assert.equal((await row(o)).status, "awaiting_deposit");
    ef.advance(o.ref, "canceled", { cancelReason: "requested" });
    assert.equal(await tick(6), 1);
    assert.deepEqual([(await row(o)).status, (await row(o)).provider_status], ["expired", "canceled"]);
    assert.equal(await tick(11), 0);
  });

  it("una que aquí venció y allá sigue abierta se mira cada 10 minutos, por si llega el depósito", async () => {
    const o = await newOrder(182);
    await owner("update ramp_orders set created_at = created_at - interval '26 minutes', quote_expires_at = quote_expires_at - interval '26 minutes' where public_id = $1", [o.id]);
    assert.equal(await tick(), 1);
    assert.deepEqual([(await row(o)).status, (await row(o)).provider_status], ["expired", "created"]);
    assert.equal(await tick(9), 0);
    ef.advance(o.ref, "funded");
    assert.equal(await tick(11), 1);
    assert.equal((await row(o)).status, "sending");
  });

  it("una que espera a que la reclamen se mira cada 10 minutos, no cada uno", async () => {
    const o = await newOrder(184);
    ef.advance(o.ref, "claimable");
    await deliver(await notice(o.ref));
    assert.deepEqual([(await row(o)).status, (await row(o)).provider_status], ["sending", "claimable"]);
    assert.equal(await tick(9), 0);
    complete(o);
    assert.equal(await tick(11), 1);
    assert.equal((await row(o)).status, "completed");
  });

  it("primero las que tienen un aviso sin confirmar, luego las que se entregan y al final las demás, sin pasarse del límite", async () => {
    const ids: Record<string, string> = {};
    for (const [mxn, name, minutes] of [[190, "espera", 60], [191, "vencida", 50], [192, "entrega", 40], [193, "aviso", 5], [194, "entrega reciente", 3]] as const) {
      const o = await newOrder(mxn);
      ids[o.id] = name;
      if (name === "aviso") {
        await answer(await notice(o.ref));
        dropAfter();
      }
      const [status, provider] = name.startsWith("entrega") ? ["sending", "funded"] : name === "vencida" ? ["expired", "created"] : ["awaiting_deposit", "created"];
      await owner("update ramp_orders set status = $2, provider_status = $3, updated_at = now() - make_interval(mins => $4) where public_id = $1", [o.id, status, provider, minutes]);
    }
    const order: string[][] = [];
    for (const limit of [1, 2, 1, 5]) order.push((await takeUnwatched(db, limit)).map((d) => ids[d.order.id]).sort());
    assert.deepEqual(order, [["aviso"], ["entrega", "entrega reciente"], ["espera"], ["vencida"]]);
  });

  it("con muchas pendientes, una vuelta mira 30 y la siguiente sigue con las que faltan", async () => {
    const o = await newOrder(195);
    // 34 copias de la misma orden, cada una con su id. Etherfuse no conoce las copias: contestan 404 y se quedan pendientes.
    await owner(
      `insert into ramp_orders select (jsonb_populate_record(r, jsonb_build_object('id', gen_random_uuid(), 'status', 'sending', 'provider_ref', gen_random_uuid(),
         'public_id', 'onr_test_' || substr(translate(md5(i::text), '01', 'gh'), 1, 12)))).* from ramp_orders r, generate_series(1, 34) i where r.public_id = $1`,
      [o.id],
    );
    assert.equal(await tick(3), 30);
    const [{ left }] = await db.sql("select count(*)::int as left from ramp_orders where status = 'sending' and updated_at < now() - interval '1 minute' and quote_expires_at > now() - interval '1 day'");
    assert.equal(left, 4);
  });

  it("las que paga nuestra cuenta y no avisan a nadie no se miran", async () => {
    const o = await newOrder(183);
    await owner("update ramp_orders set provider = 'sandbox', provider_ref = null, status = 'sending' where public_id = $1", [o.id]);
    assert.equal(await tick(11), 0);
  });
});
