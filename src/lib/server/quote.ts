import { getUsdMxn } from "./fx";
import { ApiError, upstreamMessage } from "./http";
import { getDexUsdcToXlm } from "./stellar";

export const QUOTE_LIMITS = { minMxn: 50, maxMxn: 20_000 } as const;
export const QUOTE_FEES = { mongliBps: 50, fxBps: 20 } as const;
export const QUOTE_TTL_MS = 2 * 60_000;
export type QuoteAsset = "USDC" | "XLM";

export type Quote = {
  ok: true;
  amountMxn: number;
  to: QuoteAsset;
  fx: { usdMxn: number; source: string; at: string };
  dex: { xlmPerUsdc: number | null; source: "Horizon mainnet (SDEX)"; at: string };
  fees: { mongliBps: 50; fxBps: 20; totalMxn: number };
  amountOut: number;
  expiresAt: string;
  live: true;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const floorTo = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.floor(n * f + 1e-9) / f;
};

/** Valida los parámetros de la consulta. Lanza ApiError 400. */
export function parseQuoteParams(params: URLSearchParams): { amountMxn: number; to: QuoteAsset } {
  const rawAmount = params.get("amount");
  if (rawAmount === null || rawAmount.trim() === "") {
    throw new ApiError(400, "missing_amount", "Falta el parámetro «amount» (monto en pesos).");
  }
  // Solo decimales simples: nada de hexadecimal (0x1F4), exponentes (5e2) ni separadores de miles.
  const trimmed = rawAmount.trim();
  const amountMxn = /^-?\d{1,9}(\.\d{1,6})?$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  if (!Number.isFinite(amountMxn)) {
    throw new ApiError(400, "invalid_amount", "El monto debe ser un número, por ejemplo 500.");
  }
  if (amountMxn < QUOTE_LIMITS.minMxn) {
    throw new ApiError(400, "amount_too_low", `El monto mínimo es de ${QUOTE_LIMITS.minMxn} MXN.`);
  }
  if (amountMxn > QUOTE_LIMITS.maxMxn) {
    throw new ApiError(400, "amount_too_high", `El monto máximo es de ${QUOTE_LIMITS.maxMxn.toLocaleString("es-MX")} MXN.`);
  }
  const rawTo = (params.get("to") ?? "USDC").trim().toUpperCase();
  if (rawTo !== "USDC" && rawTo !== "XLM") {
    throw new ApiError(400, "invalid_asset", "El activo destino debe ser USDC o XLM.");
  }
  const from = params.get("from");
  if (from !== null && from.trim().toUpperCase() !== "MXN") {
    throw new ApiError(400, "invalid_source_asset", "Por ahora solo cotizamos desde pesos (MXN).");
  }
  return { amountMxn: round2(amountMxn), to: rawTo };
}

/** Comisiones sobre el monto en pesos. */
export function computeFees(amountMxn: number): { totalMxn: number; netMxn: number } {
  const totalMxn = round2((amountMxn * (QUOTE_FEES.mongliBps + QUOTE_FEES.fxBps)) / 10_000);
  return { totalMxn, netMxn: round2(amountMxn - totalMxn) };
}

export async function buildQuote(amountMxn: number, to: QuoteAsset, now = new Date()): Promise<Quote> {
  let fx;
  try {
    fx = await getUsdMxn();
  } catch (err) {
    throw new ApiError(503, "fx_unavailable", `No pudimos obtener el tipo de cambio: ${upstreamMessage(err)}.`);
  }

  const { totalMxn, netMxn } = computeFees(amountMxn);
  const usdc = netMxn / fx.usdMxn;

  let dex: Quote["dex"] = { xlmPerUsdc: null, source: "Horizon mainnet (SDEX)", at: now.toISOString() };
  let xlmOut: number | null = null;
  try {
    const price = await getDexUsdcToXlm(usdc);
    dex = { xlmPerUsdc: Number(price.xlmPerUsdc.toFixed(7)), source: "Horizon mainnet (SDEX)", at: price.at };
    xlmOut = price.xlmPerUsdc * usdc;
  } catch (err) {
    if (to === "XLM") {
      throw new ApiError(503, "dex_unavailable", `No pudimos consultar el precio XLM/USDC en Horizon: ${upstreamMessage(err)}.`);
    }
  }

  const amountOut = to === "USDC" ? floorTo(usdc, 2) : floorTo(xlmOut ?? 0, 4);

  return {
    ok: true,
    amountMxn,
    to,
    fx: { usdMxn: fx.usdMxn, source: fx.source, at: fx.at },
    dex,
    fees: { mongliBps: QUOTE_FEES.mongliBps, fxBps: QUOTE_FEES.fxBps, totalMxn },
    amountOut,
    expiresAt: new Date(now.getTime() + QUOTE_TTL_MS).toISOString(),
    live: true,
  };
}
