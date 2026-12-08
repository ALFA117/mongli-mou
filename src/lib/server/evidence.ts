/**
 * Evidencia on-chain completa (contrato C1): rampa, pagos y saldos reclamables REALES en la TESTNET de Stellar,
 * leídos de la historia de la cuenta caliente en Horizon. Sin base de datos.
 *
 * Clasificación de cada transacción que salió de la cuenta caliente (se lee el sobre, envelope_xdr):
 * - memo de texto «mongli:onr_test_…» con un payment o path payment → rampa (la orden se liquidó; el SPEI fue simulado).
 * - memo hash con la marca de idempotencia (idempotency.ts) → pago (payment / create_account / path payment) o
 *   saldo reclamable (create_claimable_balance), según la marca. Ver movementFromTx en payments.ts.
 * - Lo demás (recargas con Friendbot, transacciones ajenas) no cuenta.
 *
 * Se revisan como máximo EVIDENCE_MAX_PAGES páginas de 200 transacciones: si la historia es más larga,
 * `truncated: true` y los conteos son un mínimo. La testnet se reinicia cada cierto tiempo y borra la historia.
 *
 * Solo para el servidor. Toda la red pasa por `deps.fetch` (las pruebas simulan Horizon).
 */

import { FeeBumpTransaction, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { cached } from "./cache";
import { orderIdFromMemo } from "./orders";
import { claimId, movementFromTx, paymentId } from "./payments";
import {
  defaultSettlementDeps,
  explorerAccount,
  explorerTx,
  getHotAccount,
  hget,
  SETTLEMENT_MARKER_XLM,
  TESTNET_PASSPHRASE,
  TESTNET_USDC_ISSUER,
  type SettlementDeps,
} from "./settlement";

export type EvidenceItem = {
  type: "ramp" | "payment" | "claim";
  /** onr_test_… (rampa), pay_<hash> o clm_<hash>. */
  id: string | null;
  hash: string;
  at: string;
  asset: "XLM" | "USDC";
  amount: string;
  destination: string;
  explorerUrl: string;
};

export type AllEvidence = {
  network: "testnet";
  account: string;
  counts: { ramp: number; payment: number; claim: number; total: number };
  items: EvidenceItem[];
  fetchedAt: string;
  /* Extras (opcionales en el tipo para no romper a quien arma un AllEvidence a mano; getAllEvidence siempre los llena). */
  /** true = hay más historia de la que revisamos: los conteos son un mínimo. */
  truncated?: boolean;
  /** Transacciones de la cuenta caliente revisadas. */
  scanned?: number;
  explorerAccountUrl?: string;
};

export const EVIDENCE_MAX_PAGES = 5;
const PAGE = 200;
const HASH_RE = /^[0-9a-f]{64}$/;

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

/** Liquidación de la rampa a partir del sobre; null si no es nuestra. */
function rampFromTx(tx: HorizonTx, hot: string): EvidenceItem | null {
  if (tx.source_account !== hot || tx.successful === false || tx.memo_type !== "text" || !HASH_RE.test(tx.hash) || !tx.envelope_xdr) return null;
  const orderId = orderIdFromMemo(tx.memo);
  if (!orderId) return null;
  let t: Transaction;
  try {
    const env = TransactionBuilder.fromXDR(tx.envelope_xdr, TESTNET_PASSPHRASE);
    if (env instanceof FeeBumpTransaction) return null;
    t = env;
  } catch {
    return null;
  }
  // Una operación (liquidaciones anteriores) o dos: el pago y, al final, la cuenta marcador de la orden (1 XLM).
  const ops = t.operations;
  const last = ops[ops.length - 1];
  const withMarker = ops.length === 2 && last.type === "createAccount" && last.startingBalance === SETTLEMENT_MARKER_XLM;
  if (t.source !== hot || (ops.length !== 1 && !withMarker)) return null;
  const op = ops[0];
  const base = { type: "ramp" as const, id: orderId, hash: tx.hash, at: tx.created_at, explorerUrl: explorerTx(tx.hash) };
  if (op.type === "payment" && op.asset.isNative()) {
    return { ...base, asset: "XLM", amount: op.amount, destination: op.destination };
  }
  if (op.type === "pathPaymentStrictReceive" && !op.destAsset.isNative() && op.destAsset.getCode() === "USDC" && op.destAsset.getIssuer() === TESTNET_USDC_ISSUER) {
    return { ...base, asset: "USDC", amount: op.destAmount, destination: op.destination };
  }
  return null;
}

/** Clasifica una transacción de Horizon de la cuenta caliente; null si no es evidencia nuestra. */
export function classifyTx(tx: HorizonTx, hot: string): EvidenceItem | null {
  if (tx.memo_type === "text") return rampFromTx(tx, hot);
  if (tx.memo_type !== "hash") return null;
  const m = movementFromTx(tx, hot);
  if (!m) return null;
  return {
    type: m.kind,
    id: m.kind === "payment" ? paymentId(m.hash) : claimId(m.hash),
    hash: m.hash,
    at: m.createdAt,
    asset: m.asset,
    amount: m.amount,
    destination: m.destination,
    explorerUrl: explorerTx(m.hash),
  };
}

/** Recorre la historia (más nueva primero) y junta la evidencia. */
export async function collectEvidence(limit = 50, deps: SettlementDeps = defaultSettlementDeps): Promise<AllEvidence> {
  const hot = await getHotAccount(deps);
  const counts = { ramp: 0, payment: 0, claim: 0, total: 0 };
  const items: EvidenceItem[] = [];
  let scanned = 0;
  let truncated = true;
  let url: string | null = `${hot.horizon}/accounts/${hot.publicKey}/transactions?order=desc&limit=${PAGE}`;
  for (let page = 0; page < EVIDENCE_MAX_PAGES && url; page++) {
    const { data }: { data: TxPage | null } = await hget<TxPage>(deps, url);
    const records = data?._embedded?.records ?? [];
    for (const r of records) {
      scanned++;
      const item = classifyTx(r, hot.publicKey);
      if (!item) continue;
      counts[item.type]++;
      counts.total++;
      if (items.length < limit) items.push(item);
    }
    if (records.length < PAGE) {
      truncated = false;
      break;
    }
    const next: string | undefined = data?._links?.next?.href;
    // Solo seguimos enlaces del mismo Horizon de testnet; si falta o es ajeno, la historia queda truncada.
    url = typeof next === "string" && next.startsWith(`${hot.horizon}/`) ? next : null;
  }
  return {
    network: "testnet",
    account: hot.publicKey,
    counts,
    items,
    fetchedAt: new Date(deps.now()).toISOString(),
    truncated,
    scanned,
    explorerAccountUrl: explorerAccount(hot.publicKey),
  };
}

/**
 * Evidencia de rampa, pagos y saldos reclamables (caché de 15 s).
 * Una sola entrada de caché con los 200 movimientos más nuevos; cada `limit` se recorta de ahí. Así variar
 * ?limit= no evita el caché ni multiplica las lecturas a Horizon.
 */
export const EVIDENCE_CACHE_ITEMS = 200;
export async function getAllEvidence(limit = 50, deps: SettlementDeps = defaultSettlementDeps): Promise<AllEvidence> {
  const n = Math.max(1, Math.min(EVIDENCE_CACHE_ITEMS, Math.floor(Number.isFinite(limit) ? limit : 50)));
  const full = await cached("all-evidence", 15_000, () => collectEvidence(EVIDENCE_CACHE_ITEMS, deps));
  return full.items.length <= n ? full : { ...full, items: full.items.slice(0, n) };
}
