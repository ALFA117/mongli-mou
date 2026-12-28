"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Section, SectionHead } from "@/components/sections/Section";
import { Reveal } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

/* ─────────── Estados de una orden (clic = descripción) ─────────── */

type Estado = { id: string; t: string; who: string; d: string };
type Salida = { id: string; t: string; d: string };

const STATES: Record<Lang, Estado[]> = {
  en: [
    { id: "quote_created", t: "Quoted", who: "App", d: "The order exists with the price locked. Planned: if something is missing (KYC level 1 or the source account) it will be requested here, only when needed. The beta has no KYC." },
    { id: "awaiting_deposit", t: "Awaiting payment", who: "User", d: "The order has a CLABE, a reference and an exact amount. The price is locked; the user has 25 minutes to transfer." },
    { id: "deposit_received", t: "Payment received", who: "Mongli", d: "Planned: in production, the SPEI will arrive from the registered account and its reference will be matched to the order; if the amount isn't exact, it will be returned. The beta has no refunds or reconciliation." },
    { id: "converting", t: "Converting", who: "Provider", d: "In production, the provider (designed on Etherfuse, no agreement yet) will convert MXN → USDC. The beta has no provider: we settle with test USDC or XLM from our own testnet account." },
    { id: "sending", t: "Sending", who: "Mongli", d: "The USDC or XLM is sent to the wallet on Stellar and we wait for the ledger confirmation." },
    { id: "completed", t: "Completed", who: "—", d: "The balance is in the wallet. The receipt carries the Stellar hash; the SPEI tracking key will come with real SPEI. In the beta the SPEI is simulated and the hash is real, from the Stellar testnet." },
  ],
  es: [
    { id: "quote_created", t: "Cotizada", who: "App", d: "La orden existe con el precio fijado. Planeado: si falta un dato (KYC nivel 1 o la cuenta de origen) se pedirá aquí, solo si hace falta. La beta no tiene KYC." },
    { id: "awaiting_deposit", t: "Esperando pago", who: "Usuario", d: "La orden tiene CLABE, referencia y monto exacto. El precio quedó fijo; el usuario tiene 25 minutos para transferir." },
    { id: "deposit_received", t: "Pago recibido", who: "Mongli", d: "Planeado: en producción, el SPEI llegará desde la cuenta registrada y su referencia se conciliará con la orden; si el monto no es exacto, se devolverá. La beta no tiene reembolsos ni conciliación." },
    { id: "converting", t: "Convirtiendo", who: "Proveedor", d: "En producción, el proveedor (diseñado sobre Etherfuse, aún sin acuerdo) convertirá MXN → USDC. En la beta no hay proveedor: liquidamos con USDC o XLM de prueba desde nuestra cuenta de testnet." },
    { id: "sending", t: "Enviando", who: "Mongli", d: "Se envía el USDC o XLM a la wallet en Stellar y se espera la confirmación del ledger." },
    { id: "completed", t: "Completada", who: "—", d: "El saldo está en la wallet. El recibo trae el hash de Stellar; la clave de rastreo SPEI llegará con el SPEI real. En la beta el SPEI es simulado y el hash es real, de la testnet de Stellar." },
  ],
};
const SIDE: Record<Lang, Salida[]> = {
  en: [
    { id: "expired", t: "Expired", d: "The payment did not arrive before the deadline. Nothing was charged." },
    { id: "failed", t: "Failed", d: "Planned: every failure will say at which step it happened, who resolves it (user, app, Mongli or provider) and what to do. The test ramp doesn't use this state." },
    { id: "refund_pending", t: "Refund pending", d: "Planned: the money will be returned (a different amount, a late payment or a failure after it was received). The beta has no refunds." },
    { id: "refunded", t: "Refunded", d: "Planned: the money will go back to the source account via SPEI. The beta doesn't use this state." },
  ],
  es: [
    { id: "expired", t: "Vencida", d: "No llegó el pago antes del plazo. No hubo cargo." },
    { id: "failed", t: "Falló", d: "Planeado: cada falla dirá en qué paso fue, quién la resuelve (usuario, app, Mongli o proveedor) y qué hacer. La rampa de prueba no usa este estado." },
    { id: "refund_pending", t: "Reembolso pendiente", d: "Planeado: se devolverá el dinero (monto distinto, pago tardío o una falla después de recibirlo). La beta no tiene reembolsos." },
    { id: "refunded", t: "Reembolsada", d: "Planeado: el dinero regresará a la cuenta de origen por SPEI. En la beta este estado no se usa." },
  ],
};

/* Lo que cambia cuando el servidor tiene la llave del sandbox de Etherfuse: los depósitos a USDC se procesan allá. */
const CON_ETHERFUSE: Record<Lang, { estados: Record<string, { who?: string; d: string }>; lead: string; cobertura: string; comision: string; comCaption: string; comCambio: string }> = {
  en: {
    estados: {
      deposit_received: { who: "Etherfuse", d: "In a USDC deposit the Etherfuse sandbox records the simulated SPEI and matches it to the order by its reference and exact amount. In an XLM deposit Mongli simulates it, with no reconciliation." },
      converting: { who: "Etherfuse", d: "In a USDC deposit the Etherfuse sandbox converts MXN → USDC and doesn't report this step separately: the order goes straight to sending. An XLM deposit doesn't use it." },
      sending: { who: "Etherfuse", d: "Etherfuse pays the test USDC to the wallet on the Stellar testnet, usually within about 2 minutes. An XLM deposit is sent by Mongli from its own testnet account." },
      expired: { d: "The payment did not arrive before the deadline, or the order was canceled before the payment. Nothing was charged." },
      failed: { d: "Etherfuse couldn't complete the order. Only USDC orders use it." },
      refund_pending: { d: "Planned: the money will be returned (a different amount, a late payment or a failure after it was received). The beta doesn't use this state." },
      refunded: { d: "The order ended without a delivery and Etherfuse returned the simulated deposit. Only USDC orders use it." },
    },
    lead: "the SPEI is simulated and the payment on the Stellar testnet is real; the withdrawal is still simulated. The deposit uses awaiting_deposit, sending, completed and expired; if Etherfuse processes it, also failed and refunded.",
    cobertura:
      "The Etherfuse sandbox quotes, processes and delivers the order, up to $500 MXN, to test wallets registered with it. The SPEI is simulated; the delivery is a real payment on the Stellar testnet. No production agreement yet.",
    comision: "Today, in the sandbox, a USDC deposit only pays Etherfuse's own fee: the widget shows it before you create the order. The table is for an XLM deposit.",
    comCaption: "Example: you deposit $500.00 MXN and receive XLM",
    comCambio: "Exchange fee (estimated)",
  },
  es: {
    estados: {
      deposit_received: { who: "Etherfuse", d: "En un depósito a USDC el sandbox de Etherfuse registra el SPEI simulado y lo asocia a la orden por su referencia y su monto exacto. En uno a XLM lo simula Mongli, sin conciliación." },
      converting: { who: "Etherfuse", d: "En un depósito a USDC el sandbox de Etherfuse convierte MXN → USDC y no avisa este paso por separado: la orden pasa directo a sending. Un depósito a XLM no lo usa." },
      sending: { who: "Etherfuse", d: "Etherfuse paga el USDC de prueba a la wallet en la testnet de Stellar, por lo común en unos 2 minutos. Un depósito a XLM lo manda Mongli desde su cuenta de testnet." },
      expired: { d: "No llegó el pago antes del plazo, o la orden se canceló antes de pagar. No hubo cargo." },
      failed: { d: "Etherfuse no pudo completar la orden. Solo lo usan las órdenes a USDC." },
      refund_pending: { d: "Planeado: se devolverá el dinero (monto distinto, pago tardío o una falla después de recibirlo). En la beta este estado no se usa." },
      refunded: { d: "La orden terminó sin entrega y Etherfuse devolvió el depósito simulado. Solo lo usan las órdenes a USDC." },
    },
    lead: "el SPEI es simulado y el pago en la testnet de Stellar es real; el retiro todavía es simulado. El depósito usa awaiting_deposit, sending, completed y expired; si lo procesa Etherfuse, también failed y refunded.",
    cobertura:
      "El sandbox de Etherfuse cotiza, procesa y entrega la orden, hasta $500 MXN, a wallets de prueba registradas allá. El SPEI se simula; la entrega es un pago real en la testnet de Stellar. Todavía no hay acuerdo para producción.",
    comision: "Hoy, en el sandbox, un depósito a USDC solo paga la comisión de Etherfuse: el widget la muestra antes de crear la orden. La tabla es de un depósito a XLM.",
    comCaption: "Ejemplo: depositas $500.00 MXN y recibes XLM",
    comCambio: "Comisión de cambio (estimada)",
  },
};
type ConEtherfuse = { etherfuse?: boolean };
/** Un estado con su descripción de Etherfuse, si aplica. */
const estadoCon = <T extends { id: string; d: string }>(e: T, lang: Lang, etherfuse: boolean): T => (etherfuse ? { ...e, ...CON_ETHERFUSE[lang].estados[e.id] } : e);

const TX = {
  en: {
    estadosTitulo: "You always know where the money is.",
    estadosLead1: "Six states on the happy path and four exit states. Tap one to see what happens there.",
    enLaBeta: "In the beta",
    estadosLead2:
      "the SPEI is simulated and the payment on the Stellar testnet is real; the withdrawal is still simulated. The deposit only uses awaiting_deposit, sending, completed and expired: there are no refunds yet.",
    salida: "The 4 exit states",
    comoSeGuardan: "How the states are stored",
    comoSeGuardanTexto:
      "The names match the status column of ramp_orders in Postgres. Allowed transitions live in a table: any other one is rejected. The withdrawal uses the same states (wait for the crypto, convert and send the SPEI). Test orders are already stored this way.",
    quienActua: "who acts",
    comEyebrow: "Fees",
    comTitulo: "Everything in plain sight, in pesos.",
    comLead1: "The breakdown always adds up to the total.",
    comLead2: "A fee that exists but is zero is shown as $0.00, and the database checks it.",
    comCaption: "Example: you deposit $500.00 MXN",
    comRows: [
      ["Exchange fee (estimated; no provider yet)", "20 bps", "$1.00"],
      ["Mongli service", "50 bps", "$2.50"],
      ["Your app's fee (optional)", "0 bps", "$0.00"],
      ["Stellar network", "paid by Mongli (testnet)", "$0.00"],
    ],
    total: "Total",
    comRetiro:
      "Withdrawals work the same way: the same 70 bps on the peso value of your USDC or XLM. Example: 25 USDC at 19.76 = $494.00, fees $3.46, you receive $490.54.",
    apiTitulo: "Three calls and a webhook.",
    apiLead: "For developers: design of the final v1 ramps API, not public yet.",
    apiDetalle: "The test ramp that already works",
    apiDetalle1: "It's a different one: POST /api/v1/ramp/orders, documented at",
    apiDetalle2: ". It already requires an Idempotency-Key: repeating the request returns the same order. The other details of the calls below (decimal-string amounts, prefixed IDs) belong to the v1 design, not public yet.",
    llamada: "Call",
    diseno: "v1 design · not live yet. Today use POST /api/v1/ramp/orders",
    real: "Works today",
    cobTitulo: "What works today, no frills.",
    cobNota:
      "“Simulated (real quote)” means: the price comes from live public data and the CLABE is really validated, but no money moves.",
    cobProbar: "Try the withdrawal",
    comoEyebrow: "How it works",
    comoTitulo: "What works today and how your order moves.",
    tabs: ["Coverage", "States", "API"],
  },
  es: {
    estadosTitulo: "Siempre sabes dónde va el dinero.",
    estadosLead1: "Seis estados en el camino feliz y cuatro de salida. Toca uno para ver qué pasa ahí.",
    enLaBeta: "En la beta",
    estadosLead2:
      "el SPEI es simulado y el pago en la testnet de Stellar es real; el retiro todavía es simulado. El depósito solo usa awaiting_deposit, sending, completed y expired: aún no hay reembolsos.",
    salida: "Los 4 estados de salida",
    comoSeGuardan: "Cómo se guardan los estados",
    comoSeGuardanTexto:
      "Los nombres son los mismos que la columna status de ramp_orders en Postgres. Las transiciones permitidas viven en una tabla: cualquier otra se rechaza. El retiro usa los mismos estados (esperar la cripto, convertir y mandar el SPEI). Las órdenes de prueba ya se guardan así.",
    quienActua: "quién actúa",
    comEyebrow: "Comisiones",
    comTitulo: "Todo a la vista, en pesos.",
    comLead1: "La suma del desglose siempre da el total.",
    comLead2: "Una comisión que existe pero vale cero se muestra como $0.00, y la base de datos lo verifica.",
    comCaption: "Ejemplo: depositas $500.00 MXN",
    comRows: [
      ["Comisión de cambio (estimada; aún sin proveedor)", "20 bps", "$1.00"],
      ["Servicio Mongli", "50 bps", "$2.50"],
      ["Comisión de tu app (opcional)", "0 bps", "$0.00"],
      ["Red Stellar", "la paga Mongli (testnet)", "$0.00"],
    ],
    total: "Total",
    comRetiro:
      "En el retiro es igual: los mismos 70 bps sobre el valor en pesos de tu USDC o XLM. Ejemplo: 25 USDC a 19.76 = $494.00, comisiones $3.46, recibes $490.54.",
    apiTitulo: "Tres llamadas y un webhook.",
    apiLead: "Para desarrolladores: diseño de la API v1 definitiva de rampas, aún no pública.",
    apiDetalle: "La rampa de prueba que ya funciona",
    apiDetalle1: "Es otra: POST /api/v1/ramp/orders, documentada en",
    apiDetalle2: ". Ya pide Idempotency-Key: repetir la petición devuelve la misma orden. Lo demás de las llamadas de abajo (montos como texto decimal, prefijos en cada ID) es del diseño v1, aún no público.",
    llamada: "Llamada",
    diseno: "Diseño v1 · aún no existe. Hoy usa POST /api/v1/ramp/orders",
    real: "Funciona hoy",
    cobTitulo: "Lo que funciona hoy, sin adornos.",
    cobNota:
      "«Simulado (cotización real)» significa: el precio sale de datos públicos en vivo y la CLABE se valida de verdad, pero no se mueve dinero.",
    cobProbar: "Prueba el retiro",
    comoEyebrow: "Cómo funciona",
    comoTitulo: "Qué funciona hoy y cómo avanza tu orden.",
    tabs: ["Cobertura", "Estados", "API"],
  },
};

function RampStates({ etherfuse = false }: ConEtherfuse) {
  const [sel, setSel] = useState(1);
  const lang = useLang();
  const x = TX[lang];
  return (
    <div id="estados" className="scroll-mt-52">
      <PanelHead titulo={x.estadosTitulo}>
        {x.estadosLead1} <strong className="font-semibold text-ink">{x.enLaBeta}</strong> {etherfuse ? CON_ETHERFUSE[lang].lead : x.estadosLead2}
      </PanelHead>
      <EstadosCamino sel={sel} setSel={setSel} etherfuse={etherfuse} />
      <div className="mt-3 flex flex-col">
        <Detalle resumen={x.salida}>
          <EstadosSalida etherfuse={etherfuse} />
        </Detalle>
        <Detalle resumen={x.comoSeGuardan}>{x.comoSeGuardanTexto}</Detalle>
      </div>
    </div>
  );
}

function EstadosCamino({ sel, setSel, etherfuse = false }: { sel: number; setSel: (i: number) => void } & ConEtherfuse) {
  const lang = useLang();
  const estados = STATES[lang];
  const s = estadoCon(estados[sel], lang, etherfuse);
  return (
    <>
      <div className="overflow-x-auto pb-2 code-scroll">
        <ol className="flex min-w-[760px] items-center gap-2">
          {estados.map((st, i) => (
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
              {i < estados.length - 1 && <span aria-hidden className="h-px w-4 shrink-0 bg-line-strong" />}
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
            <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-xs text-subtle">{TX[lang].quienActua}: {s.who}</span>
          </p>
          <p className="mt-2 text-[15px] text-muted">{s.d}</p>
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function EstadosSalida({ etherfuse = false }: ConEtherfuse) {
  const lang = useLang();
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {SIDE[lang].map((s) => estadoCon(s, lang, etherfuse)).map((x) => (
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

export function RampFees({ etherfuse = false }: ConEtherfuse) {
  const lang = useLang();
  const x = TX[lang];
  const rows = etherfuse ? x.comRows.map(([a, ...resto], i) => [i === 0 ? CON_ETHERFUSE[lang].comCambio : a, ...resto]) : x.comRows;
  return (
    <Section id="comisiones">
      <div className="grid lg:grid-cols-[1fr_1.1fr] lg:items-start lg:gap-10">
        <SectionHead
          eyebrow={x.comEyebrow}
          title={x.comTitulo}
          lead={
            <>
              {x.comLead1} <span className="text-muted">{x.comLead2}{etherfuse && ` ${CON_ETHERFUSE[lang].comision}`}</span>
            </>
          }
        />
        <Reveal className="overflow-hidden rounded-2xl border border-line bg-surface/85">
          <table className="w-full text-left text-sm">
            <caption className="border-b border-line px-4 py-2.5 text-left sm:px-5 text-xs text-subtle">{etherfuse ? CON_ETHERFUSE[lang].comCaption : x.comCaption}</caption>
            <tbody>
              {rows.map(([a, b, c]) => (
                <tr key={a} className="border-b border-line">
                  <th scope="row" className="px-4 py-2.5 font-normal text-muted sm:px-5">{a}</th>
                  <td className="px-2 py-2.5 font-mono text-xs text-subtle">{b}</td>
                  <td className="tabular px-4 py-2.5 text-right font-mono text-ink sm:px-5">{c}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className="px-4 py-3 font-medium text-ink sm:px-5">{x.total}</th>
                <td className="px-2 py-3 font-mono text-xs text-subtle">0.70 %</td>
                <td className="tabular px-4 py-3 text-right font-mono font-medium text-ink sm:px-5">$3.50</td>
              </tr>
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2.5 text-xs text-subtle sm:px-5">{x.comRetiro}</p>
        </Reveal>
      </div>
    </Section>
  );
}

/* ─────────── Para desarrolladores ─────────── */

/* Las llamadas de diseño empiezan con un comentario que lo dice: alguien que copie el bloque no debe creer que
   /v1/ramp_quotes u /v1/onramps existen (no existen; la rampa de prueba es POST /api/v1/ramp/orders). */
const avisoDiseno: Record<Lang, string> = {
  en: "# v1 design, not live yet. The test ramp today is POST /api/v1/ramp/orders\n",
  es: "# Diseño v1, aún no existe. La rampa de prueba hoy es POST /api/v1/ramp/orders\n",
};
const COTIZAR = `POST /v1/ramp_quotes
Idempotency-Key: 6d1c…
{
  "direction": "on",
  "source": { "currency": "MXN", "amount": "500.00", "rail": "spei" },
  "destination": { "asset": "USDC", "network": "stellar", "wallet": "wal_01J…" }
}
→ 201 { "id": "rq_01JF…", "destination": { "amount": "25.12" }, "expires_at": "…+120s" }`;
const CREAR = `POST /v1/onramps
Idempotency-Key: 9a2e…
{ "quote": "rq_01JF…", "customer": "cus_01J…", "source_account": "pa_01J…" }
→ 201 { "id": "onr_01JF…", "status": "awaiting_deposit",
        "next_action": { "type": "fund_spei", "fund_spei": { "ready": false } } }`;
const webhook = (url: string) => `POST ${url}
webhook-id: msg_01JF…
webhook-timestamp: 1765000000
webhook-signature: v1,K5oZ…
{ "type": "ramp.order.completed",
  "data": { "id": "onr_01JF…", "destination": { "amount": "25.12", "asset": "USDC" },
            "delivery": { "stellar_tx_hash": "a1b2…" } } }`;
const retiro = (c1: string, c2: string) => `# ${c1}
GET /api/v1/quote?from=USDC&to=MXN&amount=25
→ 200 { "direction": "offramp", "amountIn": 25, "assetIn": "USDC",
        "grossMxn": 494.06, "fees": { "mongliBps": 50, "fxBps": 20, "totalMxn": 3.46 },
        "amountOutMxn": 490.6, "limits": { "minIn": 2.54, "maxIn": 1012.01 },
        "expiresAt": "…+120s", "live": true }

# ${c2}
GET /api/v1/quote?from=XLM&to=MXN&amount=500`;

/* [pestaña, código, ¿funciona hoy?] por idioma: mismas llamadas, solo cambian las etiquetas y los comentarios. */
const CALLS: Record<Lang, [string, string, boolean][]> = {
  en: [
    ["1 · Quote", avisoDiseno.en + COTIZAR, false],
    ["2 · Create order", avisoDiseno.en + CREAR, false],
    ["3 · Webhook", avisoDiseno.en + webhook("https://your-app.mx/webhooks"), false],
    [
      "Withdrawal · quote (live today)",
      retiro("Works today, no key needed: public exchange rate + Stellar DEX.", "XLM goes through the DEX first (strict-send XLM → USDC):"),
      true,
    ],
  ],
  es: [
    ["1 · Cotizar", avisoDiseno.es + COTIZAR, false],
    ["2 · Crear orden", avisoDiseno.es + CREAR, false],
    ["3 · Webhook", avisoDiseno.es + webhook("https://tu-app.mx/webhooks"), false],
    [
      "Retiro · cotizar (real hoy)",
      retiro("Funciona hoy, sin llave: tipo de cambio público + DEX de Stellar.", "XLM pasa primero por el DEX (strict-send XLM → USDC):"),
      true,
    ],
  ],
};

function RampDev() {
  const lang = useLang();
  const r = useRuta();
  const x = TX[lang];
  const calls = CALLS[lang];
  const [tab, setTab] = useState(0);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  /* Pestañas accesibles: flechas, Inicio/Fin y foco móvil (solo la activa entra con Tab). */
  const mover = (i: number) => {
    const n = (i + calls.length) % calls.length;
    setTab(n);
    const b = refs.current[n];
    b?.focus();
  };
  return (
    <div id="api-rampas" className="scroll-mt-52">
      <PanelHead titulo={x.apiTitulo}>{x.apiLead}</PanelHead>
      <Detalle resumen={x.apiDetalle} className="-mt-2 mb-3">
        {x.apiDetalle1}{" "}
        <Link href={r("/desarrolladores")} className="font-semibold text-banana-fg underline-offset-4 hover:underline">
          /desarrolladores
        </Link>
        {x.apiDetalle2}
      </Detalle>
      <div className="overflow-hidden rounded-2xl border border-line-strong bg-code shadow-2">
        <div className="flex border-b border-white/10 px-2 pt-2">
          <div role="tablist" aria-label={x.llamada} className="flex min-w-0 overflow-x-auto">
            {calls.map(([k], i) => (
              <button
                key={k}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                id={`${base}-tab-${i}`}
                role="tab"
                type="button"
                aria-selected={tab === i}
                aria-controls={`${base}-panel`}
                tabIndex={tab === i ? 0 : -1}
                onClick={() => setTab(i)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") mover(i + 1);
                  else if (e.key === "ArrowLeft") mover(i - 1);
                  else if (e.key === "Home") mover(0);
                  else if (e.key === "End") mover(calls.length - 1);
                  else return;
                  e.preventDefault();
                }}
                className={`relative min-h-11 shrink-0 cursor-pointer px-3.5 font-mono text-[13px] ${tab === i ? "text-[#f3f0e5]" : "text-[#8f8a78] hover:text-[#d8d4c4]"}`}
              >
                {k}
                {tab === i && <motion.span layoutId="ramp-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#ffd23f]" />}
              </button>
            ))}
          </div>
        </div>
        {/* Estado de la pestaña activa, visible en todos los tamaños (antes solo en sm+ y el mismo para las cuatro). */}
        <p
          aria-live="polite"
          className={`border-b border-white/10 px-4 py-2 font-mono text-xs sm:px-5 ${calls[tab][2] ? "text-[#9be3a8]" : "text-[#ffd23f]"}`}
        >
          {calls[tab][2] ? x.real : x.diseno}
        </p>
        <pre
          id={`${base}-panel`}
          role="tabpanel"
          aria-labelledby={`${base}-tab-${tab}`}
          tabIndex={0}
          className="code-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-[#e8e4d6] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffd23f] sm:p-5"
        >
          <code>{calls[tab][1]}</code>
        </pre>
      </div>
    </div>
  );
}

/* ─────────── Cobertura honesta ─────────── */

/* [nombre, estado, explicación, aviso de beta que va siempre a la vista (opcional)]. `tono` decide el color de la
   etiqueta (antes salía de comparar el texto en español). */
type Tono = "beta" | "no" | "neutro";
const COVER: Record<Lang, [string, string, string, Tono, string?][]> = {
  en: [
    ["SPEI → USDC", "Testnet (simulated SPEI)", "This server isn't connected to the Etherfuse sandbox, so this is a simulation: our own account pays, with a real payment on the Stellar testnet (test USDC with a trustline; otherwise, test XLM).", "beta"],
    ["USDC/XLM → SPEI", "Simulated (real quote)", "Real price and a validated CLABE. The crypto transfer, the SPEI and the settlement are simulated.", "beta"],
    ["MXN → XLM", "Testnet (simulated SPEI)", "In the beta, real test XLM arrives on testnet, with a symbolic equivalence. In production: a path payment through the Stellar DEX.", "beta", "Beta: test XLM with a symbolic equivalence, no value."],
    ["CoDi", "Planned", "QR payment collection, based on what we tested in KioPay. No code in Mongli.mou yet.", "neutro"],
    ["Cash", "Not available", "We did not find a partner with coverage in Mexico.", "no"],
  ],
  es: [
    ["SPEI → USDC", "Testnet (SPEI simulado)", "Este servidor no está conectado al sandbox de Etherfuse, así que es una simulación: paga nuestra propia cuenta, con un pago real en la testnet de Stellar (USDC de prueba con trustline; si no, XLM de prueba).", "beta"],
    ["USDC/XLM → SPEI", "Simulado (cotización real)", "Precio real y CLABE validada. El envío de cripto, el SPEI y la liquidación se simulan.", "beta"],
    ["MXN → XLM", "Testnet (SPEI simulado)", "En la beta llega XLM de prueba real en testnet, con equivalencia simbólica. En producción: path payment por el DEX de Stellar.", "beta", "Beta: XLM de prueba con equivalencia simbólica, sin valor."],
    ["CoDi", "Planeado", "Cobro con QR, basado en lo que probamos en KioPay. Aún no hay código en Mongli.mou.", "neutro"],
    ["Efectivo", "No disponible", "No encontramos un socio con cobertura en México.", "no"],
  ],
};

function RampCoverage({ etherfuse = false }: ConEtherfuse) {
  const lang = useLang();
  const x = TX[lang];
  return (
    <div id="cobertura" className="scroll-mt-52">
      <PanelHead titulo={x.cobTitulo} />
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/85">
        {COVER[lang].map(([t, s, propia, tono, aviso]) => [t, s, etherfuse && t === "SPEI → USDC" ? CON_ETHERFUSE[lang].cobertura : propia, tono, aviso] as const).map(([t, s, d, tono, aviso]) => (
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
                      tono === "beta"
                        ? "bg-banana-soft text-banana-fg"
                        : tono === "no"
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
        {x.cobNota}{" "}
        <a href="#retirar" className="inline-flex min-h-10 items-center text-sm text-banana-fg underline-offset-4 hover:underline">
          {x.cobProbar}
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

export function RampDetails({ etherfuse = false }: ConEtherfuse) {
  const x = TX[useLang()];
  return (
    <Section id="como-funciona">
      <SectionHead eyebrow={x.comoEyebrow} title={x.comoTitulo} />
      <Pestanas
        etiqueta={x.comoEyebrow}
        tabs={[
          { id: "t-cobertura", label: x.tabs[0], contenido: <RampCoverage etherfuse={etherfuse} /> },
          { id: "t-estados", label: x.tabs[1], contenido: <RampStates etherfuse={etherfuse} /> },
          { id: "t-api", label: x.tabs[2], contenido: <RampDev /> },
        ]}
      />
    </Section>
  );
}
