"use client";

import { useRef } from "react";
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from "motion/react";
import { PRODUCTS, type Product } from "@/lib/content";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

const TONE = {
  accent: { chip: "bg-accent-soft text-accent", glow: "var(--accent)" },
  info: { chip: "bg-info-soft text-info", glow: "var(--info)" },
  gold: { chip: "bg-gold-soft text-gold", glow: "var(--gold)" },
};

function TiltCard({ p }: { p: Product }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const rx = useSpring(useTransform(my, [0, 1], [7, -7]), { stiffness: 220, damping: 20 });
  const ry = useSpring(useTransform(mx, [0, 1], [-9, 9]), { stiffness: 220, damping: 20 });
  const gx = useTransform(mx, (v) => `${v * 100}%`);
  const gy = useTransform(my, (v) => `${v * 100}%`);
  const t = TONE[p.tone];
  const spot = useMotionTemplate`radial-gradient(420px circle at ${gx} ${gy}, color-mix(in srgb, ${t.glow} 16%, transparent), transparent 60%)`;
  const Icon = p.icon;

  return (
    <motion.div
      ref={ref}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = ref.current!.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
      onPointerLeave={() => {
        mx.set(0.5);
        my.set(0.5);
      }}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className="group relative h-full overflow-hidden rounded-3xl border border-line bg-surface/75 p-6 shadow-1 backdrop-blur-md transition-colors hover:border-line-strong"
    >
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: spot }} />
      <div className="relative flex h-full flex-col" style={{ transform: "translateZ(30px)" }}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <span className={`grid size-12 place-items-center rounded-2xl ${t.chip}`}>
            <Icon className="size-6" aria-hidden />
          </span>
          <span className="flex flex-wrap justify-end gap-1.5">
            {p.tags.map((tag) => (
              <span key={tag} className="rounded-full border border-line px-2 py-0.5 font-mono text-xs text-subtle">
                {tag}
              </span>
            ))}
          </span>
        </div>
        <h3 className="text-h3 text-ink">{p.name}</h3>
        <p className="mt-2 flex-1 text-[15px] text-muted">{p.line}</p>
        <p className="mt-5 flex items-center gap-2 truncate rounded-xl bg-surface-2 px-3 py-2 font-mono text-[13px]">
          <span className={p.method === "GET" ? "text-info" : "text-accent"}>{p.method}</span>
          <span className="truncate text-ink">{p.endpoint}</span>
        </p>
      </div>
    </motion.div>
  );
}

export function Products() {
  return (
    <Section id="productos">
      <SectionHead
        eyebrow="Productos · una API"
        title={
          <>
            Todo lo que mueve dinero,
            <br className="hidden sm:block" /> listo para conectar.
          </>
        }
        lead="Diez bloques que se usan juntos o por separado. Cada uno con su endpoint, sus eventos y sus validaciones en base de datos."
      />
      <StaggerGroup className="grid auto-rows-fr gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PRODUCTS.map((p) => (
          <StaggerItem
            key={p.id}
            className={`${p.size === "wide" ? "sm:col-span-2" : ""} ${p.size === "tall" ? "lg:row-span-2" : ""}`}
          >
            <TiltCard p={p} />
          </StaggerItem>
        ))}
      </StaggerGroup>
    </Section>
  );
}
