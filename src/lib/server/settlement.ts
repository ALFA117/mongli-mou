/**
 * Liquidación REAL en la TESTNET de Stellar para la rampa de prueba.
 *
 * - El SPEI es simulado; lo que sale de aquí es un pago real en testnet desde la «cuenta caliente» del servidor
 *   (MONGLI_TESTNET_SECRET), con memo de texto «mongli:<id de la orden>».
 * - Solo testnet: cualquier passphrase u Horizon distintos de los de testnet se rechazan, y también una llave
 *   cuya cuenta exista en mainnet (señal de que alguien pegó una llave real).
 * - Activo: USDC de prueba de Circle si el destino tiene trustline y el DEX de testnet tiene liquidez
 *   (path payment strict-receive pagando con XLM); si no, XLM de prueba con equivalencia simbólica.
 * - Topes por orden: 25 USDC o 50 XLM de prueba.
 * - Piso de la cuenta caliente (TREASURY_FLOOR_XLM): si Friendbot no la recarga y quedaría debajo del piso,
 *   respondemos 503 treasury_low sin enviar nada (la rampa, los pagos y los saldos reclamables).
 * - Idempotencia sin base: la transacción de cada liquidación crea también una «cuenta marcador» de 1 XLM de prueba
 *   cuya llave sale de HMAC(secreto de la cuenta caliente, id de la orden). Es el índice único de la orden:
 *   GET /accounts/{marcador} (404 = no se ha pagado) y su primera transacción es la nuestra. O(1): no depende de
 *   cuánta historia tenga la cuenta caliente ni del spam que le llegue, y la red rechaza un segundo pago de la misma
 *   orden (op_already_exists en el marcador). Los tokens v1 (emitidos antes del marcador) además recorren la historia
 *   buscando el memo, como antes. Encima: candado en memoria por orden y cola única de envíos.
 * - Tope GLOBAL por hora (rampa y pagos): se cuenta en Horizon con las transacciones de la cuenta caliente de la
 *   última hora, así que vale para todas las instancias. Si Horizon no responde o no alcanzamos a contar, 503 sin enviar.
 * - Una respuesta ambigua de Horizon (timeout, 5xx) no se reintenta a ciegas: consultamos el hash hasta que
 *   Horizon ya ingirió un ledger cerrado DESPUÉS de la ventana de la transacción (30 s); entonces ya no puede entrar.
 * - La búsqueda del memo falla CERRADA: si Horizon va atrasado, si la historia no alcanza a cubrir la orden
 *   (p. ej. spam de pagos entrantes a la cuenta caliente) o si otra instancia gastó la secuencia, no pagamos.
 *
 * Solo para el servidor. Todas las llamadas de red pasan por `deps.fetch` (las pruebas simulan Horizon).
 */

import { createHmac } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { Account, Asset, Keypair, Memo, Networks, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { deriveKey, isProduction } from "./apikeys";
import { cached } from "./cache";
import { ApiError } from "./http";
import { parseIdempotencyMemo } from "./idempotency";
import { orderIdFromMemo, orderMemo, SETTLEMENTS_PER_HOUR_GLOBAL, type OrderPayload } from "./orders";
import { FRIENDBOT, HORIZON } from "./stellar";

export const TESTNET_PASSPHRASE = Networks.TESTNET; // "Test SDF Network ; September 2015"
export const TESTNET_HORIZON = HORIZON.testnet;
/** USDC de prueba de Circle en testnet (developers.circle.com/stablecoins/usdc-contract-addresses). */
export const TESTNET_USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const SETTLEMENT_CAPS = { XLM: 50, USDC: 25 } as const;
/** Debajo de este saldo recargamos la cuenta caliente (Friendbot + merge de una cuenta temporal). */
export const REFILL_BELOW_XLM = 1_000;
/**
 * Piso de la cuenta caliente: ningún envío la deja debajo de esto. Si Friendbot no la recarga y el envío la dejaría
 * debajo, 503 treasury_low sin enviar nada. Protege la cuenta mientras alguien evalúa la API.
 */
export const TREASURY_FLOOR_XLM = 300;
export const TX_WINDOW_SEC = 30;
export const BASE_FEE_STROOPS = "10000";
export const HORIZON_TIMEOUT_MS = 8_000;
const FRIENDBOT_TIMEOUT_MS = 25_000;
/** Páginas de 200 registros que revisamos para la evidencia y para la idempotencia de los tokens v1 (sin marcador). */
export const MAX_PAGES = 10;
/** Saldo con el que se crea la cuenta marcador de cada orden (la reserva mínima de testnet). */
export const SETTLEMENT_MARKER_XLM = "1.0000000";
/** Ventana del tope global por hora. */
export const SEND_WINDOW_MS = 60 * 60_000;
/** Páginas de 200 transacciones que revisamos para contar los envíos de la última hora. Más allá: 503 sin enviar. */
export const SEND_WINDOW_MAX_PAGES = 10;
/** Antes de pagar, la historia de Horizon no puede ir más atrasada que esto (testnet cierra un ledger cada ~5 s). */
export const HISTORY_MAX_LAG_MS = 45_000;
/** Tras una respuesta ambigua, cuánto más allá de la ventana esperamos a que Horizon se ponga al día. */
export const AMBIGUOUS_GRACE_MS = 90_000;

export const explorerTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const explorerAccount = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;

/** 503 treasury_low: la cuenta caliente de testnet está debajo del piso y Friendbot no la recargó. No se envió nada. */
export const treasuryLow = () =>
  new ApiError(
    503,
    "treasury_low",
    `La cuenta de testnet de Mongli.mou está debajo de su piso de ${TREASURY_FLOOR_XLM} XLM de prueba y Friendbot no la recargó. No enviamos nada; intenta en unos minutos.`,
    { "Retry-After": "300" },
  );

/**
 * ¿Se puede enviar? Lee el saldo, recarga con Friendbot si está bajo y decide. Lanza treasury_low si el envío
 * dejaría la cuenta debajo del piso, y hot_account_empty si la cuenta no existe ni se pudo crear.
 */
export async function ensureTreasury(deps: SettlementDeps, hot: HotAccount, needXlm: number): Promise<HorizonAccount> {
  const acc = await loadAccount(deps, hot.horizon, hot.publicKey);
  const balance = acc ? xlmBalance(acc) : 0;
  if (acc && balance >= REFILL_BELOW_XLM && balance - needXlm >= TREASURY_FLOOR_XLM) return acc;
  const ok = await refill(deps, hot);
  const after = ok ? await loadAccount(deps, hot.horizon, hot.publicKey) : acc;
  if (!after) {
    throw new ApiError(503, "hot_account_empty", "La cuenta de testnet de Mongli.mou no existe todavía y Friendbot no respondió. Intenta en un minuto.");
  }
  if (xlmBalance(after) - needXlm < TREASURY_FLOOR_XLM) throw treasuryLow();
  return after;
}

/* ------------------------------------------------------------------ */
/* Dependencias                                                        */
/* ------------------------------------------------------------------ */

export type SettlementDeps = {
  fetch: typeof fetch;
  env: NodeJS.ProcessEnv;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** Guarda una llave generada en desarrollo (por omisión, en .env.local). */
  persistSecret: (secret: string) => Promise<void>;
};

async function appendToEnvLocal(secret: string): Promise<void> {
  const file = path.join(process.cwd(), ".env.local");
  let current = "";
  try {
    current = await readFile(file, "utf8");
  } catch {
    /* no existe todavía */
  }
  if (/^MONGLI_TESTNET_SECRET=/m.test(current)) return;
  const sep = current && !current.endsWith("\n") ? "\n" : "";
  await appendFile(
    file,
    `${sep}# Cuenta caliente de TESTNET de Stellar (generada en desarrollo; nunca uses una llave de mainnet)\nMONGLI_TESTNET_SECRET=${secret}\n`,
    { mode: 0o600 },
  );
}

export const defaultSettlementDeps: SettlementDeps = {
  fetch: (...args) => fetch(...args),
  env: process.env,
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  persistSecret: appendToEnvLocal,
};

/* ------------------------------------------------------------------ */
/* Configuración                                                       */
/* ------------------------------------------------------------------ */

export type SettlementConfig = { secret: string; publicKey: string; horizon: string; passphrase: string };
export type ConfigFailure = { ok: false; status: number; code: string; message: string };

const notConfigured = (message: string): ConfigFailure => ({ ok: false, status: 503, code: "not_configured", message });

/**
 * Lee y valida la configuración sin tocar la red. `missing` = no hay llave (en desarrollo se genera una).
 * MONGLI_STELLAR_NETWORK_PASSPHRASE y MONGLI_STELLAR_HORIZON_URL son opcionales y, si vienen, deben ser los de testnet.
 */
export function readSettlementConfig(env: Record<string, string | undefined>): ({ ok: true } & SettlementConfig) | (ConfigFailure & { missing?: true }) {
  const passphrase = env.MONGLI_STELLAR_NETWORK_PASSPHRASE?.trim() || TESTNET_PASSPHRASE;
  if (passphrase !== TESTNET_PASSPHRASE) {
    return notConfigured("La liquidación de prueba solo funciona en la testnet de Stellar: la passphrase configurada no es la de testnet.");
  }
  const horizon = (env.MONGLI_STELLAR_HORIZON_URL?.trim() || TESTNET_HORIZON).replace(/\/+$/, "");
  if (horizon !== TESTNET_HORIZON) {
    return notConfigured("La liquidación de prueba solo usa el Horizon de testnet (horizon-testnet.stellar.org).");
  }
  const secret = env.MONGLI_TESTNET_SECRET?.trim();
  if (!secret) {
    return { ...notConfigured("La liquidación en testnet no está configurada en este servidor (falta MONGLI_TESTNET_SECRET)."), missing: true };
  }
  if (!StrKey.isValidEd25519SecretSeed(secret)) {
    return notConfigured("MONGLI_TESTNET_SECRET no es una llave secreta de Stellar válida (S…).");
  }
  return { ok: true, secret, publicKey: Keypair.fromSecret(secret).publicKey(), horizon, passphrase };
}

/* ------------------------------------------------------------------ */
/* Horizon                                                             */
/* ------------------------------------------------------------------ */

export async function hget<T>(deps: SettlementDeps, url: string, timeoutMs = HORIZON_TIMEOUT_MS): Promise<{ status: number; data: T | null }> {
  let response: Response;
  try {
    response = await deps.fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json", "User-Agent": "mongli-mou-api/0.1" },
    });
  } catch {
    throw new ApiError(503, "horizon_unavailable", "Horizon de testnet no respondió. Intenta de nuevo en unos segundos.");
  }
  if (response.status === 404) return { status: 404, data: null };
  if (!response.ok) {
    throw new ApiError(503, "horizon_unavailable", `Horizon de testnet respondió HTTP ${response.status}. Intenta de nuevo en unos segundos.`);
  }
  try {
    return { status: response.status, data: (await response.json()) as T };
  } catch {
    throw new ApiError(503, "horizon_unavailable", "Horizon de testnet devolvió una respuesta que no es JSON.");
  }
}

export type HorizonBalance = {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  limit?: string;
  is_authorized?: boolean;
};
export type HorizonAccount = { id: string; sequence: string; balances: HorizonBalance[] };

export async function loadAccount(deps: SettlementDeps, horizon: string, id: string): Promise<HorizonAccount | null> {
  const { data } = await hget<HorizonAccount>(deps, `${horizon}/accounts/${encodeURIComponent(id)}`);
  return data;
}

export const xlmBalance = (a: HorizonAccount) => Number(a.balances.find((b) => b.asset_type === "native")?.balance ?? 0);

/** Espacio que le queda a la trustline de USDC de prueba; null = no tiene trustline (o no está autorizada). */
export function usdcRoom(a: HorizonAccount): number | null {
  const line = a.balances.find(
    (b) => b.asset_type === "credit_alphanum4" && b.asset_code === "USDC" && b.asset_issuer === TESTNET_USDC_ISSUER,
  );
  if (!line || line.is_authorized === false) return null;
  return Number(line.limit ?? 0) - Number(line.balance);
}

async function friendbot(deps: SettlementDeps, address: string): Promise<boolean> {
  try {
    const r = await deps.fetch(`${FRIENDBOT}/?addr=${encodeURIComponent(address)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(FRIENDBOT_TIMEOUT_MS),
    });
    await r.body?.cancel().catch(() => {});
    return r.ok;
  } catch {
    return false;
  }
}

export type SubmitResult =
  | { kind: "ok"; hash: string; ledger: number }
  | { kind: "rejected"; tx: string | null; ops: string[] }
  /**
   * Horizon respondió 503 o core dijo TRY_AGAIN_LATER: la red está ocupada y la transacción casi seguro no entró. Se
   * trata como un choque de secuencia (esperar y volver a armarla con la secuencia fresca); si de todos modos hubiera
   * entrado, la cuenta marcador hace que el reintento no pague dos veces.
   */
  | { kind: "busy"; detail: string }
  | { kind: "unknown"; detail: string };

/**
 * Espera máxima de la respuesta de Horizon al enviar un pago. Un ledger tarda ~5 s; si dos instancias chocan con la misma
 * secuencia, Horizon se queda callado hasta 30 s. Pasado este tiempo no se da por perdido: se pregunta por su hash.
 */
export const SUBMIT_WAIT_MS = 10_000;

export async function submitTx(deps: SettlementDeps, horizon: string, xdrB64: string, waitMs = TX_WINDOW_SEC * 1000): Promise<SubmitResult> {
  let response: Response;
  try {
    response = await deps.fetch(`${horizon}/transactions`, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(waitMs),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: `tx=${encodeURIComponent(xdrB64)}`,
    });
  } catch (err) {
    return { kind: "unknown", detail: err instanceof Error ? err.name : "network" };
  }
  let body: { hash?: string; ledger?: number; successful?: boolean; extras?: { result_codes?: { transaction?: string; operations?: string[] } } } = {};
  try {
    body = await response.json();
  } catch {
    /* cuerpo vacío o no JSON */
  }
  if (response.ok && typeof body.hash === "string") return { kind: "ok", hash: body.hash, ledger: Number(body.ledger ?? 0) };
  if (response.status === 400 && body.extras?.result_codes) {
    return { kind: "rejected", tx: body.extras.result_codes.transaction ?? null, ops: body.extras.result_codes.operations ?? [] };
  }
  if (response.status === 503 || JSON.stringify(body).includes("TRY_AGAIN_LATER")) return { kind: "busy", detail: `HTTP ${response.status}` };
  return { kind: "unknown", detail: `HTTP ${response.status}` };
}

/** Instante (ms) de cierre del último ledger que Horizon ya ingirió. Verifica también que sea la red de testnet. */
export async function historyClosedAt(deps: SettlementDeps, horizon: string): Promise<number> {
  const { data } = await hget<{ network_passphrase?: string; history_latest_ledger_closed_at?: string }>(deps, `${horizon}/`);
  if (data?.network_passphrase !== undefined && data.network_passphrase !== TESTNET_PASSPHRASE) {
    throw new ApiError(503, "not_configured", "El Horizon configurado no es de la testnet de Stellar.");
  }
  const at = Date.parse(data?.history_latest_ledger_closed_at ?? "");
  if (!Number.isFinite(at)) throw new ApiError(503, "horizon_unavailable", "Horizon de testnet no informó su último ledger. Intenta de nuevo en unos segundos.");
  return at;
}

/** Falla si la historia de Horizon no llega hasta `minMs`: buscar el memo ahí no sería confiable. */
async function requireHistory(deps: SettlementDeps, horizon: string, minMs: number, code: "horizon_lagging" | "settlement_pending"): Promise<void> {
  const at = await historyClosedAt(deps, horizon);
  if (at >= minMs) return;
  throw new ApiError(
    503,
    code,
    code === "settlement_pending"
      ? "El envío anterior de esta orden todavía no se confirma en Horizon de testnet. Consulta el estado en un minuto: no se pagará dos veces."
      : "Horizon de testnet va atrasado y no podemos confirmar que esta orden no se haya pagado ya. Intenta en un minuto.",
    { "Retry-After": "30" },
  );
}

/* ------------------------------------------------------------------ */
/* Cuenta caliente                                                     */
/* ------------------------------------------------------------------ */

export type HotAccount = SettlementConfig & { generated: boolean };

let hotPromise: Promise<HotAccount> | null = null;

async function resolveHotAccount(deps: SettlementDeps): Promise<HotAccount> {
  const cfg = readSettlementConfig(deps.env);
  let hot: HotAccount;
  if (cfg.ok) {
    hot = { secret: cfg.secret, publicKey: cfg.publicKey, horizon: cfg.horizon, passphrase: cfg.passphrase, generated: false };
  } else if ("missing" in cfg && cfg.missing && !isProduction(deps.env)) {
    // Desarrollo: generamos una cuenta de testnet, la fondeamos y la guardamos en .env.local (sin imprimirla).
    const kp = Keypair.random();
    if (!(await friendbot(deps, kp.publicKey()))) {
      throw new ApiError(503, "friendbot_unavailable", "No pudimos fondear la cuenta de testnet con Friendbot. Intenta de nuevo en un minuto.");
    }
    await deps.persistSecret(kp.secret());
    deps.env.MONGLI_TESTNET_SECRET = kp.secret();
    hot = { secret: kp.secret(), publicKey: kp.publicKey(), horizon: TESTNET_HORIZON, passphrase: TESTNET_PASSPHRASE, generated: true };
  } else {
    throw new ApiError(cfg.status, cfg.code, cfg.message);
  }

  // Una llave cuya cuenta existe en MAINNET no se usa: es la señal de que alguien pegó una llave real.
  try {
    const r = await deps.fetch(`${HORIZON.mainnet}/accounts/${hot.publicKey}`, { cache: "no-store", signal: AbortSignal.timeout(HORIZON_TIMEOUT_MS) });
    await r.body?.cancel().catch(() => {});
    if (r.status === 200) {
      throw new ApiError(
        503,
        "mainnet_account_rejected",
        "La cuenta configurada existe en mainnet. Por seguridad la liquidación de prueba solo usa llaves exclusivas de testnet.",
      );
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    /* mainnet no respondió: no bloquea (la firma con la passphrase de testnet no sirve en mainnet). */
  }
  return hot;
}

/** Cuenta caliente validada (una vez por proceso; si falla, el siguiente intento vuelve a probar). */
export function getHotAccount(deps: SettlementDeps = defaultSettlementDeps): Promise<HotAccount> {
  const current = readSettlementConfig(deps.env);
  const p = hotPromise;
  // Configuración inválida (p. ej. alguien cambió la passphrase a mainnet con el servidor corriendo): no usamos la
  // cuenta en caché, validamos de nuevo (y falla). «Falta la llave» sí reutiliza la que se está generando en desarrollo.
  if (p && !current.ok && !("missing" in current && current.missing)) return fresh();
  if (p) return p.then((h) => (current.ok && current.publicKey !== h.publicKey ? fresh() : h));
  return fresh();
  function fresh() {
    const next = resolveHotAccount(deps);
    hotPromise = next;
    next.catch(() => {
      if (hotPromise === next) hotPromise = null;
    });
    return next;
  }
}

/** Recarga con Friendbot: fondea una cuenta temporal y la fusiona (account merge) con la caliente (~10,000 XLM). */
export async function refill(deps: SettlementDeps, hot: HotAccount): Promise<boolean> {
  const exists = await loadAccount(deps, hot.horizon, hot.publicKey);
  if (!exists) return friendbot(deps, hot.publicKey); // testnet se reinició: Friendbot crea la cuenta de nuevo.
  const tmp = Keypair.random();
  if (!(await friendbot(deps, tmp.publicKey()))) return false;
  const tmpAcc = await loadAccount(deps, hot.horizon, tmp.publicKey());
  if (!tmpAcc) return false;
  const tx = new TransactionBuilder(new Account(tmp.publicKey(), tmpAcc.sequence), {
    fee: BASE_FEE_STROOPS,
    networkPassphrase: TESTNET_PASSPHRASE,
    timebounds: { minTime: 0, maxTime: Math.floor(deps.now() / 1000) + TX_WINDOW_SEC },
  })
    .addOperation(Operation.accountMerge({ destination: hot.publicKey }))
    .addMemo(Memo.text("mongli:refill"))
    .build();
  tx.sign(tmp);
  const r = await submitTx(deps, hot.horizon, tx.toXDR());
  return r.kind === "ok";
}

/* ------------------------------------------------------------------ */
/* Liquidaciones registradas en Horizon                                */
/* ------------------------------------------------------------------ */

export type Settlement = {
  orderId: string;
  memo: string;
  hash: string;
  ledger: number | null;
  createdAt: string;
  to: string;
  asset: "XLM" | "USDC";
  amount: string;
  /** XLM gastados en el DEX cuando se entregó USDC. */
  sourceAmountXlm: string | null;
  explorerUrl: string;
};

type HorizonPayment = {
  type: string;
  created_at: string;
  transaction_hash: string;
  transaction_successful?: boolean;
  from?: string;
  to?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_amount?: string;
  transaction?: { memo?: string; memo_type?: string; ledger?: number; successful?: boolean };
};
type PaymentsPage = { _links?: { next?: { href?: string } }; _embedded?: { records?: HorizonPayment[] } };

/** Convierte un registro de /payments en liquidación nuestra; null si no lo es. */
export function toSettlement(r: HorizonPayment, hot: string): Settlement | null {
  if (r.from !== hot || !r.to || !r.amount) return null;
  if (r.type !== "payment" && r.type !== "path_payment_strict_receive" && r.type !== "path_payment_strict_send") return null;
  if (r.transaction_successful === false || r.transaction?.successful === false) return null;
  if (r.transaction?.memo_type !== "text") return null;
  const orderId = orderIdFromMemo(r.transaction.memo);
  if (!orderId) return null;
  let asset: "XLM" | "USDC";
  if (r.asset_type === "native") asset = "XLM";
  else if (r.asset_code === "USDC" && r.asset_issuer === TESTNET_USDC_ISSUER) asset = "USDC";
  else return null;
  return {
    orderId,
    memo: r.transaction.memo as string,
    hash: r.transaction_hash,
    ledger: r.transaction.ledger ?? null,
    createdAt: r.created_at,
    to: r.to,
    asset,
    amount: r.amount,
    sourceAmountXlm: r.type === "payment" ? null : (r.source_amount ?? null),
    explorerUrl: explorerTx(r.transaction_hash),
  };
}

/**
 * Recorre los pagos de la cuenta caliente (más nuevos primero) con su transacción.
 * `stop` corta el recorrido (por ejemplo, al encontrar el memo o al pasar la fecha de la orden).
 */
async function walkPayments(
  deps: SettlementDeps,
  hot: HotAccount,
  visit: (r: HorizonPayment) => "continue" | "stop",
  maxPages = MAX_PAGES,
): Promise<{ scanned: number; complete: boolean }> {
  let url: string | null = `${hot.horizon}/accounts/${hot.publicKey}/payments?order=desc&limit=200&join=transactions`;
  let scanned = 0;
  for (let page = 0; page < maxPages && url; page++) {
    const { data }: { data: PaymentsPage | null } = await hget<PaymentsPage>(deps, url);
    const records = data?._embedded?.records ?? [];
    for (const r of records) {
      scanned++;
      if (visit(r) === "stop") return { scanned, complete: true };
    }
    if (records.length < 200) return { scanned, complete: true };
    const next: string | undefined = data?._links?.next?.href;
    // Solo seguimos enlaces del mismo Horizon de testnet. Si el enlace es ajeno o falta, la historia NO está completa.
    if (typeof next !== "string" || !next.startsWith(`${hot.horizon}/`)) return { scanned, complete: false };
    url = next;
  }
  return { scanned, complete: false };
}

type HorizonTx = { hash: string; source_account?: string; memo?: string; memo_type?: string; successful?: boolean; created_at: string };
type TxPage = { _links?: { next?: { href?: string } }; _embedded?: { records?: HorizonTx[] } };

/** Cuenta marcador de una orden: determinista, pero imposible de calcular sin el secreto de la cuenta caliente. */
export function settlementMarker(hotSecret: string, orderId: string): string {
  const seed = createHmac("sha256", deriveKey(hotSecret, "ramp-marker:v1")).update(orderId).digest();
  return Keypair.fromRawEd25519Seed(seed).publicKey();
}

const HASH_RE = /^[0-9a-f]{64}$/;

const lookupIncomplete = (message: string) => new ApiError(503, "settlement_lookup_incomplete", message, { "Retry-After": "60" });

/** Lee el pago de una transacción nuestra con el memo de la orden; 503 si existe pero no reconocemos su pago. */
async function settlementFromHash(hash: string, memo: string, hot: HotAccount, deps: SettlementDeps): Promise<Settlement> {
  const { data } = await hget<PaymentsPage>(deps, `${hot.horizon}/transactions/${hash}/operations?limit=10&join=transactions`);
  for (const r of data?._embedded?.records ?? []) {
    const s = toSettlement(r, hot.publicKey);
    if (s && s.memo === memo) return s;
  }
  // La transacción con nuestro memo existe pero no reconocemos su operación: nunca la tratamos como «no pagada».
  throw lookupIncomplete("Encontramos la transacción de esta orden en Horizon pero no pudimos leer su pago. Intenta más tarde.");
}

/**
 * Búsqueda O(1) por la cuenta marcador: GET /accounts/{marcador} (404 = no se ha pagado) y su PRIMERA transacción
 * (orden asc), que es la que la creó junto con el pago. Falla CERRADA: si el marcador existe pero su primera
 * transacción no es nuestra con el memo de la orden, 503 sin pagar.
 */
async function findSettlementByMarker(orderId: string, hot: HotAccount, deps: SettlementDeps): Promise<Settlement | null> {
  const marker = settlementMarker(hot.secret, orderId);
  const { data: acc } = await hget<{ id?: string }>(deps, `${hot.horizon}/accounts/${marker}`);
  if (!acc) return null;
  const { data } = await hget<TxPage>(deps, `${hot.horizon}/accounts/${marker}/transactions?order=asc&limit=1`);
  const first = data?._embedded?.records?.[0];
  const memo = orderMemo(orderId);
  if (
    first &&
    first.source_account === hot.publicKey &&
    first.successful !== false &&
    first.memo_type === "text" &&
    first.memo === memo &&
    HASH_RE.test(first.hash)
  ) {
    return settlementFromHash(first.hash, memo, hot, deps);
  }
  throw lookupIncomplete(
    "La cuenta marcador de esta orden ya existe, pero Horizon de testnet todavía no muestra su pago. Por seguridad no enviamos nada; intenta en un minuto.",
  );
}

/**
 * Busca la liquidación de una orden.
 * - Primero por su cuenta marcador: O(1), no depende del tamaño de la historia ni del spam de pagos entrantes.
 * - Tokens v2: el marcador es la única fuente; 404 = no se ha pagado. Todo pago de una orden v2 lleva marcador: el
 *   código anterior (sin marcador) rechaza los tokens v2, así que no puede pagarlos durante un despliegue.
 * - Tokens v1 (emitidos antes del marcador; se consultan hasta 30 días): sin marcador, además se recorre la historia
 *   buscando el memo, como antes (findSettlementInHistory).
 */
export async function findSettlement(
  order: Pick<OrderPayload, "id" | "iat" | "v">,
  hot: HotAccount,
  deps: SettlementDeps = defaultSettlementDeps,
): Promise<Settlement | null> {
  const byMarker = await findSettlementByMarker(order.id, hot, deps);
  if (byMarker || order.v === 2) return byMarker;
  return findSettlementInHistory(order, hot, deps);
}

/* Caché por orden de las búsquedas de liquidación (para las consultas de estado: GET /ramp/orders/{id} y el «¿ya
   está liquidada?» de simulate-deposit). Una liquidación no cambia: se recuerda mucho. «No está» cambia en cuanto
   alguien liquida: se recuerda poco. Un «expired» definitivo tampoco cambia. settleOnce NO usa esta caché: antes de
   pagar siempre busca en Horizon. */
export const SETTLEMENT_HIT_TTL_MS = 10 * 60_000;
export const SETTLEMENT_MISS_TTL_MS = 5_000;
const LOOKUP_CACHE_MAX = 2_000;
type LookupEntry = { value: Settlement | null; final: boolean; until: number };
const settlementLookups = new Map<string, LookupEntry>();
const lookupKey = (hot: Pick<HotAccount, "publicKey">, orderId: string) => `${hot.publicKey}:${orderId}`;

function rememberLookup(key: string, value: Settlement | null, final: boolean, now: number): void {
  // Una búsqueda que empezó antes de que esta instancia liquidara (o antes de que la orden venciera de forma
  // definitiva) y terminó después no debe pisar lo que ya se sabe: un pago nunca vuelve a «no está», y un «expired»
  // definitivo no vuelve a ser un «no está» provisional.
  if (!value) {
    const known = freshLookup(key, now);
    if (known && (known.value || (known.final && !final))) return;
  }
  settlementLookups.delete(key);
  if (settlementLookups.size >= LOOKUP_CACHE_MAX) {
    const oldest = settlementLookups.keys().next().value;
    if (oldest !== undefined) settlementLookups.delete(oldest);
  }
  settlementLookups.set(key, { value, final, until: now + (value || final ? SETTLEMENT_HIT_TTL_MS : SETTLEMENT_MISS_TTL_MS) });
}

function freshLookup(key: string, now: number): LookupEntry | null {
  const hit = settlementLookups.get(key);
  if (!hit) return null;
  if (hit.until > now) return hit;
  settlementLookups.delete(key);
  return null;
}

export type LookupOptions = {
  /** Se llama justo antes de consultar Horizon (no con un acierto de la caché): el límite por IP de consultas de estado. */
  beforeNetwork?: () => void;
  /** false = un «no está» guardado no sirve (hace falta una búsqueda nueva, p. ej. con la orden vencida). */
  allowCachedMiss?: boolean;
};

/** findSettlement con la caché por orden (positiva larga, negativa corta). Los errores no se guardan. */
export async function findSettlementCached(
  order: Pick<OrderPayload, "id" | "iat" | "v">,
  hot: HotAccount,
  deps: SettlementDeps = defaultSettlementDeps,
  opts: LookupOptions = {},
): Promise<Settlement | null> {
  const key = lookupKey(hot, order.id);
  const hit = freshLookup(key, deps.now());
  if (hit?.value) return hit.value;
  if (hit && !hit.final && opts.allowCachedMiss !== false) return null;
  opts.beforeNetwork?.();
  const found = await findSettlement(order, hot, deps);
  rememberLookup(key, found, false, deps.now());
  return found;
}

/** Anota una liquidación confirmada (la que acaba de salir o la que encontró settleOnce) en la caché de estado. */
function noteSettlement(hot: HotAccount, s: Settlement, now: number): void {
  rememberLookup(lookupKey(hot, s.orderId), s, false, now);
}

/**
 * Búsqueda anterior, solo para tokens v1: recorre las TRANSACCIONES de la cuenta caliente buscando el memo.
 * - Transacciones y no pagos: un atacante que manda spam de pagos mete hasta 100 operaciones por transacción.
 * - Deja de buscar al llegar a transacciones anteriores a la orden.
 * - Falla CERRADA: si revisamos MAX_PAGES páginas (~2,000 transacciones) sin llegar a la fecha de la orden, lanza 503
 *   en vez de responder «no se ha pagado» (eso permitiría pagar dos veces).
 */
export async function findSettlementInHistory(
  order: Pick<OrderPayload, "id" | "iat">,
  hot: HotAccount,
  deps: SettlementDeps = defaultSettlementDeps,
): Promise<Settlement | null> {
  const memo = orderMemo(order.id);
  const since = (order.iat - 5 * 60) * 1000;
  let hash: string | null = null;
  let url: string | null = `${hot.horizon}/accounts/${hot.publicKey}/transactions?order=desc&limit=200`;
  let complete = false;
  for (let page = 0; page < MAX_PAGES && url && !complete; page++) {
    const { data }: { data: TxPage | null } = await hget<TxPage>(deps, url);
    const records = data?._embedded?.records ?? [];
    for (const r of records) {
      if (Date.parse(r.created_at) < since) {
        complete = true;
        break;
      }
      if (r.source_account === hot.publicKey && r.successful !== false && r.memo_type === "text" && r.memo === memo && HASH_RE.test(r.hash)) {
        hash = r.hash;
        complete = true;
        break;
      }
    }
    if (complete) break;
    if (records.length < 200) {
      complete = true;
      break;
    }
    const next: string | undefined = data?._links?.next?.href;
    url = typeof next === "string" && next.startsWith(`${hot.horizon}/`) ? next : null;
  }
  if (!complete) {
    throw lookupIncomplete(
      "La cuenta de liquidación tiene demasiados movimientos recientes y no pudimos confirmar en Horizon que esta orden no se haya pagado. Por seguridad no enviamos nada; intenta más tarde.",
    );
  }
  return hash ? settlementFromHash(hash, memo, hot, deps) : null;
}

/* ------------------------------------------------------------------ */
/* Tope global por hora (todas las instancias)                         */
/* ------------------------------------------------------------------ */

/** Qué cuenta contra cada tope: liquidaciones de la rampa, o pagos y saldos reclamables. */
export type SendKind = "ramp" | "movement";

/** Envíos de ESTA instancia por si Horizon todavía no los muestra: hash → tipo e instante (ms). */
const recentSends = new Map<string, { kind: SendKind; at: number }>();

/** Anota un envío que pudo entrar a la red (respuesta ok o ambigua) para el conteo global. */
export function noteSend(kind: SendKind, hash: string, at: number): void {
  recentSends.set(hash, { kind, at });
  for (const [h, v] of recentSends) if (v.at < at - SEND_WINDOW_MS) recentSends.delete(h);
}

/** ¿La transacción es un envío nuestro, y de qué tipo? (cuenta de origen y marca en el memo). */
/** ¿Esta instancia envió algo (rampa o pagos) en los últimos `withinMs`? Indicio de una transacción propia que puede
 *  seguir en la cola de core. */
export function recentlySent(now: number, withinMs = RECENT_SEND_MS): boolean {
  for (const v of recentSends.values()) if (v.at >= now - withinMs) return true;
  return false;
}
/** Ventana de recentlySent: una transacción pendiente en core no dura más que unos pocos ledgers. */
export const RECENT_SEND_MS = 30_000;

function sendKindOf(r: HorizonTx, hot: string): SendKind | null {
  if (r.source_account !== hot || r.successful === false) return null;
  if (r.memo_type === "text") return orderIdFromMemo(r.memo) ? "ramp" : null;
  if (r.memo_type === "hash") return parseIdempotencyMemo(r.memo) ? "movement" : null;
  return null;
}

const GLOBAL_TEXT: Record<SendKind, { code: string; what: string }> = {
  ramp: { code: "settlement_limited", what: "liquidaciones de prueba" },
  movement: { code: "payment_limited", what: "pagos de prueba" },
};

const globalUnavailable = (detail: string) =>
  new ApiError(
    503,
    "global_limit_unavailable",
    `No pudimos confirmar en Horizon de testnet cuántos envíos hubo en la última hora (${detail}), así que no enviamos nada. Intenta en un minuto.`,
    { "Retry-After": "30" },
  );

/** Cuánto se reutiliza una lectura de Horizon para el tope global. Los envíos de esta instancia posteriores a la
 *  lectura se suman desde recentSends, así que el conteo sigue exacto para esta instancia. */
export const GLOBAL_COUNT_TTL_MS = 15_000;

type SendCount = {
  /** Instante (ms) de la lectura. */
  at: number;
  /** Hashes de la ventana que ya se vieron en Horizon (para no contarlos dos veces con recentSends). */
  seen: Set<string>;
  /** Envíos nuestros de la última hora vistos en Horizon, por tipo (instantes en ms). */
  times: Record<SendKind, number[]>;
  /** false = la historia de la última hora no cupo en SEND_WINDOW_MAX_PAGES páginas (p. ej. spam entrante). */
  complete: boolean;
};

let lastCount: { key: string; count: SendCount } | null = null;

/** Lee en Horizon los envíos nuestros de la última hora (los dos tipos a la vez). Lanza 503 si Horizon no responde. */
async function countSends(deps: SettlementDeps, hot: HotAccount): Promise<SendCount> {
  const now = deps.now();
  const key = `${hot.horizon}|${hot.publicKey}`;
  if (lastCount && lastCount.key === key && now - lastCount.count.at >= 0 && now - lastCount.count.at < GLOBAL_COUNT_TTL_MS) {
    return lastCount.count;
  }
  const since = now - SEND_WINDOW_MS;
  const count: SendCount = { at: now, seen: new Set(), times: { ramp: [], movement: [] }, complete: false };
  let url: string | null = `${hot.horizon}/accounts/${hot.publicKey}/transactions?order=desc&limit=200`;
  try {
    for (let page = 0; page < SEND_WINDOW_MAX_PAGES && url && !count.complete; page++) {
      const { data }: { data: TxPage | null } = await hget<TxPage>(deps, url);
      const records = data?._embedded?.records ?? [];
      for (const r of records) {
        const at = Date.parse(r.created_at);
        if (!Number.isFinite(at)) throw globalUnavailable("Horizon devolvió una transacción sin fecha");
        if (at < since) {
          count.complete = true;
          break;
        }
        count.seen.add(r.hash);
        const kind = sendKindOf(r, hot.publicKey);
        if (kind) count.times[kind].push(at);
      }
      if (records.length < 200) count.complete = true;
      if (count.complete) break;
      const next: string | undefined = data?._links?.next?.href;
      url = typeof next === "string" && next.startsWith(`${hot.horizon}/`) ? next : null;
    }
  } catch (err) {
    if (err instanceof ApiError && err.code === "global_limit_unavailable") throw err;
    throw globalUnavailable("Horizon no respondió");
  }
  lastCount = { key, count };
  return count;
}

/**
 * Tope GLOBAL por hora, el mismo para todas las instancias: cuenta en Horizon las transacciones de la cuenta caliente
 * de la última hora con nuestra marca (memo «mongli:onr_test_…» = rampa; memo hash de idempotencia = pagos y saldos
 * reclamables), más los envíos de esta instancia que Horizon todavía no muestra. 429 si ya se llegó a `limit`.
 * - Si Horizon no responde: falla CERRADA, 503 global_limit_unavailable sin enviar nada.
 * - Si la historia de la última hora no cabe en SEND_WINDOW_MAX_PAGES páginas (spam entrante: Horizon lista también
 *   las transacciones de terceros hacia la cuenta), NO se bloquea el servicio: cuenta lo que sí vio (envíos nuestros
 *   seguros dentro de la hora) más los de esta instancia. En ese caso el tope puede quedar corto entre instancias,
 *   como antes de contarlo en Horizon; los topes por envío y por app siguen igual.
 * - La lectura se reutiliza GLOBAL_COUNT_TTL_MS para no recorrer Horizon en cada envío dentro de la cola.
 *
 * Se llama dentro de la cola `serial`, justo antes de firmar. Dos instancias que cuentan al mismo tiempo pueden pasarse
 * del tope por lo que tengan en vuelo (como mucho un envío por instancia, más lo de los últimos GLOBAL_COUNT_TTL_MS).
 */
export async function requireGlobalRoom(kind: SendKind, limit: number, deps: SettlementDeps, hot: HotAccount): Promise<void> {
  const now = deps.now();
  const since = now - SEND_WINDOW_MS;
  const count = await countSends(deps, hot);
  const times = count.times[kind].filter((t) => t >= since);
  for (const [h, v] of recentSends) if (v.kind === kind && v.at >= since && !count.seen.has(h)) times.push(v.at);
  if (times.length < limit) return;
  // Vuelve a haber cupo cuando el envío número `limit` (contando desde el más nuevo) sale de la ventana.
  times.sort((a, b) => b - a);
  const retry = Math.max(60, Math.ceil((times[limit - 1] + SEND_WINDOW_MS - now) / 1000));
  const { code, what } = GLOBAL_TEXT[kind];
  throw new ApiError(429, code, `La beta llegó a su límite de ${limit} ${what} por hora. Intenta en ${Math.ceil(retry / 60)} min.`, {
    "Retry-After": String(retry),
  });
}

export type Evidence = {
  account: string;
  network: "testnet";
  horizon: string;
  explorerAccountUrl: string;
  total: number;
  /** false = hay más historia de la que revisamos (el total es un mínimo). */
  complete: boolean;
  scanned: number;
  totals: { XLM: string; USDC: string };
  items: Settlement[];
  updatedAt: string;
};

/** Últimas liquidaciones de la cuenta caliente (caché de 15 s). */
export function getEvidence(limit = 25, deps: SettlementDeps = defaultSettlementDeps): Promise<Evidence> {
  return cached(`evidence:${limit}`, 15_000, async () => {
    const hot = await getHotAccount(deps);
    const items: Settlement[] = [];
    let total = 0;
    const sums = { XLM: 0, USDC: 0 };
    const { scanned, complete } = await walkPayments(deps, hot, (r) => {
      const s = toSettlement(r, hot.publicKey);
      if (s) {
        total++;
        sums[s.asset] += Number(s.amount);
        if (items.length < limit) items.push(s);
      }
      return "continue";
    });
    return {
      account: hot.publicKey,
      network: "testnet",
      horizon: hot.horizon,
      explorerAccountUrl: explorerAccount(hot.publicKey),
      total,
      complete,
      scanned,
      totals: { XLM: sums.XLM.toFixed(7), USDC: sums.USDC.toFixed(7) },
      items,
      updatedAt: new Date(deps.now()).toISOString(),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Plan de liquidación                                                 */
/* ------------------------------------------------------------------ */

export type FallbackReason = "asset_xlm" | "no_trustline" | "no_liquidity" | "usdc_rejected";

export type SettlementPlan =
  | { asset: "USDC"; amount: string; sendMax: string; path: Asset[]; capped: boolean; fallback: null }
  | { asset: "XLM"; amount: string; capped: boolean; fallback: FallbackReason };

const floor7 = (n: number) => (Math.floor(n * 1e7 + 1e-6) / 1e7).toFixed(7);
const ceil7 = (n: number) => (Math.ceil(n * 1e7 - 1e-6) / 1e7).toFixed(7);

/** Monto simbólico en XLM de prueba: lo que dijo la cotización (o su equivalente al precio del DEX de mainnet), con tope. */
export function xlmPlan(order: Pick<OrderPayload, "asset" | "amountOut" | "xlmPerUsdc">, fallback: FallbackReason): SettlementPlan {
  const wanted = order.asset === "XLM" ? order.amountOut : order.amountOut * (order.xlmPerUsdc ?? 0);
  const base = wanted > 0 ? wanted : SETTLEMENT_CAPS.XLM;
  const amount = Math.max(0.0000001, Math.min(SETTLEMENT_CAPS.XLM, base));
  return { asset: "XLM", amount: floor7(amount), capped: base > SETTLEMENT_CAPS.XLM, fallback };
}

type PathsPage = {
  _embedded?: { records?: { source_asset_type: string; source_amount: string; path: { asset_type: string; asset_code?: string; asset_issuer?: string }[] }[] };
};

export async function planSettlement(
  order: Pick<OrderPayload, "asset" | "amountOut" | "xlmPerUsdc">,
  dest: HorizonAccount,
  hot: HotAccount,
  deps: SettlementDeps = defaultSettlementDeps,
): Promise<SettlementPlan> {
  if (order.asset === "XLM") return xlmPlan(order, "asset_xlm");
  const usdc = Math.min(SETTLEMENT_CAPS.USDC, order.amountOut);
  const destAmount = (Math.floor(usdc * 100) / 100).toFixed(2);
  const room = usdcRoom(dest);
  if (room === null || room < Number(destAmount)) return xlmPlan(order, "no_trustline");

  const params = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: "USDC",
    destination_asset_issuer: TESTNET_USDC_ISSUER,
    destination_amount: destAmount,
  });
  let best: { source_amount: string; path: Asset[] } | null = null;
  try {
    const { data } = await hget<PathsPage>(deps, `${hot.horizon}/paths/strict-receive?${params}`);
    for (const r of data?._embedded?.records ?? []) {
      if (r.source_asset_type !== "native") continue;
      if (!best || Number(r.source_amount) < Number(best.source_amount)) {
        best = {
          source_amount: r.source_amount,
          path: r.path.map((a) => (a.asset_type === "native" ? Asset.native() : new Asset(a.asset_code as string, a.asset_issuer as string))),
        };
      }
    }
  } catch {
    best = null;
  }
  if (!best) return xlmPlan(order, "no_liquidity");
  const sendMax = Number(best.source_amount) * 1.05;
  if (!(sendMax > 0) || sendMax > SETTLEMENT_CAPS.XLM) return xlmPlan(order, "no_liquidity");
  return { asset: "USDC", amount: destAmount, sendMax: ceil7(sendMax), path: best.path, capped: order.amountOut > SETTLEMENT_CAPS.USDC, fallback: null };
}

/* ------------------------------------------------------------------ */
/* Liquidar                                                            */
/* ------------------------------------------------------------------ */

export type SettleResult = { settlement: Settlement; reused: boolean; plan: SettlementPlan | null };

const inflight = new Map<string, Promise<SettleResult>>();
/** Órdenes cuyo último envío quedó sin confirmar: id → maxTime (s) de esa transacción. Con tope (salen las más viejas). */
const pending = new Map<string, number>();
const PENDING_MAX = 1_000;

function markPending(orderId: string, maxTime: number): void {
  pending.delete(orderId);
  pending.set(orderId, maxTime);
  while (pending.size > PENDING_MAX) {
    const oldest = pending.keys().next().value;
    if (oldest === undefined) break;
    pending.delete(oldest);
  }
}

/** Olvida el envío ambiguo de una orden (simulate-deposit ya decidió que venció de forma definitiva y no hay pago). */
export function clearPendingSend(orderId: string): void {
  pending.delete(orderId);
}

/* Errores de settleOrder con los que este intento no envió nada que pudiera entrar a la red. Se marca el objeto del
   error (dos clics que comparten el envío comparten el error). */
const nothingSent = new WeakSet<object>();
/* Errores de settleOrder con los que este intento SÍ envió algo que pudo entrar (ok, ambiguo u ocupado sin descartar). */
const maybeSent = new WeakSet<object>();
/* Rechazos de la red que no dependen del cliente (secuencia o comisión que siguieron chocando, envío ambiguo que ya no
   puede entrar): el error es nuestro o de la red, no de la orden. */
const transientRejection = new WeakSet<object>();

/** ¿Este error de settleOrder salió sin que se enviara nada que pudiera entrar a la red? */
export function sentNothing(err: unknown): boolean {
  return typeof err === "object" && err !== null && nothingSent.has(err);
}

/** ¿Este error de settleOrder salió después de enviar algo que pudo entrar a la red? (el webhook no debe perderse). */
export function mayHaveSent(err: unknown): boolean {
  return typeof err === "object" && err !== null && maybeSent.has(err);
}

/**
 * Fallas del servidor o pasajeras (no las causa el cliente): con ellas, si nada salió, el cupo por IP se devuelve.
 * Las que causa el cliente (destination_not_found, invalid_destination, settlement_failed por un rechazo definitivo de
 * la orden) NO están: se repiten tal cual en cada reintento, y cada intento cuesta varias GET a Horizon dentro de la
 * cola serial que comparten liquidaciones y pagos.
 */
export const SERVER_FAILURE_CODES: ReadonlySet<string> = new Set([
  "treasury_low",
  "hot_account_empty",
  "horizon_lagging",
  "horizon_unavailable",
  "friendbot_unavailable",
  "global_limit_unavailable",
  "settlement_limited",
  "settlement_pending",
  "settlement_lookup_incomplete",
  "order_expired",
  "not_configured",
]);

/** ¿El cupo por IP de simulate-deposit se devuelve con este error? Solo si nada salió y la falla no es del cliente. */
export function quotaRefundable(err: unknown): boolean {
  if (!sentNothing(err)) return false;
  if (!(err instanceof ApiError)) return true; // error inesperado nuestro
  return SERVER_FAILURE_CODES.has(err.code) || transientRejection.has(err);
}

function transient(err: ApiError): ApiError {
  transientRejection.add(err);
  return err;
}
let queue: Promise<unknown> = Promise.resolve();

/**
 * Un envío a la vez por proceso: evita choques de número de secuencia y dobles pagos.
 * La comparten la rampa y los pagos (payments.ts): todos firman con la misma cuenta caliente.
 */
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

export function isSettling(orderId: string): boolean {
  return inflight.has(orderId);
}

/** ¿Un envío de esta orden quedó ambiguo en ESTA instancia y todavía no se confirma (ni se descarta) en Horizon? */
export function hasPendingSend(orderId: string): boolean {
  return pending.has(orderId);
}

/** Solo para pruebas. */
export function resetSettlementState(): void {
  inflight.clear();
  pending.clear();
  settlementLookups.clear();
  recentSends.clear();
  lastCount = null;
  hotPromise = null;
  queue = Promise.resolve();
}

function buildTx(hot: HotAccount, sequence: string, order: OrderPayload, plan: SettlementPlan, nowMs: number) {
  // Nunca después del vencimiento de la orden: así ningún pago puede entrar a la red pasado `exp` y «expired» es final.
  const maxTime = Math.min(Math.floor(nowMs / 1000) + TX_WINDOW_SEC, order.exp);
  const builder = new TransactionBuilder(new Account(hot.publicKey, sequence), {
    fee: BASE_FEE_STROOPS,
    networkPassphrase: TESTNET_PASSPHRASE,
    timebounds: { minTime: 0, maxTime },
  });
  if (plan.asset === "USDC") {
    builder.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: plan.sendMax,
        destination: order.dest,
        destAsset: new Asset("USDC", TESTNET_USDC_ISSUER),
        destAmount: plan.amount,
        path: plan.path,
      }),
    );
  } else {
    builder.addOperation(Operation.payment({ destination: order.dest, asset: Asset.native(), amount: plan.amount }));
  }
  // Siempre al final: la cuenta marcador hace única la orden en la red (op_already_exists si se intenta pagar otra vez).
  builder.addOperation(Operation.createAccount({ destination: settlementMarker(hot.secret, order.id), startingBalance: SETTLEMENT_MARKER_XLM }));
  const tx = builder.addMemo(Memo.text(orderMemo(order.id))).build();
  tx.sign(Keypair.fromSecret(hot.secret));
  return { xdr: tx.toXDR(), hash: Buffer.from(tx.hash()).toString("hex"), maxTime };
}

function settlementFromPlan(order: OrderPayload, plan: SettlementPlan, hash: string, ledger: number | null, nowMs: number): Settlement {
  return {
    orderId: order.id,
    memo: orderMemo(order.id),
    hash,
    ledger,
    createdAt: new Date(nowMs).toISOString(),
    to: order.dest,
    asset: plan.asset,
    amount: plan.amount,
    sourceAmountXlm: null,
    explorerUrl: explorerTx(hash),
  };
}

const USDC_OP_FAILURES = new Set([
  "op_no_trust",
  "op_not_authorized",
  "op_line_full",
  "op_too_few_offers",
  "op_over_source_max",
  "op_offer_cross_self",
  "op_no_issuer",
]);

/** Espera (hasta ~20 s) a que Horizon muestre la cuenta caliente con secuencia >= `seq`. */
export async function waitForSequence(deps: SettlementDeps, hot: HotAccount, seq: bigint): Promise<void> {
  const until = deps.now() + 20_000;
  for (;;) {
    const acc = await loadAccount(deps, hot.horizon, hot.publicKey);
    if (acc && BigInt(acc.sequence) >= seq) return;
    if (deps.now() > until) {
      throw new ApiError(503, "horizon_lagging", "Horizon de testnet va atrasado y no podemos confirmar el estado de la cuenta de liquidación. Intenta en un minuto.", {
        "Retry-After": "30",
      });
    }
    await deps.sleep(1_500);
  }
}

/**
 * ¿Otra transacción de la cuenta caliente (de otra instancia) ya gastó la secuencia que sigue a `usada`? Si además la
 * nuestra no está en la historia leída DESPUÉS, ya no puede entrar y no hace falta esperar a que venza su ventana. Una
 * réplica atrasada de Horizon podría engañarnos: por eso quien llama siempre reintenta con la misma cuenta marcador, que
 * impide pagar dos veces. Si no se puede leer la cuenta, `false`: se sigue esperando como siempre.
 */
export async function sequenceSpent(deps: SettlementDeps, hot: HotAccount, usada: string): Promise<boolean> {
  const acc = await loadAccount(deps, hot.horizon, hot.publicKey).catch(() => null);
  return !!acc && BigInt(acc.sequence) > BigInt(usada);
}

/** Choques de secuencia (o red ocupada) que se reintentan con la secuencia fresca antes de rendirse. */
export const SEQ_RETRIES = 2;
/** Espera antes de reintentar cuando Horizon respondió 503 / TRY_AGAIN_LATER. */
export const BUSY_RETRY_MS = 2_000;

async function settleOnce(order: OrderPayload, deps: SettlementDeps, globalPerHour: number): Promise<SettleResult> {
  // Hashes que esta llamada envió y que pudieron entrar a la red (respuesta ok, ambigua u ocupada sin descartar).
  const mayHaveEntered = new Set<string>();
  try {
    const hot = await getHotAccount(deps);
    const result = await settleOnceInner(order, deps, globalPerHour, hot, mayHaveEntered);
    // Si lo que encontramos es una transacción que envió ESTA llamada (p. ej. tras un 503 que sí entró), es el
    // primer pago, no un reintento: así el webhook sale.
    const ours = result.reused && mayHaveEntered.has(result.settlement.hash);
    noteSettlement(hot, result.settlement, deps.now());
    // La orden ya tiene su pago (el nuestro o el de otro envío): ningún envío ambiguo suyo queda pendiente.
    pending.delete(order.id);
    return ours ? { ...result, reused: false } : result;
  } catch (err) {
    if (typeof err === "object" && err !== null) (mayHaveEntered.size === 0 ? nothingSent : maybeSent).add(err);
    throw err;
  }
}

async function settleOnceInner(
  order: OrderPayload,
  deps: SettlementDeps,
  globalPerHour: number,
  hot: HotAccount,
  mayHaveEntered: Set<string>,
): Promise<SettleResult> {
  if (order.dest === hot.publicKey) {
    throw new ApiError(400, "invalid_destination", "El destino no puede ser la cuenta de liquidación de Mongli.mou.");
  }

  // 1) Idempotencia: si Horizon ya tiene un pago con este memo, no pagamos otra vez. Solo confiamos en esa búsqueda
  //    si la historia de Horizon está al día y, si hubo un envío ambiguo, si ya pasó la ventana de ese envío.
  //    La secuencia de la cuenta caliente se lee ANTES de buscar: si cambia antes de firmar (otra instancia pagó
  //    algo, quizá esta orden), buscamos el memo otra vez en vez de pagar con la secuencia nueva.
  let checkedSeq: string | null = (await loadAccount(deps, hot.horizon, hot.publicKey))?.sequence ?? null;
  const pendingMaxTime = pending.get(order.id);
  if (pendingMaxTime !== undefined) {
    await requireHistory(deps, hot.horizon, (pendingMaxTime + 1) * 1000, "settlement_pending");
  }
  await requireHistory(deps, hot.horizon, deps.now() - HISTORY_MAX_LAG_MS, "horizon_lagging");
  const existing = await findSettlement(order, hot, deps);
  pending.delete(order.id);
  if (existing) return { settlement: existing, reused: true, plan: null };

  // 2) El destino debe existir en testnet.
  const dest = await loadAccount(deps, hot.horizon, order.dest);
  if (!dest) {
    throw new ApiError(
      409,
      "destination_not_found",
      "La cuenta destino ya no existe en testnet (la testnet se reinicia cada cierto tiempo). Fondéala con Friendbot y crea otra orden.",
    );
  }

  let plan = await planSettlement(order, dest, hot, deps);
  let seqRetries = 0;
  let feeRetried = false;
  let refilled = false;

  // 3) Tope global por hora, contado en Horizon (vale para todas las instancias). Falla cerrada: 503 sin enviar.
  await requireGlobalRoom("ramp", globalPerHour, deps, hot);

  for (let attempt = 0; attempt < 4 + SEQ_RETRIES; attempt++) {
    // 4) Saldo de la cuenta caliente: recarga si está baja; debajo del piso, 503 treasury_low sin enviar.
    const needXlm = (plan.asset === "USDC" ? Number(plan.sendMax) : Number(plan.amount)) + Number(SETTLEMENT_MARKER_XLM) + 5;
    const fresh = await ensureTreasury(deps, hot, needXlm);
    if (fresh.sequence !== checkedSeq) {
      await requireHistory(deps, hot.horizon, deps.now() - HISTORY_MAX_LAG_MS, "horizon_lagging");
      const other = await findSettlement(order, hot, deps);
      if (other) return { settlement: other, reused: true, plan: null };
      checkedSeq = fresh.sequence;
    }

    const nowMs = deps.now();
    // La cola `serial` o los pasos anteriores pudieron tardar: una orden vencida ya no se firma.
    if (Math.floor(nowMs / 1000) >= order.exp) throw orderExpired();
    const { xdr, hash, maxTime } = buildTx(hot, fresh.sequence, order, plan, nowMs);
    const result = await submitTx(deps, hot.horizon, xdr, SUBMIT_WAIT_MS);
    if (result.kind !== "rejected") {
      noteSend("ramp", hash, nowMs);
      mayHaveEntered.add(hash);
    }

    if (result.kind === "ok") {
      pending.delete(order.id); // ya entró: un envío anterior de esta orden no puede entrar también (misma marca)
      return { settlement: settlementFromPlan(order, plan, result.hash, result.ledger, deps.now()), reused: false, plan };
    }

    if (result.kind === "unknown") {
      // 5) Respuesta ambigua: la transacción pudo entrar. Consultamos su hash hasta que Horizon haya ingerido un
      //    ledger cerrado después de maxTime (desde ahí ya no puede entrar). Primero leemos hasta dónde llega la
      //    historia y DESPUÉS el hash, para que «no está» sea definitivo.
      markPending(order.id, maxTime);
      const deadline = maxTime * 1000 + AMBIGUOUS_GRACE_MS;
      for (;;) {
        const gastada = seqRetries < SEQ_RETRIES && (await sequenceSpent(deps, hot, fresh.sequence));
        const closed = await historyClosedAt(deps, hot.horizon).catch(() => null);
        const { status, data } = await hget<{ hash: string; ledger: number; successful: boolean }>(
          deps,
          `${hot.horizon}/transactions/${hash}`,
        ).catch(() => ({ status: 0, data: null }));
        if (status === 200 && data?.successful) {
          pending.delete(order.id);
          return { settlement: settlementFromPlan(order, plan, hash, data.ledger ?? null, deps.now()), reused: false, plan };
        }
        if (gastada && status === 404 && closed !== null && closed >= nowMs) {
          // Otra instancia firmó con la misma secuencia y ganó: no esperamos los ~35 s de la ventana (bloquearían la cola).
          const other = await findSettlement(order, hot, deps);
          if (other) {
            pending.delete(order.id);
            return { settlement: other, reused: true, plan: null };
          }
          break;
        }
        if (closed !== null && closed > maxTime * 1000 && (status === 404 || status === 200)) {
          pending.delete(order.id);
          mayHaveEntered.delete(hash); // ya no puede entrar
          const late = await findSettlement(order, hot, deps);
          if (late) return { settlement: late, reused: true, plan };
          throw transient(
            new ApiError(502, "settlement_failed", "Horizon no confirmó el envío y la transacción ya no puede entrar. Puedes reintentar: no se pagará dos veces."),
          );
        }
        if (deps.now() > deadline) {
          throw new ApiError(
            503,
            "settlement_pending",
            "Enviamos el pago pero Horizon de testnet todavía no lo confirma. Consulta el estado en un minuto: no se pagará dos veces.",
            { "Retry-After": "30" },
          );
        }
        await deps.sleep(2_500);
      }
      seqRetries++;
      checkedSeq = null; // vuelve a buscar la marca con la secuencia fresca antes de firmar otra
      continue;
    }

    if (result.kind === "busy") {
      // 503 / TRY_AGAIN_LATER: casi seguro no entró, pero por si acaso queda como envío ambiguo de esta instancia
      // (la expiración de la orden lo respeta) y volvemos a buscar el marcador antes de armar otra con la secuencia
      // fresca. Si de todos modos entró, el reintento choca con el marcador (op_already_exists) y devolvemos ese pago.
      markPending(order.id, maxTime);
      if (seqRetries >= SEQ_RETRIES) {
        throw new ApiError(503, "horizon_unavailable", "Horizon de testnet está ocupado y no aceptó el envío. Intenta en unos segundos: no se pagará dos veces.", {
          "Retry-After": "10",
        });
      }
      seqRetries++;
      await deps.sleep(BUSY_RETRY_MS);
      const other = await findSettlement(order, hot, deps);
      if (other) return { settlement: other, reused: true, plan: null };
      checkedSeq = null; // fuerza la búsqueda con la secuencia fresca en la siguiente vuelta
      continue;
    }

    // 6) Rechazo definitivo: la transacción NO entró, así que reintentar con el mismo memo es seguro.
    // tx_too_late: el ledger cerraría después de maxTime. Si maxTime es el vencimiento de la orden, la que venció es la
    // orden: la red rechaza las transacciones a las que les quedan pocos segundos, y reintentar ya no sirve.
    if (result.tx === "tx_too_late" && maxTime >= order.exp) throw orderExpired();
    const ops = result.ops;
    if (ops[1] === "op_already_exists") {
      // La cuenta marcador de esta orden ya existe: otra instancia (o un envío ambiguo anterior) ya la pagó.
      // Devolvemos ese pago; nunca enviamos otro.
      const other = await findSettlement(order, hot, deps);
      if (other) return { settlement: other, reused: true, plan: null };
      throw lookupIncomplete("Esta orden ya tiene su pago en la red, pero Horizon de testnet todavía no lo muestra. Consulta el estado en un minuto: no se pagará dos veces.");
    }
    const feeBlocked = result.tx === "tx_insufficient_fee";
    // tx_insufficient_fee es un choque de secuencia solo si hay una transacción propia que pueda estar en la cola de
    // core (reemplazo sin comisión suficiente). Si no, es surge pricing: ninguna transacción va a subir la secuencia y
    // esperarla bloquearía la cola serial 20 s por intento. Entonces un solo reintento corto y, si sigue, se falla.
    const ownPending = mayHaveEntered.size > 0 || recentlySent(deps.now());
    if (feeBlocked && !ownPending) {
      if (!feeRetried) {
        feeRetried = true;
        await deps.sleep(BUSY_RETRY_MS);
        const other = await findSettlement(order, hot, deps);
        if (other) return { settlement: other, reused: true, plan: null };
        continue;
      }
      // Sigue: cae en el rechazo de abajo (502 settlement_failed, marcado como falla pasajera).
    }
    if ((result.tx === "tx_bad_seq" || (feeBlocked && ownPending)) && seqRetries < SEQ_RETRIES) {
      // Otra transacción de la cuenta caliente gastó esta secuencia (tx_bad_seq) o la tiene pendiente en la cola de
      // core (tx_insufficient_fee: reemplazo sin comisión suficiente): otra instancia, quizá con ESTA orden.
      // Esperamos a que Horizon la ingiera y volvemos a buscar el memo antes de construir otra.
      seqRetries++;
      await waitForSequence(deps, hot, BigInt(fresh.sequence) + BigInt(1));
      const other = await findSettlement(order, hot, deps);
      if (other) return { settlement: other, reused: true, plan: null };
      continue;
    }
    if (plan.asset === "USDC" && ops.some((c) => USDC_OP_FAILURES.has(c))) {
      plan = xlmPlan(order, "usdc_rejected");
      continue;
    }
    if (ops.includes("op_underfunded") && !refilled) {
      refilled = true;
      await refill(deps, hot);
      continue;
    }
    if (ops.includes("op_no_destination")) {
      throw new ApiError(409, "destination_not_found", "La cuenta destino no existe en testnet. Fondéala con Friendbot y crea otra orden.");
    }
    const rejected = new ApiError(
      502,
      "settlement_failed",
      `La red de testnet rechazó el envío (${[result.tx, ...ops].filter(Boolean).join(", ") || "sin código"}). Puedes reintentar.`,
    );
    // Secuencia que siguió chocando: es contención nuestra, no un problema de la orden.
    throw result.tx === "tx_bad_seq" || feeBlocked ? transient(rejected) : rejected;
  }
  throw transient(new ApiError(502, "settlement_failed", "No pudimos completar el envío en testnet. Puedes reintentar: no se pagará dos veces."));
}

export function orderExpired(): ApiError {
  return new ApiError(410, "order_expired", "La orden venció (25 minutos) sin depósito simulado. Crea una nueva.");
}

/**
 * Liquida una orden en testnet (idempotente con la cuenta marcador). Dos clics seguidos comparten el mismo envío.
 */
export function settleOrder(
  order: OrderPayload,
  deps: SettlementDeps = defaultSettlementDeps,
  globalPerHour: number = SETTLEMENTS_PER_HOUR_GLOBAL,
): Promise<SettleResult> {
  // El USDC de estas órdenes lo entrega Etherfuse: pagarlas también desde aquí sería entregar dos veces.
  if (order.etherfuseOrderId) return Promise.reject(new Error("settleOrder no liquida órdenes de Etherfuse"));
  const running = inflight.get(order.id);
  if (running) return running.then((r) => ({ ...r, reused: true }));
  const p = serial(() => settleOnce(order, deps, globalPerHour)).finally(() => {
    inflight.delete(order.id);
  });
  inflight.set(order.id, p);
  return p;
}

/* ------------------------------------------------------------------ */
/* Estado y textos                                                     */
/* ------------------------------------------------------------------ */

/**
 * Mismos nombres que ramp_orders.status (supabase/migrations/0001_mongli_core.sql). «failed» y «refunded» solo salen
 * en órdenes que procesa Etherfuse (etherfuse.ts).
 */
export type OrderStatus = "awaiting_deposit" | "sending" | "completed" | "expired" | "failed" | "refunded";

/**
 * ¿«expired» ya es definitivo? Ninguna transacción de la orden puede entrar a un ledger que cierre después de `exp`
 * (buildTx recorta maxTime), así que en cuanto Horizon ingirió un ledger cerrado DESPUÉS de `exp`, una búsqueda del
 * marcador hecha a continuación es la última palabra. Es el mismo criterio con el que settleOnce da por definitivo un
 * envío ambiguo. Un margen fijo no basta: falla justo cuando Horizon va atrasado, que es cuando hay envíos ambiguos.
 */
export function expiryIsFinal(order: Pick<OrderPayload, "exp">, historyClosedMs: number | null): boolean {
  return historyClosedMs !== null && historyClosedMs > order.exp * 1000;
}

/**
 * Estado de la orden. «expired» solo cuando ya pasó `exp` y Horizon ingirió más allá de `exp` (historyClosedMs, leído
 * ANTES de buscar la liquidación); mientras tanto sigue en un estado no terminal (awaiting_deposit, con
 * depositAccepted: false en la respuesta), así que «expired» ya no cambia después a «completed».
 */
export function deriveOrderStatus(
  order: Pick<OrderPayload, "exp">,
  settlement: Settlement | null,
  settling: boolean,
  nowMs: number,
  historyClosedMs: number | null = null,
): OrderStatus {
  if (settlement) return "completed";
  if (settling) return "sending";
  if (nowMs >= order.exp * 1000 && expiryIsFinal(order, historyClosedMs)) return "expired";
  return "awaiting_deposit";
}

/** ¿Todavía se acepta el depósito simulado? Solo esperando el SPEI y antes de `exp` (simulate-deposit responde 410 después). */
export function depositAccepted(order: Pick<OrderPayload, "exp">, status: OrderStatus, nowMs: number): boolean {
  return status === "awaiting_deposit" && nowMs < order.exp * 1000;
}

/**
 * Estado de una orden para GET /ramp/orders/{id}. Pasado `exp`, primero lee hasta dónde llegó la historia de Horizon y
 * DESPUÉS busca el marcador, para que «no está» sea definitivo. Si Horizon no responde esa lectura, la orden se queda
 * en un estado no terminal en vez de decir «expired».
 */
export async function readOrderState(
  order: Pick<OrderPayload, "id" | "iat" | "v" | "exp">,
  hot: HotAccount,
  deps: SettlementDeps = defaultSettlementDeps,
  settling: boolean = isSettling(order.id),
  opts: Pick<LookupOptions, "beforeNetwork"> = {},
): Promise<{ status: OrderStatus; settlement: Settlement | null }> {
  if (settling) return { status: "sending", settlement: null };
  const nowMs = deps.now();
  const pastExp = nowMs >= order.exp * 1000;
  // Caché por orden: una liquidación y un «expired» definitivo no cambian. Un «no está» guardado solo sirve antes de
  // `exp`: pasado `exp`, «expired» exige leer la historia y DESPUÉS buscar (un «no está» viejo no cuenta).
  const key = lookupKey(hot, order.id);
  const hit = freshLookup(key, nowMs);
  if (hit?.value) return { status: "completed", settlement: hit.value };
  if (hit?.final) return { status: "expired", settlement: null };
  if (hit && !pastExp) return { status: deriveOrderStatus(order, null, false, nowMs, null), settlement: null };
  opts.beforeNetwork?.();
  const closed = pastExp ? await historyClosedAt(deps, hot.horizon).catch(() => null) : null;
  const settlement = await findSettlement(order, hot, deps);
  const status = deriveOrderStatus(order, settlement, false, nowMs, closed);
  rememberLookup(key, settlement, status === "expired", deps.now());
  return { status, settlement };
}

const FALLBACK_TEXT: Record<FallbackReason, string> = {
  asset_xlm: "Pediste XLM.",
  no_trustline: "Tu cuenta no tiene trustline al USDC de prueba de Circle, así que enviamos XLM de prueba.",
  no_liquidity: "El DEX de testnet no tenía liquidez suficiente de USDC de prueba, así que enviamos XLM de prueba.",
  usdc_rejected: "La red rechazó el envío de USDC de prueba, así que enviamos XLM de prueba.",
};

/** Texto honesto de lo que se envió. */
export function settlementNote(order: Pick<OrderPayload, "asset" | "amountOut">, s: Pick<Settlement, "asset" | "amount">, plan: SettlementPlan | null): string {
  const capNote =
    (s.asset === "USDC" && order.amountOut > SETTLEMENT_CAPS.USDC) || (plan?.capped ?? false)
      ? ` Tope de la beta: ${SETTLEMENT_CAPS.USDC} USDC o ${SETTLEMENT_CAPS.XLM} XLM de prueba por orden.`
      : "";
  if (s.asset === "USDC") {
    return `Liquidación real en testnet: ${s.amount} USDC de prueba de Circle, comprados en el DEX de testnet con XLM de prueba. Sin valor real.${capNote}`;
  }
  const why = plan?.fallback ? ` ${FALLBACK_TEXT[plan.fallback]}` : order.asset === "USDC" ? " Enviamos XLM de prueba en lugar de USDC." : "";
  return `Liquidación en testnet con XLM de prueba (equivalencia simbólica, sin valor real).${why}${capNote}`;
}
