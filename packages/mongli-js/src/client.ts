/**
 * Cliente tipado de la API de Mongli.mou (/api/v1). Solo testnet.
 *
 *   const mongli = new Mongli({ apiKey: process.env.MONGLI_SECRET_KEY });
 *   const orden = await mongli.ramp.orders.create({ amountMxn: "200", destination: "G…" }); // USDC, lo entrega Etherfuse
 *
 * - fetch nativo, sin dependencias.
 * - Montos siempre como texto decimal ("25.00").
 * - Idempotency-Key automática (crypto.randomUUID) en los POST que crean una orden o mueven dinero; puedes pasar la tuya.
 * - Reintentos con espera exponencial ante 429, 5xx, red caída o tiempo agotado (este último una sola vez), y solo si
 *   la petición es segura de repetir: un GET, o uno de esos POST con Idempotency-Key (el servidor solo la respeta en
 *   esos). Ahí también se reintenta 409 idempotency_in_progress, respetando Retry-After.
 * - Tiempo máximo por intento con AbortSignal (130 s en los que llevan Idempotency-Key, 60 s en los demás).
 * - La sk_test nunca debe ir al navegador, a un Web Worker ni a una app (React Native, Expo, Electron): ahí solo acepta pk_test.
 */

import { MongliError, parseErrorBody, WebhookVerificationError, type RateLimitInfo } from "./errors.js";
import type {
  SponsorInfo,
  SponsorSubmitParams,
  SponsoredTransaction,
  Asset,
  Claim,
  ClabeVerification,
  CreateClaimParams,
  CreatedRampOrder,
  CreatePaymentParams,
  CreateRampOrderParams,
  CurpVerification,
  DecimalString,
  EmailVerification,
  EtherfuseQuote,
  EtherfuseQuoteParams,
  KeyPair,
  Me,
  NetworkInfo,
  OfframpQuote,
  OfframpQuoteParams,
  OnrampQuote,
  OnrampQuoteParams,
  Payment,
  Quote,
  RampEvidence,
  RampProvider,
  AllEvidence,
  RampOrder,
  RegisteredRampWallet,
  RegisterRampWalletParams,
  RfcVerification,
  ServiceStatus,
  StellarNetwork,
  StellarVerification,
  WebhookDeliveries,
  WebhookEvent,
  WebhookEventType,
  WebhookSecret,
  WebhookTestResult,
} from "./types.js";
import { verifyWebhook, type VerifyWebhookOptions, type WebhookHeaders, type WebhookPayload } from "./webhooks.js";

export const SDK_VERSION = "0.2.0";
export const DEFAULT_BASE_URL = "https://mongli-mou.vercel.app/api/v1";
export const DEFAULT_TIMEOUT_MS = 60_000;
/**
 * Por omisión en los métodos con Idempotency-Key: el servidor puede tardar ~30 s de ventana de la transacción más
 * 90 s de gracia antes de responder con certeza. Con menos, recibirías `timeout` en vez del resultado.
 */
export const DEFAULT_MOVEMENT_TIMEOUT_MS = 130_000;
/** Lo más que acepta setTimeout (2^31 − 1 ms, ~24.8 días); más se dispara al instante. */
export const MAX_TIMEOUT_MS = 2_147_483_647;
export const DEFAULT_MAX_RETRIES = 2;
/** Un tiempo agotado se reintenta como mucho una vez: cada intento puede durar hasta `timeoutMs`. */
const MAX_TIMEOUT_RETRIES = 1;

export type MongliOptions = {
  /**
   * sk_test_… (servidor) o pk_test_… (navegador; solo identifica tu app).
   * Si no la pasas, en el servidor se lee MONGLI_SECRET_KEY del entorno.
   */
  apiKey?: string | undefined;
  /** Por omisión https://mongli-mou.vercel.app/api/v1. Acepta la raíz del sitio o la ruta /api/v1. */
  baseUrl?: string | undefined;
  /** Tiempo máximo de cada intento, en ms (por omisión 60 000, y 130 000 en los métodos con Idempotency-Key). */
  timeoutMs?: number | undefined;
  /** Reintentos ante 429, 5xx, red caída o tiempo agotado, solo donde repetir es seguro (por omisión 2; 0 los apaga). */
  maxRetries?: number | undefined;
  /** Base de la espera exponencial entre reintentos, en ms (por omisión 500). */
  retryBaseDelayMs?: number | undefined;
  /** Si el servidor pide esperar más que esto (Retry-After), no se reintenta: se lanza el error. Por omisión 30 000 ms. */
  maxRetryDelayMs?: number | undefined;
  /** whsec_… para `mongli.webhooks.verify` (también se puede pasar en cada llamada). */
  webhookSecret?: string | undefined;
  /** fetch propio (pruebas, proxies). Por omisión, el fetch global. */
  fetch?: typeof fetch | undefined;
};

export type RequestOptions = {
  /**
   * Idempotency-Key propia. En `ramp.orders.create`, `ramp.orders.simulateDeposit`, `payments.create` y
   * `claims.create` se genera una si no la pasas. En los demás POST se envía, pero el servidor la ignora y el SDK
   * no reintenta.
   */
  idempotencyKey?: string | undefined;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  signal?: AbortSignal | undefined;
};

type Auth = "none" | "optional" | "secret";

type RequestSpec = {
  method: "GET" | "POST";
  path: string;
  auth: Auth;
  query?: Record<string, string | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  /** El servidor respeta su Idempotency-Key: la lleva aunque no la pases, y se puede repetir. */
  idempotent?: boolean;
  /** Copia el encabezado Idempotent-Replayed al campo `replayed` de la respuesta. */
  readReplayed?: boolean;
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

const clientError = (code: string, message: string, cause?: unknown) => new MongliError({ status: 0, code, message, cause });

/**
 * Código que corre en el dispositivo de otra persona, donde una sk_test se puede copiar: una página (window +
 * document), un Web Worker / Service Worker, una app de React Native o Expo, o la ventana (renderer) de Electron.
 */
function isBrowser(): boolean {
  const g = globalThis as {
    window?: { document?: unknown };
    WorkerGlobalScope?: unknown;
    importScripts?: unknown;
    navigator?: { product?: unknown };
    process?: { type?: unknown; versions?: { electron?: unknown } };
  };
  if (typeof g.window !== "undefined" && typeof g.window?.document !== "undefined") return true;
  if (typeof g.WorkerGlobalScope === "function" && typeof g.importScripts === "function") return true;
  // React Native y Expo: hay window pero no document; el runtime se identifica con navigator.product.
  if (g.navigator?.product === "ReactNative") return true;
  // Electron: la ventana (y su preload) es cliente aunque tenga Node; el proceso principal sí cuenta como servidor.
  if (typeof g.process?.versions?.electron === "string" && g.process.type === "renderer") return true;
  return false;
}

function envKey(): string | undefined {
  if (isBrowser()) return undefined;
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const v = env?.MONGLI_SECRET_KEY?.trim();
  return v ? v : undefined;
}

function normalizeBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw clientError("invalid_base_url", `baseUrl no es una URL válida: «${raw}».`);
  }
  const local =
    url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]" || url.hostname.endsWith(".localhost");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw clientError("insecure_base_url", "baseUrl debe usar https (http solo se permite en localhost): la llave viaja en cada petición.");
  }
  if (url.username || url.password) throw clientError("invalid_base_url", "baseUrl no debe traer usuario ni contraseña.");
  url.search = "";
  url.hash = "";
  let path = url.pathname.replace(/\/+$/, "");
  if (!/\/api\/v1$/.test(path)) path = `${path}/api/v1`;
  return `${url.origin}${path}`;
}

function checkKey(key: string): "secret" | "publishable" {
  if (/^(sk|pk)_live_/.test(key) || /_live_/.test(key.slice(0, 16))) {
    throw clientError(
      "live_key_rejected",
      "Mongli.mou solo funciona en la testnet de Stellar: las llaves *_live_ no existen. Usa una sk_test_ o pk_test_.",
    );
  }
  if (key.startsWith("sk_test_")) return "secret";
  if (key.startsWith("pk_test_")) return "publishable";
  throw clientError("invalid_api_key", "La llave debe empezar con sk_test_ (servidor) o pk_test_ (navegador). Créala en /consola.");
}

/** Igual que el servidor: ASCII visible, con espacios solo en medio, de 1 a 255 caracteres. */
const IDEMPOTENCY_KEY_RE = /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/;
const IDEMPOTENCY_KEY_MAX = 255;

function newIdempotencyKey(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.randomUUID) {
    throw clientError("webcrypto_unavailable", "Este entorno no tiene crypto.randomUUID: pasa tu propia idempotencyKey o usa Node 20 o más reciente.");
  }
  return c.randomUUID();
}

function requireText(value: unknown, field: string, what: string): string {
  if (value === undefined || value === null || value === "") throw clientError(`missing_${field}`, `Falta «${field}» (${what}).`);
  if (typeof value !== "string") throw clientError(`invalid_${field}`, `«${field}» debe ser texto (${what}).`);
  const v = value.trim();
  if (!v) throw clientError(`missing_${field}`, `Falta «${field}» (${what}).`);
  return v;
}

/** Monto decimal en texto, positivo, con hasta `decimals` decimales. */
function requireAmount(value: unknown, field: string, decimals: number, example: string): string {
  if (typeof value === "number") {
    throw clientError(
      "invalid_amount",
      `«${field}» debe ir como texto decimal, por ejemplo "${example}", no como número: así no se pierden centavos.`,
    );
  }
  const v = requireText(value, field, `monto decimal en texto, por ejemplo "${example}"`);
  const re = new RegExp(`^\\d{1,12}(\\.\\d{1,${decimals}})?$`);
  if (!re.test(v)) {
    throw clientError("invalid_amount", `«${field}» debe ser un decimal positivo con hasta ${decimals} decimales, por ejemplo "${example}".`);
  }
  if (!/[1-9]/.test(v)) throw clientError("invalid_amount", `«${field}» debe ser mayor que cero.`);
  return v;
}

function rejectSecretSeed(value: string): void {
  if (/^S[A-Z2-7]{55}$/.test(value.toUpperCase())) {
    throw clientError("secret_key_detected", "Eso es una llave secreta (empieza con S), no una dirección. No la compartas; usa tu dirección pública G.");
  }
}

function requireAsset(value: unknown): Asset {
  const v = typeof value === "string" ? value.trim().toUpperCase() : value;
  if (v !== "USDC" && v !== "XLM") throw clientError("invalid_asset", "El activo debe ser USDC o XLM.");
  return v;
}

function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v);
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, Math.ceil((at - now) / 1000)) : null;
}

function readRateLimit(h: Headers): RateLimitInfo | null {
  const num = (name: string) => {
    const v = h.get(name);
    return v !== null && /^\d+$/.test(v.trim()) ? Number(v) : null;
  };
  const info = { limit: num("x-ratelimit-limit"), remaining: num("x-ratelimit-remaining"), reset: num("x-ratelimit-reset") };
  return info.limit === null && info.remaining === null && info.reset === null ? null : info;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/* ------------------------------------------------------------------ */
/* Cliente                                                             */
/* ------------------------------------------------------------------ */

export class Mongli {
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxRetries: number;

  readonly verify: VerifyResource;
  readonly ramp: RampResource;
  readonly keys: KeysResource;
  readonly webhooks: WebhooksResource;
  readonly payments: PaymentsResource;
  readonly claims: ClaimsResource;
  readonly sponsor: SponsorResource;

  readonly #apiKey: string | undefined;
  readonly #keyKind: "secret" | "publishable" | undefined;
  readonly #fetch: typeof fetch | undefined;
  readonly #retryBaseDelayMs: number;
  readonly #maxRetryDelayMs: number;
  readonly #timeoutExplicit: boolean;

  constructor(options: MongliOptions = {}) {
    const key = options.apiKey?.trim() || envKey();
    if (key) {
      this.#keyKind = checkKey(key);
      if (this.#keyKind === "secret" && isBrowser()) {
        throw clientError(
          "secret_key_in_browser",
          "No uses tu sk_test_ en el navegador ni dentro de una app (React Native, Expo, Electron): cualquiera que abra la página o descompile la app podría copiarla. Llama a Mongli.mou desde tu servidor y, en el cliente, usa solo la pk_test_.",
        );
      }
      this.#apiKey = key;
    }
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL);
    this.timeoutMs = timeout(options.timeoutMs, DEFAULT_TIMEOUT_MS);
    this.#timeoutExplicit = options.timeoutMs !== undefined;
    this.maxRetries = Math.min(10, Math.floor(nonNegative(options.maxRetries, DEFAULT_MAX_RETRIES, "maxRetries")));
    this.#retryBaseDelayMs = nonNegative(options.retryBaseDelayMs, 500, "retryBaseDelayMs");
    this.#maxRetryDelayMs = nonNegative(options.maxRetryDelayMs, 30_000, "maxRetryDelayMs");
    this.#fetch = options.fetch;

    const request = <T>(spec: RequestSpec, opts?: RequestOptions) => this.#request<T>(spec, opts);
    this.verify = new VerifyResource(request);
    this.ramp = new RampResource(request);
    this.keys = new KeysResource(request);
    this.webhooks = new WebhooksResource(request, options.webhookSecret);
    this.payments = new PaymentsResource(request);
    this.claims = new ClaimsResource(request);
    this.sponsor = new SponsorResource(request);
  }

  /** "secret" (sk_test), "publishable" (pk_test) o null si el cliente no tiene llave. */
  get keyKind(): "secret" | "publishable" | null {
    return this.#keyKind ?? null;
  }

  /**
   * Cotización en vivo. Depósito: `{ amount: "500", to: "USDC" }`. Retiro: `{ amount: "25", from: "USDC" }`.
   * Con `provider: "etherfuse_sandbox"`, el precio y la comisión son los de una orden de Etherfuse.
   */
  quote(params: EtherfuseQuoteParams, options?: RequestOptions): Promise<EtherfuseQuote>;
  quote(params: OnrampQuoteParams, options?: RequestOptions): Promise<OnrampQuote>;
  quote(params: OfframpQuoteParams, options?: RequestOptions): Promise<OfframpQuote>;
  /** Con el proveedor en una variable: sirve para los dos, solo de MXN a USDC. */
  quote(params: { amount: DecimalString; to?: "USDC" | undefined; from?: "MXN" | undefined; provider?: RampProvider | undefined }, options?: RequestOptions): Promise<OnrampQuote | EtherfuseQuote>;
  async quote(params: OnrampQuoteParams | EtherfuseQuoteParams | OfframpQuoteParams, options?: RequestOptions): Promise<Quote> {
    const p = (params ?? {}) as { amount?: unknown; to?: unknown; from?: unknown; provider?: unknown };
    const from = p.from === undefined ? "MXN" : typeof p.from === "string" ? p.from.trim().toUpperCase() : p.from;
    const provider = p.provider === undefined ? undefined : requireProvider(p.provider);
    if (from === "MXN") {
      const amount = requireAmount(p.amount, "amount", 2, "500");
      const to = p.to === undefined ? "USDC" : requireAsset(p.to);
      return this.#request<Quote>({ method: "GET", path: "/quote", auth: "optional", query: { amount, to, provider } }, options);
    }
    const asset = requireAsset(from);
    if (provider === "etherfuse_sandbox") throw clientError("provider_asset_not_supported", "El sandbox de Etherfuse solo cotiza depósitos de MXN a USDC.");
    if (p.to !== undefined && p.to !== "MXN") throw clientError("invalid_pair", `Para retirar ${asset} el destino debe ser MXN.`);
    // Igual que el servidor: USDC con hasta 2 decimales, XLM con hasta 7.
    const amount = requireAmount(p.amount, "amount", asset === "USDC" ? 2 : 7, asset === "USDC" ? "25.50" : "250");
    return this.#request<Quote>({ method: "GET", path: "/quote", auth: "optional", query: { from: asset, to: "MXN", amount } }, options);
  }

  /** Salud de Horizon, RPC, Friendbot y tipo de cambio. */
  async status(options?: RequestOptions): Promise<ServiceStatus> {
    return this.#request({ method: "GET", path: "/status", auth: "none" }, options);
  }

  /**
   * Evidencia on-chain completa: liquidaciones de la rampa, pagos y saldos reclamables reales en testnet, y las órdenes
   * que entregó Etherfuse (GET /api/v1/evidence). `limit` de 1 a 200 (por omisión 50).
   */
  async evidence(params: { limit?: number } = {}, options?: RequestOptions): Promise<AllEvidence> {
    const limit = params?.limit;
    if (limit !== undefined && (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 200)) {
      throw clientError("invalid_limit", "«limit» debe ser un número entero entre 1 y 200.");
    }
    return this.#request(
      { method: "GET", path: "/evidence", auth: "none", ...(limit !== undefined ? { query: { limit: String(limit) } } : {}) },
      options,
    );
  }

  /** Último ledger de mainnet y testnet (solo lectura). */
  async network(options?: RequestOptions): Promise<NetworkInfo> {
    return this.#request({ method: "GET", path: "/network", auth: "none" }, options);
  }

  /** Datos de la app dueña de la sk_test. */
  async me(options?: RequestOptions): Promise<Me> {
    return this.#request({ method: "GET", path: "/me", auth: "secret" }, options);
  }

  async #request<T>(spec: RequestSpec, options: RequestOptions = {}): Promise<T> {
    if (spec.auth === "secret") {
      if (!this.#apiKey) {
        throw clientError(
          "missing_api_key",
          "Este endpoint necesita tu sk_test_: new Mongli({ apiKey: process.env.MONGLI_SECRET_KEY }). Créala en /consola.",
        );
      }
      if (this.#keyKind !== "secret") {
        throw clientError("publishable_key_not_allowed", "Este endpoint necesita una sk_test_ (desde tu servidor); la pk_test_ no alcanza.");
      }
    }

    let idempotencyKey: string | undefined;
    if (options.idempotencyKey !== undefined) {
      if (spec.method !== "POST") throw clientError("invalid_idempotency_key", "Idempotency-Key solo aplica a peticiones POST.");
      if (typeof options.idempotencyKey !== "string" || !IDEMPOTENCY_KEY_RE.test(options.idempotencyKey) || options.idempotencyKey.length > IDEMPOTENCY_KEY_MAX) {
        throw clientError("invalid_idempotency_key", "La Idempotency-Key debe tener de 1 a 255 caracteres ASCII visibles (un UUID funciona).");
      }
      idempotencyKey = options.idempotencyKey;
    } else if (spec.idempotent) {
      idempotencyKey = newIdempotencyKey();
    }

    const url = new URL(`${this.baseUrl}${spec.path}`);
    for (const [k, v] of Object.entries(spec.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);

    const headers: Record<string, string> = {
      Accept: "application/json, application/problem+json",
      "X-Mongli-Client": `mongli-js/${SDK_VERSION}`,
      ...spec.headers,
    };
    if (this.#apiKey && spec.auth !== "none") headers.Authorization = `Bearer ${this.#apiKey}`;
    let body: string | undefined;
    if (spec.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(spec.body);
    }
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

    const fallbackTimeout = spec.idempotent && !this.#timeoutExplicit ? Math.max(this.timeoutMs, DEFAULT_MOVEMENT_TIMEOUT_MS) : this.timeoutMs;
    const timeoutMs = timeout(options.timeoutMs, fallbackTimeout);
    const maxRetries = Math.min(10, Math.floor(nonNegative(options.maxRetries, this.maxRetries, "maxRetries")));
    // El servidor solo respeta la llave en los POST marcados: en /keys o /webhooks/test repetir crearía otra llave u otro envío.
    const canRetry = spec.method === "GET" || spec.idempotent === true;
    const fetchImpl = this.#fetch ?? (globalThis.fetch as typeof fetch | undefined);
    if (typeof fetchImpl !== "function") throw clientError("fetch_unavailable", "No hay fetch global: usa Node 20 o más reciente, o pasa `fetch` en las opciones.");

    let timeouts = 0;
    for (let attempt = 1; ; attempt++) {
      let sent: { response: Response; text: string };
      try {
        sent = await this.#send(fetchImpl, url.toString(), { method: spec.method, headers, body }, timeoutMs, options.signal, idempotencyKey, attempt);
      } catch (err) {
        // Sin respuesta (red caída o tiempo agotado) no sabemos si el servidor alcanzó a mover el dinero. Con la MISMA
        // Idempotency-Key repetir es seguro: el servidor devuelve el movimiento original o 409 idempotency_in_progress.
        const code = err instanceof MongliError ? err.code : "";
        const transient = code === "network_error" || (code === "timeout" && timeouts < MAX_TIMEOUT_RETRIES);
        if (!transient || !canRetry || attempt > maxRetries) throw err;
        if (code === "timeout") timeouts++;
        await this.#wait(attempt, null, options.signal, idempotencyKey);
        continue;
      }
      const { response, text } = sent;

      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }

      if (response.ok) {
        if (typeof data !== "object" || data === null) {
          throw new MongliError({
            status: response.status,
            code: "invalid_response",
            message: "La API respondió algo que no es JSON. Revisa baseUrl.",
            idempotencyKey,
            attempts: attempt,
            body: data,
          });
        }
        if (spec.readReplayed) {
          (data as Record<string, unknown>).replayed = response.headers.get("idempotent-replayed")?.trim().toLowerCase() === "true";
        }
        return data as T;
      }

      const parsed = parseErrorBody(response.status, data);
      const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
      const error = new MongliError({
        status: response.status,
        ...parsed,
        retryAfter,
        idempotencyKey,
        rateLimit: readRateLimit(response.headers),
        requestId: response.headers.get("x-request-id"),
        attempts: attempt,
        body: data,
      });

      // 409 idempotency_in_progress: el primer intento con esta llave sigue en curso (por ejemplo, tras un timeout).
      const retryable = response.status === 429 || response.status >= 500 || (response.status === 409 && error.code === "idempotency_in_progress");
      if (!retryable || !canRetry || attempt > maxRetries) throw error;
      // Si el servidor pide esperar minutos u horas (límites por hora), no tiene caso esperar aquí.
      if (retryAfter !== null && retryAfter * 1000 > this.#maxRetryDelayMs) throw error;
      await this.#wait(attempt, retryAfter, options.signal, idempotencyKey);
    }
  }

  /** Espera exponencial con variación aleatoria; si el servidor mandó Retry-After, espera al menos eso. */
  async #wait(attempt: number, retryAfter: number | null, signal: AbortSignal | undefined, idempotencyKey: string | undefined): Promise<void> {
    const backoff = Math.min(this.#maxRetryDelayMs, this.#retryBaseDelayMs * 2 ** (attempt - 1));
    const jittered = backoff * (0.5 + Math.random() * 0.5);
    const wait = retryAfter !== null ? Math.max(retryAfter * 1000, jittered) : jittered;
    try {
      await sleep(wait, signal);
    } catch (cause) {
      throw new MongliError({ status: 0, code: "aborted", message: "Cancelaste la petición.", idempotencyKey, attempts: attempt, cause });
    }
  }

  async #send(
    fetchImpl: typeof fetch,
    url: string,
    init: { method: string; headers: Record<string, string>; body?: string },
    timeoutMs: number,
    signal: AbortSignal | undefined,
    idempotencyKey: string | undefined,
    attempt: number,
  ): Promise<{ response: Response; text: string }> {
    if (signal?.aborted) {
      throw new MongliError({ status: 0, code: "aborted", message: "Cancelaste la petición.", idempotencyKey, attempts: attempt, cause: signal.reason });
    }
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      const response = await fetchImpl(url, { ...init, signal: controller.signal });
      const text = await response.text();
      return { response, text };
    } catch (cause) {
      const retryHint = idempotencyKey ? ` Para reintentar sin duplicar, usa la misma idempotencyKey (${idempotencyKey}).` : "";
      if (timedOut) {
        throw new MongliError({
          status: 0,
          code: "timeout",
          message: `La API no respondió en ${Math.round(timeoutMs / 1000)} s.${retryHint}`,
          idempotencyKey,
          attempts: attempt,
          cause,
        });
      }
      if (signal?.aborted) {
        throw new MongliError({ status: 0, code: "aborted", message: "Cancelaste la petición.", idempotencyKey, attempts: attempt, cause });
      }
      throw new MongliError({
        status: 0,
        code: "network_error",
        message: `No se pudo conectar con la API de Mongli.mou.${retryHint}`,
        idempotencyKey,
        attempts: attempt,
        cause,
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }
}

function timeout(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > MAX_TIMEOUT_MS) {
    throw clientError("invalid_option", `timeoutMs debe ser un número mayor que cero y de hasta ${MAX_TIMEOUT_MS} ms (unos 24 días).`);
  }
  return value;
}

function nonNegative(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw clientError("invalid_option", `${name} debe ser un número de 0 en adelante.`);
  return value;
}

type Requester = <T>(spec: RequestSpec, options?: RequestOptions) => Promise<T>;

/* ------------------------------------------------------------------ */
/* Recursos                                                            */
/* ------------------------------------------------------------------ */

export class VerifyResource {
  constructor(private readonly request: Requester) {}

  /** Sintaxis, MX, desechables y correos de rol. */
  async email(email: string, options?: RequestOptions): Promise<EmailVerification> {
    const v = requireText(email, "email", "correo a verificar");
    return this.request({ method: "POST", path: "/verify/email", auth: "optional", body: { email: v } }, options);
  }

  /** Dígito verificador, banco y plaza de una CLABE de 18 dígitos. */
  async clabe(clabe: string, options?: RequestOptions): Promise<ClabeVerification> {
    const v = requireText(clabe, "clabe", "CLABE de 18 dígitos");
    return this.request({ method: "POST", path: "/verify/clabe", auth: "optional", body: { clabe: v } }, options);
  }

  async rfc(rfc: string, options?: RequestOptions): Promise<RfcVerification> {
    const v = requireText(rfc, "rfc", "RFC de 12 o 13 caracteres");
    return this.request({ method: "POST", path: "/verify/rfc", auth: "optional", body: { rfc: v } }, options);
  }

  async curp(curp: string, options?: RequestOptions): Promise<CurpVerification> {
    const v = requireText(curp, "curp", "CURP de 18 caracteres");
    return this.request({ method: "POST", path: "/verify/curp", auth: "optional", body: { curp: v } }, options);
  }

  /** Dirección G, M o C. Por omisión revisa la testnet (mainnet solo como lectura). */
  async stellar(address: string, params: { network?: StellarNetwork } = {}, options?: RequestOptions): Promise<StellarVerification> {
    const v = requireText(address, "address", "dirección G, M o C");
    // Una semilla S… pegada por error no debe salir de tu proceso.
    rejectSecretSeed(v);
    const network = params.network ?? "testnet";
    if (network !== "testnet" && network !== "mainnet") throw clientError("invalid_network", "La red debe ser «testnet» o «mainnet».");
    return this.request({ method: "POST", path: "/verify/stellar", auth: "optional", body: { address: v, network } }, options);
  }
}

export class RampOrdersResource {
  constructor(private readonly request: Requester) {}

  /**
   * Orden de depósito de PRUEBA: cotización real, SPEI SIMULADO. Guarda `token`: es la única forma de consultarla o
   * liquidarla. Lleva Idempotency-Key automática; si pasas la tuya, repetir la llamada devuelve la misma orden y el mismo
   * token (`replayed: true`) en lugar de crear otra. Con tu sk_test_, la orden y la llave quedan a nombre de tu app.
   * El USDC lo entrega el sandbox de Etherfuse: necesita tu sk_test_ y antes registrar `destination` con
   * `ramp.wallets.register()`. En XLM o con `provider: "self_test"` la llave es opcional.
   */
  async create(params: CreateRampOrderParams, options?: RequestOptions): Promise<CreatedRampOrder> {
    const p = (params ?? {}) as Partial<CreateRampOrderParams>;
    const amountMxn = requireAmount(p.amountMxn, "amountMxn", 2, "500.00");
    const asset = p.asset === undefined ? "USDC" : requireAsset(p.asset);
    const destination = requireText(p.destination, "destination", "cuenta G… de la testnet de Stellar");
    rejectSecretSeed(destination);
    const body: Record<string, unknown> = { amountMxn, asset, destination };
    if (p.provider !== undefined) body.provider = requireProvider(p.provider);
    if (p.webhookUrl !== undefined) body.webhookUrl = requireText(p.webhookUrl, "webhookUrl", "URL https de tu receptor");
    // Con webhookUrl la API exige la sk_test_: el evento se firma con el whsec_ de esa app.
    const auth = p.webhookUrl === undefined ? "optional" : "secret";
    return this.request({ method: "POST", path: "/ramp/orders", auth, body, idempotent: true, readReplayed: true }, options);
  }

  /** Estado al momento: awaiting_deposit · sending · completed · expired (y failed · refunded con Etherfuse). */
  async get(id: string, token: string, options?: RequestOptions): Promise<RampOrder> {
    const orderId = requireText(id, "id", "id de la orden, onr_test_…");
    const t = requireOrderToken(token);
    // El token va en un encabezado, no en la URL: así no queda en registros ni en el historial.
    return this.request(
      { method: "GET", path: `/ramp/orders/${encodeURIComponent(orderId)}`, auth: "none", headers: { "X-Order-Token": t } },
      options,
    );
  }

  /**
   * Simula el SPEI y liquida DE VERDAD en la testnet de Stellar. Es idempotente: repetirlo no paga dos veces y
   * responde con `reused: true`. Lleva Idempotency-Key automática.
   * Con Etherfuse responde `sending`: el hash sale en `get()` unos 2 minutos después.
   */
  async simulateDeposit(id: string, token: string, options?: RequestOptions): Promise<RampOrder> {
    const orderId = requireText(id, "id", "id de la orden, onr_test_…");
    const t = requireOrderToken(token);
    return this.request(
      { method: "POST", path: `/ramp/orders/${encodeURIComponent(orderId)}/simulate-deposit`, auth: "none", body: { token: t }, idempotent: true },
      options,
    );
  }

  /**
   * Cancela una orden de Etherfuse que todavía no tiene depósito, por si su monto estorba a otra (`amount_in_use`).
   * Las de `self_test` no se cancelan: vencen solas a los 25 minutos.
   */
  async cancel(id: string, token: string, options?: RequestOptions): Promise<RampOrder> {
    const orderId = requireText(id, "id", "id de la orden, onr_test_…");
    const t = requireOrderToken(token);
    return this.request({ method: "POST", path: `/ramp/orders/${encodeURIComponent(orderId)}/cancel`, auth: "none", body: { token: t } }, options);
  }
}

/** Texto que firma la wallet (SEP-53) para `ramp.wallets.register()`. Fírmalo tal cual, sin traducirlo. */
export const walletProofText = (address: string): string => `Mongli.mou: registrar wallet de prueba ${address}`;

export class RampWalletsResource {
  constructor(private readonly request: Requester) {}

  /**
   * Registra una wallet de PRUEBA para que el sandbox de Etherfuse pueda entregarle USDC. Se hace una vez por wallet;
   * repetirlo devuelve la misma con `reused: true`. Necesita tu sk_test_.
   *
   *   const signature = Buffer.from(keypair.signMessage(walletProofText(address))).toString("base64"); // @stellar/stellar-sdk
   */
  async register(params: RegisterRampWalletParams, options?: RequestOptions): Promise<RegisteredRampWallet> {
    const p = (params ?? {}) as Partial<RegisterRampWalletParams>;
    const address = requireText(p.address, "address", "cuenta G… de la testnet de Stellar");
    rejectSecretSeed(address);
    const signature = requireText(p.signature, "signature", "firma SEP-53 en base64 de walletProofText(address)");
    // Aquí el error típico es mandar la llave en lugar de la firma.
    rejectSecretSeed(signature);
    return this.request({ method: "POST", path: "/ramp/wallets", auth: "optional", body: { address, signature } }, options);
  }
}

function requireProvider(value: unknown): RampProvider {
  if (value === "etherfuse_sandbox" || value === "self_test") return value;
  throw clientError("invalid_provider", "«provider» debe ser \"etherfuse_sandbox\" o \"self_test\".");
}

function requireOrderToken(token: unknown): string {
  const t = requireText(token, "token", "token de la orden, ord_…");
  if (!t.startsWith("ord_")) throw clientError("invalid_order_token", "El token de la orden empieza con ord_ (lo recibiste al crearla).");
  return t;
}

export class RampResource {
  readonly orders: RampOrdersResource;
  readonly wallets: RampWalletsResource;
  constructor(private readonly request: Requester) {
    this.orders = new RampOrdersResource(request);
    this.wallets = new RampWalletsResource(request);
  }

  /** Liquidaciones que pagó la cuenta de Mongli.mou en testnet. Las de Etherfuse van en `mongli.evidence()`. */
  async evidence(options?: RequestOptions): Promise<RampEvidence> {
    return this.request({ method: "GET", path: "/ramp/evidence", auth: "none" }, options);
  }
}

export class KeysResource {
  constructor(private readonly request: Requester) {}

  /** Crea un par sk_test_ / pk_test_ (5 por hora por IP). No necesita llave. */
  async create(options?: RequestOptions): Promise<KeyPair> {
    return this.request({ method: "POST", path: "/keys", auth: "none" }, options);
  }
}

/**
 * Patrocinador de comisiones de testnet: paga la comisión de desplegar una wallet con passkey o de un
 * `transfer` de XLM/USDC de testnet. No necesita llave. Con smart-account-kit normalmente no lo llamas
 * directo: usa `@mongli-mou/sdk/passkey`, que lo configura como `relayerUrl`.
 */
export class SponsorResource {
  constructor(private readonly request: Requester) {}

  /** Cuenta patrocinadora, qué patrocina y sus límites. */
  async info(options?: RequestOptions): Promise<SponsorInfo> {
    return this.request({ method: "GET", path: "/sponsor", auth: "none" }, options);
  }

  /** Envía `{ func, auth }` ya firmados; la comisión la paga Mongli.mou. No se reintenta solo. */
  async submit(params: SponsorSubmitParams, options?: RequestOptions): Promise<SponsoredTransaction> {
    if (typeof params?.func !== "string" || !Array.isArray(params.auth)) {
      throw clientError("invalid_sponsor_request", "Pasa { func, auth }: la función de host y las autorizaciones firmadas, en XDR base64.");
    }
    return this.request({ method: "POST", path: "/sponsor", auth: "none", body: { func: params.func, auth: params.auth } }, options);
  }
}

export class WebhooksResource {
  constructor(
    private readonly request: Requester,
    private readonly defaultSecret?: string,
  ) {}

  /** Tu whsec_… para verificar firmas. Guárdalo en una variable de entorno. */
  async secret(options?: RequestOptions): Promise<WebhookSecret> {
    return this.request({ method: "GET", path: "/webhooks/secret", auth: "secret" }, options);
  }

  /** Manda un evento de EJEMPLO (simulado) firmado a tu URL https y devuelve los intentos. */
  async test(params: { url: string; type?: WebhookEventType }, options?: RequestOptions): Promise<WebhookTestResult> {
    const p = (params ?? {}) as { url?: unknown; type?: unknown };
    const url = requireText(p.url, "url", "URL https de tu receptor");
    const body: Record<string, unknown> = { url };
    if (p.type !== undefined) body.type = p.type;
    return this.request({ method: "POST", path: "/webhooks/test", auth: "secret", body }, options);
  }

  /** Los eventos ramp.order.* de tus órdenes con `webhookUrl` y cada intento de entrega; con `order`, solo los de esa orden. */
  async deliveries(params: { order?: string | undefined } = {}, options?: RequestOptions): Promise<WebhookDeliveries> {
    const path = params.order === undefined ? "/webhooks/deliveries" : `/webhooks/deliveries?order=${encodeURIComponent(requireText(params.order, "order", "id de la orden, onr_test_…"))}`;
    return this.request({ method: "GET", path, auth: "secret" }, options);
  }

  /**
   * Verifica un webhook entrante (Standard Webhooks v1) y devuelve el evento.
   * `payload` es el cuerpo CRUDO (`await request.text()`); el secreto es tu whsec_….
   */
  async verify<T = WebhookEvent>(payload: WebhookPayload, headers: WebhookHeaders, secret?: string, options?: VerifyWebhookOptions): Promise<T> {
    const s = secret ?? this.defaultSecret;
    if (!s) {
      throw new WebhookVerificationError("invalid_secret", "Falta el secreto del webhook: pásalo en verify(…, secret) o en new Mongli({ webhookSecret }).");
    }
    return verifyWebhook<T>(payload, headers, s, options);
  }
}

function movementBody(p: Partial<CreatePaymentParams & CreateClaimParams>, example: string): Record<string, unknown> {
  const destination = requireText(p.destination, "destination", "cuenta G… de la testnet de Stellar");
  rejectSecretSeed(destination);
  const body: Record<string, unknown> = {
    destination,
    asset: requireAsset(p.asset),
    amount: requireAmount(p.amount, "amount", 7, example),
  };
  if (p.webhookUrl !== undefined) body.webhookUrl = requireText(p.webhookUrl, "webhookUrl", "URL https de tu receptor");
  return body;
}

export class PaymentsResource {
  constructor(private readonly request: Requester) {}

  /**
   * Pago REAL en la testnet de Stellar desde la cuenta de Mongli.mou (sin valor).
   * Lleva Idempotency-Key automática; pasa la tuya para poder reintentar más tarde sin pagar dos veces.
   * `replayed: true` indica que esa llave ya había pagado y no se volvió a pagar.
   */
  async create(params: CreatePaymentParams, options?: RequestOptions): Promise<Payment> {
    const body = movementBody((params ?? {}) as Partial<CreatePaymentParams>, "2.50");
    return this.request({ method: "POST", path: "/payments", auth: "secret", body, idempotent: true, readReplayed: true }, options);
  }

  /** Reconstruye el pago desde Horizon de testnet. Solo ve los pagos de tu app. */
  async get(id: string, options?: RequestOptions): Promise<Payment> {
    const v = requireText(id, "id", "id del pago, pay_…");
    return this.request({ method: "GET", path: `/payments/${encodeURIComponent(v)}`, auth: "secret" }, options);
  }
}

export class ClaimsResource {
  constructor(private readonly request: Requester) {}

  /**
   * Saldo reclamable REAL en la testnet de Stellar: el destino lo reclama con su wallet antes de que venza.
   * Lleva Idempotency-Key automática.
   */
  async create(params: CreateClaimParams, options?: RequestOptions): Promise<Claim> {
    const p = (params ?? {}) as Partial<CreateClaimParams>;
    const body = movementBody(p, "5.00");
    if (p.expiresInDays !== undefined) {
      if (typeof p.expiresInDays !== "number" || !Number.isInteger(p.expiresInDays) || p.expiresInDays < 1 || p.expiresInDays > 30) {
        throw clientError("invalid_expires_in_days", "«expiresInDays» debe ser un número entero de días entre 1 y 30.");
      }
      body.expiresInDays = p.expiresInDays;
    }
    return this.request({ method: "POST", path: "/claims", auth: "secret", body, idempotent: true, readReplayed: true }, options);
  }

  /** Estado del saldo (pending · claimed · expired · reclaimed), leído de Horizon de testnet. */
  async get(id: string, options?: RequestOptions): Promise<Claim> {
    const v = requireText(id, "id", "id del saldo reclamable, clm_…");
    return this.request({ method: "GET", path: `/claims/${encodeURIComponent(v)}`, auth: "secret" }, options);
  }
}
