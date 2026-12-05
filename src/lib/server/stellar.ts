import { Address, xdr } from "@stellar/stellar-sdk";
import { cached } from "./cache";
import { fetchJson, fetchTimed, upstreamMessage, UpstreamError } from "./http";

/** Servicios públicos de Stellar (sin llave). */
export const HORIZON = {
  mainnet: "https://horizon.stellar.org",
  testnet: "https://horizon-testnet.stellar.org",
} as const;
export const RPC_TESTNET = "https://soroban-testnet.stellar.org";
export const FRIENDBOT = "https://friendbot.stellar.org";

/** USDC de Circle en mainnet. */
export const USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

export type Network = keyof typeof HORIZON;

export function isNetwork(v: unknown): v is Network {
  return v === "mainnet" || v === "testnet";
}

/* ------------------------------------------------------------------ */
/* Estado de la red                                                    */
/* ------------------------------------------------------------------ */

export type NetworkSnapshot =
  | {
      ok: true;
      ledger: number;
      closedAt: string;
      protocol: number;
      baseFeeStroops: number;
      baseReserveXlm: number;
      latencyMs: number;
    }
  | { ok: false; error: string; latencyMs: number | null };

type HorizonLedgers = {
  _embedded: {
    records: {
      sequence: number;
      closed_at: string;
      protocol_version: number;
      base_fee_in_stroops: number;
      base_reserve_in_stroops: number;
    }[];
  };
};

async function loadLedger(network: Network): Promise<NetworkSnapshot> {
  try {
    const { data, latencyMs } = await fetchJson<HorizonLedgers>(
      `${HORIZON[network]}/ledgers?order=desc&limit=1`,
    );
    const l = data._embedded?.records?.[0];
    if (!l) return { ok: false, error: "Horizon no devolvió ledgers", latencyMs };
    return {
      ok: true,
      ledger: l.sequence,
      closedAt: l.closed_at,
      protocol: l.protocol_version,
      baseFeeStroops: l.base_fee_in_stroops,
      baseReserveXlm: l.base_reserve_in_stroops / 10_000_000,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      error: `Horizon ${network}: ${upstreamMessage(err)}`,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
    };
  }
}

/** Último ledger de la red (caché de 10 s). */
export function getLedgerSnapshot(network: Network): Promise<NetworkSnapshot> {
  return cached(`ledger:${network}`, 10_000, () => loadLedger(network));
}

/* ------------------------------------------------------------------ */
/* Existencia de cuentas y contratos                                   */
/* ------------------------------------------------------------------ */

/** true si la cuenta G existe, false si Horizon responde 404, null si no se pudo saber. */
export async function accountExists(accountId: string, network: Network): Promise<boolean | null> {
  try {
    const { response } = await fetchTimed(`${HORIZON[network]}/accounts/${encodeURIComponent(accountId)}`);
    if (response.status === 200) return true;
    if (response.status === 404) return false;
    return null;
  } catch {
    return null;
  }
}

type RpcResponse<T> = { jsonrpc: "2.0"; id: number; result?: T; error?: { code: number; message: string } };

export async function rpcCall<T>(method: string, params?: unknown): Promise<{ result: T; latencyMs: number }> {
  const { data, latencyMs } = await fetchJson<RpcResponse<T>>(RPC_TESTNET, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params === undefined ? {} : { params }) }),
  });
  if (data.error || data.result === undefined) {
    throw new UpstreamError(data.error?.message ?? "Respuesta RPC sin resultado", null, latencyMs);
  }
  return { result: data.result, latencyMs };
}

/**
 * Existencia de un contrato C en testnet: busca su instancia con
 * getLedgerEntries. En mainnet no hay RPC público de la SDF: devuelve null.
 */
export async function contractExists(contractId: string, network: Network): Promise<boolean | null> {
  if (network !== "testnet") return null;
  try {
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(contractId).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const { result } = await rpcCall<{ entries?: unknown[] | null }>("getLedgerEntries", {
      keys: [key.toXDR("base64")],
    });
    return Array.isArray(result.entries) && result.entries.length > 0;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Salud de servicios                                                  */
/* ------------------------------------------------------------------ */

export type Probe = { ok: boolean; latencyMs: number | null; detail: string };

export async function probeRpcTestnet(): Promise<Probe> {
  try {
    const { result, latencyMs } = await rpcCall<{ status: string; latestLedger?: number }>("getHealth");
    const healthy = result.status === "healthy";
    return {
      ok: healthy,
      latencyMs,
      detail: healthy
        ? `Saludable · ledger ${result.latestLedger ?? "?"}`
        : `Estado «${result.status}»`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
      detail: upstreamMessage(err),
    };
  }
}

/** Friendbot sin fondear nada: un GET sin addr responde 400 si el servicio está vivo. */
export async function probeFriendbot(): Promise<Probe> {
  try {
    const { response, latencyMs } = await fetchTimed(`${FRIENDBOT}/`);
    await response.body?.cancel();
    const ok = response.status < 500;
    return {
      ok,
      latencyMs,
      detail: ok ? `Responde (HTTP ${response.status}, sin fondear)` : `Respondió HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: err instanceof UpstreamError ? err.latencyMs : null,
      detail: upstreamMessage(err),
    };
  }
}

/* ------------------------------------------------------------------ */
/* Precio en el DEX (SDEX) de mainnet                                  */
/* ------------------------------------------------------------------ */

type StrictSendPaths = {
  _embedded: { records: { source_amount: string; destination_amount: string; path: unknown[] }[] };
};

export type DexPrice = { xlmPerUsdc: number; xlmOut: number; usdcIn: number; at: string };

/**
 * Cuántos XLM entrega el DEX de mainnet por `usdcAmount` USDC (strict-send,
 * mejor ruta). Caché de 15 s por monto redondeado a centavos.
 */
export function getDexUsdcToXlm(usdcAmount: number): Promise<DexPrice> {
  const amount = Math.max(0.01, Math.round(usdcAmount * 100) / 100).toFixed(2);
  return cached(`dex:usdc-xlm:${amount}`, 15_000, async () => {
    const params = new URLSearchParams({
      source_asset_type: "credit_alphanum4",
      source_asset_code: "USDC",
      source_asset_issuer: USDC_ISSUER,
      source_amount: amount,
      destination_assets: "native",
    });
    const { data } = await fetchJson<StrictSendPaths>(`${HORIZON.mainnet}/paths/strict-send?${params}`);
    const records = data._embedded?.records ?? [];
    if (records.length === 0) throw new UpstreamError("El DEX no encontró ruta USDC→XLM", 200, 0);
    const best = records.reduce((a, b) => (Number(b.destination_amount) > Number(a.destination_amount) ? b : a));
    const xlmOut = Number(best.destination_amount);
    const usdcIn = Number(best.source_amount);
    return { xlmPerUsdc: xlmOut / usdcIn, xlmOut, usdcIn, at: new Date().toISOString() };
  });
}
