/**
 * Patrocinador de comisiones (fee sponsor) del lado del servidor, en la testnet de Stellar.
 *
 * Habla el mismo protocolo que el relayer de OpenZeppelin que usa smart-account-kit: recibe
 * `{ func, auth }` (la función de host y las autorizaciones ya firmadas, en XDR base64), arma una
 * transacción con UNA operación invokeHostFunction, pone la comisión con su propia cuenta de
 * testnet y la envía. Por eso el kit lo usa tal cual con `relayerUrl: …/api/v1/sponsor`.
 *
 * Qué paga y qué no (política):
 * - Solo dos cosas: desplegar una wallet con el WASM de cuenta inteligente aceptado (sin políticas y con
 *   firmantes passkey del verificador WebAuthn aceptado), o llamar a `transfer` de un token de la lista
 *   (XLM nativo o USDC de testnet).
 * - Todas las autorizaciones son de tipo "address" y ninguna es de la cuenta patrocinadora: su
 *   firma como fuente de la transacción no autoriza nada por sí misma.
 * - Todo contrato que autoriza (su __check_auth corre dentro de la tx que pagamos) debe ser una instancia
 *   del WASM de cuenta aceptado: si no, el patrocinador pagaría código arbitrario. Las cuentas G se
 *   permiten: su autorización es una firma ed25519, sin código. Si la instancia aún no existe, 409.
 * - Tras simular, `func` y `auth` deben ser byte por byte los que llegaron, y el footprint solo puede tocar el
 *   código de la wallet y del verificador aceptados, los datos de la wallet, del verificador y de los tokens de la
 *   lista, y entradas clásicas (cuentas, trustlines, nonces de cuentas G). Así una wallet con el WASM aceptado
 *   pero con políticas, verificadores o delegados ajenos (agregados después) no hace pagar su código.
 *   También hay topes a los recursos simulados (instrucciones, bytes escritos, entradas del footprint).
 * - Comisión máxima por transacción, límite por wallet al día, por IP a la hora y un tope diario global.
 *
 * Límites en memoria del proceso (como el resto de la beta): con varias instancias cada una cuenta
 * lo suyo. La cuenta patrocinadora sale de MONGLI_KEY_SECRET (derivación HMAC con propósito propio),
 * se fondea con Friendbot si no existe y se recarga (cuenta temporal de Friendbot + merge) cuando su
 * saldo baja del umbral: no hace falta otra variable ni otra llave.
 *
 * Solo para el servidor.
 */

import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Memo,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  hash,
  rpc,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { PASSKEY_TESTNET, STROOPS_PER_XLM } from "@/lib/passkey/config";
import { relayRefusal } from "@/lib/passkey/fee-payer";
import { deriveKey, getServerSecret } from "./apikeys";
import { ApiError, peekRateLimit, releaseRateLimit, takeRateLimit } from "./http";
import { TESTNET_USDC_ISSUER } from "./settlement";

/* ------------------------------------------------------------------ */
/* Política                                                            */
/* ------------------------------------------------------------------ */

export type SponsorPolicy = {
  /** Contratos de token (C…) cuyo `transfer` se patrocina, con su nombre. */
  tokens: Record<string, string>;
  /** Hashes (hex) del WASM de cuenta inteligente que se puede desplegar y que puede autorizar. */
  accountWasmHashes: string[];
  /** Verificadores (C…) aceptados para los firmantes `External` del constructor de la wallet. */
  verifiers: string[];
  /** Hashes (hex) del WASM de esos verificadores: el único otro código que puede aparecer en el footprint. */
  verifierWasmHashes: string[];
  /** Topes a los recursos de la simulación (las tx reales usan ≤ 5.5 M instrucciones, ≤ 1 KB escrito, ≤ 10 entradas). */
  maxInstructions: number;
  maxWriteBytes: number;
  maxFootprintEntries: number;
  /** Comisión total máxima por transacción, en stroops. */
  maxFeeStroops: bigint;
  /** Debajo de este saldo se recarga la cuenta patrocinadora (en segundo plano). */
  refillBelowStroops: bigint;
  /** Piso: si el saldo menos la comisión máxima queda debajo, 503 sponsor_low sin enviar nada. */
  floorStroops: bigint;
  perWalletPerDay: number;
  perIpPerHour: number;
  globalPerDay: number;
};

const DAY_MS = 86_400_000;
/** WASM del verificador WebAuthn de testnet (instancia CC7EKIHQ…), leído del RPC de testnet. */
const WEBAUTHN_VERIFIER_WASM = "e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76";

export function defaultSponsorPolicy(): SponsorPolicy {
  const native = Asset.native().contractId(Networks.TESTNET);
  const usdc = new Asset("USDC", TESTNET_USDC_ISSUER).contractId(Networks.TESTNET);
  return {
    tokens: { [native]: "XLM", [usdc]: "USDC" },
    accountWasmHashes: [PASSKEY_TESTNET.accountWasmHash],
    verifiers: [PASSKEY_TESTNET.webauthnVerifierAddress],
    verifierWasmHashes: [WEBAUTHN_VERIFIER_WASM],
    maxInstructions: 25_000_000,
    maxWriteBytes: 16 * 1024,
    maxFootprintEntries: 40,
    // Las tx reales cuestan ≤ 0.03 XLM: 1 XLM deja holgura sin regalar presupuesto.
    maxFeeStroops: BigInt(1) * STROOPS_PER_XLM,
    refillBelowStroops: BigInt(1_000) * STROOPS_PER_XLM,
    floorStroops: BigInt(20) * STROOPS_PER_XLM,
    perWalletPerDay: 20,
    perIpPerHour: 30,
    globalPerDay: 1000,
  };
}

/** Lo que se publica en GET /api/v1/sponsor (sin nada secreto). */
export function describePolicy(policy: SponsorPolicy) {
  return {
    sponsors: [
      {
        kind: "deploy",
        description: "Deploy a passkey smart account with an accepted WASM hash, WebAuthn signers of an accepted verifier and no policies.",
        accountWasmHashes: policy.accountWasmHashes,
        verifiers: policy.verifiers,
      },
      {
        kind: "transfer",
        description:
          "Call transfer on an allowlisted token contract, from a G account or from a smart account with an accepted WASM hash. The simulation may only run the accepted wallet and verifier code (no policies or third-party verifiers).",
        tokens: Object.entries(policy.tokens).map(([contract, symbol]) => ({ symbol, contract })),
      },
    ],
    limits: {
      maxFeeXlm: Number(policy.maxFeeStroops) / Number(STROOPS_PER_XLM),
      maxInstructions: policy.maxInstructions,
      maxWriteBytes: policy.maxWriteBytes,
      maxFootprintEntries: policy.maxFootprintEntries,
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

export type SponsoredCall = (
  | { kind: "deploy"; wallet: string }
  | { kind: "transfer"; wallet: string; token: string; symbol: string }
) & {
  /** Contratos C que autorizan: su __check_auth corre en la tx, así que deben ser el WASM de cuenta aceptado. */
  authorizers: string[];
  /** Llaves del límite diario: la wallet y, en un fondeo, también la cuenta G que lo firma. */
  limitKeys: string[];
};

const refused = (msg: string) => new ApiError(403, "sponsor_refused", msg);

/**
 * Dirección de cada autorización (las de cuenta fuente ya las rechaza relayRefusal), con sus delegados: el
 * __check_auth de un delegado C también corre dentro de la tx.
 */
function authAddresses(auth: xdr.SorobanAuthorizationEntry[]): string[] {
  const out: string[] = [];
  const addDelegates = (list: xdr.SorobanDelegateSignature[]) => {
    for (const d of list) {
      out.push(Address.fromScAddress(d.address).toString());
      addDelegates(d.nestedDelegates ?? []);
    }
  };
  for (const entry of auth) {
    const creds = entry.credentials;
    const address =
      creds.type === "sorobanCredentialsAddress"
        ? creds.address.address
        : creds.type === "sorobanCredentialsAddressV2"
          ? creds.addressV2.address
          : creds.type === "sorobanCredentialsAddressWithDelegates"
            ? creds.addressWithDelegates.addressCredentials.address
            : null;
    if (address) out.push(Address.fromScAddress(address).toString());
    if (creds.type === "sorobanCredentialsAddressWithDelegates") addDelegates(creds.addressWithDelegates.delegates ?? []);
  }
  return out;
}

/**
 * Revisa los argumentos del constructor de la cuenta OZ: (signers: Vec<Signer>, policies: Map<Address, Val>).
 * Sin políticas (el constructor llamaría a install() de cada una) y cada firmante es External con un verificador
 * aceptado (si no, su verify() correría en cada __check_auth). Es lo que arma el kit sin defaultPolicies.
 */
function checkConstructorArgs(args: xdr.ScVal[], policy: SponsorPolicy): void {
  const [signers, policies] = args;
  if (args.length !== 2 || signers.type !== "scvVec" || policies.type !== "scvMap") {
    throw refused("El constructor de la wallet debe recibir (signers, policies).");
  }
  if ((policies.map ?? []).length > 0) {
    throw refused("No se patrocina desplegar una wallet con políticas: solo wallets con passkey, sin políticas.");
  }
  const list = signers.vec ?? [];
  if (list.length === 0) throw refused("La wallet debe tener al menos un firmante.");
  for (const s of list) {
    const parts = s.type === "scvVec" ? (s.vec ?? []) : [];
    const [tag, verifier, key] = parts;
    const ok =
      parts.length === 3 &&
      tag.type === "scvSymbol" &&
      String(tag.sym) === "External" &&
      verifier.type === "scvAddress" &&
      key.type === "scvBytes" &&
      policy.verifiers.includes(Address.fromScVal(verifier).toString());
    if (!ok) throw refused("Cada firmante de la wallet debe ser una passkey con el verificador WebAuthn aceptado.");
  }
}

/**
 * Qué se está pidiendo patrocinar y para qué wallet (403 sponsor_refused si la política no lo cubre).
 * `wallet` es la wallet que se despliega, la que transfiere o la que recibe un fondeo.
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
  const contracts = new Set(authAddresses(auth).filter((a) => StrKey.isValidContract(a)));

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
    checkConstructorArgs(create.constructorArgs, policy);
    // Si el que despliega es un contrato, require_auth también correría su __check_auth.
    const deployer = Address.fromScAddress(preimage.fromAddress.address).toString();
    if (StrKey.isValidContract(deployer)) contracts.add(deployer);
    const contractId = hash(
      xdr.HashIdPreimage.envelopeTypeContractId(
        new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(networkPassphrase)), contractIdPreimage: preimage }),
      ).toXDR(),
    );
    const wallet = StrKey.encodeContract(contractId);
    // Cada salt da otra wallet: el límite por wallet aquí casi no frena; lo hacen el de IP y el global.
    return { kind: "deploy", wallet, authorizers: [...contracts], limitKeys: [wallet] };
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
    if (StrKey.isValidContract(from)) {
      // La wallet con passkey (C…) transfiere: el SAC llama a require_auth(from) y corre su __check_auth.
      contracts.add(from);
      return { kind: "transfer", wallet: from, token: contract, symbol, authorizers: [...contracts], limitKeys: [from] };
    }
    // from es una cuenta G (firma ed25519, sin código). En un fondeo (G → C) cuentan la wallet que recibe
    // y también la G que firma: cambiar de `to` en cada petición ya no esquiva el límite.
    const limitKeys = StrKey.isValidContract(to) ? [to, from] : [from];
    return { kind: "transfer", wallet: limitKeys[0], token: contract, symbol, authorizers: [...contracts], limitKeys };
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

export type SponsorLedgerEntry = { key: xdr.LedgerKey; val: xdr.LedgerEntryData };

/** Lo que usamos del RPC de Soroban (rpc.Server lo cumple; las pruebas pasan uno falso). */
export type SponsorRpc = {
  /** Lecturas del ledger: la cuenta patrocinadora (secuencia y saldo) y la instancia de cada wallet que autoriza. */
  getLedgerEntries(...keys: xdr.LedgerKey[]): Promise<{ entries: SponsorLedgerEntry[] }>;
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
  /** Tope de cada llamada de red (RPC y Friendbot), en ms. Por omisión, 15 s. */
  timeoutMs?: number;
  /** Espera máxima en la cola de envío, en ms: si se pasa, 503 rpc_busy sin enviar. Por omisión, 20 s. */
  queueWaitMs?: number;
  /** Para trabajo que sigue tras responder (la recarga): la ruta pasa `after` de next/server. */
  background?: (task: () => Promise<void>) => void;
};

const NET_TIMEOUT_MS = 15_000;
/** Más que esto esperando turno y la función de Vercel llegaría al 504: mejor un 503 con formato. */
const QUEUE_WAIT_MS = 20_000;
/** Entre dos intentos de recarga con Friendbot (tiene su propio límite). */
const REFILL_COOLDOWN_MS = 5 * 60_000;

export function defaultSponsorDeps(keypair: Keypair): SponsorDeps {
  return {
    // Con timeout: sin él, stellar-sdk deja la petición abierta hasta el límite de undici (~300 s).
    rpc: new rpc.Server(PASSKEY_TESTNET.rpcUrl, { timeout: NET_TIMEOUT_MS }) as unknown as SponsorRpc,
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

/* Una sola cuenta paga todo: el envío va en serie y la secuencia se lleva aquí (la del RPC es la del último
   ledger cerrado y no ve las tx pendientes). Dentro de la cola solo queda el envío, con tope de tiempo. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

/**
 * Secuencia local por cuenta patrocinadora: `used` es la última que se usó (también un envío ambiguo, que pudo
 * entrar) y `accepted`, la última que el RPC aceptó de seguro (PENDING o DUPLICATE).
 */
const seqState = new Map<string, { used: bigint; accepted?: bigint }>();
let refilling: Promise<boolean> | null = null;
let lastRefillAt = 0;

/** Solo para las pruebas: olvida la secuencia local y el estado de la recarga. */
export function resetSponsorStateForTests(): void {
  seqState.clear();
  refilling = null;
  lastRefillAt = 0;
  queue = Promise.resolve();
}

const rpcBusy = (what: string) =>
  new ApiError(503, "rpc_busy", `${what} no respondió a tiempo. Intenta de nuevo en unos segundos.`, { "Retry-After": "10" });
/** La secuencia de la cuenta patrocinadora está ocupada (otra tx pendiente) o la cola está llena: no se envió nada. */
const sequenceBusy = (why: string) =>
  new ApiError(503, "rpc_busy", `${why} No enviamos nada; intenta de nuevo en unos segundos.`, { "Retry-After": "5" });

class NetTimeout extends Error {}

/** Corta una llamada de red que tarda más del tope: libera la cola aunque el RPC se quede colgado. */
async function withTimeout<T>(deps: SponsorDeps, p: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NetTimeout("timeout")), deps.timeoutMs ?? NET_TIMEOUT_MS);
  });
  try {
    return await Promise.race([p, limit]);
  } finally {
    clearTimeout(timer);
  }
}

const accountKey = (pub: string) => xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(pub).xdrPublicKey() }));
const instanceKey = (contract: string) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: Address.fromString(contract).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

/** Lee entradas del ledger con tope de tiempo (503 rpc_busy si tarda, sponsor_unavailable si falla). */
async function readEntries(deps: SponsorDeps, keys: xdr.LedgerKey[]): Promise<Map<string, xdr.LedgerEntryData>> {
  let res: { entries: SponsorLedgerEntry[] };
  try {
    res = await withTimeout(deps, deps.rpc.getLedgerEntries(...keys));
  } catch (err) {
    if (err instanceof NetTimeout) throw rpcBusy("El RPC de Soroban");
    throw new ApiError(503, "sponsor_unavailable", "No pudimos leer el ledger de la testnet. Intenta de nuevo en un minuto.");
  }
  return new Map((res.entries ?? []).map((e) => [e.key.toXDR("base64"), e.val]));
}

type AccountState = { seq: bigint; balance: bigint };

function accountState(val: xdr.LedgerEntryData | undefined): AccountState | null {
  if (!val || val.type !== "account") return null;
  return { seq: BigInt(val.account.seqNum), balance: BigInt(val.account.balance) };
}

/** Hash (hex) del WASM de la instancia de contrato, o null si no existe o no es WASM. */
function instanceWasm(val: xdr.LedgerEntryData | undefined): string | null {
  if (!val || val.type !== "contractData") return null;
  const v = val.contractData.val;
  if (v.type !== "scvContractInstance") return null;
  const exec = v.instance.executable;
  return exec.type === "contractExecutableWasm" ? Buffer.from(exec.wasmHash.toBytes()).toString("hex") : null;
}

async function friendbot(deps: SponsorDeps, address: string): Promise<boolean> {
  try {
    const res = await withTimeout(
      deps,
      deps.fetch(`${PASSKEY_TESTNET.friendbotUrl}/?addr=${encodeURIComponent(address)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(deps.timeoutMs ?? NET_TIMEOUT_MS),
      }),
    );
    await res.body?.cancel().catch(() => {});
    // 400 = ya existe (un reintento sobre una cuenta ya fondeada).
    return res.ok || res.status === 400;
  } catch {
    return false;
  }
}

/** Lee una cuenta G hasta que aparezca (tras Friendbot tarda un ledger). */
async function waitForAccount(deps: SponsorDeps, pub: string): Promise<AccountState | null> {
  for (let i = 0; i < 6; i++) {
    const got = await readEntries(deps, [accountKey(pub)])
      .then((m) => accountState(m.get(accountKey(pub).toXDR("base64"))))
      .catch(() => null);
    if (got) return got;
    await deps.sleep(1500);
  }
  return null;
}

/** Recarga con Friendbot: fondea una cuenta temporal y la fusiona (account merge) con la patrocinadora. */
async function refillSponsor(deps: SponsorDeps): Promise<boolean> {
  const tmp = Keypair.random();
  if (!(await friendbot(deps, tmp.publicKey()))) return false;
  const acc = await waitForAccount(deps, tmp.publicKey());
  if (!acc) return false;
  const tx = new TransactionBuilder(new Account(tmp.publicKey(), acc.seq.toString()), {
    fee: BASE_FEE,
    networkPassphrase: PASSKEY_TESTNET.networkPassphrase,
  })
    .addOperation(Operation.accountMerge({ destination: deps.keypair.publicKey() }))
    .addMemo(Memo.text("mongli:sponsor-refill"))
    .setTimeout(60)
    .build();
  tx.sign(tmp);
  try {
    const res = await withTimeout(deps, deps.rpc.sendTransaction(tx));
    return res.status === "PENDING" || res.status === "DUPLICATE";
  } catch {
    return false;
  }
}

/** Lanza la recarga sin bloquear la respuesta: una a la vez y con pausa entre intentos. */
function triggerRefill(deps: SponsorDeps): void {
  const now = Date.now();
  if (refilling || now - lastRefillAt < REFILL_COOLDOWN_MS) return;
  lastRefillAt = now;
  const task = refillSponsor(deps)
    .catch(() => false)
    .finally(() => {
      refilling = null;
    });
  refilling = task;
  deps.background?.(() => task.then(() => {}));
}

const sponsorLow = () =>
  new ApiError(503, "sponsor_low", "El patrocinador se quedó con poco saldo de prueba y lo está recargando. No enviamos nada; intenta en un minuto.", {
    "Retry-After": "60",
  });

/** Crea la cuenta patrocinadora con Friendbot (primera vez, o la testnet se reinició). */
async function createSponsorAccount(deps: SponsorDeps): Promise<AccountState> {
  if (!(await friendbot(deps, deps.keypair.publicKey()))) {
    throw new ApiError(503, "sponsor_unavailable", "Friendbot no pudo fondear la cuenta patrocinadora. Intenta de nuevo en un minuto.");
  }
  const acc = await waitForAccount(deps, deps.keypair.publicKey());
  if (!acc) {
    throw new ApiError(503, "sponsor_unavailable", "La cuenta patrocinadora aún no aparece en la testnet. Intenta de nuevo en unos segundos.");
  }
  return acc;
}

/**
 * Una sola lectura del ledger antes de simular: la cuenta patrocinadora (saldo y secuencia) y la instancia de
 * cada contrato que autoriza. Rechaza (403) si alguno no es el WASM de cuenta aceptado y responde 409
 * wallet_not_found si aún no existe; 503 sponsor_low si el saldo no alcanza el piso; lanza la recarga en segundo
 * plano si bajó del umbral.
 */
async function preflight(deps: SponsorDeps, call: SponsoredCall): Promise<AccountState> {
  const pub = deps.keypair.publicKey();
  const keys = [accountKey(pub), ...call.authorizers.map(instanceKey)];
  const found = await readEntries(deps, keys);
  for (const c of call.authorizers) {
    const val = found.get(instanceKey(c).toXDR("base64"));
    if (!val) {
      // Despliegue aún pendiente o RPC atrasado: se arregla esperando, a diferencia de otro WASM.
      throw new ApiError(409, "wallet_not_found", `La wallet ${c} todavía no existe en la testnet (¿su despliegue sigue pendiente?). Intenta de nuevo en unos segundos.`, {
        "Retry-After": "5",
      });
    }
    const wasm = instanceWasm(val);
    if (!wasm || !deps.policy.accountWasmHashes.includes(wasm)) {
      throw refused(`${c} no es una wallet con passkey (WASM de cuenta aceptado): solo se patrocina lo que autoriza una wallet así o una cuenta G.`);
    }
  }
  const account = accountState(found.get(keys[0].toXDR("base64"))) ?? (await createSponsorAccount(deps));
  if (account.balance < deps.policy.refillBelowStroops) triggerRefill(deps);
  if (account.balance - deps.policy.maxFeeStroops < deps.policy.floorStroops) throw sponsorLow();
  return account;
}

/**
 * Patrocina `{ func, auth }`: valida, aplica la política y los límites, revisa las wallets que autorizan,
 * simula, revisa que nada cambió y qué código corre, firma solo como fuente (paga la comisión), envía y espera un
 * poco la confirmación.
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
  const walletLimit = (resetAt: number) =>
    new ApiError(429, "sponsor_wallet_limit", `Esta wallet ya usó sus ${deps.policy.perWalletPerDay} transacciones patrocinadas de hoy.`, {
      "Retry-After": String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))),
    });
  const walletKeys = call.limitKeys.map((k) => `sponsor:wallet:${k}`);
  const taken: { key: string; resetAt: number }[] = [];
  // Si se rechaza antes de enviar, el cupo se devuelve: reintentar no debe agotar el límite sin que salga nada.
  const giveBack = () => {
    for (const t of taken) releaseRateLimit(t.key, t.resetAt);
    releaseRateLimit("sponsor:global", global.resetAt);
  };
  // Antes de simular solo se mira (sin crear la cubeta): una petición que no pasa la simulación no deja cubetas vacías.
  for (const key of walletKeys) {
    const p = peekRateLimit(key, deps.policy.perWalletPerDay);
    if (!p.allowed) {
      giveBack();
      throw walletLimit(p.resetAt);
    }
  }

  let sent: Sent;
  try {
    const account = await preflight(deps, call);
    const prepared = await simulate(deps, req, func, auth, call);
    for (const key of walletKeys) {
      const r = takeRateLimit(key, deps.policy.perWalletPerDay, DAY_MS);
      taken.push({ key, resetAt: r.resetAt });
      if (!r.allowed) throw walletLimit(r.resetAt);
    }
    const enqueuedAt = Date.now();
    sent = await exclusive(() => {
      // Cada turno puede tardar varios topes de red: si ya se esperó demasiado, no se envía.
      if (Date.now() - enqueuedAt > (deps.queueWaitMs ?? QUEUE_WAIT_MS)) {
        throw sequenceBusy("Hay demasiadas transacciones patrocinadas en cola.");
      }
      return signAndSend(deps, prepared, func, auth, account.seq);
    });
  } catch (err) {
    giveBack();
    throw err;
  }

  const base = { hash: sent.hash, kind: call.kind, wallet: call.wallet, feeStroops: sent.feeStroops, sponsor };
  const extra = call.kind === "transfer" ? { token: call.symbol } : {};
  // Envío ambiguo (el RPC no respondió a tiempo): pudo entrar. Se responde pending con el hash local para que el
  // cliente sondee, y el cupo no se devuelve.
  if (sent.ambiguous) return { ...base, ...extra, status: "pending" };
  const attempts = deps.pollAttempts ?? 8;
  const final = await withTimeout(deps, deps.rpc.pollTransaction(sent.hash, { attempts })).catch(() => null);
  if (final?.status === "SUCCESS") return { ...base, ...extra, status: "confirmed", ledger: final.ledger };
  if (final?.status === "FAILED") {
    throw new ApiError(422, "sponsored_tx_failed", `La transacción ${sent.hash} se incluyó en un ledger pero falló.`);
  }
  return { ...base, ...extra, status: "pending" };
}

/** Simula fuera de la cola (no depende de la secuencia) y aplica el tope de comisión, de recursos y el footprint. */
async function simulate(
  deps: SponsorDeps,
  req: SponsorRequest,
  func: xdr.HostFunction,
  auth: xdr.SorobanAuthorizationEntry[],
  call: SponsoredCall,
): Promise<Transaction> {
  const draft = new TransactionBuilder(new Account(deps.keypair.publicKey(), "0"), {
    fee: BASE_FEE,
    networkPassphrase: PASSKEY_TESTNET.networkPassphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func, auth }))
    .setTimeout(60)
    .build();

  let prepared: Transaction;
  try {
    // Se simula con las firmas incluidas: si la passkey o el contrato fallan, falla aquí y no se gasta nada.
    prepared = (await withTimeout(deps, deps.rpc.prepareTransaction(draft))) as Transaction;
  } catch (err) {
    if (err instanceof NetTimeout) throw rpcBusy("La simulación en el RPC de Soroban");
    throw new ApiError(422, "simulation_failed", `La simulación falló: ${errText(err).slice(0, 300)}`);
  }

  const changed = preparedChange(prepared, req);
  if (changed) throw refused(`No se patrocina: ${changed}.`);
  const outside = footprintRefusal(prepared, call, deps.policy);
  if (outside) throw refused(`No se patrocina: ${outside}.`);
  const fee = BigInt(prepared.fee);
  if (fee > deps.policy.maxFeeStroops) {
    throw new ApiError(422, "fee_too_high", `La comisión (${fee} stroops) pasa el tope de ${deps.policy.maxFeeStroops} stroops por transacción.`);
  }
  return prepared;
}

function sorobanDataOf(tx: Transaction): xdr.SorobanTransactionData | null {
  const env = tx.toEnvelope();
  const ext = env.type === "envelopeTypeTx" ? env.value.tx.ext : null;
  return ext && ext.type === "sorobanData" ? ext.sorobanData : null;
}

/**
 * Qué toca la simulación fuera de lo permitido (null si nada). Lo que dice el footprint es lo que el host deja
 * leer y escribir: todo contrato WASM que corre necesita su entrada contractCode, así que si solo están el WASM de
 * cuenta y el del verificador aceptados, no corre otro código (políticas, verificadores o delegados ajenos).
 * Los datos solo pueden ser de los tokens de la lista, de los verificadores aceptados, de las wallets que autorizan
 * (ya revisadas) o de la que se despliega; de una cuenta G solo su nonce. Cuentas y trustlines son clásicas.
 * Exportada para las pruebas.
 */
export function footprintRefusal(prepared: Transaction, call: SponsoredCall, policy: SponsorPolicy): string | null {
  const data = sorobanDataOf(prepared);
  // Sin footprint el host no deja leer ni ejecutar ningún contrato.
  if (!data) return null;
  const res = data.resources;
  const keys = [...res.footprint.readOnly, ...res.footprint.readWrite];
  if (keys.length > policy.maxFootprintEntries) {
    return `la simulación toca ${keys.length} entradas del ledger (tope: ${policy.maxFootprintEntries})`;
  }
  if (Number(res.instructions) > policy.maxInstructions) {
    return `la simulación usa ${res.instructions} instrucciones (tope: ${policy.maxInstructions})`;
  }
  if (Number(res.writeBytes) > policy.maxWriteBytes) {
    return `la simulación escribe ${res.writeBytes} bytes (tope: ${policy.maxWriteBytes})`;
  }
  const code = new Set([...policy.accountWasmHashes, ...policy.verifierWasmHashes]);
  const owners = new Set([
    ...Object.keys(policy.tokens),
    ...policy.verifiers,
    ...call.authorizers,
    ...(call.kind === "deploy" ? [call.wallet] : []),
  ]);
  for (const key of keys) {
    if (key.type === "account" || key.type === "trustline") continue;
    if (key.type === "contractCode") {
      const wasm = Buffer.from(key.contractCode.hash.toBytes()).toString("hex");
      if (!code.has(wasm)) return `la simulación corre el código ${wasm.slice(0, 12)}…, que no es la wallet ni el verificador aceptados`;
      continue;
    }
    if (key.type === "contractData") {
      let owner: string;
      try {
        owner = Address.fromScAddress(key.contractData.contract).toString();
      } catch {
        return "la simulación toca datos de una dirección que no es cuenta ni contrato";
      }
      if (owners.has(owner)) continue;
      // Nonce de la firma de una cuenta G (fondeo o despliegue): sin código.
      if (StrKey.isValidEd25519PublicKey(owner) && key.contractData.key.type === "scvLedgerKeyNonce") continue;
      return `la simulación toca datos de ${owner}, que no es la wallet, el verificador aceptado ni un token de la lista`;
    }
    return `la simulación toca una entrada del ledger que no se patrocina (${key.type})`;
  }
  return null;
}

/** Rearma la tx simulada con la secuencia `seq + 1`: misma operación, misma comisión y mismos recursos. */
function withSequence(prepared: Transaction, func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[], pub: string, seq: bigint): Transaction {
  const sorobanData = sorobanDataOf(prepared);
  const total = BigInt(prepared.fee);
  const inclusion = sorobanData ? total - BigInt(sorobanData.resourceFee) : total;
  const builder = new TransactionBuilder(new Account(pub, seq.toString()), {
    fee: (inclusion > BigInt(0) ? inclusion : BigInt(BASE_FEE)).toString(),
    networkPassphrase: PASSKEY_TESTNET.networkPassphrase,
    ...(sorobanData ? { sorobanData } : {}),
  });
  return builder.addOperation(Operation.invokeHostFunction({ func, auth })).setTimeout(60).build();
}

type Sent = { hash: string; feeStroops: string; ambiguous?: boolean };

const maxBig = (a: bigint, b: bigint | undefined) => (b !== undefined && b > a ? b : a);

/**
 * Dentro de la cola: elige la secuencia, firma y envía. Ante txBadSeq vuelve a leer la cuenta y reintenta una vez,
 * con la mayor entre la del ledger y la última que el RPC aceptó (no la de un envío ambiguo, que pudo no entrar).
 */
async function signAndSend(
  deps: SponsorDeps,
  prepared: Transaction,
  func: xdr.HostFunction,
  auth: xdr.SorobanAuthorizationEntry[],
  networkSeq: bigint,
  retried = false,
): Promise<Sent> {
  const pub = deps.keypair.publicKey();
  const state = seqState.get(pub);
  // La del RPC no ve nuestras tx pendientes; la local no ve las de otras instancias: se usa la mayor.
  const seq = maxBig(networkSeq, state?.used);
  const tx = withSequence(prepared, func, auth, pub, seq);
  tx.sign(deps.keypair);
  const sequence = BigInt(tx.sequence);
  const localHash = Buffer.from(tx.hash()).toString("hex");

  let res: rpc.Api.SendTransactionResponse;
  try {
    res = await withTimeout(deps, deps.rpc.sendTransaction(tx));
  } catch (err) {
    // El RPC respondió claramente sin aceptarla (error JSON-RPC, HTTP 4xx/503, o ni siquiera hubo conexión): no
    // entró. La secuencia queda como estaba y sponsorSubmit devuelve el cupo.
    if (sendClearlyRejected(err)) throw sequenceBusy("El RPC de Soroban rechazó el envío.");
    // Sin respuesta (tope de tiempo, conexión cortada a medio camino): no sabemos si entró y suponemos que sí (la
    // secuencia queda usada y el cliente recibe pending con el hash). Si no entró, la siguiente recibe txBadSeq y
    // vuelve a la última aceptada.
    seqState.set(pub, { used: sequence, accepted: state?.accepted });
    return { hash: localHash, feeStroops: prepared.fee, ambiguous: true };
  }
  if (res.status === "ERROR") {
    // stellar-sdk 17: cada unión XDR expone el nombre de su variante en `type` (p. ej. "txBadSeq").
    const code = res.errorResult?.result.type ?? "";
    if (code === "txBadSeq") {
      const fresh = await readEntries(deps, [accountKey(pub)]).then((m) => accountState(m.get(accountKey(pub).toXDR("base64"))));
      if (!fresh) throw new ApiError(503, "sponsor_unavailable", "No pudimos leer la cuenta patrocinadora en la testnet. Intenta de nuevo en un minuto.");
      const accepted = seqState.get(pub)?.accepted;
      if (retried) {
        // Dos veces seguidas: la local no sirve. Se queda la del ledger y la siguiente petición empieza de ahí.
        seqState.set(pub, { used: fresh.seq });
        throw sequenceBusy("La secuencia de la cuenta patrocinadora cambió mientras enviábamos.");
      }
      seqState.set(pub, { used: maxBig(fresh.seq, accepted), accepted });
      return signAndSend(deps, prepared, func, auth, fresh.seq, true);
    }
    // Otra tx pendiente con la misma secuencia (otra instancia o un envío ambiguo que sí entró): esperar lo arregla.
    if (code === "txInsufficientFee") throw sequenceBusy("La cuenta patrocinadora tiene otra transacción pendiente.");
    throw new ApiError(502, "sponsored_tx_rejected", `La red rechazó la transacción${code ? ` (${code})` : ""}.`);
  }
  if (res.status === "TRY_AGAIN_LATER") throw sequenceBusy("El RPC de Soroban está ocupado.");
  // PENDING o DUPLICATE: la secuencia quedó usada.
  seqState.set(pub, { used: sequence, accepted: sequence });
  return { hash: res.hash || localHash, feeStroops: prepared.fee };
}

/** Errores de red con los que la petición nunca llegó al RPC (no hubo conexión). */
const NEVER_CONNECTED = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH", "ERR_INVALID_URL", "UND_ERR_CONNECT_TIMEOUT"]);

function errorCode(err: unknown): string | undefined {
  for (let e: unknown = err, depth = 0; e && typeof e === "object" && depth < 4; e = (e as { cause?: unknown }).cause, depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return undefined;
}

/**
 * ¿La excepción de sendTransaction dice con certeza que la transacción NO entró? Solo así se responde 503 rpc_busy y
 * se devuelve el cupo; ante la duda (tope de tiempo, conexión cortada después de enviar, error desconocido) el envío
 * se trata como ambiguo. Exportada para las pruebas.
 * - Error JSON-RPC: stellar-sdk lanza el objeto `error` de la respuesta ({ code: número, message }), sin ser Error.
 * - HTTP 4xx (incluye 429) o 503: el servidor respondió sin procesarla. Otros 5xx (502, 504) pueden venir de un proxy
 *   después de que el RPC la recibió: ambiguos.
 * - Sin conexión (ECONNREFUSED, ENOTFOUND…): la petición nunca salió.
 */
export function sendClearlyRejected(err: unknown): boolean {
  if (err instanceof NetTimeout) return false;
  if (err && typeof err === "object" && !(err instanceof Error)) {
    const o = err as { code?: unknown; message?: unknown };
    if (typeof o.code === "number" && typeof o.message === "string") return true;
  }
  const status = (err as { response?: { status?: unknown } } | null)?.response?.status;
  if (typeof status === "number") return (status >= 400 && status < 500) || status === 503;
  const code = errorCode(err);
  return code !== undefined && NEVER_CONNECTED.has(code);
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
