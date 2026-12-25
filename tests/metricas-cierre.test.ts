/*
 * scripts/metricas-cierre.mjs contra un Horizon simulado (sin red): paginación completa, sin duplicar, qué cuenta y qué
 * no, y que nunca salga una cifra parcial como si fuera buena. Y el aviso para talleres del inicio rápido.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Account, Address, Asset, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { avisoTaller } from "../src/app/[lang]/en/quickstart";
import { PASSKEY_TESTNET } from "../src/lib/passkey/config";
import { KEYS_PER_HOUR_PER_IP } from "../src/lib/server/apikeys";
import { SETTLEMENTS_PER_HOUR_PER_IP } from "../src/lib/server/orders";
import { FIN_SPRINT, INICIO_SPRINT, leerArgumentos, leerFecha, medir, NO_SE_MIDE, PATROCINADORA, WASM_CUENTA } from "../scripts/metricas-cierre.mjs";

const PATRO = Keypair.random();
const OTRA = Keypair.random();
const XLM = Asset.native().contractId(Networks.TESTNET);

type Fila = {
  hash: string;
  paging_token: string;
  created_at: string;
  successful: boolean;
  source_account: string;
  source_account_sequence: string;
  fee_account: string;
  fee_charged: string;
  envelope_xdr: string;
};

function sobre(op: xdr.Operation, origen = PATRO): string {
  const tx = new TransactionBuilder(new Account(origen.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(0).build();
  tx.sign(origen);
  return tx.toXDR();
}
const despliegue = (n: number, wasm = WASM_CUENTA) =>
  sobre(Operation.createCustomContract({ address: Address.fromString(OTRA.publicKey()), wasmHash: Buffer.from(wasm, "hex"), salt: Buffer.alloc(32, n), constructorArgs: [] }));
const transferencia = () =>
  sobre(
    Operation.invokeContractFunction({
      contract: XLM,
      function: "transfer",
      args: [Address.fromString(OTRA.publicKey()).toScVal(), Address.fromString(PATRO.publicKey()).toScVal(), nativeToScVal(BigInt(1), { type: "i128" })],
    }),
  );

let serie = 0;
const fila = (created_at: string, envelope_xdr: string, extra: Partial<Fila> = {}): Fila => {
  serie++;
  return {
    hash: serie.toString(16).padStart(64, "0"),
    paging_token: String(serie * 1000),
    created_at,
    successful: true,
    source_account: PATRO.publicKey(),
    source_account_sequence: String(serie),
    fee_account: PATRO.publicKey(),
    fee_charged: "100000",
    envelope_xdr,
    ...extra,
  };
};

/** Horizon de mentira con páginas de `tam`; `repetir` devuelve otra vez la última fila de la página anterior. */
function horizon(filas: Fila[], { tam = 2, repetir = false } = {}) {
  const urls: string[] = [];
  const f = async (entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    urls.push(url.href);
    const asc = url.searchParams.get("order") === "asc";
    const orden = [...filas].sort((a, b) => (asc ? 1 : -1) * (Number(a.paging_token) - Number(b.paging_token)));
    const cursor = url.searchParams.get("cursor");
    let i = cursor ? orden.findIndex((x) => x.paging_token === cursor) + 1 : 0;
    if (repetir && i > 0 && i < orden.length) i--;
    return Response.json({ _embedded: { records: orden.slice(i, i + (asc ? 1 : tam)) } });
  };
  return { f, urls };
}
const medirCon = (filas: Fila[], op: { tam?: number; repetir?: boolean } = {}, rango = ["2027-01-04", "2027-02-02"]) => {
  const h = horizon(filas, op);
  return medir({
    desde: leerFecha(rango[0]),
    hasta: leerFecha(rango[1], true),
    cuentas: [PATRO.publicKey()],
    ahora: Date.parse("2027-02-10T00:00:00Z"),
    opciones: { fetch: h.f as typeof fetch, pausaMs: 1 },
  }).then((m) => ({ m, urls: h.urls }));
};

describe("metricas-cierre: argumentos", () => {
  it("por omisión empieza el 4 de enero a medianoche de CDMX", () => {
    const a = leerArgumentos([], 123);
    assert.equal(new Date(a.desde).toISOString(), "2027-01-04T06:00:00.000Z");
    assert.equal(a.desde, Date.parse(INICIO_SPRINT));
    assert.equal(a.hasta, 123);
  });

  it("un día es de CDMX y en --hasta entra completo", () => {
    const a = leerArgumentos(["--desde", "2027-01-04", "--hasta", "2027-02-02"]);
    assert.equal(new Date(a.desde).toISOString(), "2027-01-04T06:00:00.000Z");
    assert.equal(new Date(a.hasta).toISOString(), "2027-02-03T06:00:00.000Z");
  });

  it("rechaza fechas ambiguas, opciones desconocidas y no repite una llave pegada por error", () => {
    assert.throws(() => leerFecha("2027-01-04T06:00:00"), /zona/);
    assert.throws(() => leerFecha("2027-02-30"), /exista/);
    assert.throws(() => leerArgumentos(["--desde", "2027-02-02", "--hasta", "2027-01-04"]), /posterior/);
    assert.throws(() => leerArgumentos(["--desed", "2027-01-04"]), /No conozco/);
    const secreta = Keypair.random().secret();
    assert.throws(() => leerArgumentos(["--cuenta", secreta]), (e: Error) => !e.message.includes(secreta));
  });
});

describe("metricas-cierre: conteo", () => {
  it("el WASM es el mismo que acepta el patrocinador", () => {
    assert.equal(WASM_CUENTA, PASSKEY_TESTNET.accountWasmHash);
  });

  it("recorre todas las páginas y respeta los bordes del rango", async () => {
    const filas = [
      fila("2027-01-04T05:59:59Z", despliegue(1)), // un segundo antes: fuera
      fila("2027-01-04T06:00:00Z", despliegue(2)), // justo al inicio: dentro
      fila("2027-01-10T12:00:00Z", transferencia()),
      fila("2027-01-11T12:00:00Z", despliegue(3)),
      fila("2027-01-12T12:00:00Z", transferencia()),
      fila("2027-02-03T05:59:59Z", transferencia()), // último segundo del 2 de febrero en CDMX: dentro
      fila("2027-02-03T06:00:00Z", transferencia()), // ya es 3 de febrero: fuera
    ];
    const { m, urls } = await medirCon(filas);
    assert.deepEqual(m.totales, { walletsConPasskey: 2, transaccionesPatrocinadas: 5, transaccionesSinDespliegues: 3, fallidas: 0 });
    assert.ok(urls.filter((u) => u.includes("order=desc")).length >= 4);
    assert.equal(m.completo, true);
    assert.deepEqual(m.cuentas[0].porDia["2027-02-02"], { wallets: 0, transacciones: 1 });
    // Con páginas de otro tamaño sale lo mismo.
    assert.deepEqual((await medirCon(filas, { tam: 200 })).m.totales, m.totales);
  });

  it("una fila repetida entre páginas cuenta una vez", async () => {
    const filas = Array.from({ length: 5 }, (_, i) => fila(`2027-01-1${i}T12:00:00Z`, despliegue(10 + i)));
    const { m } = await medirCon(filas, { repetir: true });
    assert.equal(m.totales.transaccionesPatrocinadas, 5);
    assert.equal(m.totales.walletsConPasskey, 5);
  });

  it("no cuenta recargas, despliegues de otro WASM ni transacciones fallidas", async () => {
    const { m } = await medirCon([
      fila("2027-01-10T12:00:00Z", despliegue(20)),
      fila("2027-01-10T12:01:00Z", despliegue(21), { successful: false }),
      fila("2027-01-10T12:02:00Z", despliegue(22, "ab".repeat(32))),
      // Recarga: sale de otra cuenta y la paga otra cuenta.
      fila("2027-01-10T12:03:00Z", transferencia(), { source_account: OTRA.publicKey(), fee_account: OTRA.publicKey(), source_account_sequence: "999" }),
    ]);
    assert.equal(m.totales.walletsConPasskey, 1);
    assert.equal(m.totales.transaccionesPatrocinadas, 2);
    assert.equal(m.totales.fallidas, 1);
    assert.equal(m.completo, true, "la fallida también gastó su número de secuencia");
    assert.match(m.avisos.join("\n"), /revísalas/);
  });

  it("avisa si falta una transacción (hueco en los números de secuencia)", async () => {
    const filas = [1, 2, 3].map((n) => fila(`2027-01-10T12:0${n}:00Z`, despliegue(30 + n)));
    const { m } = await medirCon([filas[0], filas[2]]);
    assert.equal(m.completo, false);
    assert.match(m.avisos.join("\n"), /No publiques esta cifra/);
  });

  it("si Horizon falla o no conoce la cuenta, no da ninguna cifra", async () => {
    const con = (status: number) =>
      medir({
        desde: leerFecha("2027-01-04"),
        hasta: leerFecha("2027-02-02", true),
        cuentas: [PATRO.publicKey()],
        ahora: Date.parse("2027-02-10T00:00:00Z"),
        opciones: { fetch: (async () => new Response("{}", { status })) as typeof fetch, pausaMs: 1 },
      });
    await assert.rejects(con(503), /ninguna cifra parcial/);
    await assert.rejects(con(404), /se reinició/);
  });

  it("antes del sprint da 0, lo dice y no pide nada a la red", async () => {
    const m = await medir({
      ...leerArgumentos([], Date.parse("2026-12-25T12:00:00Z")),
      ahora: Date.parse("2026-12-25T12:00:00Z"),
      env: {},
      opciones: { fetch: (() => assert.fail("no debía usar la red")) as unknown as typeof fetch },
    });
    assert.equal(m.totales.walletsConPasskey, 0);
    assert.equal(m.cuentas[0].cuenta, PATROCINADORA);
    assert.match(m.avisos.join("\n"), /todavía no llega/);
  });

  it("avisa cuando el rango pasa del cierre del sprint, y solo entonces", async () => {
    const pasa = /pasa del cierre del sprint/;
    const filas = [fila("2027-01-10T12:00:00Z", despliegue(40)), fila("2027-02-05T12:00:00Z", despliegue(41))];
    assert.equal(leerFecha("2027-02-02", true), Date.parse(FIN_SPRINT));

    const sprint = (await medirCon(filas)).m;
    assert.equal(sprint.totales.walletsConPasskey, 1);
    assert.doesNotMatch(sprint.avisos.join("\n"), pasa);

    const deMas = (await medirCon(filas, {}, ["2027-01-04", "2027-02-03"])).m;
    assert.match(deMas.avisos.join("\n"), pasa);

    // Sin --hasta, corrido en el checkpoint 2: cuenta hasta ese momento, así que también avisa.
    const ahora = Date.parse("2027-02-17T18:00:00Z");
    const sinHasta = await medir({
      ...leerArgumentos(["--desde", "2027-01-04"], ahora),
      cuentas: [PATRO.publicKey()],
      ahora,
      opciones: { fetch: horizon(filas).f as typeof fetch, pausaMs: 1 },
    });
    assert.equal(sinHasta.totales.walletsConPasskey, 2);
    assert.match(sinHasta.avisos.join("\n"), pasa);
  });

  it("los comandos de CIERRE.md y CHECKPOINTS.md se quedan en las fechas del sprint", () => {
    for (const doc of ["CIERRE.md", "CHECKPOINTS.md"]) {
      const texto = readFileSync(new URL(`../docs/sprint/${doc}`, import.meta.url), "utf8");
      const comandos = texto.split("\n").filter((l) => /node scripts\/metricas-cierre\.mjs/.test(l));
      assert.ok(comandos.length > 0, doc);
      for (const c of comandos) assert.match(c, /--desde 2027-01-04 --hasta 2027-02-02$/, `${doc}: ${c}`);
    }
  });

  it("siempre dice lo que no puede medir", () => {
    const t = NO_SE_MIDE.join("\n");
    for (const tema of [/Etherfuse/, /piloto/, /uptime/i, /Conciliación/]) assert.match(t, tema);
  });
});

describe("aviso para talleres del inicio rápido", () => {
  it("dice que preparar las llaves no sube el tope de la rampa, y qué hacen los equipos de más", () => {
    const n = SETTLEMENTS_PER_HOUR_PER_IP;
    const guion = readFileSync(new URL("../docs/pilotos/GUION.md", import.meta.url), "utf8");
    // Cada idioma lo dice completo en un solo punto: quien lea solo «crea las llaves antes» no se queda con una salida falsa.
    const casos: [string, string[], RegExp[]][] = [
      ["es", avisoTaller("es").puntos, [/llaves antes.*no sube el tope de la rampa/, new RegExp(`${n} órdenes por hora por red`), /otra conexión/, /se saltan el paso 5/, /paso 6 no depende/]],
      ["en", avisoTaller("en").puntos, [/keys before.*does not raise the ramp limit/, new RegExp(`${n} ramp orders per hour per network`), /another connection/, /skip step 5/, /step 6 does not depend/]],
      ["GUION.md", guion.split("\n"), [/llaves antes no sube el tope de la rampa/, new RegExp(`${n} órdenes liquidadas por hora`), /otra conexión/, /se saltan el paso 5/, /paso 6 no depende/]],
    ];
    for (const [donde, puntos, frases] of casos) {
      assert.ok(puntos.some((p) => frases.every((f) => f.test(p))), donde);
    }
  });

  it("dice en los dos idiomas los topes reales y los códigos de error que se verán", () => {
    const [es, en] = (["es", "en"] as const).map(avisoTaller);
    assert.equal(es.puntos.length, en.puntos.length);
    for (const a of [es, en]) {
      const t = [a.intro, ...a.puntos].join("\n");
      assert.ok(a.intro.includes(String(KEYS_PER_HOUR_PER_IP)) && a.intro.includes(String(SETTLEMENTS_PER_HOUR_PER_IP)));
      for (const s of ["key_creation_limited", "settlement_limited", "Idempotency-Key", "422"]) assert.ok(t.includes(s), s);
    }
  });
});
