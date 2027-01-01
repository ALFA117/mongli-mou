/*
 * Sandbox de Etherfuse y Horizon de testnet de mentira, para las pruebas (no es un archivo de pruebas).
 * Las formas de las respuestas y de los errores son las REALES del sandbox (capturadas el 22-dic-2026 con una orden de
 * 100 MXN); los ids, la llave y las cuentas son inventados. Cualquier URL que no se simule lanza.
 */
import type { SettlementDeps } from "../src/lib/server/settlement";

export const ORG = "11111111-2222-4333-8444-555555555555";
export const KEY = `api_sand:llave-de-mentira-0001:${ORG}`;
export const BANK_ID = "aaaaaaaa-0000-4000-8000-000000000001";
export const WALLET_ID = "bbbbbbbb-0000-4000-8000-000000000002";
export const USDC = "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
/** El otro USDC del catálogo real: lo emite Etherfuse y no es el nuestro. */
export const ETHERFUSE_TEST_USDC = "USDC:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4";
export const FUNDING_ACCOUNT = "GAVBH3HAEZDPYJLN3SFTOTXQFF7WTV2SLDQSBNY6DH4PBQVB7D66SFKK";
export const HASH = "c".repeat(64);
export const T0 = Date.parse("2026-12-22T22:35:00.000Z");
const SANDBOX = "https://api.sand.etherfuse.com";
const HORIZON = "https://horizon-testnet.stellar.org";
const MAINNET = "https://horizon.stellar.org";
const RATE = 0.0501294844583559;

type Rec = Record<string, unknown>;
export type FakeOrder = { id: string; status: string; memo: string | null; amount: string; out: string; funding?: string; hash: string | null; extra: Rec; createdAt?: number; /** Consultas que faltan para que un cancel pedido se vea. */ canceling?: number };
type Wallet = { id: string; address: string; /** Consultas que faltan para quedar lista. */ pending: number };
type Call = { method: string; path: string; body: Rec | null; headers: Headers; redirect?: string; signal?: AbortSignal | null };
/** Respuesta forzada: «timeout» = no hubo respuesta; «lands» = sí se procesó pero la respuesta se perdió. */
export type Forced = { match: string; /** Cuántas llamadas iguales deja pasar antes. */ skip?: number; reply: "timeout" | "lands" | { status: number; slug?: string; headers?: Record<string, string>; raw?: string } };

export const problem = (status: number, slug: string, extra: Rec = {}) => ({
  type: `https://docs.etherfuse.com/ramp/v2/errors/${slug}`,
  title: slug,
  status,
  detail: "texto en inglés que no debe llegar a nuestra respuesta",
  instance: "tag:etherfuse.com,2026-08-28:R2-10111/69f9dc8e-873b-4a3c-94b5-d217517cdd9b",
  traceId: "6b2afb2c0000000009d308f7ef4d1d79",
  ...extra,
});

export class FakeEtherfuse {
  now = T0;
  sleeps = 0;
  calls: Call[] = [];
  orders = new Map<string, FakeOrder>();
  quotes = new Map<string, { amount: string; out: string; expiresAt: number }>();
  forced: Forced[] = [];
  /** Cuentas de Horizon: dirección → saldos. */
  accounts = new Map<string, Rec[]>();
  /** Hash de la entrega. Una prueba que cambia lo que dice Horizon usa el suyo: una entrega confirmada se guarda por proceso. */
  hash = HASH;
  /** Quién paga la comisión de esa transacción (la cuenta de fondeo, si la entrega es de Etherfuse). */
  feeAccount = FUNDING_ACCOUNT;
  horizonDown = false;
  bankReady = true;
  walletReady = true;
  maintenance = false;
  /** El depósito entra, pero la orden tarda en mostrar su referencia. */
  slowDeposit = false;
  /** Datos bancarios del depósito. En la orden real capturada no vinieron en ningún estado; en otra sí. */
  bankDetails = false;
  txSuccessful = true;
  /** Lo que ofrece hoy en Stellar. */
  catalog = [ETHERFUSE_TEST_USDC, USDC];
  /** Wallets registradas además de la primera. */
  wallets: Wallet[] = [];
  /** Consultas que tarda en quedar lista una wallet nueva. El sandbox real tarda segundos. */
  walletDelay = 1;
  /** Wallets que ya tiene otra organización. */
  taken = new Set<string>();
  /** Cuentas que también existen en la red principal. */
  mainnet = new Set<string>();
  mainnetDown = false;
  /** Con él se arman los ids nuevos. Contra una base compartida, cada prueba empieza en otro número. */
  seq = 0;

  constructor(readonly wallet: string) {
    this.accounts.set(wallet, [
      { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC.slice(5), balance: "2.4553398", limit: "922337203685.4775807", is_authorized: true },
      { asset_type: "native", balance: "100.0000000" },
    ]);
  }

  deps(env: Record<string, string | undefined> = { ETHERFUSE_API_KEY: KEY }): SettlementDeps {
    return {
      fetch: this.fetch as typeof fetch,
      env: env as NodeJS.ProcessEnv,
      now: () => this.now,
      sleep: async (ms) => {
        this.sleeps++;
        this.now += ms;
      },
      persistSecret: async () => {},
    };
  }

  count(match: string) {
    return this.calls.filter((c) => `${c.method} ${c.path}`.includes(match)).length;
  }

  /** Lo que el sandbox hace solo después del depósito: created → funded → completed. */
  advance(id: string, status: "created" | "funded" | "completed" | "claimable" | "failed" | "canceled" | "refunded" | "sourcingLiquidity", extra: Rec = {}) {
    const o = this.orders.get(id);
    if (!o) throw new Error(`no existe la orden ${id}`);
    o.status = status;
    o.extra = extra;
    if (status === "completed") o.hash = this.hash;
  }

  private json(status: number, body: unknown, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": status >= 400 ? "application/problem+json" : "application/json", ...headers } });
  }

  private view(o: FakeOrder): Rec {
    return {
      id: o.id,
      organizationId: ORG,
      status: o.status,
      memo: o.memo,
      createdAt: new Date(o.createdAt ?? this.now).toISOString(),
      completedAt: o.status === "completed" ? new Date(this.now).toISOString() : null,
      source: { paymentAccountId: BANK_ID, amount: o.amount, amountInFiat: `${o.amount}.000000`, asset: "MXN", rail: "spei", accountLabel: "Mou" },
      destination: { paymentAccountId: WALLET_ID, amount: o.out, asset: USDC, rail: "stellar", accountLabel: "MOU", walletAddressPreview: `${this.wallet.slice(0, 4)}...${this.wallet.slice(-4)}` },
      midMarketRate: "0.0501294845",
      fees: [{ type: "transactionFee", amount: "0.1731619", asset: "CETES-GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4", bps: null }],
      returnedDeposits: [],
      deliveryTransactionId: o.hash,
      ...(o.funding ? { fundingTransactionId: o.funding, fundingProviderReference: o.funding } : {}),
      bankTrackingCode: null,
      fundingInstructions: {
        rail: "spei",
        reference: "1000599",
        ...(!this.bankDetails ? {} : { destination: { expiresAt: null, clabe: "646180000000000000", bankName: "Etherfuse Sandbox Bank", recipientName: "Etherfuse Sandbox" } }),
        fundingDeadline: new Date(this.now + 25 * 60_000).toISOString(),
      },
      claimInstructions: null,
      authorization: null,
      ...o.extra,
    };
  }

  fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const method = init.method ?? "GET";
    if (url.startsWith(HORIZON)) return this.horizon(url.slice(HORIZON.length));
    if (url.startsWith(`${MAINNET}/accounts/`)) {
      if (this.mainnetDown) return new Response("", { status: 503 });
      return new Response("{}", { status: this.mainnet.has(url.slice(-56)) ? 200 : 404 });
    }
    if (!url.startsWith(SANDBOX)) throw new Error(`URL inesperada: ${url}`);
    const path = url.slice(SANDBOX.length);
    const body = init.body ? (JSON.parse(String(init.body)) as Rec) : null;
    const headers = new Headers(init.headers);
    this.calls.push({ method, path, body, headers, redirect: init.redirect, signal: init.signal });
    const i = this.forced.findIndex((f) => `${method} ${path}`.includes(f.match) && !(f.skip && f.skip-- > 0));
    if (i >= 0) {
      const { reply } = this.forced.splice(i, 1)[0];
      if (reply === "lands") await this.route(method, path, body);
      // Así falla fetch de verdad; el mensaje lleva la llave a propósito, para probar que nunca sale de aquí.
      if (reply === "timeout" || reply === "lands") throw Object.assign(new Error(`falló con ${headers.get("authorization")}`), { name: "TimeoutError" });
      if (reply.raw !== undefined) return new Response(reply.raw, { status: reply.status, headers: reply.headers });
      return this.json(reply.status, problem(reply.status, reply.slug ?? "internal-error"), reply.headers);
    }
    if (headers.get("authorization") !== KEY) return this.json(401, problem(401, "unauthorized"));
    return this.route(method, path, body);
  };

  private walletView(w: Wallet): Rec {
    const status = w.pending > 0 ? "pending" : "ready";
    const side = { isDefault: true, status, isUnderMaintenance: this.maintenance };
    return { id: w.id, kind: "wallet", status, label: "prueba", rails: { stellar: { source: side, destination: side } }, details: { kind: "wallet", address: w.address } };
  }

  private async route(method: string, path: string, body: Rec | null): Promise<Response> {
    const org = `/organization/${ORG}`;
    if (method === "GET" && path === "/supported_assets?chain=stellar") {
      return this.json(200, { markets: [], tokens: this.catalog.map((asset) => ({ asset, chain: "stellar", currency: "USD", symbol: asset.split(":")[0], name: "USD Coin" })) });
    }
    if (method === "POST" && path === `${org}/payment_account`) {
      const { address } = body?.accountDetails as { address: string };
      if (this.taken.has(address)) return this.json(409, problem(409, "payment-account-unavailable"));
      const known = this.wallets.find((w) => w.address === address);
      if (known) return this.json(200, this.walletView(known));
      const w = { id: `cccccccc-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, address, pending: this.walletDelay };
      this.wallets.push(w);
      return this.json(201, this.walletView(w));
    }
    const account = new RegExp(`^${org}/payment_account/([0-9a-f-]{36})$`).exec(path);
    if (method === "GET" && account) {
      const w = this.wallets.find((x) => x.id === account[1]);
      if (!w) return this.json(404, problem(404, "not-found"));
      if (w.pending > 0) w.pending--;
      return this.json(200, this.walletView(w));
    }
    if (method === "GET" && path.startsWith(`/orders?organizationId=${ORG}&`)) {
      const q = new URLSearchParams(path.slice(path.indexOf("?")));
      const size = Number(q.get("pageSize"));
      const page = Number(q.get("pageNumber"));
      const all = [...this.orders.values()].reverse().map((o) => this.view(o));
      return this.json(200, { items: all.slice(page * size, (page + 1) * size), totalItems: all.length, pageSize: size, pageNumber: page, totalPages: Math.ceil(all.length / size) });
    }
    if (method === "GET" && path.startsWith(`${org}/payment_accounts?`)) {
      const side = (status: string) => ({ isDefault: true, status, isUnderMaintenance: this.maintenance });
      return this.json(200, {
        items: [
          { id: BANK_ID, kind: "bank", status: "ready", label: "Mou", rails: { spei: { currency: "MXN", source: side(this.bankReady ? "ready" : "pending"), destination: side("ready") } }, details: { kind: "bank", identifierLastFour: "1152" } },
          { id: WALLET_ID, kind: "wallet", status: "ready", label: "MOU", rails: { stellar: { source: side("ready"), destination: side(this.walletReady ? "ready" : "pending") } }, details: { kind: "wallet", address: this.wallet } },
          ...this.wallets.map((w) => this.walletView(w)),
        ],
        totalItems: 2 + this.wallets.length,
        pageSize: 100,
        pageNumber: 0,
        totalPages: 1,
      });
    }
    if (method === "POST" && path === `${org}/quote`) {
      const amount = String(body?.sourceAmount);
      if (Number(amount) > 500) return this.json(400, problem(400, "sandbox-limit-exceeded", { sandboxLimitAmount: "500", sandboxLimitCurrency: "MXN" }));
      const quoteId = `42d1e6c3-d853-453f-ab56-${String(++this.seq).padStart(12, "0")}`;
      const out = (Number(amount) * RATE * 0.998).toFixed(7);
      this.quotes.set(quoteId, { amount, out, expiresAt: this.now + 120_000 });
      return this.json(200, {
        quoteId,
        sourceAmount: amount,
        destinationAmount: out,
        sourceAsset: "MXN",
        destinationAsset: body?.destinationAsset,
        sourceRail: "spei",
        destinationRail: "stellar",
        rateAfterFees: "0.050029224",
        rateBeforeFees: String(RATE),
        midMarketRate: "0.0501294844583559333759099755",
        feeBps: 20,
        feeAmount: (Number(amount) * 0.002).toFixed(2),
        fees: [],
        createdAt: new Date(this.now).toISOString(),
        expiresAt: new Date(this.now + 120_000).toISOString(),
      });
    }
    if (method === "POST" && path === `${org}/order`) {
      const id = String(body?.quoteId);
      const existing = this.orders.get(id);
      if (existing) return this.json(200, this.view(existing));
      const quote = this.quotes.get(id);
      if (!quote || quote.expiresAt <= this.now) return this.json(400, problem(400, "quote-expired"));
      if ([...this.orders.values()].some((o) => o.status === "created" && !o.funding && o.amount === quote.amount)) return this.json(409, problem(409, "pending-order-same-amount"));
      const order: FakeOrder = { id, status: "created", memo: (body?.memo as string) ?? null, amount: quote.amount, out: quote.out, hash: null, extra: {}, createdAt: Date.now() };
      this.orders.set(id, order);
      return this.json(201, this.view(order));
    }
    const m = new RegExp(`^${org}/order/([0-9a-f-]{36})(/fiat_received|/cancel)?$`).exec(path);
    if (m) {
      const order = this.orders.get(m[1]);
      if (!order) return this.json(404, problem(404, "not-found"));
      if (method === "GET" && !m[2]) {
        if (order.canceling !== undefined && order.canceling-- <= 0) this.advance(order.id, "canceled", { cancelReason: "requested" });
        return this.json(200, this.view(order));
      }
      if (method === "POST" && m[2] === "/cancel") {
        if (order.status !== "created" || order.funding) return this.json(409, problem(409, "order-not-cancelable"));
        const before = this.view(order); // el real responde 202 con la orden como estaba, y la cancela segundos después
        order.canceling = 0;
        return this.json(202, before);
      }
      if (method === "POST" && m[2]) {
        // El real responde 200 vacío y deja la orden en «created» unos segundos, ya con la referencia del depósito.
        if (body?.amount === order.amount && !this.slowDeposit) order.funding = `simulated-fiat-received:${order.id}`;
        return new Response("", { status: 200 });
      }
    }
    throw new Error(`Ruta de Etherfuse sin simular: ${method} ${path}`);
  }

  private horizon(path: string): Response {
    if (this.horizonDown) return new Response("", { status: 503 });
    const account = /^\/accounts\/([A-Z0-9]{56})$/.exec(path);
    if (account) {
      const balances = this.accounts.get(account[1]);
      return balances ? this.json(200, { id: account[1], sequence: "1", balances }) : new Response("{}", { status: 404 });
    }
    if (path === `/transactions/${this.hash}`) {
      return this.json(200, { hash: this.hash, successful: this.txSuccessful, ledger: 6391073, created_at: "2026-12-22T22:37:02Z", source_account: "GDBKYZ4X63HIHF7XUGCFTIL4WF7OM6MX7JEF5IANWTOWA26ZPYJJBK4N", fee_account: this.feeAccount });
    }
    throw new Error(`Ruta de Horizon sin simular: ${path}`);
  }
}
