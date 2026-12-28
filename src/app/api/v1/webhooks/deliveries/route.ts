import { connection } from "next/server";
import { authenticateSecretKey } from "@/lib/server/apikeys";
import { database } from "@/lib/server/db";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { listDeliveries } from "@/lib/server/order-events";
import { isOrderId } from "@/lib/server/orders";

/**
 * GET /api/v1/webhooks/deliveries?order=onr_test_… con Authorization: Bearer sk_test_… — los avisos ramp.order.* de tu app,
 * del más reciente al más viejo (hasta 50), con cada intento: cuándo salió, qué contestó tu receptor y cuándo toca el
 * siguiente. `order` es opcional. Una orden de otra app no aparece.
 */
export const GET = handle(async (request) => {
  await connection();
  const auth = authenticateSecretKey(request);
  if (!auth.ok) {
    throw new ApiError(auth.status, auth.code, auth.message, auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
  }
  const order = new URL(request.url).searchParams.get("order");
  if (order !== null && !isOrderId(order)) throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
  const db = database();
  if (!db) throw new ApiError(503, "not_configured", "Este servidor no tiene base de datos: no guarda los avisos.");
  return { ok: true, mode: "test", app: auth.app, deliveries: await listDeliveries(db, auth.app, order) };
});

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
