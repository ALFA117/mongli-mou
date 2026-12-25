/**
 * Punta a punta en la testnet de Stellar: wallet con passkey + comisiones patrocinadas, usando
 * `@mongli-mou/sdk/passkey` (packages/mongli-js/src/passkey.ts) y el patrocinador de Mongli.mou.
 *
 * La passkey es un AUTENTICADOR WEBAUTHN DE SOFTWARE: una llave P-256 en memoria que responde
 * startRegistration/startAuthentication como lo haría el navegador (authenticatorData con UP y UV,
 * clientDataJSON con el reto, firma ECDSA P-256 / SHA-256 en DER). La firma la verifica en cadena el
 * contrato verificador WebAuthn de testnet, igual que con Face ID o una huella; lo único distinto es
 * dónde vive la llave privada (aquí en memoria, no en el chip del dispositivo). Sirve para pruebas
 * automatizadas; no reemplaza probarlo con una passkey real en el navegador.
 *
 *   pnpm exec tsx scripts/passkey-sponsor-e2e.mts [pagos]                     (servidor local, http://localhost:3017)
 *   MONGLI_BASE_URL=https://mongli-mou.vercel.app pnpm exec tsx scripts/passkey-sponsor-e2e.mts [pagos]
 *
 * Por omisión usa el servidor local; producción solo con MONGLI_BASE_URL explícita (crea wallets que paga el
 * patrocinador). SPONSOR_BASE (con /api/v1) se sigue aceptando si apunta a un host local. Solo testnet; no imprime llaves.
 */

import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { StrKey, rpc } from "@stellar/stellar-sdk";
import { MemoryStorage } from "smart-account-kit";
import {
  MONGLI_PASSKEY_TESTNET,
  createMongliPasskeyKit,
  createPasskeyWallet,
  fundTestnetWallet,
  payXlm,
} from "../packages/mongli-js/src/passkey.js";
import { resolveBaseUrl } from "./base-url.mjs";

const RP_ID = "localhost";
const ORIGIN = "http://localhost:3017";
const b64url = (b: Uint8Array | Buffer | string) => Buffer.from(b).toString("base64url");
const sha256 = (b: Uint8Array | Buffer | string) => createHash("sha256").update(b).digest();

/** Autenticador de plataforma de software: una passkey P-256. */
function softwareAuthenticator() {
  const creds = new Map<string, KeyObject>();
  let counter = 0;
  const authData = () => {
    const flags = Buffer.from([0x05]); // UP (presencia) + UV (verificación del usuario)
    const count = Buffer.alloc(4);
    count.writeUInt32BE(++counter);
    return Buffer.concat([sha256(RP_ID), flags, count]);
  };
  return {
    signatures: 0,
    async startRegistration({ optionsJSON }: { optionsJSON: { challenge: string } }) {
      const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const id = b64url(randomBytes(16));
      creds.set(id, privateKey);
      const clientDataJSON = JSON.stringify({ type: "webauthn.create", challenge: optionsJSON.challenge, origin: ORIGIN, crossOrigin: false });
      return {
        id,
        rawId: id,
        type: "public-key" as const,
        authenticatorAttachment: "platform" as const,
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64url(clientDataJSON),
          attestationObject: "",
          publicKey: b64url(publicKey.export({ type: "spki", format: "der" })),
          publicKeyAlgorithm: -7,
          transports: ["internal"],
        },
      };
    },
    async startAuthentication({ optionsJSON }: { optionsJSON: { challenge: string; allowCredentials?: { id: string }[] } }) {
      const id = optionsJSON.allowCredentials?.[0]?.id ?? [...creds.keys()][0];
      const key = creds.get(id);
      if (!key) throw new Error("NotAllowedError: no hay passkey para esa credencial");
      const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: optionsJSON.challenge, origin: ORIGIN, crossOrigin: false }));
      const ad = authData();
      const signature = sign("sha256", Buffer.concat([ad, sha256(clientDataJSON)]), { key, dsaEncoding: "der" });
      this.signatures++;
      return {
        id,
        rawId: id,
        type: "public-key" as const,
        clientExtensionResults: {},
        response: { authenticatorData: b64url(ad), clientDataJSON: b64url(clientDataJSON), signature: b64url(signature) },
      };
    },
  };
}

// Antes de cualquier petición: un servidor remoto pedido sin MONGLI_BASE_URL (p. ej. SPONSOR_BASE de producción)
// sale con código 2, igual que casos-de-uso.mjs.
let target: ReturnType<typeof resolveBaseUrl>;
try {
  target = resolveBaseUrl(process.env, ["SPONSOR_BASE"]);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
}

async function main() {
  const pagos = Math.max(1, Math.min(5, Number(process.argv[2] ?? 3)));
  // SPONSOR_BASE ya trae /api/v1; MONGLI_BASE_URL (sin un /api/v1 final) y el local por omisión son la raíz del sitio.
  const baseUrl = target.from === "SPONSOR_BASE" ? target.base : `${target.base}/api/v1`;
  if (target.strippedApi) console.log("MONGLI_BASE_URL es la raíz del sitio: se quitó el /api/v1 final.");
  console.log(target.local ? `Servidor: ${baseUrl}` : `Servidor REMOTO: ${baseUrl} (el patrocinador paga las wallets de esta prueba)`);
  const server = new rpc.Server(MONGLI_PASSKEY_TESTNET.rpcUrl);
  const tx = (h?: string) => `${MONGLI_PASSKEY_TESTNET.explorerUrl}/tx/${h}`;
  const feePayer = async (h?: string) => {
    if (!h) return "?";
    const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${h}`).then((x) => x.json()).catch(() => null);
    return r?.fee_account ? `${r.fee_account.slice(0, 6)}…${r.fee_account.slice(-4)}` : "?";
  };
  const sponsor = await fetch(`${baseUrl}/sponsor`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (!sponsor?.available) throw new Error(`No hay patrocinador disponible en ${baseUrl}/sponsor (¿servidor sin la ruta o sin MONGLI_KEY_SECRET?).`);
  console.log(`Patrocinador: ${baseUrl}/sponsor · cuenta ${sponsor.sponsor}`);

  const authn = softwareAuthenticator();
  const kit = createMongliPasskeyKit({
    appName: "Mongli.mou e2e (testnet)",
    baseUrl,
    storage: new MemoryStorage(),
    rpId: RP_ID,
    webAuthn: authn as never,
  });

  const wallet = await createPasskeyWallet(kit, "e2e@mongli.test");
  console.log(`1. Wallet desplegada: ${wallet.contractId} · paga ${await feePayer(wallet.hash)} · ${tx(wallet.hash)}`);

  const fund = await fundTestnetWallet(kit);
  console.log(`2. Fondeada con ${fund.amount ?? "?"} XLM de prueba · paga ${await feePayer(fund.hash)} · ${tx(fund.hash)}`);

  const to = StrKey.encodeContract(randomBytes(32));
  for (let i = 1; i <= pagos; i++) {
    const { hash } = await payXlm(kit, to, "1");
    const ok = (await server.getTransaction(hash)).status;
    console.log(`${2 + i}. Pago de 1 XLM firmado con passkey (${ok}) · paga ${await feePayer(hash)} · ${tx(hash)}`);
  }
  console.log(`Firmas WebAuthn hechas por la passkey: ${authn.signatures}`);
}

main().catch((err) => {
  console.error("Falló:", err instanceof Error ? err.message : err);
  process.exit(1);
});
