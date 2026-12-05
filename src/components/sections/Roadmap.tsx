"use client";

import { useRef } from "react";
import { motion, useScroll, useSpring } from "motion/react";
import { CheckCircle2, CircleDot, Circle } from "lucide-react";
import { ROADMAP } from "@/lib/content";
import { Section, SectionHead } from "./Section";
import { Reveal } from "@/components/ui/Reveal";

const STATUS = {
  done: { Icon: CheckCircle2, cls: "text-accent border-accent bg-accent-soft", label: "Hecho" },
  now: { Icon: CircleDot, cls: "text-accent border-accent bg-accent-soft", label: "En curso" },
  next: { Icon: CircleDot, cls: "text-info border-info bg-info-soft", label: "Sigue" },
  later: { Icon: Circle, cls: "text-subtle border-line-strong bg-surface-2", label: "Después" },
};

export function Roadmap() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });

  return (
    <Section id="ruta">
      <SectionHead
        eyebrow="Hoja de ruta"
        title="De la demo a mainnet, con el SCF en medio."
        lead="Primero beta en testnet, luego Instawards del Stellar Community Fund con entregables verificables, y con el award, producción."
      />
      <ol ref={ref} className="relative ml-3 space-y-6 border-l border-line-strong pl-8 sm:ml-6 sm:pl-12">
        <motion.span
          aria-hidden
          className="absolute -left-px top-0 h-full w-0.5 origin-top bg-gradient-to-b from-accent via-info to-gold"
          style={{ scaleY }}
        />
        {ROADMAP.map((r, i) => {
          const s = STATUS[r.status];
          return (
            <Reveal as="li" key={r.phase} delay={i * 0.04} className="relative">
              <span className={`absolute -left-[3.05rem] top-5 grid size-9 place-items-center rounded-full border sm:-left-[4.05rem] ${s.cls}`}>
                <s.Icon className="size-4" aria-hidden />
              </span>
              <motion.div
                whileHover={{ x: 4 }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
                className="rounded-3xl border border-line bg-surface/80 p-6 shadow-1 backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-xs font-semibold text-subtle">{r.phase}</span>
                  <span className={`rounded-full px-2 py-0.5 font-mono text-xs font-semibold ${s.cls}`}>{s.label}</span>
                  <span className="ml-auto font-mono text-xs text-subtle">{r.when}</span>
                </div>
                <h3 className="text-h3 mt-2 text-ink">{r.title}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {r.items.map((it) => (
                    <li key={it} className="rounded-full border border-line bg-surface-2/60 px-3 py-1 text-sm text-muted">
                      {it}
                    </li>
                  ))}
                </ul>
              </motion.div>
            </Reveal>
          );
        })}
      </ol>
    </Section>
  );
}
