import { connection } from "next/server";
import { ApiError, clientIp, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField, takeStatusLookup } from "@/lib/server/http";
import type { QueuedEvent } from "@/lib/server/order-events";
import { recordEvents, recordStatus } from "@/lib/server/order-store";
import { isOrderId, ORDER_TOKEN_MAX_LENGTH, readOrderToken, type OrderPayload } from "@/lib/server/orders";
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
import { isEtherfuseOrder, simulateEtherfuseDeposit } from "../../../_etherfuse";
import { orderView, rampCompletedData, requireOrder, requireServerSecret, takeSettlementSlot } from "../../../_shared";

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
 * En una orden de Etherfuse no paga nadie desde aquí: se avisa el depósito a su sandbox y responde «sending»; el hash de
 * su entrega sale después en GET /api/v1/ramp/orders/{id}.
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
    if (isEtherfuseOrder(order)) return recordStatus(await simulateEtherfuseDeposit(req, order));
    const hot = await getHotAccount();

    // Las búsquedas en Horizon de esta petición (¿ya está liquidada?, hasta dónde llegó la historia) gastan UNA consulta
    // de estado de la IP, antes de la primera GET; lo que sale de la caché no gasta nada.
    let lookupTaken = false;
    const takeLookup = () => {
      if (lookupTaken) return;
      lookupTaken = true;
      takeStatusLookup(clientIp(req));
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
      // El límite por IP vive en la memoria de cada instancia. El GLOBAL (SETTLEMENTS_PER_HOUR_GLOBAL) lo revisa
      // settleOrder contando en Horizon las liquidaciones de la última hora: vale para todas las instancias.
      takeLimit: () => takeSettlementSlot(req),
    });
    const view = orderView(order, "completed", hot, out.settlement, out.plan, {
      spei: out.speiAt ? { simulated: true, receivedAt: out.speiAt } : { simulated: true },
      reused: out.reused,
    });
    const events = await recordEvents(view);
    // Webhook real al liquidar por primera vez (una orden ya liquidada no lo reenvía, salvo que su envío quedara ambiguo).
    if (!out.announce || !order.webhookUrl || !order.app) return view;
    return { ...view, webhook: events === "not_stored" ? await directWebhook(order, out.settlement, hot, secret) : savedWebhook(order.webhookUrl, events) };
  })(request);
}

/** El aviso quedó guardado con la orden: se manda después de responder y se reintenta por días (order-events.ts). */
function savedWebhook(url: string, events: QueuedEvent[] | "failed"): Record<string, unknown> {
  if (events === "failed") {
    return { url, scheduled: false, error: "No pudimos guardar el aviso en este momento. Saldrá cuando volvamos a leer la orden." };
  }
  const completed = events.find((e) => e.type === "ramp.order.completed");
  return {
    ...(completed ? { id: completed.id } : {}),
    type: "ramp.order.completed",
    url,
    scheduled: true,
    note: "Se envía después de responder, firmado con tu whsec_ (Standard Webhooks). Si tu app no contesta 2xx se reintenta: 10 intentos en unos 3 días. Consulta cada uno con GET /api/v1/webhooks/deliveries. El SPEI es simulado (simulatedDeposit: true); el hash de la liquidación es real en testnet.",
  };
}

/** Una orden que no está en la base: se intenta en el momento y no queda registro. */
async function directWebhook(order: OrderPayload, settlement: Settlement, hot: HotAccount, serverSecret: string): Promise<Record<string, unknown>> {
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
