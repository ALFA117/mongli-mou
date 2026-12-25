import { connection } from "next/server";
import { ApiError, clientIp, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField, releaseRateLimit, takeRateLimit } from "@/lib/server/http";
import { isOrderId, ORDER_TOKEN_MAX_LENGTH, readOrderToken, SETTLEMENTS_PER_HOUR_PER_IP, type OrderPayload } from "@/lib/server/orders";
import { isProduction } from "@/lib/server/apikeys";
import { checkWebhookTarget, scheduleWebhook } from "@/lib/server/movement-route";
import { noteRampSettleError, shouldAnnounceRamp } from "@/lib/server/ramp-unannounced";
import { findSettlement, getHotAccount, isSettling, settleOrder, type HotAccount, type Settlement } from "@/lib/server/settlement";
import { orderView, rampCompletedData, requireOrder, requireServerSecret } from "../../../_shared";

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
    const token = hasBody ? (await readStringField(req, "token", "token de la orden, ord_…", ORDER_TOKEN_MAX_LENGTH)).value : readOrderToken(req);
    const { order, expired } = requireOrder(token, id, secret);
    const hot = await getHotAccount();

    // Si ya se liquidó (otro clic, otra pestaña, otra instancia), devolvemos ese pago sin gastar límites.
    // Si un intento anterior en esta instancia quedó ambiguo (503), el webhook sale ahora, una sola vez.
    const already = await findSettlement(order, hot);
    if (already) {
      const view = orderView(order, "completed", hot, already, null, {
        spei: { simulated: true },
        reused: true,
      });
      return withWebhook(view, order, already, hot, secret, shouldAnnounceRamp(id, true));
    }
    if (expired) {
      throw new ApiError(410, "order_expired", "La orden venció (25 minutos) sin depósito simulado. Crea una nueva.");
    }

    // Un clic repetido mientras el envío sigue en curso se une a ese envío y no gasta límite.
    if (isSettling(id)) {
      const joined = await settleOrder(order);
      const view = orderView(order, "completed", hot, joined.settlement, joined.plan, { spei: { simulated: true }, reused: true });
      return withWebhook(view, order, joined.settlement, hot, secret, shouldAnnounceRamp(id, true));
    }

    const ip = clientIp(req);
    // En desarrollo local el límite por IP es más holgado (todas las pruebas salen de la misma IP).
    const perIpLimit = isProduction() ? SETTLEMENTS_PER_HOUR_PER_IP : SETTLEMENTS_PER_HOUR_PER_IP * 5;
    // El límite por IP vive en la memoria de cada instancia. El GLOBAL (SETTLEMENTS_PER_HOUR_GLOBAL) lo revisa
    // settleOrder contando en Horizon las liquidaciones de la última hora: vale para todas las instancias.
    const ipKey = `ramp-settle:${ip}`;
    const perIp = takeRateLimit(ipKey, perIpLimit, 60 * 60 * 1000);
    if (!perIp.allowed) {
      const retry = Math.max(1, Math.ceil((perIp.resetAt - Date.now()) / 1000));
      throw new ApiError(
        429,
        "settlement_limited",
        `Ya hiciste ${perIpLimit} liquidaciones de prueba en la última hora desde esta conexión. Intenta en ${Math.ceil(retry / 60)} min.`,
        { "Retry-After": String(retry) },
      );
    }

    const speiAt = new Date().toISOString();
    let result: Awaited<ReturnType<typeof settleOrder>>;
    try {
      result = await settleOrder(order);
    } catch (err) {
      // El tope global (429) y «no se pudo contar» (503) se revisan ANTES de firmar: no salió nada, así que el
      // intento no gasta el cupo por IP (igual que en /payments y /claims).
      if (err instanceof ApiError && (err.code === "global_limit_unavailable" || err.code === "settlement_limited")) releaseRateLimit(ipKey, perIp.resetAt);
      // Envío ambiguo: el pago pudo entrar. El reintento que lo encuentre manda el webhook (si no, se perdería).
      noteRampSettleError(id, err, Boolean(order.webhookUrl && order.app));
      throw err;
    }
    const view = orderView(order, "completed", hot, result.settlement, result.plan, {
      spei: { simulated: true, receivedAt: speiAt },
      reused: result.reused,
    });
    // Webhook real al liquidar por primera vez (una orden ya liquidada no lo reenvía, salvo que su envío quedara ambiguo).
    return withWebhook(view, order, result.settlement, hot, secret, shouldAnnounceRamp(id, result.reused));
  })(request);
}

async function withWebhook<T extends object>(
  view: T,
  order: OrderPayload,
  settlement: Settlement,
  hot: HotAccount,
  serverSecret: string,
  announce: boolean,
): Promise<T | (T & { webhook: Record<string, unknown> })> {
  if (!announce || !order.webhookUrl || !order.app) return view;
  return { ...view, webhook: await rampWebhook(order, settlement, hot, serverSecret) };
}

async function rampWebhook(order: OrderPayload, settlement: Settlement, hot: HotAccount, serverSecret: string): Promise<Record<string, unknown>> {
  const url = order.webhookUrl as string;
  try {
    const target = await checkWebhookTarget(url);
    const data = rampCompletedData(order, settlement, hot);
    return {
      ...scheduleWebhook({ target, serverSecret, app: order.app as string, type: "ramp.order.completed", data }),
      note: "Se envía después de responder, firmado con tu whsec_ (Standard Webhooks), con hasta 3 intentos en ~15 s. El SPEI es simulado (simulatedDeposit: true); el hash de la liquidación es real en testnet.",
    };
  } catch (err) {
    // La liquidación ya salió: un webhook que no se puede enviar no la deshace.
    return { url, scheduled: false, error: err instanceof Error ? err.message : "No se pudo programar el webhook." };
  }
}

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
