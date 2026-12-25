/* Reglas para reclamar un saldo de prueba desde el navegador (/reclamar/{id}). Lógica pura: sin SDK, sin red y sin
   React, para poder probarla. El flujo que las usa está en ./flujo.ts y la pantalla en components/reclamar.

   Un saldo reclamable solo se puede cobrar una vez (la red lo borra al reclamarlo), así que aquí no hay riesgo de
   cobrar doble. Lo que sí se cuida es no decir «no salió» cuando la transacción todavía puede entrar. */

import { aStroops, estadoDelEnvio, type EstadoEnvio } from "@/lib/passkey/envio";

export const HORIZON_TESTNET = "https://horizon-testnet.stellar.org";
export const FRIENDBOT = "https://friendbot.stellar.org";
export const PASSPHRASE_TESTNET = "Test SDF Network ; September 2015";
/** Emisor del USDC de prueba de Circle (el mismo TESTNET_USDC_ISSUER del servidor). Fijo: la trustline nunca sale de un dato de la página. */
export const EMISOR_USDC = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
/** Sitio oficial de la extensión. freighter.app redirige aquí desde que Freighter cambió de nombre a Varial. */
export const SITIO_FREIGHTER = "https://varialwallet.com/";

/** Comisión máxima por operación, en stroops (0.001 XLM de prueba). La red cobra menos si no está llena. */
export const COMISION_POR_OP = 10_000;
/** Lo que aparta la red por cada trustline: 0.5 XLM. */
export const RESERVA_BASE = BigInt(5_000_000);
/** Vida de la transacción desde el último ledger: da tiempo de leerla y firmarla en la extensión. */
export const VIGENCIA_S = 180;
/** Margen sobre el vencimiento antes de afirmar que no entró (las réplicas de Horizon no van parejas). */
export const MARGEN_S = 10;

/** Lo que la página sabe del saldo. */
export type SaldoPorReclamar = {
  balanceId: string;
  asset: "XLM" | "USDC";
  amount: string;
  destination: string;
  /** ISO; sin fecha si el saldo no vence. */
  expiresAt?: string;
};

/** Cómo puede terminar un intento sin haber reclamado. */
export type Motivo =
  | "sin_freighter"
  | "red_equivocada"
  | "cuenta_equivocada"
  | "cancelado"
  | "error_freighter"
  | "firma_invalida"
  | "sin_fondear"
  | "sin_reserva"
  | "falta_trustline"
  | "trustline_llena"
  | "trustline_no_autorizada"
  | "vencido"
  | "ya_reclamado"
  | "recuperado"
  | "no_coincide"
  | "firma_tardia"
  | "secuencia"
  | "rechazada"
  | "quiza"
  | "no_salio"
  | "saturada"
  | "horizon"
  | "friendbot"
  | "sin_codigo";

/** Lo que hace el botón principal después de un intento; null = ya no hay nada que hacer aquí. */
export type Accion = "reclamar" | "trustline" | "fondear" | "revisar" | "recargar";

export function accionPara(motivo: Motivo): Accion | null {
  switch (motivo) {
    case "vencido":
    case "ya_reclamado":
    case "recuperado":
    case "no_coincide":
    case "trustline_no_autorizada":
      return null;
    // La extensión solo entra a las páginas que se abren después de instalarla.
    case "sin_freighter":
    case "sin_codigo":
      return "recargar";
    case "falta_trustline":
      return "trustline";
    case "sin_fondear":
    case "friendbot":
      return "fondear";
    // Nunca «intentar de nuevo» mientras la transacción pueda entrar: solo se revisa la misma.
    case "quiza":
      return "revisar";
    default:
      return "reclamar";
  }
}

/* ------------------------------ Estado del saldo ------------------------------ */

/** Los mismos estados que ClaimStatus en el servidor (lib/server/payments.ts). */
export type EstadoSaldo = "pending" | "expired" | "claimed" | "reclaimed";

/** Cómo quedó el saldo según un intento; null si el resultado no lo dice (o no cambió nada). */
export function estadoConfirmado(r: { ok: true } | { ok: false; motivo: Motivo }): EstadoSaldo | null {
  if (r.ok || r.motivo === "ya_reclamado") return "claimed";
  if (r.motivo === "recuperado") return "reclaimed";
  return r.motivo === "vencido" ? "expired" : null;
}

/** Lo que enseña la tarjeta. Cobrado o recuperado es definitivo; si no, lo confirmado aquí es más reciente que la lectura del servidor. */
export function estadoVisible(servidor: EstadoSaldo, confirmado: EstadoSaldo | null): EstadoSaldo {
  return servidor === "claimed" || servidor === "reclaimed" ? servidor : (confirmado ?? servidor);
}

/* ---------------------------------- Freighter ---------------------------------- */

/** Freighter devuelve los errores como objeto { code, message }. -4 es «la persona lo rechazó». */
export function motivoDeFreighter(error: { code?: number; message?: string } | undefined): "cancelado" | "error_freighter" {
  if (error?.code === -4) return "cancelado";
  return /reject|declin|denied/i.test(error?.message ?? "") ? "cancelado" : "error_freighter";
}

/* ------------------------------ Lo que dice Horizon ------------------------------ */

export type SaldoHorizon = {
  asset: string;
  amount: string;
  claimants?: { destination: string }[];
};

/** Horizon escribe XLM como «native» y lo demás como «CODIGO:EMISOR». */
const NOMBRE_ACTIVO: Record<SaldoPorReclamar["asset"], string> = { XLM: "native", USDC: `USDC:${EMISOR_USDC}` };

/** ¿El saldo de la red es el que enseña la página? Se revisa antes de pedir una firma. */
export function saldoCoincide(s: SaldoPorReclamar, h: SaldoHorizon): boolean {
  return (
    h.asset === NOMBRE_ACTIVO[s.asset] &&
    aStroops(h.amount) === aStroops(s.amount) &&
    (h.claimants ?? []).some((c) => c.destination === s.destination)
  );
}

export type CuentaHorizon = {
  sequence: string;
  subentry_count?: number;
  num_sponsoring?: number;
  num_sponsored?: number;
  balances: {
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
    balance: string;
    limit?: string;
    buying_liabilities?: string;
    selling_liabilities?: string;
    is_authorized?: boolean;
  }[];
};

/** XLM que la cuenta puede gastar: saldo menos reserva mínima y menos lo comprometido en ofertas. En stroops. */
export function xlmLibre(c: CuentaHorizon): bigint {
  const nativo = c.balances.find((b) => b.asset_type === "native");
  if (!nativo) return BigInt(0);
  const entradas = 2 + (c.subentry_count ?? 0) + (c.num_sponsoring ?? 0) - (c.num_sponsored ?? 0);
  return aStroops(nativo.balance) - aStroops(nativo.selling_liabilities ?? "0") - BigInt(entradas) * RESERVA_BASE;
}

export type Plan =
  | { ok: true; agregarTrustline: boolean; comision: number }
  | { ok: false; motivo: "sin_fondear" | "sin_reserva" | "trustline_llena" | "trustline_no_autorizada" };

/** ¿Qué necesita la cuenta destino para recibir el saldo? `cuenta` es null si todavía no existe en testnet. */
export function planear(s: SaldoPorReclamar, cuenta: CuentaHorizon | null): Plan {
  if (!cuenta) return { ok: false, motivo: "sin_fondear" };
  let agregarTrustline = false;
  if (s.asset === "USDC") {
    const linea = cuenta.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === EMISOR_USDC);
    if (!linea) agregarTrustline = true;
    else {
      if (linea.is_authorized === false) return { ok: false, motivo: "trustline_no_autorizada" };
      const cabe = aStroops(linea.limit ?? "0") - aStroops(linea.balance) - aStroops(linea.buying_liabilities ?? "0");
      if (cabe < aStroops(s.amount)) return { ok: false, motivo: "trustline_llena" };
    }
  }
  const ops = agregarTrustline ? 2 : 1;
  const necesita = BigInt(ops * COMISION_POR_OP) + (agregarTrustline ? RESERVA_BASE : BigInt(0));
  if (xlmLibre(cuenta) < necesita) return { ok: false, motivo: "sin_reserva" };
  return { ok: true, agregarTrustline, comision: COMISION_POR_OP };
}

/** El plazo se compara con el reloj de la red (cierre del último ledger), no con el de la computadora. */
export function vencio(s: SaldoPorReclamar, ledgerMs: number): boolean {
  return s.expiresAt !== undefined && ledgerMs >= Date.parse(s.expiresAt);
}

/* -------------------------------- Después de enviar -------------------------------- */

export type RespuestaHorizon = {
  hash?: string;
  successful?: boolean;
  extras?: { result_codes?: { transaction?: string; operations?: string[] } };
};

/** ¿Salió? Con la misma regla que los pagos con passkey: ante la duda, «quiza». `status` null = no hubo respuesta. */
export function clasificarEnvio(status: number | null, cuerpo: RespuestaHorizon | null): EstadoEnvio {
  const exito = status !== null && status >= 200 && status < 300 && typeof cuerpo?.hash === "string" && cuerpo.successful !== false;
  return estadoDelEnvio(status, exito);
}

/** Traduce los códigos con que la red rechazó la transacción. «desaparecio» = alguien ya lo cobró: hay que ver quién. */
export function motivoDeRechazo(cuerpo: RespuestaHorizon | null, status?: number): { motivo: Motivo | "desaparecio"; codigo?: string } {
  if (status === 429) return { motivo: "saturada" };
  const codigos = cuerpo?.extras?.result_codes;
  const op = codigos?.operations?.find((c) => c !== "op_success");
  const codigo = op ?? codigos?.transaction;
  const con = (motivo: Motivo | "desaparecio") => (codigo ? { motivo, codigo } : { motivo });
  switch (codigo) {
    case "op_does_not_exist":
      return con("desaparecio");
    case "op_cannot_claim":
      return con("vencido");
    case "op_no_trust":
      return con("falta_trustline");
    case "op_line_full":
      return con("trustline_llena");
    case "op_not_authorized":
      return con("trustline_no_autorizada");
    case "op_low_reserve":
    case "tx_insufficient_balance":
      return con("sin_reserva");
    case "tx_no_source_account":
    case "tx_no_account":
      return con("sin_fondear");
    case "tx_too_late":
      return con("firma_tardia");
    case "tx_bad_seq":
      return con("secuencia");
    case "tx_bad_auth":
    case "tx_bad_auth_extra":
    case "op_bad_auth":
      return con("firma_invalida");
    case "tx_insufficient_fee":
      return con("saturada");
    default:
      return con("rechazada");
  }
}

export type Revision = "reclamado" | "rechazada" | "no_salio" | "espera";

/**
 * Se perdió la respuesta: ¿qué pasó con ESA transacción? `tx` es lo que Horizon dice de su hash (null = no la tiene) y
 * `ledgerMs` el cierre del último ledger, leído ANTES de preguntar por ella. Solo dice «no_salio» cuando la red ya pasó
 * su vencimiento: desde ahí ningún ledger la puede aceptar.
 */
export function revisarReclamo(tx: { successful?: boolean } | null, ledgerMs: number, venceS: number): Revision {
  if (tx) return tx.successful === false ? "rechazada" : "reclamado";
  return ledgerMs > (venceS + MARGEN_S) * 1000 ? "no_salio" : "espera";
}
