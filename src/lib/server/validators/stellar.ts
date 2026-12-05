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

const defaultDeps: ExistenceDeps = { account: accountExists, contract: contractExists };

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
