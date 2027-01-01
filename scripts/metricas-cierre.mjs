// Cifras del reporte de cierre que se pueden leer de la red: wallets con passkey desplegadas y transacciones
// patrocinadas entre dos fechas. SOLO LECTURA: GET a Horizon de testnet y, si se pide, GET /api/v1/sponsor del sitio.
//
// Uso: node scripts/metricas-cierre.mjs                                  (desde el 4 de enero de 2027, 00:00 de CDMX, hasta ahora)
//      node scripts/metricas-cierre.mjs --desde 2027-01-04 --hasta 2027-02-02
//      node scripts/metricas-cierre.mjs --json                           (con cada hash y cada wallet)
//      MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/metricas-cierre.mjs   (confirma con el sitio qué cuenta patrocina)
//      node scripts/metricas-cierre.mjs --cuenta G… --cuenta G…          (si la cuenta patrocinadora cambió durante el sprint)
//
// Fechas: AAAA-MM-DD es un día de CDMX (UTC−6) y en --hasta el día entra completo. Una hora exacta lleva su zona:
// 2027-01-04T06:00:00Z. El rango incluye el inicio y no incluye el final.
//
// Qué cuenta:
// - Transacción patrocinada: la que en Horizon tiene como `fee_account` a la cuenta patrocinadora. Las recargas de esa
//   cuenta (las paga otra) no cuentan. Las que fallaron en la red se dicen aparte.
// - Wallet con passkey: un despliegue patrocinado y exitoso del WASM de cuenta inteligente aceptado. Cada dirección C…
//   cuenta una vez.
// Sin variables no se le pregunta nada al sitio: se usa la cuenta de producción publicada en docs/sprint/D2-evidencia.md.
import { pathToFileURL } from "node:url";
import { Address, Asset, FeeBumpTransaction, Networks, StrKey, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk";
import { resolveBaseUrl } from "./base-url.mjs";

export const HORIZON = "https://horizon-testnet.stellar.org";
/** Medianoche del 4 de enero de 2027 en CDMX. */
export const INICIO_SPRINT = "2027-01-04T06:00:00Z";
/** Fin del 2 de febrero de 2027 en CDMX, último día del sprint. No se incluye, igual que el final del rango. */
export const FIN_SPRINT = "2027-02-03T06:00:00Z";
/** Cuenta patrocinadora de producción (docs/sprint/D2-evidencia.md). */
export const PATROCINADORA = "GBBZGAOT3P4FJCSGQ45N4YC556I46TYG7ZYGJOF2B3DHJQFRHPZ2XMQF";
/** WASM de cuenta inteligente aceptado: el mismo de src/lib/passkey/config.ts (lo compara tests/metricas-cierre.test.ts). */
export const WASM_CUENTA = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
const USDC_EMISOR = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const TOKENS = {
  [Asset.native().contractId(Networks.TESTNET)]: "XLM",
  [new Asset("USDC", USDC_EMISOR).contractId(Networks.TESTNET)]: "USDC",
};
const PAGINA = 200;
const DIA_MS = 86_400_000;
const CDMX_MS = 6 * 3_600_000; // UTC−6 todo el año: México ya no cambia de horario

/** Lo que este script NO puede medir. Se imprime siempre, para que nadie lo dé por contado. */
export const NO_SE_MIDE = [
  "Órdenes del sandbox de Etherfuse: el script no las lee. Se cuentan en /evidencia o en el bloque etherfuse de GET /api/v1/evidence; las liquidaciones que paga nuestra cuenta no cuentan para D1.",
  "Conciliación de órdenes: sale de la base de datos, con el SQL de D3-08 (al 25-dic-2026 la base no está conectada).",
  "Días de uptime: salen de la tabla de sondas, con el SQL de docs/sprint/D3-uptime.md (al 25-dic-2026 no hay ninguna corriendo).",
  "Sesiones de piloto y desarrolladores externos: son sesiones con personas; se cuentan en docs/pilotos/RESUMEN.md y docs/sprint/D1-evidencia.md.",
  "De quién es cada wallet: la red no distingue equipo, pilotos y scripts, ni una passkey biométrica de una de software. Ese reparto se hace a mano con las fichas.",
];

/* ------------------------------------------------------------------ */
/* Argumentos                                                          */
/* ------------------------------------------------------------------ */

/** Texto → instante en ms. `fin`: un día suelto cuenta completo. */
export function leerFecha(texto, fin = false) {
  const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (dia) {
    const t = Date.parse(`${texto}T00:00:00Z`);
    // Date.parse acepta algunos días que no existen (30 de febrero) y los recorre: se rechazan.
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== texto) throw new Error(`«${texto}» no es un día que exista.`);
    return t + CDMX_MS + (fin ? DIA_MS : 0);
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(texto) || Number.isNaN(Date.parse(texto))) {
    throw new Error(`«${texto}» no es una fecha válida: usa AAAA-MM-DD (día de CDMX) o una hora con zona, como ${INICIO_SPRINT}.`);
  }
  return Date.parse(texto);
}

export function leerArgumentos(argv, ahora = Date.now()) {
  const o = { desde: Date.parse(INICIO_SPRINT), hasta: ahora, json: false, cuentas: [] };
  let hastaDicho = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") {
      o.json = true;
      continue;
    }
    if (a !== "--desde" && a !== "--hasta" && a !== "--cuenta") throw new Error(`No conozco la opción «${a}».`);
    const v = argv[++i];
    if (!v || v.startsWith("--")) throw new Error(`Falta el valor de ${a}.`);
    if (a === "--desde") o.desde = leerFecha(v);
    else if (a === "--hasta") {
      o.hasta = leerFecha(v, true);
      hastaDicho = true;
    } else {
      // Una S… pegada por error no se repite en pantalla.
      if (!StrKey.isValidEd25519PublicKey(v)) throw new Error("--cuenta debe ser una dirección pública G… válida.");
      if (!o.cuentas.includes(v)) o.cuentas.push(v);
    }
  }
  if (hastaDicho && o.hasta <= o.desde) throw new Error("--hasta debe ser posterior a --desde.");
  return o;
}

/* ------------------------------------------------------------------ */
/* Horizon                                                             */
/* ------------------------------------------------------------------ */

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET con reintentos solo para lo pasajero (red, 429 y 5xx). */
export async function leerJson(url, { fetch: f = fetch, intentos = 4, pausaMs = 1000 } = {}) {
  let motivo = "";
  for (let i = 0; i < intentos; i++) {
    if (i) await espera(pausaMs * 2 ** (i - 1));
    let r;
    try {
      r = await f(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      motivo = e.message;
      continue;
    }
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    motivo = `HTTP ${r.status}`;
    if (r.status !== 429 && r.status < 500) break;
  }
  // Mejor sin cifra que con una cifra incompleta.
  throw new Error(`No se pudo leer ${new URL(url).origin}${new URL(url).pathname} (${motivo}). No se da ninguna cifra parcial.`);
}

/**
 * Todas las transacciones de la cuenta en [desde, hasta), de la más nueva a la más vieja, con las fallidas. Sigue el
 * cursor hasta una página vacía o hasta pasar `desde`, y quita las repetidas por hash.
 */
export async function leerTransacciones(cuenta, desde, hasta, opciones = {}) {
  const porHash = new Map();
  let cursor = "";
  let paginas = 0;
  for (;;) {
    const q = new URLSearchParams({ order: "desc", limit: String(PAGINA), include_failed: "true", ...(cursor && { cursor }) });
    const cuerpo = await leerJson(`${HORIZON}/accounts/${cuenta}/transactions?${q}`, opciones);
    if (!cuerpo) throw new Error(`Horizon no conoce la cuenta ${cuenta}: no existe en testnet o la red se reinició. Usa la copia guardada de la evidencia.`);
    const filas = cuerpo._embedded?.records;
    if (!Array.isArray(filas)) throw new Error("Horizon respondió algo que no es una lista de transacciones.");
    paginas++;
    for (const tx of filas) {
      const t = Date.parse(tx.created_at);
      if (t >= desde && t < hasta) porHash.set(tx.hash, tx);
    }
    const ultima = filas.at(-1);
    if (!ultima || Date.parse(ultima.created_at) < desde) break;
    if (ultima.paging_token === cursor) throw new Error("Horizon repitió la misma página: no se puede contar completo.");
    cursor = ultima.paging_token;
  }
  return { transacciones: [...porHash.values()], paginas };
}

/* ------------------------------------------------------------------ */
/* Conteo                                                              */
/* ------------------------------------------------------------------ */

/** Dirección C… que crea un createContractV2 desde una cuenta. */
function direccionDelContrato(preimagen) {
  const id = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({ networkId: hash(Buffer.from(Networks.TESTNET)), contractIdPreimage: preimagen }),
  );
  return StrKey.encodeContract(hash(id.toXDR()));
}

/** Qué hizo la transacción: { tipo: "wallet" | "transfer" | "otra", wallet?, activo? }. */
export function clasificar(envelopeXdr) {
  let tx = TransactionBuilder.fromXDR(envelopeXdr, Networks.TESTNET);
  if (tx instanceof FeeBumpTransaction) tx = tx.innerTransaction;
  const op = tx.operations.length === 1 ? tx.operations[0] : null;
  if (op?.type !== "invokeHostFunction") return { tipo: "otra" };
  if (op.func.type === "hostFunctionTypeCreateContractV2") {
    const { executable, contractIdPreimage } = op.func.createContractV2;
    if (executable.type !== "contractExecutableWasm" || Buffer.from(executable.wasmHash.toBytes()).toString("hex") !== WASM_CUENTA) return { tipo: "otra" };
    return { tipo: "wallet", wallet: direccionDelContrato(contractIdPreimage) };
  }
  if (op.func.type === "hostFunctionTypeInvokeContract") {
    const { contractAddress, functionName, args } = op.func.invokeContract;
    const activo = TOKENS[Address.fromScAddress(contractAddress).toString()];
    if (activo && String(functionName) === "transfer") return { tipo: "transfer", activo, wallet: Address.fromScVal(args[0]).toString() };
  }
  return { tipo: "otra" };
}

const diaCdmx = (iso) => new Date(Date.parse(iso) - CDMX_MS).toISOString().slice(0, 10);

/**
 * Cifras de una cuenta. `secuencia` comprueba el conteo con otro dato: cada transacción que sale de la cuenta gasta un
 * número de secuencia, así que en el rango deben venir seguidos. Un hueco significa que falta una transacción.
 */
export function contar(transacciones, cuenta) {
  const patrocinadas = [];
  let fallidas = 0;
  let comision = BigInt(0);
  for (const tx of transacciones) {
    if (tx.fee_account !== cuenta) continue;
    comision += BigInt(tx.fee_charged);
    if (!tx.successful) {
      fallidas++;
      continue;
    }
    patrocinadas.push({ hash: tx.hash, fecha: tx.created_at, ...clasificar(tx.envelope_xdr) });
  }
  patrocinadas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.hash.localeCompare(b.hash));

  const wallets = new Map();
  for (const t of patrocinadas) if (t.tipo === "wallet" && !wallets.has(t.wallet)) wallets.set(t.wallet, { direccion: t.wallet, hash: t.hash, fecha: t.fecha });

  const sec = transacciones.filter((t) => t.source_account === cuenta).map((t) => BigInt(t.source_account_sequence)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const esperadas = sec.length ? Number(sec.at(-1) - sec[0]) + 1 : 0;

  /** @type {Record<string, { wallets: number; transacciones: number }>} */
  const porDia = {};
  for (const t of patrocinadas) {
    const d = (porDia[diaCdmx(t.fecha)] ??= { wallets: 0, transacciones: 0 });
    d.transacciones++;
    if (t.tipo === "wallet") d.wallets++;
  }
  return {
    cuenta,
    wallets: [...wallets.values()],
    patrocinadas,
    porTipo: {
      wallet: patrocinadas.filter((t) => t.tipo === "wallet").length,
      transfer: patrocinadas.filter((t) => t.tipo === "transfer").length,
      otra: patrocinadas.filter((t) => t.tipo === "otra").length,
    },
    fallidas,
    comisionXlm: `${comision / BigInt(10_000_000)}.${String(comision % BigInt(10_000_000)).padStart(7, "0")}`,
    porDia,
    secuencia: { leidas: sec.length, esperadas, completa: sec.length === esperadas },
  };
}

/* ------------------------------------------------------------------ */
/* Programa                                                            */
/* ------------------------------------------------------------------ */

const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");

/**
 * @param {{ desde: number; hasta: number; cuentas: string[]; env?: Record<string, string | undefined>; ahora?: number;
 *   opciones?: { fetch?: typeof fetch; intentos?: number; pausaMs?: number } }} entrada
 */
export async function medir({ desde, hasta, cuentas: pedidas, env = process.env, ahora = Date.now(), opciones = {} }) {
  const avisos = [];
  let cuentas = pedidas;
  let origen = "--cuenta";
  if (!cuentas.length) {
    const sitio = resolveBaseUrl(env);
    if (sitio.from === "default") {
      cuentas = [PATROCINADORA];
      origen = "publicada en docs/sprint/D2-evidencia.md";
    } else {
      const s = await leerJson(`${sitio.base}/api/v1/sponsor`, opciones);
      if (s?.network !== "testnet" || !StrKey.isValidEd25519PublicKey(s?.sponsor ?? "")) throw new Error(`${sitio.base}/api/v1/sponsor no dijo qué cuenta patrocina en testnet.`);
      cuentas = [s.sponsor];
      origen = `${sitio.base}/api/v1/sponsor`;
      if (s.sponsor !== PATROCINADORA) avisos.push(`El sitio patrocina con otra cuenta que la publicada (${PATROCINADORA}). Si cambió durante el sprint, pasa las dos con --cuenta.`);
    }
  }
  if (desde > ahora) avisos.push(`El rango empieza el ${iso(desde)}, que todavía no llega: las cifras son 0 porque no hay nada que contar.`);
  else if (hasta > ahora) avisos.push("El rango termina en el futuro: la cifra es parcial, hasta el momento de la medición.");
  if (hasta > Date.parse(FIN_SPRINT)) avisos.push("El rango pasa del cierre del sprint (2 de febrero de 2027): lo posterior no cuenta para las metas del SOW. Para la cifra del sprint, usa --hasta 2027-02-02.");

  const resultados = [];
  for (const cuenta of cuentas) {
    if (desde >= hasta || desde > ahora) {
      resultados.push({ ...contar([], cuenta), paginas: 0 });
      continue;
    }
    const { transacciones, paginas } = await leerTransacciones(cuenta, desde, hasta, opciones);
    const r = contar(transacciones, cuenta);
    if (!r.secuencia.completa) avisos.push(`Faltan transacciones de ${cuenta}: se leyeron ${r.secuencia.leidas} y su número de secuencia dice ${r.secuencia.esperadas}. No publiques esta cifra; vuelve a medir.`);
    if (r.porTipo.otra) avisos.push(`${r.porTipo.otra} transacciones patrocinadas de ${cuenta} no son ni un despliegue ni un transfer conocido: revísalas con --json.`);
    // Si la historia de la cuenta empieza dentro del rango, lo de antes no existe o se borró con un reinicio de la testnet.
    const primera = (await leerJson(`${HORIZON}/accounts/${cuenta}/transactions?order=asc&limit=1&include_failed=true`, opciones))?._embedded?.records?.[0];
    if (primera && Date.parse(primera.created_at) > desde) avisos.push(`La historia de ${cuenta} en Horizon empieza el ${primera.created_at}, después del inicio del rango: la cuenta es de esa fecha o la testnet se reinició.`);
    resultados.push({ ...r, paginas });
  }

  const suma = (f) => resultados.reduce((n, r) => n + f(r), 0);
  return {
    medidoEl: iso(ahora),
    rango: { desde: iso(desde), hasta: iso(hasta), nota: "incluye el inicio, no incluye el final" },
    origenDeLaCuenta: origen,
    completo: resultados.every((r) => r.secuencia.completa),
    totales: {
      walletsConPasskey: suma((r) => r.wallets.length),
      transaccionesPatrocinadas: suma((r) => r.patrocinadas.length),
      transaccionesSinDespliegues: suma((r) => r.patrocinadas.length - r.porTipo.wallet),
      fallidas: suma((r) => r.fallidas),
    },
    cuentas: resultados,
    avisos,
    noSeMide: NO_SE_MIDE,
  };
}

function imprimir(m) {
  const fila = (a, b, c = "") => console.log(`  ${a.padEnd(46)}${String(b).padStart(6)}   ${c}`.trimEnd());
  console.log(`Métricas de cierre · Stellar testnet · medido el ${m.medidoEl}`);
  console.log(`Rango: ${m.rango.desde} a ${m.rango.hasta} (${m.rango.nota})`);
  console.log(`Cuenta patrocinadora (${m.origenDeLaCuenta}): ${m.cuentas.map((c) => c.cuenta).join(", ")}\n`);
  fila("Cifra", "Total", "Meta del SOW");
  fila("Wallets con passkey desplegadas", m.totales.walletsConPasskey, "30 (5 o más de pilotos)");
  fila("Transacciones patrocinadas", m.totales.transaccionesPatrocinadas, "30");
  fila("  de ellas, sin contar los despliegues", m.totales.transaccionesSinDespliegues);
  fila("Patrocinadas que fallaron en la red (aparte)", m.totales.fallidas);
  for (const c of m.cuentas) {
    console.log(`\n${c.cuenta}: ${c.comisionXlm} XLM de prueba en comisiones, ${c.paginas} página(s) de Horizon`);
    console.log(`  Números de secuencia: ${c.secuencia.leidas} leídos de ${c.secuencia.esperadas} esperados${c.secuencia.completa ? " (no falta ninguno)" : " (FALTAN)"}`);
    for (const [dia, d] of Object.entries(c.porDia)) console.log(`  ${dia} (CDMX): wallets ${d.wallets}, transacciones patrocinadas ${d.transacciones}`);
  }
  if (m.avisos.length) console.log(`\nAvisos:\n${m.avisos.map((a) => `  - ${a}`).join("\n")}`);
  console.log(`\nLo que este script no puede medir:\n${m.noSeMide.map((a) => `  - ${a}`).join("\n")}`);
}

async function principal() {
  let args;
  try {
    args = leerArgumentos(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
    return;
  }
  try {
    const m = await medir(args);
    if (args.json) console.log(JSON.stringify(m, null, 2));
    else imprimir(m);
    if (!m.completo) process.exitCode = 1;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}

// Solo al correrlo directo; las pruebas importan las funciones. (Sin await suelto: tsx lo convierte a CommonJS.)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void principal();
