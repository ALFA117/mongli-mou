import { bankByCode } from "./banks";

/**
 * CLABE (Clave Bancaria Estandarizada), 18 dígitos:
 *   3 banco · 3 plaza · 11 cuenta · 1 dígito de control.
 * Dígito de control (Banxico): pesos 3,7,1 repetidos sobre los 17 primeros
 * dígitos; se suma (d·p mod 10) y el control es (10 − suma mod 10) mod 10.
 */

const WEIGHTS = [3, 7, 1];

export function normalizeClabe(input: string): string {
  return input.replace(/[\s-]/g, "");
}

export function isClabeShape(clabe: string): boolean {
  return /^\d{18}$/.test(clabe);
}

/** Dígito de control para los 17 primeros dígitos. */
export function clabeCheckDigit(first17: string): number {
  if (!/^\d{17}$/.test(first17)) throw new Error("Se esperaban 17 dígitos");
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += (Number(first17[i]) * WEIGHTS[i % 3]) % 10;
  }
  return (10 - (sum % 10)) % 10;
}

export type ClabeResult = {
  ok: boolean;
  clabe: string;
  bank: { code: string; name: string } | null;
  plaza: string;
  account: string;
  checkDigit: { expected: number; got: number };
};

/** Requiere 18 dígitos (llama antes a isClabeShape). */
export function validateClabe(input: string): ClabeResult {
  const clabe = normalizeClabe(input);
  if (!isClabeShape(clabe)) throw new Error("La CLABE debe tener 18 dígitos");
  const expected = clabeCheckDigit(clabe.slice(0, 17));
  const got = Number(clabe[17]);
  const bank = bankByCode(clabe.slice(0, 3));
  return {
    ok: expected === got && bank !== null,
    clabe,
    bank,
    plaza: clabe.slice(3, 6),
    account: clabe.slice(6, 17),
    checkDigit: { expected, got },
  };
}

/** Arma una CLABE válida (útil en pruebas y ejemplos). */
export function buildClabe(bank: string, plaza: string, account: string): string {
  const first17 = bank.padStart(3, "0") + plaza.padStart(3, "0") + account.padStart(11, "0");
  return first17 + String(clabeCheckDigit(first17));
}
