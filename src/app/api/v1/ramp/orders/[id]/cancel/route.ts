import { connection } from "next/server";
import { ApiError, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField } from "@/lib/server/http";
import { recordStatus } from "@/lib/server/order-store";
import { isOrderId, ORDER_TOKEN_MAX_LENGTH, readOrderToken } from "@/lib/server/orders";
import { cancelEtherfuseOrder, isEtherfuseOrder } from "../../../_etherfuse";
import { requireOrder, requireServerSecret } from "../../../_shared";

/**
 * POST /api/v1/ramp/orders/{id}/cancel — cancela una orden de Etherfuse que todavía no tiene depósito.
 * Sirve para liberar su monto: Etherfuse acepta una sola orden en espera por monto. Las órdenes que liquida nuestra
 * cuenta no guardan nada en ningún lado, así que no hay qué cancelar: vencen solas.
 * Token: cuerpo JSON { "token": "ord_…" }, encabezado X-Order-Token o ?token=….
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => {
    await connection();
    const { id } = await ctx.params;
    if (!isOrderId(id)) throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
    const secret = requireServerSecret();
    if (isCrossSiteBrowserRequest(req)) {
      throw new ApiError(403, "cross_site_forbidden", "Cancela la orden desde Mongli.mou o con curl desde tu servidor, no desde otra página web.");
    }
    const hasBody = (req.headers.get("content-type") ?? "").toLowerCase().includes("application/json");
    const token = hasBody ? (await readStringField(req, "token", "token de la orden, ord_…", ORDER_TOKEN_MAX_LENGTH)).value : readOrderToken(req);
    const { order } = requireOrder(token, id, secret);
    if (!isEtherfuseOrder(order)) {
      throw new ApiError(400, "provider_cancel_not_supported", "Solo se cancelan las órdenes con provider \"etherfuse_sandbox\". Las demás vencen solas a los 25 minutos.");
    }
    return recordStatus(await cancelEtherfuseOrder(order));
  })(request);
}

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
