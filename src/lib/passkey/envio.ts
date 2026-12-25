/* ¿Salió o no el pago? Cuando se pierde la respuesta del patrocinador (red caída, 504…), la transacción pudo entrar.
   Ofrecer «Reintentar» firmaría OTRO pago, así que primero se revisa la red. Lógica pura, sin SDK, para poder probarla. */

/** Lo que se sabe del último envío: no salió, salió, o no se sabe (pudo salir). */
export type EstadoEnvio = "no" | "si" | "quiza";

/** 5xx del patrocinador que se dan antes de enviar la transacción (los mismos que usa @mongli-mou/sdk/passkey). */
const ANTES_DE_ENVIAR = new Set(["sponsor_unavailable", "not_configured", "sponsor_low", "rpc_busy", "sponsored_tx_rejected"]);

/** Clasifica la respuesta de POST /api/v1/sponsor. `status` es null si no hubo respuesta. Ante la duda, «quiza». */
export function estadoDelEnvio(status: number | null, exito: boolean, codigo?: string, hash?: string): EstadoEnvio {
  if (status === null) return "quiza";
  if (exito) return "si";
  if (hash || status === 408) return "quiza";
  if (status >= 500) return codigo && ANTES_DE_ENVIAR.has(codigo) ? "no" : "quiza";
  return status >= 400 ? "no" : "quiza";
}

/** Un pago del que se perdió la respuesta. Los saldos van en stroops. */
export type PagoPendiente = { to: string; amount: string; montoStroops: bigint; antes: bigint; desde: number };

/**
 * El patrocinador arma transacciones que vencen en 60 s. Pasado el doble, si el saldo no bajó, la transacción ya no
 * puede entrar y es seguro volver a pagar.
 */
export const VENTANA_MS = 120_000;

export type Revision = "pagado" | "no_salio" | "espera" | "otro_movimiento";

/** Decide con el saldo leído de la red. Nunca dice «no_salio» mientras la transacción todavía pueda entrar. */
export function revisarPago(p: PagoPendiente, ahoraStroops: bigint, ahoraMs: number): Revision {
  if (p.antes - ahoraStroops === p.montoStroops) return "pagado";
  if (ahoraMs - p.desde < VENTANA_MS) return "espera";
  return ahoraStroops === p.antes ? "no_salio" : "otro_movimiento";
}

/** Segundos que faltan para que venza la ventana (mínimo 1). */
export const segundosQueFaltan = (p: PagoPendiente, ahoraMs: number): number => Math.max(1, Math.ceil((VENTANA_MS - (ahoraMs - p.desde)) / 1000));

/** «1.5» → 15000000n. El monto ya pasó por leerMonto y tiene hasta 7 decimales. */
export function aStroops(monto: string): bigint {
  const [e, d = ""] = monto.split(".");
  return BigInt(e || "0") * BigInt(10_000_000) + BigInt((d + "0000000").slice(0, 7));
}
