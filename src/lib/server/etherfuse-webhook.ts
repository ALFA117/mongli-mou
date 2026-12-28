/**
 * Avisos de Etherfuse (webhooks «orderUpdated», https://docs.etherfuse.com/webhooks): firma y lectura.
 *
 * - X-Signature es «sha256=<hex>»: HMAC-SHA256 del cuerpo en JSON canónico (RFC 8785), no del cuerpo tal como llegó.
 * - El secreto lo da Etherfuse una sola vez, al crear la suscripción, en base64 URL-safe. Cada suscripción tiene el suyo:
 *   ETHERFUSE_WEBHOOK_SECRET acepta varios separados por comas, y así se cambia uno sin perder avisos.
 * - Un aviso solo dice que algo cambió. El estado que se guarda es el que Etherfuse da al consultarle la orden
 *   (api/v1/webhooks/etherfuse), porque los avisos pueden llegar tarde o en desorden.
 *
 * Solo para el servidor. No tiene que ver con webhooks.ts, que son los que mandamos nosotros.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { HASH_RE, UUID_RE } from "./etherfuse";
import { ApiError } from "./http";

/** 32 bytes en base64 URL-safe. */
const SECRET_RE = /^[A-Za-z0-9_-]{43}=?$/;

export function webhookSecrets(env: Record<string, string | undefined>): string[] {
  const secrets = (env.ETHERFUSE_WEBHOOK_SECRET ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (secrets.length === 0) {
    throw new ApiError(503, "not_configured", "Los avisos de Etherfuse no están configurados en este servidor (falta ETHERFUSE_WEBHOOK_SECRET).");
  }
  if (!secrets.every((s) => SECRET_RE.test(s))) {
    throw new ApiError(503, "not_configured", "ETHERFUSE_WEBHOOK_SECRET no es el secreto de una suscripción de Etherfuse (32 bytes en base64 URL-safe).");
  }
  return secrets;
}

/** JSON canónico (RFC 8785): llaves en orden y sin espacios. JSON.stringify ya escribe textos y números como pide la norma. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const o = value as Record<string, unknown>;
  // sort() compara unidades UTF-16, que es el orden de la norma.
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

export function signatureIsValid(body: unknown, signature: string, secrets: string[]): boolean {
  let canonical: string;
  try {
    canonical = canonicalJson(body);
  } catch {
    return false; // tan anidado que no cabe en la pila: Etherfuse no manda eso
  }
  const got = Buffer.from(signature);
  return secrets.some((secret) => {
    const expected = Buffer.from(`sha256=${createHmac("sha256", Buffer.from(secret, "base64url")).update(canonical).digest("hex")}`);
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export type OrderEvent = { eventId: string; occurredAt: string; /** Id de la orden en Etherfuse. */ orderId: string; status: string; /** Trae el hash de la entrega. */ hasHash: boolean };

/** Lee un aviso ya verificado. null = es de otro tipo, que todavía no usamos. */
export function readOrderEvent(body: Record<string, unknown>): OrderEvent | null {
  if (body.event !== "orderUpdated") return null;
  const { eventId, occurredAt } = body;
  const { id, status, deliveryTransactionId: hash } = (body.order ?? {}) as Record<string, unknown>;
  const isId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
  if (!isId(eventId) || !isId(id) || typeof status !== "string" || typeof occurredAt !== "string" || Number.isNaN(Date.parse(occurredAt))) {
    throw new ApiError(400, "invalid_event", "El aviso está firmado por Etherfuse, pero no trae los datos que esperábamos (eventId, occurredAt, order.id y order.status).");
  }
  return { eventId, occurredAt, orderId: id, status: status.slice(0, 64), hasHash: typeof hash === "string" && HASH_RE.test(hash) };
}
