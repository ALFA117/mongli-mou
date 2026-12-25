/**
 * Lee un monto escrito a mano. La coma solo vale como separador de miles bien puesto (1,000 · 12,345.67): en otro caso
 * no se adivina, porque «50,50» puede ser 50.50 o 5,050 y aquí se mueve dinero.
 */
export type MontoLeido = { ok: true; valor: string } | { ok: false; motivo: "vacio" | "coma" | "formato" };

const MILES = /^\d{1,3}(,\d{3})+(\.\d*)?$/;
const SIMPLE = /^(\d+(\.\d*)?|\.\d+)$/;

export function leerMonto(raw: string): MontoLeido {
  const t = raw.trim().replace(/^\$\s*/, "");
  if (t === "") return { ok: false, motivo: "vacio" };
  if (t.includes(",")) return MILES.test(t) ? { ok: true, valor: limpiar(t.replaceAll(",", "")) } : { ok: false, motivo: "coma" };
  return SIMPLE.test(t) ? { ok: true, valor: limpiar(t) } : { ok: false, motivo: "formato" };
}

/** «50.» → «50», «.5» → «0.5». */
function limpiar(t: string): string {
  const s = t.endsWith(".") ? t.slice(0, -1) : t;
  return s.startsWith(".") ? `0${s}` : s;
}
