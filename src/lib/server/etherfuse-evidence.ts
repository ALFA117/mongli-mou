/**
 * Evidencia de las órdenes de la rampa que procesó el sandbox de Etherfuse. Sin base de datos: la lista sale de su API
 * (GET /orders) y cada hash se revisa en Horizon.
 *
 * - Solo cuentan las órdenes creadas por nuestra API: su memo es «mongli:onr_test_…». Las hechas a mano en el panel de
 *   Etherfuse no traen memo.
 * - «completed» es lo que dice Etherfuse: completada y con hash. «verified» es lo comprobado: ese hash es una transacción
 *   exitosa de testnet cuya comisión pagó su cuenta de fondeo. Si Horizon no responde, queda «sin revisar».
 *
 * Solo para el servidor.
 */

import { cached } from "./cache";
import { ETHERFUSE_USDC, etherfuseClient, findDelivery, readEtherfuseConfig } from "./etherfuse";
import { orderIdFromMemo } from "./orders";
import { defaultSettlementDeps, explorerTx, type SettlementDeps } from "./settlement";

const MAX_PAGES = 5;
const MAX_ITEMS = 50;
const PARALLEL_LOOKUPS = 5;

export type EtherfuseEvidenceItem = {
  /** Nuestra orden: onr_test_…. */
  id: string;
  /** La misma orden en Etherfuse. */
  providerOrderId: string;
  at: string;
  amountMxn: string;
  amountUsdc: string;
  /** Primeras y últimas letras de la wallet, como las da Etherfuse. */
  destination: string | null;
  hash: string;
  ledger: number | null;
  /** true: Etherfuse firmó la entrega. false: la transacción no es suya. null: Horizon no respondió o aún no la tiene. */
  verified: boolean | null;
  explorerUrl: string;
};

export type EtherfuseEvidence = {
  provider: "etherfuse_sandbox";
  /** created: todas las órdenes; completed: completadas según Etherfuse; verified: además revisadas en Horizon (de las mostradas). */
  counts: { created: number; completed: number; verified: number };
  items: EtherfuseEvidenceItem[];
  fetchedAt: string;
  /** true = hay más órdenes de las que leímos o mostramos: los conteos son un mínimo. */
  truncated: boolean;
};

export async function collectEtherfuseEvidence(deps: SettlementDeps = defaultSettlementDeps): Promise<EtherfuseEvidence> {
  const { orders, complete } = await etherfuseClient(deps).listOrders(MAX_PAGES);
  const ours = orders.flatMap((o) => {
    const id = orderIdFromMemo(o.memo);
    return id && o.destinationAsset === ETHERFUSE_USDC ? [{ ...o, orderId: id }] : [];
  });
  const completed = ours.flatMap((o) => (o.status === "completed" && o.deliveryHash ? [{ ...o, hash: o.deliveryHash }] : []));
  const shown = completed.slice(0, MAX_ITEMS);
  const items: EtherfuseEvidenceItem[] = [];
  for (let i = 0; i < shown.length; i += PARALLEL_LOOKUPS) {
    const batch = await Promise.all(
      shown.slice(i, i + PARALLEL_LOOKUPS).map(async (o): Promise<EtherfuseEvidenceItem> => {
        const delivery = await findDelivery(o.hash, deps);
        return {
          id: o.orderId,
          providerOrderId: o.id,
          at: delivery?.createdAt ?? o.completedAt ?? o.createdAt ?? new Date(deps.now()).toISOString(),
          amountMxn: o.sourceAmount,
          amountUsdc: o.destinationAmount,
          destination: o.destinationPreview,
          hash: o.hash,
          ledger: delivery?.ledger ?? null,
          verified: delivery ? delivery.signedByEtherfuse : null,
          explorerUrl: explorerTx(o.hash),
        };
      }),
    );
    items.push(...batch);
  }
  return {
    provider: "etherfuse_sandbox",
    counts: { created: ours.length, completed: completed.length, verified: items.filter((i) => i.verified).length },
    items,
    fetchedAt: new Date(deps.now()).toISOString(),
    truncated: !complete || completed.length > shown.length,
  };
}

/** Caché de 30 s. null si este servidor no tiene la llave del sandbox; lanza si Etherfuse no responde. */
export async function getEtherfuseEvidence(deps: SettlementDeps = defaultSettlementDeps): Promise<EtherfuseEvidence | null> {
  if (!readEtherfuseConfig(deps.env).ok) return null;
  return cached("etherfuse-evidence", 30_000, () => collectEtherfuseEvidence(deps));
}
