import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BadgeCheck,
  BookOpenCheck,
  Coins,
  Fingerprint,
  Landmark,
  Link2,
  MailCheck,
  Send,
  Webhook,
  Fuel,
  Users,
} from "lucide-react";

export type Product = {
  id: string;
  name: string;
  line: string;
  endpoint: string;
  method: "GET" | "POST";
  icon: LucideIcon;
  tone: "accent" | "info" | "gold";
  tags: string[];
  size?: "wide" | "tall";
};

export const PRODUCTS: Product[] = [
  {
    id: "ramps",
    name: "Rampa MXN",
    line: "Pesos por SPEI o CoDi entran y salen como USDC o XLM. Cotización con tiempo límite, conciliación automática y validaciones en base de datos.",
    endpoint: "/v1/ramps/quotes",
    method: "POST",
    icon: ArrowLeftRight,
    tone: "gold",
    tags: ["SEP-24", "SEP-38", "SPEI", "CoDi"],
    size: "wide",
  },
  {
    id: "wallets",
    name: "Smart wallets",
    line: "Cuentas de contrato en Soroban que se abren con huella o Face ID. Sin frase semilla.",
    endpoint: "/v1/wallets",
    method: "POST",
    icon: Fingerprint,
    tone: "accent",
    tags: ["passkeys", "Soroban"],
  },
  {
    id: "auth",
    name: "Auth y correo",
    line: "Registro con correo y código, verificación de dominio y entregabilidad, sesión con passkey.",
    endpoint: "/v1/auth/email/otp",
    method: "POST",
    icon: MailCheck,
    tone: "info",
    tags: ["OTP", "SEP-10"],
  },
  {
    id: "payments",
    name: "Pagos",
    line: "Envía y recibe XLM o USDC, con conversión en ruta por el DEX de Stellar.",
    endpoint: "/v1/payments",
    method: "POST",
    icon: Send,
    tone: "accent",
    tags: ["path payments", "≈5 s"],
  },
  {
    id: "sponsor",
    name: "Gas patrocinado",
    line: "Tus usuarios no necesitan XLM: pagamos comisión y reservas con fee-bump y cuentas patrocinadas.",
    endpoint: "/v1/sponsor/transactions",
    method: "POST",
    icon: Fuel,
    tone: "info",
    tags: ["fee-bump", "reserves"],
  },
  {
    id: "kyc",
    name: "KYC / KYB",
    line: "Niveles de verificación por usuario, reutilizables entre apps y compatibles con anchors.",
    endpoint: "/v1/customers",
    method: "POST",
    icon: BadgeCheck,
    tone: "gold",
    tags: ["SEP-12", "PLD"],
  },
  {
    id: "payouts",
    name: "Dispersión",
    line: "Paga a cientos de personas en una llamada: nómina, remesas, premios o reembolsos.",
    endpoint: "/v1/payouts/batch",
    method: "POST",
    icon: Users,
    tone: "accent",
    tags: ["batch", "SEP-31"],
  },
  {
    id: "links",
    name: "Links de cobro",
    line: "Un enlace o QR que cobra en pesos o en USDC y avisa a tu servidor cuando se paga.",
    endpoint: "/v1/payment-links",
    method: "POST",
    icon: Link2,
    tone: "info",
    tags: ["QR", "checkout"],
  },
  {
    id: "webhooks",
    name: "Webhooks firmados",
    line: "Eventos con firma HMAC, reintentos con espera creciente y registro para reenviar.",
    endpoint: "/v1/webhooks",
    method: "POST",
    icon: Webhook,
    tone: "gold",
    tags: ["HMAC", "reintentos"],
  },
  {
    id: "ledger",
    name: "Ledger y conciliación",
    line: "Libro de doble partida en enteros: cada movimiento cuadra contra la red y contra el banco.",
    endpoint: "/v1/ledger/entries",
    method: "GET",
    icon: BookOpenCheck,
    tone: "accent",
    tags: ["doble partida", "auditoría"],
    size: "wide",
  },
];

export const MARQUEE = [
  "Soroban",
  "Passkeys",
  "SEP-10",
  "SEP-12",
  "SEP-24",
  "SEP-31",
  "SEP-38",
  "USDC",
  "XLM",
  "SPEI",
  "CoDi",
  "Webhooks",
  "Fee-bump",
  "Idempotencia",
  "Doble partida",
  "Testnet → Mainnet",
];

export const ICONS = { Coins, Landmark };

/* ───────────── Comparativa (fuente: docs/investigacion/01-accesly.md y 02-pollar.md, dic-2026) ─────────────
   Mongli.mou describe lo PLANEADO para la beta; Accesly y Pollar, lo que su código y docs muestran hoy. */
export type Cell = { v: "si" | "no" | "parcial"; note: string };
export type Row = { feature: string; mongli: Cell; accesly: Cell; pollar: Cell };

export const COMPARISON: Row[] = [
  {
    feature: "Wallets sin frase semilla",
    mongli: { v: "si", note: "Passkey nativa (secp256r1) en cuenta de contrato" },
    accesly: { v: "si", note: "Correo, Google o passkey; Smart Account de OpenZeppelin" },
    pollar: { v: "si", note: "Turnkey en producción; passkey opcional" },
  },
  {
    feature: "Rampa de pesos (MXN)",
    mongli: { v: "si", note: "Cobro CoDi (base KioPay) + Etherfuse por SPEI, con ruteo a otros anchors" },
    accesly: { v: "parcial", note: "Solo vía Etherfuse" },
    pollar: { v: "parcial", note: "MXN/SPEI en su modelo; activo en Live sin confirmar" },
  },
  {
    feature: "Funciona como anchor (SEP-6/12/24/31/38)",
    mongli: { v: "si", note: "Lo exponemos para que Lobstr, Beans o Vibrant nos usen" },
    accesly: { v: "no", note: "Consume Etherfuse" },
    pollar: { v: "no", note: "Orquesta anchors de terceros" },
  },
  {
    feature: "Cobros: links y QR",
    mongli: { v: "si", note: "Links, QR y checkout con webhook" },
    accesly: { v: "parcial", note: "Piloto de terminal NFC para transporte" },
    pollar: { v: "no", note: "«Pollar Pay» anunciado como próximo" },
  },
  {
    feature: "Verificación como API (correo, teléfono, CLABE, RFC, CURP)",
    mongli: { v: "si", note: "Endpoints independientes, sin abrir wallet" },
    accesly: { v: "parcial", note: "Correo dentro de su login; CLABE al registrar banco" },
    pollar: { v: "parcial", note: "Bloquea correos desechables; KYC con Didit" },
  },
  {
    feature: "Webhooks de eventos on-chain",
    mongli: { v: "si", note: "Pagos, rampas y contratos, con firma y reintentos" },
    accesly: { v: "si", note: "wallet, tx y kyc" },
    pollar: { v: "parcial", note: "Solo órdenes de rampa; on-chain «próximamente»" },
  },
  {
    feature: "Ledger de doble partida y validaciones en BD",
    mongli: { v: "si", note: "Postgres con CHECK, triggers y RLS por app" },
    accesly: { v: "no", note: "DynamoDB sin esquema relacional" },
    pollar: { v: "parcial", note: "Postgres con historial de transacciones" },
  },
  {
    feature: "Precios públicos",
    mongli: { v: "si", note: "Tabla por operación y plan gratis en testnet" },
    accesly: { v: "no", note: "Hay que contactarlos" },
    pollar: { v: "no", note: "Solo dentro del dashboard" },
  },
  {
    feature: "Foco México",
    mongli: { v: "si", note: "CoDi, SPEI, CFDI y reglas PLD desde el día uno" },
    accesly: { v: "si", note: "Equipo mexicano; pilotos en Morelos y Edomex" },
    pollar: { v: "parcial", note: "Bolivia, Brasil y Argentina primero" },
  },
];

export const ROADMAP = [
  {
    phase: "Fase 0",
    title: "Demo, plan y capítulo",
    when: "7–20 dic 2026",
    status: "now" as const,
    items: ["Investigación y plan maestro", "Landing y consola demo", "Interest Form del SCF + capítulo Stellar México"],
  },
  {
    phase: "Fase 1",
    title: "Beta en testnet",
    when: "21 dic – 14 feb",
    status: "next" as const,
    items: ["Ledger con invariantes probadas (pgTAP)", "API v1 + SDK TypeScript", "Wallets con passkey y gas patrocinado", "On-ramp MXN→USDC con Etherfuse sandbox en < 2 min"],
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
  { name: "Sandbox", price: "$0", unit: "", lines: ["Todo en testnet", "Simuladores de depósitos y fallas", "25 peticiones por segundo"] },
  { name: "Inicio", price: "$0", unit: "/mes", lines: ["1,000 wallets activas y 5,000 operaciones gratis", "Luego $0.20 por wallet activa", "y $0.10 por operación"], highlight: true },
  { name: "Rampas", price: "0.50 %", unit: "por operación", lines: ["Más el costo del proveedor, desglosado", "Recibo con red, cambio y nuestra parte", "Sin saldo mínimo"] },
  { name: "Pro", price: "$1,999", unit: "/mes", lines: ["SLA 99.9 % y 100 rps", "Soporte prioritario", "Logs de 90 días"] },
];

export const FAQ = [
  {
    q: "¿Mongli.mou ya mueve dinero real?",
    a: "Todavía no. Hoy es una demo: lo que ves en esta página está simulado. La beta corre en testnet de Stellar y pasa a mainnet después de la auditoría y del award del SCF.",
  },
  {
    q: "¿Quién guarda las llaves de mis usuarios?",
    a: "Nadie más que ellos. Las wallets son cuentas de contrato en Soroban firmadas con la passkey del dispositivo. Nosotros solo patrocinamos comisiones y reservas, bajo políticas que tú defines.",
  },
  {
    q: "¿Cómo entran los pesos?",
    a: "Por SPEI o CoDi. El cobro CoDi parte de lo que ya probamos en KioPay; el SPEI y la liquidación los hace Etherfuse, la rampa MXN de referencia en Stellar y contraparte regulada. Cada depósito se concilia contra su referencia antes de acreditar.",
  },
  {
    q: "¿Qué pasa si algo falla a media rampa?",
    a: "La operación queda en un estado claro del ledger, se reembolsa con el proveedor del riel y tu servidor recibe un webhook con la causa y quién debe resolverla.",
  },
  {
    q: "¿En qué se diferencia de Accesly o Pollar?",
    a: "Ellos se enfocan en wallets embebidas y en orquestar rampas de terceros. Nosotros somos la infraestructura completa: rampa propia en México, anchor con SEPs, cobros, verificación como API y un ledger auditable, con precios públicos.",
  },
  {
    q: "¿Qué es «Stellar reinbet»?",
    a: "Así nos llegó por dictado. Lo más probable es Rabet, la wallet de Stellar, que soportamos con Stellar Wallets Kit. La otra opción es Stellar Wave, el programa que paga por resolver issues de repos abiertos; también lo usaremos.",
  },
];
