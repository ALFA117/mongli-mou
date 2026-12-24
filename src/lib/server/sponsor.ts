/**
 * Patrocinador de comisiones (fee sponsor) del lado del servidor, en la testnet de Stellar.
 *
 * Habla el mismo protocolo que el relayer de OpenZeppelin que usa smart-account-kit: recibe
 * `{ func, auth }` (la función de host y las autorizaciones ya firmadas, en XDR base64), arma una
 * transacción con UNA operación invokeHostFunction, pone la comisión con su propia cuenta de
 * testnet y la envía. Por eso el kit lo usa tal cual con `relayerUrl: …/api/v1/sponsor`.
 *
 * Qué paga y qué no (política):
 * - Solo dos cosas: desplegar una wallet con el WASM de cuenta inteligente aceptado, o llamar a
 *   `transfer` de un token de la lista (XLM nativo o USDC de testnet).
 * - Todas las autorizaciones son de tipo "address" y ninguna es de la cuenta patrocinadora: su
 *   firma como fuente de la transacción no autoriza nada por sí misma.
 * - Tras simular, `func` y `auth` deben ser byte por byte los que llegaron.
 * - Comisión máxima por transacción, límite por wallet al día, por IP a la hora y un tope diario global.
 *
 * Límites en memoria del proceso (como el resto de la beta): con varias instancias cada una cuenta
 * lo suyo. La cuenta patrocinadora sale de MONGLI_KEY_SECRET (derivación HMAC con propósito propio)
 * y se fondea con Friendbot si no existe: no hace falta otra variable ni otra llave.
 *
 * Solo para el servidor.
 */

import {
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  hash,
  rpc,
  xdr,
  type Account,
  type Transaction,
} from "@stellar/stellar-sdk";
import { PASSKEY_TESTNET, STROOPS_PER_XLM } from "@/lib/passkey/config";
import { relayRefusal } from "@/lib/passkey/fee-payer";
import { deriveKey, getServerSecret } from "./apikeys";
import { ApiError, releaseRateLimit, takeRateLimit } from "./http";
import { TESTNET_USDC_ISSUER } from "./settlement";

/* ------------------------------------------------------------------ */
/* Política                                                            */
/* ------------------------------------------------------------------ */

export type SponsorPolicy = {
  /** Contratos de token (C…) cuyo `transfer` se patrocina, con su nombre. */
  tokens: Record<string, string>;
  /** Hashes (hex) del WASM de cuenta inteligente que se puede desplegar. */
  accountWasmHashes: string[];
  /** Comisión total máxima por transacción, en stroops. */
  maxFeeStroops: bigint;
  perWalletPerDay: number;
  perIpPerHour: number;
  globalPerDay: number;
};

const DAY_MS = 86_400_000;

export function defaultSponsorPolicy(): SponsorPolicy {
  const native = Asset.native().contractId(Networks.TESTNET);
  const usdc = new Asset("USDC", TESTNET_USDC_ISSUER).contractId(Networks.TESTNET);
  return {
    tokens: { [native]: "XLM", [usdc]: "USDC" },
    accountWasmHashes: [PASSKEY_TESTNET.accountWasmHash],
    maxFeeStroops: BigInt(5) * STROOPS_PER_XLM,
    perWalletPerDay: 20,
    perIpPerHour: 30,
    globalPerDay: 1000,
  };
}

/** Lo que se publica en GET /api/v1/sponsor (sin nada secreto). */
export function describePolicy(policy: SponsorPolicy) {
  return {
    sponsors: [
      { kind: "deploy", description: "Deploy a passkey smart account with an accepted WASM hash.", accountWasmHashes: policy.accountWasmHashes },
      {
        kind: "transfer",
        description: "Call transfer on an allowlisted token contract.",
        tokens: Object.entries(policy.tokens).map(([contract, symbol]) => ({ symbol, contract })),
      },
    ],
    limits: {
      maxFeeXlm: Number(policy.maxFeeStroops) / Number(STROOPS_PER_XLM),
      perWalletPerDay: policy.perWalletPerDay,
      perIpPerHour: policy.perIpPerHour,
      globalPerDay: policy.globalPerDay,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Cuerpo                                                              */
/* ------------------------------------------------------------------ */

export type SponsorRequest = { func: string; auth: string[] };

const MAX_XDR_CHARS = 64 * 1024;
const MAX_AUTH_ENTRIES = 8;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Valida `{ func, auth }` (400 invalid_sponsor_request si no tiene la forma). */
export function parseSponsorBody(body: Record<string, unknown>): SponsorRequest {
  const bad = (msg: string) => new ApiError(400, "invalid_sponsor_request", msg);
  const { func, auth } = body;
  if (typeof func !== "string" || !func || func.length > MAX_XDR_CHARS || !BASE64.test(func)) {
    throw bad("Falta `func`: la función de host en XDR base64.");
  }
  if (!Array.isArray(auth) || auth.length === 0 || auth.length > MAX_AUTH_ENTRIES) {
    throw bad(`\`auth\` debe ser una lista de 1 a ${MAX_AUTH_ENTRIES} autorizaciones firmadas, en XDR base64.`);
  }
  for (const a of auth) {
    if (typeof a !== "string" || !a || a.length > MAX_XDR_CHARS || !BASE64.test(a)) {
      throw bad("Cada elemento de `auth` debe ser una autorización firmada en XDR base64.");
    }
  }
  return { func, auth: auth as string[] };
}

/** Decodifica el XDR (400 invalid_xdr si no se puede). */
export function decodeSponsorRequest(req: SponsorRequest): { func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[] } {
  try {
    return {
      func: xdr.HostFunction.fromXDR(req.func, "base64"),
      auth: req.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")),
    };
  } catch {
    throw new ApiError(400, "invalid_xdr", "`func` o `auth` no son XDR válido de Soroban.");
  }
}

/* ------------------------------------------------------------------ */
/* Clasificación                                                       */
/* ------------------------------------------------------------------ */

export type SponsoredCall =
  | { kind: "deploy"; wallet: string }
  | { kind: "transfer"; wallet: string; token: string; symbol: string };

const refused = (msg: string) => new ApiError(403, "sponsor_refused", msg);

/**
 * Qué se está pidiendo patrocinar y para qué wallet (403 sponsor_refused si la política no lo cubre).
 * `wallet` es la llave del límite diario: la wallet que se despliega o la que transfiere.
 */
export function classifySponsoredCall(
  func: xdr.HostFunction,
  auth: xdr.SorobanAuthorizationEntry[],
  sponsor: string,
  policy: SponsorPolicy,
  networkPassphrase: string = PASSKEY_TESTNET.networkPassphrase,
): SponsoredCall {
  const base = relayRefusal(func, auth, sponsor);
  if (base) throw refused(`No se patrocina: ${base}.`);

  const kind = func.type;
  if (kind === "hostFunctionTypeCreateContractV2") {
    const create = func.createContractV2;
    const exec = create.executable;
    if (exec.type !== "contractExecutableWasm") throw refused("Solo se patrocina desplegar contratos WASM.");
    const wasmHash = Buffer.from(exec.wasmHash.toBytes()).toString("hex");
    if (!policy.accountWasmHashes.includes(wasmHash)) {
      throw refused("Ese WASM no es la cuenta inteligente aceptada: solo se patrocina desplegar wallets con passkey.");
    }
    const preimage = create.contractIdPreimage;
    if (preimage.type !== "contractIdPreimageFromAddress") throw refused("El despliegue debe derivar su dirección de una cuenta.");
    const contractId = hash(
      xdr.HashIdPreimage.envelopeTypeContractId(
        new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(networkPassphrase)), contractIdPreimage: preimage }),
      ).toXDR(),
    );
    return { kind: "deploy", wallet: StrKey.encodeContract(contractId) };
  }

  if (kind === "hostFunctionTypeInvokeContract") {
    const call = func.invokeContract;
    const contract = Address.fromScAddress(call.contractAddress).toString();
    const symbol = policy.tokens[contract];
    if (!symbol) throw refused("Ese contrato no está en la lista: solo se patrocina transfer de XLM o USDC de testnet.");
    const fn = String(call.functionName);
    if (fn !== "transfer") throw refused(`Solo se patrocina transfer, no ${fn}.`);
    const args = call.args;
    if (args.length !== 3 || args[0].type !== "scvAddress" || args[1].type !== "scvAddress") {
      throw refused("transfer debe recibir (from, to, amount).");
    }
    const from = Address.fromScVal(args[0]).toString();
    const to = Address.fromScVal(args[1]).toString();
    // El límite es por wallet: la wallet con passkey (C…) es la que transfiere, o la que recibe un fondeo.
    const wallet = StrKey.isValidContract(from) || !StrKey.isValidContract(to) ? from : to;
    return { kind: "transfer", wallet, token: contract, symbol };
  }

  throw refused(`No se patrocina ${kind}.`);
}

/* ------------------------------------------------------------------ */
/* Cuenta patrocinadora                                                */
/* ------------------------------------------------------------------ */

/** Llave de la cuenta patrocinadora (testnet), derivada de MONGLI_KEY_SECRET. Null si no hay secreto. */
export function sponsorKeypair(env: NodeJS.ProcessEnv = process.env): Keypair | null {
  const secret = getServerSecret(env);
  if (!secret) return null;
  return Keypair.fromRawEd25519Seed(deriveKey(secret.value, "sponsor:testnet:v1"));
}

/* ------------------------------------------------------------------ */
/* Envío                                                               */
/* ------------------------------------------------------------------ */

export type SponsorRpc = {
  getAccount(address: string): Promise<Account>;
  prepareTransaction(tx: Transaction): Promise<Transaction | unknown>;
  sendTransaction(tx: Transaction): Promise<rpc.Api.SendTransactionResponse>;
  pollTransaction(hash: string, opts?: { attempts?: number }): Promise<rpc.Api.GetTransactionResponse>;
};

export type SponsorDeps = {
  rpc: SponsorRpc;
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  keypair: Keypair;
  policy: SponsorPolicy;
  /** Intentos de sondeo antes de responder "pending" (el kit sigue sondeando por su cuenta). */
  pollAttempts?: number;
};

export function defaultSponsorDeps(keypair: Keypair): SponsorDeps {
  return {
    rpc: new rpc.Server(PASSKEY_TESTNET.rpcUrl) as unknown as SponsorRpc,
    fetch,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    keypair,
    policy: defaultSponsorPolicy(),
  };
}

export type SponsoredTransaction = {
  hash: string;
  status: "confirmed" | "pending";
  ledger?: number;
  kind: SponsoredCall["kind"];
  wallet: string;
  token?: string;
  feeStroops: string;
  sponsor: string;
};

/* Una sola cuenta paga todo: armar y enviar en serie evita choques de secuencia (txBadSeq) dentro del proceso. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function loadSponsorAccount(deps: SponsorDeps): Promise<Account> {
  const pub = deps.keypair.publicKey();
  try {
    return await deps.rpc.getAccount(pub);
  } catch (err) {
    if (!/not found/i.test(errText(err))) {
      throw new ApiError(503, "sponsor_unavailable", "No pudimos leer la cuenta patrocinadora en la testnet. Intenta de nuevo en un minuto.");
    }
  }
  // Primera vez (o la testnet se reinició): la creamos con Friendbot.
  const res = await deps.fetch(`${PASSKEY_TESTNET.friendbotUrl}/?addr=${encodeURIComponent(pub)}`).catch(() => null);
  if (!res || (!res.ok && res.status !== 400)) {
    throw new ApiError(503, "sponsor_unavailable", "Friendbot no pudo fondear la cuenta patrocinadora. Intenta de nuevo en un minuto.");
  }
  for (let i = 0; i < 6; i++) {
    try {
      return await deps.rpc.getAccount(pub);
    } catch {
      await deps.sleep(1500);
    }
  }
  throw new ApiError(503, "sponsor_unavailable", "La cuenta patrocinadora aún no aparece en la testnet. Intenta de nuevo en unos segundos.");
}

/**
 * Patrocina `{ func, auth }`: valida, aplica la política y los límites, simula, revisa que nada cambió,
 * firma solo como fuente (paga la comisión), envía y espera un poco la confirmación.
 */
export async function sponsorSubmit(deps: SponsorDeps, req: SponsorRequest): Promise<SponsoredTransaction> {
  const { func, auth } = decodeSponsorRequest(req);
  const sponsor = deps.keypair.publicKey();
  const call = classifySponsoredCall(func, auth, sponsor, deps.policy);

  const global = takeRateLimit("sponsor:global", deps.policy.globalPerDay, DAY_MS);
  if (!global.allowed) {
    throw new ApiError(429, "sponsor_daily_limit", "El patrocinador llegó a su tope diario de la beta. Intenta mañana.", {
      "Retry-After": String(Math.max(1, Math.ceil((global.resetAt - Date.now()) / 1000))),
    });
  }
  const perWallet = takeRateLimit(`sponsor:wallet:${call.wallet}`, deps.policy.perWalletPerDay, DAY_MS);
  if (!perWallet.allowed) {
    releaseRateLimit("sponsor:global", global.resetAt);
    throw new ApiError(
      429,
      "sponsor_wallet_limit",
      `Esta wallet ya usó sus ${deps.policy.perWalletPerDay} transacciones patrocinadas de hoy.`,
      { "Retry-After": String(Math.max(1, Math.ceil((perWallet.resetAt - Date.now()) / 1000))) },
    );
  }
  // Si se rechaza antes de enviar, el cupo se devuelve: reintentar no debe agotar el límite sin que salga nada.
  const giveBack = () => {
    releaseRateLimit(`sponsor:wallet:${call.wallet}`, perWallet.resetAt);
    releaseRateLimit("sponsor:global", global.resetAt);
  };

  let sent: { hash: string; feeStroops: string };
  try {
    sent = await exclusive(() => buildAndSend(deps, req, func, auth));
  } catch (err) {
    giveBack();
    throw err;
  }

  const final = await deps.rpc.pollTransaction(sent.hash, { attempts: deps.pollAttempts ?? 8 }).catch(() => null);
  const base = { hash: sent.hash, kind: call.kind, wallet: call.wallet, feeStroops: sent.feeStroops, sponsor };
  const extra = call.kind === "transfer" ? { token: call.symbol } : {};
  if (final?.status === "SUCCESS") return { ...base, ...extra, status: "confirmed", ledger: final.ledger };
  if (final?.status === "FAILED") {
    throw new ApiError(422, "sponsored_tx_failed", `La transacción ${sent.hash} se incluyó en un ledger pero falló.`);
  }
  return { ...base, ...extra, status: "pending" };
}

async function buildAndSend(
  deps: SponsorDeps,
  req: SponsorRequest,
  func: xdr.HostFunction,
  auth: xdr.SorobanAuthorizationEntry[],
  retried = false,
): Promise<{ hash: string; feeStroops: string }> {
  const source = await loadSponsorAccount(deps);
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSKEY_TESTNET.networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth }))
    .setTimeout(60)
    .build();

  let prepared: Transaction;
  try {
    // Se simula con las firmas incluidas: si la passkey o el contrato fallan, falla aquí y no se gasta nada.
    prepared = (await deps.rpc.prepareTransaction(tx)) as Transaction;
  } catch (err) {
    throw new ApiError(422, "simulation_failed", `La simulación falló: ${errText(err).slice(0, 300)}`);
  }

  const changed = preparedChange(prepared, req);
  if (changed) throw refused(`No se patrocina: ${changed}.`);
  const fee = BigInt(prepared.fee);
  if (fee > deps.policy.maxFeeStroops) {
    throw new ApiError(422, "fee_too_high", `La comisión (${fee} stroops) pasa el tope de ${deps.policy.maxFeeStroops} stroops por transacción.`);
  }
  prepared.sign(deps.keypair);

  const res = await deps.rpc.sendTransaction(prepared);
  if (res.status === "ERROR") {
    // stellar-sdk 17: cada unión XDR expone el nombre de su variante en `type` (p. ej. "txBadSeq").
    const code = res.errorResult?.result.type ?? "";
    if (code === "txBadSeq" && !retried) return buildAndSend(deps, req, func, auth, true);
    throw new ApiError(502, "sponsored_tx_rejected", `La red rechazó la transacción${code ? ` (${code})` : ""}.`);
  }
  if (res.status === "TRY_AGAIN_LATER") {
    throw new ApiError(503, "rpc_busy", "El RPC de Soroban está ocupado. Intenta de nuevo en unos segundos.", { "Retry-After": "5" });
  }
  return { hash: res.hash, feeStroops: fee.toString() };
}

/** Por qué la transacción preparada ya no es la que llegó (null si es la misma). Exportada para las pruebas. */
export function preparedChange(prepared: Transaction, req: SponsorRequest): string | null {
  const ops = prepared.operations;
  if (ops.length !== 1 || ops[0].type !== "invokeHostFunction") return "the prepared transaction changed its operation";
  const got = ops[0] as Operation.InvokeHostFunction;
  if (got.source) return "the prepared operation has its own source";
  if (got.func.toXDR("base64") !== req.func) return "the host function changed after simulation";
  const gotAuth = (got.auth ?? []).map((a) => a.toXDR("base64"));
  if (gotAuth.length !== req.auth.length || gotAuth.some((a, i) => a !== req.auth[i])) {
    return "the signed authorization changed after simulation";
  }
  return null;
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}
