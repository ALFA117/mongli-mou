/* Revisión ADVERSARIAL de la liquidación en testnet (settlement.ts y orders.ts).
   Cada bloque intenta romper algo: pagar dos veces, saltarse topes, forzar mainnet, filtrar la llave o hacer SSRF.
   Sin red: Horizon, Friendbot y mainnet se simulan con un fetch falso más completo que el de settlement.test.ts
   (paginación real por cursor, retraso de ingesta de Horizon y «otra instancia» que paga en paralelo). */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { clearCache } from "../src/lib/server/cache";
import { ApiError } from "../src/lib/server/http";
import { createOrder, encodeOrderToken, isOrderId, orderIdFromMemo, orderMemo, verifyOrderToken, type OrderPayload } from "../src/lib/server/orders";
import {
  findSettlement,
  getEvidence,
  getHotAccount,
  readSettlementConfig,
  resetSettlementState,
  settlementMarker,
  settleOrder,
  SETTLEMENT_CAPS,
  TESTNET_USDC_ISSUER,
  type HotAccount,
} from "../src/lib/server/settlement";
import { ATTACKER, DEST, HOT, Horizon, MAINNET, T0, TESTNET } from "./horizon-fake";

const SECRET = "secreto-de-pruebas-adversariales-con-mas-de-32-caracteres";
/** Cambia la última letra por otra distinta: si ya era «A», poner «A» dejaría la llave válida (1 de cada 32). */
const estropeada = (llave: string) => llave.slice(0, -1) + (llave.endsWith("A") ? "B" : "A");

function newOrder(over: Partial<OrderPayload> = {}, now = T0) {
  const { payload, token } = createOrder(
    SECRET,
    { amountMxn: 500, asset: "XLM", amountOut: 238.6, xlmPerUsdc: 9.5, usdMxn: 19.76, feesMxn: 3.5, dest: DEST, ...over },
    now,
  );
  return { order: { ...payload, ...over } as OrderPayload, token };
}

const hotOf = (): HotAccount => ({ secret: HOT.secret(), publicKey: HOT.publicKey(), horizon: TESTNET, passphrase: Networks.TESTNET, generated: false });

beforeEach(() => {
  resetSettlementState();
  clearCache();
});

const isApi = (code: string, status?: number) => (e: unknown) =>
  e instanceof ApiError && e.code === code && (status === undefined || e.status === status);

/* ------------------------------------------------------------------ */
/* 1. Pagar dos veces                                                  */
/* ------------------------------------------------------------------ */

describe("Ataque: pagar dos veces la misma orden", () => {
  it("FALLA REAL 1: spam de pagos entrantes esconde el pago anterior → NO debe volver a pagar (y ya no da 503: marcador)", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    assert.equal(h.paidFor(order.id).length, 1);

    // El atacante manda 2,100 pagos de 0.0000001 XLM a la cuenta caliente (21 transacciones de 100 operaciones).
    h.now += 60_000;
    h.spamIncoming(2_100);
    resetSettlementState(); // otra instancia / proceso nuevo: sin candado en memoria

    const again = await settleOrder(order, h.deps());
    assert.equal(again.reused, true);
    assert.equal(again.settlement.hash, first.settlement.hash);
    assert.equal(h.paidFor(order.id).length, 1, "no hubo segundo pago");
    assert.equal(h.submits.length, 1);
  });

  it("FALLA REAL 1 (token v1 pagado por el código anterior, sin marcador): el spam hace fallar CERRADO → 503, no paga", async () => {
    const h = new Horizon();
    const { order } = newOrder({ v: 1 });
    h.now += 1_000;
    h.apply(HOT.publicKey(), DEST, "50.0000000", orderMemo(order.id), "a".repeat(64));
    h.now += 60_000;
    h.spamIncoming(2_100);
    await assert.rejects(settleOrder(order, h.deps()), isApi("settlement_lookup_incomplete", 503));
    assert.equal(h.paidFor(order.id).length, 1, "no hubo segundo pago");
    assert.equal(h.submits.length, 0);
  });

  it("dos instancias sin candado compartido pagan la misma orden: la red rechaza la segunda por el marcador", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    // La segunda instancia pregunta por el marcador a un nodo de Horizon que todavía no lo ingiere (404) y firma otra
    // transacción con la secuencia correcta: la red la rechaza con op_already_exists en el marcador y devolvemos el
    // pago original, sin un segundo pago.
    const marker = settlementMarker(HOT.secret(), order.id);
    let stale = true;
    const orig = h.fetch;
    h.fetch = async (input, init) => {
      if (stale && String(input) === `${TESTNET}/accounts/${marker}`) {
        stale = false;
        return new Response("{}", { status: 404 });
      }
      return orig(input, init);
    };
    resetSettlementState();
    h.now += 1_000;
    const second = await settleOrder(order, h.deps());
    assert.equal(second.reused, true);
    assert.equal(second.settlement.hash, first.settlement.hash);
    assert.equal(h.submits.length, 2, "la segunda transacción se firmó y la red la rechazó");
    assert.equal(h.paidFor(order.id).length, 1, "un solo pago en la red");
  });

  it("FALLA REAL 2: otra instancia paga la misma orden en paralelo (tx_bad_seq) → no reintenta con otra secuencia", async () => {
    const h = new Horizon();
    h.submitPlan = ["bad_seq_other_instance"];
    const { order } = newOrder();
    const r = await settleOrder(order, h.deps());
    assert.equal(h.paidFor(order.id).length, 1, "un solo pago en la red");
    assert.equal(r.reused, true);
    assert.equal(r.settlement.hash, "e".repeat(64));
    assert.equal(h.submits.length, 1, "no mandó una segunda transacción");
  });

  it("FALLA REAL 2b: otra instancia paga entre nuestra búsqueda del memo y la lectura de la secuencia → no paga otra vez", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    h.now += 1_000;
    const orig = h.fetch;
    let fired = false;
    h.fetch = async (input, init) => {
      if (!fired && String(input) === `${TESTNET}/accounts/${DEST}`) {
        fired = true; // la búsqueda del memo ya terminó; justo ahora Horizon ingiere el pago de la otra instancia
        h.apply(HOT.publicKey(), DEST, "10.0000000", orderMemo(order.id), "e".repeat(64));
        h.applyMarker(settlementMarker(HOT.secret(), order.id), HOT.publicKey(), orderMemo(order.id), "e".repeat(64));
      }
      return orig(input, init);
    };
    const r = await settleOrder(order, h.deps());
    assert.equal(h.paidFor(order.id).length, 1, "un solo pago en la red");
    assert.equal(r.reused, true);
    assert.equal(h.submits.length, 0);
  });

  it("FALLA REAL 3: Horizon con la historia atrasada → no paga a ciegas", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    h.now += 10 * 60_000;
    h.historyFrozenAt = h.now - 3 * 60_000; // la historia de Horizon va 3 min atrás
    await assert.rejects(settleOrder(order, h.deps()), isApi("horizon_lagging", 503));
    assert.equal(h.submits.length, 0);
  });

  it("FALLA REAL 4: timeout que SÍ entró pero Horizon tarda en ingerirlo → el reintento no paga otra vez", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    h.now += 1_000;
    h.submitPlan = ["timeout"];
    // La transacción entra, pero la historia de Horizon se congela justo antes del envío y no la muestra.
    const origFetch = h.fetch;
    h.fetch = async (input, init) => {
      if (init?.method === "POST" && h.historyFrozenAt === null) h.historyFrozenAt = h.now - 1;
      return origFetch(input, init);
    };
    await assert.rejects(settleOrder(order, h.deps()), isApi("settlement_pending", 503));
    assert.equal(h.paidFor(order.id).length, 1);

    // El usuario reintenta mientras Horizon sigue atrasado: no se paga otra vez.
    await assert.rejects(settleOrder(order, h.deps()), (e: unknown) => e instanceof ApiError && e.status === 503);
    assert.equal(h.paidFor(order.id).length, 1, "no hubo segundo pago");
    assert.equal(h.submits.length, 1);

    // Horizon se pone al día: el reintento encuentra el pago original.
    h.historyFrozenAt = null;
    const r = await settleOrder(order, h.deps());
    assert.equal(r.reused, true);
    assert.equal(h.submits.length, 1);
  });

  it("muchas llamadas simultáneas (20) a la misma orden: un solo envío", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    const all = await Promise.all(Array.from({ length: 20 }, () => settleOrder(order, h.deps())));
    assert.equal(new Set(all.map((r) => r.settlement.hash)).size, 1);
    assert.equal(h.submits.length, 1);
  });

  it("10 órdenes distintas en paralelo: 10 pagos, secuencias correctas, memos distintos", async () => {
    const h = new Horizon();
    const orders = Array.from({ length: 10 }, () => newOrder().order);
    await Promise.all(orders.map((o) => settleOrder(o, h.deps())));
    assert.equal(h.submits.length, 10);
    for (const o of orders) assert.equal(h.paidFor(o.id).length, 1);
    assert.equal(new Set(h.submits.map((t) => t.sequence)).size, 10);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Topes, tokens y destino                                          */
/* ------------------------------------------------------------------ */

describe("Ataque: saltarse topes, alterar tokens o cambiar el destino", () => {
  it("token forjado con montos absurdos (posible en desarrollo con el secreto público): nunca más de 50 XLM", async () => {
    const h = new Horizon();
    const { order } = newOrder({ amountOut: 1e12, xlmPerUsdc: 1e9 });
    const r = await settleOrder(order, h.deps());
    assert.ok(Number(r.settlement.amount) <= SETTLEMENT_CAPS.XLM);
    const usdc = newOrder({ asset: "USDC", amountOut: 1e9, xlmPerUsdc: 1e9 }).order;
    const r2 = await settleOrder(usdc, h.deps());
    assert.ok(Number(r2.settlement.amount) <= SETTLEMENT_CAPS.XLM, `pagó ${r2.settlement.amount}`);
  });

  it("USDC: el XLM máximo que se puede gastar en el DEX nunca pasa de 50", async () => {
    const h = new Horizon();
    h.setAccount(DEST, "1", [
      { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: TESTNET_USDC_ISSUER, balance: "0", limit: "1000000" },
      { asset_type: "native", balance: "100" },
    ]);
    const { order } = newOrder({ asset: "USDC", amountOut: 9999 });
    const r = await settleOrder(order, h.deps());
    assert.equal(r.settlement.asset, "USDC");
    assert.equal(r.settlement.amount, "25.00");
    const op = h.submits[0].operations[0] as unknown as { sendMax: string };
    assert.ok(Number(op.sendMax) <= SETTLEMENT_CAPS.XLM);
  });

  it("FALLA REAL 5: destino = la propia cuenta caliente (token forjado) → se rechaza sin enviar", async () => {
    const h = new Horizon();
    const { order } = newOrder({ dest: HOT.publicKey() });
    await assert.rejects(settleOrder(order, h.deps()), isApi("invalid_destination", 400));
    assert.equal(h.submits.length, 0);
  });

  it("cambiar el destino, el id o el monto dentro del token invalida la firma", () => {
    const { token } = newOrder();
    const [body, sig] = token.slice(4).split(".");
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    for (const change of [{ d: ATTACKER }, { i: "onr_test_aaaaaaaaaaaa" }, { o: 1e9 }, { a: "USDC" }, { t: p.t + 1 }]) {
      const forged = `ord_${Buffer.from(JSON.stringify({ ...p, ...change })).toString("base64url")}.${sig}`;
      assert.equal(verifyOrderToken(forged, SECRET, T0).ok, false, JSON.stringify(change));
    }
    // Token de otro servidor (otro secreto) tampoco sirve.
    assert.equal(verifyOrderToken(token, SECRET + "x", T0).ok, false);
    // Basura larga, unicode y espacios.
    assert.equal(verifyOrderToken("ord_" + "A".repeat(5000) + "." + "B".repeat(22), SECRET, T0).ok, false);
    assert.equal(verifyOrderToken(`ord_${body}.${sig}\u0000`, SECRET, T0).ok, false);
  });

  it("memos e ids: largos, con otro prefijo o con caracteres raros se rechazan", () => {
    for (const bad of ["onr_test_aaaaaaaaaaaaa", "onr_test_AAAAAAAAAAAA", "onr_test_aaaaaaaaaaa1", "onr_test_aaaa/../aaaa", "onr_test_aaaaaaaaaaa\u0000", "x".repeat(10_000)]) {
      assert.equal(isOrderId(bad), false, bad);
      assert.equal(orderIdFromMemo(`mongli:${bad}`), null);
    }
    const { order } = newOrder();
    assert.ok(Buffer.byteLength(orderMemo(order.id)) <= 28, "cabe en un memo de texto de Stellar");
  });

  it("token emitido en el futuro o con iat 0 no sirve", () => {
    const { order } = newOrder();
    assert.equal(verifyOrderToken(encodeOrderToken(SECRET, { ...order, iat: Math.floor(T0 / 1000) + 600 }), SECRET, T0).ok, false);
    assert.equal(verifyOrderToken(encodeOrderToken(SECRET, { ...order, iat: 0 }), SECRET, T0).ok, false);
  });
});

/* ------------------------------------------------------------------ */
/* 3. Forzar mainnet                                                   */
/* ------------------------------------------------------------------ */

describe("Ataque: forzar mainnet por configuración", () => {
  it("cualquier Horizon o passphrase que no sea exactamente testnet se rechaza", () => {
    const secret = HOT.secret();
    const bad: Record<string, string>[] = [
      { MONGLI_STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC },
      { MONGLI_STELLAR_NETWORK_PASSPHRASE: Networks.FUTURENET },
      { MONGLI_STELLAR_NETWORK_PASSPHRASE: `${Networks.TESTNET} ` + "x" },
      { MONGLI_STELLAR_HORIZON_URL: MAINNET },
      { MONGLI_STELLAR_HORIZON_URL: "http://horizon-testnet.stellar.org" },
      { MONGLI_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org.evil.example" },
      { MONGLI_STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org@evil.example" },
      { MONGLI_STELLAR_HORIZON_URL: "https://evil.example/https://horizon-testnet.stellar.org" },
      { MONGLI_STELLAR_HORIZON_URL: "http://169.254.169.254" },
    ];
    for (const env of bad) assert.equal(readSettlementConfig({ MONGLI_TESTNET_SECRET: secret, ...env }).ok, false, JSON.stringify(env));
  });

  it("FALLA REAL 6: si la configuración cambia a mainnet después de usar la cuenta, ya no se usa la cuenta en caché", async () => {
    const h = new Horizon();
    const env: NodeJS.ProcessEnv = { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "test" };
    await getHotAccount(h.deps(env));
    env.MONGLI_STELLAR_NETWORK_PASSPHRASE = Networks.PUBLIC; // p. ej. alguien edita .env.local con el servidor corriendo
    await assert.rejects(getHotAccount(h.deps(env)), isApi("not_configured", 503));
  });

  it("toda transacción va firmada para testnet (la firma no sirve en mainnet)", async () => {
    const h = new Horizon();
    await settleOrder(newOrder().order, h.deps());
    const tx = h.submits[0];
    const kp = Keypair.fromPublicKey(HOT.publicKey());
    const testnetHash = TransactionBuilder.fromXDR(tx.toXDR(), Networks.TESTNET).hash();
    const mainnetHash = TransactionBuilder.fromXDR(tx.toXDR(), Networks.PUBLIC).hash();
    // En stellar-sdk 17 la firma decorada expone «signature» como propiedad (antes era método).
    const dec = tx.signatures[0] as unknown as { signature: Buffer | (() => Buffer) };
    const sig = typeof dec.signature === "function" ? dec.signature() : dec.signature;
    assert.equal(kp.verify(testnetHash, sig), true);
    assert.equal(kp.verify(mainnetHash, sig), false);
  });

  it("una llave cuya cuenta existe en mainnet se rechaza", async () => {
    const h = new Horizon();
    h.mainnetAccounts.add(HOT.publicKey());
    await assert.rejects(getHotAccount(h.deps()), isApi("mainnet_account_rejected", 503));
  });
});

/* ------------------------------------------------------------------ */
/* 4. Fugas de la llave secreta                                        */
/* ------------------------------------------------------------------ */

describe("Ataque: fugas de la llave secreta", () => {
  it("ningún error, liquidación ni evidencia contiene la llave S…", async () => {
    const h = new Horizon();
    const seen: string[] = [];
    const errorPaths: (() => Promise<unknown>)[] = [
      () => settleOrder(newOrder({ dest: Keypair.random().publicKey() }).order, h.deps()), // destino inexistente
      () => getHotAccount(h.deps({ MONGLI_TESTNET_SECRET: HOT.secret(), MONGLI_STELLAR_NETWORK_PASSPHRASE: Networks.PUBLIC, NODE_ENV: "test" })),
      () => getHotAccount(h.deps({ MONGLI_TESTNET_SECRET: estropeada(HOT.secret()), NODE_ENV: "test" })),
    ];
    for (const run of errorPaths) {
      resetSettlementState();
      try {
        seen.push(JSON.stringify(await run()));
      } catch (e) {
        seen.push(String(e), (e as Error).message, JSON.stringify(e));
      }
    }
    resetSettlementState();
    const ok = await settleOrder(newOrder().order, h.deps());
    seen.push(JSON.stringify(ok));
    clearCache();
    seen.push(JSON.stringify(await getEvidence(25, h.deps())));
    // La llave tampoco viaja a ninguna URL (ni a Horizon ni a mainnet).
    seen.push(...h.urls);
    const secret = HOT.secret();
    for (const s of seen) assert.ok(!s.includes(secret) && !s.includes(secret.slice(1, 20)), `fuga en: ${s.slice(0, 120)}`);
  });

  it("readSettlementConfig con llave inválida no repite la llave en el mensaje", () => {
    const almost = estropeada(HOT.secret());
    const r = readSettlementConfig({ MONGLI_TESTNET_SECRET: almost });
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(!r.message.includes(almost.slice(1, 20)));
  });
});

/* ------------------------------------------------------------------ */
/* 5. SSRF e inyección                                                 */
/* ------------------------------------------------------------------ */

describe("Ataque: SSRF e inyección en parámetros", () => {
  it("la paginación de Horizon nunca sigue un enlace a otro host", async () => {
    const h = new Horizon();
    h.spamIncoming(450);
    for (const host of ["https://evil.example", "https://horizon-testnet.stellar.org.evil.example", "http://horizon-testnet.stellar.org"]) {
      h.nextHost = host;
      clearCache();
      resetSettlementState();
      await getEvidence(25, h.deps()).catch(() => {});
      await findSettlement(newOrder().order, hotOf(), h.deps()).catch(() => {});
    }
    for (const u of h.urls) assert.ok(u.startsWith(`${TESTNET}/`) || u.startsWith(`${MAINNET}/accounts/`), `pidió ${u}`);
  });

  it("FALLA REAL 7: si la paginación se corta por un enlace ajeno, la búsqueda del memo (v1) no se da por completa", async () => {
    const h = new Horizon();
    const { order } = newOrder({ v: 1 });
    h.now += 1_000;
    h.apply(HOT.publicKey(), DEST, "50.0000000", orderMemo(order.id), "a".repeat(64)); // pagada por el código anterior
    h.now += 30_000;
    h.spamIncoming(250); // el pago real queda en la página 2
    h.nextHost = "https://evil.example";
    resetSettlementState();
    await assert.rejects(settleOrder(order, h.deps()), isApi("settlement_lookup_incomplete", 503));
    assert.equal(h.paidFor(order.id).length, 1);
  });

  it("FALLA REAL 7 (v2): con el marcador la búsqueda no pagina, así que un enlace ajeno ni se consulta", async () => {
    const h = new Horizon();
    const { order } = newOrder();
    const first = await settleOrder(order, h.deps());
    h.now += 30_000;
    h.spamIncoming(250);
    h.nextHost = "https://evil.example";
    resetSettlementState();
    const r = await settleOrder(order, h.deps());
    assert.equal(r.settlement.hash, first.settlement.hash);
    assert.equal(h.paidFor(order.id).length, 1);
    for (const u of h.urls) assert.ok(!u.startsWith("https://evil.example"), u);
  });

  it("los ids de cuenta van codificados en la URL y solo se aceptan cuentas G válidas", async () => {
    const h = new Horizon();
    // Un destino inválido no puede llegar aquí (el token lo valida), pero si llegara no rompe la URL.
    const { order } = newOrder();
    const weird = { ...order, dest: "GAAAA/../../friendbot?addr=x" } as OrderPayload;
    await assert.rejects(settleOrder(weird, h.deps()));
    for (const u of h.urls) assert.ok(!u.includes("/../"), u);
  });
});
