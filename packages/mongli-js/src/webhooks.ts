/**
 * Verificación de webhooks de Mongli.mou (Standard Webhooks v1, https://www.standardwebhooks.com/).
 *
 *   webhook-id:        msg_…  (igual en todos los reintentos: úsalo para deduplicar)
 *   webhook-timestamp: segundos Unix del intento
 *   webhook-signature: "v1,<base64(HMAC-SHA256(secreto, `${id}.${timestamp}.${cuerpo}`))>"
 *
 * Mismo algoritmo que el servidor (src/lib/server/webhooks.ts), pero con WebCrypto en lugar de
 * node:crypto: funciona en Node ≥ 20, Deno, Bun, Cloudflare Workers, Vercel Edge y navegadores.
 */

import { WebhookVerificationError } from "./errors.js";
import type { WebhookEvent } from "./types.js";

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

const finito = (v: number | undefined, porOmision: number): number => (typeof v === "number" && Number.isFinite(v) ? v : porOmision);
const MAX_SIGNATURES = 16;

export type WebhookHeaders =
  | Headers
  | { get(name: string): string | null }
  | Record<string, string | string[] | undefined | null>;

export type WebhookPayload = string | Uint8Array | ArrayBuffer;

export type VerifyWebhookOptions = {
  /** Tolerancia del reloj en segundos (por omisión 300 = 5 min). */
  toleranceSeconds?: number | undefined;
  /** "Ahora" en milisegundos; solo para pruebas. */
  now?: number | undefined;
};

function readHeader(h: WebhookHeaders, name: string): string | undefined {
  if (typeof (h as { get?: unknown }).get === "function") {
    return (h as { get(n: string): string | null }).get(name) ?? undefined;
  }
  const rec = h as Record<string, string | string[] | undefined | null>;
  const key = Object.keys(rec).find((k) => k.toLowerCase() === name);
  const v = key === undefined ? undefined : rec[key];
  if (Array.isArray(v)) return v[0];
  return v ?? undefined;
}

function subtle(): SubtleCrypto {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.subtle) {
    throw new WebhookVerificationError(
      "webcrypto_unavailable",
      "Este entorno no tiene WebCrypto (crypto.subtle). Usa Node 20 o más reciente, o un runtime moderno.",
    );
  }
  return c.subtle;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function secretBytes(secret: string): Uint8Array {
  if (typeof secret !== "string" || secret.trim() === "") {
    throw new WebhookVerificationError("invalid_secret", "Falta el secreto del webhook (whsec_…). Pídelo con GET /api/v1/webhooks/secret.");
  }
  const b64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(b64);
  } catch {
    throw new WebhookVerificationError("invalid_secret", "El secreto del webhook no es válido (whsec_…).");
  }
  if (bytes.length < 16) throw new WebhookVerificationError("invalid_secret", "El secreto del webhook no es válido (whsec_…).");
  return bytes;
}

function payloadBytes(payload: WebhookPayload): Uint8Array {
  if (typeof payload === "string") return new TextEncoder().encode(payload);
  if (payload instanceof Uint8Array) return payload;
  if (payload instanceof ArrayBuffer) return new Uint8Array(payload);
  throw new WebhookVerificationError(
    "invalid_body",
    "Pasa el cuerpo CRUDO del webhook (texto o bytes), por ejemplo `await request.text()`. Un objeto ya interpretado no se puede verificar.",
  );
}

/** Comparación en tiempo constante de dos textos ASCII (las firmas base64). */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Firma v1 de Standard Webhooks (`v1,<base64>`). Útil para probar tu receptor. */
export async function signWebhook(secret: string, id: string, timestamp: number, payload: WebhookPayload): Promise<string> {
  const s = subtle();
  const key = await s.importKey("raw", secretBytes(secret) as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const prefix = new TextEncoder().encode(`${id}.${timestamp}.`);
  const body = payloadBytes(payload);
  const data = new Uint8Array(prefix.length + body.length);
  data.set(prefix, 0);
  data.set(body, prefix.length);
  const mac = new Uint8Array(await s.sign("HMAC", key, data as BufferSource));
  return `v1,${bytesToBase64(mac)}`;
}

/**
 * Verifica un webhook entrante y devuelve el evento ya interpretado.
 * - Usa el cuerpo CRUDO, tal como llegó: re-serializar el JSON rompe la firma.
 * - Exige webhook-id, webhook-timestamp y webhook-signature.
 * - Rechaza timestamps fuera de ±5 min (repeticiones viejas o relojes adelantados).
 * - Acepta si alguna de las firmas v1 (separadas por espacio, máximo 16) coincide en su forma
 *   base64 canónica, comparada en tiempo constante.
 * Lanza WebhookVerificationError con un `code` estable si algo no cuadra.
 */
export async function verifyWebhook<T = WebhookEvent>(
  payload: WebhookPayload,
  headers: WebhookHeaders,
  secret: string,
  options: VerifyWebhookOptions = {},
): Promise<T> {
  // Un NaN o Infinity (p. ej. Number(process.env.X) sin definir) haría falsas las dos comparaciones de abajo y apagaría
  // en silencio la protección contra repeticiones: con un valor así se usan los 5 minutos y la hora real.
  const tolerance = finito(options.toleranceSeconds, WEBHOOK_TOLERANCE_SECONDS);
  const nowSec = Math.floor(finito(options.now, Date.now()) / 1000);
  const id = readHeader(headers, "webhook-id");
  const ts = readHeader(headers, "webhook-timestamp");
  const sigs = readHeader(headers, "webhook-signature");
  if (!id || !ts || !sigs) {
    throw new WebhookVerificationError("missing_headers", "Faltan los encabezados webhook-id, webhook-timestamp o webhook-signature.");
  }
  if (!/^\d{1,12}$/.test(ts)) throw new WebhookVerificationError("invalid_timestamp", "webhook-timestamp no es un número de segundos.");
  const timestamp = Number(ts);
  if (nowSec - timestamp > tolerance) throw new WebhookVerificationError("timestamp_too_old", "El webhook es demasiado viejo (más de 5 min).");
  if (timestamp - nowSec > tolerance) throw new WebhookVerificationError("timestamp_too_new", "El webhook viene del futuro (más de 5 min).");

  const body = payloadBytes(payload);
  const expected = (await signWebhook(secret, id, timestamp, body)).slice(3);
  let ok = false;
  for (const entry of sigs.split(" ").filter(Boolean).slice(0, MAX_SIGNATURES)) {
    const comma = entry.indexOf(",");
    if (comma < 0 || entry.slice(0, comma) !== "v1") continue;
    // Sin cortocircuito: todas las firmas se comparan completas.
    if (constantTimeEqual(entry.slice(comma + 1), expected)) ok = true;
  }
  if (!ok) throw new WebhookVerificationError("invalid_signature", "La firma no coincide: el cuerpo fue alterado o el secreto es otro.");

  try {
    return JSON.parse(new TextDecoder().decode(body)) as T;
  } catch {
    throw new WebhookVerificationError("invalid_body", "El cuerpo firmado no es JSON.");
  }
}
