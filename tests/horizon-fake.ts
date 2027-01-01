/*
 * Horizon de testnet de mentira, con paginación por cursor, retraso de ingesta y «otra instancia» que paga en paralelo,
 * para las pruebas (no es un archivo de pruebas). Cualquier URL que no se simule lanza.
 */
import { Asset, Keypair, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { orderMemo } from "../src/lib/server/orders";
import type { SettlementDeps } from "../src/lib/server/settlement";

export const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
export const TESTNET = "https://horizon-testnet.stellar.org";
export const MAINNET = "https://horizon.stellar.org";
export const HOT = Keypair.random();
export const DEST = Keypair.random().publicKey();
export const ATTACKER = Keypair.random().publicKey();

type Rec = Record<string, unknown>;

export class Horizon {
  now = T0;
  /** Todos los pagos que existen en la red (más nuevo primero), con el instante en que entraron. */
  payments: (Rec & { _at: number })[] = [];
  accounts = new Map<string, { sequence: string; balances: Rec[]; _history: { at: number; seq: string }[] }>();
  mainnetAccounts = new Set<string>();
  submits: Transaction[] = [];
  urls: string[] = [];
  landed = new Map<string, { ledger: number; at: number }>();
  ledger = 1000;
  /** Si no es null, la historia de Horizon se quedó congelada en ese instante (retraso de ingesta). */
  historyFrozenAt: number | null = null;
  /** Respuestas forzadas para POST /transactions. */
  submitPlan: ("ok" | "timeout" | "bad_seq_other_instance")[] = [];
  /** Enlace «next» que devuelve la paginación (para probar SSRF). */
  nextHost = TESTNET;
  /** Cuentas marcador: cuenta → instante en que entró y la transacción que la creó. */
  markers = new Map<string, { at: number; tx: Rec }>();

  /** La transacción `hash` de la cuenta caliente creó también la cuenta marcador `marker` (como hace settlement.ts). */
  applyMarker(marker: string, source: string, memo: string, hash: string, at = this.now) {
    this.markers.set(marker, { at, tx: { hash, source_account: source, memo, memo_type: "text", successful: true, created_at: new Date(at).toISOString() } });
  }

  constructor() {
    this.setAccount(HOT.publicKey(), "100", [{ asset_type: "native", balance: "5000.0000000" }]);
    this.setAccount(DEST, "1", [{ asset_type: "native", balance: "10000.0000000" }]);
  }

  setAccount(id: string, sequence: string, balances: Rec[]) {
    this.accounts.set(id, { sequence, balances, _history: [{ at: 0, seq: sequence }] });
  }

  private visibleAt() {
    return this.historyFrozenAt ?? Infinity;
  }

  deps(env: NodeJS.ProcessEnv = { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "test" }): SettlementDeps {
    return { fetch: this.fetch as typeof fetch, env, now: () => this.now, sleep: async (ms) => void (this.now += ms), persistSecret: async () => {} };
  }

  private json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }

  /** Aplica un pago de la cuenta caliente (sea nuestro envío o el de «otra instancia»). */
  apply(source: string, to: string, amount: string, memo: string, hash: string, asset: Asset = Asset.native(), at = this.now) {
    this.ledger += 1;
    this.landed.set(hash, { ledger: this.ledger, at });
    this.payments.unshift({
      _at: at,
      type: asset.isNative() ? "payment" : "path_payment_strict_receive",
      created_at: new Date(at).toISOString(),
      transaction_hash: hash,
      transaction_successful: true,
      from: source,
      to,
      amount,
      asset_type: asset.isNative() ? "native" : "credit_alphanum4",
      asset_code: asset.isNative() ? undefined : asset.getCode(),
      asset_issuer: asset.isNative() ? undefined : asset.getIssuer(),
      transaction: { memo, memo_type: "text", ledger: this.ledger, successful: true },
    });
    const acc = this.accounts.get(source);
    if (acc) {
      acc.sequence = String(BigInt(acc.sequence) + BigInt(1));
      acc._history.push({ at, seq: acc.sequence });
    }
  }

  /** Spam: muchos pagos diminutos DE un atacante HACIA la cuenta caliente (aparecen en /accounts/{hot}/payments). */
  spamIncoming(n: number) {
    for (let i = 0; i < n; i++) {
      this.payments.unshift({
        _at: this.now,
        type: "payment",
        created_at: new Date(this.now).toISOString(),
        transaction_hash: i.toString(16).padStart(64, "f"),
        transaction_successful: true,
        from: ATTACKER,
        to: HOT.publicKey(),
        amount: "0.0000001",
        asset_type: "native",
        transaction: { memo: "spam", memo_type: "text", ledger: this.ledger, successful: true },
      });
    }
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    this.urls.push(url);
    if (url.startsWith(`${MAINNET}/accounts/`)) {
      const id = url.split("/accounts/")[1];
      return this.mainnetAccounts.has(id) ? this.json(200, { id }) : this.json(404, {});
    }
    if (url.startsWith("https://friendbot.stellar.org")) return this.json(200, {});
    if (!url.startsWith(`${TESTNET}/`)) throw new Error(`URL fuera de Horizon de testnet: ${url}`);
    const u = new URL(url);
    const path = u.pathname;
    const vis = this.visibleAt();

    if (path === "/" && !init?.method) {
      const closed = Math.min(this.now, vis);
      return this.json(200, {
        network_passphrase: Networks.TESTNET,
        history_latest_ledger: this.ledger,
        history_latest_ledger_closed_at: new Date(Math.floor(closed / 1000) * 1000).toISOString(),
      });
    }

    if (path === "/transactions" && init?.method === "POST") {
      const xdr = decodeURIComponent(String(init.body).replace(/^tx=/, ""));
      const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET) as Transaction;
      this.submits.push(tx);
      const hash = Buffer.from(tx.hash()).toString("hex");
      const op = tx.operations[0] as unknown as Rec;
      const memo = Buffer.from(tx.memo.value as Uint8Array).toString("utf8");
      const acc = this.accounts.get(tx.source)!;
      const mode = this.submitPlan.shift() ?? "ok";
      const markerOp = tx.operations[1];
      const marker = markerOp?.type === "createAccount" ? markerOp.destination : null;
      if (mode === "bad_seq_other_instance") {
        // Otra instancia de Vercel pagó ESTA MISMA orden un instante antes con el mismo número de secuencia
        // (misma orden = misma cuenta marcador).
        this.apply(tx.source, op.destination as string, op.amount as string, memo, "e".repeat(64));
        if (marker) this.applyMarker(marker, tx.source, memo, "e".repeat(64));
        return this.json(400, { extras: { result_codes: { transaction: "tx_bad_seq" } } });
      }
      if (BigInt(tx.sequence) !== BigInt(acc.sequence) + BigInt(1)) {
        return this.json(400, { extras: { result_codes: { transaction: "tx_bad_seq" } } });
      }
      if (marker && (this.markers.has(marker) || this.accounts.has(marker))) {
        // La red rechaza la transacción completa: la cuenta marcador ya existe (la orden ya se pagó).
        return this.json(400, { extras: { result_codes: { transaction: "tx_failed", operations: ["op_success", "op_already_exists"] } } });
      }
      const isPath = op.type === "pathPaymentStrictReceive";
      this.apply(tx.source, op.destination as string, (isPath ? op.destAmount : op.amount) as string, memo, hash, (isPath ? op.destAsset : op.asset) as Asset);
      if (marker) this.applyMarker(marker, tx.source, memo, hash);
      if (mode === "timeout") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      return this.json(200, { hash, ledger: this.ledger, successful: true });
    }

    let m = /^\/transactions\/([0-9a-f]{64})$/.exec(path);
    if (m) {
      const l = this.landed.get(m[1]);
      return l && l.at <= vis ? this.json(200, { hash: m[1], ledger: l.ledger, successful: true }) : this.json(404, {});
    }
    m = /^\/accounts\/([A-Z0-9]{56})\/payments$/.exec(path);
    if (m) {
      const id = m[1];
      const all = this.payments.filter((p) => p._at <= vis && (p.from === id || p.to === id));
      const offset = Number(u.searchParams.get("cursor") ?? 0);
      const limit = Number(u.searchParams.get("limit") ?? 10);
      const records = all.slice(offset, offset + limit).map(({ _at, ...r }) => (void _at, r));
      return this.json(200, {
        _links: { next: { href: `${this.nextHost}/accounts/${id}/payments?order=desc&limit=${limit}&join=transactions&cursor=${offset + limit}` } },
        _embedded: { records },
      });
    }
    m = /^\/accounts\/([A-Z0-9]{56})\/transactions$/.exec(path);
    if (m && this.markers.has(m[1])) {
      const mk = this.markers.get(m[1])!;
      return this.json(200, { _embedded: { records: mk.at <= vis ? [mk.tx] : [] } });
    }
    if (m) {
      // Una transacción por hash (el spam de pagos de este fake usa un hash por pago: el peor caso para nosotros).
      const id = m[1];
      const seen = new Set<string>();
      const all = this.payments
        .filter((p) => p._at <= vis && (p.from === id || p.to === id))
        .filter((p) => (seen.has(p.transaction_hash as string) ? false : (seen.add(p.transaction_hash as string), true)))
        .map((p) => {
          const t = p.transaction as Rec;
          return { hash: p.transaction_hash, source_account: p.from, memo: t.memo, memo_type: t.memo_type, successful: t.successful, created_at: p.created_at, ledger: t.ledger };
        });
      const offset = Number(u.searchParams.get("cursor") ?? 0);
      const limit = Number(u.searchParams.get("limit") ?? 10);
      return this.json(200, {
        _links: { next: { href: `${this.nextHost}/accounts/${id}/transactions?order=desc&limit=${limit}&cursor=${offset + limit}` } },
        _embedded: { records: all.slice(offset, offset + limit) },
      });
    }
    m = /^\/transactions\/([0-9a-f]{64})\/operations$/.exec(path);
    if (m) {
      const records = this.payments.filter((p) => p._at <= vis && p.transaction_hash === m![1]).map(({ _at, ...r }) => (void _at, r));
      return this.json(200, { _embedded: { records } });
    }
    m = /^\/accounts\/([A-Z0-9]{56})$/.exec(path);
    if (m && this.markers.has(m[1])) {
      const mk = this.markers.get(m[1])!;
      return mk.at <= vis ? this.json(200, { id: m[1], sequence: "0", balances: [{ asset_type: "native", balance: "1.0000000" }] }) : this.json(404, {});
    }
    if (m) {
      const acc = this.accounts.get(m[1]);
      if (!acc) return this.json(404, {});
      const seen = [...acc._history].reverse().find((h) => h.at <= vis) ?? acc._history[0];
      return this.json(200, { id: m[1], sequence: seen.seq, balances: acc.balances });
    }
    if (path === "/paths/strict-receive") return this.json(200, { _embedded: { records: [{ source_asset_type: "native", source_amount: "1.0000000", path: [] }] } });
    throw new Error(`Ruta de Horizon no simulada: ${path}`);
  };

  paidFor(id: string) {
    return this.payments.filter((p) => p.from === HOT.publicKey() && (p.transaction as Rec).memo === orderMemo(id));
  }
}
