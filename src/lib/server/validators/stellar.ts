import { MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import { accountExists, contractExists, type Network } from "../stellar";

/**
 * Direcciones Stellar (StrKey, base32 con CRC16):
 *  G… cuenta clásica (ed25519), M… cuenta muxed (G + id de 64 bits), C… contrato Soroban.
 */

export type StellarKind = "G" | "C" | "M";

export function normalizeStellarAddress(input: string): string {
  return input.trim().toUpperCase();
}

/** Tipo de dirección si la StrKey es válida (checksum incluido), o null. */
export function stellarKind(address: string): StellarKind | null {
  if (StrKey.isValidEd25519PublicKey(address)) return "G";
  if (StrKey.isValidMed25519PublicKey(address)) return "M";
  if (StrKey.isValidContract(address)) return "C";
  return null;
}

/** Cuenta G que respalda una dirección M. */
export function baseAccountOfMuxed(address: string): string {
  return MuxedAccount.fromAddress(address, "0").baseAccount().accountId();
}

export type StellarResult = {
  ok: boolean;
  address: string;
  kind: StellarKind | null;
  valid: boolean;
  exists: boolean | null;
  network: Network;
};

export type ExistenceDeps = {
  account: (id: string, network: Network) => Promise<boolean | null>;
  contract: (id: string, network: Network) => Promise<boolean | null>;
};

/** Cuánto se recuerda que una cuenta o contrato existe (casi nunca deja de existir). */
export const EXISTS_TTL_MS = 60_000;
/** Cuánto se recuerda que NO existe: corto, porque alguien puede estar fondeándola en este momento. */
export const MISSING_TTL_MS = 10_000;
const EXISTENCE_CACHE_MAX = 5_000;

/**
 * Envuelve las consultas de existencia con una caché corta por red y dirección (positiva EXISTS_TTL_MS, negativa
 * MISSING_TTL_MS) y comparte la consulta en curso. «No se pudo saber» (null) no se guarda. Así repetir /verify/stellar
 * con la misma dirección no vuelve a consultar Horizon o el RPC en cada petición.
 */
export function cachedExistence(deps: ExistenceDeps, now: () => number = Date.now): ExistenceDeps {
  const cache = new Map<string, { value: boolean; until: number }>();
  const inflight = new Map<string, Promise<boolean | null>>();
  const wrap =
    (kind: "account" | "contract", load: ExistenceDeps["account"]) =>
    (id: string, network: Network): Promise<boolean | null> => {
      const key = `${kind}:${network}:${id}`;
      const hit = cache.get(key);
      if (hit && hit.until > now()) return Promise.resolve(hit.value);
      if (hit) cache.delete(key);
      const running = inflight.get(key);
      if (running) return running;
      const p = load(id, network)
        .then((value) => {
          if (value !== null) {
            if (cache.size >= EXISTENCE_CACHE_MAX) {
              const oldest = cache.keys().next().value;
              if (oldest !== undefined) cache.delete(oldest);
            }
            cache.set(key, { value, until: now() + (value ? EXISTS_TTL_MS : MISSING_TTL_MS) });
          }
          return value;
        })
        .finally(() => inflight.delete(key));
      inflight.set(key, p);
      return p;
    };
  return { account: wrap("account", deps.account), contract: wrap("contract", deps.contract) };
}

const defaultDeps: ExistenceDeps = cachedExistence({ account: accountExists, contract: contractExists });

/**
 * ok = dirección válida y, si se pudo consultar, existente en la red.
 * exists = null cuando no se pudo saber (red caída o C en mainnet sin RPC público).
 */
export async function verifyStellarAddress(
  input: string,
  network: Network,
  deps: ExistenceDeps = defaultDeps,
): Promise<StellarResult> {
  const address = normalizeStellarAddress(input);
  const kind = stellarKind(address);
  if (!kind) return { ok: false, address, kind: null, valid: false, exists: null, network };

  let exists: boolean | null;
  if (kind === "G") exists = await deps.account(address, network);
  else if (kind === "M") exists = await deps.account(baseAccountOfMuxed(address), network);
  else exists = await deps.contract(address, network);

  return { ok: exists !== false, address, kind, valid: true, exists, network };
}
