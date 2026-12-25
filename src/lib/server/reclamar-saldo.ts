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
 * Límites propios (no dependen del Proxy): lo que NO sale de la memoria va a Horizon, y a esta función también llegan
 * peticiones que no pasan por el Proxy (las RSC de la navegación, cuyo path lleva punto y el matcher deja fuera). Sin
 * límite aquí, un id clm_ al azar por petición sería una consulta a Horizon por petición, desde la IP de salida
 * compartida de Vercel, y el límite por IP de Horizon público cortaría pagos, saldos y rampa. Así que cada lectura que
 * va a Horizon gasta:
 * - una de PAGINA_POR_IP_POR_MINUTO de la IP de quien la pide (cubeta propia, distinta de la del Proxy: una visita
 *   normal pasa por los dos y no debe contar doble), y
 * - una de PAGINA_POR_INSTANCIA_POR_MINUTO de la instancia, que acota lo que muchas IP juntas le piden a Horizon.
 * Sin cupo, lanza ApiError 429 lookups_limited sin consultar Horizon (la página muestra el aviso; no se recuerda).
 *
 * Solo para el servidor.
 */

import { ApiError, releaseRateLimit, takeRateLimit } from "./http";
import { getClaimState, readMovement, type ClaimState, type Movement } from "./payments";
import { getHotAccount } from "./settlement";

export const SALDO_TTL_MS = 5_000;
const SALDO_MAX = 500;

/** Lecturas de saldos que llegan a Horizon desde la página, por IP y minuto. */
export const PAGINA_POR_IP_POR_MINUTO = 30;
/** Lecturas de saldos que llegan a Horizon desde la página, por instancia y minuto (todas las IP juntas). */
export const PAGINA_POR_INSTANCIA_POR_MINUTO = 60;
const INSTANCIA = "reclamar-pagina:instancia";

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

/** Gasta el cupo de una lectura a Horizon (IP y luego instancia); sin cupo, ApiError 429 sin gastar nada más. */
function gastarCupo(ip: string, now: number): void {
  const porIp = takeRateLimit(`reclamar-pagina:${ip}`, PAGINA_POR_IP_POR_MINUTO, 60_000, now);
  if (!porIp.allowed) throw limitado(porIp.resetAt, now);
  const global = takeRateLimit(INSTANCIA, PAGINA_POR_INSTANCIA_POR_MINUTO, 60_000, now);
  if (global.allowed) return;
  releaseRateLimit(`reclamar-pagina:${ip}`, porIp.resetAt, now); // no salió ninguna consulta: no se cobra a la IP
  throw limitado(global.resetAt, now);
}

function limitado(resetAt: number, now: number): ApiError {
  const retry = Math.max(1, Math.ceil((resetAt - now) / 1000));
  return new ApiError(429, "lookups_limited", `Demasiadas consultas de saldos en este momento. Intenta de nuevo en ${retry} s.`, {
    "Retry-After": String(retry),
  });
}

/**
 * El saldo `id` (clm_ + 64 hex, en minúsculas) tal como lo muestra la página. Lanza si Horizon falla, o ApiError 429
 * lookups_limited si la IP `ip` (clave de clientIp) o la instancia pasaron su cupo de lecturas a Horizon.
 */
export function leerSaldo(id: string, ip: string, deps: SaldoDeps = defaultDeps): Promise<Saldo> {
  const now = deps.now();
  const hit = memoria.get(id);
  if (hit && hit.until > now) return hit.value;
  memoria.delete(id);
  try {
    gastarCupo(ip, now);
  } catch (err) {
    return Promise.reject(err);
  }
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
