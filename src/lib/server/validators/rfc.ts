import { expandYear, isFuture, ymdFromParts } from "./dates";
import { normalizeIdText } from "./texto";

/**
 * RFC del SAT.
 * - Persona física: 13 caracteres = 4 letras + AAMMDD + homoclave (2) + dígito.
 * - Persona moral: 12 caracteres = 3 letras + AAMMDD + homoclave (2) + dígito.
 * Dígito verificador (algoritmo del SAT): diccionario
 * "0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ" (valor = posición); a la moral se
 * le antepone un espacio para tener 12 posiciones; suma de valor·(13 − i) para
 * i = 0..11; r = suma mod 11; dígito = 0 si r = 0, «A» si 11 − r = 10, si no 11 − r.
 */

const DICT = "0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ";

const RE_FISICA = /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{2}[0-9A]$/;
const RE_MORAL = /^[A-ZÑ&]{3}\d{6}[A-Z0-9]{2}[0-9A]$/;

/** RFC genéricos que el SAT acepta en facturas: público en general y extranjeros. */
export const GENERIC_RFCS = new Set(["XAXX010101000", "XEXX010101000"]);

/** NFC, sin invisibles, espacios ni guiones, y mayúsculas solo en a-z/ñ (ver texto.ts). */
export function normalizeRfc(input: string): string {
  return normalizeIdText(input);
}

/** Recibe los 11 (moral) o 12 (física) primeros caracteres. */
export function rfcCheckDigit(withoutDigit: string): string | null {
  const base = withoutDigit.length === 11 ? ` ${withoutDigit}` : withoutDigit;
  if (base.length !== 12) return null;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const v = DICT.indexOf(base[i]);
    if (v < 0) return null;
    sum += v * (13 - i);
  }
  const r = sum % 11;
  if (r === 0) return "0";
  const d = 11 - r;
  return d === 10 ? "A" : String(d);
}

export type RfcResult = {
  ok: boolean;
  rfc: string;
  type: "fisica" | "moral" | null;
  checks: { format: boolean; date: boolean; checkDigit: boolean };
  birthOrIncorporation: string | null;
};

export function validateRfc(input: string, now = new Date()): RfcResult {
  const rfc = normalizeRfc(input);
  const type: RfcResult["type"] = rfc.length === 13 ? "fisica" : rfc.length === 12 ? "moral" : null;
  const format = type === "fisica" ? RE_FISICA.test(rfc) : type === "moral" ? RE_MORAL.test(rfc) : false;

  let date: string | null = null;
  if (format && type) {
    const off = type === "fisica" ? 4 : 3;
    const yy = Number(rfc.slice(off, off + 2));
    const mm = Number(rfc.slice(off + 2, off + 4));
    const dd = Number(rfc.slice(off + 4, off + 6));
    // Siglo: 20xx salvo que la fecha caiga en el futuro (año o día); entonces 19xx.
    // Así 261220 hoy (dic-2026) es 1926-12-20 y no una fecha imposible.
    const year = expandYear(yy, now);
    date = ymdFromParts(year, mm, dd);
    if (date && isFuture(date, now) && year >= 2000) date = ymdFromParts(year - 100, mm, dd);
    if (date && isFuture(date, now)) date = null;
  }

  let checkDigit = false;
  if (format) {
    const expected = rfcCheckDigit(rfc.slice(0, -1));
    checkDigit = (expected !== null && expected === rfc.slice(-1)) || GENERIC_RFCS.has(rfc);
  }

  return {
    ok: format && date !== null && checkDigit,
    rfc,
    type,
    checks: { format, date: date !== null, checkDigit },
    birthOrIncorporation: date,
  };
}
