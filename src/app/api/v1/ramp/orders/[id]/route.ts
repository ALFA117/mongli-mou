import { connection } from "next/server";
import { ApiError, clientIp, handle, methodNotAllowed, takeStatusLookup } from "@/lib/server/http";
import { isOrderId, readOrderToken } from "@/lib/server/orders";
import { defaultSettlementDeps, getHotAccount, isSettling, readOrderState } from "@/lib/server/settlement";
import { orderView, requireOrder, requireServerSecret } from "../../_shared";

/**
 * GET /api/v1/ramp/orders/{id}?token=… — estado de la orden derivado de Horizon de testnet:
 * awaiting_deposit · sending · completed (con hash) · expired. Mismos nombres que ramp_orders.status.
 * «expired» es definitivo: solo se responde cuando Horizon ya ingirió un ledger cerrado después de expiresAt. Entre
 * expiresAt y ese momento la orden sigue en awaiting_deposit con depositAccepted: false (ya no se puede simular).
 * El token también puede ir en el encabezado X-Order-Token.
 * Caché por orden (una liquidación o un «expired» definitivo se recuerdan; «todavía no» unos segundos) y, cuando hay que
 * consultar Horizon, una consulta de estado de la IP (429 lookups_limited si se acabaron, sin consultar nada).
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => {
    await connection();
    const { id } = await ctx.params;
    if (!isOrderId(id)) throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
    const secret = requireServerSecret();
    const { order } = requireOrder(readOrderToken(req), id, secret);
    const hot = await getHotAccount();
    const ip = clientIp(req);
    const { status, settlement } = await readOrderState(order, hot, defaultSettlementDeps, isSettling(order.id), {
      beforeNetwork: () => takeStatusLookup(ip),
    });
    return orderView(order, status, hot, settlement);
  })(request);
}

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
