/**
 * Avisos ramp.order.* a la app del desarrollador: se guardan con la orden y se reintentan por días.
 *
 *   1. queueEvents(): el aviso se guarda en la MISMA transacción que mueve el estado de la orden (order-store.ts). Si el
 *      proceso se cae ahí, o quedaron los dos o ninguno.
 *   2. deliverDue(): manda los que ya tocan. Corre después de responder la petición que movió la orden (sendSoon) y cada
 *      vez que el reloj llama a POST /api/v1/webhooks/deliver: sin él, un reintento de minutos u horas no sale.
 *
 * - Todos los intentos de un aviso llevan el mismo webhook-id y el mismo cuerpo; cambia la hora y, con ella, la firma.
 * - Puede llegar repetido: si el receptor contestó 200 y no alcanzamos a anotarlo, se vuelve a mandar.
 * - Dos avisos de la misma orden salen en orden, pero uno que falla no detiene al siguiente.
 *
 * Solo para el servidor.
 */

import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { getServerSecret } from "./apikeys";
import { TEST_RAMP_APP_ID, tx, type Database, type Query, type Row } from "./db";
import { orderMemo, type OrderAsset, type OrderPayload } from "./orders";
import { explorerTx, type OrderStatus } from "./settlement";
import { checkWebhookUrl, SsrfError } from "./ssrf";
import { attemptWebhook, defaultDeps, deriveWebhookSecret, rampOrderEventData, type DeliveryDeps, type EventType } from "./webhooks";

const ACTOR = "envio_avisos";

/** Esperas del ejemplo de Standard Webhooks: 10 intentos en un poco más de 3 días. */
export const RETRY_SECONDS = [5, 5 * 60, 30 * 60, 2 * 3600, 5 * 3600, 10 * 3600, 14 * 3600, 20 * 3600, 24 * 3600];
const MAX_ATTEMPTS = RETRY_SECONDS.length + 1;
/** Un intento dura segundos: si lleva esto sin terminar, el proceso que lo hacía se cayó. */
const INTERRUPTED_AFTER_SECONDS = 60;
/** Alcanza para el primer intento, la espera de 5 s y el segundo. */
export const AFTER_RESPONSE_MS = 20_000;
/** Un receptor lento ocupa a uno, no a todos. */
const WORKERS = 4;

/* ------------------------------------------------------------------ */
/* Guardar                                                             */
/* ------------------------------------------------------------------ */

/** Estados de la base que avisan, y cómo se llama cada uno en la API. */
const EVENTS: Record<string, { type: EventType; status: OrderStatus } | undefined> = {
  deposit_received: { type: "ramp.order.funded", status: "sending" },
  completed: { type: "ramp.order.completed", status: "completed" },
  failed: { type: "ramp.order.failed", status: "failed" },
  expired: { type: "ramp.order.expired", status: "expired" },
  refunded: { type: "ramp.order.refunded", status: "refunded" },
};

/** Lo que se sabe de la entrega al leer la orden; lo que falte sale como null en el aviso. */
export type SettlementReading = { hash?: string; ledger?: number | null; createdAt?: string | null; from?: string | null; amount?: string; asset?: OrderAsset };
type NotifiedOrder = Pick<OrderPayload, "id" | "iat" | "amountMxn" | "amountOut" | "asset" | "dest" | "app">;
export type QueuedEvent = { id: string; type: EventType };

/** Guarda el aviso de que la orden llegó a `dbStatus`. Devuelve null si ese estado no avisa o ya se había avisado. */
export async function queueEvent(
  q: Query,
  rowId: string,
  order: NotifiedOrder,
  dbStatus: string,
  reading: { failureCode?: string; settlement: SettlementReading },
): Promise<QueuedEvent | null> {
  const event = EVENTS[dbStatus];
  if (!event) return null;
  const { settlement: s } = reading;
  const now = new Date().toISOString();
  const delivered = event.status === "completed" && s.hash ? { ...s, hash: s.hash } : null;
  const data = rampOrderEventData({
    id: order.id,
    status: event.status,
    amountMxn: order.amountMxn,
    amountOut: delivered?.amount ?? String(order.amountOut),
    asset: delivered?.asset ?? order.asset,
    address: order.dest,
    createdAt: new Date(order.iat * 1000).toISOString(),
    completedAt: delivered ? (delivered.createdAt ?? now) : undefined,
    memo: orderMemo(order.id),
    failureCode: event.status === "failed" ? reading.failureCode : undefined,
    settlement: delivered && {
      hash: delivered.hash,
      ledger: delivered.ledger ?? null,
      explorerUrl: explorerTx(delivered.hash),
      from: delivered.from ?? null,
      to: order.dest,
    },
    simulated: false,
  });
  const [saved] = await q(
    `insert into webhook_deliveries (app_id, mode, ramp_order_id, event_id, event_type, payload, max_attempts, created_at, next_attempt_at)
     values ($1, 'test', $2, $3, $4, $5, $6, clock_timestamp(), clock_timestamp())
     on conflict (ramp_order_id, event_type) do nothing
     returning event_id`,
    [TEST_RAMP_APP_ID, rowId, `evt_${randomBytes(12).toString("hex")}`, event.type, JSON.stringify({ type: event.type, timestamp: now, data: { ...data, app: order.app, livemode: false } }), MAX_ATTEMPTS],
  );
  return saved ? { id: String(saved.event_id), type: event.type } : null;
}

/* ------------------------------------------------------------------ */
/* Enviar                                                              */
/* ------------------------------------------------------------------ */

/** Manda lo pendiente después de responder la petición actual. */
export function sendSoon(db: Database): void {
  // tx() ya registra lo que falle; el reloj retoma lo que no salga aquí.
  after(() => deliverDue(db, AFTER_RESPONSE_MS).catch(() => {}));
}

/** Manda los avisos que ya tocan y espera los reintentos que caigan dentro de `budgetMs`. */
export async function deliverDue(db: Database, budgetMs: number, deps: DeliveryDeps = defaultDeps): Promise<{ delivered: number; failed: number }> {
  const total = { delivered: 0, failed: 0 };
  const secret = getServerSecret()?.value;
  if (!secret) return total;
  const deadline = deps.now() + budgetMs;
  /** Horas de los siguientes intentos que todavía caben. Cada una despierta a un trabajador. */
  const retries: number[] = [];
  await tx(db, ACTOR, closeInterrupted);
  // Si uno falla, los demás terminan lo suyo antes de avisar del error.
  const workers = await Promise.allSettled(Array.from({ length: WORKERS }, worker));
  const broken = workers.find((w) => w.status === "rejected");
  if (broken) throw broken.reason;
  return total;

  async function worker(): Promise<void> {
    while (deps.now() < deadline) {
      const job = await tx(db, ACTOR, claimNext);
      if (job) {
        await deliver(job);
        continue;
      }
      const next = retries.sort((a, b) => a - b).shift();
      if (next === undefined) return;
      await deps.sleep(Math.max(0, next - deps.now()));
    }
  }

  async function deliver(job: Job): Promise<void> {
    const { status, error, giveUp } = await send(job, secret as string, deps);
    const ok = error === null;
    const wait = ok || giveUp ? undefined : RETRY_SECONDS[job.attempts];
    await tx(db, ACTOR, (q) =>
      // Si tardó tanto que otro proceso ya retomó este intento, no hay nada que anotar.
      q(
        `update webhook_deliveries
         set status = $3, attempts = attempts + 1, last_response_code = $4, last_error = $5, next_attempt_at = clock_timestamp() + make_interval(secs => $6)
         where id = $1 and status = 'delivering' and attempts = $2`,
        [job.id, job.attempts, ok ? "succeeded" : wait === undefined ? "dead" : "pending", status, error?.slice(0, 1000) ?? null, wait ?? 0],
      ),
    );
    total[ok ? "delivered" : "failed"]++;
    if (wait === undefined && !ok) console.warn(`[webhooks] ${job.eventId} no se entregó tras ${job.attempts + 1} intentos`);
    // Un poco después de la hora que quedó en la base, para no llegar antes que ella.
    const retryAt = deps.now() + (wait ?? Infinity) * 1000 + 200;
    if (retryAt < deadline) retries.push(retryAt);
  }
}

type Job = { id: string; eventId: string; payload: { type: string; timestamp: string; data: unknown }; attempts: number; url: string; app: string };

async function send(job: Job, serverSecret: string, deps: DeliveryDeps): Promise<{ status: number | null; error: string | null; giveUp: boolean }> {
  try {
    // La base reordena las llaves del JSON: se arma en el orden documentado, igual en todos los intentos.
    const { type, timestamp, data } = job.payload;
    const { attempt, blocked } = await attemptWebhook(
      { target: checkWebhookUrl(job.url), secret: deriveWebhookSecret(serverSecret, job.app), id: job.eventId, body: JSON.stringify({ type, timestamp, data }) },
      job.attempts + 1,
      undefined,
      deps,
    );
    if (attempt.ok) return { status: attempt.status, error: null, giveUp: false };
    // La base solo guarda códigos HTTP válidos; uno como 999 queda en el texto del error.
    const status = attempt.status !== null && attempt.status >= 100 && attempt.status <= 599 ? attempt.status : null;
    // Un error del receptor (también 4xx) se arregla mientras reintentamos. Con 410 pide que ya no le mandemos.
    return { status, error: attempt.error ?? "No se pudo enviar.", giveUp: status === 410 || (blocked !== undefined && !blocked.startsWith("dns_")) };
  } catch (err) {
    if (err instanceof SsrfError) return { status: null, error: err.message, giveUp: true };
    throw err;
  }
}

/** Aparta el siguiente aviso que toca. Otro proceso no puede tomar el mismo. */
async function claimNext(q: Query): Promise<Job | null> {
  const [row] = await q(
    `update webhook_deliveries d set status = 'delivering'
     from ramp_orders o
     where o.id = d.ramp_order_id and d.id = (
       select n.id from webhook_deliveries n
       where n.status = 'pending' and n.next_attempt_at <= clock_timestamp() and n.ramp_order_id is not null
         -- El anterior de la misma orden sale primero, aunque solo sea su primer intento.
         and not exists (
           select 1 from webhook_deliveries p
           where p.ramp_order_id = n.ramp_order_id and p.created_at < n.created_at
             and (p.status = 'delivering' or (p.status = 'pending' and p.attempts = 0)))
       order by n.next_attempt_at
       limit 1
       for update skip locked)
     returning d.id::text, d.event_id, d.payload, d.attempts, o.webhook_url, o.client_app`,
  );
  if (!row) return null;
  return { id: String(row.id), eventId: String(row.event_id), payload: row.payload as Job["payload"], attempts: Number(row.attempts), url: String(row.webhook_url), app: String(row.client_app) };
}

/** Un intento que se cortó cuenta como fallido, y el siguiente toca ya. Pudo haber llegado: por eso el receptor deduplica. */
async function closeInterrupted(q: Query): Promise<void> {
  await q(
    `update webhook_deliveries
     set status = case when attempts + 1 >= max_attempts then 'dead' else 'pending' end, attempts = attempts + 1, last_response_code = null,
         last_error = 'El envío se interrumpió: no sabemos si llegó.', next_attempt_at = clock_timestamp()
     where status = 'delivering' and attempt_started_at < clock_timestamp() - make_interval(secs => $1)`,
    [INTERRUPTED_AFTER_SECONDS],
  );
}

/* ------------------------------------------------------------------ */
/* Consultar                                                           */
/* ------------------------------------------------------------------ */

const MAX_LISTED = 50;
const PUBLIC_STATUS: Record<string, "pending" | "delivered" | "failed"> = { pending: "pending", delivering: "pending", succeeded: "delivered", dead: "failed" };
const iso = (v: unknown) => (v === null ? null : new Date(v as string | Date).toISOString());

/** Los avisos más recientes de una app, con cada intento. */
export async function listDeliveries(db: Database, app: string, orderId: string | null) {
  const rows = await tx(db, app, (q) =>
    q(
      `select d.event_id, d.event_type, d.status, d.created_at, d.next_attempt_at, d.delivered_at, o.public_id, o.webhook_url,
              (select json_agg(json_build_object('attempt', a.attempt, 'sentAt', a.started_at, 'status', a.response_code, 'error', a.error) order by a.attempt)
               from webhook_attempts a where a.delivery_id = d.id) as attempts
       from webhook_deliveries d join ramp_orders o on o.id = d.ramp_order_id
       where o.client_app = $1 and ($2::text is null or o.public_id = $2)
       order by d.created_at desc
       limit ${MAX_LISTED}`,
      [app, orderId],
    ),
  );
  return rows.map((r) => ({
    id: String(r.event_id),
    type: String(r.event_type),
    order: String(r.public_id),
    url: String(r.webhook_url),
    status: PUBLIC_STATUS[String(r.status)],
    createdAt: iso(r.created_at),
    deliveredAt: iso(r.delivered_at),
    nextAttemptAt: iso(r.next_attempt_at),
    attempts: ((r.attempts ?? []) as Row[]).map((a) => ({ attempt: a.attempt, sentAt: iso(a.sentAt), status: a.status, ok: a.error === null, ...(a.error === null ? {} : { error: a.error }) })),
  }));
}
