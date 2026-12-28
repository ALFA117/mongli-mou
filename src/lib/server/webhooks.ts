/**
 * Webhooks firmados con el estándar Standard Webhooks (https://www.standardwebhooks.com/).
 *
 *   webhook-id:        msg_… (igual en todos los reintentos; sirve para deduplicar)
 *   webhook-timestamp: segundos Unix del intento
 *   webhook-signature: "v1,<base64(HMAC-SHA256(secreto, `${id}.${timestamp}.${cuerpo}`))>"
 *
 * El secreto es whsec_<base64 de 32 bytes>, derivado por HMAC del secreto del servidor y el
 * app id: no hay base de datos, así que no se guarda ni se puede rotar por separado.
 * Cualquier librería de Standard Webhooks puede verificar estos envíos.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { deriveKey } from "./apikeys";
import type { OrderStatus } from "./settlement";
import { checkWebhookUrl, safePost, SsrfError, type OutboundResult, type SafeTarget } from "./ssrf";

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
export const WEBHOOK_MAX_ATTEMPTS = 3;
/** Espera antes del intento 2 y 3 (creciente y corta). */
export const WEBHOOK_BACKOFF_MS = [800, 2_000] as const;
/** Todo el envío (intentos + esperas) cabe en este presupuesto. */
export const WEBHOOK_BUDGET_MS = 14_000;
export const WEBHOOK_ATTEMPT_TIMEOUT_MS = 5_000;
export const WEBHOOK_EXCERPT_BYTES = 300;

export const EVENT_TYPES = [
  "ramp.order.created",
  "ramp.order.funded",
  "ramp.order.completed",
  "ramp.order.failed",
  "ramp.order.expired",
  "ramp.order.refunded",
  "verification.completed",
  "payment.completed",
  "claim.created",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export function isEventType(v: unknown): v is EventType {
  return typeof v === "string" && (EVENT_TYPES as readonly string[]).includes(v);
}

/* ------------------------------------------------------------------ */
/* Secreto y firma                                                     */
/* ------------------------------------------------------------------ */

/** whsec_ del app, derivado del secreto del servidor (determinista). */
export function deriveWebhookSecret(serverSecret: string, app: string): string {
  const bytes = createHmac("sha256", deriveKey(serverSecret, "whsec:v1")).update(app).digest();
  return `whsec_${bytes.toString("base64")}`;
}

function secretBytes(secret: string): Buffer {
  const b64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const buf = Buffer.from(b64, "base64");
  if (buf.length < 16) throw new WebhookVerificationError("invalid_secret", "El secreto del webhook no es válido (whsec_…).");
  return buf;
}

/** Firma v1 de Standard Webhooks. */
export function signWebhook(secret: string, id: string, timestamp: number, body: string): string {
  const mac = createHmac("sha256", secretBytes(secret)).update(`${id}.${timestamp}.${body}`).digest("base64");
  return `v1,${mac}`;
}

export class WebhookVerificationError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "WebhookVerificationError";
  }
}

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

function header(h: HeaderBag, name: string): string | undefined {
  if (typeof (h as Headers).get === "function") return (h as Headers).get(name) ?? undefined;
  const rec = h as Record<string, string | string[] | undefined>;
  const key = Object.keys(rec).find((k) => k.toLowerCase() === name);
  const v = key ? rec[key] : undefined;
  return Array.isArray(v) ? v[0] : v;
}

/**
 * Verifica un webhook entrante. Devuelve el JSON del cuerpo o lanza WebhookVerificationError.
 * - Exige webhook-id, webhook-timestamp y webhook-signature.
 * - Rechaza timestamps fuera de ±5 min (repeticiones viejas o relojes adelantados).
 * - Acepta si alguna de las firmas v1 (separadas por espacio, máximo 16) coincide exactamente
 *   en su forma base64 canónica, en tiempo constante.
 * Usa el cuerpo CRUDO, tal como llegó: re-serializar el JSON rompe la firma.
 */
export function verifyWebhook(
  secret: string,
  headers: HeaderBag,
  body: string,
  opts: { toleranceSeconds?: number; now?: number } = {},
): unknown {
  // Igual que el SDK: un NaN o Infinity no apaga la protección contra repeticiones.
  const finito = (v: number | undefined, porOmision: number) => (typeof v === "number" && Number.isFinite(v) ? v : porOmision);
  const tolerance = finito(opts.toleranceSeconds, WEBHOOK_TOLERANCE_SECONDS);
  const nowSec = Math.floor(finito(opts.now, Date.now()) / 1000);
  const id = header(headers, "webhook-id");
  const ts = header(headers, "webhook-timestamp");
  const sigs = header(headers, "webhook-signature");
  if (!id || !ts || !sigs) {
    throw new WebhookVerificationError("missing_headers", "Faltan los encabezados webhook-id, webhook-timestamp o webhook-signature.");
  }
  if (!/^\d{1,12}$/.test(ts)) throw new WebhookVerificationError("invalid_timestamp", "webhook-timestamp no es un número de segundos.");
  const timestamp = Number(ts);
  if (nowSec - timestamp > tolerance) throw new WebhookVerificationError("timestamp_too_old", "El webhook es demasiado viejo (más de 5 min).");
  if (timestamp - nowSec > tolerance) throw new WebhookVerificationError("timestamp_too_new", "El webhook viene del futuro (más de 5 min).");

  const expected = Buffer.from(signWebhook(secret, id, timestamp, body).slice(3), "utf8");
  // Comparamos el texto base64 canónico (44 caracteres con "="), no los bytes decodificados:
  // Buffer.from(…, "base64") es permisivo (acepta sin padding, alfabeto url-safe o basura al final)
  // y eso dejaría varias cabeceras distintas válidas para la misma firma.
  const ok = sigs
    .split(" ")
    .filter(Boolean)
    .slice(0, 16)
    .some((entry) => {
      const comma = entry.indexOf(",");
      if (comma < 0 || entry.slice(0, comma) !== "v1") return false;
      const got = Buffer.from(entry.slice(comma + 1), "utf8");
      return got.length === expected.length && timingSafeEqual(got, expected);
    });
  if (!ok) throw new WebhookVerificationError("invalid_signature", "La firma no coincide: el cuerpo fue alterado o el secreto es otro.");

  try {
    return JSON.parse(body);
  } catch {
    throw new WebhookVerificationError("invalid_body", "El cuerpo firmado no es JSON.");
  }
}

/* ------------------------------------------------------------------ */
/* Eventos de ejemplo (todo simulado)                                  */
/* ------------------------------------------------------------------ */

const rid = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url").replace(/[-_]/g, "x")}`;
export const newMessageId = () => rid("msg");
/**
 * Id fijo para un evento de dinero: el mismo movimiento da siempre el mismo id. Si dos instancias avisan del mismo pago,
 * el receptor lo descarta por `webhook-id`, como pide Standard Webhooks.
 */
export const eventMessageId = (serverSecret: string, app: string, type: string, hash: string) =>
  `msg_${createHmac("sha256", serverSecret).update(`webhook-id:v1:${app}:${type}:${hash}`).digest("hex").slice(0, 24)}`;

/** Ejemplo fijo con la misma forma que POST /payments y POST /claims (hash y cuentas de muestra). */
const SAMPLE_HASH = "5f0c1d7e9a8b3c2d4e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5";
const SAMPLE_FROM = "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K";
const SAMPLE_TO = "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ";

function sampleMovement(type: "payment.completed" | "claim.created", at: string) {
  const common = {
    mode: "test",
    network: "testnet",
    real: false,
    asset: "XLM",
    amount: "1.0000000",
    destination: SAMPLE_TO,
    from: SAMPLE_FROM,
    hash: SAMPLE_HASH,
    ledger: 1234567,
    createdAt: at,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${SAMPLE_HASH}`,
  };
  if (type === "payment.completed") {
    return { object: "payment", id: `pay_${SAMPLE_HASH}`, status: "completed", operation: "payment", ...common };
  }
  return {
    object: "claim",
    id: `clm_${SAMPLE_HASH}`,
    status: "pending",
    ...common,
    balanceId: `00000000${SAMPLE_HASH}`,
    expiresInDays: 7,
    expiresAt: new Date(Date.parse(at) + 7 * 86_400_000).toISOString(),
  };
}

/**
 * Datos de ramp.order.* con UNA sola forma, la misma en el evento de ejemplo (/webhooks/test) y en el evento
 * real de una orden: un receptor hecho con el ejemplo lee los mismos campos en el real.
 * - `status`: el de la orden cuando ocurrió el evento, con los nombres de GET /ramp/orders/{id}.
 * - `simulated`: el EVENTO entero es de ejemplo (true) o viene de una orden real en testnet (false).
 * - `simulatedDeposit`: el SPEI de la beta siempre es simulado.
 * - `settlement`: el pago real en testnet (null si la orden no se liquidó). `ledger` y `from` son null si el aviso
 *   salió antes de poder leer la transacción en Horizon.
 */
export type RampEventInput = {
  id: string;
  status: OrderStatus;
  amountMxn: number;
  /** Lo que se entregó (o se cotizó, si todavía no se liquida). */
  amountOut: string;
  asset: "USDC" | "XLM";
  address: string;
  createdAt: string;
  completedAt?: string;
  memo?: string;
  failureCode?: string;
  settlement?: { hash: string; ledger: number | null; explorerUrl: string; from: string | null; to: string } | null;
  simulated: boolean;
};

export function rampOrderEventData(o: RampEventInput) {
  return {
    object: "ramp_order",
    id: o.id,
    direction: "onramp",
    status: o.status,
    simulated: o.simulated,
    simulatedDeposit: true,
    source: { amount: o.amountMxn.toFixed(2), currency: "MXN", rail: "spei", simulated: true },
    destination: { amount: o.amountOut, asset: o.asset, network: "stellar-testnet", address: o.address },
    createdAt: o.createdAt,
    ...(o.completedAt ? { completedAt: o.completedAt } : {}),
    ...(o.memo ? { memo: o.memo } : {}),
    ...(o.failureCode ? { failureCode: o.failureCode } : {}),
    settlement: o.settlement ?? null,
  };
}

const SAMPLE_STATUS = {
  "ramp.order.created": "awaiting_deposit",
  "ramp.order.funded": "sending",
  "ramp.order.completed": "completed",
  "ramp.order.failed": "failed",
  "ramp.order.expired": "expired",
  "ramp.order.refunded": "refunded",
} as const satisfies Partial<Record<EventType, OrderStatus>>;

export function buildSampleEvent(type: EventType, app: string, now = Date.now()) {
  const at = new Date(now).toISOString();
  const common = { app, livemode: false, simulated: true };
  if (type === "payment.completed" || type === "claim.created") {
    return { type, timestamp: at, data: { ...sampleMovement(type, at), ...common } };
  }
  if (type === "verification.completed") {
    return { type, timestamp: at, data: { ...common, id: rid("ver_test"), check: "clabe", result: "valid", completedAt: at } };
  }
  const status = SAMPLE_STATUS[type];
  const completed = status === "completed";
  // Coherente con GET /api/v1/quote?amount=500&to=USDC (5-dic-2026: 19.7626 MXN/USD,
  // comisión 0.70 % = 3.50 MXN → 25.12 USDC). Es un ejemplo fijo: no se recotiza.
  const data = rampOrderEventData({
    id: "onr_test_sampledemo23",
    status,
    amountMxn: 500,
    amountOut: "25.12",
    asset: "USDC",
    address: SAMPLE_TO,
    createdAt: at,
    memo: "mongli:onr_test_sampledemo23",
    ...(completed ? { completedAt: at } : {}),
    ...(status === "failed" ? { failureCode: "fulfillmentFailed" } : {}),
    settlement: completed
      ? { hash: SAMPLE_HASH, ledger: 1234567, explorerUrl: `https://stellar.expert/explorer/testnet/tx/${SAMPLE_HASH}`, from: SAMPLE_FROM, to: SAMPLE_TO }
      : null,
    simulated: true,
  });
  return { type, timestamp: at, data: { app, livemode: false, ...data } };
}

/* ------------------------------------------------------------------ */
/* Entrega con reintentos                                              */
/* ------------------------------------------------------------------ */

export type Attempt = {
  attempt: number;
  sentAt: string;
  status: number | null;
  ok: boolean;
  latencyMs: number;
  /** Extracto de hasta 300 bytes de la respuesta. */
  excerpt: string;
  error?: string;
};

export type DeliveryDeps = {
  post: (target: SafeTarget, body: string, headers: Record<string, string>, opts: { timeoutMs: number }) => Promise<OutboundResult>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

export const defaultDeps: DeliveryDeps = {
  post: (t, b, h, o) => safePost(t, b, h, { timeoutMs: o.timeoutMs, maxBytes: 4 * 1024 }),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
};

/** Recorta a N bytes UTF-8 sin dejar un carácter partido y sin caracteres de control. */
export function excerpt(text: string, maxBytes = WEBHOOK_EXCERPT_BYTES): string {
  const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  const buf = Buffer.from(clean, "utf8");
  if (buf.length <= maxBytes) return clean;
  return buf.subarray(0, maxBytes).toString("utf8").replace(/�+$/, "") + "…";
}

export type SignedDelivery = { target: SafeTarget; secret: string; id: string; body: string };

/**
 * Un solo intento, firmado con la hora en que sale. No lanza: lo que falle queda anotado en `attempt`.
 * `blocked`: código de ssrf.ts si no se llegó a enviar porque la dirección no está permitida o su DNS no contestó.
 */
export async function attemptWebhook(
  input: SignedDelivery,
  attempt: number,
  timeoutMs = WEBHOOK_ATTEMPT_TIMEOUT_MS,
  deps: Pick<DeliveryDeps, "post" | "now"> = defaultDeps,
): Promise<{ attempt: Attempt; headers: Record<string, string>; blocked?: string }> {
  const nowMs = deps.now();
  const timestamp = Math.floor(nowMs / 1000);
  const headers = {
    "content-type": "application/json",
    "user-agent": "Mongli-Webhooks/0.1 (+modo prueba)",
    "webhook-id": input.id,
    "webhook-timestamp": String(timestamp),
    "webhook-signature": signWebhook(input.secret, input.id, timestamp, input.body),
  };
  const base = { attempt, sentAt: new Date(nowMs).toISOString() };
  try {
    const res = await deps.post(input.target, input.body, headers, { timeoutMs });
    const ok = res.status >= 200 && res.status < 300;
    const a: Attempt = { ...base, status: res.status, ok, latencyMs: res.latencyMs, excerpt: excerpt(res.body) };
    if (res.status >= 300 && res.status < 400) {
      a.error = `Respondió con una redirección (${res.status}${res.location ? ` → ${excerpt(res.location, 120)}` : ""}). No seguimos redirecciones: usa la URL final.`;
    } else if (!ok) {
      a.error = `Tu receptor respondió HTTP ${res.status}.`;
    }
    return { attempt: a, headers };
  } catch (err) {
    return {
      attempt: { ...base, status: null, ok: false, latencyMs: deps.now() - nowMs, excerpt: "", error: err instanceof Error ? err.message : "No se pudo enviar." },
      headers,
      ...(err instanceof SsrfError ? { blocked: err.code } : {}),
    };
  }
}

/** ¿Vale la pena reintentar en segundos? Red/timeout, 408, 429 y 5xx sí; 3xx y otros 4xx no. */
function retryable(status: number | null): boolean {
  return status === null || status === 408 || status === 429 || status >= 500;
}

/** Hasta 3 intentos en unos segundos, sin guardar nada. Los avisos de la rampa se reintentan por días (order-events.ts). */
export async function deliverWebhook(
  input: SignedDelivery,
  deps: DeliveryDeps = defaultDeps,
): Promise<{ delivered: boolean; attempts: Attempt[]; lastHeaders: Record<string, string> }> {
  const started = deps.now();
  const attempts: Attempt[] = [];
  let lastHeaders: Record<string, string> = {};

  for (let i = 0; i < WEBHOOK_MAX_ATTEMPTS; i++) {
    if (i > 0) {
      const wait = WEBHOOK_BACKOFF_MS[i - 1];
      if (deps.now() - started + wait > WEBHOOK_BUDGET_MS - 1_000) break;
      await deps.sleep(wait);
    }
    const remaining = WEBHOOK_BUDGET_MS - (deps.now() - started);
    if (remaining < 1_000) break;

    const { attempt, headers, blocked } = await attemptWebhook(input, i + 1, Math.min(WEBHOOK_ATTEMPT_TIMEOUT_MS, remaining), deps);
    lastHeaders = headers;
    attempts.push(attempt);
    if (attempt.ok) return { delivered: true, attempts, lastHeaders };
    // Una URL bloqueada no se arregla reintentando.
    if (blocked || !retryable(attempt.status)) break;
  }
  return { delivered: false, attempts, lastHeaders };
}

/** Atajo para las rutas: revisa la URL (lanza SsrfError) y la deja lista para enviar. */
export function prepareTarget(url: string): SafeTarget {
  return checkWebhookUrl(url);
}
