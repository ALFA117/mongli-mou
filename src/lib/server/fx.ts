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

export type FxRate = {
  usdMxn: number;
  source: string;
  at: string;
  latencyMs: number;
  /** Solo si las dos fuentes fallaron y se sirve el último valor bueno de esta instancia. */
  stale?: true;
  /** Antigüedad (s) de ese último valor bueno, contada desde que se obtuvo. */
  ageSeconds?: number;
};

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

/** Caché del valor fresco. */
export const FX_TTL_MS = 15_000;
/** Cuánto se recuerda que las dos fuentes fallaron: mientras tanto no se vuelve a esperar a la red. */
export const FX_ERROR_TTL_MS = 20_000;
/** Máxima antigüedad del último valor bueno que se sirve (con stale: true) cuando caen las dos fuentes. */
export const FX_STALE_MAX_MS = 10 * 60_000;

/** Último valor bueno y última falla de esta instancia (en serverless duran lo que la instancia caliente). */
let lastGood: { rate: FxRate; savedAt: number } | null = null;
let lastFailure: { error: unknown; until: number } | null = null;

/** Solo para pruebas. */
export function resetFxState(): void {
  lastGood = null;
  lastFailure = null;
}

async function loadBoth(): Promise<FxRate> {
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
}

/** El último valor bueno marcado como viejo, o la falla si no hay uno reciente. */
function staleOrThrow(error: unknown, now: number): FxRate {
  if (lastGood && now - lastGood.savedAt <= FX_STALE_MAX_MS) {
    return { ...lastGood.rate, latencyMs: 0, stale: true, ageSeconds: Math.floor((now - lastGood.savedAt) / 1000) };
  }
  throw error;
}

/**
 * USD/MXN con respaldo (caché de 15 s). Si fallan las dos fuentes, sirve el último valor bueno (hasta 10 min, con
 * stale: true) y recuerda la falla 20 s para no esperar otra vez los dos timeouts en cada cotización.
 * Lanza solo si no hay un valor bueno reciente.
 */
export async function getUsdMxn(load: () => Promise<FxRate> = loadBoth): Promise<FxRate> {
  if (lastFailure && lastFailure.until > Date.now()) return staleOrThrow(lastFailure.error, Date.now());
  try {
    return await cached("fx:usd-mxn", FX_TTL_MS, async () => {
      const rate = await load();
      lastGood = { rate, savedAt: Date.now() };
      lastFailure = null;
      return rate;
    });
  } catch (error) {
    lastFailure = { error, until: Date.now() + FX_ERROR_TTL_MS };
    return staleOrThrow(error, Date.now());
  }
}

export { fromErApi as probeFxPrimary, fromFrankfurter as probeFxFallback };
