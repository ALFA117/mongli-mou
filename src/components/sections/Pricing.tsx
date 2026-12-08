"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import { PRICING } from "@/lib/content";
import { Section } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { useLang } from "@/components/i18n/Idioma";

const TEXTO = {
  es: {
    planes: "Planes",
    nada: "Nada se cobra durante la beta en testnet.",
    nota: " Es la propuesta para la beta (hipótesis del plan maestro), en pesos mexicanos y sin IVA. Se ajusta con costos reales antes de mainnet, y siempre la publicamos.",
    empezar: "para empezar",
  },
  en: {
    planes: "Plans",
    nada: "Nothing is charged during the testnet beta.",
    nota: " This is the proposal for the beta (a hypothesis from our master plan), in Mexican pesos (MXN) and before VAT. We'll adjust it with real costs before mainnet, and we'll always publish it.",
    empezar: "start here",
  },
};

/* Solo se usa en /precios, bajo un PageHero con el mismo título: aquí no se repite el encabezado grande. */
export function Pricing() {
  const lang = useLang();
  const x = TEXTO[lang];
  return (
    <Section id="precios" className="pt-4 md:pt-6">
      <h2 className="sr-only">{x.planes}</h2>
      <p className="mb-6 max-w-3xl rounded-xl border border-line-strong bg-surface-2 px-4 py-3 text-sm text-muted">
        <strong className="text-ink">{x.nada}</strong>
        {x.nota}
      </p>
      <StaggerGroup className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {PRICING.map((plan) => {
          const p = plan[lang];
          return (
            <StaggerItem key={plan.id} className="h-full">
              <motion.div
                whileHover={{ y: -3 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
                className={`relative flex h-full flex-col rounded-2xl border p-4 backdrop-blur-md sm:p-5 ${
                  plan.highlight ? "border-banana/60 bg-banana-soft" : "border-line bg-surface/80"
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 sm:block">
                  <h3 className="flex items-center gap-2 font-semibold text-ink">
                    {p.name}
                    {plan.highlight && (
                      <span className="rounded-full bg-banana px-2 py-0.5 font-mono text-xs font-semibold text-banana-ink">{x.empezar}</span>
                    )}
                  </h3>
                  <p className="flex flex-wrap items-baseline gap-x-1 sm:mt-2">
                    <span className="whitespace-nowrap tabular font-mono text-2xl font-medium tracking-tight text-ink sm:text-3xl">{p.price}</span>
                    <span className="text-sm text-muted">{p.unit}</span>
                  </p>
                </div>
                <ul className="mt-3 space-y-1.5 text-sm text-muted sm:mt-4 sm:space-y-2">
                  {p.lines.map((l) => (
                    <li key={l} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-accent-fg" aria-hidden />
                      {l}
                    </li>
                  ))}
                </ul>
              </motion.div>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
    </Section>
  );
}
