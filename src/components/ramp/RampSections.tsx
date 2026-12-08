"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Section, SectionHead } from "@/components/sections/Section";
import { Reveal } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";

/* ─────────── Estados de una orden (clic = descripción) ─────────── */

const STATES = [
  { id: "quote_created", t: "Cotizada", who: "App", d: "La orden existe con el precio fijado. Si falta un dato (KYC nivel 1 o la cuenta de origen) se pide aquí, solo si hace falta." },
  { id: "awaiting_deposit", t: "Esperando pago", who: "Usuario", d: "La orden tiene CLABE, referencia y monto exacto. El precio quedó fijo; el usuario tiene 25 minutos para transferir." },
  { id: "deposit_received", t: "Pago recibido", who: "Mongli", d: "Llegó el SPEI desde la cuenta registrada y la referencia cuadra con la orden. Si el monto no es exacto, se devuelve." },
  { id: "converting", t: "Convirtiendo", who: "Proveedor", d: "El proveedor (diseñado sobre Etherfuse, aún sin acuerdo) convierte MXN → USDC. En XLM hacemos un path payment por el DEX de Stellar." },
  { id: "sending", t: "Enviando", who: "Mongli", d: "Se envía el USDC o XLM a la wallet en Stellar y se espera la confirmación del ledger." },
  { id: "completed", t: "Completada", who: "—", d: "El saldo está en la wallet. El recibo trae clave de rastreo SPEI y hash de Stellar. En la beta el SPEI es simulado y el hash es real, de la testnet de Stellar." },
];
const SIDE = [
  { id: "expired", t: "Vencida", d: "No llegó el pago antes del plazo. No hubo cargo." },
  { id: "failed", t: "Falló", d: "Cada falla dice en qué paso fue, quién la resuelve (usuario, app, Mongli o proveedor) y qué hacer." },
  { id: "refund_pending", t: "Reembolso pendiente", d: "Se va a devolver el dinero: monto distinto, pago tardío o una falla después de recibirlo." },
  { id: "refunded", t: "Reembolsada", d: "El dinero regresó a la cuenta de origen por SPEI." },
];

function RampStates() {
  const [sel, setSel] = useState(1);
  return (
    <div id="estados" className="scroll-mt-52">
      <PanelHead titulo="Siempre sabes dónde va el dinero.">
        Seis estados en el camino feliz y cuatro de salida. Toca uno para ver qué pasa ahí.{" "}
        <strong className="font-semibold text-ink">En la beta</strong> el SPEI es simulado y el pago en la testnet de Stellar es real; el
        retiro todavía es simulado. El depósito solo usa awaiting_deposit, sending, completed y expired: aún no hay reembolsos.
      </PanelHead>
      <EstadosCamino sel={sel} setSel={setSel} />
      <div className="mt-3 flex flex-col">
        <Detalle resumen="Los 4 estados de salida">
          <EstadosSalida />
        </Detalle>
        <Detalle resumen="Cómo se guardan los estados">
          Los nombres son los mismos que la columna status de ramp_orders en Postgres. Las transiciones permitidas viven en una tabla: cualquier
          otra se rechaza. El retiro usa los mismos estados (esperar la cripto, convertir y mandar el SPEI). El esquema ya está probado.
        </Detalle>
      </div>
    </div>
  );
}

function EstadosCamino({ sel, setSel }: { sel: number; setSel: (i: number) => void }) {
  const s = STATES[sel];
  return (
    <>
      <div className="overflow-x-auto pb-2 code-scroll">
        <ol className="flex min-w-[760px] items-center gap-2">
          {STATES.map((st, i) => (
            <li key={st.id} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => setSel(i)}
                aria-pressed={sel === i}
                className={`min-h-14 w-full cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors ${
                  sel === i ? "border-banana bg-banana-soft" : "border-line bg-surface/80 hover:border-line-strong"
                }`}
              >
                <span className="block font-mono text-[12px] text-subtle">{st.id}</span>
                <span className="block text-sm font-medium text-ink">{st.t}</span>
              </button>
              {i < STATES.length - 1 && <span aria-hidden className="h-px w-4 shrink-0 bg-line-strong" />}
            </li>
          ))}
        </ol>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={s.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="mt-3 rounded-2xl border border-line bg-surface/85 p-4"
          aria-live="polite"
        >
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-ink">{s.t}</span>
            <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-xs text-subtle">quién actúa: {s.who}</span>
          </p>
          <p className="mt-2 text-[15px] text-muted">{s.d}</p>
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function EstadosSalida() {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {SIDE.map((x) => (
        <div key={x.id} className="rounded-xl border border-dashed border-line-strong p-3.5">
          <p className="font-mono text-[12px] text-subtle">{x.id}</p>
          <p className="text-sm font-medium text-ink">{x.t}</p>
          <p className="mt-1 text-sm text-muted">{x.d}</p>
        </div>
      ))}
    </div>
  );
}

/* ─────────── Comisiones con ejemplo de $500 ─────────── */

export function RampFees() {
  const rows = [
    ["Comisión de cambio (proveedor)", "20 bps", "$1.00"],
    ["Servicio Mongli", "50 bps", "$2.50"],
    ["Comisión de tu app (opcional)", "0 bps", "$0.00"],
    ["Red Stellar", "patrocinada", "$0.00"],
  ];
  return (
    <Section id="comisiones">
      <div className="grid lg:grid-cols-[1fr_1.1fr] lg:items-start lg:gap-10">
        <SectionHead
          eyebrow="Comisiones"
          title="Todo a la vista, en pesos."
          lead={
            <>
              La suma del desglose siempre da el total.{" "}
              <span className="text-muted">Una comisión que existe pero vale cero se muestra como $0.00, y la base de datos lo verifica.</span>
            </>
          }
        />
        <Reveal className="overflow-hidden rounded-2xl border border-line bg-surface/85">
          <table className="w-full text-left text-sm">
            <caption className="border-b border-line px-4 py-2.5 text-left sm:px-5 text-xs text-subtle">Ejemplo: depositas $500.00 MXN</caption>
            <tbody>
              {rows.map(([a, b, c]) => (
                <tr key={a} className="border-b border-line">
                  <th scope="row" className="px-4 py-2.5 font-normal text-muted sm:px-5">{a}</th>
                  <td className="px-2 py-2.5 font-mono text-xs text-subtle">{b}</td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-ink sm:px-5">{c}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-4 py-3 font-medium text-ink sm:px-5">Total</th>
                <td className="px-2 py-3 font-mono text-xs text-subtle">0.70 %</td>
                <td className="tabular px-4 py-3 text-right font-mono font-medium text-ink sm:px-5">$3.50</td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2.5 text-xs text-subtle sm:px-5">
            En el retiro es igual: los mismos 70 bps sobre el valor en pesos de tu USDC o XLM. Ejemplo: 25 USDC a 19.76 = $494.00, comisiones $3.46,
            recibes $490.54.
          </p>
        </Reveal>
      </div>
    </Section>
  );
}

/* ─────────── Para desarrolladores ─────────── */

const CALLS: Record<string, string> = {
  "1 · Cotizar": `POST /v1/ramp_quotes
Idempotency-Key: 6d1c…
{
  "direction": "on",
  "source": { "currency": "MXN", "amount": "500.00", "rail": "spei" },
  "destination": { "asset": "USDC", "network": "stellar", "wallet": "wal_01J…" }
}
→ 201 { "id": "rq_01JF…", "destination": { "amount": "25.12" }, "expires_at": "…+120s" }`,
  "2 · Crear orden": `POST /v1/onramps
Idempotency-Key: 9a2e…
{ "quote": "rq_01JF…", "customer": "cus_01J…", "source_account": "pa_01J…" }
→ 201 { "id": "onr_01JF…", "status": "awaiting_deposit",
        "next_action": { "type": "fund_spei", "fund_spei": { "ready": false } } }`,
  "3 · Webhook": `POST https://tu-app.mx/webhooks
webhook-id: msg_01JF…
webhook-timestamp: 1765000000
webhook-signature: v1,K5oZ…
{ "type": "ramp.order.completed",
  "data": { "id": "onr_01JF…", "destination": { "amount": "25.12", "asset": "USDC" },
            "delivery": { "stellar_tx_hash": "a1b2…" } } }`,
  "Retiro · cotizar (real hoy)": `# Funciona hoy, sin llave: tipo de cambio público + DEX de Stellar.
GET /api/v1/quote?from=USDC&to=MXN&amount=25
→ 200 { "direction": "offramp", "amountIn": 25, "assetIn": "USDC",
        "grossMxn": 494.06, "fees": { "mongliBps": 50, "fxBps": 20, "totalMxn": 3.46 },
        "amountOutMxn": 490.6, "limits": { "minIn": 2.54, "maxIn": 1012.01 },
        "expiresAt": "…+120s", "live": true }

# XLM pasa primero por el DEX (strict-send XLM → USDC):
GET /api/v1/quote?from=XLM&to=MXN&amount=500`,
};

function RampDev() {
  const calls = Object.keys(CALLS);
  const [tab, setTab] = useState(calls[0]);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  /* Pestañas accesibles: flechas, Inicio/Fin y foco móvil (solo la activa entra con Tab). */
  const mover = (i: number) => {
    const n = (i + calls.length) % calls.length;
    setTab(calls[n]);
    const b = refs.current[n];
    b?.focus();
  };
  return (
    <div id="api-rampas" className="scroll-mt-52">
      <PanelHead titulo="Tres llamadas y un webhook.">Para desarrolladores: diseño de la API v1 definitiva de rampas, aún no pública.</PanelHead>
      <Detalle resumen="La rampa de prueba que ya funciona" className="-mt-2 mb-3">
        Es otra: POST /api/v1/ramp/orders, documentada en{" "}
        <Link href="/desarrolladores" className="font-semibold text-banana-fg underline-offset-4 hover:underline">
          /desarrolladores
        </Link>
        . Estilo Stripe: Idempotency-Key obligatorio, montos como texto decimal y prefijos en cada ID.
      </Detalle>
      <div className="overflow-hidden rounded-2xl border border-line-strong bg-code shadow-2">
        <div className="flex border-b border-white/10 px-2 pt-2">
          <div role="tablist" aria-label="Llamada" className="flex min-w-0 overflow-x-auto">
            {calls.map((k, i) => (
              <button
                key={k}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                id={`${base}-tab-${i}`}
                role="tab"
                type="button"
                aria-selected={tab === k}
                aria-controls={`${base}-panel`}
                tabIndex={tab === k ? 0 : -1}
                onClick={() => setTab(k)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") mover(i + 1);
                  else if (e.key === "ArrowLeft") mover(i - 1);
                  else if (e.key === "Home") mover(0);
                  else if (e.key === "End") mover(calls.length - 1);
                  else return;
                  e.preventDefault();
                }}
                className={`relative min-h-11 shrink-0 cursor-pointer px-3.5 font-mono text-[13px] ${tab === k ? "text-[#f3f0e5]" : "text-[#8f8a78] hover:text-[#d8d4c4]"}`}
              >
                {k}
                {tab === k && <motion.span layoutId="ramp-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#ffd23f]" />}
              </button>
            ))}
          </div>
          <span className="ml-auto hidden shrink-0 self-center px-3 font-mono text-xs text-[#8f8a78] sm:block">diseño · beta</span>
        </div>
        <pre
          id={`${base}-panel`}
          role="tabpanel"
          aria-labelledby={`${base}-tab-${calls.indexOf(tab)}`}
          tabIndex={0}
          className="code-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-[#e8e4d6] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffd23f] sm:p-5"
        >
          <code>{CALLS[tab]}</code>
        </pre>
      </div>
    </div>
  );
}

/* ─────────── Cobertura honesta ─────────── */

/* [nombre, estado, explicación, aviso de beta que va siempre a la vista (opcional)] */
const COVER: [string, string, string, string?][] = [
  ["SPEI → USDC", "Testnet (SPEI simulado)", "Diseñado sobre la API de Etherfuse; aún sin acuerdo ni llaves de prueba. El SPEI se simula; la liquidación es un pago real en la testnet de Stellar (USDC de prueba con trustline; si no, XLM de prueba)."],
  ["USDC/XLM → SPEI", "Simulado (cotización real)", "Precio real y CLABE validada. El envío de cripto, el SPEI y la liquidación se simulan."],
  ["MXN → XLM", "Testnet (SPEI simulado)", "En la beta llega XLM de prueba real en testnet, con equivalencia simbólica. En producción: path payment por el DEX de Stellar.", "Beta: XLM de prueba con equivalencia simbólica, sin valor."],
  ["CoDi", "En cobros", "Cobro con QR, basado en lo que ya probamos en KioPay."],
  ["Efectivo", "No disponible", "No encontramos un socio con cobertura en México."],
];

function RampCoverage() {
  return (
    <div id="cobertura" className="scroll-mt-52">
      <PanelHead titulo="Lo que funciona hoy, sin adornos." />
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/85">
        {COVER.map(([t, s, d, aviso]) => (
          <li key={t}>
            {/* Fila plegable: nombre y estado siempre a la vista; la explicación se abre al tocar. */}
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60 sm:px-5 [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="font-medium text-ink">
                    {t}
                    {aviso && <span className="block text-xs font-normal text-muted">{aviso}</span>}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs ${
                      s.startsWith("Simulado") || s.startsWith("Testnet")
                        ? "bg-banana-soft text-banana-fg"
                        : s === "No disponible"
                          ? "bg-danger-soft text-danger"
                          : "bg-surface-3 text-subtle"
                    }`}
                  >
                    {s}
                  </span>
                </span>
                <ChevronDown className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="px-4 pb-3 text-sm text-muted sm:px-5">{d}</p>
            </details>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-subtle">
        «Simulado (cotización real)» significa: el precio sale de datos públicos en vivo y la CLABE se valida de verdad, pero no se mueve dinero.{" "}
        <a href="#retirar" className="inline-flex min-h-10 items-center text-sm text-banana-fg underline-offset-4 hover:underline">
          Prueba el retiro
        </a>
      </p>
    </div>
  );
}

/* Encabezado corto de cada pestaña de «Cómo funciona». */
function PanelHead({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 max-w-2xl">
      <h3 className="text-xl font-semibold tracking-tight text-ink">{titulo}</h3>
      {children && <p className="mt-1.5 text-[15px] text-muted">{children}</p>}
    </div>
  );
}

/* ─────────── Cómo funciona: cobertura, estados y API en pestañas ─────────── */
/* Los paneles llevan scroll-mt-52 (no 32): al saltar por #ancla queda a la vista la fila de pestañas, que va
   ~70 px arriba del panel, debajo de la barra y del índice fijo. */

export function RampDetails() {
  return (
    <Section id="como-funciona">
      <SectionHead eyebrow="Cómo funciona" title="Qué funciona hoy y cómo avanza tu orden." />
      <Pestanas
        etiqueta="Cómo funciona"
        tabs={[
          { id: "t-cobertura", label: "Cobertura", contenido: <RampCoverage /> },
          { id: "t-estados", label: "Estados", contenido: <RampStates /> },
          { id: "t-api", label: "API", contenido: <RampDev /> },
        ]}
      />
    </Section>
  );
}
