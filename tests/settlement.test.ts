/* Rampa de prueba con liquidación en testnet: token firmado, configuración solo-testnet, topes e idempotencia.
   Sin red: Horizon, Friendbot y mainnet se simulan con un fetch falso. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Asset, Keypair, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { clearCache } from "../src/lib/server/cache";
import { ApiError } from "../src/lib/server/http";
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
  deriveOrderStatus,
  findSettlement,
  getEvidence,
  getHotAccount,
  planSettlement,
  readSettlementConfig,
  resetSettlementState,
  settleOrder,
  SETTLEMENT_CAPS,
  TESTNET_USDC_ISSUER,
  xlmPlan,
  type HotAccount,
  type SettlementDeps,
} from "../src/lib/server/settlement";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const TESTNET = "https://horizon-testnet.stellar.org";
const MAINNET = "https://horizon.stellar.org";

const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();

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
  /** Respuestas forzadas para POST /transactions (en orden); vacío = éxito. */
  submitPlan: ("ok" | "timeout" | "504")[] = [];
  /** Si true, una transacción con respuesta ambigua sí entra al ledger. */
  ambiguousLands = true;
  landed = new Map<string, number>();
  paths: Rec[] = [];
  ledger = 1000;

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
      const records = this.payments
        .filter((p) => p.from === m![1] || p.to === m![1])
        .map((p) => {
          const t = (p.transaction ?? {}) as Rec;
          return { hash: p.transaction_hash, source_account: p.from, memo: t.memo, memo_type: t.memo_type, successful: p.transaction_successful !== false && t.successful !== false, created_at: p.created_at };
        });
      return this.json(200, { _embedded: { records } });
    }
    m = /^\/transactions\/([0-9a-f]{64})\/operations\?/.exec(path);
    if (m) return this.json(200, { _embedded: { records: this.payments.filter((p) => p.transaction_hash === m![1]) } });
    if (path === "/") {
      return this.json(200, { network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(this.now).toISOString() });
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

  it("un pago que ya está en Horizon (otra instancia) no se repite", async () => {
    const h = new FakeHorizon();
    const { order } = newOrder();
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
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, true);
    assert.equal(r.settlement.hash, "a".repeat(64));
    assert.equal(h.submits.length, 0);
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

describe("Estado derivado", () => {
  it("usa los nombres de ramp_orders.status", () => {
    const { order } = newOrder();
    assert.equal(deriveOrderStatus(order, null, false, T0), "awaiting_deposit");
    assert.equal(deriveOrderStatus(order, null, true, T0), "sending");
    assert.equal(deriveOrderStatus(order, null, false, T0 + ORDER_TTL_MS), "expired");
    const s = { orderId: order.id, memo: "", hash: "e".repeat(64), ledger: 1, createdAt: "", to: DEST, asset: "XLM" as const, amount: "1", sourceAmountXlm: null, explorerUrl: "" };
    assert.equal(deriveOrderStatus(order, s, false, T0 + ORDER_TTL_MS), "completed");
  });
});
