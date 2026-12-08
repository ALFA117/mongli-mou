"use client";

import { Check, Minus, X } from "lucide-react";
import { COMPARISON, type Cell } from "@/lib/content";
import { Section } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";

const ICON = {
  si: { Icon: Check, cls: "bg-accent-soft text-accent-fg", label: "Sí" },
  parcial: { Icon: Minus, cls: "bg-gold-soft text-gold", label: "Parcial" },
  no: { Icon: X, cls: "bg-danger-soft text-danger", label: "No" },
};

/* Qué significa cada marca en la columna de Mongli.mou. Siempre a la vista: dice qué está simulado. */
const LEYENDA = [
  { v: "si" as const, t: "ya lo puedes probar hoy en la beta (testnet)" },
  { v: "parcial" as const, t: "funciona a medias o con partes simuladas" },
  { v: "no" as const, t: "planeado, todavía no existe" },
];

function Marca({ v }: { v: Cell["v"] }) {
  const { Icon, cls, label } = ICON[v];
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-full ${cls}`}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function CellView({ c, strong }: { c: Cell; strong?: boolean }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5">
        <Marca v={c.v} />
      </span>
      <span className={`text-sm ${strong ? "text-ink" : "text-muted"}`}>{c.note}</span>
    </div>
  );
}

/* Solo se usa en /comparativa, bajo un PageHero con el mismo título: aquí no se repite el encabezado grande. */
export function Comparison() {
  return (
    <Section id="comparativa" className="pt-4 md:pt-6">
      <h2 className="text-h3 text-ink">Mongli.mou frente a Accesly y Pollar</h2>
      <p className="mt-1.5 max-w-3xl text-sm text-muted">
        La columna de Mongli.mou es lo que entrega la beta; aún no está en producción. En esa columna, cada marca significa:
      </p>
      <ul aria-label="Qué significa cada marca en la columna de Mongli.mou" className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        {LEYENDA.map((l) => (
          <li key={l.v} className="flex items-center gap-2">
            <Marca v={l.v} />
            <span>
              <strong className="font-semibold text-ink">{ICON[l.v].label}:</strong> {l.t}
            </span>
          </li>
        ))}
      </ul>

      {/* Escritorio: tabla */}
      <Reveal className="mt-6 hidden overflow-hidden rounded-3xl border border-line bg-surface/80 shadow-2 backdrop-blur-md md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Comparativa de Mongli.mou con Accesly y Pollar</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="w-[24%] px-4 py-3 text-sm font-semibold text-subtle">Función</th>
              <th scope="col" className="relative w-[26%] bg-accent-soft px-4 py-3">
                <span className="font-display text-lg font-bold text-ink">Mongli<span className="text-accent-fg">.mou</span></span>
                <span className="ml-2 rounded-full bg-accent px-2 py-0.5 font-mono text-xs font-semibold text-accent-ink">beta</span>
              </th>
              <th scope="col" className="w-[25%] px-4 py-3 font-display text-lg font-bold text-ink">Accesly</th>
              <th scope="col" className="w-[25%] px-4 py-3 font-display text-lg font-bold text-ink">Pollar</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map((r) => (
              <tr key={r.feature} className="border-b border-line transition-colors last:border-0 hover:bg-surface-2/60">
                <th scope="row" className="px-4 py-3.5 align-top text-[15px] font-semibold text-ink">{r.feature}</th>
                <td className="bg-accent-soft/60 px-4 py-3.5 align-top"><CellView c={r.mongli} strong /></td>
                <td className="px-4 py-3.5 align-top"><CellView c={r.accesly} /></td>
                <td className="px-4 py-3.5 align-top"><CellView c={r.pollar} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Reveal>

      {/* Móvil: una tarjeta por función. La marca y la nota de Mongli.mou siempre a la vista (dicen qué está simulado);
          las marcas de Accesly y Pollar van en el renglón que abre sus notas, así se comparan de un vistazo sin otra fila. */}
      <StaggerGroup className="mt-5 grid gap-2.5 md:hidden">
        {COMPARISON.map((r) => (
          <StaggerItem key={r.feature} className="rounded-2xl border border-line bg-surface/80 px-4 pb-1 pt-3.5 backdrop-blur-md">
            <p className="font-semibold text-ink">{r.feature}</p>
            <div className="mt-2 flex items-start gap-2.5 rounded-lg bg-accent-soft/60 p-2.5">
              <Marca v={r.mongli.v} />
              <p className="text-sm text-ink">
                <strong className="font-semibold text-accent-fg">Mongli.mou:</strong> {r.mongli.note}
              </p>
            </div>
            <Detalle
              resumen={
                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="sr-only">Ver notas de</span>
                  Accesly <Marca v={r.accesly.v} />
                  <span aria-hidden className="px-0.5 text-subtle">·</span>
                  Pollar <Marca v={r.pollar.v} />
                </span>
              }
              className="mt-0.5"
            >
              <div className="space-y-2">
                <p>
                  <strong className="font-semibold text-ink">Accesly:</strong> {r.accesly.note}
                </p>
                <p>
                  <strong className="font-semibold text-ink">Pollar:</strong> {r.pollar.note}
                </p>
              </div>
            </Detalle>
          </StaggerItem>
        ))}
      </StaggerGroup>
      <Detalle resumen="Fuentes" className="mt-4">
        Repos públicos, npm, docs y páginas del Stellar Community Fund. Detalle y enlaces en docs/investigacion del repositorio.
      </Detalle>
    </Section>
  );
}
