/**
 * Mensajes de error en inglés, por código. La API escribe sus mensajes en español; si la petición pide inglés
 * (Accept-Language: en…), handle() cambia `message` por el de esta tabla. El `code` nunca cambia y es lo que debe
 * leer tu código. Los datos variables del mensaje en español (límites, segundos) van también en los encabezados
 * (Retry-After, X-RateLimit-*), así que aquí el texto es fijo. Un código sin entrada conserva su mensaje en español.
 *
 * Solo para el servidor.
 */

export const MENSAJES_EN: Record<string, string> = {
  // Patrocinador de comisiones (/sponsor)
  invalid_sponsor_request: "Send { func, auth }: the host function and 1 to 8 signed authorization entries, as base64 XDR.",
  invalid_xdr: "`func` or `auth` is not valid Soroban XDR.",
  sponsor_refused:
    "The sponsor only pays for deploying a passkey wallet or calling transfer on testnet XLM or USDC, running only the accepted wallet and verifier code.",
  sponsor_wallet_limit: "This wallet already used its sponsored transactions for today. See Retry-After.",
  sponsor_ip_limit: "Too many sponsored transactions from this connection in the last hour. See Retry-After.",
  sponsor_daily_limit: "The sponsor reached its daily beta cap. Try again tomorrow.",
  sponsor_unavailable: "The sponsor account is not available right now. Try again in a minute.",
  simulation_failed: "The transaction simulation failed, so nothing was sent or charged.",
  fee_too_high: "The network fee is above the sponsor's per-transaction cap.",
  sponsored_tx_rejected: "The network rejected the sponsored transaction.",
  sponsored_tx_failed: "The sponsored transaction was included in a ledger but failed.",
  rpc_busy: "The Soroban RPC is busy. Try again in a few seconds.",
  sponsor_low: "The sponsor account is low on test XLM and is refilling. Nothing was sent; try again in a minute.",
  wallet_not_found: "That smart wallet does not exist on testnet yet (is its deployment still pending?). Retry in a few seconds.",

  // Cuerpo y petición
  invalid_json: "The request body is not valid JSON.",
  invalid_body: "The body must be a JSON object.",
  payload_too_large: "The body is too large.",
  unsupported_media_type: "Send the body as JSON (Content-Type: application/json).",
  method_not_allowed: "Method not allowed. See the Allow header.",
  not_found: "That /api/v1 endpoint does not exist. See /openapi.json.",
  not_implemented: "This endpoint is part of the design and is not built yet.",
  cross_site_forbidden: "Call this endpoint from your server (or from Mongli.mou), not from another web page.",
  internal_error: "An unexpected error occurred. Try again.",

  // Llaves
  missing_api_key: "This endpoint needs your secret key: Authorization: Bearer sk_test_….",
  invalid_api_key: "The API key is not valid. Create a new pair with POST /api/v1/keys.",
  expired_api_key: "The API key expired (they last 30 days). Create a new pair with POST /api/v1/keys.",
  publishable_key_not_allowed: "A pk_test key cannot do this: use your sk_test from your server.",
  secret_key_detected: "That looks like a secret key (S…). Never send it: use the public G… address.",
  key_creation_limited: "Too many keys created from this connection in the last hour. See Retry-After.",

  // Límites
  rate_limited: "Too many requests. See Retry-After and the X-RateLimit-* headers.",
  lookups_limited: "Too many status lookups from this connection that reach Horizon. See Retry-After.",
  order_creation_limited: "Too many test orders from this connection. See Retry-After.",
  settlement_limited: "Too many test settlements right now. See Retry-After.",
  payment_limited: "Too many test payments for this app or connection. See Retry-After.",
  attempts_limited: "Too many payment attempts (rejected ones count too). See Retry-After.",
  webhook_test_limited: "Too many test webhooks. See Retry-After.",
  global_limit_unavailable: "We could not check the global limit on Horizon testnet. Retry in a few seconds.",
  movements_busy: "Too many test payments in progress right now. Retry in a few seconds with the same Idempotency-Key.",
  treasury_low: "The Mongli.mou testnet account is running low. Try a smaller amount or try again later.",

  // Montos, activos y cotizaciones
  missing_asset: "The asset field is missing: \"XLM\" or \"USDC\" (test assets).",
  missing_amount: "The amount parameter is missing.",
  invalid_amount: "The amount is not valid. Use a positive number, for example 500.",
  amount_too_low: "The amount is below the minimum.",
  amount_too_high: "The amount is above the maximum.",
  conflicting_amount: "You sent amount and amountMxn with different values. Send only one (both are the peso amount).",
  invalid_asset: "The asset must be USDC or XLM.",
  invalid_source_asset: "The source asset must be MXN, USDC or XLM.",
  invalid_pair: "That currency pair is not supported. Deposits: MXN → USDC or XLM. Withdrawals: USDC or XLM → MXN.",
  fx_unavailable: "We could not get the exchange rate. Try again in a few seconds.",
  dex_unavailable:
    "We could not get a recent XLM/USDC price from Horizon mainnet (it failed, or this server used up its mainnet lookups). See Retry-After.",
  no_liquidity: "The Stellar DEX has no route for that amount right now. Try a smaller amount.",

  // Validación
  invalid_clabe_format: "A CLABE has exactly 18 digits (numbers only).",
  invalid_network: "The network must be testnet or mainnet.",
  invalid_type: "Unknown event type. See the list in the docs.",
  invalid_path: "The URL has an invalid percent-encoding (%XX).",
  invalid_url: "The URL is not valid or points to a private address.",
  invalid_webhook_url: "webhookUrl is not valid or too long. Use a short public https URL.",
  invalid_mode: "Unknown mode.",
  invalid_secret: "The whsec_ secret is not valid.",
  invalid_signature: "The webhook signature does not match.",
  invalid_event: "The event is signed but does not have the fields we expect.",
  invalid_clock_secret: "Only this server's own clock can call this route.",
  event_not_confirmed: "The provider does not show what the event says about the order yet. Send it again.",
  url_scheme: "Webhooks only go to https:// URLs.",
  url_port: "Webhooks only go to port 443 (remove the :port from the URL).",
  url_credentials: "The URL cannot carry a user name or password (user:pass@host).",
  url_numeric_host: "Write the IP in the usual a.b.c.d form or, better, use a domain name.",
  url_host_encoded: "The URL host cannot be percent-encoded.",
  url_internal_host: "Use a full public domain name: that host points to an internal network.",
  url_blocked_ip: "We do not send to that address: it is private, reserved or otherwise blocked.",
  dns_failed: "We could not find that domain in DNS.",
  dns_timeout: "The DNS lookup for that domain did not answer in time.",
  invalid_timestamp: "The webhook timestamp is too old or in the future.",

  // Destinos
  missing_destination: "The destination field is missing (a G… account on Stellar testnet).",
  mainnet_not_supported: "Mongli.mou only moves test money on Stellar testnet: mainnet is not available.",
  invalid_destination: "The destination is not a valid Stellar address for this operation.",
  unsupported_destination: "Only G… accounts are supported for now (C… contracts and M… accounts come later).",
  destination_not_found: "The destination account does not exist on testnet. Fund it with Friendbot and try again.",
  mainnet_account_rejected:
    "The settlement account configured on this server exists on mainnet, so it is not used. This beta only uses testnet-only keys.",
  no_trustline: "The destination account has no authorized trustline to Circle's test USDC.",
  trustline_full: "The destination's USDC trustline has no room for that amount.",

  // Órdenes de la rampa
  missing_token: "The token field is missing (the order token, ord_…).",
  missing_order_token: "The order token is missing. Send it in the X-Order-Token header (or as token in the body or ?token=).",
  invalid_order_token: "The token does not match this order. Use the token you got when you created it.",
  order_not_found: "There is no order with that id (it looks like onr_test_…).",
  order_expired: "The order expired. Create a new one.",
  settlement_pending: "The settlement was sent and Horizon has not confirmed it yet. Retry in a few seconds: it will not pay twice.",
  settlement_failed: "We could not complete the testnet payment. You can retry: it will not pay twice.",
  settlement_lookup_incomplete: "We cannot confirm the settlement on Horizon testnet yet. Retry in a few seconds.",

  // Órdenes que procesa el sandbox de Etherfuse
  invalid_provider: "provider must be self_test (our testnet account pays) or etherfuse_sandbox (Etherfuse delivers).",
  provider_asset_not_supported: "Provider etherfuse_sandbox only supports MXN to USDC deposits.",
  provider_webhook_not_supported: "This server has no database, so it cannot store the events for webhookUrl with provider etherfuse_sandbox. Poll GET /api/v1/ramp/orders/{id} instead.",
  destination_not_registered: "That wallet is not registered in our Etherfuse sandbox account, so Etherfuse cannot deliver to it. Create a test wallet on /rampas or register it with POST /api/v1/ramp/wallets. With provider self_test our own account pays, with no registration.",
  destination_not_ready: "That wallet is registered in the Etherfuse sandbox but cannot receive yet (under review or maintenance).",
  amount_in_use: "Another order is already waiting for a deposit of the same amount. Use a different amount or wait until it expires.",
  missing_address: "The address field is missing (a G… account on Stellar testnet).",
  invalid_address: "The address is not a valid Stellar account: it starts with G and has 56 characters.",
  invalid_wallet_signature: "signature must be the base64 SEP-53 signature of 'Mongli.mou: registrar wallet de prueba <address>', made with that wallet's key.",
  mainnet_wallet_rejected: "That address also exists on Stellar mainnet. Use a wallet created only for testing.",
  wallet_unavailable: "Etherfuse does not allow registering that wallet: another organization holds it or it is disabled. Use a new test wallet.",
  wallet_limit_reached: "Our Etherfuse sandbox account cannot hold more test wallets right now.",
  wallet_registration_limited: "Too many wallet registrations from this connection. See Retry-After.",
  order_not_cancelable: "This order can no longer be canceled: its deposit already arrived or the order already ended.",
  provider_cancel_not_supported: "Only orders with provider etherfuse_sandbox can be canceled. The others expire on their own after 25 minutes.",
  amount_out_of_range: "Etherfuse does not accept that amount for this route. Try a different one.",
  pending_orders_limit: "Too many orders are waiting for their deposit: up to 3 per app (or per connection on our page) and 20 across everyone. See Retry-After.",
  provider_asset_unavailable: "The Etherfuse sandbox no longer offers Circle's test USDC, so we cannot quote or create this order. We do not use another USDC instead.",
  provider_unavailable: "The Etherfuse sandbox did not answer correctly. Try again in a few seconds.",
  provider_rejected: "The Etherfuse sandbox rejected the operation.",
  provider_unexpected_response: "The Etherfuse sandbox answered something we did not expect.",

  // Pagos y saldos reclamables
  missing_idempotency_key: "This endpoint requires an Idempotency-Key header (any string of yours, up to 255 characters).",
  invalid_idempotency_key: "The Idempotency-Key must be 1–255 printable ASCII characters.",
  idempotency_mismatch: "That Idempotency-Key was already used with a different body. Use a new key (a UUID, for example) for a different request.",
  idempotency_in_progress: "Another request with this Idempotency-Key is still running. Wait and retry with the same key.",
  database_unavailable: "We could not save or read the order right now. Retry in a few seconds with the same Idempotency-Key.",
  idempotency_lookup_incomplete: "We could not check that Idempotency-Key on Horizon testnet. Retry in a few seconds with the same key.",
  memo_not_supported:
    "We do not accept a memo yet: the transaction memo holds the idempotency tag (there is no database). It comes in the next phase.",
  use_claims_endpoint: "To send a claimable balance use POST /api/v1/claims.",
  invalid_expires_in_days: "expiresInDays must be a whole number from 1 to 30.",
  payment_pending: "The payment was sent and Horizon has not confirmed it yet. Retry with the same Idempotency-Key: it will not pay twice.",
  payment_failed: "We could not complete the testnet payment. Retry with the same Idempotency-Key: it will not pay twice.",
  payment_not_found: "No payment with that id for this app (it looks like pay_ + 64 hex characters).",
  claim_not_found: "No claimable balance with that id for this app (it looks like clm_ + 64 hex characters).",
  claim_lookup_incomplete: "The balance is no longer on Horizon testnet but we cannot see who claimed it yet. Retry in a few seconds.",

  // Red
  horizon_unavailable: "Horizon testnet did not answer correctly. Try again in a few seconds.",
  horizon_lagging: "Horizon testnet is behind, so we cannot confirm the account state. Try again in a minute.",
  friendbot_unavailable: "Friendbot could not fund the testnet account. Try again in a minute.",
  hot_account_empty: "The Mongli.mou testnet account does not exist yet and Friendbot did not answer. Try again in a minute.",
  not_configured: "This part of the server is not configured.",
};

/** true si la petición prefiere inglés: la etiqueta con mayor q de Accept-Language empieza con «en». */
export function quiereIngles(request: Request): boolean {
  // Nuestras propias páginas reciben el español de siempre y traducen en el navegador según el idioma de la
  // página: el Accept-Language del navegador no dice en qué idioma está la página que llama.
  if (request.headers.get("sec-fetch-site") === "same-origin") return false;
  const h = request.headers.get("accept-language");
  if (!h) return false;
  let mejor = { tag: "", q: -1 };
  for (const parte of h.split(",")) {
    const [tag, ...params] = parte.trim().toLowerCase().split(";");
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    if (tag && Number.isFinite(q) && q > mejor.q) mejor = { tag, q };
  }
  return mejor.tag === "en" || mejor.tag.startsWith("en-");
}

/**
 * El inglés de un error, o null si no hay traducción. Además de la tabla, los códigos que arma readStringField con el
 * nombre del campo (missing_<campo>, invalid_<campo>: email, clabe, curp, rfc, address, url, token…) se traducen con
 * el mismo nombre de campo, solo si el mensaje es el de readStringField (otro invalid_* con su propio texto no).
 */
export function mensajeEn(code: string, message: string): string | null {
  const fijo = MENSAJES_EN[code];
  if (fijo) return fijo;
  const m = /^(missing|invalid)_([a-z][a-z0-9_]*)$/.exec(code);
  if (!m) return null;
  const campo = m[2];
  if (m[1] === "missing" && message.startsWith(`Falta el campo «${campo}»`)) return `The «${campo}» field is missing.`;
  if (m[1] === "invalid" && message.startsWith(`El campo «${campo}» es demasiado largo`)) return `The «${campo}» field is too long.`;
  if (m[1] === "invalid" && message.startsWith(`El campo «${campo}» debe ser texto`)) return `The «${campo}» field must be a string in quotes.`;
  return null;
}

/**
 * Mensaje para la respuesta y su idioma: el inglés si se pidió inglés y hay traducción (la del propio error o la de la
 * tabla); si no, el original en español (y Content-Language dice «es»: nunca «en» con un texto en español).
 */
export function traduccion(request: Request, code: string, message: string, messageEn?: string): { texto: string; idioma: "en" | "es" } {
  const en = quiereIngles(request) ? (messageEn ?? mensajeEn(code, message)) : null;
  return en === null ? { texto: message, idioma: "es" } : { texto: en, idioma: "en" };
}

/** Mensaje para la respuesta: el inglés si se pidió inglés y hay traducción; si no, el original. */
export function mensajePara(request: Request, code: string, message: string, messageEn?: string): string {
  return traduccion(request, code, message, messageEn).texto;
}
