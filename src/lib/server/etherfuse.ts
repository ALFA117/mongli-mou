/**
 * Cliente del SANDBOX de Etherfuse (API v2, https://docs.etherfuse.com): registra wallets de prueba, y cotiza, crea,
 * cancela y consulta órdenes MXN → USDC.
 *
 * - Solo sandbox: el servidor es fijo y una llave que no empiece con «api_sand:» se rechaza (503 not_configured).
 * - La llave (ETHERFUSE_API_KEY) solo sale en el encabezado Authorization, sin «Bearer». No va en errores ni en
 *   registros, y no se siguen redirecciones para que nunca llegue a otro servidor.
 * - Una orden de Etherfuse tiene el mismo id que su cotización, y repetir el POST con esa cotización devuelve la orden
 *   que ya existe: por eso crear una orden se puede reintentar sin duplicarla.
 * - Los errores de Etherfuse (problem+json) se traducen a los nuestros por el final de «type», nunca por su texto.
 * - El USDC lo entrega Etherfuse, no nuestra cuenta de testnet. Su cuenta de fondeo firma el fee bump de cada entrega:
 *   readDelivery() lo revisa en Horizon, porque un hash por sí solo no dice quién mandó el pago.
 *
 * Solo para el servidor. Toda la red pasa por `deps.fetch` (las pruebas simulan Etherfuse y Horizon).
 */

import { cached } from "./cache";
import { ApiError } from "./http";
import type { OrderPayload } from "./orders";
import {
  defaultSettlementDeps,
  hget,
  TESTNET_HORIZON,
  TESTNET_USDC_ISSUER,
  type ConfigFailure,
  type OrderStatus,
  type SettlementDeps,
} from "./settlement";

export const ETHERFUSE_SANDBOX_URL = "https://api.sand.etherfuse.com";
/** Tope del sandbox por cotización con origen en pesos. */
export const ETHERFUSE_SANDBOX_MAX_MXN = 500;
/** El mismo USDC de prueba de Circle de settlement.ts. El sandbox también lista otro «USDC», emitido por Etherfuse. */
export const ETHERFUSE_USDC = `USDC:${TESTNET_USDC_ISSUER}`;
/** Cuenta de fondeo del sandbox: firma el fee bump de las entregas (docs.etherfuse.com/guides/chains/stellar). */
export const ETHERFUSE_FUNDING_ACCOUNT = "GAVBH3HAEZDPYJLN3SFTOTXQFF7WTV2SLDQSBNY6DH4PBQVB7D66SFKK";

const TIMEOUT_MS = 10_000;
const CREATE_ATTEMPTS = 3;
const MAX_ACCOUNT_PAGES = 20;
const PAGE_SIZE = 100;
const RETRY_DELAY_MS = 500;
const CATALOG_TTL_MS = 60 * 60_000;
const PROBLEM_PREFIX = "https://docs.etherfuse.com/ramp/v2/errors/";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export const UUID_RE = new RegExp(`^${UUID}$`);
const KEY_RE = new RegExp(`^api_sand:[A-Za-z0-9_-]+:(${UUID})$`);
const DECIMAL_RE = /^\d+(\.\d+)?$/;
export const HASH_RE = /^[0-9a-f]{64}$/;

/* ------------------------------------------------------------------ */
/* Configuración                                                       */
/* ------------------------------------------------------------------ */

/** El id de la organización es el tercer segmento de la llave (api_sand:<llave>:<organización>): no hace falta otra variable. */
export function readEtherfuseConfig(
  env: Record<string, string | undefined>,
): { ok: true; apiKey: string; organizationId: string } | ConfigFailure {
  const fail = (message: string): ConfigFailure => ({ ok: false, status: 503, code: "not_configured", message });
  const apiKey = env.ETHERFUSE_API_KEY?.trim();
  if (!apiKey) return fail("El sandbox de Etherfuse no está configurado en este servidor (falta ETHERFUSE_API_KEY).");
  const organizationId = KEY_RE.exec(apiKey)?.[1];
  if (!organizationId) return fail("ETHERFUSE_API_KEY no es una llave del sandbox de Etherfuse (api_sand:…). Las de producción no se aceptan.");
  return { ok: true, apiKey, organizationId };
}

/* ------------------------------------------------------------------ */
/* Errores                                                             */
/* ------------------------------------------------------------------ */

/** `slug` es el final de «type» en su problem+json. `ambiguous`: no sabemos si la petición surtió efecto. */
export class EtherfuseError extends ApiError {
  constructor(
    status: number,
    code: string,
    message: string,
    readonly slug: string | null,
    readonly ambiguous: boolean,
    headers?: Record<string, string>,
  ) {
    super(status, code, message, headers);
  }
}

const unavailable = (slug: string | null, ambiguous: boolean, retryAfter = "10") =>
  new EtherfuseError(503, "provider_unavailable", "El sandbox de Etherfuse no respondió bien. Intenta de nuevo en unos segundos.", slug, ambiguous, {
    "Retry-After": retryAfter,
  });

const unexpected = (what: string) =>
  new EtherfuseError(502, "provider_unexpected_response", `El sandbox de Etherfuse respondió algo que no esperábamos (${what}).`, null, false);

function problem(status: number, slug: string | null, retryAfter: string | null): EtherfuseError {
  if (status >= 500) return unavailable(slug, true);
  if (status === 429) return unavailable(slug, false, retryAfter && /^\d{1,5}$/.test(retryAfter) ? retryAfter : "60");
  if (status === 401 || status === 403) {
    return new EtherfuseError(503, "not_configured", "El sandbox de Etherfuse rechazó la llave configurada en este servidor.", slug, false);
  }
  switch (slug) {
    case "pending-order-same-amount":
      return new EtherfuseError(
        409,
        "amount_in_use",
        "Ya hay otra orden esperando un depósito por ese mismo monto. Usa un monto distinto (por ejemplo, un peso más) o espera a que venza.",
        slug,
        false,
      );
    case "payment-account-unavailable":
    case "payment-account-disabled":
      return new EtherfuseError(
        409,
        "wallet_unavailable",
        "Etherfuse no deja registrar esa wallet: otra organización ya la tiene o está desactivada. Usa una wallet de prueba nueva.",
        slug,
        false,
      );
    case "order-not-cancelable":
      return new EtherfuseError(409, "order_not_cancelable", "Esta orden ya no se puede cancelar: su depósito ya llegó o la orden ya terminó.", slug, false);
    case "sandbox-limit-exceeded":
    case "order-limit-exceeded":
    case "volume-limit-exceeded":
      return new EtherfuseError(400, "amount_too_high", "El monto supera el límite del sandbox de Etherfuse.", slug, false);
    case "amount-out-of-range":
      return new EtherfuseError(400, "amount_out_of_range", "Etherfuse no acepta ese monto para esta ruta. Prueba con otro.", slug, false);
    case "quote-unavailable":
    case "under-maintenance":
      return unavailable(slug, false);
    default:
      return new EtherfuseError(502, "provider_rejected", `El sandbox de Etherfuse rechazó la operación (${slug ?? `HTTP ${status}`}).`, slug, false);
  }
}

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

const STATUSES = ["created", "funded", "sourcingLiquidity", "claimable", "completed", "failed", "canceled", "refunded"] as const;
export type EtherfuseStatus = (typeof STATUSES)[number];

export type EtherfuseAccount = { id: string; kind: string; address: string | null; sourceRails: string[]; destinationRails: string[] };

export type EtherfuseQuote = {
  quoteId: string;
  /** USDC netos, ya sin comisiones. */
  destinationAmount: string;
  /** Comisión total en pesos. */
  feeAmount: string;
  feeBps: number;
  /** USDC por peso, a precio medio de mercado. */
  midMarketRate: string;
  createdAt: string;
  expiresAt: string;
};

export type EtherfuseOrder = {
  id: string;
  status: EtherfuseStatus;
  /** El nuestro es «mongli:onr_test_…». Las órdenes hechas a mano en su panel no traen. */
  memo: string | null;
  createdAt: string | null;
  completedAt: string | null;
  sourceAmount: string;
  destinationAmount: string;
  destinationAsset: string | null;
  /** Primeras y últimas 4 letras de la wallet que recibe («GBLQ...WDVJ»). */
  destinationPreview: string | null;
  /** Referencia del depósito: existe desde que Etherfuse lo asocia a la orden, aunque el estado siga en «created». */
  fundingTransactionId: string | null;
  /** Hash de la entrega en testnet. Puede faltar incluso en una orden completada. */
  deliveryHash: string | null;
  payment: { reference: string | null; clabe: string | null; bankName: string | null; beneficiary: string | null };
  cancelReason: string | null;
  failureCode: string | null;
};

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

function decimal(v: unknown, field: string): string {
  const s = str(v);
  if (!s || !DECIMAL_RE.test(s)) throw unexpected(field);
  return s;
}

function uuid(v: unknown, field: string): string {
  const s = str(v);
  if (!s || !UUID_RE.test(s)) throw unexpected(field);
  return s;
}

function parseAccount(raw: unknown): EtherfuseAccount {
  const a = obj(raw);
  const ready = (side: "source" | "destination") =>
    Object.entries(obj(a.rails))
      .filter(([, rail]) => obj(obj(rail)[side]).status === "ready" && obj(obj(rail)[side]).isUnderMaintenance !== true)
      .map(([name]) => name);
  return {
    id: uuid(a.id, "id de la cuenta"),
    kind: str(a.kind) ?? "",
    address: str(obj(a.details).address),
    sourceRails: ready("source"),
    destinationRails: ready("destination"),
  };
}

function parseQuote(raw: unknown): EtherfuseQuote {
  const q = obj(raw);
  if (q.destinationAsset !== ETHERFUSE_USDC) throw unexpected("destinationAsset");
  if (typeof q.feeBps !== "number") throw unexpected("feeBps");
  return {
    quoteId: uuid(q.quoteId, "quoteId"),
    destinationAmount: decimal(q.destinationAmount, "destinationAmount"),
    feeAmount: decimal(q.feeAmount, "feeAmount"),
    feeBps: q.feeBps,
    midMarketRate: decimal(q.midMarketRate, "midMarketRate"),
    createdAt: str(q.createdAt) ?? new Date().toISOString(),
    expiresAt: str(q.expiresAt) ?? new Date(Date.now() + 60_000).toISOString(),
  };
}

function parseOrder(raw: unknown): EtherfuseOrder {
  const o = obj(raw);
  const status = STATUSES.find((s) => s === o.status);
  // Un estado nuevo podría ser final: preferimos fallar que decir «en camino» para siempre.
  if (!status) throw unexpected("status");
  const funding = obj(o.fundingInstructions);
  const bank = obj(funding.destination);
  const hash = str(o.deliveryTransactionId);
  return {
    id: uuid(o.id, "id de la orden"),
    status,
    memo: str(o.memo),
    createdAt: str(o.createdAt),
    completedAt: str(o.completedAt),
    sourceAmount: decimal(obj(o.source).amount, "source.amount"),
    destinationAmount: decimal(obj(o.destination).amount, "destination.amount"),
    destinationAsset: str(obj(o.destination).asset),
    destinationPreview: str(obj(o.destination).walletAddressPreview),
    fundingTransactionId: str(o.fundingTransactionId),
    deliveryHash: hash && HASH_RE.test(hash) ? hash : null,
    payment: { reference: str(funding.reference), clabe: str(bank.clabe), bankName: str(bank.bankName), beneficiary: str(bank.recipientName) },
    cancelReason: str(o.cancelReason),
    failureCode: str(obj(o.failure).code),
  };
}

/* ------------------------------------------------------------------ */
/* Cliente                                                             */
/* ------------------------------------------------------------------ */

export type EtherfuseClient = ReturnType<typeof etherfuseClient>;

/** Lanza 503 not_configured si falta la llave o no es del sandbox. */
export function etherfuseClient(deps: SettlementDeps = defaultSettlementDeps) {
  const cfg = readEtherfuseConfig(deps.env);
  if (!cfg.ok) throw new ApiError(cfg.status, cfg.code, cfg.message);
  const { apiKey } = cfg;
  const org = `/organization/${cfg.organizationId}`;

  async function call(method: "GET" | "POST", path: string, body?: Json): Promise<unknown> {
    let response: Response;
    let text: string;
    try {
      response = await deps.fetch(`${ETHERFUSE_SANDBOX_URL}${path}`, {
        method,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Authorization: apiKey,
          Accept: "application/json",
          "User-Agent": "mongli-mou-api/0.1",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      text = await response.text();
    } catch {
      // El error original no se propaga: puede traer los encabezados de la petición, y ahí va la llave.
      throw unavailable(null, true);
    }
    let data: unknown = null;
    let isJson = true;
    try {
      data = text === "" ? null : JSON.parse(text);
    } catch {
      isJson = false;
    }
    if (!response.ok) {
      const type = str(obj(data).type);
      const slug = type?.startsWith(PROBLEM_PREFIX) ? type.slice(PROBLEM_PREFIX.length).replace(/[^a-z-]/g, "").slice(0, 60) : null;
      const err = problem(response.status, slug, response.headers.get("retry-after"));
      if (err.status >= 500) {
        // Lo que pide el soporte de Etherfuse para rastrear una falla. Nada de la petición.
        const trace = str(obj(data).traceId)?.replace(/[^0-9a-f]/gi, "").slice(0, 32) ?? "-";
        console.error(`[etherfuse] ${method} HTTP ${response.status} ${slug ?? "-"} trace=${trace}`);
      }
      throw err;
    }
    if (!isJson) throw unexpected("no es JSON");
    return data;
  }

  async function getOrder(id: string): Promise<EtherfuseOrder> {
    try {
      return parseOrder(await call("GET", `${org}/order/${encodeURIComponent(id)}`));
    } catch (err) {
      if (!(err instanceof EtherfuseError) || err.slug !== "not-found") throw err;
      throw new EtherfuseError(404, "order_not_found", "Etherfuse no encuentra esta orden en su sandbox.", err.slug, false);
    }
  }

  /** null solo si Etherfuse asegura que no existe. */
  async function findOrder(id: string): Promise<EtherfuseOrder | null> {
    try {
      return await getOrder(id);
    } catch (err) {
      if (err instanceof EtherfuseError && err.code === "order_not_found") return null;
      throw err;
    }
  }

  /**
   * Confirma que Etherfuse todavía entrega el USDC de Circle, por su emisor: el otro «USDC» de su catálogo no lo sustituye.
   * Un «sí» vale una hora; un «no» o una falla se vuelven a preguntar.
   */
  const requireCircleUsdc = () =>
    cached("etherfuse-circle-usdc", CATALOG_TTL_MS, async () => {
      const { tokens } = obj(await call("GET", "/supported_assets?chain=stellar"));
      if (!Array.isArray(tokens)) throw unexpected("tokens");
      if (tokens.some((t) => obj(t).asset === ETHERFUSE_USDC)) return true;
      throw new EtherfuseError(
        503,
        "provider_asset_unavailable",
        "El sandbox de Etherfuse ya no ofrece el USDC de prueba de Circle, así que no podemos cotizar ni crear esta orden. No usamos otro USDC en su lugar.",
        null,
        false,
      );
    });

  return {
    /** Cuentas de nuestra organización: la CLABE de origen y las wallets de destino. */
    async listAccounts(): Promise<EtherfuseAccount[]> {
      const items: EtherfuseAccount[] = [];
      for (let page = 0; page < MAX_ACCOUNT_PAGES; page++) {
        const data = obj(await call("GET", `${org}/payment_accounts?pageSize=${PAGE_SIZE}&pageNumber=${page}`));
        if (!Array.isArray(data.items)) throw unexpected("items");
        items.push(...data.items.map(parseAccount));
        if (!(Number(data.totalPages) > page + 1)) break;
      }
      return items;
    },

    async getAccount(id: string): Promise<EtherfuseAccount> {
      return parseAccount(await call("GET", `${org}/payment_account/${encodeURIComponent(id)}`));
    },

    /**
     * Registra una wallet G… como destino. Repetirlo devuelve la misma cuenta sin cambiarla, así que un intento sin
     * respuesta clara se repite una vez. Registrar no prueba que la wallet sea de quien la manda: eso se revisa antes.
     */
    async registerWallet(address: string): Promise<EtherfuseAccount> {
      const body = {
        kind: "wallet",
        label: `Mongli prueba ${address.slice(0, 4)}…${address.slice(-4)}`,
        accountDetails: { kind: "address", address, chain: "stellar" },
      };
      try {
        return parseAccount(await call("POST", `${org}/payment_account`, body));
      } catch (err) {
        if (!(err instanceof EtherfuseError) || !err.ambiguous) throw err;
        await deps.sleep(RETRY_DELAY_MS);
        return parseAccount(await call("POST", `${org}/payment_account`, body));
      }
    },

    async createQuote(input: { sourceAccountId: string; destinationAccountId: string; amountMxn: string }): Promise<EtherfuseQuote> {
      await requireCircleUsdc();
      return parseQuote(
        await call("POST", `${org}/quote`, {
          source: { type: "stored", id: input.sourceAccountId },
          destination: { type: "stored", id: input.destinationAccountId },
          sourceAmount: input.amountMxn,
          sourceAsset: "MXN",
          destinationAsset: ETHERFUSE_USDC,
        }),
      );
    },

    /**
     * Reintenta si no hubo respuesta clara o si el intento anterior sigue en curso: con la misma cotización no se duplica.
     * Si aun así falla y algún intento pudo surtir efecto, la busca antes de rendirse: una orden creada que nadie
     * conoce ocuparía ese monto hasta que venza (amount_in_use).
     */
    async createOrder(input: { quoteId: string; memo: string }): Promise<EtherfuseOrder> {
      let maybeCreated = false;
      for (let attempt = 1; ; attempt++) {
        try {
          const order = parseOrder(await call("POST", `${org}/order`, { quoteId: input.quoteId, memo: input.memo }));
          // Guardamos la orden con el id de su cotización antes de crearla: si algún día dejan de ser iguales, hay que saberlo.
          if (order.id !== input.quoteId) throw unexpected("id de la orden");
          return order;
        } catch (err) {
          const retry = err instanceof EtherfuseError && (err.ambiguous || err.slug === "conflict");
          maybeCreated ||= retry;
          if (retry && attempt < CREATE_ATTEMPTS) {
            await deps.sleep(RETRY_DELAY_MS);
            continue;
          }
          const existing = maybeCreated ? await findOrder(input.quoteId).catch(() => undefined) : null;
          if (existing) return existing;
          // Ni siquiera se pudo consultar: no se puede asegurar que no exista.
          if (existing === undefined) throw unavailable(null, true);
          throw retry ? unavailable(err.slug, true) : err;
        }
      }
    },

    getOrder,
    findOrder,

    /**
     * Órdenes de nuestra organización, las más nuevas primero. Una que no entendemos (otro tipo de orden, un estado
     * nuevo) se salta en lugar de tirar toda la lista. `complete` es false si quedaron páginas sin leer.
     * Una orden creada mientras se leen recorre a las demás: la que se repite en dos páginas se guarda una vez.
     */
    async listOrders(maxPages: number): Promise<{ orders: EtherfuseOrder[]; complete: boolean }> {
      const orders = new Map<string, EtherfuseOrder>();
      for (let page = 0; page < maxPages; page++) {
        const data = obj(await call("GET", `/orders?organizationId=${cfg.organizationId}&pageSize=${PAGE_SIZE}&pageNumber=${page}`));
        if (!Array.isArray(data.items)) throw unexpected("items");
        for (const raw of data.items) {
          try {
            const order = parseOrder(raw);
            orders.set(order.id, order);
          } catch (err) {
            if (!(err instanceof ApiError)) throw err;
          }
        }
        if (!(Number(data.totalPages) > page + 1)) return { orders: [...orders.values()], complete: true };
      }
      return { orders: [...orders.values()], complete: false };
    },

    /** Pide cancelar una orden sin depósito. Etherfuse la pasa a «canceled» unos segundos después, por su cuenta. */
    async cancelOrder(id: string): Promise<void> {
      await call("POST", `${org}/order/${encodeURIComponent(id)}/cancel`);
    },

    /** Solo existe en el sandbox: avisa que «llegó» el SPEI. Responde vacío y la entrega sigue después, por su cuenta. */
    async simulateDeposit(id: string, amountMxn: string): Promise<void> {
      await call("POST", `${org}/order/${encodeURIComponent(id)}/fiat_received`, { amount: amountMxn });
    },
  };
}

/* ------------------------------------------------------------------ */
/* Cotización                                                          */
/* ------------------------------------------------------------------ */

/** Tope por orden del sandbox. El mínimo (50 MXN) es el de siempre y se revisa en parseQuoteParams(). */
export function requireSandboxAmount(amountMxn: number): void {
  if (amountMxn > ETHERFUSE_SANDBOX_MAX_MXN) {
    throw new ApiError(
      400,
      "amount_too_high",
      `El sandbox de Etherfuse acepta hasta ${ETHERFUSE_SANDBOX_MAX_MXN} MXN por orden. Para un monto mayor usa provider "self_test".`,
      undefined,
      `The Etherfuse sandbox accepts up to ${ETHERFUSE_SANDBOX_MAX_MXN} MXN per order. For a larger amount use provider "self_test".`,
    );
  }
}

/** Nuestra CLABE del sandbox, de donde «salen» los pesos. */
export function sourceBank(accounts: EtherfuseAccount[]): EtherfuseAccount {
  const bank = accounts.find((a) => a.kind === "bank" && a.sourceRails.includes("spei"));
  if (!bank) throw new ApiError(503, "not_configured", "La cuenta del sandbox de Etherfuse no tiene una CLABE lista para recibir depósitos.");
  return bank;
}

export const canReceive = (a: EtherfuseAccount) => a.kind === "wallet" && a.destinationRails.includes("stellar");

/** Pesos por dólar (USDC) y comisión de una cotización de Etherfuse, con los nombres de GET /api/v1/quote. */
export function quoteView(quote: EtherfuseQuote) {
  return {
    fx: { usdMxn: Number((1 / Number(quote.midMarketRate)).toFixed(4)), source: "Etherfuse (sandbox)", at: quote.createdAt },
    fees: { etherfuseBps: quote.feeBps, totalMxn: Number(quote.feeAmount) },
    amountOut: Number(quote.destinationAmount),
    live: true as const,
  };
}

/**
 * Cotización informativa del sandbox para GET /api/v1/quote?provider=etherfuse_sandbox: la orden pide la suya al crearse.
 * Etherfuse cotiza hacia una wallet concreta y aquí todavía no la hay: usa cualquiera de las registradas (el precio no
 * depende de cuál, porque solo registramos wallets con trustline). Con caché, para no pedirle una por visita.
 */
export function sandboxQuote(amountMxn: number, deps: SettlementDeps = defaultSettlementDeps) {
  requireSandboxAmount(amountMxn);
  return cached(`etherfuse-quote:${amountMxn}`, 20_000, async () => {
    const client = etherfuseClient(deps);
    const route = await cached("etherfuse-quote-route", 5 * 60_000, async () => {
      const accounts = await client.listAccounts();
      const wallet = accounts.find(canReceive);
      if (!wallet) throw new ApiError(503, "not_configured", "La cuenta del sandbox de Etherfuse no tiene una wallet lista para cotizar.");
      return { sourceAccountId: sourceBank(accounts).id, destinationAccountId: wallet.id };
    });
    const quote = await client.createQuote({ ...route, amountMxn: String(amountMxn) });
    return {
      ok: true as const,
      direction: "onramp" as const,
      provider: "etherfuse_sandbox" as const,
      amountMxn,
      to: "USDC" as const,
      ...quoteView(quote),
      expiresAt: quote.expiresAt,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Estado y entrega                                                    */
/* ------------------------------------------------------------------ */

/**
 * Estado de Etherfuse → el nuestro. `depositAccepted`: acabamos de simular el depósito y su orden puede tardar en
 * reflejarlo. Una orden «created» con fundingTransactionId ya recibió el depósito (pasa durante unos 10 s).
 */
export function deriveEtherfuseStatus(
  order: Pick<OrderPayload, "exp">,
  remote: Pick<EtherfuseOrder, "status" | "fundingTransactionId" | "cancelReason">,
  nowMs: number,
  depositAccepted = false,
): OrderStatus {
  const overdue = Math.floor(nowMs / 1000) >= order.exp;
  switch (remote.status) {
    case "created":
      if (remote.fundingTransactionId || depositAccepted) return "sending";
      return overdue ? "expired" : "awaiting_deposit";
    case "funded":
    case "sourcingLiquidity":
    case "claimable":
      return "sending";
    case "canceled":
      // «requested»: la cancelamos nosotros antes del depósito. Terminó sin mover nada, igual que si venciera.
      return remote.cancelReason === "fundingDeadlinePassed" || remote.cancelReason === "requested" || (remote.cancelReason === null && overdue)
        ? "expired"
        : "failed";
    case "completed":
    case "failed":
    case "refunded":
      return remote.status;
  }
}

/** Por qué no se completó una orden, con el nombre que le da Etherfuse. */
export const failureReason = (o: EtherfuseOrder) => o.failureCode ?? o.cancelReason ?? o.status;

export type Delivery = {
  ledger: number;
  createdAt: string;
  from: string;
  /** true si la cuenta de fondeo de Etherfuse firmó el fee bump. false en un reclamo hecho por la wallet. */
  signedByEtherfuse: boolean;
};

/** Datos de la entrega en Horizon de testnet; null si todavía no aparece o si Horizon no responde. */
export async function readDelivery(hash: string, deps: SettlementDeps = defaultSettlementDeps): Promise<Delivery | null> {
  type Tx = { successful?: boolean; ledger?: number; created_at?: string; source_account?: string; fee_account?: string };
  try {
    const { data } = await hget<Tx>(deps, `${TESTNET_HORIZON}/transactions/${hash}`);
    if (!data?.successful || !data.ledger || !data.created_at || !data.source_account) return null;
    return {
      ledger: data.ledger,
      createdAt: data.created_at,
      from: data.source_account,
      signedByEtherfuse: data.fee_account === ETHERFUSE_FUNDING_ACCOUNT,
    };
  } catch (err) {
    // La orden ya está completada según Etherfuse: que Horizon falle solo deja estos datos para la siguiente consulta.
    if (err instanceof ApiError) return null;
    throw err;
  }
}

/** Una transacción confirmada no cambia: se busca en Horizon una sola vez por proceso. */
const deliveries = new Map<string, Delivery>();
const MAX_DELIVERIES = 1_000;
export async function findDelivery(hash: string, deps: SettlementDeps = defaultSettlementDeps): Promise<Delivery | null> {
  const known = deliveries.get(hash);
  if (known) return known;
  const found = await readDelivery(hash, deps);
  if (found) {
    if (deliveries.size >= MAX_DELIVERIES) deliveries.delete(deliveries.keys().next().value as string);
    deliveries.set(hash, found);
  }
  return found;
}
