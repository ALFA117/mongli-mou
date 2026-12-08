"use client";

import { useRef } from "react";
import { motion, useScroll, useSpring } from "motion/react";
import { CheckCircle2, CircleDot, Circle } from "lucide-react";
import { ROADMAP } from "@/lib/content";
import { Section } from "./Section";
import { Reveal } from "@/components/ui/Reveal";
import { useLang } from "@/components/i18n/Idioma";

const STATUS = {
  done: { Icon: CheckCircle2, cls: "text-leaf-fg border-leaf bg-leaf-soft", label: { es: "Hecho", en: "Done" } },
  now: { Icon: CircleDot, cls: "text-banana-fg border-banana bg-banana-soft", label: { es: "En curso", en: "In progress" } },
  next: { Icon: CircleDot, cls: "text-muted border-line-strong bg-surface-3", label: { es: "Sigue", en: "Next" } },
  later: { Icon: Circle, cls: "text-subtle border-line-strong bg-surface-2", label: { es: "Después", en: "Later" } },
};

const TITULO = { es: "Fases, de la demo a mainnet", en: "Phases, from the demo to mainnet" };

/* Ancla de cada fase (#fase-0 … #fase-5, igual en los dos idiomas): viene de ROADMAP[].id y el índice
   «En esta página» de /hoja-de-ruta usa los mismos ids. */

/* Solo se usa en /hoja-de-ruta, bajo un PageHero con el mismo mensaje: aquí no se repite el encabezado grande.
   Línea compacta: la fase en curso muestra su lista completa; las demás, sus entregables en una sola línea. */
export function Roadmap() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });
  const lang = useLang();

  return (
    <Section id="ruta" className="pt-4 md:pt-6">
      <h2 className="sr-only">{TITULO[lang]}</h2>
      <ol ref={ref} className="relative ml-3 space-y-3 border-l border-line-strong pl-7 sm:ml-5 sm:pl-10">
        <motion.span aria-hidden className="absolute -left-px top-0 h-full w-0.5 origin-top bg-banana" style={{ scaleY }} />
        {ROADMAP.map((fase, i) => {
          const s = STATUS[fase.status];
          const r = fase[lang];
          const enCurso = fase.status === "now";
          return (
            /* El id va en el <li> fijo, fuera de Reveal: Reveal cambia de etiqueta al hidratar y el índice
               «En esta página» perdería el elemento que observa. */
            <li key={fase.id} id={fase.id} className="relative scroll-mt-36">
              <Reveal delay={i * 0.03}>
                <span
                  className={`absolute -left-[2.55rem] top-4 grid size-7 place-items-center rounded-full border sm:-left-[3.3rem] ${s.cls}`}
                >
                  <s.Icon className="size-3.5" aria-hidden />
                </span>
                <div
                  className={`rounded-2xl border p-4 backdrop-blur-md sm:p-5 ${
                    enCurso ? "border-banana/50 bg-surface/90" : "border-line bg-surface/80"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-xs font-semibold text-subtle">{r.phase}</span>
                    <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-semibold ${s.cls}`}>{s.label[lang]}</span>
                    <span className="ml-auto font-mono text-xs text-subtle">{r.when}</span>
                  </div>
                  <h3 className="mt-1.5 font-semibold text-ink sm:text-lg">{r.title}</h3>
                  {enCurso ? (
                    <ul className="mt-2 grid gap-1.5 text-sm text-muted md:grid-cols-2 md:gap-x-6">
                      {r.items.map((it) => (
                        <li key={it} className="flex gap-2">
                          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-banana" />
                          {it}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="mt-1.5 text-sm text-muted">
                      {r.items.map((it, j) => (
                        <li key={it} className="inline">
                          {it}
                          {j < r.items.length - 1 && <span aria-hidden className="px-1.5 text-subtle">·</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Reveal>
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
