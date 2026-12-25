/**
 * Pruebas del patrocinador de comisiones (src/lib/server/sponsor.ts) con un RPC simulado: no sale nada a la red.
 * Cubren la política (qué se patrocina y qué wallets pueden autorizar), que nada cambie tras simular, el tope de
 * comisión, los límites, la secuencia local, los tiempos de espera, el piso con recarga y la respuesta que lee
 * smart-account-kit.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, describe, it } from "node:test";
import {
  Account,
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { PASSKEY_TESTNET } from "../src/lib/passkey/config";
import { ApiError, handle } from "../src/lib/server/http";
import {
  classifySponsoredCall,
  defaultSponsorPolicy,
  describePolicy,
  parseSponsorBody,
  preparedChange,
  resetSponsorStateForTests,
  sponsorKeypair,
  sponsorSubmit,
  type SponsorDeps,
  type SponsorLedgerEntry,
  type SponsorPolicy,
} from "../src/lib/server/sponsor";

const NATIVE = Asset.native().contractId(Networks.TESTNET);
const ACCOUNT_WASM = PASSKEY_TESTNET.accountWasmHash;
const sponsorKp = Keypair.random();
const randomContract = () => StrKey.encodeContract(randomBytes(32));
const XLM = BigInt(10_000_000);

function addressAuth(address: string, fn: xdr.SorobanAuthorizedFunction): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(address).toScAddress(),
        nonce: xdr.Int64.fromString("7"),
        signatureExpirationLedger: 1000,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: fn, subInvocations: [] }),
  });
}

function hostFn(op: xdr.Operation): xdr.HostFunction {
  return (op as unknown as { body: { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } } }).body.invokeHostFunctionOp.hostFunction;
}

/** transfer(from, to, 1 stroop) sobre `token`, autorizado por `signer` (por omisión, `from`). */
function transferCall(from: string, to: string, token = NATIVE, fnName = "transfer", signer = from) {
  const args = [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(BigInt(1), { type: "i128" })];
  const func = hostFn(Operation.invokeContractFunction({ contract: token, function: fnName, args }));
  const fn = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(token).toScAddress(), functionName: fnName, args }),
  );
  return { func, auth: [addressAuth(signer, fn)] };
}

/** Firmante External(verificador, llave P-256 sin comprimir) como lo codifica el kit. */
function externalSigner(verifier: string = PASSKEY_TESTNET.webauthnVerifierAddress): xdr.ScVal {
  const key = Buffer.concat([Buffer.from([0x04]), randomBytes(64), randomBytes(16)]);
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), new Address(verifier).toScVal(), xdr.ScVal.scvBytes(key)]);
}

/** (signers, policies) del constructor de la cuenta OZ; por omisión, lo que arma el kit sin defaultPolicies. */
function ctorArgs(opts: { signers?: xdr.ScVal[]; policies?: xdr.ScMapEntry[] } = {}): xdr.ScVal[] {
  return [xdr.ScVal.scvVec(opts.signers ?? [externalSigner()]), xdr.ScVal.scvMap(opts.policies ?? [])];
}

/** Despliegue de una wallet con el WASM de `wasmHex`, autorizado por el deployer. */
function deployCall(wasmHex: string = ACCOUNT_WASM, constructorArgs: xdr.ScVal[] = ctorArgs(), deployer = Keypair.random().publicKey()) {
  const func = hostFn(
    Operation.createCustomContract({
      address: new Address(deployer),
      wasmHash: Buffer.from(wasmHex, "hex"),
      salt: randomBytes(32),
      constructorArgs,
    }),
  );
  const fn = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractV2HostFn(
    (func as unknown as { createContractV2: xdr.CreateContractArgsV2 }).createContractV2,
  );
  return { func, auth: [addressAuth(deployer, fn)] };
}

const b64 = (c: { func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[] }) => ({
  func: c.func.toXDR("base64"),
  auth: c.auth.map((a) => a.toXDR("base64")),
});

function accountEntry(pub: string, seq: bigint, balance: bigint): xdr.LedgerEntryData {
  return xdr.LedgerEntryData.account(
    new xdr.AccountEntry({
      accountId: Keypair.fromPublicKey(pub).xdrPublicKey(),
      balance,
      seqNum: seq,
      numSubEntries: 0,
      inflationDest: null,
      flags: 0,
      homeDomain: "",
      thresholds: Buffer.from([1, 0, 0, 0]),
      signers: [],
      ext: xdr.AccountEntryExt.fromXDR(Buffer.alloc(4)),
    } as unknown as ConstructorParameters<typeof xdr.AccountEntry>[0]),
  );
}

function instanceEntry(contract: string, wasmHex: string): xdr.LedgerEntryData {
  return xdr.LedgerEntryData.contractData(
    new xdr.ContractDataEntry({
      ext: xdr.ExtensionPoint.v0(),
      contract: Address.fromString(contract).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
      val: xdr.ScVal.scvContractInstance(
        new xdr.ScContractInstance({ executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(wasmHex, "hex")), storage: null }),
      ),
    }),
  );
}

type SendRes = Awaited<ReturnType<SponsorDeps["rpc"]["sendTransaction"]>>;
const never = () => new Promise<never>(() => {});

type FakeOpts = {
  fee?: number;
  prepare?: (tx: Transaction) => Transaction | Promise<Transaction>;
  send?: (n: number, tx: Transaction) => SendRes | Promise<SendRes>;
  missingAccount?: boolean;
  poll?: "SUCCESS" | "FAILED" | "NOT_FOUND";
  /** Secuencia y saldo (stroops) de la cuenta patrocinadora en el ledger. */
  seq?: bigint;
  balance?: bigint;
  /** WASM de cada contrato en el ledger; los que no están no existen. */
  instances?: Record<string, string>;
  ledgerHangs?: boolean;
  friendbotHangs?: boolean;
};

function fakeDeps(opts: FakeOpts = {}, policy: Partial<SponsorPolicy> = {}) {
  const calls = { sent: [] as Transaction[], friendbot: [] as string[], ledgerReads: 0, instanceReads: [] as string[], prepared: 0, background: 0 };
  const accounts = new Map<string, { seq: bigint; balance: bigint }>();
  if (!opts.missingAccount) accounts.set(sponsorKp.publicKey(), { seq: opts.seq ?? BigInt(100), balance: opts.balance ?? BigInt(10_000) * XLM });
  const deps: SponsorDeps = {
    keypair: sponsorKp,
    policy: { ...defaultSponsorPolicy(), ...policy },
    sleep: async () => {},
    timeoutMs: 50,
    background: () => void calls.background++,
    fetch: (async (url: string) => {
      const addr = decodeURIComponent(String(url).split("addr=")[1] ?? "");
      calls.friendbot.push(addr);
      if (opts.friendbotHangs) return never();
      accounts.set(addr, { seq: BigInt(5), balance: BigInt(10_000) * XLM });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch,
    rpc: {
      async getLedgerEntries(...keys) {
        calls.ledgerReads++;
        if (opts.ledgerHangs) return never();
        const entries: SponsorLedgerEntry[] = [];
        for (const key of keys) {
          if (key.type === "account") {
            const pub = StrKey.encodeEd25519PublicKey(Buffer.from(key.account.accountId.toXDR()).subarray(4));
            const a = accounts.get(pub);
            if (a) entries.push({ key, val: accountEntry(pub, a.seq, a.balance) });
          } else if (key.type === "contractData") {
            const c = Address.fromScAddress(key.contractData.contract).toString();
            calls.instanceReads.push(c);
            const wasm = opts.instances?.[c];
            if (wasm) entries.push({ key, val: instanceEntry(c, wasm) });
          }
        }
        return { entries };
      },
      async prepareTransaction(tx) {
        calls.prepared++;
        if (opts.prepare) return opts.prepare(tx);
        return TransactionBuilder.cloneFrom(tx, { fee: String(opts.fee ?? 120_000), networkPassphrase: Networks.TESTNET }).build();
      },
      async sendTransaction(tx) {
        calls.sent.push(tx);
        if (opts.send) return opts.send(calls.sent.length, tx);
        return { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex"), latestLedger: 1, latestLedgerCloseTime: 0 } as never;
      },
      async pollTransaction() {
        return { status: opts.poll ?? "SUCCESS", ledger: 4242 } as never;
      },
    },
  };
  return { deps, calls, accounts };
}

/** Una wallet con passkey que ya existe en el ledger falso (WASM de cuenta aceptado). */
function walletIn(instances: Record<string, string>): string {
  const c = randomContract();
  instances[c] = ACCOUNT_WASM;
  return c;
}

async function rejects(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof ApiError, String(e));
    assert.equal(e.code, code);
    assert.equal(e.status, status);
    return true;
  });
}

describe("sponsor: política", () => {
  const policy = defaultSponsorPolicy();
  const sponsor = sponsorKp.publicKey();

  it("patrocina transfer de XLM desde una wallet C; el límite es por esa wallet y su WASM se revisa", () => {
    const wallet = randomContract();
    const c = transferCall(wallet, Keypair.random().publicKey());
    const r = classifySponsoredCall(c.func, c.auth, sponsor, policy);
    assert.equal(r.kind, "transfer");
    assert.equal(r.wallet, wallet);
    assert.equal(r.kind === "transfer" && r.symbol, "XLM");
    assert.deepEqual(r.authorizers, [wallet]);
    assert.deepEqual(r.limitKeys, [wallet]);
  });

  it("un fondeo (cuenta G temporal → wallet C) cuenta para la wallet que recibe y para la G que firma", () => {
    const wallet = randomContract();
    const temp = Keypair.random().publicKey();
    const c = transferCall(temp, wallet);
    const r = classifySponsoredCall(c.func, c.auth, sponsor, policy);
    assert.equal(r.wallet, wallet);
    assert.deepEqual(r.limitKeys, [wallet, temp]);
    assert.deepEqual(r.authorizers, [], "una cuenta G firma con ed25519: no corre código");
  });

  it("patrocina desplegar el WASM de cuenta aceptado con un firmante passkey y sin políticas", () => {
    const c = deployCall();
    const r = classifySponsoredCall(c.func, c.auth, sponsor, policy);
    assert.equal(r.kind, "deploy");
    assert.ok(StrKey.isValidContract(r.wallet));
    assert.deepEqual(r.authorizers, []);
  });

  it("rechaza desplegar con políticas, con otro verificador, con firmantes delegados o sin constructor", () => {
    const policyEntry = new xdr.ScMapEntry({ key: new Address(randomContract()).toScVal(), val: xdr.ScVal.scvVoid() });
    const delegated = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Delegated"), new Address(randomContract()).toScVal()]);
    const cases = [
      deployCall(ACCOUNT_WASM, ctorArgs({ policies: [policyEntry] })),
      deployCall(ACCOUNT_WASM, ctorArgs({ signers: [externalSigner(randomContract())] })),
      deployCall(ACCOUNT_WASM, ctorArgs({ signers: [externalSigner(), delegated] })),
      deployCall(ACCOUNT_WASM, ctorArgs({ signers: [] })),
      deployCall(ACCOUNT_WASM, []),
    ];
    for (const c of cases) {
      assert.throws(() => classifySponsoredCall(c.func, c.auth, sponsor, policy), (e: unknown) => e instanceof ApiError && e.code === "sponsor_refused");
    }
  });

  it("si el que despliega es un contrato, su WASM también se revisa", () => {
    const deployer = randomContract();
    const c = deployCall(ACCOUNT_WASM, ctorArgs(), deployer);
    assert.deepEqual(classifySponsoredCall(c.func, c.auth, sponsor, policy).authorizers, [deployer]);
  });

  it("rechaza otro WASM, otro contrato, otra función y una autorización de la cuenta patrocinadora", () => {
    const cases = [
      deployCall("ab".repeat(32)),
      transferCall(randomContract(), randomContract(), randomContract()),
      transferCall(randomContract(), randomContract(), NATIVE, "approve"),
      transferCall(randomContract(), randomContract(), NATIVE, "transfer", sponsor),
    ];
    for (const c of cases) {
      assert.throws(() => classifySponsoredCall(c.func, c.auth, sponsor, policy), (e: unknown) => e instanceof ApiError && e.code === "sponsor_refused");
    }
  });

  it("rechaza una llamada sin autorizaciones firmadas", () => {
    const c = transferCall(randomContract(), randomContract());
    assert.throws(() => classifySponsoredCall(c.func, [], sponsor, policy), /sin|no signed|authorization/i);
  });

  it("valida la forma del cuerpo", () => {
    assert.throws(() => parseSponsorBody({}), (e: unknown) => e instanceof ApiError && e.code === "invalid_sponsor_request");
    assert.throws(() => parseSponsorBody({ func: "AAAA", auth: [] }), (e: unknown) => e instanceof ApiError && e.code === "invalid_sponsor_request");
    assert.throws(() => parseSponsorBody({ func: "no es base64!", auth: ["AAAA"] }), (e: unknown) => e instanceof ApiError);
    assert.deepEqual(parseSponsorBody({ func: "AAAA", auth: ["AAAA"] }), { func: "AAAA", auth: ["AAAA"] });
  });

  it("publica la política sin nada secreto, con el tope de 1 XLM", () => {
    const d = describePolicy(policy);
    assert.equal(d.limits.maxFeeXlm, 1);
    assert.deepEqual(d.sponsors[0].verifiers, [PASSKEY_TESTNET.webauthnVerifierAddress]);
    assert.deepEqual(d.sponsors[1].tokens?.map((t) => t.symbol), ["XLM", "USDC"]);
  });

  it("la cuenta patrocinadora es estable para el mismo secreto y distinta para otro", () => {
    const env = (secret: string) => ({ MONGLI_KEY_SECRET: secret, NODE_ENV: "production" }) as unknown as NodeJS.ProcessEnv;
    const s1 = randomBytes(32).toString("base64url");
    const s2 = randomBytes(32).toString("base64url");
    const [a, b, c] = [sponsorKeypair(env(s1)), sponsorKeypair(env(s1)), sponsorKeypair(env(s2))];
    assert.ok(a && b && c);
    assert.equal(sponsorKeypair(env("")), null, "en producción sin secreto no hay patrocinador");
    assert.equal(a.publicKey(), b.publicKey());
    assert.notEqual(a.publicKey(), c.publicKey());
  });
});

describe("sponsor: envío", () => {
  beforeEach(() => resetSponsorStateForTests());

  it("firma solo como fuente, envía la misma func y auth y responde confirmado", async () => {
    const instances: Record<string, string> = {};
    const { deps, calls } = fakeDeps({ instances });
    const wallet = walletIn(instances);
    const req = b64(transferCall(wallet, Keypair.random().publicKey()));
    const r = await sponsorSubmit(deps, req);
    assert.equal(r.status, "confirmed");
    assert.equal(r.ledger, 4242);
    assert.equal(r.wallet, wallet);
    assert.equal(r.token, "XLM");
    assert.equal(r.feeStroops, "120000");
    assert.match(r.hash, /^[0-9a-f]{64}$/);
    const tx = calls.sent[0];
    assert.equal(tx.source, sponsorKp.publicKey());
    assert.equal(tx.sequence, "101");
    assert.equal(tx.fee, "120000");
    assert.equal(tx.signatures.length, 1);
    assert.equal(preparedChange(tx, req), null);
    assert.deepEqual(calls.instanceReads, [wallet]);
  });

  it("conserva la comisión y los recursos de la simulación al rearmar con la secuencia", async () => {
    const data = new SorobanDataBuilder().setResourceFee(50_000).build();
    const { deps, calls } = fakeDeps({
      prepare: (tx) => TransactionBuilder.cloneFrom(tx, { fee: "100", sorobanData: data, networkPassphrase: Networks.TESTNET }).build(),
    });
    const r = await sponsorSubmit(deps, b64(deployCall()));
    const tx = calls.sent[0];
    assert.equal(tx.fee, "50100");
    assert.equal(r.feeStroops, "50100");
    const env = tx.toEnvelope();
    const ext = env.type === "envelopeTypeTx" ? env.value.tx.ext : null;
    assert.ok(ext && ext.type === "sorobanData");
    assert.equal(BigInt(ext.sorobanData.resourceFee), BigInt(50_000));
  });

  it("grifos-1: rechaza transfer desde un contrato que no es la wallet aceptada, antes de simular", async () => {
    const attacker = randomContract();
    const { deps, calls } = fakeDeps({ instances: { [attacker]: "ee".repeat(32) } });
    await rejects(sponsorSubmit(deps, b64(transferCall(attacker, randomContract()))), 403, "sponsor_refused");
    // Ni siquiera existe: también se rechaza.
    await rejects(sponsorSubmit(deps, b64(transferCall(randomContract(), randomContract()))), 403, "sponsor_refused");
    assert.equal(calls.prepared, 0, "no se simula");
    assert.equal(calls.sent.length, 0);
  });

  it("grifos-1: rechaza una autorización extra de un contrato ajeno aunque from sea una cuenta G", async () => {
    const attacker = randomContract();
    const { deps, calls } = fakeDeps({ instances: { [attacker]: "ee".repeat(32) } });
    const from = Keypair.random().publicKey();
    const c = transferCall(from, randomContract());
    const extra = transferCall(attacker, randomContract(), NATIVE, "transfer", attacker).auth[0];
    await rejects(sponsorSubmit(deps, b64({ func: c.func, auth: [...c.auth, extra] })), 403, "sponsor_refused");
    assert.equal(calls.prepared, 0);
  });

  it("grifos-1: from G (fondeo) no necesita leer ninguna instancia", async () => {
    const { deps, calls } = fakeDeps();
    const r = await sponsorSubmit(deps, b64(transferCall(Keypair.random().publicKey(), randomContract())));
    assert.equal(r.status, "confirmed");
    assert.deepEqual(calls.instanceReads, []);
  });

  it("crea la cuenta patrocinadora con Friendbot si no existe", async () => {
    const { deps, calls } = fakeDeps({ missingAccount: true });
    await sponsorSubmit(deps, b64(deployCall()));
    assert.deepEqual(calls.friendbot, [sponsorKp.publicKey()]);
  });

  it("rechaza si la simulación cambia la autorización firmada", async () => {
    const other = transferCall(Keypair.random().publicKey(), randomContract());
    const { deps, calls } = fakeDeps({
      prepare: (tx) =>
        new TransactionBuilder(new Account(tx.source, "100"), { fee: "100", networkPassphrase: Networks.TESTNET })
          .addOperation(Operation.invokeHostFunction({ func: other.func, auth: other.auth }))
          .setTimeout(60)
          .build(),
    });
    await rejects(sponsorSubmit(deps, b64(transferCall(Keypair.random().publicKey(), randomContract()))), 403, "sponsor_refused");
    assert.equal(calls.sent.length, 0);
  });

  it("no firma una comisión por encima del tope de 1 XLM y devuelve el cupo", async () => {
    const instances: Record<string, string> = {};
    const { deps, calls } = fakeDeps({ fee: 15_000_000, instances }, { perWalletPerDay: 1 });
    const wallet = walletIn(instances);
    const req = () => b64(transferCall(wallet, Keypair.random().publicKey()));
    await rejects(sponsorSubmit(deps, req()), 422, "fee_too_high");
    await rejects(sponsorSubmit(deps, req()), 422, "fee_too_high"); // no 429: el primer intento no gastó cupo
    assert.equal(calls.sent.length, 0);
  });

  it("una simulación fallida responde 422 y no envía nada", async () => {
    const { deps, calls } = fakeDeps({
      prepare: () => {
        throw new Error("HostError: auth failed");
      },
    });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 422, "simulation_failed");
    assert.equal(calls.sent.length, 0);
  });

  it("aplica el límite diario por wallet", async () => {
    const instances: Record<string, string> = {};
    const { deps } = fakeDeps({ instances }, { perWalletPerDay: 2 });
    const wallet = walletIn(instances);
    const req = () => b64(transferCall(wallet, Keypair.random().publicKey()));
    await sponsorSubmit(deps, req());
    await sponsorSubmit(deps, req());
    await rejects(sponsorSubmit(deps, req()), 429, "sponsor_wallet_limit");
  });

  it("grifos-2: una misma cuenta G no esquiva el límite cambiando de destino C en cada petición", async () => {
    const { deps, calls } = fakeDeps({}, { perWalletPerDay: 2 });
    const from = Keypair.random().publicKey();
    await sponsorSubmit(deps, b64(transferCall(from, randomContract())));
    await sponsorSubmit(deps, b64(transferCall(from, randomContract())));
    await rejects(sponsorSubmit(deps, b64(transferCall(from, randomContract()))), 429, "sponsor_wallet_limit");
    assert.equal(calls.sent.length, 2);
  });

  it("concurrencia-1: dos patrocinios seguidos no reutilizan la secuencia aunque el RPC aún no vea la primera", async () => {
    const { deps, calls } = fakeDeps({ poll: "NOT_FOUND" });
    await sponsorSubmit(deps, b64(deployCall()));
    await sponsorSubmit(deps, b64(deployCall()));
    await Promise.all([sponsorSubmit(deps, b64(deployCall())), sponsorSubmit(deps, b64(deployCall()))]);
    assert.deepEqual(
      calls.sent.map((t) => t.sequence),
      ["101", "102", "103", "104"],
    );
  });

  it("concurrencia-1: si la red rechaza el envío, la secuencia no se consume", async () => {
    const { deps, calls } = fakeDeps({
      send: (n, tx) =>
        (n === 1
          ? { status: "ERROR", hash: "x", errorResult: { result: { type: "txInsufficientBalance" } } }
          : { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex") }) as never,
    });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 502, "sponsored_tx_rejected");
    await sponsorSubmit(deps, b64(deployCall()));
    assert.deepEqual(
      calls.sent.map((t) => t.sequence),
      ["101", "101"],
    );
  });

  it("reintenta una vez ante txBadSeq, volviendo a leer la cuenta", async () => {
    const { deps, calls, accounts } = fakeDeps({
      send: (n) =>
        (n === 1
          ? { status: "ERROR", hash: "x", errorResult: { result: { type: "txBadSeq" } } }
          : { status: "PENDING", hash: "a".repeat(64) }) as never,
    });
    const before = calls.ledgerReads;
    // Otra instancia avanzó la secuencia de la cuenta compartida.
    const p = sponsorSubmit(deps, b64(deployCall()));
    accounts.get(sponsorKp.publicKey())!.seq = BigInt(150);
    const r = await p;
    assert.equal(calls.sent.length, 2);
    assert.equal(calls.sent[1].sequence, "151");
    assert.ok(calls.ledgerReads - before >= 2, "relee la cuenta tras txBadSeq");
    assert.equal(r.hash, "a".repeat(64));
  });

  it("sin confirmación todavía responde pending con el hash; si falla en cadena, 422", async () => {
    const pending = fakeDeps({ poll: "NOT_FOUND" });
    assert.equal((await sponsorSubmit(pending.deps, b64(deployCall()))).status, "pending");
    const failed = fakeDeps({ poll: "FAILED" });
    await rejects(sponsorSubmit(failed.deps, b64(deployCall())), 422, "sponsored_tx_failed");
  });
});

describe("sponsor: tiempos de espera (concurrencia-2, disponibilidad-5)", () => {
  beforeEach(() => resetSponsorStateForTests());

  it("una simulación colgada responde 503 rpc_busy y no bloquea la siguiente petición", async () => {
    let n = 0;
    const { deps, calls } = fakeDeps({
      prepare: (tx) =>
        ++n === 1 ? never() : TransactionBuilder.cloneFrom(tx, { fee: "120000", networkPassphrase: Networks.TESTNET }).build(),
    });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 503, "rpc_busy");
    assert.equal((await sponsorSubmit(deps, b64(deployCall()))).status, "confirmed");
    assert.equal(calls.sent.length, 1);
  });

  it("un envío colgado responde 503 rpc_busy, suelta la cola y la siguiente usa la secuencia siguiente", async () => {
    const { deps, calls } = fakeDeps({
      send: (n, tx) => (n === 1 ? never() : ({ status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex") } as never)),
    });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 503, "rpc_busy");
    await sponsorSubmit(deps, b64(deployCall()));
    assert.deepEqual(
      calls.sent.map((t) => t.sequence),
      ["101", "102"],
    );
  });

  it("una lectura del ledger colgada responde 503 rpc_busy", async () => {
    const { deps, calls } = fakeDeps({ ledgerHangs: true });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 503, "rpc_busy");
    assert.equal(calls.sent.length, 0);
  });

  it("Friendbot colgado al crear la cuenta responde 503 sin quedarse esperando", async () => {
    const { deps } = fakeDeps({ missingAccount: true, friendbotHangs: true });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 503, "sponsor_unavailable");
  });
});

describe("sponsor: piso y recarga (grifos-3)", () => {
  beforeEach(() => resetSponsorStateForTests());

  it("debajo del umbral patrocina igual y recarga en segundo plano: cuenta temporal de Friendbot + merge", async () => {
    const { deps, calls } = fakeDeps({ balance: BigInt(500) * XLM });
    const r = await sponsorSubmit(deps, b64(deployCall()));
    assert.equal(r.status, "confirmed");
    assert.equal(calls.background, 1);
    // La recarga corre aparte: esperamos a que termine.
    for (let i = 0; i < 20 && calls.sent.length < 2; i++) await new Promise((res) => setTimeout(res, 5));
    assert.equal(calls.friendbot.length, 1);
    assert.notEqual(calls.friendbot[0], sponsorKp.publicKey(), "Friendbot fondea una cuenta temporal");
    const merge = calls.sent.find((t) => t.operations[0].type === "accountMerge");
    assert.ok(merge, "fusiona la cuenta temporal con la patrocinadora");
    assert.equal((merge.operations[0] as Operation.AccountMerge).destination, sponsorKp.publicKey());
    assert.equal(merge.source, calls.friendbot[0]);
  });

  it("debajo del piso responde 503 sponsor_low con Retry-After, no envía nada y no repite la recarga enseguida", async () => {
    const { deps, calls } = fakeDeps({ balance: BigInt(10) * XLM, friendbotHangs: true });
    await assert.rejects(sponsorSubmit(deps, b64(deployCall())), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 503);
      assert.equal(e.code, "sponsor_low");
      assert.equal(e.headers?.["Retry-After"], "60");
      return true;
    });
    await rejects(sponsorSubmit(deps, b64(deployCall())), 503, "sponsor_low");
    assert.equal(calls.prepared, 0);
    assert.equal(calls.sent.length, 0);
    assert.equal(calls.background, 1, "una sola recarga a la vez");
  });
});

describe("sponsor: compatible con smart-account-kit", () => {
  beforeEach(() => resetSponsorStateForTests());

  /** El RelayerClient real del kit contra un manejador como el de la ruta, con fetch simulado. */
  // smart-account-kit solo se publica como ESM: se carga con import() dinámico.
  async function kitAgainst(fn: (req: Request) => Promise<unknown>) {
    const { RelayerClient } = await import("smart-account-kit");
    const route = handle(fn, { cors: true, relayer: true });
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) =>
      route(new Request(String(url), init as RequestInit))) as typeof fetch;
    return { client: new RelayerClient("https://mongli.test/api/v1/sponsor"), restore: () => void (globalThis.fetch = original) };
  }

  it("el kit lee el hash de nuestra respuesta", async () => {
    const { deps } = fakeDeps();
    const { client, restore } = await kitAgainst(async (req) => ({
      success: true,
      ...(await sponsorSubmit(deps, parseSponsorBody((await req.json()) as Record<string, unknown>))),
    }));
    try {
      const c = b64(deployCall());
      const r = await client.send(c.func, c.auth);
      assert.equal(r.success, true);
      assert.match(r.hash ?? "", /^[0-9a-f]{64}$/);
    } finally {
      restore();
    }
  });

  it("el kit muestra nuestro mensaje de error, no solo el estado HTTP", async () => {
    const { deps } = fakeDeps();
    const { client, restore } = await kitAgainst(async (req) =>
      sponsorSubmit(deps, parseSponsorBody((await req.json()) as Record<string, unknown>)),
    );
    try {
      const c = b64(deployCall("cd".repeat(32)));
      const r = await client.send(c.func, c.auth);
      assert.equal(r.success, false);
      assert.match(r.error ?? "", /WASM/);
    } finally {
      restore();
    }
  });
});
