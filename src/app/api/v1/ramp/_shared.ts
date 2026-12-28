/* Piezas compartidas por las rutas /api/v1/ramp/*. No es una ruta (no se llama route.ts). */

import { createHmac } from "node:crypto";
import { authenticateSecretKey, deriveKey, getServerSecret, isProduction, NOT_CONFIGURED, readBearer } from "@/lib/server/apikeys";
import { ApiError, clientIp, isOwnPageRequest, releaseRateLimit, takeRateLimit, takeStatusLookup } from "@/lib/server/http";
import { rampOrderEventData } from "@/lib/server/webhooks";
import { database } from "@/lib/server/db";
import type { StoredOrder, StoredQuote } from "@/lib/server/order-store";
import type { OrderPayload, OrderProvider } from "@/lib/server/orders";
import { CLABE_NOTE, encodeOrderToken, orderMemo, SETTLEMENTS_PER_HOUR_PER_IP, simulatedPaymentData, verifyOrderToken } from "@/lib/server/orders";
import {
  defaultSettlementDeps,
  depositAccepted,
  explorerAccount,
  getHotAccount,
  isSettling,
  readOrderState,
  SETTLEMENT_CAPS,
  settlementNote,
  TESTNET_USDC_ISSUER,
  type HotAccount,
  type OrderStatus,
  type Settlement,
  type SettlementPlan,
} from "@/lib/server/settlement";

export function requireServerSecret(): string {
  const server = getServerSecret();
  if (!server) throw new ApiError(NOT_CONFIGURED.status, NOT_CONFIGURED.code, NOT_CONFIGURED.message);
  return server.value;
}

/**
 * A nombre de quién queda lo que se pide a Etherfuse con nuestra cuenta: la app de la sk_test_ o, desde nuestra página,
 * que no lleva llave, un código de la conexión. Sin una de las dos, 401.
 */
export function requireClientApp(request: Request, secret: string): string {
  // Con un secreto y no un hash simple: hay tan pocas IPv4 que se podrían probar todas.
  const visitor = () => `app_web${createHmac("sha256", deriveKey(secret, "ramp-visitor:v1")).update(clientIp(request)).digest("hex").slice(0, 24)}`;
  if (readBearer(request) === null && isOwnPageRequest(request)) return visitor();
  const auth = authenticateSecretKey(request);
  if (auth.ok) return auth.app;
  const missing = auth.code === "missing_api_key";
  throw new ApiError(
    auth.status,
    auth.code,
    missing
      ? "Lo que procesa el sandbox de Etherfuse pide tu llave de prueba: envía el encabezado Authorization: Bearer sk_test_…. Crea una gratis con POST /api/v1/keys o en /consola. Una orden con provider \"self_test\" no la necesita."
      : auth.message,
    auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined,
    missing
      ? "Anything the Etherfuse sandbox processes needs your test key: send the header Authorization: Bearer sk_test_…. Create one for free with POST /api/v1/keys or at /consola. An order with provider \"self_test\" does not need it."
      : undefined,
  );
}

/** Verifica el token y que corresponda al id de la URL. */
export function requireOrder(token: unknown, id: string, secret: string) {
  const info = verifyOrderToken(token, secret);
  if (!info.ok) throw new ApiError(info.status, info.code, info.message);
  if (info.order.id !== id) {
    throw new ApiError(401, "invalid_order_token", "El token no corresponde a esta orden. Usa el token que recibiste al crearla.");
  }
  return info;
}

/**
 * Cupo por hora y por IP (en la memoria de cada instancia). Lanza 429 si se agotó; devuelve una función que regresa el
 * cupo si al final no se hizo nada. `what`: lo que se cuenta, en plural y para el mensaje.
 */
export function takeHourlySlot(request: Request, name: string, perHour: number, code: string, what: string): () => void {
  // En desarrollo local el límite por IP es más holgado (todas las pruebas salen de la misma IP).
  const limit = isProduction() ? perHour : perHour * 5;
  const key = `${name}:${clientIp(request)}`;
  const slot = takeRateLimit(key, limit, 60 * 60 * 1000);
  if (!slot.allowed) {
    const retry = Math.max(1, Math.ceil((slot.resetAt - Date.now()) / 1000));
    throw new ApiError(429, code, `Ya hiciste ${limit} ${what} en la última hora desde esta conexión. Intenta en ${Math.ceil(retry / 60)} min.`, {
      "Retry-After": String(retry),
    });
  }
  return () => releaseRateLimit(key, slot.resetAt);
}

/** A dónde avisa una orden, y el app cuyo whsec_ firma los avisos. */
export type Webhook = { webhookUrl: string; app: string };

/** Nunca responder 201 con un token que después no se podría verificar. */
export function requireTokenFits(secret: string, order: OrderPayload): void {
  if (!verifyOrderToken(encodeOrderToken(secret, order), secret).ok) {
    throw new ApiError(400, "invalid_webhook_url", "«webhookUrl» es demasiado larga para caber en el token de la orden. Usa una URL más corta.");
  }
}

/** Cupo para liquidar con nuestra cuenta de testnet. */
export const takeSettlementSlot = (request: Request) =>
  takeHourlySlot(request, "ramp-settle", SETTLEMENTS_PER_HOUR_PER_IP, "settlement_limited", "liquidaciones de prueba");

const orderLinks = (id: string, token: string) => ({
  status: `/api/v1/ramp/orders/${id}?token=${token}`,
  simulateDeposit: `/api/v1/ramp/orders/${id}/simulate-deposit`,
});

/** Lo que solo lleva la respuesta de crear una orden (o de repetir su Idempotency-Key). */
export function createdExtra(secret: string, order: StoredOrder, quote: StoredQuote) {
  const token = encodeOrderToken(secret, order);
  return {
    token,
    quote,
    links: orderLinks(order.id, token),
    warning: database()
      ? "Guarda el token: es la única forma de consultar o liquidar esta orden. Si lo pierdes, repite la misma petición con la misma Idempotency-Key."
      : "Guarda el token: es la única forma de consultar o liquidar esta orden. Este servidor no tiene base de datos: repetir la Idempotency-Key crearía otra.",
  };
}

const STATUS_TEXT: Record<OrderStatus, string> = {
  awaiting_deposit: "Esperando el SPEI (simulado).",
  sending: "Enviando el pago en la testnet de Stellar.",
  completed: "Pago confirmado en un ledger de la testnet de Stellar.",
  expired: "La orden venció sin depósito simulado. Crea una nueva.",
  failed: "La orden no se pudo completar.",
  refunded: "La orden terminó sin entrega y el depósito simulado se devolvió.",
};

/** Venció pero Horizon todavía no confirma que no haya un pago en camino: no terminal, y ya no se acepta el depósito. */
const CLOSING_TEXT =
  "La orden venció y ya no acepta el depósito simulado. Estamos confirmando en Horizon de testnet que no haya un pago en camino; consulta de nuevo en unos segundos.";

/** Campos iguales en todas las órdenes, las liquide nuestra cuenta de testnet o el sandbox de Etherfuse. */
export function orderBase(order: OrderPayload, status: OrderStatus, provider: OrderProvider, nowMs: number = Date.now()) {
  const accepting = depositAccepted(order, status, nowMs);
  return {
    ok: true,
    mode: "test",
    provider,
    id: order.id,
    status,
    statusText: status === "awaiting_deposit" && !accepting ? CLOSING_TEXT : STATUS_TEXT[status],
    /** false cuando simulate-deposit ya no liquida esta orden (venció, se está enviando o ya se pagó). */
    depositAccepted: accepting,
    createdAt: new Date(order.iat * 1000).toISOString(),
    expiresAt: new Date(order.exp * 1000).toISOString(),
    amountMxn: order.amountMxn,
    feesMxn: order.feesMxn,
    asset: order.asset,
    amountOut: order.amountOut,
    destination: order.dest,
    memo: orderMemo(order.id),
    ...(order.webhookUrl ? { webhookUrl: order.webhookUrl } : {}),
  };
}

export function orderView(
  order: OrderPayload,
  status: OrderStatus,
  hot: HotAccount,
  settlement: Settlement | null,
  plan: SettlementPlan | null = null,
  extra: Record<string, unknown> = {},
  nowMs: number = Date.now(),
) {
  return {
    ...orderBase(order, status, "self_test", nowMs),
    payment: {
      simulated: true,
      rail: "spei",
      clabe: order.clabe,
      reference: order.ref,
      beneficiary: "Mongli (demo)",
      amountMxn: order.amountMxn,
      note: "Datos de pago SIMULADOS: la CLABE no existe (banco 999 y dígito verificador inválido a propósito). No transfieras dinero.",
      clabeNote: CLABE_NOTE,
    },
    settlement: settlement
      ? {
          network: "testnet",
          real: true,
          asset: settlement.asset,
          amount: settlement.amount,
          hash: settlement.hash,
          ledger: settlement.ledger,
          createdAt: settlement.createdAt,
          memo: settlement.memo,
          from: hot.publicKey,
          to: settlement.to,
          explorerUrl: settlement.explorerUrl,
          note: settlementNote(order, settlement, plan),
        }
      : {
          network: "testnet",
          real: true,
          from: hot.publicKey,
          fromExplorerUrl: explorerAccount(hot.publicKey),
          caps: SETTLEMENT_CAPS,
          usdcIssuer: TESTNET_USDC_ISSUER,
          note:
            order.asset === "USDC"
              ? "Al simular el SPEI enviamos un pago real en testnet: USDC de prueba si tu cuenta tiene trustline al USDC de Circle y hay liquidez en el DEX de testnet; si no, XLM de prueba con equivalencia simbólica."
              : "Al simular el SPEI enviamos XLM de prueba reales en testnet (equivalencia simbólica, sin valor).",
        },
    ...extra,
  };
}

/**
 * Estado actual de una orden que paga nuestra cuenta, leído de Horizon. `request`: quien pregunta, que gasta una consulta
 * de estado de su IP si hay que ir a Horizon (429 lookups_limited si se acabaron). null = pregunta el reloj del servidor.
 */
export async function readSelfTestOrder(order: OrderPayload, request: Request | null, extra: Record<string, unknown> = {}) {
  const hot = await getHotAccount();
  const { status, settlement } = await readOrderState(order, hot, defaultSettlementDeps, isSettling(order.id), {
    beforeNetwork: request ? () => takeStatusLookup(clientIp(request)) : undefined,
  });
  return orderView(order, status, hot, settlement, null, extra);
}

/** Orden guardada → la misma forma que sale de un token. */
export const withPaymentData = (secret: string, order: StoredOrder): OrderPayload => ({ ...order, ...simulatedPaymentData(secret, order.id) });

/** Mismo cuerpo que el ejemplo de /webhooks/test (rampOrderEventData), con simulated: false y el hash real. */
export function rampCompletedData(order: OrderPayload, settlement: Settlement, hot: HotAccount) {
  return rampOrderEventData({
    id: order.id,
    status: "completed",
    amountMxn: order.amountMxn,
    amountOut: settlement.amount,
    asset: settlement.asset,
    address: order.dest,
    createdAt: new Date(order.iat * 1000).toISOString(),
    completedAt: settlement.createdAt,
    memo: settlement.memo,
    settlement: { hash: settlement.hash, ledger: settlement.ledger, explorerUrl: settlement.explorerUrl, from: hot.publicKey, to: settlement.to },
    simulated: false,
  });
}

