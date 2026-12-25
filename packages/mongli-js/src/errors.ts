/**
 * Errores del SDK.
 *
 * La API de Mongli.mou responde hoy `{ "error": { "code", "message" } }` y el plan maestro pide
 * migrar a RFC 9457 (`application/problem+json` con `type`, `title`, `status`, `detail` y `code`).
 * MongliError entiende los dos formatos y siempre expone lo mismo: `status`, `code` (estable, en
 * inglés) y `message` (en español, para mostrarlo a una persona).
 */

/** Un "problem details" de RFC 9457 con la extensión `code` de Mongli.mou. */
export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  detail: string;
  code: string;
  instance?: string;
};

export type RateLimitInfo = {
  limit: number | null;
  remaining: number | null;
  /** Época Unix (segundos) en que se reinicia la ventana. */
  reset: number | null;
};

export type MongliErrorInit = {
  status: number;
  code: string;
  message: string;
  type?: string;
  title?: string;
  instance?: string;
  /** Segundos que pidió el servidor en Retry-After (null si no vino). */
  retryAfter?: number | null;
  /** La Idempotency-Key que se mandó: reúsala para reintentar sin mover dinero dos veces. */
  idempotencyKey?: string | null;
  rateLimit?: RateLimitInfo | null;
  /** X-Request-Id de la respuesta. */
  requestId?: string | null;
  /** Cuántos intentos HTTP se hicieron antes de rendirse. */
  attempts?: number;
  /** Cuerpo crudo de la respuesta (ya interpretado como JSON si se pudo). */
  body?: unknown;
  cause?: unknown;
};

/**
 * Error de la API o del cliente.
 * - `status` es el HTTP de la respuesta, o `0` si la petición no llegó a responderse
 *   (validación local, red caída, tiempo agotado o cancelación).
 * - `code` es estable: compáralo en tu código; `message` puede cambiar de redacción.
 */
export class MongliError extends Error {
  readonly status: number;
  readonly code: string;
  readonly type: string;
  readonly title: string;
  readonly instance: string | undefined;
  readonly retryAfter: number | null;
  readonly idempotencyKey: string | null;
  readonly rateLimit: RateLimitInfo | null;
  /** Id de la petición (X-Request-Id): mándalo al reportar un problema. null si no hubo respuesta o no lo trae. */
  readonly requestId: string | null;
  readonly attempts: number;
  readonly body: unknown;

  constructor(init: MongliErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = "MongliError";
    this.status = init.status;
    this.code = init.code;
    this.type = init.type ?? "about:blank";
    this.title = init.title ?? defaultTitle(init.status);
    this.instance = init.instance;
    this.retryAfter = init.retryAfter ?? null;
    this.idempotencyKey = init.idempotencyKey ?? null;
    this.rateLimit = init.rateLimit ?? null;
    this.requestId = init.requestId ?? null;
    this.attempts = init.attempts ?? 1;
    this.body = init.body;
  }

  /** Alias de `message`, con el nombre que usa RFC 9457. */
  get detail(): string {
    return this.message;
  }

  /** true si el error salió del cliente (no hubo respuesta HTTP). */
  get isClientError(): boolean {
    return this.status === 0;
  }

  /** El error en forma RFC 9457, listo para registrarlo o reenviarlo. */
  toProblem(): ProblemDetails {
    const p: ProblemDetails = { type: this.type, title: this.title, status: this.status, detail: this.message, code: this.code };
    if (this.instance) p.instance = this.instance;
    return p;
  }

  toJSON(): ProblemDetails {
    return this.toProblem();
  }
}

/** Error al verificar un webhook. Los `code` son los mismos que usa el servidor de Mongli.mou. */
export type WebhookErrorCode =
  | "missing_headers"
  | "invalid_timestamp"
  | "timestamp_too_old"
  | "timestamp_too_new"
  | "invalid_signature"
  | "invalid_secret"
  | "invalid_body"
  | "webcrypto_unavailable";

export class WebhookVerificationError extends Error {
  readonly code: WebhookErrorCode;
  constructor(code: WebhookErrorCode, message: string) {
    super(message);
    this.name = "WebhookVerificationError";
    this.code = code;
  }
}

const TITLES: Record<number, string> = {
  0: "Error del cliente",
  400: "Solicitud inválida",
  401: "No autenticado",
  403: "Prohibido",
  404: "No encontrado",
  405: "Método no permitido",
  409: "Conflicto",
  410: "Ya no disponible",
  413: "Cuerpo demasiado grande",
  415: "Tipo de contenido no soportado",
  422: "No procesable",
  429: "Demasiadas solicitudes",
  500: "Error interno",
  502: "Error en un servicio externo",
  503: "Servicio no disponible",
  504: "Tiempo agotado en un servicio externo",
};

function defaultTitle(status: number): string {
  return TITLES[status] ?? (status >= 500 ? "Error del servidor" : status >= 400 ? "Error de la solicitud" : "Error");
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() !== "" ? v : undefined);

/** Último segmento de un `type` de RFC 9457 (https://…/errors/rate_limited → rate_limited). */
function codeFromType(type: string | undefined): string | undefined {
  if (!type || type === "about:blank") return undefined;
  const last = type.split(/[/#]/).filter(Boolean).at(-1);
  return last && /^[a-z][a-z0-9_]*$/.test(last) ? last : undefined;
}

/**
 * Lee el cuerpo de error de la API en cualquiera de sus dos formatos.
 * Devuelve `code`, `message` y, si vienen, los campos de RFC 9457.
 */
export function parseErrorBody(
  status: number,
  body: unknown,
): { code: string; message: string; type?: string; title?: string; instance?: string } {
  if (isRecord(body)) {
    // Formato actual: { error: { code, message } }
    if (isRecord(body.error)) {
      const code = str(body.error.code);
      const message = str(body.error.message);
      if (code || message) return { code: code ?? `http_${status}`, message: message ?? genericMessage(status) };
    }
    // RFC 9457: { type, title, status, detail, code?, instance? }
    if (str(body.type) || str(body.title) || str(body.detail)) {
      const type = str(body.type);
      return {
        code: str(body.code) ?? codeFromType(type) ?? `http_${status}`,
        message: str(body.detail) ?? str(body.title) ?? genericMessage(status),
        type,
        title: str(body.title),
        instance: str(body.instance),
      };
    }
  }
  return { code: `http_${status}`, message: genericMessage(status) };
}

function genericMessage(status: number): string {
  if (status === 429) return "Demasiadas solicitudes. Espera un momento y vuelve a intentar.";
  if (status >= 500) return `El servidor de Mongli.mou respondió HTTP ${status}. Intenta de nuevo en un momento.`;
  return `La API de Mongli.mou respondió HTTP ${status}.`;
}
