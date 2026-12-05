"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { FACTS } from "@/lib/facts";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

function CountUp({ to, decimals = 0, prefix = "", suffix = "" }: { to: number; decimals?: number; prefix?: string; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  const final = `${prefix}${to.toLocaleString("es-MX", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`;
  const [text, setText] = useState(final);
  useEffect(() => {
    if (!inView || reduce) return;
    const c = animate(0, to, {
      duration: 1.2,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) =>
        setText(`${prefix}${v.toLocaleString("es-MX", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`),
    });
    return () => c.stop();
  }, [inView, reduce, to, decimals, prefix, suffix]);
  return (
    <span ref={ref} aria-label={final}>
      {text}
    </span>
  );
}

export function Facts() {
  return (
    <Section id="stellar">
      <SectionHead
        eyebrow="Por qué Stellar"
        title="Una red hecha para mover dinero, no para especular."
        lead="Datos públicos de la red y de su documentación. Cada número dice de dónde sale."
      />
      <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FACTS.map((f) => (
          <StaggerItem key={f.label} className="rounded-3xl border border-line bg-surface/80 p-6 shadow-1 backdrop-blur-md">
            <p className="font-display text-4xl font-bold tracking-tight text-ink">
              {f.display ?? <CountUp to={f.value!} decimals={f.decimals} prefix={f.prefix} suffix={f.suffix} />}
            </p>
            <p className="mt-2 font-semibold text-ink">{f.label}</p>
            <p className="mt-1 text-sm text-muted">{f.detail}</p>
            <a href={f.source} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center text-xs text-subtle underline-offset-4 hover:text-accent hover:underline">
              Fuente: {f.sourceLabel}
            </a>
          </StaggerItem>
        ))}
      </StaggerGroup>
    </Section>
  );
}
