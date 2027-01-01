/**
 * Utilidades compartidas por las rutas de /api/v1.
 * - Formato de error único: { error: { code, message } }.
 * - Límite de tasa en memoria por IP (60 por minuto).
 * - fetch con timeout de 6 s hacia servicios externos.
 *
 * - Opcional: en /api/v1/verify/* y /api/v1/quote, una sk_test válida sube el límite a 300/min
 *   (por app) y agrega X-Mongli-App; una llave inválida responde 401. Sin llave, todo igual.
 *
 * Solo para el servidor: no importes este archivo desde componentes de cliente.
 */

import { isIP } from "node:net";
import { quiereIngles, traduccion } from "./mensajes-en";
import { expandIPv6 } from "./ssrf";
import { getServerSecret, isProduction, KEYED_RATE_LIMIT_PER_MINUTE, KEYS_PER_HOUR_PER_IP, NOT_CONFIGURED, readBearer, verifyApiKey } from "./apikeys";

export const EXTERNAL_TIMEOUT_MS = 6_000;
export const RATE_LIMIT_PER_MINUTE = 60;
/** Tamaño máximo del cuerpo JSON de las rutas de verificación (bytes). */
export const MAX_BODY_BYTES = 8 * 1024;
/** Tope de cubetas en memoria. Al pasarlo se desalojan las vencidas o vacías y luego, poco a poco, las cortas (60 s) más
 *  viejas. Si no alcanza (el mapa está lleno de cubetas largas o de cortas recién creadas), se acepta el exceso. */
export const MAX_BUCKETS = 20_000;
/** Tope duro de memoria: solo por encima de este se desalojan cubetas largas por cliente. Los topes globales, nunca. */
export const MAX_BUCKETS_DURO = 2 * MAX_BUCKETS;
/** Ventana máxima de una cubeta «corta» (ip:*, app:*, webhooks:*): son las primeras que se desalojan. */
const VENTANA_CORTA_MS = 60_000;
/** Por debajo del tope duro, una purga saca a lo más estas cortas: nunca todas de golpe. */
export const MAX_DESALOJO_POR_PURGA = 1_000;
/** Por debajo del tope duro, una cubeta corta más joven que esto no se desaloja (su límite por minuto sigue vivo). */
export const EDAD_MINIMA_DESALOJO_MS = 10_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Encabezados extra para la respuesta de error (p. ej. Retry-After). */
  readonly headers?: Record<string, string>;
  /** Mensaje en inglés, solo cuando el de la tabla por código (mensajes-en.ts) no basta. */
  readonly messageEn?: string;

  constructor(status: number, code: string, message: string, headers?: Record<string, string>, messageEn?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
    this.messageEn = messageEn;
  }
}

/**
 * Retry-After de los 503 por un servicio externo caído u ocupado, cuando el error no trae uno: sin él, un SDK que
 * reintenta lo hace de inmediato, gasta su cupo por minuto y recibe 429 cuando el servicio ya volvió.
 */
const RETRY_AFTER_503: Record<string, string> = {
  horizon_unavailable: "30",
  fx_unavailable: "10",
  dex_unavailable: "10",
  sponsor_unavailable: "30",
  friendbot_unavailable: "60",
  hot_account_empty: "60",
  rpc_busy: "5",
  treasury_low: "300",
  provider_asset_unavailable: "300",
};
/**
 * Los 503 que no se arreglan esperando no llevan Retry-After: falta configurar el servidor (not_configured), la llave
 * configurada es de una cuenta que existe en mainnet (mainnet_account_rejected: hay que cambiarla) o ya no caben más
 * wallets en Etherfuse (wallet_limit_reached: hay que liberar espacio a mano).
 */
const SIN_RETRY_AFTER = new Set(["not_configured", "mainnet_account_rejected", "wallet_limit_reached"]);

/** Encabezados de un error con el Retry-After por omisión si es un 503 sin uno. */
export function withDefaultRetryAfter(status: number, code: string, headers?: HeadersInit): Headers {
  const h = new Headers(headers);
  if (status === 503 && !h.has("retry-after") && !SIN_RETRY_AFTER.has(code)) h.set("Retry-After", RETRY_AFTER_503[code] ?? "30");
  return h;
}

export function errorResponse(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers: withDefaultRetryAfter(status, code, headers) });
}
const errorResponseBase = errorResponse;

/* ------------------------------------------------------------------ */
/* Límite de tasa (ventana fija de 60 s por IP, en memoria del proceso) */
/* ------------------------------------------------------------------ */

type Bucket = { count: number; resetAt: number; windowMs: number };
/* El Map recorre en orden de creación: las primeras son las más viejas (al renovar una cubeta se mueve al final). */
const buckets = new Map<string, Bucket>();
let lastSweep = 0;
/* Tamaño al que toca purgar otra vez. Si el mapa sigue lleno de cubetas largas, se espera a 1,000 nuevas antes de
   recorrerlo de nuevo: así no se recorren 20,000 cubetas en cada petición. */
let nextPurgeAt = MAX_BUCKETS;

/** Topes de toda la instancia: no dependen del cliente y nunca se desalojan por falta de espacio (solo al vencer). */
const GLOBAL_BUCKETS = new Set(["sponsor:global"]);
function isGlobalBucket(key: string): boolean {
  return GLOBAL_BUCKETS.has(key);
}

/* Solo para pruebas: cuántas veces se recorrió el mapa completo (purgas y barridos). */
let scans = 0;

const esCorta = (k: string, b: Bucket) => b.windowMs <= VENTANA_CORTA_MS && !isGlobalBucket(k);

/**
 * Hace espacio sin borrar los límites que importan (antes era buckets.clear(): llenar el mapa con IPs distintas
 * reiniciaba el tope diario del patrocinador y los de llaves y pagos).
 * 1) vencidas y vacías (count 0: ya devueltas con releaseRateLimit; no guardan ningún límite);
 * 2) cortas (60 s) más viejas, hacia el 90 %, pero a lo más MAX_DESALOJO_POR_PURGA y solo las que tienen al menos
 *    EDAD_MINIMA_DESALOJO_MS. Si con eso no se llega a la meta (muchas largas vivas, o una ráfaga de cortas nuevas),
 *    se acepta el exceso: vaciar todas las cortas reiniciaría el límite por minuto de todos los clientes;
 * 3) solo por encima de MAX_BUCKETS_DURO (memoria): primero cortas (de cualquier edad) y luego largas por cliente,
 *    las más viejas. Las globales nunca.
 */
function purgeBuckets(now: number): void {
  scans += 1;
  for (const [k, b] of buckets) if (b.resetAt <= now || (b.count <= 0 && !isGlobalBucket(k))) buckets.delete(k);
  const target = Math.floor(MAX_BUCKETS * 0.9);
  if (buckets.size > target) {
    scans += 1;
    let quota = Math.min(buckets.size - target, MAX_DESALOJO_POR_PURGA);
    const nacidaAntesDe = now - EDAD_MINIMA_DESALOJO_MS;
    for (const [k, b] of buckets) {
      if (quota <= 0) break;
      // El mapa va en orden de creación: desde aquí todas son jóvenes, cortas o largas.
      if (b.resetAt - b.windowMs > nacidaAntesDe) break;
      if (esCorta(k, b)) {
        buckets.delete(k);
        quota -= 1;
      }
    }
  }
  if (buckets.size >= MAX_BUCKETS_DURO) {
    const hardTarget = Math.floor(MAX_BUCKETS_DURO * 0.9);
    scans += 1;
    for (const [k, b] of buckets) {
      if (buckets.size <= hardTarget) break;
      if (esCorta(k, b)) buckets.delete(k);
    }
    if (buckets.size > hardTarget) {
      scans += 1;
      for (const [k] of buckets) {
        if (buckets.size <= hardTarget) break;
        if (!isGlobalBucket(k)) buckets.delete(k);
      }
    }
  }
  // Nunca más allá del tope duro: así MAX_BUCKETS_DURO sí es el máximo (la purga corre antes de crear la cubeta que lo
  // pasaría).
  nextPurgeAt = Math.min(Math.max(MAX_BUCKETS, buckets.size + 1_000), MAX_BUCKETS_DURO);
}

/** Solo para pruebas: cuántas veces se ha recorrido el mapa de cubetas desde el último reinicio. */
export function rateLimitScanCount(): number {
  return scans;
}

/** Solo para pruebas: cuántas cubetas hay en memoria. */
export function rateLimitBucketCount(): number {
  return buckets.size;
}

/** Solo para pruebas: vacía el mapa de límites. */
export function resetRateLimitsForTests(): void {
  buckets.clear();
  lastSweep = 0;
  nextPurgeAt = MAX_BUCKETS;
  scans = 0;
}

/**
 * IP del cliente para los límites.
 * - Usamos la entrada de la DERECHA de x-forwarded-for: la agrega el último proxy (en Vercel el
 *   encabezado se reescribe completo); las de la izquierda las puede escribir el propio cliente.
 * - Solo aceptamos una IP válida: un valor como "webhooks:app_x" no debe convertirse en el nombre
 *   de otra cubeta. Si no es IP, todas esas peticiones comparten la cubeta "unknown".
 * - Esos encabezados solo valen detrás de un proxy de confianza (Vercel, o TRUST_PROXY=1 si lo pones tú).
 *   Con `next start` expuesto directo, cualquiera los inventa y abriría una cubeta nueva por petición:
 *   ahí todo comparte la cubeta "directo". En desarrollo y en las pruebas sí se leen.
 */
export function confiarEnProxy(env: Record<string, string | undefined> = process.env): boolean {
  // VERCEL y VERCEL_ENV son variables de sistema de Vercel; con cualquiera de las dos basta.
  return !!env.VERCEL || !!env.VERCEL_ENV || env.TRUST_PROXY === "1" || env.NODE_ENV !== "production";
}

export function clientIp(request: Request): string {
  return clientIpFromHeaders(request.headers);
}

/**
 * Lo mismo que clientIp, a partir de los encabezados (las páginas los leen con headers() de next/headers).
 * Una IPv6 se reduce a su prefijo /64: a un cliente le asignan una /64 entera, y con la dirección completa cada una
 * de sus 2^64 direcciones abriría una cubeta nueva en todos los límites por IP. Una IPv4 mapeada (::ffff:1.2.3.4)
 * cuenta como esa IPv4.
 */
export function clientIpFromHeaders(headers: Headers): string {
  if (!confiarEnProxy()) return "directo";
  const valid = (v: string | undefined | null) => {
    const ip = v?.trim();
    return ip && ip.length <= 45 && isIP(ip) ? bucketIp(ip) : null;
  };
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return valid(fwd.split(",").at(-1)) ?? "unknown";
  const real = headers.get("x-real-ip");
  if (real) return valid(real) ?? "unknown";
  return "local";
}

/** La clave de cubeta de una IP válida: la IPv4 tal cual; la IPv6 como su /64 («2001:db8:0:0::/64»). */
export function bucketIp(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const g = expandIPv6(ip);
  if (!g) return "unknown";
  // ::ffff:a.b.c.d (IPv4 mapeada): la misma cubeta que a.b.c.d.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >>> 8}.${g[6] & 0xff}.${g[7] >>> 8}.${g[7] & 0xff}`;
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(":")}::/64`;
}

/**
 * true si un navegador manda la petición desde OTRO sitio (Sec-Fetch-Site: cross-site).
 * Sirve para que una página ajena no gaste el límite de llaves de quien la visita.
 * curl y los servidores no mandan este encabezado: no les afecta.
 */
export function isCrossSiteBrowserRequest(request: Request): boolean {
  return request.headers.get("sec-fetch-site")?.trim().toLowerCase() === "cross-site";
}

/**
 * true si la mandó el navegador desde una de nuestras páginas, que no llevan llave. No es un control de seguridad: curl
 * puede mandar los mismos encabezados. Solo distingue a quien usa /rampas de quien llama a la API.
 */
export function isOwnPageRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site.trim().toLowerCase() === "same-origin";
  // Un navegador viejo, o por http en la red local, no lo manda; Origin sí va en todo POST.
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  return !!host && !!origin && URL.canParse(origin) && new URL(origin).host === host;
}

/** ¿Queda cupo en la cubeta? No la gasta (para revisar varios límites antes de gastar alguno). */
export function peekRateLimit(key: string, limit: number, now = Date.now()): { allowed: boolean; resetAt: number } {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) return { allowed: true, resetAt: now };
  return { allowed: bucket.count < limit, resetAt: bucket.resetAt };
}

export function takeRateLimit(
  key: string,
  limit = RATE_LIMIT_PER_MINUTE,
  windowMs = 60_000,
  now = Date.now(),
): { allowed: boolean; remaining: number; resetAt: number } {
  if (now - lastSweep > windowMs) {
    scans += 1;
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
    nextPurgeAt = Math.max(MAX_BUCKETS, Math.min(nextPurgeAt, buckets.size + 1_000));
  }
  // Muchas IP distintas: no dejar crecer el mapa sin límite, pero sin vaciarlo (ver purgeBuckets).
  if (buckets.size >= nextPurgeAt) purgeBuckets(now);
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs, windowMs };
    buckets.delete(key); // al final del orden: es la más nueva
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    resetAt: bucket.resetAt,
  };
}

/**
 * Límite de creación de llaves: 5 por hora por IP (además del general de 60/min). Lanza 429 con los encabezados
 * de ESTE límite: si llevara los del límite por minuto, el 429 diría «te quedan 30 de 60» y un cliente que los
 * lea reintentaría en vano.
 */
export function takeKeyCreationSlot(request: Request): void {
  const rl = takeRateLimit(`keys:${clientIp(request)}`, KEYS_PER_HOUR_PER_IP, 60 * 60 * 1000);
  if (rl.allowed) return;
  const retry = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
  throw new ApiError(
    429,
    "key_creation_limited",
    `Ya creaste ${KEYS_PER_HOUR_PER_IP} llaves en la última hora desde esta conexión. Intenta de nuevo en ${Math.ceil(retry / 60)} min.`,
    {
      "Retry-After": String(retry),
      "X-RateLimit-Limit": String(KEYS_PER_HOUR_PER_IP),
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": String(Math.ceil(rl.resetAt / 1000)),
    },
  );
}

/**
 * Consultas de estado que llegan a Horizon de testnet por IP y minuto (×5 en desarrollo local): GET /ramp/orders/{id},
 * la búsqueda «¿ya está liquidada?» de simulate-deposit, la búsqueda de replay de POST /payments y /claims, y
 * GET /payments/{id} y /claims/{id}. Cada una son 1 a 3 GET a Horizon, así que acota lo que una IP puede pedirle a
 * Horizon por minuto (antes solo lo acotaba el límite general de 60/min, unas 180 GET/min). Lo que sale de la caché
 * por id no gasta cupo.
 */
export const STATUS_LOOKUPS_PER_MINUTE = 30;

/** Gasta una consulta de estado de esta IP; sin cupo, 429 lookups_limited con Retry-After (no se consulta Horizon). */
export function takeStatusLookup(ip: string, now = Date.now(), dev = !isProduction()): void {
  const limit = dev ? STATUS_LOOKUPS_PER_MINUTE * 5 : STATUS_LOOKUPS_PER_MINUTE;
  const rl = takeRateLimit(`status:${ip}`, limit, 60_000, now);
  if (rl.allowed) return;
  const retry = Math.max(1, Math.ceil((rl.resetAt - now) / 1000));
  throw new ApiError(
    429,
    "lookups_limited",
    `Demasiadas consultas de estado desde esta conexión (máximo ${limit} por minuto que lleguen a Horizon). Intenta en ${retry} s.`,
    { "Retry-After": String(retry) },
  );
}

/** Devuelve un cupo gastado con takeRateLimit cuando la operación se rechazó antes de hacer nada (p. ej. el tope
 *  global de la beta), para que reintentar no agote el límite por IP sin que haya salido ningún envío. `resetAt` es el
 *  que devolvió ese takeRateLimit: si la cubeta ya venció y se creó otra, no se toca (no se regala cupo en la nueva). */
export function releaseRateLimit(key: string, resetAt: number, now = Date.now()): void {
  const bucket = buckets.get(key);
  if (bucket && bucket.resetAt === resetAt && bucket.resetAt > now && bucket.count > 0) bucket.count -= 1;
}

/* ------------------------------------------------------------------ */
/* Envoltorio de rutas                                                 */
/* ------------------------------------------------------------------ */

/** Rutas públicas donde una llave de prueba es opcional y sube el límite. */
const OPTIONAL_KEY_PATHS = [/^\/api\/v1\/verify\/[^/]+\/?$/, /^\/api\/v1\/quote\/?$/];

type OptionalKey = {
  app?: string;
  /** true si es sk_test (sube a 300/min); una pk_test identifica la app pero no sube el límite. */
  raised?: boolean;
  failure?: { status: number; code: string; message: string };
};

function optionalApiKey(request: Request): OptionalKey {
  const token = readBearer(request);
  if (token === null) return {};
  let path: string;
  try {
    path = new URL(request.url).pathname;
  } catch {
    return {};
  }
  if (!OPTIONAL_KEY_PATHS.some((re) => re.test(path))) return {};
  const server = getServerSecret();
  if (!server) return { failure: NOT_CONFIGURED };
  if (token === "") {
    return {
      failure: { status: 401, code: "invalid_api_key", message: "El encabezado Authorization debe tener la forma «Bearer sk_test_…»." },
    };
  }
  const info = verifyApiKey(token, server.value);
  if (!info.ok) return { failure: info };
  return { app: info.app, raised: info.kind === "secret" };
}

type HandlerOptions = {
  /** Segundos de caché compartida (CDN). 0 o ausente = no-store. */
  cacheSeconds?: number;
  /**
   * CORS abierto (Access-Control-Allow-Origin: *, sin credenciales). Solo para endpoints públicos que no mueven
   * dinero ni necesitan llave: /verify/* y /quote. NUNCA en rutas que usan sk_test. Excepción acotada: /sponsor, que
   * solo paga comisiones de testnet con su propia cuenta (nunca mueve fondos de nadie) y tiene límites propios.
   */
  cors?: boolean;
  /** Peticiones por minuto y por IP, si no son las de siempre. */
  perMinute?: number;
  /**
   * Errores con la forma que lee un cliente de relayer (smart-account-kit): además de `error: { code, message }`
   * llevan `success: false` y `message` en la raíz, para que el kit muestre el motivo y no solo el estado HTTP.
   */
  relayer?: boolean;
};

/** Encabezados CORS de los endpoints públicos (sin credenciales: el navegador no manda cookies). */
export const PUBLIC_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After, X-Request-Id",
};

/** Encabezado que el SDK (packages/mongli-js) manda en todas sus peticiones. */
const SDK_CLIENT_HEADER = "X-Mongli-Client";

/** true si la ruta acepta llave opcional (/verify/*, /quote): ahí el SDK del navegador manda su pk_test. */
function acceptsOptionalKey(request: Request | undefined): boolean {
  if (!request) return false;
  try {
    const path = new URL(request.url).pathname;
    return OPTIONAL_KEY_PATHS.some((re) => re.test(path));
  } catch {
    return false;
  }
}

/**
 * Respuesta a OPTIONS (preflight) de un endpoint público. Deja pasar Content-Type, X-Mongli-Client (el SDK lo manda
 * siempre) y los extras de la ruta. Authorization solo en /verify/* y /quote, donde la llave es opcional: desde el
 * navegador el SDK solo acepta pk_test (pública) y la respuesta no permite credenciales (cookies). Las rutas que
 * piden sk_test no tienen OPTIONS ni CORS.
 */
export function corsPreflight(methods: string, extraHeaders: string[] = []): (request?: Request) => Response {
  return (request?: Request) =>
    new Response(null, {
      status: 204,
      headers: {
        ...PUBLIC_CORS_HEADERS,
        "Access-Control-Allow-Methods": `${methods}, OPTIONS`,
        "Access-Control-Allow-Headers": [
          "Content-Type",
          SDK_CLIENT_HEADER,
          ...extraHeaders,
          ...(acceptsOptionalKey(request) ? ["Authorization"] : []),
        ].join(", "),
        "Access-Control-Max-Age": "86400",
        "Cache-Control": "public, max-age=86400",
      },
    });
}

function withCors(response: Response, cors: boolean | undefined): Response {
  if (!cors) return response;
  for (const [k, v] of Object.entries(PUBLIC_CORS_HEADERS)) response.headers.set(k, v);
  return response;
}

/**
 * Una línea JSON por cada respuesta 5xx, para encontrar en los registros la petición de la que habla un integrador.
 * Solo lleva método, ruta sin consulta, código y duración: nunca llaves, tokens, cuerpo, IP ni el mensaje.
 */
function logFalla(request: Request, id: string, status: number, code: string, ms: number, app?: string): void {
  let path = "";
  try {
    path = new URL(request.url).pathname.slice(0, 200);
  } catch {
    /* sin ruta: basta el id */
  }
  console.error(JSON.stringify({ evento: "api_5xx", id, metodo: request.method, ruta: path, status, code, ms, ...(app ? { app } : {}) }));
}

export function handle(
  fn: (request: Request) => Promise<unknown>,
  options: HandlerOptions = {},
): (request: Request) => Promise<Response> {
  return async (request: Request) => withCors(await run(request), options.cors);
  async function run(request: Request): Promise<Response> {
    /* Errores en el idioma pedido: Accept-Language: en… da el mensaje en inglés; el code no cambia. */
    const errorResponse = (status: number, code: string, message: string, headers: Record<string, string>, messageEn?: string) => {
      // Content-Language dice el idioma del texto que va: «es» si no hay traducción aunque se pidiera inglés.
      const { texto, idioma } = traduccion(request, code, message, messageEn);
      const h = withDefaultRetryAfter(status, code, { ...headers, "Content-Language": idioma, Vary: "Accept-Language" });
      return options.relayer
        ? Response.json({ success: false, error: { code, message: texto }, message: texto }, { status, headers: h })
        : errorResponseBase(status, code, texto, h);
    };
    // Id para rastrear una petición: va en X-Request-Id y en el registro de los 5xx.
    const requestId = `req_${crypto.randomUUID().replace(/-/g, "")}`;
    const started = Date.now();
    const keyed = optionalApiKey(request);
    const limit = keyed.app && keyed.raised ? KEYED_RATE_LIMIT_PER_MINUTE : (options.perMinute ?? RATE_LIMIT_PER_MINUTE);
    // Prefijos distintos por tipo de cubeta: una IP nunca comparte cubeta con una app.
    const rl = takeRateLimit(keyed.app && keyed.raised ? `app:${keyed.app}` : `ip:${clientIp(request)}`, limit);
    const rlHeaders: Record<string, string> = {
      "X-Request-Id": requestId,
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(rl.remaining),
      "X-RateLimit-Reset": String(Math.ceil(rl.resetAt / 1000)),
    };
    if (keyed.app) rlHeaders["X-Mongli-App"] = keyed.app;
    if (!rl.allowed) {
      const retry = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
      return errorResponse(
        429,
        "rate_limited",
        `Demasiadas solicitudes. El límite es de ${limit} por minuto; intenta de nuevo en ${retry} s.`,
        { ...rlHeaders, "Retry-After": String(retry), "Cache-Control": "no-store" },
      );
    }
    if (keyed.failure) {
      const f = keyed.failure;
      return errorResponse(f.status, f.code, f.message, { ...rlHeaders, "Cache-Control": "no-store" });
    }

    try {
      const body = await fn(request);
      // Con llave la respuesta lleva X-Mongli-App: no se guarda en cachés compartidas.
      const cache = keyed.app
        ? "private, no-store"
        : options.cacheSeconds && options.cacheSeconds > 0
          ? `public, max-age=0, s-maxage=${options.cacheSeconds}, stale-while-revalidate=${options.cacheSeconds}`
          : "no-store";
      // Lo que guarda la CDN (public) no lleva X-RateLimit-*: se lo repetiría a otros clientes con el cupo de quien
      // la generó. Los errores y los 429 (no-store) sí los llevan.
      const shared = (cc: string | null) => /\bpublic\b/i.test(cc ?? "");
      // Una ruta puede devolver su propia Response (por ejemplo 201 con Idempotent-Replayed): le sumamos los
      // encabezados de límite y de caché sin pisar los que ya trae.
      if (body instanceof Response) {
        if (!body.headers.has("Cache-Control")) body.headers.set("Cache-Control", cache);
        if (!shared(body.headers.get("Cache-Control"))) {
          for (const [k, v] of Object.entries(rlHeaders)) if (!body.headers.has(k)) body.headers.set(k, v);
        }
        return body;
      }
      return Response.json(body, { headers: { ...(shared(cache) ? {} : rlHeaders), "Cache-Control": cache } });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status >= 500) logFalla(request, requestId, err.status, err.code, Date.now() - started, keyed.app);
        return errorResponse(err.status, err.code, err.message, {
          ...rlHeaders,
          "Cache-Control": "no-store",
          ...(err.headers ?? {}),
        }, err.messageEn);
      }
      logFalla(request, requestId, 500, "internal_error", Date.now() - started, keyed.app);
      console.error("[api] error inesperado", requestId, err);
      return errorResponse(500, "internal_error", "Ocurrió un error inesperado. Intenta de nuevo.", {
        ...rlHeaders,
        "Cache-Control": "no-store",
      });
    }
  }
}

/** Lee el cuerpo como texto sin pasar de `maxBytes` (lanza 413 si se excede). */
async function readBodyText(request: Request, maxBytes = MAX_BODY_BYTES): Promise<string> {
  const tooLarge = () =>
    new ApiError(413, "payload_too_large", `El cuerpo es demasiado grande (máximo ${Math.round(maxBytes / 1024)} KB).`);
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Lee el cuerpo como objeto JSON (o lanza 400/413/415). */
export async function readJsonObject(request: Request, maxBytes?: number): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (type && !type.toLowerCase().includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Envía el cuerpo como JSON (Content-Type: application/json).");
  }
  const text = await readBodyText(request, maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "El cuerpo de la solicitud no es JSON válido.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_body", "El cuerpo debe ser un objeto JSON.");
  }
  return body as Record<string, unknown>;
}

/** Lee el cuerpo JSON y devuelve el campo de texto pedido (o lanza 400/413/415). */
export async function readStringField(request: Request, field: string, label: string, maxLength = 320): Promise<{
  value: string;
  body: Record<string, unknown>;
}> {
  const body = await readJsonObject(request);
  const raw = body[field];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    throw new ApiError(400, `missing_${field}`, `Falta el campo «${field}» (${label}).`);
  }
  if (typeof raw !== "string") {
    throw new ApiError(400, `invalid_${field}`, `El campo «${field}» debe ser texto entre comillas (${label}).`);
  }
  if (raw.length > maxLength) {
    throw new ApiError(400, `invalid_${field}`, `El campo «${field}» es demasiado largo.`);
  }
  return { value: raw, body };
}

/* ------------------------------------------------------------------ */
/* fetch con timeout                                                   */
/* ------------------------------------------------------------------ */

export class UpstreamError extends Error {
  readonly status: number | null;
  readonly latencyMs: number;
  constructor(message: string, status: number | null, latencyMs: number) {
    super(message);
    this.status = status;
    this.latencyMs = latencyMs;
  }
}

export type Timed<T> = { data: T; status: number; latencyMs: number };

export async function fetchTimed(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<{ response: Response; latencyMs: number }> {
  const { timeoutMs = EXTERNAL_TIMEOUT_MS, ...rest } = init;
  const started = Date.now();
  try {
    const response = await fetch(url, {
      ...rest,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: "application/json", "User-Agent": "mongli-mou-api/0.1", ...(rest.headers ?? {}) },
    });
    return { response, latencyMs: Date.now() - started };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      throw new UpstreamError(`Sin respuesta en ${Math.round(timeoutMs / 1000)} s`, null, latencyMs);
    }
    throw new UpstreamError("No se pudo conectar", null, latencyMs);
  }
}

/** GET/POST que espera JSON y respuesta 2xx. */
export async function fetchJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Timed<T>> {
  const { response, latencyMs } = await fetchTimed(url, init);
  if (!response.ok) {
    throw new UpstreamError(`Respondió HTTP ${response.status}`, response.status, latencyMs);
  }
  try {
    const data = (await response.json()) as T;
    return { data, status: response.status, latencyMs };
  } catch {
    throw new UpstreamError("Respuesta no es JSON", response.status, latencyMs);
  }
}

export function upstreamMessage(err: unknown): string {
  if (err instanceof UpstreamError) return err.message;
  if (err instanceof Error) return err.message;
  return "Error desconocido";
}

/** Respuesta 405 con el formato de error para métodos no soportados. */
/** 405 en JSON con Allow. En los endpoints públicos con CORS (cors: true) también lleva los encabezados CORS,
    para que un navegador en otro sitio lea el JSON y no un error de red opaco. */
export function methodNotAllowed(allowed: string, opts: { cors?: boolean } = {}): (request?: Request) => Response {
  return (request?: Request) => {
    const en = request ? quiereIngles(request) : false;
    return errorResponse(405, "method_not_allowed", en ? `Method not allowed. Use ${allowed}.` : `Método no permitido. Usa ${allowed}.`, {
      Allow: allowed,
      "Content-Language": en ? "en" : "es",
      Vary: "Accept-Language",
      ...(opts.cors ? PUBLIC_CORS_HEADERS : {}),
    });
  };
}
