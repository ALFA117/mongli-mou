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
import { estadoDelEnvio, type EstadoEnvio } from "./envio";
import type { TestnetFeePayer } from "./fee-payer";

/* Qué pasó con el último envío de cada kit: decide si es seguro ofrecer «Reintentar» (ver envio.ts). */
const envios = new WeakMap<SmartAccountKit, { estado: EstadoEnvio }>();
/** Antes de cada operación: todavía no se ha enviado nada. */
export function reiniciarEnvio(kit: SmartAccountKit): void {
  envios.set(kit, { estado: "no" });
}
/** true si la última operación pudo haber llegado a la red aunque el kit haya fallado. */
export const pudoSalir = (kit: SmartAccountKit): boolean => (envios.get(kit)?.estado ?? "no") !== "no";

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);
const texto = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);

/** Cliente de /api/v1/sponsor que además anota si la transacción pudo salir (el del kit pierde el estado HTTP). */
class SponsorRelayer extends RelayerClient {
  constructor(
    private direccion: string,
    private anota: (e: EstadoEnvio) => void,
  ) {
    super(direccion);
  }

  override async send(funcXdr: string, authXdrs: string[]): Promise<RelayerResponse> {
    this.anota("quiza"); // si la página se queda sin respuesta, esto es lo que sabemos
    let res: Response;
    try {
      res = await fetch(this.direccion, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Client-Name": "mongli-web", "X-Client-Version": "1" },
        body: JSON.stringify({ func: funcXdr, auth: authXdrs }),
        signal: AbortSignal.timeout(150_000),
      });
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : "Relayer request failed" };
    }
    const body = objeto(await res.json().catch(() => null));
    const error = objeto(body?.error);
    const hash = texto(body?.hash);
    const codigo = texto(error?.code);
    const exito = res.ok && body?.success === true;
    this.anota(estadoDelEnvio(res.status, exito, codigo, hash));
    if (exito) return { success: true, hash, status: texto(body?.status) };
    const mensaje = texto(body?.message) ?? texto(error?.message) ?? `Relayer request failed with status ${res.status}`;
    return { success: false, error: mensaje, errorCode: codigo, details: body ?? undefined, hash };
  }
}

/** "Relayer" que corre en el navegador: delega en la cuenta de comisiones de testnet. */
class InBrowserRelayer extends RelayerClient {
  constructor(
    private payer: TestnetFeePayer,
    private anota: (e: EstadoEnvio) => void,
  ) {
    // La URL no se usa: sobreescribimos send/sendXdr y nunca hacemos fetch a ella.
    super("in-browser://testnet-fee-payer");
  }

  override async send(funcXdr: string, authXdrs: string[]): Promise<RelayerResponse> {
    this.anota("quiza");
    const r = await this.payer.submit(funcXdr, authXdrs);
    // Sin hash, la cuenta del navegador falló al simular o la red no la aceptó: no salió.
    this.anota(r.success ? "si" : r.hash ? "quiza" : "no");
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
  const anota = (estado: EstadoEnvio) => void envios.set(kit, { estado });
  const relayer = sponsorUrl ? new SponsorRelayer(sponsorUrl, anota) : new InBrowserRelayer(payer, anota);
  // El kit no expone una opción para un relayer propio, solo `relayerUrl`. Su campo `relayer`
  // es público en tiempo de ejecución y el kit lo lee en cada envío, así que lo fijamos aquí.
  // Versión fijada a 0.11.1 en package.json. Al subir de 0.11.0 se revisó que el kit siga leyendo
  // `this.relayer` en cada envío; si se actualiza el kit, revisar que siga así.
  Object.defineProperty(kit, "relayer", { value: relayer, writable: false, configurable: true });
  return kit;
}

export type { SmartAccountKit };
