/**
 * Órdenes de depósito (on-ramp) de PRUEBA y su token. Guardarlas en la base es cosa de order-store.ts.
 *
 * La orden viaja completa dentro de un token firmado con HMAC (mismo patrón que las llaves de apikeys.ts):
 *   ord_<payload>.<firma>
 *   payload = base64url(JSON compacto de la orden)
 *   firma   = base64url(HMAC-SHA256(deriveKey(MONGLI_KEY_SECRET, "ramp-order:v1"), "ord_" + payload)) truncada a 16 bytes
 *
 * - Nadie puede cambiar el monto, el activo ni el destino sin invalidar la firma.
 * - Vence a los 25 minutos para simular el depósito; el estado se puede seguir consultando después.
 * - Los datos de pago (CLABE y referencia) son SIMULADOS y se derivan del id: banco 999 (no existe) y dígito
 *   verificador inválido a propósito, así que ningún banco aceptaría un SPEI a esa CLABE.
 * - webhookUrl (opcional, con sk_test): la URL y el app viajan firmados en el token (campos «w» y «k») y ahí llegan los
 *   avisos ramp.order.* (order-events.ts). Los tokens viejos sin «w» siguen sirviendo.
 * - El payload usa claves de una letra para que el token mida ~260 caracteres (cabe en JSON y en una URL).
 * - Versión del token («v»): 2 desde dic-2026 = la liquidación crea una «cuenta marcador» derivada del id de la orden
 *   (settlement.ts) y la idempotencia se busca SOLO por ese marcador, en O(1). Los tokens v1 (anteriores) siguen
 *   sirviendo y se buscan además recorriendo la historia. Un servidor con el código anterior rechaza los v2 (401):
 *   así, durante un despliegue, una instancia vieja nunca liquida una orden nueva sin su marcador.
 *   3 = la orden la procesa el sandbox de Etherfuse (provider: "etherfuse_sandbox"): el token lleva además el id de su
 *   orden («q») y el estado se lee de Etherfuse. Un servidor anterior rechaza los v3 por lo mismo: nunca los paga él.
 *
 * Este archivo no hace red: la ruta valida el destino con Horizon antes de firmar.
 */

import { createHmac, randomInt } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { deriveKey, safeEqual } from "./apikeys";

export const ORDER_TTL_MS = 25 * 60_000;
/** Después de vencer, el token sirve para CONSULTAR el estado durante 30 días (no para simular un depósito). */
export const ORDER_READ_GRACE_MS = 30 * 24 * 60 * 60_000;
export const ORDERS_PER_HOUR_PER_IP = 20;
export const SETTLEMENTS_PER_HOUR_PER_IP = 6;
/** Registros de wallets de prueba con Etherfuse (POST /ramp/wallets). */
export const WALLETS_PER_HOUR_PER_IP = 12;
/**
 * Global por hora para TODAS las instancias: se cuenta en Horizon (liquidaciones de la cuenta caliente en la última
 * hora, settlement.ts). Con 6 por IP, un abusador necesita 14 IPs para agotarlo durante la evaluación.
 */
export const SETTLEMENTS_PER_HOUR_GLOBAL = 80;
/** Versión con la que se emiten los tokens nuevos (ver arriba). */
export const ORDER_TOKEN_VERSION = 2;
/** Versión de los tokens de órdenes que procesa Etherfuse. */
export const PROVIDER_ORDER_TOKEN_VERSION = 3;

export const MEMO_PREFIX = "mongli:";
const SIG_BYTES = 16;
const MAX_CLOCK_SKEW_SEC = 5 * 60;
const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export type OrderAsset = "USDC" | "XLM";

export type OrderPayload = {
  /** 3 = la procesa Etherfuse; 2 = liquidación con cuenta marcador (búsqueda O(1)); 1 = token anterior (búsqueda también en la historia). */
  v: 1 | 2 | 3;
  /** onr_test_xxxxxxxxxxxx (21 caracteres). */
  id: string;
  /** Segundos Unix. */
  iat: number;
  exp: number;
  amountMxn: number;
  /** Activo que pidió el cliente en la cotización. */
  asset: OrderAsset;
  /** Lo que dijo la cotización real (USDC con 2 decimales o XLM con 4). */
  amountOut: number;
  /** XLM por USDC según el DEX de mainnet en la cotización (para la equivalencia simbólica en XLM). */
  xlmPerUsdc: number | null;
  usdMxn: number;
  feesMxn: number;
  /** Cuenta G de testnet que recibe. */
  dest: string;
  /** Datos de pago SIMULADOS. */
  clabe: string;
  ref: string;
  /** Webhook opcional (https, revisado contra SSRF al crear la orden) y el app de la sk_test que lo pidió. */
  webhookUrl?: string;
  app?: string;
  /** Solo v3: id de la orden en el sandbox de Etherfuse (es también el id de su cotización). */
  etherfuseOrderId?: string;
};

/** Quién entrega el activo: nuestra cuenta de testnet o el sandbox de Etherfuse. */
export type OrderProvider = "self_test" | "etherfuse_sandbox";

/** Aviso que acompaña a la CLABE simulada en las respuestas. */
export const CLABE_NOTE = "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI";

export type OrderFailure = { ok: false; status: number; code: string; message: string };
export type OrderInfo = { ok: true; order: OrderPayload; expired: boolean };

const ORDER_ID_RE = /^onr_test_[a-z2-9]{12}$/;
/** Largo máximo de webhookUrl, medido DESPUÉS de normalizarla (new URL().toString() codifica lo no ASCII y la alarga). */
export const WEBHOOK_URL_MAX_LENGTH = 320;
/** Con webhookUrl (hasta 320 caracteres ya normalizada) el token crece a ~750 caracteres. */
export const ORDER_TOKEN_MAX_LENGTH = 1_200;
const TOKEN_RE = /^ord_([A-Za-z0-9_-]{40,1150})\.([A-Za-z0-9_-]{22})$/;
const APP_RE = /^app_[A-Za-z0-9]{6,40}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isOrderId(v: unknown): v is string {
  return typeof v === "string" && ORDER_ID_RE.test(v);
}

export function newOrderId(): string {
  let s = "";
  for (let i = 0; i < 12; i++) s += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return `onr_test_${s}`;
}

/** Memo de texto de la liquidación: «mongli:onr_test_xxxxxxxxxxxx» (28 bytes, el máximo de Stellar). */
export function orderMemo(id: string): string {
  return `${MEMO_PREFIX}${id}`;
}

/** Id de la orden a partir del memo de una transacción; null si no es nuestro. */
export function orderIdFromMemo(memo: unknown): string | null {
  if (typeof memo !== "string" || !memo.startsWith(MEMO_PREFIX)) return null;
  const id = memo.slice(MEMO_PREFIX.length);
  return isOrderId(id) ? id : null;
}

/* ------------------------------------------------------------------ */
/* Datos de pago simulados                                             */
/* ------------------------------------------------------------------ */

function clabeCheckDigit(d17: string): string {
  const w = [3, 7, 1];
  const t = d17.split("").reduce((a, c, i) => a + ((Number(c) * w[i % 3]) % 10), 0);
  return String((10 - (t % 10)) % 10);
}

/* ------------------------------------------------------------------ */
/* Validación del cuerpo de POST /ramp/orders                          */
/* ------------------------------------------------------------------ */

/** `provider` solo viene si se pidió; si no, decide orderProvider(). */
export type CreateOrderInput = { amountMxn: number; asset: OrderAsset; destination: string; webhookUrl?: string; provider?: OrderProvider };

/**
 * Quién procesa la orden. Sin `provider`, el USDC lo entrega el sandbox de Etherfuse si este servidor tiene su llave, y el
 * XLM lo paga nuestra cuenta. Etherfuse termina minutos después de responder: sin base no hay dónde guardar el aviso, así
 * que ahí las órdenes con webhookUrl también las paga nuestra cuenta.
 */
export function orderProvider(input: CreateOrderInput, server: { etherfuse: boolean; database: boolean }): OrderProvider {
  const etherfuse = server.etherfuse && input.asset === "USDC" && (server.database || !input.webhookUrl);
  return input.provider ?? (etherfuse ? "etherfuse_sandbox" : "self_test");
}

export function parseCreateOrderBody(body: Record<string, unknown>): CreateOrderInput | OrderFailure {
  const bad = (code: string, message: string): OrderFailure => ({ ok: false, status: 400, code, message });

  // Igual que /payments y /claims: la rampa solo existe en testnet y no se ignora en silencio otra red.
  if (body.network !== undefined && body.network !== null) {
    const net = typeof body.network === "string" ? body.network.trim().toLowerCase() : "";
    if (net === "mainnet" || net === "public" || net === "pubnet") {
      return bad("mainnet_not_supported", "Mongli.mou solo mueve dinero de prueba en la testnet de Stellar: mainnet no está disponible.");
    }
    if (net !== "testnet") return bad("invalid_network", "El campo «network» solo acepta \"testnet\".");
  }

  const rawProvider = body.provider ?? undefined;
  if (rawProvider !== undefined && rawProvider !== "self_test" && rawProvider !== "etherfuse_sandbox") {
    return bad("invalid_provider", "«provider» debe ser \"self_test\" (paga nuestra cuenta de testnet) o \"etherfuse_sandbox\" (entrega Etherfuse).");
  }
  const provider: { provider?: OrderProvider } = rawProvider ? { provider: rawProvider } : {};

  const rawAmount = body.amountMxn ?? body.amount;
  let amountMxn: number;
  if (typeof rawAmount === "number") amountMxn = rawAmount;
  else if (typeof rawAmount === "string" && /^\d{1,9}(\.\d{1,2})?$/.test(rawAmount.trim())) amountMxn = Number(rawAmount.trim());
  else if (rawAmount === undefined || rawAmount === null || rawAmount === "") return bad("missing_amount", "Falta el campo «amountMxn» (monto en pesos, por ejemplo 500).");
  else return bad("invalid_amount", "El monto debe ser un número en pesos con hasta 2 decimales, por ejemplo 500.");
  // Con tolerancia: en binario 64.01 * 100 da 6400.999…, y es un monto válido de 2 decimales.
  if (!Number.isFinite(amountMxn) || Math.abs(Math.round(amountMxn * 100) - amountMxn * 100) > 1e-6) {
    return bad("invalid_amount", "El monto debe ser un número en pesos con hasta 2 decimales, por ejemplo 500.");
  }

  const rawAsset = typeof body.asset === "string" ? body.asset.trim().toUpperCase() : body.asset === undefined ? "USDC" : null;
  if (rawAsset !== "USDC" && rawAsset !== "XLM") return bad("invalid_asset", "El activo debe ser USDC o XLM.");

  const rawDest = body.destination ?? body.address;
  if (rawDest === undefined || rawDest === null || rawDest === "") {
    return bad("missing_destination", "Falta el campo «destination» (cuenta G… de la testnet de Stellar).");
  }
  if (typeof rawDest !== "string") return bad("invalid_destination", "El destino debe ser texto: una cuenta G… de testnet.");
  const destination = rawDest.trim().toUpperCase();
  if (StrKey.isValidEd25519SecretSeed(destination)) {
    return bad(
      "secret_key_detected",
      "Eso es una llave secreta (empieza con S), no una dirección. No la compartas con nadie; usa tu dirección pública G.",
    );
  }
  if (destination.startsWith("C") || destination.startsWith("M")) {
    return bad(
      "unsupported_destination",
      "Por ahora la liquidación de prueba solo llega a cuentas G… (no a contratos C… ni a cuentas M…).",
    );
  }
  if (!StrKey.isValidEd25519PublicKey(destination)) {
    return bad("invalid_destination", "La dirección no es una cuenta de Stellar válida: empieza con G y tiene 56 caracteres.");
  }
  const rawHook = body.webhookUrl;
  if (rawHook !== undefined && rawHook !== null && rawHook !== "") {
    if (typeof rawHook !== "string" || rawHook.trim().length > WEBHOOK_URL_MAX_LENGTH) {
      return bad("invalid_webhook_url", `«webhookUrl» debe ser una URL https de hasta ${WEBHOOK_URL_MAX_LENGTH} caracteres.`);
    }
    return { amountMxn, asset: rawAsset, destination, webhookUrl: rawHook.trim(), ...provider };
  }
  return { amountMxn, asset: rawAsset, destination, ...provider };
}

/* ------------------------------------------------------------------ */
/* Token firmado                                                       */
/* ------------------------------------------------------------------ */

const PREFIX = "ord_";

/**
 * Forma compacta dentro del token (claves de una letra) para que quepa en un campo JSON de 320 caracteres
 * y en una URL. exp no viaja (siempre es iat + 25 min) y la CLABE y la referencia simuladas se derivan del id
 * con HMAC, así que tampoco viajan.
 */
type Compact = {
  v: 1 | 2 | 3;
  i: string;
  t: number;
  m: number;
  a: OrderAsset;
  o: number;
  x: number | null;
  u: number;
  f: number;
  d: string;
  /** Opcionales (desde dic-2026): URL del webhook y app que lo firma. */
  w?: string;
  k?: string;
  /** Solo v3: id de la orden en Etherfuse. */
  q?: string;
};

function sign(secret: string, payloadB64: string): string {
  return createHmac("sha256", deriveKey(secret, "ramp-order:v1"))
    .update(`${PREFIX}${payloadB64}`)
    .digest()
    .subarray(0, SIG_BYTES)
    .toString("base64url");
}

/** CLABE y referencia SIMULADAS derivadas del id (deterministas: la misma orden siempre muestra los mismos datos). */
export function simulatedPaymentData(secret: string, id: string): { clabe: string; ref: string } {
  const h = createHmac("sha256", deriveKey(secret, "ramp-order:pay:v1")).update(id).digest();
  // Banco 999 (no existe en el catálogo de Banxico) y dígito verificador INVÁLIDO a propósito: no puede recibir SPEI.
  let s = "999180";
  for (let i = 0; i < 11; i++) s += String(h[i] % 10);
  const clabe = s + String((Number(clabeCheckDigit(s)) + 1) % 10);
  const ref = String(1_000_000 + (h.readUInt32BE(12) % 9_000_000));
  return { clabe, ref };
}

export function encodeOrderToken(secret: string, p: Omit<OrderPayload, "clabe" | "ref">): string {
  const c: Compact = { v: p.v, i: p.id, t: p.iat, m: p.amountMxn, a: p.asset, o: p.amountOut, x: p.xlmPerUsdc, u: p.usdMxn, f: p.feesMxn, d: p.dest };
  if (p.webhookUrl && p.app) {
    c.w = p.webhookUrl;
    c.k = p.app;
  }
  if (p.etherfuseOrderId) c.q = p.etherfuseOrderId;
  const body = Buffer.from(JSON.stringify(c)).toString("base64url");
  return `${PREFIX}${body}.${sign(secret, body)}`;
}

export type NewOrder = Omit<OrderPayload, "v" | "id" | "iat" | "exp" | "clabe" | "ref">;

export function createOrder(secret: string, data: NewOrder, now = Date.now(), id = newOrderId()) {
  const iat = Math.floor(now / 1000);
  const payload: OrderPayload = {
    v: data.etherfuseOrderId ? PROVIDER_ORDER_TOKEN_VERSION : ORDER_TOKEN_VERSION,
    id,
    iat,
    exp: iat + ORDER_TTL_MS / 1000,
    ...data,
    ...simulatedPaymentData(secret, id),
  };
  return { payload, token: encodeOrderToken(secret, payload) };
}

const invalidToken = (message = "El token de la orden no es válido. Usa el que te devolvió POST /api/v1/ramp/orders, completo."): OrderFailure => ({
  ok: false,
  status: 401,
  code: "invalid_order_token",
  message,
});

const isNum = (v: unknown, min = 0) => typeof v === "number" && Number.isFinite(v) && v >= min;

/**
 * Verifica el token. No lanza.
 * - `expired` = pasaron los 25 min: ya no se puede simular el depósito, pero sí consultar.
 * - Pasado el periodo de gracia de lectura, responde 410 order_expired.
 */
export function verifyOrderToken(raw: unknown, secret: string, now = Date.now()): OrderInfo | OrderFailure {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, status: 401, code: "missing_order_token", message: "Falta el token de la orden: mándalo en el encabezado X-Order-Token (o como «token» en el cuerpo o ?token=…)." };
  }
  const m = TOKEN_RE.exec(raw.trim());
  if (!m) return invalidToken();
  const [, body, sig] = m;
  if (!safeEqual(sign(secret, body), sig)) return invalidToken();

  let c: Partial<Compact>;
  try {
    c = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Compact>;
  } catch {
    return invalidToken();
  }
  if (
    !c ||
    (c.v !== 1 && c.v !== 2 && c.v !== 3) ||
    (c.v === 3 ? typeof c.q !== "string" || !UUID_RE.test(c.q) || c.a !== "USDC" : c.q !== undefined) ||
    !isOrderId(c.i) ||
    !Number.isInteger(c.t) ||
    !isNum(c.m, 0.01) ||
    (c.a !== "USDC" && c.a !== "XLM") ||
    !isNum(c.o) ||
    !(c.x === null || isNum(c.x)) ||
    !isNum(c.u) ||
    !isNum(c.f) ||
    typeof c.d !== "string" ||
    !StrKey.isValidEd25519PublicKey(c.d) ||
    (c.w !== undefined && (typeof c.w !== "string" || !/^https?:\/\//.test(c.w) || c.w.length > WEBHOOK_URL_MAX_LENGTH)) ||
    (c.k !== undefined && (typeof c.k !== "string" || !APP_RE.test(c.k))) ||
    (c.w === undefined) !== (c.k === undefined)
  ) {
    return invalidToken();
  }
  const nowSec = Math.floor(now / 1000);
  const iat = c.t as number;
  const exp = iat + ORDER_TTL_MS / 1000;
  // Firmado pero imposible de haber salido de aquí: emitido en el futuro.
  if (iat <= 0 || iat > nowSec + MAX_CLOCK_SKEW_SEC) return invalidToken();
  if (nowSec >= exp + ORDER_READ_GRACE_MS / 1000) {
    return { ok: false, status: 410, code: "order_expired", message: "La orden venció hace más de 30 días. Crea una nueva." };
  }
  const order: OrderPayload = {
    v: c.v,
    id: c.i as string,
    iat,
    exp,
    amountMxn: c.m as number,
    asset: c.a,
    amountOut: c.o as number,
    xlmPerUsdc: c.x as number | null,
    usdMxn: c.u as number,
    feesMxn: c.f as number,
    dest: c.d,
    ...simulatedPaymentData(secret, c.i as string),
    ...(c.w && c.k ? { webhookUrl: c.w, app: c.k } : {}),
    ...(c.q ? { etherfuseOrderId: c.q } : {}),
  };
  return { ok: true, order, expired: nowSec >= exp };
}

/** Lee el token: cuerpo JSON «token», ?token=… o encabezado X-Order-Token. */
export function readOrderToken(request: Request, body?: Record<string, unknown>): unknown {
  if (body && "token" in body) return body.token;
  const header = request.headers.get("x-order-token");
  if (header) return header;
  try {
    return new URL(request.url).searchParams.get("token");
  } catch {
    return null;
  }
}
