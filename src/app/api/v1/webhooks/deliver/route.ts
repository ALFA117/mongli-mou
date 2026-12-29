import { connection } from "next/server";
import { safeEqual } from "@/lib/server/apikeys";
import { database } from "@/lib/server/db";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { deliverDue } from "@/lib/server/order-events";
import { CLOCK_ACTOR, takeUnwatched } from "@/lib/server/order-store";
import { checkOrder } from "../../ramp/_check";
import { requireServerSecret } from "../../ramp/_shared";

/** Se pregunta por 10 órdenes a la vez y hasta por 30 en cada vuelta: Etherfuse limita cuántas consultas acepta. */
const ORDERS_AT_ONCE = 10;
const ORDERS_PER_RUN = 30;
/** Muy por debajo de los 300 s que dura una función en Vercel. */
const SEND_BUDGET_MS = 40_000;

/**
 * POST /api/v1/webhooks/deliver — el reloj de las órdenes. Lo llama un programa cada poco tiempo: en desarrollo,
 * scripts/db-local.mjs; publicado, uno que se configura al publicar (docs/PROVEEDORES.md).
 *
 *   1. Vuelve a consultar las órdenes abiertas que nadie está mirando y las que tienen un aviso de Etherfuse sin confirmar:
 *      así se sabe que una terminó o venció aunque el aviso se haya perdido.
 *   2. Manda a las apps los avisos que ya tocan, nuevos o reintentos.
 *
 * Authorization: Bearer CRON_SECRET, que es lo que manda Vercel. Dos llamadas a la vez no se estorban ni repiten envíos.
 */
export const POST = handle(async (request) => {
  await connection();
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) throw new ApiError(503, "not_configured", "Falta CRON_SECRET: sin él nadie puede pedir los reintentos.");
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    throw new ApiError(401, "invalid_clock_secret", "Esta ruta solo la llama el reloj de este servidor.", { "WWW-Authenticate": "Bearer" });
  }
  const db = database();
  if (!db) throw new ApiError(503, "not_configured", "Este servidor no tiene base de datos: no hay avisos guardados (falta DATABASE_URL).");
  requireServerSecret();

  let checked = 0;
  for (let taken = ORDERS_AT_ONCE; taken === ORDERS_AT_ONCE && checked < ORDERS_PER_RUN; checked += taken) {
    const orders = await takeUnwatched(db, ORDERS_AT_ONCE);
    taken = orders.length;
    const checks = await Promise.allSettled(orders.map((due) => checkOrder(db, CLOCK_ACTOR, due)));
    for (const c of checks) {
      // Si Etherfuse u Horizon no contestan es un ApiError: se vuelve a mirar en la próxima vuelta.
      if (c.status === "rejected" && !(c.reason instanceof ApiError)) console.error("[reloj] error inesperado", c.reason);
    }
  }
  return { ok: true, checked, ...(await deliverDue(db, SEND_BUDGET_MS)) };
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
