/**
 * Utilidades compartidas por las rutas de /api/v1.
 * - Formato de error único: { error: { code, message } }.
 * - Límite de tasa en memoria por IP (60 por minuto).
 * - fetch con timeout de 6 s hacia servicios externos.
 *
 * Solo para el servidor: no importes este archivo desde componentes de cliente.
 */

export const EXTERNAL_TIMEOUT_MS = 6_000;
export const RATE_LIMIT_PER_MINUTE = 60;
/** Tamaño máximo del cuerpo JSON de las rutas de verificación (bytes). */
export const MAX_BODY_BYTES = 8 * 1024;
/** Tope de IPs distintas en memoria; al pasarlo se purga el mapa. */
const MAX_BUCKETS = 20_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorResponse(status: number, code: string, message: string, headers?: HeadersInit): Response {
  return Response.json({ error: { code, message } }, { status, headers });
}

/* ------------------------------------------------------------------ */
/* Límite de tasa (ventana fija de 60 s por IP, en memoria del proceso) */
/* ------------------------------------------------------------------ */

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
let lastSweep = 0;

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

export function takeRateLimit(
  key: string,
  limit = RATE_LIMIT_PER_MINUTE,
  windowMs = 60_000,
  now = Date.now(),
): { allowed: boolean; remaining: number; resetAt: number } {
  if (now - lastSweep > windowMs) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    lastSweep = now;
  }
  // Defensa ante muchas IP falsas en x-forwarded-for: no dejar crecer el mapa sin límite.
  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    if (buckets.size > MAX_BUCKETS) buckets.clear();
  }
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  return {
    allowed: bucket.count <= limit,
    remaining: Math.max(0, limit - bucket.count),
    resetAt: bucket.resetAt,
  };
}

/* ------------------------------------------------------------------ */
/* Envoltorio de rutas                                                 */
/* ------------------------------------------------------------------ */

type HandlerOptions = {
  /** Segundos de caché compartida (CDN). 0 o ausente = no-store. */
  cacheSeconds?: number;
};

export function handle(
  fn: (request: Request) => Promise<unknown>,
  options: HandlerOptions = {},
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const ip = clientIp(request);
    const rl = takeRateLimit(ip);
    const rlHeaders: Record<string, string> = {
      "X-RateLimit-Limit": String(RATE_LIMIT_PER_MINUTE),
      "X-RateLimit-Remaining": String(rl.remaining),
      "X-RateLimit-Reset": String(Math.ceil(rl.resetAt / 1000)),
    };
    if (!rl.allowed) {
      const retry = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
      return errorResponse(
        429,
        "rate_limited",
        `Demasiadas solicitudes. El límite es de ${RATE_LIMIT_PER_MINUTE} por minuto; intenta de nuevo en ${retry} s.`,
        { ...rlHeaders, "Retry-After": String(retry), "Cache-Control": "no-store" },
      );
    }

    try {
      const body = await fn(request);
      const cache =
        options.cacheSeconds && options.cacheSeconds > 0
          ? `public, max-age=0, s-maxage=${options.cacheSeconds}, stale-while-revalidate=${options.cacheSeconds}`
          : "no-store";
      return Response.json(body, { headers: { ...rlHeaders, "Cache-Control": cache } });
    } catch (err) {
      if (err instanceof ApiError) {
        return errorResponse(err.status, err.code, err.message, { ...rlHeaders, "Cache-Control": "no-store" });
      }
      console.error("[api] error inesperado", err);
      return errorResponse(500, "internal_error", "Ocurrió un error inesperado. Intenta de nuevo.", {
        ...rlHeaders,
        "Cache-Control": "no-store",
      });
    }
  };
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

/** Lee el cuerpo JSON y devuelve el campo de texto pedido (o lanza 400/413/415). */
export async function readStringField(request: Request, field: string, label: string): Promise<{
  value: string;
  body: Record<string, unknown>;
}> {
  const type = request.headers.get("content-type") ?? "";
  if (type && !type.toLowerCase().includes("application/json")) {
    throw new ApiError(415, "unsupported_media_type", "Envía el cuerpo como JSON (Content-Type: application/json).");
  }
  const text = await readBodyText(request);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "El cuerpo de la solicitud no es JSON válido.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_body", "El cuerpo debe ser un objeto JSON.");
  }
  const raw = (body as Record<string, unknown>)[field];
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    throw new ApiError(400, `missing_${field}`, `Falta el campo «${field}» (${label}).`);
  }
  if (typeof raw !== "string") {
    throw new ApiError(400, `invalid_${field}`, `El campo «${field}» debe ser texto entre comillas (${label}).`);
  }
  if (raw.length > 320) {
    throw new ApiError(400, `invalid_${field}`, `El campo «${field}» es demasiado largo.`);
  }
  return { value: raw, body: body as Record<string, unknown> };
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
export function methodNotAllowed(allowed: string): () => Response {
  return () =>
    errorResponse(405, "method_not_allowed", `Método no permitido. Usa ${allowed}.`, { Allow: allowed });
}
