/**
 * Evidencia de las órdenes de la rampa que procesó el sandbox de Etherfuse. Sin base de datos: la lista sale de su API
 * (GET /orders) y cada hash se revisa en Horizon.
 *
 * - Solo cuentan las órdenes creadas por nuestra API: su memo es «mongli:onr_test_…». Las hechas a mano en el panel de
 *   Etherfuse no traen memo.
 * - Los conteos y la lista son los del sprint: creadas dentro de SPRINT_WINDOW y de 100 a 500 MXN, que es lo que se
 *   comprometió. Las demás completadas (pruebas de antes, de otro monto) van en «outside» y no suman.
 * - «completed» es lo que dice Etherfuse: completada y con hash. «verified» es lo comprobado: ese hash es una transacción
 *   exitosa de testnet cuya comisión pagó su cuenta de fondeo. Si Horizon no responde, queda «sin revisar».
 *
 * Solo para el servidor.
 */

import { cached } from "./cache";
import { ETHERFUSE_USDC, etherfuseClient, findDelivery, readEtherfuseConfig, type EtherfuseOrder } from "./etherfuse";
import { orderIdFromMemo } from "./orders";
import { defaultSettlementDeps, explorerTx, type SettlementDeps } from "./settlement";

/** Qué órdenes cuentan: del 4 de enero al 2 de febrero de 2027 (Ciudad de México), sin incluir `to`. Iguales a las de scripts/metricas-cierre.mjs. */
export const SPRINT_WINDOW = { from: "2027-01-04T06:00:00Z", to: "2027-02-03T06:00:00Z", minMxn: 100, maxMxn: 500 };

const MAX_PAGES = 50;
const MAX_ITEMS = 100;
const MAX_OUTSIDE = 50;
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
  /** Solo cuentan las creadas desde `from` y antes de `to`, de minMxn a maxMxn. */
  window: typeof SPRINT_WINDOW;
  /** created: órdenes creadas; completed: completadas según Etherfuse; verified: además revisadas en Horizon (de las mostradas); outside: completadas que no cuentan. */
  counts: { created: number; completed: number; verified: number; outside: number };
  items: EtherfuseEvidenceItem[];
  /** Completadas que no cuentan, por su fecha o su monto: las 50 más recientes. */
  outside: EtherfuseEvidenceItem[];
  fetchedAt: string;
  /** true = hay más órdenes que cuentan de las que leímos o mostramos: los conteos son un mínimo. */
  truncated: boolean;
};

function inSprint(o: EtherfuseOrder): boolean {
  const created = Date.parse(o.createdAt ?? "");
  const mxn = Number(o.sourceAmount);
  return created >= Date.parse(SPRINT_WINDOW.from) && created < Date.parse(SPRINT_WINDOW.to) && mxn >= SPRINT_WINDOW.minMxn && mxn <= SPRINT_WINDOW.maxMxn;
}

export async function collectEtherfuseEvidence(deps: SettlementDeps = defaultSettlementDeps): Promise<EtherfuseEvidence> {
  const { orders, complete } = await etherfuseClient(deps).listOrders(MAX_PAGES);
  const ours = orders.flatMap((o) => {
    const id = orderIdFromMemo(o.memo);
    return id && o.destinationAsset === ETHERFUSE_USDC ? [{ ...o, orderId: id }] : [];
  });
  const completed = ours.flatMap((o) => (o.status === "completed" && o.deliveryHash ? [{ ...o, hash: o.deliveryHash }] : []));
  const counted = completed.filter(inSprint);
  const shown = counted.slice(0, MAX_ITEMS);
  const all = [...shown, ...completed.filter((o) => !inSprint(o)).slice(0, MAX_OUTSIDE)];
  const checked: EtherfuseEvidenceItem[] = [];
  for (let i = 0; i < all.length; i += PARALLEL_LOOKUPS) {
    const batch = await Promise.all(
      all.slice(i, i + PARALLEL_LOOKUPS).map(async (o): Promise<EtherfuseEvidenceItem> => {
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
    checked.push(...batch);
  }
  const items = checked.slice(0, shown.length);
  return {
    provider: "etherfuse_sandbox",
    window: SPRINT_WINDOW,
    counts: { created: ours.filter(inSprint).length, completed: counted.length, verified: items.filter((i) => i.verified).length, outside: completed.length - counted.length },
    items,
    outside: checked.slice(shown.length),
    fetchedAt: new Date(deps.now()).toISOString(),
    truncated: !complete || counted.length > shown.length,
  };
}

/** Caché de 30 s. null si este servidor no tiene la llave del sandbox; lanza si Etherfuse no responde. */
export async function getEtherfuseEvidence(deps: SettlementDeps = defaultSettlementDeps): Promise<EtherfuseEvidence | null> {
  if (!readEtherfuseConfig(deps.env).ok) return null;
  return cached("etherfuse-evidence", 30_000, () => collectEtherfuseEvidence(deps));
}
