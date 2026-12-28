import type { Lang } from "@/lib/i18n";

/** Un texto en los dos idiomas. */
export type L = Record<Lang, string>;

/* Columna Mongli.mou: «si» = ya funciona hoy en la beta (testnet); «parcial» = una parte funciona y el resto está simulado;
   «no» = todavía no existe (la nota dice «Planeado» y cuándo). Nunca marcar «si» algo que no se puede probar hoy.
   La marca (v) es la misma en los dos idiomas; solo cambia el texto. */
export type Cell = { v: "si" | "no" | "parcial"; note: L };
export type Row = { feature: L; mongli: Cell; accesly: Cell; pollar: Cell };

export const COMPARISON: Row[] = [
  {
    feature: { es: "Wallets sin frase semilla", en: "Wallets without a seed phrase" },
    mongli: {
      v: "si",
      note: {
        es: "Passkey nativa (secp256r1) en smart account de OpenZeppelin; demo en testnet en /wallets, sin relayer propio aún",
        en: "Native passkey (secp256r1) on an OpenZeppelin smart account; testnet demo at /wallets, no relayer of our own yet",
      },
    },
    accesly: { v: "si", note: { es: "Correo, Google o passkey; Smart Account de OpenZeppelin", en: "Email, Google or passkey; OpenZeppelin Smart Account" } },
    pollar: { v: "si", note: { es: "Turnkey en producción; passkey opcional", en: "Turnkey in production; optional passkey" } },
  },
  {
    feature: { es: "Rampa de pesos (MXN)", en: "Peso ramp (MXN)" },
    mongli: {
      v: "parcial",
      note: {
        es: "Cotización real de depósito y retiro. Depósito: SPEI simulado y entrega real en testnet, con hash en /evidencia (USDC de prueba desde el sandbox de Etherfuse; XLM desde nuestra cuenta). Retiro: simulado. Planeado: producción con Etherfuse (sin acuerdo firmado) y CoDi",
        en: "Real deposit and withdrawal quotes. Deposit: simulated SPEI and real testnet delivery, with its hash on /evidencia (test USDC from the Etherfuse sandbox; XLM from our account). Withdrawal: simulated. Planned: production with Etherfuse (no signed agreement) and CoDi",
      },
    },
    accesly: { v: "parcial", note: { es: "Solo vía Etherfuse", en: "Only through Etherfuse" } },
    pollar: {
      v: "parcial",
      note: { es: "MXN/SPEI en su modelo; activo en Live sin confirmar", en: "MXN/SPEI in their model; not confirmed as active in Live" },
    },
  },
  {
    feature: { es: "Funciona como anchor (SEP-6/12/24/31/38)", en: "Works as an anchor (SEP-6/12/24/31/38)" },
    mongli: {
      v: "no",
      note: {
        es: "Planeado para mainnet (SEP-24/38 propio), para que otras wallets nos usen. Hoy no existe",
        en: "Planned for mainnet (our own SEP-24/38), so other wallets can use us. It doesn't exist today",
      },
    },
    accesly: { v: "no", note: { es: "Consume Etherfuse", en: "Consumes Etherfuse" } },
    pollar: { v: "no", note: { es: "Orquesta anchors de terceros", en: "Orchestrates third-party anchors" } },
  },
  {
    feature: { es: "Cobros: links y QR", en: "Payment collection: links and QR" },
    mongli: {
      v: "no",
      note: {
        es: "Planeado: links, QR y checkout con webhook. Hoy no existe",
        en: "Planned: links, QR and checkout with a webhook. It doesn't exist today",
      },
    },
    accesly: { v: "parcial", note: { es: "Piloto de terminal NFC para transporte", en: "NFC terminal pilot for public transit" } },
    pollar: { v: "no", note: { es: "«Pollar Pay» anunciado como próximo", en: "“Pollar Pay” announced as coming next" } },
  },
  {
    feature: {
      es: "Verificación como API (correo, CLABE, RFC, CURP)",
      en: "Verification as an API (email, CLABE, RFC, CURP)",
    },
    mongli: {
      v: "si",
      note: {
        es: "Endpoints públicos hoy para CLABE, RFC, CURP, correo y direcciones Stellar, sin abrir wallet. Teléfono: planeado",
        en: "Public endpoints today for CLABE, RFC, CURP, email and Stellar addresses, no wallet needed. Phone: planned",
      },
    },
    accesly: {
      v: "parcial",
      note: { es: "Correo dentro de su login; CLABE al registrar banco", en: "Email inside their login; CLABE when registering a bank account" },
    },
    pollar: { v: "parcial", note: { es: "Bloquea correos desechables; KYC con Didit", en: "Blocks disposable emails; KYC with Didit" } },
  },
  {
    feature: { es: "Webhooks de eventos on-chain", en: "Webhooks for on-chain events" },
    mongli: {
      v: "parcial",
      note: {
        es: "Webhooks firmados (Standard Webhooks) de payment.completed, claim.created y ramp.order.* en testnet; los de la rampa se guardan y se reintentan por 3 días",
        en: "Signed webhooks (Standard Webhooks) for payment.completed, claim.created and ramp.order.* on testnet; ramp events are stored and retried for 3 days",
      },
    },
    accesly: { v: "si", note: { es: "wallet, tx y kyc", en: "wallet, tx and kyc" } },
    pollar: { v: "parcial", note: { es: "Solo órdenes de rampa; on-chain «próximamente»", en: "Ramp orders only; on-chain “coming soon”" } },
  },
  {
    feature: { es: "Ledger de doble partida y validaciones en BD", en: "Double-entry ledger and database validations" },
    mongli: {
      v: "no",
      note: {
        es: "Las órdenes de prueba de la rampa se guardan en Postgres con CHECK y triggers. El ledger de doble partida es planeado: existe en el esquema, probado en CI",
        en: "Test ramp orders are stored in Postgres with CHECK and triggers. The double-entry ledger is planned: it exists in the schema, tested in CI",
      },
    },
    accesly: { v: "no", note: { es: "DynamoDB sin esquema relacional", en: "DynamoDB with no relational schema" } },
    pollar: { v: "parcial", note: { es: "Postgres con historial de transacciones", en: "Postgres with transaction history" } },
  },
  {
    feature: { es: "Precios públicos", en: "Public pricing" },
    mongli: {
      v: "si",
      note: {
        es: "Tabla propuesta publicada en /precios; nada se cobra en la beta",
        en: "Proposed table published at /precios; nothing is charged during the beta",
      },
    },
    accesly: { v: "no", note: { es: "Hay que contactarlos", en: "You have to contact them" } },
    pollar: { v: "no", note: { es: "Solo dentro del dashboard", en: "Only inside the dashboard" } },
  },
  {
    feature: { es: "Foco México", en: "Mexico focus" },
    mongli: {
      v: "si",
      note: {
        es: "Validación de CLABE, RFC y CURP y cotización en pesos hoy; CoDi, SPEI real, CFDI y PLD planeados",
        en: "CLABE, RFC and CURP validation and peso quotes today; CoDi, real SPEI, CFDI e-invoicing and AML (PLD) planned",
      },
    },
    accesly: { v: "si", note: { es: "Equipo mexicano; pilotos en Morelos y Edomex", en: "Mexican team; pilots in Morelos and the State of Mexico" } },
    pollar: { v: "parcial", note: { es: "Bolivia, Brasil y Argentina primero", en: "Bolivia, Brazil and Argentina first" } },
  },
];

/* Hoja de ruta. `id` es el ancla de cada fase (#fase-0 … #fase-5), igual en los dos idiomas.
   Fase 2 sigue a docs/instawards/APPROVED-SCOPE.md (lo aprobado el 14-dic-2026): sprint de 30 días con D1, D2 y D3.
   Que la solicitud esté en revisión no significa que esté aprobada: no decirlo hasta que la SDF responda. */
type Fase = { phase: string; title: string; when: string; items: string[] };
export type FaseRuta = { id: string; status: "done" | "now" | "next" | "later" } & Record<Lang, Fase>;

export const ROADMAP: FaseRuta[] = [
  {
    id: "fase-0",
    status: "done",
    es: {
      phase: "Fase 0",
      title: "Plan, marca y demo",
      when: "1–4 dic 2026",
      items: ["Investigación y plan maestro", "Marca, landing y consola demo", "API pública de verificación y cotización"],
    },
    en: {
      phase: "Phase 0",
      title: "Plan, brand and demo",
      when: "Dec 1–4, 2026",
      items: ["Research and master plan", "Brand, landing page and demo console", "Public verification and quote API"],
    },
  },
  {
    id: "fase-1",
    status: "now",
    es: {
      phase: "Fase 1",
      title: "Beta en testnet",
      when: "5 dic 2026 – inicio del sprint",
      items: [
        "Wallets de testnet desde el navegador (hecho)",
        "Esquema Postgres con validaciones probadas en CI (hecho)",
        "Wallets con passkey en testnet (hecho; falta un relayer propio que patrocine las comisiones)",
        "Llaves de prueba y webhooks firmados (hecho, modo prueba)",
        "Retiro USDC/XLM → pesos: cotización real (hecho); el resto del retiro es simulado en el navegador",
        "Depósito con liquidación real en testnet: SPEI simulado, pago de prueba en Stellar con memo y hash públicos en /evidencia (hecho)",
        "API de pagos y saldos reclamables en testnet con Idempotency-Key, sin base de datos (hecho, modo prueba)",
        "Solicitud de Instawards enviada con el capítulo Stellar México (hecho, 7 dic 2026)",
        "Instaward aprobado; KYC y formularios fiscales enviados (hecho, 14–17 dic 2026)",
      ],
    },
    en: {
      phase: "Phase 1",
      title: "Testnet beta",
      when: "Dec 5, 2026 – sprint start",
      items: [
        "Testnet wallets from the browser (done)",
        "Postgres schema with validations tested in CI (done)",
        "Passkey wallets on testnet (done; still missing our own relayer to sponsor fees)",
        "Test keys and signed webhooks (done, test mode)",
        "USDC/XLM → pesos withdrawal: real quotes (done); the rest of the withdrawal is simulated in the browser",
        "Deposit with real testnet settlement: simulated SPEI, test payment on Stellar with public memo and hash on /evidencia (done)",
        "Testnet payments and claimable balances API with Idempotency-Key, no database (done, test mode)",
        "Instawards application sent with the Stellar Mexico chapter (done, Dec 7, 2026)",
        "Instaward approved; KYC and tax forms submitted (done, Dec 14–17, 2026)",
      ],
    },
  },
  {
    id: "fase-2",
    status: "next",
    es: {
      phase: "Fase 2",
      title: "Instawards",
      when: "Sprint del 4 ene al 2 feb 2027",
      items: [
        "Instaward aprobado el 14 dic 2026: US$5,000 en XLM para un sprint de 30 días",
        "D1 · Rampa MXN con el sandbox de Etherfuse v2 a través de la API de Mongli.mou (conexión hecha; faltan las 20 o más órdenes del sprint con hash)",
        "D2 · Módulo de passkey y patrocinador de comisiones en @mongli-mou/sdk (ya adelantado), app de ejemplo y 30 wallets",
        "D3 · Órdenes guardadas en Postgres, conciliación contra Horizon, uptime en /estado y 5 pilotos",
      ],
    },
    en: {
      phase: "Phase 2",
      title: "Instawards",
      when: "Sprint from Jan 4 to Feb 2, 2027",
      items: [
        "Instaward approved on Dec 14, 2026: US$5,000 in XLM for a 30-day sprint",
        "D1 · Etherfuse v2 sandbox on-ramp through the Mongli.mou API (connection built; the 20+ sprint orders with hashes are still to do)",
        "D2 · Passkey + fee-sponsor module for @mongli-mou/sdk (built early), example app and 30 wallets",
        "D3 · Orders persisted in Postgres, reconciliation against Horizon, uptime on /estado and 5 pilots",
      ],
    },
  },
  {
    id: "fase-3",
    status: "later",
    es: {
      phase: "Fase 3",
      title: "Build Award",
      when: "Ronda #47 o #48",
      items: [
        "Integration Track del SCF",
        "Pagos 10/20/30/40 por entregable",
        "Modelo de amenazas STRIDE en el segundo tramo",
        "Instaward de seguimiento (si aplica): KYC por niveles y conciliación de tres vías",
      ],
    },
    en: {
      phase: "Phase 3",
      title: "Build Award",
      when: "Round #47 or #48",
      items: [
        "SCF Integration Track",
        "10/20/30/40 payments per deliverable",
        "STRIDE threat model in the second tranche",
        "Follow-on Instaward (if eligible): tiered KYC and three-way reconciliation",
      ],
    },
  },
  {
    id: "fase-4",
    status: "later",
    es: {
      phase: "Fase 4",
      title: "Mainnet",
      when: "abr – jul 2027",
      items: ["Opinión legal y Etherfuse en producción", "Auditoría con Audit Bank", "Anchor SEP-24/38 propio, límites bajos al inicio"],
    },
    en: {
      phase: "Phase 4",
      title: "Mainnet",
      when: "Apr – Jul 2027",
      items: ["Legal opinion and Etherfuse in production", "Audit through the Audit Bank", "Our own SEP-24/38 anchor, low limits at launch"],
    },
  },
  {
    id: "fase-5",
    status: "later",
    es: {
      phase: "Fase 5",
      title: "Crecer",
      when: "H2 2027",
      items: ["Dispersión masiva y rendimiento en CETES", "Segunda fuente de liquidez (Koywe o Bitso)", "SDKs Python y Go · servidor MCP"],
    },
    en: {
      phase: "Phase 5",
      title: "Grow",
      when: "H2 2027",
      items: ["Bulk payouts and CETES yield", "Second liquidity source (Koywe or Bitso)", "Python and Go SDKs · MCP server"],
    },
  },
];

/* Precios en pesos mexicanos (MXN), sin IVA, en los dos idiomas. */
type Plan = { name: string; price: string; unit: string; lines: string[] };
export type PlanPrecio = { id: string; highlight?: boolean } & Record<Lang, Plan>;

export const PRICING: PlanPrecio[] = [
  {
    id: "sandbox",
    es: { name: "Sandbox", price: "$0", unit: "", lines: ["Todo en testnet", "Simulador de depósitos y retiros", "Hoy: 60 peticiones/min por IP, 300/min con sk_test"] },
    en: { name: "Sandbox", price: "$0", unit: "", lines: ["Everything on testnet", "Deposit and withdrawal simulator", "Today: 60 requests/min per IP, 300/min with sk_test"] },
  },
  {
    id: "inicio",
    highlight: true,
    es: { name: "Inicio", price: "$0", unit: "/mes", lines: ["1,000 wallets activas y 5,000 operaciones gratis", "Luego $0.20 por wallet activa", "y $0.10 por operación"] },
    en: { name: "Starter", price: "$0", unit: "/month", lines: ["1,000 active wallets and 5,000 operations free", "Then $0.20 per active wallet", "and $0.10 per operation"] },
  },
  {
    id: "rampas",
    es: { name: "Rampas", price: "0.50 %", unit: "por operación", lines: ["Más el costo del proveedor, desglosado", "Recibo con red, cambio y nuestra parte", "Sin saldo mínimo"] },
    en: { name: "Ramps", price: "0.50 %", unit: "per operation", lines: ["Plus the provider's cost, itemized", "Receipt with network, FX and our share", "No minimum balance"] },
  },
  {
    id: "pro",
    es: { name: "Pro", price: "$1,999", unit: "/mes", lines: ["SLA 99.9 % y 100 rps", "Soporte prioritario", "Logs de 90 días"] },
    en: { name: "Pro", price: "$1,999", unit: "/month", lines: ["99.9 % SLA and 100 rps", "Priority support", "90-day logs"] },
  },
];

/* Cada respuesta: una frase corta (`a`) y viñetas cortas (`puntos`) con el resto de los datos. */
type Pregunta = { q: string; a: string; puntos: string[] };

export const FAQ: Record<Lang, Pregunta[]> = {
  es: [
    {
      q: "¿Mongli.mou ya mueve dinero real?",
      a: "Todavía no: lo que mueve pesos (el SPEI) está simulado y marcado así.",
      puntos: [
        "Ya funciona de verdad la API de verificación: CLABE, RFC, CURP, correo y direcciones de Stellar.",
        "También las cotizaciones de depósito y de retiro, con datos públicos.",
        "Wallets con passkey en testnet y llaves de prueba con webhooks firmados de ejemplo.",
        "En el depósito, la liquidación sí sale en la testnet de Stellar, con USDC o XLM de prueba sin valor.",
        "Cada pago queda listado con su hash en /evidencia.",
        "Mainnet llega después de la auditoría y del award del SCF.",
      ],
    },
    {
      q: "¿Quién guarda las llaves de mis usuarios?",
      a: "Nadie más que ellos: la llave privada no sale del teléfono.",
      puntos: [
        "Las wallets son cuentas de contrato en Soroban, firmadas con la passkey del dispositivo.",
        "Ya puedes probarlo en la testnet en /wallets.",
        "En esa demo, las comisiones de red las paga una cuenta de prueba creada en tu navegador, que no puede mover tus fondos.",
        "Después: patrocinio con un relayer propio y políticas por app.",
      ],
    },
    {
      q: "¿Cómo entran los pesos?",
      a: "Entrarán por SPEI o CoDi; hoy el SPEI está simulado.",
      puntos: [
        "El cobro CoDi partirá de lo que ya probamos en KioPay.",
        "Para el SPEI y la liquidación planeamos usar Etherfuse, la rampa MXN de referencia en Stellar. Hoy usamos su sandbox en los depósitos a USDC; todavía no hay acuerdo firmado para producción.",
        "La cotización sí es real.",
        "En la beta, el pago en Stellar sale de verdad en testnet, con activos de prueba.",
        "Cada depósito se conciliará contra su referencia antes de acreditar.",
      ],
    },
    {
      q: "¿Qué pasa si algo falla a media rampa?",
      a: "Así lo diseñamos; el flujo completo llega con la rampa real.",
      puntos: [
        "La operación quedará en un estado claro del ledger (planeado).",
        "Se reembolsará con el proveedor del riel (planeado: en la beta no hay pesos reales que reembolsar).",
        "Tu servidor recibirá un webhook con la causa.",
        "La base de datos ya valida cada cambio de estado en las órdenes de prueba.",
        "La firma de webhooks ya se puede probar en /consola.",
      ],
    },
    {
      q: "¿En qué se diferencia de Accesly o Pollar?",
      a: "Ellos se enfocan en wallets embebidas y en orquestar rampas de terceros.",
      puntos: [
        "Nuestro plan es la infraestructura completa: rampa en México, anchor con SEPs, cobros, verificación como API y un ledger auditable.",
        "Con precios públicos.",
        "Hoy, en la beta: verificación como API, cotizaciones, wallets con passkey en testnet y webhooks de prueba.",
        "La liquidación de depósitos ya sale en testnet (con SPEI simulado).",
        "Después: la rampa con pesos reales, el anchor y los cobros.",
      ],
    },
    {
      q: "¿Qué es «Stellar reinbet»?",
      a: "Así nos llegó por dictado.",
      puntos: [
        "Lo más probable es Rabet, la wallet de Stellar; planeamos soportarla con Stellar Wallets Kit.",
        "La otra opción es Stellar Wave, el programa que paga por resolver issues de repos abiertos; también lo usaremos.",
      ],
    },
  ],
  en: [
    {
      q: "Does Mongli.mou move real money yet?",
      a: "Not yet: the part that moves pesos (SPEI) is simulated and labeled as such.",
      puntos: [
        "The verification API really works today: CLABE, RFC, CURP, email and Stellar addresses.",
        "So do deposit and withdrawal quotes, built from public data.",
        "Passkey wallets on testnet, and test keys with signed sample webhooks.",
        "On deposits, settlement really goes out on Stellar testnet, with valueless test USDC or XLM.",
        "Every payment is listed with its hash on /evidencia.",
        "Mainnet comes after the audit and the SCF award.",
      ],
    },
    {
      q: "Who holds my users' keys?",
      a: "Only they do: the private key never leaves the phone.",
      puntos: [
        "Wallets are Soroban contract accounts, signed with the device's passkey.",
        "You can already try it on testnet at /wallets.",
        "In that demo, network fees are paid by a test account created in your browser, which can't move your funds.",
        "Later: fee sponsorship through our own relayer, with per-app policies.",
      ],
    },
    {
      q: "How do pesos come in?",
      a: "They will come in through SPEI or CoDi; today SPEI is simulated.",
      puntos: [
        "CoDi collection will build on what we already tested in KioPay.",
        "For SPEI and settlement we plan to use Etherfuse, the reference MXN ramp on Stellar. Today we use its sandbox for USDC deposits; there is no signed production agreement yet.",
        "The quote is real.",
        "In the beta, the Stellar payment really goes out on testnet, with test assets.",
        "Each deposit will be reconciled against its reference before it's credited.",
      ],
    },
    {
      q: "What happens if something fails mid-ramp?",
      a: "Here's the design; the full flow ships with the real ramp.",
      puntos: [
        "The operation will land in a clear ledger state (planned).",
        "It will be refunded through the rail provider (planned: the beta has no real pesos to refund).",
        "Your server will get a webhook with the cause.",
        "The database already validates every state change in test orders.",
        "You can already test webhook signing at /consola.",
      ],
    },
    {
      q: "How is it different from Accesly or Pollar?",
      a: "They focus on embedded wallets and on orchestrating third-party ramps.",
      puntos: [
        "Our plan is the full infrastructure: a ramp in Mexico, an anchor with SEPs, payment collection, verification as an API and an auditable ledger.",
        "With public pricing.",
        "Today, in the beta: verification as an API, quotes, passkey wallets on testnet and test webhooks.",
        "Deposit settlement already goes out on testnet (with simulated SPEI).",
        "Later: the ramp with real pesos, the anchor and payment collection.",
      ],
    },
    {
      q: "What is “Stellar reinbet”?",
      a: "That's how it reached us, through voice dictation.",
      puntos: [
        "Most likely it's Rabet, the Stellar wallet, which we plan to support through Stellar Wallets Kit.",
        "The other option is Stellar Wave, the program that pays contributors to solve issues in open repos; we'll use it too.",
      ],
    },
  ],
};
