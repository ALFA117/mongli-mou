import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { Pestanas } from "@/components/compacto/Pestanas";
import { avisoTaller, quickstart } from "@/app/[lang]/en/quickstart";
import type { Lang } from "@/lib/i18n";

const linkCls =
  "inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline";

const UI = {
  en: { label: "Quickstart steps", step: "Step", of: "of", optional: "Optional", newTab: "(opens in a new tab)", next: "Next: step", terminal: "Terminal" },
  es: { label: "Pasos del inicio rápido", step: "Paso", of: "de", optional: "Opcional", newTab: "(se abre en otra pestaña)", next: "Sigue: paso", terminal: "Terminal" },
};

/* Los seis pasos del inicio rápido como pestañas y, debajo, el aviso para talleres. Lo usan /en#quickstart (inglés) y /desarrolladores/inicio-rapido. */
export function QuickstartPasos({ lang }: { lang: Lang }) {
  const pasos = quickstart(lang);
  const u = UI[lang];
  const taller = avisoTaller(lang);
  return (
    <>
      <Pestanas
        etiqueta={u.label}
        tabs={pasos.map((s, i) => {
          const next = pasos[i + 1];
          return {
            id: `step-${i + 1}`,
            label: `${i + 1} · ${s.tab}`,
            contenido: (
              <article
                id={s.id}
                className="grid scroll-mt-52 gap-4 rounded-2xl border border-line bg-surface/85 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8"
              >
                <div className="min-w-0">
                  <p className="text-eyebrow flex items-center gap-2 text-banana-fg">
                    {u.step} {i + 1} {u.of} {pasos.length}
                    {s.optional && <Badge tone="neutral">{u.optional}</Badge>}
                  </p>
                  <h3 className="text-h3 mt-2 text-ink">{s.title}</h3>
                  <p className="mt-2 break-words text-[15px] text-muted">{s.body}</p>
                  <div className="mt-2 flex flex-wrap gap-x-5">
                    {s.link &&
                      (s.link.href.startsWith("http") ? (
                        <a href={s.link.href} target="_blank" rel="noopener noreferrer" className={linkCls}>
                          {s.link.label}
                          <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                          <span className="sr-only">{u.newTab}</span>
                        </a>
                      ) : (
                        <Link href={s.link.href} className={linkCls}>
                          {s.link.label}
                          <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                        </Link>
                      ))}
                    {next && (
                      <a href={`#${next.id}`} className={linkCls}>
                        {u.next} {i + 2} <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                      </a>
                    )}
                  </div>
                </div>
                <CodeBlock code={s.code} lang="bash" title={`${u.step} ${i + 1} · ${u.terminal}`} uiLang={lang} />
              </article>
            ),
          };
        })}
      />
      <section aria-labelledby="qs-taller" className="mt-4 rounded-2xl border border-line bg-surface/75 p-5 sm:p-6">
        <h3 id="qs-taller" className="font-semibold text-ink">
          {taller.titulo}
        </h3>
        <p className="mt-2 max-w-3xl text-sm text-muted">{taller.intro}</p>
        <ul className="mt-2 max-w-3xl list-disc space-y-1.5 pl-5 text-sm text-muted">
          {taller.puntos.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
