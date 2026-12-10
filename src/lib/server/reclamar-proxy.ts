/**
 * 404 REAL para /reclamar/{id} con un id de forma válida (clm_ + 64 hex) que no existe en testnet.
 *
 * Por qué en el Proxy y no en la página: con Cache Components, Next manda el cascarón prerenderizado con 200 antes de
 * que la página lea params o Horizon, así que un notFound() adentro ya no cambia el estado (solo agrega noindex).
 * La guía lo dice tal cual: «To return a request-time 404, use Proxy before the page renders»
 * (node_modules/next/dist/docs/app/guides/streaming.md, «The HTTP contract»).
 *
 * Qué hace: una sola consulta a Horizon de testnet (GET /transactions/{hash}, con tope de PROXY_TIMEOUT_MS) con la
 * MISMA regla que la página (readMovement: transacción de la cuenta caliente con nuestra marca de saldo reclamable).
 * - No existe o no es un saldo nuestro → src/proxy.ts reescribe a /{idioma}/reclamar/no-encontrado, que llama a
 *   notFound() sin leer nada en tiempo de petición: HTTP 404 con el mismo aviso sin mascota.
 * - No se puede saber (sin MONGLI_TESTNET_SECRET, Horizon lento o caído) → deja pasar: la página muestra su propio
 *   aviso de error, como antes. Nunca genera una cuenta ni llama a Friendbot (eso solo lo hace getHotAccount).
 *
 * Solo para el servidor (el Proxy corre en Node.js). src/proxy.ts lo carga con import() dinámico solo para
 * /reclamar/clm_…, así el resto de las páginas no carga el SDK de Stellar. Los ids mal formados ya van a 404 sin
 * consultar nada.
 */

import { readMovement } from "./payments";
import { defaultSettlementDeps, readSettlementConfig, type SettlementDeps } from "./settlement";

/** El Proxy no es para consultas lentas: si Horizon tarda más, dejamos pasar a la página. */
export const PROXY_TIMEOUT_MS = 1_000;

/** Igual que las dependencias de siempre, pero cada consulta a Horizon se corta a los PROXY_TIMEOUT_MS. */
const proxyDeps: SettlementDeps = {
  ...defaultSettlementDeps,
  fetch: (input, init) => {
    const timeout = AbortSignal.timeout(PROXY_TIMEOUT_MS);
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  },
};

/** true = es un saldo reclamable nuestro · false = no existe (o no es nuestro) · null = no se puede saber ahora. */
export async function claimExists(id: string, deps: SettlementDeps = proxyDeps): Promise<boolean | null> {
  const cfg = readSettlementConfig(deps.env);
  if (!cfg.ok) return null;
  const hot = { secret: cfg.secret, publicKey: cfg.publicKey, horizon: cfg.horizon, passphrase: cfg.passphrase, generated: false };
  try {
    const m = await readMovement(id.slice(4).toLowerCase(), hot, deps);
    return m !== null && m.kind === "claim";
  } catch {
    return null;
  }
}

/* Saldos que ya se confirmaron como existentes: un saldo reclamable no deja de existir (salvo con el reinicio de la
   testnet), así que las visitas repetidas y las precargas no vuelven a esperar a Horizon antes del esqueleto. Los que
   «no existen» no se guardan: uno recién creado puede tardar unos segundos en aparecer en Horizon. */
const CONFIRMED_TTL_MS = 60 * 60_000;
const CONFIRMED_MAX = 500;
const confirmed = new Map<string, number>();

/** true si el Proxy debe mandar este saldo a la página de 404: solo cuando Horizon confirma que no existe. */
export async function claimMissing(id: string, deps: SettlementDeps = proxyDeps): Promise<boolean> {
  const key = id.toLowerCase();
  const now = deps.now();
  const until = confirmed.get(key);
  if (until !== undefined && until > now) return false;
  const exists = await claimExists(key, deps);
  if (exists === true) {
    if (confirmed.size >= CONFIRMED_MAX) confirmed.clear();
    confirmed.set(key, now + CONFIRMED_TTL_MS);
  }
  return exists === false;
}

/** Solo para pruebas. */
export function resetClaimCache(): void {
  confirmed.clear();
}
