/** Fecha AAMMDD -> "AAAA-MM-DD" si existe en el calendario, o null. */
export function ymdFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Año de dos dígitos -> cuatro dígitos para RFC: si el año cae en el futuro
 * respecto a hoy se asume el siglo pasado.
 */
export function expandYear(yy: number, now = new Date()): number {
  const current = now.getUTCFullYear();
  const candidate = 2000 + yy;
  return candidate > current ? 1900 + yy : candidate;
}

export function isFuture(isoDate: string, now = new Date()): boolean {
  return isoDate > now.toISOString().slice(0, 10);
}
