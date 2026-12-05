/* Referencia de la API de Mongli.mou: una sola fuente para la página /desarrolladores y /openapi.json.
   «live» = endpoint real, responde hoy en /api/v1/… (los ejemplos salen de respuestas reales).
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

/** Llave que pide el endpoint: «secret» = obligatoria (sk_test_…); «optional» = sube el límite si viene. */
export type Auth = "secret" | "optional";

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
  /** Autenticación con Authorization: Bearer … (ausente = público, sin llave). */
  auth?: Auth;
  /** Ejemplo de query string (GET). */
  query?: Record<string, string>;
  /** Necesita Idempotency-Key (mueve dinero o crea recursos). */
  idempotent?: boolean;
  cache?: string;
  responseStatus: number;
  response: unknown;
  /** Otras respuestas reales que vale la pena mostrar (por ejemplo, el retiro de /quote). */
  extraResponses?: { title: string; status: number; body: unknown }[];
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
      "Lecturas en vivo de la red Stellar (mainnet y testnet), cotización de depósito (MXN → USDC/XLM) y de retiro (USDC/XLM → MXN) con tipo de cambio y libro de órdenes reales, y el estado de cada componente.",
  },
  {
    id: "llaves-y-webhooks",
    title: "Llaves de prueba y webhooks",
    status: "live",
    description:
      "Modo prueba, ya en vivo: crea un par sk_test / pk_test, consulta tu app y manda a tu servidor un webhook de ejemplo firmado con Standard Webhooks. Los eventos son simulados y no hay dinero de por medio.",
  },
  {
    id: "beta",
    title: "Dinero en movimiento (beta)",
    status: "beta",
    description:
      "Clientes, wallets por API, pagos, órdenes de rampa, dispersiones, links de pago, registro de webhooks y ledger. Así quedará la API; hoy estas rutas todavía no responden.",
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
    title: "Cotizar depósito o retiro",
    summary:
      "Depósito: convierte pesos a USDC o XLM. Retiro: convierte USDC o XLM a pesos. Usa el tipo de cambio USD/MXN del momento y, para XLM, el libro de órdenes de Stellar (SDEX) en mainnet. Desglosa la comisión de Mongli (50 bps) y la de cambio (20 bps), calculadas sobre el valor en pesos. Es una cotización informativa: todavía no crea una orden y el SPEI del retiro está simulado.",
    status: "live",
    group: "red-y-precios",
    auth: "optional",
    cache: "15 s",
    params: [
      {
        name: "amount",
        in: "query",
        type: "number",
        required: true,
        description:
          "Depósito: monto en MXN, de 50 a 20,000. Retiro: monto en el activo de origen; debe equivaler a 50–20,000 MXN al precio del momento (el error te dice cuánto es en USDC o XLM).",
      },
      {
        name: "from",
        in: "query",
        type: '"MXN" | "USDC" | "XLM"',
        required: false,
        default: "MXN",
        description: "Activo de origen. MXN = depósito; USDC o XLM = retiro a pesos.",
      },
      {
        name: "to",
        in: "query",
        type: '"USDC" | "XLM" | "MXN"',
        required: false,
        default: "USDC",
        description: 'Activo de destino. En depósito, USDC o XLM (por omisión "USDC"). En retiro solo MXN, y puedes omitirlo.',
      },
      {
        name: "Authorization",
        in: "header",
        type: "string",
        required: false,
        description: "Opcional: Bearer sk_test_… sube tu límite a 300 por minuto. Una llave inválida responde 401.",
      },
    ],
    query: { amount: "500", to: "USDC" },
    responseStatus: 200,
    response: {
      ok: true,
      direction: "onramp",
      amountMxn: 500,
      to: "USDC",
      fx: { usdMxn: 19.7626, source: "ExchangeRate-API (open.er-api.com)", at: "2026-12-05T00:02:31.000Z" },
      dex: { xlmPerUsdc: 9.4539686, source: "Horizon mainnet (SDEX)", at: "2026-12-05T05:52:16.313Z" },
      fees: { mongliBps: 50, fxBps: 20, totalMxn: 3.5 },
      amountOut: 25.12,
      expiresAt: "2026-12-05T05:54:15.205Z",
      live: true,
    },
    extraResponses: [
      {
        title: "Retiro · GET /quote?from=XLM&to=MXN&amount=500",
        status: 200,
        body: {
          ok: true,
          direction: "offramp",
          from: "XLM",
          to: "MXN",
          amountIn: 500,
          assetIn: "XLM",
          fx: { usdMxn: 19.7626, source: "ExchangeRate-API (open.er-api.com)", at: "2026-12-05T00:02:31.000Z" },
          dex: { xlmPerUsdc: 9.468631, usdcOut: 52.8059444, source: "Horizon mainnet (SDEX)", at: "2026-12-05T05:52:16.626Z" },
          grossMxn: 1043.58,
          fees: { mongliBps: 50, fxBps: 20, totalMxn: 7.31 },
          amountOutMxn: 1036.27,
          amountOut: 1036.27,
          limits: { minMxn: 50, maxMxn: 20000, minIn: 23.956, maxIn: 9582.3737 },
          expiresAt: "2026-12-05T05:54:16.365Z",
          live: true,
        },
      },
    ],
    tryFields: [
      {
        name: "amount",
        label: "Monto",
        kind: "number",
        target: "query",
        defaultValue: "500",
        inputMode: "decimal",
        hint: "En el activo de origen.",
      },
      {
        name: "from",
        label: "Envías",
        kind: "select",
        target: "query",
        defaultValue: "MXN",
        options: [
          { value: "MXN", label: "MXN (depósito)" },
          { value: "USDC", label: "USDC (retiro)" },
          { value: "XLM", label: "XLM (retiro)" },
        ],
      },
      {
        name: "to",
        label: "Recibes",
        kind: "select",
        target: "query",
        defaultValue: "USDC",
        options: [
          { value: "USDC", label: "USDC" },
          { value: "XLM", label: "XLM" },
          { value: "MXN", label: "MXN" },
        ],
      },
    ],
    notes: [
      "El retiro responde direction:\"offramp\" con amountOutMxn (lo que recibirías en pesos) y limits con el mínimo y el máximo expresados también en el activo (minIn, maxIn). amountOut repite amountOutMxn para clientes genéricos.",
      "En retiro con USDC, dex.xlmPerUsdc y dex.usdcOut vienen en null: no hace falta el libro de órdenes.",
      "Combinaciones inválidas: from=MXN con to=MXN y from=USDC con to=XLM dan invalid_pair; to=MXN sin from da invalid_asset. El par se revisa antes que el monto.",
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

  /* ───────────── En vivo: llaves de prueba y webhooks ───────────── */
  {
    id: "keys-create",
    method: "POST",
    path: "/keys",
    title: "Crear llaves de prueba",
    summary:
      "Crea un par de llaves para una app nueva: sk_test_ (secreta, solo en tu servidor) y pk_test_ (publicable). No pide cuenta ni correo. Las llaves son firmadas y sin estado: vencen a los 30 días y todavía no se pueden revocar porque no hay base de datos.",
    status: "live",
    group: "llaves-y-webhooks",
    params: [],
    responseStatus: 200,
    response: {
      ok: true,
      mode: "test",
      app: "app_e8k2QQ6CZBBCTSUY",
      secretKey: "sk_test_eyJ2IjoxLCJhcHAiOiJhcHBfZThr…",
      publishableKey: "pk_test_eyJ2IjoxLCJhcHAiOiJhcHBfZThr…",
      createdAt: "2026-12-05T05:52:21.000Z",
      expiresAt: "2027-01-04T05:52:21.000Z",
      limits: { requestsPerMinute: 300, webhookTestsPerMinute: 10, keysPerHourPerIp: 5, keyLifetimeDays: 30 },
      devSecret: false,
      warning: "Guarda la sk_test ahora: no la volveremos a mostrar. Úsala solo desde tu servidor; la pk_test sí puede ir en el navegador.",
      note: "Modo prueba: las llaves vencen en 30 días y todavía no se pueden revocar (no hay base de datos). Si se filtra una, deja de usarla y crea otra.",
    },
    tryFields: [],
    notes: [
      "Las llaves de este ejemplo están abreviadas; la respuesta real las trae completas, una sola vez.",
      "Límite propio: 5 pares por hora desde la misma IP (429 key_creation_limited con Retry-After), además del general de 60 por minuto.",
      "devSecret es true solo en un servidor local sin MONGLI_KEY_SECRET: esas llaves están firmadas con un secreto de desarrollo público y no sirven en producción.",
    ],
  },
  {
    id: "me",
    method: "GET",
    path: "/me",
    title: "Consultar mi llave",
    summary: "Dice a qué app pertenece la llave secreta, cuándo vence y qué límites tiene. Sirve para comprobar que tu servidor manda bien el encabezado Authorization.",
    status: "live",
    group: "llaves-y-webhooks",
    auth: "secret",
    params: [{ name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_… Una pk_test_ responde 403." }],
    responseStatus: 200,
    response: {
      ok: true,
      app: "app_e8k2QQ6CZBBCTSUY",
      mode: "test",
      createdAt: "2026-12-05T05:52:21.000Z",
      expiresAt: "2027-01-04T05:52:21.000Z",
      revocable: false,
      limits: { requestsPerMinute: 300, webhookTestsPerMinute: 10, keysPerHourPerIp: 5, keyLifetimeDays: 30 },
    },
    tryFields: [],
  },
  {
    id: "webhooks-secret",
    method: "GET",
    path: "/webhooks/secret",
    title: "Secreto para verificar webhooks",
    summary:
      "Devuelve el whsec_ con el que firmamos los webhooks de tu app, el esquema y los tipos de evento. El secreto se deriva de tu app: es el mismo con cualquier llave de esa app y todavía no se puede rotar.",
    status: "live",
    group: "llaves-y-webhooks",
    auth: "secret",
    params: [{ name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_…" }],
    responseStatus: 200,
    response: {
      ok: true,
      app: "app_e8k2QQ6CZBBCTSUY",
      mode: "test",
      secret: "whsec_69Er…",
      scheme: "Standard Webhooks v1 (HMAC-SHA256)",
      headers: ["webhook-id", "webhook-timestamp", "webhook-signature"],
      toleranceSeconds: 300,
      eventTypes: ["ramp.order.created", "ramp.order.completed", "verification.completed"],
      note: "El secreto se deriva de tu app: es el mismo mientras uses llaves de esta app. Todavía no se puede rotar.",
    },
    tryFields: [],
    notes: ["El secreto de este ejemplo está abreviado. Guárdalo en una variable de entorno de tu servidor, igual que la sk_test."],
  },
  {
    id: "webhooks-test",
    method: "POST",
    path: "/webhooks/test",
    title: "Enviar un webhook de prueba",
    summary:
      "Manda a tu URL un evento de ejemplo firmado con Standard Webhooks y te devuelve el registro de intentos: estado HTTP, latencia y un extracto de lo que respondió tu servidor. Hasta 3 intentos con espera de 0.8 s y 2 s, todo en menos de 14 s.",
    status: "live",
    group: "llaves-y-webhooks",
    auth: "secret",
    params: [
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_…" },
      { name: "url", in: "body", type: "string", required: true, description: "URL https (puerto 443) de tu receptor. No se aceptan IPs, hosts internos ni redirecciones." },
      {
        name: "type",
        in: "body",
        type: '"ramp.order.created" | "ramp.order.completed" | "verification.completed"',
        required: false,
        default: "ramp.order.created",
        description: "Tipo de evento de ejemplo.",
      },
    ],
    body: { url: "https://tuapp.mx/webhooks/mongli", type: "ramp.order.completed" },
    responseStatus: 200,
    response: {
      ok: true,
      mode: "test",
      simulated: true,
      delivered: true,
      url: "https://tuapp.mx/webhooks/mongli",
      event: { id: "msg_NPDo2B91xYmf", type: "ramp.order.completed" },
      payload:
        '{"type":"ramp.order.completed","timestamp":"2026-12-05T05:54:51.634Z","data":{"app":"app_e8k2QQ6CZBBCTSUY","livemode":false,"simulated":true,"id":"ord_test_qxfgoH8W0BbI","direction":"onramp","status":"completed","source":{"amount":"500.00","currency":"MXN"},"destination":{"amount":"25.12","asset":"USDC","network":"stellar-testnet"},"createdAt":"2026-12-05T05:54:51.634Z","completedAt":"2026-12-05T05:54:51.634Z"}}',
      headers: {
        "content-type": "application/json",
        "user-agent": "Mongli-Webhooks/0.1 (+modo prueba)",
        "webhook-id": "msg_NPDo2B91xYmf",
        "webhook-timestamp": "1796450091",
        "webhook-signature": "v1,dOU9BuDA3cDuvWuiIw/1Dq83/DENGnOR/DzzzMuaS3A=",
      },
      attempts: [{ attempt: 1, sentAt: "2026-12-05T05:54:51.634Z", status: 200, ok: true, latencyMs: 4, excerpt: '{"recibido":true}' }],
    },
    tryFields: [
      {
        name: "url",
        label: "URL de tu receptor",
        kind: "text",
        target: "body",
        defaultValue: "",
        placeholder: "https://tu-servidor.mx/webhooks/mongli",
        hint: "Una URL https pública tuya. Le mandaremos un evento simulado.",
      },
      {
        name: "type",
        label: "Evento",
        kind: "select",
        target: "body",
        defaultValue: "ramp.order.created",
        options: [
          { value: "ramp.order.created", label: "ramp.order.created" },
          { value: "ramp.order.completed", label: "ramp.order.completed" },
          { value: "verification.completed", label: "verification.completed" },
        ],
      },
    ],
    notes: [
      "Responde 200 aunque tu servidor falle: mira delivered y attempts. Un 3xx cuenta como fallo (no seguimos redirecciones); 4xx distinto de 408 y 429 no se reintenta.",
      "El cuerpo del evento siempre trae simulated:true y livemode:false: son eventos de ejemplo, no órdenes reales.",
      "Una URL bloqueada responde 400 con url_scheme, url_port, url_credentials, url_numeric_host, url_host_encoded, url_internal_host, url_blocked_ip o dns_failed. Límite: 10 envíos por minuto por llave (429 webhook_test_limited).",
      "Este ejemplo se envió a un receptor local; el campo url muestra la dirección pública de muestra.",
    ],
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
      "Crea desde tu servidor una smart account de Soroban con firmante passkey para un cliente. Hoy la wallet con passkey ya funciona en testnet, pero se crea desde el navegador con smart-account-kit (demo en /wallets); este endpoint de servidor todavía no existe.",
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
      status: "awaiting_deposit",
      funding: { rail: "spei", clabe: "646180000000000000", reference: "MONGLI7KS" },
      expiresAt: "2026-12-04T18:52:45Z",
    },
    notes: [
      "Estados (los mismos que valida la base de datos): quote_created → awaiting_deposit → deposit_received → converting → sending → completed; también expired, failed, refund_pending y refunded.",
      "Hoy puedes cotizar ambos sentidos con GET /quote; el widget de /rampas simula el resto del flujo.",
    ],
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
      "Registra una URL para recibir eventos reales de tu app. La firma ya funciona: pruébala hoy con POST /webhooks/test y verifícala con el secreto de GET /webhooks/secret. Lo que falta es el registro persistente y los reintentos de ~3 días con espera exponencial, que necesitan base de datos.",
    status: "beta",
    group: "beta",
    idempotent: true,
    params: [
      { name: "url", in: "body", type: "string", required: true, description: "URL https que recibe los eventos." },
      { name: "events", in: "body", type: "string[]", required: true, description: 'Eventos a escuchar, por ejemplo "ramp.order.completed" o "*".' },
    ],
    body: { url: "https://tuapp.mx/webhooks/mongli", events: ["ramp.order.completed", "verification.completed"] },
    responseStatus: 201,
    response: { id: "we_01JF8ZHM4E", url: "https://tuapp.mx/webhooks/mongli", events: ["ramp.order.completed", "verification.completed"], status: "enabled" },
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
  { http: 400, code: "missing_<campo>", when: "Falta un campo obligatorio: missing_email, missing_clabe, missing_rfc, missing_curp, missing_address, missing_amount o missing_url.", live: true },
  { http: 400, code: "invalid_<campo>", when: "El campo no es texto, es demasiado largo o trae un valor imposible: invalid_email, invalid_clabe_format, invalid_network, invalid_amount, invalid_asset, invalid_source_asset, invalid_type.", live: true },
  { http: 400, code: "invalid_pair", when: "El par no existe: en un retiro el destino tiene que ser MXN (from=USDC&to=MXN), y origen y destino no pueden ser el mismo activo.", live: true },
  { http: 400, code: "amount_too_low · amount_too_high", when: "La cotización acepta el equivalente a 50–20,000 MXN; en retiro el mensaje dice cuánto es en USDC o XLM.", live: true },
  { http: 400, code: "url_* · dns_failed", when: "POST /webhooks/test no envía a esa URL: no es https:443, trae usuario, es una IP o un host interno, resuelve a una red privada o el dominio no existe.", live: true },
  { http: 401, code: "missing_api_key", when: "El endpoint pide llave y no mandaste Authorization: Bearer sk_test_…", live: true },
  { http: 401, code: "invalid_api_key · expired_api_key", when: "La llave está incompleta, alterada, es sk_live_ (todavía no existen) o ya pasó de sus 30 días.", live: true },
  { http: 403, code: "publishable_key_not_allowed", when: "Usaste una pk_test_ en un endpoint privado (/me, /webhooks/*).", live: true },
  { http: 405, code: "method_not_allowed", when: "Usaste un método que la ruta no acepta (por ejemplo GET en /verify/*). El encabezado Allow dice cuál usar.", live: true },
  { http: 413, code: "payload_too_large", when: "El cuerpo JSON pasa de 8 KB.", live: true },
  { http: 415, code: "unsupported_media_type", when: "Mandaste el cuerpo con un Content-Type distinto de application/json.", live: true },
  { http: 429, code: "rate_limited", when: "Pasaste de 60 peticiones por minuto desde la misma IP (300 por minuto por app con sk_test).", live: true },
  { http: 429, code: "key_creation_limited · webhook_test_limited", when: "Más de 5 pares de llaves por hora desde una IP, o más de 10 webhooks de prueba por minuto con una llave. Trae Retry-After.", live: true },
  { http: 500, code: "internal_error", when: "Falla nuestra. Reintenta; si sigue, avísanos con la hora.", live: true },
  { http: 503, code: "fx_unavailable · dex_unavailable", when: "El tipo de cambio u Horizon no respondieron en 6 s o respondieron con error.", live: true },
  { http: 503, code: "not_configured", when: "El servidor no tiene configurado el secreto de las llaves; las rutas de llaves y webhooks no pueden firmar.", live: true },
  { http: 409, code: "idempotency_in_progress", when: "Otra petición con la misma Idempotency-Key sigue en curso.", live: false },
  { http: 422, code: "idempotency_mismatch", when: "Reusaste una Idempotency-Key con un cuerpo distinto.", live: false },
];

export function endpointUrl(ep: Pick<Endpoint, "path" | "query">, base = API_BASE) {
  const qs = ep.query ? `?${new URLSearchParams(ep.query).toString()}` : "";
  return `${base}${ep.path}${qs}`;
}

export function curlExample(ep: Endpoint) {
  const lines = [`curl${ep.method === "GET" ? "" : ` -X ${ep.method}`} "${endpointUrl(ep)}"`];
  if (ep.status === "beta" || ep.auth === "secret") lines.push(`  -H "Authorization: Bearer $MONGLI_SECRET_KEY"`);
  if (ep.idempotent) lines.push(`  -H "Idempotency-Key: $(uuidgen)"`);
  if (ep.body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(ep.body)}'`);
  }
  return lines.join(" \\\n");
}

export function tsExample(ep: Endpoint) {
  const headers: string[] = [];
  if (ep.status === "beta" || ep.auth === "secret") headers.push(`    Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,`);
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
