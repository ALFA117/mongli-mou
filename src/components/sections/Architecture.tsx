"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { Section, SectionHead } from "./Section";
import { Reveal } from "@/components/ui/Reveal";

/* Diagrama propio: tu app → API Mongli → (ledger + validaciones) → Stellar / bancos.
   Las líneas llevan "paquetes" que viajan con animateMotion-like vía Motion en offsetDistance.
   Solo se anima mientras se ve: fuera de pantalla las líneas se pausan y los paquetes se desmontan. */

const BOXES = [
  { id: "app", x: 20, y: 150, w: 150, h: 64, title: "Tu app", sub: "web · móvil · bot" },
  { id: "api", x: 250, y: 150, w: 170, h: 64, title: "API Mongli", sub: "llaves · idempotencia" },
  { id: "db", x: 250, y: 290, w: 170, h: 64, title: "Ledger + reglas", sub: "Postgres · CHECK · RLS" },
  { id: "stellar", x: 500, y: 60, w: 180, h: 64, title: "Stellar", sub: "Soroban · SEPs · DEX" },
  { id: "anchor", x: 500, y: 150, w: 180, h: 64, title: "Anchors", sub: "Etherfuse · SEP-24" },
  { id: "bank", x: 500, y: 240, w: 180, h: 64, title: "Bancos MX", sub: "SPEI · CoDi" },
  { id: "hooks", x: 20, y: 290, w: 150, h: 64, title: "Webhooks", sub: "firmados · reintentos" },
];

const PATHS = [
  { d: "M170 182 H250", tone: "var(--banana)" },
  { d: "M420 182 C460 182 460 92 500 92", tone: "var(--banana)" },
  { d: "M420 182 H500", tone: "var(--leaf)" },
  { d: "M420 182 C460 182 460 272 500 272", tone: "var(--banana-strong)" },
  { d: "M335 214 V290", tone: "var(--leaf)" },
  { d: "M250 322 H170", tone: "var(--banana-strong)" },
];

export function Architecture() {
  const reduce = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const visto = useInView(svg, { margin: "120px 0px" });
  return (
    <Section id="arquitectura">
      <SectionHead
        eyebrow="Arquitectura"
        title="Rieles que no se ven, reglas que no se brincan."
        lead="Cada llamada pasa por la API, deja huella en un ledger de doble partida y solo entonces toca Stellar o el banco. Las reglas viven en la base de datos, no solo en el código."
      />
      <Reveal>
        <div className="overflow-hidden rounded-3xl border border-line bg-surface/70 p-4 shadow-2 backdrop-blur-md sm:p-8">
          <div className="code-scroll overflow-x-auto">
            <svg ref={svg} viewBox="0 0 700 380" className="mx-auto min-w-[640px] max-w-4xl" role="img" aria-labelledby="arq-title arq-desc" data-pausa={visto ? undefined : ""}>
              <title id="arq-title">Diagrama de arquitectura de Mongli.mou</title>
              <desc id="arq-desc">
                Tu app llama a la API de Mongli. La API escribe en el ledger con reglas en base de datos, emite webhooks y se conecta con Stellar, con anchors como Etherfuse y con bancos mexicanos por SPEI y CoDi.
              </desc>
              {PATHS.map((p, i) => (
                <g key={i}>
                  <path d={p.d} fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
                  <path d={p.d} fill="none" stroke={p.tone} strokeWidth="1.5" className="flow-line" opacity="0.9" />
                  {!reduce && visto && (
                    <motion.circle
                      r="4"
                      fill={p.tone}
                      style={{ offsetPath: `path("${p.d}")` }}
                      initial={{ offsetDistance: "0%", opacity: 0 }}
                      animate={{ offsetDistance: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
                      transition={{ duration: 2.2, repeat: Infinity, delay: i * 0.35, ease: "easeInOut" }}
                    />
                  )}
                </g>
              ))}
              {BOXES.map((b) => (
                <g key={b.id}>
                  <rect
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={b.h}
                    rx="14"
                    fill={b.id === "api" ? "var(--banana-soft)" : "var(--surface-2)"}
                    stroke={b.id === "api" ? "var(--banana)" : "var(--border-strong)"}
                  />
                  <text x={b.x + 16} y={b.y + 28} fill="var(--text)" fontSize="15" fontWeight="700" fontFamily="var(--ff-display)">
                    {b.title}
                  </text>
                  <text x={b.x + 16} y={b.y + 48} fill="var(--muted)" fontSize="12" fontFamily="var(--ff-mono)">
                    {b.sub}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <ul className="mt-6 grid gap-3 text-sm text-muted sm:grid-cols-3">
            <li className="rounded-2xl border border-line bg-surface-2/50 p-4">
              <span className="font-semibold text-ink">Montos en enteros.</span> Centavos y stroops, nunca flotantes. Una restricción CHECK impide saldos negativos.
            </li>
            <li className="rounded-2xl border border-line bg-surface-2/50 p-4">
              <span className="font-semibold text-ink">Estados que no se saltan.</span> Un trigger solo deja pasar transiciones válidas: creada → pagada → acreditada.
            </li>
            <li className="rounded-2xl border border-line bg-surface-2/50 p-4">
              <span className="font-semibold text-ink">Una llave, una vez.</span> Índice único por Idempotency-Key: un reintento nunca cobra doble.
            </li>
          </ul>
        </div>
      </Reveal>
    </Section>
  );
}
