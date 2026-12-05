"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Section, SectionHead } from "@/components/sections/Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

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

export function RampStates() {
  const [sel, setSel] = useState(1);
  const s = STATES[sel];
  return (
    <Section id="estados">
      <SectionHead
        eyebrow="Estados"
        title="Siempre sabes dónde va el dinero."
        lead="Seis estados en el camino feliz y cuatro de salida, con los mismos nombres que la columna status de ramp_orders en Postgres. Las transiciones permitidas viven en una tabla: cualquier otra se rechaza. El retiro usa los mismos estados (esperar la cripto, convertir y mandar el SPEI). El esquema ya está probado. En la beta el depósito usa awaiting_deposit, sending, completed y expired: el SPEI es simulado y el pago en la testnet de Stellar es real; el retiro todavía es simulado."
      />
      <Reveal>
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
            className="mt-4 rounded-2xl border border-line bg-surface/85 p-5"
            aria-live="polite"
          >
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-ink">{s.t}</span>
              <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-xs text-subtle">quién actúa: {s.who}</span>
            </p>
            <p className="mt-2 text-[15px] text-muted">{s.d}</p>
          </motion.div>
        </AnimatePresence>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SIDE.map((x) => (
            <div key={x.id} className="rounded-xl border border-dashed border-line-strong p-4">
              <p className="font-mono text-[12px] text-subtle">{x.id}</p>
              <p className="text-sm font-medium text-ink">{x.t}</p>
              <p className="mt-1 text-sm text-muted">{x.d}</p>
            </div>
          ))}
        </div>
      </Reveal>
    </Section>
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
      <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-start">
        <SectionHead
          eyebrow="Comisiones"
          title="Todo a la vista, en pesos."
          lead="Una comisión que existe pero vale cero se muestra como $0.00. La suma del desglose siempre da el total, y la base de datos lo verifica."
        />
        <Reveal className="overflow-hidden rounded-2xl border border-line bg-surface/85">
          <table className="w-full text-left text-sm">
            <caption className="border-b border-line px-5 py-3 text-left text-xs text-subtle">Ejemplo: depositas $500.00 MXN</caption>
            <tbody>
              {rows.map(([a, b, c]) => (
                <tr key={a} className="border-b border-line">
                  <th scope="row" className="px-5 py-3 font-normal text-muted">{a}</th>
                  <td className="px-2 py-3 font-mono text-xs text-subtle">{b}</td>
                  <td className="tabular px-5 py-3 text-right font-mono text-ink">{c}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-5 py-3.5 font-medium text-ink">Total</th>
                <td className="px-2 py-3.5 font-mono text-xs text-subtle">0.70 %</td>
                <td className="tabular px-5 py-3.5 text-right font-mono font-medium text-ink">$3.50</td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-line px-5 py-3 text-xs text-subtle">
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

export function RampDev() {
  const [tab, setTab] = useState(Object.keys(CALLS)[0]);
  return (
    <Section id="api-rampas">
      <SectionHead
        eyebrow="Para desarrolladores"
        title="Tres llamadas y un webhook."
        lead="Diseño de la API v1 definitiva de rampas (aún no pública). La rampa de prueba que ya funciona es otra: POST /api/v1/ramp/orders, documentada en /desarrolladores. Estilo Stripe: Idempotency-Key obligatorio, montos como texto decimal y prefijos en cada ID."
      />
      <Reveal className="overflow-hidden rounded-2xl border border-line-strong bg-code shadow-2">
        <div role="tablist" aria-label="Llamada" className="flex overflow-x-auto border-b border-white/10 px-2 pt-2">
          {Object.keys(CALLS).map((k) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`relative min-h-11 shrink-0 cursor-pointer px-3.5 font-mono text-[13px] ${tab === k ? "text-[#f3f0e5]" : "text-[#8f8a78] hover:text-[#d8d4c4]"}`}
            >
              {k}
              {tab === k && <motion.span layoutId="ramp-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#ffd23f]" />}
            </button>
          ))}
          <span className="ml-auto hidden self-center px-3 font-mono text-xs text-[#8f8a78] sm:block">diseño · beta</span>
        </div>
        <pre className="code-scroll overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-[#e8e4d6]">
          <code>{CALLS[tab]}</code>
        </pre>
      </Reveal>
    </Section>
  );
}

/* ─────────── Cobertura honesta ─────────── */

const COVER = [
  ["SPEI → USDC", "Testnet (SPEI simulado)", "Diseñado sobre la API de Etherfuse; aún sin acuerdo ni llaves de prueba. El SPEI se simula; la liquidación es un pago real en la testnet de Stellar (USDC de prueba con trustline; si no, XLM de prueba)."],
  ["USDC/XLM → SPEI", "Simulado (cotización real)", "Precio real y CLABE validada. El envío de cripto, el SPEI y la liquidación se simulan."],
  ["MXN → XLM", "Testnet (SPEI simulado)", "En la beta llega XLM de prueba real en testnet, con equivalencia simbólica. En producción: path payment por el DEX de Stellar."],
  ["CoDi", "En cobros", "Cobro con QR, basado en lo que ya probamos en KioPay."],
  ["Efectivo", "No disponible", "No encontramos un socio con cobertura en México."],
];

export function RampCoverage() {
  return (
    <Section id="cobertura">
      <SectionHead eyebrow="Cobertura" title="Lo que funciona hoy, sin adornos." />
      <StaggerGroup className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {COVER.map(([t, s, d]) => (
          <StaggerItem key={t} className="rounded-2xl border border-line bg-surface/85 p-5">
            <p className="font-medium text-ink">{t}</p>
            <p
              className={`mt-2 inline-block rounded-full px-2.5 py-0.5 font-mono text-xs ${
                s.startsWith("Simulado") || s.startsWith("Testnet")
                  ? "bg-banana-soft text-banana-fg"
                  : s === "No disponible"
                    ? "bg-danger-soft text-danger"
                    : "bg-surface-3 text-subtle"
              }`}
            >
              {s}
            </p>
            <p className="mt-3 text-sm text-muted">{d}</p>
          </StaggerItem>
        ))}
      </StaggerGroup>
      <p className="mt-4 text-xs text-subtle">
        «Simulado (cotización real)» significa: el precio sale de datos públicos en vivo y la CLABE se valida de verdad, pero no se mueve dinero.{" "}
        <a href="#retirar" className="inline-flex min-h-11 items-center text-banana-fg underline-offset-4 hover:underline">
          Prueba el retiro
        </a>
      </p>
    </Section>
  );
}
