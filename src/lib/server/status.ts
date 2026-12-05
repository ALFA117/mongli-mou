import { cached } from "./cache";
import { probeFxFallback, probeFxPrimary } from "./fx";
import { upstreamMessage, UpstreamError } from "./http";
import { getLedgerSnapshot, probeFriendbot, probeRpcTestnet, type NetworkSnapshot, type Probe } from "./stellar";

export type StatusComponent = { id: string; name: string; ok: boolean; latencyMs: number | null; detail: string };
export type StatusReport = { ok: boolean; checkedAt: string; components: StatusComponent[] };

function fromLedger(s: NetworkSnapshot): Probe {
  if (!s.ok) return { ok: false, latencyMs: s.latencyMs, detail: s.error };
  const ageS = Math.max(0, Math.round((Date.now() - Date.parse(s.closedAt)) / 1000));
  const fresh = ageS < 60;
  return {
    ok: fresh,
    latencyMs: s.latencyMs,
    detail: fresh
      ? `Ledger ${s.ledger.toLocaleString("es-MX")} · protocolo ${s.protocol} · cerró hace ${ageS} s`
      : `Último ledger ${s.ledger} cerró hace ${ageS} s (atrasado)`,
  };
}

async function probeFx(load: () => Promise<{ usdMxn: number; latencyMs: number }>): Promise<Probe> {
  try {
    const r = await load();
    return { ok: true, latencyMs: r.latencyMs, detail: `USD/MXN ${r.usdMxn.toFixed(4)}` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
      detail: upstreamMessage(err),
    };
  }
}

async function loadStatus(): Promise<StatusReport> {
  const [mainnet, testnet, rpc, friendbot, fxPrimary, fxFallback] = await Promise.all([
    getLedgerSnapshot("mainnet").then(fromLedger),
    getLedgerSnapshot("testnet").then(fromLedger),
    probeRpcTestnet(),
    probeFriendbot(),
    probeFx(probeFxPrimary),
    probeFx(probeFxFallback),
  ]);

  const components: StatusComponent[] = [
    { id: "horizon_mainnet", name: "Horizon mainnet", ...mainnet },
    { id: "horizon_testnet", name: "Horizon testnet", ...testnet },
    { id: "rpc_testnet", name: "Stellar RPC testnet", ...rpc },
    { id: "friendbot", name: "Friendbot (testnet)", ...friendbot },
    { id: "fx_primary", name: "Tipo de cambio (open.er-api.com)", ...fxPrimary },
    { id: "fx_fallback", name: "Tipo de cambio de respaldo (Frankfurter)", ...fxFallback },
  ];

  // El tipo de cambio cuenta como sano si al menos una fuente responde.
  const fxOk = fxPrimary.ok || fxFallback.ok;
  const ok = components.filter((c) => !c.id.startsWith("fx_")).every((c) => c.ok) && fxOk;
  return { ok, checkedAt: new Date().toISOString(), components };
}

/** Estado de los servicios externos (caché de 20 s). */
export function getStatus(): Promise<StatusReport> {
  return cached("status", 20_000, loadStatus);
}
