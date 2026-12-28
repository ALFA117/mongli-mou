"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { ArrowDown } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal } from "@/components/ui/Reveal";
import { useLang } from "@/components/i18n/Idioma";

/* Diagrama propio: tu app → API Mongli → (ledger + validaciones) → Stellar / bancos.
   Las líneas llevan "paquetes" que viajan con animateMotion-like vía Motion en offsetDistance.
   Solo se anima mientras se ve: fuera de pantalla las líneas se pausan y los paquetes se desmontan. */

const BOXES = [
  { id: "app", x: 20, y: 150, w: 150, h: 64, title: { es: "Tu app", en: "Your app" }, sub: { es: "web · móvil · bot", en: "web · mobile · bot" } },
  { id: "api", x: 250, y: 150, w: 170, h: 64, title: { es: "API Mongli", en: "Mongli API" }, sub: { es: "llaves · idempotencia", en: "keys · idempotency" } },
  { id: "db", x: 250, y: 290, w: 170, h: 64, title: { es: "Ledger + reglas", en: "Ledger + rules" }, sub: { es: "órdenes · ledger planeado", en: "orders · ledger planned" } },
  { id: "stellar", x: 500, y: 60, w: 180, h: 64, title: { es: "Stellar", en: "Stellar" }, sub: { es: "testnet · Soroban", en: "testnet · Soroban" } },
  { id: "anchor", x: 500, y: 150, w: 180, h: 64, title: { es: "Anclas", en: "Anchors" }, sub: { es: "Etherfuse · sandbox", en: "Etherfuse · sandbox" } },
  { id: "bank", x: 500, y: 240, w: 180, h: 64, title: { es: "Bancos MX", en: "Mexican banks" }, sub: { es: "SPEI simulado", en: "simulated SPEI" } },
  { id: "hooks", x: 20, y: 290, w: 150, h: 64, title: { es: "Webhooks", en: "Webhooks" }, sub: { es: "firmados · reintentos", en: "signed · retries" } },
];

const TEXTO = {
  es: {
    eyebrow: "Arquitectura",
    title: "Rieles que no se ven, reglas que no se brincan.",
    lead: "Cada llamada pasa por la API; los pagos de prueba salen solo en la testnet de Stellar. El ledger de doble partida y el banco vienen después.",
    flujo: "Flujo de una llamada",
    svgTitle: "Diagrama de arquitectura de Mongli.mou",
    svgDesc:
      "Tu app llama a la API de Mongli. La API emite webhooks firmados, paga en la testnet de Stellar y manda los depósitos a USDC al sandbox de Etherfuse. Planeado: el ledger con reglas en base de datos y bancos mexicanos por SPEI y CoDi.",
    reglas: [
      { t: "Montos en enteros.", d: " La base guarda centavos y stroops, nunca flotantes; el ledger (planeado) rechaza saldos negativos." },
      { t: "Estados que no se saltan.", d: " En la base, un trigger solo deja pasar transiciones válidas: quote_created → awaiting_deposit → deposit_received." },
      { t: "Una llave, una vez.", d: " Repetir una Idempotency-Key devuelve la misma orden de la rampa. En los pagos de testnet se convierte en una marca dentro de la transacción y la red rechaza un segundo envío: un reintento nunca paga doble." },
    ],
  },
  en: {
    eyebrow: "Architecture",
    title: "Rails you don't see, rules nobody skips.",
    lead: "Every call goes through the API; test payments go out only on Stellar testnet. The double-entry ledger and the bank come later.",
    flujo: "How a call flows",
    svgTitle: "Mongli.mou architecture diagram",
    svgDesc:
      "Your app calls the Mongli API. The API emits signed webhooks, pays on Stellar testnet and sends USDC deposits to the Etherfuse sandbox. Planned: the ledger with database rules and Mexican banks through SPEI and CoDi.",
    reglas: [
      { t: "Amounts as integers.", d: " The database stores cents and stroops, never floats; the ledger (planned) rejects negative balances." },
      { t: "States can't be skipped.", d: " In the database, a trigger only lets valid transitions through: quote_created → awaiting_deposit → deposit_received." },
      { t: "One key, one time.", d: " Repeating an Idempotency-Key returns the same ramp order. In testnet payments it becomes a marker inside the transaction and the network rejects a second submission: a retry never pays twice." },
    ],
  },
};

const PATHS = [
  { d: "M170 182 H250", tone: "var(--banana)" },
  { d: "M420 182 C460 182 460 92 500 92", tone: "var(--banana)" },
  { d: "M420 182 H500", tone: "var(--leaf)" },
  { d: "M420 182 C460 182 460 272 500 272", tone: "var(--banana-strong)" },
  { d: "M335 214 V290", tone: "var(--leaf)" },
  { d: "M250 322 H170", tone: "var(--banana-strong)" },
];

/* Orden del flujo para la versión de celular: cada fila es un paso. */
const FLUJO = [["app"], ["api"], ["db", "hooks"], ["stellar", "anchor", "bank"]];

export function Architecture() {
  const lang = useLang();
  const x = TEXTO[lang];
  const reduce = useReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  const visto = useInView(svg, { margin: "120px 0px" });
  return (
    <Section id="arquitectura">
      <SectionHead eyebrow={x.eyebrow} title={x.title} lead={x.lead} />
      <Reveal>
        <div className="overflow-hidden rounded-3xl border border-line bg-surface/70 p-3 shadow-2 backdrop-blur-md sm:p-6 lg:grid lg:grid-cols-[1fr_17rem] lg:items-center lg:gap-6">
          {/* Celular: el mismo flujo en pasos verticales (el diagrama ancho obligaba a deslizar de lado). */}
          <ol aria-label={x.flujo} className="grid gap-1.5 sm:hidden">
            {FLUJO.map((paso, i) => (
              <li key={i} className="flex flex-col items-stretch gap-1.5">
                {i > 0 && <ArrowDown className="mx-auto size-4 text-subtle" aria-hidden />}
                <div className="flex flex-wrap gap-1.5">
                  {paso.map((id) => {
                    const b = BOXES.find((x) => x.id === id)!;
                    return (
                      <span
                        key={id}
                        className={`min-w-0 flex-1 basis-[30%] rounded-xl border px-3 py-2 ${
                          id === "api" ? "border-banana bg-banana-soft" : "border-line-strong bg-surface-2"
                        }`}
                      >
                        <span className="block text-sm font-semibold text-ink">{b.title[lang]}</span>
                        <span className="block font-mono text-xs text-muted">{b.sub[lang]}</span>
                      </span>
                    );
                  })}
                </div>
              </li>
            ))}
          </ol>
          <div className="code-scroll hidden min-w-0 overflow-x-auto sm:block">
            <svg ref={svg} viewBox="0 0 700 380" className="mx-auto min-w-[640px] max-w-4xl" role="img" aria-labelledby="arq-title arq-desc" data-pausa={visto ? undefined : ""}>
              <title id="arq-title">{x.svgTitle}</title>
              <desc id="arq-desc">{x.svgDesc}</desc>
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
                    {b.title[lang]}
                  </text>
                  <text x={b.x + 16} y={b.y + 48} fill="var(--muted)" fontSize="12" fontFamily="var(--ff-mono)">
                    {b.sub[lang]}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <ul className="mt-4 grid gap-2 text-sm text-muted sm:grid-cols-3 sm:gap-3 lg:mt-0 lg:grid-cols-1">
            {x.reglas.map((r) => (
              <li key={r.t} className="rounded-2xl border border-line bg-surface-2/50 px-4 py-3">
                <span className="font-semibold text-ink">{r.t}</span>
                {r.d}
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </Section>
  );
}
