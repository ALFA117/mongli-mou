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
  /** Errores reales que puede devolver; /openapi.json los publica por código HTTP. Sin esto se infieren los genéricos. */
  errors?: ErrorSpec[];
  /** El cuerpo JSON es opcional (por ejemplo, el token también puede ir en un encabezado). */
  bodyOptional?: boolean;
};

/** Un error real de la API: el cuerpo es { error: { code, message } }. */
export type ErrorSpec = {
  http: number;
  code: string;
  /** Mensaje tal cual lo devuelve el servidor (los que dependen del momento llevan un valor de ejemplo). */
  message: string;
  /** Segundos del encabezado Retry-After: fijo (30, 60) o «variable» (lo que falte para que se reinicie la ventana). */
  retryAfter?: number | "variable";
};

export const errorBody = (e: Pick<ErrorSpec, "code" | "message">) => ({ error: { code: e.code, message: e.message } });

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
    id: "rampa-testnet",
    title: "Rampa de prueba con liquidación en testnet",
    status: "live",
    description:
      "Órdenes de depósito MXN → USDC/XLM sin base de datos (token firmado). El SPEI es simulado; la liquidación es un pago REAL en la testnet de Stellar desde nuestra cuenta pública, con memo «mongli:<id>» y hash verificable. Idempotente por memo: reintentar nunca paga dos veces.",
  },
  {
    id: "pagos-testnet",
    title: "Pagos en testnet",
    status: "live",
    description:
      "Pagos y saldos reclamables REALES en la testnet de Stellar, con tu sk_test. XLM y USDC de prueba, sin valor real. Topes: 10 XLM o 10 USDC por movimiento. Salen de nuestra cuenta pública. Sin base de datos: el id sale del hash de la transacción. La Idempotency-Key viaja como marca en el memo hash, así que reintentar nunca paga dos veces.",
  },
  {
    id: "beta",
    title: "Dinero en movimiento (beta)",
    status: "beta",
    description:
      "Clientes, wallets por API, órdenes de rampa, dispersiones, links de pago, registro de webhooks y ledger. Así quedará la API; hoy estas rutas responden 501 not_implemented (JSON).",
  },
];

const ADDRESS = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

/**
 * Errores de la rampa de prueba (src/app/api/v1/ramp/**, src/lib/server/settlement.ts y orders.ts), con el texto que
 * devuelve el servidor. Los 400/401/404/413/429 se comprobaron con curl contra el servidor local; los 409/410/502/503
 * salen del código (no se pueden provocar a voluntad).
 */
export const RAMP_ERRORS = {
  invalid_json: { http: 400, code: "invalid_json", message: "El cuerpo de la solicitud no es JSON válido." },
  missing_amount: { http: 400, code: "missing_amount", message: "Falta el campo «amountMxn» (monto en pesos, por ejemplo 500)." },
  invalid_amount: { http: 400, code: "invalid_amount", message: "El monto debe ser un número en pesos con hasta 2 decimales, por ejemplo 500." },
  amount_too_low: { http: 400, code: "amount_too_low", message: "El monto mínimo es de 50 MXN." },
  amount_too_high: { http: 400, code: "amount_too_high", message: "El monto máximo es de 20,000 MXN." },
  missing_destination: { http: 400, code: "missing_destination", message: "Falta el campo «destination» (cuenta G… de la testnet de Stellar)." },
  secret_key_detected: {
    http: 400,
    code: "secret_key_detected",
    message: "Eso es una llave secreta (empieza con S), no una dirección. No la compartas con nadie; usa tu dirección pública G.",
  },
  unsupported_destination: {
    http: 400,
    code: "unsupported_destination",
    message: "Por ahora la liquidación de prueba solo llega a cuentas G… (no a contratos C… ni a cuentas M…).",
  },
  invalid_asset: { http: 400, code: "invalid_asset", message: "El activo debe ser USDC o XLM." },
  invalid_destination: {
    http: 400,
    code: "invalid_destination",
    message: "La dirección no es una cuenta de Stellar válida: empieza con G y tiene 56 caracteres.",
  },
  invalid_destination_hot: { http: 400, code: "invalid_destination", message: "El destino no puede ser la cuenta de liquidación de Mongli.mou." },
  destination_not_found_create: {
    http: 400,
    code: "destination_not_found",
    message: "Esa cuenta no existe en la testnet de Stellar. Fondéala con Friendbot (en /estado puedes crear una en un clic) y vuelve a intentar.",
  },
  missing_token: { http: 400, code: "missing_token", message: "Falta el campo «token» (token de la orden, ord_…)." },
  missing_order_token: { http: 401, code: "missing_order_token", message: "Falta el token de la orden (campo «token» o ?token=…)." },
  invalid_order_token: {
    http: 401,
    code: "invalid_order_token",
    message: "El token de la orden no es válido. Usa el que te devolvió POST /api/v1/ramp/orders, completo.",
  },
  invalid_order_token_other: {
    http: 401,
    code: "invalid_order_token",
    message: "El token no corresponde a esta orden. Usa el token que recibiste al crearla.",
  },
  cross_site_forbidden_create: {
    http: 403,
    code: "cross_site_forbidden",
    message: "Crea órdenes desde Mongli.mou o con curl desde tu servidor, no desde otra página web.",
  },
  cross_site_forbidden_simulate: {
    http: 403,
    code: "cross_site_forbidden",
    message: "Simula el depósito desde Mongli.mou o con curl desde tu servidor, no desde otra página web.",
  },
  order_not_found: { http: 404, code: "order_not_found", message: "No existe una orden con ese id (tiene la forma onr_test_…)." },
  destination_not_found_settle: {
    http: 409,
    code: "destination_not_found",
    message: "La cuenta destino ya no existe en testnet (la testnet se reinicia cada cierto tiempo). Fondéala con Friendbot y crea otra orden.",
  },
  order_expired_settle: { http: 410, code: "order_expired", message: "La orden venció (25 minutos) sin depósito simulado. Crea una nueva." },
  order_expired_read: { http: 410, code: "order_expired", message: "La orden venció hace más de 30 días. Crea una nueva." },
  payload_too_large: { http: 413, code: "payload_too_large", message: "El cuerpo es demasiado grande (máximo 8 KB)." },
  unsupported_media_type: { http: 415, code: "unsupported_media_type", message: "Envía el cuerpo como JSON (Content-Type: application/json)." },
  rate_limited: {
    http: 429,
    code: "rate_limited",
    message: "Demasiadas solicitudes. El límite es de 60 por minuto; intenta de nuevo en 12 s.",
    retryAfter: "variable",
  },
  order_creation_limited: {
    http: 429,
    code: "order_creation_limited",
    message: "Ya creaste 20 órdenes de prueba en la última hora desde esta conexión. Intenta de nuevo en 29 min.",
    retryAfter: "variable",
  },
  settlement_limited: {
    http: 429,
    code: "settlement_limited",
    message: "Ya hiciste 6 liquidaciones de prueba en la última hora desde esta conexión. Intenta en 41 min.",
    retryAfter: "variable",
  },
  settlement_failed: {
    http: 502,
    code: "settlement_failed",
    message: "No pudimos completar el envío en testnet. Puedes reintentar: no se pagará dos veces.",
  },
  settlement_pending: {
    http: 503,
    code: "settlement_pending",
    message: "Enviamos el pago pero Horizon de testnet todavía no lo confirma. Consulta el estado en un minuto: no se pagará dos veces.",
    retryAfter: 30,
  },
  horizon_lagging: {
    http: 503,
    code: "horizon_lagging",
    message: "Horizon de testnet va atrasado y no podemos confirmar que esta orden no se haya pagado ya. Intenta en un minuto.",
    retryAfter: 30,
  },
  settlement_lookup_incomplete: {
    http: 503,
    code: "settlement_lookup_incomplete",
    message:
      "La cuenta de liquidación tiene demasiados movimientos recientes y no pudimos confirmar en Horizon que esta orden no se haya pagado. Por seguridad no enviamos nada; intenta más tarde.",
    retryAfter: 60,
  },
  horizon_unavailable: { http: 503, code: "horizon_unavailable", message: "Horizon de testnet no respondió. Intenta de nuevo en unos segundos." },
  hot_account_empty: {
    http: 503,
    code: "hot_account_empty",
    message: "La cuenta de testnet de Mongli.mou no existe todavía y Friendbot no respondió. Intenta en un minuto.",
  },
  treasury_low: {
    http: 503,
    code: "treasury_low",
    message:
      "La cuenta de testnet de Mongli.mou está debajo de su piso de 300 XLM de prueba y Friendbot no la recargó. No enviamos nada; intenta en unos minutos.",
    retryAfter: 300,
  },
  fx_unavailable: { http: 503, code: "fx_unavailable", message: "No pudimos obtener el tipo de cambio: Sin respuesta en 6 s." },
  dex_unavailable: { http: 503, code: "dex_unavailable", message: "No pudimos consultar el precio XLM/USDC en Horizon: Sin respuesta en 6 s." },
  not_configured_keys: {
    http: 503,
    code: "not_configured",
    message: "Las llaves de prueba no están configuradas en este servidor (falta MONGLI_KEY_SECRET). Intenta más tarde.",
  },
  not_configured_testnet: {
    http: 503,
    code: "not_configured",
    message: "La liquidación en testnet no está configurada en este servidor (falta MONGLI_TESTNET_SECRET).",
  },
} satisfies Record<string, ErrorSpec>;

/**
 * Errores de pagos y saldos reclamables (src/lib/server/payments.ts, idempotency.ts y movement-route.ts), con el texto que
 * devuelve el servidor. Los 400/401/403/404/405/422 se comprobaron contra el servidor local el 5-dic-2026; los
 * 409/429/502/503 salen del código y de las pruebas con Horizon simulado (tests/payments.test.ts).
 */
export const PAYMENT_ERRORS = {
  missing_idempotency_key: {
    http: 400,
    code: "missing_idempotency_key",
    message: "Falta el encabezado Idempotency-Key. Manda un valor único por pago (por ejemplo un UUID): si reintentas con el mismo, no se paga dos veces.",
  },
  invalid_idempotency_key: {
    http: 400,
    code: "invalid_idempotency_key",
    message: "El encabezado Idempotency-Key debe tener de 1 a 255 caracteres ASCII visibles (un UUID funciona).",
  },
  missing_destination: RAMP_ERRORS.missing_destination,
  invalid_destination: RAMP_ERRORS.invalid_destination,
  invalid_destination_hot: RAMP_ERRORS.invalid_destination_hot,
  secret_key_detected: RAMP_ERRORS.secret_key_detected,
  unsupported_destination: {
    http: 400,
    code: "unsupported_destination",
    message: "Por ahora el pago de prueba solo llega a cuentas G…. Los contratos C… (wallets con passkey) y las cuentas M… llegan en la siguiente fase.",
  },
  missing_asset: { http: 400, code: "missing_asset", message: 'Falta el campo «asset»: "XLM" o "USDC" (de prueba).' },
  invalid_asset: RAMP_ERRORS.invalid_asset,
  missing_amount: { http: 400, code: "missing_amount", message: 'Falta el campo «amount»: el monto como texto decimal, por ejemplo "2.50".' },
  invalid_amount: {
    http: 400,
    code: "invalid_amount",
    message: 'El monto va como texto decimal entre comillas, por ejemplo "2.50" (hasta 7 decimales).',
  },
  amount_too_high: { http: 400, code: "amount_too_high", message: "El tope de la beta es de 10 XLM de prueba por pago." },
  mainnet_not_supported: {
    http: 400,
    code: "mainnet_not_supported",
    message: "Mongli.mou solo mueve dinero de prueba en la testnet de Stellar: mainnet no está disponible.",
  },
  memo_not_supported: {
    http: 400,
    code: "memo_not_supported",
    message:
      "Por ahora no aceptamos «memo»: el memo de la transacción guarda la marca de idempotencia (no hay base de datos). Llega en la siguiente fase.",
  },
  use_claims_endpoint: { http: 400, code: "use_claims_endpoint", message: "Para mandar un saldo reclamable usa POST /api/v1/claims." },
  invalid_expires_in_days: {
    http: 400,
    code: "invalid_expires_in_days",
    message: "«expiresInDays» debe ser un número entero de días entre 1 y 30.",
  },
  destination_not_found_xlm: {
    http: 400,
    code: "destination_not_found",
    message: "Esa cuenta no existe en la testnet de Stellar. Para crearla con este pago manda al menos 1 XLM, o fondéala antes con Friendbot.",
  },
  no_trustline: {
    http: 400,
    code: "no_trustline",
    message:
      "La cuenta destino no tiene trustline al USDC de prueba de Circle (emisor GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5). Agrégala en tu wallet, o usa POST /api/v1/claims, que no la necesita para crear el saldo.",
  },
  trustline_full: {
    http: 400,
    code: "trustline_full",
    message: "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).",
  },
  invalid_webhook_url: { http: 400, code: "invalid_webhook_url", message: "«webhookUrl» debe ser una URL https de hasta 320 caracteres." },
  invalid_network: { http: 400, code: "invalid_network", message: 'El campo «network» solo acepta "testnet".' },
  invalid_mode: { http: 400, code: "invalid_mode", message: 'El campo «mode» solo acepta "direct". Para un saldo reclamable usa POST /api/v1/claims.' },
  invalid_body: { http: 400, code: "invalid_body", message: "El cuerpo debe ser un objeto JSON." },
  // La URL del webhook se revisa contra SSRF ANTES de mover dinero (mismas reglas que POST /webhooks/test).
  webhook_invalid_url: { http: 400, code: "invalid_url", message: "«webhookUrl»: La URL no es válida. Usa la forma https://tu-dominio.com/webhooks." },
  webhook_url_scheme: { http: 400, code: "url_scheme", message: "«webhookUrl»: Solo enviamos webhooks a URLs https://." },
  webhook_url_port: { http: 400, code: "url_port", message: "«webhookUrl»: Solo enviamos al puerto 443 (quita el «:puerto» de la URL)." },
  webhook_url_credentials: { http: 400, code: "url_credentials", message: "«webhookUrl»: La URL no puede llevar usuario ni contraseña (user:pass@host)." },
  webhook_url_numeric_host: { http: 400, code: "url_numeric_host", message: "«webhookUrl»: Escribe la IP en formato normal (a.b.c.d) o, mejor, usa un dominio." },
  webhook_url_host_encoded: { http: 400, code: "url_host_encoded", message: "«webhookUrl»: El host de la URL no puede ir %-codificado." },
  webhook_url_internal_host: { http: 400, code: "url_internal_host", message: "«webhookUrl»: Ese nombre apunta a una red interna; usa un dominio público." },
  webhook_url_blocked_ip: { http: 400, code: "url_blocked_ip", message: "«webhookUrl»: No enviamos a esa dirección: red privada (10.0.0.0/8)." },
  webhook_dns_failed: { http: 400, code: "dns_failed", message: "«webhookUrl»: No encontramos el dominio tu-dominio.invalid." },
  webhook_dns_timeout: { http: 400, code: "dns_timeout", message: "«webhookUrl»: El DNS de tu-dominio.com no respondió en 3 s." },
  missing_api_key: { http: 401, code: "missing_api_key", message: "Falta la llave de API. Envía el encabezado Authorization: Bearer sk_test_…" },
  invalid_api_key: {
    http: 401,
    code: "invalid_api_key",
    message: "La llave de API no es válida. Revisa que la copiaste completa (empieza con sk_test_).",
  },
  publishable_key: {
    http: 403,
    code: "publishable_key_not_allowed",
    message: "Una llave pública (pk_test_) no puede usar este endpoint privado. Usa tu llave secreta sk_test_ desde tu servidor.",
  },
  cross_site_forbidden: {
    http: 403,
    code: "cross_site_forbidden",
    message: "Mueve dinero de prueba desde tu servidor con tu sk_test, no desde otra página web.",
  },
  payment_not_found: {
    http: 404,
    code: "payment_not_found",
    message: "No encontramos un pago con ese id para esta app (tiene la forma pay_ + 64 caracteres hexadecimales).",
  },
  claim_not_found: {
    http: 404,
    code: "claim_not_found",
    message: "No encontramos un saldo reclamable con ese id para esta app (tiene la forma clm_ + 64 caracteres hexadecimales).",
  },
  idempotency_in_progress: {
    http: 409,
    code: "idempotency_in_progress",
    message: "Otra petición con esta Idempotency-Key sigue en curso. Espera a que termine y reintenta con la misma llave.",
    retryAfter: 2,
  },
  no_liquidity: {
    http: 409,
    code: "no_liquidity",
    message:
      "El DEX de testnet no tiene liquidez suficiente para comprar ese monto de USDC de prueba con hasta 25 XLM. Prueba con un monto menor o con XLM.",
  },
  destination_gone: {
    http: 409,
    code: "destination_not_found",
    message: "La cuenta destino ya no existe en testnet (la testnet se reinicia cada cierto tiempo). Fondéala con Friendbot y vuelve a intentar.",
  },
  idempotency_mismatch: {
    http: 422,
    code: "idempotency_mismatch",
    message: "Ya usaste esta Idempotency-Key con otro cuerpo (destino, activo, monto o días distintos). Para un movimiento nuevo usa una llave nueva.",
  },
  payment_limited: {
    http: 429,
    code: "payment_limited",
    message: "Ya hiciste 20 pagos o saldos reclamables de prueba en la última hora con esta app. Intenta en 37 min.",
    retryAfter: "variable",
  },
  attempts_limited: {
    http: 429,
    code: "attempts_limited",
    message:
      "Ya hiciste 60 intentos de pago de prueba en la última hora con esta app (cuentan también los rechazados por destino o trustline). Intenta en 12 min.",
    retryAfter: "variable",
  },
  rate_limited: RAMP_ERRORS.rate_limited,
  payment_failed: {
    http: 502,
    code: "payment_failed",
    message: "Horizon no confirmó el envío y la transacción ya no puede entrar. Reintenta con la misma Idempotency-Key: no se pagará dos veces.",
  },
  payment_pending: {
    http: 503,
    code: "payment_pending",
    message:
      "Enviamos la transacción pero Horizon de testnet todavía no la confirma. Reintenta en un minuto con la misma Idempotency-Key: no se pagará dos veces.",
    retryAfter: 30,
  },
  horizon_lagging: {
    http: 503,
    code: "horizon_lagging",
    message: "Horizon de testnet va atrasado y no podemos confirmar que esta Idempotency-Key no se haya usado ya. Intenta en un minuto.",
    retryAfter: 30,
  },
  idempotency_lookup_incomplete: {
    http: 503,
    code: "idempotency_lookup_incomplete",
    message:
      "Esta Idempotency-Key ya tiene su marca en la red, pero Horizon de testnet todavía no muestra su transacción. Por seguridad no enviamos nada; reintenta con la misma llave en unos segundos.",
    retryAfter: 5,
  },
  movements_busy: {
    http: 503,
    code: "movements_busy",
    message: "Hay demasiados pagos de prueba en curso en este momento. Reintenta en unos segundos con la misma Idempotency-Key.",
    retryAfter: 5,
  },
  claim_lookup_incomplete: {
    http: 503,
    code: "claim_lookup_incomplete",
    message: "El saldo ya no está en Horizon de testnet pero todavía no vemos quién lo reclamó. Intenta en unos segundos.",
    retryAfter: 10,
  },
  horizon_unavailable: RAMP_ERRORS.horizon_unavailable,
  hot_account_empty: RAMP_ERRORS.hot_account_empty,
  treasury_low: RAMP_ERRORS.treasury_low,
  not_configured_keys: RAMP_ERRORS.not_configured_keys,
  not_configured_testnet: RAMP_ERRORS.not_configured_testnet,
} satisfies Record<string, ErrorSpec>;

const E = PAYMENT_ERRORS;
const POST_MOVEMENT_ERRORS: ErrorSpec[] = [
  E.missing_idempotency_key,
  E.invalid_idempotency_key,
  RAMP_ERRORS.invalid_json,
  E.invalid_body,
  E.missing_destination,
  E.invalid_destination,
  E.invalid_destination_hot,
  E.secret_key_detected,
  E.unsupported_destination,
  E.missing_asset,
  E.invalid_asset,
  E.missing_amount,
  E.invalid_amount,
  E.amount_too_high,
  E.mainnet_not_supported,
  E.invalid_network,
  E.invalid_mode,
  E.use_claims_endpoint,
  E.memo_not_supported,
  E.destination_not_found_xlm,
  E.no_trustline,
  E.trustline_full,
  E.invalid_webhook_url,
  E.webhook_invalid_url,
  E.webhook_url_scheme,
  E.webhook_url_port,
  E.webhook_url_credentials,
  E.webhook_url_numeric_host,
  E.webhook_url_host_encoded,
  E.webhook_url_internal_host,
  E.webhook_url_blocked_ip,
  E.webhook_dns_failed,
  E.webhook_dns_timeout,
  E.missing_api_key,
  E.invalid_api_key,
  E.publishable_key,
  E.cross_site_forbidden,
  E.idempotency_in_progress,
  E.no_liquidity,
  E.destination_gone,
  RAMP_ERRORS.payload_too_large,
  RAMP_ERRORS.unsupported_media_type,
  E.idempotency_mismatch,
  E.rate_limited,
  E.payment_limited,
  E.attempts_limited,
  E.payment_failed,
  E.payment_pending,
  E.horizon_lagging,
  E.idempotency_lookup_incomplete,
  E.movements_busy,
  E.horizon_unavailable,
  E.hot_account_empty,
  E.treasury_low,
  E.not_configured_keys,
  E.not_configured_testnet,
];

const PAY_DEST = "GDWEMA37XKIX6L4CGWWJSGG3WY7QFQK4SEPQKRY567HCL5HYFILQSN5I";
const HOT_ACCOUNT = "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K";
const PAY_HASH = "d8e2437d85ce5ba1416d0ee7a091ac2f670e05916e95e6ecd68b3b4d9604a794";
const CLAIM_HASH = "02110fa0fa40868dd645a1dbcb71737c687c390137be2b3b10ecb69843facd2a";
const CLAIMED_HASH = "a04b131dff618ca8e6d6385edb1c66dec930d6f20ddd1b7381590ddcf0e7c4ca";

/** Respuesta real de POST /payments (localhost → testnet, 5-dic-2026, hora de México). */
const PAYMENT_EXAMPLE = {
  ok: true,
  object: "payment",
  mode: "test",
  network: "testnet",
  real: true,
  id: `pay_${PAY_HASH}`,
  status: "completed",
  asset: "XLM",
  amount: "1.0000000",
  destination: PAY_DEST,
  from: HOT_ACCOUNT,
  operation: "payment",
  hash: PAY_HASH,
  ledger: 6099478,
  createdAt: "2026-12-06T01:37:18Z",
  explorerUrl: `https://stellar.expert/explorer/testnet/tx/${PAY_HASH}`,
  note: "Pago real en la testnet de Stellar: 1.0000000 XLM de prueba, sin valor real.",
};

/** Respuesta real de POST /claims (mismo día). */
const CLAIM_EXAMPLE = {
  ok: true,
  object: "claim",
  mode: "test",
  network: "testnet",
  real: true,
  id: `clm_${CLAIM_HASH}`,
  status: "pending",
  statusText: "Esperando a que el destino lo reclame.",
  asset: "XLM",
  amount: "1.0000000",
  destination: PAY_DEST,
  from: HOT_ACCOUNT,
  balanceId: "00000000eeefa2e914632bdeced984810323477367976e0acc5c7dc488300008f49ea9dc",
  expiresInDays: 7,
  expiresAt: "2026-12-13T01:37:23Z",
  hash: CLAIM_HASH,
  ledger: 6099479,
  createdAt: "2026-12-06T01:37:23Z",
  explorerUrl: `https://stellar.expert/explorer/testnet/tx/${CLAIM_HASH}`,
  claimedAt: null,
  claimHash: null,
  claimExplorerUrl: null,
  claimPage: `/reclamar/clm_${CLAIM_HASH}`,
  note: "Saldo reclamable real en la testnet de Stellar: 1.0000000 XLM de prueba, sin valor real. El destino lo reclama antes del vencimiento firmando la operación Claim Claimable Balance en testnet (por ejemplo con Stellar Laboratory y Freighter).",
};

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
        name: "amountMxn",
        in: "query",
        type: "number",
        required: false,
        description: "Alias de amount en el depósito (mismo nombre que el cuerpo de POST /ramp/orders). Si mandas los dos con valores distintos, 400 conflicting_amount.",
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
      "Límite por operación: de 50 a 20,000 MXN. En retiro, el equivalente en USDC o XLM al precio del momento (limits.minIn y limits.maxIn). Fuera de rango: 400 amount_too_low o amount_too_high.",
      "El retiro responde direction:\"offramp\" con amountOutMxn (lo que recibirías en pesos) y limits con el mínimo y el máximo expresados también en el activo (minIn, maxIn). amountOut repite amountOutMxn para clientes genéricos.",
      "En retiro con USDC, dex.xlmPerUsdc y dex.usdcOut vienen en null: no hace falta el libro de órdenes.",
      "Combinaciones inválidas: from=MXN con to=MXN y from=USDC con to=XLM dan invalid_pair; to=MXN sin from da invalid_asset. El par se revisa antes que el monto.",
      "Parámetros que /quote no usa (por ejemplo direction o asset) no se ignoran en silencio: la respuesta trae warnings[] con un aviso por cada uno.",
      "CORS abierto sin credenciales (Access-Control-Allow-Origin: *): puedes cotizar desde el navegador de cualquier sitio, sin llave. El preflight solo permite Content-Type, así que ninguna llave viaja por CORS. Lo mismo aplica a /verify/*.",
    ],
  },
  {
    id: "status",
    method: "GET",
    path: "/status",
    title: "Estado del servicio",
    summary:
      "Revisa en el momento cada dependencia y devuelve su latencia. Dependencias: Horizon mainnet y testnet, Stellar RPC testnet, Friendbot y dos fuentes de tipo de cambio. También revisa el saldo de la cuenta caliente de testnet (treasury). ok es true si todo Stellar responde, la cuenta caliente está arriba de su piso de 300 XLM y al menos una fuente de tipo de cambio responde.",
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
        { id: "treasury", name: "Testnet treasury (hot account)", ok: true, latencyMs: 137, detail: "9,141 XLM" },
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
        type: '"ramp.order.created" | "ramp.order.completed" | "verification.completed" | "payment.completed" | "claim.created"',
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
        '{"type":"ramp.order.completed","timestamp":"2026-12-05T05:54:51.634Z","data":{"app":"app_e8k2QQ6CZBBCTSUY","livemode":false,"object":"ramp_order","id":"onr_test_sampledemo23","direction":"onramp","status":"completed","simulated":true,"simulatedDeposit":true,"source":{"amount":"500.00","currency":"MXN","rail":"spei","simulated":true},"destination":{"amount":"25.12","asset":"USDC","network":"stellar-testnet","address":"GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ"},"createdAt":"2026-12-05T05:54:51.634Z","completedAt":"2026-12-05T05:54:51.634Z","memo":"mongli:onr_test_sampledemo23","settlement":{"hash":"5f0c1d7e9a8b3c2d4e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5","ledger":1234567,"explorerUrl":"https://stellar.expert/explorer/testnet/tx/5f0c1d7e9a8b3c2d4e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5","from":"GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K","to":"GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ"}}}',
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
          { value: "payment.completed", label: "payment.completed" },
          { value: "claim.created", label: "claim.created" },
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

  /* ───────────── En vivo: rampa de prueba con liquidación real en testnet ───────────── */
  /* Ejemplos copiados de respuestas reales de localhost (5-dic-2026); el token va abreviado. */
  {
    id: "ramp-orders-create-test",
    method: "POST",
    path: "/ramp/orders",
    title: "Crear orden de prueba",
    summary:
      "Crea una orden de depósito a partir de una cotización real (tipo de cambio público + SDEX). Devuelve un token firmado (no hay base de datos: guárdalo) y datos de pago SPEI SIMULADOS. El destino debe ser una cuenta G que exista en testnet.",
    status: "live",
    group: "rampa-testnet",
    params: [
      { name: "amountMxn", in: "body", type: "number", required: true, description: "Pesos a depositar (50–20,000, hasta 2 decimales)." },
      { name: "asset", in: "body", type: '"USDC" | "XLM"', required: false, default: "USDC", description: "Activo que quieres recibir." },
      { name: "destination", in: "body", type: "string", required: true, description: "Cuenta G… de la testnet de Stellar (no contratos C… ni M…). Fondéala antes con Friendbot." },
      { name: "network", in: "body", type: '"testnet"', required: false, default: "testnet", description: "Solo testnet. «mainnet» responde 400 mainnet_not_supported; cualquier otro valor, invalid_network." },
      {
        name: "webhookUrl",
        in: "body",
        type: "string",
        required: false,
        description:
          "URL https (hasta 320 caracteres ya codificada, revisada contra SSRF) que recibe ramp.order.completed al liquidar, firmado con Standard Webhooks y tu whsec_. Pide Authorization: Bearer sk_test_… (sin llave, 401). Viaja firmada dentro del token.",
      },
    ],
    body: { amountMxn: 200, asset: "USDC", destination: "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ" },
    responseStatus: 201,
    response: {
      "ok": true,
      "mode": "test",
      "id": "onr_test_aqgdrf2b7zqf",
      "status": "awaiting_deposit",
      "statusText": "Esperando el SPEI (simulado).",
      "createdAt": "2026-12-05T16:49:26.000Z",
      "expiresAt": "2026-12-05T17:14:26.000Z",
      "amountMxn": 200,
      "feesMxn": 1.4,
      "asset": "USDC",
      "amountOut": 10.04,
      "destination": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
      "memo": "mongli:onr_test_aqgdrf2b7zqf",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": "999180335828117063",
        "reference": "1564533",
        "beneficiary": "Mongli (demo)",
        "amountMxn": 200,
        "note": "Datos de pago SIMULADOS: la CLABE no existe (banco 999 y dígito verificador inválido a propósito). No transfieras dinero.",
        "clabeNote": "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI"
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "from": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
        "fromExplorerUrl": "https://stellar.expert/explorer/testnet/account/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
        "caps": {
          "XLM": 50,
          "USDC": 25
        },
        "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "note": "Al simular el SPEI enviamos un pago real en testnet: USDC de prueba si tu cuenta tiene trustline al USDC de Circle y hay liquidez en el DEX de testnet; si no, XLM de prueba con equivalencia simbólica."
      },
      "token": "ord_eyJ2IjoxLCJpIjoib25yX3Rlc3RfYXFnZHJm…",
      "quote": {
        "fx": {
          "usdMxn": 19.7626,
          "source": "ExchangeRate-API (open.er-api.com)",
          "at": "2026-12-05T00:02:31.000Z"
        },
        "dex": {
          "xlmPerUsdc": 9.4347706,
          "source": "Horizon mainnet (SDEX)",
          "at": "2026-12-05T16:49:26.498Z"
        },
        "fees": {
          "mongliBps": 50,
          "fxBps": 20,
          "totalMxn": 1.4
        },
        "amountOut": 10.04,
        "live": true
      },
      "links": {
        "status": "/api/v1/ramp/orders/onr_test_aqgdrf2b7zqf?token=ord_eyJ2IjoxLCJpIjoib25yX3Rlc3RfYXFnZHJm…",
        "simulateDeposit": "/api/v1/ramp/orders/onr_test_aqgdrf2b7zqf/simulate-deposit"
      },
      "warning": "Guarda el token: sin base de datos, es la única forma de consultar o liquidar esta orden."
    },
    extraResponses: [
      { title: "Destino que no existe en testnet", status: 400, body: errorBody(RAMP_ERRORS.destination_not_found_create) },
      { title: "Límite de órdenes por hora (trae Retry-After)", status: 429, body: errorBody(RAMP_ERRORS.order_creation_limited) },
    ],
    errors: [
      RAMP_ERRORS.invalid_json,
      RAMP_ERRORS.missing_amount,
      RAMP_ERRORS.invalid_amount,
      RAMP_ERRORS.amount_too_low,
      RAMP_ERRORS.amount_too_high,
      RAMP_ERRORS.invalid_asset,
      PAYMENT_ERRORS.mainnet_not_supported,
      PAYMENT_ERRORS.invalid_network,
      RAMP_ERRORS.missing_destination,
      RAMP_ERRORS.invalid_destination,
      RAMP_ERRORS.secret_key_detected,
      RAMP_ERRORS.unsupported_destination,
      RAMP_ERRORS.invalid_destination_hot,
      RAMP_ERRORS.destination_not_found_create,
      RAMP_ERRORS.cross_site_forbidden_create,
      PAYMENT_ERRORS.invalid_webhook_url,
      PAYMENT_ERRORS.webhook_url_scheme,
      PAYMENT_ERRORS.webhook_url_blocked_ip,
      PAYMENT_ERRORS.missing_api_key,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.unsupported_media_type,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.order_creation_limited,
      RAMP_ERRORS.not_configured_keys,
      RAMP_ERRORS.not_configured_testnet,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.fx_unavailable,
      RAMP_ERRORS.dex_unavailable,
    ],
    notes: [
      "Límite por orden: de 50 a 20,000 MXN (amountMxn, hasta 2 decimales). Fuera de rango: 400 amount_too_low o amount_too_high.",
      "Límite propio: 20 órdenes por hora por IP (429 order_creation_limited, con Retry-After en segundos), además del general de 60 por minuto.",
      "El token mide ~300 caracteres (~750 con webhookUrl) y codifica id, monto, activo, destino y cotización; alterarlo invalida la firma (401 invalid_order_token). En el ejemplo va abreviado.",
      "La CLABE y la referencia son de demostración (se derivan del id): banco 999, que no existe, y dígito verificador inválido a propósito, así que POST /verify/clabe la rechaza y ningún banco aceptaría un SPEI. No transfieras.",
      "Con webhookUrl y tu sk_test, al liquidar (POST …/simulate-deposit) se manda ramp.order.completed con el hash real, simulatedDeposit: true y simulated: false. El cuerpo tiene la misma forma que el ejemplo de POST /webhooks/test (source, destination { amount, asset, network, address }, completedAt, settlement { hash, ledger, explorerUrl }). Se envía después de responder (hasta 3 intentos en ~15 s; sin base de datos no hay reintentos posteriores) y la respuesta trae webhook: { id, type, url, scheduled }.",
    ],
  },
  {
    id: "ramp-orders-simulate-deposit",
    method: "POST",
    path: "/ramp/orders/{id}/simulate-deposit",
    title: "Simular SPEI y liquidar en testnet",
    summary:
      "Marca el SPEI como simulado y envía un pago REAL en la testnet de Stellar al destino de la orden, con memo «mongli:<id>». USDC de prueba de Circle si tu cuenta tiene trustline y hay liquidez en el DEX de testnet; si no, XLM de prueba con equivalencia simbólica (settlement.note lo dice).",
    status: "live",
    group: "rampa-testnet",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Id de la orden (onr_test_ + 12 caracteres)." },
      { name: "token", in: "body", type: "string", required: true, description: "Token ord_… de la orden. Sin cuerpo JSON, mándalo en el encabezado X-Order-Token o en ?token=…" },
      { name: "X-Order-Token", in: "header", type: "string", required: false, description: "Alternativa al campo token cuando no mandas cuerpo JSON." },
    ],
    bodyOptional: true,
    body: { token: "ord_eyJ2IjoxLCJpIjoib25yX3Rlc3RfYXFnZHJm…" },
    responseStatus: 200,
    response: {
      "ok": true,
      "mode": "test",
      "id": "onr_test_aqgdrf2b7zqf",
      "status": "completed",
      "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
      "createdAt": "2026-12-05T16:49:26.000Z",
      "expiresAt": "2026-12-05T17:14:26.000Z",
      "amountMxn": 200,
      "feesMxn": 1.4,
      "asset": "USDC",
      "amountOut": 10.04,
      "destination": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
      "memo": "mongli:onr_test_aqgdrf2b7zqf",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": "999180335828117063",
        "reference": "1564533",
        "beneficiary": "Mongli (demo)",
        "amountMxn": 200,
        "note": "Datos de pago SIMULADOS: la CLABE no existe (banco 999 y dígito verificador inválido a propósito). No transfieras dinero.",
        "clabeNote": "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI"
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "amount": "10.03",
        "hash": "5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310",
        "ledger": 6093144,
        "createdAt": "2026-12-05T16:49:29.098Z",
        "memo": "mongli:onr_test_aqgdrf2b7zqf",
        "from": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
        "to": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
        "explorerUrl": "https://stellar.expert/explorer/testnet/tx/5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310",
        "note": "Liquidación real en testnet: 10.03 USDC de prueba de Circle, comprados en el DEX de testnet con XLM de prueba. Sin valor real."
      },
      "spei": {
        "simulated": true,
        "receivedAt": "2026-12-05T16:49:27.121Z"
      },
      "reused": false
    },
    extraResponses: [
      {
        title: "Sin trustline a USDC: XLM de prueba (cuenta recién fondeada con Friendbot)",
        status: 200,
        body: {
          "ok": true,
          "mode": "test",
          "id": "onr_test_qsi977sa444r",
          "status": "completed",
          "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
          "createdAt": "2026-12-05T16:47:07.000Z",
          "expiresAt": "2026-12-05T17:12:07.000Z",
          "amountMxn": 200,
          "feesMxn": 1.4,
          "asset": "USDC",
          "amountOut": 10.04,
          "destination": "GDP3RYDJDQ2OJ7OICCZJVTHFZQCMD64NRE242HP5TXKBWTTSDCNIOAOY",
          "memo": "mongli:onr_test_qsi977sa444r",
          "payment": {
            "simulated": true,
            "rail": "spei",
            "clabe": "999180651150058325",
            "reference": "8461920",
            "beneficiary": "Mongli (demo)",
            "amountMxn": 200,
            "note": "Datos de pago SIMULADOS: la CLABE no existe (banco 999 y dígito verificador inválido a propósito). No transfieras dinero.",
        "clabeNote": "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI"
          },
          "settlement": {
            "network": "testnet",
            "real": true,
            "asset": "XLM",
            "amount": "50.0000000",
            "hash": "682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759",
            "ledger": 6093118,
            "createdAt": "2026-12-05T16:47:19.728Z",
            "memo": "mongli:onr_test_qsi977sa444r",
            "from": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
            "to": "GDP3RYDJDQ2OJ7OICCZJVTHFZQCMD64NRE242HP5TXKBWTTSDCNIOAOY",
            "explorerUrl": "https://stellar.expert/explorer/testnet/tx/682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759",
            "note": "Liquidación en testnet con XLM de prueba (equivalencia simbólica, sin valor real). Tu cuenta no tiene trustline al USDC de prueba de Circle, así que enviamos XLM de prueba. Tope de la beta: 25 USDC o 50 XLM de prueba por orden."
          },
          "spei": {
            "simulated": true,
            "receivedAt": "2026-12-05T16:47:12.944Z"
          },
          "reused": false
        },
      },
      { title: "Horizon aún no confirma: consulta GET /ramp/orders/{id} (Retry-After: 30)", status: 503, body: errorBody(RAMP_ERRORS.settlement_pending) },
    ],
    errors: [
      RAMP_ERRORS.invalid_json,
      RAMP_ERRORS.missing_token,
      RAMP_ERRORS.missing_order_token,
      RAMP_ERRORS.invalid_order_token,
      RAMP_ERRORS.invalid_order_token_other,
      RAMP_ERRORS.cross_site_forbidden_simulate,
      RAMP_ERRORS.order_not_found,
      RAMP_ERRORS.destination_not_found_settle,
      RAMP_ERRORS.order_expired_settle,
      RAMP_ERRORS.order_expired_read,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.settlement_limited,
      RAMP_ERRORS.settlement_failed,
      RAMP_ERRORS.settlement_pending,
      RAMP_ERRORS.horizon_lagging,
      RAMP_ERRORS.settlement_lookup_incomplete,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.hot_account_empty,
      RAMP_ERRORS.treasury_low,
      RAMP_ERRORS.not_configured_testnet,
    ],
    notes: [
      "Idempotente sin base de datos: antes de pagar buscamos en Horizon un pago de nuestra cuenta con ese memo; si existe devolvemos ese hash con reused: true y sin gastar límite. Dos clics simultáneos comparten el mismo envío.",
      "Topes por orden: 25 USDC o 50 XLM de prueba. Límites: 6 liquidaciones por hora por IP (30 en un servidor local) y 40 por hora en total (429 settlement_limited, con Retry-After).",
      "Si la cuenta caliente de testnet quedaría debajo de su piso de 300 XLM y Friendbot no la recarga, responde 503 treasury_low (Retry-After: 300) sin enviar nada.",
      "Si la orden se creó con webhookUrl (y sk_test), la primera liquidación programa ramp.order.completed firmado con tu whsec_: el cuerpo trae el hash real y simulatedDeposit: true, y esta respuesta trae webhook: { id, type, url, scheduled }. Una orden ya liquidada (reused: true) no lo reenvía.",
      "503 settlement_pending o horizon_lagging (Retry-After: 30) no son fallas del pago: el envío pudo salir y Horizon todavía no lo muestra, o Horizon va atrasado y no podemos descartar que ya se haya pagado. Espera lo que diga Retry-After y consulta GET /ramp/orders/{id}; si sigue en awaiting_deposit, vuelve a llamar este endpoint: nunca paga dos veces.",
      "503 settlement_lookup_incomplete (Retry-After: 60): no pudimos revisar toda la historia reciente de la cuenta, así que por seguridad no enviamos nada.",
      "Con XLM, amount llega con 7 decimales; con USDC, la respuesta de este POST lo redondea a 2 y GET /ramp/orders/{id} lo devuelve con 7 (como lo guarda Horizon).",
    ],
  },
  {
    id: "ramp-orders-get",
    method: "GET",
    path: "/ramp/orders/{id}",
    title: "Consultar orden de prueba",
    summary:
      "Estado derivado de Horizon de testnet, con los nombres de ramp_orders.status: awaiting_deposit, sending, completed (con hash, ledger y enlace al explorador) o expired. El token sirve para consultar durante 30 días.",
    status: "live",
    group: "rampa-testnet",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Id de la orden (onr_test_ + 12 caracteres)." },
      { name: "token", in: "query", type: "string", required: false, description: "Token ord_… de la orden. Obligatorio aquí o en el encabezado X-Order-Token." },
      { name: "X-Order-Token", in: "header", type: "string", required: false, description: "Alternativa a ?token=… (no queda en los registros de URL)." },
    ],
    responseStatus: 200,
    response: {
      "ok": true,
      "mode": "test",
      "id": "onr_test_aqgdrf2b7zqf",
      "status": "completed",
      "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
      "createdAt": "2026-12-05T16:49:26.000Z",
      "expiresAt": "2026-12-05T17:14:26.000Z",
      "amountMxn": 200,
      "feesMxn": 1.4,
      "asset": "USDC",
      "amountOut": 10.04,
      "destination": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
      "memo": "mongli:onr_test_aqgdrf2b7zqf",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": "999180335828117063",
        "reference": "1564533",
        "beneficiary": "Mongli (demo)",
        "amountMxn": 200,
        "note": "Datos de pago SIMULADOS: la CLABE no existe (banco 999 y dígito verificador inválido a propósito). No transfieras dinero.",
        "clabeNote": "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI"
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "amount": "10.0300000",
        "hash": "5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310",
        "ledger": 6093144,
        "createdAt": "2026-12-05T16:49:28Z",
        "memo": "mongli:onr_test_aqgdrf2b7zqf",
        "from": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
        "to": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
        "explorerUrl": "https://stellar.expert/explorer/testnet/tx/5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310",
        "note": "Liquidación real en testnet: 10.0300000 USDC de prueba de Circle, comprados en el DEX de testnet con XLM de prueba. Sin valor real."
      }
    },
    extraResponses: [{ title: "Token de otra orden", status: 401, body: errorBody(RAMP_ERRORS.invalid_order_token_other) }],
    errors: [
      RAMP_ERRORS.missing_order_token,
      RAMP_ERRORS.invalid_order_token,
      RAMP_ERRORS.invalid_order_token_other,
      RAMP_ERRORS.order_not_found,
      RAMP_ERRORS.order_expired_read,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.settlement_lookup_incomplete,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.not_configured_testnet,
    ],
    notes: [
      "Para esperar una liquidación pendiente, consulta con espera creciente (por ejemplo 2, 4, 8… s, nunca menos que el Retry-After que recibiste) hasta ver completed. sending solo aparece mientras el envío sigue en curso en el mismo servidor.",
      "Una orden expired todavía puede aparecer como completed si el pago llegó a entrar: el hash en Horizon manda.",
    ],
  },
  {
    id: "ramp-evidence",
    method: "GET",
    path: "/ramp/evidence",
    title: "Evidencia on-chain",
    summary:
      "Liquidaciones reales de la rampa de prueba leídas de Horizon: cuenta pública, total, suma por activo y los últimos 25 pagos con hash, memo y enlace a stellar.expert. Lo mismo se ve en /evidencia.",
    status: "live",
    group: "rampa-testnet",
    params: [],
    cache: "15 s",
    responseStatus: 200,
    response: {
      "ok": true,
      "account": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
      "network": "testnet",
      "horizon": "https://horizon-testnet.stellar.org",
      "explorerAccountUrl": "https://stellar.expert/explorer/testnet/account/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
      "total": 8,
      "complete": true,
      "scanned": 9,
      "totals": {
        "XLM": "250.0000000",
        "USDC": "45.0600000"
      },
      "items": [
        {
          "orderId": "onr_test_aqgdrf2b7zqf",
          "memo": "mongli:onr_test_aqgdrf2b7zqf",
          "hash": "5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310",
          "ledger": 6093144,
          "createdAt": "2026-12-05T16:49:28Z",
          "to": "GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ",
          "asset": "USDC",
          "amount": "10.0300000",
          "sourceAmountXlm": "4.1279608",
          "explorerUrl": "https://stellar.expert/explorer/testnet/tx/5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310"
        },
        {
          "orderId": "onr_test_qsi977sa444r",
          "memo": "mongli:onr_test_qsi977sa444r",
          "hash": "682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759",
          "ledger": 6093118,
          "createdAt": "2026-12-05T16:47:18Z",
          "to": "GDP3RYDJDQ2OJ7OICCZJVTHFZQCMD64NRE242HP5TXKBWTTSDCNIOAOY",
          "asset": "XLM",
          "amount": "50.0000000",
          "sourceAmountXlm": null,
          "explorerUrl": "https://stellar.expert/explorer/testnet/tx/682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759"
        }
      ],
      "updatedAt": "2026-12-05T16:50:05.543Z"
    },
    errors: [RAMP_ERRORS.rate_limited, RAMP_ERRORS.horizon_unavailable, RAMP_ERRORS.not_configured_testnet],
    notes: ["En el ejemplo, items va recortado a 2. complete: false quiere decir que hay más historia de la revisada y total es un mínimo."],
    tryFields: [],
  },

  {
    id: "evidence",
    method: "GET",
    path: "/evidence",
    title: "Evidencia completa en testnet",
    summary:
      "Todo lo que salió de verdad de la cuenta pública de Mongli.mou en la testnet de Stellar, leído de Horizon: liquidaciones de la rampa (memo «mongli:onr_test_…»; el SPEI fue simulado), pagos (pay_…) y saldos reclamables (clm_…), con conteo por tipo y enlace a stellar.expert. Lo mismo se ve en /evidencia.",
    status: "live",
    group: "pagos-testnet",
    params: [{ name: "limit", in: "query", type: "integer", required: false, default: "50", description: "Cuántos items devolver, de 1 a 200 (los conteos siempre cubren toda la historia revisada)." }],
    query: { limit: "3" },
    cache: "15 s",
    responseStatus: 200,
    response: {
      "ok": true,
      "network": "testnet",
      "account": "GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
      "counts": {
        "ramp": 20,
        "payment": 12,
        "claim": 12,
        "total": 44
      },
      "items": [
        {
          "type": "ramp",
          "id": "onr_test_w6ktmmnqbm32",
          "hash": "4636559e592e66f56855fd4f9f9f018a87eda41d49e80d8bf3cc4c5934e81a3a",
          "at": "2026-12-06T03:49:18Z",
          "asset": "XLM",
          "amount": "50.0000000",
          "destination": "GDKXQL6WXMQ2LDSSE6XX4IZ4PAMHZE7UQK4MX6IBRSZJZ5B5T47PRZVC",
          "explorerUrl": "https://stellar.expert/explorer/testnet/tx/4636559e592e66f56855fd4f9f9f018a87eda41d49e80d8bf3cc4c5934e81a3a"
        },
        {
          "type": "claim",
          "id": "clm_bb0f5380c2f54d1793a46f849e11d5f7f7c712f30c0a7f2537b2f7194660df06",
          "hash": "bb0f5380c2f54d1793a46f849e11d5f7f7c712f30c0a7f2537b2f7194660df06",
          "at": "2026-12-06T03:49:03Z",
          "asset": "XLM",
          "amount": "1.5000000",
          "destination": "GDKXQL6WXMQ2LDSSE6XX4IZ4PAMHZE7UQK4MX6IBRSZJZ5B5T47PRZVC",
          "explorerUrl": "https://stellar.expert/explorer/testnet/tx/bb0f5380c2f54d1793a46f849e11d5f7f7c712f30c0a7f2537b2f7194660df06"
        },
        {
          "type": "payment",
          "id": "pay_1f28941a2e09279b1f58d852d3eabc63780dd1ac7d03f2e625994c10028a3163",
          "hash": "1f28941a2e09279b1f58d852d3eabc63780dd1ac7d03f2e625994c10028a3163",
          "at": "2026-12-06T03:48:43Z",
          "asset": "XLM",
          "amount": "2.0000000",
          "destination": "GDKXQL6WXMQ2LDSSE6XX4IZ4PAMHZE7UQK4MX6IBRSZJZ5B5T47PRZVC",
          "explorerUrl": "https://stellar.expert/explorer/testnet/tx/1f28941a2e09279b1f58d852d3eabc63780dd1ac7d03f2e625994c10028a3163"
        }
      ],
      "fetchedAt": "2026-12-06T03:49:53.454Z",
      "truncated": false,
      "scanned": 45,
      "explorerAccountUrl": "https://stellar.expert/explorer/testnet/account/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K"
    },
    errors: [RAMP_ERRORS.rate_limited, RAMP_ERRORS.horizon_unavailable, RAMP_ERRORS.not_configured_testnet],
    notes: [
      "Respuesta real de localhost contra testnet (6-dic-2026, hora UTC). Revisa hasta 5 páginas de 200 transacciones; si la historia es más larga, truncated: true y los conteos son un mínimo.",
      "La testnet se reinicia cada cierto tiempo y borra la historia: los hashes de antes de un reinicio dejan de existir en Horizon y en stellar.expert.",
    ],
    tryFields: [],
  },

  /* ───────────── En vivo: pagos y saldos reclamables reales en testnet ───────────── */
  /* Ejemplos copiados de respuestas reales de localhost contra la testnet (5-dic-2026). */
  {
    id: "payments-create",
    method: "POST",
    path: "/payments",
    title: "Enviar pago en testnet",
    summary:
      "Envía XLM o USDC de prueba desde la cuenta de Mongli.mou a una cuenta G… de la testnet de Stellar. Es un pago REAL en testnet (hash y ledger verificables), sin valor real. XLM a una cuenta que no existe (1 XLM o más) la crea. USDC exige trustline al USDC de prueba de Circle y se compra en el DEX de testnet con XLM.",
    status: "live",
    group: "pagos-testnet",
    auth: "secret",
    idempotent: true,
    params: [
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_…" },
      { name: "destination", in: "body", type: "string", required: true, description: "Cuenta G… de testnet (alias: to). Contratos C… y cuentas M… todavía no (400 unsupported_destination)." },
      { name: "asset", in: "body", type: '"XLM" | "USDC"', required: true, description: "XLM de prueba o USDC de prueba de Circle (emisor GBBD47IF…LFLA5)." },
      { name: "amount", in: "body", type: "string", required: true, description: 'Monto como decimal en texto, hasta 7 decimales, por ejemplo "1.50". Tope: 10 XLM o 10 USDC por pago.' },
      { name: "webhookUrl", in: "body", type: "string", required: false, description: "URL https que recibe el evento payment.completed firmado con tu whsec_, después de responder." },
      { name: "network", in: "body", type: '"testnet"', required: false, default: "testnet", description: 'Solo "testnet": "mainnet" responde 400 mainnet_not_supported.' },
    ],
    body: { destination: PAY_DEST, asset: "XLM", amount: "1.00" },
    responseStatus: 201,
    response: PAYMENT_EXAMPLE,
    extraResponses: [
      { title: "Reintento con la misma Idempotency-Key · encabezado Idempotent-Replayed: true", status: 200, body: PAYMENT_EXAMPLE },
      { title: "Misma Idempotency-Key con otro monto", status: 422, body: errorBody(PAYMENT_ERRORS.idempotency_mismatch) },
      { title: "USDC a una cuenta sin trustline", status: 400, body: errorBody(PAYMENT_ERRORS.no_trustline) },
    ],
    errors: POST_MOVEMENT_ERRORS,
    notes: [
      "Idempotency-Key es obligatoria. No hay base de datos: la llave se convierte (con HMAC y tu app) en una marca de 32 bytes que va en el memo hash de la transacción, y la misma transacción crea una «cuenta marcador» de 1 XLM de prueba que solo nuestro servidor puede calcular. Antes de enviar basta con buscar esa cuenta en Horizon. Si ya existe con el mismo cuerpo respondemos 200 con Idempotent-Replayed: true; con otro cuerpo, 422.",
      "Sin ventana: la llave se reconoce mientras exista la testnet (se reinicia cada cierto tiempo), sin importar cuánta historia tenga nuestra cuenta. Si dos envíos con la misma llave compiten, la red rechaza el segundo: nunca se paga dos veces. Por eso verás en el explorador una operación create_account de 1 XLM extra.",
      "El id es pay_ + el hash de la transacción: GET /payments/{id} lo reconstruye desde Horizon. Por eso no aceptamos «memo» propio todavía (400 memo_not_supported).",
      "Límite de movimientos: 20 pagos o saldos reclamables por hora por app, 40 por IP y 60 en total (429 payment_limited con Retry-After).",
      "Límite de intentos: 60 por hora por app y 120 por IP, contando los rechazados por destino o trustline (429 attempts_limited).",
      "Límite de concurrencia: 16 movimientos en curso a la vez (503 movements_busy), además del general de 60 peticiones por minuto.",
      "Los límites viven en la memoria de cada instancia del servidor. Los reintentos idempotentes no gastan límite y funcionan aunque el límite se haya agotado.",
      "Para USDC gastamos como máximo 150 XLM de prueba en el DEX de testnet; si no alcanza, 409 no_liquidity.",
      "Webhook: el evento sale una vez, después de responder. Un reintento idempotente no lo reenvía, salvo que el primer intento respondiera 503 payment_pending en la misma instancia. Si dudas, consulta GET /payments/{id}.",
    ],
  },
  {
    id: "payments-get",
    method: "GET",
    path: "/payments/{id}",
    title: "Consultar pago",
    summary:
      "Reconstruye el pago consultando Horizon de testnet: verifica que la transacción salió de nuestra cuenta y que lleva la marca de tu app. Devuelve el mismo cuerpo que POST /payments. Otra app recibe 404.",
    status: "live",
    group: "pagos-testnet",
    auth: "secret",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "pay_ + 64 caracteres hexadecimales (el hash de la transacción)." },
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_… de la app que creó el pago." },
    ],
    responseStatus: 200,
    response: PAYMENT_EXAMPLE,
    errors: [E.missing_api_key, E.invalid_api_key, E.publishable_key, E.payment_not_found, E.rate_limited, E.horizon_unavailable, E.not_configured_keys, E.not_configured_testnet],
    notes: ["Un pago recién enviado puede tardar unos segundos en aparecer en Horizon; mientras tanto responde 404."],
  },
  {
    id: "claims-create",
    method: "POST",
    path: "/claims",
    title: "Crear saldo reclamable",
    summary:
      "«Te mandé dinero, reclámalo»: crea un claimable balance REAL en la testnet de Stellar. El destino lo reclama con su wallet antes de N días; después solo la cuenta de Mongli.mou lo puede recuperar. El destino no necesita existir ni tener trustline para que se cree el saldo.",
    status: "live",
    group: "pagos-testnet",
    auth: "secret",
    idempotent: true,
    params: [
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_…" },
      { name: "destination", in: "body", type: "string", required: true, description: "Cuenta G… que podrá reclamarlo (alias: to, claimant). Puede no existir todavía." },
      { name: "asset", in: "body", type: '"XLM" | "USDC"', required: true, description: "En USDC compramos el USDC de prueba en el DEX de testnet y lo dejamos en el saldo, en la misma transacción." },
      { name: "amount", in: "body", type: "string", required: true, description: 'Decimal en texto, hasta 7 decimales. Tope: 10 XLM o 10 USDC por saldo.' },
      { name: "expiresInDays", in: "body", type: "integer", required: false, default: "7", description: "Días para reclamarlo, de 1 a 30 (entero)." },
      { name: "webhookUrl", in: "body", type: "string", required: false, description: "URL https que recibe el evento claim.created firmado con tu whsec_." },
    ],
    body: { destination: PAY_DEST, asset: "XLM", amount: "1.00", expiresInDays: 7 },
    responseStatus: 201,
    response: CLAIM_EXAMPLE,
    extraResponses: [{ title: "Reintento con la misma Idempotency-Key (status puede haber cambiado)", status: 200, body: { ...CLAIM_EXAMPLE, status: "claimed", statusText: "El destino ya lo reclamó.", claimedAt: "2026-12-06T01:37:31Z", claimHash: CLAIMED_HASH, claimExplorerUrl: `https://stellar.expert/explorer/testnet/tx/${CLAIMED_HASH}` } }],
    // En /claims no aplican: mode (use_claims_endpoint, invalid_mode), trustline del destino ni que el destino exista.
    errors: [
      ...POST_MOVEMENT_ERRORS.filter((e) => !["no_trustline", "trustline_full", "use_claims_endpoint", "invalid_mode"].includes(e.code) && e !== E.destination_not_found_xlm),
      E.invalid_expires_in_days,
      E.claim_lookup_incomplete,
    ],
    notes: [
      "Mismas reglas que POST /payments: Idempotency-Key obligatoria (la misma llave en /payments y en /claims son dos llaves distintas), topes de 10 XLM o 10 USDC, límites por hora y 422 si cambias el cuerpo (los días cuentan).",
      "Dos reclamantes: el destino con «antes de N días» y nuestra cuenta con «no antes de N días». Hoy nadie recupera los saldos vencidos de forma automática: quedan en estado expired hasta que lo hagamos a mano.",
      "La persona lo reclama firmando la operación Claim Claimable Balance con el balanceId en testnet (por ejemplo, Stellar Laboratory con Freighter en modo Testnet). Página pública con el estado y los pasos: /reclamar/{id}.",
    ],
  },
  {
    id: "claims-get",
    method: "GET",
    path: "/claims/{id}",
    title: "Consultar saldo reclamable",
    summary:
      "Estado del saldo consultando Horizon de testnet: pending (el destino lo puede reclamar), expired (venció; solo nuestra cuenta lo puede recuperar), claimed (lo reclamó el destino, con el hash) o reclaimed (lo recuperó nuestra cuenta).",
    status: "live",
    group: "pagos-testnet",
    auth: "secret",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "clm_ + 64 caracteres hexadecimales (el hash de la transacción que lo creó)." },
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_… de la app que lo creó." },
    ],
    responseStatus: 200,
    response: { ...CLAIM_EXAMPLE, status: "claimed", statusText: "El destino ya lo reclamó.", claimedAt: "2026-12-06T01:37:31Z", claimHash: CLAIMED_HASH, claimExplorerUrl: `https://stellar.expert/explorer/testnet/tx/${CLAIMED_HASH}` },
    errors: [E.missing_api_key, E.invalid_api_key, E.publishable_key, E.claim_not_found, E.rate_limited, E.claim_lookup_incomplete, E.horizon_unavailable, E.not_configured_keys, E.not_configured_testnet],
    notes: ["El ejemplo es real: la cuenta destino reclamó el saldo con su propia llave segundos después de crearlo."],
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
      funding: { rail: "spei", clabe: "999180000000000003", reference: "MONGLI7KS" },
      expiresAt: "2026-12-04T18:52:45Z",
    },
    notes: [
      "Estados (los mismos que valida la base de datos): quote_created → awaiting_deposit → deposit_received → converting → sending → completed; también expired, failed, refund_pending y refunded.",
      "Hoy ya responde una versión de prueba sin base de datos: POST /ramp/orders (SPEI simulado, liquidación real en testnet). Esta versión con clientes, wallets e Idempotency-Key llega con la base de datos.",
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
  { http: 400, code: "missing_<campo>", when: "Falta un campo obligatorio: missing_email, missing_clabe, missing_rfc, missing_curp, missing_address, missing_amount, missing_url, missing_destination o missing_token.", live: true },
  { http: 400, code: "invalid_<campo>", when: "El campo no es texto, es demasiado largo o trae un valor imposible: invalid_email, invalid_clabe_format, invalid_network, invalid_amount, invalid_asset, invalid_source_asset, invalid_type, invalid_destination.", live: true },
  { http: 400, code: "invalid_pair", when: "El par no existe: en un retiro el destino tiene que ser MXN (from=USDC&to=MXN), y origen y destino no pueden ser el mismo activo.", live: true },
  { http: 400, code: "amount_too_low · amount_too_high", when: "La cotización y la orden de prueba aceptan el equivalente a 50–20,000 MXN; en retiro el mensaje dice cuánto es en USDC o XLM.", live: true },
  { http: 400, code: "url_* · dns_failed", when: "POST /webhooks/test no envía a esa URL: no es https:443, trae usuario, es una IP o un host interno, resuelve a una red privada o el dominio no existe.", live: true },
  { http: 400, code: "secret_key_detected · unsupported_destination", when: "En POST /ramp/orders pegaste una llave secreta S… en lugar de tu dirección G…, o un contrato C… o una cuenta M… (la liquidación de prueba solo llega a cuentas G).", live: true },
  { http: 401, code: "missing_api_key", when: "El endpoint pide llave y no mandaste Authorization: Bearer sk_test_…", live: true },
  { http: 401, code: "invalid_api_key · expired_api_key", when: "La llave está incompleta, alterada, es sk_live_ (todavía no existen) o ya pasó de sus 30 días.", live: true },
  { http: 401, code: "missing_order_token · invalid_order_token", when: "Falta el token de la orden de prueba o está alterado, incompleto o es de otra orden.", live: true },
  { http: 403, code: "publishable_key_not_allowed", when: "Usaste una pk_test_ en un endpoint privado (/me, /webhooks/*, /payments, /claims).", live: true },
  { http: 403, code: "cross_site_forbidden", when: "Otra página web intentó crear llaves u órdenes, o simular un depósito, desde el navegador de quien la visita (Sec-Fetch-Site: cross-site). curl y los servidores no se ven afectados.", live: true },
  { http: 404, code: "order_not_found", when: "El id de la orden no tiene la forma onr_test_ + 12 caracteres.", live: true },
  { http: 405, code: "method_not_allowed", when: "Usaste un método que la ruta no acepta (por ejemplo GET en /verify/*). El encabezado Allow dice cuál usar.", live: true },
  { http: 409, code: "destination_not_found", when: "La cuenta destino no existe en testnet: al crear la orden responde 400; al liquidar, 409 (la testnet se reinició). Fondéala con Friendbot y crea otra orden.", live: true },
  { http: 410, code: "order_expired", when: "Pasaron los 25 minutos de la orden de prueba sin simular el depósito, o 30 días desde que se creó (ya ni se puede consultar).", live: true },
  { http: 413, code: "payload_too_large", when: "El cuerpo JSON pasa de 8 KB.", live: true },
  { http: 415, code: "unsupported_media_type", when: "Mandaste el cuerpo con un Content-Type distinto de application/json.", live: true },
  { http: 429, code: "rate_limited", when: "Pasaste de 60 peticiones por minuto desde la misma IP (300 por minuto por app con sk_test). Trae Retry-After.", live: true },
  { http: 429, code: "key_creation_limited · webhook_test_limited", when: "Más de 5 pares de llaves por hora desde una IP, o más de 10 webhooks de prueba por minuto con una llave. Trae Retry-After.", live: true },
  { http: 429, code: "order_creation_limited · settlement_limited", when: "Más de 20 órdenes de prueba por hora por IP, o más de 6 liquidaciones en testnet por hora por IP (40 en total). Trae Retry-After.", live: true },
  { http: 500, code: "internal_error", when: "Falla nuestra. Reintenta; si sigue, avísanos con la hora.", live: true },
  { http: 502, code: "settlement_failed", when: "La testnet rechazó el envío o la transacción ya no puede entrar. Reintentar es seguro: no se paga dos veces.", live: true },
  { http: 503, code: "settlement_pending · horizon_lagging", when: "El pago pudo salir pero Horizon de testnet todavía no lo muestra, o Horizon va atrasado y no podemos descartar que ya se haya pagado. Trae Retry-After: 30. Consulta GET /ramp/orders/{id} y, si sigue en awaiting_deposit, vuelve a simular: nunca paga dos veces.", live: true },
  { http: 503, code: "settlement_lookup_incomplete", when: "No pudimos revisar en Horizon toda la historia reciente de la cuenta de liquidación; por seguridad no enviamos nada. Trae Retry-After: 60.", live: true },
  { http: 503, code: "horizon_unavailable · friendbot_unavailable · hot_account_empty", when: "Horizon de testnet o Friendbot no respondieron, o la cuenta de liquidación de testnet no existe y Friendbot no la creó.", live: true },
  { http: 503, code: "treasury_low", when: "La cuenta caliente de testnet (la que paga la rampa, los pagos y los saldos reclamables) quedaría debajo de su piso de 300 XLM y Friendbot no la recargó. No se envía nada. Trae Retry-After: 300. Su saldo se ve en GET /status (componente treasury).", live: true },
  { http: 400, code: "conflicting_amount", when: "GET /quote con «amount» y «amountMxn» (alias) con valores distintos. Usa solo uno.", live: true },
  { http: 404, code: "not_found", when: "La ruta no existe bajo /api/v1 (respuesta JSON, no la página 404 del sitio).", live: true },
  { http: 501, code: "not_implemented", when: "Endpoint planeado (x-status: beta en /openapi.json) que todavía no está implementado: /customers, /wallets, /ramps/orders, /payouts, /payment-links, /webhooks y /ledger/entries.", live: true },
  { http: 503, code: "fx_unavailable · dex_unavailable", when: "El tipo de cambio u Horizon no respondieron en 6 s o respondieron con error.", live: true },
  { http: 503, code: "not_configured · mainnet_account_rejected", when: "Falta configuración en el servidor: el secreto de las llaves (MONGLI_KEY_SECRET: llaves, webhooks y órdenes de prueba) o la cuenta de testnet (MONGLI_TESTNET_SECRET: liquidación). mainnet_account_rejected: la llave de testnet configurada existe en mainnet y por seguridad no se usa.", live: true },
  { http: 400, code: "missing_idempotency_key · invalid_idempotency_key", when: "POST /payments y POST /claims exigen el encabezado Idempotency-Key: de 1 a 255 caracteres ASCII visibles (un UUID funciona).", live: true },
  { http: 400, code: "mainnet_not_supported · invalid_network · memo_not_supported · use_claims_endpoint · invalid_mode", when: "Pediste mainnet u otra red (solo hay testnet), mandaste un «memo» propio (el memo guarda la marca de idempotencia) o un mode distinto de \"direct\" en /payments (para saldos reclamables usa /claims).", live: true },
  { http: 400, code: "destination_not_found", when: "POST /payments a una cuenta que no existe en testnet con menos de 1 XLM (o en USDC). Mándale 1 XLM o más para crearla, o usa /claims.", live: true },
  { http: 400, code: "invalid_webhook_url · invalid_url · url_* · dns_failed · dns_timeout", when: "«webhookUrl» no es texto https de hasta 320 caracteres, o no pasa la revisión anti-SSRF (mismas reglas que POST /webhooks/test). Se revisa antes de mover dinero.", live: true },
  { http: 400, code: "no_trustline · trustline_full", when: "Un pago en USDC a una cuenta sin trustline al USDC de prueba de Circle, o sin espacio en ella. POST /claims no la necesita para crear el saldo.", live: true },
  { http: 404, code: "payment_not_found · claim_not_found", when: "El id no tiene la forma pay_/clm_ + 64 hex, la transacción no salió de nuestra cuenta o es de otra app.", live: true },
  { http: 409, code: "idempotency_in_progress", when: "Otra petición con la misma Idempotency-Key sigue en curso en el servidor. Trae Retry-After: 2; reintenta con la misma llave.", live: true },
  { http: 409, code: "no_liquidity", when: "El DEX de testnet no alcanza para comprar ese USDC de prueba con hasta 25 XLM.", live: true },
  { http: 422, code: "idempotency_mismatch", when: "Reusaste una Idempotency-Key con otro destino, activo, monto o días. En pagos se compara contra la transacción que ya está en testnet.", live: true },
  { http: 429, code: "payment_limited", when: "Más de 20 pagos o saldos reclamables por hora por app, 40 por IP o 60 en total. Trae Retry-After.", live: true },
  { http: 429, code: "attempts_limited", when: "Más de 60 intentos de pago por hora por app o 120 por IP, contando los rechazados por destino o trustline. Trae Retry-After.", live: true },
  { http: 502, code: "payment_failed", when: "La testnet rechazó el pago o la transacción ya no puede entrar. Reintenta con la misma Idempotency-Key: no se paga dos veces.", live: true },
  { http: 503, code: "payment_pending · idempotency_lookup_incomplete · movements_busy · claim_lookup_incomplete", when: "El pago pudo salir y Horizon aún no lo muestra (Retry-After: 30), la cuenta marcador de la llave ya existe pero Horizon todavía no muestra su transacción (Retry-After: 5, no se envió nada), hay demasiados pagos en curso (Retry-After: 5) o un saldo reclamado todavía no muestra quién lo reclamó. Reintenta con la misma Idempotency-Key.", live: true },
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
