/**
 * Decisión de POST /ramp/orders/{id}/simulate-deposit y el webhook de las órdenes cuyo envío quedó ambiguo.
 *
 * - Órdenes de la rampa cuyo envío quedó ambiguo en ESTA instancia (503 settlement_pending): el pago pudo entrar a la
 *   red sin que saliera el webhook ramp.order.completed. La primera respuesta que encuentre la liquidación lo envía
 *   (igual que `unannounced` en payments.ts). Vive en memoria: otra instancia no lo sabe; hasta D3 (Supabase) el
 *   integrador debe consultar GET /ramp/orders/{id} cuando recibe un 503.
 * - runSimulateDeposit: qué responde la ruta (ya liquidada / se une al envío en curso / vencida / primera vez / error),
 *   con sus dependencias inyectadas para poder probarla sin Next (un route.ts solo puede exportar los métodos HTTP y
 *   connection() falla fuera de una petición de Next).
 */

import { ApiError } from "./http";
import type { OrderPayload } from "./orders";
import { expiryIsFinal, mayHaveSent, orderExpired, quotaRefundable, type SettleResult, type Settlement, type SettlementPlan } from "./settlement";

/** Códigos de error con los que el pago pudo haber salido (además de cualquier error marcado con mayHaveSent). */
export const AMBIGUOUS_SETTLEMENT_CODES: ReadonlySet<string> = new Set(["settlement_pending"]);

/**
 * Errores de settleOrder que llegan antes de firmar (no salió nada) y no los causa el cliente: no gastan el cupo por IP.
 * order_expired: la orden venció en la cola o la red respondió tx_too_late (tampoco entró nada).
 * El resto de las fallas del servidor sin envío las decide quotaRefundable (settlement.ts).
 */
export const NOTHING_SENT_CODES: ReadonlySet<string> = new Set(["global_limit_unavailable", "settlement_limited", "order_expired"]);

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

/** ¿La orden quedó sin anunciar tras un envío ambiguo? (sin consumir la marca). */
export function hasRampUnannounced(orderId: string): boolean {
  return unannounced.has(orderId);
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

/**
 * Al fallar settleOrder: si el pago pudo salir y la orden tiene webhook, queda marcada para el reintento. No basta con
 * settlement_pending: un 503 que sí entró y luego terminó en horizon_unavailable, horizon_lagging o
 * settlement_lookup_incomplete también deja un pago que el reintento encuentra con reused: true.
 */
export function noteRampSettleError(orderId: string, err: unknown, hasWebhook: boolean): void {
  if (!hasWebhook) return;
  if (mayHaveSent(err) || (err instanceof ApiError && AMBIGUOUS_SETTLEMENT_CODES.has(err.code))) markRampUnannounced(orderId);
}

/** Solo para pruebas. */
export function resetRampUnannounced(): void {
  unannounced.clear();
}

/* ------------------------------------------------------------------ */
/* Decisión de simulate-deposit                                        */
/* ------------------------------------------------------------------ */

export type SimulateDepositDeps = {
  now: () => number;
  /**
   * ¿Ya está liquidada? `allowCachedMiss: false` pide una búsqueda nueva (con la orden vencida, un «no está» viejo de
   * la caché no basta para responder 410). La ruta pasa la búsqueda con caché y el límite por IP de consultas.
   */
  findSettlement: (order: OrderPayload, opts: { allowCachedMiss: boolean }) => Promise<Settlement | null>;
  /** Instante (ms) del último ledger que Horizon ya ingirió (historyClosedAt). */
  historyClosedAt: () => Promise<number>;
  isSettling: (orderId: string) => boolean;
  /** Envío ambiguo de esta orden en esta instancia que Horizon todavía no confirma ni descarta. */
  hasPendingSend: (orderId: string) => boolean;
  settleOrder: (order: OrderPayload) => Promise<SettleResult>;
  /** Toma el cupo por IP (lanza 429 si no hay) y devuelve cómo devolverlo. */
  takeLimit: () => () => void;
  /** Olvida el envío ambiguo de la orden en esta instancia (settlement.ts: clearPendingSend). */
  clearPendingSend?: (orderId: string) => void;
};

export type SimulateDepositOutcome = {
  settlement: Settlement;
  plan: SettlementPlan | null;
  reused: boolean;
  /** ¿Va el webhook ramp.order.completed en esta respuesta? */
  announce: boolean;
  /** Instante del SPEI simulado; null si la respuesta reutiliza una liquidación. */
  speiAt: string | null;
};

const settlementPending = () =>
  new ApiError(
    503,
    "settlement_pending",
    "El envío anterior de esta orden todavía no se confirma en Horizon de testnet. Consulta el estado en un minuto: no se pagará dos veces.",
    { "Retry-After": "30" },
  );

/**
 * Qué hace simulate-deposit con una orden cuyo token ya se verificó.
 * - Ya liquidada (otro clic, otra pestaña, otra instancia): devuelve ese pago sin gastar límites.
 * - Un envío de esta orden en curso: se une a él (aunque la orden haya vencido mientras tanto).
 * - Vencida: 410 order_expired. Pero si aquí hubo un envío ambiguo (marca de webhook o pendiente de settleOnce), ese
 *   pago pudo entrar en un ledger cerrado antes de `exp` que Horizon todavía no muestra: hasta que Horizon ingiera
 *   más allá de `exp` se responde 503 settlement_pending con Retry-After (no un 410 terminal que haría que el
 *   integrador deje de reintentar y que el webhook marcado nunca salga).
 * - Primera vez: toma el cupo por IP y liquida. Si nada salió y la falla es del servidor o pasajera (tope global, no se
 *   pudo contar, tesorería baja, Horizon caído o atrasado, la orden venció en la cola, tx_too_late), devuelve el cupo.
 *   Las fallas que causa el cliente (destino inexistente o fusionado, destino inválido, rechazo definitivo de la red)
 *   sí lo gastan: se repetirían igual en cada reintento.
 */
export async function runSimulateDeposit(order: OrderPayload, expired: boolean, deps: SimulateDepositDeps): Promise<SimulateDepositOutcome> {
  const id = order.id;
  const sentHere = expired && (hasRampUnannounced(id) || deps.hasPendingSend(id));
  // Primero hasta dónde llegó Horizon y DESPUÉS la búsqueda: así «no está» es definitivo.
  const closed = sentHere ? await deps.historyClosedAt().catch(() => null) : null;

  const already = await deps.findSettlement(order, { allowCachedMiss: !expired });
  if (already) return { settlement: already, plan: null, reused: true, announce: shouldAnnounceRamp(id, true), speiAt: null };

  if (deps.isSettling(id)) {
    const joined = await deps.settleOrder(order);
    return { settlement: joined.settlement, plan: joined.plan, reused: true, announce: shouldAnnounceRamp(id, true), speiAt: null };
  }

  if (expired) {
    if (sentHere && !expiryIsFinal(order, closed)) throw settlementPending();
    // Horizon ya pasó `exp` y no hay pago: el envío ambiguo no entró. Se olvida (marca de webhook y pendiente de
    // settleOnce): si no, el Map de pendientes crecería y cada reintento volvería a leer la historia.
    takeRampUnannounced(id);
    deps.clearPendingSend?.(id);
    throw orderExpired();
  }

  const release = deps.takeLimit();
  const speiAt = new Date(deps.now()).toISOString();
  let result: SettleResult;
  try {
    result = await deps.settleOrder(order);
  } catch (err) {
    // No salió nada y la falla no es del cliente: el cupo por IP se devuelve.
    if ((err instanceof ApiError && NOTHING_SENT_CODES.has(err.code) && !mayHaveSent(err)) || quotaRefundable(err)) release();
    // Envío ambiguo: el pago pudo entrar. El reintento que lo encuentre manda el webhook (si no, se perdería).
    noteRampSettleError(id, err, Boolean(order.webhookUrl && order.app));
    throw err;
  }
  return { settlement: result.settlement, plan: result.plan, reused: result.reused, announce: shouldAnnounceRamp(id, result.reused), speiAt };
}
