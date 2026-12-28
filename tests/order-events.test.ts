/*
 * Avisos ramp.order.* a la app del desarrollador: guardados con la orden, firmados, en orden y con reintentos. Con las
 * rutas de verdad, las migraciones de verdad y un receptor HTTP de verdad en esta máquina; Etherfuse y Horizon, simulados.
 *   TEST_DATABASE_URL=postgres://… tsx --test tests/order-events.test.ts   # contra un Postgres de verdad
 */
import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import { inRequest, runAfter } from "./next-request"; // antes que las rutas
import { GET as status } from "../src/app/api/v1/ramp/orders/[id]/route";
import { POST as simulate } from "../src/app/api/v1/ramp/orders/[id]/simulate-deposit/route";
import { POST as create } from "../src/app/api/v1/ramp/orders/route";
import { POST as clock } from "../src/app/api/v1/webhooks/deliver/route";
import { GET as deliveries } from "../src/app/api/v1/webhooks/deliveries/route";
import { POST as etherfuseNotice } from "../src/app/api/v1/webhooks/etherfuse/route";
import { createKeyPair } from "../src/lib/server/apikeys";
import { clearCache } from "../src/lib/server/cache";
import { setDatabase, type Database, type Row } from "../src/lib/server/db";
import { canonicalJson } from "../src/lib/server/etherfuse-webhook";
import { deliverDue, RETRY_SECONDS } from "../src/lib/server/order-events";
import { resetSettlementState } from "../src/lib/server/settlement";
import { SsrfError, safePost } from "../src/lib/server/ssrf";
import { deriveWebhookSecret, type DeliveryDeps } from "../src/lib/server/webhooks";
import { FakeEtherfuse, KEY, ORG } from "./etherfuse-fake";
import { DEST as XLM_DEST, HOT, Horizon } from "./horizon-fake";
import { testDatabase, type TestDatabase } from "./test-db";

const SECRET = "secreto-de-prueba-0123456789abcdefghij";
const CLOCK = "reloj-de-prueba-0123456789";
const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const ENV = ["MONGLI_KEY_SECRET", "ETHERFUSE_API_KEY", "ETHERFUSE_WEBHOOK_SECRET", "MONGLI_TESTNET_SECRET", "CRON_SECRET", "VERCEL_ENV"] as const;
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

type Json = Record<string, unknown>;
type Body = Json & { error?: { code: string; message: string } };
type Order = { id: string; token: string; ref: string };
type Received = { id: string; timestamp: string; signature: string; raw: string; type: string; data: Json };

let db: TestDatabase;
let ef: FakeEtherfuse;
let n = 0;
let errors: string[] = [];
const app = createKeyPair(SECRET);
const whsec = deriveWebhookSecret(SECRET, app.app);

/** La app del desarrollador: anota lo que recibe y contesta lo que diga `reply` (200 si no dice nada). */
let receiver: Server;
let inbox: Received[] = [];
let reply: (e: Received) => number | Promise<number>;
let hook = "";

before(async () => {
  db = await testDatabase();
  receiver = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const h = (name: keyof IncomingHttpHeaders) => String(req.headers[name]);
    const { type, data } = JSON.parse(raw) as { type: string; data: Json };
    const event = { id: h("webhook-id"), timestamp: h("webhook-timestamp"), signature: h("webhook-signature"), raw, type, data };
    inbox.push(event);
    res.writeHead(await reply(event)).end("recibido");
  });
  await new Promise<void>((resolve) => receiver.listen(0, "127.0.0.1", resolve));
  hook = `http://localhost:${(receiver.address() as AddressInfo).port}/avisos`;
});
after(async () => {
  receiver.close();
  await db.close();
});

beforeEach(async () => {
  process.env.MONGLI_KEY_SECRET = SECRET;
  process.env.ETHERFUSE_API_KEY = KEY;
  process.env.MONGLI_TESTNET_SECRET = HOT.secret();
  process.env.CRON_SECRET = CLOCK;
  delete process.env.VERCEL_ENV;
  ef = new FakeEtherfuse(DEST);
  n++;
  ef.seq = n * 1000;
  errors = [];
  inbox = [];
  reply = () => 200;
  resetSettlementState();
  clearCache();
  // Lo que dejó pendiente la prueba anterior no se manda en esta.
  await db.sql("update webhook_deliveries set status = 'dead' where status = 'pending'");
  await owner("update ramp_orders set webhook_url = null where status in ('awaiting_deposit', 'deposit_received', 'converting', 'sending', 'failed')");
  // Ni ocupa un lugar entre las que esperan su depósito.
  await db.sql("update ramp_orders set status = 'failed', failure_code = 'prueba_terminada' where status = 'awaiting_deposit'");
  setDatabase(db);
  mock.method(globalThis, "fetch", ef.fetch);
  mock.method(console, "error", (line: unknown) => errors.push(String(line)));
  mock.method(console, "warn", () => {});
});
afterEach(async () => {
  await runAfter();
  setDatabase(undefined);
  mock.restoreAll();
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** Cambia algo que la API no puede cambiar, para poner la prueba en situación. */
async function owner(text: string, params?: unknown[], table = "ramp_orders") {
  await db.sql(`alter table ${table} disable trigger user`);
  await db.sql(text, params);
  await db.sql(`alter table ${table} enable trigger user`);
}

const headers = (extra: Record<string, string> = {}) => ({ "x-real-ip": `198.51.100.${n}`, ...extra });
const bearer = { authorization: `Bearer ${app.secretKey}` };
const read = async (r: Response) => ({ http: r.status, body: (await r.json()) as Body });

async function post(body: Json, extra: Record<string, string> = bearer) {
  const request = new Request("http://localhost/api/v1/ramp/orders", {
    method: "POST",
    headers: headers({ "content-type": "application/json", "idempotency-key": randomUUID(), ...extra }),
    body: JSON.stringify({ destination: DEST, webhookUrl: hook, ...body }),
  });
  return read(await inRequest(() => create(request)));
}
async function newOrder(amountMxn: number, body: Json = {}): Promise<Order> {
  const r = await post({ amountMxn, ...body });
  assert.equal(r.http, 201, JSON.stringify(r.body));
  return { id: String(r.body.id), token: String(r.body.token), ref: String(r.body.providerOrderId) };
}
const on = async (route: typeof simulate, o: Order, method: string) =>
  read(await inRequest(() => route(new Request(`http://localhost/api/v1/ramp/orders/${o.id}`, { method, headers: headers({ "x-order-token": o.token }) }), { params: Promise.resolve({ id: o.id }) })));
const get = (o: Order) => on(status, o, "GET");
const deposit = (o: Order) => on(simulate, o, "POST");

const hashOf = (o: Order) => createHash("sha256").update(o.ref).digest("hex");
const complete = (o: Order) => ef.advance(o.ref, "completed", { deliveryTransactionId: hashOf(o) });

const tick = async (secret: string | null = CLOCK) =>
  read(await inRequest(() => clock(new Request("http://localhost/api/v1/webhooks/deliver", { method: "POST", headers: headers(secret === null ? {} : { authorization: `Bearer ${secret}` }) }))));
const list = async (query = "", extra: Record<string, string> = bearer) => {
  const r = await read(await inRequest(() => deliveries(new Request(`http://localhost/api/v1/webhooks/deliveries${query}`, { headers: headers(extra) }))));
  return { ...r, items: (r.body.deliveries ?? []) as (Json & { attempts: Json[] })[] };
};

const rows = (o: Order): Promise<Row[]> =>
  db.sql("select d.*, extract(epoch from d.next_attempt_at - clock_timestamp())::float as wait from webhook_deliveries d join ramp_orders o on o.id = d.ramp_order_id where o.public_id = $1 order by d.created_at", [o.id]);
const types = () => inbox.map((e) => e.type);

/** Un envío que no espera: cada llamada hace los intentos que ya tocan, y ninguno más. */
const sendNow = (deps: Partial<DeliveryDeps> = {}) => deliverDue(db, 1_000, { post: safePost, sleep: async () => {}, now: Date.now, ...deps });
const makeDue = (o: Order) => db.sql("update webhook_deliveries set next_attempt_at = clock_timestamp() - interval '1 second' where status = 'pending' and ramp_order_id = (select id from ramp_orders where public_id = $1)", [o.id]);

/** La firma como la calcularía un receptor, sin usar nuestro código. */
const signed = (e: Received) =>
  `v1,${createHmac("sha256", Buffer.from(whsec.slice(6), "base64")).update(`${e.id}.${e.timestamp}.${e.raw}`).digest("base64")}`;

/** Para las órdenes que paga nuestra cuenta: Horizon, el DEX y el tipo de cambio en lugar de Etherfuse. */
function fakeHorizon() {
  const h = new Horizon();
  h.now = Date.now();
  mock.method(globalThis, "fetch", (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://open.er-api.com")) return Response.json({ result: "success", rates: { MXN: 20 } });
    if (url.includes("/paths/strict-send")) return Response.json({ _embedded: { records: [{ source_amount: "100", destination_amount: "10", path: [] }] } });
    return h.fetch(input, init);
  }) as typeof fetch);
}

describe("La app recibe un aviso cuando su orden cambia", () => {
  it("de principio a fin: funded y completed, en orden, firmados y con los datos de la orden", async () => {
    const o = await newOrder(100);
    await runAfter();
    assert.deepEqual(types(), [], "crearla no avisa: la app ya lo sabe por la respuesta");
    assert.equal((await deposit(o)).body.status, "sending");
    await runAfter();
    complete(o);
    const seen = (await get(o)).body;
    assert.equal(seen.status, "completed");
    await runAfter();

    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    const [funded, completed] = inbox;
    for (const e of inbox) {
      assert.match(e.id, /^evt_[0-9a-f]{24}$/);
      assert.equal(e.signature, signed(e));
      assert.ok(Math.abs(Number(e.timestamp) - Date.now() / 1000) < 60);
      assert.deepEqual(Object.keys(JSON.parse(e.raw) as Json), ["type", "timestamp", "data"]);
      assert.deepEqual([e.data.id, e.data.object, e.data.app, e.data.livemode, e.data.simulated, e.data.memo], [o.id, "ramp_order", app.app, false, false, `mongli:${o.id}`]);
    }
    assert.notEqual(funded.id, completed.id);
    assert.deepEqual([funded.data.status, funded.data.settlement, "completedAt" in funded.data], ["sending", null, false]);
    const settlement = completed.data.settlement as Json;
    assert.deepEqual([completed.data.status, settlement.hash, settlement.to], ["completed", hashOf(o), DEST]);
    assert.equal(settlement.explorerUrl, (seen.settlement as Json).explorerUrl);
    assert.deepEqual(completed.data.destination, { asset: "USDC", network: "stellar-testnet", amount: (seen.settlement as Json).amount, address: DEST });

    // Consultarla otra vez, o que pase el reloj, no repite nada.
    await get(o);
    await runAfter();
    await tick();
    assert.equal(inbox.length, 2);
    assert.deepEqual(errors, []);
  });

  it("si Etherfuse ya la completó en la primera consulta, llegan los dos avisos y en orden", async () => {
    const o = await newOrder(101);
    complete(o);
    await get(o);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
  });

  it("vencida, fallida y devuelta: solo el estado en que terminó", async () => {
    const cases = [
      { mxn: 102, to: "canceled", extra: { cancelReason: "fundingDeadlinePassed" }, expect: ["ramp.order.expired"] },
      { mxn: 103, to: "failed", extra: { failure: { code: "fulfillmentFailed", message: "x" } }, expect: ["ramp.order.failed"] },
      { mxn: 104, to: "refunded", extra: {}, expect: ["ramp.order.funded", "ramp.order.refunded"] },
    ] as const;
    for (const c of cases) {
      inbox = [];
      const o = await newOrder(c.mxn);
      ef.advance(o.ref, c.to, c.extra);
      const view = (await get(o)).body;
      await runAfter();
      assert.deepEqual(types(), c.expect);
      const last = inbox.at(-1)?.data as Json;
      assert.deepEqual([last.status, last.failureCode, last.settlement], [view.status, view.failureCode, null], "los mismos nombres que al consultarla");
    }
  });

  it("una vencida que en realidad se completó no avisa que venció", async () => {
    const o = await newOrder(105);
    await owner("update ramp_orders set status = 'quote_created', created_at = created_at - interval '40 minutes', quote_expires_at = quote_expires_at - interval '40 minutes' where public_id = $1", [o.id]);
    complete(o);
    await get(o);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
  });

  it("sin webhookUrl no se guarda ningún aviso", async () => {
    const o = await newOrder(106, { webhookUrl: undefined });
    complete(o);
    await get(o);
    await runAfter();
    assert.deepEqual([types(), await rows(o)], [[], []]);
  });

  it("la orden que mueve un aviso de Etherfuse también avisa a la app, sin que nadie la consulte", async () => {
    const secret = randomBytes(32).toString("base64url");
    process.env.ETHERFUSE_WEBHOOK_SECRET = secret;
    const o = await newOrder(107);
    complete(o);
    const order = await (await ef.fetch(`https://api.sand.etherfuse.com/organization/${ORG}/order/${o.ref}`, { headers: { authorization: KEY } })).json();
    const event = { event: "orderUpdated", eventId: randomUUID(), occurredAt: new Date().toISOString(), order };
    const signature = `sha256=${createHmac("sha256", Buffer.from(secret, "base64url")).update(canonicalJson(event)).digest("hex")}`;
    const request = new Request("http://localhost/api/v1/webhooks/etherfuse", {
      method: "POST",
      headers: headers({ "content-type": "application/json", "x-signature": signature }),
      body: JSON.stringify(event),
    });
    assert.equal((await inRequest(() => etherfuseNotice(request))).status, 200);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    const [last] = await db.sql("select e.actor from ramp_order_events e join ramp_orders r on r.id = e.ramp_order_id where r.public_id = $1 and e.to_status = 'completed'", [o.id]);
    assert.equal(last.actor, "aviso_etherfuse");
  });

  it("una orden que paga nuestra cuenta: la respuesta trae el id del aviso que después llega", async () => {
    fakeHorizon();
    const o = await newOrder(500, { asset: "XLM", destination: XLM_DEST });
    const r = await deposit(o);
    assert.equal(r.http, 200, JSON.stringify(r.body));
    const webhook = r.body.webhook as Json;
    assert.deepEqual([webhook.type, webhook.url, webhook.scheduled], ["ramp.order.completed", hook, true]);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    assert.equal(inbox[1].id, webhook.id);
    assert.deepEqual(inbox[1].data.settlement, { hash: (r.body.settlement as Json).hash, ledger: (r.body.settlement as Json).ledger, explorerUrl: (r.body.settlement as Json).explorerUrl, from: HOT.publicKey(), to: XLM_DEST });

    const again = await deposit(o);
    assert.equal(again.body.webhook, undefined, "repetirlo no paga ni avisa otra vez");
    await runAfter();
    assert.equal(inbox.length, 2);
  });
});

describe("El aviso se guarda junto con el estado", () => {
  /** La base de siempre, pero falla cuando `when` reconoce la consulta. */
  const failing = (when: (sql: string) => boolean): Database => ({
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
  });

  it("si el aviso no se puede guardar, el estado tampoco: la siguiente consulta hace las dos cosas", async () => {
    const o = await newOrder(110);
    complete(o);
    setDatabase(failing((sql) => sql.includes("insert into webhook_deliveries")));
    assert.equal((await get(o)).body.status, "completed", "consultar sigue funcionando");
    const state = async () => (await db.sql("select status from ramp_orders where public_id = $1", [o.id]))[0].status;
    assert.deepEqual([await state(), await rows(o)], ["awaiting_deposit", []]);
    setDatabase(db);
    await get(o);
    await runAfter();
    assert.equal(await state(), "completed");
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
  });

  it("si la base se cae justo al pagar, la respuesta no promete el aviso; sale cuando se vuelve a leer la orden", async () => {
    fakeHorizon();
    const o = await newOrder(501, { asset: "XLM", destination: XLM_DEST });
    setDatabase(failing((sql) => sql.includes("ramp_orders")));
    const r = await deposit(o);
    assert.deepEqual([r.body.status, (r.body.webhook as Json)?.scheduled], ["completed", false], JSON.stringify(r.body));
    setDatabase(db);
    await runAfter();
    assert.equal(inbox.length, 0);
    await get(o);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
  });

  it("dos consultas a la vez guardan cada aviso una sola vez", async () => {
    const o = await newOrder(111);
    complete(o);
    await Promise.all([get(o), get(o), get(o), get(o)]);
    await runAfter();
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    assert.equal((await rows(o)).length, 2);
  });
});

describe("Reintentos", () => {
  it("si la app contesta 500, se repite a los 5 s con el mismo id y el mismo cuerpo", async () => {
    let fails = 1;
    reply = () => (fails-- > 0 ? 500 : 204);
    const o = await newOrder(120);
    await deposit(o);
    const t0 = Date.now();
    await runAfter();
    const waited = Date.now() - t0;
    assert.ok(waited >= 5_000 && waited < 9_000, `esperó ${waited} ms`);
    assert.equal(inbox.length, 2);
    const [a, b] = inbox;
    assert.deepEqual([b.id, b.raw], [a.id, a.raw]);
    assert.ok(Number(b.timestamp) >= Number(a.timestamp) + 5);
    assert.equal(b.signature, signed(b));
    const [d] = (await list(`?order=${o.id}`)).items;
    assert.equal(d.status, "delivered");
    assert.deepEqual(d.attempts.map((x) => [x.attempt, x.status, x.ok]), [[1, 500, false], [2, 204, true]]);
  });

  it("10 intentos con las esperas anunciadas, y después se da por fallido", async () => {
    reply = () => 503;
    const o = await newOrder(121);
    await deposit(o);
    for (let i = 0; i <= RETRY_SECONDS.length; i++) {
      assert.deepEqual(await sendNow(), { delivered: 0, failed: 1 }, `intento ${i + 1}`);
      const [d] = await rows(o);
      assert.equal(d.attempts, i + 1);
      const wait = RETRY_SECONDS[i];
      if (wait === undefined) assert.deepEqual([d.status, d.next_attempt_at], ["dead", null]);
      else assert.ok(d.status === "pending" && Math.abs(Number(d.wait) - wait) < 3, `tras el intento ${i + 1} esperaría ${wait} s, no ${d.wait}`);
      assert.deepEqual(await sendNow(), { delivered: 0, failed: 0 }, "antes de tiempo no sale");
      await makeDue(o);
    }
    assert.equal(inbox.length, 10);
    assert.equal(new Set(inbox.map((e) => e.id + e.raw)).size, 1);
    const [d] = (await list(`?order=${o.id}`)).items;
    assert.deepEqual([d.status, d.nextAttemptAt, d.attempts.length], ["failed", null, 10]);
    assert.ok(RETRY_SECONDS.reduce((a, b) => a + b) > 3 * 86_400);
  });

  it("un 404 y un DNS caído se reintentan; un 410 o una dirección prohibida, no", async () => {
    const cases: { mxn: number; reply?: number; post?: DeliveryDeps["post"]; status: string }[] = [
      { mxn: 122, reply: 404, status: "pending" },
      { mxn: 123, reply: 302, status: "pending" },
      { mxn: 124, reply: 410, status: "dead" },
      { mxn: 125, post: () => Promise.reject(new SsrfError("dns_failed", "sin DNS")), status: "pending" },
      { mxn: 126, post: () => Promise.reject(new SsrfError("url_blocked_ip", "IP privada")), status: "dead" },
    ];
    for (const c of cases) {
      const o = await newOrder(c.mxn);
      await deposit(o);
      reply = () => c.reply ?? 200;
      await sendNow(c.post && { post: c.post });
      const [d] = await rows(o);
      assert.deepEqual([d.status, d.attempts, d.last_response_code], [c.status, 1, c.reply ?? null], String(c.mxn));
      assert.ok(d.last_error);
    }
  });

  it("en producción nunca se llama a localhost, aunque la orden se haya creado con esa URL", async () => {
    const o = await newOrder(127);
    await deposit(o);
    process.env.VERCEL_ENV = "production";
    await sendNow();
    delete process.env.VERCEL_ENV;
    assert.deepEqual([inbox.length, (await rows(o))[0].status], [0, "dead"]);
  });

  it("un envío que se cortó a la mitad se retoma, y el intento perdido cuenta", async () => {
    const o = await newOrder(128);
    await deposit(o);
    await db.sql("update webhook_deliveries set status = 'delivering' where status = 'pending'");
    assert.deepEqual(await sendNow(), { delivered: 0, failed: 0 }, "puede que otro proceso lo esté mandando");
    await owner("update webhook_deliveries set attempt_started_at = clock_timestamp() - interval '61 seconds' where status = 'delivering'", [], "webhook_deliveries");
    assert.deepEqual(await sendNow(), { delivered: 1, failed: 0 });
    const [d] = (await list(`?order=${o.id}`)).items;
    assert.deepEqual(d.attempts.map((a) => [a.attempt, a.status, a.ok]), [[1, null, false], [2, 200, true]]);
  });

  it("quien termina tarde no pisa lo que ya anotó otro proceso", async () => {
    const o = await newOrder(129);
    await deposit(o);
    reply = async () => {
      if (inbox.length > 1) return 200;
      await owner("update webhook_deliveries set attempt_started_at = clock_timestamp() - interval '61 seconds' where status = 'delivering'", [], "webhook_deliveries");
      await sendNow();
      return 500;
    };
    await sendNow();
    const [d] = await rows(o);
    assert.deepEqual([d.status, d.attempts, d.last_response_code], ["succeeded", 2, 200]);
  });

  /** Con el depósito hecho: una app solo puede tener 3 esperándolo. */
  const deposited = async (amountMxn: number) => {
    const o = await newOrder(amountMxn);
    await deposit(o);
    return o;
  };

  it("una app que contesta un código HTTP imposible no detiene a las demás, y su intento queda anotado", async () => {
    const odd: Order[] = [];
    for (let i = 0; i < 4; i++) odd.push(await deposited(140 + i));
    const healthy = await deposited(144);
    reply = (e) => (e.data.id === healthy.id ? 200 : 999);
    assert.deepEqual(await sendNow(), { delivered: 1, failed: 4 });
    for (const o of odd) {
      const [d] = (await list(`?order=${o.id}`)).items;
      assert.deepEqual([d.status, d.attempts.length, d.attempts[0].status], ["pending", 1, null]);
      assert.match(String(d.attempts[0].error), /HTTP 999/);
    }
    assert.deepEqual(errors, []);
  });

  it("un código menor que 100 tampoco: queda anotado como sin respuesta", async () => {
    const o = await deposited(145);
    assert.deepEqual(await sendNow({ post: async () => ({ status: 99, latencyMs: 1, body: "", location: null }) }), { delivered: 0, failed: 1 });
    const [d] = (await list(`?order=${o.id}`)).items;
    assert.deepEqual([d.status, d.attempts.length, d.attempts[0].status], ["pending", 1, null]);
    assert.deepEqual(errors, []);
  });

  it("con muchos avisos pendientes, los reintentos de 5 s no se pierden por otro que espera más", async () => {
    const orders: Order[] = [];
    for (let i = 0; i < 8; i++) orders.push(await deposited(150 + i));
    // Los cuatro últimos ya van en su segundo intento: si vuelve a fallar, esperan 5 minutos.
    await owner(
      "update webhook_deliveries set attempts = 1, next_attempt_at = clock_timestamp() where ramp_order_id in (select id from ramp_orders where public_id = any($1))",
      [orders.slice(4).map((o) => o.id)],
      "webhook_deliveries",
    );
    reply = () => 500;
    const slept: number[] = [];
    await deliverDue(db, 20_000, { post: safePost, now: Date.now, sleep: async (ms) => void slept.push(ms) });
    assert.equal(inbox.length, 8);
    assert.equal(slept.length, 4, `esperó ${slept.length} veces`);
    assert.ok(slept.every((ms) => ms > 4_000 && ms < 6_000), String(slept));
  });

  it("un aviso que falla no detiene al siguiente, pero el siguiente nunca sale antes del primer intento", async () => {
    let arrivedMeanwhile = 0;
    reply = async (e) => {
      if (e.type !== "ramp.order.funded") return 200;
      await new Promise((resolve) => setTimeout(resolve, 400));
      arrivedMeanwhile = inbox.length - 1;
      return 500;
    };
    const o = await newOrder(130);
    complete(o);
    await get(o);
    await sendNow();
    assert.equal(arrivedMeanwhile, 0, "completed esperó a que funded tuviera respuesta");
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    assert.deepEqual((await rows(o)).map((d) => d.status), ["pending", "succeeded"]);
  });

  it("varios envíos a la vez no mandan el mismo aviso dos veces", async () => {
    const orders = [];
    for (let i = 0; i < 6; i++) {
      const o = await newOrder(131 + i);
      complete(o);
      await get(o);
      orders.push(o);
    }
    await Promise.all([sendNow(), sendNow(), sendNow()]);
    await runAfter();
    assert.equal(inbox.length, 12);
    assert.equal(new Set(inbox.map((e) => e.id)).size, 12);
    for (const o of orders) assert.deepEqual(inbox.filter((e) => e.data.id === o.id).map((e) => e.type), ["ramp.order.funded", "ramp.order.completed"]);
    assert.deepEqual(errors, []);
  });
});

describe("El reloj", () => {
  const minuteAgo = (o: Order) => owner("update ramp_orders set updated_at = now() - interval '61 seconds' where public_id = $1", [o.id]);

  it("solo con CRON_SECRET, y sin él configurado no acepta a nadie", async () => {
    for (const secret of [null, "", "otro", `${CLOCK}x`, CLOCK.slice(0, -1)]) {
      const r = await tick(secret);
      assert.deepEqual([r.http, r.body.error?.code], [401, "invalid_clock_secret"], String(secret));
    }
    delete process.env.CRON_SECRET;
    assert.deepEqual([(await tick("")).http, (await tick("undefined")).http], [503, 503]);
    process.env.CRON_SECRET = CLOCK;
    setDatabase(null);
    assert.equal((await tick()).http, 503);
  });

  it("avisa que una orden venció aunque nadie la consulte", async () => {
    const o = await newOrder(140);
    await tick();
    assert.equal(inbox.length, 0);
    await owner("update ramp_orders set created_at = created_at - interval '26 minutes', quote_expires_at = quote_expires_at - interval '26 minutes' where public_id = $1", [o.id]);
    await minuteAgo(o);
    ef.advance(o.ref, "canceled", { cancelReason: "fundingDeadlinePassed" });
    const r = await tick();
    assert.deepEqual(r.body, { ok: true, checked: 1, delivered: 1, failed: 0 });
    assert.deepEqual(types(), ["ramp.order.expired"]);
    assert.equal((await tick()).body.checked, 0);
  });

  it("si se perdió el aviso de Etherfuse, se entera solo de que la orden terminó", async () => {
    const o = await newOrder(141);
    await deposit(o);
    await runAfter();
    complete(o);
    assert.equal((await tick()).body.checked, 0, "hubo novedad hace menos de un minuto");
    await minuteAgo(o);
    ef.forced.push({ match: `GET /organization`, reply: { status: 503 } }, { match: `GET /organization`, reply: { status: 503 } }, { match: `GET /organization`, reply: { status: 503 } });
    const down = await tick();
    assert.deepEqual([down.http, down.body.checked, types()], [200, 1, ["ramp.order.funded"]], "Etherfuse no contestó: lo intenta en la siguiente vuelta");
    ef.forced = [];
    await minuteAgo(o);
    assert.equal((await tick()).body.delivered, 1);
    assert.deepEqual(types(), ["ramp.order.funded", "ramp.order.completed"]);
    const [move] = await db.sql("select actor from ramp_order_events e join ramp_orders o on o.id = e.ramp_order_id where o.public_id = $1 order by e.id desc limit 1", [o.id]);
    assert.equal(move.actor, "reloj");
  });

  it("una que Etherfuse dio por fallida se sigue mirando cada 10 minutos: si devuelve el depósito, la app se entera", async () => {
    const o = await newOrder(143);
    ef.advance(o.ref, "failed", { failure: { code: "fulfillmentFailed", message: "x" } });
    await get(o);
    await runAfter();
    await minuteAgo(o);
    assert.equal((await tick()).body.checked, 0);
    const tenMinutes = () => owner("update ramp_orders set updated_at = now() - interval '601 seconds' where public_id = $1", [o.id]);
    await tenMinutes();
    assert.deepEqual((await tick()).body, { ok: true, checked: 1, delivered: 0, failed: 0 }, "sigue fallida: no se avisa otra vez");
    ef.advance(o.ref, "refunded");
    await tenMinutes();
    assert.equal((await tick()).body.delivered, 1);
    assert.deepEqual(types(), ["ramp.order.failed", "ramp.order.refunded"]);
    await tenMinutes();
    assert.equal((await tick()).body.checked, 0);
  });

  it("dos relojes a la vez no miran la misma orden, y las de hace más de un día se dejan", async () => {
    const o = await newOrder(142);
    await deposit(o);
    await minuteAgo(o);
    const both = await Promise.all([tick(), tick()]);
    assert.equal(both.reduce((sum, r) => sum + Number(r.body.checked), 0), 1);
    await owner("update ramp_orders set updated_at = now() - interval '2 days', created_at = created_at - interval '2 days', quote_expires_at = quote_expires_at - interval '2 days' where public_id = $1", [o.id]);
    assert.equal((await tick()).body.checked, 0);
  });
});

describe("GET /api/v1/webhooks/deliveries", () => {
  it("cada app ve solo sus avisos, del más reciente al más viejo", async () => {
    const o = await newOrder(150);
    complete(o);
    await get(o);
    await runAfter();
    const mine = await list();
    assert.equal(mine.http, 200);
    assert.deepEqual([mine.body.app, mine.body.mode], [app.app, "test"]);
    assert.deepEqual(mine.items.slice(0, 2).map((d) => [d.order, d.type, d.status, d.url]), [
      [o.id, "ramp.order.completed", "delivered", hook],
      [o.id, "ramp.order.funded", "delivered", hook],
    ]);
    assert.equal(mine.items[0].id, inbox[1].id);
    assert.ok(mine.items[0].deliveredAt && mine.items[0].createdAt);
    assert.equal(mine.items[0].nextAttemptAt, null);

    const other = { authorization: `Bearer ${createKeyPair(SECRET).secretKey}` };
    assert.deepEqual((await list("", other)).items, []);
    assert.deepEqual((await list(`?order=${o.id}`, other)).items, []);
    assert.equal((await list(`?order=${o.id}`)).items.length, 2);
  });

  it("sin sk_test, con una pk_test, con un id que no es de orden o sin base", async () => {
    assert.equal((await list("", {})).http, 401);
    assert.equal((await list("", { authorization: `Bearer ${app.publishableKey}` })).http, 403);
    assert.equal((await list("?order=x' or 1=1")).http, 404);
    setDatabase(null);
    assert.equal((await list()).http, 503);
  });
});

describe("Crear la orden", () => {
  it("webhookUrl pide la sk_test y se revisa antes de crear nada en Etherfuse", async () => {
    assert.equal((await post({ amountMxn: 160 }, {})).body.error?.code, "missing_api_key");
    for (const webhookUrl of ["https://10.0.0.1/x", "ftp://ejemplo.mx/x", `http://localhost:9/?${"\\".repeat(300)}`, `http://localhost:9/${"ñ".repeat(100)}`]) {
      const r = await post({ amountMxn: 160, webhookUrl });
      assert.equal(r.http, 400, webhookUrl);
    }
    assert.equal(ef.orders.size, 0);
  });

  it("la orden de Etherfuse dice a dónde avisará, también al repetir la Idempotency-Key", async () => {
    const key = randomUUID();
    const a = await post({ amountMxn: 161 }, { ...bearer, "idempotency-key": key });
    assert.deepEqual([a.body.provider, a.body.webhookUrl], ["etherfuse_sandbox", hook]);
    const b = await post({ amountMxn: 161 }, { ...bearer, "idempotency-key": key });
    assert.deepEqual(b.body, a.body);
    assert.equal((await post({ amountMxn: 161, webhookUrl: `${hook}/otra` }, { ...bearer, "idempotency-key": key })).http, 422);
  });
});
