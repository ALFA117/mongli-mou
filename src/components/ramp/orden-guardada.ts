/* Orden de depósito que sobrevive a una recarga. En sessionStorage solo van el id, el token y el vencimiento: los datos
   de la orden se vuelven a pedir a la API, y la llave secreta de una cuenta creada aquí nunca se guarda.
   Archivo aparte (sin React) para poder probarlo: tests/usuario.test.ts. */

export type OrdenGuardada = { id: string; token: string; deadline: number };

const CLAVE = "mongli-rampa-orden";
/* Después del plazo el pago todavía puede estar confirmándose: durante estos minutos se consulta en vez de olvidarla. */
export const GRACIA_MS = 3 * 60_000;

/** La orden guardada, si está completa y no venció hace rato; si no, null. */
export function ordenVigente(texto: string | null, ahora: number): OrdenGuardada | null {
  if (!texto) return null;
  try {
    const d = JSON.parse(texto);
    if (typeof d?.id !== "string" || !/^onr_test_[a-z2-9]{12}$/.test(d.id) || typeof d.token !== "string" || !d.token) return null;
    if (!Number.isFinite(d.deadline) || ahora > d.deadline + GRACIA_MS) return null;
    return { id: d.id, token: d.token, deadline: d.deadline };
  } catch {
    return null;
  }
}

/**
 * Qué hacer con la orden guardada según GET /ramp/orders/{id}:
 * pagar (sigue esperando el SPEI) · confirmar (el pago pudo salir) · recibo (ya se pagó) · olvidar (venció, no existe o el
 * token no vale) · despues (falla pasajera: se conserva para la próxima carga).
 */
export type Retomar = "pagar" | "confirmar" | "recibo" | "olvidar" | "despues";
export function comoRetomar(
  http: number,
  vista: { status?: string; depositAccepted?: boolean; settlement?: { hash?: string } | null } | null,
): Retomar {
  if (http === 429 || http >= 500) return "despues";
  if (http !== 200) return "olvidar";
  switch (vista?.status) {
    case "completed":
      return vista.settlement?.hash ? "recibo" : "confirmar";
    case "sending":
      return "confirmar";
    case "awaiting_deposit":
      return vista.depositAccepted === false ? "confirmar" : "pagar";
    default:
      return "olvidar";
  }
}

/* El almacenamiento puede fallar (modo privado, bloqueado, lleno): entonces solo no se retoma la orden. */
export function leerOrden(): OrdenGuardada | null {
  try {
    const o = ordenVigente(sessionStorage.getItem(CLAVE), Date.now());
    if (!o) sessionStorage.removeItem(CLAVE);
    return o;
  } catch {
    return null;
  }
}
export function guardarOrden({ id, token, deadline }: OrdenGuardada): void {
  try {
    sessionStorage.setItem(CLAVE, JSON.stringify({ id, token, deadline }));
  } catch {}
}
export function borrarOrden(): void {
  try {
    sessionStorage.removeItem(CLAVE);
  } catch {}
}
