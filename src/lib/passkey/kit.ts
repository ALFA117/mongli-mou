/* Fábrica del SmartAccountKit (stellar/smart-account-kit 0.11.1) para la demo en testnet.

   Cómo se pagan las comisiones sin llaves de proveedor:
   - El kit usa por defecto un "deployer" compartido cuya llave es pública. Solo firma la
     autorización de despliegue (para que la dirección C se derive del id de la passkey);
     el kit se niega a que pague comisiones.
   - Normalmente un relayer (OpenZeppelin Channels, vía el proxy de Stellar) pone la comisión.
     El proxy público de testnet solo acepta su propio dominio, así que aquí el "relayer" es
     una cuenta G de testnet creada en este navegador y fondeada con Friendbot
     (TestnetFeePayer). El kit le entrega `func` + `auth` ya firmados y ella solo paga.
   - La passkey sigue siendo la única que puede mover fondos de la wallet. */

import {
  LocalStorageAdapter,
  RelayerClient,
  SmartAccountKit,
  type RelayerResponse,
  type SmartAccountConfig,
  type StorageAdapter,
} from "smart-account-kit";
import { PASSKEY_APP_NAME, PASSKEY_STORAGE_KEY, PASSKEY_TESTNET } from "./config";
import type { TestnetFeePayer } from "./fee-payer";

/** "Relayer" que corre en el navegador: delega en la cuenta de comisiones de testnet. */
class InBrowserRelayer extends RelayerClient {
  constructor(private payer: TestnetFeePayer) {
    // La URL no se usa: sobreescribimos send/sendXdr y nunca hacemos fetch a ella.
    super("in-browser://testnet-fee-payer");
  }

  override async send(funcXdr: string, authXdrs: string[]): Promise<RelayerResponse> {
    const r = await this.payer.submit(funcXdr, authXdrs);
    return r.success ? { success: true, hash: r.hash, status: "confirmed" } : { success: false, error: r.error, hash: r.hash };
  }

  override async sendXdr(): Promise<RelayerResponse> {
    // Solo se usaría con un deployer propio; la demo usa el compartido (ruta func + auth).
    return { success: false, error: "sendXdr is not supported by the in-browser fee payer" };
  }
}

export type PasskeyKitOptions = {
  payer: TestnetFeePayer;
  /** Patrocinador de Mongli.mou (`/api/v1/sponsor`): si se pasa, él paga las comisiones y `payer` solo fondea. */
  sponsorUrl?: string;
  /** Por defecto: localStorage con datos públicos. En pruebas de node: MemoryStorage. */
  storage?: StorageAdapter;
  /** Solo para pruebas automatizadas fuera del navegador. */
  webAuthn?: SmartAccountConfig["webAuthn"];
  rpId?: string;
  allowedOrigins?: string[];
};

export function createPasskeyKit({ payer, sponsorUrl, storage, webAuthn, rpId, allowedOrigins }: PasskeyKitOptions): SmartAccountKit {
  const kit = new SmartAccountKit({
    rpcUrl: PASSKEY_TESTNET.rpcUrl,
    networkPassphrase: PASSKEY_TESTNET.networkPassphrase,
    accountWasmHash: PASSKEY_TESTNET.accountWasmHash,
    webauthnVerifierAddress: PASSKEY_TESTNET.webauthnVerifierAddress,
    indexerUrl: PASSKEY_TESTNET.indexerUrl,
    rpName: PASSKEY_APP_NAME,
    storage: storage ?? new LocalStorageAdapter(PASSKEY_STORAGE_KEY),
    ...(webAuthn ? { webAuthn } : {}),
    ...(rpId ? { rpId } : {}),
    ...(allowedOrigins ? { allowedOrigins } : {}),
    ...(sponsorUrl ? { relayerUrl: sponsorUrl } : {}),
  });
  // Con el patrocinador del servidor el kit usa su RelayerClient normal; sin él, el relayer del navegador.
  if (sponsorUrl) return kit;
  // El kit no expone una opción para un relayer propio, solo `relayerUrl`. Su campo `relayer`
  // es público en tiempo de ejecución y el kit lo lee en cada envío, así que lo fijamos aquí.
  // Versión fijada a 0.11.1 en package.json. Al subir de 0.11.0 se revisó que el kit siga leyendo
  // `this.relayer` en cada envío; si se actualiza el kit, revisar que siga así.
  Object.defineProperty(kit, "relayer", { value: new InBrowserRelayer(payer), writable: false, configurable: true });
  return kit;
}

export type { SmartAccountKit };
