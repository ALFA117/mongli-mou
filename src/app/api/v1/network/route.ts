import { connection } from "next/server";
import { handle, methodNotAllowed } from "@/lib/server/http";
import { getLedgerSnapshot, type NetworkSnapshot } from "@/lib/server/stellar";

function publicView(s: NetworkSnapshot) {
  if (!s.ok) return { ok: false as const, error: s.error };
  const { latencyMs: _latency, ...rest } = s;
  void _latency;
  return rest;
}

/** GET /api/v1/network — último ledger de mainnet y testnet (caché 10 s). */
export const GET = handle(
  async () => {
    await connection();
    const [mainnet, testnet] = await Promise.all([getLedgerSnapshot("mainnet"), getLedgerSnapshot("testnet")]);
    return { mainnet: publicView(mainnet), testnet: publicView(testnet), fetchedAt: new Date().toISOString() };
  },
  { cacheSeconds: 10 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
