import { connection } from "next/server";
import { handle, methodNotAllowed } from "@/lib/server/http";
import { buildQuote, parseQuoteParams } from "@/lib/server/quote";

/** GET /api/v1/quote?amount=500&to=USDC|XLM — cotización MXN -> USDC/XLM en vivo (caché 15 s). */
export const GET = handle(
  async (request) => {
    await connection();
    const { amountMxn, to } = parseQuoteParams(new URL(request.url).searchParams);
    return buildQuote(amountMxn, to);
  },
  { cacheSeconds: 15 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
