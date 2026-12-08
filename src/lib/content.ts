/* Columna Mongli.mou: «si» = ya funciona hoy en la beta (testnet); «parcial» = una parte funciona y el resto está simulado;
   «no» = todavía no existe (la nota dice «Planeado» y cuándo). Nunca marcar «si» algo que no se puede probar hoy. */
export type Cell = { v: "si" | "no" | "parcial"; note: string };
export type Row = { feature: string; mongli: Cell; accesly: Cell; pollar: Cell };

export const COMPARISON: Row[] = [
  {
    feature: "Wallets sin frase semilla",
    mongli: { v: "si", note: "Passkey nativa (secp256r1) en smart account de OpenZeppelin; demo en testnet en /wallets, sin relayer propio aún" },
    accesly: { v: "si", note: "Correo, Google o passkey; Smart Account de OpenZeppelin" },
    pollar: { v: "si", note: "Turnkey en producción; passkey opcional" },
  },
  {
    feature: "Rampa de pesos (MXN)",
    mongli: { v: "parcial", note: "Cotización real de depósito y retiro. Depósito: SPEI simulado y liquidación real en testnet (USDC o XLM de prueba, hash en /evidencia). Retiro: simulado. Planeado: Etherfuse (sin acuerdo firmado) y CoDi" },
    accesly: { v: "parcial", note: "Solo vía Etherfuse" },
    pollar: { v: "parcial", note: "MXN/SPEI en su modelo; activo en Live sin confirmar" },
  },
  {
    feature: "Funciona como anchor (SEP-6/12/24/31/38)",
    mongli: { v: "no", note: "Planeado para mainnet (SEP-24/38 propio), para que otras wallets nos usen. Hoy no existe" },
    accesly: { v: "no", note: "Consume Etherfuse" },
    pollar: { v: "no", note: "Orquesta anchors de terceros" },
  },
  {
    feature: "Cobros: links y QR",
    mongli: { v: "no", note: "Planeado: links, QR y checkout con webhook. Hoy no existe" },
    accesly: { v: "parcial", note: "Piloto de terminal NFC para transporte" },
    pollar: { v: "no", note: "«Pollar Pay» anunciado como próximo" },
  },
  {
    feature: "Verificación como API (correo, teléfono, CLABE, RFC, CURP)",
    mongli: { v: "si", note: "Endpoints públicos hoy para CLABE, RFC, CURP, correo y direcciones Stellar, sin abrir wallet. Teléfono: planeado" },
    accesly: { v: "parcial", note: "Correo dentro de su login; CLABE al registrar banco" },
    pollar: { v: "parcial", note: "Bloquea correos desechables; KYC con Didit" },
  },
  {
    feature: "Webhooks de eventos on-chain",
    mongli: { v: "parcial", note: "Webhooks de prueba firmados (Standard Webhooks) con reintentos desde /consola; todavía sin eventos on-chain reales" },
    accesly: { v: "si", note: "wallet, tx y kyc" },
    pollar: { v: "parcial", note: "Solo órdenes de rampa; on-chain «próximamente»" },
  },
  {
    feature: "Ledger de doble partida y validaciones en BD",
    mongli: { v: "parcial", note: "Esquema Postgres con CHECK, triggers y RLS por app, con pruebas; aún no está en producción ni conectado a la API" },
    accesly: { v: "no", note: "DynamoDB sin esquema relacional" },
    pollar: { v: "parcial", note: "Postgres con historial de transacciones" },
  },
  {
    feature: "Precios públicos",
    mongli: { v: "si", note: "Tabla propuesta publicada en /precios; nada se cobra en la beta" },
    accesly: { v: "no", note: "Hay que contactarlos" },
    pollar: { v: "no", note: "Solo dentro del dashboard" },
  },
  {
    feature: "Foco México",
    mongli: { v: "si", note: "Validación de CLABE, RFC y CURP y cotización en pesos hoy; CoDi, SPEI real, CFDI y PLD planeados" },
    accesly: { v: "si", note: "Equipo mexicano; pilotos en Morelos y Edomex" },
    pollar: { v: "parcial", note: "Bolivia, Brasil y Argentina primero" },
  },
];

export const ROADMAP = [
  {
    phase: "Fase 0",
    title: "Plan, marca y demo",
    when: "1–4 dic 2026",
    status: "done" as const,
    items: ["Investigación y plan maestro", "Marca, landing y consola demo", "API pública de verificación y cotización"],
  },
  {
    phase: "Fase 1",
    title: "Beta en testnet",
    when: "dic 2026 – feb 2027",
    status: "now" as const,
    items: [
      "Wallets de testnet desde el navegador (hecho)",
      "Esquema Postgres con validaciones probadas (hecho)",
      "Wallets con passkey en testnet (hecho; falta un relayer propio que patrocine las comisiones)",
      "Llaves de prueba y webhooks firmados (hecho, modo prueba)",
      "Retiro USDC/XLM → pesos con cotización real (hecho; SPEI simulado)",
      "Depósito con liquidación real en testnet: SPEI simulado, pago de prueba en Stellar con memo y hash públicos en /evidencia (hecho)",
      "API de pagos y saldos reclamables en testnet con Idempotency-Key, sin base de datos (hecho, modo prueba)",
      "Interest Form del SCF + capítulo Stellar México",
      "On-ramp MXN→USDC con Etherfuse sandbox",
    ],
  },
  {
    phase: "Fase 2",
    title: "Instawards",
    when: "ene – mar 2027",
    status: "later" as const,
    items: ["#1 Ramp API en testnet (US$3–5K)", "#2 Verify, KYC por niveles y conciliación", "Evidencia: 3 apps externas y hashes en testnet"],
  },
  {
    phase: "Fase 3",
    title: "Build Award",
    when: "Ronda #47 o #48",
    status: "later" as const,
    items: ["Integration Track del SCF", "Pagos 10/20/30/40 por entregable", "Threat model STRIDE en el segundo tranche"],
  },
  {
    phase: "Fase 4",
    title: "Mainnet",
    when: "abr – jul 2027",
    status: "later" as const,
    items: ["Opinión legal y Etherfuse en producción", "Auditoría con Audit Bank", "Anchor SEP-24/38 propio, límites bajos al inicio"],
  },
  {
    phase: "Fase 5",
    title: "Crecer",
    when: "H2 2027",
    status: "later" as const,
    items: ["Dispersión masiva y rendimiento en CETES", "Segunda fuente de liquidez (Koywe o Bitso)", "SDKs Python y Go · servidor MCP"],
  },
];

export const PRICING = [
  { name: "Sandbox", price: "$0", unit: "", lines: ["Todo en testnet", "Simulador de depósitos y retiros", "Hoy: 60 peticiones/min por IP, 300/min con sk_test"] },
  { name: "Inicio", price: "$0", unit: "/mes", lines: ["1,000 wallets activas y 5,000 operaciones gratis", "Luego $0.20 por wallet activa", "y $0.10 por operación"], highlight: true },
  { name: "Rampas", price: "0.50 %", unit: "por operación", lines: ["Más el costo del proveedor, desglosado", "Recibo con red, cambio y nuestra parte", "Sin saldo mínimo"] },
  { name: "Pro", price: "$1,999", unit: "/mes", lines: ["SLA 99.9 % y 100 rps", "Soporte prioritario", "Logs de 90 días"] },
];

/* Cada respuesta: una frase corta (`a`) y viñetas cortas (`puntos`) con el resto de los datos. */
export const FAQ: { q: string; a: string; puntos: string[] }[] = [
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
      "Para el SPEI y la liquidación planeamos usar Etherfuse, la rampa MXN de referencia en Stellar. Todavía no hay acuerdo firmado.",
      "La cotización sí es real.",
      "En la beta, el pago en Stellar sale de verdad en testnet, con activos de prueba.",
      "Cada depósito se conciliará contra su referencia antes de acreditar.",
    ],
  },
  {
    q: "¿Qué pasa si algo falla a media rampa?",
    a: "Así lo diseñamos; el flujo completo llega con la rampa real.",
    puntos: [
      "La operación queda en un estado claro del ledger.",
      "Se reembolsa con el proveedor del riel.",
      "Tu servidor recibe un webhook con la causa.",
      "Ya están validadas las transiciones en el esquema de la base de datos.",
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
      "Lo más probable es Rabet, la wallet de Stellar, que soportamos con Stellar Wallets Kit.",
      "La otra opción es Stellar Wave, el programa que paga por resolver issues de repos abiertos; también lo usaremos.",
    ],
  },
];
