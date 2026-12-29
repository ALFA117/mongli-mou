/**
 * Pruebas de los tipos y fixtures de Etherfuse v2 (P-06). No prueban ninguna conexión: todavía no hay cliente.
 *
 * Siempre corren, sin red: citas de cada operación, nada de rutas de v1, datos inventados y coherencia interna.
 *
 * Opcional: la comparación con el OpenAPI oficial. Ese documento se declara «Proprietary», así que no se guarda ni
 * un recorte en este repo público; se compara contra una copia descargada en el momento o contra un archivo local:
 *
 *   ETHERFUSE_OPENAPI=descargar          pnpm exec tsx --test tests/etherfuse-fixtures.test.ts
 *   ETHERFUSE_OPENAPI=/ruta/openapi.json pnpm exec tsx --test tests/etherfuse-fixtures.test.ts
 *
 * Sin la variable, esa parte sale como «skipped» con el motivo: no cuenta como aprobada.
 */

import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { StrKey, TransactionBuilder, Networks } from "@stellar/stellar-sdk";
import ts from "typescript";
import * as tipos from "../src/lib/etherfuse/tipos";
import { CLABE_DEPOSITO, CLABE_ORIGEN, digitoClabe, type Entrega, type Intercambio } from "./fixtures/etherfuse-v2/comun";
import * as fixtures from "./fixtures/etherfuse-v2/index";
import { validar, type Esquema, type OpenApi, type OperacionOpenApi } from "./fixtures/etherfuse-v2/validador";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const CARPETAS = ["src/lib/etherfuse", "tests/fixtures/etherfuse-v2"];

/** Copia con la que se escribieron los tipos (25-dic-2026, 362,462 bytes). Si cambia, solo se avisa. */
const SHA256_LEIDO = "1261ec73b515a0d9ea39be62d74c30999e1298edd1a725c543e8059cae136340";

/** Emisor real de CETES en el sandbox: público, pero no debe estar escrito en el código ni en los fixtures. */
const EMISOR_REAL_DEL_SANDBOX = "GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4";

/** Cualquier correo, salvo los del dominio reservado «.invalid» (RFC 2606), que son los únicos permitidos aquí. */
const CORREO_REAL = /[\w.+-]+@(?!(?:[\w-]+\.)+invalid(?![\w.-]))[\w-]+\.\w+/;

const archivos = CARPETAS.flatMap((carpeta) =>
  readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: "utf8" })
    .filter((n) => /\.(ts|tsx|json)$/.test(n))
    .map((n) => ({ nombre: `${carpeta}/${n}`, texto: readFileSync(join(RAIZ, carpeta, n), "utf8") })),
);

type Cualquiera = Intercambio<unknown, unknown>;
const todos = Object.entries(fixtures).flatMap(([grupo, modulo]) =>
  Object.entries(modulo).map(([nombre, valor]) => ({ nombre: `${grupo}.${nombre}`, valor: valor as unknown })),
);
const tiene = (v: unknown, clave: string) => typeof v === "object" && v !== null && clave in v;
const intercambios = todos.filter((f) => tiene(f.valor, "operationId")) as { nombre: string; valor: Cualquiera }[];
const entregas = todos.filter((f) => tiene(f.valor, "webhook")) as {
  nombre: string;
  valor: Entrega<tipos.EventoOrdenActualizada>;
}[];

/** Rutas de v1 en un texto. El único «/ramp/» legítimo es el prefijo exacto del campo `type` de los errores v2. */
const rutasV1 = (texto: string) =>
  texto.replaceAll(tipos.PREFIJO_DE_PROBLEMA, "").match(/[^\s"'`]*\/ramp(?:\/[^\s"'`]*|(?=["'`\s]|$))/g) ?? [];

describe("Etherfuse v2: fixtures sin red", () => {
  it("ningún archivo usa rutas /ramp/ de v1", () => {
    assert.ok(archivos.length >= 9, "no se encontraron los archivos por revisar");
    for (const { nombre, texto } of archivos) assert.deepEqual(rutasV1(texto), [], `${nombre} usa una ruta de v1`);
    for (const { nombre, valor } of todos) assert.deepEqual(rutasV1(JSON.stringify(valor) ?? ""), [], nombre);
  });

  it("el detector de rutas de v1 sí detecta, y solo perdona el prefijo exacto de los errores", () => {
    for (const mala of [
      '"/ramp/quote"',
      "https://api.sand.etherfuse.com/ramp/order/1",
      '"GET /ramp"',
      "https://docs.etherfuse.com/ramp/v1/errors/conflict",
    ]) {
      assert.equal(rutasV1(mala).length, 1, mala);
    }
    assert.deepEqual(rutasV1(`"${tipos.PREFIJO_DE_PROBLEMA}conflict"`), []);
  });

  it("cada intercambio cita su operación v2 y su caso", () => {
    assert.ok(intercambios.length > 30);
    for (const { nombre, valor } of intercambios) {
      assert.match(valor.operationId, /^v2[A-Z]\w+$/, nombre);
      assert.match(valor.operacion, /^(GET|POST|PATCH|PUT|DELETE) \/[\w{}/]+$/, nombre);
      assert.ok(valor.caso.length > 0, nombre);
      assert.equal(valor.respuesta.tipo === null, valor.respuesta.cuerpo === null, `${nombre}: cuerpo y tipo no cuadran`);
    }
    for (const { nombre, valor } of entregas) assert.equal(valor.webhook, valor.cuerpo.event, nombre);
  });

  it("cubre lo que pide P-06: ocho estados, persona de prueba, eventId y los tres errores", () => {
    const estados = Object.values(fixtures.ordenes)
      .filter((f) => f.operationId === "v2GetOrder" || f.operationId === "v2CreateOrder")
      .map((f) => (f.respuesta.cuerpo as tipos.Orden).status);
    assert.deepEqual([...new Set(estados)].sort(), [...tipos.ESTADOS_DE_ORDEN].sort());

    const operaciones = new Set(intercambios.map((f) => f.valor.operationId));
    for (const operacion of [
      "v2GetMe", "v2ListSupportedAssets", "v2CreatePaymentAccount", "v2GetPaymentAccount", "v2CreateQuote",
      "v2CreateOrder", "v2GetOrder", "v2CreateOrganization", "v2SubmitVerification",
      "v2SubmitVerificationQuestionnaire", "v2SimulateKyc", "v2GetKyc",
    ]) {
      assert.ok(operaciones.has(operacion), `falta ${operacion}`);
    }

    const { montoEnEspera, cuentaDeOtraOrganizacion, topeDelSandbox } = fixtures.errores;
    const resumen = [montoEnEspera, cuentaDeOtraOrganizacion, topeDelSandbox].map(
      ({ respuesta: { estado, cuerpo } }) => `${estado} ${cuerpo.type.slice(tipos.PREFIJO_DE_PROBLEMA.length)}`,
    );
    assert.deepEqual(resumen, [
      "409 pending-order-same-amount",
      "409 payment-account-unavailable",
      "400 sandbox-limit-exceeded",
    ]);

    const { eventoCompletada, eventoRepetido, eventoFondeada } = fixtures.webhooks;
    assert.deepEqual(eventoRepetido.cuerpo, eventoCompletada.cuerpo);
    assert.notEqual(eventoFondeada.cuerpo.eventId, eventoCompletada.cuerpo.eventId);
  });

  it("la persona de prueba lleva correo, como pide la guía de KYC, y es de un dominio que no puede existir", () => {
    const { accountType, userInfo } = fixtures.kyc.personaCreada.peticion!;
    assert.equal(accountType, "personal"); // Con `business`, Etherfuse rechaza userInfo.
    assert.match(userInfo!.email, /^[\w.+-]+@[\w-]+\.invalid$/);
    assert.ok(userInfo!.displayName);

    for (const real of ["ana@example.com", "ana@correo.mx", "ana@ejemplo.invalid.com"]) assert.match(real, CORREO_REAL, real);
    assert.doesNotMatch("ana@ejemplo.invalid", CORREO_REAL);
  });

  it("en Node, base64 y base64url dan la misma llave; el secreto usado como texto da otra firma", () => {
    const { SECRETO_FALSO } = fixtures.webhooks;
    const firma = (llave: string | Buffer) => createHmac("sha256", llave).update("{}").digest("hex");
    const buena = firma(Buffer.from(SECRETO_FALSO, "base64url"));
    assert.equal(firma(Buffer.from(SECRETO_FALSO, "base64")), buena);
    assert.notEqual(firma(SECRETO_FALSO), buena);
  });

  it("no hay datos reales: ni llaves, ni correos, ni el emisor del sandbox", () => {
    const patrones: [string, RegExp][] = [
      ["llave de Etherfuse", /api_(sand|prod)[_:][A-Za-z0-9]{6,}/],
      ["secreto de Stellar", /\bS[A-Z2-7]{55}\b/],
      ["secreto de webhook o llave", /\b(whsec_|sk_)[A-Za-z0-9]/],
      ["correo", CORREO_REAL],
      ["emisor real", new RegExp(EMISOR_REAL_DEL_SANDBOX)],
    ];
    const textos = [...archivos, ...todos.map(({ nombre, valor }) => ({ nombre, texto: JSON.stringify(valor) ?? "" }))];
    for (const { nombre, texto } of textos) {
      for (const [que, patron] of patrones) assert.doesNotMatch(texto, patron, `${nombre}: ${que}`);
    }
    // Todas las fechas de los fixtures son de 2030 (salvo la de nacimiento de la persona ficticia).
    const fechas = JSON.stringify(todos.map((f) => f.valor)).match(/\b\d{4}-\d{2}-\d{2}T/g) ?? [];
    assert.ok(fechas.length > 0 && fechas.every((f) => f.startsWith("2030-")));
  });

  it("CLABE, direcciones, secreto y transacción de reclamo tienen un formato válido", () => {
    assert.equal(digitoClabe("01218000000000000"), "2"); // Ejemplo de la documentación: 012180000000000002.
    for (const clabe of [CLABE_ORIGEN, CLABE_DEPOSITO]) {
      assert.match(clabe, /^\d{18}$/);
      assert.equal(digitoClabe(clabe.slice(0, 17)), clabe[17]);
    }
    const direcciones = JSON.stringify(todos.map((f) => f.valor)).match(/\bG[A-Z2-7]{55}\b/g) ?? [];
    assert.ok(direcciones.length > 0);
    for (const d of new Set(direcciones)) assert.ok(StrKey.isValidEd25519PublicKey(d), d);

    const { SECRETO_FALSO } = fixtures.webhooks;
    assert.equal(Buffer.from(SECRETO_FALSO, "base64url").length, 32);
    assert.match(SECRETO_FALSO, /-/);
    assert.match(SECRETO_FALSO, /_/);
    assert.match(SECRETO_FALSO, /=$/);

    const reclamo = fixtures.ordenes.ordenReclamablePreparada.respuesta.cuerpo.claimInstructions!;
    const tx = TransactionBuilder.fromXDR(reclamo.preparedTransaction!.transaction, Networks.TESTNET);
    assert.deepEqual(tx.operations.map((o) => o.type), ["changeTrust", "claimClaimableBalance"]);
    assert.equal(tx.signatures.length, 0);
    assert.ok("source" in tx && tx.source === reclamo.claimant);
  });

  it("los montos de las cotizaciones cuadran y la orden repite los de su cotización", () => {
    const pares = [
      [fixtures.cotizaciones.cotizacionDirecta, fixtures.ordenes.ordenCreada],
      [fixtures.cotizaciones.cotizacionSinTrustline, fixtures.ordenes.ordenReclamable],
    ] as const;
    for (const [{ respuesta }, orden] of pares) {
      const c = respuesta.cuerpo;
      const o = orden.respuesta.cuerpo;
      const comision = c.fees.reduce((s, f) => s + Number(f.amount), 0);
      const bruto = Number(c.sourceAmount) * Number(c.rateBeforeFees);
      assert.ok(Math.abs(bruto - comision - Number(c.destinationAmount)) < 1e-7);
      assert.ok(Math.abs(Number(c.sourceAmount) * Number(c.rateAfterFees) - Number(c.destinationAmount)) < 1e-7);
      assert.equal(Math.floor((comision / bruto) * 10_000), c.feeBps);
      assert.equal(Math.floor((comision / Number(c.rateBeforeFees)) * 100) / 100, Number(c.feeAmount));
      assert.equal(Date.parse(c.expiresAt) - Date.parse(c.createdAt), 120_000);
      assert.equal(o.id, c.quoteId);
      assert.deepEqual(
        [o.source.amount, o.source.asset, o.destination.amount, o.destination.asset, o.fees],
        [c.sourceAmount, c.sourceAsset, c.destinationAmount, c.destinationAsset, c.fees],
      );
    }
  });

  it("cada estado trae los campos que la documentación le asocia", () => {
    for (const f of Object.values(fixtures.ordenes)) {
      const o = f.respuesta.cuerpo;
      if (!o || !("status" in o)) continue;
      const tras = (...estados: tipos.EstadoDeOrden[]) => estados.includes(o.status);
      assert.equal(o.failure !== undefined, tras("failed"), f.caso);
      assert.equal(o.cancelReason !== undefined, tras("canceled"), f.caso);
      assert.equal(o.canceledAt !== null, tras("canceled"), f.caso);
      assert.equal(o.completedAt !== null, tras("completed"), f.caso);
      assert.equal(o.claimInstructions !== null, tras("claimable"), f.caso);
      assert.equal(o.fundedAt !== null, !tras("created", "canceled"), f.caso);
      if (!tras("completed")) assert.equal(o.deliveryTransactionId, null, f.caso);
    }
    // El 201 de crear la orden no trae la CLABE; el GET siguiente sí.
    assert.equal(fixtures.ordenes.ordenCreada.respuesta.cuerpo.fundingInstructions.destination, undefined);
    assert.ok(fixtures.ordenes.ordenEsperando.respuesta.cuerpo.fundingInstructions.destination);
  });
});

describe("Etherfuse v2: validador", () => {
  const doc = {
    components: {
      schemas: {
        Color: { type: "string", enum: ["rojo", "azul"] },
        Cosa: {
          type: "object",
          required: ["id", "color"],
          properties: {
            id: { type: "string", format: "uuid" },
            color: { $ref: "#/components/schemas/Color" },
            nota: { type: ["string", "null"], maxLength: 3 },
          },
        },
      },
    },
  } as unknown as OpenApi;
  const cosa: Esquema = { $ref: "#/components/schemas/Cosa" };
  const id = "00000000-0000-4000-8000-000000000001";

  it("acepta lo correcto y marca faltantes, tipos, valores y campos de más", () => {
    assert.deepEqual(validar(doc, cosa, { id, color: "rojo", nota: null }), []);
    for (const mal of [
      { id },
      { id: "1", color: "rojo" },
      { id, color: "verde" },
      { id, color: "rojo", nota: 5 },
      { id, color: "rojo", nota: "larga" },
      { id, color: "rojo", colour: "rojo" },
      null,
    ]) {
      assert.equal(validar(doc, cosa, mal).length, 1, JSON.stringify(mal));
    }
  });

  it("se detiene ante una palabra clave que no conoce, en vez de ignorarla", () => {
    assert.throws(() => validar(doc, { type: "string", not: {} }, "x"), /sin soporte/);
    assert.throws(() => validar(doc, { type: "string", format: "ipv6" }, "x"), /sin soporte/);
  });
});

const ORIGEN = process.env.ETHERFUSE_OPENAPI;
const SALTAR = ORIGEN ? false : "opcional: define ETHERFUSE_OPENAPI=descargar o la ruta de una copia local";

describe("Etherfuse v2: comparación con el OpenAPI oficial", async () => {
  const texto = !ORIGEN ? "" : ORIGEN === "descargar" ? await descargar() : readFileSync(ORIGEN, "utf8");
  const doc: OpenApi = texto ? JSON.parse(texto) : { info: { version: "" }, paths: {}, webhooks: {}, components: {} };

  /** Respuesta de una operación, siguiendo `#/components/responses/…`. */
  const respuestaDe = (op: OperacionOpenApi, estado: number) => {
    const r = op.responses[String(estado)];
    return r?.$ref ? doc.components.responses[r.$ref.replace("#/components/responses/", "")] : r;
  };

  it("es la versión con la que se escribieron los tipos", { skip: SALTAR }, (t) => {
    assert.equal(doc.info.version, tipos.ETHERFUSE_OPENAPI_VERSION);
    const sha = createHash("sha256").update(texto).digest("hex");
    if (sha !== SHA256_LEIDO) t.diagnostic(`El documento cambió desde el 25-dic-2026 sin cambiar de versión (sha256 ${sha}).`);
  });

  it("cada petición y respuesta cumple el esquema de la operación que cita", { skip: SALTAR }, () => {
    for (const { nombre, valor } of intercambios) {
      const [metodo, ruta] = valor.operacion.split(" ");
      const op = doc.paths[ruta]?.[metodo.toLowerCase()];
      assert.ok(op, `${nombre}: no existe ${valor.operacion}`);
      assert.equal(op.operationId, valor.operationId, nombre);

      const cuerpo = op.requestBody?.content["application/json"];
      assert.equal(cuerpo !== undefined, valor.peticion !== null, `${nombre}: la petición debe llevar cuerpo o no`);
      if (cuerpo) assert.deepEqual(validar(doc, cuerpo.schema, valor.peticion), [], `${nombre}: petición`);

      const { estado, tipo, cuerpo: contenido } = valor.respuesta;
      const respuesta = respuestaDe(op, estado);
      assert.ok(respuesta, `${nombre}: ${valor.operationId} no declara ${estado}`);
      assert.deepEqual(Object.keys(respuesta.content ?? {}), tipo ? [tipo] : [], `${nombre}: tipo de contenido`);
      if (tipo) assert.deepEqual(validar(doc, respuesta.content![tipo].schema, contenido), [], `${nombre}: respuesta`);
    }
    for (const { nombre, valor } of entregas) {
      const cuerpo = doc.webhooks[valor.webhook]?.post.requestBody?.content["application/json"];
      assert.ok(cuerpo, `${nombre}: no existe el webhook ${valor.webhook}`);
      assert.deepEqual(validar(doc, cuerpo.schema, valor.cuerpo), [], nombre);
    }
  });

  it("detecta un fixture alterado (la prueba anterior no pasa por vacía)", { skip: SALTAR }, () => {
    const orden = fixtures.ordenes.ordenCompletada.respuesta.cuerpo;
    const esquema = { $ref: "#/components/schemas/Order" };
    const { fees: _fees, ...sinComisiones } = orden;
    void _fees;
    for (const mala of [{ ...orden, status: "finalized" }, sinComisiones, { ...orden, stellarTxHash: "x" }]) {
      assert.equal(validar(doc, esquema, mala).length, 1);
    }
  });

  it("los tipos marcados con @esquema tienen los mismos campos, opcionales, nulos y valores", { skip: SALTAR }, () => {
    const ruta = join(RAIZ, "src/lib/etherfuse/tipos.ts");
    const fuente = ts.createSourceFile(ruta, readFileSync(ruta, "utf8"), ts.ScriptTarget.Latest, true);
    let revisados = 0;
    for (const nodo of fuente.statements) {
      const etiqueta = ts.getJSDocTags(nodo).find((t) => t.tagName.text === "esquema");
      if (!etiqueta) continue;
      const nombre = String(etiqueta.comment).trim();
      const esquema = doc.components.schemas[nombre];
      assert.ok(esquema, `@esquema ${nombre} no existe`);
      revisados += 1;

      if (ts.isVariableStatement(nodo)) {
        const constante = nodo.declarationList.declarations[0].name.getText();
        const valores = (tipos as unknown as Record<string, readonly string[]>)[constante];
        assert.deepEqual([...valores].sort(), [...(esquema.enum as string[])].sort(), nombre);
        continue;
      }
      assert.ok(ts.isInterfaceDeclaration(nodo), `${nombre}: @esquema solo va en interfaces y listas`);
      const describir = (requerido: boolean, nulo: boolean) => `${requerido ? "requerido" : "opcional"}${nulo ? " o null" : ""}`;
      const delTipo = Object.fromEntries(
        nodo.members.filter(ts.isPropertySignature).map((m) => {
          const nulo = ts.isUnionTypeNode(m.type!) && m.type.types.some((x) => x.getText() === "null");
          return [m.name.getText(), describir(!m.questionToken, nulo)];
        }),
      );
      const requeridos = (esquema.required ?? []) as string[];
      const delEsquema = Object.fromEntries(
        Object.entries(esquema.properties as Record<string, Esquema>).map(([campo, e]) => {
          const nulo =
            [e.type].flat().includes("null") || ((e.oneOf ?? []) as Esquema[]).some((parte) => parte.type === "null");
          return [campo, describir(requeridos.includes(campo), nulo)];
        }),
      );
      assert.deepEqual(delTipo, delEsquema, nombre);
    }
    assert.ok(revisados > 40, `solo se revisaron ${revisados}`);
  });
});

async function descargar(): Promise<string> {
  const r = await fetch("https://api.etherfuse.com/openapi-v2.json", { signal: AbortSignal.timeout(20_000) });
  assert.equal(r.status, 200, "no se pudo descargar el OpenAPI de Etherfuse");
  return r.text();
}
