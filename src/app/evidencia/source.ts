/*
 * Fuente de datos de /evidencia.
 * - Primero: getAllEvidence() (contrato C1, src/lib/server/evidence.ts): rampa, pagos y saldos reclamables.
 * - Si falla: getEvidence() de settlement.ts (solo liquidaciones de la rampa), y la página lo dice.
 * Solo servidor.
 */

import { getEvidence } from "@/lib/server/settlement";
import { getAllEvidence, type AllEvidence, type EvidenceItem } from "@/lib/server/evidence";

export type { AllEvidence, EvidenceItem };

export type EvidenceView = {
  /** "all" = rampa + pagos + reclamables; "ramp" = respaldo con solo la rampa. */
  scope: "all" | "ramp";
  data: AllEvidence;
  /** true = hay más historia de la que revisamos: los conteos son un mínimo. */
  truncated: boolean;
  explorerAccountUrl: string;
};

const explorerAccount = (id: string) => `https://stellar.expert/explorer/testnet/account/${id}`;

async function rampOnly(limit: number): Promise<EvidenceView> {
  const e = await getEvidence(limit);
  const items: EvidenceItem[] = e.items.map((s) => ({
    type: "ramp",
    id: s.orderId,
    hash: s.hash,
    at: s.createdAt,
    asset: s.asset,
    amount: s.amount,
    destination: s.to,
    explorerUrl: s.explorerUrl,
  }));
  return {
    scope: "ramp",
    truncated: !e.complete,
    explorerAccountUrl: e.explorerAccountUrl,
    data: {
      network: "testnet",
      account: e.account,
      counts: { ramp: e.total, payment: 0, claim: 0, total: e.total },
      items,
      fetchedAt: e.updatedAt,
    },
  };
}

export async function loadEvidence(limit = 30): Promise<EvidenceView> {
  try {
    const data = await getAllEvidence(limit);
    return { scope: "all", data, truncated: data.truncated === true, explorerAccountUrl: data.explorerAccountUrl ?? explorerAccount(data.account) };
  } catch {
    // Si la vista completa falla, al menos mostramos la rampa (y la página avisa que es parcial).
    return rampOnly(limit);
  }
}
