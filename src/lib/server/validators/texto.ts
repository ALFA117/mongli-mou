/**
 * Limpieza común de claves oficiales (CURP, RFC) antes de validarlas.
 * - NFC: una «Ñ» copiada de un PDF o de macOS suele venir descompuesta (N + U+0303) y mediría un carácter más.
 * - Quita caracteres invisibles (ancho cero, guion suave, marcas de dirección, BOM) y cualquier espacio Unicode.
 * - Quita guiones, también los tipográficos (‐ ‑ ‒ – — ― −).
 * - Solo pasa a mayúsculas a-z y ñ: «ı» o «ß» se quedan como están y el formato las rechaza
 *   (toUpperCase las convertiría en «I» o «SS» sin avisar).
 */

const INVISIBLES = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const ESPACIOS_Y_GUIONES = /[\s\u2010-\u2015\u2212-]/g;

export function normalizeIdText(input: string): string {
  return input
    .normalize("NFC")
    .replace(INVISIBLES, "")
    .replace(ESPACIOS_Y_GUIONES, "")
    .replace(/[a-zñ]/g, (c) => c.toUpperCase());
}
