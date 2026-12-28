/*
 * Una orden COMPLETA con el sandbox de Etherfuse, por nuestra API: crear → repetir la petición (tiene que ser la misma
 * orden) → simular el SPEI → esperar la entrega → comprobar el hash en Horizon de testnet. Suele tardar 2 minutos, y a veces 5 (lo que tarda Etherfuse). Todo es de prueba.
 *
 *   node scripts/db-local.mjs next dev        # en otra terminal, con ETHERFUSE_API_KEY en .env.local
 *   node scripts/orden-etherfuse.mjs G… [montoMXN]
 *   BASE=http://localhost:3001 node scripts/orden-etherfuse.mjs G… 101
 *
 * La wallet G… tiene que estar registrada en la organización de Etherfuse de este servidor y tener trustline de USDC.
 * Este script no lee la llave de Etherfuse: solo la usa el servidor. Las órdenes piden una sk_test_: pasa la tuya en
 * MONGLI_SECRET_KEY o el script crea una (hasta 5 por hora). No imprime ninguna llave ni el token de la orden.
 */

import { randomUUID } from "node:crypto";
import { resolveBaseUrl } from "./base-url.mjs";

let BASE;
try {
  BASE = resolveBaseUrl({ ...process.env, BASE: process.env.BASE || "http://localhost:3000" }, ["BASE"]).base;
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
const HORIZON = "https://horizon-testnet.stellar.org";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const LIMIT_MS = 10 * 60_000;
const POLL_MS = 5_000;

const [destination, amount = "100"] = process.argv.slice(2);
if (!/^G[A-Z2-7]{55}$/.test(destination ?? "")) {
  console.error("Uso: node scripts/orden-etherfuse.mjs <wallet G…> [montoMXN]");
  process.exit(2);
}

const started = Date.now();
const say = (text) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)} s  ${text}`);
const fail = (text) => {
  say(`FALLÓ: ${text}`);
  process.exit(1);
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Las consultas (GET) se repiten si la falla es pasajera (sin respuesta, 429 o 5xx) hasta que se acabe el tiempo: la orden
 * sigue su curso en Etherfuse. Los POST no se repiten: si fallan, se ve el error tal cual.
 */
async function request(url, init = {}) {
  const method = init.method ?? "GET";
  for (;;) {
    let r = null;
    let body = {};
    let problem;
    try {
      r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
      body = await r.json().catch(() => ({}));
      if (r.ok) return body;
      problem = `HTTP ${r.status} ${body.error?.code ?? ""}: ${body.error?.message ?? ""}`;
    } catch (err) {
      problem = `sin respuesta (${err.cause?.code ?? err.name})`;
    }
    const where = `${method} ${new URL(url).pathname} → ${problem}`;
    const passing = !r || r.status === 429 || r.status >= 500;
    if (method !== "GET" || !passing || Date.now() - started > LIMIT_MS) fail(where);
    say(`${where}; lo intento de nuevo`);
    await wait(Math.min(Number(r?.headers.get("retry-after")) * 1000 || POLL_MS, 60_000));
  }
}
const api = (path, init) => request(`${BASE}${path}`, init);

const key = process.env.MONGLI_SECRET_KEY || (await api("/api/v1/keys", { method: "POST" })).secretKey;
const create = {
  method: "POST",
  headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() },
  body: JSON.stringify({ amountMxn: Number(amount), asset: "USDC", destination, provider: "etherfuse_sandbox" }),
};
const order = await api("/api/v1/ramp/orders", create);
say(`Orden ${order.id} (Etherfuse ${order.providerOrderId}): ${order.amountMxn} MXN → ${order.amountOut} USDC, comisión ${order.feesMxn} MXN`);

const again = await api("/api/v1/ramp/orders", create);
if (again.id !== order.id || again.token !== order.token) fail(`repetir la misma Idempotency-Key creó otra orden: ${again.id}`);
say(`Repetida con la misma Idempotency-Key: es la misma orden ${again.id}`);

const headers = { "X-Order-Token": order.token };
const deposit = await api(`/api/v1/ramp/orders/${order.id}/simulate-deposit`, { method: "POST", headers });
say(`SPEI simulado: ${deposit.status} (Etherfuse: ${deposit.providerStatus})`);

let view = deposit;
let last = deposit.providerStatus;
while (view.status === "sending" || view.status === "awaiting_deposit" || (view.status === "completed" && !view.settlement.ledger)) {
  if (Date.now() - started > LIMIT_MS) fail(`sigue en ${view.status} (${view.providerStatus}) después de ${LIMIT_MS / 60_000} minutos`);
  await wait(POLL_MS);
  view = await api(`/api/v1/ramp/orders/${order.id}`, { headers });
  if (view.providerStatus !== last) say(`Etherfuse: ${last} → ${view.providerStatus}`);
  last = view.providerStatus;
}
if (view.status !== "completed") fail(`terminó en ${view.status} (${view.failureCode ?? view.providerStatus})`);
if (!/^[0-9a-f]{64}$/.test(view.settlement.hash ?? "")) fail("la orden terminó sin hash de entrega");

// Comprobación aparte de nuestra API: el pago tiene que estar en Horizon, con ese monto, ese emisor y ese destino.
const { hash } = view.settlement;
const ops = await request(`${HORIZON}/transactions/${hash}/operations`);
const paid = ops._embedded?.records?.some(
  (o) => o.type === "payment" && o.transaction_successful && o.to === destination && o.asset_code === "USDC" && o.asset_issuer === USDC_ISSUER && Number(o.amount) === Number(view.settlement.amount),
);
if (!paid) fail(`Horizon no muestra un pago de ${view.settlement.amount} USDC a ${destination} en ${hash}`);
if (view.settlement.signedByEtherfuse !== true) fail("la transacción no lleva la firma de la cuenta de fondeo de Etherfuse");
say(`Completada: ${view.settlement.amount} USDC, ledger ${view.settlement.ledger}, entregada por Etherfuse`);
console.log(view.settlement.explorerUrl);
