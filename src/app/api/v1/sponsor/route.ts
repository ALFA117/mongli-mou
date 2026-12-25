import { after } from "next/server";
import { ApiError, clientIp, corsPreflight, handle, methodNotAllowed, readJsonObject, takeRateLimit } from "@/lib/server/http";
import { defaultSponsorDeps, describePolicy, defaultSponsorPolicy, parseSponsorBody, sponsorKeypair, sponsorSubmit } from "@/lib/server/sponsor";

/** Sin MONGLI_KEY_SECRET en producción no hay patrocinador: es configuración, esperar no lo arregla. */
const notConfigured = () =>
  new ApiError(503, "not_configured", "El patrocinador no está configurado en este servidor (falta MONGLI_KEY_SECRET).");

/**
 * Plazo máximo de la función (Vercel con Fluid compute: 300 s es el valor por omisión y el máximo del plan Hobby). Un
 * POST puede sumar preflight, simulación, la cola de envío, reintentos de secuencia y el sondeo (~110 s, más si hay que
 * crear la cuenta patrocinadora con Friendbot): así el límite queda explícito.
 */
export const maxDuration = 300;

/**
 * /api/v1/sponsor — patrocinador de comisiones en la testnet de Stellar (sin llave).
 *
 * POST { func, auth }: el mismo protocolo que el relayer de OpenZeppelin, así que smart-account-kit lo usa con
 *   `relayerUrl: "https://mongli-mou.vercel.app/api/v1/sponsor"`. Solo patrocina desplegar una wallet con passkey
 *   (WASM de cuenta aceptado, sin políticas) y `transfer` de XLM o USDC de testnet desde una cuenta G o desde una
 *   wallet con ese WASM; nada firmado por la cuenta patrocinadora. La simulación solo puede correr el código de la
 *   wallet y del verificador aceptados (403 sponsor_refused si toca otro contrato). 409 wallet_not_found si la
 *   wallet aún no existe, 503 sponsor_low si su saldo está bajo el piso, 503 rpc_busy si el RPC de Soroban no
 *   responde a tiempo o la secuencia está ocupada. Si el envío queda sin respuesta, 200 status "pending" con el hash.
 *   200 { success: true, hash, status: "confirmed" | "pending", ledger?, kind, wallet, token?, feeStroops, sponsor }.
 * GET: la dirección de la cuenta patrocinadora, qué patrocina y sus límites. Sin configurar, ambos responden 503
 *   not_configured (sin Retry-After).
 */
export const POST = handle(
  async (request) => {
    const ip = takeRateLimit(`sponsor:ip:${clientIp(request)}`, defaultSponsorPolicy().perIpPerHour, 3_600_000);
    if (!ip.allowed) {
      throw new ApiError(429, "sponsor_ip_limit", "Demasiadas transacciones patrocinadas desde esta conexión en la última hora.", {
        "Retry-After": String(Math.max(1, Math.ceil((ip.resetAt - Date.now()) / 1000))),
      });
    }
    const keypair = sponsorKeypair();
    if (!keypair) throw notConfigured();
    const req = parseSponsorBody(await readJsonObject(request));
    // La recarga del patrocinador (Friendbot + merge) sigue tras responder: `after` mantiene viva la función.
    const tx = await sponsorSubmit({ ...defaultSponsorDeps(keypair), background: (task) => after(task) }, req);
    return { success: true, network: "testnet", ...tx };
  },
  { cors: true, relayer: true },
);

export const GET = handle(
  async () => {
    const keypair = sponsorKeypair();
    if (!keypair) throw notConfigured();
    return {
      network: "testnet",
      available: true,
      sponsor: keypair.publicKey(),
      protocol: "POST { func, auth } (base64 XDR), compatible with smart-account-kit relayerUrl",
      ...describePolicy(defaultSponsorPolicy()),
    };
  },
  { cors: true, cacheSeconds: 300 },
);

// El kit manda X-Client-Name y X-Client-Version: el preflight los deja pasar.
export const OPTIONS = corsPreflight("GET, POST", ["X-Client-Name", "X-Client-Version"]);

const notAllowed = methodNotAllowed("GET, POST", { cors: true });
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
