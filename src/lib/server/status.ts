import { STROOPS_PER_XLM } from "@/lib/passkey/config";
import { cached } from "./cache";
import { probeFxFallback, probeFxPrimary } from "./fx";
import { upstreamMessage, UpstreamError } from "./http";
import {
  defaultSettlementDeps,
  loadAccount,
  readSettlementConfig,
  TREASURY_FLOOR_XLM,
  xlmBalance,
  TESTNET_HORIZON,
  type SettlementDeps,
} from "./settlement";
import { defaultSponsorPolicy, sponsorKeypair } from "./sponsor";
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

/** `canPay`: ¿alcanza para patrocinar ahora mismo? null = no se sabe (Horizon falló) o se arregla solo (Friendbot la crea). */
export type SponsorProbe = Probe & { canPay: boolean | null };

const toXlm = (stroops: bigint) => Number(stroops) / Number(STROOPS_PER_XLM);
/** Saldo sano del patrocinador (1,000 XLM): el mismo umbral en el que sponsor.ts se recarga y que revisa vigilancia.yml. */
export const SPONSOR_MIN_XLM = toXlm(defaultSponsorPolicy().refillBelowStroops);
/** Debajo de esto sponsor.ts responde 503 sponsor_low: el piso más la comisión máxima de una transacción. */
export const SPONSOR_STOP_XLM = toXlm(defaultSponsorPolicy().floorStroops + defaultSponsorPolicy().maxFeeStroops);

/**
 * Saldo XLM de la cuenta patrocinadora (la que paga las comisiones de POST /api/v1/sponsor), leído de Horizon testnet.
 * ok=true solo con SPONSOR_MIN_XLM o más. Nunca lanza: si Horizon falla o falta configuración, responde ok=false.
 * El detalle lleva solo el saldo, que ya es público en la red; la dirección la publica GET /api/v1/sponsor.
 * No firma, no recarga ni llama a Friendbot.
 */
export async function probeSponsor(deps: SettlementDeps = defaultSettlementDeps): Promise<SponsorProbe> {
  const started = deps.now();
  try {
    const keypair = sponsorKeypair(deps.env);
    if (!keypair) return { ok: false, latencyMs: null, canPay: false, detail: "Patrocinador no configurado en este servidor" };
    const acc = await loadAccount(deps, TESTNET_HORIZON, keypair.publicKey());
    const latencyMs = deps.now() - started;
    if (!acc) {
      return { ok: false, latencyMs, canPay: null, detail: "La cuenta no existe en testnet (se crea con Friendbot en el siguiente envío)" };
    }
    const xlm = xlmBalance(acc);
    if (!Number.isFinite(xlm)) return { ok: false, latencyMs, canPay: null, detail: "Horizon no devolvió un saldo válido" };
    const amount = `${Math.floor(xlm).toLocaleString("en-US")} XLM`;
    if (xlm >= SPONSOR_MIN_XLM) return { ok: true, latencyMs, canPay: true, detail: amount };
    return xlm >= SPONSOR_STOP_XLM
      ? { ok: false, latencyMs, canPay: true, detail: `${amount} (menos de ${SPONSOR_MIN_XLM.toLocaleString("en-US")} XLM: sigue pagando e intenta recargarse en el siguiente envío)` }
      : { ok: false, latencyMs, canPay: false, detail: `${amount} (menos de ${SPONSOR_STOP_XLM} XLM: los envíos responden sponsor_low)` };
  } catch (err) {
    return { ok: false, latencyMs: deps.now() - started, canPay: null, detail: upstreamMessage(err) };
  }
}

async function loadStatus(): Promise<StatusReport> {
  const [mainnet, testnet, rpc, friendbot, fxPrimary, fxFallback, treasury, sponsorProbe] = await Promise.all([
    getLedgerSnapshot("mainnet").then(fromLedger),
    getLedgerSnapshot("testnet").then(fromLedger),
    probeRpcTestnet(),
    probeFriendbot(),
    probeFx(probeFxPrimary),
    probeFx(probeFxFallback),
    probeTreasury(),
    probeSponsor(),
  ]);
  const { canPay: sponsorCanPay, ...sponsor } = sponsorProbe;

  const components: StatusComponent[] = [
    { id: "horizon_mainnet", name: "Horizon mainnet", ...mainnet },
    { id: "horizon_testnet", name: "Horizon testnet", ...testnet },
    { id: "rpc_testnet", name: "Stellar RPC testnet", ...rpc },
    { id: "friendbot", name: "Friendbot (testnet)", ...friendbot },
    { id: "fx_primary", name: "Tipo de cambio (open.er-api.com)", ...fxPrimary },
    { id: "fx_fallback", name: "Tipo de cambio de respaldo (Frankfurter)", ...fxFallback },
    { id: "treasury", name: "Testnet treasury (hot account)", ...treasury },
    { id: "sponsor", name: "Patrocinador de comisiones (testnet)", ...sponsor },
  ];

  // El tipo de cambio cuenta como sano si al menos una fuente responde.
  const fxOk = fxPrimary.ok || fxFallback.ok;
  // El patrocinador solo tumba el estado general si de verdad ya no puede pagar. Con saldo bajo sigue pagando, y si su
  // saldo no se pudo leer, la falla de Horizon ya se ve en horizon_testnet: en ambos casos queda como aviso.
  const core = components.filter((c) => !c.id.startsWith("fx_") && c.id !== "sponsor");
  const ok = core.every((c) => c.ok) && fxOk && sponsorCanPay !== false;
  return { ok, checkedAt: new Date().toISOString(), components };
}

/** Estado de los servicios externos (caché de 20 s). */
export function getStatus(): Promise<StatusReport> {
  return cached("status", 20_000, loadStatus);
}
