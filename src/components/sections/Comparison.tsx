"use client";

import { Check, Minus, X } from "lucide-react";
import { COMPARISON, type Cell } from "@/lib/content";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

const ICON = {
  si: { Icon: Check, cls: "bg-accent-soft text-accent-fg", label: "Sí" },
  parcial: { Icon: Minus, cls: "bg-gold-soft text-gold", label: "Parcial" },
  no: { Icon: X, cls: "bg-danger-soft text-danger", label: "No" },
};

function CellView({ c, strong }: { c: Cell; strong?: boolean }) {
  const { Icon, cls, label } = ICON[c.v];
  return (
    <div className="flex items-start gap-2.5">
      <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${cls}`}>
        <Icon className="size-3.5" aria-hidden />
        <span className="sr-only">{label}</span>
      </span>
      <span className={`text-sm ${strong ? "text-ink" : "text-muted"}`}>{c.note}</span>
    </div>
  );
}

export function Comparison() {
  return (
    <Section id="comparativa">
      <SectionHead
        eyebrow="Comparativa honesta"
        title="Lo que ya existe en Stellar, y el hueco que llenamos."
        lead="Revisamos el código, la documentación y las rondas del SCF de Accesly y Pollar (diciembre de 2026). La columna de Mongli.mou es lo que entrega la beta; aún no está en producción."
      />

      {/* Escritorio: tabla */}
      <Reveal className="hidden overflow-hidden rounded-3xl border border-line bg-surface/80 shadow-2 backdrop-blur-md md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">Comparativa de Mongli.mou con Accesly y Pollar</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="w-[24%] p-5 text-sm font-semibold text-subtle">Función</th>
              <th scope="col" className="relative w-[26%] bg-accent-soft p-5">
                <span className="font-display text-lg font-bold text-ink">Mongli<span className="text-accent-fg">.mou</span></span>
                <span className="ml-2 rounded-full bg-accent px-2 py-0.5 font-mono text-xs font-semibold text-accent-ink">beta</span>
              </th>
              <th scope="col" className="w-[25%] p-5 font-display text-lg font-bold text-ink">Accesly</th>
              <th scope="col" className="w-[25%] p-5 font-display text-lg font-bold text-ink">Pollar</th>
            </tr>
          </thead>
          <tbody>
            {COMPARISON.map((r) => (
              <tr key={r.feature} className="border-b border-line transition-colors last:border-0 hover:bg-surface-2/60">
                <th scope="row" className="p-5 align-top text-[15px] font-semibold text-ink">{r.feature}</th>
                <td className="bg-accent-soft/60 p-5 align-top"><CellView c={r.mongli} strong /></td>
                <td className="p-5 align-top"><CellView c={r.accesly} /></td>
                <td className="p-5 align-top"><CellView c={r.pollar} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Reveal>

      {/* Móvil: tarjetas */}
      <StaggerGroup className="grid gap-3 md:hidden">
        {COMPARISON.map((r) => (
          <StaggerItem key={r.feature} className="rounded-2xl border border-line bg-surface/80 p-4 backdrop-blur-md">
            <p className="mb-3 font-semibold text-ink">{r.feature}</p>
            <dl className="space-y-3">
              {([
                ["Mongli.mou", r.mongli],
                ["Accesly", r.accesly],
                ["Pollar", r.pollar],
              ] as const).map(([name, c]) => (
                <div key={name}>
                  <dt className={`text-eyebrow mb-1 ${name === "Mongli.mou" ? "text-accent-fg" : "text-subtle"}`}>{name}</dt>
                  <dd><CellView c={c} strong={name === "Mongli.mou"} /></dd>
                </div>
              ))}
            </dl>
          </StaggerItem>
        ))}
      </StaggerGroup>
      <p className="mt-4 text-xs text-subtle">
        Fuentes: repos públicos, npm, docs y páginas del Stellar Community Fund. Detalle y enlaces en docs/investigacion del repositorio.
      </p>
    </Section>
  );
}
