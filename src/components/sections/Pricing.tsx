"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import { PRICING } from "@/lib/content";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

export function Pricing() {
  return (
    <Section id="precios">
      <SectionHead
        eyebrow="Precios a la vista"
        title="Sabes cuánto cuesta antes de escribir una línea."
        lead="Accesly y Pollar no publican precios. Nosotros sí. Es la propuesta para la beta, en pesos mexicanos; se ajusta con costos reales antes de mainnet."
      />
      <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRICING.map((p) => (
          <StaggerItem key={p.name} className="h-full">
            <motion.div
              whileHover={{ y: -6 }}
              transition={{ type: "spring", stiffness: 300, damping: 22 }}
              className={`relative flex h-full flex-col rounded-3xl border p-6 backdrop-blur-md ${
                p.highlight ? "border-accent bg-accent-soft shadow-glow" : "border-line bg-surface/80 shadow-1"
              }`}
            >
              {p.highlight && (
                <span className="absolute -top-3 left-6 rounded-full bg-accent px-3 py-1 font-mono text-xs font-semibold text-accent-ink">
                  para empezar
                </span>
              )}
              <p className="font-semibold text-ink">{p.name}</p>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-1">
                <span className="whitespace-nowrap font-display text-4xl font-bold tracking-tight text-ink">{p.price}</span>
                <span className="text-sm text-muted">{p.unit}</span>
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-muted">
                {p.lines.map((l) => (
                  <li key={l} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    {l}
                  </li>
                ))}
              </ul>
            </motion.div>
          </StaggerItem>
        ))}
      </StaggerGroup>
      <p className="mt-4 text-xs text-subtle">Precios propuestos (hipótesis del plan maestro), sin IVA. Nada se cobra durante la demo.</p>
    </Section>
  );
}
