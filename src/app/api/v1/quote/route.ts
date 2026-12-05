import { connection } from "next/server";
import { handle, methodNotAllowed } from "@/lib/server/http";
import { buildOfframpQuote, buildQuote, parseQuoteRequest } from "@/lib/server/quote";

/**
 * GET /api/v1/quote — cotización en vivo (caché 15 s), con datos públicos (tipo de cambio + SDEX de Stellar).
 *  - Depósito: ?amount=500&to=USDC|XLM            (amount en MXN; from=MXN opcional)
 *  - Retiro:   ?from=USDC|XLM&to=MXN&amount=25     (amount en el activo; responde direction "offramp")
 */
export const GET = handle(
  async (request) => {
    await connection();
    const req = parseQuoteRequest(new URL(request.url).searchParams);
    return req.direction === "offramp" ? buildOfframpQuote(req.amountIn, req.assetIn) : buildQuote(req.amountMxn, req.to);
  },
  { cacheSeconds: 15 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
