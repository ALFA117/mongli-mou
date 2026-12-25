/* Piezas compartidas por las rutas /api/v1/ramp/*. No es una ruta (no se llama route.ts). */

import { getServerSecret, NOT_CONFIGURED } from "@/lib/server/apikeys";
import { ApiError } from "@/lib/server/http";
import { rampOrderEventData } from "@/lib/server/webhooks";
import type { OrderPayload } from "@/lib/server/orders";
import { CLABE_NOTE, orderMemo, verifyOrderToken } from "@/lib/server/orders";
import {
  depositAccepted,
  explorerAccount,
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

/** Verifica el token y que corresponda al id de la URL. */
export function requireOrder(token: unknown, id: string, secret: string) {
  const info = verifyOrderToken(token, secret);
  if (!info.ok) throw new ApiError(info.status, info.code, info.message);
  if (info.order.id !== id) {
    throw new ApiError(401, "invalid_order_token", "El token no corresponde a esta orden. Usa el token que recibiste al crearla.");
  }
  return info;
}

const STATUS_TEXT: Record<OrderStatus, string> = {
  awaiting_deposit: "Esperando el SPEI (simulado).",
  sending: "Enviando el pago en la testnet de Stellar.",
  completed: "Pago confirmado en un ledger de la testnet de Stellar.",
  expired: "La orden venció sin depósito simulado. Crea una nueva.",
};

/** Venció pero Horizon todavía no confirma que no haya un pago en camino: no terminal, y ya no se acepta el depósito. */
const CLOSING_TEXT =
  "La orden venció y ya no acepta el depósito simulado. Estamos confirmando en Horizon de testnet que no haya un pago en camino; consulta de nuevo en unos segundos.";

export function orderView(
  order: OrderPayload,
  status: OrderStatus,
  hot: HotAccount,
  settlement: Settlement | null,
  plan: SettlementPlan | null = null,
  extra: Record<string, unknown> = {},
  nowMs: number = Date.now(),
) {
  const accepting = depositAccepted(order, status, nowMs);
  return {
    ok: true,
    mode: "test",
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
    ...(order.webhookUrl ? { webhookUrl: order.webhookUrl } : {}),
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

