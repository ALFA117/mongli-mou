/*
 * Prueba de los avisos de Etherfuse en esta máquina. Etherfuse no puede llamar a localhost, así que este script hace su
 * parte: crea una orden REAL en su sandbox por nuestra API, vigila la orden en Etherfuse y, cada vez que cambia, manda a
 * POST /api/v1/webhooks/etherfuse el mismo aviso firmado que mandaría Etherfuse. Suele tardar 2 minutos, y a veces 5. Todo es de prueba.
 *
 *   node scripts/db-local.mjs next dev          # en otra terminal, con ETHERFUSE_API_KEY en .env.local
 *   node scripts/avisos-etherfuse.mjs G… [montoMXN]
 *
 * Nadie le pregunta el estado a nuestra API: si la orden llega a «completed» en la base, fue por los avisos o por el
 * reloj, y al final dice por cuál. La API responde 200 al guardar cada aviso y lo confirma después: aquí se espera a verlo
 * confirmado en la base. De paso comprueba que uno con la firma mala da 401 y que uno repetido no se aplica dos veces.
 *
 * La llave de Etherfuse se lee de .env.local y solo viaja a su sandbox; el secreto de los avisos es el inventado que
 * guarda db-local.mjs. La orden pide una sk_test_: pasa la tuya en MONGLI_SECRET_KEY o el script crea una. No se imprime ninguno. La wallet G… tiene que estar registrada, como en orden-etherfuse.mjs.
 */

import { createHmac, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "pg";

const BASE = process.env.BASE ?? "http://localhost:3000";
const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:54330/postgres";
const SANDBOX = "https://api.sand.etherfuse.com";
const LIMIT_MS = 10 * 60_000;
const POLL_MS = 3_000;

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const started = Date.now();
const say = (text) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)} s  ${text}`);
const fail = (text) => {
  say(`FALLÓ: ${text}`);
  process.exit(1);
};

const noAnswer = (err) => fail(`el servidor no contesta en ${BASE} (${err.cause?.code ?? err.name})`);

const [destination, amount = "100"] = process.argv.slice(2);
if (!/^G[A-Z2-7]{55}$/.test(destination ?? "")) {
  console.error("Uso: node scripts/avisos-etherfuse.mjs <wallet G…> [montoMXN]");
  process.exit(2);
}
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) fail("BASE debe ser de esta máquina: a un servidor publicado le avisa Etherfuse");
if (existsSync(file(".env.local"))) process.loadEnvFile(file(".env.local"));
const apiKey = process.env.ETHERFUSE_API_KEY?.trim() ?? "";
const organization = /^api_sand:[A-Za-z0-9_-]+:([0-9a-f-]{36})$/.exec(apiKey)?.[1];
if (!organization) fail("falta ETHERFUSE_API_KEY en .env.local, o no es una llave del sandbox (api_sand:…)");
if (!existsSync(file(".data/etherfuse-webhook-secret"))) fail("falta el secreto local: reinicia el servidor con node scripts/db-local.mjs next dev");
const secret = readFileSync(file(".data/etherfuse-webhook-secret"), "utf8").trim();

/* ------------------------------------------------------------------ */
/* El aviso                                                            */
/* ------------------------------------------------------------------ */

/** JSON canónico (RFC 8785). Escrito aparte del que usa el servidor, a propósito: si uno se equivoca, la firma no coincide. */
const canonical = (v) =>
  JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const sign = (event) => `sha256=${createHmac("sha256", Buffer.from(secret, "base64url")).update(canonical(event)).digest("hex")}`;

async function send(event, signature = sign(event)) {
  const r = await fetch(`${BASE}/api/v1/webhooks/etherfuse`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Signature": signature },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(30_000),
  }).catch(noAnswer);
  return { http: r.status, body: await r.json().catch(() => ({})) };
}

/** Como Etherfuse: hasta 3 intentos, cada 5 s. */
async function deliver(event) {
  for (let attempt = 1; ; attempt++) {
    const r = await send(event);
    if (r.http === 200) return r;
    if (attempt === 3 || [400, 401, 403, 404, 405, 410, 422].includes(r.http)) fail(`el aviso «${event.order.status}» recibió HTTP ${r.http} ${r.body.error?.code ?? ""}`);
    say(`Aviso «${event.order.status}»: HTTP ${r.http} ${r.body.error?.code ?? ""}; lo repito en 5 s`);
    await wait(5_000);
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera a que el aviso quede confirmado. Si la consulta falló, lo retoma el reloj, que tarda hasta un par de minutos. */
async function confirmed(event) {
  for (const limit = Date.now() + 3 * 60_000; Date.now() < limit; await wait(250)) {
    const { rows: [saved] } = await db.query(
      "select e.confirmed_status, o.status from etherfuse_events e join ramp_orders o on o.id = e.ramp_order_id where e.event_id = $1 and e.confirmed_at is not null",
      [event.eventId],
    );
    if (saved) return saved;
  }
  return fail(`el aviso «${event.order.status}» se guardó, pero nadie lo confirmó en 3 minutos`);
}

/* ------------------------------------------------------------------ */
/* La orden                                                            */
/* ------------------------------------------------------------------ */

async function api(path, init) {
  const r = await fetch(`${BASE}${path}`, { method: "POST", signal: AbortSignal.timeout(60_000), ...init }).catch(noAnswer);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) fail(`${path} → HTTP ${r.status} ${body.error?.code ?? ""}: ${body.error?.message ?? ""}`);
  return body;
}

/** La orden como la ve Etherfuse; null si esta vez no contestó. */
async function atEtherfuse(id) {
  try {
    const r = await fetch(`${SANDBOX}/organization/${organization}/order/${id}`, { headers: { Authorization: apiKey }, redirect: "error", signal: AbortSignal.timeout(10_000) });
    return r.ok ? await r.json() : null;
  } catch {
    return null; // sin detalles: el error puede traer los encabezados
  }
}

const db = new Client({ connectionString: DATABASE_URL });
await db.connect().catch((err) => fail(`la base no contesta (${err.code ?? err.name})`));

// Antes de gastar una orden: un aviso de otro tipo, bien firmado, solo debe recibir un 200.
const ready = await send({ event: "prueba" });
if (ready.http !== 200) fail(`el servidor no acepta avisos firmados (HTTP ${ready.http} ${ready.body.error?.code ?? ""}): reinícialo con node scripts/db-local.mjs next dev`);

const key = process.env.MONGLI_SECRET_KEY || (await api("/api/v1/keys")).secretKey;
const order = await api("/api/v1/ramp/orders", {
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
  body: JSON.stringify({ amountMxn: Number(amount), asset: "USDC", destination, provider: "etherfuse_sandbox" }),
});
say(`Orden ${order.id}: ${order.amountMxn} MXN → ${order.amountOut} USDC`);
await api(`/api/v1/ramp/orders/${order.id}/simulate-deposit`, { headers: { "X-Order-Token": order.token } });
say("SPEI simulado. Desde aquí solo hablan los avisos; Etherfuse suele tardar entre 2 y 5 minutos.");

let seen = "";
let event = null;
while (event?.order.status !== "completed" || !event.order.deliveryTransactionId) {
  if (Date.now() - started > LIMIT_MS) fail(`Etherfuse no terminó la orden en ${LIMIT_MS / 60_000} minutos; su sandbox va lento, vuelve a intentarlo más tarde`);
  const now = await atEtherfuse(order.providerOrderId);
  const state = now && [now.status, now.fundingTransactionId, now.deliveryTransactionId].join();
  if (!now || state === seen) {
    await wait(POLL_MS);
    continue;
  }
  const first = event === null;
  event = { event: "orderUpdated", eventId: randomUUID(), occurredAt: new Date().toISOString(), order: now };
  if (first) {
    const forged = await send(event, `sha256=${"0".repeat(64)}`);
    if (forged.http !== 401) fail(`un aviso con la firma mala recibió HTTP ${forged.http}, y debía ser 401`);
    say("Aviso con la firma mala → 401, rechazado");
  }
  const { body } = await deliver(event);
  if (body.duplicate || body.ignored) fail(`el aviso «${now.status}» no se aplicó: ${JSON.stringify(body)}`);
  const answered = Date.now();
  const saved = await confirmed(event);
  say(`Aviso «${now.status}» → 200; confirmado ${((Date.now() - answered) / 1000).toFixed(1)} s después, la orden queda en ${saved.status}`);
  if (["failed", "canceled", "refunded"].includes(now.status)) fail(`la orden terminó en ${now.status}`);
  seen = state;
}
const again = await send(event);
if (again.http !== 200 || again.body.duplicate !== true) fail(`el aviso repetido recibió HTTP ${again.http} ${JSON.stringify(again.body)}`);
say("El mismo aviso otra vez → 200, repetido: no cambió nada");

/* ------------------------------------------------------------------ */
/* Lo que quedó en la base                                             */
/* ------------------------------------------------------------------ */

const { rows: [saved] } = await db.query("select id, status, stellar_tx_hash from ramp_orders where public_id = $1", [order.id]);
const { rows: moves } = await db.query("select to_status, actor from ramp_order_events where ramp_order_id = $1 order by id", [saved?.id]);
await db.end();
if (saved?.status !== "completed" || saved.stellar_tx_hash !== event.order.deliveryTransactionId) fail(`en la base quedó ${saved?.status}, con hash ${saved?.stellar_tx_hash}`);
const by = moves.at(-1)?.actor;
if (by !== "aviso_etherfuse" && by !== "reloj") fail(`la completó «${by}»: ¿alguien consultó la orden mientras tanto?`);
say(`En la base: ${moves.map((m) => m.to_status).join(" → ")} (la completó: ${by})`);
console.log(`https://stellar.expert/explorer/testnet/tx/${saved.stellar_tx_hash}`);
