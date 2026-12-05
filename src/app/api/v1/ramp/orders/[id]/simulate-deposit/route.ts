import { connection } from "next/server";
import { ApiError, clientIp, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField, takeRateLimit } from "@/lib/server/http";
import { isOrderId, readOrderToken, SETTLEMENTS_PER_HOUR_GLOBAL, SETTLEMENTS_PER_HOUR_PER_IP } from "@/lib/server/orders";
import { isProduction } from "@/lib/server/apikeys";
import { findSettlement, getHotAccount, isSettling, settleOrder } from "@/lib/server/settlement";
import { orderView, requireOrder, requireServerSecret } from "../../../_shared";

/**
 * POST /api/v1/ramp/orders/{id}/simulate-deposit — marca el SPEI como SIMULADO y liquida DE VERDAD en testnet:
 * un pago real desde la cuenta caliente al destino de la orden, con memo «mongli:<id>».
 * Idempotente: si ya existe un pago con ese memo en Horizon, devuelve ese hash y no paga de nuevo.
 * Token: cuerpo JSON { "token": "ord_…" }, encabezado X-Order-Token o ?token=….
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => {
    await connection();
    const { id } = await ctx.params;
    if (!isOrderId(id)) throw new ApiError(404, "order_not_found", "No existe una orden con ese id (tiene la forma onr_test_…).");
    const secret = requireServerSecret();
    if (isCrossSiteBrowserRequest(req)) {
      throw new ApiError(403, "cross_site_forbidden", "Simula el depósito desde Mongli.mou o con curl desde tu servidor, no desde otra página web.");
    }

    const hasBody = (req.headers.get("content-type") ?? "").toLowerCase().includes("application/json");
    const token = hasBody ? (await readStringField(req, "token", "token de la orden, ord_…")).value : readOrderToken(req);
    const { order, expired } = requireOrder(token, id, secret);
    const hot = await getHotAccount();

    // Si ya se liquidó (otro clic, otra pestaña, otra instancia), devolvemos ese pago sin gastar límites.
    const already = await findSettlement(order, hot);
    if (already) {
      return orderView(order, "completed", hot, already, null, {
        spei: { simulated: true },
        reused: true,
      });
    }
    if (expired) {
      throw new ApiError(410, "order_expired", "La orden venció (25 minutos) sin depósito simulado. Crea una nueva.");
    }

    // Un clic repetido mientras el envío sigue en curso se une a ese envío y no gasta límite.
    if (isSettling(id)) {
      const joined = await settleOrder(order);
      return orderView(order, "completed", hot, joined.settlement, joined.plan, { spei: { simulated: true }, reused: true });
    }

    const ip = clientIp(req);
    // En desarrollo local el límite por IP es más holgado (todas las pruebas salen de la misma IP).
    const perIpLimit = isProduction() ? SETTLEMENTS_PER_HOUR_PER_IP : SETTLEMENTS_PER_HOUR_PER_IP * 5;
    const perIp = takeRateLimit(`ramp-settle:${ip}`, perIpLimit, 60 * 60 * 1000);
    const global = perIp.allowed ? takeRateLimit("ramp-settle:global", SETTLEMENTS_PER_HOUR_GLOBAL, 60 * 60 * 1000) : perIp;
    if (!perIp.allowed || !global.allowed) {
      const reset = perIp.allowed ? global.resetAt : perIp.resetAt;
      const retry = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
      throw new ApiError(
        429,
        "settlement_limited",
        perIp.allowed
          ? `La beta llegó a su límite de ${SETTLEMENTS_PER_HOUR_GLOBAL} liquidaciones de prueba por hora. Intenta en ${Math.ceil(retry / 60)} min.`
          : `Ya hiciste ${perIpLimit} liquidaciones de prueba en la última hora desde esta conexión. Intenta en ${Math.ceil(retry / 60)} min.`,
        { "Retry-After": String(retry) },
      );
    }

    const speiAt = new Date().toISOString();
    const result = await settleOrder(order);
    return orderView(order, "completed", hot, result.settlement, result.plan, {
      spei: { simulated: true, receivedAt: speiAt },
      reused: result.reused,
    });
  })(request);
}

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
