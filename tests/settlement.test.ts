/* Rampa de prueba con liquidación en testnet: token firmado, configuración solo-testnet, topes e idempotencia.
   Sin red: Horizon, Friendbot y mainnet se simulan con un fetch falso. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Asset, Keypair, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { clearCache } from "../src/lib/server/cache";
import { classifyTx } from "../src/lib/server/evidence";
import { ApiError } from "../src/lib/server/http";
import { orderView } from "../src/app/api/v1/ramp/_shared";
import {
  hasRampUnannounced,
  markRampUnannounced,
  noteRampSettleError,
  resetRampUnannounced,
  runSimulateDeposit,
  shouldAnnounceRamp,
  takeRampUnannounced,
  type SimulateDepositDeps,
} from "../src/lib/server/ramp-unannounced";
import {
  createOrder,
  encodeOrderToken,
  orderIdFromMemo,
  orderMemo,
  ORDER_READ_GRACE_MS,
  ORDER_TTL_MS,
  parseCreateOrderBody,
  verifyOrderToken,
  type OrderPayload,
} from "../src/lib/server/orders";
import {
  BUSY_RETRY_MS,
  clearPendingSend,
  deriveOrderStatus,
  findSettlement,
  findSettlementCached,
  hasPendingSend,
  mayHaveSent,
  quotaRefundable,
  SEQ_RETRIES,
  sentNothing,
  SETTLEMENT_HIT_TTL_MS,
  SETTLEMENT_MISS_TTL_MS,
  historyClosedAt,
  isSettling,
  readOrderState,
  getEvidence,
  getHotAccount,
  noteSend,
  planSettlement,
  readSettlementConfig,
  requireGlobalRoom,
  GLOBAL_COUNT_TTL_MS,
  resetSettlementState,
  SEND_WINDOW_MAX_PAGES,
  SEND_WINDOW_MS,
  settlementMarker,
  settleOrder,
  SETTLEMENT_CAPS,
  TESTNET_USDC_ISSUER,
  xlmPlan,
  type HotAccount,
  type Settlement,
  type SettlementDeps,
} from "../src/lib/server/settlement";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const TESTNET = "https://horizon-testnet.stellar.org";
const MAINNET = "https://horizon.stellar.org";

const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();
const SERVER_CODES_FOR_TEST = new Set(["treasury_low", "hot_account_empty", "friendbot_unavailable"]);

function newOrder(over: Partial<OrderPayload> = {}, now = T0) {
  const { payload, token } = createOrder(
    SECRET,
    { amountMxn: 500, asset: "XLM", amountOut: 238.6, xlmPerUsdc: 9.5, usdMxn: 19.76, feesMxn: 3.5, dest: DEST, ...over },
    now,
  );
  return { order: { ...payload, ...over } as OrderPayload, token };
}

/* ------------------------------------------------------------------ */
/* Horizon falso                                                       */
/* ------------------------------------------------------------------ */

type Rec = Record<string, unknown>;

class FakeHorizon {
  now = T0;
  payments: Rec[] = [];
  accounts = new Map<string, { sequence: string; balances: Rec[] }>();
  mainnetAccounts = new Set<string>();
  submits: Transaction[] = [];
  /**
   * Respuestas forzadas para POST /transactions (en orden); vacío = éxito. "503": Horizon ocupado (no entra salvo
   * ambiguousLands503). { tx, ops, bump }: rechazo 400 con esos códigos; bump = otra instancia gastó la secuencia.
   */
  submitPlan: ("ok" | "timeout" | "504" | "503" | { tx: string; ops?: string[]; bump?: boolean })[] = [];
  /** Si true, una transacción que recibió 503 sí entra (caso raro: Horizon respondió 503 pero core la aceptó). */
  ambiguousLands503 = false;
  /** Si true, una transacción con respuesta ambigua sí entra al ledger. */
  ambiguousLands = true;
  landed = new Map<string, number>();
  paths: Rec[] = [];
  ledger = 1000;
  /** Cuentas marcador creadas: cuenta → la transacción que la creó (su primera transacción). */
  markers = new Map<string, Rec>();
  /** Transacciones de ruido (spam entrante) en la historia de la cuenta caliente. */
  noise: Rec[] = [];
  /** Peticiones a /accounts/{id}/transactions (para medir cuánto recorre cada búsqueda). */
  txListRequests = 0;
  /** Atraso de la historia de Horizon: history_latest_ledger_closed_at = now − historyLagMs. */
  historyLagMs = 0;

  /** n transacciones de spam ENTRANTE a la cuenta caliente (otra cuenta de origen, memo cualquiera). */
  addNoise(n: number, at = this.now) {
    const from = Keypair.random().publicKey();
    for (let i = 0; i < n; i++) {
      this.noise.push({ hash: i.toString(16).padStart(64, "9"), source_account: from, memo: `spam ${i}`, memo_type: "text", successful: true, created_at: new Date(at).toISOString() });
    }
  }

  /** Crea una cuenta marcador con la transacción que la creó (como lo vería Horizon). */
  landMarker(marker: string, tx: { hash: string; source: string; memo: string; at?: number }) {
    this.accounts.set(marker, { sequence: "0", balances: [{ asset_type: "native", balance: "1.0000000" }] });
    this.markers.set(marker, {
      hash: tx.hash,
      source_account: tx.source,
      memo: tx.memo,
      memo_type: "text",
      successful: true,
      created_at: new Date(tx.at ?? this.now).toISOString(),
    });
  }

  constructor() {
    this.accounts.set(HOT.publicKey(), { sequence: "100", balances: [{ asset_type: "native", balance: "5000.0000000" }] });
    this.accounts.set(DEST, { sequence: "1", balances: [{ asset_type: "native", balance: "10000.0000000" }] });
  }

  deps(env: NodeJS.ProcessEnv = { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "test" }): SettlementDeps {
    return {
      fetch: this.fetch as typeof fetch,
      env,
      now: () => this.now,
      sleep: async (ms) => {
        this.now += ms;
      },
      persistSecret: async () => {},
    };
  }

  private json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }

  private record(tx: Transaction, hash: string) {
    const op = tx.operations[0] as unknown as Rec;
    const isPath = op.type === "pathPaymentStrictReceive";
    const asset = (isPath ? op.destAsset : op.asset) as Asset;
    this.ledger += 1;
    this.landed.set(hash, this.ledger);
    this.payments.unshift({
      type: isPath ? "path_payment_strict_receive" : "payment",
      created_at: new Date(this.now).toISOString(),
      transaction_hash: hash,
      transaction_successful: true,
      from: tx.source,
      to: op.destination,
      amount: isPath ? op.destAmount : op.amount,
      asset_type: asset.isNative() ? "native" : "credit_alphanum4",
      asset_code: asset.isNative() ? undefined : asset.getCode(),
      asset_issuer: asset.isNative() ? undefined : asset.getIssuer(),
      source_amount: isPath ? "4.0000000" : undefined,
      transaction: { memo: Buffer.from(tx.memo.value as Uint8Array).toString("utf8"), memo_type: "text", ledger: this.ledger, successful: true },
    });
    for (const o of tx.operations.slice(1)) {
      if (o.type === "createAccount") this.landMarker(o.destination, { hash, source: tx.source, memo: Buffer.from(tx.memo.value as Uint8Array).toString("utf8") });
    }
    const acc = this.accounts.get(tx.source);
    if (acc) acc.sequence = String(Number(acc.sequence) + 1);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.startsWith(`${MAINNET}/accounts/`)) {
      const id = url.split("/accounts/")[1];
      return this.mainnetAccounts.has(id) ? this.json(200, { id }) : this.json(404, {});
    }
    if (url.startsWith("https://friendbot.stellar.org")) return this.json(200, {});
    if (!url.startsWith(TESTNET)) throw new Error(`URL inesperada: ${url}`);
    const path = url.slice(TESTNET.length);

    if (path === "/transactions" && init?.method === "POST") {
      const xdr = decodeURIComponent(String(init.body).replace(/^tx=/, ""));
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET) as Transaction;
      this.submits.push(tx);
      const hash = Buffer.from(tx.hash()).toString("hex");
      const mode = this.submitPlan.shift() ?? "ok";
      if (typeof mode === "object") {
        if (mode.bump) {
          const acc = this.accounts.get(tx.source);
          if (acc) acc.sequence = String(Number(acc.sequence) + 1);
        }
        return this.json(400, { extras: { result_codes: { transaction: mode.tx, operations: mode.ops ?? [] } } });
      }
      if (mode === "503") {
        if (this.ambiguousLands503) this.record(tx, hash);
        return this.json(503, { title: "Service Unavailable", extras: { tx_status: "TRY_AGAIN_LATER" } });
      }
      if (mode === "timeout") {
        if (this.ambiguousLands) this.record(tx, hash);
        throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      }
      if (mode === "504") {
        if (this.ambiguousLands) this.record(tx, hash);
        return this.json(504, { title: "Timeout" });
      }
      this.record(tx, hash);
      return this.json(200, { hash, ledger: this.ledger, successful: true });
    }
    let m = /^\/transactions\/([0-9a-f]{64})$/.exec(path);
    if (m) {
      const ledger = this.landed.get(m[1]);
      return ledger ? this.json(200, { hash: m[1], ledger, successful: true }) : this.json(404, {});
    }
    m = /^\/accounts\/([A-Z0-9]{56})\/payments\?/.exec(path);
    if (m) {
      const records = this.payments.filter((p) => p.from === m![1] || p.to === m![1]);
      return this.json(200, { _links: { next: { href: `${TESTNET}/accounts/${m[1]}/payments?cursor=x` } }, _embedded: { records } });
    }
    m = /^\/accounts\/([A-Z0-9]{56})\/transactions\?/.exec(path);
    if (m) {
      this.txListRequests++;
      const id = m[1];
      const q = new URL(url).searchParams;
      const marker = this.markers.get(id);
      if (marker) return this.json(200, { _embedded: { records: [marker] } });
      const seen = new Set<string>();
      const ours = this.payments
        .filter((p) => p.from === id || p.to === id)
        .filter((p) => (seen.has(p.transaction_hash as string) ? false : (seen.add(p.transaction_hash as string), true)))
        .map((p) => {
          const t = (p.transaction ?? {}) as Rec;
          return { hash: p.transaction_hash, source_account: p.from, memo: t.memo, memo_type: t.memo_type, successful: p.transaction_successful !== false && t.successful !== false, created_at: p.created_at };
        });
      const all = [...ours, ...(id === HOT.publicKey() ? this.noise : [])].sort((a, b) => Date.parse(String(b.created_at)) - Date.parse(String(a.created_at)));
      const offset = Number(q.get("cursor") ?? 0);
      const limit = Number(q.get("limit") ?? 10);
      return this.json(200, {
        _links: { next: { href: `${TESTNET}/accounts/${id}/transactions?order=desc&limit=${limit}&cursor=${offset + limit}` } },
        _embedded: { records: all.slice(offset, offset + limit) },
      });
    }
    m = /^\/transactions\/([0-9a-f]{64})\/operations\?/.exec(path);
    if (m) return this.json(200, { _embedded: { records: this.payments.filter((p) => p.transaction_hash === m![1]) } });
    if (path === "/") {
      return this.json(200, { network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(this.now - this.historyLagMs).toISOString() });
    }
    m = /^\/accounts\/([A-Z0-9]{56})$/.exec(path);
    if (m) {
      const acc = this.accounts.get(m[1]);
      return acc ? this.json(200, { id: m[1], ...acc }) : this.json(404, {});
    }
    if (path.startsWith("/paths/strict-receive?")) return this.json(200, { _embedded: { records: this.paths } });
    throw new Error(`Ruta de Horizon no simulada: ${path}`);
  };
}

beforeEach(() => {
  resetSettlementState();
  clearCache();
});

/* ------------------------------------------------------------------ */
/* Token firmado                                                       */
/* ------------------------------------------------------------------ */

describe("Token de orden firmado", () => {
  it("ida y vuelta: conserva monto, activo y destino; mide menos de 320 caracteres", () => {
    const { order, token } = newOrder();
    assert.ok(token.startsWith("ord_"));
    assert.ok(token.length < 320, `token de ${token.length} caracteres`);
    const info = verifyOrderToken(token, SECRET, T0 + 1000);
    assert.equal(info.ok, true);
    if (!info.ok) return;
    assert.equal(info.order.id, order.id);
    assert.equal(info.order.amountMxn, 500);
    assert.equal(info.order.asset, "XLM");
    assert.equal(info.order.dest, DEST);
    assert.equal(info.order.exp - info.order.iat, ORDER_TTL_MS / 1000);
    assert.equal(info.order.clabe, order.clabe, "la CLABE simulada se deriva igual");
    assert.match(info.order.clabe, /^999180\d{12}$/);
    assert.equal(info.expired, false);
  });

  it("rechaza un payload alterado (monto o destino) aunque la firma sea de otro token válido", () => {
    const { token } = newOrder();
    const [body, sig] = token.slice(4).split(".");
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    p.m = 20000;
    const forged = `ord_${Buffer.from(JSON.stringify(p)).toString("base64url")}.${sig}`;
    const r = verifyOrderToken(forged, SECRET, T0);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, "invalid_order_token");

    p.m = 500;
    p.d = Keypair.random().publicKey();
    const r2 = verifyOrderToken(`ord_${Buffer.from(JSON.stringify(p)).toString("base64url")}.${sig}`, SECRET, T0);
    assert.equal(r2.ok, false);
  });

  it("rechaza firma alterada, otro secreto, basura y token vacío", () => {
    const { token } = newOrder();
    const flipped = token.slice(0, -2) + (token.endsWith("AA") ? "BB" : "AA");
    assert.equal(verifyOrderToken(flipped, SECRET, T0).ok, false);
    assert.equal(verifyOrderToken(token, "otro-secreto-de-pruebas-con-mas-de-32-caracteres", T0).ok, false);
    assert.equal(verifyOrderToken("ord_hola.mundo", SECRET, T0).ok, false);
    const empty = verifyOrderToken("", SECRET, T0);
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.equal(empty.code, "missing_order_token");
  });

  it("vencimiento: a los 25 min queda «expired» (solo lectura); pasados 30 días responde 410", () => {
    const { token } = newOrder();
    const at = verifyOrderToken(token, SECRET, T0 + ORDER_TTL_MS + 1000);
    assert.equal(at.ok, true);
    if (at.ok) assert.equal(at.expired, true);
    const late = verifyOrderToken(token, SECRET, T0 + ORDER_TTL_MS + ORDER_READ_GRACE_MS + 1000);
    assert.equal(late.ok, false);
    if (!late.ok) {
      assert.equal(late.status, 410);
      assert.equal(late.code, "order_expired");
    }
  });

  it("rechaza un token firmado con iat en el futuro", () => {
    const { order } = newOrder();
    const future = encodeOrderToken(SECRET, { ...order, iat: Math.floor(T0 / 1000) + 3600 });
    assert.equal(verifyOrderToken(future, SECRET, T0).ok, false);
  });

  it("memo: «mongli:onr_test_…» cabe en 28 bytes y se puede leer de vuelta", () => {
    const { order } = newOrder();
    const memo = orderMemo(order.id);
    assert.ok(Buffer.byteLength(memo) <= 28);
    assert.equal(orderIdFromMemo(memo), order.id);
    assert.equal(orderIdFromMemo("mongli:refill"), null);
    assert.equal(orderIdFromMemo("otra cosa"), null);
  });

  it("valida el cuerpo de POST /ramp/orders", () => {
    assert.deepEqual(parseCreateOrderBody({ amountMxn: 500, asset: "usdc", destination: ` ${DEST.toLowerCase()} ` }), {
      amountMxn: 500,
      asset: "USDC",
      destination: DEST,
    });
    const miss = parseCreateOrderBody({ amountMxn: 500 });
    assert.ok("ok" in miss && miss.code === "missing_destination");
    const contract = parseCreateOrderBody({ amountMxn: 500, destination: "C" + "A".repeat(55) });
    assert.ok("ok" in contract && contract.code === "unsupported_destination");
    const secret = parseCreateOrderBody({ amountMxn: 500, destination: Keypair.random().secret() });
    assert.ok("ok" in secret && secret.code === "secret_key_detected");
    assert.ok("ok" in secret && !secret.message.includes("S"+"B"), "no repite la llave");
    const decimals = parseCreateOrderBody({ amountMxn: 500.123, destination: DEST });
    assert.ok("ok" in decimals && decimals.code === "invalid_amount");
    // Centavos que en binario no son exactos (64.01 * 100 = 6400.999…) siguen siendo válidos.
    for (const amountMxn of [64.01, 64.07, "1250.10"]) {
      assert.ok(!("ok" in parseCreateOrderBody({ amountMxn, destination: DEST })), `acepta ${amountMxn}`);
    }
    const asset = parseCreateOrderBody({ amountMxn: 500, asset: "BTC", destination: DEST });
    assert.ok("ok" in asset && asset.code === "invalid_asset");
  });
});

/* ------------------------------------------------------------------ */
/* Configuración: solo testnet                                         */
/* ------------------------------------------------------------------ */

describe("Configuración de la cuenta caliente (solo testnet)", () => {
  it("rechaza la passphrase y el Horizon de mainnet", () => {
    const pub = readSettlementConfig({ MONGLI_TESTNET_SECRET: HOT.secret(), MONGLI_STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC });
    assert.equal(pub.ok, false);
    if (!pub.ok) assert.equal(pub.code, "not_configured");
    const hz = readSettlementConfig({ MONGLI_TESTNET_SECRET: HOT.secret(), MONGLI_STELLAR_HORIZON_URL: MAINNET });
    assert.equal(hz.ok, false);
  });

  it("acepta la configuración de testnet explícita o por omisión", () => {
    const ok = readSettlementConfig({
      MONGLI_TESTNET_SECRET: HOT.secret(),
      MONGLI_STELLAR_NETWORK_PASSPHRASE: "Test SDF Network ; September 2015",
      MONGLI_STELLAR_HORIZON_URL: `${TESTNET}/`,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.publicKey, HOT.publicKey());
  });

  it("rechaza una llave que no es S… y avisa si falta", () => {
    const bad = readSettlementConfig({ MONGLI_TESTNET_SECRET: HOT.publicKey() });
    assert.equal(bad.ok, false);
    const missing = readSettlementConfig({});
    assert.equal(missing.ok, false);
    assert.ok("missing" in missing && missing.missing);
  });

  it("en producción sin llave responde 503 not_configured (no genera una)", async () => {
    const h = new FakeHorizon();
    await assert.rejects(getHotAccount(h.deps({ NODE_ENV: "production" })), (e: unknown) => e instanceof ApiError && e.status === 503 && e.code === "not_configured");
  });

  it("en desarrollo sin llave genera una, la fondea y la guarda (sin devolverla)", async () => {
    const h = new FakeHorizon();
    const env: NodeJS.ProcessEnv = { NODE_ENV: "development" };
    let saved = "";
    const hot = await getHotAccount({ ...h.deps(env), persistSecret: async (s) => void (saved = s) });
    assert.equal(hot.generated, true);
    assert.match(saved, /^S[A-Z2-7]{55}$/);
    assert.equal(env.MONGLI_TESTNET_SECRET, saved);
    assert.equal(Keypair.fromSecret(saved).publicKey(), hot.publicKey);
  });

  it("rechaza una llave cuya cuenta existe en mainnet", async () => {
    const h = new FakeHorizon();
    h.mainnetAccounts.add(HOT.publicKey());
    await assert.rejects(getHotAccount(h.deps()), (e: unknown) => e instanceof ApiError && e.code === "mainnet_account_rejected");
  });
});

/* ------------------------------------------------------------------ */
/* Plan y topes                                                        */
/* ------------------------------------------------------------------ */

const hotOf = (): HotAccount => ({
  secret: HOT.secret(),
  publicKey: HOT.publicKey(),
  horizon: TESTNET,
  passphrase: Networks.TESTNET,
  generated: false,
});

describe("Plan de liquidación y topes", () => {
  it("XLM: nunca pasa de 50 XLM de prueba", () => {
    const p = xlmPlan({ asset: "XLM", amountOut: 238.6, xlmPerUsdc: null }, "asset_xlm");
    assert.equal(p.amount, "50.0000000");
    assert.equal(p.capped, true);
    const small = xlmPlan({ asset: "XLM", amountOut: 12.3456, xlmPerUsdc: null }, "asset_xlm");
    assert.equal(small.amount, "12.3456000");
    assert.equal(small.capped, false);
  });

  it("USDC sin trustline → XLM de prueba con equivalencia simbólica y tope", async () => {
    const h = new FakeHorizon();
    const dest = { id: DEST, sequence: "1", balances: [{ asset_type: "native", balance: "100" }] };
    const p = await planSettlement({ asset: "USDC", amountOut: 3, xlmPerUsdc: 9.5 }, dest, hotOf(), h.deps());
    assert.equal(p.asset, "XLM");
    assert.equal(p.fallback, "no_trustline");
    assert.equal(p.amount, "28.5000000");
  });

  it("USDC con trustline y liquidez → path payment, tope de 25 USDC", async () => {
    const h = new FakeHorizon();
    h.paths = [{ source_asset_type: "native", source_amount: "10.0000000", path: [] }];
    const dest = {
      id: DEST,
      sequence: "1",
      balances: [
        { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: TESTNET_USDC_ISSUER, balance: "0", limit: "922337203685.4775807" },
        { asset_type: "native", balance: "100" },
      ],
    };
    const p = await planSettlement({ asset: "USDC", amountOut: 99.99, xlmPerUsdc: 9.5 }, dest, hotOf(), h.deps());
    assert.equal(p.asset, "USDC");
    assert.equal(p.amount, String(SETTLEMENT_CAPS.USDC.toFixed(2)));
    assert.equal(p.capped, true);
    if (p.asset === "USDC") assert.equal(p.sendMax, "10.5000000");
  });

  it("USDC con trustline pero sin liquidez razonable (más de 50 XLM) → XLM", async () => {
    const h = new FakeHorizon();
    h.paths = [{ source_asset_type: "native", source_amount: "900.0000000", path: [] }];
    const dest = {
      id: DEST,
      sequence: "1",
      balances: [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: TESTNET_USDC_ISSUER, balance: "0", limit: "1000" }],
    };
    const p = await planSettlement({ asset: "USDC", amountOut: 10, xlmPerUsdc: 9.5 }, dest, hotOf(), h.deps());
    assert.equal(p.asset, "XLM");
    assert.equal(p.fallback, "no_liquidity");
  });
});

/* ------------------------------------------------------------------ */
/* Idempotencia                                                        */
/* ------------------------------------------------------------------ */

describe("Liquidación idempotente por memo", () => {
  it("paga una vez; la segunda llamada devuelve el mismo hash sin enviar otra transacción", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    assert.equal(first.reused, false);
    assert.equal(first.settlement.amount, "50.0000000");
    assert.equal(first.settlement.memo, orderMemo(order.id));
    assert.equal(h.submits.length, 1);

    const second = await settleOrder(order, h.deps());
    assert.equal(second.reused, true);
    assert.equal(second.settlement.hash, first.settlement.hash);
    assert.equal(h.submits.length, 1, "no hubo segundo pago");
  });

  const paidElsewhere = (h: FakeHorizon, order: OrderPayload, withMarker: boolean) => {
    h.payments.push({
      type: "payment",
      created_at: new Date(T0 + 1000).toISOString(),
      transaction_hash: "a".repeat(64),
      transaction_successful: true,
      from: HOT.publicKey(),
      to: DEST,
      amount: "50.0000000",
      asset_type: "native",
      transaction: { memo: orderMemo(order.id), memo_type: "text", ledger: 7, successful: true },
    });
    if (withMarker) h.landMarker(settlementMarker(HOT.secret(), order.id), { hash: "a".repeat(64), source: HOT.publicKey(), memo: orderMemo(order.id), at: T0 + 1000 });
  };

  it("un pago que ya está en Horizon (otra instancia, con su cuenta marcador) no se repite", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    assert.equal(order.v, 2);
    paidElsewhere(h, order, true);
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, true);
    assert.equal(r.settlement.hash, "a".repeat(64));
    assert.equal(h.submits.length, 0);
  });

  it("token v1 (anterior al marcador): un pago sin marcador se sigue encontrando por su memo en la historia", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder({ v: 1 });
    paidElsewhere(h, order, false);
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, true);
    assert.equal(r.settlement.hash, "a".repeat(64));
    assert.equal(h.submits.length, 0);
  });

  it("cada liquidación crea la cuenta marcador de su orden en la MISMA transacción (al final, 1 XLM)", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    await settleOrder(order, h.deps());
    const ops = h.submits[0].operations;
    assert.equal(ops.length, 2);
    const last = ops[1];
    assert.equal(last.type, "createAccount");
    if (last.type === "createAccount") {
      assert.equal(last.destination, settlementMarker(HOT.secret(), order.id));
      assert.equal(last.startingBalance, "1.0000000");
    }
    // La evidencia (/evidencia) sigue reconociendo la liquidación con el marcador al final.
    const hash = Buffer.from(h.submits[0].hash()).toString("hex");
    const item = classifyTx(
      { hash, created_at: new Date(T0).toISOString(), source_account: HOT.publicKey(), successful: true, memo_type: "text", memo: orderMemo(order.id), envelope_xdr: h.submits[0].toXDR() },
      HOT.publicKey(),
    );
    assert.equal(item?.type, "ramp");
    assert.equal(item?.id, order.id);
    assert.equal(item?.amount, "50.0000000");
    // Determinista por orden, distinto entre órdenes y sin el secreto no se puede calcular.
    assert.notEqual(settlementMarker(HOT.secret(), newOrder().order.id), last.type === "createAccount" ? last.destination : "");
    assert.notEqual(settlementMarker(Keypair.random().secret(), order.id), settlementMarker(HOT.secret(), order.id));
  });

  it("doble clic simultáneo: un solo envío", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const [a, b, c] = await Promise.all([settleOrder(order, h.deps()), settleOrder(order, h.deps()), settleOrder(order, h.deps())]);
    assert.equal(a.settlement.hash, b.settlement.hash);
    assert.equal(b.settlement.hash, c.settlement.hash);
    assert.equal(h.submits.length, 1);
  });

  it("respuesta ambigua (504) que sí entró: confirma por hash y no reenvía", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["504"];
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(h.submits.length, 1);
    assert.equal(r.settlement.hash, Buffer.from(h.submits[0].hash()).toString("hex"));
  });

  it("timeout que NO entró: espera a que cierre la ventana y falla sin pagar; el reintento paga una sola vez", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["timeout"];
    h.ambiguousLands = false;
    const { order } = newOrder();
    await assert.rejects(settleOrder(order, h.deps()), (e: unknown) => e instanceof ApiError && e.code === "settlement_failed");
    assert.ok(h.now > T0 + 30_000, "esperó a que venciera la ventana de 30 s");
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false);
    assert.equal(h.payments.filter((p) => (p.transaction as Rec).memo === orderMemo(order.id)).length, 1);
  });

  it("findSettlement ignora pagos de otras cuentas, fallidos o con otro memo", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const base = { type: "payment", created_at: new Date(T0).toISOString(), to: DEST, amount: "1.0000000", asset_type: "native" };
    h.payments.push(
      { ...base, transaction_hash: "b".repeat(64), from: Keypair.random().publicKey(), transaction: { memo: orderMemo(order.id), memo_type: "text" } },
      { ...base, transaction_hash: "c".repeat(64), from: HOT.publicKey(), transaction_successful: false, transaction: { memo: orderMemo(order.id), memo_type: "text" } },
      { ...base, transaction_hash: "d".repeat(64), from: HOT.publicKey(), transaction: { memo: "mongli:onr_test_otraorden2345", memo_type: "text" } },
    );
    assert.equal(await findSettlement(order, hotOf(), h.deps()), null);
  });

  it("evidencia: cuenta solo liquidaciones nuestras y suma por activo", async () => {
    const h = new FakeHorizon();
    await settleOrder(newOrder().order, h.deps());
    await settleOrder(newOrder({ amountOut: 10 }).order, h.deps());
    const e = await getEvidence(25, h.deps());
    assert.equal(e.total, 2);
    assert.equal(e.totals.XLM, "60.0000000");
    assert.equal(e.account, HOT.publicKey());
    assert.ok(e.items[0].explorerUrl.startsWith("https://stellar.expert/explorer/testnet/tx/"));
  });
});

describe("Idempotencia con historia larga: más de 2,000 transacciones de ruido", () => {
  const isApi = (code: string, status: number) => (e: unknown) => e instanceof ApiError && e.code === code && e.status === status;

  it("orden pagada y luego 2,500 transacciones de spam entrante: el reintento la encuentra por su marcador y no paga otra vez", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    h.now += 60_000;
    h.addNoise(2_500); // 13 páginas de 200 más nuevas que el pago: antes, 503 settlement_lookup_incomplete
    resetSettlementState(); // otra instancia: sin candado ni memoria
    h.txListRequests = 0;

    const again = await settleOrder(order, h.deps());
    assert.equal(again.reused, true);
    assert.equal(again.settlement.hash, first.settlement.hash);
    assert.equal(h.submits.length, 1, "no hubo segundo pago");
    // La consulta de estado tampoco recorre la historia: una sola lectura (la primera transacción del marcador).
    h.txListRequests = 0;
    const s = await findSettlement(order, hotOf(), h.deps());
    assert.equal(s?.hash, first.settlement.hash);
    assert.equal(h.txListRequests, 1);
  });

  it("orden nueva con 2,500 transacciones de historia (anteriores a la ventana de una hora): liquida sin recorrer la historia", async () => {
    const h = new FakeHorizon();
    h.addNoise(2_500, T0 - 2 * 60 * 60_000);
    const { order } = newOrder();
    h.txListRequests = 0;
    assert.equal(await findSettlement(order, hotOf(), h.deps()), null, "v2 sin marcador = no pagada, sin recorrer");
    assert.equal(h.txListRequests, 0);
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false);
    assert.equal(h.submits.length, 1);
    assert.equal(h.txListRequests, 1, "solo la primera página para el tope global por hora");
  });

  it("token v1 con la misma historia: la búsqueda anterior sigue fallando CERRADA (503) y no paga dos veces", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder({ v: 1 });
    // Pagado por el código anterior (sin marcador) y escondido debajo de 2,500 transacciones de spam.
    h.payments.push({
      type: "payment",
      created_at: new Date(T0 + 1000).toISOString(),
      transaction_hash: "a".repeat(64),
      transaction_successful: true,
      from: HOT.publicKey(),
      to: DEST,
      amount: "50.0000000",
      asset_type: "native",
      transaction: { memo: orderMemo(order.id), memo_type: "text", ledger: 7, successful: true },
    });
    h.now += 60_000;
    h.addNoise(2_500);
    await assert.rejects(findSettlement(order, hotOf(), h.deps()), isApi("settlement_lookup_incomplete", 503));
    await assert.rejects(settleOrder(order, h.deps()), isApi("settlement_lookup_incomplete", 503));
    assert.equal(h.submits.length, 0);
  });

  it("el marcador existe pero Horizon no muestra nuestra transacción: 503 sin pagar (falla cerrada)", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.landMarker(settlementMarker(HOT.secret(), order.id), { hash: "f".repeat(64), source: Keypair.random().publicKey(), memo: "otra cosa" });
    await assert.rejects(settleOrder(order, h.deps()), isApi("settlement_lookup_incomplete", 503));
    assert.equal(h.submits.length, 0);
  });
});

describe("Tope global por hora contado en Horizon (todas las instancias)", () => {
  const isApi = (code: string, status: number) => (e: unknown) => e instanceof ApiError && e.code === code && e.status === status;

  it("con tope 3: la cuarta liquidación da 429 settlement_limited aunque sea otra instancia; pasada la hora, vuelve a haber cupo", async () => {
    const h = new FakeHorizon();
    for (let i = 0; i < 3; i++) {
      await settleOrder(newOrder({}, h.now).order, h.deps(), 3);
      h.now += 60_000;
      resetSettlementState(); // cada liquidación en una instancia distinta: el conteo sale de Horizon, no de la memoria
    }
    const fourth = newOrder({}, h.now).order;
    await assert.rejects(settleOrder(fourth, h.deps(), 3), (e: unknown) => {
      assert.ok(isApi("settlement_limited", 429)(e));
      assert.match((e as Error).message, /3 liquidaciones de prueba por hora/);
      // La primera salió en T0: hay cupo cuando cumple una hora (T0 + 60 min; ahora es T0 + 3 min).
      assert.equal((e as ApiError).headers?.["Retry-After"], String(57 * 60));
      return true;
    });
    assert.equal(h.submits.length, 3);
    h.now = T0 + SEND_WINDOW_MS + 1;
    const late = newOrder({}, h.now).order;
    await settleOrder(late, h.deps(), 3);
    assert.equal(h.submits.length, 4);
  });

  it("los pagos y saldos reclamables no cuentan contra el tope de la rampa (y al revés)", async () => {
    const h = new FakeHorizon();
    await settleOrder(newOrder().order, h.deps(), 1);
    // Otra liquidación ya no cabe (tope 1) …
    await assert.rejects(settleOrder(newOrder().order, h.deps(), 1), isApi("settlement_limited", 429));
    // … pero el tope de pagos no ve esa liquidación.
    await requireGlobalRoom("movement", 1, h.deps(), hotOf());
  });

  it("Horizon caído al contar: 503 global_limit_unavailable y no se envía nada", async () => {
    const h = new FakeHorizon();
    const orig = h.fetch;
    h.fetch = async (input, init) => {
      if (String(input).includes(`/accounts/${HOT.publicKey()}/transactions`)) return new Response("{}", { status: 502 });
      return orig(input, init);
    };
    await assert.rejects(settleOrder(newOrder().order, h.deps()), (e: unknown) => {
      assert.ok(isApi("global_limit_unavailable", 503)(e));
      assert.equal((e as ApiError).headers?.["Retry-After"], "30");
      return true;
    });
    assert.equal(h.submits.length, 0);
  });

  it(`spam entrante en la última hora que no cabe en ${SEND_WINDOW_MAX_PAGES} páginas: no bloquea el servicio y sigue contando lo visto`, async () => {
    const h = new FakeHorizon();
    // Otra instancia liquidó hace un momento; el spam es más viejo que ese envío, así que sí aparece en la primera página.
    h.addNoise(SEND_WINDOW_MAX_PAGES * 200 + 50, h.now - 60_000);
    await settleOrder(newOrder().order, h.deps(), 5);
    assert.equal(h.submits.length, 1);
    assert.ok(h.txListRequests <= SEND_WINDOW_MAX_PAGES, "recorre como mucho SEND_WINDOW_MAX_PAGES páginas");
    resetSettlementState(); // esta instancia no sabe nada en memoria: el envío sale de lo que leyó en Horizon
    h.now += 1_000;
    await assert.rejects(settleOrder(newOrder({}, h.now).order, h.deps(), 1), isApi("settlement_limited", 429));
    assert.equal(h.submits.length, 1);
  });

  it(`reutiliza la lectura de Horizon ${GLOBAL_COUNT_TTL_MS / 1000} s, suma los envíos nuevos de esta instancia y no los cuenta dos veces`, async () => {
    const h = new FakeHorizon();
    await settleOrder(newOrder().order, h.deps(), 3);
    const lecturas = h.txListRequests;
    h.now += 1_000;
    await settleOrder(newOrder({}, h.now).order, h.deps(), 3);
    h.now += 1_000;
    await assert.rejects(settleOrder(newOrder({}, h.now).order, h.deps(), 2), isApi("settlement_limited", 429));
    assert.equal(h.submits.length, 2);
    assert.equal(h.txListRequests, lecturas, "dentro del TTL no vuelve a recorrer la historia para el tope");
    h.now += GLOBAL_COUNT_TTL_MS;
    // Pasado el TTL vuelve a leer Horizon: ve los 2 envíos y no los suma otra vez desde la memoria (2 < 3 → pasa).
    await settleOrder(newOrder({}, h.now).order, h.deps(), 3);
    assert.ok(h.txListRequests > lecturas, "pasado el TTL vuelve a leer Horizon");
    assert.equal(h.submits.length, 3);
  });

  it("cuenta también los envíos de esta instancia que Horizon todavía no muestra", async () => {
    const h = new FakeHorizon();
    noteSend("ramp", "1".repeat(64), h.now - 1_000);
    noteSend("ramp", "2".repeat(64), h.now - SEND_WINDOW_MS - 1); // fuera de la ventana
    await assert.rejects(requireGlobalRoom("ramp", 1, h.deps(), hotOf()), isApi("settlement_limited", 429));
    await requireGlobalRoom("ramp", 2, h.deps(), hotOf());
  });
});

describe("Estado derivado", () => {
  it("usa los nombres de ramp_orders.status", () => {
    const { order } = newOrder();
    const expMs = order.exp * 1000;
    assert.equal(deriveOrderStatus(order, null, false, T0), "awaiting_deposit");
    assert.equal(deriveOrderStatus(order, null, true, T0), "sending");
    // «expired» solo cuando Horizon ingirió un ledger cerrado DESPUÉS de exp: un pago que entró justo antes puede aparecer.
    assert.equal(deriveOrderStatus(order, null, false, expMs), "awaiting_deposit", "sin lectura de Horizon no es definitivo");
    assert.equal(deriveOrderStatus(order, null, false, expMs + 600_000, expMs), "awaiting_deposit", "Horizon justo en exp");
    assert.equal(deriveOrderStatus(order, null, false, expMs + 600_000, expMs - 300_000), "awaiting_deposit", "Horizon atrasado 15 min");
    assert.equal(deriveOrderStatus(order, null, false, expMs + 1_000, expMs + 1), "expired");
    assert.equal(deriveOrderStatus(order, null, false, expMs - 1, expMs + 1), "awaiting_deposit", "antes de exp nunca vence");
    const s = { orderId: order.id, memo: "", hash: "e".repeat(64), ledger: 1, createdAt: "", to: DEST, asset: "XLM" as const, amount: "1", sourceAmountXlm: null, explorerUrl: "" };
    assert.equal(deriveOrderStatus(order, s, false, expMs + 600_000, expMs + 600_000), "completed");
  });

  it("depositAccepted: true solo esperando el SPEI y antes de exp; el texto ya no dice «Esperando el SPEI»", () => {
    const { order } = newOrder();
    const expMs = order.exp * 1000;
    const hot = hotOf();
    const before = orderView(order, "awaiting_deposit", hot, null, null, {}, expMs - 1);
    assert.equal(before.depositAccepted, true);
    assert.match(before.statusText, /Esperando el SPEI/);
    const after = orderView(order, "awaiting_deposit", hot, null, null, {}, expMs);
    assert.equal(after.status, "awaiting_deposit");
    assert.equal(after.depositAccepted, false);
    assert.equal(after.expiresAt, new Date(expMs).toISOString());
    assert.match(after.statusText, /ya no acepta el depósito/);
    assert.equal(orderView(order, "sending", hot, null, null, {}, T0).depositAccepted, false);
    assert.equal(orderView(order, "expired", hot, null, null, {}, expMs + 60_000).depositAccepted, false);
  });
});

describe("concurrencia-5 · una orden vencida no pasa a «completed»", () => {
  const isExpired = (e: unknown) => e instanceof ApiError && e.status === 410 && e.code === "order_expired";

  it("la transacción nunca vale después de exp: maxTime se recorta al vencimiento", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000 - 10_000; // faltan 10 s (la ventana normal es de 30 s)
    await settleOrder(order, h.deps());
    assert.equal(h.submits.length, 1);
    assert.equal(Number(h.submits[0].timeBounds?.maxTime), order.exp);
  });

  it("con tiempo de sobra la ventana sigue siendo de 30 s", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    await settleOrder(order, h.deps());
    assert.equal(Number(h.submits[0].timeBounds?.maxTime), Math.floor(T0 / 1000) + 30);
  });

  it("si vence mientras espera su turno, no firma nada y responde 410 order_expired", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000;
    await assert.rejects(settleOrder(order, h.deps()), isExpired);
    assert.equal(h.submits.length, 0);
    h.now += 10_000; // Horizon ya ingirió ledgers cerrados después de exp
    assert.equal((await readOrderState(order, hotOf(), h.deps(), false)).status, "expired");
  });

  it("una vencida que ya se había pagado sigue respondiendo su liquidación (completed)", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    h.now = order.exp * 1000 + 60_000;
    resetSettlementState();
    const again = await settleOrder(order, h.deps());
    assert.equal(again.reused, true);
    assert.equal(again.settlement.hash, first.settlement.hash);
  });

  it("tx_too_late con la orden ya vencida: 410 order_expired, sin reintentar", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000 - 2_000;
    const base = h.deps();
    let posts = 0;
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === `${TESTNET}/transactions` && init?.method === "POST") {
          posts++;
          h.now = order.exp * 1000 + 3_000; // el ledger cerró después del vencimiento
          return new Response(JSON.stringify({ extras: { result_codes: { transaction: "tx_too_late" } } }), { status: 400 });
        }
        return base.fetch(input, init);
      }) as typeof fetch,
    };
    await assert.rejects(settleOrder(order, deps), isExpired);
    assert.equal(posts, 1);
  });

  it("DIN-H3 · tx_too_late a 6 s del vencimiento (la red ya no la acepta): 410 y no un 502 «puedes reintentar»", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000 - 6_000;
    const base = h.deps();
    let posts = 0;
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === `${TESTNET}/transactions` && init?.method === "POST") {
          posts++;
          return new Response(JSON.stringify({ extras: { result_codes: { transaction: "tx_too_late" } } }), { status: 400 });
        }
        return base.fetch(input, init);
      }) as typeof fetch,
    };
    await assert.rejects(settleOrder(order, deps), isExpired);
    assert.equal(posts, 1);
  });
});

describe("concurrencia-5 · «expired» espera a que Horizon pase exp (no a un margen fijo)", () => {
  /** Liquida antes de exp y esconde el pago, como si Horizon todavía no hubiera ingerido ese ledger. */
  async function paidButNotIngested() {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const expMs = order.exp * 1000;
    h.now = expMs - 5_000;
    await settleOrder(order, h.deps()); // entró en un ledger cerrado antes de exp
    const marker = settlementMarker(HOT.secret(), order.id);
    const saved = { marker: h.markers.get(marker), account: h.accounts.get(marker), payments: [...h.payments] };
    h.markers.delete(marker);
    h.accounts.delete(marker);
    h.payments = [];
    resetSettlementState();
    const catchUp = () => {
      h.markers.set(marker, saved.marker as Rec);
      h.accounts.set(marker, saved.account as { sequence: string; balances: Rec[] });
      h.payments = saved.payments;
      h.historyLagMs = 0;
    };
    return { h, order, expMs, catchUp };
  }

  it("con Horizon atrasado más de 45 s, GET no dice «expired» y después «completed»: sigue en awaiting_deposit", async () => {
    const { h, order, expMs, catchUp } = await paidButNotIngested();
    h.now = expMs + 60_000; // pasaron 60 s de exp (el margen fijo anterior era de 45 s)
    h.historyLagMs = 70_000; // Horizon va en exp − 10 s
    const lagging = await readOrderState(order, hotOf(), h.deps(), false);
    assert.equal(lagging.status, "awaiting_deposit");
    assert.equal(lagging.settlement, null);
    h.now = expMs + 120_000;
    catchUp();
    const caught = await readOrderState(order, hotOf(), h.deps(), false);
    assert.equal(caught.status, "completed");
    assert.ok(caught.settlement?.hash);
  });

  it("si Horizon no informa su último ledger, tampoco responde «expired»", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000 + 10 * 60_000;
    const base = h.deps();
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) =>
        String(input) === `${TESTNET}/` ? new Response("{}", { status: 503 }) : base.fetch(input, init)) as typeof fetch,
    };
    assert.equal((await readOrderState(order, hotOf(), deps, false)).status, "awaiting_deposit");
    assert.equal((await readOrderState(order, hotOf(), h.deps(), false)).status, "expired");
  });

  it("lee hasta dónde llegó Horizon ANTES de buscar el marcador", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.now = order.exp * 1000 + 60_000;
    const base = h.deps();
    const seen: string[] = [];
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        const path = String(input).slice(TESTNET.length);
        seen.push(path === "/" ? "history" : path.startsWith("/accounts/") ? "marker" : path);
        return base.fetch(input, init);
      }) as typeof fetch,
    };
    assert.equal((await readOrderState(order, hotOf(), deps, false)).status, "expired");
    assert.deepEqual(seen.slice(0, 2), ["history", "marker"]);
  });

  it("antes de exp no consulta la historia; enviando responde sending sin consultar nada", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    let roots = 0;
    const base = h.deps();
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === `${TESTNET}/`) roots++;
        return base.fetch(input, init);
      }) as typeof fetch,
    };
    assert.equal((await readOrderState(order, hotOf(), deps, false)).status, "awaiting_deposit");
    assert.equal(roots, 0);
    assert.deepEqual(await readOrderState(order, hotOf(), deps, true), { status: "sending", settlement: null });
  });
});

describe("concurrencia-6 · ramp.order.completed no se pierde tras un envío ambiguo", () => {
  beforeEach(() => resetRampUnannounced());
  const pending = new ApiError(503, "settlement_pending", "Enviamos el pago pero Horizon todavía no lo confirma.");

  it("503 settlement_pending y luego el reintento la encuentra (reused): el webhook sale una sola vez", () => {
    noteRampSettleError("onr_test_a", pending, true);
    assert.equal(shouldAnnounceRamp("onr_test_a", true), true, "primer reintento: anuncia");
    assert.equal(shouldAnnounceRamp("onr_test_a", true), false, "los siguientes no reenvían");
  });

  it("sin envío ambiguo, una orden ya liquidada no reenvía; la primera liquidación siempre anuncia", () => {
    assert.equal(shouldAnnounceRamp("onr_test_b", true), false);
    assert.equal(shouldAnnounceRamp("onr_test_b", false), true);
  });

  it("la primera liquidación consume la marca (no se anuncia dos veces)", () => {
    noteRampSettleError("onr_test_c", pending, true);
    assert.equal(shouldAnnounceRamp("onr_test_c", false), true);
    assert.equal(shouldAnnounceRamp("onr_test_c", true), false);
  });

  it("solo marca errores en los que el pago pudo salir, y solo si la orden tiene webhook", () => {
    noteRampSettleError("onr_test_d", new ApiError(502, "settlement_failed", "no entró"), true);
    noteRampSettleError("onr_test_e", new ApiError(429, "settlement_limited", "tope"), true);
    noteRampSettleError("onr_test_f", pending, false);
    noteRampSettleError("onr_test_g", new Error("otra cosa"), true);
    for (const id of ["onr_test_d", "onr_test_e", "onr_test_f", "onr_test_g"]) assert.equal(shouldAnnounceRamp(id, true), false, id);
  });

  it("tope de memoria: descarta las más viejas", () => {
    for (let i = 0; i <= 1_000; i++) markRampUnannounced(`onr_test_${i}`);
    assert.equal(takeRampUnannounced("onr_test_0"), false);
    assert.equal(takeRampUnannounced("onr_test_1000"), true);
  });

});

describe("simulate-deposit · decisión de la ruta (runSimulateDeposit)", () => {
  beforeEach(() => resetRampUnannounced());
  const pendingErr = () => new ApiError(503, "settlement_pending", "Enviamos el pago pero Horizon todavía no lo confirma.", { "Retry-After": "30" });
  const isCode = (code: string, status: number) => (e: unknown) => e instanceof ApiError && e.code === code && e.status === status;
  const fakeSettlement = (orderId: string): Settlement => ({
    orderId,
    memo: orderMemo(orderId),
    hash: "a".repeat(64),
    ledger: 7,
    createdAt: new Date(T0).toISOString(),
    to: DEST,
    asset: "XLM",
    amount: "1.0000000",
    sourceAmountXlm: null,
    explorerUrl: "",
  });

  /** Dependencias simuladas que registran el orden de las llamadas y el cupo por IP. */
  function stub(over: Partial<SimulateDepositDeps> = {}) {
    const log: string[] = [];
    const limit = { taken: 0, released: 0 };
    const deps: SimulateDepositDeps = {
      now: () => T0,
      findSettlement: async () => {
        log.push("find");
        return null;
      },
      historyClosedAt: async () => {
        log.push("history");
        return T0;
      },
      isSettling: () => false,
      hasPendingSend: () => false,
      settleOrder: async (o) => ({ settlement: fakeSettlement(o.id), reused: false, plan: null }),
      takeLimit: () => {
        limit.taken++;
        return () => {
          limit.released++;
        };
      },
      ...over,
    };
    return { deps, log, limit };
  }

  it("vencida sin envío ambiguo: 410 order_expired sin leer la historia ni gastar cupo", async () => {
    const { order } = newOrder();
    const { deps, log, limit } = stub();
    await assert.rejects(runSimulateDeposit(order, true, deps), isCode("order_expired", 410));
    assert.deepEqual(log, ["find"]);
    assert.equal(limit.taken, 0);
  });

  it("vencida con la marca de webhook: 503 settlement_pending con Retry-After mientras Horizon no pase exp", async () => {
    const { order } = newOrder({ webhookUrl: "https://hooks.example.com/r", app: "app_rampa" });
    const expMs = order.exp * 1000;
    markRampUnannounced(order.id);
    let closed = expMs - 10_000;
    const { deps, log } = stub({
      historyClosedAt: async () => {
        log.push("history");
        return closed;
      },
    });
    await assert.rejects(
      runSimulateDeposit(order, true, deps),
      (e: unknown) => isCode("settlement_pending", 503)(e) && (e as ApiError).headers?.["Retry-After"] === "30",
    );
    assert.deepEqual(log, ["history", "find"], "la historia se lee ANTES de buscar el pago");
    assert.equal(hasRampUnannounced(order.id), true, "la marca sigue para el siguiente reintento");
    // Horizon ya pasó exp y no hay pago: ahora sí es definitivo, y la marca se descarta.
    closed = expMs + 1;
    await assert.rejects(runSimulateDeposit(order, true, deps), isCode("order_expired", 410));
    assert.equal(hasRampUnannounced(order.id), false);
  });

  it("vencida con un envío pendiente de settleOnce (sin webhook) también espera a Horizon; si Horizon no responde, 503", async () => {
    const { order } = newOrder();
    const { deps } = stub({ hasPendingSend: (id) => id === order.id, historyClosedAt: async () => Promise.reject(new Error("caído")) });
    await assert.rejects(runSimulateDeposit(order, true, deps), isCode("settlement_pending", 503));
  });

  it("un clic que llega mientras el envío sigue en curso se une a él aunque la orden haya vencido", async () => {
    const { order } = newOrder();
    const { deps, limit } = stub({ isSettling: () => true });
    const out = await runSimulateDeposit(order, true, deps);
    assert.equal(out.reused, true);
    assert.equal(out.speiAt, null);
    assert.equal(limit.taken, 0);
  });

  it("si settleOrder responde 410 (venció en la cola o tx_too_late) devuelve el cupo por IP; si pudo salir, no", async () => {
    const { order } = newOrder();
    for (const [err, released] of [
      [new ApiError(410, "order_expired", "venció"), 1],
      [new ApiError(429, "settlement_limited", "tope global"), 1],
      [new ApiError(503, "global_limit_unavailable", "no se pudo contar"), 1],
      [pendingErr(), 0],
      [new ApiError(502, "settlement_failed", "rechazada"), 0],
    ] as const) {
      const { deps, limit } = stub({ settleOrder: async () => Promise.reject(err) });
      await assert.rejects(runSimulateDeposit(order, false, deps), isCode(err.code, err.status));
      assert.equal(limit.taken, 1, err.code);
      assert.equal(limit.released, released, err.code);
    }
  });

  it("primera liquidación: anuncia, con speiAt; ya liquidada: no reenvía ni gasta cupo", async () => {
    const { order } = newOrder();
    const first = stub();
    const out = await runSimulateDeposit(order, false, first.deps);
    assert.equal(out.announce, true);
    assert.equal(out.reused, false);
    assert.equal(out.speiAt, new Date(T0).toISOString());
    const again = stub({ findSettlement: async (o) => fakeSettlement(o.id) });
    const reused = await runSimulateDeposit(order, false, again.deps);
    assert.equal(reused.announce, false);
    assert.equal(again.limit.taken, 0);
  });

  it("integración: envío ambiguo justo antes de exp con Horizon atrasado → tras exp 503 (no 410) → al ponerse al día, completed y webhook una vez", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder({ webhookUrl: "https://hooks.example.com/r", app: "app_rampa" });
    const expMs = order.exp * 1000;
    const marker = settlementMarker(HOT.secret(), order.id);
    h.now = expMs - 20_000;
    h.submitPlan = ["timeout"]; // la transacción sí entra (ambiguousLands), pero Horizon tarda en mostrarla
    let lagging = false;
    const base = h.deps();
    const deps: SettlementDeps = {
      ...base,
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === `${TESTNET}/transactions` && init?.method === "POST") {
          lagging = true;
          h.historyLagMs = 10 * 60_000;
        } else if (lagging && (/\/transactions\/[0-9a-f]{64}$/.test(url) || url === `${TESTNET}/accounts/${marker}`)) {
          return new Response("{}", { status: 404 });
        }
        return base.fetch(input, init);
      }) as typeof fetch,
    };
    const routeDeps = (): SimulateDepositDeps => ({
      now: () => h.now,
      findSettlement: (o) => findSettlement(o, hotOf(), deps),
      historyClosedAt: () => historyClosedAt(deps, TESTNET),
      isSettling,
      hasPendingSend,
      settleOrder: (o) => settleOrder(o, deps),
      takeLimit: () => () => {},
    });
    const expired = () => h.now >= expMs;

    await assert.rejects(runSimulateDeposit(order, expired(), routeDeps()), isCode("settlement_pending", 503));
    assert.ok(h.now > expMs, "la espera del envío ambiguo terminó después de exp");
    assert.equal(hasPendingSend(order.id), true);
    assert.equal(hasRampUnannounced(order.id), true);

    // Reintento después de exp con Horizon todavía atrasado: antes era un 410 terminal y el webhook se perdía.
    await assert.rejects(runSimulateDeposit(order, expired(), routeDeps()), isCode("settlement_pending", 503));
    assert.equal((await readOrderState(order, hotOf(), deps, false)).status, "awaiting_deposit");

    // Horizon se pone al día: aparece el pago (entró en un ledger cerrado antes de exp).
    lagging = false;
    h.historyLagMs = 0;
    const found = await runSimulateDeposit(order, expired(), routeDeps());
    assert.equal(found.reused, true);
    assert.equal(found.announce, true, "el webhook marcado sale ahora");
    assert.equal((await runSimulateDeposit(order, expired(), routeDeps())).announce, false, "y una sola vez");
    assert.equal((await readOrderState(order, hotOf(), deps, false)).status, "completed");
    assert.equal(h.submits.length, 1, "nunca se pagó dos veces");
  });
});

/* ------------------------------------------------------------------ */
/* Ronda 3: concurrencia-3 y grifos-6                                  */
/* ------------------------------------------------------------------ */

describe("concurrencia-3 · tx_insufficient_fee y 503/TRY_AGAIN_LATER se reintentan con secuencia fresca", () => {
  const paid = (h: FakeHorizon, order: OrderPayload) => h.payments.filter((p) => (p.transaction as Rec).memo === orderMemo(order.id)).length;

  it("tx_insufficient_fee (otra instancia tiene la secuencia en la cola de core): espera, vuelve a buscar y paga una vez", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_insufficient_fee", bump: true }];
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false);
    assert.equal(h.submits.length, 2);
    assert.equal(BigInt(h.submits[1].sequence), BigInt(h.submits[0].sequence) + BigInt(1), "la segunda con la secuencia fresca");
    assert.equal(paid(h, order), 1);
  });

  it("tx_insufficient_fee porque OTRA instancia ya pagó esta orden: devuelve ese pago sin enviar otro", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    h.submitPlan = [{ tx: "tx_insufficient_fee", bump: true }];
    const realFetch = h.fetch;
    let injected = false;
    h.fetch = async (input, init) => {
      const res = await realFetch(input, init);
      // Justo después del rechazo, la transacción de la otra instancia aparece en Horizon.
      if (!injected && String(input).endsWith("/transactions") && init?.method === "POST" && res.status === 400) {
        injected = true;
        h.payments.push({
          type: "payment",
          created_at: new Date(h.now).toISOString(),
          transaction_hash: "e".repeat(64),
          transaction_successful: true,
          from: HOT.publicKey(),
          to: DEST,
          amount: "50.0000000",
          asset_type: "native",
          transaction: { memo: orderMemo(order.id), memo_type: "text", ledger: 9, successful: true },
        });
        h.landMarker(settlementMarker(HOT.secret(), order.id), { hash: "e".repeat(64), source: HOT.publicKey(), memo: orderMemo(order.id) });
      }
      return res;
    };
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, true);
    assert.equal(r.settlement.hash, "e".repeat(64));
    assert.equal(h.submits.length, 1, "no hubo segundo envío");
  });

  it("503 TRY_AGAIN_LATER: espera BUSY_RETRY_MS, vuelve a buscar el marcador y reintenta (no espera la ventana de 30 s)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false, "primer pago: el webhook sale");
    assert.equal(h.submits.length, 2);
    assert.ok(h.now - T0 < 30_000, `tardó ${h.now - T0} ms`);
    assert.ok(h.now - T0 >= BUSY_RETRY_MS);
    assert.equal(paid(h, order), 1);
  });

  it("503 que sí entró: el reintento choca con el marcador y devuelve ESE pago como primero (reused: false)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    h.ambiguousLands503 = true;
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false, "lo envió esta llamada: no es un reintento");
    assert.equal(r.settlement.hash, Buffer.from(h.submits[0].hash()).toString("hex"));
    assert.equal(paid(h, order), 1);
  });

  it("503 repetido: después de SEQ_RETRIES reintentos, 503 horizon_unavailable con Retry-After (sin devolver el cupo)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = Array.from({ length: SEQ_RETRIES + 1 }, () => "503" as const);
    const { order } = newOrder();
    await assert.rejects(settleOrder(order, h.deps()), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 503);
      assert.equal(e.code, "horizon_unavailable");
      assert.equal(e.headers?.["Retry-After"], "10");
      assert.equal(sentNothing(e), false, "un 503 pudo entrar: el cupo no se devuelve");
      return true;
    });
    assert.equal(h.submits.length, SEQ_RETRIES + 1);
  });

  it("tx_insufficient_fee sin transacción propia pendiente (surge pricing): un reintento corto y falla rápido; el cupo se devuelve", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_insufficient_fee" }, { tx: "tx_insufficient_fee" }, { tx: "tx_insufficient_fee" }];
    const { order } = newOrder();
    await assert.rejects(settleOrder(order, h.deps()), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.code, "settlement_failed");
      assert.equal(sentNothing(e), true);
      assert.equal(mayHaveSent(e), false);
      assert.equal(quotaRefundable(e), true, "la red congestionada no es culpa del cliente");
      return true;
    });
    assert.equal(h.submits.length, 2, "un solo reintento");
    assert.ok(h.now - T0 < 10_000, `no esperó la secuencia 2 × 20 s (tardó ${h.now - T0} ms)`);
    assert.equal(paid(h, order), 0);
    // Un error ajeno no está marcado.
    assert.equal(sentNothing(new ApiError(502, "settlement_failed", "x")), false);
    assert.equal(quotaRefundable(new ApiError(503, "treasury_low", "x")), false, "sin la marca de settleOrder no se devuelve");
  });

  it("tx_insufficient_fee con un envío propio reciente: sí espera la secuencia (posible reemplazo en la cola de core)", async () => {
    const h = new FakeHorizon();
    noteSend("ramp", "f".repeat(64), h.now - 5_000);
    h.submitPlan = [{ tx: "tx_insufficient_fee" }];
    const { order } = newOrder();
    const sleeps: number[] = [];
    const base = h.deps();
    const deps: SettlementDeps = {
      ...base,
      sleep: async (ms) => {
        sleeps.push(ms);
        // La transacción propia entra después de dos vueltas de waitForSequence: la secuencia sube.
        if (sleeps.length === 2) {
          const acc = h.accounts.get(HOT.publicKey())!;
          acc.sequence = String(Number(acc.sequence) + 1);
        }
        await base.sleep(ms);
      },
    };
    const r = await settleOrder(order, deps);
    assert.equal(r.reused, false);
    assert.ok(!sleeps.includes(BUSY_RETRY_MS), "no tomó el reintento corto de surge pricing");
    assert.equal(sleeps.length, 2, "esperó la secuencia (waitForSequence)");
    assert.equal(h.submits.length, 2);
    assert.equal(BigInt(h.submits[1].sequence), BigInt(h.submits[0].sequence) + BigInt(1), "esperó y usó la secuencia nueva");
    assert.equal(paid(h, order), 1);
  });

  it("runSimulateDeposit GASTA el cupo por IP con un rechazo definitivo de la orden (lo causa el cliente)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_failed", ops: ["op_malformed", "op_success"] }];
    const { order } = newOrder();
    let released = 0;
    await assert.rejects(
      runSimulateDeposit(order, false, {
        now: () => h.now,
        findSettlement: async () => null,
        historyClosedAt: async () => h.now,
        isSettling: () => false,
        hasPendingSend: () => false,
        settleOrder: (o) => settleOrder(o, h.deps()),
        takeLimit: () => () => {
          released++;
        },
      }),
      (e: unknown) => e instanceof ApiError && e.code === "settlement_failed" && sentNothing(e) && !quotaRefundable(e),
    );
    assert.equal(released, 0);
  });

  it("destino fusionado (account_merge) y 20 reintentos: cada uno gasta el cupo por IP (no se devuelve)", async () => {
    const h = new FakeHorizon();
    const merged = Keypair.random().publicKey();
    h.accounts.set(merged, { sequence: "1", balances: [{ asset_type: "native", balance: "100.0000000" }] });
    const { order } = newOrder({ dest: merged });
    h.accounts.delete(merged); // se fusionó después de crear la orden
    const limit = { taken: 0, released: 0 };
    const hot = await getHotAccount(h.deps());
    for (let i = 0; i < 20; i++) {
      await assert.rejects(
        runSimulateDeposit(order, false, {
          now: () => h.now,
          findSettlement: (o, opts) => findSettlementCached(o, hot, h.deps(), opts),
          historyClosedAt: () => historyClosedAt(h.deps(), hot.horizon),
          isSettling,
          hasPendingSend,
          settleOrder: (o) => settleOrder(o, h.deps()),
          takeLimit: () => {
            limit.taken++;
            return () => void limit.released++;
          },
          clearPendingSend,
        }),
        (e: unknown) => e instanceof ApiError && e.code === "destination_not_found",
      );
    }
    assert.deepEqual(limit, { taken: 20, released: 0 }, "el cupo de 6 por hora corta los reintentos");
    assert.equal(h.submits.length, 0);
  });

  it("falla del servidor sin envío (tesorería baja): runSimulateDeposit devuelve el cupo", async () => {
    const h = new FakeHorizon();
    h.accounts.set(HOT.publicKey(), { sequence: "100", balances: [{ asset_type: "native", balance: "1.0000000" }] });
    const realFetch = h.fetch;
    h.fetch = async (input, init) => (String(input).startsWith("https://friendbot.stellar.org") ? new Response("{}", { status: 500 }) : realFetch(input, init));
    const { order } = newOrder();
    let released = 0;
    await assert.rejects(
      runSimulateDeposit(order, false, {
        now: () => h.now,
        findSettlement: async () => null,
        historyClosedAt: async () => h.now,
        isSettling: () => false,
        hasPendingSend: () => false,
        settleOrder: (o) => settleOrder(o, h.deps()),
        takeLimit: () => () => void released++,
      }),
      (e: unknown) => e instanceof ApiError && SERVER_CODES_FOR_TEST.has(e.code) && quotaRefundable(e),
    );
    assert.equal(released, 1);
    assert.equal(h.submits.length, 0);
  });

  it("503 que sí entró y luego horizon_unavailable: el reintento encuentra el pago y el webhook sale (una vez)", async () => {
    resetRampUnannounced();
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    h.ambiguousLands503 = true;
    const { order } = newOrder({ webhookUrl: "https://example.com/hook", app: "app_prueba" } as Partial<OrderPayload>);
    const hot = await getHotAccount(h.deps());
    const realFetch = h.fetch;
    let down = false;
    h.fetch = async (input, init) => {
      if (down && init?.method !== "POST" && String(input).includes("/accounts/") && !String(input).endsWith(HOT.publicKey())) {
        return new Response("{}", { status: 503 }); // Horizon falla justo al buscar el marcador después del 503
      }
      const res = await realFetch(input, init);
      if (String(input).endsWith("/transactions") && init?.method === "POST") down = true;
      return res;
    };
    const limit = { taken: 0, released: 0 };
    const deps: SimulateDepositDeps = {
      now: () => h.now,
      findSettlement: (o) => findSettlement(o, hot, h.deps()),
      historyClosedAt: () => historyClosedAt(h.deps(), hot.horizon),
      isSettling,
      hasPendingSend,
      settleOrder: (o) => settleOrder(o, h.deps()),
      takeLimit: () => {
        limit.taken++;
        return () => void limit.released++;
      },
    };
    await assert.rejects(runSimulateDeposit(order, false, deps), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.code, "horizon_unavailable");
      assert.equal(mayHaveSent(e), true);
      return true;
    });
    assert.equal(paid(h, order), 1, "el primer 503 sí entró");
    assert.deepEqual(limit, { taken: 1, released: 0 }, "pudo entrar: el cupo no se devuelve");
    assert.equal(hasRampUnannounced(order.id), true);
    down = false;
    const again = await runSimulateDeposit(order, false, deps);
    assert.equal(again.reused, true);
    assert.equal(again.announce, true, "el webhook no se pierde");
    const third = await runSimulateDeposit(order, false, deps);
    assert.equal(third.announce, false, "solo una vez");
    assert.equal(paid(h, order), 1);
  });

  it("busy y luego éxito con otra transacción: el pendiente de la orden se borra", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, false);
    assert.equal(hasPendingSend(order.id), false, "una orden pagada no deja pendiente");
  });
});

describe("grifos-6 · caché por orden de la búsqueda de la liquidación", () => {
  it("findSettlementCached: «no está» dura SETTLEMENT_MISS_TTL_MS; el límite por IP solo se cobra al ir a Horizon", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const hot = await getHotAccount(h.deps());
    let charged = 0;
    const opts = { beforeNetwork: () => void charged++ };
    assert.equal(await findSettlementCached(order, hot, h.deps(), opts), null);
    const requests = h.txListRequests;
    assert.equal(charged, 1);
    for (let i = 0; i < 20; i++) assert.equal(await findSettlementCached(order, hot, h.deps(), opts), null);
    assert.equal(h.txListRequests, requests, "los repetidos salen de la caché");
    assert.equal(charged, 1);
    // allowCachedMiss: false exige una búsqueda nueva (orden vencida).
    await findSettlementCached(order, hot, h.deps(), { ...opts, allowCachedMiss: false });
    assert.equal(charged, 2);
    // Pasado el TTL negativo vuelve a buscar.
    h.now += SETTLEMENT_MISS_TTL_MS + 1;
    await findSettlementCached(order, hot, h.deps(), opts);
    assert.equal(charged, 3);
  });

  it("un límite que lanza (429) corta antes de cualquier GET a Horizon", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const hot = await getHotAccount(h.deps());
    const before = h.txListRequests;
    const limited = () => {
      throw new ApiError(429, "lookups_limited", "x");
    };
    await assert.rejects(findSettlementCached(order, hot, h.deps(), { beforeNetwork: limited }), (e: unknown) => e instanceof ApiError && e.code === "lookups_limited");
    await assert.rejects(readOrderState(order, hot, h.deps(), false, { beforeNetwork: limited }), (e: unknown) => e instanceof ApiError && e.code === "lookups_limited");
    assert.equal(h.txListRequests, before);
  });

  it("una liquidación confirmada queda en caché (positiva larga): el estado no vuelve a consultar Horizon", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const sent = await settleOrder(order, h.deps());
    const hot = await getHotAccount(h.deps());
    const before = h.txListRequests;
    const noNetwork = () => assert.fail("no debía consultar Horizon");
    const state = await readOrderState(order, hot, h.deps(), false, { beforeNetwork: noNetwork });
    assert.equal(state.status, "completed");
    assert.equal(state.settlement?.hash, sent.settlement.hash);
    assert.equal((await findSettlementCached(order, hot, h.deps(), { beforeNetwork: noNetwork }))?.hash, sent.settlement.hash);
    h.now += SETTLEMENT_HIT_TTL_MS - 1;
    assert.equal((await readOrderState(order, hot, h.deps(), false, { beforeNetwork: noNetwork })).status, "completed");
    assert.equal(h.txListRequests, before);
  });

  it("una búsqueda lenta que empezó antes de liquidar no pisa el pago recién anotado con «no está»", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const hot = await getHotAccount(h.deps());
    const marker = settlementMarker(HOT.secret(), order.id);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow: SettlementDeps = {
      ...h.deps(),
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input).endsWith(`/accounts/${marker}`)) {
          await gate; // la consulta de estado salió antes del pago y su respuesta («no existe») llega después
          return new Response("{}", { status: 404 });
        }
        return h.fetch(input, init);
      }) as typeof fetch,
    };
    const lookup = findSettlementCached(order, hot, slow);
    const sent = await settleOrder(order, h.deps());
    release();
    assert.equal(await lookup, null);
    const noNetwork = () => assert.fail("no debía consultar Horizon");
    assert.equal((await findSettlementCached(order, hot, h.deps(), { beforeNetwork: noNetwork }))?.hash, sent.settlement.hash);
    assert.equal((await readOrderState(order, hot, h.deps(), false, { beforeNetwork: noNetwork })).status, "completed");
  });

  it("readOrderState: antes de exp, «awaiting_deposit» se reutiliza unos segundos; pasado exp, «expired» exige una búsqueda nueva", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
    const hot = await getHotAccount(h.deps());
    let charged = 0;
    const opts = { beforeNetwork: () => void charged++ };
    assert.equal((await readOrderState(order, hot, h.deps(), false, opts)).status, "awaiting_deposit");
    assert.equal((await readOrderState(order, hot, h.deps(), false, opts)).status, "awaiting_deposit");
    assert.equal(charged, 1);
    h.now = order.exp * 1000 + 1;
    assert.equal((await readOrderState(order, hot, h.deps(), false, opts)).status, "expired");
    assert.equal(charged, 2, "pasado exp no se confía en el «no está» guardado");
    assert.equal((await readOrderState(order, hot, h.deps(), false, opts)).status, "expired");
    assert.equal(charged, 2, "«expired» definitivo sí se guarda");
  });
});

describe("observación · el pendiente de settleOnce se limpia al vencer de forma definitiva", () => {
  it("timeout que no entró y la orden vence: simulate-deposit responde 410 y olvida el pendiente", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["timeout"];
    h.ambiguousLands = false;
    // Horizon se queda sin ingerir: el envío queda pendiente (settlement_pending).
    const { order } = newOrder();
    const realFetch = h.fetch;
    let frozen = false;
    h.fetch = async (input, init) => {
      // Tras el timeout del envío, la historia de Horizon deja de avanzar (se queda en T0).
      if (frozen && String(input) === `${TESTNET}/`) {
        return Response.json({ network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(T0).toISOString() });
      }
      return realFetch(input, init).catch((e) => {
        frozen = true;
        throw e;
      });
    };
    await assert.rejects(settleOrder(order, h.deps()), (e: unknown) => e instanceof ApiError && e.code === "settlement_pending");
    assert.equal(hasPendingSend(order.id), true);
    // Horizon vuelve, ya pasó exp y no hay pago.
    frozen = false;
    h.now = order.exp * 1000 + 60_000;
    const hot = await getHotAccount(h.deps());
    await assert.rejects(
      runSimulateDeposit(order, true, {
        now: () => h.now,
        findSettlement: (o, opts) => findSettlementCached(o, hot, h.deps(), opts),
        historyClosedAt: () => historyClosedAt(h.deps(), hot.horizon),
        isSettling: () => false,
        hasPendingSend,
        settleOrder: (o) => settleOrder(o, h.deps()),
        takeLimit: () => () => {},
        clearPendingSend,
      }),
      (e: unknown) => e instanceof ApiError && e.code === "order_expired",
    );
    assert.equal(hasPendingSend(order.id), false, "el pendiente se olvidó");
  });
});
