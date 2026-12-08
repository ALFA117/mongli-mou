/* Cuenta de comisiones de la demo: una cuenta G de testnet que se crea en el navegador,
   se fondea con Friendbot y paga las comisiones de red de la smart account.

   Por qué existe: la llave del "deployer" compartido del kit es pública, así que el kit se
   niega (con razón) a usarla para pagar comisiones, y el relayer patrocinado de Stellar solo
   acepta su propio dominio (responde 403 "Origin is not allowed" a cualquier otro). En
   testnet la salida honesta es pagar nosotros mismos con una cuenta de prueba.

   - La llave secreta vive solo en memoria (campo privado) y desaparece al recargar.
   - Nunca se guarda en localStorage ni viaja a nuestro servidor: hablamos directo con
     Friendbot y con el RPC público de Soroban.
   - Esta cuenta NO controla la wallet: solo paga comisiones. La wallet la controla la passkey. */

import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  StrKey,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { FUND_AMOUNT_XLM, PASSKEY_TESTNET, STROOPS_PER_XLM } from "./config";
import { PasskeyDemoError } from "./errors";

export type SubmitResult = { success: boolean; hash?: string; ledger?: number; error?: string };

const TIMEOUT_MS = 30_000;
/** Tope de comisión por transacción (50 XLM de prueba). Un despliegue cuesta mucho menos. */
const MAX_FEE_STROOPS = BigInt(50) * STROOPS_PER_XLM;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PASAJERO = {
  es: "Suele ser pasajero. Reintenta en unos segundos; aún no se creó ninguna passkey.",
  en: "It's usually temporary. Retry in a few seconds; no passkey has been created yet.",
};

export function createRpc() {
  return new rpc.Server(PASSKEY_TESTNET.rpcUrl);
}

export class TestnetFeePayer {
  #keypair: Keypair | null = null;
  #funded = false;
  #server = createRpc();

  /** Dirección pública (G…) de la cuenta de comisiones, o null si aún no se crea. */
  get publicKey(): string | null {
    return this.#keypair?.publicKey() ?? null;
  }

  get funded(): boolean {
    return this.#funded;
  }

  /** Crea la cuenta (si hace falta) y la fondea con Friendbot. Idempotente: un reintento no crea otra. */
  async ensureFunded(): Promise<string> {
    if (!this.#keypair) this.#keypair = Keypair.random();
    const pub = this.#keypair.publicKey();
    if (this.#funded) return pub;

    let res: Response;
    try {
      res = await fetch(`${PASSKEY_TESTNET.friendbotUrl}/?addr=${encodeURIComponent(pub)}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const slow = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      throw new PasskeyDemoError(
        slow
          ? { es: "Friendbot no respondió a tiempo.", en: "Friendbot didn't respond in time." }
          : { es: "No pudimos conectar con Friendbot, el grifo de la testnet.", en: "We couldn't reach Friendbot, the testnet faucet." },
        slow
          ? PASAJERO
          : {
              es: "Revisa tu conexión o si un bloqueador corta friendbot.stellar.org, y reintenta. Aún no se creó ninguna passkey.",
              en: "Check your connection, or whether a blocker is cutting off friendbot.stellar.org, and retry. No passkey has been created yet.",
            },
      );
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      // Reintento sobre una cuenta ya fondeada: la damos por buena.
      if (!(res.status === 400 && /already|exist/i.test(body))) {
        if (res.status === 429) {
          throw new PasskeyDemoError(
            { es: "Friendbot está limitando peticiones (429).", en: "Friendbot is rate-limiting requests (429)." },
            {
              es: "Es el límite del grifo público de la testnet. Espera un minuto y reintenta; aún no se creó ninguna passkey.",
              en: "That's the public testnet faucet's limit. Wait a minute and retry; no passkey has been created yet.",
            },
          );
        }
        throw new PasskeyDemoError(
          {
            es: `Friendbot no pudo fondear la cuenta de comisiones (${res.status}).`,
            en: `Friendbot couldn't fund the fee account (${res.status}).`,
          },
          PASAJERO,
        );
      }
    }

    // El RPC puede tardar un ledger en ver la cuenta recién creada.
    for (let i = 0; ; i++) {
      try {
        await this.#server.getAccount(pub);
        break;
      } catch (err) {
        if (i >= 5) throw err;
        await wait(1500);
      }
    }
    this.#funded = true;
    return pub;
  }

  /**
   * Arma, simula, firma (solo como pagador de comisiones) y envía una transacción con una
   * sola operación invokeHostFunction. Así se comporta un relayer: recibe `func` + `auth`
   * ya firmados por la passkey (o por el deployer compartido) y solo pone la comisión.
   *
   * Reglas para que no pueda hacer otra cosa que pagar:
   * - Solo llamadas a contrato o creación de contrato (nada de subir WASM).
   * - Al menos una autorización, todas de tipo "address" y ninguna de esta cuenta: así la firma
   *   de la cuenta de comisiones (fuente de la transacción) no autoriza nada por sí misma.
   * - Tras simular, `func` y `auth` deben ser byte por byte los que llegaron.
   * - La comisión total tiene un tope.
   */
  async submit(funcXdr: string, authXdrs: string[]): Promise<SubmitResult> {
    try {
      const pub = await this.ensureFunded();
      const func = xdr.HostFunction.fromXdr(funcXdr, "base64");
      const auth = authXdrs.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, "base64"));
      const refusal = relayRefusal(func, auth, pub);
      if (refusal) return { success: false, error: `Refused by fee payer: ${refusal}` };
      const op = Operation.invokeHostFunction({ func, auth });
      return await this.#sendWithRetry(op, (prepared) => {
        const ops = prepared.operations;
        if (ops.length !== 1 || ops[0].type !== "invokeHostFunction") return "the prepared transaction changed its operation";
        const got = ops[0] as Operation.InvokeHostFunction;
        if (got.source) return "the prepared operation has its own source";
        if (got.func.toXdr("base64") !== funcXdr) return "the host function changed after simulation";
        const gotAuth = (got.auth ?? []).map((a) => a.toXdr("base64"));
        if (gotAuth.length !== authXdrs.length || gotAuth.some((a, i) => a !== authXdrs[i])) {
          return "the signed authorization changed after simulation";
        }
        return null;
      });
    } catch (err) {
      return { success: false, error: errorText(err) };
    }
  }

  /**
   * Fondea una dirección C con XLM de prueba: transferencia del contrato del activo nativo
   * (SAC) desde la cuenta de comisiones. Friendbot no puede fondear contratos directamente.
   */
  async fundContract(contractId: string, amountXlm = FUND_AMOUNT_XLM): Promise<SubmitResult> {
    await this.ensureFunded();
    const from = this.#keypair!.publicKey();
    const op = Operation.invokeContractFunction({
      contract: PASSKEY_TESTNET.nativeTokenContract,
      function: "transfer",
      args: [
        new Address(from).toScVal(),
        new Address(contractId).toScVal(),
        nativeToScVal(BigInt(amountXlm) * STROOPS_PER_XLM, { type: "i128" }),
      ],
    });
    return this.#sendWithRetry(op);
  }

  /** Un txBadSeq (secuencia vieja) se corrige solo: armamos la transacción otra vez, una vez. */
  async #sendWithRetry(op: xdr.Operation, check?: (prepared: Transaction) => string | null): Promise<SubmitResult> {
    const first = await this.#sendOp(op, check);
    if (!first.success && /txBadSeq/.test(first.error ?? "")) return this.#sendOp(op, check);
    return first;
  }

  async #sendOp(op: xdr.Operation, check?: (prepared: Transaction) => string | null): Promise<SubmitResult> {
    const kp = this.#keypair!;
    let source: Account;
    try {
      source = await this.#server.getAccount(kp.publicKey());
    } catch (err) {
      // La testnet se reinició con la página abierta: la cuenta ya no existe. La volvemos a fondear.
      if (!/not found/i.test(errorText(err))) throw err;
      this.#funded = false;
      await this.ensureFunded();
      source = await this.#server.getAccount(kp.publicKey());
    }
    const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: PASSKEY_TESTNET.networkPassphrase })
      .addOperation(op)
      .setTimeout(60)
      .build();

    let prepared: Transaction;
    try {
      // Simula con las firmas incluidas: si la passkey o el contrato fallan, falla aquí y no se gasta nada.
      prepared = (await this.#server.prepareTransaction(tx)) as Transaction;
    } catch (err) {
      return { success: false, error: `Simulation failed: ${errorText(err)}` };
    }
    const changed = check?.(prepared);
    if (changed) return { success: false, error: `Refused by fee payer: ${changed}` };
    if (BigInt(prepared.fee) > MAX_FEE_STROOPS) {
      return { success: false, error: `Refused by fee payer: fee ${prepared.fee} stroops is above the cap` };
    }
    prepared.sign(kp);

    const sent = await this.#server.sendTransaction(prepared);
    if (sent.status === "ERROR") {
      // stellar-sdk 17: cada unión XDR expone el nombre de su variante en `type` (p. ej. "txBadSeq").
      const code = sent.errorResult?.result.type ?? "";
      return { success: false, hash: sent.hash, error: `Transaction rejected${code ? `: ${code}` : ""}` };
    }
    if (sent.status === "TRY_AGAIN_LATER") {
      return { success: false, error: "TRY_AGAIN_LATER: the RPC is busy" };
    }

    // Esperamos la confirmación aquí (hasta ~40 s) para que el kit la encuentre al primer intento.
    const final = await this.#server.pollTransaction(sent.hash, { attempts: 20 });
    if (final.status === "SUCCESS") return { success: true, hash: sent.hash, ledger: final.ledger };
    if (final.status === "FAILED") return { success: false, hash: sent.hash, error: "Transaction failed on-chain" };
    // NOT_FOUND tras esperar: devolvemos el hash para que el kit siga sondeando.
    return { success: true, hash: sent.hash };
  }
}

/** Lee el saldo en XLM (stroops) de cualquier dirección G o C a través del SAC nativo, por simulación. */
export async function readXlmBalance(address: string, server = createRpc()): Promise<bigint> {
  // Cuenta de solo lectura: la simulación no necesita una cuenta real ni firma.
  const reader = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
  const tx = new TransactionBuilder(reader, { fee: BASE_FEE, networkPassphrase: PASSKEY_TESTNET.networkPassphrase })
    .addOperation(
      Operation.invokeContractFunction({
        contract: PASSKEY_TESTNET.nativeTokenContract,
        function: "balance",
        args: [new Address(address).toScVal()],
      }),
    )
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const retval = sim.result?.retval;
  return retval ? BigInt(scValToNative(retval) as bigint) : BigInt(0);
}

/** Stroops → texto "123.4567" sin perder precisión. */
export function stroopsToXlm(stroops: bigint): string {
  const neg = stroops < BigInt(0);
  const abs = neg ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

export function nativeAssetContract(): string {
  return Asset.native().contractId(PASSKEY_TESTNET.networkPassphrase);
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/**
 * Por qué la cuenta de comisiones se negaría a enviar `func` + `auth` (null si está bien).
 * Exportada para las pruebas.
 */
export function relayRefusal(func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[], feePayer: string): string | null {
  const kind = func.type;
  if (
    kind !== "hostFunctionTypeInvokeContract" &&
    kind !== "hostFunctionTypeCreateContract" &&
    kind !== "hostFunctionTypeCreateContractV2"
  ) {
    return `host function ${kind} is not relayed`;
  }
  // Sin autorizaciones, la simulación pondría las suyas, y podrían ser de la cuenta de comisiones.
  if (auth.length === 0) return "no signed authorization entries";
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
    if (!address) return "source-account authorization is not allowed";
    const addr = Address.fromScAddress(address).toString();
    if (addr === feePayer) return "an authorization entry belongs to the fee payer";
  }
  return null;
}

/** Valida una dirección G (cuenta) o C (contrato) con su suma de verificación. */
export function isValidStellarAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
}
