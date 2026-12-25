/* /reclamar/{id}: 404 real (vía Proxy) para un id con forma válida que no existe en testnet.
   Sin red: Horizon se simula. Ver src/lib/server/reclamar-proxy.ts. */

import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { Account, Asset, Claimant, Keypair, Memo, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { idempotencyFor } from "../src/lib/server/idempotency";
import { ApiError, resetRateLimitsForTests } from "../src/lib/server/http";
import { claimExists, claimMissing, MISSING_TTL_MS, RECLAMAR_POR_MINUTO, resetClaimCache } from "../src/lib/server/reclamar-proxy";
import { leerSaldo, PAGINA_POR_INSTANCIA_POR_MINUTO, PAGINA_POR_IP_POR_MINUTO, resetSaldoCache, SALDO_TTL_MS, type Saldo } from "../src/lib/server/reclamar-saldo";
import type { SettlementDeps } from "../src/lib/server/settlement";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const TESTNET = "https://horizon-testnet.stellar.org";
const HOT = Keypair.random();
const DEST = Keypair.random().publicKey();

/** Un saldo reclamable nuestro, como lo devuelve GET /transactions/{hash}. */
function claimTx() {
  const idem = idempotencyFor(SECRET, "claim", "app_pruebaProxy1", "k-proxy");
  const tx = new TransactionBuilder(new Account(HOT.publicKey(), "100"), { fee: "10000", networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } })
    .addOperation(
      Operation.createClaimableBalance({
        asset: Asset.native(),
        amount: "2.0000000",
        claimants: [
          new Claimant(DEST, Claimant.predicateBeforeRelativeTime(String(7 * 86_400))),
          new Claimant(HOT.publicKey(), Claimant.predicateNot(Claimant.predicateBeforeRelativeTime(String(7 * 86_400)))),
        ],
      }),
    )
    .addOperation(Operation.createAccount({ destination: idem.marker, startingBalance: "1.0000000" }))
    .addMemo(Memo.hash(idem.memo.toString("hex")))
    .build();
  tx.sign(HOT);
  const hash = Buffer.from(tx.hash()).toString("hex");
  return {
    hash,
    record: {
      hash,
      ledger: 7,
      created_at: "2026-12-05T12:00:00Z",
      source_account: HOT.publicKey(),
      successful: true,
      memo_type: "hash",
      memo: idem.memo.toString("base64"),
      envelope_xdr: tx.toXDR(),
    },
  };
}

function horizon(txs: Map<string, unknown>, mode: "ok" | "down" | "slow" = "ok") {
  const urls: string[] = [];
  const deps = (env: NodeJS.ProcessEnv = { MONGLI_TESTNET_SECRET: HOT.secret(), NODE_ENV: "production" }): SettlementDeps => ({
    env,
    now: () => Date.now(),
    sleep: async () => {},
    persistSecret: async () => assert.fail("el Proxy nunca guarda llaves"),
    fetch: (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (mode === "down") return new Response("{}", { status: 502 });
      if (mode === "slow") throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      const m = /^https:\/\/horizon-testnet\.stellar\.org\/transactions\/([0-9a-f]{64})$/.exec(url);
      if (!m) throw new Error(`URL inesperada: ${url}`);
      const rec = txs.get(m[1]);
      return rec ? Response.json(rec) : new Response("{}", { status: 404 });
    }) as typeof fetch,
  });
  return { deps, urls };
}

describe("Consulta a Horizon para /reclamar/{id} (la usa src/proxy.ts)", () => {
  beforeEach(() => resetClaimCache());

  it("id con forma válida que no existe en testnet → falta (404), con una sola consulta", async () => {
    const { deps, urls } = horizon(new Map());
    assert.equal(await claimMissing(`clm_${"ab".repeat(32)}`, deps()), true);
    assert.deepEqual(urls, [`${TESTNET}/transactions/${"ab".repeat(32)}`], "una sola consulta a Horizon");
  });

  it("saldo reclamable real → existe (mayúsculas incluidas)", async () => {
    const { hash, record } = claimTx();
    const { deps } = horizon(new Map([[hash, record]]));
    for (const id of [`clm_${hash}`, `CLM_${hash.toUpperCase()}`]) {
      assert.equal(await claimExists(id, deps()), true, id);
      assert.equal(await claimMissing(id, deps()), false, id);
    }
  });

  it("transacción que existe pero no es un saldo de nuestra cuenta → falta (404)", async () => {
    const { hash, record } = claimTx();
    const { deps } = horizon(new Map([[hash, { ...record, source_account: Keypair.random().publicKey() }]]));
    assert.equal(await claimExists(`clm_${hash}`, deps()), false);
  });

  it("Horizon caído o lento, o servidor sin configurar → no se sabe: deja pasar a la página", async () => {
    for (const mode of ["down", "slow"] as const) {
      const { deps } = horizon(new Map(), mode);
      assert.equal(await claimMissing(`clm_${"cd".repeat(32)}`, deps()), false, mode);
    }
    const { deps, urls } = horizon(new Map());
    assert.equal(await claimExists(`clm_${"cd".repeat(32)}`, deps({ NODE_ENV: "development" })), null);
    assert.equal(urls.length, 0, "sin MONGLI_TESTNET_SECRET no consulta nada ni genera cuentas");
  });
  it("un saldo confirmado no vuelve a consultar Horizon; uno que no existe se recuerda poco tiempo", async () => {
    const { hash, record } = claimTx();
    const { deps, urls } = horizon(new Map([[hash, record]]));
    assert.equal(await claimMissing(`clm_${hash}`, deps()), false);
    assert.equal(await claimMissing(`CLM_${hash.toUpperCase()}`, deps()), false);
    assert.equal(urls.length, 1, "la segunda visita sale de la memoria");
    const falso = `clm_${"ef".repeat(32)}`;
    assert.equal(await claimMissing(falso, deps()), true);
    assert.equal(await claimMissing(falso, deps()), true);
    assert.equal(urls.length, 2, "el que no existe sale de la memoria negativa");
    // Pasado MISSING_TTL_MS se vuelve a consultar (uno recién creado puede tardar en aparecer en Horizon).
    const later = { ...deps(), now: () => Date.now() + MISSING_TTL_MS + 1 };
    assert.equal(await claimMissing(falso, later), true);
    assert.equal(urls.length, 3);
  });

  it("límite por IP antes de consultar Horizon: al pasarlo responde «limitado» sin consultar", async () => {
    const { deps, urls } = horizon(new Map());
    const ip = `198.51.100.${Math.floor(Math.random() * 250)}`;
    for (let i = 0; i < RECLAMAR_POR_MINUTO; i++) {
      assert.equal(await claimMissing(`clm_${i.toString(16).padStart(64, "0")}`, deps(), ip), true, `consulta ${i}`);
    }
    assert.equal(urls.length, RECLAMAR_POR_MINUTO);
    const lim = await claimMissing(`clm_${"9".repeat(64)}`, deps(), ip);
    assert.ok(typeof lim === "object" && lim.limitado, "limitado");
    assert.equal(urls.length, RECLAMAR_POR_MINUTO, "pasado el límite no consulta Horizon");
    // Lo que la memoria negativa manda al 404 (página estática) no gasta cupo ni consulta.
    assert.equal(await claimMissing(`clm_${"0".repeat(64)}`, deps(), ip), true);
    assert.equal(urls.length, RECLAMAR_POR_MINUTO);
    // Otra IP tiene su propio cupo.
    assert.equal(await claimMissing(`clm_${"8".repeat(64)}`, deps(), "198.51.100.251"), true);
  });

  it("sin MONGLI_TESTNET_SECRET no consulta nada ni gasta el cupo de la IP", async () => {
    const { deps, urls } = horizon(new Map());
    for (let i = 0; i < RECLAMAR_POR_MINUTO + 5; i++) {
      assert.equal(await claimMissing(`clm_${i.toString(16).padStart(64, "a")}`, deps({ NODE_ENV: "development" }), "198.51.100.252"), false);
    }
    assert.equal(urls.length, 0);
  });

  it("la memoria negativa tiene tope de tamaño (sale la más vieja)", async () => {
    const { deps, urls } = horizon(new Map());
    const d = deps();
    const ids = Array.from({ length: 5_001 }, (_, i) => `clm_${i.toString(16).padStart(64, "0")}`);
    for (const id of ids) await claimMissing(id, d);
    assert.equal(urls.length, 5_001);
    await claimMissing(ids[5_000], d);
    assert.equal(urls.length, 5_001, "la más nueva sigue en memoria");
    await claimMissing(ids[0], d);
    assert.equal(urls.length, 5_002, "la más vieja salió al pasar el tope");
  });
  it("la memoria negativa dura a lo más 8 s (uno recién creado no se queda mucho en 404)", () => {
    assert.ok(MISSING_TTL_MS <= 8_000, `MISSING_TTL_MS = ${MISSING_TTL_MS}`);
  });

  it("el límite por IP usa el reloj de las dependencias (deps.now), no Date.now()", async () => {
    resetRateLimitsForTests();
    const { deps } = horizon(new Map());
    const ip = "198.51.100.253";
    const ahora = Date.now();
    const en = (t: number) => ({ ...deps(), now: () => t });
    for (let i = 0; i < RECLAMAR_POR_MINUTO; i++) await claimMissing(`clm_${i.toString(16).padStart(64, "b")}`, en(ahora), ip);
    // Retry-After sale de resetAt de la cubeta (según deps.now), no un 60 fijo.
    assert.deepEqual(await claimMissing(`clm_${"7".repeat(64)}`, en(ahora + 45_000), ip), { limitado: true, retryAfterSeconds: 15 });
    // Un minuto después (según deps.now) la cubeta venció: vuelve a haber cupo.
    assert.equal(await claimMissing(`clm_${"7".repeat(64)}`, en(ahora + 61_000), ip), true);
  });

  it("un saldo que ya se sabe que existe también gasta cupo: la página sí consulta Horizon", async () => {
    resetRateLimitsForTests();
    const { hash, record } = claimTx();
    const { deps, urls } = horizon(new Map([[hash, record]]));
    const ip = "198.51.100.254";
    for (let i = 0; i < RECLAMAR_POR_MINUTO; i++) assert.equal(await claimMissing(`clm_${hash}`, deps(), ip), false, `visita ${i}`);
    assert.equal(urls.length, 1, "el Proxy solo consultó la primera vez");
    const lim = await claimMissing(`clm_${hash}`, deps(), ip);
    assert.ok(typeof lim === "object" && lim.limitado, "recargar sin fin un saldo real también se limita");
    // Sin IP (uso interno) no hay límite.
    assert.equal(await claimMissing(`clm_${hash}`, deps()), false);
  });
});

describe("Memoria de la página /reclamar/{id} (reclamar-saldo.ts)", () => {
  beforeEach(() => {
    resetSaldoCache();
    resetRateLimitsForTests();
  });
  const IP = "198.51.100.20";
  const ID = `clm_${"ab".repeat(32)}`;
  const SALDO = { m: { kind: "claim" }, state: { status: "pending", claimedAt: null, claimHash: null }, hot: "GHOT" } as unknown as Saldo;

  function fuente(resultado: () => Promise<Saldo>) {
    let t = 1_000_000;
    let lecturas = 0;
    return {
      deps: { now: () => t, leer: async () => (lecturas++, resultado()) },
      avanza: (ms: number) => void (t += ms),
      lecturas: () => lecturas,
    };
  }

  it("visitas repetidas o simultáneas al mismo saldo leen Horizon una sola vez cada SALDO_TTL_MS", async () => {
    const f = fuente(async () => SALDO);
    const juntas = await Promise.all(Array.from({ length: 20 }, () => leerSaldo(ID, IP, f.deps)));
    assert.ok(juntas.every((s) => s === SALDO));
    assert.equal(f.lecturas(), 1, "20 visitas simultáneas, una lectura");
    f.avanza(SALDO_TTL_MS - 1);
    await leerSaldo(ID, IP, f.deps);
    assert.equal(f.lecturas(), 1);
    f.avanza(2);
    await leerSaldo(ID, IP, f.deps);
    assert.equal(f.lecturas(), 2, "pasado el TTL se vuelve a leer (el estado puede cambiar a «Reclamado»)");
    assert.ok(SALDO_TTL_MS <= 10_000, "el estado nuevo se ve en unos segundos");
  });

  it("los que no existen también se recuerdan; los errores no", async () => {
    const nulo = fuente(async () => null);
    assert.equal(await leerSaldo(ID, IP, nulo.deps), null);
    assert.equal(await leerSaldo(ID, IP, nulo.deps), null);
    assert.equal(nulo.lecturas(), 1);

    resetSaldoCache();
    let falla = true;
    const f = fuente(async () => {
      if (falla) throw new Error("Horizon caído");
      return SALDO;
    });
    await assert.rejects(leerSaldo(ID, IP, f.deps), /Horizon caído/);
    falla = false;
    assert.equal(await leerSaldo(ID, IP, f.deps), SALDO, "tras un error, la siguiente visita vuelve a consultar");
    assert.equal(f.lecturas(), 2);
  });

  it("tope de tamaño: al llenarse sale la más vieja", async () => {
    const f = fuente(async () => SALDO);
    const ids = Array.from({ length: 501 }, (_, i) => `clm_${i.toString(16).padStart(64, "0")}`);
    // Aquí se prueba la memoria, no los límites: se vacían en cada lectura (no tocan la memoria de saldos).
    for (const id of ids) {
      resetRateLimitsForTests();
      await leerSaldo(id, IP, f.deps);
    }
    assert.equal(f.lecturas(), 501);
    await leerSaldo(ids[500], IP, f.deps);
    assert.equal(f.lecturas(), 501, "la más nueva sigue");
    await leerSaldo(ids[0], IP, f.deps);
    assert.equal(f.lecturas(), 502, "la más vieja salió");
  });

  it("sin pasar por el Proxy (ids al azar por /en/ o RSC): la página limita por IP lo que va a Horizon", async () => {
    const f = fuente(async () => null);
    const azar = (i: number) => `clm_${(0xabc000 + i).toString(16).padStart(64, "0")}`;
    for (let i = 0; i < PAGINA_POR_IP_POR_MINUTO; i++) assert.equal(await leerSaldo(azar(i), IP, f.deps), null);
    assert.equal(f.lecturas(), PAGINA_POR_IP_POR_MINUTO);
    await assert.rejects(leerSaldo(azar(999), IP, f.deps), (e: unknown) => e instanceof ApiError && e.status === 429 && e.code === "lookups_limited" && Number(e.headers?.["Retry-After"]) >= 1);
    assert.equal(f.lecturas(), PAGINA_POR_IP_POR_MINUTO, "sin cupo no se consulta Horizon");
    // Lo que ya está en memoria no gasta cupo: el mismo id sigue respondiendo.
    assert.equal(await leerSaldo(azar(0), IP, f.deps), null);
    // Otra IP tiene su propio cupo; y al vencer el minuto vuelve el de la primera.
    assert.equal(await leerSaldo(azar(1000), "198.51.100.21", f.deps), null);
    f.avanza(60_001);
    assert.equal(await leerSaldo(azar(1001), IP, f.deps), null);
  });

  it("muchas IP juntas: la instancia tiene su propio tope de lecturas a Horizon por minuto", async () => {
    const f = fuente(async () => null);
    const azar = (i: number) => `clm_${(0xdef000 + i).toString(16).padStart(64, "0")}`;
    for (let i = 0; i < PAGINA_POR_INSTANCIA_POR_MINUTO; i++) await leerSaldo(azar(i), `203.0.113.${i % 250}`, f.deps);
    assert.equal(f.lecturas(), PAGINA_POR_INSTANCIA_POR_MINUTO);
    await assert.rejects(leerSaldo(azar(500), "192.0.2.77", f.deps), /Demasiadas consultas/);
    assert.equal(f.lecturas(), PAGINA_POR_INSTANCIA_POR_MINUTO);
    f.avanza(60_001);
    // El rechazo por la instancia no le cobró a la IP: tiene su cupo completo.
    for (let i = 0; i < PAGINA_POR_IP_POR_MINUTO; i++) await leerSaldo(azar(600 + i), "192.0.2.77", f.deps);
    assert.equal(f.lecturas(), PAGINA_POR_INSTANCIA_POR_MINUTO + PAGINA_POR_IP_POR_MINUTO);
  });
});
