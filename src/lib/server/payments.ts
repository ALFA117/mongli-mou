/**
 * Pagos y saldos reclamables REALES en la TESTNET de Stellar, sin base de datos.
 *
 * - POST /api/v1/payments: XLM o USDC de prueba desde la cuenta caliente (MONGLI_TESTNET_SECRET) a una cuenta G….
 *   XLM a una cuenta que no existe (≥ 1 XLM) la crea con createAccount. USDC exige que el destino tenga trustline
 *   al USDC de prueba de Circle; se compra en el DEX de testnet con XLM (path payment strict-receive).
 * - POST /api/v1/claims: saldo reclamable (claimable balance). El destino lo reclama antes de N días; después solo
 *   la cuenta caliente lo puede recuperar. El destino no necesita existir ni tener trustline.
 * - Contratos C… y cuentas M…: se rechazan (400 unsupported_destination). Un pago a un contrato necesita una
 *   transferencia Soroban por el SAC, y esa transacción no lleva nuestra marca de idempotencia de forma probada.
 * - Topes: 10 XLM o 10 USDC por movimiento; para comprar USDC nunca gastamos más de 25 XLM de prueba. Si la cuenta
 *   caliente quedaría debajo de TREASURY_FLOOR_XLM y Friendbot no la recarga: 503 treasury_low sin enviar nada.
 * - Idempotencia sin base: la marca de idempotency.ts va en el memo hash de la transacción y la misma transacción
 *   crea la «cuenta marcador» de esa llave (1 XLM de prueba). Antes de enviar basta con GET /accounts/{marcador}:
 *   O(1), sin recorrer historia (el spam entrante no la bloquea) y sin ventana. Si dos envíos con la misma llave
 *   compiten, la red rechaza el segundo (op_already_exists en el marcador): nunca se paga dos veces.
 * - El id sale del hash de la transacción (pay_<hash>, clm_<hash>): GET lo reconstruye consultando Horizon y
 *   verificando que la transacción salió de la cuenta caliente con una marca de la misma app.
 * - Orden barato → caro: replay (caché por llave, o una consulta de estado de la IP y 2 GET) → límites sin gastar (sin
 *   red) → intentos por app e IP → tope de movimientos en curso → validación del destino en Horizon (fuera de la
 *   cola) → cola `serial` de settlement.ts (compartida con la rampa) solo para firmar y enviar, y ahí se gastan los
 *   límites (se devuelven si el envío termina sin que nada pudiera entrar a la red).
 *
 * Solo para el servidor. Toda la red pasa por `deps.fetch` (las pruebas simulan Horizon).
 */

import {
  Account,
  Asset,
  Claimant,
  FeeBumpTransaction,
  Keypair,
  Memo,
  Operation,
  StrKey,
  TransactionBuilder,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { ApiError } from "./http";
import { parseIdempotencyMemo, type Idem, type MovementKind } from "./idempotency";
import {
  AMBIGUOUS_GRACE_MS,
  BASE_FEE_STROOPS,
  defaultSettlementDeps,
  explorerTx,
  getHotAccount,
  hget,
  historyClosedAt,
  HISTORY_MAX_LAG_MS,
  loadAccount,
  noteSend,
  recentlySent,
  refill,
  serial,
  sequenceSpent,
  submitTx,
  SUBMIT_WAIT_MS,
  ensureTreasury,
  TESTNET_PASSPHRASE,
  TESTNET_USDC_ISSUER,
  TX_WINDOW_SEC,
  usdcRoom,
  waitForSequence,
  type HotAccount,
  type SettlementDeps,
} from "./settlement";

export type { Idem, MovementKind } from "./idempotency";

export const PAYMENT_CAPS = { XLM: 10, USDC: 10 } as const;
/**
 * XLM de prueba máximos que gastamos en el DEX de testnet para entregar USDC (con el 5 % de margen incluido).
 * Con el tope de 10 USDC por movimiento hoy cuestan ~4 XLM por la ruta más barata; si alguien se come esa liquidez
 * y deja ofertas caras, respondemos 409 no_liquidity en vez de vaciar la cuenta caliente.
 */
export const MAX_SOURCE_XLM_FOR_USDC = 25;
/** Reserva base de testnet: una cuenta nueva necesita al menos esto. */
export const MIN_CREATE_ACCOUNT_XLM = 1;
/** Saldo con el que se crea la cuenta marcador de cada Idempotency-Key (la reserva mínima de testnet). */
export const MARKER_XLM = "1.0000000";
/** Pagos + saldos reclamables por hora (se multiplican ×5 en desarrollo local). */
export const MOVEMENTS_PER_HOUR_PER_APP = 20;
export const MOVEMENTS_PER_HOUR_PER_IP = 40;
/**
 * Global por hora para TODAS las instancias: se cuenta en Horizon (pagos y saldos reclamables de la cuenta caliente en
 * la última hora, requireGlobalRoom en settlement.ts). Con 40 por IP hacen falta 4 IPs para agotarlo; el tope de 10
 * por movimiento y el piso de 300 XLM limitan el gasto. Los límites por app e IP siguen en memoria de cada instancia.
 */
export const MOVEMENTS_PER_HOUR_GLOBAL = 150;
/**
 * Intentos por hora que llegan a la red sin ser replay (incluye los que terminan en 400 destination_not_found,
 * no_trustline, no_liquidity…). Es barato de revisar y acota las consultas a Horizon de la validación por app e IP.
 * La búsqueda de replay (antes de estos límites) la acota la consulta de estado por IP (STATUS_LOOKUPS_PER_MINUTE en
 * http.ts) y la caché por llave.
 */
export const ATTEMPTS_PER_HOUR_PER_APP = 60;
export const ATTEMPTS_PER_HOUR_PER_IP = 120;
/** Movimientos en curso a la vez en este proceso (validando o en la cola); más allá, 503 con Retry-After. */
export const MAX_MOVEMENTS_IN_FLIGHT = 16;
export const CLAIM_DEFAULT_DAYS = 7;
export const CLAIM_MAX_DAYS = 30;

export type PaymentAsset = "XLM" | "USDC";
const USDC = () => new Asset("USDC", TESTNET_USDC_ISSUER);

/* ------------------------------------------------------------------ */
/* Montos                                                              */
/* ------------------------------------------------------------------ */

const STROOPS = BigInt(10_000_000);
const AMOUNT_RE = /^(\d{1,9})(?:\.(\d{1,7}))?$/;

/** "12.5" → 125000000n stroops; null si no es un decimal válido de hasta 7 decimales. */
export function toStroops(v: string): bigint | null {
  const m = AMOUNT_RE.exec(v);
  if (!m) return null;
  return BigInt(m[1]) * STROOPS + BigInt((m[2] ?? "").padEnd(7, "0"));
}

/** 125000000n → "12.5000000" (el formato de Horizon). */
export function fromStroops(s: bigint): string {
  const frac = (s % STROOPS).toString().padStart(7, "0");
  return `${s / STROOPS}.${frac}`;
}

/* ------------------------------------------------------------------ */
/* Cuerpo de POST /payments y POST /claims                             */
/* ------------------------------------------------------------------ */

export type MovementInput = {
  kind: MovementKind;
  destination: string;
  asset: PaymentAsset;
  /** Siete decimales, como lo muestra Horizon. */
  amount: string;
  /** Solo saldos reclamables. */
  expiresInDays?: number;
  webhookUrl?: string;
};

const bad = (code: string, message: string) => new ApiError(400, code, message);

/** Valida el cuerpo (lanza 400 con un código estable y un mensaje en español). No hace red. */
export function parseMovementBody(kind: MovementKind, body: Record<string, unknown>): MovementInput {
  const what = kind === "payment" ? "pago" : "saldo reclamable";

  if (body.network !== undefined && body.network !== null) {
    const net = typeof body.network === "string" ? body.network.trim().toLowerCase() : "";
    if (net === "mainnet" || net === "public" || net === "pubnet") {
      throw bad("mainnet_not_supported", "Mongli.mou solo mueve dinero de prueba en la testnet de Stellar: mainnet no está disponible.");
    }
    if (net !== "testnet") throw bad("invalid_network", "El campo «network» solo acepta \"testnet\".");
  }

  if (kind === "payment" && body.mode !== undefined && body.mode !== null && body.mode !== "direct") {
    if (body.mode === "claimable") {
      throw bad("use_claims_endpoint", "Para mandar un saldo reclamable usa POST /api/v1/claims.");
    }
    throw bad("invalid_mode", "El campo «mode» solo acepta \"direct\". Para un saldo reclamable usa POST /api/v1/claims.");
  }

  if (body.memo !== undefined && body.memo !== null && body.memo !== "") {
    throw bad(
      "memo_not_supported",
      "Por ahora no aceptamos «memo»: el memo de la transacción guarda la marca de idempotencia (no hay base de datos). Llega en la siguiente fase.",
    );
  }

  // «to» (y «claimant» en saldos reclamables) son alias de «destination».
  const rawDest = body.destination ?? body.to ?? (kind === "claim" ? body.claimant : undefined);
  if (rawDest === undefined || rawDest === null || rawDest === "") {
    throw bad("missing_destination", "Falta el campo «destination» (cuenta G… de la testnet de Stellar).");
  }
  if (typeof rawDest !== "string" || rawDest.length > 120) {
    throw bad("invalid_destination", "El destino debe ser texto: una cuenta G… de testnet.");
  }
  const destination = rawDest.trim().toUpperCase();
  if (StrKey.isValidEd25519SecretSeed(destination)) {
    throw bad(
      "secret_key_detected",
      "Eso es una llave secreta (empieza con S), no una dirección. No la compartas con nadie; usa tu dirección pública G.",
    );
  }
  if (StrKey.isValidContract(destination) || StrKey.isValidMed25519PublicKey(destination)) {
    throw bad(
      "unsupported_destination",
      `Por ahora el ${what} de prueba solo llega a cuentas G…. Los contratos C… (wallets con passkey) y las cuentas M… llegan en la siguiente fase.`,
    );
  }
  if (!StrKey.isValidEd25519PublicKey(destination)) {
    throw bad("invalid_destination", "La dirección no es una cuenta de Stellar válida: empieza con G y tiene 56 caracteres.");
  }

  if (body.asset === undefined || body.asset === null || body.asset === "") {
    throw bad("missing_asset", "Falta el campo «asset»: \"XLM\" o \"USDC\" (de prueba).");
  }
  const asset = typeof body.asset === "string" ? body.asset.trim().toUpperCase() : "";
  if (asset !== "XLM" && asset !== "USDC") throw bad("invalid_asset", "El activo debe ser USDC o XLM.");

  const rawAmount = body.amount;
  if (rawAmount === undefined || rawAmount === null || rawAmount === "") {
    throw bad("missing_amount", "Falta el campo «amount»: el monto como texto decimal, por ejemplo \"2.50\".");
  }
  if (typeof rawAmount !== "string") {
    throw bad("invalid_amount", "El monto va como texto decimal entre comillas, por ejemplo \"2.50\" (hasta 7 decimales).");
  }
  const stroops = toStroops(rawAmount.trim());
  if (stroops === null || stroops <= BigInt(0)) {
    throw bad("invalid_amount", "El monto debe ser un decimal mayor que cero con hasta 7 decimales, por ejemplo \"2.50\".");
  }
  const cap = PAYMENT_CAPS[asset];
  if (stroops > BigInt(cap) * STROOPS) {
    throw bad("amount_too_high", `El tope de la beta es de ${cap} ${asset} de prueba por ${what}.`);
  }

  let expiresInDays: number | undefined;
  if (kind === "claim") {
    const raw = body.expiresInDays;
    if (raw === undefined || raw === null) expiresInDays = CLAIM_DEFAULT_DAYS;
    else if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= CLAIM_MAX_DAYS) expiresInDays = raw;
    else throw bad("invalid_expires_in_days", `«expiresInDays» debe ser un número entero de días entre 1 y ${CLAIM_MAX_DAYS}.`);
  }

  let webhookUrl: string | undefined;
  if (body.webhookUrl !== undefined && body.webhookUrl !== null && body.webhookUrl !== "") {
    if (typeof body.webhookUrl !== "string" || body.webhookUrl.length > 320) {
      throw bad("invalid_webhook_url", "«webhookUrl» debe ser una URL https de hasta 320 caracteres.");
    }
    webhookUrl = body.webhookUrl.trim();
  }

  return { kind, destination, asset, amount: fromStroops(stroops), ...(expiresInDays ? { expiresInDays } : {}), ...(webhookUrl ? { webhookUrl } : {}) };
}

/* ------------------------------------------------------------------ */
/* Movimientos leídos de Horizon                                       */
/* ------------------------------------------------------------------ */

export type MovementOperation = "payment" | "create_account" | "path_payment_strict_receive" | "create_claimable_balance";

export type Movement = {
  kind: MovementKind;
  hash: string;
  ledger: number | null;
  createdAt: string;
  /** Memo hash en base64 (la marca de idempotencia). */
  memo: string;
  asset: PaymentAsset;
  amount: string;
  destination: string;
  operation: MovementOperation;
  /** Solo pagos en USDC: XLM máximos autorizados para la compra en el DEX. */
  maxSourceXlm: string | null;
  /** Cuenta marcador de la Idempotency-Key (null en transacciones anteriores al marcador). */
  marker: string | null;
  /** Solo saldos reclamables. */
  balanceId?: string;
  expiresInDays?: number;
  expiresAt?: string;
};

type HorizonTx = {
  hash: string;
  ledger?: number;
  created_at: string;
  source_account?: string;
  successful?: boolean;
  memo_type?: string;
  memo?: string;
  envelope_xdr?: string;
};
type TxPage = { _links?: { next?: { href?: string } }; _embedded?: { records?: HorizonTx[] } };

const HASH_RE = /^[0-9a-f]{64}$/;

function assetName(a: Asset): PaymentAsset | null {
  if (a.isNative()) return "XLM";
  if (a.getCode() === "USDC" && a.getIssuer() === TESTNET_USDC_ISSUER) return "USDC";
  return null;
}

/** Segundos del predicado «antes de» del reclamante (relativo); null si no es esa forma. */
function relBeforeSeconds(p: xdr.ClaimPredicate): number | null {
  if (p.type !== "claimPredicateBeforeRelativeTime") return null;
  const n = Number(p.relBefore);
  return Number.isFinite(n) ? n : null;
}

/**
 * Convierte una transacción de Horizon en movimiento nuestro; null si no lo es (otra cuenta, fallida, sin marca,
 * o con operaciones que no reconocemos). Lee el sobre (envelope_xdr): no hace falta otra consulta.
 */
export function movementFromTx(tx: HorizonTx, hot: string): Movement | null {
  if (tx.source_account !== hot || tx.successful === false || tx.memo_type !== "hash" || !HASH_RE.test(tx.hash) || !tx.envelope_xdr) return null;
  const parsed = parseIdempotencyMemo(tx.memo);
  if (!parsed) return null;
  let t: Transaction;
  try {
    const env = TransactionBuilder.fromXDR(tx.envelope_xdr, TESTNET_PASSPHRASE);
    if (env instanceof FeeBumpTransaction) return null;
    t = env;
  } catch {
    return null;
  }
  if (t.source !== hot || t.memo.type !== "hash" || !Buffer.from(t.memo.value as Buffer).equals(parsed.bytes)) return null;
  const base = { kind: parsed.kind, hash: tx.hash, ledger: tx.ledger ?? null, createdAt: tx.created_at, memo: parsed.bytes.toString("base64") };

  // La última operación es el marcador (createAccount de 1 XLM); las transacciones anteriores no lo llevan.
  const ops = t.operations;
  const lastOp = ops[ops.length - 1];
  const hasMarker = ops.length > 1 && lastOp.type === "createAccount" && lastOp.startingBalance === MARKER_XLM;
  const marker = hasMarker && lastOp.type === "createAccount" ? lastOp.destination : null;
  const main = hasMarker ? ops.slice(0, -1) : ops;

  if (parsed.kind === "payment") {
    if (main.length !== 1) return null;
    const op = main[0];
    if (op.type === "payment") {
      const asset = assetName(op.asset);
      if (!asset) return null;
      return { ...base, asset, amount: op.amount, destination: op.destination, operation: "payment", maxSourceXlm: null, marker };
    }
    if (op.type === "createAccount") {
      return { ...base, asset: "XLM", amount: op.startingBalance, destination: op.destination, operation: "create_account", maxSourceXlm: null, marker };
    }
    if (op.type === "pathPaymentStrictReceive") {
      if (assetName(op.destAsset) !== "USDC" || !op.sendAsset.isNative()) return null;
      return { ...base, asset: "USDC", amount: op.destAmount, destination: op.destination, operation: "path_payment_strict_receive", maxSourceXlm: op.sendMax, marker };
    }
    return null;
  }

  const idx = main.findIndex((o) => o.type === "createClaimableBalance");
  if (idx < 0) return null;
  const op = main[idx];
  if (op.type !== "createClaimableBalance") return null;
  const asset = assetName(op.asset);
  const claimant = op.claimants.find((c) => c.destination !== hot);
  if (!asset || !claimant) return null;
  const secs = relBeforeSeconds(claimant.predicate);
  const createdMs = Date.parse(tx.created_at);
  return {
    ...base,
    asset,
    amount: op.amount,
    destination: claimant.destination,
    operation: "create_claimable_balance",
    maxSourceXlm: null,
    marker,
    balanceId: t.getClaimableBalanceId(idx),
    ...(secs !== null ? { expiresInDays: secs / 86_400 } : {}),
    ...(secs !== null && Number.isFinite(createdMs) ? { expiresAt: new Date(createdMs + secs * 1000).toISOString().replace(/\.000Z$/, "Z") } : {}),
  };
}

/** Lee un movimiento por hash; null si no existe o no salió de la cuenta caliente con nuestra marca. */
export async function readMovement(hash: string, hot: HotAccount, deps: SettlementDeps = defaultSettlementDeps): Promise<Movement | null> {
  if (!HASH_RE.test(hash)) return null;
  const { data } = await hget<HorizonTx>(deps, `${hot.horizon}/transactions/${hash}`);
  return data ? movementFromTx(data, hot.publicKey) : null;
}

const lookupIncomplete = () =>
  new ApiError(
    503,
    "idempotency_lookup_incomplete",
    "Esta Idempotency-Key ya tiene su marca en la red, pero Horizon de testnet todavía no muestra su transacción. Por seguridad no enviamos nada; reintenta con la misma llave en unos segundos.",
    { "Retry-After": "5" },
  );

/**
 * Busca el movimiento de una Idempotency-Key por su cuenta marcador: GET /accounts/{marcador} (404 = no usada) y su
 * PRIMERA transacción (orden asc), que es la que la creó. O(1): no depende de cuánta historia tenga la cuenta
 * caliente ni del spam que le llegue. Falla CERRADA: si el marcador existe pero no podemos leer nuestra transacción,
 * 503 sin enviar.
 */
export async function findMovementByMarker(idem: Idem, hot: HotAccount, deps: SettlementDeps = defaultSettlementDeps): Promise<Movement | null> {
  const { data: acc } = await hget<{ id?: string }>(deps, `${hot.horizon}/accounts/${idem.marker}`);
  if (!acc) return null;
  const { data } = await hget<TxPage>(deps, `${hot.horizon}/accounts/${idem.marker}/transactions?order=asc&limit=1`);
  const first = data?._embedded?.records?.[0];
  const m = first && first.memo_type === "hash" && first.memo === idem.memo.toString("base64") ? movementFromTx(first, hot.publicKey) : null;
  if (m && m.marker === idem.marker) return m;
  throw lookupIncomplete();
}

/** ¿El movimiento encontrado corresponde al mismo cuerpo? Si no, 422 idempotency_mismatch. */
export function assertSameMovement(found: Movement, input: MovementInput): void {
  const same =
    found.kind === input.kind &&
    found.destination === input.destination &&
    found.asset === input.asset &&
    toStroops(found.amount) === toStroops(input.amount) &&
    (input.kind !== "claim" || found.expiresInDays === input.expiresInDays);
  if (!same) {
    throw new ApiError(
      422,
      "idempotency_mismatch",
      "Ya usaste esta Idempotency-Key con otro cuerpo (destino, activo, monto o días distintos). Para un movimiento nuevo usa una llave nueva.",
    );
  }
}

/* ------------------------------------------------------------------ */
/* Plan y transacción                                                  */
/* ------------------------------------------------------------------ */

export type MovementPlan =
  | { op: "payment" }
  | { op: "create_account" }
  | { op: "path"; sendMax: string; path: Asset[] }
  | { op: "claim"; buy: { sendMax: string; path: Asset[]; addTrust: boolean } | null };

type PathsPage = {
  _embedded?: { records?: { source_asset_type: string; source_amount: string; path: { asset_type: string; asset_code?: string; asset_issuer?: string }[] }[] };
};

const ceil7 = (n: number) => (Math.ceil(n * 1e7 - 1e-6) / 1e7).toFixed(7);

/** Ruta más barata XLM → USDC de prueba en el DEX de testnet, con 5 % de margen y tope de 150 XLM; null si no hay. */
export async function findUsdcPath(amount: string, hot: HotAccount, deps: SettlementDeps): Promise<{ sendMax: string; path: Asset[] } | null> {
  const params = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: "USDC",
    destination_asset_issuer: TESTNET_USDC_ISSUER,
    destination_amount: amount,
  });
  let best: { source: number; path: Asset[] } | null = null;
  try {
    const { data } = await hget<PathsPage>(deps, `${hot.horizon}/paths/strict-receive?${params}`);
    for (const r of data?._embedded?.records ?? []) {
      if (r.source_asset_type !== "native") continue;
      const source = Number(r.source_amount);
      if (!(source > 0)) continue;
      if (!best || source < best.source) {
        best = { source, path: r.path.map((a) => (a.asset_type === "native" ? Asset.native() : new Asset(a.asset_code as string, a.asset_issuer as string))) };
      }
    }
  } catch {
    return null;
  }
  if (!best) return null;
  const sendMax = best.source * 1.05;
  if (sendMax > MAX_SOURCE_XLM_FOR_USDC) return null;
  return { sendMax: ceil7(sendMax), path: best.path };
}

const noLiquidity = () =>
  new ApiError(
    409,
    "no_liquidity",
    `El DEX de testnet no tiene liquidez suficiente para comprar ese monto de USDC de prueba con hasta ${MAX_SOURCE_XLM_FOR_USDC} XLM. Prueba con un monto menor o con XLM.`,
  );

/** Valida el destino en Horizon y decide qué operación usar. */
export async function planMovement(input: MovementInput, hot: HotAccount, deps: SettlementDeps = defaultSettlementDeps): Promise<MovementPlan> {
  if (input.kind === "claim") {
    if (input.asset === "XLM") return { op: "claim", buy: null };
    const hotAcc = await loadAccount(deps, hot.horizon, hot.publicKey);
    const route = await findUsdcPath(input.amount, hot, deps);
    if (!route) throw noLiquidity();
    return { op: "claim", buy: { ...route, addTrust: !hotAcc || usdcRoom(hotAcc) === null } };
  }

  const dest = await loadAccount(deps, hot.horizon, input.destination);
  if (input.asset === "XLM") {
    if (dest) return { op: "payment" };
    if (toStroops(input.amount)! >= BigInt(MIN_CREATE_ACCOUNT_XLM) * STROOPS) return { op: "create_account" };
    throw new ApiError(
      400,
      "destination_not_found",
      `Esa cuenta no existe en la testnet de Stellar. Para crearla con este pago manda al menos ${MIN_CREATE_ACCOUNT_XLM} XLM, o fondéala antes con Friendbot.`,
    );
  }
  if (!dest) {
    throw new ApiError(
      400,
      "destination_not_found",
      "Esa cuenta no existe en la testnet de Stellar. Para recibir USDC de prueba tiene que existir y tener trustline al USDC de Circle (o usa POST /api/v1/claims).",
    );
  }
  const room = usdcRoom(dest);
  if (room === null) {
    throw new ApiError(
      400,
      "no_trustline",
      `La cuenta destino no tiene trustline al USDC de prueba de Circle (emisor ${TESTNET_USDC_ISSUER}). Agrégala en tu wallet, o usa POST /api/v1/claims, que no la necesita para crear el saldo.`,
    );
  }
  if (room < Number(input.amount)) {
    throw new ApiError(400, "trustline_full", "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).");
  }
  const route = await findUsdcPath(input.amount, hot, deps);
  if (!route) throw noLiquidity();
  return { op: "path", ...route };
}

export function buildMovementTx(hot: HotAccount, sequence: string, input: MovementInput, plan: MovementPlan, idem: Idem, nowMs: number) {
  const maxTime = Math.floor(nowMs / 1000) + TX_WINDOW_SEC;
  const b = new TransactionBuilder(new Account(hot.publicKey, sequence), {
    fee: BASE_FEE_STROOPS,
    networkPassphrase: TESTNET_PASSPHRASE,
    timebounds: { minTime: 0, maxTime },
  });
  if (plan.op === "payment") {
    b.addOperation(Operation.payment({ destination: input.destination, asset: Asset.native(), amount: input.amount }));
  } else if (plan.op === "create_account") {
    b.addOperation(Operation.createAccount({ destination: input.destination, startingBalance: input.amount }));
  } else if (plan.op === "path") {
    b.addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: plan.sendMax,
        destination: input.destination,
        destAsset: USDC(),
        destAmount: input.amount,
        path: plan.path,
      }),
    );
  } else {
    const secs = String((input.expiresInDays ?? CLAIM_DEFAULT_DAYS) * 86_400);
    const asset = input.asset === "USDC" ? USDC() : Asset.native();
    if (plan.buy) {
      // La cuenta caliente no guarda USDC: lo compra para sí misma en el DEX y en la misma transacción lo deja
      // en el saldo reclamable (todo o nada).
      if (plan.buy.addTrust) b.addOperation(Operation.changeTrust({ asset }));
      b.addOperation(
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: plan.buy.sendMax,
          destination: hot.publicKey,
          destAsset: asset,
          destAmount: input.amount,
          path: plan.buy.path,
        }),
      );
    }
    b.addOperation(
      Operation.createClaimableBalance({
        asset,
        amount: input.amount,
        claimants: [
          new Claimant(input.destination, Claimant.predicateBeforeRelativeTime(secs)),
          new Claimant(hot.publicKey, Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(secs))),
        ],
      }),
    );
  }
  // Siempre al final: la cuenta marcador hace única la Idempotency-Key en la red (op_already_exists si se repite).
  b.addOperation(Operation.createAccount({ destination: idem.marker, startingBalance: MARKER_XLM }));
  const tx = b.addMemo(Memo.hash(idem.memo.toString("hex"))).build();
  tx.sign(Keypair.fromSecret(hot.secret));
  return { tx, xdr: tx.toXDR(), hash: Buffer.from(tx.hash()).toString("hex"), maxTime };
}

/** Movimiento a partir de lo que firmamos (si Horizon todavía no lo muestra). */
function movementFromSigned(tx: Transaction, hash: string, ledger: number | null, nowMs: number, hot: string): Movement | null {
  return movementFromTx(
    {
      hash,
      ledger: ledger ?? undefined,
      created_at: new Date(nowMs).toISOString().replace(/\.\d{3}Z$/, "Z"),
      source_account: tx.source,
      successful: true,
      memo_type: "hash",
      memo: Buffer.from(tx.memo.value as Buffer).toString("base64"),
      envelope_xdr: tx.toXDR(),
    },
    hot,
  );
}

/* ------------------------------------------------------------------ */
/* Enviar (idempotente)                                                */
/* ------------------------------------------------------------------ */

export type MovementResult = {
  movement: Movement;
  replayed: boolean;
  /**
   * true en un replay cuyo primer intento en ESTE proceso terminó en 503 payment_pending (la transacción entró
   * después): ese intento no avisó por webhook, así que el replay lo hace una vez.
   */
  announce?: boolean;
};

/** Límites de movimientos (los arma movement-route.ts). Ninguno hace red. */
export type MovementLimits = {
  /** Lanza 429 si algún límite de envíos ya se agotó, SIN gastarlo (antes de validar en Horizon). */
  check: () => void;
  /** Cuenta un intento que va a consultar Horizon (no replay); lanza 429 si ya hubo demasiados. */
  attempt: () => void;
  /** Gasta los límites de envíos justo antes de firmar (dentro de la cola); lanza 429 si se agotaron. */
  take: () => void;
  /**
   * Tope global por hora, contado en Horizon (todas las instancias). Se revisa dentro de la cola, ANTES de `take`
   * (un 429 o 503 global no gasta el cupo de la app ni de la IP). Lanza 429, o 503 si Horizon no deja contar.
   */
  global?: (deps: SettlementDeps, hot: HotAccount) => Promise<void>;
  /** Una consulta de estado de la IP, justo antes de buscar un replay en Horizon (no con un acierto de la caché). */
  lookup?: () => void;
  /** Devuelve lo que gastó `take` cuando el envío terminó sin que nada pudiera entrar a la red. */
  giveBack?: () => void;
};

export const NO_LIMITS: MovementLimits = { check: () => {}, attempt: () => {}, take: () => {} };

const inflight = new Map<string, Promise<MovementResult>>();
/** Llaves cuyo último intento en este proceso respondió 503 payment_pending (no se avisó por webhook). */
const unannounced = new Set<string>();

/* Caché por Idempotency-Key de la búsqueda de replay: un movimiento hecho no cambia (se recuerda mucho); «no se ha
   usado» cambia en cuanto alguien envía (se recuerda poco). Un «no» viejo es seguro: si la llave ya se usó, la red
   rechaza el segundo envío (op_already_exists en el marcador) y se devuelve el original. */
export const MOVEMENT_HIT_TTL_MS = 10 * 60_000;
export const MOVEMENT_MISS_TTL_MS = 5_000;
const MOVEMENT_LOOKUPS_MAX = 2_000;
const movementLookups = new Map<string, { value: Movement | null; until: number }>();

function rememberMovement(key: string, value: Movement | null, now: number): void {
  movementLookups.delete(key);
  if (movementLookups.size >= MOVEMENT_LOOKUPS_MAX) {
    const oldest = movementLookups.keys().next().value;
    if (oldest !== undefined) movementLookups.delete(oldest);
  }
  movementLookups.set(key, { value, until: now + (value ? MOVEMENT_HIT_TTL_MS : MOVEMENT_MISS_TTL_MS) });
}

function cachedMovement(key: string, now: number): { value: Movement | null } | null {
  const hit = movementLookups.get(key);
  if (!hit) return null;
  if (hit.until > now) return hit;
  movementLookups.delete(key);
  return null;
}

/** Solo para pruebas. */
export function resetPaymentState(): void {
  inflight.clear();
  unannounced.clear();
  movementLookups.clear();
}

async function requireFreshHistory(deps: SettlementDeps, hot: HotAccount): Promise<void> {
  const at = await historyClosedAt(deps, hot.horizon);
  if (at >= deps.now() - HISTORY_MAX_LAG_MS) return;
  throw new ApiError(
    503,
    "horizon_lagging",
    "Horizon de testnet va atrasado y no podemos confirmar que esta Idempotency-Key no se haya usado ya. Intenta en un minuto.",
    { "Retry-After": "30" },
  );
}

const USDC_NO_TRUST = new Set(["op_no_trust", "op_not_authorized", "op_no_issuer"]);
const USDC_NO_LIQUIDITY = new Set(["op_too_few_offers", "op_over_source_max", "op_offer_cross_self"]);

async function confirmedOrRead(tx: Transaction, hash: string, ledger: number | null, hot: HotAccount, deps: SettlementDeps): Promise<Movement> {
  // Leemos lo que quedó en Horizon (misma forma que GET y que un reintento); si todavía no aparece, usamos lo firmado.
  const read = await readMovement(hash, hot, deps).catch(() => null);
  const m = read ?? movementFromSigned(tx, hash, ledger, deps.now(), hot.publicKey);
  if (!m) throw new ApiError(500, "internal_error", "Ocurrió un error inesperado. Intenta de nuevo.");
  return m;
}

/** Replay: el movimiento que ya creó esta llave (o 422 si el cuerpo es otro). */
function replay(found: Movement, input: MovementInput, key: string): MovementResult {
  assertSameMovement(found, input);
  return { movement: found, replayed: true, announce: unannounced.delete(key) };
}

/** Choques de secuencia (o red ocupada) que se reintentan con la secuencia fresca antes de rendirse. */
const SEQ_RETRIES = 2;
/** Espera antes de reintentar cuando Horizon respondió 503 / TRY_AGAIN_LATER. */
const BUSY_RETRY_MS = 2_000;

/** Firma y envía (dentro de la cola `serial`). El plan ya se validó afuera. */
async function submitPlanned(input: MovementInput, idem: Idem, plan0: MovementPlan, limits: MovementLimits, deps: SettlementDeps): Promise<MovementResult> {
  const key = idem.memo.toString("hex");
  const hot = await getHotAccount(deps);
  // Primero el tope global (Horizon, sin gastar nada); después los límites por app e IP se gastan aquí: solo cuando
  // de verdad vamos a firmar.
  await limits.global?.(deps, hot);
  limits.take();
  // Hashes que envió esta petición y que pudieron entrar (respuesta ok, ambigua u ocupada sin descartar). Si termina
  // en error sin ninguno, el cupo de app e IP se devuelve: no salió nada.
  const mayHaveEntered = new Set<string>();
  try {
    const result = await submitLoop(input, idem, plan0, deps, hot, key, mayHaveEntered);
    if (!result.replayed) rememberMovement(key, result.movement, deps.now());
    else if (mayHaveEntered.size === 0) limits.giveBack?.(); // la llave ya la había usado otra petición
    return result;
  } catch (err) {
    if (mayHaveEntered.size === 0) limits.giveBack?.();
    // Algo que envió esta petición pudo entrar (p. ej. un 503 que sí entró y luego horizon_unavailable o
    // horizon_lagging): el replay que lo encuentre debe mandar el webhook payment.completed.
    else unannounced.add(key);
    throw err;
  }
}

async function submitLoop(
  input: MovementInput,
  idem: Idem,
  plan0: MovementPlan,
  deps: SettlementDeps,
  hot: HotAccount,
  key: string,
  mayHaveEntered: Set<string>,
): Promise<MovementResult> {
  let plan = plan0;
  const needXlm =
    (plan.op === "path" ? Number(plan.sendMax) : plan.op === "claim" && plan.buy ? Number(plan.buy.sendMax) : Number(input.amount)) + Number(MARKER_XLM) + 5;
  let seqRetries = 0;
  let feeRetried = false;
  let refilled = false;

  for (let attempt = 0; attempt < 4 + SEQ_RETRIES; attempt++) {
    // Saldo de la cuenta caliente: recarga con Friendbot si está baja; debajo del piso, 503 treasury_low sin enviar.
    const fresh = await ensureTreasury(deps, hot, needXlm);

    const sentAt = deps.now();
    const { tx, xdr, hash, maxTime } = buildMovementTx(hot, fresh.sequence, input, plan, idem, sentAt);
    const result = await submitTx(deps, hot.horizon, xdr, SUBMIT_WAIT_MS);
    if (result.kind !== "rejected") {
      noteSend("movement", hash, sentAt);
      mayHaveEntered.add(hash);
    }

    if (result.kind === "ok") {
      unannounced.delete(key);
      return { movement: await confirmedOrRead(tx, result.hash, result.ledger, hot, deps), replayed: false };
    }

    if (result.kind === "unknown") {
      // Respuesta ambigua: la transacción pudo entrar. Consultamos su hash hasta que Horizon haya ingerido un ledger
      // cerrado después de maxTime (desde ahí ya no puede entrar). Un reintento con la misma llave mientras tanto es
      // seguro: el marcador hace que solo una de las dos transacciones pueda entrar.
      const deadline = maxTime * 1000 + AMBIGUOUS_GRACE_MS;
      for (;;) {
        const gastada = seqRetries < SEQ_RETRIES && (await sequenceSpent(deps, hot, fresh.sequence));
        const closed = await historyClosedAt(deps, hot.horizon).catch(() => null);
        const { status, data } = await hget<{ hash: string; ledger: number; successful: boolean }>(deps, `${hot.horizon}/transactions/${hash}`).catch(() => ({
          status: 0,
          data: null,
        }));
        if (status === 200 && data?.successful) {
          unannounced.delete(key);
          return { movement: await confirmedOrRead(tx, hash, data.ledger ?? null, hot, deps), replayed: false };
        }
        if (gastada && status === 404 && closed !== null && closed >= sentAt) {
          // Otra instancia firmó con la misma secuencia y ganó: no esperamos los ~35 s de la ventana (bloquearían la
          // cola). El hash se queda en mayHaveEntered por si la réplica de Horizon iba atrasada.
          break;
        }
        if (closed !== null && closed > maxTime * 1000 && (status === 404 || status === 200)) {
          mayHaveEntered.delete(hash); // ya no puede entrar
          // Pudo ganar otra instancia con esta misma llave: entonces el pago sí existe y se devuelve.
          const ganador = await findMovementByMarker(idem, hot, deps);
          if (ganador) return replay(ganador, input, key);
          throw new ApiError(502, "payment_failed", "Horizon no confirmó el envío y la transacción ya no puede entrar. Reintenta con la misma Idempotency-Key: no se pagará dos veces.");
        }
        if (deps.now() > deadline) {
          unannounced.add(key);
          throw new ApiError(
            503,
            "payment_pending",
            "Enviamos la transacción pero Horizon de testnet todavía no la confirma. Reintenta en un minuto con la misma Idempotency-Key: no se pagará dos veces.",
            { "Retry-After": "30" },
          );
        }
        await deps.sleep(2_500);
      }
      // Si la que ganó usó esta misma llave, el pago ya existe; si no, se firma otra vez con la secuencia fresca.
      const ganador = await findMovementByMarker(idem, hot, deps);
      if (ganador && !mayHaveEntered.has(ganador.hash)) return replay(ganador, input, key);
      seqRetries++;
      continue;
    }

    if (result.kind === "busy") {
      // 503 / TRY_AGAIN_LATER: casi seguro no entró. Esperamos y la armamos otra vez con la secuencia fresca; si de
      // todos modos entró, el reintento choca con el marcador (op_already_exists) y devolvemos ese movimiento.
      if (seqRetries >= SEQ_RETRIES) {
        throw new ApiError(503, "horizon_unavailable", "Horizon de testnet está ocupado y no aceptó el envío. Reintenta con la misma Idempotency-Key en unos segundos: no se pagará dos veces.", {
          "Retry-After": "10",
        });
      }
      seqRetries++;
      await deps.sleep(BUSY_RETRY_MS);
      continue;
    }

    // Rechazo definitivo: la transacción NO entró.
    const ops = result.ops;
    const markerCode = ops[tx.operations.length - 1];
    if (markerCode === "op_already_exists") {
      // La cuenta marcador ya existe: otra petición con esta misma llave (otra instancia o un envío ambiguo anterior)
      // ya entró. Devolvemos ese movimiento; nunca enviamos otro.
      const other = await findMovementByMarker(idem, hot, deps);
      // Si es una transacción que envió ESTA petición (un 503 que sí entró), es el primer envío, no un replay.
      if (other && mayHaveEntered.has(other.hash)) {
        assertSameMovement(other, input);
        unannounced.delete(key);
        return { movement: other, replayed: false };
      }
      if (other) return replay(other, input, key);
      throw new ApiError(409, "idempotency_in_progress", "Otra petición con esta Idempotency-Key sigue en curso. Espera a que termine y reintenta con la misma llave.", {
        "Retry-After": "2",
      });
    }
    const feeBlocked = result.tx === "tx_insufficient_fee";
    // tx_insufficient_fee solo es un choque de secuencia si hay una transacción propia que pueda seguir en la cola de
    // core. Si no, es surge pricing: nada va a subir la secuencia y esperarla bloquearía la cola serial. Un solo
    // reintento corto y, si sigue, 502 payment_failed (el cupo se devuelve: no salió nada).
    const ownPending = mayHaveEntered.size > 0 || recentlySent(deps.now());
    if (feeBlocked && !ownPending && !feeRetried) {
      feeRetried = true;
      await deps.sleep(BUSY_RETRY_MS);
      continue;
    }
    if ((result.tx === "tx_bad_seq" || (feeBlocked && ownPending)) && seqRetries < SEQ_RETRIES) {
      // Otra transacción de la cuenta caliente gastó esta secuencia (tx_bad_seq) o la tiene pendiente en la cola de
      // core (tx_insufficient_fee: reemplazo sin comisión suficiente), p. ej. otra instancia. Esperamos a que Horizon
      // la ingiera y volvemos a armarla con la secuencia fresca.
      seqRetries++;
      await waitForSequence(deps, hot, BigInt(fresh.sequence) + BigInt(1));
      continue;
    }
    if ((ops.includes("op_underfunded") || ops.includes("op_low_reserve")) && !refilled) {
      refilled = true;
      await refill(deps, hot);
      continue;
    }
    if (ops.includes("op_no_destination")) {
      throw new ApiError(409, "destination_not_found", "La cuenta destino ya no existe en testnet (la testnet se reinicia cada cierto tiempo). Fondéala con Friendbot y vuelve a intentar.");
    }
    if (ops[0] === "op_already_exists" && plan.op === "create_account") {
      // Alguien creó la cuenta destino mientras enviábamos: la transacción no entró, así que pagamos directo.
      plan = { op: "payment" };
      continue;
    }
    if (input.asset === "USDC" && ops.some((c) => USDC_NO_TRUST.has(c))) {
      throw new ApiError(409, "no_trustline", "La red rechazó el USDC de prueba: la cuenta destino no tiene trustline autorizada al USDC de Circle.");
    }
    if (input.asset === "USDC" && ops.includes("op_line_full")) {
      throw new ApiError(409, "trustline_full", "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).");
    }
    if (input.asset === "USDC" && ops.some((c) => USDC_NO_LIQUIDITY.has(c))) throw noLiquidity();
    throw new ApiError(
      502,
      "payment_failed",
      `La red de testnet rechazó el envío (${[result.tx, ...ops].filter(Boolean).join(", ") || "sin código"}). Reintenta con la misma Idempotency-Key: no se pagará dos veces.`,
    );
  }
  throw new ApiError(502, "payment_failed", "No pudimos completar el envío en testnet. Reintenta con la misma Idempotency-Key: no se pagará dos veces.");
}

async function runMovement(input: MovementInput, idem: Idem, limits: MovementLimits, deps: SettlementDeps): Promise<MovementResult> {
  const key = idem.memo.toString("hex");
  // Defensa en profundidad: el tope se revisa también aquí, no solo al leer el cuerpo.
  const cap = PAYMENT_CAPS[input.asset];
  const stroops = toStroops(input.amount);
  if (stroops === null || stroops > BigInt(cap) * STROOPS) {
    throw bad("amount_too_high", `El tope de la beta es de ${cap} ${input.asset} de prueba por movimiento.`);
  }
  const hot = await getHotAccount(deps);
  if (input.destination === hot.publicKey || input.destination === idem.marker) {
    throw new ApiError(400, "invalid_destination", "El destino no puede ser la cuenta de liquidación de Mongli.mou.");
  }

  // 1) ¿Ya existe? Primero la caché por llave (sin red). Si no, dos consultas (historia al día + marcador), fuera de la
  //    cola, después de gastar una consulta de estado de la IP. Un replay nunca gasta los límites de envíos.
  const hit = cachedMovement(key, deps.now());
  if (hit?.value) return replay(hit.value, input, key);
  if (!hit) {
    limits.lookup?.();
    await requireFreshHistory(deps, hot);
    const existing = await findMovementByMarker(idem, hot, deps);
    rememberMovement(key, existing, deps.now());
    if (existing) return replay(existing, input, key);
  }

  // 2) Límites sin red: los de envíos (sin gastarlos) y los intentos por app e IP (estos sí se cuentan).
  limits.check();
  limits.attempt();

  // 3) Validación del destino en Horizon, fuera de la cola compartida con la rampa.
  const plan = await planMovement(input, hot, deps);

  // 4) Firmar y enviar: un envío a la vez por proceso con la misma cuenta caliente.
  return serial(() => submitPlanned(input, idem, plan, limits, deps));
}

/**
 * Envía un pago o crea un saldo reclamable, idempotente por la marca y la cuenta marcador de `idem`.
 * - Otra petición con la misma llave en curso en este proceso → 409 idempotency_in_progress.
 * - Más de MAX_MOVEMENTS_IN_FLIGHT en curso → 503 movements_busy (tope de la cola).
 * - Los límites de envíos solo se gastan al firmar: un replay o un error de validación no los gasta.
 */
export function sendMovement(
  input: MovementInput,
  idem: Idem,
  limits: MovementLimits = NO_LIMITS,
  deps: SettlementDeps = defaultSettlementDeps,
): Promise<MovementResult> {
  const key = idem.memo.toString("hex");
  if (inflight.has(key)) {
    return Promise.reject(
      new ApiError(409, "idempotency_in_progress", "Otra petición con esta Idempotency-Key sigue en curso. Espera a que termine y reintenta con la misma llave.", {
        "Retry-After": "2",
      }),
    );
  }
  if (inflight.size >= MAX_MOVEMENTS_IN_FLIGHT) {
    return Promise.reject(
      new ApiError(503, "movements_busy", "Hay demasiados pagos de prueba en curso en este momento. Reintenta en unos segundos con la misma Idempotency-Key.", {
        "Retry-After": "5",
      }),
    );
  }
  const p = runMovement(input, idem, limits, deps).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, p);
  return p;
}

/* ------------------------------------------------------------------ */
/* Estado de un saldo reclamable                                       */
/* ------------------------------------------------------------------ */

export type ClaimStatus = "pending" | "expired" | "claimed" | "reclaimed";
export type ClaimState = { status: ClaimStatus; claimedAt: string | null; claimHash: string | null };

type ClaimOpsPage = {
  _embedded?: { records?: { type: string; source_account?: string; claimant?: string; transaction_hash?: string; created_at?: string; transaction_successful?: boolean }[] };
};

/**
 * pending = el destino lo puede reclamar · expired = pasó el plazo y solo la cuenta de Mongli.mou lo puede recuperar
 * claimed = lo reclamó el destino · reclaimed = lo recuperó la cuenta de Mongli.mou.
 */
export async function getClaimState(m: Movement, hot: HotAccount, deps: SettlementDeps = defaultSettlementDeps): Promise<ClaimState> {
  if (!m.balanceId) throw new ApiError(500, "internal_error", "Ocurrió un error inesperado. Intenta de nuevo.");
  const { data } = await hget<{ id: string }>(deps, `${hot.horizon}/claimable_balances/${m.balanceId}`);
  if (data) {
    const expired = m.expiresAt !== undefined && deps.now() >= Date.parse(m.expiresAt);
    return { status: expired ? "expired" : "pending", claimedAt: null, claimHash: null };
  }
  const { data: ops } = await hget<ClaimOpsPage>(deps, `${hot.horizon}/claimable_balances/${m.balanceId}/operations?order=desc&limit=20`);
  for (const r of ops?._embedded?.records ?? []) {
    if (r.type !== "claim_claimable_balance" || r.transaction_successful === false) continue;
    const who = r.claimant ?? r.source_account;
    return {
      status: who === hot.publicKey ? "reclaimed" : "claimed",
      claimedAt: r.created_at ?? null,
      claimHash: r.transaction_hash && HASH_RE.test(r.transaction_hash) ? r.transaction_hash : null,
    };
  }
  throw new ApiError(503, "claim_lookup_incomplete", "El saldo ya no está en Horizon de testnet pero todavía no vemos quién lo reclamó. Intenta en unos segundos.", {
    "Retry-After": "10",
  });
}

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export const PAYMENT_ID_RE = /^pay_[0-9a-f]{64}$/;
export const CLAIM_ID_RE = /^clm_[0-9a-f]{64}$/;
export const paymentId = (hash: string) => `pay_${hash}`;
export const claimId = (hash: string) => `clm_${hash}`;

const ASSET_NOTE: Record<PaymentAsset, string> = {
  XLM: "XLM de prueba",
  USDC: "USDC de prueba de Circle",
};

export function paymentView(m: Movement, hot: Pick<HotAccount, "publicKey">) {
  return {
    ok: true,
    object: "payment",
    mode: "test",
    network: "testnet",
    real: true,
    id: paymentId(m.hash),
    status: "completed",
    asset: m.asset,
    amount: m.amount,
    destination: m.destination,
    from: hot.publicKey,
    operation: m.operation,
    hash: m.hash,
    ledger: m.ledger,
    createdAt: m.createdAt,
    explorerUrl: explorerTx(m.hash),
    note:
      `Pago real en la testnet de Stellar: ${m.amount} ${ASSET_NOTE[m.asset]}, sin valor real.` +
      (m.operation === "create_account" ? " La cuenta destino no existía: este pago la creó." : "") +
      (m.operation === "path_payment_strict_receive" ? ` Comprado en el DEX de testnet con hasta ${m.maxSourceXlm} XLM de prueba.` : ""),
  };
}

const CLAIM_TEXT: Record<ClaimStatus, string> = {
  pending: "Esperando a que el destino lo reclame.",
  expired: "Venció sin reclamarse: ahora solo la cuenta de Mongli.mou lo puede recuperar.",
  claimed: "El destino ya lo reclamó.",
  reclaimed: "Venció y la cuenta de Mongli.mou lo recuperó.",
};

export function claimView(m: Movement, hot: Pick<HotAccount, "publicKey">, state: ClaimState) {
  return {
    ok: true,
    object: "claim",
    mode: "test",
    network: "testnet",
    real: true,
    id: claimId(m.hash),
    status: state.status,
    statusText: CLAIM_TEXT[state.status],
    asset: m.asset,
    amount: m.amount,
    destination: m.destination,
    from: hot.publicKey,
    balanceId: m.balanceId ?? null,
    expiresInDays: m.expiresInDays ?? null,
    expiresAt: m.expiresAt ?? null,
    hash: m.hash,
    ledger: m.ledger,
    createdAt: m.createdAt,
    explorerUrl: explorerTx(m.hash),
    claimedAt: state.claimedAt,
    claimHash: state.claimHash,
    claimExplorerUrl: state.claimHash ? explorerTx(state.claimHash) : null,
    claimPage: `/reclamar/${claimId(m.hash)}`,
    claimPageEs: `/es/reclamar/${claimId(m.hash)}`,
    note: `Saldo reclamable real en la testnet de Stellar: ${m.amount} ${ASSET_NOTE[m.asset]}, sin valor real. El destino lo reclama antes del vencimiento firmando la operación Claim Claimable Balance en testnet (por ejemplo con Stellar Laboratory y Freighter).`,
  };
}
