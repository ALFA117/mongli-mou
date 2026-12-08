"use client";

import { ArrowUpRight, Check, Minus, X } from "lucide-react";
import { COMPARISON, type Cell } from "@/lib/content";
import { Section } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";
import { useLang } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";
import { REPO_URL } from "@/lib/site";

const ICON = {
  si: { Icon: Check, cls: "bg-accent-soft text-accent-fg", label: { es: "Sí", en: "Yes" } },
  parcial: { Icon: Minus, cls: "bg-gold-soft text-gold", label: { es: "Parcial", en: "Partial" } },
  no: { Icon: X, cls: "bg-danger-soft text-danger", label: { es: "No", en: "No" } },
};

/* Qué significa cada marca en la columna de Mongli.mou. Siempre a la vista: dice qué está simulado. */
const LEYENDA = [
  { v: "si" as const, t: { es: "ya lo puedes probar hoy en la beta (testnet)", en: "you can try it today in the beta (testnet)" } },
  { v: "parcial" as const, t: { es: "funciona a medias o con partes simuladas", en: "works partly, or with simulated parts" } },
  { v: "no" as const, t: { es: "planeado, todavía no existe", en: "planned, doesn't exist yet" } },
];

const TEXTO = {
  es: {
    h2: "Mongli.mou frente a Accesly y Pollar",
    intro: "La columna de Mongli.mou es lo que entrega la beta; aún no está en producción. En esa columna, cada marca significa:",
    leyenda: "Qué significa cada marca en la columna de Mongli.mou",
    caption: "Comparativa de Mongli.mou con Accesly y Pollar",
    funcion: "Función",
    verNotas: "Ver notas de",
    fuentes: "Fuentes",
    fuentesTxt: "Repos públicos, npm, docs y páginas del Stellar Community Fund. Detalle y enlaces en",
    fuentesEnlace: "docs/investigacion del repositorio",
    fuentesSinRepo: "docs/investigacion del repositorio.",
    nuevaPestana: "(se abre en otra pestaña)",
  },
  en: {
    h2: "Mongli.mou vs. Accesly and Pollar",
    intro: "The Mongli.mou column is what the beta delivers; it's not in production yet. In that column, each mark means:",
    leyenda: "What each mark means in the Mongli.mou column",
    caption: "Comparison of Mongli.mou with Accesly and Pollar",
    funcion: "Feature",
    verNotas: "Show notes for",
    fuentes: "Sources",
    fuentesTxt: "Public repos, npm, docs and Stellar Community Fund pages. Details and links in",
    fuentesEnlace: "the repository's docs/investigacion folder",
    fuentesSinRepo: "the repository's docs/investigacion folder.",
    nuevaPestana: "(opens in a new tab)",
  },
} satisfies Record<Lang, Record<string, string>>;

function Marca({ v }: { v: Cell["v"] }) {
  const lang = useLang();
  const { Icon, cls } = ICON[v];
  const label = ICON[v].label[lang];
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-full ${cls}`}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function CellView({ c, strong }: { c: Cell; strong?: boolean }) {
  const lang = useLang();
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5">
        <Marca v={c.v} />
      </span>
      <span className={`text-sm ${strong ? "text-ink" : "text-muted"}`}>{c.note[lang]}</span>
    </div>
  );
}

/* Solo se usa en /comparativa, bajo un PageHero con el mismo título: aquí no se repite el encabezado grande. */
export function Comparison() {
  const lang = useLang();
  const x = TEXTO[lang];
  return (
    <Section id="comparativa" className="pt-4 md:pt-6">
      <h2 className="text-h3 text-ink">{x.h2}</h2>
      <p className="mt-1.5 max-w-3xl text-sm text-muted">{x.intro}</p>
      <ul aria-label={x.leyenda} className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        {LEYENDA.map((l) => (
          <li key={l.v} className="flex items-center gap-2">
            <Marca v={l.v} />
            <span>
              <strong className="font-semibold text-ink">{ICON[l.v].label[lang]}:</strong> {l.t[lang]}
            </span>
          </li>
        ))}
      </ul>

      {/* Escritorio: tabla */}
      <Reveal className="mt-6 hidden overflow-hidden rounded-3xl border border-line bg-surface/80 shadow-2 backdrop-blur-md md:block">
        <table className="w-full border-collapse text-left">
          <caption className="sr-only">{x.caption}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="w-[24%] px-4 py-3 text-sm font-semibold text-subtle">{x.funcion}</th>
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
              <tr key={r.feature.es} className="border-b border-line transition-colors last:border-0 hover:bg-surface-2/60">
                <th scope="row" className="px-4 py-3.5 align-top text-[15px] font-semibold text-ink">{r.feature[lang]}</th>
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
          <StaggerItem key={r.feature.es} className="rounded-2xl border border-line bg-surface/80 px-4 pb-1 pt-3.5 backdrop-blur-md">
            <p className="font-semibold text-ink">{r.feature[lang]}</p>
            <div className="mt-2 flex items-start gap-2.5 rounded-lg bg-accent-soft/60 p-2.5">
              <Marca v={r.mongli.v} />
              <p className="text-sm text-ink">
                <strong className="font-semibold text-accent-fg">Mongli.mou:</strong> {r.mongli.note[lang]}
              </p>
            </div>
            <Detalle
              resumen={
                <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="sr-only">{x.verNotas}</span>
                  Accesly <Marca v={r.accesly.v} />
                  <span aria-hidden className="px-0.5 text-subtle">·</span>
                  Pollar <Marca v={r.pollar.v} />
                </span>
              }
              className="mt-0.5"
            >
              <div className="space-y-2">
                <p>
                  <strong className="font-semibold text-ink">Accesly:</strong> {r.accesly.note[lang]}
                </p>
                <p>
                  <strong className="font-semibold text-ink">Pollar:</strong> {r.pollar.note[lang]}
                </p>
              </div>
            </Detalle>
          </StaggerItem>
        ))}
      </StaggerGroup>
      <Detalle resumen={x.fuentes} className="mt-4">
        {x.fuentesTxt}{" "}
        {REPO_URL ? (
          <>
            <a
              href={`${REPO_URL}/tree/main/docs/investigacion`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-4 hover:text-banana-fg"
            >
              {x.fuentesEnlace}
              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
              <span className="sr-only">{x.nuevaPestana}</span>
            </a>
            .
          </>
        ) : (
          x.fuentesSinRepo
        )}
      </Detalle>
    </Section>
  );
}
