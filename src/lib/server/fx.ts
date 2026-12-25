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
/**
 * Con una recarga en curso, hasta esta antigüedad el último valor bueno se sirve SIN marca (es prácticamente la caché
 * que se está renovando). Más viejo, se sirve con stale: true y ageSeconds aunque no haya falla registrada: una
 * instancia que estuvo quieta 9 min no debe presentar ese valor como fresco.
 */
export const FX_RELOADING_FRESH_MS = 60_000;

/** Último valor bueno, última falla y recarga en curso de esta instancia (en serverless duran lo que la instancia caliente). */
let lastGood: { rate: FxRate; savedAt: number } | null = null;
/** Se borra con la siguiente recarga buena: mientras exista, el servicio está degradado y lo servido lleva stale. */
let lastFailure: { error: unknown; until: number } | null = null;
let reloading: Promise<FxRate> | null = null;

/** Solo para pruebas. */
export function resetFxState(): void {
  lastGood = null;
  lastFailure = null;
  reloading = null;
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
  if (lastGood && now - lastGood.savedAt <= FX_STALE_MAX_MS) return staleRate(lastGood, now);
  throw error;
}

function staleRate(good: { rate: FxRate; savedAt: number }, now: number): FxRate {
  return { ...good.rate, latencyMs: 0, stale: true, ageSeconds: Math.floor((now - good.savedAt) / 1000) };
}

/** Una sola recarga a la vez; guarda el valor bueno o recuerda la falla FX_ERROR_TTL_MS. */
function reload(load: () => Promise<FxRate>): Promise<FxRate> {
  const p: Promise<FxRate> = Promise.resolve()
    .then(load)
    .then(
      (rate) => {
        lastGood = { rate, savedAt: Date.now() };
        lastFailure = null;
        return rate;
      },
      (error: unknown) => {
        lastFailure = { error, until: Date.now() + FX_ERROR_TTL_MS };
        throw error;
      },
    )
    .finally(() => {
      if (reloading === p) reloading = null;
    });
  reloading = p;
  return p;
}

/**
 * USD/MXN con respaldo (caché de 15 s) y stale-while-revalidate:
 * - Si fallan las dos fuentes, sirve el último valor bueno (hasta 10 min, con stale: true) y recuerda la falla 20 s
 *   para no esperar otra vez los dos timeouts en cada cotización.
 * - Si ya hay una recarga en curso y un valor bueno reciente, responde ese valor de inmediato en vez de esperar la
 *   recarga (solo espera quien la empezó): con las fuentes colgadas, una sola petición espera los 2×6 s. Lleva
 *   stale: true y ageSeconds si la última recarga falló o si el valor tiene más de FX_RELOADING_FRESH_MS (60 s); si
 *   no, es prácticamente el valor de la caché que se está renovando.
 * Lanza solo si no hay un valor bueno reciente.
 */
export async function getUsdMxn(load: () => Promise<FxRate> = loadBoth): Promise<FxRate> {
  const now = Date.now();
  if (lastGood && now - lastGood.savedAt < FX_TTL_MS) return lastGood.rate;
  if (lastFailure && lastFailure.until > now) return staleOrThrow(lastFailure.error, now);
  if (reloading) {
    if (lastGood && now - lastGood.savedAt <= FX_STALE_MAX_MS) {
      return !lastFailure && now - lastGood.savedAt <= FX_RELOADING_FRESH_MS ? lastGood.rate : staleRate(lastGood, now);
    }
    return reloading.catch((error: unknown) => staleOrThrow(error, Date.now()));
  }
  try {
    return await reload(load);
  } catch (error) {
    return staleOrThrow(error, Date.now());
  }
}

export { fromErApi as probeFxPrimary, fromFrankfurter as probeFxFallback };
