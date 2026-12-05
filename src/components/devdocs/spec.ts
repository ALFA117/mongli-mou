/* Referencia de la API de Mongli.mou: una sola fuente para la página /desarrolladores.
   «live» = endpoint real del contrato, responde hoy en /api/v1/…
   «beta» = endpoint planeado en el plan maestro (docs/PLAN.md §5); todavía no responde. */

import { SITE } from "@/lib/site";

export const API_BASE = `${SITE.url.replace(/\/$/, "")}/api/v1`;

export type Method = "GET" | "POST" | "PUT" | "DELETE";
export type Status = "live" | "beta";

export type Param = {
  name: string;
  in: "body" | "query" | "path" | "header";
  type: string;
  required: boolean;
  description: string;
  /** Valor que usa la API cuando el parámetro no viene. */
  default?: string;
};

export type TryField = {
  name: string;
  label: string;
  kind: "text" | "number" | "select";
  target: "body" | "query";
  defaultValue: string;
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
  inputMode?: "text" | "email" | "numeric" | "decimal";
};

export type Endpoint = {
  id: string;
  method: Method;
  /** Ruta relativa a /api/v1, por ejemplo "/verify/email". */
  path: string;
  title: string;
  summary: string;
  status: Status;
  group: string;
  params: Param[];
  /** Ejemplo de cuerpo (POST/PUT). */
  body?: Record<string, unknown>;
  /** Ejemplo de query string (GET). */
  query?: Record<string, string>;
  /** Necesita Idempotency-Key (mueve dinero o crea recursos). */
  idempotent?: boolean;
  cache?: string;
  responseStatus: number;
  response: unknown;
  /** Campos del panel «Probar» (solo endpoints en vivo). */
  tryFields?: TryField[];
  notes?: string[];
};

export type Group = { id: string; title: string; status: Status; description: string };

export const GROUPS: Group[] = [
  {
    id: "verificacion",
    title: "Verificación",
    status: "live",
    description:
      "Valida datos antes de mover dinero: correo con registros MX reales, CLABE con dígito verificador, RFC, CURP y direcciones de Stellar consultadas en Horizon.",
  },
  {
    id: "red-y-precios",
    title: "Red, precios y estado",
    status: "live",
    description:
      "Lecturas en vivo de la red Stellar (mainnet y testnet), cotización MXN → USDC/XLM con tipo de cambio y libro de órdenes reales, y el estado de cada componente.",
  },
  {
    id: "beta",
    title: "Dinero en movimiento (beta)",
    status: "beta",
    description:
      "Wallets, pagos, rampas, dispersiones, links de pago, webhooks, clientes y ledger. Así quedará la API; hoy estas rutas todavía no responden.",
  },
];

const ADDRESS = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

export const ENDPOINTS: Endpoint[] = [
  /* ───────────── En vivo: verificación ───────────── */
  {
    id: "verify-email",
    method: "POST",
    path: "/verify/email",
    title: "Verificar correo",
    summary:
      "Revisa la sintaxis, consulta los registros MX del dominio, detecta correos desechables y de rol (ventas@, soporte@) y sugiere la corrección de dominios mal escritos (outlok.com → outlook.com). No envía ningún correo.",
    status: "live",
    group: "verificacion",
    params: [{ name: "email", in: "body", type: "string", required: true, description: "Correo a revisar. Máximo 254 caracteres." }],
    body: { email: "ana@outlok.com" },
    responseStatus: 200,
    response: {
      ok: false,
      email: "ana@outlok.com",
      checks: { syntax: true, mx: false, disposable: false, role: false },
      mx: [],
      suggestion: "ana@outlook.com",
    },
    tryFields: [
      { name: "email", label: "Correo", kind: "text", target: "body", defaultValue: "hola@gmail.com", inputMode: "email", placeholder: "nombre@dominio.com" },
    ],
    notes: [
      "ok es true solo si la sintaxis es válida, el dominio tiene MX y no es desechable. role (hola@, ventas@, soporte@…) es informativo y no cambia ok.",
    ],
  },
  {
    id: "verify-clabe",
    method: "POST",
    path: "/verify/clabe",
    title: "Validar CLABE",
    summary:
      "Valida los 18 dígitos de una CLABE interbancaria: dígito verificador (pesos 3-7-1), banco emisor según el catálogo de Banxico, plaza y número de cuenta. Es una validación de formato; no confirma que la cuenta esté abierta.",
    status: "live",
    group: "verificacion",
    params: [{ name: "clabe", in: "body", type: "string", required: true, description: "18 dígitos. Se ignoran espacios y guiones." }],
    body: { clabe: "002180012345678906" },
    responseStatus: 200,
    response: {
      ok: true,
      clabe: "002180012345678906",
      bank: { code: "002", name: "Banamex" },
      plaza: "180",
      account: "01234567890",
      checkDigit: { expected: 6, got: 6 },
    },
    tryFields: [
      { name: "clabe", label: "CLABE", kind: "text", target: "body", defaultValue: "002180012345678906", inputMode: "numeric", placeholder: "18 dígitos" },
    ],
  },
  {
    id: "verify-rfc",
    method: "POST",
    path: "/verify/rfc",
    title: "Validar RFC",
    summary:
      "Valida el formato del RFC de persona física (13 caracteres) o moral (12), la fecha de nacimiento o constitución y el dígito verificador de la homoclave. No consulta al SAT.",
    status: "live",
    group: "verificacion",
    params: [{ name: "rfc", in: "body", type: "string", required: true, description: "RFC con homoclave. Se normaliza a mayúsculas." }],
    body: { rfc: "GODE561231GR8" },
    responseStatus: 200,
    response: {
      ok: true,
      rfc: "GODE561231GR8",
      type: "fisica",
      checks: { format: true, date: true, checkDigit: true },
      birthOrIncorporation: "1956-12-31",
    },
    tryFields: [
      { name: "rfc", label: "RFC", kind: "text", target: "body", defaultValue: "GODE561231GR8", placeholder: "13 caracteres (física) o 12 (moral)" },
    ],
  },
  {
    id: "verify-curp",
    method: "POST",
    path: "/verify/curp",
    title: "Validar CURP",
    summary:
      "Valida los 18 caracteres de la CURP: formato oficial, fecha real, clave de entidad y dígito verificador. Devuelve fecha de nacimiento, sexo y entidad. No consulta a RENAPO.",
    status: "live",
    group: "verificacion",
    params: [{ name: "curp", in: "body", type: "string", required: true, description: "CURP de 18 caracteres." }],
    body: { curp: "GODE561231MDFMZM01" },
    responseStatus: 200,
    response: {
      ok: true,
      curp: "GODE561231MDFMZM01",
      checks: { format: true, date: true, state: true, checkDigit: true },
      data: { birthdate: "1956-12-31", sex: "M", state: "Ciudad de México" },
    },
    tryFields: [{ name: "curp", label: "CURP", kind: "text", target: "body", defaultValue: "GODE561231MDFMZM01", placeholder: "18 caracteres" }],
  },
  {
    id: "verify-stellar",
    method: "POST",
    path: "/verify/stellar",
    title: "Verificar dirección Stellar",
    summary:
      "Valida el checksum de una dirección G (cuenta), C (contrato) o M (muxed) y consulta la red elegida para saber si ya existe: Horizon para cuentas G y M (en M se revisa su cuenta G base) y Stellar RPC para contratos C.",
    status: "live",
    group: "verificacion",
    params: [
      { name: "address", in: "body", type: "string", required: true, description: "Dirección G…, C… o M…" },
      { name: "network", in: "body", type: '"testnet" | "mainnet"', required: false, default: "testnet", description: 'Red a consultar. Por omisión "testnet".' },
    ],
    body: { address: ADDRESS, network: "mainnet" },
    responseStatus: 200,
    response: { ok: true, address: ADDRESS, kind: "G", valid: true, exists: true, network: "mainnet" },
    tryFields: [
      { name: "address", label: "Dirección", kind: "text", target: "body", defaultValue: ADDRESS, placeholder: "G…, C… o M…" },
      {
        name: "network",
        label: "Red",
        kind: "select",
        target: "body",
        defaultValue: "mainnet",
        options: [
          { value: "testnet", label: "Testnet" },
          { value: "mainnet", label: "Mainnet" },
        ],
      },
    ],
    notes: [
      "ok es true si la dirección es válida y no se comprobó que falte en la red: una dirección válida que no existe da ok:false con exists:false.",
      "exists es null cuando no se pudo saber: la red no respondió en 6 s o es un contrato C en mainnet (no hay RPC público de mainnet).",
    ],
  },

  /* ───────────── En vivo: red, precios y estado ───────────── */
  {
    id: "network",
    method: "GET",
    path: "/network",
    title: "Estado de la red Stellar",
    summary:
      "Último ledger cerrado, versión de protocolo, comisión base y reserva base de mainnet y testnet, leídos de Horizon en el momento. Si una red falla, esa llave trae ok:false con el motivo.",
    status: "live",
    group: "red-y-precios",
    cache: "10 s",
    params: [],
    responseStatus: 200,
    response: {
      mainnet: { ok: true, ledger: 65829281, closedAt: "2026-12-05T01:02:22Z", protocol: 30, baseFeeStroops: 100, baseReserveXlm: 0.5 },
      testnet: { ok: true, ledger: 6081780, closedAt: "2026-12-05T01:02:28Z", protocol: 30, baseFeeStroops: 100, baseReserveXlm: 0.5 },
      fetchedAt: "2026-12-05T01:02:29.281Z",
    },
    tryFields: [],
  },
  {
    id: "quote",
    method: "GET",
    path: "/quote",
    title: "Cotizar MXN → USDC o XLM",
    summary:
      "Convierte pesos con el tipo de cambio USD/MXN del momento y, para XLM, el precio del libro de órdenes de Stellar (SDEX) en mainnet. Desglosa la comisión de Mongli (50 bps) y la de cambio (20 bps). Es una cotización informativa: todavía no crea una orden.",
    status: "live",
    group: "red-y-precios",
    cache: "15 s",
    params: [
      { name: "amount", in: "query", type: "number", required: true, description: "Monto en MXN, de 50 a 20,000." },
      { name: "to", in: "query", type: '"USDC" | "XLM"', required: false, default: "USDC", description: 'Activo de destino. Por omisión "USDC".' },
      { name: "from", in: "query", type: '"MXN"', required: false, default: "MXN", description: "Activo de origen. Hoy solo se acepta MXN; cualquier otro da invalid_source_asset." },
    ],
    query: { amount: "500", to: "USDC" },
    responseStatus: 200,
    response: {
      ok: true,
      amountMxn: 500,
      to: "USDC",
      fx: { usdMxn: 19.7626, source: "ExchangeRate-API (open.er-api.com)", at: "2026-12-05T00:02:31.000Z" },
      dex: { xlmPerUsdc: 9.7395015, source: "Horizon mainnet (SDEX)", at: "2026-12-05T01:02:30.016Z" },
      fees: { mongliBps: 50, fxBps: 20, totalMxn: 3.5 },
      amountOut: 25.12,
      expiresAt: "2026-12-05T01:04:29.313Z",
      live: true,
    },
    tryFields: [
      { name: "amount", label: "Monto en MXN", kind: "number", target: "query", defaultValue: "500", inputMode: "decimal" },
      {
        name: "to",
        label: "Recibir",
        kind: "select",
        target: "query",
        defaultValue: "USDC",
        options: [
          { value: "USDC", label: "USDC" },
          { value: "XLM", label: "XLM" },
        ],
      },
    ],
  },
  {
    id: "status",
    method: "GET",
    path: "/status",
    title: "Estado del servicio",
    summary:
      "Revisa en el momento cada dependencia (Horizon mainnet y testnet, Stellar RPC testnet, Friendbot y dos fuentes de tipo de cambio) y devuelve su latencia. ok es true si todo Stellar responde y al menos una fuente de tipo de cambio también.",
    status: "live",
    group: "red-y-precios",
    cache: "20 s",
    params: [],
    responseStatus: 200,
    response: {
      ok: true,
      checkedAt: "2026-12-05T01:02:16.600Z",
      components: [
        { id: "horizon_mainnet", name: "Horizon mainnet", ok: true, latencyMs: 451, detail: "Ledger 65,829,278 · protocolo 30 · cerró hace 9 s" },
        { id: "horizon_testnet", name: "Horizon testnet", ok: true, latencyMs: 507, detail: "Ledger 6,081,777 · protocolo 30 · cerró hace 4 s" },
        { id: "rpc_testnet", name: "Stellar RPC testnet", ok: true, latencyMs: 137, detail: "Saludable · ledger 6081777" },
        { id: "friendbot", name: "Friendbot (testnet)", ok: true, latencyMs: 146, detail: "Responde (HTTP 400, sin fondear)" },
        { id: "fx_primary", name: "Tipo de cambio (open.er-api.com)", ok: true, latencyMs: 581, detail: "USD/MXN 19.7626" },
        { id: "fx_fallback", name: "Tipo de cambio de respaldo (Frankfurter)", ok: true, latencyMs: 197, detail: "USD/MXN 19.8037" },
      ],
    },
    tryFields: [],
  },

  /* ───────────── Beta: planeados en el plan maestro ───────────── */
  {
    id: "customers-create",
    method: "POST",
    path: "/customers",
    title: "Crear cliente",
    summary: "Da de alta a un usuario final de tu app. El nivel de KYC arranca en 0 (solo correo) y sube con /kyc_sessions.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "email", in: "body", type: "string", required: true, description: "Correo del cliente." },
      { name: "name", in: "body", type: "string", required: false, description: "Nombre para mostrar." },
      { name: "metadata", in: "body", type: "object", required: false, description: "Hasta 20 pares llave-valor tuyos." },
    ],
    body: { email: "ana@ejemplo.mx", name: "Ana López", metadata: { plan: "pro" } },
    responseStatus: 201,
    response: { id: "cus_01JF8Z3K2M", email: "ana@ejemplo.mx", name: "Ana López", kycLevel: 0, createdAt: "2026-12-04T18:22:45Z", livemode: false },
  },
  {
    id: "wallets-create",
    method: "POST",
    path: "/wallets",
    title: "Crear wallet",
    summary:
      "Crea una smart account de Soroban con firmante passkey para un cliente. La activación on-chain es diferida: no gasta reserva hasta el primer depósito.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "customer", in: "body", type: "string", required: true, description: "ID del cliente (cus_…)." },
      { name: "network", in: "body", type: '"testnet" | "mainnet"', required: false, description: 'Por omisión "testnet" con llaves sk_test.' },
      { name: "policies.dailyLimit", in: "body", type: "string", required: false, description: 'Límite diario en USDC como decimal en texto, por ejemplo "500.00".' },
    ],
    body: { customer: "cus_01JF8Z3K2M", network: "testnet", policies: { dailyLimit: "500.00" } },
    responseStatus: 201,
    response: {
      id: "wal_01JF8Z5QHT",
      customer: "cus_01JF8Z3K2M",
      network: "testnet",
      address: "CCJZ5DGASBWQXR5MPFCJXMBI333XE5U3FSJTNQU7RIKE3P5GN2K2WYD5",
      status: "pending_activation",
      createdAt: "2026-12-04T18:22:45Z",
    },
  },
  {
    id: "payments-create",
    method: "POST",
    path: "/payments",
    title: "Enviar pago",
    summary: "Envía USDC o XLM de una wallet a otra dirección o a un correo (saldo reclamable). Los montos siempre van como decimal en texto.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "from", in: "body", type: "string", required: true, description: "Wallet de origen (wal_…)." },
      { name: "to", in: "body", type: "string", required: true, description: "Dirección G/C/M, wal_… o correo." },
      { name: "asset", in: "body", type: '"USDC" | "XLM"', required: true, description: "Activo a enviar." },
      { name: "amount", in: "body", type: "string", required: true, description: 'Monto como decimal en texto, por ejemplo "25.00".' },
    ],
    body: { from: "wal_01JF8Z5QHT", to: "ana@ejemplo.mx", asset: "USDC", amount: "25.00" },
    responseStatus: 201,
    response: { id: "pay_01JF8ZA1XC", status: "pending", asset: "USDC", amount: "25.00", fee: "0.00", txHash: null, createdAt: "2026-12-04T18:22:45Z" },
  },
  {
    id: "ramp-orders-create",
    method: "POST",
    path: "/ramps/orders",
    title: "Crear orden de rampa",
    summary:
      "Abre una orden MXN → USDC (on) o USDC → MXN (off) a partir de una cotización vigente. Para on-ramp devuelve la CLABE y la referencia SPEI a la que se deposita.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "direction", in: "body", type: '"on" | "off"', required: true, description: "Entrada o salida de pesos." },
      { name: "quote", in: "body", type: "string", required: true, description: "ID de una cotización vigente (rq_…)." },
      { name: "customer", in: "body", type: "string", required: true, description: "ID del cliente (cus_…) con KYC nivel 1 o más." },
      { name: "wallet", in: "body", type: "string", required: true, description: "Wallet que recibe o envía (wal_…)." },
    ],
    body: { direction: "on", quote: "rq_01JF8ZC4P0", customer: "cus_01JF8Z3K2M", wallet: "wal_01JF8Z5QHT" },
    responseStatus: 201,
    response: {
      id: "onr_01JF8ZD7KS",
      status: "awaiting_funds",
      funding: { rail: "spei", clabe: "646180000000000000", reference: "MONGLI7KS" },
      expiresAt: "2026-12-04T18:52:45Z",
    },
    notes: ["Estados: created → awaiting_funds → funds_received → converting → sending_onchain → completed."],
  },
  {
    id: "payouts-create",
    method: "POST",
    path: "/payouts",
    title: "Crear dispersión",
    summary: "Paga a muchas personas en una sola llamada (nómina, incentivos, remesas). Cada renglón se valida antes de mover un centavo.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "from", in: "body", type: "string", required: true, description: "Wallet que fondea (wal_…)." },
      { name: "items", in: "body", type: "array", required: true, description: "Hasta 1,000 renglones con to, asset y amount." },
    ],
    body: {
      from: "wal_01JF8Z5QHT",
      items: [
        { to: "ana@ejemplo.mx", asset: "USDC", amount: "40.00" },
        { to: "GBX7…Q2LM", asset: "USDC", amount: "15.50" },
      ],
    },
    responseStatus: 201,
    response: { id: "po_01JF8ZF2WB", status: "validating", items: 2, total: "55.50", asset: "USDC" },
  },
  {
    id: "payment-links-create",
    method: "POST",
    path: "/payment-links",
    title: "Crear link de pago",
    summary: "Genera una URL que tu cliente abre para pagar en pesos (SPEI o CoDi) o en USDC. El dinero llega a la wallet que indiques.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "amount", in: "body", type: "string", required: true, description: "Monto en MXN como decimal en texto." },
      { name: "description", in: "body", type: "string", required: true, description: "Concepto visible para quien paga." },
      { name: "wallet", in: "body", type: "string", required: true, description: "Wallet que recibe (wal_…)." },
    ],
    body: { amount: "349.00", description: "Suscripción mensual", wallet: "wal_01JF8Z5QHT" },
    responseStatus: 201,
    response: { id: "plink_01JF8ZG9RA", url: "https://pay.mongli.mx/plink_01JF8ZG9RA", status: "active", amount: "349.00", currency: "MXN" },
  },
  {
    id: "webhooks-create",
    method: "POST",
    path: "/webhooks",
    title: "Registrar webhook",
    summary:
      "Recibe eventos firmados con Standard Webhooks (encabezados webhook-id, webhook-timestamp y webhook-signature). Reintentamos durante ~3 días con espera exponencial.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "url", in: "body", type: "string", required: true, description: "URL https que recibe los eventos." },
      { name: "events", in: "body", type: "string[]", required: true, description: 'Eventos a escuchar, por ejemplo "payment.completed" o "*".' },
    ],
    body: { url: "https://tuapp.mx/webhooks/mongli", events: ["payment.completed", "onramp.completed"] },
    responseStatus: 201,
    response: { id: "we_01JF8ZHM4E", url: "https://tuapp.mx/webhooks/mongli", events: ["payment.completed", "onramp.completed"], secret: "whsec_…", status: "enabled" },
  },
  {
    id: "ledger-entries-list",
    method: "GET",
    path: "/ledger/entries",
    title: "Listar asientos del ledger",
    summary:
      "Consulta los asientos de doble partida: cada movimiento tiene un cargo y un abono que suman cero. Paginación por cursor.",
    status: "beta",
    group: "beta",
    params: [
      { name: "account", in: "query", type: "string", required: false, description: "Filtra por cuenta, por ejemplo customer:cus_…:available." },
      { name: "limit", in: "query", type: "integer", required: false, description: "De 1 a 100. Por omisión 25." },
      { name: "starting_after", in: "query", type: "string", required: false, description: "Cursor: ID del último asiento de la página anterior." },
    ],
    query: { limit: "2" },
    responseStatus: 200,
    response: {
      data: [
        { id: "le_01JF8ZJ1", transaction: "ltx_01JF8ZJ0", account: "clearing:onramp", direction: "debit", amount: "25.12", asset: "USDC" },
        { id: "le_01JF8ZJ2", transaction: "ltx_01JF8ZJ0", account: "customer:cus_01JF8Z3K2M:available", direction: "credit", amount: "25.12", asset: "USDC" },
      ],
      hasMore: true,
    },
  },
];

export const ERROR_CODES: { http: number; code: string; when: string; live: boolean }[] = [
  { http: 400, code: "invalid_json", when: "El cuerpo no es JSON válido.", live: true },
  { http: 400, code: "invalid_body", when: "El cuerpo es JSON pero no es un objeto.", live: true },
  { http: 400, code: "missing_<campo>", when: "Falta un campo obligatorio: missing_email, missing_clabe, missing_rfc, missing_curp, missing_address o missing_amount.", live: true },
  { http: 400, code: "invalid_<campo>", when: "El campo no es texto, pasa de 320 caracteres o trae un valor imposible: invalid_email, invalid_clabe_format, invalid_network, invalid_amount, invalid_asset, invalid_source_asset.", live: true },
  { http: 400, code: "amount_too_low · amount_too_high", when: "La cotización acepta de 50 a 20,000 MXN.", live: true },
  { http: 405, code: "method_not_allowed", when: "Usaste un método que la ruta no acepta (por ejemplo GET en /verify/*). El encabezado Allow dice cuál usar.", live: true },
  { http: 413, code: "payload_too_large", when: "El cuerpo JSON pasa de 8 KB.", live: true },
  { http: 415, code: "unsupported_media_type", when: "Mandaste el cuerpo con un Content-Type distinto de application/json.", live: true },
  { http: 429, code: "rate_limited", when: "Pasaste de 60 peticiones por minuto desde la misma IP.", live: true },
  { http: 500, code: "internal_error", when: "Falla nuestra. Reintenta; si sigue, avísanos con la hora.", live: true },
  { http: 503, code: "fx_unavailable · dex_unavailable", when: "El tipo de cambio u Horizon no respondieron en 6 s o respondieron con error.", live: true },
  { http: 401, code: "unauthorized", when: "Falta la llave o no es válida.", live: false },
  { http: 409, code: "idempotency_in_progress", when: "Otra petición con la misma Idempotency-Key sigue en curso.", live: false },
  { http: 422, code: "idempotency_mismatch", when: "Reusaste una Idempotency-Key con un cuerpo distinto.", live: false },
];

export function endpointUrl(ep: Pick<Endpoint, "path" | "query">, base = API_BASE) {
  const qs = ep.query ? `?${new URLSearchParams(ep.query).toString()}` : "";
  return `${base}${ep.path}${qs}`;
}

export function curlExample(ep: Endpoint) {
  const lines = [`curl${ep.method === "GET" ? "" : ` -X ${ep.method}`} "${endpointUrl(ep)}"`];
  if (ep.status === "beta") lines.push(`  -H "Authorization: Bearer sk_test_..."`);
  if (ep.idempotent) lines.push(`  -H "Idempotency-Key: $(uuidgen)"`);
  if (ep.body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(ep.body)}'`);
  }
  return lines.join(" \\\n");
}

export function tsExample(ep: Endpoint) {
  const headers: string[] = [];
  if (ep.status === "beta") headers.push(`    Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,`);
  if (ep.idempotent) headers.push(`    "Idempotency-Key": crypto.randomUUID(),`);
  if (ep.body) headers.push(`    "Content-Type": "application/json",`);
  const opts: string[] = [];
  if (ep.method !== "GET") opts.push(`  method: "${ep.method}",`);
  if (headers.length) opts.push(`  headers: {\n${headers.join("\n")}\n  },`);
  if (ep.body) {
    const body = JSON.stringify(ep.body, null, 2).split("\n").join("\n  ");
    opts.push(`  body: JSON.stringify(${body}),`);
  }
  const call = opts.length ? `await fetch("${endpointUrl(ep)}", {\n${opts.join("\n")}\n})` : `await fetch("${endpointUrl(ep)}")`;
  return [
    `const res = ${call};`,
    ``,
    `const data = await res.json();`,
    `if (!res.ok) throw new Error(\`\${data.error.code}: \${data.error.message}\`);`,
    `console.log(data);`,
  ].join("\n");
}
