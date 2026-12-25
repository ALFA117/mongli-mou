/**
 * @mongli-mou/sdk/passkey — wallets con passkey en la testnet de Stellar, con las comisiones pagadas por
 * el patrocinador de Mongli.mou.
 *
 * Es una capa delgada sobre smart-account-kit (OpenZeppelin, cuentas inteligentes v0.8): configura la
 * testnet y pone `/api/v1/sponsor` como relayer, así que la persona no necesita XLM para pagar comisiones.
 * La passkey es la única que puede mover fondos de la wallet: el patrocinador solo paga la comisión, y
 * solo de dos cosas (desplegar la wallet y `transfer` de XLM o USDC de testnet), con límites por wallet.
 *
 * Requiere `smart-account-kit` `>=0.11.1 <0.12.0` y `@stellar/stellar-sdk@^17` (dependencias
 * opcionales: solo hacen falta si importas este módulo; `@mongli-mou/sdk` a secas no las usa). Corre en el navegador (WebAuthn).
 *
 * Siempre necesita quien pague la comisión (un relayer): el de Mongli.mou, otra URL con el mismo protocolo o tu propio
 * objeto `relayer`. Con este kit la wallet no paga sus propias comisiones.
 *
 * ```ts
 * import { createMongliPasskeyKit, createPasskeyWallet, payXlm } from "@mongli-mou/sdk/passkey";
 * const kit = createMongliPasskeyKit({ appName: "Mi app (testnet)" });
 * const wallet = await createPasskeyWallet(kit, "ana@example.com"); // pide la passkey y despliega
 * await fundTestnetWallet(kit);                                       // XLM de prueba (Friendbot)
 * await payXlm(kit, "G…destino", "2.5");                              // firma con la passkey, comisión patrocinada
 * ```
 */

import {
  LocalStorageAdapter,
  RelayerClient,
  SmartAccountKit,
  type RelayerResponse,
  type SmartAccountConfig,
  type StorageAdapter,
} from "smart-account-kit";
import { SDK_VERSION } from "./client.js";

/** Contratos y servicios públicos de la testnet (nada secreto). */
export const MONGLI_PASSKEY_TESTNET = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  explorerUrl: "https://stellar.expert/explorer/testnet",
  /** Cuenta inteligente de OpenZeppelin (stellar-accounts v0.8.0), WASM ya subido a testnet. */
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  /** Verificador WebAuthn (secp256r1) desplegado en testnet. */
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  /** Contrato del XLM nativo en testnet (SAC). */
  nativeTokenContract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  /** Indexador público: encuentra tu wallet desde otro dispositivo con la misma passkey. */
  indexerUrl: "https://testnet.mercurydata.app/rest/smart-account-indexer",
} as const;

export const DEFAULT_SPONSOR_URL = "https://mongli-mou.vercel.app/api/v1/sponsor";
export const DEFAULT_PASSKEY_STORAGE_KEY = "mongli:sdk-passkey";

export type MongliPasskeyOptions = {
  /** Nombre que la persona ve en su gestor de passkeys. */
  appName: string;
  /** Base de la API (por omisión, producción). Se usa `${baseUrl}/sponsor`. */
  baseUrl?: string;
  /**
   * URL completa del patrocinador (tu propio relayer con el protocolo `{ func, auth }`); gana sobre `baseUrl`.
   * No hay modo sin patrocinio: una cuenta inteligente C… no puede pagar su comisión, así que `null` se rechaza.
   *
   * Contrato que el SDK supone para clasificar los errores: si el relayer ya envió la transacción, responde con su
   * `hash` (aunque sea un error; también se lee en `data.details.hash`, como el `WAIT_TIMEOUT` del plugin Channels de
   * OpenZeppelin); un 4xx (o un 200 con `success: false`) sin `hash` significa «no se envió nada». Un 5xx sin hash, un
   * 408, un código `WAIT_TIMEOUT` o `TIMEOUT` (con cualquier estado), un campo `hash` que no es un hash de 64
   * hexadecimales o una respuesta que no se entiende cuentan como «no se sabe» (`timeout`). Solo con el patrocinador
   * de Mongli.mou (el de omisión o `${baseUrl}/sponsor`), un 5xx con `sponsor_unavailable`, `not_configured`, `sponsor_low`, `rpc_busy` o
   * `sponsored_tx_rejected` significa «no se envió» (`failed`).
   */
  sponsorUrl?: string;
  /**
   * Tu propio relayer, sin URL: un objeto con `send(func, auth)` que pone la comisión (por ejemplo, una cuenta G de
   * testnet que paga desde el navegador, como la demo /wallets). Sirve si el patrocinador de Mongli.mou cae o la wallet
   * agotó su cupo del día, y no cambia las direcciones de las wallets. No se combina con `sponsorUrl`.
   */
  relayer?: MongliRelayer;
  /** Dónde guardar los datos públicos de la sesión (id de la credencial, dirección C). Por omisión, localStorage. */
  storage?: StorageAdapter;
  storageKey?: string;
  /** Dominio de la passkey (Relying Party). Por omisión, el de la página. */
  rpId?: string;
  allowedOrigins?: string[];
  /** Solo para pruebas automatizadas fuera del navegador. */
  webAuthn?: SmartAccountConfig["webAuthn"];
};

/** `${baseUrl}/sponsor`, sin barras de más. */
export function sponsorUrlFrom(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/sponsor`;
}

/**
 * Lo que el kit necesita de un relayer: recibe `func` y `auth` (XDR en base64, ya firmados por la passkey), arma la
 * transacción, paga la comisión y la envía. Devuelve `{ success, hash }`.
 *
 * Para que el SDK sepa si el pago pudo haber salido: si enviaste la transacción, devuelve su `hash` (aunque no se haya
 * confirmado o haya fallado); si no sabes si salió, lanza un error o devuelve `errorCode: "TIMEOUT"`. Un
 * `{ success: false }` sin hash significa «no se envió nada».
 */
export type MongliRelayer = { send(func: string, auth: string[]): Promise<RelayerResponse> };

/** Si el relayer envió la transacción: sí (con hash), no, o no se sabe (sin respuesta, red caída, 5xx ambiguo). */
type Envio = { sent: "yes" | "no" | "unknown"; hash?: string };

/**
 * Lo que anotó el relayer durante una operación: cuántos envíos empezaron desde la marca, el único envío si hubo uno, y
 * si otra operación del mismo kit corrió al mismo tiempo. La anotación solo es de esta operación si no hubo otra a la
 * vez y hubo a lo más un envío.
 */
type Anotacion = { count: number; envio?: Envio; overlapped: boolean };

const TX_HASH = /^[0-9a-f]{64}$/i;
/** Lo que espera el kit antes de abortar una llamada al relayer (el mismo valor que su RelayerClient). */
const RELAYER_TIMEOUT_MS = 360_000;
/**
 * Códigos 5xx del patrocinador de Mongli.mou que se dan antes de enviar la transacción (o la red la rechazó). Solo
 * valen con su URL: un relayer ajeno puede usar el mismo nombre con otro sentido.
 */
const SPONSOR_NOT_SENT_CODES = new Set(["sponsor_unavailable", "not_configured", "sponsor_low", "rpc_busy", "sponsored_tx_rejected"]);
/** Códigos con los que el relayer avisa que la transacción todavía puede entrar (por ejemplo, WAIT_TIMEOUT de OpenZeppelin). */
const STILL_MAY_SUBMIT_CODES = new Set(["WAIT_TIMEOUT", "TIMEOUT"]);
/** Envíos recientes que guarda el relayer (bastan para las operaciones en curso de un kit). */
const MAX_ENVIOS = 64;

/** Hash de 64 hexadecimales (acepta el prefijo 0x). */
const hashOf = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const h = v.trim().replace(/^0x/i, "");
  return TX_HASH.test(h) ? h : undefined;
};
const asObject = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

/**
 * Busca el hash en las ubicaciones conocidas: `hash`, `details.hash`, `data.hash` y `data.details.hash` (el WAIT_TIMEOUT
 * del plugin Channels de OpenZeppelin lo trae ahí). `reported` es true si alguno de esos campos trae algo, aunque no se
 * pueda validar como hash: el relayer avisó que envió, así que no cuenta como «no se envió».
 */
function findHash(body: Record<string, unknown> | null): { hash?: string; reported: boolean } {
  const data = asObject(body?.data);
  const spots = [body?.hash, asObject(body?.details)?.hash, data?.hash, asObject(data?.details)?.hash];
  let reported = false;
  for (const v of spots) {
    const h = hashOf(v);
    if (h) return { hash: h, reported: true };
    if (v !== undefined && v !== null && v !== "") reported = true;
  }
  return { reported };
}

/**
 * Relayer del kit que además anota qué pasó con cada envío. El kit solo le pasa al código el texto del error del
 * relayer; con esta anotación sabemos, sin adivinar por el texto, si la transacción pudo haber salido.
 *
 * Cada envío se guarda con su número. Las operaciones (`begin`/`end`) se cuentan para saber si dos corrieron a la vez
 * sobre el mismo kit: en ese caso ninguna usa la anotación, porque no hay forma de saber de cuál es cada envío.
 */
class RecordingRelayer extends RelayerClient {
  #seq = 0;
  readonly #envios = new Map<number, Envio>();
  readonly #active = new Set<{ overlapped: boolean }>();

  constructor(
    url: string,
    private readonly sender: (func: string, auth: string[]) => Promise<{ response: RelayerResponse; envio: Envio }>,
  ) {
    super(url);
  }

  override async send(func: string, auth: string[]): Promise<RelayerResponse> {
    const seq = ++this.#seq;
    try {
      const { response, envio } = await this.sender(func, auth);
      this.#record(seq, envio);
      return response;
    } catch (err) {
      // Un relayer propio que lanza: no sabemos si alcanzó a enviarla.
      this.#record(seq, { sent: "unknown" });
      return { success: false, error: err instanceof Error ? err.message : "Relayer request failed" };
    }
  }

  #record(seq: number, envio: Envio): void {
    this.#envios.set(seq, envio);
    for (const old of this.#envios.keys()) {
      if (this.#envios.size <= MAX_ENVIOS) break;
      this.#envios.delete(old);
    }
  }

  override async sendXdr(): Promise<RelayerResponse> {
    // El kit solo lo usa con un deployer propio (deployerSecret); este módulo usa el compartido (ruta func + auth).
    return { success: false, error: "sendXdr no está soportado: este kit envía func + auth al relayer." };
  }

  /** Marca el número del último envío; `since` cuenta los envíos que empezaron después. */
  mark(): number {
    return this.#seq;
  }

  /** Cuántos envíos empezaron desde la marca y, si fue uno solo, qué anotó. */
  since(mark: number): { count: number; envio?: Envio } {
    const count = this.#seq - mark;
    return { count, envio: count === 1 ? this.#envios.get(mark + 1) : undefined };
  }

  /** Empieza una operación del kit. Si ya había otra en curso, las dos quedan marcadas como cruzadas. */
  begin(): { mark: number; end: () => Anotacion } {
    const op = { overlapped: this.#active.size > 0 };
    for (const other of this.#active) other.overlapped = true;
    this.#active.add(op);
    const mark = this.mark();
    return {
      mark,
      end: () => {
        this.#active.delete(op);
        return { ...this.since(mark), overlapped: op.overlapped };
      },
    };
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const looksLikeErrorCode = (v: string): boolean => /^[A-Z][A-Z0-9_:-]*$/.test(v);

/**
 * Código de error del cuerpo. Lee la forma del patrocinador de Mongli.mou (`error.code`) y las mismas ubicaciones que
 * `extractErrorCode` del RelayerClient del kit (`code`, `errorCode`, `data.code`, `data.errorCode`, `data.error` o
 * `error` con forma de código, como `{ error: "POOL_CAPACITY" }` del relayer de OpenZeppelin).
 */
function extractErrorCode(body: Record<string, unknown> | null): string | undefined {
  if (!body) return undefined;
  const nested = asObject(body.error);
  const data = asObject(body.data);
  const dataError = str(data?.error);
  const rawError = str(body.error);
  return (
    str(nested?.code) ||
    str(body.code) ||
    str(body.errorCode) ||
    str(data?.code) ||
    str(data?.errorCode) ||
    (looksLikeErrorCode(dataError) ? dataError : "") ||
    (looksLikeErrorCode(rawError) ? rawError : "") ||
    undefined
  );
}

/** Mensaje de error del cuerpo, en el orden de `extractErrorMessage` del kit más `error.message` del patrocinador. */
function extractErrorMessage(body: Record<string, unknown> | null, status: number): string {
  const rawError = str(body?.error);
  return (
    str(body?.message) ||
    str(asObject(body?.error)?.message) ||
    (rawError && !looksLikeErrorCode(rawError) ? rawError : "") ||
    str(asObject(body?.data)?.message) ||
    rawError ||
    `Relayer request failed with status ${status}`
  );
}

/**
 * POST `{ func, auth }` a una URL de relayer, conservando el estado HTTP y el código del cuerpo. `mongliSponsor`: la URL
 * es la del patrocinador de Mongli.mou (solo ahí valen SPONSOR_NOT_SENT_CODES).
 */
async function sendToUrl(url: string, func: string, auth: string[], mongliSponsor: boolean): Promise<{ response: RelayerResponse; envio: Envio }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RELAYER_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      // El RelayerClient del kit también se identifica con estas cabeceras; el patrocinador las deja pasar en CORS.
      headers: { "Content-Type": "application/json", "X-Client-Name": "@mongli-mou/sdk", "X-Client-Version": SDK_VERSION },
      body: JSON.stringify({ func, auth }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    // Sin respuesta (tiempo agotado o red caída): el relayer pudo haber recibido el cuerpo y enviado la transacción.
    const timedOut = err instanceof Error && err.name === "AbortError";
    return {
      response: timedOut
        ? { success: false, error: "Relayer request timed out", errorCode: "TIMEOUT" }
        : { success: false, error: err instanceof Error ? err.message : "Relayer request failed", details: err },
      envio: { sent: "unknown" },
    };
  }
  // El plazo también cubre leer el cuerpo; si vence aquí, el cuerpo queda vacío y un 2xx sin cuerpo cuenta como ambiguo.
  const body = asObject(await res.json().catch(() => null));
  clearTimeout(timer);
  const data = asObject(body?.data) ?? body;
  const { hash, reported } = findHash(body);
  if (res.ok && body?.success === true) {
    // Aceptada; sin hash el kit falla, pero el relayer dice que la envió.
    return {
      response: { success: true, hash, status: typeof data?.status === "string" ? data.status : undefined },
      envio: { sent: hash ? "yes" : "unknown", hash },
    };
  }
  const code = extractErrorCode(body);
  const response: RelayerResponse = {
    success: false,
    error: extractErrorMessage(body, res.status),
    errorCode: code,
    details: data ?? undefined,
    hash,
  };
  // Con hash (o un campo hash que no se entiende), o con un código de «todavía puede entrar» (WAIT_TIMEOUT de
  // OpenZeppelin, con el estado que sea): pudo salir.
  if (hash || reported || (code && STILL_MAY_SUBMIT_CODES.has(code.toUpperCase()))) return { response, envio: { sent: "unknown", hash } };
  // Sin hash: un 4xx, o un 200 con `success: false` explícito (como `POOL_CAPACITY` del relayer de OpenZeppelin), es un
  // rechazo antes de enviar. Un 2xx que no se entiende, un 408 o un 5xx es ambiguo (por ejemplo, un 504 de la
  // plataforma mientras el patrocinador esperaba la confirmación), salvo los códigos de antes de enviar del
  // patrocinador de Mongli.mou (solo con su URL).
  const ambiguous = res.ok
    ? body?.success !== false
    : res.status === 408 || (res.status >= 500 && !(mongliSponsor && code && SPONSOR_NOT_SENT_CODES.has(code)));
  return { response, envio: { sent: ambiguous ? "unknown" : "no" } };
}

/** Un relayer propio: lo que devuelve dice si se envió (ver MongliRelayer). */
async function sendToCustom(relayer: MongliRelayer, func: string, auth: string[]): Promise<{ response: RelayerResponse; envio: Envio }> {
  const raw: unknown = await relayer.send(func, auth);
  const obj = asObject(raw);
  const { hash, reported } = findHash(obj);
  if (!obj || typeof obj.success !== "boolean") {
    // No es `{ success: boolean, … }` (por ejemplo, un send que olvidó el return): no sabemos si se envió.
    return {
      response: { success: false, error: "El relayer propio devolvió una respuesta que no se entiende (falta success).", hash },
      envio: { sent: "unknown", hash },
    };
  }
  const response = obj as unknown as RelayerResponse;
  if (response.success) return { response, envio: { sent: hash ? "yes" : "unknown", hash } };
  const code = typeof response.errorCode === "string" ? response.errorCode.toUpperCase() : "";
  if (hash || reported || STILL_MAY_SUBMIT_CODES.has(code)) return { response, envio: { sent: "unknown", hash } };
  return { response, envio: { sent: "no" } };
}

/** SmartAccountKit listo para la testnet, con el patrocinador de Mongli.mou (o tu relayer) pagando las comisiones. */
export function createMongliPasskeyKit(options: MongliPasskeyOptions): SmartAccountKit {
  if (!options?.appName?.trim()) throw new Error("createMongliPasskeyKit: pasa appName (lo ve la persona al crear la passkey).");
  const custom = (options as { sponsorUrl?: unknown }).sponsorUrl;
  const ownRelayer = (options as { relayer?: unknown }).relayer;
  if (ownRelayer !== undefined) {
    if (typeof (ownRelayer as MongliRelayer | null)?.send !== "function") {
      throw new Error("createMongliPasskeyKit: relayer debe ser un objeto con send(func, auth).");
    }
    if (custom !== undefined) throw new Error("createMongliPasskeyKit: pasa relayer o sponsorUrl, no los dos.");
  }
  // Sin relayer el kit usa el deployer compartido, que no puede pagar comisiones: crear o pagar fallaría siempre.
  if (custom !== undefined && (typeof custom !== "string" || !custom.trim())) {
    throw new Error(
      "createMongliPasskeyKit: sponsorUrl debe ser la URL de un relayer. Sin patrocinador la wallet no puede pagar sus comisiones con este kit; omite sponsorUrl para usar el de Mongli.mou, pasa la URL de tu propio relayer o un objeto relayer.",
    );
  }
  const sponsorUrl = typeof custom === "string" ? custom.trim() : options.baseUrl ? sponsorUrlFrom(options.baseUrl) : DEFAULT_SPONSOR_URL;
  // ¿Es el patrocinador de Mongli.mou? (el de omisión o `${baseUrl}/sponsor`, aunque llegue como sponsorUrl).
  const sinBarra = (u: string) => u.replace(/\/+$/, "");
  const mongliSponsor = [DEFAULT_SPONSOR_URL, ...(options.baseUrl ? [sponsorUrlFrom(options.baseUrl)] : [])].some((u) => sinBarra(u) === sinBarra(sponsorUrl));
  const t = MONGLI_PASSKEY_TESTNET;
  const kit = new SmartAccountKit({
    rpcUrl: t.rpcUrl,
    networkPassphrase: t.networkPassphrase,
    accountWasmHash: t.accountWasmHash,
    webauthnVerifierAddress: t.webauthnVerifierAddress,
    indexerUrl: t.indexerUrl,
    rpName: options.appName.trim(),
    storage: options.storage ?? new LocalStorageAdapter(options.storageKey ?? DEFAULT_PASSKEY_STORAGE_KEY),
    ...(options.rpId ? { rpId: options.rpId } : {}),
    ...(options.allowedOrigins ? { allowedOrigins: options.allowedOrigins } : {}),
    ...(options.webAuthn ? { webAuthn: options.webAuthn } : {}),
  });
  const relayer = ownRelayer
    ? new RecordingRelayer("custom://relayer", (func, auth) => sendToCustom(ownRelayer as MongliRelayer, func, auth))
    : new RecordingRelayer(sponsorUrl, (func, auth) => sendToUrl(sinBarra(sponsorUrl), func, auth, mongliSponsor));
  // El kit no tiene opción para un relayer propio (solo relayerUrl), pero lee su campo público `relayer` en cada envío
  // (smart-account-kit 0.11.x; la demo /wallets hace lo mismo en src/lib/passkey/kit.ts). Queda de solo lectura: la
  // clasificación de errores depende de este relayer (para otro relayer, usa las opciones sponsorUrl o relayer).
  Object.defineProperty(kit, "relayer", { value: relayer, writable: false, configurable: true });
  appNames.set(kit, options.appName.trim());
  relayers.set(kit, relayer);
  return kit;
}

/* El kit guarda rpName como privado: recordamos aquí el nombre para createPasskeyWallet. */
const appNames = new WeakMap<SmartAccountKit, string>();
/* El relayer que anota los envíos de cada kit creado aquí. */
const relayers = new WeakMap<SmartAccountKit, RecordingRelayer>();

export type PasskeyWallet = { contractId: string; credentialId: string; hash?: string };

/**
 * - `failed`: no se envió, o se envió y la red la rechazó; no se movieron fondos. Puedes volver a intentar.
 * - `cancelled`: la persona canceló el aviso de la passkey (o venció). No se firmó ni se envió nada.
 * - `unconfirmed`: se envió (trae `hash`) pero no se confirmó a tiempo; todavía puede entrar. Consulta el hash antes
 *   de reintentar, o pagarás dos veces.
 * - `timeout`: no se sabe si se envió (el relayer no respondió, se cayó la conexión o dio un 5xx ambiguo) y no hay
 *   hash. Revisa el saldo o el historial de la wallet antes de reintentar.
 * - `invalid_amount`: el monto no es válido; no se pidió la passkey.
 */
export type PasskeyWalletErrorCode = "failed" | "cancelled" | "unconfirmed" | "timeout" | "invalid_amount";

/** Error con el motivo que dio el kit (o el relayer). `cause` trae el error original del kit. */
export class PasskeyWalletError extends Error {
  constructor(
    message: string,
    readonly hash?: string,
    readonly code: PasskeyWalletErrorCode = "failed",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "PasskeyWalletError";
  }
}

type TxResult = { success: boolean; hash?: string; error?: unknown };

/** Códigos de SmartAccountError (smart-account-kit) que usa la clasificación. */
const KIT_CODE = { WEBAUTHN_CANCELLED: 4004 } as const;

/**
 * Códigos del kit que solo se dan antes de enviar: configuración (1xxx), estado de la wallet (2xxx), credencial sin
 * el 3004 (CREDENTIAL_DEPLOYMENT_FAILED, que también envuelve un relayer caído al desplegar), WebAuthn (4xxx),
 * simulación (5001), firmantes y políticas (6xxx) y validación (7xxx). No están 5002, 5003 y 5004 (firma, envío y
 * confirmación, que pueden ser posteriores al envío), ni almacenamiento (8xxx), sesión (9xxx) o errores del contrato
 * (10000).
 */
const KIT_BEFORE_SENDING_CODES = new Set([
  1001, 1002, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 3001, 3002, 3003, 4001, 4002, 4003, 4004, 5001, 6001,
  6002, 6003, 7001, 7002, 7003,
]);

function chain(err: unknown): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (let e = asObject(err); e && out.length < 6 && !out.includes(e); e = asObject(e.cause)) out.push(e);
  return out;
}

/**
 * La persona canceló (o venció) el aviso de WebAuthn: el navegador da NotAllowedError o AbortError, y el kit lo
 * envuelve como fallo de firma (TRANSACTION_SIGNING_FAILED) con ese error en `cause`.
 */
function passkeyCancelled(err: unknown): boolean {
  return chain(err).some((e) => e.code === KIT_CODE.WEBAUTHN_CANCELLED || e.name === "NotAllowedError" || e.name === "AbortError");
}

/** La transacción entró a un ledger y falló: no movió fondos. */
function failedOnChain(err: unknown): boolean {
  return chain(err).some(
    (e) =>
      e.code === 10000 || // CONTRACT_ERROR: error del contrato decodificado del resultado
      e.deploymentStatus === "failed" || // TransactionConfirmationError del despliegue
      // sendAndPoll del kit no da un código propio para el estado FAILED: este es su texto fijo para ese caso.
      (e.name === "SubmissionError" && typeof e.message === "string" && e.message.startsWith("Transaction failed on-chain")),
  );
}

/** El primer código numérico del kit en la cadena de causas es de los que solo se dan antes de enviar. */
function beforeSending(err: unknown): boolean {
  const kitCode = chain(err).find((e) => typeof e.code === "number")?.code as number | undefined;
  return kitCode !== undefined && KIT_BEFORE_SENDING_CODES.has(kitCode);
}

/**
 * Decide el código con la estructura y no con el texto: qué anotó el relayer de este kit durante la operación (si
 * envió, si no, o si no se sabe), si el kit trae hash, y el tipo y `cause` del error del kit.
 *
 * `nota` es undefined cuando la anotación no sirve: un kit que no creó createMongliPasskeyKit, una operación que no
 * pasa por el relayer (fundTestnetWallet) o dos operaciones cruzadas sobre el mismo kit. Entonces solo cuentan el hash
 * del kit y el tipo de error, y ante la duda sale `timeout`.
 */
function classify(r: TxResult, nota: Anotacion | undefined): { code: PasskeyWalletErrorCode; hash?: string } {
  const err = r.error;
  const fiable = nota !== undefined && !nota.overlapped && nota.count <= 1;
  const envio = fiable ? nota.envio : undefined;
  // El hash del kit es de esta operación (se envió): nunca puede ser una cancelación ni un «no salió».
  if (r.hash) return { code: failedOnChain(err) ? "failed" : "unconfirmed", hash: r.hash };
  // Sin hash del kit, si su error prueba que esta operación no llegó a enviar (la firma va primero; los códigos de
  // KIT_BEFORE_SENDING_CODES solo se dan antes de enviar), lo que anotó el relayer es de otra llamada que no pasó por
  // run(), por ejemplo un kit.transfer directo del integrador: no se toma como de esta operación.
  if (passkeyCancelled(err)) return { code: "cancelled" };
  if (beforeSending(err)) return { code: "failed" };
  // El hash del relayer, solo si la anotación es fiable.
  const hash = envio?.hash;
  if (envio?.sent === "yes") return { code: failedOnChain(err) ? "failed" : "unconfirmed", hash };
  if (envio?.sent === "unknown") return { code: hash ? (failedOnChain(err) ? "failed" : "unconfirmed") : "timeout", hash };
  // Anotación fiable: el relayer dijo que no la envió (o no se llamó).
  if (fiable) return { code: "failed" };
  return { code: "timeout" };
}

/**
 * Corre una operación del kit y convierte un fallo (devuelto o lanzado) en PasskeyWalletError con su código.
 * `viaRelayer: false` para las operaciones que el kit no manda por el relayer (fundWallet va por RPC).
 */
async function run<T extends TxResult>(
  kit: SmartAccountKit,
  what: string,
  op: () => Promise<T | undefined>,
  options: { viaRelayer?: boolean } = {},
): Promise<T> {
  const relayer = relayers.get(kit);
  const recorded = relayer !== undefined && (kit as { relayer?: unknown }).relayer === relayer && options.viaRelayer !== false;
  const tracking = recorded ? relayer.begin() : undefined;
  let r: TxResult | undefined;
  try {
    r = await op();
  } catch (err) {
    r = { success: false, error: err };
  }
  const nota = tracking?.end();
  if (r?.success) return r as T;
  const failure: TxResult = r ?? { success: false };
  const { code, hash } = classify(failure, nota);
  const e = failure.error;
  const motivo = (e instanceof Error ? e.message : typeof e === "string" ? e : "sin respuesta").replace(/\.$/, "");
  const aviso = {
    failed: "",
    cancelled: " Se canceló o venció el aviso de la passkey: no se firmó ni se envió nada.",
    unconfirmed: ` Se envió y puede entrar todavía: consulta ${hash} antes de reintentar.`,
    timeout: " No se sabe si se envió: revisa el saldo o el historial de la wallet antes de reintentar.",
    invalid_amount: "",
  }[code];
  throw new PasskeyWalletError(`${what}: ${motivo}.${aviso}`, hash, code, { cause: e });
}

/**
 * Pide una passkey nueva y despliega la wallet (comisión patrocinada). Devuelve su dirección C.
 * La wallet queda conectada en el kit.
 */
export async function createPasskeyWallet(kit: SmartAccountKit, userName: string, appName?: string): Promise<PasskeyWallet> {
  let created: Awaited<ReturnType<SmartAccountKit["createWallet"]>> | undefined;
  const submitted = await run(kit, "No se pudo desplegar la wallet", async () => {
    created = await kit.createWallet(appName ?? appNames.get(kit) ?? "Mongli.mou", userName, { autoSubmit: true });
    return created.submitResult;
  });
  return { contractId: created!.contractId, credentialId: created!.credentialId, hash: submitted.hash };
}

/**
 * Reconecta una wallet existente: primero la sesión guardada y, si no hay, pide la passkey y la busca en el
 * indexador (sirve desde otro dispositivo que tenga la misma passkey sincronizada). Null si no encontró ninguna.
 */
export async function connectPasskeyWallet(kit: SmartAccountKit, options: { fresh?: boolean } = {}): Promise<PasskeyWallet | null> {
  const r = await kit.connectWallet(options.fresh ? { fresh: true } : { prompt: true });
  return r ? { contractId: r.contractId, credentialId: r.credentialId } : null;
}

/**
 * Fondea la wallet conectada con XLM de prueba (Friendbot → wallet). Solo testnet.
 *
 * El kit lo manda por RPC desde una cuenta temporal, sin el relayer, y envuelve igual (TRANSACTION_SUBMISSION_FAILED)
 * un fallo de Friendbot que uno del RPC después de enviar. Por eso aquí un fallo sin hash que no sea de antes de enviar
 * (simulación, validación) da `timeout`: vuelve a leer el saldo antes de pedir más.
 */
export async function fundTestnetWallet(kit: SmartAccountKit): Promise<{ hash?: string; amount?: number }> {
  const r = await run(kit, "No se pudo fondear la wallet", () => kit.fundWallet(MONGLI_PASSKEY_TESTNET.nativeTokenContract), {
    viaRelayer: false,
  });
  return { hash: r.hash, amount: (r as { amount?: number }).amount };
}

/**
 * Paga XLM desde la wallet conectada: la passkey firma y el patrocinador pone la comisión.
 * `amount` en XLM como texto decimal ("2.5"), hasta 7 decimales.
 */
export async function payXlm(kit: SmartAccountKit, to: string, amount: string): Promise<{ hash: string }> {
  return payToken(kit, MONGLI_PASSKEY_TESTNET.nativeTokenContract, to, amount);
}

/** Igual que payXlm, para cualquier token de la lista del patrocinador (por ejemplo USDC de testnet). */
export async function payToken(kit: SmartAccountKit, tokenContract: string, to: string, amount: string): Promise<{ hash: string }> {
  if (typeof amount !== "string" || !/^\d+(\.\d{1,7})?$/.test(amount) || Number(amount) <= 0) {
    throw new PasskeyWalletError("amount debe ser texto decimal positivo con hasta 7 decimales, por ejemplo \"2.5\".", undefined, "invalid_amount");
  }
  const r = await run(kit, "No se pudo enviar el pago", () => kit.transfer(tokenContract, to, Number(amount)));
  return { hash: r.hash ?? "" };
}

export type { RelayerResponse, SmartAccountKit, StorageAdapter };
