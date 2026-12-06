import { cached } from "./cache";
import { probeFxFallback, probeFxPrimary } from "./fx";
import { upstreamMessage, UpstreamError } from "./http";
import {
  defaultSettlementDeps,
  loadAccount,
  readSettlementConfig,
  TREASURY_FLOOR_XLM,
  xlmBalance,
  type SettlementDeps,
} from "./settlement";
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

/**
 * Saldo XLM de la cuenta caliente de testnet (la que paga la rampa, los pagos y los saldos reclamables), leído de
 * Horizon. ok=false si está debajo del piso (ahí la API responde 503 treasury_low) o si no se pudo leer.
 * Solo lee la llave PÚBLICA: no genera cuentas ni llama a Friendbot.
 */
export async function probeTreasury(deps: SettlementDeps = defaultSettlementDeps): Promise<Probe> {
  const cfg = readSettlementConfig(deps.env);
  if (!cfg.ok) return { ok: false, latencyMs: null, detail: "Cuenta de testnet no configurada en este servidor" };
  const started = deps.now();
  try {
    const acc = await loadAccount(deps, cfg.horizon, cfg.publicKey);
    const latencyMs = deps.now() - started;
    if (!acc) return { ok: false, latencyMs, detail: "La cuenta no existe en testnet (se recrea con Friendbot en el siguiente envío)" };
    const xlm = xlmBalance(acc);
    const amount = `${Math.floor(xlm).toLocaleString("en-US")} XLM`;
    return xlm >= TREASURY_FLOOR_XLM
      ? { ok: true, latencyMs, detail: amount }
      : { ok: false, latencyMs, detail: `${amount} (debajo del piso de ${TREASURY_FLOOR_XLM} XLM: los envíos responden treasury_low)` };
  } catch (err) {
    return { ok: false, latencyMs: deps.now() - started, detail: upstreamMessage(err) };
  }
}

async function loadStatus(): Promise<StatusReport> {
  const [mainnet, testnet, rpc, friendbot, fxPrimary, fxFallback, treasury] = await Promise.all([
    getLedgerSnapshot("mainnet").then(fromLedger),
    getLedgerSnapshot("testnet").then(fromLedger),
    probeRpcTestnet(),
    probeFriendbot(),
    probeFx(probeFxPrimary),
    probeFx(probeFxFallback),
    probeTreasury(),
  ]);

  const components: StatusComponent[] = [
    { id: "horizon_mainnet", name: "Horizon mainnet", ...mainnet },
    { id: "horizon_testnet", name: "Horizon testnet", ...testnet },
    { id: "rpc_testnet", name: "Stellar RPC testnet", ...rpc },
    { id: "friendbot", name: "Friendbot (testnet)", ...friendbot },
    { id: "fx_primary", name: "Tipo de cambio (open.er-api.com)", ...fxPrimary },
    { id: "fx_fallback", name: "Tipo de cambio de respaldo (Frankfurter)", ...fxFallback },
    { id: "treasury", name: "Testnet treasury (hot account)", ...treasury },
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
