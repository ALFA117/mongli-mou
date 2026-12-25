/**
 * Órdenes de la rampa cuyo envío quedó ambiguo en ESTA instancia (503 settlement_pending): el pago pudo entrar a la
 * red sin que saliera el webhook ramp.order.completed. La primera respuesta que encuentre la liquidación lo envía
 * (igual que `unannounced` en payments.ts). Vive en memoria: otra instancia no lo sabe; hasta D3 (Supabase) el
 * integrador debe consultar GET /ramp/orders/{id} cuando recibe un 503.
 */

import { ApiError } from "./http";

/** Códigos de error con los que el pago pudo haber salido. */
export const AMBIGUOUS_SETTLEMENT_CODES: ReadonlySet<string> = new Set(["settlement_pending"]);

const MAX_ENTRIES = 1_000;
const unannounced = new Set<string>();

export function markRampUnannounced(orderId: string): void {
  unannounced.delete(orderId);
  unannounced.add(orderId);
  // Tope de memoria: se descartan las más viejas (orden de inserción).
  while (unannounced.size > MAX_ENTRIES) {
    const oldest = unannounced.values().next().value;
    if (oldest === undefined) break;
    unannounced.delete(oldest);
  }
}

/** true una sola vez si la orden quedó sin anunciar (y la quita). */
export function takeRampUnannounced(orderId: string): boolean {
  return unannounced.delete(orderId);
}

/**
 * ¿Va el webhook en esta respuesta? Sí en la primera liquidación (reused=false) y en la primera respuesta que
 * encuentre una liquidación cuyo envío quedó ambiguo aquí. Siempre consume la marca (una sola vez).
 */
export function shouldAnnounceRamp(orderId: string, reused: boolean): boolean {
  const pendingAnnounce = takeRampUnannounced(orderId);
  return !reused || pendingAnnounce;
}

/** Al fallar settleOrder: si el pago pudo salir y la orden tiene webhook, queda marcada para el reintento. */
export function noteRampSettleError(orderId: string, err: unknown, hasWebhook: boolean): void {
  if (hasWebhook && err instanceof ApiError && AMBIGUOUS_SETTLEMENT_CODES.has(err.code)) markRampUnannounced(orderId);
}

/** Solo para pruebas. */
export function resetRampUnannounced(): void {
  unannounced.clear();
}
