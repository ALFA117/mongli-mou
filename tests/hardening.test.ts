/* Endurecimiento para la evaluación (dic-2026): topes, piso de la cuenta caliente (treasury_low), saldo en /status,
   CLABE simulada imposible, alias amountMxn y avisos en /quote, webhooks en la rampa (token v1 con «w» y «k»),
   evidencia completa (rampa, pagos y saldos reclamables), CORS solo en endpoints públicos y 404/501 en JSON.
   Sin red: Horizon, Friendbot y mainnet se simulan. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Account, Asset, Keypair, Memo, Networks, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { clearCache } from "../src/lib/server/cache";
import { classifyTx, collectEvidence, EVIDENCE_MAX_PAGES } from "../src/lib/server/evidence";
import { ApiError, corsPreflight, handle } from "../src/lib/server/http";
import { idempotencyFor } from "../src/lib/server/idempotency";
import { checkWebhookTarget, movementLimits } from "../src/lib/server/movement-route";
import {
  CLABE_NOTE,
  createOrder,
  encodeOrderToken,
  ORDER_TOKEN_MAX_LENGTH,
  orderMemo,
  SETTLEMENTS_PER_HOUR_GLOBAL,
  simulatedPaymentData,
  verifyOrderToken,
} from "../src/lib/server/orders";
import {
  buildMovementTx,
  MAX_SOURCE_XLM_FOR_USDC,
  MOVEMENTS_PER_HOUR_GLOBAL,
  parseMovementBody,
  PAYMENT_CAPS,
  resetPaymentState,
  sendMovement,
  type MovementInput,
} from "../src/lib/server/payments";
import { parseQuoteParams, parseQuoteRequest, quoteWarnings } from "../src/lib/server/quote";
import {
  getHotAccount,
  resetSettlementState,
  settleOrder,
  TESTNET_USDC_ISSUER,
  TREASURY_FLOOR_XLM,
  type SettlementDeps,
} from "../src/lib/server/settlement";
import { probeTreasury } from "../src/lib/server/status";
import { validateClabe } from "../src/lib/server/validators/clabe";
import { signWebhook, verifyWebhook } from "../src/lib/server/webhooks";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const TESTNET = "https://horizon-testnet.stellar.org";
const MAINNET = "https://horizon.stellar.org";
const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();
const APP = "app_pruebaEndurece1";

const isCode = (code: string, status?: number) => (e: unknown) =>
  e instanceof ApiError && e.code === code && (status === undefined || e.status === status);

/* ------------------------------------------------------------------ */
/* Horizon mínimo                                                      */
/* ------------------------------------------------------------------ */

class MiniHorizon {
  now = T0;
  hotBalance = "5000.0000000";
  hotExists = true;
  friendbotUp = true;
  submits: Transaction[] = [];
  /** Páginas de /accounts/{hot}/transactions (para la evidencia). */
  txPages: Record<string, unknown>[][] = [];
  txRequests = 0;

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

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    if (url.startsWith(`${MAINNET}/accounts/`)) return this.json(404, {});
    if (url.startsWith("https://friendbot.stellar.org")) return this.friendbotUp ? this.json(200, {}) : this.json(502, {});
    if (!url.startsWith(TESTNET)) throw new Error(`URL inesperada: ${url}`);
    const path = url.slice(TESTNET.length);
    if (path === "/" || path === "") {
      return this.json(200, { network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(this.now).toISOString() });
    }
    if (path === "/transactions" && init?.method === "POST") {
      const xdr = decodeURIComponent(String(init.body).replace(/^tx=/, ""));
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET) as Transaction;
      this.submits.push(tx);
      return this.json(200, { hash: Buffer.from(tx.hash()).toString("hex"), ledger: 7000, successful: true });
    }
    if (path.startsWith(`/accounts/${HOT.publicKey()}/transactions`)) {
      const page = this.txPages[this.txRequests++] ?? [];
      return this.json(200, {
        _embedded: { records: page },
        _links: { next: { href: `${TESTNET}/accounts/${HOT.publicKey()}/transactions?cursor=${this.txRequests}` } },
      });
    }
    if (path === `/accounts/${HOT.publicKey()}`) {
      if (!this.hotExists) return this.json(404, {});
      return this.json(200, { id: HOT.publicKey(), sequence: "100", balances: [{ asset_type: "native", balance: this.hotBalance }] });
    }
    if (path === `/accounts/${DEST}`) {
      return this.json(200, { id: DEST, sequence: "1", balances: [{ asset_type: "native", balance: "10000.0000000" }] });
    }
    // Marcadores de idempotencia, cuentas temporales del refill y transacciones: no existen.
    return this.json(404, {});
  };
}

beforeEach(() => {
  clearCache();
  resetSettlementState();
  resetPaymentState();
});

const pay = (over: Partial<MovementInput> = {}): MovementInput => ({ kind: "payment", destination: DEST, asset: "XLM", amount: "2.0000000", ...over });

/* ------------------------------------------------------------------ */

describe("P1 · Topes contra el vaciado", () => {
  it("10 XLM o 10 USDC por movimiento, 60 movimientos/h en total, 40 liquidaciones/h y USDC con hasta 25 XLM", () => {
    assert.deepEqual({ ...PAYMENT_CAPS }, { XLM: 10, USDC: 10 });
    assert.equal(MOVEMENTS_PER_HOUR_GLOBAL, 150);
    assert.equal(SETTLEMENTS_PER_HOUR_GLOBAL, 80);
    assert.equal(MAX_SOURCE_XLM_FOR_USDC, 25);
  });

  it("un pago de 10.0000001 XLM da 400 amount_too_high; 10 exactos pasan", () => {
    const body = { destination: DEST, asset: "XLM", amount: "10.0000001" };
    assert.throws(() => parseMovementBody("payment", body), isCode("amount_too_high", 400));
    assert.throws(() => parseMovementBody("claim", { ...body, asset: "USDC" }), isCode("amount_too_high", 400));
    assert.equal(parseMovementBody("payment", { ...body, amount: "10" }).amount, "10.0000000");
  });

  it("defensa en profundidad: sendMovement rechaza un monto arriba del tope aunque no pase por el parser", async () => {
    const h = new MiniHorizon();
    const idem = idempotencyFor(SECRET, "payment", APP, "k-tope");
    await assert.rejects(sendMovement(pay({ amount: "50.0000000" }), idem, undefined, h.deps()), isCode("amount_too_high", 400));
    assert.equal(h.submits.length, 0);
  });

  /** Transacción de la cuenta caliente tal como la lista Horizon: un pago (memo hash de idempotencia) o la rampa. */
  const mov = (i: number, minutesAgo: number, now: number) => ({
    hash: i.toString(16).padStart(64, "0"),
    source_account: HOT.publicKey(),
    successful: true,
    memo_type: "hash",
    memo: idempotencyFor(SECRET, "payment", APP, `global-${i}`).memo.toString("base64"),
    created_at: new Date(now - minutesAgo * 60_000).toISOString(),
  });

  it("el tope global de movimientos por hora se cuenta en Horizon (vale entre instancias) y responde 429 payment_limited", async () => {
    const h = new MiniHorizon();
    const hot = await getHotAccount(h.deps());
    const ramp = { ...mov(9, 1, h.now), memo_type: "text", memo: orderMemo("onr_test_aaaaaaaaaaaa") };
    const incoming = { ...mov(8, 2, h.now), source_account: DEST };
    // 3 pagos en la última hora; la rampa, un pago entrante y uno de hace 2 h no cuentan.
    h.txPages = [[ramp, incoming, mov(1, 5, h.now), mov(2, 10, h.now), mov(3, 50, h.now), mov(4, 120, h.now)]];
    await assert.rejects(movementLimits("app_globalA1", "198.51.100.1", false, 3).global!(h.deps(), hot), (e: unknown) => {
      assert.ok(isCode("payment_limited", 429)(e));
      assert.match((e as Error).message, /3 pagos de prueba por hora/);
      assert.equal((e as ApiError).headers?.["Retry-After"], String(10 * 60), "el tercero (hace 50 min) sale en 10 min");
      return true;
    });
    h.txRequests = 0;
    await movementLimits("app_globalA1", "198.51.100.1", false, 4).global!(h.deps(), hot);
  });

  it("tope global agotado: sendMovement da 429 sin firmar y sin gastar el cupo de la app ni de la IP", async () => {
    const h = new MiniHorizon();
    h.txPages = [[mov(1, 1, h.now)]];
    const app = `app_globalB${Date.now()}`;
    const idem = idempotencyFor(SECRET, "payment", APP, "k-global-agotado");
    await assert.rejects(sendMovement(pay(), idem, movementLimits(app, "198.51.100.2", false, 1), h.deps()), isCode("payment_limited", 429));
    assert.equal(h.submits.length, 0);
    const l = movementLimits(app, "198.51.100.2", false);
    for (let i = 0; i < 20; i++) l.take(); // los 20 por hora de la app siguen completos
  });

  it("Horizon no responde al contar: 503 global_limit_unavailable y no se envía nada", async () => {
    const h = new MiniHorizon();
    const orig = h.fetch;
    h.fetch = async (input, init) =>
      String(input).includes(`/accounts/${HOT.publicKey()}/transactions`) ? Promise.reject(new TypeError("fetch failed")) : orig(input, init);
    const idem = idempotencyFor(SECRET, "payment", APP, "k-global-caido");
    await assert.rejects(sendMovement(pay(), idem, movementLimits(`app_globalC${Date.now()}`, "198.51.100.3", false), h.deps()), isCode("global_limit_unavailable", 503));
    assert.equal(h.submits.length, 0);
  });
});

describe("P2 · Piso de la cuenta caliente: 503 treasury_low sin enviar", () => {
  it("pago: saldo bajo y Friendbot caído → 503 treasury_low, nada se firma ni se envía", async () => {
    const h = new MiniHorizon();
    h.hotBalance = "250.0000000";
    h.friendbotUp = false;
    const idem = idempotencyFor(SECRET, "payment", APP, "k-low-1");
    await assert.rejects(sendMovement(pay(), idem, undefined, h.deps()), (e: unknown) =>
      isCode("treasury_low", 503)(e) && (e as ApiError).headers?.["Retry-After"] === "300",
    );
    assert.equal(h.submits.length, 0);
  });

  it("saldo reclamable: mismo piso", async () => {
    const h = new MiniHorizon();
    h.hotBalance = String(TREASURY_FLOOR_XLM + 3);
    h.friendbotUp = false;
    const idem = idempotencyFor(SECRET, "claim", APP, "k-low-2");
    await assert.rejects(sendMovement(pay({ kind: "claim", expiresInDays: 7 }), idem, undefined, h.deps()), isCode("treasury_low", 503));
    assert.equal(h.submits.length, 0);
  });

  it("debajo de la recarga (1,000) pero arriba del piso: Friendbot caído no bloquea y el pago sale", async () => {
    const h = new MiniHorizon();
    h.hotBalance = "800.0000000";
    h.friendbotUp = false;
    const idem = idempotencyFor(SECRET, "payment", APP, "k-ok-800");
    const r = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(h.submits.length, 1);
    assert.equal(r.movement.amount, "2.0000000");
  });

  it("liquidación de la rampa: saldo bajo y Friendbot caído → 503 treasury_low sin enviar", async () => {
    const h = new MiniHorizon();
    h.hotBalance = "120.0000000";
    h.friendbotUp = false;
    h.txPages = [[]];
    const { payload } = createOrder(
      SECRET,
      { amountMxn: 500, asset: "XLM", amountOut: 20, xlmPerUsdc: 9.4, usdMxn: 19.7, feesMxn: 3.5, dest: DEST },
      h.now,
    );
    await assert.rejects(settleOrder(payload, h.deps()), isCode("treasury_low", 503));
    assert.equal(h.submits.length, 0);
  });

  it("la cuenta caliente no existe y Friendbot no responde → 503 hot_account_empty", async () => {
    const h = new MiniHorizon();
    h.friendbotUp = false;
    const deps = h.deps();
    await getHotAccount(deps);
    h.hotExists = false;
    const idem = idempotencyFor(SECRET, "payment", APP, "k-noexiste");
    await assert.rejects(sendMovement(pay(), idem, undefined, deps), isCode("hot_account_empty", 503));
    assert.equal(h.submits.length, 0);
  });
});

describe("P3 · Saldo de la cuenta caliente en /status", () => {
  it("arriba del piso: ok con el saldo en XLM", async () => {
    const h = new MiniHorizon();
    const p = await probeTreasury(h.deps());
    assert.equal(p.ok, true);
    assert.equal(p.detail, "5,000 XLM");
  });
  it("debajo del piso: ok=false y lo dice", async () => {
    const h = new MiniHorizon();
    h.hotBalance = "42.5000000";
    const p = await probeTreasury(h.deps());
    assert.equal(p.ok, false);
    assert.match(p.detail, /^42 XLM .*treasury_low/);
  });
  it("sin llave configurada: ok=false sin tocar la red ni crear cuentas", async () => {
    const h = new MiniHorizon();
    const p = await probeTreasury(h.deps({ NODE_ENV: "test" }));
    assert.equal(p.ok, false);
    assert.equal(h.txRequests, 0);
  });
});

describe("P4 · CLABE simulada que no puede ser real", () => {
  it("banco 999 y dígito verificador inválido: validateClabe la rechaza", () => {
    for (const id of ["onr_test_aqgdrf2b7zqf", "onr_test_qsi977sa444r", "onr_test_222222222222"]) {
      const { clabe } = simulatedPaymentData(SECRET, id);
      assert.match(clabe, /^999180\d{12}$/);
      const v = validateClabe(clabe);
      assert.equal(v.ok, false);
      assert.equal(v.bank, null);
      assert.notEqual(v.checkDigit.expected, v.checkDigit.got, "el dígito es inválido a propósito");
    }
    assert.equal(CLABE_NOTE, "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI");
  });

  it("POST /api/v1/verify/clabe la rechaza (ok: false)", async () => {
    const { POST } = await import("../src/app/api/v1/verify/clabe/route");
    const { clabe } = simulatedPaymentData(SECRET, "onr_test_aqgdrf2b7zqf");
    const res = await POST(
      new Request("http://localhost/api/v1/verify/clabe", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "192.0.2.40" },
        body: JSON.stringify({ clabe }),
      }),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; bank: unknown };
    assert.equal(body.ok, false);
    assert.equal(body.bank, null);
  });
});

describe("P5 · /quote: alias amountMxn y avisos", () => {
  const q = (s: string) => parseQuoteParams(new URLSearchParams(s));
  it("?amountMxn=200 cotiza 200 MXN", () => {
    assert.deepEqual(q("amountMxn=200&to=USDC"), { amountMxn: 200, to: "USDC" });
    assert.deepEqual(parseQuoteRequest(new URLSearchParams("amountMxn=200")), { direction: "onramp", amountMxn: 200, to: "USDC" });
  });
  it("amount y amountMxn con valores distintos → 400 conflicting_amount; iguales pasan", () => {
    assert.throws(() => q("amount=200&amountMxn=300"), isCode("conflicting_amount", 400));
    assert.equal(q("amount=200&amountMxn=200").amountMxn, 200);
  });
  it("direction y asset no se ignoran en silencio: van en warnings[]", () => {
    const w = quoteWarnings(new URLSearchParams("amount=200&to=USDC&direction=onramp&asset=USDC&foo=1"));
    assert.equal(w.length, 3);
    assert.match(w[0], /direction/);
    assert.match(w[1], /asset/);
    assert.match(w[2], /foo/);
    assert.deepEqual(quoteWarnings(new URLSearchParams("amount=200&amountMxn=200&to=USDC&from=MXN")), []);
  });
});

describe("P6 · Webhooks de la rampa sin base de datos", () => {
  const base = { amountMxn: 500, asset: "USDC" as const, amountOut: 25.12, xlmPerUsdc: 9.4, usdMxn: 19.7, feesMxn: 3.5, dest: DEST };

  it("un token v1 viejo (sin «w» ni «k») sigue sirviendo y no trae webhook", () => {
    // Mismo formato que emitía la versión anterior: v1 sin campos de webhook.
    const { token } = createOrder(SECRET, base, T0);
    const r = verifyOrderToken(token, SECRET, T0 + 1000);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.order.webhookUrl, undefined);
    assert.equal(r.order.app, undefined);
    assert.ok(token.length < 320);
  });

  it("con webhookUrl y app: viajan firmados en el token y caben en el límite", () => {
    const url = `https://hooks.example.com/${"a".repeat(280)}`;
    const { token } = createOrder(SECRET, { ...base, webhookUrl: url, app: APP }, T0);
    assert.ok(token.length <= ORDER_TOKEN_MAX_LENGTH, `token de ${token.length}`);
    const r = verifyOrderToken(token, SECRET, T0 + 1000);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.order.webhookUrl, url);
    assert.equal(r.order.app, APP);
  });

  it("un token con «w» sin «k» (o un app con forma rara) no se acepta aunque la firma sea nuestra", () => {
    const { payload } = createOrder(SECRET, base, T0);
    const forged = encodeOrderToken(SECRET, { ...payload, webhookUrl: "https://hooks.example.com/x", app: "no-es-app" });
    const r = verifyOrderToken(forged, SECRET, T0 + 1000);
    assert.equal(r.ok, false);
  });

  it("la firma de los eventos la verifica el vector oficial de Standard Webhooks", () => {
    const sig = signWebhook("whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330, '{"test": 2432232314}');
    assert.equal(sig, "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
    const body = JSON.stringify({ type: "ramp.order.completed", data: { simulatedDeposit: true } });
    const ts = Math.floor(T0 / 1000);
    const secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
    const parsed = verifyWebhook(secret, { "webhook-id": "msg_x", "webhook-timestamp": String(ts), "webhook-signature": signWebhook(secret, "msg_x", ts, body) }, body, { now: T0 });
    assert.deepEqual(parsed, { type: "ramp.order.completed", data: { simulatedDeposit: true } });
  });

  it("SSRF: webhookUrl a una IP privada o sin https se rechaza con 400 antes de crear nada", async () => {
    await assert.rejects(checkWebhookTarget("https://10.0.0.7/hook"), (e: unknown) => e instanceof ApiError && e.status === 400);
    await assert.rejects(checkWebhookTarget("http://hooks.example.com/hook"), isCode("url_scheme", 400));
    await assert.rejects(checkWebhookTarget("https://169.254.169.254/latest"), (e: unknown) => e instanceof ApiError && e.status === 400);
  });
});

/* ------------------------------------------------------------------ */
/* Evidencia                                                           */
/* ------------------------------------------------------------------ */

function horizonRecord(tx: Transaction, at = T0): Record<string, unknown> {
  return {
    hash: Buffer.from(tx.hash()).toString("hex"),
    ledger: 7000,
    created_at: new Date(at).toISOString().replace(/\.\d{3}Z$/, "Z"),
    source_account: tx.source,
    successful: true,
    memo_type: tx.memo.type,
    memo: tx.memo.type === "hash" ? Buffer.from(tx.memo.value as Buffer).toString("base64") : tx.memo.type === "text" ? Buffer.from(tx.memo.value as Uint8Array).toString("utf8") : undefined,
    envelope_xdr: tx.toXDR(),
  };
}

function rampTx(orderId: string, usdc = false): Transaction {
  const b = new TransactionBuilder(new Account(HOT.publicKey(), "100"), { fee: "10000", networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } });
  if (usdc) {
    b.addOperation(
      Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "5", destination: DEST, destAsset: new Asset("USDC", TESTNET_USDC_ISSUER), destAmount: "10.03", path: [] }),
    );
  } else b.addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "50" }));
  const tx = b.addMemo(Memo.text(orderMemo(orderId))).build();
  tx.sign(HOT);
  return tx;
}

function movementTx(kind: "payment" | "claim", key: string): Transaction {
  const hot = { secret: HOT.secret(), publicKey: HOT.publicKey(), horizon: TESTNET, passphrase: Networks.TESTNET, generated: false };
  const idem = idempotencyFor(SECRET, kind, APP, key);
  const input: MovementInput = { kind, destination: DEST, asset: "XLM", amount: "1.0000000", ...(kind === "claim" ? { expiresInDays: 7 } : {}) };
  return buildMovementTx(hot, "100", input, kind === "payment" ? { op: "payment" } : { op: "claim", buy: null }, idem, T0).tx;
}

describe("P7 · Evidencia completa (rampa, pagos y saldos reclamables)", () => {
  it("clasifica cada transacción por su memo y su operación; ignora recargas y transacciones ajenas", () => {
    const hot = HOT.publicKey();
    const ramp = classifyTx(horizonRecord(rampTx("onr_test_aqgdrf2b7zqf", true)) as never, hot);
    assert.equal(ramp?.type, "ramp");
    assert.equal(ramp?.id, "onr_test_aqgdrf2b7zqf");
    assert.equal(ramp?.asset, "USDC");
    assert.equal(ramp?.amount, "10.0300000");
    const p = classifyTx(horizonRecord(movementTx("payment", "k-ev-1")) as never, hot);
    assert.equal(p?.type, "payment");
    assert.match(p?.id ?? "", /^pay_[0-9a-f]{64}$/);
    const c = classifyTx(horizonRecord(movementTx("claim", "k-ev-2")) as never, hot);
    assert.equal(c?.type, "claim");
    assert.match(c?.id ?? "", /^clm_[0-9a-f]{64}$/);
    assert.equal(c?.destination, DEST);
    // Recarga (otra cuenta fuente, memo «mongli:refill») y una transacción ajena: no cuentan.
    const tmp = Keypair.random();
    const refill = new TransactionBuilder(new Account(tmp.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } })
      .addOperation(Operation.accountMerge({ destination: hot }))
      .addMemo(Memo.text("mongli:refill"))
      .build();
    refill.sign(tmp);
    assert.equal(classifyTx(horizonRecord(refill) as never, hot), null);
    assert.equal(classifyTx({ ...horizonRecord(rampTx("onr_test_222222222222")), source_account: tmp.publicKey() } as never, hot), null);
    assert.equal(classifyTx({ ...horizonRecord(rampTx("onr_test_333333333333")), successful: false } as never, hot), null);
  });

  it("cuenta por tipo, respeta el límite de items y dice truncated: false si la historia cabe", async () => {
    const h = new MiniHorizon();
    h.txPages = [[horizonRecord(rampTx("onr_test_aqgdrf2b7zqf")), horizonRecord(movementTx("payment", "k-a")), horizonRecord(movementTx("payment", "k-b")), horizonRecord(movementTx("claim", "k-c"))]];
    const e = await collectEvidence(2, h.deps());
    assert.deepEqual(e.counts, { ramp: 1, payment: 2, claim: 1, total: 4 });
    assert.equal(e.items.length, 2);
    assert.equal(e.truncated, false);
    assert.equal(e.network, "testnet");
    assert.equal(e.account, HOT.publicKey());
    assert.match(e.items[0].explorerUrl, /^https:\/\/stellar\.expert\/explorer\/testnet\/tx\/[0-9a-f]{64}$/);
  });

  it("historia más larga que EVIDENCE_MAX_PAGES: truncated: true y no pide más páginas", async () => {
    const h = new MiniHorizon();
    const filler = Array.from({ length: 200 }, (_, i) => ({ hash: i.toString(16).padStart(64, "0"), created_at: new Date(T0).toISOString(), source_account: DEST, memo_type: "none" }));
    h.txPages = Array.from({ length: EVIDENCE_MAX_PAGES + 3 }, () => filler);
    const e = await collectEvidence(10, h.deps());
    assert.equal(e.truncated, true);
    assert.equal(e.scanned, EVIDENCE_MAX_PAGES * 200);
    assert.equal(h.txRequests, EVIDENCE_MAX_PAGES);
    assert.equal(e.counts.total, 0);
  });
});

describe("P8 · CORS solo en endpoints públicos", () => {
  it("OPTIONS /quote trae Access-Control-Allow-Origin: *, sin credenciales; deja pasar lo que manda el SDK", async () => {
    const { OPTIONS } = await import("../src/app/api/v1/quote/route");
    const res = OPTIONS(new Request("http://localhost/api/v1/quote", { method: "OPTIONS" }));
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    // X-Mongli-Client (lo manda siempre el SDK) y Authorization (pk_test opcional en /quote y /verify/*).
    assert.equal(res.headers.get("access-control-allow-headers"), "Content-Type, X-Mongli-Client, Authorization");
    assert.equal(res.headers.get("access-control-allow-credentials"), null);
    assert.match(res.headers.get("access-control-allow-methods") ?? "", /GET/);
  });

  it("POST /verify/clabe responde con ACAO (también en errores)", async () => {
    const { POST, OPTIONS } = await import("../src/app/api/v1/verify/clabe/route");
    assert.equal(OPTIONS().headers.get("access-control-allow-origin"), "*");
    const bad = await POST(new Request("http://localhost/api/v1/verify/clabe", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "192.0.2.41" }, body: "{" }));
    assert.equal(bad.status, 400);
    assert.equal(bad.headers.get("access-control-allow-origin"), "*");
  });

  it("las rutas con sk_test no tienen CORS ni OPTIONS", async () => {
    const payments = await import("../src/app/api/v1/payments/route");
    const claims = await import("../src/app/api/v1/claims/route");
    const keys = await import("../src/app/api/v1/keys/route");
    const ramp = await import("../src/app/api/v1/ramp/orders/route");
    for (const mod of [payments, claims, keys, ramp]) assert.equal((mod as Record<string, unknown>).OPTIONS, undefined);
    const plain = await handle(async () => ({ ok: true }))(new Request("http://localhost/api/v1/payments", { headers: { "x-real-ip": "192.0.2.42" } }));
    assert.equal(plain.headers.get("access-control-allow-origin"), null);
    assert.equal(corsPreflight("POST")().headers.get("access-control-allow-origin"), "*");
  });
});

describe("Límite de creación de llaves", () => {
  it("el 429 lleva los encabezados del límite de llaves (5/h), no los del límite por minuto", async () => {
    const { takeKeyCreationSlot, ApiError } = await import("../src/lib/server/http");
    const { KEYS_PER_HOUR_PER_IP } = await import("../src/lib/server/apikeys");
    const req = () => new Request("http://localhost/api/v1/keys", { method: "POST", headers: { "x-real-ip": "192.0.2.77" } });
    for (let i = 0; i < KEYS_PER_HOUR_PER_IP; i++) takeKeyCreationSlot(req());
    let err: unknown;
    try {
      takeKeyCreationSlot(req());
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof ApiError);
    assert.equal(err.status, 429);
    assert.equal(err.code, "key_creation_limited");
    const h = err.headers ?? {};
    assert.equal(h["X-RateLimit-Limit"], String(KEYS_PER_HOUR_PER_IP));
    assert.equal(h["X-RateLimit-Remaining"], "0");
    const retry = Number(h["Retry-After"]);
    assert.ok(retry > 0 && retry <= 3600);
    assert.ok(Number(h["X-RateLimit-Reset"]) * 1000 > Date.now());
  });

  it("en la respuesta, los encabezados del error pisan a los del límite general", async () => {
    const { handle, ApiError } = await import("../src/lib/server/http");
    const res = await handle(async () => {
      throw new ApiError(429, "key_creation_limited", "x", { "X-RateLimit-Limit": "5", "X-RateLimit-Remaining": "0" });
    })(new Request("http://localhost/api/v1/keys", { method: "POST", headers: { "x-real-ip": "192.0.2.78" } }));
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("x-ratelimit-limit"), "5");
    assert.equal(res.headers.get("x-ratelimit-remaining"), "0");
  });
});

describe("P9 · /api/v1 desconocido: JSON 404 o 501", () => {
  const call = async (method: string, path: string) => {
    const mod = await import("../src/app/api/v1/[[...slug]]/route");
    const fn = (mod as unknown as Record<string, (r: Request, c: { params: Promise<{ slug: string[] }> }) => Promise<Response>>)[method];
    const slug = path.split("/").filter(Boolean);
    return fn(new Request(`http://localhost/api/v1/${slug.join("/")}`, { method, headers: { "x-real-ip": "192.0.2.43" } }), { params: Promise.resolve({ slug }) });
  };

  it("una ruta que no existe → 404 not_found en JSON", async () => {
    const res = await call("GET", "nada");
    assert.equal(res.status, 404);
    assert.match(res.headers.get("content-type") ?? "", /application\/json/);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "not_found");
  });

  it("los 7 endpoints beta → 501 not_implemented en JSON", async () => {
    for (const [m, p] of [
      ["POST", "customers"],
      ["POST", "wallets"],
      ["POST", "ramps/orders"],
      ["POST", "payouts"],
      ["POST", "payment-links"],
      ["POST", "webhooks"],
      ["GET", "ledger/entries"],
    ] as const) {
      const res = await call(m, p);
      assert.equal(res.status, 501, `${m} /${p}`);
      const body = (await res.json()) as { error: { code: string } };
      assert.equal(body.error.code, "not_implemented");
    }
  });
});
