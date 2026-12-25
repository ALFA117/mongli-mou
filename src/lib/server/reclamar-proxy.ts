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
 * Límites (el Proxy no pasa por handle()): los ids que no existen se recuerdan MISSING_TTL_MS, y cada IP puede
 * pedir a lo más RECLAMAR_POR_MINUTO saldos por minuto que lleguen a Horizon: los que el Proxy consulta y los que ya
 * sabe que existen (esos van a la página, que lee Horizon para mostrar el estado; ver reclamar-saldo.ts). Al pasarlo,
 * src/proxy.ts responde 429 sin consultar nada (dejar pasar no serviría: la página consultaría Horizon de todos modos).
 * Lo que la memoria negativa manda al 404 no gasta cupo: esa página es estática. Esto vale también para /en/reclamar/…
 * (src/proxy.ts no deja pasar esa URL interna sin revisarla). Lo que no pasa por el Proxy (peticiones RSC) lo limita la
 * propia página: reclamar-saldo.ts gasta cupo por IP y por instancia antes de cada lectura a Horizon.
 *
 * Solo para el servidor (el Proxy corre en Node.js). src/proxy.ts lo carga con import() dinámico solo para
 * /reclamar/clm_…, así el resto de las páginas no carga el SDK de Stellar. Los ids mal formados ya van a 404 sin
 * consultar nada.
 */

import { clientIp, takeRateLimit } from "./http";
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
   testnet), así que las visitas repetidas y las precargas no vuelven a esperar a Horizon antes del esqueleto. */
const CONFIRMED_TTL_MS = 60 * 60_000;
const CONFIRMED_MAX = 500;
const confirmed = new Map<string, number>();

/* Ids que Horizon dijo que no existen: poco tiempo (uno recién creado puede tardar unos segundos en aparecer en
   Horizon y quien recarga no debe ver el 404 mucho rato), pero lo bastante para que repetir el mismo id no vuelva a
   consultar. Con tope de tamaño. */
export const MISSING_TTL_MS = 8_000;
const MISSING_MAX = 5_000;
const missing = new Map<string, number>();

/** Saldos por minuto que una IP puede pedir y que llegan a Horizon (en el Proxy o en la página). */
export const RECLAMAR_POR_MINUTO = 30;

/** Guarda con vencimiento; si está lleno, sale el más viejo (el Map recorre en orden de inserción). */
function remember(cache: Map<string, number>, key: string, until: number, max: number): void {
  cache.delete(key);
  if (cache.size >= max) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, until);
}

function fresh(cache: Map<string, number>, key: string, now: number): boolean {
  const until = cache.get(key);
  if (until === undefined) return false;
  if (until > now) return true;
  cache.delete(key);
  return false;
}

/** La IP pasó su cupo de consultas: 429 con Retry-After (segundos hasta que vence su cubeta). */
export type Limitado = { limitado: true; retryAfterSeconds: number };
/** true = mandar a la página de 404 · false = dejar pasar · Limitado = la IP pasó su cupo de consultas (429). */
export type ClaimCheck = boolean | Limitado;

/**
 * true si el Proxy debe mandar este saldo a la página de 404: solo cuando Horizon confirma que no existe.
 * Con `ip`, aplica el límite por IP antes de consultar Horizon, y también a un saldo que ya se sabe que existe: el
 * Proxy no consulta, pero la página sí (si no, recargar un saldo real consultaría Horizon sin límite).
 */
export async function claimMissing(id: string, deps: SettlementDeps = proxyDeps, ip?: string): Promise<ClaimCheck> {
  const key = id.toLowerCase();
  const now = deps.now();
  /** null = hay cupo (y se gastó); si no, cuánto falta para que venza la cubeta de la IP. */
  const limitada = (): Limitado | null => {
    if (ip === undefined) return null;
    const rl = takeRateLimit(`reclamar:${ip}`, RECLAMAR_POR_MINUTO, 60_000, now);
    return rl.allowed ? null : { limitado: true, retryAfterSeconds: Math.max(1, Math.ceil((rl.resetAt - now) / 1000)) };
  };
  if (fresh(confirmed, key, now)) return limitada() ?? false;
  if (fresh(missing, key, now)) return true;
  if (ip !== undefined) {
    if (!readSettlementConfig(deps.env).ok) return false; // sin configurar no se consulta nada: no gasta cupo
    const limite = limitada();
    if (limite) return limite;
  }
  const exists = await claimExists(key, deps);
  if (exists === true) remember(confirmed, key, now + CONFIRMED_TTL_MS, CONFIRMED_MAX);
  else if (exists === false) remember(missing, key, now + MISSING_TTL_MS, MISSING_MAX);
  return exists === false;
}

/** La que usa src/proxy.ts: con el límite por IP de quien hace la petición. */
export function claimMissingFor(id: string, request: Request): Promise<ClaimCheck> {
  return claimMissing(id, proxyDeps, clientIp(request));
}

/** Solo para pruebas. */
export function resetClaimCache(): void {
  confirmed.clear();
  missing.clear();
}
