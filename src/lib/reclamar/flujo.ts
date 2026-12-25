/* Reclamar un saldo de prueba con la extensión Freighter (hoy se llama Varial), todo en el navegador y solo en testnet.

   - Nuestra página arma la transacción y Freighter la firma. Nunca pedimos, vemos ni guardamos una llave secreta.
   - Freighter solo firma; quien envía a Horizon es esta página. Por eso, si la persona deja de esperar, una firma que
     llegue tarde no se envía.
   - Lo firmado se compara con lo que armamos (mismo hash) antes de enviarlo.
   - Este módulo se baja al pulsar el botón (import() en components/reclamar/ReclamarConFreighter.tsx): trae el paquete
     oficial @stellar/freighter-api y la parte base de stellar-sdk (sin los clientes de Horizon ni de Soroban). */

import { getNetworkDetails, isConnected, requestAccess, signTransaction } from "@stellar/freighter-api";
import { Account, Asset, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import {
  clasificarEnvio,
  EMISOR_USDC,
  FRIENDBOT,
  HORIZON_TESTNET,
  motivoDeFreighter,
  motivoDeRechazo,
  PASSPHRASE_TESTNET,
  planear,
  revisarReclamo,
  saldoCoincide,
  vencio,
  VIGENCIA_S,
  type CuentaHorizon,
  type Motivo,
  type RespuestaHorizon,
  type SaldoHorizon,
  type SaldoPorReclamar,
} from "./logica";

export type Paso = "conectando" | "revisando" | "fondeando" | "firmando" | "enviando" | "confirmando";

/** Transacción ya enviada de la que no tenemos respuesta: basta para volver a preguntar por ella. */
export type Pendiente = { hash: string; venceS: number; trustline: boolean };

export type Resultado =
  | { ok: true; hash: string; trustline: boolean }
  | {
      ok: false;
      motivo: Motivo;
      /** Transacción relacionada (la enviada, o la que cobró el saldo antes). */
      hash?: string;
      /** Código de la red o mensaje de Freighter, para quien quiera buscarlo. */
      codigo?: string;
      /** La cuenta que Freighter tiene activa, si no es la destinataria. */
      cuentaActiva?: string;
      pendiente?: Pendiente;
    };

/** Lo que se cambia en las pruebas. */
export type Deps = {
  freighter: {
    isConnected: typeof isConnected;
    getNetworkDetails: typeof getNetworkDetails;
    requestAccess: typeof requestAccess;
    signTransaction: typeof signTransaction;
  };
  fetch: typeof fetch;
  esperar: (ms: number) => Promise<void>;
};

const depsReales: Deps = {
  freighter: { isConnected, getNetworkDetails, requestAccess, signTransaction },
  fetch: (...a) => fetch(...a),
  esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
};

export type Opciones = {
  /** La persona aceptó agregar la trustline al USDC de prueba en la misma transacción. */
  aceptaTrustline?: boolean;
  avisar: (paso: Paso, hash?: string) => void;
  /** false si la persona dejó de esperar o salió de la página: el flujo se detiene antes de enviar. */
  vigente: () => boolean;
};

/** La persona dejó de esperar: no hay nada que mostrar. */
export class Abandonado extends Error {}
/** Corta el flujo con un motivo desde una función interna. */
class Alto extends Error {
  constructor(readonly fin: Extract<Resultado, { ok: false }>) {
    super(fin.motivo);
  }
}
const alto = (motivo: Motivo, mas: Partial<Extract<Resultado, { ok: false }>> = {}) => new Alto({ ok: false, motivo, ...mas });

const LECTURA_MS = 12_000;
/** Horizon contesta en unos 5 s; si la red va lenta se queda hasta 30 s y responde 504. */
const ENVIO_MS = 35_000;
const FREIGHTER_MS = 10_000;
const CADA_MS = 4_000;
/** Consultas antes de dejar de preguntar solos: unos 5 minutos, más que la vigencia de la transacción. */
const CONSULTAS = 75;

/** GET a Horizon: el cuerpo, o null si responde 404. */
async function leer<T>(deps: Deps, ruta: string): Promise<T | null> {
  let r: Response;
  try {
    r = await deps.fetch(`${HORIZON_TESTNET}${ruta}`, { cache: "no-store", signal: AbortSignal.timeout(LECTURA_MS) });
  } catch {
    throw alto("horizon");
  }
  if (r.status === 404) return null;
  if (r.status === 429) throw alto("saturada");
  if (!r.ok) throw alto("horizon", { codigo: `HTTP ${r.status}` });
  try {
    return (await r.json()) as T;
  } catch {
    throw alto("horizon");
  }
}

/** Hora de la red: cuándo cerró el último ledger. */
async function relojDeLaRed(deps: Deps): Promise<number> {
  const p = await leer<{ _embedded?: { records?: { closed_at?: string }[] } }>(deps, "/ledgers?order=desc&limit=1");
  const ms = Date.parse(p?._embedded?.records?.[0]?.closed_at ?? "");
  if (!Number.isFinite(ms)) throw alto("horizon");
  return ms;
}

/** El saldo ya no está en la red: ¿lo cobró su destinatario o lo recuperó quien lo envió? */
async function quienLoCobro(deps: Deps, s: SaldoPorReclamar): Promise<Alto> {
  type Op = { type: string; source_account?: string; claimant?: string; transaction_hash?: string; transaction_successful?: boolean };
  const p = await leer<{ _embedded?: { records?: Op[] } }>(deps, `/claimable_balances/${s.balanceId}/operations?order=desc&limit=20`);
  const op = p?._embedded?.records?.find((o) => o.type === "claim_claimable_balance" && o.transaction_successful !== false);
  // Sin la operación a la vista no se puede decir quién fue: Horizon todavía no la muestra.
  if (!op) return alto("horizon");
  return alto((op.claimant ?? op.source_account) === s.destination ? "ya_reclamado" : "recuperado", { hash: op.transaction_hash });
}

/** Las consultas a la extensión que no abren ventana deben contestar pronto; las que esperan a la persona, no llevan plazo. */
async function preguntar<T extends { error?: { code: number; message: string } }>(que: Promise<T>, plazoMs?: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  let r: T;
  try {
    r = await (plazoMs ? Promise.race([que, new Promise<never>((_, no) => (reloj = setTimeout(() => no(new Error("timeout")), plazoMs)))]) : que);
  } catch {
    throw alto("error_freighter");
  } finally {
    clearTimeout(reloj);
  }
  if (r.error) {
    const motivo = motivoDeFreighter(r.error);
    throw alto(motivo, motivo === "error_freighter" ? { codigo: String(r.error.message ?? "").slice(0, 160) } : {});
  }
  return r;
}

/** Convierte lo que se lanzó en un resultado; lo inesperado sigue su camino. */
function cerrar(err: unknown): Resultado {
  if (err instanceof Alto) return err.fin;
  throw err;
}

export async function reclamar(s: SaldoPorReclamar, op: Opciones, deps: Deps = depsReales): Promise<Resultado> {
  const seguir = () => {
    if (!op.vigente()) throw new Abandonado();
  };
  try {
    // 1. ¿Está la extensión, en testnet y con la cuenta que puede cobrar? La red se pregunta antes: no abre ventana.
    op.avisar("conectando");
    const hay = await deps.freighter.isConnected().catch(() => ({ isConnected: false }));
    seguir();
    if (!hay.isConnected) throw alto("sin_freighter");
    const red = await preguntar(deps.freighter.getNetworkDetails(), FREIGHTER_MS);
    seguir();
    if (red.networkPassphrase !== PASSPHRASE_TESTNET) throw alto("red_equivocada");
    const { address } = await preguntar(deps.freighter.requestAccess());
    seguir();
    if (!address) throw alto("error_freighter");
    if (address !== s.destination) throw alto("cuenta_equivocada", { cuentaActiva: address });

    // 2. Cómo está el saldo y la cuenta en la red ahora mismo (la página pudo quedarse abierta un buen rato).
    op.avisar("revisando");
    const [enRed, cuenta, ahora] = await Promise.all([
      leer<SaldoHorizon>(deps, `/claimable_balances/${s.balanceId}`),
      leer<CuentaHorizon>(deps, `/accounts/${s.destination}`),
      relojDeLaRed(deps),
    ]);
    seguir();
    if (!enRed) throw await quienLoCobro(deps, s);
    if (!saldoCoincide(s, enRed)) throw alto("no_coincide");
    if (vencio(s, ahora)) throw alto("vencido");
    const plan = planear(s, cuenta);
    if (!plan.ok) throw alto(plan.motivo);
    if (plan.agregarTrustline && !op.aceptaTrustline) throw alto("falta_trustline");

    // 3. Armar. Las dos operaciones van en una sola transacción: o entran las dos o ninguna.
    const venceS = Math.floor(ahora / 1000) + VIGENCIA_S;
    const ops = plan.agregarTrustline ? [Operation.changeTrust({ asset: new Asset("USDC", EMISOR_USDC) })] : [];
    ops.push(Operation.claimClaimableBalance({ balanceId: s.balanceId }));
    const b = new TransactionBuilder(new Account(s.destination, cuenta!.sequence), {
      fee: String(plan.comision),
      networkPassphrase: PASSPHRASE_TESTNET,
    }).setTimebounds(0, venceS);
    for (const o of ops) b.addOperation(o);
    const tx = b.build();
    const hash = hex(tx.hash());

    // 4. Firmar en Freighter.
    op.avisar("firmando");
    const firma = await preguntar(deps.freighter.signTransaction(tx.toXdr(), { networkPassphrase: PASSPHRASE_TESTNET, address: s.destination }));
    seguir();
    if (!firma.signedTxXdr) throw alto("error_freighter");
    if (firma.signerAddress && firma.signerAddress !== s.destination) throw alto("cuenta_equivocada", { cuentaActiva: firma.signerAddress });
    if (!mismaTransaccion(firma.signedTxXdr, hash)) throw alto("firma_invalida");

    // 5. Enviar. Desde aquí ya no se puede dejar de esperar sin saber qué pasó.
    op.avisar("enviando", hash);
    const { status, cuerpo } = await enviar(deps, firma.signedTxXdr);
    const salio = clasificarEnvio(status, cuerpo);
    if (salio === "si") return { ok: true, hash, trustline: plan.agregarTrustline };
    if (salio === "no") {
      const r = motivoDeRechazo(cuerpo, status ?? undefined);
      if (r.motivo === "desaparecio") throw await quienLoCobro(deps, s);
      throw alto(r.motivo, { codigo: r.codigo });
    }
    return await confirmar({ hash, venceS, trustline: plan.agregarTrustline }, op, deps);
  } catch (err) {
    return cerrar(err);
  }
}

/**
 * Se perdió la respuesta del envío: pregunta a Horizon por el hash hasta saber qué pasó. Nunca vuelve a firmar ni a
 * enviar. Si no logra saberlo, devuelve «quiza» con lo necesario para volver a preguntar.
 */
export async function confirmar(p: Pendiente, op: Pick<Opciones, "avisar" | "vigente">, deps: Deps = depsReales): Promise<Resultado> {
  op.avisar("confirmando", p.hash);
  for (let i = 0; i < CONSULTAS; i++) {
    if (!op.vigente()) throw new Abandonado();
    try {
      // El reloj va primero: así un «no está» es de después de ese ledger.
      const ahora = await relojDeLaRed(deps);
      const r = revisarReclamo(await leer<{ successful?: boolean }>(deps, `/transactions/${p.hash}`), ahora, p.venceS);
      if (r === "reclamado") return { ok: true, hash: p.hash, trustline: p.trustline };
      if (r !== "espera") return { ok: false, motivo: r, hash: r === "rechazada" ? p.hash : undefined };
    } catch (err) {
      if (!(err instanceof Alto)) throw err;
      // Horizon no contestó: no es una respuesta sobre la transacción, se vuelve a preguntar.
    }
    await deps.esperar(CADA_MS);
  }
  return { ok: false, motivo: "quiza", hash: p.hash, pendiente: p };
}

/** Crea la cuenta destino en testnet con XLM de prueba. A Friendbot solo viaja la dirección pública. */
export async function fondear(s: SaldoPorReclamar, op: Pick<Opciones, "avisar" | "vigente">, deps: Deps = depsReales): Promise<Resultado | null> {
  op.avisar("fondeando");
  try {
    // Friendbot responde 400 si la cuenta ya existe, y a veces tarda más que la red: lo que cuenta es si la cuenta está.
    await deps.fetch(`${FRIENDBOT}/?addr=${encodeURIComponent(s.destination)}`, { signal: AbortSignal.timeout(ENVIO_MS) }).catch(() => null);
    for (let i = 0; i < 4; i++) {
      if (!op.vigente()) throw new Abandonado();
      if (await leer<CuentaHorizon>(deps, `/accounts/${s.destination}`)) return null;
      await deps.esperar(2_000);
    }
    throw alto("friendbot");
  } catch (err) {
    return cerrar(err);
  }
}

async function enviar(deps: Deps, xdr: string): Promise<{ status: number | null; cuerpo: RespuestaHorizon | null }> {
  let status: number | null = null;
  try {
    const r = await deps.fetch(`${HORIZON_TESTNET}/transactions`, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: `tx=${encodeURIComponent(xdr)}`,
      signal: AbortSignal.timeout(ENVIO_MS),
    });
    status = r.status;
    return { status, cuerpo: (await r.json()) as RespuestaHorizon };
  } catch {
    return { status, cuerpo: null };
  }
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

function mismaTransaccion(xdr: string, hash: string): boolean {
  try {
    const t = TransactionBuilder.fromXdr(xdr, PASSPHRASE_TESTNET);
    return t.signatures.length > 0 && hex(t.hash()) === hash;
  } catch {
    return false;
  }
}
