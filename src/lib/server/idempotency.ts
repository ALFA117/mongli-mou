/**
 * Idempotency-Key SIN base de datos para los movimientos de dinero de prueba (POST /payments y POST /claims).
 *
 * La marca viaja dentro de la propia transacción de testnet, en su memo de tipo hash (32 bytes):
 *
 *   bytes  0–3   "mgp1" (pago) o "mgc1" (saldo reclamable)
 *   bytes  4–15  etiqueta de la app  = HMAC(deriveKey(secreto, "payment-idem:v1"), "app\n" + app)[0..12]
 *   bytes 16–31  etiqueta de la llave = HMAC(misma subclave, tipo + "\n" + app + "\n" + Idempotency-Key)[0..16]
 *
 * Además, cada movimiento crea en la MISMA transacción una «cuenta marcador» G… de 1 XLM de prueba cuya llave sale
 * de HMAC(secreto, marca): nadie más la puede calcular ni usar antes que nosotros. Es el índice único de la llave:
 *   - Buscar es O(1): GET /accounts/{marcador} (404 = la llave no se ha usado) y su primera transacción (orden asc)
 *     es la nuestra. Ya no recorremos la historia de la cuenta caliente, así que el spam entrante no la bloquea y
 *     no hay ventana de 24 h: la llave vale mientras exista la testnet.
 *   - La red hace cumplir la unicidad: un segundo envío con la misma llave (otra instancia, un reintento tras una
 *     respuesta ambigua) falla con op_already_exists en el marcador y NO mueve dinero.
 * - Si ya existe, devolvemos ese movimiento (200 + Idempotent-Replayed: true) o 422 si el cuerpo es otro.
 * - La etiqueta de la app permite que GET /payments/{id} y GET /claims/{id} respondan 404 a otras apps sin guardar nada.
 * - Nadie puede calcular la marca sin el secreto del servidor; la llave del cliente nunca aparece en la red.
 * - Una misma Idempotency-Key en /payments y en /claims son dos llaves distintas (el tipo entra al HMAC).
 *
 * Solo para el servidor.
 */

import { createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { deriveKey } from "./apikeys";
import { ApiError } from "./http";

export const IDEMPOTENCY_KEY_MAX_LENGTH = 255;

export type MovementKind = "payment" | "claim";

const MAGIC: Record<MovementKind, string> = { payment: "mgp1", claim: "mgc1" };
const APP_TAG_BYTES = 12;
const KEY_TAG_BYTES = 16;
const KEY_RE = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/;

/** Lee y valida el encabezado Idempotency-Key (lanza 400). */
export function readIdempotencyKey(request: Request): string {
  const raw = request.headers.get("idempotency-key");
  if (raw === null || raw.trim() === "") {
    throw new ApiError(
      400,
      "missing_idempotency_key",
      "Falta el encabezado Idempotency-Key. Manda un valor único por operación (por ejemplo un UUID): si reintentas con el mismo, no se repite.",
    );
  }
  const key = raw.trim();
  if (key.length > IDEMPOTENCY_KEY_MAX_LENGTH || !KEY_RE.test(key)) {
    throw new ApiError(
      400,
      "invalid_idempotency_key",
      `El encabezado Idempotency-Key debe tener de 1 a ${IDEMPOTENCY_KEY_MAX_LENGTH} caracteres ASCII visibles (un UUID funciona).`,
    );
  }
  return key;
}

/** 409: la primera petición con esa llave no ha terminado. */
export const idempotencyInProgress = () =>
  new ApiError(409, "idempotency_in_progress", "Otra petición con esta Idempotency-Key sigue en curso. Espera a que termine y reintenta con la misma llave.", {
    "Retry-After": "2",
  });

function subkey(secret: string): Buffer {
  return deriveKey(secret, "payment-idem:v1");
}

export function appTag(secret: string, app: string): Buffer {
  return createHmac("sha256", subkey(secret)).update(`app\n${app}`).digest().subarray(0, APP_TAG_BYTES);
}

/** Memo hash (32 bytes) que marca el movimiento de esta app con esta Idempotency-Key. */
export function idempotencyMemo(secret: string, kind: MovementKind, app: string, key: string): Buffer {
  const keyTag = createHmac("sha256", subkey(secret)).update(`${kind}\n${app}\n${key}`).digest().subarray(0, KEY_TAG_BYTES);
  return Buffer.concat([Buffer.from(MAGIC[kind], "ascii"), appTag(secret, app), keyTag]);
}

/** Marca + cuenta marcador de una Idempotency-Key. */
export type Idem = { memo: Buffer; marker: string };

/** Cuenta marcador (solo la dirección pública): determinista, pero imposible de calcular sin el secreto del servidor. */
export function idempotencyMarker(secret: string, memo: Buffer): string {
  const seed = createHmac("sha256", subkey(secret)).update("marker\n").update(memo).digest();
  return Keypair.fromRawEd25519Seed(seed).publicKey();
}

export function idempotencyFor(secret: string, kind: MovementKind, app: string, key: string): Idem {
  const memo = idempotencyMemo(secret, kind, app, key);
  return { memo, marker: idempotencyMarker(secret, memo) };
}

export type ParsedMemo = { kind: MovementKind; appTag: Buffer; bytes: Buffer };

/** Lee un memo hash (Buffer o base64 de Horizon); null si no es una marca nuestra. */
export function parseIdempotencyMemo(memo: Buffer | string | null | undefined): ParsedMemo | null {
  if (memo === null || memo === undefined) return null;
  const bytes = typeof memo === "string" ? Buffer.from(memo, "base64") : Buffer.from(memo);
  if (bytes.length !== 32) return null;
  const magic = bytes.subarray(0, 4).toString("ascii");
  const kind = (Object.keys(MAGIC) as MovementKind[]).find((k) => MAGIC[k] === magic);
  if (!kind) return null;
  return { kind, appTag: bytes.subarray(4, 4 + APP_TAG_BYTES), bytes };
}

/** ¿La marca es de esta app? (comparación de 12 bytes; no es secreta, pero tampoco da pistas por tiempo). */
export function memoBelongsTo(secret: string, parsed: ParsedMemo, app: string): boolean {
  const mine = appTag(secret, app);
  let diff = 0;
  for (let i = 0; i < mine.length; i++) diff |= mine[i] ^ parsed.appTag[i];
  return diff === 0;
}
