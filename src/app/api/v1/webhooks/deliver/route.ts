import { connection } from "next/server";
import { safeEqual } from "@/lib/server/apikeys";
import { database } from "@/lib/server/db";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { deliverDue } from "@/lib/server/order-events";
import { recordChecked, takeUnwatched } from "@/lib/server/order-store";
import { isEtherfuseOrder, readEtherfuseOrder } from "../../ramp/_etherfuse";
import { readSelfTestOrder, requireServerSecret, withPaymentData } from "../../ramp/_shared";

const ORDERS_PER_RUN = 10;
/** Muy por debajo de los 300 s que dura una función en Vercel. */
const SEND_BUDGET_MS = 40_000;

/**
 * POST /api/v1/webhooks/deliver — el reloj de los avisos a las apps. Lo llama un programa cada poco tiempo: en desarrollo,
 * scripts/db-local.mjs; publicado, un Schedule de Vercel (docs/PROVEEDORES.md).
 *
 *   1. Vuelve a leer las órdenes con webhookUrl que nadie está consultando: así se sabe que una terminó o venció aunque se
 *      haya perdido el aviso de Etherfuse.
 *   2. Manda los avisos que ya tocan, nuevos o reintentos.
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
  const secret = requireServerSecret();

  const orders = await takeUnwatched(db, ORDERS_PER_RUN);
  const checks = await Promise.allSettled(
    orders.map(async (saved) => {
      const order = withPaymentData(secret, saved.order);
      await recordChecked(db, await (isEtherfuseOrder(order) ? readEtherfuseOrder(order) : readSelfTestOrder(order, null)));
    }),
  );
  for (const c of checks) {
    // Si Etherfuse u Horizon no contestan es un ApiError: se vuelve a mirar en la próxima vuelta.
    if (c.status === "rejected" && !(c.reason instanceof ApiError)) console.error("[reloj] error inesperado", c.reason);
  }
  return { ok: true, checked: orders.length, ...(await deliverDue(db, SEND_BUDGET_MS)) };
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
