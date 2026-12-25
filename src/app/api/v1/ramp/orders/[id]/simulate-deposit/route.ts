import { connection } from "next/server";
import {
  ApiError,
  clientIp,
  handle,
  isCrossSiteBrowserRequest,
  methodNotAllowed,
  readStringField,
  releaseRateLimit,
  takeRateLimit,
  takeStatusLookup,
} from "@/lib/server/http";
import { isOrderId, ORDER_TOKEN_MAX_LENGTH, readOrderToken, SETTLEMENTS_PER_HOUR_PER_IP, type OrderPayload } from "@/lib/server/orders";
import { isProduction } from "@/lib/server/apikeys";
import { checkWebhookTarget, scheduleWebhook } from "@/lib/server/movement-route";
import { runSimulateDeposit } from "@/lib/server/ramp-unannounced";
import {
  clearPendingSend,
  defaultSettlementDeps,
  findSettlementCached,
  getHotAccount,
  hasPendingSend,
  historyClosedAt,
  isSettling,
  settleOrder,
  type HotAccount,
  type Settlement,
} from "@/lib/server/settlement";
import { orderView, rampCompletedData, requireOrder, requireServerSecret } from "../../../_shared";

/**
 * Plazo máximo de la función (Vercel con Fluid compute: 300 s es el valor por omisión y el máximo del plan Hobby). El
 * peor caso de una liquidación (envío 30 s + sondeo de una respuesta ambigua hasta maxTime + 90 s + recargas con
 * Friendbot) ronda 150-200 s: así queda explícito y el cliente recibe 503 settlement_pending y no un 504 sin formato.
 */
export const maxDuration = 300;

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

    const ip = clientIp(req);
    // En desarrollo local el límite por IP es más holgado (todas las pruebas salen de la misma IP).
    const perIpLimit = isProduction() ? SETTLEMENTS_PER_HOUR_PER_IP : SETTLEMENTS_PER_HOUR_PER_IP * 5;
    // El límite por IP vive en la memoria de cada instancia. El GLOBAL (SETTLEMENTS_PER_HOUR_GLOBAL) lo revisa
    // settleOrder contando en Horizon las liquidaciones de la última hora: vale para todas las instancias.
    const ipKey = `ramp-settle:${ip}`;
    // Las búsquedas en Horizon de esta petición (¿ya está liquidada?, hasta dónde llegó la historia) gastan UNA consulta
    // de estado de la IP, antes de la primera GET; lo que sale de la caché no gasta nada.
    let lookupTaken = false;
    const takeLookup = () => {
      if (lookupTaken) return;
      lookupTaken = true;
      takeStatusLookup(ip);
    };

    // La decisión (ya liquidada, se une al envío en curso, vencida, primera vez) vive en runSimulateDeposit.
    const out = await runSimulateDeposit(order, expired, {
      now: Date.now,
      findSettlement: (o, opts) => findSettlementCached(o, hot, defaultSettlementDeps, { ...opts, beforeNetwork: takeLookup }),
      historyClosedAt: () => {
        takeLookup();
        return historyClosedAt(defaultSettlementDeps, hot.horizon);
      },
      isSettling,
      hasPendingSend,
      settleOrder: (o) => settleOrder(o),
      clearPendingSend,
      takeLimit: () => {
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
        return () => releaseRateLimit(ipKey, perIp.resetAt);
      },
    });
    const view = orderView(order, "completed", hot, out.settlement, out.plan, {
      spei: out.speiAt ? { simulated: true, receivedAt: out.speiAt } : { simulated: true },
      reused: out.reused,
    });
    // Webhook real al liquidar por primera vez (una orden ya liquidada no lo reenvía, salvo que su envío quedara ambiguo).
    return withWebhook(view, order, out.settlement, hot, secret, out.announce);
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
      ...scheduleWebhook({ target, serverSecret, app: order.app as string, type: "ramp.order.completed", hash: settlement.hash, data }),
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
