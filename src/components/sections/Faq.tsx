"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus } from "lucide-react";
import { FAQ } from "@/lib/content";
import { Section } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { useLang } from "@/components/i18n/Idioma";

const TITULO = { es: "Lo que nos preguntan primero", en: "What people ask us first" };

export function Faq() {
  const lang = useLang();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Section id="preguntas" className="max-w-4xl pt-4 md:pt-6">
      <h2 className="text-h3 mb-4 text-ink">{TITULO[lang]}</h2>
      <StaggerGroup className="space-y-2">
        {FAQ[lang].map((f, i) => {
          const isOpen = open === i;
          return (
            <StaggerItem key={f.q} className="overflow-hidden rounded-xl border border-line bg-surface/80 backdrop-blur-md">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left text-[15px] font-semibold text-ink sm:px-5"
                >
                  {f.q}
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-accent-fg"
                  >
                    <Plus className="size-4" aria-hidden />
                  </motion.span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    id={`faq-${i}`}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                    transition={{ duration: 0.22 }}
                  >
                    <div className="px-4 pb-4 text-[15px] text-muted sm:px-5">
                      <p className="font-medium text-ink">{f.a}</p>
                      <ul className="mt-2 grid list-disc gap-1 pl-5 marker:text-subtle">
                        {f.puntos.map((pt) => (
                          <li key={pt}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
    </Section>
  );
}
