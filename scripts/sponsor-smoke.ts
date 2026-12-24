/**
 * Prueba real del patrocinador en la testnet de Stellar (sin navegador ni passkey).
 *
 * Crea una cuenta G temporal con Friendbot, firma una autorización de `transfer` de 1 XLM hacia una dirección C
 * nueva (lo mismo que hace smart-account-kit al fondear una wallet) y la manda a sponsorSubmit: la comisión la
 * paga la cuenta patrocinadora, no la cuenta temporal.
 *
 *   pnpm exec tsx scripts/sponsor-smoke.ts [veces]
 *   SPONSOR_URL=http://localhost:3017/api/v1/sponsor pnpm exec tsx scripts/sponsor-smoke.ts 3
 *
 * Con SPONSOR_URL va por HTTP con el RelayerClient de smart-account-kit (lo mismo que hace el kit en el
 * navegador); sin ella llama a sponsorSubmit directo con la cuenta derivada de MONGLI_KEY_SECRET.
 *
 * Solo testnet. No imprime ninguna llave secreta.
 */

import { randomBytes } from "node:crypto";
import { Address, Asset, Keypair, Networks, StrKey, authorizeInvocation, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { PASSKEY_TESTNET } from "../src/lib/passkey/config";
import { defaultSponsorDeps, sponsorKeypair, sponsorSubmit } from "../src/lib/server/sponsor";

const NATIVE = Asset.native().contractId(Networks.TESTNET);
const server = new rpc.Server(PASSKEY_TESTNET.rpcUrl);

type Send = (req: { func: string; auth: string[] }) => Promise<{ hash: string; status?: string; feeStroops?: string }>;

async function oneTransfer(send: Send, to: string) {
  const temp = Keypair.random();
  const fb = await fetch(`${PASSKEY_TESTNET.friendbotUrl}/?addr=${temp.publicKey()}`);
  if (!fb.ok) throw new Error(`Friendbot respondió ${fb.status}`);

  const args = [new Address(temp.publicKey()).toScVal(), new Address(to).toScVal(), nativeToScVal(BigInt(10_000_000), { type: "i128" })];
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(NATIVE).toScAddress(), functionName: "transfer", args }),
  );
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: Address.fromString(NATIVE).toScAddress(), functionName: "transfer", args }),
    ),
    subInvocations: [],
  });
  const { sequence } = await server.getLatestLedger();
  const auth = await authorizeInvocation({
    signer: temp,
    validUntilLedgerSeq: sequence + 100,
    invocation,
    networkPassphrase: Networks.TESTNET,
  });
  return send({ func: func.toXDR("base64"), auth: [auth.toXDR("base64")] });
}

async function main() {
  const times = Math.max(1, Math.min(5, Number(process.argv[2] ?? 1)));
  const url = process.env.SPONSOR_URL;
  let send: Send;
  if (url) {
    const { RelayerClient } = await import("smart-account-kit");
    const client = new RelayerClient(url);
    console.log(`Patrocinador por HTTP: ${url}`);
    send = async (req) => {
      const r = await client.send(req.func, req.auth);
      if (!r.success || !r.hash) throw new Error(r.error ?? "sin hash");
      // El kit solo lee hash y status; confirmamos en el RPC como hace él.
      const final = await server.pollTransaction(r.hash, { attempts: 20 });
      return { hash: r.hash, status: final.status === "SUCCESS" ? "confirmed" : final.status };
    };
  } else {
    const kp = sponsorKeypair();
    if (!kp) throw new Error("No hay MONGLI_KEY_SECRET: no se puede derivar la cuenta patrocinadora.");
    const deps = { ...defaultSponsorDeps(kp), pollAttempts: 20 };
    console.log(`Cuenta patrocinadora: ${kp.publicKey()}`);
    send = (req) => sponsorSubmit(deps, req);
  }
  const to = StrKey.encodeContract(randomBytes(32));
  console.log(`Destino (C nueva): ${to}`);
  for (let i = 1; i <= times; i++) {
    const r = await oneTransfer(send, to);
    console.log(`#${i} ${r.status}${r.feeStroops ? ` · comisión ${r.feeStroops} stroops` : ""} · ${PASSKEY_TESTNET.explorerUrl}/tx/${r.hash}`);
  }
}

main().catch((err) => {
  console.error("Falló:", err instanceof Error ? `${(err as { code?: string }).code ?? ""} ${err.message}` : err);
  process.exit(1);
});
