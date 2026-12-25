import { isFuture, ymdFromParts } from "./dates";
import { normalizeIdText } from "./texto";

/**
 * CURP (RENAPO), 18 caracteres:
 *  1-4 letras del nombre · 5-10 AAMMDD · 11 sexo (H, M o X) · 12-13 entidad
 *  14-16 consonantes internas · 17 diferenciador (dígito si nació antes de
 *  2000, letra desde 2000) · 18 dígito verificador.
 * Dígito verificador: diccionario "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";
 * suma de valor·(18 − i) para i = 0..16; dígito = (10 − suma mod 10) mod 10.
 */

const DICT = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

export const CURP_STATES: Readonly<Record<string, string>> = {
  AS: "Aguascalientes",
  BC: "Baja California",
  BS: "Baja California Sur",
  CC: "Campeche",
  CL: "Coahuila",
  CM: "Colima",
  CS: "Chiapas",
  CH: "Chihuahua",
  DF: "Ciudad de México",
  DG: "Durango",
  GT: "Guanajuato",
  GR: "Guerrero",
  HG: "Hidalgo",
  JC: "Jalisco",
  MC: "Estado de México",
  MN: "Michoacán",
  MS: "Morelos",
  NT: "Nayarit",
  NL: "Nuevo León",
  OC: "Oaxaca",
  PL: "Puebla",
  QT: "Querétaro",
  QR: "Quintana Roo",
  SP: "San Luis Potosí",
  SL: "Sinaloa",
  SR: "Sonora",
  TC: "Tabasco",
  TS: "Tamaulipas",
  TL: "Tlaxcala",
  VZ: "Veracruz",
  YN: "Yucatán",
  ZS: "Zacatecas",
  NE: "Nacido en el extranjero",
};

const RE_CURP = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HMX][A-Z]{2}[B-DF-HJ-NP-TV-ZÑ]{3}[0-9A-Z]\d$/;

/** NFC, sin invisibles, espacios ni guiones, y mayúsculas solo en a-z/ñ (ver texto.ts). */
export function normalizeCurp(input: string): string {
  return normalizeIdText(input);
}

/** Recibe los 17 primeros caracteres. */
export function curpCheckDigit(first17: string): number | null {
  if (first17.length !== 17) return null;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const v = DICT.indexOf(first17[i]);
    if (v < 0) return null;
    sum += v * (18 - i);
  }
  return (10 - (sum % 10)) % 10;
}

export type CurpResult = {
  ok: boolean;
  curp: string;
  checks: { format: boolean; date: boolean; state: boolean; checkDigit: boolean };
  data: { birthdate: string | null; sex: "H" | "M" | "X" | null; state: string | null };
};

export function validateCurp(input: string, now = new Date()): CurpResult {
  const curp = normalizeCurp(input);
  const format = curp.length === 18 && RE_CURP.test(curp);

  let birthdate: string | null = null;
  let sex: CurpResult["data"]["sex"] = null;
  let stateName: string | null = null;
  let checkDigit = false;

  if (format) {
    const yy = Number(curp.slice(4, 6));
    const mm = Number(curp.slice(6, 8));
    const dd = Number(curp.slice(8, 10));
    const century = /\d/.test(curp[16]) ? 1900 : 2000;
    birthdate = ymdFromParts(century + yy, mm, dd);
    if (birthdate && isFuture(birthdate, now)) birthdate = null;

    sex = curp[10] as "H" | "M" | "X";
    stateName = CURP_STATES[curp.slice(11, 13)] ?? null;

    const expected = curpCheckDigit(curp.slice(0, 17));
    checkDigit = expected !== null && expected === Number(curp[17]);
  }

  return {
    ok: format && birthdate !== null && stateName !== null && checkDigit,
    curp,
    checks: { format, date: birthdate !== null, state: stateName !== null, checkDigit },
    data: { birthdate, sex, state: stateName },
  };
}
