"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Plus } from "lucide-react";
import { FAQ } from "@/lib/content";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Section id="preguntas" className="max-w-4xl">
      <SectionHead eyebrow="Preguntas" title="Lo que nos preguntan primero." center />
      <StaggerGroup className="space-y-3">
        {FAQ.map((f, i) => {
          const isOpen = open === i;
          return (
            <StaggerItem key={f.q} className="overflow-hidden rounded-2xl border border-line bg-surface/80 backdrop-blur-md">
              <h3>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`faq-${i}`}
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-ink"
                >
                  {f.q}
                  <motion.span
                    animate={{ rotate: isOpen ? 45 : 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 20 }}
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-accent-fg"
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
                    <p className="px-5 pb-5 text-muted">{f.a}</p>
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
