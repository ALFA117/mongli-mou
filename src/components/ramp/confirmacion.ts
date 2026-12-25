/* Códigos de error de la API que el widget de rampa trata como «esperar y confirmar» en vez de mostrar un error.
   Archivo aparte (sin React) para poder probarlo: tests/ramp-confirmacion.test.ts. */

/** El servidor pide esperar: el pago pudo salir o la red todavía no deja confirmarlo. */
export const CONFIRM_CODES = new Set(["settlement_pending", "horizon_lagging"]);

/** Al consultar el estado, estos códigos son pasajeros: se reintenta con la siguiente espera. */
export const TRANSIENT_CODES = new Set([...CONFIRM_CODES, "settlement_lookup_incomplete", "horizon_unavailable", "rate_limited", "lookups_limited"]);

/**
 * ¿La respuesta de error del POST simulate-deposit se maneja esperando y confirmando con GET /ramp/orders/{id}?
 * Además de CONFIRM_CODES, 429 lookups_limited: el servidor no hizo nada (se rechaza antes de la primera consulta a
 * Horizon), pero la IP puede quedarse sin cupo de consultas de estado solo con el sondeo de cada 2 s del propio widget
 * o detrás de una red compartida. Confirmar respeta su Retry-After y, si el depósito sigue aceptándose, vuelve a
 * simular (idempotente: nunca paga dos veces). Antes se mostraba como error.
 */
export function esperarTrasSimular(code: string): boolean {
  return CONFIRM_CODES.has(code) || code === "lookups_limited";
}
