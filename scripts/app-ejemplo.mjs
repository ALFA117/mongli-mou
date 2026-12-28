/*
 * La app de un desarrollador, en un solo archivo y sin dependencias: crea una orden con webhookUrl, simula el depósito y
 * espera los avisos ramp.order.*. Nunca pregunta el estado: se entera por los avisos. Suele tardar 3 minutos, y a veces 6.
 * Todo es de prueba: el SPEI es simulado y el USDC lo entrega el sandbox de Etherfuse en testnet.
 *
 *   node scripts/db-local.mjs next dev             # en otra terminal, con ETHERFUSE_API_KEY en .env.local
 *   node scripts/app-ejemplo.mjs G… [montoMXN]
 *   node scripts/app-ejemplo.mjs G… 100 --fallar 1 # contesta 500 al primer aviso, para ver el reintento
 *
 * Para tu propia app copia verify(), readBody() y el servidor de abajo: es todo lo que hace falta para recibir avisos.
 * Si ya tienes una sk_test_, pásala en MONGLI_SECRET_KEY; si no, crea una (hasta 5 por hora). No se imprime ninguna llave.
 */

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { resolveBaseUrl } from "./base-url.mjs";

let BASE;
try {
  BASE = resolveBaseUrl({ ...process.env, BASE: process.env.BASE || "http://localhost:3000" }, ["BASE"]).base;
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
const PORT = Number(process.env.APP_PORT ?? 4010);
const LIMIT_MS = 12 * 60_000;
/** Cada intento gasta uno de los 20 pedidos por hora de POST /ramp/orders. */
const RETRY_MS = 30_000;
const RETRY_LIMIT_MS = 5 * 60_000;

const started = Date.now();
const say = (text) => console.log(`${String(Math.round((Date.now() - started) / 1000)).padStart(4)} s  ${text}`);
const fail = (text) => {
  say(`FALLÓ: ${text}`);
  process.exit(1);
};

const { values: flags, positionals } = parseArgs({ allowPositionals: true, options: { fallar: { type: "string", default: "0" } } });
const [destination, amountMxn = "100"] = positionals;
if (!/^G[A-Z2-7]{55}$/.test(destination ?? "") || !/^\d+$/.test(flags.fallar)) {
  console.error("Uso: node scripts/app-ejemplo.mjs <wallet G…> [montoMXN] [--fallar N]");
  process.exit(2);
}

/* ------------------------------------------------------------------ */
/* Recibir avisos                                                      */
/* ------------------------------------------------------------------ */

/**
 * Verifica un aviso (Standard Webhooks v1). `body` es el cuerpo tal como llegó, sin pasarlo por JSON.parse antes.
 * Devuelve el evento, o null si no lo firmamos nosotros o es de hace más de 5 minutos.
 */
function verify(secret, headers, body) {
  const id = headers["webhook-id"];
  const timestamp = headers["webhook-timestamp"];
  if (!id || !(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) return null;
  const key = Buffer.from(secret.replace("whsec_", ""), "base64");
  const expected = Buffer.from(`v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`);
  const valid = String(headers["webhook-signature"])
    .split(" ")
    .map((s) => Buffer.from(s))
    .some((s) => s.length === expected.length && timingSafeEqual(s, expected));
  return valid ? JSON.parse(body) : null;
}

let whsec = "";
let failures = Number(flags.fallar);
const seen = new Set();
let onEnd = () => {};
const ended = new Promise((resolve) => (onEnd = resolve));

/** El cuerpo tal como llegó; vacío si se cortó la conexión o es más grande que cualquier aviso. */
async function readBody(req) {
  let body = "";
  try {
    for await (const chunk of req.setEncoding("utf8")) {
      body += chunk;
      if (body.length > 64_000) return "";
    }
  } catch {
    return "";
  }
  return body;
}

const server = createServer(async (req, res) => {
  const body = await readBody(req);
  const event = req.method === "POST" && req.url === "/avisos" ? verify(whsec, req.headers, body) : null;
  if (!event) {
    say(`Llegó algo sin una firma válida: ${req.method} ${req.url} → 401`);
    return res.writeHead(401).end();
  }
  const id = req.headers["webhook-id"];
  if (failures > 0) {
    failures--;
    say(`Aviso ${event.type} → contesto 500 a propósito; tiene que volver con el mismo id`);
    return res.writeHead(500).end();
  }
  // Contesta rápido y trabaja después: a los 5 s sin respuesta lo damos por no entregado.
  res.writeHead(200).end();
  // El mismo aviso puede llegar dos veces: el webhook-id dice si ya lo atendiste.
  if (seen.has(id)) return say(`Aviso ${event.type} repetido: ya lo había atendido`);
  seen.add(id);
  const { status, settlement, failureCode } = event.data;
  say(`Aviso ${event.type}, firma correcta → la orden está en «${status}»${failureCode ? ` (${failureCode})` : ""}`);
  if (settlement) say(`Entregado: ${event.data.destination.amount} ${event.data.destination.asset}\n        ${settlement.explorerUrl}`);
  if (["completed", "failed", "expired", "refunded"].includes(status)) onEnd(status);
});
await new Promise((resolve) => {
  server.on("error", (err) => fail(`no pude abrir el puerto ${PORT} (${err.code}); usa otro con APP_PORT`));
  server.listen(PORT, "127.0.0.1", resolve);
});

/* ------------------------------------------------------------------ */
/* Crear la orden                                                      */
/* ------------------------------------------------------------------ */

/** `retry`: un 503 es una falla pasajera (de Stellar o de Etherfuse) y se repite igual, con la misma Idempotency-Key. */
async function api(method, path, { key, headers, body, retry = false } = {}) {
  const r = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  }).catch((err) => fail(`el servidor no contesta en ${BASE} (${err.cause?.code ?? err.name})`));
  const answer = await r.json().catch(() => ({}));
  if (r.ok) return answer;
  const problem = `${method} ${path} → HTTP ${r.status} ${answer.error?.code ?? ""}: ${answer.error?.message ?? ""}`;
  if (!retry || r.status !== 503 || Date.now() - started > RETRY_LIMIT_MS) fail(problem);
  say(`${problem}\n        Lo repito en ${RETRY_MS / 1000} s con la misma Idempotency-Key`);
  await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  return api(method, path, { key, headers, body, retry });
}

const key = process.env.MONGLI_SECRET_KEY || (await api("POST", "/keys")).secretKey;
whsec = (await api("GET", "/webhooks/secret", { key })).secret;
// Antes de gastar una orden: sin base de datos, el servidor contesta 503 aquí.
await api("GET", "/webhooks/deliveries", { key });
say(`La app escucha en http://localhost:${PORT}/avisos`);

const order = await api("POST", "/ramp/orders", {
  key,
  headers: { "Idempotency-Key": randomUUID() },
  body: { amountMxn, asset: "USDC", destination, provider: "etherfuse_sandbox", webhookUrl: `http://localhost:${PORT}/avisos` },
  retry: true,
});
say(`Orden ${order.id}: ${order.amountMxn} MXN → ${order.amountOut} USDC`);
await api("POST", `/ramp/orders/${order.id}/simulate-deposit`, { headers: { "X-Order-Token": order.token } });
say("SPEI simulado. Desde aquí la app solo escucha.");

const timer = setTimeout(() => fail(`no llegó el último aviso en ${LIMIT_MS / 60_000} minutos; el sandbox de Etherfuse va lento, vuelve a intentarlo más tarde`), LIMIT_MS);
const status = await ended;
clearTimeout(timer);

/* ------------------------------------------------------------------ */
/* El registro de los avisos                                           */
/* ------------------------------------------------------------------ */

// Nuestro 200 acaba de salir: un momento para que Mongli.mou lo anote.
await new Promise((resolve) => setTimeout(resolve, 1_000));
const { deliveries } = await api("GET", `/webhooks/deliveries?order=${order.id}`, { key });
console.log("\nLo que Mongli.mou anotó (GET /api/v1/webhooks/deliveries):");
for (const d of deliveries.reverse()) {
  console.log(`  ${d.type}  ${d.status}  ${d.attempts.map((a) => `intento ${a.attempt}: ${a.status ?? "sin respuesta"}`).join(", ")}`);
}
server.close();
server.closeAllConnections();
if (status !== "completed") fail(`la orden terminó en ${status}`);
