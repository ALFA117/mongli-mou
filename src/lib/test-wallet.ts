/**
 * Wallet de prueba hecha en el navegador para la rampa: Friendbot la fondea y, para recibir USDC de Etherfuse, le agrega
 * la trustline y la registra en su sandbox (POST /api/v1/ramp/wallets).
 *
 * La llave secreta vive solo en la memoria de la página: a Horizon viaja la transacción ya firmada, y a nuestro servidor
 * la dirección pública y una firma. Cada paso hecho se recuerda, así que reintentar sigue donde falló en lugar de dejar
 * wallets a medias.
 */

import { walletProofText } from "./ramp-wallet";

const HORIZON = "https://horizon-testnet.stellar.org";
const FRIENDBOT = "https://friendbot.stellar.org";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const TIMEOUT_MS = 30_000;

export type TestWallet = { publicKey: string; secret: string; funded: boolean; registered: boolean };
export type TestWalletStep = "fund" | "trustline" | "register";

/** `response` trae la respuesta de nuestra API si el registro fue lo que falló. */
export class TestWalletError extends Error {
  constructor(
    readonly step: TestWalletStep,
    readonly response?: Response,
  ) {
    super(`test wallet: ${step}`);
  }
}

export async function newTestWallet(): Promise<TestWallet> {
  const { Keypair } = await import("@stellar/stellar-sdk");
  const kp = Keypair.random();
  return { publicKey: kp.publicKey(), secret: kp.secret(), funded: false, registered: false };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fundTestWallet(w: TestWallet): Promise<void> {
  if (w.funded) return;
  try {
    const r = await fetch(`${FRIENDBOT}?addr=${w.publicKey}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    // Si un intento anterior sí la fondeó pero su respuesta se perdió, Friendbot contesta 400: la cuenta ya existe.
    if (!r.ok && !(await fetch(`${HORIZON}/accounts/${w.publicKey}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })).ok) throw new Error(`friendbot ${r.status}`);
  } catch {
    throw new TestWalletError("fund");
  }
  w.funded = true;
}

async function addUsdcTrustline(w: TestWallet): Promise<void> {
  const { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const server = new Horizon.Server(HORIZON);
  const usdc = new Asset("USDC", USDC_ISSUER);
  // Dos vueltas: Horizon puede tardar en ver la cuenta recién creada, y un envío sin respuesta pudo haber entrado.
  for (let attempt = 1; ; attempt++) {
    try {
      const account = await server.loadAccount(w.publicKey);
      if (account.balances.some((b) => "asset_issuer" in b && b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER)) return;
      const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
        .addOperation(Operation.changeTrust({ asset: usdc }))
        .setTimeout(30)
        .build();
      tx.sign(Keypair.fromSecret(w.secret));
      await server.submitTransaction(tx);
      return;
    } catch {
      if (attempt >= 3) throw new TestWalletError("trustline");
      await wait(2_000);
    }
  }
}

/** Deja la wallet lista para recibir USDC de Etherfuse. `onStep` avisa en qué paso va. */
export async function prepareForEtherfuse(w: TestWallet, onStep: (step: TestWalletStep) => void): Promise<void> {
  if (w.registered) return;
  onStep("fund");
  await fundTestWallet(w);
  onStep("trustline");
  await addUsdcTrustline(w);
  onStep("register");
  const { Keypair } = await import("@stellar/stellar-sdk");
  const signature = btoa(String.fromCharCode(...Keypair.fromSecret(w.secret).signMessage(walletProofText(w.publicKey))));
  let r: Response;
  try {
    r = await fetch("/api/v1/ramp/wallets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: w.publicKey, signature }),
    });
  } catch {
    throw new TestWalletError("register");
  }
  if (!r.ok) throw new TestWalletError("register", r);
  w.registered = true;
}
