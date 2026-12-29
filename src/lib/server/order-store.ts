/**
 * Órdenes de la rampa guardadas en la base (ramp_orders) y su Idempotency-Key (idempotency_keys).
 *
 * Una llave crea UNA orden. El orden de los pasos importa si el proceso se cae a la mitad:
 *   1. claimKey(): aparta la llave. Otra petición con la misma llave recibe 409 mientras tanto.
 *   2. draft.save(): guarda la orden con el id que tendrá en Etherfuse, ANTES de crearla allá.
 *   3. (se crea en Etherfuse; repetirlo con el mismo id no la duplica)
 *   4. draft.confirm(): la orden espera su depósito y la llave queda terminada.
 * Si algo falla entre 2 y 4, el reintento encuentra la orden guardada y sigue con esa en lugar de crear otra.
 * Si no se creó nada (monto ocupado, wallet sin registrar…), la llave queda libre: sirve también con el cuerpo corregido.
 *
 * El apartado vence a los LOCK_SECONDS por si quien lo tenía se cayó. Quien lo pierde ya no puede guardar ni descartar:
 * cada escritura exige que el apartado siga siendo suyo.
 *
 * El token ord_… no se guarda: se vuelve a firmar con los datos de la orden.
 */

import { createHash } from "node:crypto";
import { database, TEST_RAMP_APP_ID, tx, type Database, type Query, type Row } from "./db";
import type { OrderEvent } from "./etherfuse-webhook";
import { ApiError } from "./http";
import { idempotencyInProgress } from "./idempotency";
import { queueEvent, sendSoon, type QueuedEvent, type SettlementReading } from "./order-events";
import { ORDER_TOKEN_VERSION, ORDER_TTL_MS, PROVIDER_ORDER_TOKEN_VERSION, type CreateOrderInput, type OrderPayload } from "./orders";
import type { OrderStatus } from "./settlement";

/** Más que lo que tarda la creación más lenta (varios intentos de 10 s con Etherfuse). */
const LOCK_SECONDS = 120;
const REQUEST_PATH = "/api/v1/ramp/orders";

/** Los datos de la orden sin los simulados, que se derivan de su id. */
export type StoredOrder = Omit<OrderPayload, "clabe" | "ref">;
/** Lo que vio el cliente en `quote`. */
export type StoredQuote = { fx: { usdMxn: number }; dex?: { xlmPerUsdc: number | null }; fees: { totalMxn: number }; amountOut: number };
export type SavedOrder = { order: StoredOrder; quote: StoredQuote };

export type Draft = {
  save(order: StoredOrder, quote: StoredQuote): Promise<void>;
  confirm(providerStatus?: string): Promise<void>;
  /** La orden guardada no llegó a existir en el proveedor: queda como fallida y la llave puede crear otra. */
  discard(code: string): Promise<void>;
};

/** Sin base: no se guarda nada. */
export const NO_DRAFT: Draft = { save: async () => {}, confirm: async () => {}, discard: async () => {} };

export type OrderRequest = {
  key: string;
  input: CreateOrderInput;
  /** App de la sk_test_ que mandó la petición; null si llegó sin llave. Cada una tiene sus propias Idempotency-Key. */
  app: string | null;
  /** A nombre de quién queda la orden: esa app o, desde nuestra página, el código de la conexión. */
  clientApp: string | null;
  /** false = ya no hay cupo: solo se atiende una llave que ya tenga orden. */
  allowNew: boolean;
};

type Steps<T> = {
  fresh: (draft: Draft) => Promise<T>;
  /** Sigue con una orden guardada que no se confirmó. null = no existe en el proveedor y ya se descartó: hay que crear otra. */
  resume: (saved: SavedOrder, draft: Draft) => Promise<T | null>;
  replay: (saved: SavedOrder) => Promise<T>;
};

/** Crea la orden de esta llave, o devuelve la que ya creó. null = haría falta crear una nueva y no hay cupo. */
export async function createOnce<T>(db: Database, request: OrderRequest, steps: Steps<T>): Promise<{ value: T; replayed: boolean } | null> {
  const actor = request.app ?? "sin_llave";
  const claim = await tx(db, actor, (q) => claimKey(q, request));
  if (!claim) return null;
  if (claim.done) return { value: await steps.replay(claim.saved), replayed: true };

  const draft = openDraft(db, actor, request.clientApp, claim);
  try {
    const resumed = claim.saved ? await steps.resume(claim.saved, draft) : null;
    return { value: resumed ?? (await steps.fresh(draft)), replayed: false };
  } catch (err) {
    await draft.release();
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* La llave                                                            */
/* ------------------------------------------------------------------ */

type Claim = { done: true; saved: SavedOrder } | { done: false; keyId: string; lockedAt: string; orderId: string | null; saved: SavedOrder | null };

const sha256 = (text: string) => createHash("sha256").update(text).digest();

/** Cada app tiene sus propias llaves; las peticiones sin sk_test_ comparten un mismo espacio. */
const storedKey = ({ app, key }: OrderRequest) => `ramp:${sha256(`${app ?? ""}\n${key}`).toString("base64url")}`;

/** Huella de lo que se pidió, ya normalizado: "200" y 200 son el mismo monto. */
const requestHash = ({ input }: OrderRequest) =>
  sha256(JSON.stringify([input.amountMxn, input.asset, input.destination, input.provider ?? null, input.webhookUrl ?? null]));

async function claimKey(q: Query, request: OrderRequest): Promise<Claim | null> {
  const key = storedKey(request);
  const hash = requestHash(request);
  if (request.allowNew) {
    const [created] = await q(
      `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash, locked_at)
       values ($1, 'test', $2, 'POST', $3, $4, clock_timestamp())
       on conflict (app_id, mode, key) do nothing
       returning id::text, locked_at::text`,
      [TEST_RAMP_APP_ID, key, REQUEST_PATH, hash],
    );
    if (created) return { done: false, keyId: String(created.id), lockedAt: String(created.locked_at), orderId: null, saved: null };
  }

  const [row] = await q(
    `select k.id::text as key_id, k.request_hash = $3 as same_body, k.response_code is not null as done,
            coalesce(k.locked_at > clock_timestamp() - make_interval(secs => $4), false) as busy, ${ORDER_COLUMNS}
     from idempotency_keys k left join ramp_orders o on o.id = k.ramp_order_id
     where k.app_id = $1 and k.mode = 'test' and k.key = $2
     for update of k`,
    [TEST_RAMP_APP_ID, key, hash, LOCK_SECONDS],
  );
  if (!row) return null;
  const saved = row.order_id ? toSavedOrder(row) : null;
  if (!row.same_body && (saved || row.busy)) {
    throw new ApiError(
      422,
      "idempotency_mismatch",
      "Ya se usó esta Idempotency-Key con otro cuerpo (monto, activo, destino, proveedor o webhook distintos). Para una orden nueva usa una llave nueva, por ejemplo un UUID.",
    );
  }
  if (row.done && saved) return { done: true, saved };
  if (row.busy) throw idempotencyInProgress();
  if (!request.allowNew && !saved) return null;
  const [lock] = await q(
    "update idempotency_keys set locked_at = clock_timestamp(), last_run_at = now(), request_hash = $2 where id = $1 returning locked_at::text",
    [row.key_id, hash],
  );
  return { done: false, keyId: String(row.key_id), lockedAt: String(lock.locked_at), orderId: saved ? String(row.order_id) : null, saved };
}

/* ------------------------------------------------------------------ */
/* La orden                                                            */
/* ------------------------------------------------------------------ */

/** Órdenes de Etherfuse que pueden esperar su depósito a la vez: por app o visitante de la página, y entre todos. */
export const PENDING_ORDERS_PER_APP = 3;
export const PENDING_ORDERS_TOTAL = 20;

/**
 * Lanza 429 si no hay lugar para otra orden sin depósito. Etherfuse acepta una sola por monto y todas usan nuestra CLABE:
 * sin tope, alguien podría ocuparlos todos. Una que venció ya no cuenta, aunque nadie haya vuelto a leer su estado.
 */
async function requirePendingSlot(q: Query, clientApp: string | null): Promise<void> {
  // De una en una hasta que termine la transacción: dos peticiones a la vez no pueden ver el mismo lugar libre.
  await q("select pg_advisory_xact_lock(hashtextextended('mongli_ramp_pending', 0))");
  const [row] = await q(
    `select count(*)::int as total, count(*) filter (where client_app = $1)::int as own,
            extract(epoch from min(quote_expires_at) - clock_timestamp())::float8 as next_total,
            extract(epoch from min(quote_expires_at) filter (where client_app = $1) - clock_timestamp())::float8 as next_own
     from ramp_orders
     where provider = 'etherfuse_sandbox' and status in ('quote_created', 'awaiting_deposit') and quote_expires_at > clock_timestamp()`,
    [clientApp],
  );
  const own = Number(row.own) >= PENDING_ORDERS_PER_APP;
  if (!own && Number(row.total) < PENDING_ORDERS_TOTAL) return;
  const seconds = Math.max(1, Math.ceil(Number(own ? row.next_own : row.next_total)));
  const minutes = Math.ceil(seconds / 60);
  throw new ApiError(
    429,
    "pending_orders_limit",
    own
      ? `Con tu llave o desde tu conexión ya hay ${PENDING_ORDERS_PER_APP} órdenes esperando su depósito. Simula el depósito de una, cancélala o espera ${minutes} min a que venza la más antigua.`
      : `Hay ${PENDING_ORDERS_TOTAL} órdenes de prueba esperando su depósito, el máximo entre todos los que usan este sandbox. Intenta de nuevo en ${minutes} min.`,
    { "Retry-After": String(seconds) },
    own
      ? `There are already ${PENDING_ORDERS_PER_APP} orders waiting for their deposit with your key or from your connection. Simulate the deposit of one, cancel it or wait ${minutes} min until the oldest one expires.`
      : `There are ${PENDING_ORDERS_TOTAL} test orders waiting for their deposit, the maximum across everyone using this sandbox. Try again in ${minutes} min.`,
  );
}

function openDraft(db: Database, actor: string, clientApp: string | null, claim: Claim & { done: false }): Draft & { release: () => Promise<void> } {
  const { keyId, lockedAt } = claim;
  let { orderId } = claim;
  return {
    async save(order, quote) {
      orderId = await tx(db, actor, async (q) => {
        if (order.etherfuseOrderId) await requirePendingSlot(q, clientApp);
        const [row] = await q(
          `insert into ramp_orders (app_id, mode, direction, fiat_amount_minor, crypto_asset, crypto_amount_minor, fee_mxn_minor, fx_usd_mxn,
                                    destination_address, provider, provider_ref, quote_expires_at, public_id, client_app, webhook_url, quote)
           values ($1, 'test', 'on', $2, $3, $4, $5, $6, $7, $8, $9, to_timestamp($10), $11, $12, $13, $14)
           returning id::text`,
          [
            TEST_RAMP_APP_ID,
            Math.round(order.amountMxn * 100),
            order.asset,
            Math.round(order.amountOut * 1e7),
            Math.round(order.feesMxn * 100),
            order.usdMxn,
            order.dest,
            // En la base, «sandbox» es nuestra propia cuenta de testnet (self_test).
            order.etherfuseOrderId ? "etherfuse_sandbox" : "sandbox",
            order.etherfuseOrderId ?? null,
            order.exp,
            order.id,
            clientApp,
            order.webhookUrl ?? null,
            JSON.stringify(quote),
          ],
        );
        const held = await q(
          `update idempotency_keys set ramp_order_id = $1, recovery_point = 'order_saved'
           where id = $2 and locked_at = $3::timestamptz and response_code is null returning id`,
          [row.id, keyId, lockedAt],
        );
        if (held.length === 0) throw idempotencyInProgress();
        return String(row.id);
      });
    },

    async confirm(providerStatus) {
      await tx(db, actor, async (q) => {
        await q("update ramp_orders set status = 'awaiting_deposit', provider_status = $2 where id = $1 and status = 'quote_created'", [orderId, providerStatus ?? null]);
        await q(
          `update idempotency_keys set response_code = 201, recovery_point = 'finished', locked_at = null
           where id = $1 and ramp_order_id = $2 and response_code is null`,
          [keyId, orderId],
        );
        // Si otra petición retomó esta misma orden y la confirmó antes, también está bien.
        const [key] = await q("select 1 from idempotency_keys where id = $1 and ramp_order_id = $2 and response_code = 201", [keyId, orderId]);
        if (!key) throw idempotencyInProgress();
      });
    },

    async discard(code) {
      await tx(db, actor, async (q) => {
        const held = await q(
          `update idempotency_keys set ramp_order_id = null, recovery_point = 'started'
           where id = $1 and ramp_order_id = $2 and locked_at = $3::timestamptz and response_code is null returning id`,
          [keyId, orderId, lockedAt],
        );
        if (held.length === 0) throw idempotencyInProgress();
        await q("update ramp_orders set status = 'failed', failure_code = $2 where id = $1 and status = 'quote_created'", [orderId, failureCode(code)]);
      });
      orderId = null;
    },

    /** Suelta el apartado para que se pueda reintentar ya. Si la base no responde, vence solo. */
    async release() {
      await tx(db, actor, (q) =>
        q("update idempotency_keys set locked_at = null where id = $1 and locked_at = $2::timestamptz and response_code is null", [keyId, lockedAt]),
      ).catch(() => {});
    },
  };
}

const ORDER_COLUMNS = `o.id::text as order_id, o.public_id, o.fiat_amount_minor::text, o.crypto_asset, o.destination_address, o.provider_ref,
  o.webhook_url, o.client_app, o.quote, extract(epoch from o.quote_expires_at)::bigint::text as exp`;

function toSavedOrder(row: Row): SavedOrder {
  const quote = row.quote as StoredQuote;
  const exp = Number(row.exp);
  return {
    quote,
    order: {
      v: row.provider_ref ? PROVIDER_ORDER_TOKEN_VERSION : ORDER_TOKEN_VERSION,
      id: String(row.public_id),
      iat: exp - ORDER_TTL_MS / 1000,
      exp,
      amountMxn: Number(row.fiat_amount_minor) / 100,
      asset: row.crypto_asset as OrderPayload["asset"],
      amountOut: quote.amountOut,
      xlmPerUsdc: quote.dex?.xlmPerUsdc ?? null,
      usdMxn: quote.fx.usdMxn,
      feesMxn: quote.fees.totalMxn,
      dest: String(row.destination_address),
      ...(row.webhook_url ? { webhookUrl: String(row.webhook_url), app: String(row.client_app) } : {}),
      ...(row.provider_ref ? { etherfuseOrderId: String(row.provider_ref) } : {}),
    },
  };
}

/** «fulfillmentFailed» → «fulfillment_failed»: la base solo acepta minúsculas y guion bajo. */
const failureCode = (code: string) =>
  code
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z]+/g, "_")
    .slice(0, 60) || "unknown";

/* ------------------------------------------------------------------ */
/* Estado                                                              */
/* ------------------------------------------------------------------ */

/**
 * Siguiente paso hacia cada estado. La base solo admite pasos contiguos (status_transitions) y Etherfuse se los salta:
 * de «created» puede aparecer ya «completed». Lo que no está aquí no se mueve: una lectura atrasada nunca regresa la orden.
 */
const DEPOSITED = { quote_created: "awaiting_deposit", awaiting_deposit: "deposit_received", expired: "deposit_received" };
const SENDING = { ...DEPOSITED, deposit_received: "converting", converting: "sending" };
const NEXT: Record<OrderStatus, Record<string, string>> = {
  awaiting_deposit: { quote_created: "awaiting_deposit" },
  expired: { quote_created: "expired", awaiting_deposit: "expired" },
  sending: SENDING,
  completed: { ...SENDING, sending: "completed" },
  // De «expired» solo se llega por deposit_received: si Etherfuse la dio por fallida, el depósito sí había entrado.
  failed: { quote_created: "failed", awaiting_deposit: "failed", expired: "deposit_received", deposit_received: "failed", converting: "failed", sending: "failed" },
  refunded: { ...DEPOSITED, deposit_received: "refund_pending", converting: "refund_pending", sending: "failed", failed: "refund_pending", refund_pending: "refunded" },
};

/** Quién movió la orden, en su historial. Si fue alguien que la consultó, dice «lectura». */
export const CLOCK_ACTOR = "reloj";
export const EVENT_ACTOR = "aviso_etherfuse";

export type StatusReading = { id: string; status: OrderStatus; providerStatus?: string; failureCode?: string; settlement: SettlementReading };

/** Estados finales: después de ellos, una lectura «en curso» es una que se atrasó. */
const ENDED = ["completed", "expired", "failed", "refunded"];

/**
 * Lleva la orden al estado leído y guarda los avisos que eso produce, si la orden tiene webhookUrl. Devuelve esos avisos,
 * o null si la orden no está en esta base (se creó sin ella).
 */
async function applyStatus(q: Query, reading: StatusReading): Promise<QueuedEvent[] | null> {
  const { id, status, providerStatus = null, failureCode: code } = reading;
  const { hash = null } = reading.settlement;
  const [row] = await q(`select o.status, o.provider_status, now() > o.quote_expires_at as overdue, ${ORDER_COLUMNS} from ramp_orders o where o.public_id = $1 for update`, [id]);
  if (!row) return null;
  // Etherfuse puede dar por completada una orden antes de dar su hash; aquí se completa cuando lo hay.
  const reached = status === "completed" && !hash ? "sending" : status;
  // «sending» de una orden que paga nuestra cuenta es solo un intento: si no sale, la orden vuelve a esperar su depósito.
  // No se anota hasta que el pago está en la red.
  const target = reached === "sending" && !row.provider_ref ? {} : NEXT[reached];
  const events: QueuedEvent[] = [];
  const next = (from: string) => {
    // Una vencida que Etherfuse canceló nunca recibió su depósito: se queda como vencida.
    if (from === "expired" && providerStatus === "canceled") return undefined;
    // La base no deja confirmar una cotización que ya venció. Si nadie la confirmó a tiempo, su camino es por «expired».
    return target[from] === "awaiting_deposit" && row.overdue ? "expired" : target[from];
  };
  let from = String(row.status);
  const late = ENDED.includes(from) && !ENDED.includes(status);
  if (!next(from) && !late && row.provider_status !== providerStatus) {
    await q("update ramp_orders set provider_status = $2 where id = $1", [row.order_id, providerStatus]);
  }
  for (let to = next(from); to; from = to, to = next(from)) {
    const stops = !next(to);
    await q("update ramp_orders set status = $2, provider_status = $3, stellar_tx_hash = $4, failure_code = coalesce($5, failure_code) where id = $1", [
      row.order_id,
      to,
      providerStatus,
      to === "completed" ? hash : null,
      to === "failed" ? failureCode(code ?? "unknown") : null,
    ]);
    // Un estado por el que solo se pasa no se avisa (una vencida que en realidad se completó), salvo que entró el depósito.
    if (!row.webhook_url || (!stops && to !== "deposit_received")) continue;
    const event = await queueEvent(q, String(row.order_id), toSavedOrder(row).order, to, reading);
    if (event) events.push(event);
  }
  return events;
}

/**
 * Anota en la base el estado que se acaba de leer de Etherfuse o de Horizon, y devuelve la misma lectura.
 * Nunca lanza: la fuente del estado es la red, y una base caída no debe impedir consultar una orden.
 */
export async function recordStatus<T extends StatusReading>(reading: T): Promise<T> {
  await recordEvents(reading);
  return reading;
}

/**
 * Lo mismo, pero devuelve los avisos que quedaron guardados y que se mandan después de responder.
 * "not_stored": la orden no está en ninguna base. "failed": la base no respondió; el reloj vuelve a leer la orden y los
 * guarda entonces.
 */
export async function recordEvents(reading: StatusReading): Promise<QueuedEvent[] | "not_stored" | "failed"> {
  const db = database();
  if (!db) return "not_stored";
  // tx() ya registra lo que falle.
  const events = await tx(db, "lectura", (q) => applyStatus(q, reading)).catch(() => "failed" as const);
  if (events === "failed") return events;
  if (events?.length) sendSoon(db);
  return events ?? "not_stored";
}

/* ------------------------------------------------------------------ */
/* Órdenes que nadie consulta                                          */
/* ------------------------------------------------------------------ */

/** Después de un día sin terminar, ya no se vuelve a mirar sola. */
const CHECK_UNTIL_HOURS = 24;

/** Una orden por la que hay que preguntar. `askedAt`: la hora de la base antes de preguntar. */
export type DueOrder = SavedOrder & { askedAt: string };

const toDueOrder = (row: Row): DueOrder => ({ ...toSavedOrder(row), askedAt: String(row.asked_at) });

/**
 * Hasta `limit` órdenes por las que hay que preguntar porque nadie lo está haciendo. En este orden:
 *   0. Las que tienen un aviso de Etherfuse sin confirmar. Ya se le respondió 200, así que no lo vuelve a mandar.
 *   1. Las que se están entregando.
 *   2. Las que vencieron sin depósito. Cada 5 minutos, las que lo esperan en Etherfuse. Cada 10, las que pueden tardar:
 *      una sin reclamar, una que Etherfuse dio por fallida (puede devolver el depósito) y una que aquí ya venció, pero
 *      allá sigue abierta (un depósito tardío la revive).
 *
 * De las que paga nuestra cuenta, solo las que avisan a una app: las demás no cambian sin que alguien las consulte.
 * Todas llevan al menos un minuto sin novedad y quedan apartadas otro: dos relojes a la vez no preguntan por la misma.
 */
export async function takeUnwatched(db: Database, limit: number): Promise<DueOrder[]> {
  const rows = await tx(db, CLOCK_ACTOR, (q) =>
    q(
      // Con «id in (select … limit …)» Postgres puede repetir la subconsulta por fila y pasarse del límite.
      `with due as materialized (
         select o.id from ramp_orders o
         join (
           select id, min(turn) as turn from (
             select ramp_order_id as id, 0 as turn from etherfuse_events
             where confirmed_at is null and received_at > now() - make_interval(hours => $1)
             union all
             select id, case when status in ('deposit_received', 'converting', 'sending') and provider_status is distinct from 'claimable' then 1 else 2 end
             from ramp_orders
             where (provider = 'etherfuse_sandbox' or webhook_url is not null) and quote_expires_at > now() - make_interval(hours => $1)
               and ((status in ('deposit_received', 'converting', 'sending') and provider_status is distinct from 'claimable')
                    or (status = 'awaiting_deposit' and quote_expires_at < now())
                    or (status = 'awaiting_deposit' and provider = 'etherfuse_sandbox' and updated_at < now() - interval '5 minutes')
                    or ((status, provider_status) in (('sending', 'claimable'), ('failed', 'failed'), ('expired', 'created')) and updated_at < now() - interval '10 minutes'))
           ) every_reason group by id
         ) reason on reason.id = o.id
         where o.updated_at < now() - interval '1 minute'
         order by reason.turn, o.updated_at
         limit $2
         for update of o skip locked)
       update ramp_orders o set updated_at = now() from due where o.id = due.id
       returning ${ORDER_COLUMNS}, now()::text as asked_at`,
      [CHECK_UNTIL_HOURS, limit],
    ),
  );
  return rows.map(toDueOrder);
}

/** Qué tan avanzada va una orden en Etherfuse. Lo que no está aquí va a la mitad: con depósito y sin terminar. */
const STAGES: Record<string, number | undefined> = { created: 0, completed: 2, failed: 2, canceled: 2, refunded: 3 };
const stage = (providerStatus: string) => STAGES[providerStatus] ?? 1;

/**
 * Anota lo que se leyó de una orden y da por confirmados sus avisos de Etherfuse recibidos antes de preguntar: las dos
 * cosas o ninguna. Si la lectura va atrás de lo que decía un aviso, ese queda sin confirmar y el reloj vuelve a preguntar.
 * Una completada sin su hash todavía va atrás: aquí la orden no se completa hasta tenerlo.
 * Devuelve los avisos para la app que quedaron guardados; los manda quien llama.
 */
export async function recordChecked(db: Database, actor: string, reading: StatusReading, askedAt: string): Promise<QueuedEvent[]> {
  return tx(db, actor, async (q) => {
    const queued = await applyStatus(q, reading);
    const { providerStatus } = reading;
    if (providerStatus) {
      const reached = providerStatus === "completed" && !reading.settlement.hash ? stage("funded") : stage(providerStatus);
      const pending = await q(
        `select e.event_id::text, e.reported_status from etherfuse_events e join ramp_orders o on o.id = e.ramp_order_id
         where o.public_id = $1 and e.confirmed_at is null and e.received_at <= $2::timestamptz`,
        [reading.id, askedAt],
      );
      for (const event of pending.filter((e) => stage(String(e.reported_status)) <= reached)) {
        await q("update etherfuse_events set confirmed_at = now(), confirmed_status = $2 where event_id = $1 and confirmed_at is null", [event.event_id, providerStatus]);
      }
    }
    return queued ?? [];
  });
}

/* ------------------------------------------------------------------ */
/* Avisos de Etherfuse                                                 */
/* ------------------------------------------------------------------ */

/**
 * Guarda un aviso ya verificado, o cuenta una entrega más si ya estaba. `confirmed`: ya se aplicó, no hay nada que hacer.
 * null = esa orden no está en esta base. No puede ser una nuestra que falte: se guarda antes de crearla en Etherfuse.
 */
export async function receiveEvent(db: Database, event: OrderEvent): Promise<(DueOrder & { confirmed: boolean }) | null> {
  return tx(db, EVENT_ACTOR, async (q) => {
    const [order] = await q(`select ${ORDER_COLUMNS} from ramp_orders o where o.provider = 'etherfuse_sandbox' and o.provider_ref = $1`, [event.orderId]);
    if (!order) return null;
    const [saved] = await q(
      `insert into etherfuse_events (event_id, app_id, mode, ramp_order_id, reported_status, occurred_at) values ($1, $2, 'test', $3, $4, $5)
       on conflict (event_id) do update set deliveries = etherfuse_events.deliveries + 1
       returning confirmed_at is not null as confirmed, clock_timestamp()::text as asked_at`,
      [event.eventId, TEST_RAMP_APP_ID, order.order_id, event.status, event.occurredAt],
    );
    return { ...toDueOrder({ ...order, asked_at: saved.asked_at }), confirmed: saved.confirmed === true };
  });
}
