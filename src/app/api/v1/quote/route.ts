import { connection } from "next/server";
import { sandboxQuote } from "@/lib/server/etherfuse";
import { ApiError, corsPreflight, handle, methodNotAllowed } from "@/lib/server/http";
import { buildOfframpQuote, buildQuote, parseQuoteRequest, quickQuoteDeps, quoteWarnings } from "@/lib/server/quote";

/**
 * GET /api/v1/quote — cotización en vivo (caché 15 s), con datos públicos (tipo de cambio + SDEX de Stellar).
 *  - Depósito: ?amount=500&to=USDC|XLM            (amount en MXN, alias amountMxn; from=MXN opcional)
 *  - Retiro:   ?from=USDC|XLM&to=MXN&amount=25     (amount en el activo; responde direction "offramp")
 * provider=etherfuse_sandbox (opcional, solo depósito a USDC): el precio y la comisión los da el sandbox de Etherfuse.
 */
export const GET = handle(
  async (request) => {
    await connection();
    const params = new URL(request.url).searchParams;
    const req = parseQuoteRequest(params);
    const provider = params.get("provider") ?? "self_test";
    if (provider !== "self_test" && provider !== "etherfuse_sandbox") {
      throw new ApiError(400, "invalid_provider", "«provider» debe ser \"self_test\" o \"etherfuse_sandbox\".");
    }
    if (provider === "etherfuse_sandbox") {
      if (req.direction !== "onramp" || req.to !== "USDC") {
        throw new ApiError(400, "provider_asset_not_supported", "Con provider \"etherfuse_sandbox\" solo se cotizan depósitos de MXN a USDC.");
      }
      const quote = await sandboxQuote(req.amountMxn);
      const warnings = quoteWarnings(params, req.direction);
      return warnings.length ? { ...quote, warnings } : quote;
    }
    const quote = req.direction === "offramp" ? await buildOfframpQuote(req.amountIn, req.assetIn) : await buildQuote(req.amountMxn, req.to, new Date(), quickQuoteDeps);
    const warnings = quoteWarnings(params, req.direction);
    return warnings.length ? { ...quote, warnings } : quote;
  },
  { cacheSeconds: 15, cors: true },
);

const notAllowed = methodNotAllowed("GET", { cors: true });
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
/** CORS abierto sin credenciales: se puede cotizar desde el navegador de cualquier sitio, sin llave. */
export const OPTIONS = corsPreflight("GET");
