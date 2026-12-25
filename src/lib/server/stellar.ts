import { Address, xdr } from "@stellar/stellar-sdk";
import { cached } from "./cache";
import { fetchJson, fetchTimed, upstreamMessage, UpstreamError } from "./http";

/** Servicios públicos de Stellar (sin llave). */
export const HORIZON = {
  mainnet: "https://horizon.stellar.org",
  testnet: "https://horizon-testnet.stellar.org",
} as const;
export const RPC_TESTNET = "https://soroban-testnet.stellar.org";
export const FRIENDBOT = "https://friendbot.stellar.org";

/** USDC de Circle en mainnet. */
export const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

export type Network = keyof typeof HORIZON;

export function isNetwork(v: unknown): v is Network {
  return v === "mainnet" || v === "testnet";
}

/* ------------------------------------------------------------------ */
/* Estado de la red                                                    */
/* ------------------------------------------------------------------ */

export type NetworkSnapshot =
  | {
      ok: true;
      ledger: number;
      closedAt: string;
      protocol: number;
      baseFeeStroops: number;
      baseReserveXlm: number;
      latencyMs: number;
    }
  | { ok: false; error: string; latencyMs: number | null };

type HorizonLedgers = {
  _embedded: {
    records: {
      sequence: number;
      closed_at: string;
      protocol_version: number;
      base_fee_in_stroops: number;
      base_reserve_in_stroops: number;
    }[];
  };
};

async function loadLedger(network: Network): Promise<NetworkSnapshot> {
  try {
    const { data, latencyMs } = await fetchJson<HorizonLedgers>(
      `${HORIZON[network]}/ledgers?order=desc&limit=1`,
    );
    const l = data._embedded?.records?.[0];
    if (!l) return { ok: false, error: "Horizon no devolvió ledgers", latencyMs };
    return {
      ok: true,
      ledger: l.sequence,
      closedAt: l.closed_at,
      protocol: l.protocol_version,
      baseFeeStroops: l.base_fee_in_stroops,
      baseReserveXlm: l.base_reserve_in_stroops / 10_000_000,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      error: `Horizon ${network}: ${upstreamMessage(err)}`,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
    };
  }
}

/** Último ledger de la red (caché de 10 s). */
export function getLedgerSnapshot(network: Network): Promise<NetworkSnapshot> {
  return cached(`ledger:${network}`, 10_000, () => loadLedger(network));
}

/* ------------------------------------------------------------------ */
/* Existencia de cuentas y contratos                                   */
/* ------------------------------------------------------------------ */

/** true si la cuenta G existe, false si Horizon responde 404, null si no se pudo saber (o no hubo cupo en mainnet). */
export async function accountExists(accountId: string, network: Network): Promise<boolean | null> {
  // Mainnet: sin cupo en el tope local de consultas no se pregunta (null = no se pudo saber).
  if (network === "mainnet" && !takeMainnetToken(Date.now(), "verify").ok) return null;
  try {
    const { response } = await fetchTimed(`${HORIZON[network]}/accounts/${encodeURIComponent(accountId)}`);
    if (response.status === 200) return true;
    if (response.status === 404) return false;
    return null;
  } catch {
    return null;
  }
}

type RpcResponse<T> = { jsonrpc: "2.0"; id: number; result?: T; error?: { code: number; message: string } };

export async function rpcCall<T>(method: string, params?: unknown): Promise<{ result: T; latencyMs: number }> {
  const { data, latencyMs } = await fetchJson<RpcResponse<T>>(RPC_TESTNET, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params === undefined ? {} : { params }) }),
  });
  if (data.error || data.result === undefined) {
    throw new UpstreamError(data.error?.message ?? "Respuesta RPC sin resultado", null, latencyMs);
  }
  return { result: data.result, latencyMs };
}

/**
 * Existencia de un contrato C en testnet: busca su instancia con
 * getLedgerEntries. En mainnet no hay RPC público de la SDF: devuelve null.
 */
export async function contractExists(contractId: string, network: Network): Promise<boolean | null> {
  if (network !== "testnet") return null;
  try {
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contractId).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const { result } = await rpcCall<{ entries?: unknown[] | null }>("getLedgerEntries", {
      keys: [key.toXDR("base64")],
    });
    return Array.isArray(result.entries) && result.entries.length > 0;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Salud de servicios                                                  */
/* ------------------------------------------------------------------ */

export type Probe = { ok: boolean; latencyMs: number | null; detail: string };

export async function probeRpcTestnet(): Promise<Probe> {
  try {
    const { result, latencyMs } = await rpcCall<{ status: string; latestLedger?: number }>("getHealth");
    const healthy = result.status === "healthy";
    return {
      ok: healthy,
      latencyMs,
      detail: healthy
        ? `Saludable · ledger ${result.latestLedger ?? "?"}`
        : `Estado «${result.status}»`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
      detail: upstreamMessage(err),
    };
  }
}

/** Friendbot sin fondear nada: un GET sin addr responde 400 si el servicio está vivo. */
export async function probeFriendbot(): Promise<Probe> {
  try {
    const { response, latencyMs } = await fetchTimed(`${FRIENDBOT}/`);
    await response.body?.cancel();
    const ok = response.status < 500;
    return {
      ok,
      latencyMs,
      detail: ok ? `Responde (HTTP ${response.status}, sin fondear)` : `Respondió HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
      detail: upstreamMessage(err),
    };
  }
}

/* ------------------------------------------------------------------ */
/* Tope de consultas salientes a Horizon mainnet (por instancia)       */
/* ------------------------------------------------------------------ */

/**
 * Token bucket compartido por TODAS las consultas a Horizon mainnet que dependen de la petición del cliente (precio del
 * DEX y existencia de cuentas en /verify/stellar). Horizon de la SDF limita por IP de salida (unas 3,600 por hora), y
 * las IP de salida de Vercel se comparten: sin este tope, montos distintos o llaves gratis multiplicaban las consultas.
 * Vive en memoria de cada instancia. El estado de la red (/status, /network) no pasa por aquí: tiene su propia caché
 * de 10 s (a lo más 6 consultas por minuto).
 *
 * /verify/stellar (informativo y gratis) tiene además su propio sub-tope de MAINNET_VERIFY_PER_MINUTE: así una IP que
 * pide direcciones distintas no deja sin precio del DEX a las cotizaciones XLM ni a POST /ramp/orders (al DEX le quedan
 * siempre al menos MAINNET_BUDGET_PER_MINUTE − MAINNET_VERIFY_PER_MINUTE por minuto).
 */
export const MAINNET_BUDGET_PER_MINUTE = 30;
export const MAINNET_BUDGET_BURST = 30;
export const MAINNET_VERIFY_PER_MINUTE = 10;
export const MAINNET_VERIFY_BURST = 10;

type Bucket = { tokens: number; at: number };
let mainnetBucket: Bucket | null = null;
let verifyBucket: Bucket | null = null;

function refillBucket(b: Bucket | null, perMinute: number, burst: number, now: number): Bucket {
  const next = b ?? { tokens: burst, at: now };
  next.tokens = Math.min(burst, next.tokens + Math.max(0, now - next.at) * (perMinute / 60_000));
  next.at = now;
  return next;
}

const waitSeconds = (b: Bucket, perMinute: number) => Math.max(1, Math.ceil((1 - b.tokens) / (perMinute / 60_000) / 1000));

/**
 * Toma una consulta del tope. `purpose: "verify"` (existencia de cuentas en /verify/stellar) gasta además de su
 * sub-tope; el precio del DEX ("dex") solo del tope general. Sin cupo: cuántos segundos faltan para la siguiente.
 */
export function takeMainnetToken(now = Date.now(), purpose: "dex" | "verify" = "dex"): { ok: true } | { ok: false; retryAfterSeconds: number } {
  const main = (mainnetBucket = refillBucket(mainnetBucket, MAINNET_BUDGET_PER_MINUTE, MAINNET_BUDGET_BURST, now));
  if (purpose === "verify") {
    const v = (verifyBucket = refillBucket(verifyBucket, MAINNET_VERIFY_PER_MINUTE, MAINNET_VERIFY_BURST, now));
    if (v.tokens < 1) return { ok: false, retryAfterSeconds: waitSeconds(v, MAINNET_VERIFY_PER_MINUTE) };
    if (main.tokens < 1) return { ok: false, retryAfterSeconds: waitSeconds(main, MAINNET_BUDGET_PER_MINUTE) };
    v.tokens -= 1;
    main.tokens -= 1;
    return { ok: true };
  }
  if (main.tokens >= 1) {
    main.tokens -= 1;
    return { ok: true };
  }
  return { ok: false, retryAfterSeconds: waitSeconds(main, MAINNET_BUDGET_PER_MINUTE) };
}

/** Se agotó el tope local de consultas a Horizon mainnet (no se consultó nada). */
export class MainnetBudgetError extends UpstreamError {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number) {
    super(`Tope local de consultas a Horizon mainnet alcanzado; intenta en ${retryAfterSeconds} s`, null, 0);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/* ------------------------------------------------------------------ */
/* Precio en el DEX (SDEX) de mainnet                                  */
/* ------------------------------------------------------------------ */

type StrictSendPaths = {
  _embedded?: { records?: { source_amount: string; destination_amount: string }[] };
};

/** Caché del precio fresco de cada tramo. */
export const DEX_TTL_MS = 15_000;
/** Máxima antigüedad del último precio conocido que se sirve con stale: true (sin cupo hacia Horizon mainnet). */
export const DEX_STALE_MAX_MS = 10 * 60_000;

/** Precio del DEX para un monto: `rate` = unidades que salen por unidad que entra. */
export type DexRate = { rate: number; at: string; stale?: true; ageSeconds?: number };
type DexDir = "usdc-xlm" | "xlm-usdc";

/**
 * Tramo de monto con el que se consulta el DEX: el primero de la serie 1-2-5 (1, 2, 5, 10, 20, 50…) que no es menor
 * que el monto. Se consulta el TRAMO y el precio por unidad se escala al monto pedido: así cambiar el monto en un
 * centavo no genera otra consulta (hay unas pocas decenas de tramos por dirección). Consultar el tramo de arriba da un
 * precio igual o un poco peor que el del monto exacto (strict-send: más monto, más impacto en el libro), o sea del
 * lado conservador.
 */
export function dexTranche(amount: number): number {
  if (!(amount > 1)) return 1;
  for (let e = Math.max(0, Math.floor(Math.log10(amount)) - 1); ; e++) {
    for (const m of [1, 2, 5]) {
      const t = m * 10 ** e;
      if (t >= amount - 1e-9) return t;
    }
  }
}

/** Último precio bueno de cada tramo (no vence: se sirve marcado stale hasta DEX_STALE_MAX_MS). */
const lastDex = new Map<string, { rate: number; at: string; savedAt: number }>();

/** Solo para pruebas: olvida los precios y el tope de consultas. */
export function resetDexStateForTests(): void {
  lastDex.clear();
  mainnetBucket = null;
  verifyBucket = null;
}

/**
 * Margen que se descuenta, por cada factor de 10, cuando el único precio conocido es de un tramo MENOR que el pedido
 * (con tope en DEX_SMALLER_TRANCHE_MARGIN_MAX). Strict-send: un tramo menor da un precio mejor que el real para un
 * monto mayor, así que se empeora para no prometer de más. Es una aproximación, no el impacto real en el libro.
 */
export const DEX_SMALLER_TRANCHE_MARGIN_PER_DECADE = 0.02;
export const DEX_SMALLER_TRANCHE_MARGIN_MAX = 0.1;

type KnownDex = { rate: number; at: string; savedAt: number };

/**
 * Último precio conocido del tramo, del lado conservador:
 * 1) el del mismo tramo o el del tramo MAYOR más cercano (precio igual o peor que el del monto pedido);
 * 2) si solo hay tramos menores, el mayor de ellos con el margen de DEX_SMALLER_TRANCHE_MARGIN_PER_DECADE.
 * null si no hay uno de los últimos DEX_STALE_MAX_MS en esa dirección.
 */
function lastKnownDex(dir: DexDir, tranche: number, now: number): KnownDex | null {
  let above: { v: KnownDex; t: number } | null = null;
  let below: { v: KnownDex; t: number } | null = null;
  for (const [key, v] of lastDex) {
    const [d, ts] = key.split(":");
    const t = Number(ts);
    if (d !== dir || now - v.savedAt > DEX_STALE_MAX_MS) continue;
    if (t >= tranche - 1e-9) {
      if (!above || t < above.t || (t === above.t && v.savedAt > above.v.savedAt)) above = { v, t };
    } else if (!below || t > below.t || (t === below.t && v.savedAt > below.v.savedAt)) {
      below = { v, t };
    }
  }
  if (above) return above.v;
  if (!below) return null;
  const margin = Math.min(DEX_SMALLER_TRANCHE_MARGIN_MAX, DEX_SMALLER_TRANCHE_MARGIN_PER_DECADE * Math.log10(tranche / below.t));
  return { ...below.v, rate: below.v.rate * (1 - margin) };
}

const staleView = (v: { rate: number; at: string; savedAt: number }, now: number): DexRate => ({
  rate: v.rate,
  at: v.at,
  stale: true,
  ageSeconds: Math.max(0, Math.floor((now - v.savedAt) / 1000)),
});

async function fetchDexRate(dir: DexDir, tranche: number): Promise<{ rate: number; at: string }> {
  const params =
    dir === "usdc-xlm"
      ? new URLSearchParams({
          source_asset_type: "credit_alphanum4",
          source_asset_code: "USDC",
          source_asset_issuer: USDC_ISSUER,
          source_amount: tranche.toFixed(2),
          destination_assets: "native",
        })
      : new URLSearchParams({
          source_asset_type: "native",
          source_amount: tranche.toFixed(7),
          destination_assets: `USDC:${USDC_ISSUER}`,
        });
  const { data } = await fetchJson<StrictSendPaths>(`${HORIZON.mainnet}/paths/strict-send?${params}`);
  const records = data._embedded?.records ?? [];
  const label = dir === "usdc-xlm" ? "USDC→XLM" : "XLM→USDC";
  if (records.length === 0) throw new UpstreamError(`El DEX no encontró ruta ${label}`, 200, 0);
  const best = records.reduce((a, b) => (Number(b.destination_amount) > Number(a.destination_amount) ? b : a));
  const out = Number(best.destination_amount);
  const inp = Number(best.source_amount);
  if (!(out > 0) || !(inp > 0)) throw new UpstreamError(`El DEX devolvió una ruta ${label} vacía`, 200, 0);
  return { rate: out / inp, at: new Date().toISOString() };
}

/**
 * Precio del DEX de mainnet para `amount` (en el activo de origen), con caché de 15 s por tramo. Cada consulta nueva a
 * Horizon gasta una del tope por instancia; sin cupo, se sirve el último precio conocido con stale: true y ageSeconds,
 * y si no hay uno reciente lanza MainnetBudgetError (no se consulta nada).
 */
async function dexRate(dir: DexDir, amount: number): Promise<DexRate> {
  const tranche = dexTranche(amount);
  const key = `${dir}:${tranche}`;
  try {
    return await cached(`dex:${key}`, DEX_TTL_MS, async () => {
      const token = takeMainnetToken();
      if (!token.ok) throw new MainnetBudgetError(token.retryAfterSeconds);
      const fresh = await fetchDexRate(dir, tranche);
      lastDex.set(key, { ...fresh, savedAt: Date.now() });
      return fresh;
    });
  } catch (err) {
    if (err instanceof MainnetBudgetError) {
      const known = lastKnownDex(dir, tranche, Date.now());
      if (known) return staleView(known, Date.now());
    }
    throw err;
  }
}

/**
 * Último precio conocido para `amount` SIN consultar la red (para el precio informativo de GET /quote con to=USDC).
 * Lleva stale: true si tiene más de DEX_TTL_MS; null si no hay uno de los últimos DEX_STALE_MAX_MS.
 */
function peekDexRate(dir: DexDir, amount: number): DexRate | null {
  const now = Date.now();
  const known = lastKnownDex(dir, dexTranche(amount), now);
  if (!known) return null;
  return now - known.savedAt <= DEX_TTL_MS ? { rate: known.rate, at: known.at } : staleView(known, now);
}

export type DexPrice = { xlmPerUsdc: number; xlmOut: number; usdcIn: number; at: string; stale?: true; ageSeconds?: number };
export type DexXlmPrice = { usdcOut: number; xlmIn: number; at: string; stale?: true; ageSeconds?: number };

const staleFields = (r: DexRate) => (r.stale ? { stale: true as const, ageSeconds: r.ageSeconds ?? 0 } : {});

function usdcToXlm(usdcAmount: number, r: DexRate): DexPrice {
  return { xlmPerUsdc: r.rate, xlmOut: r.rate * usdcAmount, usdcIn: usdcAmount, at: r.at, ...staleFields(r) };
}

/**
 * Cuántos XLM entrega el DEX de mainnet por `usdcAmount` USDC (strict-send, mejor ruta), con el precio de su tramo
 * (dexTranche) escalado al monto.
 */
export async function getDexUsdcToXlm(usdcAmount: number): Promise<DexPrice> {
  const amount = Math.max(0.01, usdcAmount);
  return usdcToXlm(amount, await dexRate("usdc-xlm", amount));
}

/** Como getDexUsdcToXlm pero sin red: el último precio conocido (o null). */
export function peekDexUsdcToXlm(usdcAmount: number): DexPrice | null {
  const amount = Math.max(0.01, usdcAmount);
  const r = peekDexRate("usdc-xlm", amount);
  return r ? usdcToXlm(amount, r) : null;
}

/** Cuántos USDC entrega el DEX de mainnet por `xlmAmount` XLM (mejor ruta), con el precio de su tramo escalado. */
export async function getDexXlmToUsdc(xlmAmount: number): Promise<DexXlmPrice> {
  const amount = Math.max(0.0000001, xlmAmount);
  const r = await dexRate("xlm-usdc", amount);
  return { usdcOut: r.rate * amount, xlmIn: amount, at: r.at, ...staleFields(r) };
}
