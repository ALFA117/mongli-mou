/**
 * @mongli/sdk/passkey — wallets con passkey en la testnet de Stellar, con las comisiones pagadas por
 * el patrocinador de Mongli.mou.
 *
 * Es una capa delgada sobre smart-account-kit (OpenZeppelin, cuentas inteligentes v0.8): configura la
 * testnet y pone `/api/v1/sponsor` como relayer, así que la persona no necesita XLM para pagar comisiones.
 * La passkey es la única que puede mover fondos de la wallet: el patrocinador solo paga la comisión, y
 * solo de dos cosas (desplegar la wallet y `transfer` de XLM o USDC de testnet), con límites por wallet.
 *
 * Requiere `smart-account-kit@^0.11.0` (mejor 0.11.1 o más reciente) y `@stellar/stellar-sdk@^17` (dependencias
 * opcionales: solo hacen falta si importas este módulo; `@mongli/sdk` a secas no las usa). Corre en el navegador (WebAuthn).
 *
 * Siempre necesita un patrocinador (relayer): con este kit la wallet no paga sus propias comisiones.
 *
 * ```ts
 * import { createMongliPasskeyKit, createPasskeyWallet, payXlm } from "@mongli/sdk/passkey";
 * const kit = createMongliPasskeyKit({ appName: "Mi app (testnet)" });
 * const wallet = await createPasskeyWallet(kit, "ana@example.com"); // pide la passkey y despliega
 * await fundTestnetWallet(kit);                                       // XLM de prueba (Friendbot)
 * await payXlm(kit, "G…destino", "2.5");                              // firma con la passkey, comisión patrocinada
 * ```
 */

import { LocalStorageAdapter, SmartAccountKit, type SmartAccountConfig, type StorageAdapter } from "smart-account-kit";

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
   */
  sponsorUrl?: string;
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

/** SmartAccountKit listo para la testnet, con el patrocinador de Mongli.mou como relayer. */
export function createMongliPasskeyKit(options: MongliPasskeyOptions): SmartAccountKit {
  if (!options?.appName?.trim()) throw new Error("createMongliPasskeyKit: pasa appName (lo ve la persona al crear la passkey).");
  const custom = (options as { sponsorUrl?: unknown }).sponsorUrl;
  // Sin relayer el kit usa el deployer compartido, que no puede pagar comisiones: crear o pagar fallaría siempre.
  if (custom !== undefined && (typeof custom !== "string" || !custom.trim())) {
    throw new Error(
      "createMongliPasskeyKit: sponsorUrl debe ser la URL de un relayer. Sin patrocinador la wallet no puede pagar sus comisiones con este kit; omite sponsorUrl para usar el de Mongli.mou o pasa la URL de tu propio relayer.",
    );
  }
  const sponsorUrl = typeof custom === "string" ? custom.trim() : options.baseUrl ? sponsorUrlFrom(options.baseUrl) : DEFAULT_SPONSOR_URL;
  const t = MONGLI_PASSKEY_TESTNET;
  const kit = new SmartAccountKit({
    rpcUrl: t.rpcUrl,
    networkPassphrase: t.networkPassphrase,
    accountWasmHash: t.accountWasmHash,
    webauthnVerifierAddress: t.webauthnVerifierAddress,
    indexerUrl: t.indexerUrl,
    rpName: options.appName.trim(),
    storage: options.storage ?? new LocalStorageAdapter(options.storageKey ?? DEFAULT_PASSKEY_STORAGE_KEY),
    relayerUrl: sponsorUrl,
    ...(options.rpId ? { rpId: options.rpId } : {}),
    ...(options.allowedOrigins ? { allowedOrigins: options.allowedOrigins } : {}),
    ...(options.webAuthn ? { webAuthn: options.webAuthn } : {}),
  });
  appNames.set(kit, options.appName.trim());
  return kit;
}

/* El kit guarda rpName como privado: recordamos aquí el nombre para createPasskeyWallet. */
const appNames = new WeakMap<SmartAccountKit, string>();

export type PasskeyWallet = { contractId: string; credentialId: string; hash?: string };

/**
 * - `failed`: no entró, o la red la rechazó. Puedes volver a intentar.
 * - `unconfirmed`: se envió (trae `hash`) pero no se confirmó a tiempo; todavía puede entrar. Consulta el hash antes
 *   de reintentar, o pagarás dos veces.
 * - `timeout`: el patrocinador (o el RPC) no respondió a tiempo y no hay hash; pudo haberla enviado. Revisa el saldo o el
 *   historial de la wallet antes de reintentar.
 * - `invalid_amount`: el monto no es válido; no se pidió la passkey.
 */
export type PasskeyWalletErrorCode = "failed" | "unconfirmed" | "timeout" | "invalid_amount";

/** Error con el motivo que dio el kit (o el patrocinador). */
export class PasskeyWalletError extends Error {
  constructor(
    message: string,
    readonly hash?: string,
    readonly code: PasskeyWalletErrorCode = "failed",
  ) {
    super(message);
    this.name = "PasskeyWalletError";
  }
}

type TxResult = { success: boolean; hash?: string; error?: unknown };
function ensure<T extends TxResult>(r: T | undefined, what: string): T {
  if (!r?.success) {
    const e = r?.error;
    const motivo = e instanceof Error ? e.message : typeof e === "string" ? e : "sin respuesta";
    // El kit no da un código para esto: «Transaction confirmation timed out» (con hash) o «Relayer request timed out».
    const timedOut = /timed out|timeout/i.test(motivo);
    const code: PasskeyWalletErrorCode = timedOut ? (r?.hash ? "unconfirmed" : "timeout") : "failed";
    const aviso = code === "failed" ? "" : r?.hash ? ` Puede entrar todavía: consulta ${r.hash} antes de reintentar.` : " Pudo haberse enviado: revisa la wallet antes de reintentar.";
    throw new PasskeyWalletError(`${what}: ${aviso ? `${motivo.replace(/\.$/, "")}.${aviso}` : motivo}`, r?.hash, code);
  }
  return r;
}

/**
 * Pide una passkey nueva y despliega la wallet (comisión patrocinada). Devuelve su dirección C.
 * La wallet queda conectada en el kit.
 */
export async function createPasskeyWallet(kit: SmartAccountKit, userName: string, appName?: string): Promise<PasskeyWallet> {
  const created = await kit.createWallet(appName ?? appNames.get(kit) ?? "Mongli.mou", userName, { autoSubmit: true });
  const submitted = ensure(created.submitResult, "No se pudo desplegar la wallet");
  return { contractId: created.contractId, credentialId: created.credentialId, hash: submitted.hash };
}

/**
 * Reconecta una wallet existente: primero la sesión guardada y, si no hay, pide la passkey y la busca en el
 * indexador (sirve desde otro dispositivo que tenga la misma passkey sincronizada). Null si no encontró ninguna.
 */
export async function connectPasskeyWallet(kit: SmartAccountKit, options: { fresh?: boolean } = {}): Promise<PasskeyWallet | null> {
  const r = await kit.connectWallet(options.fresh ? { fresh: true } : { prompt: true });
  return r ? { contractId: r.contractId, credentialId: r.credentialId } : null;
}

/** Fondea la wallet conectada con XLM de prueba (Friendbot → wallet). Solo testnet. */
export async function fundTestnetWallet(kit: SmartAccountKit): Promise<{ hash?: string; amount?: number }> {
  const r = ensure(await kit.fundWallet(MONGLI_PASSKEY_TESTNET.nativeTokenContract), "No se pudo fondear la wallet");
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
  const r = ensure(await kit.transfer(tokenContract, to, Number(amount)), "No se pudo enviar el pago");
  return { hash: r.hash ?? "" };
}

export type { SmartAccountKit, StorageAdapter };
