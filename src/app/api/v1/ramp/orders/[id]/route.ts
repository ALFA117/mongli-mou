import { connection } from "next/server";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { recordStatus } from "@/lib/server/order-store";
import { isOrderId, readOrderToken } from "@/lib/server/orders";
import { isEtherfuseOrder, readEtherfuseOrder } from "../../_etherfuse";
import { readSelfTestOrder, requireOrder, requireServerSecret } from "../../_shared";

/**
 * GET /api/v1/ramp/orders/{id}?token=… — estado de la orden derivado de Horizon de testnet:
 * awaiting_deposit · sending · completed (con hash) · expired. Mismos nombres que ramp_orders.status.
 * «expired» es definitivo: solo se responde cuando Horizon ya ingirió un ledger cerrado después de expiresAt. Entre
 * expiresAt y ese momento la orden sigue en awaiting_deposit con depositAccepted: false (ya no se puede simular).
 * En una orden de Etherfuse el estado se lee de su sandbox, y además puede ser failed o refunded.
 * El token también puede ir en el encabezado X-Order-Token.
 * Caché por orden (una liquidación o un «expired» definitivo se recuerdan; «todavía no» unos segundos) y, cuando hay que
 * consultar Horizon, una consulta de estado de la IP (429 lookups_limited si se acabaron, sin consultar nada).
 * Si hay base de datos, el estado leído se anota ahí (recordStatus).
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => {
    await connection();
    const { id } = await ctx.params;
    if (!isOrderId(id)) throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
    const secret = requireServerSecret();
    const { order } = requireOrder(readOrderToken(req), id, secret);
    return recordStatus(await (isEtherfuseOrder(order) ? readEtherfuseOrder(order) : readSelfTestOrder(order, req)));
  })(request);
}

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
