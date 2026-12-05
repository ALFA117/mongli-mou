import { connection } from "next/server";
import { ApiError, clientIp, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField, takeRateLimit } from "@/lib/server/http";
import { createOrder, ORDERS_PER_HOUR_PER_IP, parseCreateOrderBody } from "@/lib/server/orders";
import { buildQuote, parseQuoteParams } from "@/lib/server/quote";
import { getHotAccount, loadAccount, defaultSettlementDeps } from "@/lib/server/settlement";
import { orderView, requireServerSecret } from "../_shared";

/**
 * POST /api/v1/ramp/orders — crea una orden de depósito de PRUEBA (MXN → USDC/XLM) a partir de una cotización real.
 * Cuerpo: { amountMxn: 500, asset: "USDC" | "XLM", destination: "G…" (cuenta que exista en testnet) }
 * Devuelve un token firmado (sin base de datos) y datos de pago SPEI SIMULADOS.
 * Con POST /api/v1/ramp/orders/{id}/simulate-deposit la liquidación sale de verdad en la testnet de Stellar.
 */
export const POST = handle(async (request) => {
  await connection();
  const secret = requireServerSecret();
  if (isCrossSiteBrowserRequest(request)) {
    throw new ApiError(403, "cross_site_forbidden", "Crea órdenes desde Mongli.mou o con curl desde tu servidor, no desde otra página web.");
  }
  const rl = takeRateLimit(`ramp-orders:${clientIp(request)}`, ORDERS_PER_HOUR_PER_IP, 60 * 60 * 1000);
  if (!rl.allowed) {
    const retry = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    throw new ApiError(
      429,
      "order_creation_limited",
      `Ya creaste ${ORDERS_PER_HOUR_PER_IP} órdenes de prueba en la última hora desde esta conexión. Intenta de nuevo en ${Math.ceil(retry / 60)} min.`,
      { "Retry-After": String(retry) },
    );
  }

  const { body } = await readStringField(request, "destination", "cuenta G… de la testnet de Stellar");
  const input = parseCreateOrderBody(body);
  if ("ok" in input) throw new ApiError(input.status, input.code, input.message);
  // Mismos límites que la cotización (50–20,000 MXN).
  const q = parseQuoteParams(new URLSearchParams({ amount: String(input.amountMxn), to: input.asset }));

  const hot = await getHotAccount();
  if (input.destination === hot.publicKey) {
    throw new ApiError(400, "invalid_destination", "El destino no puede ser la cuenta de liquidación de Mongli.mou.");
  }
  const dest = await loadAccount(defaultSettlementDeps, hot.horizon, input.destination);
  if (!dest) {
    throw new ApiError(
      400,
      "destination_not_found",
      "Esa cuenta no existe en la testnet de Stellar. Fondéala con Friendbot (en /estado puedes crear una en un clic) y vuelve a intentar.",
    );
  }

  const quote = await buildQuote(q.amountMxn, q.to);
  const { payload, token } = createOrder(secret, {
    amountMxn: quote.amountMxn,
    asset: quote.to,
    amountOut: quote.amountOut,
    xlmPerUsdc: quote.dex.xlmPerUsdc,
    usdMxn: quote.fx.usdMxn,
    feesMxn: quote.fees.totalMxn,
    dest: input.destination,
  });

  return orderView(payload, "awaiting_deposit", hot, null, null, {
    token,
    quote: { fx: quote.fx, dex: quote.dex, fees: quote.fees, amountOut: quote.amountOut, live: true },
    links: {
      status: `/api/v1/ramp/orders/${payload.id}?token=${token}`,
      simulateDeposit: `/api/v1/ramp/orders/${payload.id}/simulate-deposit`,
    },
    warning: "Guarda el token: sin base de datos, es la única forma de consultar o liquidar esta orden.",
  });
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
