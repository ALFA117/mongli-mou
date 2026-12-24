/**
 * Pruebas del patrocinador de comisiones (src/lib/server/sponsor.ts) con un RPC simulado: no sale nada a la red.
 * Cubren la política (qué se patrocina), que nada cambie tras simular, el tope de comisión, los límites por wallet
 * y la forma de la respuesta que lee smart-account-kit.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import {
  Account,
  Address,
  Asset,
  Keypair,
  Networks,
  Operation,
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
  sponsorKeypair,
  sponsorSubmit,
  type SponsorDeps,
  type SponsorPolicy,
} from "../src/lib/server/sponsor";

const NATIVE = Asset.native().contractId(Networks.TESTNET);
const sponsorKp = Keypair.random();
const randomContract = () => StrKey.encodeContract(randomBytes(32));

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

/** Despliegue de una wallet con el WASM de `wasmHex`, autorizado por el deployer. */
function deployCall(wasmHex: string = PASSKEY_TESTNET.accountWasmHash) {
  const deployer = Keypair.random().publicKey();
  const func = hostFn(
    Operation.createCustomContract({ address: new Address(deployer), wasmHash: Buffer.from(wasmHex, "hex"), salt: randomBytes(32) }),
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

type FakeOpts = {
  fee?: number;
  prepare?: (tx: Transaction) => Transaction;
  send?: (n: number) => Awaited<ReturnType<SponsorDeps["rpc"]["sendTransaction"]>>;
  missingAccount?: boolean;
  poll?: "SUCCESS" | "FAILED" | "NOT_FOUND";
};

function fakeDeps(opts: FakeOpts = {}, policy: Partial<SponsorPolicy> = {}) {
  const calls = { sent: [] as Transaction[], friendbot: 0, getAccount: 0 };
  let exists = !opts.missingAccount;
  const deps: SponsorDeps = {
    keypair: sponsorKp,
    policy: { ...defaultSponsorPolicy(), ...policy },
    sleep: async () => {},
    fetch: (async () => {
      calls.friendbot++;
      exists = true;
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch,
    rpc: {
      async getAccount(address) {
        calls.getAccount++;
        if (!exists) throw new Error("Account not found: " + address);
        return new Account(address, "100");
      },
      async prepareTransaction(tx) {
        if (opts.prepare) return opts.prepare(tx);
        return TransactionBuilder.cloneFrom(tx, { fee: String(opts.fee ?? 120_000), networkPassphrase: Networks.TESTNET }).build();
      },
      async sendTransaction(tx) {
        calls.sent.push(tx);
        if (opts.send) return opts.send(calls.sent.length);
        return { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex"), latestLedger: 1, latestLedgerCloseTime: 0 } as never;
      },
      async pollTransaction() {
        return { status: opts.poll ?? "SUCCESS", ledger: 4242 } as never;
      },
    },
  };
  return { deps, calls };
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

  it("patrocina transfer de XLM desde una wallet C y el límite es por esa wallet", () => {
    const wallet = randomContract();
    const c = transferCall(wallet, Keypair.random().publicKey());
    const r = classifySponsoredCall(c.func, c.auth, sponsor, policy);
    assert.equal(r.kind, "transfer");
    assert.equal(r.wallet, wallet);
    assert.equal(r.kind === "transfer" && r.symbol, "XLM");
  });

  it("un fondeo (cuenta G temporal → wallet C) cuenta para la wallet que recibe", () => {
    const wallet = randomContract();
    const temp = Keypair.random().publicKey();
    const c = transferCall(temp, wallet);
    assert.equal(classifySponsoredCall(c.func, c.auth, sponsor, policy).wallet, wallet);
  });

  it("patrocina desplegar el WASM de cuenta aceptado y calcula la dirección C", () => {
    const c = deployCall();
    const r = classifySponsoredCall(c.func, c.auth, sponsor, policy);
    assert.equal(r.kind, "deploy");
    assert.ok(StrKey.isValidContract(r.wallet));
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

  it("publica la política sin nada secreto", () => {
    const d = describePolicy(policy);
    assert.equal(d.limits.maxFeeXlm, 5);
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
  it("firma solo como fuente, envía la misma func y auth y responde confirmado", async () => {
    const { deps, calls } = fakeDeps();
    const wallet = randomContract();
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
    assert.equal(tx.signatures.length, 1);
    assert.equal(preparedChange(tx, req), null);
  });

  it("crea la cuenta patrocinadora con Friendbot si no existe", async () => {
    const { deps, calls } = fakeDeps({ missingAccount: true });
    await sponsorSubmit(deps, b64(deployCall()));
    assert.equal(calls.friendbot, 1);
  });

  it("rechaza si la simulación cambia la autorización firmada", async () => {
    const other = transferCall(randomContract(), Keypair.random().publicKey());
    const { deps, calls } = fakeDeps({
      prepare: (tx) =>
        new TransactionBuilder(new Account(tx.source, "100"), { fee: "100", networkPassphrase: Networks.TESTNET })
          .addOperation(Operation.invokeHostFunction({ func: other.func, auth: other.auth }))
          .setTimeout(60)
          .build(),
    });
    await rejects(sponsorSubmit(deps, b64(transferCall(randomContract(), Keypair.random().publicKey()))), 403, "sponsor_refused");
    assert.equal(calls.sent.length, 0);
  });

  it("no firma una comisión por encima del tope y devuelve el cupo", async () => {
    const wallet = randomContract();
    const { deps, calls } = fakeDeps({ fee: 6 * 10_000_000 }, { perWalletPerDay: 1 });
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
    const wallet = randomContract();
    const { deps } = fakeDeps({}, { perWalletPerDay: 2 });
    const req = () => b64(transferCall(wallet, Keypair.random().publicKey()));
    await sponsorSubmit(deps, req());
    await sponsorSubmit(deps, req());
    await rejects(sponsorSubmit(deps, req()), 429, "sponsor_wallet_limit");
  });

  it("reintenta una vez ante txBadSeq", async () => {
    const { deps, calls } = fakeDeps({
      send: (n) =>
        (n === 1
          ? { status: "ERROR", hash: "x", errorResult: { result: { type: "txBadSeq" } } }
          : { status: "PENDING", hash: "a".repeat(64) }) as never,
    });
    const r = await sponsorSubmit(deps, b64(deployCall()));
    assert.equal(calls.sent.length, 2);
    assert.equal(r.hash, "a".repeat(64));
  });

  it("sin confirmación todavía responde pending con el hash; si falla en cadena, 422", async () => {
    const pending = fakeDeps({ poll: "NOT_FOUND" });
    assert.equal((await sponsorSubmit(pending.deps, b64(deployCall()))).status, "pending");
    const failed = fakeDeps({ poll: "FAILED" });
    await rejects(sponsorSubmit(failed.deps, b64(deployCall())), 422, "sponsored_tx_failed");
  });
});

describe("sponsor: compatible con smart-account-kit", () => {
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
