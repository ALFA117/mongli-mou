/* Reclamar en /reclamar/{id} con Freighter: reglas puras y flujo completo con una red y una extensión falsas.
   Las llaves son Keypair.random() de cada corrida. La prueba REAL en testnet está en tests/reclamar-freighter.e2e.ts. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Keypair, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { SegunEstado } from "../src/components/reclamar/SaldoEnVivo";
import { TEXTOS } from "../src/components/reclamar/textos";
import { Abandonado, confirmar, fondear, reclamar, type Deps, type Paso } from "../src/lib/reclamar/flujo";
import {
  accionPara,
  clasificarEnvio,
  EMISOR_USDC,
  estadoConfirmado,
  estadoVisible,
  HORIZON_TESTNET,
  MARGEN_S,
  motivoDeFreighter,
  motivoDeRechazo,
  PASSPHRASE_TESTNET,
  planear,
  revisarReclamo,
  saldoCoincide,
  vencio,
  xlmLibre,
  type CuentaHorizon,
  type Motivo,
  type SaldoPorReclamar,
} from "../src/lib/reclamar/logica";
import { TESTNET_PASSPHRASE, TESTNET_USDC_ISSUER } from "../src/lib/server/settlement";

const YO = Keypair.random();
const OTRO = Keypair.random();
const BALANCE = "00000000" + "ab".repeat(32);
const AHORA = Date.parse("2027-01-10T12:00:00Z");
const usdc: SaldoPorReclamar = { balanceId: BALANCE, asset: "USDC", amount: "5.0000000", destination: YO.publicKey(), expiresAt: "2027-01-12T00:00:00Z" };
const xlm: SaldoPorReclamar = { ...usdc, asset: "XLM", amount: "2.0000000" };

const hexDe = (t: Transaction) => Buffer.from(t.hash()).toString("hex");

const linea = (mas: Record<string, unknown> = {}) => ({
  asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: EMISOR_USDC, balance: "0.0000000", limit: "100.0000000", ...mas,
});
const cuenta = (xlmBalance: string, lineas: ReturnType<typeof linea>[] = []): CuentaHorizon => ({
  sequence: "100", subentry_count: lineas.length, balances: [...lineas, { asset_type: "native", balance: xlmBalance }],
});

describe("Reclamar: constantes", () => {
  it("la red y el emisor son los mismos que usa el servidor", () => {
    assert.equal(PASSPHRASE_TESTNET, TESTNET_PASSPHRASE);
    assert.equal(EMISOR_USDC, TESTNET_USDC_ISSUER);
  });
});

describe("Reclamar: qué necesita la cuenta", () => {
  it("sin cuenta: hay que fondear", () => assert.deepEqual(planear(xlm, null), { ok: false, motivo: "sin_fondear" }));
  it("XLM no necesita trustline", () => assert.deepEqual(planear(xlm, cuenta("10")), { ok: true, agregarTrustline: false, comision: 10_000 }));
  it("USDC sin trustline: se agrega; con ella, no", () => {
    assert.deepEqual(planear(usdc, cuenta("10")), { ok: true, agregarTrustline: true, comision: 10_000 });
    assert.deepEqual(planear(usdc, cuenta("10", [linea()])), { ok: true, agregarTrustline: false, comision: 10_000 });
  });
  it("una trustline a otro emisor de «USDC» no cuenta", () => {
    const p = planear(usdc, cuenta("10", [linea({ asset_issuer: OTRO.publicKey() })]));
    assert.equal(p.ok && p.agregarTrustline, true);
  });
  it("la reserva: 1 XLM de base + 0.5 de la trustline + comisión", () => {
    assert.deepEqual(planear(usdc, cuenta("1.5019999")), { ok: false, motivo: "sin_reserva" });
    assert.equal(planear(usdc, cuenta("1.5020000")).ok, true);
    assert.deepEqual(planear(xlm, cuenta("1.0009999")), { ok: false, motivo: "sin_reserva" });
    assert.equal(planear(xlm, cuenta("1.0010000")).ok, true);
  });
  it("lo comprometido en ofertas y las reservas patrocinadas cuentan", () => {
    const c = cuenta("5");
    c.balances[0].selling_liabilities = "1.0000000";
    c.num_sponsoring = 2;
    c.num_sponsored = 1;
    assert.equal(xlmLibre(c), BigInt(25_000_000)); // 5 − 1 − (2 + 2 − 1) × 0.5
  });
  it("trustline llena o bloqueada", () => {
    assert.deepEqual(planear(usdc, cuenta("10", [linea({ balance: "95.0000001" })])), { ok: false, motivo: "trustline_llena" });
    assert.deepEqual(planear(usdc, cuenta("10", [linea({ balance: "94", buying_liabilities: "2" })])), { ok: false, motivo: "trustline_llena" });
    assert.deepEqual(planear(usdc, cuenta("10", [linea({ is_authorized: false })])), { ok: false, motivo: "trustline_no_autorizada" });
  });
});

describe("Reclamar: el saldo de la red", () => {
  const enRed = { asset: `USDC:${EMISOR_USDC}`, amount: "5.0000000", claimants: [{ destination: OTRO.publicKey() }, { destination: YO.publicKey() }] };
  it("debe ser el mismo activo, monto y destinatario", () => {
    assert.equal(saldoCoincide(usdc, enRed), true);
    assert.equal(saldoCoincide(usdc, { ...enRed, amount: "4.9999999" }), false);
    assert.equal(saldoCoincide(usdc, { ...enRed, asset: `USDC:${OTRO.publicKey()}` }), false);
    assert.equal(saldoCoincide(usdc, { ...enRed, claimants: [{ destination: OTRO.publicKey() }] }), false);
    assert.equal(saldoCoincide(xlm, { ...enRed, asset: "native", amount: "2" }), true);
  });
  it("vence con el reloj de la red, en el segundo exacto", () => {
    const t = Date.parse(usdc.expiresAt!);
    assert.equal(vencio(usdc, t - 1), false);
    assert.equal(vencio(usdc, t), true);
    assert.equal(vencio({ ...usdc, expiresAt: undefined }, t), false);
  });
});

describe("Reclamar: respuestas de Freighter y de la red", () => {
  it("rechazo de la persona frente a error", () => {
    assert.equal(motivoDeFreighter({ code: -4, message: "The user rejected this request." }), "cancelado");
    assert.equal(motivoDeFreighter({ code: -1, message: "User declined access" }), "cancelado");
    assert.equal(motivoDeFreighter({ code: -1, message: "The wallet encountered an internal error." }), "error_freighter");
  });
  it("sin respuesta, 504 o 503: quizá salió", () => {
    for (const s of [null, 504, 503, 500, 408]) assert.equal(clasificarEnvio(s, null), "quiza", String(s));
    assert.equal(clasificarEnvio(200, null), "quiza");
    assert.equal(clasificarEnvio(200, { hash: "a" }), "si");
    assert.equal(clasificarEnvio(400, {}), "no");
    assert.equal(clasificarEnvio(429, null), "no");
  });
  it("códigos de rechazo", () => {
    const de = (transaction: string, operations?: string[]) => motivoDeRechazo({ extras: { result_codes: { transaction, operations } } }).motivo;
    assert.equal(de("tx_failed", ["op_success", "op_does_not_exist"]), "desaparecio");
    assert.equal(de("tx_failed", ["op_cannot_claim"]), "vencido");
    assert.equal(de("tx_failed", ["op_no_trust"]), "falta_trustline");
    assert.equal(de("tx_failed", ["op_low_reserve"]), "sin_reserva");
    assert.equal(de("tx_too_late"), "firma_tardia");
    assert.equal(de("tx_bad_seq"), "secuencia");
    assert.equal(de("tx_bad_auth"), "firma_invalida");
    assert.equal(de("tx_algo_nuevo"), "rechazada");
    assert.equal(motivoDeRechazo(null, 429).motivo, "saturada");
  });
  it("respuesta perdida: solo «no salió» cuando la red ya pasó el vencimiento", () => {
    const vence = 1_000;
    assert.equal(revisarReclamo({ successful: true }, 0, vence), "reclamado");
    assert.equal(revisarReclamo({ successful: false }, 0, vence), "rechazada");
    assert.equal(revisarReclamo(null, vence * 1000, vence), "espera");
    assert.equal(revisarReclamo(null, (vence + MARGEN_S) * 1000, vence), "espera");
    assert.equal(revisarReclamo(null, (vence + MARGEN_S) * 1000 + 1, vence), "no_salio");
  });
  it("con la duda abierta el botón nunca ofrece firmar otra vez", () => {
    assert.equal(accionPara("quiza"), "revisar");
    assert.equal(accionPara("ya_reclamado"), null);
    assert.equal(accionPara("falta_trustline"), "trustline");
    assert.equal(accionPara("no_salio"), "reclamar");
  });
  it("cada motivo tiene aviso en los dos idiomas y ninguno sale vacío", () => {
    const d = { destino: "GAAAAA…BBBBBB", activa: "GCCCCC…DDDDDD", asset: "USDC" };
    const es = Object.keys(TEXTOS.es.avisos) as Motivo[];
    assert.deepEqual(es, Object.keys(TEXTOS.en.avisos));
    for (const m of es) {
      for (const l of ["es", "en"] as const) {
        const a = TEXTOS[l].avisos[m](d);
        assert.ok(a.titulo.length > 5 && a.texto.length > 10, `${l} ${m}`);
      }
      assert.notEqual(TEXTOS.es.avisos[m](d).texto, TEXTOS.en.avisos[m](d).texto);
    }
  });
});

/* ------------------------------ Flujo con red y extensión falsas ------------------------------ */

type Mundo = {
  instalada?: boolean;
  red?: string;
  direccion?: string;
  acceso?: { code: number; message: string };
  firma?: "bien" | "rechaza" | "otra_tx";
  cuenta?: CuentaHorizon | null;
  saldo?: boolean;
  /** Respuestas del envío, o "cae" si se pierde la conexión. */
  envio?: { status: number; body: unknown } | "cae";
  /** Lo que Horizon dice del hash en cada consulta. */
  tx?: ({ successful: boolean } | null)[];
  /** Segundos que avanza el reloj de la red en cada lectura. */
  avance?: number;
  cobro?: string;
};

function mundo(m: Mundo) {
  const pasos: Paso[] = [];
  const enviadas: Transaction[] = [];
  let firmas = 0;
  let reloj = AHORA;
  const txs = [...(m.tx ?? [])];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const c = m.cuenta === undefined ? cuenta("10", [linea()]) : m.cuenta;
  const deps: Deps = {
    freighter: {
      isConnected: async () => ({ isConnected: m.instalada !== false }),
      getNetworkDetails: async () => ({ network: "TESTNET", networkUrl: "", networkPassphrase: m.red ?? PASSPHRASE_TESTNET }),
      requestAccess: async () => (m.acceso ? { address: "", error: m.acceso } : { address: m.direccion ?? YO.publicKey() }),
      signTransaction: async (xdr, opts) => {
        firmas++;
        assert.equal(opts?.networkPassphrase, PASSPHRASE_TESTNET);
        assert.equal(opts?.address, YO.publicKey());
        if (m.firma === "rechaza") return { signedTxXdr: "", signerAddress: "", error: { code: -4, message: "The user rejected this request." } };
        const t = TransactionBuilder.fromXdr(xdr, m.firma === "otra_tx" ? "Public Global Stellar Network ; September 2015" : PASSPHRASE_TESTNET) as Transaction;
        if (m.firma === "otra_tx") {
          const b = TransactionBuilder.cloneFrom(t, { fee: "777", networkPassphrase: PASSPHRASE_TESTNET }).build();
          b.sign(YO);
          return { signedTxXdr: b.toXdr(), signerAddress: YO.publicKey() };
        }
        t.sign(YO);
        return { signedTxXdr: t.toXdr(), signerAddress: YO.publicKey() };
      },
    },
    esperar: async () => {},
    fetch: (async (input: string, init?: RequestInit) => {
      const u = String(input);
      if (u.startsWith("https://friendbot.stellar.org")) return json(200, {});
      const ruta = u.slice(HORIZON_TESTNET.length);
      if (init?.method === "POST") {
        const t = TransactionBuilder.fromXdr(new URLSearchParams(String(init.body)).get("tx")!, PASSPHRASE_TESTNET) as Transaction;
        enviadas.push(t);
        if (m.envio === "cae") throw new TypeError("Failed to fetch");
        return m.envio ? json(m.envio.status, m.envio.body) : json(200, { hash: hexDe(t), successful: true });
      }
      if (ruta.startsWith("/ledgers")) {
        const closed_at = new Date(reloj).toISOString();
        reloj += (m.avance ?? 5) * 1000;
        return json(200, { _embedded: { records: [{ closed_at }] } });
      }
      if (ruta.startsWith("/accounts/")) return c ? json(200, c) : json(404, {});
      if (ruta.startsWith("/transactions/")) {
        const t = txs.length ? txs.shift() : null;
        return t ? json(200, t) : json(404, {});
      }
      if (ruta.includes("/operations")) {
        return json(200, { _embedded: { records: m.cobro ? [{ type: "claim_claimable_balance", source_account: m.cobro, transaction_hash: "c".repeat(64) }] : [] } });
      }
      if (ruta.startsWith("/claimable_balances/")) {
        return m.saldo === false ? json(404, {}) : json(200, { asset: `USDC:${EMISOR_USDC}`, amount: "5.0000000", claimants: [{ destination: YO.publicKey() }] });
      }
      throw new Error(`Ruta sin simular: ${ruta}`);
    }) as typeof fetch,
  };
  return { deps, pasos, enviadas, firmas: () => firmas, op: { avisar: (p: Paso) => void pasos.push(p), vigente: () => true } };
}

/** Corre el flujo y dice en qué motivo terminó (o «listo»). */
async function correr(m: Mundo, s = usdc, aceptaTrustline = false) {
  const w = mundo(m);
  const r = await reclamar(s, { ...w.op, aceptaTrustline }, w.deps);
  return { ...w, r, fin: r.ok ? "listo" : r.motivo };
}

describe("Reclamar: flujo", () => {
  it("camino feliz: una operación, vigencia corta y el hash que se armó", async () => {
    const w = await correr({});
    assert.equal(w.fin, "listo");
    assert.deepEqual(w.pasos, ["conectando", "revisando", "firmando", "enviando"]);
    const [t] = w.enviadas;
    assert.deepEqual(t.operations.map((o) => o.type), ["claimClaimableBalance"]);
    assert.equal(t.sequence, "101");
    assert.equal(Number(t.timeBounds?.maxTime), AHORA / 1000 + 180);
    assert.equal(w.r.ok && w.r.hash, hexDe(t));
  });
  it("sin extensión, otra red u otra cuenta: no se pide firma", async () => {
    for (const [m, fin] of [
      [{ instalada: false }, "sin_freighter"],
      [{ red: "Public Global Stellar Network ; September 2015" }, "red_equivocada"],
      [{ direccion: OTRO.publicKey() }, "cuenta_equivocada"],
      [{ acceso: { code: -4, message: "The user rejected this request." } }, "cancelado"],
      [{ direccion: "" }, "error_freighter"],
    ] as [Mundo, string][]) {
      const w = await correr(m);
      assert.equal(w.fin, fin);
      assert.equal(w.firmas(), 0, fin);
    }
  });
  it("cuenta sin fondear, saldo vencido, saldo distinto: no se pide firma", async () => {
    assert.equal((await correr({ cuenta: null })).fin, "sin_fondear");
    assert.equal((await correr({}, { ...usdc, expiresAt: "2027-01-10T11:59:59Z" })).fin, "vencido");
    const w = await correr({}, { ...usdc, amount: "6.0000000" });
    assert.equal(w.fin, "no_coincide");
    assert.equal(w.firmas(), 0);
  });
  it("sin trustline: primero pregunta; con permiso va en la misma transacción y al emisor de Circle", async () => {
    const antes = await correr({ cuenta: cuenta("10") });
    assert.equal(antes.fin, "falta_trustline");
    assert.equal(antes.firmas(), 0);
    const w = await correr({ cuenta: cuenta("10") }, usdc, true);
    assert.deepEqual(w.r.ok && w.r.trustline, true);
    const [linea1, cobro] = w.enviadas[0].operations;
    assert.equal(linea1.type === "changeTrust" && "issuer" in linea1.line && linea1.line.issuer, EMISOR_USDC);
    assert.equal(cobro.type, "claimClaimableBalance");
  });
  it("ya cobrado: dice quién y con qué transacción", async () => {
    const mio = await correr({ saldo: false, cobro: YO.publicKey() });
    assert.deepEqual([mio.fin, !mio.r.ok && mio.r.hash], ["ya_reclamado", "c".repeat(64)]);
    assert.equal((await correr({ saldo: false, cobro: OTRO.publicKey() })).fin, "recuperado");
    // Si Horizon todavía no muestra la operación, no se inventa quién fue.
    assert.equal((await correr({ saldo: false })).fin, "horizon");
  });
  it("firma cancelada o de otra transacción: no se envía nada", async () => {
    for (const [firma, fin] of [["rechaza", "cancelado"], ["otra_tx", "firma_invalida"]] as const) {
      const w = await correr({ firma });
      assert.equal(w.fin, fin);
      assert.equal(w.enviadas.length, 0);
    }
  });
  it("dejar de esperar durante la firma: la firma tardía no se envía", async () => {
    const w = mundo({});
    let vigente = true;
    const op = { avisar: (p: Paso) => void (p === "firmando" && (vigente = false)), vigente: () => vigente };
    await assert.rejects(reclamar(usdc, op, w.deps), Abandonado);
    assert.equal(w.firmas(), 1);
    assert.equal(w.enviadas.length, 0);
  });
  it("rechazo de la red porque alguien ganó: dice que ya se reclamó", async () => {
    const envio = { status: 400, body: { extras: { result_codes: { transaction: "tx_failed", operations: ["op_does_not_exist"] } } } };
    assert.equal((await correr({ envio, cobro: YO.publicKey() })).fin, "ya_reclamado");
  });
  it("respuesta perdida: busca el hash y nunca firma ni envía otra vez", async () => {
    const w = await correr({ envio: "cae", tx: [null, null, { successful: true }] });
    assert.equal(w.fin, "listo");
    assert.equal(w.pasos.at(-1), "confirmando");
    assert.equal(w.firmas(), 1);
    assert.equal(w.enviadas.length, 1);
  });
  it("respuesta perdida y nunca entró: lo dice solo cuando ya venció; si no se puede saber, queda en duda", async () => {
    assert.equal((await correr({ envio: { status: 504, body: {} }, avance: 30 })).fin, "no_salio");
    const w = await correr({ envio: "cae", avance: 0 });
    assert.equal(w.fin, "quiza");
    const p = !w.r.ok ? w.r.pendiente : undefined;
    assert.ok(p);
    const otra = mundo({ tx: [{ successful: true }] });
    assert.deepEqual(await confirmar(p, otra.op, otra.deps), { ok: true, hash: p.hash, trustline: false });
    assert.equal(otra.firmas(), 0);
  });
  it("fondear: sigue si la cuenta ya está; si no aparece, lo dice", async () => {
    const bien = mundo({});
    assert.equal(await fondear(usdc, bien.op, bien.deps), null);
    const mal = mundo({ cuenta: null });
    const r = await fondear(usdc, mal.op, mal.deps);
    assert.equal(r && !r.ok && r.motivo, "friendbot");
  });
});

describe("Reclamar: la confirmación no depende de volver a leer el servidor", () => {
  it("lo que confirma el botón se traduce al estado de la tarjeta; lo que no lo dice, no la cambia", () => {
    assert.equal(estadoConfirmado({ ok: true }), "claimed");
    assert.equal(estadoConfirmado({ ok: false, motivo: "ya_reclamado" }), "claimed");
    assert.equal(estadoConfirmado({ ok: false, motivo: "recuperado" }), "reclaimed");
    assert.equal(estadoConfirmado({ ok: false, motivo: "vencido" }), "expired");
    const otros = (Object.keys(TEXTOS.es.avisos) as Motivo[]).filter((m) => !["ya_reclamado", "recuperado", "vencido"].includes(m));
    for (const motivo of otros) assert.equal(estadoConfirmado({ ok: false, motivo }), null, motivo);
  });

  it("lo confirmado gana a una lectura vieja, y un cobro que ya vio el servidor es definitivo", () => {
    assert.equal(estadoVisible("pending", null), "pending");
    assert.equal(estadoVisible("pending", "claimed"), "claimed");
    assert.equal(estadoVisible("expired", "reclaimed"), "reclaimed");
    assert.equal(estadoVisible("claimed", "expired"), "claimed");
    assert.equal(estadoVisible("reclaimed", null), "reclaimed");
  });

  it("sin ningún intento, la tarjeta enseña lo que mandó el servidor", () => {
    const vistas = { pending: "por reclamar", expired: "venció", claimed: "reclamado", reclaimed: "recuperado" };
    for (const servidor of ["pending", "expired", "claimed", "reclaimed"] as const)
      assert.equal(renderToStaticMarkup(createElement(SegunEstado, { servidor, vistas })), vistas[servidor]);
  });

  it("el botón no vuelve a pedir la página: si esa lectura fallara, se llevaría el resultado y su hash", () => {
    const src = readFileSync(new URL("../src/components/reclamar/ReclamarConFreighter.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /next\/navigation|\.refresh\(/);
  });
});
