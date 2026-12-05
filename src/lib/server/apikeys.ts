/**
 * Llaves de API de PRUEBA sin estado (todavía no hay base de datos).
 *
 * Formato:  sk_test_<payload>.<firma>   y   pk_test_<payload>.<firma>
 *   payload = base64url(JSON {v, app, iat, exp, kind})
 *   firma   = base64url(HMAC-SHA256(clave, "<prefijo><payload>")) truncada a 16 bytes (128 bits)
 *
 * - La clave se deriva de process.env.MONGLI_KEY_SECRET. En desarrollo (NODE_ENV !== "production")
 *   y sin variable se usa un secreto de DESARROLLO fijo y público: sirve solo en tu máquina.
 * - En producción, sin la variable, getServerSecret() devuelve null y las rutas responden 503
 *   not_configured: nunca firmamos con un secreto por defecto en producción. Tampoco con uno
 *   corto (< 32), de baja entropía (aaaa…, 1212…) o igual al secreto de desarrollo público.
 *   «Producción» = NODE_ENV=production o un despliegue de Vercel (VERCEL_ENV production/preview).
 * - Vencen a los 30 días. NO se pueden revocar antes: no hay base de datos donde anotarlas.
 *
 * Este archivo no importa http.ts para evitar dependencias circulares: devuelve resultados
 * con { status, code, message } y la ruta decide cómo responder.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const KEY_TTL_DAYS = 30;
export const KEY_TTL_MS = KEY_TTL_DAYS * 24 * 60 * 60 * 1000;
/** Límite por minuto de una petición autenticada con sk_test (en vez de 60 por IP). */
export const KEYED_RATE_LIMIT_PER_MINUTE = 300;
/** Llaves que se pueden crear por hora desde una misma IP. */
export const KEYS_PER_HOUR_PER_IP = 5;
/** Webhooks de prueba por minuto por llave. */
export const WEBHOOK_TESTS_PER_MINUTE = 10;

/** Secreto público SOLO para desarrollo local. Cualquiera puede leerlo: no protege nada real. */
const DEV_SECRET = "mongli-dev-secret--SOLO-DESARROLLO--no-usar-en-produccion";
const MIN_SECRET_LENGTH = 32;
/** Caracteres distintos mínimos: corta "aaaa…" o "1212…"; un hex aleatorio de 32 casi nunca baja de 8 (simulado: 0 de 200 000). */
const MIN_SECRET_DISTINCT_CHARS = 8;
const SIG_BYTES = 16;
/** Tolerancia de reloj para un iat "del futuro" (servidores con reloj distinto). */
const MAX_CLOCK_SKEW_SEC = 5 * 60;

export type KeyKind = "secret" | "publishable";
const PREFIX: Record<KeyKind, string> = { secret: "sk_test_", publishable: "pk_test_" };

export type KeyPayload = { v: 1; app: string; iat: number; exp: number; kind: "sk" | "pk" };

export type ServerSecret = { value: string; source: "env" | "dev" };

export type KeyFailure = { ok: false; status: number; code: string; message: string };
export type KeyInfo = {
  ok: true;
  kind: KeyKind;
  app: string;
  createdAt: Date;
  expiresAt: Date;
};

/* ------------------------------------------------------------------ */
/* Secreto del servidor                                                */
/* ------------------------------------------------------------------ */

/**
 * ¿Estamos en producción? NODE_ENV=production, o un despliegue de Vercel (production o preview)
 * aunque alguien lo haya arrancado con otro NODE_ENV. `vercel env pull` deja VERCEL_ENV=development
 * en local: eso NO cuenta como producción.
 */
export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production" || env.VERCEL_ENV === "production" || env.VERCEL_ENV === "preview";
}

/** ¿Sirve este valor como secreto de firma? Largo, variado y distinto del secreto público de desarrollo. */
function isStrongSecret(value: string): boolean {
  if (value.length < MIN_SECRET_LENGTH) return false;
  if (value === DEV_SECRET || value.includes("SOLO-DESARROLLO")) return false;
  return new Set(value).size >= MIN_SECRET_DISTINCT_CHARS;
}

/** Secreto con el que se firman llaves y se derivan los whsec; null = no configurado (solo en producción). */
export function getServerSecret(env: NodeJS.ProcessEnv = process.env): ServerSecret | null {
  const fromEnv = env.MONGLI_KEY_SECRET?.trim();
  if (fromEnv && isStrongSecret(fromEnv)) return { value: fromEnv, source: "env" };
  if (isProduction(env)) return null;
  return { value: DEV_SECRET, source: "dev" };
}

export const NOT_CONFIGURED: KeyFailure = {
  ok: false,
  status: 503,
  code: "not_configured",
  message:
    "Las llaves de prueba no están configuradas en este servidor (falta MONGLI_KEY_SECRET). Intenta más tarde.",
};

/** Subclave por propósito: así el mismo secreto no firma dos cosas distintas. */
export function deriveKey(secret: string, purpose: string): Buffer {
  return createHmac("sha256", secret).update(`mongli:${purpose}`).digest();
}

/* ------------------------------------------------------------------ */
/* Codificación                                                        */
/* ------------------------------------------------------------------ */

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString("base64url");

function sign(secret: string, prefix: string, payloadB64: string): string {
  return createHmac("sha256", deriveKey(secret, "apikey:v1"))
    .update(`${prefix}${payloadB64}`)
    .digest()
    .subarray(0, SIG_BYTES)
    .toString("base64url");
}

/** Comparación en tiempo constante (las longitudes distintas se rechazan sin comparar contenido). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) {
    // Comparamos igual algo del mismo largo para no dar pistas por tiempo.
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export function newAppId(): string {
  return `app_${randomBytes(12).toString("base64url").replace(/[-_]/g, "x")}`;
}

const APP_RE = /^app_[A-Za-z0-9]{8,40}$/;

function encodeKey(secret: string, kind: KeyKind, payload: KeyPayload): string {
  const prefix = PREFIX[kind];
  const body = b64url(JSON.stringify(payload));
  return `${prefix}${body}.${sign(secret, prefix, body)}`;
}

/** Crea un par sk_test / pk_test para una app nueva. */
export function createKeyPair(secret: string, now = Date.now(), app = newAppId()) {
  const iat = Math.floor(now / 1000);
  const exp = Math.floor((now + KEY_TTL_MS) / 1000);
  return {
    app,
    secretKey: encodeKey(secret, "secret", { v: 1, app, iat, exp, kind: "sk" }),
    publishableKey: encodeKey(secret, "publishable", { v: 1, app, iat, exp, kind: "pk" }),
    createdAt: new Date(iat * 1000),
    expiresAt: new Date(exp * 1000),
  };
}

const KEY_RE = /^(sk|pk)_test_([A-Za-z0-9_-]{16,600})\.([A-Za-z0-9_-]{22})$/;

const invalid = (message = "La llave de API no es válida. Revisa que la copiaste completa (empieza con sk_test_).") =>
  ({ ok: false, status: 401, code: "invalid_api_key", message }) as const satisfies KeyFailure;

/** Verifica una llave. No lanza: devuelve KeyInfo o KeyFailure (401). */
export function verifyApiKey(raw: string, secret: string, now = Date.now()): KeyInfo | KeyFailure {
  const key = raw.trim();
  if (/^(sk|pk)_live_/.test(key)) {
    return invalid("Las llaves live todavía no existen: Mongli.mou está en beta y solo emite llaves de prueba (sk_test_).");
  }
  const m = KEY_RE.exec(key);
  if (!m) return invalid();
  const [, short, body, sig] = m;
  const kind: KeyKind = short === "sk" ? "secret" : "publishable";
  if (!safeEqual(sign(secret, PREFIX[kind], body), sig)) return invalid();

  let payload: Partial<KeyPayload>;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<KeyPayload>;
  } catch {
    return invalid();
  }
  if (
    !payload ||
    payload.v !== 1 ||
    payload.kind !== short ||
    typeof payload.app !== "string" ||
    !APP_RE.test(payload.app) ||
    !Number.isInteger(payload.iat) ||
    !Number.isInteger(payload.exp)
  ) {
    return invalid();
  }
  const nowSec = Math.floor(now / 1000);
  const iat = payload.iat as number;
  const exp = payload.exp as number;
  // Aunque la firma sea buena, una llave que no pudimos haber emitido no se acepta:
  // iat en el futuro, exp antes que iat o vida mayor a 30 días (defensa si el secreto se filtra
  // o si alguien firma a mano con el secreto público de desarrollo).
  if (iat <= 0 || iat > nowSec + MAX_CLOCK_SKEW_SEC || exp <= iat || exp - iat > KEY_TTL_MS / 1000) {
    return invalid();
  }
  if (exp <= nowSec) {
    return {
      ok: false,
      status: 401,
      code: "expired_api_key",
      message: `La llave venció el ${new Date(exp * 1000).toISOString().slice(0, 10)}. Las llaves de prueba duran ${KEY_TTL_DAYS} días: crea una nueva en /consola.`,
    };
  }
  return {
    ok: true,
    kind,
    app: payload.app,
    createdAt: new Date(iat * 1000),
    expiresAt: new Date(exp * 1000),
  };
}

/* ------------------------------------------------------------------ */
/* Encabezado Authorization                                            */
/* ------------------------------------------------------------------ */

/** Lee el Bearer: null si no hay encabezado; "" si viene mal formado. */
export function readBearer(request: Request): string | null {
  const h = request.headers.get("authorization");
  if (h === null) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(h.trim());
  return m ? m[1] : "";
}

/**
 * Autentica un endpoint privado: exige una sk_test válida.
 * - Sin encabezado → 401 missing_api_key. Llave mala → 401. pk_test → 403. Sin secreto en prod → 503.
 */
export function authenticateSecretKey(request: Request, now = Date.now()): KeyInfo | KeyFailure {
  const server = getServerSecret();
  if (!server) return NOT_CONFIGURED;
  const token = readBearer(request);
  if (token === null) {
    return {
      ok: false,
      status: 401,
      code: "missing_api_key",
      message: "Falta la llave de API. Envía el encabezado Authorization: Bearer sk_test_…",
    };
  }
  if (token === "") return invalid("El encabezado Authorization debe tener la forma «Bearer sk_test_…».");
  const info = verifyApiKey(token, server.value, now);
  if (!info.ok) return info;
  if (info.kind !== "secret") {
    return {
      ok: false,
      status: 403,
      code: "publishable_key_not_allowed",
      message: "Una llave pública (pk_test_) no puede usar este endpoint privado. Usa tu llave secreta sk_test_ desde tu servidor.",
    };
  }
  return info;
}

/** Límites que aplican a una llave de prueba (se devuelven en /me). */
export const TEST_LIMITS = {
  requestsPerMinute: KEYED_RATE_LIMIT_PER_MINUTE,
  webhookTestsPerMinute: WEBHOOK_TESTS_PER_MINUTE,
  keysPerHourPerIp: KEYS_PER_HOUR_PER_IP,
  keyLifetimeDays: KEY_TTL_DAYS,
} as const;
