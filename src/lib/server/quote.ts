import { cached } from "./cache";
import { getUsdMxn } from "./fx";
import { ApiError, fetchJson, upstreamMessage, UpstreamError } from "./http";
import { getDexUsdcToXlm, HORIZON, USDC_ISSUER } from "./stellar";

export const QUOTE_LIMITS = { minMxn: 50, maxMxn: 20_000 } as const;
export const QUOTE_FEES = { mongliBps: 50, fxBps: 20 } as const;
export const QUOTE_TTL_MS = 2 * 60_000;
export type QuoteAsset = "USDC" | "XLM";
export type QuoteDirection = "onramp" | "offramp";
/**
 * Plazo del DEX con to=USDC, solo para GET /quote (quickQuoteDeps): ahí el precio es informativo y si no llega va
 * xlmPerUsdc: null. POST /ramp/orders NO lo usa: xlmPerUsdc entra al token de la orden y es lo que paga el respaldo en
 * XLM de la liquidación (xlmPlan); con null, ese respaldo pagaría el tope de 50 XLM en vez del equivalente.
 */
export const USDC_DEX_BUDGET_MS = 1_500;

const DEX_SOURCE = "Horizon mainnet (SDEX)" as const;

/** MXN -> USDC/XLM (depósito). */
export type Quote = {
  ok: true;
  direction: "onramp";
  amountMxn: number;
  to: QuoteAsset;
  fx: QuoteFx;
  dex: { xlmPerUsdc: number | null; source: typeof DEX_SOURCE; at: string };
  fees: { mongliBps: 50; fxBps: 20; totalMxn: number };
  amountOut: number;
  expiresAt: string;
  live: true;
};

/** USDC/XLM -> MXN (retiro por SPEI). Las comisiones se cobran sobre el valor bruto en pesos. */
export type OfframpQuote = {
  ok: true;
  direction: "offramp";
  from: QuoteAsset;
  to: "MXN";
  amountIn: number;
  assetIn: QuoteAsset;
  fx: QuoteFx;
  /** Solo con XLM: cuántos XLM hacen falta por 1 USDC vendiendo en el DEX (strict-send XLM -> USDC). */
  dex: { xlmPerUsdc: number | null; usdcOut: number | null; source: typeof DEX_SOURCE; at: string };
  /** Valor de la cripto en pesos antes de comisiones. */
  grossMxn: number;
  fees: { mongliBps: 50; fxBps: 20; totalMxn: number };
  amountOutMxn: number;
  /** Igual a amountOutMxn: mismo campo que en el depósito para clientes genéricos. */
  amountOut: number;
  /** Límites de la orden en pesos y su equivalente aproximado en el activo, al precio de esta cotización. */
  limits: { minMxn: number; maxMxn: number; minIn: number; maxIn: number };
  expiresAt: string;
  live: true;
};

export type QuoteRequest =
  | { direction: "onramp"; amountMxn: number; to: QuoteAsset }
  | { direction: "offramp"; amountIn: number; assetIn: QuoteAsset };

type FxLike = { usdMxn: number; source: string; at: string; stale?: true; ageSeconds?: number };
/** stale y ageSeconds solo aparecen si las dos fuentes del tipo de cambio fallaron y se usó el último valor bueno. */
export type QuoteFx = { usdMxn: number; source: string; at: string; stale?: true; ageSeconds?: number };
type DexXlmToUsdc = { usdcOut: number; xlmIn: number; at: string };
type DexUsdcToXlm = { xlmPerUsdc: number; at: string };

/** Fuentes de datos (inyectables para probar sin red). */
export type QuoteDeps = {
  getUsdMxn: () => Promise<FxLike>;
  getDexUsdcToXlm: (usdc: number) => Promise<DexUsdcToXlm>;
  getDexXlmToUsdc: (xlm: number) => Promise<DexXlmToUsdc>;
  /** Espera máxima al DEX con to=USDC. Sin valor se espera completo (POST /ramp/orders); GET /quote usa USDC_DEX_BUDGET_MS. */
  usdcDexBudgetMs?: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const floorTo = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.floor(n * f + 1e-9) / f;
};
const ceilTo = (n: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.ceil(n * f - 1e-9) / f;
};
const ASSET_DECIMALS: Record<QuoteAsset, number> = { USDC: 2, XLM: 7 };

/**
 * «amountMxn» es alias de «amount» en el depósito (mismo nombre que el cuerpo de POST /ramp/orders).
 * Si vienen los dos con valores distintos, 400 conflicting_amount.
 */
function readMxnAmount(params: URLSearchParams): string | null {
  const amount = params.get("amount");
  const alias = params.get("amountMxn");
  // Se comparan como números: «500» y «500.0» son el mismo monto.
  if (amount !== null && alias !== null && amount.trim() !== alias.trim() && !sameNumber(amount, alias)) {
    throw new ApiError(400, "conflicting_amount", "Mandaste «amount» y «amountMxn» con valores distintos. Usa solo uno (son el mismo monto en pesos).");
  }
  return amount ?? alias;
}

function sameNumber(a: string, b: string): boolean {
  const x = Number(a.trim());
  const y = Number(b.trim());
  return a.trim() !== "" && b.trim() !== "" && Number.isFinite(x) && Number.isFinite(y) && x === y;
}

/** Parámetros que entiende GET /quote. */
export const QUOTE_PARAMS = ["amount", "amountMxn", "to", "from"] as const;

/**
 * Avisos por parámetros que GET /quote no usa (en lugar de ignorarlos en silencio). No cambian la cotización.
 * Los nombres se recortan para no reflejar texto largo del cliente.
 */
export function quoteWarnings(params: URLSearchParams, direction: "onramp" | "offramp" = "onramp"): string[] {
  const out: string[] = [];
  // En el retiro el monto va en el activo de origen: «amountMxn» no aplica y no se usa.
  if (direction === "offramp" && params.has("amountMxn")) {
    out.push("«amountMxn» no se usa en el retiro: el monto va en «amount», en el activo de origen (from=USDC|XLM).");
  }
  const seen = new Set<string>();
  for (const name of params.keys()) {
    if ((QUOTE_PARAMS as readonly string[]).includes(name) || seen.has(name)) continue;
    seen.add(name);
    if (seen.size > 10) break;
    const label = name.length > 40 ? `${name.slice(0, 40)}…` : name;
    if (name === "direction") out.push("«direction» no se usa: la dirección sale de from/to (depósito: to=USDC|XLM; retiro: from=USDC|XLM&to=MXN).");
    else if (name === "asset") out.push("«asset» no se usa en /quote: el activo va en «to» (depósito) o en «from» (retiro).");
    else out.push(`Parámetro desconocido «${label}»: se ignoró.`);
  }
  return out;
}

/** Valida los parámetros de la consulta MXN -> USDC/XLM. Lanza ApiError 400. */
export function parseQuoteParams(params: URLSearchParams): { amountMxn: number; to: QuoteAsset } {
  // Primero el par: un error de monto («mínimo 50 MXN») confunde si el problema real es el activo.
  const rawTo = (params.get("to") ?? "USDC").trim().toUpperCase();
  const from = params.get("from");
  if (rawTo === "MXN") {
    if (from !== null && from.trim().toUpperCase() === "MXN") {
      throw new ApiError(400, "invalid_pair", "El origen y el destino no pueden ser el mismo activo (MXN → MXN).");
    }
    throw new ApiError(400, "invalid_asset", "Para retirar a pesos indica el activo de origen: from=USDC o from=XLM, con amount en ese activo.");
  }
  if (rawTo !== "USDC" && rawTo !== "XLM") {
    throw new ApiError(400, "invalid_asset", "El activo destino debe ser USDC o XLM.");
  }
  if (from !== null && from.trim().toUpperCase() !== "MXN") {
    throw new ApiError(400, "invalid_source_asset", "El activo de origen debe ser MXN, USDC o XLM.");
  }
  const rawAmount = readMxnAmount(params);
  if (rawAmount === null || rawAmount.trim() === "") {
    throw new ApiError(400, "missing_amount", "Falta el parámetro «amount» (monto en pesos; «amountMxn» también sirve).");
  }
  // Solo decimales simples: nada de hexadecimal (0x1F4), exponentes (5e2) ni separadores de miles.
  // Primero la forma, luego los decimales y al final los límites: un número enorme es «demasiado alto», no «no es un número».
  const trimmed = rawAmount.trim();
  const forma = /^-?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!forma) {
    throw new ApiError(400, "invalid_amount", "El monto debe ser un número, por ejemplo 500.");
  }
  if ((forma[2] ?? "").length > 6) {
    throw new ApiError(400, "invalid_amount", "El monto en MXN admite hasta 6 decimales (se redondea a centavos), por ejemplo 500.25.");
  }
  const amountMxn = Number(trimmed);
  if (amountMxn < QUOTE_LIMITS.minMxn) {
    throw new ApiError(400, "amount_too_low", `El monto mínimo es de ${QUOTE_LIMITS.minMxn} MXN.`);
  }
  if (amountMxn > QUOTE_LIMITS.maxMxn) {
    throw new ApiError(400, "amount_too_high", `El monto máximo es de ${QUOTE_LIMITS.maxMxn.toLocaleString("es-MX")} MXN.`);
  }
  return { amountMxn: round2(amountMxn), to: rawTo };
}

/**
 * Valida la consulta en ambas direcciones:
 *  - Depósito (por defecto): amount en MXN, to=USDC|XLM, from=MXN opcional.
 *  - Retiro: from=USDC|XLM, to=MXN (opcional), amount en el activo cripto.
 * Los límites del retiro (equivalente a 50–20,000 MXN) se revisan al cotizar, porque dependen del precio.
 */
export function parseQuoteRequest(params: URLSearchParams): QuoteRequest {
  const from = (params.get("from") ?? "MXN").trim().toUpperCase();
  if (from !== "USDC" && from !== "XLM") {
    if (from !== "MXN") {
      throw new ApiError(400, "invalid_source_asset", "El activo de origen debe ser MXN, USDC o XLM.");
    }
    return { direction: "onramp", ...parseQuoteParams(params) };
  }

  const to = (params.get("to") ?? "MXN").trim().toUpperCase();
  if (to !== "MXN") {
    throw new ApiError(400, "invalid_pair", `Para retirar ${from} el destino debe ser MXN (from=${from}&to=MXN).`);
  }
  const rawAmount = params.get("amount");
  if (rawAmount === null || rawAmount.trim() === "") {
    throw new ApiError(400, "missing_amount", `Falta el parámetro «amount» (monto en ${from}).`);
  }
  const trimmed = rawAmount.trim();
  const decimals = ASSET_DECIMALS[from];
  const forma = /^-?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!forma || (forma[2] ?? "").length > decimals) {
    throw new ApiError(
      400,
      "invalid_amount",
      forma
        ? `${from} admite hasta ${decimals} decimales, por ejemplo ${from === "USDC" ? "25.50" : "250.1234567"}.`
        : `El monto debe ser un número en ${from} con hasta ${decimals} decimales, por ejemplo ${from === "USDC" ? "25.50" : "250"}.`,
    );
  }
  const amountIn = Number(trimmed);
  if (amountIn <= 0) {
    throw new ApiError(400, "amount_too_low", `El monto debe ser mayor que cero. El mínimo equivale a ${QUOTE_LIMITS.minMxn} MXN.`);
  }
  // Cotas que ningún precio razonable puede salvar (USD/MXN válido está entre 5 y 100): evita consultar al DEX en balde.
  const hardMax = from === "USDC" ? QUOTE_LIMITS.maxMxn / 5 : 1_000_000;
  if (amountIn > hardMax) {
    throw new ApiError(
      400,
      "amount_too_high",
      `El máximo por retiro equivale a ${QUOTE_LIMITS.maxMxn.toLocaleString("es-MX")} MXN; ${amountIn.toLocaleString("es-MX")} ${from} lo rebasa.`,
    );
  }
  return { direction: "offramp", amountIn, assetIn: from };
}

/** Comisiones sobre el monto en pesos. */
export function computeFees(amountMxn: number): { totalMxn: number; netMxn: number } {
  const totalMxn = round2((amountMxn * (QUOTE_FEES.mongliBps + QUOTE_FEES.fxBps)) / 10_000);
  return { totalMxn, netMxn: round2(amountMxn - totalMxn) };
}

/* ------------------------------------------------------------------ */
/* DEX: XLM -> USDC (strict-send en mainnet, solo lectura y sin llave)  */
/* ------------------------------------------------------------------ */

type StrictSendPaths = {
  _embedded?: { records?: { source_amount: string; destination_amount: string }[] };
};

/** Cuántos USDC entrega el DEX de mainnet por `xlmAmount` XLM (mejor ruta). Caché de 15 s por monto. */
export function getDexXlmToUsdc(xlmAmount: number): Promise<DexXlmToUsdc> {
  const amount = Math.max(0.0000001, floorTo(xlmAmount, 7)).toFixed(7);
  return cached(`dex:xlm-usdc:${amount}`, 15_000, async () => {
    const params = new URLSearchParams({
      source_asset_type: "native",
      source_amount: amount,
      destination_assets: `USDC:${USDC_ISSUER}`,
    });
    const { data } = await fetchJson<StrictSendPaths>(`${HORIZON.mainnet}/paths/strict-send?${params}`);
    const records = data._embedded?.records ?? [];
    if (records.length === 0) throw new UpstreamError("El DEX no encontró ruta XLM→USDC", 200, 0);
    const best = records.reduce((a, b) => (Number(b.destination_amount) > Number(a.destination_amount) ? b : a));
    const usdcOut = Number(best.destination_amount);
    if (!(usdcOut > 0)) throw new UpstreamError("El DEX devolvió 0 USDC", 200, 0);
    return { usdcOut, xlmIn: Number(best.source_amount), at: new Date().toISOString() };
  });
}

const defaultDeps: QuoteDeps = { getUsdMxn, getDexUsdcToXlm, getDexXlmToUsdc };
/** Fuentes de GET /quote: con to=USDC no espera al DEX más de USDC_DEX_BUDGET_MS. */
export const quickQuoteDeps: QuoteDeps = { ...defaultDeps, usdcDexBudgetMs: USDC_DEX_BUDGET_MS };

async function loadFx(deps: QuoteDeps): Promise<FxLike> {
  try {
    return await deps.getUsdMxn();
  } catch (err) {
    // fx.ts recuerda la falla 20 s: antes de eso un reintento recibe la misma respuesta.
    throw new ApiError(503, "fx_unavailable", `No pudimos obtener el tipo de cambio: ${upstreamMessage(err)}.`, { "Retry-After": "30" });
  }
}

/** Mismo objeto fx en las dos direcciones; stale/ageSeconds solo si vienen. */
function quoteFx(fx: FxLike): QuoteFx {
  return {
    usdMxn: fx.usdMxn,
    source: fx.source,
    at: fx.at,
    ...(fx.stale ? { stale: true as const, ageSeconds: fx.ageSeconds ?? 0 } : {}),
  };
}

/** Promesa que se resuelve con null si `p` tarda más de `ms`; la consulta sigue en segundo plano (y llena la caché). */
function withBudget<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/* ------------------------------------------------------------------ */
/* Depósito: MXN -> USDC/XLM                                           */
/* ------------------------------------------------------------------ */

export async function buildQuote(
  amountMxn: number,
  to: QuoteAsset,
  now = new Date(),
  deps: QuoteDeps = defaultDeps,
): Promise<Quote> {
  const fx = await loadFx(deps);

  const { totalMxn, netMxn } = computeFees(amountMxn);
  const usdc = netMxn / fx.usdMxn;

  let dex: Quote["dex"] = { xlmPerUsdc: null, source: DEX_SOURCE, at: now.toISOString() };
  let xlmOut: number | null = null;
  try {
    // Con USDC el monto no depende del DEX (xlmPerUsdc solo se guarda para el respaldo en XLM de la liquidación):
    // con un plazo (GET /quote) no esperamos a Horizon mainnet más que eso. Sin plazo (POST /ramp/orders) y con XLM
    // se espera completo.
    const pending = deps.getDexUsdcToXlm(usdc);
    let price: DexUsdcToXlm | null;
    if (to === "USDC" && deps.usdcDexBudgetMs !== undefined) {
      pending.catch(() => {}); // si falla después del plazo, que no quede como rechazo sin atender
      price = await withBudget(pending, deps.usdcDexBudgetMs);
    } else {
      price = await pending;
    }
    if (price) {
      dex = { xlmPerUsdc: Number(price.xlmPerUsdc.toFixed(7)), source: DEX_SOURCE, at: price.at };
      xlmOut = price.xlmPerUsdc * usdc;
    }
  } catch (err) {
    if (to === "XLM") {
      throw new ApiError(503, "dex_unavailable", `No pudimos consultar el precio XLM/USDC en Horizon: ${upstreamMessage(err)}.`);
    }
  }

  const amountOut = to === "USDC" ? floorTo(usdc, 2) : floorTo(xlmOut ?? 0, 4);

  return {
    ok: true,
    direction: "onramp",
    amountMxn,
    to,
    fx: quoteFx(fx),
    dex,
    fees: { mongliBps: QUOTE_FEES.mongliBps, fxBps: QUOTE_FEES.fxBps, totalMxn },
    amountOut,
    expiresAt: new Date(now.getTime() + QUOTE_TTL_MS).toISOString(),
    live: true,
  };
}

/* ------------------------------------------------------------------ */
/* Retiro: USDC/XLM -> MXN                                             */
/* ------------------------------------------------------------------ */

const fmtAsset = (n: number, asset: QuoteAsset) =>
  n.toLocaleString("es-MX", { maximumFractionDigits: asset === "USDC" ? 2 : 4 });

export async function buildOfframpQuote(
  amountIn: number,
  assetIn: QuoteAsset,
  now = new Date(),
  deps: QuoteDeps = defaultDeps,
): Promise<OfframpQuote> {
  const fx = await loadFx(deps);

  let usdcGross = amountIn;
  let dex: OfframpQuote["dex"] = { xlmPerUsdc: null, usdcOut: null, source: DEX_SOURCE, at: now.toISOString() };
  if (assetIn === "XLM") {
    let price: DexXlmToUsdc;
    try {
      price = await deps.getDexXlmToUsdc(amountIn);
    } catch (err) {
      throw new ApiError(503, "dex_unavailable", `No pudimos consultar el precio XLM/USDC en Horizon: ${upstreamMessage(err)}.`);
    }
    usdcGross = price.usdcOut;
    dex = {
      xlmPerUsdc: Number((amountIn / price.usdcOut).toFixed(7)),
      usdcOut: floorTo(price.usdcOut, 7),
      source: DEX_SOURCE,
      at: price.at,
    };
  }

  // Valor en pesos de lo que entrega el usuario (precio de esta cotización).
  const mxnPerUnit = (usdcGross * fx.usdMxn) / amountIn;
  const decimals = assetIn === "USDC" ? 2 : 4;
  const limits = {
    minMxn: QUOTE_LIMITS.minMxn,
    maxMxn: QUOTE_LIMITS.maxMxn,
    minIn: ceilTo(QUOTE_LIMITS.minMxn / mxnPerUnit, decimals),
    maxIn: floorTo(QUOTE_LIMITS.maxMxn / mxnPerUnit, decimals),
  };

  const grossMxn = floorTo(usdcGross * fx.usdMxn, 2);
  if (grossMxn < QUOTE_LIMITS.minMxn) {
    throw new ApiError(
      400,
      "amount_too_low",
      `El mínimo por retiro equivale a ${QUOTE_LIMITS.minMxn} MXN: al precio de ahora son unos ${fmtAsset(limits.minIn, assetIn)} ${assetIn}.`,
    );
  }
  if (grossMxn > QUOTE_LIMITS.maxMxn) {
    throw new ApiError(
      400,
      "amount_too_high",
      `El máximo por retiro equivale a ${QUOTE_LIMITS.maxMxn.toLocaleString("es-MX")} MXN: al precio de ahora son unos ${fmtAsset(limits.maxIn, assetIn)} ${assetIn}.`,
    );
  }

  const { totalMxn, netMxn } = computeFees(grossMxn);

  return {
    ok: true,
    direction: "offramp",
    from: assetIn,
    to: "MXN",
    amountIn,
    assetIn,
    fx: quoteFx(fx),
    dex,
    grossMxn,
    fees: { mongliBps: QUOTE_FEES.mongliBps, fxBps: QUOTE_FEES.fxBps, totalMxn },
    amountOutMxn: netMxn,
    amountOut: netMxn,
    limits,
    expiresAt: new Date(now.getTime() + QUOTE_TTL_MS).toISOString(),
    live: true,
  };
}
