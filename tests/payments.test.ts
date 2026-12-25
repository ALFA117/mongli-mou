/* Pagos y saldos reclamables en testnet: validación, topes, idempotencia sin base (memo hash), replay, 422,
   mainnet rechazado, destino inexistente y sin trustline. Sin red: Horizon, Friendbot y mainnet se simulan. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Asset, Keypair, Networks, StrKey, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { clearCache } from "../src/lib/server/cache";
import { ApiError } from "../src/lib/server/http";
import {
  appTag,
  idempotencyFor,
  idempotencyMarker,
  idempotencyMemo,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  memoBelongsTo,
  parseIdempotencyMemo,
  readIdempotencyKey,
} from "../src/lib/server/idempotency";
import { movementLimits } from "../src/lib/server/movement-route";
import {
  buildMovementTx,
  claimView,
  findMovementByMarker,
  fromStroops,
  getClaimState,
  MARKER_XLM,
  MAX_MOVEMENTS_IN_FLIGHT,
  MAX_SOURCE_XLM_FOR_USDC,
  parseMovementBody,
  paymentView,
  readMovement,
  resetPaymentState,
  sendMovement,
  toStroops,
  type MovementInput,
  type MovementLimits,
} from "../src/lib/server/payments";
import { getHotAccount, resetSettlementState, TESTNET_USDC_ISSUER, type SettlementDeps } from "../src/lib/server/settlement";
import { buildSampleEvent } from "../src/lib/server/webhooks";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const TESTNET = "https://horizon-testnet.stellar.org";
const MAINNET = "https://horizon.stellar.org";
const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();
const APP = "app_pruebaPagos123";
const HOT_VIEW = { publicKey: HOT.publicKey() };

type Rec = Record<string, unknown>;
/** "503": Horizon ocupado (TRY_AGAIN_LATER; entra solo con ambiguousLands503). bump: otra instancia gastó la secuencia. */
type Plan = "ok" | "timeout" | "504" | "503" | { tx: string; ops: string[]; bump?: boolean };

/* ------------------------------------------------------------------ */
/* Horizon falso                                                       */
/* ------------------------------------------------------------------ */

class FakeHorizon {
  now = T0;
  /** Atraso de la historia de Horizon (ms). */
  lag = 0;
  ledger = 5000;
  accounts = new Map<string, { sequence: string; balances: Rec[] }>();
  mainnetAccounts = new Set<string>();
  /** Transacciones, más nuevas primero (forma de Horizon). */
  txs: (Rec & { participants: string[] })[] = [];
  submits: Transaction[] = [];
  submitPlan: Plan[] = [];
  ambiguousLands = true;
  ambiguousLands503 = false;
  paths: Rec[] = [];
  balances = new Map<string, Rec>();
  claimOps = new Map<string, Rec[]>();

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

  trust(id: string, limit = "922337203685.4775807", balance = "0.0000000") {
    this.accounts.get(id)!.balances.push({ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: TESTNET_USDC_ISSUER, balance, limit, is_authorized: true });
  }

  private json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }

  /** Aplica la transacción al estado simulado. */
  land(tx: Transaction, hash: string) {
    this.ledger += 1;
    const participants = new Set<string>([tx.source]);
    tx.operations.forEach((op, i) => {
      if (op.type === "payment" || op.type === "pathPaymentStrictReceive") participants.add(op.destination);
      if (op.type === "createAccount") {
        participants.add(op.destination);
        this.accounts.set(op.destination, { sequence: "1", balances: [{ asset_type: "native", balance: op.startingBalance }] });
      }
      if (op.type === "changeTrust") this.trust(tx.source);
      if (op.type === "createClaimableBalance") {
        const id = tx.getClaimableBalanceId(i);
        this.balances.set(id, { id, amount: op.amount });
        this.claimOps.set(id, [{ type: "create_claimable_balance", source_account: tx.source, transaction_hash: hash, transaction_successful: true }]);
      }
    });
    const memo = tx.memo.type === "hash" ? Buffer.from(tx.memo.value as Buffer).toString("base64") : undefined;
    this.txs.unshift({
      hash,
      ledger: this.ledger,
      created_at: new Date(this.now).toISOString().replace(/\.\d{3}Z$/, "Z"),
      source_account: tx.source,
      successful: true,
      memo_type: tx.memo.type,
      memo,
      envelope_xdr: tx.toXDR(),
      participants: [...participants],
    });
    const acc = this.accounts.get(tx.source);
    if (acc) acc.sequence = String(BigInt(acc.sequence) + BigInt(1));
  }

  /** Agrega transacciones ajenas (spam entrante) con antigüedad `ageMs`. */
  spam(n: number, ageMs = 0) {
    for (let i = 0; i < n; i++) {
      this.txs.push({
        hash: (i + 1).toString(16).padStart(64, "0"),
        ledger: 1,
        created_at: new Date(this.now - ageMs).toISOString(),
        source_account: Keypair.random().publicKey(),
        successful: true,
        memo_type: "none",
        participants: [HOT.publicKey()],
      });
    }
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
          const acc = this.accounts.get(tx.source)!;
          acc.sequence = String(BigInt(acc.sequence) + BigInt(1));
        }
        return this.json(400, { extras: { result_codes: { transaction: mode.tx, operations: mode.ops } } });
      }
      if (mode === "503") {
        if (this.ambiguousLands503) this.land(tx, hash);
        return this.json(503, { title: "Service Unavailable", extras: { tx_status: "TRY_AGAIN_LATER" } });
      }
      // Como la red: una secuencia vieja da tx_bad_seq y un createAccount a una cuenta que ya existe, op_already_exists.
      if (BigInt(tx.sequence) !== BigInt(this.accounts.get(tx.source)!.sequence) + BigInt(1)) {
        return this.json(400, { extras: { result_codes: { transaction: "tx_bad_seq" } } });
      }
      const codes = tx.operations.map((op) => (op.type === "createAccount" && this.accounts.has(op.destination) ? "op_already_exists" : "op_success"));
      if (codes.some((c) => c !== "op_success")) return this.json(400, { extras: { result_codes: { transaction: "tx_failed", operations: codes } } });
      if (mode === "timeout") {
        if (this.ambiguousLands) this.land(tx, hash);
        throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      }
      if (mode === "504") {
        if (this.ambiguousLands) this.land(tx, hash);
        return this.json(504, { title: "Timeout" });
      }
      this.land(tx, hash);
      return this.json(200, { hash, ledger: this.ledger, successful: true });
    }
    if (path === "/") {
      return this.json(200, { network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(this.now - this.lag).toISOString() });
    }
    let m = /^\/transactions\/([0-9a-f]{64})$/.exec(path);
    if (m) {
      const tx = this.txs.find((t) => t.hash === m![1]);
      if (!tx) return this.json(404, {});
      const { participants: _p, ...rest } = tx;
      void _p;
      return this.json(200, rest);
    }
    m = /^\/accounts\/([A-Z0-9]{56})\/transactions\?(.*)$/.exec(path);
    if (m) {
      const params = new URLSearchParams(m[2]);
      const offset = Number(params.get("cursor") ?? 0);
      const all = this.txs.filter((t) => t.participants.includes(m![1]));
      if (params.get("order") === "asc") all.reverse();
      const records = all.slice(offset, offset + 200).map(({ participants: _p, ...rest }) => {
        void _p;
        return rest;
      });
      return this.json(200, {
        _links: { next: { href: `${TESTNET}/accounts/${m[1]}/transactions?order=desc&limit=200&cursor=${offset + 200}` } },
        _embedded: { records },
      });
    }
    m = /^\/accounts\/([A-Z0-9]{56})$/.exec(path);
    if (m) {
      const acc = this.accounts.get(m[1]);
      return acc ? this.json(200, { id: m[1], ...acc }) : this.json(404, {});
    }
    if (path.startsWith("/paths/strict-receive?")) return this.json(200, { _embedded: { records: this.paths } });
    m = /^\/claimable_balances\/([0-9a-f]{72})$/.exec(path);
    if (m) return this.balances.has(m[1]) ? this.json(200, this.balances.get(m[1])) : this.json(404, {});
    m = /^\/claimable_balances\/([0-9a-f]{72})\/operations\?/.exec(path);
    if (m) return this.json(200, { _embedded: { records: [...(this.claimOps.get(m[1]) ?? [])].reverse() } });
    throw new Error(`Ruta de Horizon no simulada: ${path}`);
  };
}

const memoFor = (key: string, kind: "payment" | "claim" = "payment", app = APP) => idempotencyMemo(SECRET, kind, app, key);
const idemFor = (key: string, kind: "payment" | "claim" = "payment", app = APP) => idempotencyFor(SECRET, kind, app, key);
/** Límites de prueba: cuenta cuántas veces se gastan los de envíos. */
const lim = (onTake: () => void, over: Partial<MovementLimits> = {}): MovementLimits => ({ check() {}, attempt() {}, take: onTake, ...over });
/** Envíos que sí entraron a la red con esta llave. */
const landedWith = (h: FakeHorizon, key: string, kind: "payment" | "claim" = "payment") => h.txs.filter((t) => t.memo === memoFor(key, kind).toString("base64")).length;

function pay(over: Partial<MovementInput> = {}): MovementInput {
  return { kind: "payment", destination: DEST, asset: "XLM", amount: "2.5000000", ...over };
}

const isCode = (code: string, status?: number) => (e: unknown) => {
  assert.ok(e instanceof ApiError, `esperaba ApiError, llegó ${String(e)}`);
  assert.equal(e.code, code);
  if (status !== undefined) assert.equal(e.status, status);
  return true;
};

beforeEach(() => {
  resetSettlementState();
  resetPaymentState();
  clearCache();
});

/* ------------------------------------------------------------------ */
/* Validación                                                          */
/* ------------------------------------------------------------------ */

describe("Cuerpo de POST /payments y /claims", () => {
  const parse = (body: Rec, kind: "payment" | "claim" = "payment") => parseMovementBody(kind, body);
  const base = { destination: DEST, asset: "XLM", amount: "2.50" };

  it("acepta un pago válido y normaliza el monto a 7 decimales", () => {
    assert.deepEqual(parse(base), { kind: "payment", destination: DEST, asset: "XLM", amount: "2.5000000" });
    assert.equal(parse({ ...base, asset: "usdc" }).asset, "USDC");
    assert.equal(parse({ to: DEST.toLowerCase(), asset: "XLM", amount: "1" }).destination, DEST, "«to» como alias y mayúsculas");
    assert.equal(parse({ ...base, mode: "direct", network: "testnet" }).amount, "2.5000000");
  });

  it("destino: falta, llave S…, contrato C…, cuenta M… e inválido", () => {
    assert.throws(() => parse({ ...base, destination: "" }), isCode("missing_destination", 400));
    assert.throws(() => parse({ ...base, destination: HOT.secret() }), isCode("secret_key_detected", 400));
    const contract = StrKey.encodeContract(Buffer.alloc(32, 7));
    assert.throws(() => parse({ ...base, destination: contract }), isCode("unsupported_destination", 400));
    const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(DEST), Buffer.alloc(8, 1)]));
    assert.throws(() => parse({ ...base, destination: muxed }), isCode("unsupported_destination", 400));
    assert.throws(() => parse({ ...base, destination: "GABC" }), isCode("invalid_destination", 400));
    assert.throws(() => parse({ ...base, destination: 42 }), isCode("invalid_destination", 400));
  });

  it("activo y monto: texto decimal, mayor que cero, hasta 7 decimales y con tope de 10 (PAYMENT_CAPS)", () => {
    assert.throws(() => parse({ ...base, asset: undefined }), isCode("missing_asset"));
    assert.throws(() => parse({ ...base, asset: "BTC" }), isCode("invalid_asset"));
    assert.throws(() => parse({ ...base, amount: undefined }), isCode("missing_amount"));
    assert.throws(() => parse({ ...base, amount: 12.5 }), isCode("invalid_amount"), "número en vez de texto");
    for (const bad of ["0", "0.0000000", "-1", "1e3", "1.12345678", "abc", " ", "1,5"]) {
      assert.throws(() => parse({ ...base, amount: bad }), (e: unknown) => e instanceof ApiError && /amount/.test(e.code), bad);
    }
    assert.equal(parse({ ...base, amount: "10" }).amount, "10.0000000");
    assert.equal(parse({ ...base, amount: "0.0000001" }).amount, "0.0000001");
    assert.throws(() => parse({ ...base, amount: "10.0000001" }), isCode("amount_too_high"));
    assert.throws(() => parse({ ...base, asset: "USDC", amount: "10.5" }), isCode("amount_too_high"));
  });

  it("mainnet, memo y modo reclamable se rechazan con un código claro", () => {
    assert.throws(() => parse({ ...base, network: "mainnet" }), isCode("mainnet_not_supported", 400));
    assert.throws(() => parse({ ...base, network: "public" }), isCode("mainnet_not_supported", 400));
    assert.throws(() => parse({ ...base, network: "futurenet" }), isCode("invalid_network", 400));
    assert.throws(() => parse({ ...base, memo: "factura 12" }), isCode("memo_not_supported", 400));
    assert.throws(() => parse({ ...base, mode: "claimable" }), isCode("use_claims_endpoint", 400));
    assert.throws(() => parse({ ...base, mode: "otro" }), isCode("invalid_mode", 400));
  });

  it("saldo reclamable: 7 días por omisión, de 1 a 30", () => {
    assert.equal(parse(base, "claim").expiresInDays, 7);
    assert.equal(parse({ ...base, expiresInDays: 30 }, "claim").expiresInDays, 30);
    for (const d of [0, 31, 1.5, "7"]) assert.throws(() => parse({ ...base, expiresInDays: d }, "claim"), isCode("invalid_expires_in_days"));
  });

  it("montos en stroops: ida y vuelta exacta", () => {
    assert.equal(toStroops("12.5"), BigInt(125_000_000));
    assert.equal(fromStroops(BigInt(125_000_000)), "12.5000000");
    assert.equal(fromStroops(toStroops("0.0000001")!), "0.0000001");
    assert.equal(toStroops("1.12345678"), null);
  });
});

describe("Idempotency-Key", () => {
  const req = (v?: string) => new Request("https://x.test/api/v1/payments", { method: "POST", headers: v === undefined ? {} : { "Idempotency-Key": v } });

  it("es obligatoria y se valida", () => {
    assert.throws(() => readIdempotencyKey(req()), isCode("missing_idempotency_key", 400));
    assert.throws(() => readIdempotencyKey(req("   ")), isCode("missing_idempotency_key", 400));
    assert.throws(() => readIdempotencyKey(req("x".repeat(IDEMPOTENCY_KEY_MAX_LENGTH + 1))), isCode("invalid_idempotency_key", 400));
    assert.throws(() => readIdempotencyKey(req("ñandú")), isCode("invalid_idempotency_key", 400));
    assert.equal(readIdempotencyKey(req("3f1c2a4e-1b2c-4d5e-8f90-1234567890ab")), "3f1c2a4e-1b2c-4d5e-8f90-1234567890ab");
  });

  it("la marca mide 32 bytes, depende de app, llave y tipo, y no revela la llave", () => {
    const a = memoFor("k1");
    assert.equal(a.length, 32);
    assert.ok(!a.equals(memoFor("k2")));
    assert.ok(!a.equals(memoFor("k1", "claim")));
    assert.ok(!a.equals(memoFor("k1", "payment", "app_otraApp12345")));
    assert.ok(!a.equals(idempotencyMemo("otro-secreto-de-pruebas-con-mas-de-32-caracteres", "payment", APP, "k1")));
    assert.ok(!a.toString("utf8").includes("k1"));
    const parsed = parseIdempotencyMemo(a.toString("base64"))!;
    assert.equal(parsed.kind, "payment");
    assert.ok(parsed.appTag.equals(appTag(SECRET, APP)));
    assert.ok(memoBelongsTo(SECRET, parsed, APP));
    assert.ok(!memoBelongsTo(SECRET, parsed, "app_otraApp12345"));
    assert.equal(parseIdempotencyMemo(Buffer.alloc(32)), null, "un memo hash ajeno no es nuestro");
    assert.equal(parseIdempotencyMemo("bWVtbw=="), null);
  });
});

/* ------------------------------------------------------------------ */
/* Pagos                                                               */
/* ------------------------------------------------------------------ */

describe("POST /payments en testnet (Horizon simulado)", () => {
  it("XLM a una cuenta existente: un solo envío, firmado para testnet, con memo hash", async () => {
    const h = new FakeHorizon();
    let limits = 0;
    const r = await sendMovement(pay(), idemFor("k-1"), lim(() => void limits++), h.deps());
    assert.equal(r.replayed, false);
    assert.equal(h.submits.length, 1);
    assert.equal(limits, 1);
    const tx = h.submits[0];
    assert.equal(tx.networkPassphrase, Networks.TESTNET);
    const dec = tx.signatures[0] as unknown as { signature: Buffer | (() => Buffer) };
    const sig = typeof dec.signature === "function" ? dec.signature() : dec.signature;
    assert.equal(HOT.verify(TransactionBuilder.fromXDR(tx.toXDR(), Networks.TESTNET).hash(), sig), true, "firma válida en testnet");
    assert.equal(HOT.verify(TransactionBuilder.fromXDR(tx.toXDR(), Networks.PUBLIC).hash(), sig), false, "la firma no sirve en mainnet");
    assert.equal(tx.operations[0].type, "payment");
    assert.equal(tx.memo.type, "hash");
    assert.equal(r.movement.operation, "payment");
    assert.equal(r.movement.amount, "2.5000000");
    assert.equal(r.movement.destination, DEST);
    const view = paymentView(r.movement, { publicKey: HOT.publicKey() });
    assert.equal(view.id, `pay_${r.movement.hash}`);
    assert.equal(view.status, "completed");
    assert.equal(view.network, "testnet");
    assert.equal(view.explorerUrl, `https://stellar.expert/explorer/testnet/tx/${r.movement.hash}`);
  });

  it("replay: la misma Idempotency-Key devuelve el mismo pago, sin otro envío ni gastar límite", async () => {
    const h = new FakeHorizon();
    let limits = 0;
    const first = await sendMovement(pay(), idemFor("k-replay"), lim(() => void limits++), h.deps());
    h.now += 60 * 60_000;
    const again = await sendMovement(pay(), idemFor("k-replay"), lim(() => void limits++), h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.movement.hash, first.movement.hash);
    assert.deepEqual(paymentView(again.movement, HOT_VIEW), paymentView(first.movement, HOT_VIEW));
    assert.equal(h.submits.length, 1);
    assert.equal(limits, 1);
  });

  it("422 si la misma llave llega con otro monto, destino o activo", async () => {
    const h = new FakeHorizon();
    await sendMovement(pay(), idemFor("k-422"), undefined, h.deps());
    const other = Keypair.random().publicKey();
    h.accounts.set(other, { sequence: "1", balances: [{ asset_type: "native", balance: "5" }] });
    for (const over of [{ amount: "2.5000001" }, { destination: other }, { asset: "USDC" as const }]) {
      await assert.rejects(sendMovement(pay(over), idemFor("k-422"), undefined, h.deps()), isCode("idempotency_mismatch", 422));
    }
    assert.equal(h.submits.length, 1);
  });

  it("la misma llave en otra app es otro pago (las marcas no se cruzan)", async () => {
    const h = new FakeHorizon();
    await sendMovement(pay(), idemFor("k-same"), undefined, h.deps());
    const r = await sendMovement(pay(), idemFor("k-same", "payment", "app_otraApp12345"), undefined, h.deps());
    assert.equal(r.replayed, false);
    assert.equal(h.submits.length, 2);
  });

  it("dos peticiones simultáneas con la misma llave: 409 para la segunda, un solo envío", async () => {
    const h = new FakeHorizon();
    const [a, b] = await Promise.allSettled([sendMovement(pay(), idemFor("k-409"), undefined, h.deps()), sendMovement(pay(), idemFor("k-409"), undefined, h.deps())]);
    assert.equal(a.status, "fulfilled");
    assert.equal(b.status, "rejected");
    isCode("idempotency_in_progress", 409)((b as PromiseRejectedResult).reason);
    assert.equal(h.submits.length, 1);
  });

  it("destino inexistente: XLM ≥ 1 crea la cuenta; menos de 1 XLM o USDC → 400 sin enviar", async () => {
    const h = new FakeHorizon();
    const fresh = Keypair.random().publicKey();
    await assert.rejects(sendMovement(pay({ destination: fresh, amount: "0.5000000" }), idemFor("k-a"), undefined, h.deps()), isCode("destination_not_found", 400));
    await assert.rejects(sendMovement(pay({ destination: fresh, asset: "USDC", amount: "5.0000000" }), idemFor("k-b"), undefined, h.deps()), isCode("destination_not_found", 400));
    assert.equal(h.submits.length, 0);
    const r = await sendMovement(pay({ destination: fresh, amount: "1.0000000" }), idemFor("k-c"), undefined, h.deps());
    assert.equal(h.submits[0].operations[0].type, "createAccount");
    assert.equal(r.movement.operation, "create_account");
    assert.ok(h.accounts.has(fresh));
  });

  it("la cuenta destino aparece mientras la creábamos (op_already_exists) → paga directo, una sola vez", async () => {
    const h = new FakeHorizon();
    const fresh = Keypair.random().publicKey();
    h.submitPlan = [{ tx: "tx_failed", ops: ["op_already_exists"] }];
    const r = await sendMovement(pay({ destination: fresh, amount: "2.0000000" }), idemFor("k-exists"), undefined, h.deps());
    assert.deepEqual(h.submits.map((t) => t.operations[0].type), ["createAccount", "payment"]);
    assert.equal(r.movement.operation, "payment");
  });

  it("rechazo definitivo de la red → 502 payment_failed sin reintentar a ciegas", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_failed", ops: ["op_malformed"] }];
    await assert.rejects(sendMovement(pay(), idemFor("k-502"), undefined, h.deps()), isCode("payment_failed", 502));
    assert.equal(h.submits.length, 1);
  });

  it("USDC sin trustline → 400 no_trustline; trustline llena → 400 trustline_full", async () => {
    const h = new FakeHorizon();
    let limits = 0;
    await assert.rejects(sendMovement(pay({ asset: "USDC" }), idemFor("k-nt"), lim(() => void limits++), h.deps()), isCode("no_trustline", 400));
    h.trust(DEST, "10.0000000", "8.0000000");
    await assert.rejects(sendMovement(pay({ asset: "USDC" }), idemFor("k-full"), lim(() => void limits++), h.deps()), isCode("trustline_full", 400));
    assert.equal(h.submits.length, 0);
    assert.equal(limits, 0, "un error de validación no gasta el límite por hora");
  });

  it("USDC con trustline: path payment desde XLM con tope de MAX_SOURCE_XLM_FOR_USDC; sin liquidez → 409", async () => {
    const h = new FakeHorizon();
    h.trust(DEST);
    h.paths = [];
    await assert.rejects(sendMovement(pay({ asset: "USDC", amount: "10.0000000" }), idemFor("k-u0"), undefined, h.deps()), isCode("no_liquidity", 409));
    h.paths = [{ source_asset_type: "native", source_amount: String(MAX_SOURCE_XLM_FOR_USDC), path: [] }];
    await assert.rejects(sendMovement(pay({ asset: "USDC", amount: "10.0000000" }), idemFor("k-u1"), undefined, h.deps()), isCode("no_liquidity", 409));
    assert.equal(h.submits.length, 0);
    h.paths = [{ source_asset_type: "native", source_amount: "4.1199446", path: [] }];
    const r = await sendMovement(pay({ asset: "USDC", amount: "10.0000000" }), idemFor("k-u2"), undefined, h.deps());
    const op = h.submits[0].operations[0];
    assert.equal(op.type, "pathPaymentStrictReceive");
    if (op.type !== "pathPaymentStrictReceive") return;
    assert.equal(op.destAmount, "10.0000000");
    assert.ok(Number(op.sendMax) <= MAX_SOURCE_XLM_FOR_USDC && Number(op.sendMax) > 4.11);
    assert.ok(op.destAsset.equals(new Asset("USDC", TESTNET_USDC_ISSUER)));
    assert.equal(r.movement.asset, "USDC");
    assert.equal(r.movement.operation, "path_payment_strict_receive");
  });

  it("destino = la cuenta caliente → 400 sin enviar", async () => {
    const h = new FakeHorizon();
    await assert.rejects(sendMovement(pay({ destination: HOT.publicKey() }), idemFor("k-hot"), undefined, h.deps()), isCode("invalid_destination", 400));
    assert.equal(h.submits.length, 0);
  });

  it("mainnet: una llave caliente que existe en mainnet se rechaza y no se envía nada", async () => {
    const h = new FakeHorizon();
    h.mainnetAccounts.add(HOT.publicKey());
    await assert.rejects(sendMovement(pay(), idemFor("k-main"), undefined, h.deps()), isCode("mainnet_account_rejected", 503));
    resetSettlementState();
    const env = { MONGLI_TESTNET_SECRET: HOT.secret(), MONGLI_STELLAR_HORIZON_URL: MAINNET, NODE_ENV: "test" } as NodeJS.ProcessEnv;
    await assert.rejects(getHotAccount(new FakeHorizon().deps(env)), isCode("not_configured", 503));
    assert.equal(h.submits.length, 0);
  });
});

describe("Idempotencia sin base: cuenta marcador y fallas cerradas", () => {
  it("si Horizon va atrasado no envía (no puede descartar un pago previo)", async () => {
    const h = new FakeHorizon();
    h.lag = 120_000;
    await assert.rejects(sendMovement(pay(), idemFor("k-lag"), undefined, h.deps()), isCode("horizon_lagging", 503));
    assert.equal(h.submits.length, 0);
  });

  it("cada envío crea al final su cuenta marcador (1 XLM, derivada del secreto y la marca)", async () => {
    const h = new FakeHorizon();
    const idem = idemFor("k-marker");
    assert.equal(idem.marker, idempotencyMarker(SECRET, idem.memo));
    assert.ok(StrKey.isValidEd25519PublicKey(idem.marker));
    assert.notEqual(idem.marker, idemFor("k-marker", "claim").marker, "otro tipo, otro marcador");
    assert.notEqual(idem.marker, idemFor("k-marker", "payment", "app_otraApp12345").marker, "otra app, otro marcador");
    assert.notEqual(idem.marker, idempotencyFor("otro-secreto-de-pruebas-con-mas-de-32-caracteres", "payment", APP, "k-marker").marker, "sin el secreto no se calcula");
    const r = await sendMovement(pay(), idem, undefined, h.deps());
    const ops = h.submits[0].operations;
    assert.deepEqual(ops.map((o) => o.type), ["payment", "createAccount"]);
    const last = ops[1];
    assert.ok(last.type === "createAccount" && last.destination === idem.marker && last.startingBalance === MARKER_XLM);
    assert.equal(r.movement.marker, idem.marker);
    assert.equal(r.movement.destination, DEST, "el marcador no se confunde con el destino");
  });

  it("el spam entrante ya no bloquea: 10,000 transacciones ajenas recientes y el pago sale (y el replay se reconoce)", async () => {
    const h = new FakeHorizon();
    h.spam(10_000, 60_000);
    let calls = 0;
    const deps = h.deps();
    const counted: SettlementDeps = { ...deps, fetch: (async (i: string | URL | Request, init?: RequestInit) => (calls++, h.fetch(i, init))) as typeof fetch };
    const first = await sendMovement(pay(), idemFor("k-spam"), undefined, counted);
    assert.equal(first.replayed, false);
    assert.ok(calls <= 10, `consultas a Horizon: ${calls}`);
    h.spam(10_000, 1_000);
    calls = 0;
    const again = await sendMovement(pay(), idemFor("k-spam"), undefined, counted);
    assert.equal(again.replayed, true);
    assert.equal(again.movement.hash, first.movement.hash);
    assert.ok(calls <= 4, `un replay cuesta ${calls} consultas`);
    assert.equal(h.submits.length, 1);
  });

  it("sin ventana de 24 h: una llave de hace 3 días con mucha historia encima sigue siendo un replay", async () => {
    const h = new FakeHorizon();
    const first = await sendMovement(pay(), idemFor("k-old"), undefined, h.deps());
    h.now += 3 * 86_400_000;
    h.spam(5_000, 1_000);
    const again = await sendMovement(pay(), idemFor("k-old"), undefined, h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.movement.hash, first.movement.hash);
    assert.equal(h.submits.length, 1);
  });

  it("respuesta ambigua (504) que sí entró: confirma por hash y no reenvía", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["504"];
    const r = await sendMovement(pay(), idemFor("k-504"), undefined, h.deps());
    assert.equal(h.submits.length, 1);
    assert.equal(r.movement.hash, Buffer.from(h.submits[0].hash()).toString("hex"));
    assert.equal(r.replayed, false);
  });

  it("timeout que NO entró: espera la ventana y falla; el reintento con la misma llave paga una vez", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["timeout"];
    h.ambiguousLands = false;
    await assert.rejects(sendMovement(pay(), idemFor("k-to"), undefined, h.deps()), isCode("payment_failed", 502));
    assert.ok(h.now > T0 + 30_000);
    const r = await sendMovement(pay(), idemFor("k-to"), undefined, h.deps());
    assert.equal(r.replayed, false);
    assert.equal(landedWith(h, "k-to"), 1);
  });

  describe("DIN-H1: otra instancia gana la misma secuencia mientras Horizon no contesta", () => {
    /** Nuestro envío se queda sin respuesta y no entra; otra instancia usa esa secuencia (con su propia transacción). */
    const pierdeTurno = (h: FakeHorizon, otra?: (deps: SettlementDeps) => Promise<unknown>) => {
      h.submitPlan = ["timeout"];
      h.ambiguousLands = false;
      const orig = h.fetch;
      let hecho = false;
      h.fetch = async (input, init) => {
        const esEnvio = init?.method === "POST" && String(input).endsWith("/transactions");
        if (!esEnvio || hecho) return orig(input, init);
        hecho = true;
        const r = orig(input, init);
        await r.catch(() => {});
        if (otra) await otra({ ...h.deps(), fetch: orig as typeof fetch });
        else h.accounts.get(HOT.publicKey())!.sequence = "101";
        return r;
      };
    };
    /** El mismo pago enviado por otra instancia (otro proceso: sin la cola ni la memoria de este). */
    const otraInstancia = (h: FakeHorizon, llave: string) => async (deps: SettlementDeps) => {
      const hot = await getHotAccount(deps);
      const { tx, hash } = buildMovementTx(hot, h.accounts.get(HOT.publicKey())!.sequence, pay(), { op: "payment" }, idemFor(llave), h.now - 2_000); // otro segundo: otro hash
      h.land(tx, hash);
    };

    it("llaves distintas: no espera los 35 s ni responde 502; firma otra vez y paga una sola vez", async () => {
      const h = new FakeHorizon();
      pierdeTurno(h);
      const r = await sendMovement(pay(), idemFor("k-turno"), undefined, h.deps());
      assert.equal(r.replayed, false);
      assert.ok(h.now - T0 < 15_000, `tardó ${h.now - T0} ms`);
      assert.equal(h.submits.length, 2);
      assert.equal(landedWith(h, "k-turno"), 1);
    });

    it("misma llave: devuelve el pago de la otra instancia sin firmar otro", async () => {
      const h = new FakeHorizon();
      pierdeTurno(h, otraInstancia(h, "k-gemela"));
      const r = await sendMovement(pay(), idemFor("k-gemela"), undefined, h.deps());
      assert.equal(r.replayed, true);
      assert.ok(h.now - T0 < 15_000);
      assert.equal(h.submits.length, 1);
      assert.equal(landedWith(h, "k-gemela"), 1);
    });

    it("con la historia de Horizon atrasada no se adelanta: espera la ventana completa", async () => {
      const h = new FakeHorizon();
      pierdeTurno(h);
      const base = h.fetch;
      let enviado = false;
      h.fetch = async (input, init) => {
        if (init?.method === "POST") enviado = true;
        if (enviado) h.lag = 5 * 60_000;
        return base(input, init);
      };
      await assert.rejects(sendMovement(pay(), idemFor("k-lag"), undefined, h.deps()), isCode("payment_pending", 503));
      assert.equal(h.submits.length, 1);
    });
  });

  it("otra instancia ya envió la misma llave (la red responde op_already_exists en el marcador) → replay, un solo pago", async () => {
    const h = new FakeHorizon();
    const hot = await getHotAccount(h.deps());
    const idem = idemFor("k-race");
    const origFetch = h.fetch;
    let injected = false;
    h.fetch = async (input, init) => {
      // Entre nuestra búsqueda (no había nada) y nuestra firma, otra instancia envía la misma llave y entra primero.
      if (!injected && String(input).endsWith(`/accounts/${DEST}`)) {
        injected = true;
        const seq = h.accounts.get(HOT.publicKey())!.sequence;
        const other = buildMovementTx(hot, seq, pay(), { op: "payment" }, idem, h.now);
        h.land(other.tx, other.hash);
      }
      return origFetch(input, init);
    };
    const r = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(r.replayed, true);
    assert.equal(h.submits.length, 1, "nuestra transacción llegó a la red…");
    assert.equal(landedWith(h, "k-race"), 1, "…y la rechazó: un solo pago en la red");
  });

  it("el marcador ya existe pero Horizon aún no muestra su transacción → 503 sin firmar nada", async () => {
    const h = new FakeHorizon();
    const idem = idemFor("k-dup");
    // El marcador ya existe en la red pero Horizon todavía no muestra su transacción.
    h.accounts.set(idem.marker, { sequence: "1", balances: [{ asset_type: "native", balance: MARKER_XLM }] });
    await assert.rejects(sendMovement(pay(), idem, undefined, h.deps()), isCode("idempotency_lookup_incomplete", 503));
    assert.equal(h.submits.length, 0, "fallar cerrado: no se firma nada");
  });

  it("tx_bad_seq porque otra instancia ya envió la misma llave → devuelve ese pago sin reenviar", async () => {
    const h = new FakeHorizon();
    const hot = await getHotAccount(h.deps());
    const idem = idemFor("k-seq");
    h.submitPlan = [{ tx: "tx_bad_seq", ops: [] }];
    const origFetch = h.fetch;
    let injected = false;
    h.fetch = async (input, init) => {
      if (!injected && init?.method === "POST") {
        // Otra instancia firmó el mismo pago (misma marca) con la misma secuencia y entró primero.
        injected = true;
        const seq = h.accounts.get(HOT.publicKey())!.sequence;
        const other = buildMovementTx(hot, seq, pay(), { op: "payment" }, idem, h.now);
        h.land(other.tx, other.hash);
      }
      return origFetch(input, init);
    };
    const r = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(r.replayed, true);
    assert.equal(landedWith(h, "k-seq"), 1, "un solo pago en la red");
  });

  it("findMovementByMarker: marcador inexistente → null; transacción ajena en el marcador → 503 sin confundirla", async () => {
    const h = new FakeHorizon();
    const hot = await getHotAccount(h.deps());
    const idem = idemFor("k-ign");
    assert.equal(await findMovementByMarker(idem, hot, h.deps()), null);
    h.accounts.set(idem.marker, { sequence: "1", balances: [] });
    const memo = idem.memo.toString("base64");
    h.txs.push({ hash: "b".repeat(64), created_at: new Date(T0).toISOString(), source_account: DEST, successful: true, memo_type: "hash", memo, participants: [idem.marker] });
    await assert.rejects(findMovementByMarker(idem, hot, h.deps()), isCode("idempotency_lookup_incomplete", 503));
  });

  it("un replay cuyo primer intento respondió 503 payment_pending en esta instancia avisa por webhook una vez", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["timeout"];
    h.ambiguousLands = false;
    const origFetch = h.fetch;
    // Horizon no muestra la transacción hasta después del plazo (no sabemos si entró)…
    h.fetch = async (input, init) => {
      const url = String(input);
      if (/\/transactions\/[0-9a-f]{64}$/.test(url)) return new Response("{}", { status: 404 });
      if (url.endsWith("/")) return new Response(JSON.stringify({ network_passphrase: Networks.TESTNET, history_latest_ledger_closed_at: new Date(T0).toISOString() }), { status: 200 });
      return origFetch(input, init);
    };
    const idem = idemFor("k-announce");
    await assert.rejects(sendMovement(pay(), idem, undefined, h.deps()), isCode("payment_pending", 503));
    // …y al final sí entró.
    h.fetch = origFetch;
    h.land(h.submits[0], Buffer.from(h.submits[0].hash()).toString("hex"));
    const again = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.announce, true, "avisa una vez");
    const third = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(third.announce, false, "solo una vez");
  });
});

/* ------------------------------------------------------------------ */
/* Saldos reclamables                                                  */
/* ------------------------------------------------------------------ */

describe("POST /claims en testnet (Horizon simulado)", () => {
  const claim = (over: Partial<MovementInput> = {}): MovementInput => ({ kind: "claim", destination: DEST, asset: "XLM", amount: "1.0000000", expiresInDays: 7, ...over });

  it("XLM: dos reclamantes (destino antes de N días, la cuenta caliente después) y id del saldo", async () => {
    const h = new FakeHorizon();
    const fresh = Keypair.random().publicKey();
    const r = await sendMovement(claim({ destination: fresh }), idemFor("c-1", "claim"), undefined, h.deps());
    const op = h.submits[0].operations[0];
    assert.equal(op.type, "createClaimableBalance");
    if (op.type !== "createClaimableBalance") return;
    assert.equal(op.claimants.length, 2);
    const [dest, back] = op.claimants;
    assert.equal(dest.destination, fresh, "el destino no necesita existir");
    assert.equal(back.destination, HOT.publicKey());
    assert.equal(dest.predicate.type, "claimPredicateBeforeRelativeTime");
    assert.equal(back.predicate.type, "claimPredicateNot");
    assert.equal(r.movement.balanceId, h.submits[0].getClaimableBalanceId(0));
    assert.equal(r.movement.expiresInDays, 7);
    assert.equal(Date.parse(r.movement.expiresAt!) - Date.parse(r.movement.createdAt), 7 * 86_400_000);
  });

  it("estado: pending → claimed (destino) o reclaimed (cuenta caliente); expired al vencer", async () => {
    const h = new FakeHorizon();
    const hot = await getHotAccount(h.deps());
    const r = await sendMovement(claim(), idemFor("c-state", "claim"), undefined, h.deps());
    const id = r.movement.balanceId!;
    assert.equal((await getClaimState(r.movement, hot, h.deps())).status, "pending");
    h.now += 8 * 86_400_000;
    assert.equal((await getClaimState(r.movement, hot, h.deps())).status, "expired");
    h.balances.delete(id);
    h.claimOps.get(id)!.push({ type: "claim_claimable_balance", source_account: HOT.publicKey(), claimant: HOT.publicKey(), transaction_hash: "d".repeat(64), created_at: new Date(h.now).toISOString() });
    assert.equal((await getClaimState(r.movement, hot, h.deps())).status, "reclaimed");
    h.claimOps.get(id)!.push({ type: "claim_claimable_balance", source_account: DEST, claimant: DEST, transaction_hash: "e".repeat(64), created_at: new Date(h.now).toISOString() });
    const s = await getClaimState(r.movement, hot, h.deps());
    assert.equal(s.status, "claimed");
    assert.equal(s.claimHash, "e".repeat(64));
    const view = claimView(r.movement, hot, s);
    assert.equal(view.id, `clm_${r.movement.hash}`);
    assert.equal(view.claimExplorerUrl, `https://stellar.expert/explorer/testnet/tx/${"e".repeat(64)}`);
  });

  it("USDC: la cuenta caliente agrega trustline, compra en el DEX y crea el saldo en la misma transacción", async () => {
    const h = new FakeHorizon();
    h.paths = [{ source_asset_type: "native", source_amount: "2.1000000", path: [] }];
    const r = await sendMovement(claim({ asset: "USDC", amount: "5.0000000" }), idemFor("c-usdc", "claim"), undefined, h.deps());
    assert.deepEqual(
      h.submits[0].operations.map((o) => o.type),
      ["changeTrust", "pathPaymentStrictReceive", "createClaimableBalance", "createAccount"],
    );
    assert.equal(r.movement.balanceId, h.submits[0].getClaimableBalanceId(2));
    assert.equal(r.movement.asset, "USDC");
    // Segunda vez: ya tiene trustline.
    await sendMovement(claim({ asset: "USDC", amount: "5.0000000" }), idemFor("c-usdc-2", "claim"), undefined, h.deps());
    assert.deepEqual(
      h.submits[1].operations.map((o) => o.type),
      ["pathPaymentStrictReceive", "createClaimableBalance", "createAccount"],
    );
  });

  it("replay y 422 también en saldos reclamables (los días cuentan)", async () => {
    const h = new FakeHorizon();
    const first = await sendMovement(claim(), idemFor("c-r", "claim"), undefined, h.deps());
    const again = await sendMovement(claim(), idemFor("c-r", "claim"), undefined, h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.movement.balanceId, first.movement.balanceId);
    await assert.rejects(sendMovement(claim({ expiresInDays: 8 }), idemFor("c-r", "claim"), undefined, h.deps()), isCode("idempotency_mismatch", 422));
    assert.equal(h.submits.length, 1);
  });

  it("readMovement reconstruye por hash y no confunde un pago con un saldo reclamable", async () => {
    const h = new FakeHorizon();
    const hot = await getHotAccount(h.deps());
    const p = await sendMovement(pay(), idemFor("k-read"), undefined, h.deps());
    const c = await sendMovement(claim(), idemFor("c-read", "claim"), undefined, h.deps());
    assert.equal((await readMovement(p.movement.hash, hot, h.deps()))?.kind, "payment");
    assert.equal((await readMovement(c.movement.hash, hot, h.deps()))?.kind, "claim");
    assert.equal(await readMovement("f".repeat(64), hot, h.deps()), null);
    assert.equal(await readMovement("../accounts", hot, h.deps()), null);
  });
});

describe("Límites y fugas", () => {
  it("límite por hora por app: 429 payment_limited con Retry-After", () => {
    const l = movementLimits(`app_limite${Date.now()}`, "203.0.113.9", false);
    for (let i = 0; i < 20; i++) {
      l.check();
      l.take();
    }
    for (const f of [l.check, l.take]) {
      assert.throws(f, (e: unknown) => {
        isCode("payment_limited", 429)(e);
        assert.ok(Number((e as ApiError).headers?.["Retry-After"]) > 0);
        return true;
      });
    }
  });

  it("check no gasta; un 429 por IP no gasta el cupo de la app", () => {
    // El tope global (60/h) se prueba aparte: aquí uno grande para aislar los límites por app e IP.
    const BIG_GLOBAL = 10_000;
    const app = `app_peek${Date.now()}`;
    const a = movementLimits(app, "203.0.113.10", false, BIG_GLOBAL);
    for (let i = 0; i < 100; i++) a.check();
    for (let i = 0; i < 20; i++) a.take();
    assert.throws(a.take, isCode("payment_limited", 429));
    // Otra app agota la IP; la app nueva no pierde cupo por los 429 de esa IP.
    const ip = "203.0.113.11";
    for (let i = 0; i < 2; i++) {
      const other = movementLimits(`app_otra${i}${Date.now()}`, ip, false, BIG_GLOBAL);
      for (let k = 0; k < 20; k++) other.take();
    }
    const nueva = `app_nueva${Date.now()}`;
    const fresh = movementLimits(nueva, ip, false, BIG_GLOBAL);
    for (let i = 0; i < 5; i++) assert.throws(fresh.take, isCode("payment_limited", 429));
    const elsewhere = movementLimits(nueva, "203.0.113.12", false, BIG_GLOBAL);
    for (let i = 0; i < 20; i++) elsewhere.take(); // los 5 rechazos de arriba no le gastaron cupo
    assert.throws(elsewhere.take, isCode("payment_limited", 429));
  });

  it("intentos por app e IP (cuentan los rechazados por destino): 429 attempts_limited antes de consultar Horizon", async () => {
    const l = movementLimits(`app_intentos${Date.now()}`, "203.0.113.20", false);
    for (let i = 0; i < 60; i++) l.attempt();
    assert.throws(l.attempt, isCode("attempts_limited", 429));
    // De punta a punta: con el cupo agotado, un destino inexistente ya no llega a planMovement.
    const h = new FakeHorizon();
    let destLookups = 0;
    const orig = h.fetch;
    h.fetch = async (i, init) => {
      if (String(i).includes("/accounts/G") && !String(i).includes(HOT.publicKey()) && !String(i).includes("/transactions")) destLookups++;
      return orig(i, init);
    };
    const fresh = Keypair.random().publicKey();
    await assert.rejects(sendMovement(pay({ destination: fresh, amount: "0.5000000" }), idemFor("k-att"), lim(() => {}, { attempt: l.attempt }), h.deps()), isCode("attempts_limited", 429));
    assert.equal(destLookups, 1, "solo la búsqueda del marcador; el destino no se consulta");
  });

  it("con el límite de envíos agotado, un pago nuevo da 429 sin validar el destino ni entrar a la cola; el replay sigue funcionando", async () => {
    const h = new FakeHorizon();
    const first = await sendMovement(pay(), idemFor("k-lim-1"), undefined, h.deps());
    const exhausted = lim(() => assert.fail("no debe gastar"), {
      check: () => {
        throw new ApiError(429, "payment_limited", "límite");
      },
    });
    let calls = 0;
    const orig = h.fetch;
    h.fetch = async (i, init) => (calls++, orig(i, init));
    await assert.rejects(sendMovement(pay(), idemFor("k-lim-2"), exhausted, h.deps()), isCode("payment_limited", 429));
    assert.ok(calls <= 2, `consultas antes del 429: ${calls}`);
    const again = await sendMovement(pay(), idemFor("k-lim-1"), exhausted, h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.movement.hash, first.movement.hash);
  });

  it(`tope de movimientos en curso: más de ${MAX_MOVEMENTS_IN_FLIGHT} a la vez → 503 movements_busy sin consultar nada`, async () => {
    const h = new FakeHorizon();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const orig = h.fetch;
    h.fetch = async (i, init) => {
      await gate;
      return orig(i, init);
    };
    const running = Array.from({ length: MAX_MOVEMENTS_IN_FLIGHT }, (_, i) => sendMovement(pay(), idemFor(`k-busy-${i}`), undefined, h.deps()).catch((e) => e));
    await assert.rejects(sendMovement(pay(), idemFor("k-busy-x"), undefined, h.deps()), isCode("movements_busy", 503));
    release();
    await Promise.all(running);
  });

  it("ninguna respuesta ni error contiene la llave secreta S…", async () => {
    const h = new FakeHorizon();
    const r = await sendMovement(pay(), idemFor("k-leak"), undefined, h.deps());
    const err = await sendMovement(pay({ destination: HOT.publicKey() }), idemFor("k-leak2"), undefined, h.deps()).catch((e) => e);
    const text = JSON.stringify([paymentView(r.movement, HOT_VIEW), r.movement, String(err), (err as Error).message]);
    assert.ok(!text.includes(HOT.secret()));
  });

  it("los webhooks de ejemplo de pagos y saldos reclamables van marcados como simulados", () => {
    for (const t of ["payment.completed", "claim.created"] as const) {
      const e = buildSampleEvent(t, APP, T0);
      assert.equal(e.type, t);
      assert.equal(e.data.simulated, true);
      assert.equal(e.data.livemode, false);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Ronda 3: concurrencia-3 y grifos-6                                  */
/* ------------------------------------------------------------------ */

describe("concurrencia-3 · reintentos de pagos y devolución del cupo", () => {
  /** Límites que cuentan lo gastado y lo devuelto. */
  const counting = () => {
    const c = { take: 0, giveBack: 0, lookup: 0 };
    const limits = lim(() => void c.take++, { giveBack: () => void c.giveBack++, lookup: () => void c.lookup++ });
    return { c, limits };
  };

  it("tx_insufficient_fee: espera la secuencia y reintenta; paga una vez y no devuelve el cupo", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_insufficient_fee", ops: [], bump: true }];
    const { c, limits } = counting();
    const r = await sendMovement(pay(), idemFor("k-fee"), limits, h.deps());
    assert.equal(r.replayed, false);
    assert.equal(h.submits.length, 2);
    assert.equal(landedWith(h, "k-fee"), 1);
    assert.deepEqual([c.take, c.giveBack], [1, 0]);
  });

  it("503 TRY_AGAIN_LATER: espera y reintenta con la misma marca", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    const r = await sendMovement(pay(), idemFor("k-503"), undefined, h.deps());
    assert.equal(r.replayed, false);
    assert.equal(h.submits.length, 2);
    assert.ok(h.now - T0 < 30_000, "no esperó la ventana de la transacción");
    assert.equal(landedWith(h, "k-503"), 1);
  });

  it("503 que sí entró: el reintento choca con el marcador y devuelve ESE pago como primero (replayed: false)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503"];
    h.ambiguousLands503 = true;
    const r = await sendMovement(pay(), idemFor("k-503b"), undefined, h.deps());
    assert.equal(r.replayed, false, "lo envió esta petición: el webhook sale");
    assert.equal(r.movement.hash, Buffer.from(h.submits[0].hash()).toString("hex"));
    assert.equal(landedWith(h, "k-503b"), 1);
  });

  it("503 repetido: 503 horizon_unavailable con Retry-After y el cupo NO se devuelve (pudo entrar)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503", "503", "503"];
    const { c, limits } = counting();
    await assert.rejects(sendMovement(pay(), idemFor("k-503c"), limits, h.deps()), (e: unknown) => {
      isCode("horizon_unavailable", 503)(e);
      assert.equal((e as ApiError).headers?.["Retry-After"], "10");
      return true;
    });
    assert.deepEqual([c.take, c.giveBack], [1, 0]);
  });

  it("503 que sí entró y luego horizon_unavailable: el replay que lo encuentra manda el webhook (una vez)", async () => {
    const h = new FakeHorizon();
    h.submitPlan = ["503", "503", "503"];
    h.ambiguousLands503 = true;
    const orig = h.fetch;
    h.fetch = async (input, init) => {
      const res = await orig(input, init);
      // Solo el primer 503 entra a la red; los siguientes no.
      if (String(input).endsWith("/transactions") && init?.method === "POST") h.ambiguousLands503 = false;
      return res;
    };
    const idem = idemFor("k-503-land");
    await assert.rejects(sendMovement(pay(), idem, undefined, h.deps()), isCode("horizon_unavailable", 503));
    assert.equal(landedWith(h, "k-503-land"), 1);
    const again = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(again.replayed, true);
    assert.equal(again.movement.hash, Buffer.from(h.submits[0].hash()).toString("hex"));
    assert.equal(again.announce, true, "el envío pudo entrar: el webhook no se pierde");
    const third = await sendMovement(pay(), idem, undefined, h.deps());
    assert.equal(third.announce, false, "solo una vez");
  });

  it("tx_insufficient_fee sin transacción propia pendiente (surge pricing): un reintento corto y falla rápido, sin esperar la secuencia", async () => {
    resetSettlementState();
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_insufficient_fee", ops: [] }, { tx: "tx_insufficient_fee", ops: [] }, { tx: "tx_insufficient_fee", ops: [] }];
    const { c, limits } = counting();
    await assert.rejects(sendMovement(pay(), idemFor("k-surge"), limits, h.deps()), isCode("payment_failed", 502));
    assert.equal(h.submits.length, 2, "un solo reintento");
    assert.ok(h.now - T0 < 10_000, `no esperó la secuencia (tardó ${h.now - T0} ms)`);
    assert.deepEqual([c.take, c.giveBack], [1, 1], "no salió nada: el cupo se devuelve");
  });

  it("rechazo definitivo (nada pudo entrar): el cupo de app e IP se devuelve", async () => {
    const h = new FakeHorizon();
    h.submitPlan = [{ tx: "tx_failed", ops: ["op_malformed", "op_success"] }];
    const { c, limits } = counting();
    await assert.rejects(sendMovement(pay(), idemFor("k-def"), limits, h.deps()), isCode("payment_failed", 502));
    assert.deepEqual([c.take, c.giveBack], [1, 1]);
  });

  it("movementLimits: giveBack devuelve exactamente lo que gastó take", () => {
    const app = `app_devuelve${Date.now()}`;
    const l = movementLimits(app, "203.0.113.77", false, 10_000);
    for (let i = 0; i < 20; i++) {
      l.take();
      l.giveBack!();
    }
    for (let i = 0; i < 20; i++) l.take(); // nada se perdió
    assert.throws(l.take, isCode("payment_limited", 429));
  });
});

describe("grifos-6 · caché y límite de la búsqueda de replay", () => {
  it("un replay sale de la caché: ni límite de consultas ni GET a Horizon", async () => {
    const h = new FakeHorizon();
    const first = await sendMovement(pay(), idemFor("k-cache"), undefined, h.deps());
    let calls = 0;
    const orig = h.fetch;
    h.fetch = async (i, init) => (calls++, orig(i, init));
    let lookups = 0;
    for (let i = 0; i < 10; i++) {
      const again = await sendMovement(pay(), idemFor("k-cache"), lim(() => assert.fail("no gasta"), { lookup: () => void lookups++ }), h.deps());
      assert.equal(again.replayed, true);
      assert.equal(again.movement.hash, first.movement.hash);
    }
    assert.equal(calls, 0);
    assert.equal(lookups, 0);
  });

  it("sin caché, el límite de consultas de estado va ANTES de cualquier GET a Horizon", async () => {
    const h = new FakeHorizon();
    await sendMovement(pay(), idemFor("k-lookup"), undefined, h.deps());
    resetPaymentState(); // otra instancia: sin caché
    let calls = 0;
    const orig = h.fetch;
    h.fetch = async (i, init) => (calls++, orig(i, init));
    const limited = lim(() => {}, {
      lookup: () => {
        throw new ApiError(429, "lookups_limited", "x");
      },
    });
    await assert.rejects(sendMovement(pay(), idemFor("k-lookup"), limited, h.deps()), isCode("lookups_limited", 429));
    assert.equal(calls, 0);
  });

  it("un «no se ha usado» se recuerda unos segundos (el marcador sigue evitando el doble pago: ver op_already_exists)", async () => {
    const h = new FakeHorizon();
    let lookups = 0;
    const l = lim(() => {}, {
      check: () => {
        throw new ApiError(429, "payment_limited", "x"); // corta después de la búsqueda
      },
      lookup: () => void lookups++,
    });
    await assert.rejects(sendMovement(pay(), idemFor("k-miss"), l, h.deps()), isCode("payment_limited", 429));
    await assert.rejects(sendMovement(pay(), idemFor("k-miss"), l, h.deps()), isCode("payment_limited", 429));
    assert.equal(lookups, 1, "la segunda usó el «no» guardado");
  });
});
