/* /reclamar/{id}: 404 real (vía Proxy) para un id con forma válida que no existe en testnet.
   Sin red: Horizon se simula. Ver src/lib/server/reclamar-proxy.ts. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Account, Asset, Claimant, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { idempotencyFor } from "../src/lib/server/idempotency";
import { claimExists, claimMissing, resetClaimCache } from "../src/lib/server/reclamar-proxy";
import type { SettlementDeps } from "../src/lib/server/settlement";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const TESTNET = "https://horizon-testnet.stellar.org";
const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();

/** Un saldo reclamable nuestro, como lo devuelve GET /transactions/{hash}. */
function claimTx() {
  const idem = idempotencyFor(SECRET, "claim", "app_pruebaProxy1", "k-proxy");
  const tx = new TransactionBuilder(new Account(HOT.publicKey(), "100"), { fee: "10000", networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } })
    .addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: "2.0000000",
        claimants: [
          new Claimant(DEST, Claimant.predicateBeforeRelativeTime(String(7 * 86_400))),
          new Claimant(HOT.publicKey(), Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(String(7 * 86_400)))),
        ],
      }),
    )
    .addOperation(Operation.createAccount({ destination: idem.marker, startingBalance: "1.0000000" }))
    .addMemo(Memo.hash(idem.memo.toString("hex")))
    .build();
  tx.sign(HOT);
  const hash = Buffer.from(tx.hash()).toString("hex");
  return {
    hash,
    record: {
      hash,
      ledger: 7,
      created_at: "2026-12-05T12:00:00Z",
      source_account: HOT.publicKey(),
      successful: true,
      memo_type: "hash",
      memo: idem.memo.toString("base64"),
      envelope_xdr: tx.toXDR(),
    },
  };
}

function horizon(txs: Map<string, unknown>, mode: "ok" | "down" | "slow" = "ok") {
  const urls: string[] = [];
  const deps = (env: NodeJS.ProcessEnv = { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "production" }): SettlementDeps => ({
    env,
    now: () => Date.now(),
    sleep: async () => {},
    persistSecret: async () => assert.fail("el Proxy nunca guarda llaves"),
    fetch: (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (mode === "down") return new Response("{}", { status: 502 });
      if (mode === "slow") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      const m = /^https:\/\/horizon-testnet\.stellar\.org\/transactions\/([0-9a-f]{64})$/.exec(url);
      if (!m) throw new Error(`URL inesperada: ${url}`);
      const rec = txs.get(m[1]);
      return rec ? Response.json(rec) : new Response("{}", { status: 404 });
    }) as typeof fetch,
  });
  return { deps, urls };
}

describe("Consulta a Horizon para /reclamar/{id} (la usa src/proxy.ts)", () => {
  beforeEach(() => resetClaimCache());

  it("id con forma válida que no existe en testnet → falta (404), con una sola consulta", async () => {
    const { deps, urls } = horizon(new Map());
    assert.equal(await claimMissing(`clm_${"ab".repeat(32)}`, deps()), true);
    assert.deepEqual(urls, [`${TESTNET}/transactions/${"ab".repeat(32)}`], "una sola consulta a Horizon");
  });

  it("saldo reclamable real → existe (mayúsculas incluidas)", async () => {
    const { hash, record } = claimTx();
    const { deps } = horizon(new Map([[hash, record]]));
    for (const id of [`clm_${hash}`, `CLM_${hash.toUpperCase()}`]) {
      assert.equal(await claimExists(id, deps()), true, id);
      assert.equal(await claimMissing(id, deps()), false, id);
    }
  });

  it("transacción que existe pero no es un saldo de nuestra cuenta → falta (404)", async () => {
    const { hash, record } = claimTx();
    const { deps } = horizon(new Map([[hash, { ...record, source_account: Keypair.random().publicKey() }]]));
    assert.equal(await claimExists(`clm_${hash}`, deps()), false);
  });

  it("Horizon caído o lento, o servidor sin configurar → no se sabe: deja pasar a la página", async () => {
    for (const mode of ["down", "slow"] as const) {
      const { deps } = horizon(new Map(), mode);
      assert.equal(await claimMissing(`clm_${"cd".repeat(32)}`, deps()), false, mode);
    }
    const { deps, urls } = horizon(new Map());
    assert.equal(await claimExists(`clm_${"cd".repeat(32)}`, deps({ NODE_ENV: "development" })), null);
    assert.equal(urls.length, 0, "sin MONGLI_TESTNET_SECRET no consulta nada ni genera cuentas");
  });
  it("un saldo confirmado no vuelve a consultar Horizon; uno que no existe sí se vuelve a consultar", async () => {
    const { hash, record } = claimTx();
    const { deps, urls } = horizon(new Map([[hash, record]]));
    assert.equal(await claimMissing(`clm_${hash}`, deps()), false);
    assert.equal(await claimMissing(`CLM_${hash.toUpperCase()}`, deps()), false);
    assert.equal(urls.length, 1, "la segunda visita sale de la memoria");
    const falso = `clm_${"ef".repeat(32)}`;
    assert.equal(await claimMissing(falso, deps()), true);
    assert.equal(await claimMissing(falso, deps()), true);
    assert.equal(urls.length, 3, "los que no existen no se guardan");
  });
});
