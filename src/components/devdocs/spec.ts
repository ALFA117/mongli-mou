/* Referencia de la API de Mongli.mou: una sola fuente para la página /desarrolladores y /openapi.json.
   «live» = endpoint real, responde hoy en /api/v1/… (los ejemplos salen de respuestas reales).
   «beta» = endpoint planeado en el plan maestro (docs/PLAN.md §5); todavía no responde.
   Idiomas: ENDPOINTS, GROUPS y ERROR_CODES están en español; el inglés vive al final del archivo en mapas paralelos
   (mismos ids, mismo orden de notas) y se elige con endpoints(lang), groups(lang) y errorCodes(lang). Lo que devuelve
   la API (respuestas de ejemplo y mensajes de error) no se traduce aquí: es el texto real del servidor, en español (con
   Accept-Language: en la API manda los mensajes de error en inglés, de src/lib/server/mensajes-en.ts). */

import { SITE } from "@/lib/site";
import type { Lang } from "@/lib/i18n";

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
  /** Con auth "optional": hace falta para lo que muestra el ejemplo (USDC), así que el curl y el fetch la llevan. */
  exampleNeedsKey?: boolean;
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
      "Modo prueba, ya en vivo: crea un par sk_test / pk_test, consulta tu app y manda a tu servidor un webhook de ejemplo firmado con Standard Webhooks. Los de tus órdenes de la rampa llegan a su webhookUrl, y aquí ves cada intento.",
  },
  {
    id: "rampa-testnet",
    title: "Rampa de prueba con liquidación en testnet",
    status: "live",
    description:
      "Órdenes de depósito MXN → USDC/XLM con Idempotency-Key obligatoria y un token firmado por orden. El SPEI es simulado; la entrega es una transacción REAL en la testnet de Stellar con hash verificable. El USDC lo cotiza, lo procesa y lo entrega el sandbox de Etherfuse a wallets registradas. Las órdenes en XLM o con provider \"self_test\" las paga nuestra cuenta pública de testnet. Repetir un paso nunca paga dos veces.",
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
  order_key_mismatch: {
    http: 422,
    code: "idempotency_mismatch",
    message:
      "Ya se usó esta Idempotency-Key con otro cuerpo (monto, activo, destino, proveedor o webhook distintos). Para una orden nueva usa una llave nueva, por ejemplo un UUID.",
  },
  database_unavailable: {
    http: 503,
    code: "database_unavailable",
    message: "No pudimos guardar ni leer la orden en este momento. Reintenta en unos segundos con la misma Idempotency-Key.",
    retryAfter: 5,
  },
  settlement_limited: {
    http: 429,
    code: "settlement_limited",
    message: "Ya hiciste 6 liquidaciones de prueba en la última hora desde esta conexión. Intenta en 41 min.",
    retryAfter: "variable",
  },
  // Consultas de estado que llegan a Horizon (http.ts, takeStatusLookup): 30 por minuto por IP (150 en desarrollo).
  lookups_limited: {
    http: 429,
    code: "lookups_limited",
    message: "Demasiadas consultas de estado desde esta conexión (máximo 30 por minuto que lleguen a Horizon). Intenta en 21 s.",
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
  // Orden vencida con un envío ambiguo en esta instancia: hasta que Horizon pase de `exp` no se responde 410.
  settlement_pending_previous: {
    http: 503,
    code: "settlement_pending",
    message: "El envío anterior de esta orden todavía no se confirma en Horizon de testnet. Consulta el estado en un minuto: no se pagará dos veces.",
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
  global_limit_unavailable: {
    http: 503,
    code: "global_limit_unavailable",
    message:
      "No pudimos confirmar en Horizon de testnet cuántos envíos hubo en la última hora (Horizon no respondió), así que no enviamos nada. Intenta en un minuto.",
    retryAfter: 30,
  },
  horizon_unavailable: {
    http: 503,
    code: "horizon_unavailable",
    message: "Horizon de testnet no respondió. Intenta de nuevo en unos segundos.",
    retryAfter: 30,
  },
  // Horizon respondió 503 o TRY_AGAIN_LATER tres veces seguidas al enviar (2 reintentos con 2 s): no salió nada.
  horizon_busy: {
    http: 503,
    code: "horizon_unavailable",
    message: "Horizon de testnet está ocupado y no aceptó el envío. Intenta en unos segundos: no se pagará dos veces.",
    retryAfter: 10,
  },
  hot_account_empty: {
    http: 503,
    code: "hot_account_empty",
    message: "La cuenta de testnet de Mongli.mou no existe todavía y Friendbot no respondió. Intenta en un minuto.",
    retryAfter: 60,
  },
  treasury_low: {
    http: 503,
    code: "treasury_low",
    message:
      "La cuenta de testnet de Mongli.mou está debajo de su piso de 300 XLM de prueba y Friendbot no la recargó. No enviamos nada; intenta en unos minutos.",
    retryAfter: 300,
  },
  fx_unavailable: { http: 503, code: "fx_unavailable", message: "No pudimos obtener el tipo de cambio: Sin respuesta en 6 s.", retryAfter: 30 },
  dex_unavailable: {
    http: 503,
    code: "dex_unavailable",
    message: "No pudimos consultar el precio XLM/USDC en Horizon: Sin respuesta en 6 s.",
    retryAfter: 10,
  },
  // Tope de consultas a Horizon mainnet de esta instancia (30 por minuto) sin un precio reciente guardado.
  dex_budget: {
    http: 503,
    code: "dex_unavailable",
    message: "Llegamos al tope de consultas a Horizon mainnet de este servidor y no hay un precio XLM/USDC reciente. Intenta en 4 s.",
    retryAfter: "variable",
  },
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
  // Cuenta caliente (settlement.ts): friendbot_unavailable solo en desarrollo, al generarla; mainnet_account_rejected si
  // la llave configurada existe en mainnet.
  friendbot_unavailable: {
    http: 503,
    code: "friendbot_unavailable",
    message: "No pudimos fondear la cuenta de testnet con Friendbot. Intenta de nuevo en un minuto.",
    retryAfter: 60,
  },
  mainnet_account_rejected: {
    http: 503,
    code: "mainnet_account_rejected",
    message: "La cuenta configurada existe en mainnet. Por seguridad la liquidación de prueba solo usa llaves exclusivas de testnet.",
  },
} satisfies Record<string, ErrorSpec>;

/**
 * Errores de las órdenes que procesa el sandbox de Etherfuse (src/app/api/v1/ramp/_etherfuse.ts, src/lib/server/etherfuse.ts,
 * orders.ts y quote.ts), con el texto que devuelve el servidor.
 */
export const ETHERFUSE_ERRORS = {
  invalid_provider: {
    http: 400,
    code: "invalid_provider",
    message: "«provider» debe ser \"self_test\" (paga nuestra cuenta de testnet) o \"etherfuse_sandbox\" (entrega Etherfuse).",
  },
  provider_asset_not_supported: { http: 400, code: "provider_asset_not_supported", message: "Con provider \"etherfuse_sandbox\" el activo debe ser USDC." },
  provider_webhook_not_supported: {
    http: 400,
    code: "provider_webhook_not_supported",
    message: "Este servidor no tiene base de datos: con provider \"etherfuse_sandbox\" no puede guardar los avisos para «webhookUrl». Consulta el estado con GET /api/v1/ramp/orders/{id}.",
  },
  amount_too_high: {
    http: 400,
    code: "amount_too_high",
    message: "El sandbox de Etherfuse acepta hasta 500 MXN por orden. Para un monto mayor usa provider \"self_test\".",
  },
  amount_out_of_range: { http: 400, code: "amount_out_of_range", message: "Etherfuse no acepta ese monto para esta ruta. Prueba con otro." },
  destination_not_registered: {
    http: 400,
    code: "destination_not_registered",
    message:
      "Esa wallet no está registrada en nuestra cuenta del sandbox de Etherfuse, así que no puede entregarle. Crea una de prueba en /rampas o regístrala con POST /api/v1/ramp/wallets. Con provider \"self_test\" paga nuestra cuenta, sin registro.",
  },
  destination_not_found: {
    http: 400,
    code: "destination_not_found",
    message: "Esa cuenta no existe en la testnet de Stellar. Fondéala con Friendbot y agrégale la trustline de USDC.",
  },
  no_trustline: {
    http: 400,
    code: "no_trustline",
    message:
      "La cuenta destino no tiene trustline al USDC de prueba de Circle (emisor GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5). Agrégala en tu wallet y vuelve a intentar.",
  },
  trustline_full: {
    http: 400,
    code: "trustline_full",
    message: "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).",
  },
  amount_in_use: {
    http: 409,
    code: "amount_in_use",
    message: "Ya hay otra orden esperando un depósito por ese mismo monto. Usa un monto distinto (por ejemplo, un peso más) o espera a que venza.",
  },
  destination_not_ready: {
    http: 503,
    code: "destination_not_ready",
    message: "Esa wallet está registrada en el sandbox de Etherfuse, pero todavía no puede recibir (en revisión o en mantenimiento).",
  },
  order_expired: {
    http: 410,
    code: "order_expired",
    message: "La orden venció (25 minutos) o se canceló sin depósito simulado. Crea una nueva.",
  },
  deposit_limited: {
    http: 429,
    code: "settlement_limited",
    message: "Ya hiciste 20 depósitos de prueba en la última hora desde esta conexión. Intenta en 41 min.",
    retryAfter: "variable",
  },
  provider_cancel_not_supported: {
    http: 400,
    code: "provider_cancel_not_supported",
    message: "Solo se cancelan las órdenes con provider \"etherfuse_sandbox\". Las demás vencen solas a los 25 minutos.",
  },
  order_not_cancelable: {
    http: 409,
    code: "order_not_cancelable",
    message: "Esta orden ya no se puede cancelar: su depósito ya llegó o la orden ya terminó.",
  },
  cross_site_forbidden_cancel: {
    http: 403,
    code: "cross_site_forbidden",
    message: "Cancela la orden desde Mongli.mou o con curl desde tu servidor, no desde otra página web.",
  },
  missing_address: { http: 400, code: "missing_address", message: "Falta el campo «address» (cuenta G… de la testnet de Stellar)." },
  invalid_address: {
    http: 400,
    code: "invalid_address",
    message: "La dirección no es una cuenta de Stellar válida: empieza con G y tiene 56 caracteres.",
  },
  invalid_wallet_signature: {
    http: 400,
    code: "invalid_wallet_signature",
    message: "«signature» debe ser la firma SEP-53 en base64 del texto «Mongli.mou: registrar wallet de prueba G…», hecha con la llave de esa wallet.",
  },
  mainnet_wallet_rejected: {
    http: 400,
    code: "mainnet_wallet_rejected",
    message: "Esa dirección también existe en la red principal de Stellar. Usa una wallet creada solo para pruebas.",
  },
  cross_site_forbidden_wallets: {
    http: 403,
    code: "cross_site_forbidden",
    message: "Registra wallets desde Mongli.mou o con curl desde tu servidor, no desde otra página web.",
  },
  wallet_unavailable: {
    http: 409,
    code: "wallet_unavailable",
    message: "Etherfuse no deja registrar esa wallet: otra organización ya la tiene o está desactivada. Usa una wallet de prueba nueva.",
  },
  wallet_registration_limited: {
    http: 429,
    code: "wallet_registration_limited",
    message: "Ya hiciste 12 registros de wallets en la última hora desde esta conexión. Intenta en 41 min.",
    retryAfter: "variable",
  },
  horizon_unavailable_wallets: {
    http: 503,
    code: "horizon_unavailable",
    message: "No pudimos comprobar que la wallet sea solo de prueba. Intenta de nuevo en unos segundos.",
    retryAfter: 10,
  },
  wallet_limit_reached: {
    http: 503,
    code: "wallet_limit_reached",
    message: "Ya no caben más wallets de prueba en nuestra cuenta del sandbox de Etherfuse. Escríbenos para liberar espacio.",
  },
  provider_rejected: { http: 502, code: "provider_rejected", message: "El sandbox de Etherfuse rechazó la operación (invalid-request)." },
  provider_unexpected_response: {
    http: 502,
    code: "provider_unexpected_response",
    message: "El sandbox de Etherfuse respondió algo que no esperábamos (estado de la orden).",
  },
  provider_unavailable: {
    http: 503,
    code: "provider_unavailable",
    message: "El sandbox de Etherfuse no respondió bien. Intenta de nuevo en unos segundos.",
    retryAfter: "variable",
  },
  provider_asset_unavailable: {
    http: 503,
    code: "provider_asset_unavailable",
    message: "El sandbox de Etherfuse ya no ofrece el USDC de prueba de Circle, así que no podemos cotizar ni crear esta orden. No usamos otro USDC en su lugar.",
    retryAfter: 300,
  },
  not_configured: {
    http: 503,
    code: "not_configured",
    message: "El sandbox de Etherfuse no está configurado en este servidor (falta ETHERFUSE_API_KEY).",
  },
  missing_api_key: {
    http: 401,
    code: "missing_api_key",
    message:
      "Lo que procesa el sandbox de Etherfuse pide tu llave de prueba: envía el encabezado Authorization: Bearer sk_test_…. Crea una gratis con POST /api/v1/keys o en /consola. Una orden con provider \"self_test\" no la necesita.",
  },
  pending_orders_limit: {
    http: 429,
    code: "pending_orders_limit",
    message: "Con tu llave o desde tu conexión ya hay 3 órdenes esperando su depósito. Simula el depósito de una, cancélala o espera 12 min a que venza la más antigua.",
    retryAfter: "variable",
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
    message: "Falta el encabezado Idempotency-Key. Manda un valor único por operación (por ejemplo un UUID): si reintentas con el mismo, no se repite.",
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
      "Por ahora no aceptamos «memo»: el memo de la transacción guarda la marca de idempotencia. Llega en la siguiente fase.",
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
  // Mismos códigos que los 400 de la revisión previa, pero cuando la red rechaza el envío (submitPlanned en payments.ts).
  no_trustline_rejected: {
    http: 409,
    code: "no_trustline",
    message: "La red rechazó el USDC de prueba: la cuenta destino no tiene trustline autorizada al USDC de Circle.",
  },
  trustline_full_rejected: {
    http: 409,
    code: "trustline_full",
    message: "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).",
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
  lookups_limited: RAMP_ERRORS.lookups_limited,
  horizon_busy: {
    http: 503,
    code: "horizon_unavailable",
    message:
      "Horizon de testnet está ocupado y no aceptó el envío. Reintenta con la misma Idempotency-Key en unos segundos: no se pagará dos veces.",
    retryAfter: 10,
  },
  global_limit_unavailable: RAMP_ERRORS.global_limit_unavailable,
  horizon_unavailable: RAMP_ERRORS.horizon_unavailable,
  hot_account_empty: RAMP_ERRORS.hot_account_empty,
  treasury_low: RAMP_ERRORS.treasury_low,
  not_configured_keys: RAMP_ERRORS.not_configured_keys,
  not_configured_testnet: RAMP_ERRORS.not_configured_testnet,
  friendbot_unavailable: RAMP_ERRORS.friendbot_unavailable,
  mainnet_account_rejected: RAMP_ERRORS.mainnet_account_rejected,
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
  E.lookups_limited,
  E.payment_failed,
  E.payment_pending,
  E.horizon_lagging,
  E.idempotency_lookup_incomplete,
  E.movements_busy,
  E.global_limit_unavailable,
  E.horizon_unavailable,
  E.horizon_busy,
  E.hot_account_empty,
  E.treasury_low,
  E.not_configured_keys,
  E.not_configured_testnet,
  E.friendbot_unavailable,
  E.mainnet_account_rejected,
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
  claimPageEs: `/es/reclamar/clm_${CLAIM_HASH}`,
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
      emailAscii: "ana@outlok.com",
      checks: { syntax: true, mx: false, disposable: false, role: false },
      mx: [],
      suggestion: "ana@outlook.com",
    },
    tryFields: [
      { name: "email", label: "Correo", kind: "text", target: "body", defaultValue: "hola@gmail.com", inputMode: "email", placeholder: "nombre@dominio.com" },
    ],
    notes: [
      "ok es true solo si la sintaxis es válida, el dominio tiene MX y no es desechable. role (hola@, ventas@, soporte@…) es informativo y no cambia ok.",
      "emailAscii es el mismo correo con el dominio en punycode, la forma que entienden DNS y SMTP: ana@ñandú.mx da ana@xn--and-6ma2c.mx. Si el correo ya es ASCII, es igual a email; si la sintaxis no es válida, viene en null. Un dominio en punycode que no decodifica (a@xn--a.com) da syntax:false.",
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
      "exists es null cuando no se pudo saber: la red no respondió en 6 s, es un contrato C en mainnet (no hay RPC público de mainnet) o este servidor llegó a su tope de consultas a Horizon mainnet (30 por minuto por instancia, y 10 de ellas para /verify/stellar).",
      "La respuesta se guarda por red y dirección en la memoria de cada instancia: 60 s si existe y 10 s si no existe (así una cuenta recién fondeada aparece pronto). Un exists:null no se guarda.",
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
      "Depósito: convierte pesos a USDC o XLM. Retiro: convierte USDC o XLM a pesos. Usa el tipo de cambio USD/MXN del momento y, para XLM, el libro de órdenes de Stellar (SDEX) en mainnet. Desglosa la comisión de Mongli (50 bps) y la de cambio (20 bps), calculadas sobre el valor en pesos. Es una cotización informativa: no crea una orden, y el SPEI del retiro está simulado.",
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
        name: "provider",
        in: "query",
        type: '"self_test" | "etherfuse_sandbox"',
        required: false,
        default: "self_test",
        description:
          "Con «etherfuse_sandbox» (solo depósito a USDC, de 50 a 500 MXN) el precio y la comisión son los del sandbox de Etherfuse: los de una orden en USDC de POST /ramp/orders.",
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
        title: "Etherfuse · GET /quote?amount=200&provider=etherfuse_sandbox",
        status: 200,
        body: {
          "ok": true,
          "direction": "onramp",
          "provider": "etherfuse_sandbox",
          "amountMxn": 200,
          "to": "USDC",
          "fx": {
            "usdMxn": 19.9485,
            "source": "Etherfuse (sandbox)",
            "at": "2026-12-23T00:09:11.601310885Z"
          },
          "fees": {
            "etherfuseBps": 20,
            "totalMxn": 0.4
          },
          "amountOut": 10.0057647,
          "live": true,
          "expiresAt": "2026-12-23T00:11:11.601310885Z"
        },
      },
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
      "Con provider=etherfuse_sandbox la cotización sale del sandbox de Etherfuse: trae provider, fees.etherfuseBps en lugar de mongliBps y fxBps, y no trae dex. Límite: de 50 a 500 MXN.",
      "Límite por operación: de 50 a 20,000 MXN. En retiro, el equivalente en USDC o XLM al precio del momento (limits.minIn y limits.maxIn). Fuera de rango: 400 amount_too_low o amount_too_high.",
      "El retiro responde direction:\"offramp\" con amountOutMxn (lo que recibirías en pesos) y limits con el mínimo y el máximo expresados también en el activo (minIn, maxIn). amountOut repite amountOutMxn para clientes genéricos.",
      "En retiro con USDC, dex.xlmPerUsdc y dex.usdcOut vienen en null: no hace falta el libro de órdenes.",
      "Combinaciones inválidas: from=MXN con to=MXN y from=USDC con to=XLM dan invalid_pair; to=MXN sin from da invalid_asset. El par se revisa antes que el monto.",
      "Parámetros que /quote no usa (por ejemplo direction o asset) no se ignoran en silencio: la respuesta trae warnings[] con un aviso por cada uno.",
      "CORS abierto sin credenciales (Access-Control-Allow-Origin: *, sin cookies): puedes cotizar desde el navegador de cualquier sitio, sin llave. El preflight deja pasar Content-Type, X-Mongli-Client y Authorization (para una pk_test; nunca pongas tu sk_test en un navegador). Expone X-RateLimit-* y Retry-After. Lo mismo aplica a /verify/*.",
      "Si las dos fuentes del tipo de cambio fallan, se usa el último valor bueno de esta instancia (hasta 10 min) y fx trae stale: true y ageSeconds (su antigüedad en segundos). También pasa mientras se renueva un valor de más de 60 s. Sin valor bueno, 503 fx_unavailable con Retry-After: 30.",
      "Depósito a USDC: el monto no depende del DEX, así que esta consulta no pregunta a Horizon mainnet. dex.xlmPerUsdc es el último precio que conoce esta instancia (informativo) o null. POST /ramp/orders sí consulta el DEX, porque ese precio entra a la orden.",
      "Precio del DEX: se consulta por tramos de monto (serie 1-2-5: 10, 20, 50, 100… USDC o XLM) y se escala al monto pedido; cada tramo se guarda 15 s. Si Horizon mainnet falla o este servidor llegó a su tope de 30 consultas por minuto, se usa el último precio del tramo (hasta 10 min, con dex.stale: true y dex.ageSeconds). Si solo se conoce un tramo menor, se descuenta un margen de 2 % por cada factor de 10 (máximo 10 %). Sin ningún precio, 503 dex_unavailable con Retry-After.",
      "Sin llave la respuesta es pública (caché de CDN de 15 s) y no trae X-RateLimit-*: la CDN se los repetiría a otros clientes. Con llave (privada, no-store) sí los trae.",
    ],
  },
  {
    id: "status",
    method: "GET",
    path: "/status",
    title: "Estado del servicio",
    summary:
      "Revisa en el momento cada dependencia y devuelve su latencia. Dependencias: Horizon mainnet y testnet, Stellar RPC testnet, Friendbot y dos fuentes de tipo de cambio. También revisa el saldo de la cuenta caliente de testnet (treasury) y el de la cuenta que patrocina comisiones (sponsor, ok con 1,000 XLM o más). ok es true si todo Stellar responde, la cuenta caliente está arriba de su piso de 300 XLM, el patrocinador todavía puede pagar y al menos una fuente de tipo de cambio responde. Un patrocinador con saldo bajo que aún paga es un aviso: su componente sale con ok false sin cambiar el ok general.",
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
        { id: "sponsor", name: "Patrocinador de comisiones (testnet)", ok: true, latencyMs: 142, detail: "10,009 XLM" },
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
      "Crea un par de llaves para una app nueva: sk_test_ (secreta, solo en tu servidor) y pk_test_ (publicable). No pide cuenta ni correo. Las llaves son firmadas y sin estado: vencen a los 30 días y todavía no se pueden revocar, porque no las anotamos.",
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
      note: "Modo prueba: las llaves vencen en 30 días y todavía no se pueden revocar (no las anotamos). Si se filtra una, deja de usarla y crea otra.",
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
      eventTypes: ["ramp.order.created", "ramp.order.funded", "ramp.order.completed", "ramp.order.failed", "ramp.order.expired", "ramp.order.refunded", "verification.completed", "payment.completed", "claim.created"],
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
        type: '"ramp.order.created" | "ramp.order.funded" | "ramp.order.completed" | "ramp.order.failed" | "ramp.order.expired" | "ramp.order.refunded" | "verification.completed" | "payment.completed" | "claim.created"',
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
          { value: "ramp.order.funded", label: "ramp.order.funded" },
          { value: "ramp.order.completed", label: "ramp.order.completed" },
          { value: "ramp.order.failed", label: "ramp.order.failed" },
          { value: "ramp.order.expired", label: "ramp.order.expired" },
          { value: "ramp.order.refunded", label: "ramp.order.refunded" },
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
  {
    id: "webhooks-deliveries",
    method: "GET",
    path: "/webhooks/deliveries",
    title: "Consultar los webhooks de tus órdenes",
    summary:
      "Los eventos ramp.order.* que mandamos a la webhookUrl de tus órdenes, del más reciente al más viejo (hasta 50), con cada intento: cuándo salió, qué contestó tu receptor y cuándo toca el siguiente.",
    status: "live",
    group: "llaves-y-webhooks",
    auth: "secret",
    params: [
      { name: "Authorization", in: "header", type: "string", required: true, description: "Bearer sk_test_…" },
      { name: "order", in: "query", type: "string", required: false, description: "Id de una orden (onr_test_…), para ver solo los suyos." },
    ],
    responseStatus: 200,
    response: {
      ok: true,
      mode: "test",
      app: "app_e8k2QQ6CZBBCTSUY",
      deliveries: [
        {
          id: "evt_5d0c1f7a92b84e3610fa7c25",
          type: "ramp.order.completed",
          order: "onr_test_6x7prsgdt6aw",
          url: "https://tuapp.mx/webhooks/mongli",
          status: "delivered",
          createdAt: "2026-12-23T00:11:09.412Z",
          deliveredAt: "2026-12-23T00:11:15.030Z",
          nextAttemptAt: null,
          attempts: [
            { attempt: 1, sentAt: "2026-12-23T00:11:09.430Z", status: 500, ok: false, error: "Tu receptor respondió HTTP 500." },
            { attempt: 2, sentAt: "2026-12-23T00:11:14.871Z", status: 204, ok: true },
          ],
        },
      ],
    },
    tryFields: [
      { name: "order", label: "Orden (opcional)", kind: "text", target: "query", defaultValue: "", placeholder: "onr_test_…" },
    ],
    errors: [RAMP_ERRORS.order_not_found],
    notes: [
      "status: pending (falta entregarlo; nextAttemptAt dice cuándo toca), delivered (tu receptor contestó 2xx) o failed (no habrá más intentos).",
      "Son 10 intentos en un poco más de 3 días: el primero al momento y los demás 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 14 h, 20 h y 24 h después del anterior. Cualquier respuesta que no sea 2xx se reintenta, salvo 410, que nos pide dejar de mandar ese evento.",
      "attempts[].error está en español. Una orden de otra app no aparece: la lista llega vacía.",
      "Aquí no salen los eventos de /webhooks/test, /payments ni /claims: esos se intentan 3 veces en unos 15 segundos y no se guardan.",
    ],
  },

  /* ───────────── En vivo: rampa de prueba con liquidación real en testnet ───────────── */
  /* Ejemplos copiados de respuestas reales de localhost (5-dic-2026; los de Etherfuse, 22-dic-2026); el token va abreviado. */
  {
    id: "ramp-wallets-create",
    method: "POST",
    path: "/ramp/wallets",
    title: "Registrar wallet de prueba",
    summary:
      "Registra una wallet de prueba para que el sandbox de Etherfuse le pueda entregar USDC. Se hace una sola vez por wallet. La llave secreta nunca se manda: la wallet firma un texto fijo (SEP-53) que prueba que es tuya. En /rampas se hace con un clic.",
    status: "live",
    group: "rampa-testnet",
    auth: "secret",
    params: [
      {
        name: "address",
        in: "body",
        type: "string",
        required: true,
        description: "Cuenta G… que exista en la testnet, con trustline al USDC de prueba de Circle, y que no exista en la red principal.",
      },
      {
        name: "signature",
        in: "body",
        type: "string",
        required: true,
        description: "Firma SEP-53 en base64 del texto «Mongli.mou: registrar wallet de prueba G…» (con tu dirección completa), hecha con la llave de esa wallet.",
      },
    ],
    body: {
      address: "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      signature: "TU_FIRMA_SEP53_EN_BASE64",
    },
    responseStatus: 201,
    response: {
      "ok": true,
      "mode": "test",
      "provider": "etherfuse_sandbox",
      "network": "testnet",
      "address": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      "registered": true,
      "ready": true,
      "reused": false
    },
    extraResponses: [
      { title: "Sin trustline al USDC de prueba", status: 400, body: errorBody(ETHERFUSE_ERRORS.no_trustline) },
      { title: "La firma no es de esa wallet", status: 400, body: errorBody(ETHERFUSE_ERRORS.invalid_wallet_signature) },
    ],
    errors: [
      RAMP_ERRORS.invalid_json,
      ETHERFUSE_ERRORS.missing_address,
      ETHERFUSE_ERRORS.invalid_address,
      ETHERFUSE_ERRORS.invalid_wallet_signature,
      RAMP_ERRORS.secret_key_detected,
      ETHERFUSE_ERRORS.destination_not_found,
      ETHERFUSE_ERRORS.no_trustline,
      ETHERFUSE_ERRORS.mainnet_wallet_rejected,
      ETHERFUSE_ERRORS.missing_api_key,
      PAYMENT_ERRORS.invalid_api_key,
      PAYMENT_ERRORS.publishable_key,
      ETHERFUSE_ERRORS.cross_site_forbidden_wallets,
      ETHERFUSE_ERRORS.wallet_unavailable,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.unsupported_media_type,
      RAMP_ERRORS.rate_limited,
      ETHERFUSE_ERRORS.wallet_registration_limited,
      ETHERFUSE_ERRORS.provider_rejected,
      ETHERFUSE_ERRORS.provider_unexpected_response,
      ETHERFUSE_ERRORS.provider_unavailable,
      ETHERFUSE_ERRORS.horizon_unavailable_wallets,
      ETHERFUSE_ERRORS.wallet_limit_reached,
      ETHERFUSE_ERRORS.not_configured,
    ],
    notes: [
      "Con la CLI de Stellar: stellar message sign \"Mongli.mou: registrar wallet de prueba $G\" --sign-with-key <identidad>. Con @stellar/stellar-sdk: keypair.signMessage(texto), en base64. El texto va siempre en español, también si usas la API en inglés.",
      "Si la wallet ya estaba registrada responde 200 con reused: true. ready: false quiere decir que Etherfuse todavía la está revisando: espera unos segundos y repite la llamada.",
      "Necesita Authorization: Bearer sk_test_…, que se crea gratis con POST /keys. Nuestra página /rampas la registra sin llave.",
      "Usa una wallet creada solo para pruebas: si la dirección también existe en la red principal, se rechaza.",
      "Límite propio: 12 registros nuevos por hora por IP (429 wallet_registration_limited, con Retry-After).",
    ],
  },
  {
    id: "ramp-orders-create-test",
    method: "POST",
    path: "/ramp/orders",
    title: "Crear orden de prueba",
    summary:
      "Crea una orden de depósito. En USDC, el sandbox de Etherfuse la cotiza, la procesa y entrega el USDC en testnet a una wallet registrada con POST /ramp/wallets. En XLM paga nuestra cuenta de testnet, con una cotización real (tipo de cambio público + SDEX). Devuelve un token firmado (guárdalo) y datos SPEI de prueba: no transfieras dinero. Con la misma Idempotency-Key devuelve la misma orden.",
    status: "live",
    group: "rampa-testnet",
    auth: "optional",
    exampleNeedsKey: true,
    idempotent: true,
    params: [
      { name: "amountMxn", in: "body", type: "number", required: true, description: "Pesos a depositar, con hasta 2 decimales: de 50 a 500 con Etherfuse, de 50 a 20,000 con self_test." },
      { name: "asset", in: "body", type: '"USDC" | "XLM"', required: false, default: "USDC", description: "Activo que quieres recibir." },
      {
        name: "destination",
        in: "body",
        type: "string",
        required: true,
        description:
          "Cuenta G… de la testnet de Stellar (no contratos C… ni M…). Fondéala antes con Friendbot. Con Etherfuse, además con trustline al USDC de prueba de Circle y registrada con POST /ramp/wallets.",
      },
      {
        name: "provider",
        in: "body",
        type: '"etherfuse_sandbox" | "self_test"',
        required: false,
        description:
          "Quién procesa la orden. Si no lo mandas, el USDC va al sandbox de Etherfuse y el XLM lo paga nuestra cuenta de testnet (self_test). Un servidor sin llave de Etherfuse responde 503 not_configured al USDC: no cambia de proveedor por su cuenta.",
      },
      { name: "network", in: "body", type: '"testnet"', required: false, default: "testnet", description: "Solo testnet. «mainnet» responde 400 mainnet_not_supported; cualquier otro valor, invalid_network." },
      {
        name: "webhookUrl",
        in: "body",
        type: "string",
        required: false,
        description:
          "URL https (hasta 320 caracteres ya codificada, revisada contra SSRF) que recibe los eventos ramp.order.* de esta orden, firmados con Standard Webhooks y tu whsec_. Pide Authorization: Bearer sk_test_… (sin llave, 401). Viaja firmada dentro del token.",
      },
    ],
    body: { amountMxn: 200, asset: "USDC", destination: "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR" },
    responseStatus: 201,
    response: {
      "ok": true,
      "mode": "test",
      "provider": "etherfuse_sandbox",
      "id": "onr_test_6x7prsgdt6aw",
      "status": "awaiting_deposit",
      "statusText": "Esperando el SPEI (simulado).",
      "depositAccepted": true,
      "createdAt": "2026-12-23T00:09:15.000Z",
      "expiresAt": "2026-12-23T00:34:15.000Z",
      "amountMxn": 200,
      "feesMxn": 0.4,
      "asset": "USDC",
      "amountOut": 10.0057647,
      "destination": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      "memo": "mongli:onr_test_6x7prsgdt6aw",
      "providerOrderId": "324c9632-ac15-42ee-8ef0-c7aca4b86aaa",
      "providerStatus": "created",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": null,
        "reference": "1000606",
        "bankName": null,
        "beneficiary": null,
        "amountMxn": 200,
        "note": "Datos del sandbox de Etherfuse: no transfieras dinero. El depósito se simula con POST /api/v1/ramp/orders/{id}/simulate-deposit."
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "to": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
        "note": "El USDC de prueba lo entrega el sandbox de Etherfuse en la testnet de Stellar, no nuestra cuenta."
      },
      "token": "ord_eyJ2IjozLCJpIjoib25yX3Rlc3RfNng3cHJz…",
      "quote": {
        "fx": {
          "usdMxn": 19.9485,
          "source": "Etherfuse (sandbox)",
          "at": "2026-12-23T00:09:15.533378690Z"
        },
        "fees": {
          "etherfuseBps": 20,
          "totalMxn": 0.4
        },
        "amountOut": 10.0057647,
        "live": true
      },
      "links": {
        "status": "/api/v1/ramp/orders/onr_test_6x7prsgdt6aw?token=ord_eyJ2IjozLCJpIjoib25yX3Rlc3RfNng3cHJz…",
        "simulateDeposit": "/api/v1/ramp/orders/onr_test_6x7prsgdt6aw/simulate-deposit"
      },
      "warning": "Guarda el token: es la única forma de consultar o liquidar esta orden. Si lo pierdes, repite la misma petición con la misma Idempotency-Key."
    },
    extraResponses: [
      {
        title: "Con provider \"self_test\": paga nuestra cuenta",
        status: 201,
        body: {
          "ok": true,
          "mode": "test",
          "provider": "self_test",
          "id": "onr_test_aqgdrf2b7zqf",
          "status": "awaiting_deposit",
          "statusText": "Esperando el SPEI (simulado).",
          "depositAccepted": true,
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
          "warning": "Guarda el token: es la única forma de consultar o liquidar esta orden. Si lo pierdes, repite la misma petición con la misma Idempotency-Key."
        },
      },
      { title: "Misma Idempotency-Key con otro monto", status: 422, body: errorBody(RAMP_ERRORS.order_key_mismatch) },
      { title: "Wallet sin registrar en Etherfuse", status: 400, body: errorBody(ETHERFUSE_ERRORS.destination_not_registered) },
      { title: "Destino que no existe en testnet", status: 400, body: errorBody(RAMP_ERRORS.destination_not_found_create) },
      { title: "Límite de órdenes por hora (trae Retry-After)", status: 429, body: errorBody(RAMP_ERRORS.order_creation_limited) },
      { title: "Orden de Etherfuse sin llave", status: 401, body: errorBody(ETHERFUSE_ERRORS.missing_api_key) },
      { title: "Ya hay 3 órdenes sin depósito con tu llave (trae Retry-After)", status: 429, body: errorBody(ETHERFUSE_ERRORS.pending_orders_limit) },
    ],
    errors: [
      PAYMENT_ERRORS.missing_idempotency_key,
      PAYMENT_ERRORS.invalid_idempotency_key,
      RAMP_ERRORS.invalid_json,
      RAMP_ERRORS.missing_amount,
      RAMP_ERRORS.invalid_amount,
      RAMP_ERRORS.amount_too_low,
      RAMP_ERRORS.amount_too_high,
      ETHERFUSE_ERRORS.amount_too_high,
      ETHERFUSE_ERRORS.amount_out_of_range,
      RAMP_ERRORS.invalid_asset,
      PAYMENT_ERRORS.mainnet_not_supported,
      PAYMENT_ERRORS.invalid_network,
      RAMP_ERRORS.missing_destination,
      RAMP_ERRORS.invalid_destination,
      RAMP_ERRORS.secret_key_detected,
      RAMP_ERRORS.unsupported_destination,
      RAMP_ERRORS.invalid_destination_hot,
      RAMP_ERRORS.destination_not_found_create,
      ETHERFUSE_ERRORS.invalid_provider,
      ETHERFUSE_ERRORS.provider_asset_not_supported,
      ETHERFUSE_ERRORS.provider_webhook_not_supported,
      ETHERFUSE_ERRORS.destination_not_registered,
      ETHERFUSE_ERRORS.no_trustline,
      ETHERFUSE_ERRORS.trustline_full,
      ETHERFUSE_ERRORS.amount_in_use,
      RAMP_ERRORS.cross_site_forbidden_create,
      PAYMENT_ERRORS.invalid_webhook_url,
      PAYMENT_ERRORS.webhook_url_scheme,
      PAYMENT_ERRORS.webhook_url_blocked_ip,
      ETHERFUSE_ERRORS.missing_api_key,
      PAYMENT_ERRORS.missing_api_key,
      PAYMENT_ERRORS.invalid_api_key,
      PAYMENT_ERRORS.publishable_key,
      PAYMENT_ERRORS.idempotency_in_progress,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.unsupported_media_type,
      RAMP_ERRORS.order_key_mismatch,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.order_creation_limited,
      ETHERFUSE_ERRORS.pending_orders_limit,
      RAMP_ERRORS.lookups_limited,
      RAMP_ERRORS.database_unavailable,
      RAMP_ERRORS.not_configured_keys,
      RAMP_ERRORS.not_configured_testnet,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.fx_unavailable,
      RAMP_ERRORS.dex_unavailable,
      ETHERFUSE_ERRORS.destination_not_ready,
      ETHERFUSE_ERRORS.provider_rejected,
      ETHERFUSE_ERRORS.provider_unexpected_response,
      ETHERFUSE_ERRORS.provider_unavailable,
      ETHERFUSE_ERRORS.provider_asset_unavailable,
      ETHERFUSE_ERRORS.not_configured,
      RAMP_ERRORS.dex_budget,
    ],
    notes: [
      "Idempotency-Key es obligatoria: usa un UUID por orden. Repetir la petición con la misma llave devuelve la misma orden y el mismo token, con su estado de ahora (200 + Idempotent-Replayed: true), sin gastar una orden de tu límite (con self_test sí puede gastar una consulta de estado, 429 lookups_limited); con otro cuerpo, 422 idempotency_mismatch (si la creación falló, puedes corregir el cuerpo y usar la misma llave). Si se cortó la red o recibiste un 503, repite con la misma llave: no se crea otra orden.",
      "Una orden de Etherfuse necesita Authorization: Bearer sk_test_… (gratis con POST /keys); sin ella, 401 missing_api_key. En XLM o con self_test es opcional. Con ella, la orden queda a nombre de tu app y las Idempotency-Key son solo tuyas. Sin ella comparten espacio con las de cualquiera, así que no uses llaves cortas como «pedido-1».",
      "Con Etherfuse puedes tener 3 órdenes sin depósito por app, y entre todas las apps caben 20: una más responde 429 pending_orders_limit, con Retry-After. Una deja de contar al simular su depósito, cuando Etherfuse la cancela (segundos después de pedirlo) o al vencer.",
      "Límite por orden: de 50 a 500 MXN con Etherfuse y de 50 a 20,000 MXN con self_test (amountMxn, hasta 2 decimales). Fuera de rango: 400 amount_too_low o amount_too_high.",
      "Con Etherfuse, fx y fees salen de su cotización, providerOrderId es la misma orden en Etherfuse y providerStatus su estado allá. payment.clabe, bankName y beneficiary pueden venir en null: son datos del sandbox y no hacen falta para simular el depósito. No transfieras.",
      "Si Etherfuse no acepta otra orden en espera por el mismo monto, responde 409 amount_in_use: cambia los centavos o cancela la otra con POST /ramp/orders/{id}/cancel.",
      "Límite propio: 20 órdenes por hora por IP (429 order_creation_limited, con Retry-After en segundos), además del general de 60 por minuto.",
      "El token mide de ~300 a ~400 caracteres (~750 con webhookUrl) y codifica id, monto, activo, destino y cotización; alterarlo invalida la firma (401 invalid_order_token). En el ejemplo va abreviado.",
      "Con self_test, la CLABE y la referencia son de demostración (se derivan del id): banco 999, que no existe, y dígito verificador inválido a propósito, así que POST /verify/clabe la rechaza y ningún banco aceptaría un SPEI. No transfieras.",
      "Con webhookUrl y tu sk_test te avisamos cuando la orden cambia: ramp.order.funded (entró el depósito), ramp.order.completed (con el hash real en settlement), ramp.order.failed (con failureCode), ramp.order.expired y ramp.order.refunded. Cada uno se manda una vez por orden, con la forma del ejemplo de POST /webhooks/test y simulated: false.",
      "Si tu receptor no contesta 2xx en 5 segundos, reintentamos por unos 3 días con el mismo webhook-id. Un reintento puede llegar después de un evento más nuevo: guíate por data.status. Cada intento se consulta en GET /webhooks/deliveries.",
      "depositAccepted dice si POST …/simulate-deposit todavía liquida la orden: true solo en awaiting_deposit y antes de expiresAt. quote.fx y quote.dex pueden traer stale: true y ageSeconds, igual que GET /quote.",
    ],
  },
  {
    id: "ramp-orders-simulate-deposit",
    method: "POST",
    path: "/ramp/orders/{id}/simulate-deposit",
    title: "Simular SPEI y liquidar en testnet",
    summary:
      "Marca el SPEI como simulado y la orden se liquida DE VERDAD en la testnet de Stellar. Con Etherfuse responde sending: su sandbox entrega el USDC unos 2 minutos después y el hash sale en GET /ramp/orders/{id}. Con self_test paga nuestra cuenta en ese momento, con memo «mongli:<id>», y ya responde completed con el hash.",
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
      "provider": "etherfuse_sandbox",
      "id": "onr_test_6x7prsgdt6aw",
      "status": "sending",
      "statusText": "Etherfuse recibió el depósito simulado y está enviando el USDC en testnet. Suele tardar unos 2 minutos.",
      "depositAccepted": false,
      "createdAt": "2026-12-23T00:09:15.000Z",
      "expiresAt": "2026-12-23T00:34:15.000Z",
      "amountMxn": 200,
      "feesMxn": 0.4,
      "asset": "USDC",
      "amountOut": 10.0057647,
      "destination": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      "memo": "mongli:onr_test_6x7prsgdt6aw",
      "providerOrderId": "324c9632-ac15-42ee-8ef0-c7aca4b86aaa",
      "providerStatus": "created",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": null,
        "reference": "1000606",
        "bankName": null,
        "beneficiary": null,
        "amountMxn": 200,
        "note": "Datos del sandbox de Etherfuse: no transfieras dinero. El depósito se simula con POST /api/v1/ramp/orders/{id}/simulate-deposit."
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "to": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
        "note": "El USDC de prueba lo entrega el sandbox de Etherfuse en la testnet de Stellar, no nuestra cuenta."
      },
      "spei": {
        "simulated": true,
        "receivedAt": "2026-12-23T00:09:18.481Z"
      },
      "reused": false
    },
    extraResponses: [
      {
        title: "Con provider \"self_test\": pago inmediato de nuestra cuenta",
        status: 200,
        body: {
          "ok": true,
          "mode": "test",
          "provider": "self_test",
          "id": "onr_test_aqgdrf2b7zqf",
          "status": "completed",
          "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
          "depositAccepted": false,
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
      },
      {
        title: "self_test sin trustline a USDC: XLM de prueba (cuenta recién fondeada con Friendbot)",
        status: 200,
        body: {
          "ok": true,
          "mode": "test",
          "provider": "self_test",
          "id": "onr_test_qsi977sa444r",
          "status": "completed",
          "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
          "depositAccepted": false,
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
      ETHERFUSE_ERRORS.order_expired,
      RAMP_ERRORS.order_expired_read,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.settlement_limited,
      RAMP_ERRORS.lookups_limited,
      ETHERFUSE_ERRORS.deposit_limited,
      RAMP_ERRORS.settlement_failed,
      RAMP_ERRORS.settlement_pending,
      RAMP_ERRORS.settlement_pending_previous,
      RAMP_ERRORS.horizon_lagging,
      RAMP_ERRORS.settlement_lookup_incomplete,
      RAMP_ERRORS.global_limit_unavailable,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.horizon_busy,
      RAMP_ERRORS.hot_account_empty,
      RAMP_ERRORS.treasury_low,
      RAMP_ERRORS.not_configured_testnet,
      ETHERFUSE_ERRORS.provider_rejected,
      ETHERFUSE_ERRORS.provider_unexpected_response,
      ETHERFUSE_ERRORS.provider_unavailable,
      ETHERFUSE_ERRORS.not_configured,
      RAMP_ERRORS.friendbot_unavailable,
      RAMP_ERRORS.mainnet_account_rejected,
    ],
    notes: [
      "Con Etherfuse: consulta GET /ramp/orders/{id} cada 5 segundos hasta que deje de estar en sending. Cada orden acepta un solo depósito simulado: repetir la llamada no crea otro y responde con reused: true. Límite: 20 depósitos de prueba por hora por IP (429 settlement_limited, con Retry-After).",
      "Con self_test, cada orden se paga una sola vez: la transacción de cada liquidación crea también una «cuenta marcador» de 1 XLM de prueba que solo nuestro servidor puede calcular a partir del id de la orden. Antes de pagar basta con buscar esa cuenta en Horizon (sin recorrer la historia); si existe devolvemos ese hash con reused: true y sin gastar límite, y si dos envíos compiten la red rechaza el segundo. Dos clics simultáneos comparten el mismo envío.",
      "Con self_test, topes por orden: 25 USDC o 50 XLM de prueba. Límites: 6 liquidaciones por hora por IP (30 en un servidor local) y 80 por hora en total, contadas en Horizon para todas las instancias (429 settlement_limited, con Retry-After; si Horizon no deja contarlas, 503 global_limit_unavailable sin enviar nada).",
      "Si la cuenta caliente de testnet quedaría debajo de su piso de 300 XLM y Friendbot no la recarga, responde 503 treasury_low (Retry-After: 300) sin enviar nada.",
      "Si la orden se creó con webhookUrl, aquí empiezan a salir sus eventos. Con self_test, ramp.order.funded y ramp.order.completed salen juntos y esta respuesta trae webhook: { id, type, url, scheduled } del segundo; una orden ya liquidada (reused: true) no lo reenvía. Con Etherfuse sale ramp.order.funded, y ramp.order.completed cuando entrega el USDC.",
      "503 settlement_pending o horizon_lagging (Retry-After: 30) no son fallas del pago: el envío pudo salir y Horizon todavía no lo muestra, o Horizon va atrasado y no podemos descartar que ya se haya pagado. Espera lo que diga Retry-After y consulta GET /ramp/orders/{id}; si sigue en awaiting_deposit con depositAccepted: true, vuelve a llamar este endpoint: nunca paga dos veces. Con depositAccepted: false la orden ya venció: sigue consultando hasta ver completed o expired.",
      "503 settlement_lookup_incomplete (Retry-After: 60): la cuenta marcador de la orden existe pero Horizon todavía no muestra su pago, o (órdenes anteriores a dic-2026) no pudimos revisar toda la historia reciente de la cuenta. Por seguridad no enviamos nada.",
      "Con self_test: en XLM, amount llega con 7 decimales; en USDC, la respuesta de este POST lo redondea a 2 y GET /ramp/orders/{id} lo devuelve con 7 (como lo guarda Horizon).",
      "Orden vencida (después de expiresAt): 410 order_expired. Si este servidor hizo un envío de esa orden que quedó sin confirmar, responde 503 settlement_pending (Retry-After: 30) hasta que Horizon ingiera un ledger cerrado después de expiresAt; entonces da el pago o el 410.",
      "Los intentos que no envían nada por una falla nuestra o pasajera (tope global, no se pudo contar, la orden venció en la cola, tesorería baja, Horizon caído o atrasado) no gastan tu límite por IP. La búsqueda «¿ya está liquidada?» gasta una consulta de estado de tu IP (30 por minuto que lleguen a Horizon, 429 lookups_limited); lo que sale de la caché no gasta nada.",
      "Si Horizon responde 503 o TRY_AGAIN_LATER tres veces seguidas al enviar, 503 horizon_unavailable con Retry-After: 10: casi seguro no entró, y reintentar nunca paga dos veces. Si la red rechaza la comisión por saturación (tx_insufficient_fee sin otro envío nuestro en curso), se reintenta una vez a los ~2 s; si sigue, 502 settlement_failed: no salió nada y puedes reintentar.",
    ],
  },
  {
    id: "ramp-orders-get",
    method: "GET",
    path: "/ramp/orders/{id}",
    title: "Consultar orden de prueba",
    summary:
      "Estado al momento, con los nombres de ramp_orders.status: awaiting_deposit, sending, completed (con hash, ledger y enlace al explorador), expired y, solo con Etherfuse, failed o refunded. Las órdenes de Etherfuse se leen de su sandbox y su entrega se revisa en Horizon; las de self_test se leen de Horizon de testnet. El token sirve para consultar durante 30 días.",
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
      "provider": "etherfuse_sandbox",
      "id": "onr_test_6x7prsgdt6aw",
      "status": "completed",
      "statusText": "Etherfuse completó la orden.",
      "depositAccepted": false,
      "createdAt": "2026-12-23T00:09:15.000Z",
      "expiresAt": "2026-12-23T00:34:15.000Z",
      "amountMxn": 200,
      "feesMxn": 0.4,
      "asset": "USDC",
      "amountOut": 10.0057647,
      "destination": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      "memo": "mongli:onr_test_6x7prsgdt6aw",
      "providerOrderId": "324c9632-ac15-42ee-8ef0-c7aca4b86aaa",
      "providerStatus": "completed",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": null,
        "reference": "1000606",
        "bankName": null,
        "beneficiary": null,
        "amountMxn": 200,
        "note": "Datos del sandbox de Etherfuse: no transfieras dinero. El depósito se simula con POST /api/v1/ramp/orders/{id}/simulate-deposit."
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "to": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
        "amount": "10.0057647",
        "hash": "9c5c7851469cbc3193ddda9c30d72e1db927da7b848ce11cf92396b4ee286bc1",
        "ledger": 6392201,
        "createdAt": "2026-12-23T00:11:02Z",
        "from": "GDNVJC7MWLPB7GAA3QOK5UX2ILSY42ZTIHKZWNSANZDAETLNQUNZ5E42",
        "signedByEtherfuse": true,
        "explorerUrl": "https://stellar.expert/explorer/testnet/tx/9c5c7851469cbc3193ddda9c30d72e1db927da7b848ce11cf92396b4ee286bc1",
        "note": "Entrega real en testnet del sandbox de Etherfuse: su cuenta de fondeo firmó la transacción. Sin valor real."
      }
    },
    extraResponses: [
      {
        title: "Con provider \"self_test\"",
        status: 200,
        body: {
          "ok": true,
          "mode": "test",
          "provider": "self_test",
          "id": "onr_test_aqgdrf2b7zqf",
          "status": "completed",
          "statusText": "Pago confirmado en un ledger de la testnet de Stellar.",
          "depositAccepted": false,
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
      },
      { title: "Token de otra orden", status: 401, body: errorBody(RAMP_ERRORS.invalid_order_token_other) },
    ],
    errors: [
      RAMP_ERRORS.missing_order_token,
      RAMP_ERRORS.invalid_order_token,
      RAMP_ERRORS.invalid_order_token_other,
      RAMP_ERRORS.order_not_found,
      RAMP_ERRORS.order_expired_read,
      RAMP_ERRORS.rate_limited,
      RAMP_ERRORS.lookups_limited,
      RAMP_ERRORS.settlement_lookup_incomplete,
      RAMP_ERRORS.horizon_unavailable,
      RAMP_ERRORS.not_configured_testnet,
      ETHERFUSE_ERRORS.provider_rejected,
      ETHERFUSE_ERRORS.provider_unexpected_response,
      ETHERFUSE_ERRORS.provider_unavailable,
      ETHERFUSE_ERRORS.not_configured,
    ],
    notes: [
      "Con Etherfuse, settlement.signedByEtherfuse: true quiere decir que revisamos la transacción en Horizon y la firmó la cuenta de fondeo de Etherfuse. null (igual que ledger, createdAt y from) quiere decir que Horizon todavía no la muestra.",
      "Una orden de Etherfuse cancelada sale como expired. failed trae failureCode con el motivo que dio Etherfuse; refunded quiere decir que Etherfuse devolvió el depósito.",
      "Para esperar una liquidación pendiente, consulta con espera creciente (por ejemplo 2, 4, 8… s, nunca menos que el Retry-After que recibiste) hasta ver completed. Con self_test, sending solo aparece mientras el envío sigue en curso en el mismo servidor.",
      "Con self_test, expired es definitivo: solo aparece cuando pasó expiresAt y Horizon ya ingirió un ledger cerrado después de expiresAt (ninguna transacción de la orden puede entrar después). Entre expiresAt y esa confirmación la orden sigue en awaiting_deposit con depositAccepted: false y un statusText que lo explica: consulta de nuevo en unos segundos.",
      "Con self_test, cada consulta que llega a Horizon gasta una consulta de estado de tu IP: 30 por minuto (429 lookups_limited con Retry-After). Una liquidación encontrada se guarda 10 min por instancia y un «todavía no» 5 s; lo que sale de esa caché no gasta cupo.",
    ],
  },
  {
    id: "ramp-orders-cancel",
    method: "POST",
    path: "/ramp/orders/{id}/cancel",
    title: "Cancelar orden de prueba",
    summary:
      "Cancela una orden de Etherfuse que todavía no tiene depósito, por ejemplo para liberar su monto. Etherfuse la marca unos segundos después; desde entonces GET /ramp/orders/{id} la muestra como expired.",
    status: "live",
    group: "rampa-testnet",
    params: [
      { name: "id", in: "path", type: "string", required: true, description: "Id de la orden (onr_test_ + 12 caracteres)." },
      { name: "token", in: "body", type: "string", required: true, description: "Token ord_… de la orden. Sin cuerpo JSON, mándalo en el encabezado X-Order-Token o en ?token=…" },
      { name: "X-Order-Token", in: "header", type: "string", required: false, description: "Alternativa al campo token cuando no mandas cuerpo JSON." },
    ],
    bodyOptional: true,
    body: { token: "ord_eyJ2IjozLCJpIjoib25yX3Rlc3Rfa3VtOWJ3…" },
    responseStatus: 200,
    response: {
      "ok": true,
      "mode": "test",
      "provider": "etherfuse_sandbox",
      "id": "onr_test_kum9bw2cu7h7",
      "status": "awaiting_deposit",
      "statusText": "Esperando el SPEI (simulado).",
      "depositAccepted": true,
      "createdAt": "2026-12-23T00:09:11.000Z",
      "expiresAt": "2026-12-23T00:34:11.000Z",
      "amountMxn": 150.25,
      "feesMxn": 0.3,
      "asset": "USDC",
      "amountOut": 7.5168307,
      "destination": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
      "memo": "mongli:onr_test_kum9bw2cu7h7",
      "providerOrderId": "cb97a152-e185-4016-9abe-6bde3f72e283",
      "providerStatus": "created",
      "payment": {
        "simulated": true,
        "rail": "spei",
        "clabe": null,
        "reference": "1000605",
        "bankName": null,
        "beneficiary": null,
        "amountMxn": 150.25,
        "note": "Datos del sandbox de Etherfuse: no transfieras dinero. El depósito se simula con POST /api/v1/ramp/orders/{id}/simulate-deposit."
      },
      "settlement": {
        "network": "testnet",
        "real": true,
        "asset": "USDC",
        "usdcIssuer": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        "to": "GCXOBGA5SQP2ZA6UGNK4R5Y2532ADZCKZPJNZFBV5VY4RYGARU4ESNFR",
        "note": "El USDC de prueba lo entrega el sandbox de Etherfuse en la testnet de Stellar, no nuestra cuenta."
      },
      "cancelRequested": true
    },
    extraResponses: [{ title: "El depósito ya llegó o la orden ya terminó", status: 409, body: errorBody(ETHERFUSE_ERRORS.order_not_cancelable) }],
    errors: [
      RAMP_ERRORS.invalid_json,
      RAMP_ERRORS.missing_token,
      ETHERFUSE_ERRORS.provider_cancel_not_supported,
      RAMP_ERRORS.missing_order_token,
      RAMP_ERRORS.invalid_order_token,
      RAMP_ERRORS.invalid_order_token_other,
      ETHERFUSE_ERRORS.cross_site_forbidden_cancel,
      RAMP_ERRORS.order_not_found,
      ETHERFUSE_ERRORS.order_not_cancelable,
      RAMP_ERRORS.order_expired_read,
      RAMP_ERRORS.payload_too_large,
      RAMP_ERRORS.rate_limited,
      ETHERFUSE_ERRORS.provider_rejected,
      ETHERFUSE_ERRORS.provider_unexpected_response,
      ETHERFUSE_ERRORS.provider_unavailable,
      ETHERFUSE_ERRORS.not_configured,
    ],
    notes: [
      "cancelRequested: true quiere decir que Etherfuse recibió la cancelación; false, que la orden ya estaba cancelada.",
      "Las órdenes con provider self_test no se cancelan: no apartan nada y vencen solas a los 25 minutos.",
    ],
  },
  {
    id: "ramp-evidence",
    method: "GET",
    path: "/ramp/evidence",
    title: "Evidencia on-chain",
    summary:
      "Liquidaciones que pagó nuestra cuenta de testnet (órdenes self_test), leídas de Horizon: cuenta pública, total, suma por activo y los últimos 25 pagos con hash, memo y enlace a stellar.expert. Las que entregó Etherfuse no salen de esta cuenta: están en GET /evidence y en /evidencia.",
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
      "Todo lo que salió de verdad de la cuenta pública de Mongli.mou en la testnet de Stellar, leído de Horizon: liquidaciones de la rampa (memo «mongli:onr_test_…»; el SPEI fue simulado), pagos (pay_…) y saldos reclamables (clm_…), con conteo por tipo y enlace a stellar.expert. En etherfuse vienen aparte las órdenes que entregó el sandbox de Etherfuse. Lo mismo se ve en /evidencia.",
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
      "explorerAccountUrl": "https://stellar.expert/explorer/testnet/account/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K",
      "etherfuse": {
        "provider": "etherfuse_sandbox",
        "window": {
          "from": "2027-01-04T06:00:00Z",
          "to": "2027-02-03T06:00:00Z",
          "minMxn": 100,
          "maxMxn": 500
        },
        "counts": {
          "created": 0,
          "completed": 0,
          "verified": 0,
          "outside": 2
        },
        "items": [],
        "outside": [
          {
            "id": "onr_test_6x7prsgdt6aw",
            "providerOrderId": "324c9632-ac15-42ee-8ef0-c7aca4b86aaa",
            "at": "2026-12-23T00:11:02Z",
            "amountMxn": "200",
            "amountUsdc": "10.0057647",
            "destination": "GCXO...SNFR",
            "hash": "9c5c7851469cbc3193ddda9c30d72e1db927da7b848ce11cf92396b4ee286bc1",
            "ledger": 6392201,
            "verified": true,
            "explorerUrl": "https://stellar.expert/explorer/testnet/tx/9c5c7851469cbc3193ddda9c30d72e1db927da7b848ce11cf92396b4ee286bc1"
          },
          {
            "id": "onr_test_w7zbqq3a35kv",
            "providerOrderId": "02fe6d0d-f231-4c5a-9cf1-96d70b2e9078",
            "at": "2026-12-22T23:54:27Z",
            "amountMxn": "50",
            "amountUsdc": "2.5014173",
            "destination": "GCSJ...HVFB",
            "hash": "3303f3c0aeded4e71d2f331a2c07e73476cd1287f81ead7cfce9f8a140122e0e",
            "ledger": 6392002,
            "verified": true,
            "explorerUrl": "https://stellar.expert/explorer/testnet/tx/3303f3c0aeded4e71d2f331a2c07e73476cd1287f81ead7cfce9f8a140122e0e"
          }
        ],
        "fetchedAt": "2026-12-23T00:11:07.338Z",
        "truncated": false
      }
    },
    errors: [RAMP_ERRORS.rate_limited, RAMP_ERRORS.horizon_unavailable, RAMP_ERRORS.not_configured_testnet],
    notes: [
      "etherfuse cuenta solo las órdenes de window: su rango de fechas y de montos. Las demás completadas (las del ejemplo, hechas antes de esa fecha) van en outside y no suman. created y completed son lo que reporta Etherfuse; verified cuenta las entregas que además revisamos en Horizon. verified de cada orden: true = la firmó la cuenta de fondeo de Etherfuse, false = la transacción no es suya, null = Horizon todavía no la muestra. etherfuse: null quiere decir que el servidor no tiene llave de Etherfuse o que su sandbox no respondió. Los conteos y totales de arriba no incluyen estas órdenes.",
      "Respuesta real de localhost contra testnet (6-dic-2026; etherfuse, 22-dic-2026 y recortado a 2; hora UTC). Revisa hasta 5 páginas de 200 transacciones; si la historia es más larga, truncated: true y los conteos son un mínimo.",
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
    // no_trustline y trustline_full: 400 en la revisión previa y 409 si la red rechaza el envío.
    errors: [...POST_MOVEMENT_ERRORS, E.no_trustline_rejected, E.trustline_full_rejected],
    notes: [
      "Idempotency-Key es obligatoria. Aquí no usamos la base de datos: la llave se convierte (con HMAC y tu app) en una marca de 32 bytes que va en el memo hash de la transacción, y la misma transacción crea una «cuenta marcador» de 1 XLM de prueba que solo nuestro servidor puede calcular. Antes de enviar basta con buscar esa cuenta en Horizon. Si ya existe con el mismo cuerpo respondemos 200 con Idempotent-Replayed: true; con otro cuerpo, 422.",
      "Sin ventana: la llave se reconoce mientras exista la testnet (se reinicia cada cierto tiempo), sin importar cuánta historia tenga nuestra cuenta. Si dos envíos con la misma llave compiten, la red rechaza el segundo: nunca se paga dos veces. Por eso verás en el explorador una operación create_account de 1 XLM extra.",
      "El id es pay_ + el hash de la transacción: GET /payments/{id} lo reconstruye desde Horizon. Por eso no aceptamos «memo» propio todavía (400 memo_not_supported).",
      "Límite de movimientos: 20 pagos o saldos reclamables por hora por app, 40 por IP y 150 en total (429 payment_limited con Retry-After). El total se cuenta en Horizon para todas las instancias; si Horizon no deja contarlo, 503 global_limit_unavailable sin enviar nada.",
      "Límite de intentos: 60 por hora por app y 120 por IP, contando los rechazados por destino o trustline (429 attempts_limited).",
      "Límite de concurrencia: 16 movimientos en curso a la vez (503 movements_busy), además del general de 60 peticiones por minuto.",
      "Los límites por app, por IP y de intentos viven en la memoria de cada instancia del servidor; el total por hora se cuenta en Horizon. Los reintentos idempotentes no gastan límite y funcionan aunque el límite se haya agotado.",
      "Para USDC gastamos como máximo 150 XLM de prueba en el DEX de testnet; si no alcanza, 409 no_liquidity.",
      "Webhook: el evento sale una vez, después de responder. Un reintento idempotente no lo reenvía, salvo que el primer intento respondiera 503 payment_pending en la misma instancia. Si dudas, consulta GET /payments/{id}.",
      "La búsqueda de la Idempotency-Key en Horizon gasta una consulta de estado de tu IP (30 por minuto que lleguen a Horizon, 429 lookups_limited con Retry-After); lo que sale de la caché por instancia (10 min si lo encontró, 5 s si no) no gasta nada. Si Horizon responde 503 o TRY_AGAIN_LATER tres veces seguidas al enviar, 503 horizon_unavailable con Retry-After: 10. Todos los 503 traen Retry-After, salvo not_configured y mainnet_account_rejected (configuración del servidor).",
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
    errors: [E.missing_api_key, E.invalid_api_key, E.publishable_key, E.payment_not_found, E.rate_limited, E.lookups_limited, E.horizon_unavailable, E.not_configured_keys, E.not_configured_testnet],
    notes: [
      "Un pago recién enviado puede tardar unos segundos en aparecer en Horizon; mientras tanto responde 404.",
      "Cada consulta que llega a Horizon gasta una consulta de estado de tu IP: 30 por minuto (429 lookups_limited con Retry-After). Un pago encontrado se guarda 10 min por instancia; esas respuestas no gastan cupo.",
    ],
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
      "La persona lo reclama firmando la operación Claim Claimable Balance con el balanceId en testnet (por ejemplo, Stellar Laboratory con Freighter en modo Testnet). Página pública con el estado y los pasos: /reclamar/{id}. Esa página tiene su propio límite: 30 saldos por minuto por IP que lleguen a Horizon (cuentan también los que existen); pasado el límite responde 429 en texto plano con Retry-After.",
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
    errors: [E.missing_api_key, E.invalid_api_key, E.publishable_key, E.claim_not_found, E.rate_limited, E.lookups_limited, E.claim_lookup_incomplete, E.horizon_unavailable, E.not_configured_keys, E.not_configured_testnet],
    notes: [
      "El ejemplo es real: la cuenta destino reclamó el saldo con su propia llave segundos después de crearlo.",
      "Igual que GET /payments/{id}: cada consulta que llega a Horizon gasta una consulta de estado de tu IP (30 por minuto, 429 lookups_limited).",
    ],
  },
  {
    id: "sponsor-info",
    method: "GET",
    path: "/sponsor",
    title: "Patrocinador de comisiones: política",
    summary:
      "Dice qué cuenta de testnet paga las comisiones, qué patrocina (desplegar una wallet con passkey y transfer de XLM o USDC de testnet) y sus límites. No necesita llave.",
    status: "live",
    group: "pagos-testnet",
    params: [],
    cache: "5 min",
    responseStatus: 200,
    response: {
      network: "testnet",
      available: true,
      sponsor: "GBJHALRYRUNMDMY6CVEDJMQLR4QLPDNVY3EHARQYROCNVYOROT6BFMZD",
      protocol: "POST { func, auth } (base64 XDR), compatible with smart-account-kit relayerUrl",
      sponsors: [
        {
          kind: "deploy",
          description: "Deploy a passkey smart account with an accepted WASM hash, WebAuthn signers of an accepted verifier and no policies.",
          accountWasmHashes: ["c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"],
          verifiers: ["CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F"],
        },
        {
          kind: "transfer",
          description:
            "Call transfer on an allowlisted token contract, from a G account or from a smart account with an accepted WASM hash. The simulation may only run the accepted wallet and verifier code (no policies or third-party verifiers).",
          tokens: [
            { symbol: "XLM", contract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC" },
            { symbol: "USDC", contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" },
          ],
        },
      ],
      limits: {
        maxFeeXlm: 1,
        maxInstructions: 25000000,
        maxWriteBytes: 16384,
        maxFootprintEntries: 40,
        perWalletPerDay: 20,
        perIpPerHour: 30,
        globalPerDay: 1000,
      },
    },
    tryFields: [],
    errors: [{ http: 503, code: "not_configured", message: "El patrocinador no está configurado en este servidor (falta MONGLI_KEY_SECRET)." }],
    notes: [
      "La cuenta del ejemplo es la de un servidor local de desarrollo; la de producción se lee en la respuesta real.",
      "limits: comisión máxima por transacción (maxFeeXlm), topes de recursos de la simulación (instrucciones, bytes escritos y entradas del ledger), transacciones por wallet al día, por conexión a la hora y en total al día. Un servidor sin MONGLI_KEY_SECRET responde 503 not_configured (sin Retry-After), en GET y en POST.",
      "CORS abierto sin credenciales, como /verify/* y /quote; el preflight deja pasar además X-Client-Name y X-Client-Version (los manda smart-account-kit). La respuesta es pública (caché de CDN de 5 min) y no trae X-RateLimit-*.",
    ],
  },
  {
    id: "sponsor-submit",
    method: "POST",
    path: "/sponsor",
    title: "Patrocinar una transacción",
    summary:
      "Recibe { func, auth } ya firmados (XDR base64), arma la transacción y paga la comisión con la cuenta patrocinadora. Es el mismo protocolo que el relayer de OpenZeppelin, así que smart-account-kit lo usa con relayerUrl. La passkey sigue siendo la única que mueve fondos de la wallet.",
    status: "live",
    group: "pagos-testnet",
    params: [
      { name: "func", in: "body", type: "string", required: true, description: "Función de host en XDR base64: createContractV2 (desplegar la wallet) o invokeContract (transfer de XLM o USDC de testnet)." },
      { name: "auth", in: "body", type: "string[]", required: true, description: "De 1 a 8 autorizaciones ya firmadas, en XDR base64. Ninguna puede ser de la cuenta patrocinadora." },
    ],
    body: { func: "AAAAAAAAAAHXkotywnA8z/r4/PxHsY+D6RFJhqpa8GlKG7/Y1Gw…", auth: ["AAAAAQAAAAAAAAAA…"] },
    responseStatus: 200,
    response: {
      success: true,
      network: "testnet",
      hash: "b79e723329b3d01b000edda68dad582f5dfab15861cef58d0fa9025815e68bae",
      status: "confirmed",
      ledger: 6423722,
      kind: "transfer",
      wallet: "CA4FA6XVX7RUX5TW7J5CBXDNPHFL3GRD64JMYGEIRSAZYWANTCOBRXWO",
      token: "XLM",
      feeStroops: "123617",
      sponsor: "GBJHALRYRUNMDMY6CVEDJMQLR4QLPDNVY3EHARQYROCNVYOROT6BFMZD",
    },
    tryFields: [],
    errors: [
      { http: 400, code: "invalid_sponsor_request", message: "Falta `func`: la función de host en XDR base64." },
      { http: 400, code: "invalid_xdr", message: "`func` o `auth` no son XDR válido de Soroban." },
      { http: 403, code: "sponsor_refused", message: "Ese contrato no está en la lista: solo se patrocina transfer de XLM o USDC de testnet." },
      { http: 403, code: "sponsor_refused", message: "No se patrocina desplegar una wallet con políticas: solo wallets con passkey, sin políticas." },
      {
        http: 403,
        code: "sponsor_refused",
        message: "No se patrocina: la simulación corre el código 3f1a9b0c2d4e…, que no es la wallet ni el verificador aceptados.",
      },
      { http: 403, code: "sponsor_refused", message: "No se patrocina: la simulación usa 31000000 instrucciones (tope: 25000000)." },
      {
        http: 409,
        code: "wallet_not_found",
        message:
          "La wallet CA4FA6XVX7RUX5TW7J5CBXDNPHFL3GRD64JMYGEIRSAZYWANTCOBRXWO todavía no existe en la testnet (¿su despliegue sigue pendiente?). Intenta de nuevo en unos segundos.",
        retryAfter: 5,
      },
      { http: 422, code: "simulation_failed", message: "La simulación falló: HostError: Error(Auth, InvalidAction)" },
      { http: 422, code: "fee_too_high", message: "La comisión (12000000 stroops) pasa el tope de 10000000 stroops por transacción." },
      { http: 422, code: "sponsored_tx_failed", message: "La transacción b79e…8bae se incluyó en un ledger pero falló." },
      { http: 429, code: "sponsor_wallet_limit", message: "Esta wallet ya usó sus 20 transacciones patrocinadas de hoy.", retryAfter: "variable" },
      { http: 429, code: "sponsor_ip_limit", message: "Demasiadas transacciones patrocinadas desde esta conexión en la última hora.", retryAfter: "variable" },
      { http: 429, code: "sponsor_daily_limit", message: "El patrocinador llegó a su tope diario de la beta. Intenta mañana.", retryAfter: "variable" },
      { http: 502, code: "sponsored_tx_rejected", message: "La red rechazó la transacción (txSorobanInvalid)." },
      { http: 503, code: "sponsor_unavailable", message: "Friendbot no pudo fondear la cuenta patrocinadora. Intenta de nuevo en un minuto.", retryAfter: 30 },
      { http: 503, code: "sponsor_unavailable", message: "No pudimos leer el ledger de la testnet. Intenta de nuevo en un minuto.", retryAfter: 30 },
      {
        http: 503,
        code: "sponsor_low",
        message: "El patrocinador se quedó con poco saldo de prueba y lo está recargando. No enviamos nada; intenta en un minuto.",
        retryAfter: 60,
      },
      { http: 503, code: "rpc_busy", message: "La simulación en el RPC de Soroban no respondió a tiempo. Intenta de nuevo en unos segundos.", retryAfter: 10 },
      { http: 503, code: "rpc_busy", message: "El RPC de Soroban está ocupado. No enviamos nada; intenta de nuevo en unos segundos.", retryAfter: 5 },
      {
        http: 503,
        code: "rpc_busy",
        message: "La cuenta patrocinadora tiene otra transacción pendiente. No enviamos nada; intenta de nuevo en unos segundos.",
        retryAfter: 5,
      },
      { http: 503, code: "not_configured", message: "El patrocinador no está configurado en este servidor (falta MONGLI_KEY_SECRET)." },
    ],
    notes: [
      "El ejemplo es real: una transferencia de 1 XLM en testnet cuya comisión pagó la cuenta patrocinadora (fee_account en Horizon).",
      "Los errores traen además success: false y message en la raíz, que es lo que muestra smart-account-kit.",
      "status \"pending\" significa que ya se envió pero no se confirmó a tiempo (o el RPC no respondió al enviar): el hash es el que calculamos de la transacción firmada y el kit lo sigue sondeando en el RPC. Cuenta para los límites aunque al final no entre.",
      "Con el SDK: import { createMongliPasskeyKit } from \"@mongli-mou/sdk/passkey\" ya lo configura como relayer.",
      "Qué patrocina: desplegar una wallet con passkey (WASM de cuenta aceptado, firmantes WebAuthn del verificador aceptado y sin políticas) y transfer de XLM o USDC de testnet desde una cuenta G o desde una wallet con ese WASM. La simulación solo puede correr el código de la wallet y del verificador aceptados, y solo tocar datos de esa wallet, del verificador, de los tokens de la lista, cuentas y trustlines (de una cuenta G, solo su nonce); además tiene topes de instrucciones, bytes escritos y entradas del ledger (GET /sponsor los publica). Lo demás: 403 sponsor_refused.",
      "Comisión máxima: 1 XLM de prueba por transacción (422 fee_too_high). Límites: 20 transacciones por wallet al día, 30 por conexión a la hora y 1000 en total al día; un transfer desde una cuenta G a una wallet cuenta para las dos. Los límites viven en la memoria de cada instancia.",
      "Reintentos: 409 wallet_not_found (Retry-After: 5) si la wallet todavía no aparece en la testnet; 503 sponsor_low (Retry-After: 60) mientras la cuenta patrocinadora se recarga con Friendbot; 503 rpc_busy con Retry-After: 10 si el RPC no respondió a tiempo, o 5 si la secuencia está ocupada, la cola de envío está llena o el RPC rechazó el envío. En todos esos casos no se envió nada.",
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
      "Hoy ya responde una versión de prueba: POST /ramp/orders (SPEI simulado, liquidación real en testnet, Idempotency-Key obligatoria). Esta versión, con clientes y wallets guardadas, llega después.",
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
      "Registra una URL para recibir eventos reales de tu app. La firma ya funciona: pruébala hoy con POST /webhooks/test y verifícala con el secreto de GET /webhooks/secret. Lo que falta es guardar una URL para toda tu app: hoy cada orden de la rampa lleva la suya en webhookUrl.",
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
  { http: 400, code: "missing_<campo>", when: "Falta un campo obligatorio: missing_email, missing_clabe, missing_rfc, missing_curp, missing_address, missing_amount, missing_url, missing_destination, missing_asset o missing_token.", live: true },
  { http: 400, code: "invalid_<campo>", when: "El campo no es texto, es demasiado largo o trae un valor imposible: invalid_email, invalid_clabe_format, invalid_network, invalid_amount, invalid_asset, invalid_source_asset, invalid_type, invalid_destination.", live: true },
  { http: 400, code: "invalid_pair", when: "El par no existe: en un retiro el destino tiene que ser MXN (from=USDC&to=MXN), y origen y destino no pueden ser el mismo activo.", live: true },
  { http: 400, code: "amount_too_low · amount_too_high · amount_out_of_range", when: "La cotización y la orden de prueba aceptan el equivalente a 50–20,000 MXN (con Etherfuse, hasta 500); en retiro el mensaje dice cuánto es en USDC o XLM. amount_out_of_range viene de Etherfuse: prueba con otro monto.", live: true },
  { http: 400, code: "url_* · dns_failed", when: "POST /webhooks/test no envía a esa URL: no es https:443, trae usuario, es una IP o un host interno, resuelve a una red privada o el dominio no existe.", live: true },
  { http: 400, code: "secret_key_detected · unsupported_destination", when: "En POST /ramp/orders pegaste una llave secreta S… en lugar de tu dirección G…, o un contrato C… o una cuenta M… (la liquidación de prueba solo llega a cuentas G).", live: true },
  { http: 401, code: "missing_api_key", when: "El endpoint pide llave y no mandaste Authorization: Bearer sk_test_…. También la piden las órdenes de Etherfuse y POST /ramp/wallets.", live: true },
  { http: 401, code: "invalid_api_key · expired_api_key", when: "La llave está incompleta, alterada, es sk_live_ (todavía no existen) o ya pasó de sus 30 días.", live: true },
  { http: 401, code: "missing_order_token · invalid_order_token", when: "Falta el token de la orden de prueba o está alterado, incompleto o es de otra orden.", live: true },
  { http: 400, code: "invalid_provider · provider_asset_not_supported · provider_webhook_not_supported · provider_cancel_not_supported", when: "«provider» no es etherfuse_sandbox ni self_test, o pediste a Etherfuse algo que no cubre: solo procesa depósitos a USDC. Cancelar funciona solo con órdenes de Etherfuse. provider_webhook_not_supported: el servidor no tiene base de datos para guardar los eventos.", live: true },
  { http: 400, code: "destination_not_registered", when: "La orden es de Etherfuse y su sandbox solo entrega a wallets registradas. Regístrala con POST /ramp/wallets o en /rampas; con provider self_test paga nuestra cuenta, sin registro.", live: true },
  { http: 400, code: "invalid_wallet_signature · mainnet_wallet_rejected", when: "En POST /ramp/wallets la firma no es de esa wallet o no es del texto pedido, o la dirección también existe en la red principal (usa una wallet solo de pruebas).", live: true },
  { http: 403, code: "publishable_key_not_allowed", when: "Usaste una pk_test_ en un endpoint privado (/me, /webhooks/*, /payments, /claims, /ramp/wallets) o en una orden de Etherfuse.", live: true },
  { http: 403, code: "cross_site_forbidden", when: "Otra página web intentó crear llaves u órdenes, registrar una wallet, o simular o cancelar un depósito, desde el navegador de quien la visita (Sec-Fetch-Site: cross-site). curl y los servidores no se ven afectados.", live: true },
  { http: 404, code: "order_not_found", when: "El id de la orden no tiene la forma onr_test_ + 12 caracteres.", live: true },
  { http: 405, code: "method_not_allowed", when: "Usaste un método que la ruta no acepta (por ejemplo GET en /verify/*). El encabezado Allow dice cuál usar.", live: true },
  { http: 409, code: "destination_not_found", when: "La cuenta destino no existe en testnet: al crear la orden responde 400; al liquidar, 409 (la testnet se reinició). Fondéala con Friendbot y crea otra orden.", live: true },
  { http: 409, code: "amount_in_use · order_not_cancelable · wallet_unavailable", when: "Etherfuse ya tiene otra orden en espera por ese mismo monto (cambia los centavos), la orden que quieres cancelar ya tiene su depósito o ya terminó, u otra organización de Etherfuse ya registró esa wallet.", live: true },
  { http: 410, code: "order_expired", when: "POST …/simulate-deposit después de los 25 minutos de la orden (si este servidor dejó un envío de esa orden sin confirmar, primero 503 settlement_pending hasta que Horizon pase de expiresAt), o la orden tiene más de 30 días (ya ni se puede consultar). GET /ramp/orders/{id} de una orden vencida responde 200 con status expired, que ya es definitivo.", live: true },
  { http: 413, code: "payload_too_large", when: "El cuerpo JSON pasa de 8 KB.", live: true },
  { http: 415, code: "unsupported_media_type", when: "Mandaste el cuerpo con un Content-Type distinto de application/json.", live: true },
  { http: 429, code: "rate_limited", when: "Pasaste de 60 peticiones por minuto desde la misma IP (300 por minuto por app con sk_test). Trae Retry-After.", live: true },
  { http: 429, code: "key_creation_limited · webhook_test_limited", when: "Más de 5 pares de llaves por hora desde una IP, o más de 10 webhooks de prueba por minuto con una llave. Trae Retry-After.", live: true },
  { http: 429, code: "lookups_limited", when: "Más de 30 consultas de estado por minuto desde una IP que llegan a Horizon (150 en un servidor local): GET /ramp/orders/{id}, GET /payments/{id} y /claims/{id}, y las búsquedas de simulate-deposit y de la Idempotency-Key en POST /ramp/orders, /payments y /claims. Lo que sale de la caché no cuenta. Trae Retry-After.", live: true },
  { http: 429, code: "order_creation_limited · settlement_limited", when: "Más de 20 órdenes de prueba por hora por IP, o más de 6 liquidaciones en testnet por hora por IP (80 en total, contadas en Horizon). Con Etherfuse, más de 20 depósitos de prueba por hora por IP. Trae Retry-After.", live: true },
  { http: 429, code: "pending_orders_limit", when: "Ya hay 3 órdenes de Etherfuse sin depósito con tu llave, o 20 entre todas las apps. Simula el depósito de una, cancélala o espera a que venza. Trae Retry-After.", live: true },
  { http: 429, code: "wallet_registration_limited", when: "Más de 12 wallets de prueba nuevas registradas por hora desde una IP. Trae Retry-After.", live: true },
  { http: 500, code: "internal_error", when: "Falla nuestra. Reintenta; si sigue, avísanos con la hora.", live: true },
  { http: 502, code: "settlement_failed", when: "La testnet rechazó el envío o la transacción ya no puede entrar. Reintentar es seguro: no se paga dos veces.", live: true },
  { http: 502, code: "provider_rejected · provider_unexpected_response", when: "El sandbox de Etherfuse rechazó la operación o respondió algo que no esperábamos. El mensaje trae el motivo que dio.", live: true },
  { http: 503, code: "provider_unavailable · destination_not_ready · wallet_limit_reached", when: "El sandbox de Etherfuse no respondió bien (trae Retry-After), todavía está revisando tu wallet (espera unos segundos), o ya no caben más wallets de prueba en nuestra cuenta de su sandbox.", live: true },
  { http: 503, code: "provider_asset_unavailable", when: "El sandbox de Etherfuse ya no ofrece el USDC de prueba de Circle. No creamos la orden con otro USDC. Trae Retry-After: 300.", live: true },
  { http: 503, code: "settlement_pending · horizon_lagging", when: "El pago pudo salir pero Horizon de testnet todavía no lo muestra, o Horizon va atrasado y no podemos descartar que ya se haya pagado. Trae Retry-After: 30. Consulta GET /ramp/orders/{id} y, si sigue en awaiting_deposit con depositAccepted: true, vuelve a simular: nunca paga dos veces.", live: true },
  { http: 503, code: "settlement_lookup_incomplete", when: "La cuenta marcador de la orden existe pero Horizon todavía no muestra su pago, o (órdenes anteriores a dic-2026) no pudimos revisar en Horizon toda la historia reciente de la cuenta de liquidación; por seguridad no enviamos nada. Trae Retry-After: 60.", live: true },
  { http: 503, code: "global_limit_unavailable", when: "No pudimos contar en Horizon los envíos de la última hora (tope global de la rampa y de los pagos) porque Horizon no respondió. No se envía nada y, en la rampa, el intento no gasta tu límite por IP. Trae Retry-After: 30.", live: true },
  { http: 503, code: "horizon_unavailable · friendbot_unavailable · hot_account_empty", when: "Horizon de testnet o Friendbot no respondieron, o la cuenta de liquidación de testnet no existe y Friendbot no la creó. Retry-After: 30 en horizon_unavailable (10 si Horizon estaba ocupado y no aceptó el envío), 60 en friendbot_unavailable y hot_account_empty.", live: true },
  { http: 503, code: "treasury_low", when: "La cuenta caliente de testnet (la que paga la rampa, los pagos y los saldos reclamables) quedaría debajo de su piso de 300 XLM y Friendbot no la recargó. No se envía nada. Trae Retry-After: 300. Su saldo se ve en GET /status (componente treasury).", live: true },
  { http: 400, code: "conflicting_amount", when: "GET /quote con «amount» y «amountMxn» (alias) con valores distintos. Usa solo uno.", live: true },
  { http: 404, code: "not_found", when: "La ruta no existe bajo /api/v1 (respuesta JSON, no la página 404 del sitio).", live: true },
  { http: 501, code: "not_implemented", when: "Endpoint planeado (x-status: beta en /openapi.json) que todavía no está implementado: /customers, /wallets, /ramps/orders, /payouts, /payment-links, /webhooks y /ledger/entries.", live: true },
  { http: 503, code: "fx_unavailable · dex_unavailable", when: "El tipo de cambio u Horizon mainnet no respondieron en 6 s o respondieron con error, y no hay un valor reciente guardado (hasta 10 min, con stale: true). dex_unavailable también sale si este servidor llegó a su tope de 30 consultas por minuto a Horizon mainnet. Retry-After: 30 en fx_unavailable; 10 en dex_unavailable, o lo que falte para tener cupo.", live: true },
  { http: 503, code: "not_configured · mainnet_account_rejected", when: "Falta configuración en el servidor: el secreto de las llaves (MONGLI_KEY_SECRET: llaves, webhooks, órdenes de prueba y el patrocinador /sponsor, en GET y POST), la cuenta de testnet (MONGLI_TESTNET_SECRET: liquidación), la llave del sandbox de Etherfuse (ETHERFUSE_API_KEY: órdenes en USDC y registro de wallets) o la base de datos (DATABASE_URL: GET /webhooks/deliveries). mainnet_account_rejected: la llave de testnet configurada existe en mainnet y por seguridad no se usa. Son los únicos 503 sin Retry-After: esperar no los arregla.", live: true },
  { http: 400, code: "missing_idempotency_key · invalid_idempotency_key", when: "POST /ramp/orders, /payments y /claims exigen el encabezado Idempotency-Key: de 1 a 255 caracteres ASCII visibles (un UUID funciona).", live: true },
  { http: 400, code: "mainnet_not_supported · invalid_network · memo_not_supported · use_claims_endpoint · invalid_mode", when: "Pediste mainnet u otra red (solo hay testnet), mandaste un «memo» propio (el memo guarda la marca de idempotencia) o un mode distinto de \"direct\" en /payments (para saldos reclamables usa /claims).", live: true },
  { http: 400, code: "destination_not_found", when: "POST /payments a una cuenta que no existe en testnet con menos de 1 XLM (o en USDC). Mándale 1 XLM o más para crearla, o usa /claims.", live: true },
  { http: 400, code: "invalid_webhook_url · invalid_url · url_* · dns_failed · dns_timeout", when: "«webhookUrl» no es texto https de hasta 320 caracteres, o no pasa la revisión anti-SSRF (mismas reglas que POST /webhooks/test). Se revisa antes de mover dinero.", live: true },
  { http: 400, code: "no_trustline · trustline_full", when: "Un pago, una orden de Etherfuse o un registro de wallet con una cuenta sin trustline al USDC de prueba de Circle, o sin espacio en ella. POST /claims no la necesita para crear el saldo.", live: true },
  { http: 409, code: "no_trustline · trustline_full", when: "POST /payments en USDC: la red rechazó el envío porque la cuenta destino ya no tiene trustline autorizada al USDC de prueba o no le cabe el monto (por ejemplo, la quitaron entre la revisión y el envío). Es el mismo code que el 400: decide con el code, no con el status.", live: true },
  { http: 400, code: "invalid_sponsor_request · invalid_xdr", when: "POST /sponsor sin { func, auth } en XDR base64 de Soroban.", live: true },
  { http: 403, code: "sponsor_refused", when: "POST /sponsor: la política no cubre la llamada (solo desplegar una wallet con passkey sin políticas y con firmantes WebAuthn del verificador aceptado, o transfer de XLM/USDC de testnet), la simulación corre otro código o toca datos fuera de la lista, pasa los topes de recursos, o una autorización es de la cuenta patrocinadora.", live: true },
  { http: 409, code: "wallet_not_found", when: "POST /sponsor: la wallet C… que autoriza todavía no existe en la testnet (su despliegue puede seguir pendiente). Trae Retry-After: 5.", live: true },
  { http: 502, code: "sponsored_tx_rejected", when: "POST /sponsor: la red rechazó la transacción patrocinada al enviarla. No entró.", live: true },
  { http: 503, code: "sponsor_unavailable · sponsor_low · rpc_busy", when: "POST /sponsor: no pudimos leer el ledger o Friendbot no fondeó la cuenta patrocinadora (Retry-After: 30), la cuenta patrocinadora se está recargando (Retry-After: 60), o el RPC de Soroban no respondió a tiempo (Retry-After: 10) o está ocupado, la secuencia está ocupada o la cola llena (Retry-After: 5). No se envió nada.", live: true },
  { http: 422, code: "simulation_failed · fee_too_high · sponsored_tx_failed", when: "POST /sponsor: la simulación falló (no se envía ni se cobra), la comisión pasa el tope o la transacción falló en el ledger.", live: true },
  { http: 429, code: "sponsor_wallet_limit · sponsor_ip_limit · sponsor_daily_limit", when: "POST /sponsor: límite por wallet al día, por conexión a la hora o tope diario global. Trae Retry-After.", live: true },
  { http: 404, code: "payment_not_found · claim_not_found", when: "El id no tiene la forma pay_/clm_ + 64 hex, la transacción no salió de nuestra cuenta o es de otra app.", live: true },
  { http: 409, code: "idempotency_in_progress", when: "Otra petición con la misma Idempotency-Key sigue en curso en el servidor. Trae Retry-After: 2; reintenta con la misma llave.", live: true },
  { http: 409, code: "no_liquidity", when: "El DEX de testnet no alcanza para comprar ese USDC de prueba con hasta 25 XLM.", live: true },
  { http: 422, code: "idempotency_mismatch", when: "Reusaste una Idempotency-Key con otro cuerpo (destino, activo, monto, días o proveedor). En pagos se compara contra la transacción que ya está en testnet.", live: true },
  { http: 429, code: "payment_limited", when: "Más de 20 pagos o saldos reclamables por hora por app, 40 por IP o 150 en total (contados en Horizon). Trae Retry-After.", live: true },
  { http: 429, code: "attempts_limited", when: "Más de 60 intentos de pago por hora por app o 120 por IP, contando los rechazados por destino o trustline. Trae Retry-After.", live: true },
  { http: 502, code: "payment_failed", when: "La testnet rechazó el pago o la transacción ya no puede entrar. Reintenta con la misma Idempotency-Key: no se paga dos veces.", live: true },
  { http: 503, code: "database_unavailable", when: "POST /ramp/orders no pudo guardar la orden. Trae Retry-After: 5; reintenta con la misma Idempotency-Key: no se crea otra.", live: true },
  { http: 503, code: "payment_pending · idempotency_lookup_incomplete · movements_busy · claim_lookup_incomplete", when: "El pago pudo salir y Horizon aún no lo muestra (Retry-After: 30), la cuenta marcador de la llave ya existe pero Horizon todavía no muestra su transacción (Retry-After: 5, no se envió nada), hay demasiados pagos en curso (Retry-After: 5) o un saldo reclamado todavía no muestra quién lo reclamó. Reintenta con la misma Idempotency-Key.", live: true },
];

/* ───────────────────────── Inglés ─────────────────────────
   Textos en inglés de la referencia, en mapas paralelos a los de arriba (el español queda tal cual). Cada endpoint
   lleva su título, resumen, descripción de cada parámetro (por nombre), notas en el MISMO orden y cantidad que en
   español (la página decide cuáles van a la vista con el texto en español), etiquetas del panel «Probar» y títulos de
   las respuestas extra. Las respuestas de ejemplo y los mensajes de error no se traducen: son lo que responde la API. */

type TryFieldEn = { label: string; placeholder?: string; hint?: string; options?: Record<string, string> };

type EndpointEn = {
  title: string;
  summary: string;
  /** Descripción de cada parámetro, por nombre. */
  params?: Record<string, string>;
  /** Mismo orden y cantidad que notes en español. */
  notes?: string[];
  tryFields?: Record<string, TryFieldEn>;
  /** Títulos de extraResponses, en el mismo orden. */
  extraResponses?: string[];
  /** Cuerpo de ejemplo en inglés (solo donde el de español trae texto libre). */
  body?: Record<string, unknown>;
  /** Respuesta de ejemplo en inglés: SOLO en endpoints beta (diseño, no salida real de la API) cuyo cuerpo se tradujo,
   *  para que la respuesta repita lo que manda la petición. Las respuestas de endpoints en vivo nunca se traducen. */
  response?: unknown;
};

const BEARER_EN = "Bearer sk_test_…";

const GROUPS_EN: Record<string, Pick<Group, "title" | "description">> = {
  verificacion: {
    title: "Verification",
    description:
      "Validate data before moving money: email with real MX records, CLABE with its check digit, RFC, CURP and Stellar addresses looked up on Horizon.",
  },
  "red-y-precios": {
    title: "Network, pricing and status",
    description:
      "Live reads from the Stellar network (mainnet and testnet), deposit quotes (MXN → USDC/XLM) and withdrawal quotes (USDC/XLM → MXN) with real exchange rates and order book, and the status of each component.",
  },
  "llaves-y-webhooks": {
    title: "Test keys and webhooks",
    description:
      "Test mode, already live: create an sk_test / pk_test pair, look up your app and send your server a sample webhook signed with Standard Webhooks. Your ramp orders' webhooks go to their webhookUrl, and you can see every attempt here.",
  },
  "rampa-testnet": {
    title: "Test ramp with testnet settlement",
    description:
      "MXN → USDC/XLM deposit orders with a required Idempotency-Key and a signed token per order. The SPEI transfer is simulated; delivery is a REAL transaction on the Stellar testnet with a verifiable hash. USDC is quoted, processed and delivered by the Etherfuse sandbox to registered wallets. Orders in XLM or with provider \"self_test\" are paid by our public testnet account. Repeating a step never pays twice.",
  },
  "pagos-testnet": {
    title: "Testnet payments",
    description:
      "REAL payments and claimable balances on the Stellar testnet, with your sk_test. Test XLM and USDC, no real value. Caps: 10 XLM or 10 USDC per movement. They come from our public account. No database: the id comes from the transaction hash. The Idempotency-Key travels as a marker in the memo hash, so retrying never pays twice.",
  },
  beta: {
    title: "Money movement (beta)",
    description:
      "Customers, wallets via API, ramp orders, payouts, payment links, webhook registration and ledger. This is how the API will look; today these routes return 501 not_implemented (JSON).",
  },
};

const ENDPOINTS_EN: Record<string, EndpointEn> = {
  /* ───────────── Live: verification ───────────── */
  "verify-email": {
    title: "Verify email",
    summary:
      "Checks the syntax, looks up the domain's MX records, detects disposable and role addresses (sales@, support@) and suggests a fix for misspelled domains (outlok.com → outlook.com). It doesn't send any email.",
    params: { email: "Email to check. Up to 254 characters." },
    tryFields: { email: { label: "Email", placeholder: "name@domain.com" } },
    notes: [
      "ok is true only if the syntax is valid, the domain has MX records and it isn't disposable. role (hello@, sales@, support@…) is informational and doesn't change ok.",
      "emailAscii is the same address with the domain in punycode, the form DNS and SMTP understand: ana@ñandú.mx gives ana@xn--and-6ma2c.mx. If the address is already ASCII it equals email; if the syntax is invalid it's null. A punycode domain that doesn't decode (a@xn--a.com) gives syntax:false.",
    ],
  },
  "verify-clabe": {
    title: "Validate CLABE",
    summary:
      "Validates the 18 digits of a Mexican interbank CLABE: check digit (weights 3-7-1), issuing bank from the Banxico catalog, branch (plaza) and account number. It's a format check; it doesn't confirm that the account is open.",
    params: { clabe: "18 digits. Spaces and dashes are ignored." },
    tryFields: { clabe: { label: "CLABE", placeholder: "18 digits" } },
  },
  "verify-rfc": {
    title: "Validate RFC",
    summary:
      "Validates the format of a Mexican tax ID (RFC) for individuals (13 characters) or companies (12), the birth or incorporation date and the homoclave check digit. It doesn't query the SAT.",
    params: { rfc: "RFC with homoclave. Normalized to uppercase." },
    tryFields: { rfc: { label: "RFC", placeholder: "13 characters (individual) or 12 (company)" } },
  },
  "verify-curp": {
    title: "Validate CURP",
    summary:
      "Validates the 18 characters of a CURP (Mexican population ID): official format, real date, state code and check digit. Returns birth date, sex and state. It doesn't query RENAPO.",
    params: { curp: "18-character CURP." },
    tryFields: { curp: { label: "CURP", placeholder: "18 characters" } },
  },
  "verify-stellar": {
    title: "Verify Stellar address",
    summary:
      "Validates the checksum of a G (account), C (contract) or M (muxed) address and queries the chosen network to see whether it already exists: Horizon for G and M accounts (for M, its base G account is checked) and Stellar RPC for C contracts.",
    params: { address: "G…, C… or M… address", network: 'Network to query. Defaults to "testnet".' },
    tryFields: {
      address: { label: "Address", placeholder: "G…, C… or M…" },
      network: { label: "Network", options: { testnet: "Testnet", mainnet: "Mainnet" } },
    },
    notes: [
      "ok is true if the address is valid and it wasn't found to be missing on the network: a valid address that doesn't exist returns ok:false with exists:false.",
      "exists is null when it couldn't be determined: the network didn't respond within 6 s, it's a C contract on mainnet (there's no public mainnet RPC), or this server reached its Horizon mainnet lookup cap (30 per minute per instance, 10 of them for /verify/stellar).",
      "The answer is cached per network and address in each instance's memory: 60 s if it exists and 10 s if it doesn't (so a freshly funded account shows up soon). An exists:null is not cached.",
    ],
  },

  /* ───────────── Live: network, pricing and status ───────────── */
  network: {
    title: "Stellar network status",
    summary:
      "Latest closed ledger, protocol version, base fee and base reserve for mainnet and testnet, read live from Horizon. If a network fails, that key comes back with ok:false and the reason.",
  },
  quote: {
    title: "Quote a deposit or withdrawal",
    summary:
      "Deposit: converts pesos to USDC or XLM. Withdrawal: converts USDC or XLM to pesos. It uses the live USD/MXN exchange rate and, for XLM, the Stellar order book (SDEX) on mainnet. It breaks down the Mongli fee (50 bps) and the FX fee (20 bps), calculated on the peso value. It's an informational quote: it doesn't create an order, and the withdrawal's SPEI transfer is simulated.",
    params: {
      amount:
        "Deposit: amount in MXN, from 50 to 20,000. Withdrawal: amount in the source asset; it must be worth 50–20,000 MXN at the current price (the error tells you how much that is in USDC or XLM).",
      amountMxn:
        "Alias of amount for deposits (same name as in the body of POST /ramp/orders). If you send both with different values, 400 conflicting_amount.",
      from: "Source asset. MXN = deposit; USDC or XLM = withdrawal to pesos.",
      to: 'Target asset. For deposits, USDC or XLM (defaults to "USDC"). For withdrawals only MXN, and you can omit it.',
      provider:
        "With “etherfuse_sandbox” (deposits to USDC only, 50 to 500 MXN) the price and the fee come from the Etherfuse sandbox: the same ones a USDC order from POST /ramp/orders uses.",
      Authorization: "Optional: Bearer sk_test_… raises your limit to 300 per minute. An invalid key returns 401.",
    },
    extraResponses: ["Etherfuse · GET /quote?amount=200&provider=etherfuse_sandbox", "Withdrawal · GET /quote?from=XLM&to=MXN&amount=500"],
    tryFields: {
      amount: { label: "Amount", hint: "In the source asset." },
      from: { label: "You send", options: { MXN: "MXN (deposit)", USDC: "USDC (withdrawal)", XLM: "XLM (withdrawal)" } },
      to: { label: "You receive" },
    },
    notes: [
      "With provider=etherfuse_sandbox the quote comes from the Etherfuse sandbox: it includes provider, fees.etherfuseBps instead of mongliBps and fxBps, and no dex. Limit: 50 to 500 MXN.",
      "Per-operation limit: 50 to 20,000 MXN. For withdrawals, the equivalent in USDC or XLM at the current price (limits.minIn and limits.maxIn). Out of range: 400 amount_too_low or amount_too_high.",
      'A withdrawal returns direction:"offramp" with amountOutMxn (what you would receive in pesos) and limits with the minimum and maximum also expressed in the asset (minIn, maxIn). amountOut repeats amountOutMxn for generic clients.',
      "For a USDC withdrawal, dex.xlmPerUsdc and dex.usdcOut are null: the order book isn't needed.",
      "Invalid combinations: from=MXN with to=MXN and from=USDC with to=XLM return invalid_pair; to=MXN without from returns invalid_asset. The pair is checked before the amount.",
      "Parameters that /quote doesn't use (such as direction or asset) aren't silently ignored: the response includes warnings[] with one notice for each.",
      "Open CORS without credentials (Access-Control-Allow-Origin: *, no cookies): you can quote from the browser on any site, with no key. The preflight allows Content-Type, X-Mongli-Client and Authorization (for a pk_test; never put your sk_test in a browser). It exposes X-RateLimit-* and Retry-After. The same applies to /verify/*.",
      "If both exchange-rate sources fail, this instance's last good value is used (up to 10 min) and fx carries stale: true and ageSeconds (its age in seconds). The same happens while a value older than 60 s is being refreshed. With no good value, 503 fx_unavailable with Retry-After: 30.",
      "Deposit to USDC: the amount doesn't depend on the DEX, so this lookup doesn't query Horizon mainnet. dex.xlmPerUsdc is the last price this instance knows (informational) or null. POST /ramp/orders does query the DEX, because that price goes into the order.",
      "DEX price: it's fetched per amount tranche (1-2-5 series: 10, 20, 50, 100… USDC or XLM) and scaled to the requested amount; each tranche is cached for 15 s. If Horizon mainnet fails or this server reached its cap of 30 lookups per minute, the tranche's last price is used (up to 10 min, with dex.stale: true and dex.ageSeconds). If only a smaller tranche is known, a 2% margin per factor of 10 is taken off (10% at most). With no price at all, 503 dex_unavailable with Retry-After.",
      "Without a key the response is public (15 s CDN cache) and has no X-RateLimit-*: the CDN would repeat them to other clients. With a key (private, no-store) it does.",
    ],
  },
  status: {
    title: "Service status",
    summary:
      "Checks every dependency live and returns its latency. Dependencies: Horizon mainnet and testnet, Stellar RPC testnet, Friendbot and two exchange-rate sources. It also checks the balance of the testnet hot account (treasury) and of the account that sponsors fees (sponsor, ok at 1,000 XLM or more). ok is true if all of Stellar responds, the hot account is above its 300 XLM floor, the sponsor can still pay and at least one exchange-rate source responds. A sponsor that is low but still paying is a warning: its component shows ok false without changing the overall ok.",
  },

  /* ───────────── Live: test keys and webhooks ───────────── */
  "keys-create": {
    title: "Create test keys",
    summary:
      "Creates a key pair for a new app: sk_test_ (secret, only on your server) and pk_test_ (publishable). No account or email required. Keys are signed and stateless: they expire after 30 days and can't be revoked yet, because we don't record them.",
    notes: [
      "The keys in this example are shortened; the real response includes them in full, only once.",
      "Its own limit: 5 pairs per hour from the same IP (429 key_creation_limited with Retry-After), on top of the general 60 per minute.",
      "devSecret is true only on a local server without MONGLI_KEY_SECRET: those keys are signed with a public development secret and don't work in production.",
    ],
  },
  me: {
    title: "Look up my key",
    summary:
      "Tells you which app the secret key belongs to, when it expires and what limits it has. Useful to check that your server sends the Authorization header correctly.",
    params: { Authorization: "Bearer sk_test_… A pk_test_ returns 403." },
  },
  "webhooks-secret": {
    title: "Webhook verification secret",
    summary:
      "Returns the whsec_ we use to sign your app's webhooks, the scheme and the event types. The secret is derived from your app: it's the same with any key of that app and can't be rotated yet.",
    params: { Authorization: BEARER_EN },
    notes: ["The secret in this example is shortened. Store it in an environment variable on your server, just like the sk_test."],
  },
  "webhooks-test": {
    title: "Send a test webhook",
    summary:
      "Sends a sample event to your URL, signed with Standard Webhooks, and returns the attempt log: HTTP status, latency and an excerpt of what your server replied. Up to 3 attempts with waits of 0.8 s and 2 s, all within 14 s.",
    params: {
      Authorization: BEARER_EN,
      url: "HTTPS URL (port 443) of your receiver. IPs, internal hosts and redirects aren't accepted.",
      type: "Sample event type.",
    },
    tryFields: {
      url: {
        label: "Your receiver URL",
        placeholder: "https://your-server.com/webhooks/mongli",
        hint: "A public HTTPS URL of yours. We'll send it a simulated event.",
      },
      type: { label: "Event" },
    },
    notes: [
      "Returns 200 even if your server fails: check delivered and attempts. A 3xx counts as a failure (we don't follow redirects); a 4xx other than 408 and 429 isn't retried.",
      "The event body always includes simulated:true and livemode:false: these are sample events, not real orders.",
      "A blocked URL returns 400 with url_scheme, url_port, url_credentials, url_numeric_host, url_host_encoded, url_internal_host, url_blocked_ip or dns_failed. Limit: 10 sends per minute per key (429 webhook_test_limited).",
      "This example was sent to a local receiver; the url field shows the sample public address.",
    ],
  },
  "webhooks-deliveries": {
    title: "Check your orders' webhooks",
    summary:
      "The ramp.order.* events we send to your orders' webhookUrl, newest first (up to 50), with every attempt: when it went out, what your receiver answered and when the next one is due.",
    params: { Authorization: BEARER_EN, order: "An order id (onr_test_…), to see only its events." },
    tryFields: { order: { label: "Order (optional)", placeholder: "onr_test_…" } },
    notes: [
      "status: pending (not delivered yet; nextAttemptAt says when we'll try), delivered (your receiver returned a 2xx) or failed (there won't be more attempts).",
      "There are 10 attempts over a little more than 3 days: the first right away and the rest 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 14 h, 20 h and 24 h after the previous one. Any response other than 2xx is retried, except 410, which asks us to stop sending that event.",
      "attempts[].error is in Spanish. Another app's order doesn't show up: the list comes back empty.",
      "Events from /webhooks/test, /payments and /claims aren't listed here: those get 3 attempts in about 15 seconds and aren't stored.",
    ],
  },

  /* ───────────── Live: test ramp with testnet settlement ───────────── */
  "ramp-wallets-create": {
    title: "Register test wallet",
    summary:
      "Registers a test wallet so the Etherfuse sandbox can deliver USDC to it. You do it once per wallet. The secret key is never sent: the wallet signs a fixed text (SEP-53) that proves it's yours. On /rampas it takes one click.",
    params: {
      address: "G… account that exists on testnet, has a trustline to Circle's test USDC and doesn't exist on the public network (mainnet).",
      signature:
        "Base64 SEP-53 signature of the text “Mongli.mou: registrar wallet de prueba G…” (with your full address), made with that wallet's key.",
    },
    extraResponses: ["No trustline to test USDC", "The signature isn't from that wallet"],
    notes: [
      'With the Stellar CLI: stellar message sign "Mongli.mou: registrar wallet de prueba $G" --sign-with-key <identity>. With @stellar/stellar-sdk: keypair.signMessage(text), in base64. The text is always in Spanish, even if you use the API in English.',
      "If the wallet was already registered it returns 200 with reused: true. ready: false means Etherfuse is still reviewing it: wait a few seconds and repeat the call.",
      "It needs Authorization: Bearer sk_test_…, created for free with POST /keys. Our /rampas page registers it without a key.",
      "Use a wallet created only for testing: if the address also exists on mainnet, it's rejected.",
      "Its own limit: 12 new registrations per hour per IP (429 wallet_registration_limited, with Retry-After).",
    ],
  },
  "ramp-orders-create-test": {
    title: "Create test order",
    summary:
      "Creates a deposit order. In USDC, the Etherfuse sandbox quotes it, processes it and delivers the USDC on testnet to a wallet registered with POST /ramp/wallets. In XLM our testnet account pays, from a real quote (public exchange rate + SDEX). Returns a signed token (save it) and test SPEI details: don't send money. The same Idempotency-Key returns the same order.",
    params: {
      amountMxn: "Pesos to deposit, up to 2 decimals: 50 to 500 with Etherfuse, 50 to 20,000 with self_test.",
      asset: "Asset you want to receive.",
      destination:
        "G… account on the Stellar testnet (not C… contracts or M… accounts). Fund it first with Friendbot. With Etherfuse, it also needs a trustline to Circle's test USDC and to be registered with POST /ramp/wallets.",
      provider:
        "Who processes the order. If you don't send it, USDC goes to the Etherfuse sandbox and XLM is paid by our testnet account (self_test). A server without an Etherfuse key returns 503 not_configured for USDC: it doesn't switch providers on its own.",
      network: "Testnet only. “mainnet” returns 400 mainnet_not_supported; any other value, invalid_network.",
      webhookUrl:
        "HTTPS URL (up to 320 characters once encoded, checked against SSRF) that receives this order's ramp.order.* events, signed with Standard Webhooks and your whsec_. Requires Authorization: Bearer sk_test_… (without a key, 401). It travels signed inside the token.",
    },
    extraResponses: ['With provider "self_test": our account pays', "Same Idempotency-Key with a different amount", "Wallet not registered with Etherfuse", "Destination that doesn't exist on testnet", "Hourly order limit (includes Retry-After)", "Etherfuse order without a key", "There are already 3 orders without a deposit under your key (includes Retry-After)"],
    notes: [
      "Idempotency-Key is required: use one UUID per order. Repeating the request with the same key returns the same order and the same token, with its current status (200 + Idempotent-Replayed: true), without using one of your hourly orders (with self_test it can use one status lookup, 429 lookups_limited); with a different body, 422 idempotency_mismatch (if the creation failed, you can fix the body and use the same key). If the network dropped or you got a 503, repeat with the same key: no second order is created.",
      "An Etherfuse order needs Authorization: Bearer sk_test_… (free with POST /keys); without it, 401 missing_api_key. In XLM or with self_test it's optional. With it, the order belongs to your app and the Idempotency-Keys are yours alone. Without it they share one space with everyone else's, so don't use short keys like “order-1”.",
      "With Etherfuse you can have 3 orders without a deposit per app, and 20 fit across every app: one more returns 429 pending_orders_limit, with Retry-After. An order stops counting when you simulate its deposit, when Etherfuse cancels it (seconds after you ask) or when it expires.",
      "Per-order limit: 50 to 500 MXN with Etherfuse and 50 to 20,000 MXN with self_test (amountMxn, up to 2 decimals). Out of range: 400 amount_too_low or amount_too_high.",
      "With Etherfuse, fx and fees come from its quote, providerOrderId is the same order at Etherfuse and providerStatus its status there. payment.clabe, bankName and beneficiary may be null: they're sandbox details and you don't need them to simulate the deposit. Don't send money.",
      "If Etherfuse doesn't accept another waiting order for the same amount, it returns 409 amount_in_use: change the cents or cancel the other one with POST /ramp/orders/{id}/cancel.",
      "Its own limit: 20 orders per hour per IP (429 order_creation_limited, with Retry-After in seconds), on top of the general 60 per minute.",
      "The token is ~300 to ~400 characters long (~750 with webhookUrl) and encodes id, amount, asset, destination and quote; tampering with it breaks the signature (401 invalid_order_token). It's shortened in the example.",
      "With self_test, the CLABE and the reference are for demo only (derived from the id): bank 999, which doesn't exist, and a deliberately invalid check digit, so POST /verify/clabe rejects it and no bank would accept a SPEI transfer. Don't send money.",
      "With webhookUrl and your sk_test we notify you when the order changes: ramp.order.funded (the deposit arrived), ramp.order.completed (with the real hash in settlement), ramp.order.failed (with failureCode), ramp.order.expired and ramp.order.refunded. Each one is sent once per order, shaped like the POST /webhooks/test example and with simulated: false.",
      "If your receiver doesn't return a 2xx within 5 seconds, we retry for about 3 days with the same webhook-id. A retry can arrive after a newer event: go by data.status. Every attempt is listed in GET /webhooks/deliveries.",
      "depositAccepted says whether POST …/simulate-deposit still settles the order: true only in awaiting_deposit and before expiresAt. quote.fx and quote.dex may carry stale: true and ageSeconds, as in GET /quote.",
    ],
  },
  "ramp-orders-simulate-deposit": {
    title: "Simulate SPEI and settle on testnet",
    summary:
      "Marks the SPEI transfer as simulated and the order settles FOR REAL on the Stellar testnet. With Etherfuse it returns sending: its sandbox delivers the USDC about 2 minutes later and the hash shows up in GET /ramp/orders/{id}. With self_test our account pays right away, with memo “mongli:<id>”, and it already returns completed with the hash.",
    params: {
      id: "Order id (onr_test_ + 12 characters).",
      token: "The order's ord_… token. Without a JSON body, send it in the X-Order-Token header or as ?token=…",
      "X-Order-Token": "Alternative to the token field when you don't send a JSON body.",
    },
    extraResponses: [
      'With provider "self_test": immediate payment from our account',
      "self_test with no USDC trustline: test XLM (account just funded with Friendbot)",
      "Horizon hasn't confirmed yet: check GET /ramp/orders/{id} (Retry-After: 30)",
    ],
    notes: [
      "With Etherfuse: check GET /ramp/orders/{id} every 5 seconds until it's no longer sending. Each order takes a single simulated deposit: repeating the call doesn't create another one and returns reused: true. Limit: 20 test deposits per hour per IP (429 settlement_limited, with Retry-After).",
      "With self_test, each order is paid only once: each settlement transaction also creates a 1 test XLM «marker» account that only our server can derive from the order id. Before paying we just look that account up on Horizon (no history scan); if it exists we return that hash with reused: true, without using up the limit, and if two sends race the network rejects the second one. Two simultaneous clicks share the same payment.",
      "With self_test, per-order caps: 25 test USDC or 50 test XLM. Limits: 6 settlements per hour per IP (30 on a local server) and 80 per hour in total, counted on Horizon across all instances (429 settlement_limited, with Retry-After; if Horizon won't let us count them, 503 global_limit_unavailable without sending anything).",
      "If the testnet hot account would fall below its 300 XLM floor and Friendbot doesn't top it up, it returns 503 treasury_low (Retry-After: 300) without sending anything.",
      "If the order was created with webhookUrl, its events start here. With self_test, ramp.order.funded and ramp.order.completed go out together and this response includes webhook: { id, type, url, scheduled } for the second one; an order that was already settled (reused: true) doesn't resend it. With Etherfuse, ramp.order.funded goes out now and ramp.order.completed when it delivers the USDC.",
      "503 settlement_pending or horizon_lagging (Retry-After: 30) aren't payment failures: the payment may have gone out and Horizon doesn't show it yet, or Horizon is lagging and we can't rule out that it was already paid. Wait as long as Retry-After says and check GET /ramp/orders/{id}; if it's still awaiting_deposit with depositAccepted: true, call this endpoint again: it never pays twice. With depositAccepted: false the order already expired: keep polling until you see completed or expired.",
      "503 settlement_lookup_incomplete (Retry-After: 60): the order's marker account exists but Horizon doesn't show its payment yet, or (orders from before Dec 2026) we couldn't check the account's full recent history. For safety we didn't send anything.",
      "With self_test: in XLM, amount comes with 7 decimals; in USDC, this POST's response rounds it to 2 and GET /ramp/orders/{id} returns it with 7 (as Horizon stores it).",
      "Expired order (after expiresAt): 410 order_expired. If this server made a send for that order that was left unconfirmed, it returns 503 settlement_pending (Retry-After: 30) until Horizon ingests a ledger closed after expiresAt; then it returns the payment or the 410.",
      "Attempts that send nothing because of a failure on our side or a transient one (global cap, couldn't count, the order expired in the queue, low treasury, Horizon down or lagging) don't use up your per-IP limit. The “is it already settled?” lookup uses one status lookup from your IP (30 per minute that reach Horizon, 429 lookups_limited); anything served from the cache uses none.",
      "If Horizon answers 503 or TRY_AGAIN_LATER three times in a row while sending, 503 horizon_unavailable with Retry-After: 10: it almost certainly didn't get in, and retrying never pays twice. If the network rejects the fee because of congestion (tx_insufficient_fee with no other send of ours in flight), it retries once after ~2 s; if it persists, 502 settlement_failed: nothing went out and you can retry.",
    ],
  },
  "ramp-orders-get": {
    title: "Look up test order",
    summary:
      "Current status, using the names from ramp_orders.status: awaiting_deposit, sending, completed (with hash, ledger and explorer link), expired and, only with Etherfuse, failed or refunded. Etherfuse orders are read from its sandbox and their delivery is checked on Horizon; self_test orders are read from Horizon testnet. The token works for lookups for 30 days.",
    params: {
      id: "Order id (onr_test_ + 12 characters).",
      token: "The order's ord_… token. Required here or in the X-Order-Token header.",
      "X-Order-Token": "Alternative to ?token=… (it doesn't end up in URL logs).",
    },
    extraResponses: ['With provider "self_test"', "Token from another order"],
    notes: [
      "With Etherfuse, settlement.signedByEtherfuse: true means we checked the transaction on Horizon and Etherfuse's funding account signed it. null (same for ledger, createdAt and from) means Horizon doesn't show it yet.",
      "A canceled Etherfuse order shows up as expired. failed includes failureCode with the reason Etherfuse gave; refunded means Etherfuse returned the deposit.",
      "To wait for a pending settlement, poll with increasing delays (for example 2, 4, 8… s, never less than the Retry-After you got) until you see completed. With self_test, sending only shows up while the payment is still in progress on the same server.",
      "With self_test, expired is final: it only shows up once expiresAt has passed and Horizon has ingested a ledger closed after expiresAt (no transaction of the order can get in after that). Between expiresAt and that confirmation the order stays in awaiting_deposit with depositAccepted: false and a statusText that explains it: check again in a few seconds.",
      "With self_test, every lookup that reaches Horizon uses one status lookup from your IP: 30 per minute (429 lookups_limited with Retry-After). A settlement that was found is cached for 10 min per instance and a “not yet” for 5 s; anything served from that cache uses no quota.",
    ],
  },
  "ramp-orders-cancel": {
    title: "Cancel test order",
    summary:
      "Cancels an Etherfuse order that has no deposit yet, for example to free up its amount. Etherfuse marks it a few seconds later; from then on GET /ramp/orders/{id} shows it as expired.",
    params: {
      id: "Order id (onr_test_ + 12 characters).",
      token: "The order's ord_… token. Without a JSON body, send it in the X-Order-Token header or as ?token=…",
      "X-Order-Token": "Alternative to the token field when you don't send a JSON body.",
    },
    extraResponses: ["The deposit already arrived or the order already ended"],
    notes: [
      "cancelRequested: true means Etherfuse received the cancellation; false, that the order was already canceled.",
      "Orders with provider self_test can't be canceled: they don't hold anything and expire on their own after 25 minutes.",
    ],
  },
  "ramp-evidence": {
    title: "On-chain evidence",
    summary:
      "Settlements paid by our testnet account (self_test orders), read from Horizon: public account, total, sum per asset and the last 25 payments with hash, memo and a stellar.expert link. The ones Etherfuse delivered don't come from this account: they're in GET /evidence and at /evidencia.",
    notes: ["In the example, items is trimmed to 2. complete: false means there's more history than was checked and total is a minimum."],
  },
  evidence: {
    title: "Full testnet evidence",
    summary:
      "Everything that actually left the Mongli.mou public account on the Stellar testnet, read from Horizon: ramp settlements (memo “mongli:onr_test_…”; the SPEI transfer was simulated), payments (pay_…) and claimable balances (clm_…), with a count per type and a stellar.expert link. Orders delivered by the Etherfuse sandbox come separately, in etherfuse. You can see the same thing at /evidencia.",
    params: { limit: "How many items to return, from 1 to 200 (the counts always cover all the history checked)." },
    notes: [
      "etherfuse only counts the orders in window: its date range and amounts. Other completed orders (the ones in the example, made before that date) go in outside and don't add up. created and completed are what Etherfuse reports; verified counts the deliveries we also checked on Horizon. Each order's verified: true = Etherfuse's funding account signed it, false = the transaction isn't theirs, null = Horizon doesn't show it yet. etherfuse: null means the server has no Etherfuse key or its sandbox didn't respond. The counts and totals above don't include these orders.",
      "Real response from localhost against testnet (Dec 6, 2026; etherfuse, Dec 22, 2026 and trimmed to 2; UTC time). It checks up to 5 pages of 200 transactions; if the history is longer, truncated: true and the counts are a minimum.",
      "The testnet resets every so often and wipes its history: hashes from before a reset no longer exist on Horizon or on stellar.expert.",
    ],
  },

  /* ───────────── Live: testnet payments ───────────── */
  "payments-create": {
    title: "Send a testnet payment",
    summary:
      "Sends test XLM or USDC from the Mongli.mou account to a G… account on the Stellar testnet. It's a REAL payment on testnet (verifiable hash and ledger), with no real value. XLM to an account that doesn't exist (1 XLM or more) creates it. USDC requires a trustline to Circle's test USDC and is bought on the testnet DEX with XLM.",
    params: {
      Authorization: BEARER_EN,
      destination: "Testnet G… account (alias: to). C… contracts and M… accounts aren't supported yet (400 unsupported_destination).",
      asset: "Test XLM or Circle's test USDC (issuer GBBD47IF…LFLA5).",
      amount: 'Amount as a decimal string, up to 7 decimals, for example "1.50". Cap: 10 XLM or 10 USDC per payment.',
      webhookUrl: "HTTPS URL that receives the payment.completed event signed with your whsec_, after the response.",
      network: 'Only "testnet": "mainnet" returns 400 mainnet_not_supported.',
    },
    extraResponses: [
      "Retry with the same Idempotency-Key · Idempotent-Replayed: true header",
      "Same Idempotency-Key with a different amount",
      "USDC to an account without a trustline",
    ],
    notes: [
      "Idempotency-Key is required. This one doesn't use the database: the key is turned (with HMAC and your app) into a 32-byte marker that goes in the transaction's memo hash, and the same transaction creates a 1 test XLM “marker account” that only our server can compute. Before sending, all we need is to look up that account on Horizon. If it already exists with the same body we return 200 with Idempotent-Replayed: true; with a different body, 422.",
      "No time window: the key is recognized as long as the testnet exists (it resets every so often), no matter how much history our account has. If two sends with the same key race each other, the network rejects the second one: it never pays twice. That's why you'll see an extra 1 XLM create_account operation in the explorer.",
      "The id is pay_ + the transaction hash: GET /payments/{id} rebuilds it from Horizon. That's why we don't accept your own “memo” yet (400 memo_not_supported).",
      "Movement limit: 20 payments or claimable balances per hour per app, 40 per IP and 150 in total (429 payment_limited with Retry-After). The total is counted on Horizon across all instances; if Horizon won't let us count it, 503 global_limit_unavailable without sending anything.",
      "Attempt limit: 60 per hour per app and 120 per IP, counting those rejected for destination or trustline (429 attempts_limited).",
      "Concurrency limit: 16 movements in progress at once (503 movements_busy), on top of the general 60 requests per minute.",
      "Per-app, per-IP and attempt limits live in the memory of each server instance; the hourly total is counted on Horizon. Idempotent retries don't use up the limit and work even when the limit has run out.",
      "For USDC we spend at most 150 test XLM on the testnet DEX; if that's not enough, 409 no_liquidity.",
      "Webhook: the event goes out once, after the response. An idempotent retry doesn't resend it, unless the first attempt returned 503 payment_pending on the same instance. If in doubt, check GET /payments/{id}.",
      "Looking up the Idempotency-Key on Horizon uses one status lookup from your IP (30 per minute that reach Horizon, 429 lookups_limited with Retry-After); anything served from the per-instance cache (10 min if found, 5 s if not) uses none. If Horizon answers 503 or TRY_AGAIN_LATER three times in a row while sending, 503 horizon_unavailable with Retry-After: 10. Every 503 carries Retry-After, except not_configured and mainnet_account_rejected (server configuration).",
    ],
  },
  "payments-get": {
    title: "Look up payment",
    summary:
      "Rebuilds the payment by querying Horizon testnet: it verifies that the transaction came from our account and carries your app's marker. Returns the same body as POST /payments. Another app gets 404.",
    params: {
      id: "pay_ + 64 hex characters (the transaction hash).",
      Authorization: "Bearer sk_test_… of the app that created the payment.",
    },
    notes: [
      "A payment that was just sent can take a few seconds to show up on Horizon; until then it returns 404.",
      "Every lookup that reaches Horizon uses one status lookup from your IP: 30 per minute (429 lookups_limited with Retry-After). A payment that was found is cached for 10 min per instance; those responses use no quota.",
    ],
  },
  "claims-create": {
    title: "Create claimable balance",
    summary:
      "“I sent you money, claim it”: creates a REAL claimable balance on the Stellar testnet. The destination claims it with their wallet within N days; after that, only the Mongli.mou account can reclaim it. The destination doesn't need to exist or have a trustline for the balance to be created.",
    params: {
      Authorization: BEARER_EN,
      destination: "G… account that can claim it (alias: to, claimant). It may not exist yet.",
      asset: "For USDC we buy the test USDC on the testnet DEX and put it in the balance, in the same transaction.",
      amount: "Decimal string, up to 7 decimals. Cap: 10 XLM or 10 USDC per balance.",
      expiresInDays: "Days to claim it, from 1 to 30 (integer).",
      webhookUrl: "HTTPS URL that receives the claim.created event signed with your whsec_.",
    },
    extraResponses: ["Retry with the same Idempotency-Key (status may have changed)"],
    notes: [
      "Same rules as POST /payments: Idempotency-Key required (the same key on /payments and on /claims counts as two different keys), caps of 10 XLM or 10 USDC, hourly limits and 422 if you change the body (the days count).",
      "Two claimants: the destination with “before N days” and our account with “not before N days”. Today nobody reclaims expired balances automatically: they stay expired until we do it by hand.",
      "The person claims it by signing the Claim Claimable Balance operation with the balanceId on testnet (for example, Stellar Laboratory with Freighter in Testnet mode). Public page with the status and the steps: /reclamar/{id}. That page has its own limit: 30 balances per minute per IP that reach Horizon (existing ones count too); past the limit it returns 429 in plain text with Retry-After.",
    ],
  },
  "claims-get": {
    title: "Look up claimable balance",
    summary:
      "Balance status from Horizon testnet: pending (the destination can claim it), expired (it lapsed; only our account can reclaim it), claimed (the destination claimed it, with the hash) or reclaimed (our account took it back).",
    params: {
      id: "clm_ + 64 hex characters (the hash of the transaction that created it).",
      Authorization: "Bearer sk_test_… of the app that created it.",
    },
    notes: [
      "The example is real: the destination account claimed the balance with its own key seconds after it was created.",
      "Same as GET /payments/{id}: every lookup that reaches Horizon uses one status lookup from your IP (30 per minute, 429 lookups_limited).",
    ],
  },
  "sponsor-info": {
    title: "Fee sponsor: policy",
    summary:
      "Tells you which testnet account pays the fees, what it sponsors (deploying a passkey wallet and transfer of testnet XLM or USDC) and its limits. No key needed.",
    params: {},
    notes: [
      "The account in the example belongs to a local development server; read the production one from the real response.",
      "limits: maximum fee per transaction (maxFeeXlm), resource caps for the simulation (instructions, bytes written and ledger entries), transactions per wallet per day, per connection per hour and in total per day. A server without MONGLI_KEY_SECRET returns 503 not_configured (no Retry-After), on GET and on POST.",
      "Open CORS without credentials, like /verify/* and /quote; the preflight also allows X-Client-Name and X-Client-Version (smart-account-kit sends them). The response is public (5 min CDN cache) and has no X-RateLimit-*.",
    ],
  },
  "sponsor-submit": {
    title: "Sponsor a transaction",
    summary:
      "Takes an already signed { func, auth } (base64 XDR), builds the transaction and pays the fee with the sponsor account. It is the same protocol as the OpenZeppelin relayer, so smart-account-kit uses it as relayerUrl. The passkey is still the only thing that can move funds out of the wallet.",
    params: {
      func: "Host function in base64 XDR: createContractV2 (deploy the wallet) or invokeContract (transfer of testnet XLM or USDC).",
      auth: "1 to 8 already signed authorization entries, in base64 XDR. None of them may belong to the sponsor account.",
    },
    notes: [
      "The example is real: a 1 XLM transfer on testnet whose fee was paid by the sponsor account (fee_account on Horizon).",
      "Errors also carry success: false and message at the top level, which is what smart-account-kit shows.",
      "status \"pending\" means it was sent but wasn't confirmed in time (or the RPC didn't answer the send): the hash is the one we computed from the signed transaction and the kit keeps polling it on the RPC. It counts toward the limits even if it never gets in.",
      "With the SDK: import { createMongliPasskeyKit } from \"@mongli-mou/sdk/passkey\" already sets it as the relayer.",
      "What it sponsors: deploying a passkey wallet (accepted account WASM, WebAuthn signers of the accepted verifier and no policies) and transfer of testnet XLM or USDC from a G account or from a wallet with that WASM. The simulation may only run the accepted wallet and verifier code, and may only touch data of that wallet, the verifier, the allowlisted tokens, accounts and trustlines (for a G account, only its nonce); it also has caps on instructions, bytes written and ledger entries (GET /sponsor publishes them). Anything else: 403 sponsor_refused.",
      "Maximum fee: 1 test XLM per transaction (422 fee_too_high). Limits: 20 transactions per wallet per day, 30 per connection per hour and 1000 in total per day; a transfer from a G account to a wallet counts for both. The limits live in each instance's memory.",
      "Retries: 409 wallet_not_found (Retry-After: 5) if the wallet doesn't show up on testnet yet; 503 sponsor_low (Retry-After: 60) while the sponsor account is being refilled with Friendbot; 503 rpc_busy with Retry-After: 10 if the RPC didn't answer in time, or 5 if the sequence is busy, the send queue is full or the RPC rejected the send. In all those cases nothing was sent.",
    ],
  },

  /* ───────────── Beta: money movement ───────────── */
  "customers-create": {
    title: "Create customer",
    summary: "Registers an end user of your app. KYC level starts at 0 (email only) and goes up with /kyc_sessions.",
    params: { email: "Customer email.", name: "Display name.", metadata: "Up to 20 key-value pairs of your own." },
    body: { email: "ana@example.com", name: "Ana López", metadata: { plan: "pro" } },
    response: { id: "cus_01JF8Z3K2M", email: "ana@example.com", name: "Ana López", kycLevel: 0, createdAt: "2026-12-04T18:22:45Z", livemode: false },
  },
  "wallets-create": {
    title: "Create wallet",
    summary:
      "Creates a Soroban smart account with a passkey signer for a customer, from your server. The passkey wallet already works on testnet today, but it's created from the browser with smart-account-kit (demo at /wallets); this server endpoint doesn't exist yet.",
    params: {
      customer: "Customer ID (cus_…).",
      network: 'Defaults to "testnet" with sk_test keys.',
      "policies.dailyLimit": 'Daily limit in USDC as a decimal string, for example "500.00".',
    },
  },
  "ramp-orders-create": {
    title: "Create ramp order",
    summary:
      "Opens an MXN → USDC (on) or USDC → MXN (off) order from a valid quote. For on-ramp it returns the CLABE and the SPEI reference to deposit to.",
    params: {
      direction: "Pesos in or out.",
      quote: "ID of a valid quote (rq_…).",
      customer: "Customer ID (cus_…) with KYC level 1 or higher.",
      wallet: "Wallet that receives or sends (wal_…).",
    },
    notes: [
      "States (the same ones the database validates): quote_created → awaiting_deposit → deposit_received → converting → sending → completed; also expired, failed, refund_pending and refunded.",
      "A test version already responds today: POST /ramp/orders (simulated SPEI, real settlement on testnet, required Idempotency-Key). This version, with stored customers and wallets, comes later.",
    ],
  },
  "payouts-create": {
    title: "Create payout",
    summary: "Pay many people in a single call (payroll, incentives, remittances). Every row is validated before a single cent moves.",
    params: { from: "Funding wallet (wal_…).", items: "Up to 1,000 rows with to, asset and amount." },
    body: {
      from: "wal_01JF8Z5QHT",
      items: [
        { to: "ana@example.com", asset: "USDC", amount: "40.00" },
        { to: "GBX7…Q2LM", asset: "USDC", amount: "15.50" },
      ],
    },
  },
  "payment-links-create": {
    title: "Create payment link",
    summary: "Generates a URL your customer opens to pay in pesos (SPEI or CoDi) or in USDC. The money lands in the wallet you specify.",
    params: {
      amount: "Amount in MXN as a decimal string.",
      description: "Description shown to the payer.",
      wallet: "Receiving wallet (wal_…).",
    },
    body: { amount: "349.00", description: "Monthly subscription", wallet: "wal_01JF8Z5QHT" },
  },
  "webhooks-create": {
    title: "Register webhook",
    summary:
      "Registers a URL to receive your app's real events. Signing already works: try it today with POST /webhooks/test and verify it with the secret from GET /webhooks/secret. What's missing is saving one URL for your whole app: today each ramp order carries its own in webhookUrl.",
    params: { url: "HTTPS URL that receives the events.", events: 'Events to listen to, for example "ramp.order.completed" or "*".' },
    body: { url: "https://yourapp.com/webhooks/mongli", events: ["ramp.order.completed", "verification.completed"] },
    response: { id: "we_01JF8ZHM4E", url: "https://yourapp.com/webhooks/mongli", events: ["ramp.order.completed", "verification.completed"], status: "enabled" },
  },
  "ledger-entries-list": {
    title: "List ledger entries",
    summary: "Queries the double-entry records: every movement has a debit and a credit that add up to zero. Cursor-based pagination.",
    params: {
      account: "Filter by account, for example customer:cus_…:available.",
      limit: "From 1 to 100. Defaults to 25.",
      starting_after: "Cursor: ID of the last entry on the previous page.",
    },
  },
};

/** Explicación de cada código de error en inglés, por «http code» (el mismo código puede ir con dos estados). */
const ERROR_CODES_EN: Record<string, { code?: string; when: string }> = {
  "400 invalid_json": { when: "The body isn't valid JSON." },
  "400 invalid_body": { when: "The body is JSON but not an object." },
  "400 missing_<campo>": {
    code: "missing_<field>",
    when: "A required field is missing: missing_email, missing_clabe, missing_rfc, missing_curp, missing_address, missing_amount, missing_url, missing_destination, missing_asset or missing_token.",
  },
  "400 invalid_<campo>": {
    code: "invalid_<field>",
    when: "The field isn't a string, is too long or has an impossible value: invalid_email, invalid_clabe_format, invalid_network, invalid_amount, invalid_asset, invalid_source_asset, invalid_type, invalid_destination.",
  },
  "400 invalid_pair": {
    when: "The pair doesn't exist: in a withdrawal the target has to be MXN (from=USDC&to=MXN), and source and target can't be the same asset.",
  },
  "400 amount_too_low · amount_too_high · amount_out_of_range": {
    when: "The quote and the test order accept the equivalent of 50–20,000 MXN (up to 500 with Etherfuse); for withdrawals the message says how much that is in USDC or XLM. amount_out_of_range comes from Etherfuse: try a different amount.",
  },
  "400 url_* · dns_failed": {
    when: "POST /webhooks/test won't send to that URL: it isn't https:443, includes a user, is an IP or an internal host, resolves to a private network or the domain doesn't exist.",
  },
  "400 secret_key_detected · unsupported_destination": {
    when: "In POST /ramp/orders you pasted an S… secret key instead of your G… address, or a C… contract or an M… account (test settlement only reaches G accounts).",
  },
  "401 missing_api_key": { when: "The endpoint needs a key and you didn't send Authorization: Bearer sk_test_…. Etherfuse orders and POST /ramp/wallets need it too." },
  "401 invalid_api_key · expired_api_key": {
    when: "The key is incomplete, tampered with, is an sk_live_ (those don't exist yet) or is past its 30 days.",
  },
  "401 missing_order_token · invalid_order_token": {
    when: "The test order token is missing, or it's tampered with, incomplete or from another order.",
  },
  "400 invalid_provider · provider_asset_not_supported · provider_webhook_not_supported · provider_cancel_not_supported": {
    when: "“provider” is neither etherfuse_sandbox nor self_test, or you asked Etherfuse for something it doesn't cover: it only processes deposits to USDC. Canceling only works with Etherfuse orders. provider_webhook_not_supported: the server has no database to store the events.",
  },
  "400 destination_not_registered": {
    when: "It's an Etherfuse order and its sandbox only delivers to registered wallets. Register it with POST /ramp/wallets or on /rampas; with provider self_test our account pays, with no registration.",
  },
  "400 invalid_wallet_signature · mainnet_wallet_rejected": {
    when: "In POST /ramp/wallets the signature isn't from that wallet or isn't of the requested text, or the address also exists on mainnet (use a wallet made only for testing).",
  },
  "403 publishable_key_not_allowed": { when: "You used a pk_test_ on a private endpoint (/me, /webhooks/*, /payments, /claims, /ramp/wallets) or on an Etherfuse order." },
  "403 cross_site_forbidden": {
    when: "Another website tried to create keys or orders, register a wallet, or simulate or cancel a deposit, from its visitor's browser (Sec-Fetch-Site: cross-site). curl and servers aren't affected.",
  },
  "404 order_not_found": { when: "The order id doesn't have the shape onr_test_ + 12 characters." },
  "405 method_not_allowed": {
    when: "You used a method the route doesn't accept (for example GET on /verify/*). The Allow header tells you which one to use.",
  },
  "409 destination_not_found": {
    when: "The destination account doesn't exist on testnet: when creating the order it returns 400; when settling, 409 (the testnet was reset). Fund it with Friendbot and create another order.",
  },
  "409 amount_in_use · order_not_cancelable · wallet_unavailable": {
    when: "Etherfuse already has another waiting order for that same amount (change the cents), the order you want to cancel already has its deposit or has ended, or another Etherfuse organization already registered that wallet.",
  },
  "410 order_expired": {
    when: "POST …/simulate-deposit after the order's 25 minutes (if this server left a send for that order unconfirmed, first 503 settlement_pending until Horizon passes expiresAt), or the order is more than 30 days old (it can't even be looked up anymore). GET /ramp/orders/{id} for an expired order returns 200 with status expired, which is final.",
  },
  "413 payload_too_large": { when: "The JSON body is larger than 8 KB." },
  "415 unsupported_media_type": { when: "You sent the body with a Content-Type other than application/json." },
  "429 rate_limited": {
    when: "You went over 60 requests per minute from the same IP (300 per minute per app with sk_test). Includes Retry-After.",
  },
  "429 key_creation_limited · webhook_test_limited": {
    when: "More than 5 key pairs per hour from one IP, or more than 10 test webhooks per minute with one key. Includes Retry-After.",
  },
  "429 lookups_limited": {
    when: "More than 30 status lookups per minute from one IP that reach Horizon (150 on a local server): GET /ramp/orders/{id}, GET /payments/{id} and /claims/{id}, and the lookups in simulate-deposit and for the Idempotency-Key in POST /ramp/orders, /payments and /claims. Anything served from the cache doesn't count. Includes Retry-After.",
  },
  "429 order_creation_limited · settlement_limited": {
    when: "More than 20 test orders per hour per IP, or more than 6 testnet settlements per hour per IP (80 in total, counted on Horizon). With Etherfuse, more than 20 test deposits per hour per IP. Includes Retry-After.",
  },
  "429 pending_orders_limit": {
    when: "There are already 3 Etherfuse orders without a deposit under your key, or 20 across every app. Simulate the deposit of one, cancel it or wait for it to expire. Includes Retry-After.",
  },
  "429 wallet_registration_limited": { when: "More than 12 new test wallets registered per hour from one IP. Includes Retry-After." },
  "500 internal_error": { when: "Our fault. Retry; if it keeps happening, let us know the time." },
  "502 settlement_failed": {
    when: "The testnet rejected the payment or the transaction can no longer get in. Retrying is safe: it never pays twice.",
  },
  "502 provider_rejected · provider_unexpected_response": {
    when: "The Etherfuse sandbox rejected the operation or returned something we didn't expect. The message includes the reason it gave.",
  },
  "503 provider_unavailable · destination_not_ready · wallet_limit_reached": {
    when: "The Etherfuse sandbox didn't respond properly (includes Retry-After), it's still reviewing your wallet (wait a few seconds), or there's no room for more test wallets in our sandbox account.",
  },
  "503 provider_asset_unavailable": {
    when: "The Etherfuse sandbox no longer offers Circle's test USDC. We don't create the order with another USDC. Includes Retry-After: 300.",
  },
  "503 settlement_pending · horizon_lagging": {
    when: "The payment may have gone out but Horizon testnet doesn't show it yet, or Horizon is lagging and we can't rule out that it was already paid. Includes Retry-After: 30. Check GET /ramp/orders/{id} and, if it's still awaiting_deposit with depositAccepted: true, simulate again: it never pays twice.",
  },
  "503 settlement_lookup_incomplete": {
    when: "The order's marker account exists but Horizon doesn't show its payment yet, or (orders from before Dec 2026) we couldn't check the settlement account's full recent history on Horizon; for safety we didn't send anything. Includes Retry-After: 60.",
  },
  "503 global_limit_unavailable": {
    when: "We couldn't count last hour's sends on Horizon (the overall cap for the ramp and for payments) because Horizon didn't respond. Nothing is sent and, on the ramp, the attempt doesn't use up your per-IP limit. Includes Retry-After: 30.",
  },
  "503 horizon_unavailable · friendbot_unavailable · hot_account_empty": {
    when: "Horizon testnet or Friendbot didn't respond, or the testnet settlement account doesn't exist and Friendbot didn't create it. Retry-After: 30 for horizon_unavailable (10 if Horizon was busy and didn't accept the send), 60 for friendbot_unavailable and hot_account_empty.",
  },
  "503 treasury_low": {
    when: "The testnet hot account (the one that pays the ramp, payments and claimable balances) would fall below its 300 XLM floor and Friendbot didn't top it up. Nothing is sent. Includes Retry-After: 300. Its balance shows in GET /status (treasury component).",
  },
  "400 conflicting_amount": { when: "GET /quote with “amount” and “amountMxn” (alias) set to different values. Use only one." },
  "404 not_found": { when: "The route doesn't exist under /api/v1 (JSON response, not the site's 404 page)." },
  "501 not_implemented": {
    when: "A planned endpoint (x-status: beta in /openapi.json) that isn't implemented yet: /customers, /wallets, /ramps/orders, /payouts, /payment-links, /webhooks and /ledger/entries.",
  },
  "503 fx_unavailable · dex_unavailable": {
    when: "The exchange rate or Horizon mainnet didn't respond within 6 s or responded with an error, and there's no recent saved value (up to 10 min, with stale: true). dex_unavailable also shows up when this server reached its cap of 30 lookups per minute to Horizon mainnet. Retry-After: 30 for fx_unavailable; 10 for dex_unavailable, or the time until there's quota again.",
  },
  "503 not_configured · mainnet_account_rejected": {
    when: "Server configuration is missing: the key secret (MONGLI_KEY_SECRET: keys, webhooks, test orders and the /sponsor fee sponsor, on GET and POST), the testnet account (MONGLI_TESTNET_SECRET: settlement), the Etherfuse sandbox key (ETHERFUSE_API_KEY: USDC orders and wallet registration) or the database (DATABASE_URL: GET /webhooks/deliveries). mainnet_account_rejected: the configured testnet key exists on mainnet, so for safety it isn't used. These are the only 503s without Retry-After: waiting doesn't fix them.",
  },
  "400 missing_idempotency_key · invalid_idempotency_key": {
    when: "POST /ramp/orders, /payments and /claims require the Idempotency-Key header: 1 to 255 visible ASCII characters (a UUID works).",
  },
  "400 mainnet_not_supported · invalid_network · memo_not_supported · use_claims_endpoint · invalid_mode": {
    when: 'You asked for mainnet or another network (there\'s only testnet), sent your own “memo” (the memo holds the idempotency marker) or a mode other than "direct" on /payments (for claimable balances use /claims).',
  },
  "400 destination_not_found": {
    when: "POST /payments to an account that doesn't exist on testnet with less than 1 XLM (or in USDC). Send it 1 XLM or more to create it, or use /claims.",
  },
  "400 invalid_webhook_url · invalid_url · url_* · dns_failed · dns_timeout": {
    when: "“webhookUrl” isn't an https string of up to 320 characters, or it fails the anti-SSRF check (same rules as POST /webhooks/test). It's checked before any money moves.",
  },
  "400 no_trustline · trustline_full": {
    when: "A USDC payment, an Etherfuse order or a wallet registration with an account without a trustline to Circle's test USDC, or with no room left in it. POST /claims doesn't need it to create the balance.",
  },
  "409 no_trustline · trustline_full": {
    when: "POST /payments in USDC: the network rejected the transaction because the destination no longer has an authorized trustline to test USDC or the amount doesn't fit (for example, it was removed between the check and the send). It's the same code as the 400: branch on the code, not the status.",
  },
  "400 invalid_sponsor_request · invalid_xdr": { when: "POST /sponsor without { func, auth } as base64 Soroban XDR." },
  "403 sponsor_refused": {
    when: "POST /sponsor: the policy doesn't cover the call (only deploying a passkey wallet with no policies and WebAuthn signers of the accepted verifier, or transfer of testnet XLM/USDC), the simulation runs other code or touches data outside the allowlist, it goes over the resource caps, or an authorization entry belongs to the sponsor account.",
  },
  "409 wallet_not_found": {
    when: "POST /sponsor: the authorizing C… wallet doesn't exist on testnet yet (its deployment may still be pending). Includes Retry-After: 5.",
  },
  "502 sponsored_tx_rejected": { when: "POST /sponsor: the network rejected the sponsored transaction when it was sent. It didn't get in." },
  "503 sponsor_unavailable · sponsor_low · rpc_busy": {
    when: "POST /sponsor: we couldn't read the ledger or Friendbot didn't fund the sponsor account (Retry-After: 30), the sponsor account is being refilled (Retry-After: 60), or the Soroban RPC didn't answer in time (Retry-After: 10) or is busy, the sequence is busy or the queue is full (Retry-After: 5). Nothing was sent.",
  },
  "422 simulation_failed · fee_too_high · sponsored_tx_failed": {
    when: "POST /sponsor: the simulation failed (nothing is sent or charged), the fee is above the cap, or the transaction failed in the ledger.",
  },
  "429 sponsor_wallet_limit · sponsor_ip_limit · sponsor_daily_limit": {
    when: "POST /sponsor: per-wallet daily limit, per-connection hourly limit or global daily cap. Comes with Retry-After.",
  },
  "404 payment_not_found · claim_not_found": {
    when: "The id doesn't have the shape pay_/clm_ + 64 hex, the transaction didn't come from our account, or it belongs to another app.",
  },
  "409 idempotency_in_progress": {
    when: "Another request with the same Idempotency-Key is still in progress on the server. Includes Retry-After: 2; retry with the same key.",
  },
  "409 no_liquidity": { when: "The testnet DEX can't buy that much test USDC with up to 25 XLM." },
  "422 idempotency_mismatch": {
    when: "You reused an Idempotency-Key with a different body (destination, asset, amount, days or provider). For payments it's compared against the transaction already on testnet.",
  },
  "429 payment_limited": {
    when: "More than 20 payments or claimable balances per hour per app, 40 per IP or 150 in total (counted on Horizon). Includes Retry-After.",
  },
  "429 attempts_limited": {
    when: "More than 60 payment attempts per hour per app or 120 per IP, counting those rejected for destination or trustline. Includes Retry-After.",
  },
  "502 payment_failed": {
    when: "The testnet rejected the payment or the transaction can no longer get in. Retry with the same Idempotency-Key: it never pays twice.",
  },
  "503 database_unavailable": {
    when: "POST /ramp/orders couldn't save the order. Includes Retry-After: 5; retry with the same Idempotency-Key: no second order is created.",
  },
  "503 payment_pending · idempotency_lookup_incomplete · movements_busy · claim_lookup_incomplete": {
    when: "The payment may have gone out and Horizon doesn't show it yet (Retry-After: 30), the key's marker account already exists but Horizon doesn't show its transaction yet (Retry-After: 5, nothing was sent), there are too many payments in progress (Retry-After: 5) or a claimed balance doesn't show yet who claimed it. Retry with the same Idempotency-Key.",
  },
};

/** El endpoint en el idioma pedido. En español devuelve el mismo objeto; en inglés cambia solo los textos (ids,
 *  rutas, campos, ejemplos y respuestas quedan iguales). También acepta un endpoint ya traducido. */
export function localizeEndpoint(ep: Endpoint, lang: Lang): Endpoint {
  if (lang === "es") return ENDPOINTS.find((e) => e.id === ep.id) ?? ep;
  const en = ENDPOINTS_EN[ep.id];
  if (!en) return ep;
  return {
    ...ep,
    title: en.title,
    summary: en.summary,
    params: ep.params.map((p) => ({ ...p, description: en.params?.[p.name] ?? p.description })),
    notes: ep.notes && (en.notes ?? ep.notes),
    body: ep.body && (en.body ?? ep.body),
    response: ep.status === "beta" && en.response !== undefined ? en.response : ep.response,
    extraResponses: ep.extraResponses?.map((r, i) => ({ ...r, title: en.extraResponses?.[i] ?? r.title })),
    tryFields: ep.tryFields?.map((f) => {
      const tf = en.tryFields?.[f.name];
      if (!tf) return f;
      return {
        ...f,
        label: tf.label,
        placeholder: tf.placeholder ?? f.placeholder,
        hint: tf.hint ?? f.hint,
        options: f.options?.map((o) => ({ ...o, label: tf.options?.[o.value] ?? o.label })),
      };
    }),
  };
}

const ENDPOINTS_BY_LANG: Record<Lang, Endpoint[]> = {
  es: ENDPOINTS,
  en: ENDPOINTS.map((e) => localizeEndpoint(e, "en")),
};

/** Todos los endpoints en el idioma de la página (mismo orden e ids en los dos). */
export const endpoints = (lang: Lang): Endpoint[] => ENDPOINTS_BY_LANG[lang];

/** Los grupos de la referencia en el idioma de la página. */
export const groups = (lang: Lang): Group[] =>
  lang === "es" ? GROUPS : GROUPS.map((g) => ({ ...g, ...(GROUPS_EN[g.id] ?? {}) }));

/** La tabla de códigos de error en el idioma de la página (los códigos no cambian, salvo el marcador <field>). */
export const errorCodes = (lang: Lang): typeof ERROR_CODES =>
  lang === "es"
    ? ERROR_CODES
    : ERROR_CODES.map((e) => {
        const en = ERROR_CODES_EN[`${e.http} ${e.code}`];
        return en ? { ...e, code: en.code ?? e.code, when: en.when } : e;
      });

/** Textos en inglés que faltan o no cuadran con el español (para pruebas y para el generador de OpenAPI). */
export function missingEnglish(): string[] {
  const out: string[] = [];
  for (const g of GROUPS) if (!GROUPS_EN[g.id]) out.push(`group ${g.id}`);
  for (const e of ERROR_CODES) if (!ERROR_CODES_EN[`${e.http} ${e.code}`]) out.push(`error ${e.http} ${e.code}`);
  for (const ep of ENDPOINTS) {
    const en = ENDPOINTS_EN[ep.id];
    if (!en) {
      out.push(`endpoint ${ep.id}`);
      continue;
    }
    for (const p of ep.params) if (!en.params?.[p.name]) out.push(`${ep.id} param ${p.name}`);
    if ((ep.notes?.length ?? 0) !== (en.notes?.length ?? 0)) out.push(`${ep.id} notes (${ep.notes?.length ?? 0} vs ${en.notes?.length ?? 0})`);
    if ((ep.extraResponses?.length ?? 0) !== (en.extraResponses?.length ?? 0)) out.push(`${ep.id} extraResponses`);
    if (en.response !== undefined && ep.status !== "beta") out.push(`${ep.id} response (live responses are never translated)`);
    for (const f of ep.tryFields ?? []) {
      const tf = en.tryFields?.[f.name];
      if (!tf) out.push(`${ep.id} tryField ${f.name}`);
      else {
        if (f.placeholder && !tf.placeholder && /[a-záéíóúñ]{3}/i.test(f.placeholder)) out.push(`${ep.id} tryField ${f.name} placeholder`);
        if (f.hint && !tf.hint) out.push(`${ep.id} tryField ${f.name} hint`);
        for (const o of f.options ?? []) if (o.label !== o.value && !tf.options?.[o.value]) out.push(`${ep.id} tryField ${f.name} option ${o.value}`);
      }
    }
  }
  for (const id of Object.keys(ENDPOINTS_EN)) if (!ENDPOINTS.some((e) => e.id === id)) out.push(`extra endpoint ${id}`);
  return out;
}

export function endpointUrl(ep: Pick<Endpoint, "path" | "query">, base = API_BASE) {
  const qs = ep.query ? `?${new URLSearchParams(ep.query).toString()}` : "";
  return `${base}${ep.path}${qs}`;
}

const exampleSendsKey = (ep: Endpoint) => ep.status === "beta" || ep.auth === "secret" || ep.exampleNeedsKey;

export function curlExample(ep: Endpoint) {
  const lines = [`curl${ep.method === "GET" ? "" : ` -X ${ep.method}`} "${endpointUrl(ep)}"`];
  if (exampleSendsKey(ep)) lines.push(`  -H "Authorization: Bearer $MONGLI_SECRET_KEY"`);
  if (ep.idempotent) lines.push(`  -H "Idempotency-Key: $(uuidgen)"`);
  if (ep.body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${JSON.stringify(ep.body)}'`);
  }
  return lines.join(" \\\n");
}

export function tsExample(ep: Endpoint) {
  const headers: string[] = [];
  if (exampleSendsKey(ep)) headers.push(`    Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,`);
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
