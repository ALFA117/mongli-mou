import { cached } from "./cache";
import { fetchJson, upstreamMessage, UpstreamError } from "./http";

/**
 * Tipo de cambio USD/MXN de APIs públicas sin llave.
 * Principal: ExchangeRate-API (open.er-api.com). Respaldo: Frankfurter (BCE).
 */

export const FX_SOURCES = {
  primary: { name: "ExchangeRate-API (open.er-api.com)", url: "https://open.er-api.com/v6/latest/USD" },
  fallback: { name: "Frankfurter (BCE)", url: "https://api.frankfurter.dev/v1/latest?base=USD&symbols=MXN" },
} as const;

export type FxRate = { usdMxn: number; source: string; at: string; latencyMs: number };

type ErApi = { result: string; rates?: Record<string, number>; time_last_update_unix?: number };
type Frankfurter = { date: string; rates?: Record<string, number> };

function sane(rate: unknown): rate is number {
  return typeof rate === "number" && Number.isFinite(rate) && rate > 5 && rate < 100;
}

async function fromErApi(): Promise<FxRate> {
  const { data, latencyMs } = await fetchJson<ErApi>(FX_SOURCES.primary.url);
  const rate = data.rates?.MXN;
  if (data.result !== "success" || !sane(rate)) throw new UpstreamError("Respuesta sin MXN", 200, latencyMs);
  const at = data.time_last_update_unix
    ? new Date(data.time_last_update_unix * 1000).toISOString()
    : new Date().toISOString();
  return { usdMxn: rate, source: FX_SOURCES.primary.name, at, latencyMs };
}

async function fromFrankfurter(): Promise<FxRate> {
  const { data, latencyMs } = await fetchJson<Frankfurter>(FX_SOURCES.fallback.url);
  const rate = data.rates?.MXN;
  if (!sane(rate)) throw new UpstreamError("Respuesta sin MXN", 200, latencyMs);
  return { usdMxn: rate, source: FX_SOURCES.fallback.name, at: new Date(`${data.date}T00:00:00Z`).toISOString(), latencyMs };
}

/** USD/MXN con respaldo (caché de 15 s). Lanza si ambas fuentes fallan. */
export function getUsdMxn(): Promise<FxRate> {
  return cached("fx:usd-mxn", 15_000, async () => {
    try {
      return await fromErApi();
    } catch (primaryErr) {
      try {
        return await fromFrankfurter();
      } catch (fallbackErr) {
        throw new UpstreamError(
          `Tipo de cambio no disponible (principal: ${upstreamMessage(primaryErr)}; respaldo: ${upstreamMessage(fallbackErr)})`,
          null,
          0,
        );
      }
    }
  });
}

export { fromErApi as probeFxPrimary, fromFrankfurter as probeFxFallback };
