/**
 * Lo que la página /reclamar/{id} lee de Horizon de testnet, con una memoria corta compartida por todas las visitas.
 *
 * Por qué: la página se arma por petición y cada visita a un saldo que sí existe costaba 2 o 3 consultas a Horizon
 * (la transacción y el estado del saldo). El Proxy (reclamar-proxy.ts) ya limita por IP lo que llega aquí, pero las
 * peticiones RSC de la navegación (/…segments/…rsc) no pasan por él y muchas IPs pueden pedir el mismo saldo. Con esta
 * memoria, un saldo se lee a lo más una vez cada SALDO_TTL_MS por instancia, y las visitas simultáneas comparten la
 * misma consulta.
 *
 * - Lo que se guarda: el saldo leído (o null si no es un saldo nuestro). SALDO_TTL_MS es corto porque el estado
 *   cambia («Por reclamar» → «Reclamado») y la página promete verlo en unos segundos.
 * - Los errores (Horizon caído, servidor sin configurar) no se guardan: la siguiente visita vuelve a intentar.
 * - Con tope de tamaño: al llenarse sale la más vieja.
 *
 * Solo para el servidor.
 */

import { getClaimState, readMovement, type ClaimState, type Movement } from "./payments";
import { getHotAccount } from "./settlement";

export const SALDO_TTL_MS = 5_000;
const SALDO_MAX = 500;

export type Saldo = { m: Movement; state: ClaimState; hot: string } | null;

export type SaldoDeps = {
  now: () => number;
  /** Lee el saldo de Horizon: null si la transacción no es un saldo reclamable nuestro. */
  leer: (id: string) => Promise<Saldo>;
};

async function leerDeHorizon(id: string): Promise<Saldo> {
  const hot = await getHotAccount();
  const m = await readMovement(id.slice(4), hot);
  if (!m || m.kind !== "claim") return null;
  return { m, state: await getClaimState(m, hot), hot: hot.publicKey };
}

const defaultDeps: SaldoDeps = { now: () => Date.now(), leer: leerDeHorizon };

const memoria = new Map<string, { until: number; value: Promise<Saldo> }>();

/** El saldo `id` (clm_ + 64 hex, en minúsculas) tal como lo muestra la página. Lanza si Horizon falla. */
export function leerSaldo(id: string, deps: SaldoDeps = defaultDeps): Promise<Saldo> {
  const now = deps.now();
  const hit = memoria.get(id);
  if (hit && hit.until > now) return hit.value;
  memoria.delete(id);
  if (memoria.size >= SALDO_MAX) {
    const oldest = memoria.keys().next().value;
    if (oldest !== undefined) memoria.delete(oldest);
  }
  const value = deps.leer(id);
  const entry = { until: now + SALDO_TTL_MS, value };
  memoria.set(id, entry);
  // Un error no se recuerda (solo si sigue siendo esta entrada: no borrar una más nueva).
  value.catch(() => {
    if (memoria.get(id) === entry) memoria.delete(id);
  });
  return value;
}

/** Solo para pruebas. */
export function resetSaldoCache(): void {
  memoria.clear();
}
