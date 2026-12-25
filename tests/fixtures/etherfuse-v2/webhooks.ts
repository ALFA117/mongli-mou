/** Fixtures: suscripción y evento orderUpdated. Todo inventado; ver comun.ts. */

import type { CrearSuscripcion, EventoOrdenActualizada, SuscripcionCreada } from "../../../src/lib/etherfuse/tipos";
import { ID, uuid, type Entrega, type Intercambio } from "./comun";
import { ordenCompletada, ordenEsperando, ordenFondeada, ordenReclamable } from "./ordenes";

/**
 * Secreto falso: 32 bytes fijos y públicos (0xfb 0xef 0xff…), no una llave de nadie. En base64 URL-safe trae «-» y
 * «_». En Node, Buffer.from(s, "base64") y Buffer.from(s, "base64url") aceptan los dos alfabetos y dan la misma llave.
 * El error que sí cambia la firma, y que debe probar D1-09, es usarlo como texto: createHmac("sha256", secreto).
 */
export const SECRETO_FALSO = `${Buffer.from(Array.from({ length: 32 }, (_, i) => [0xfb, 0xef, 0xff][i % 3])).toString("base64url")}=`;

export const suscripcionCreada: Intercambio<CrearSuscripcion, SuscripcionCreada> = {
  operationId: "v2CreateWebhookSubscription",
  operacion: "POST /webhook_subscription",
  caso: "Suscripción a orderUpdated: única vez que se ve el secreto",
  peticion: { url: "https://ejemplo.invalid/webhooks/etherfuse", eventType: "orderUpdated" },
  respuesta: {
    estado: 201,
    tipo: "application/json",
    cuerpo: {
      id: ID.suscripcion,
      eventType: "orderUpdated",
      url: "https://ejemplo.invalid/webhooks/etherfuse",
      createdAt: "2030-01-07T17:30:00Z",
      updatedAt: "2030-01-07T17:30:00Z",
      secret: SECRETO_FALSO,
    },
  },
};

const evento = (n: number, caso: string, orden: typeof ordenFondeada): Entrega<EventoOrdenActualizada> => ({
  webhook: "orderUpdated",
  caso,
  cuerpo: {
    event: "orderUpdated",
    eventId: uuid(n),
    occurredAt: orden.respuesta.cuerpo.updatedAt,
    order: orden.respuesta.cuerpo,
  },
});

export const eventoConInstrucciones = evento(101, "Llegó la CLABE de depósito; la orden sigue en created", ordenEsperando);
export const eventoFondeada = evento(102, "Pasó a funded", ordenFondeada);
export const eventoCompletada = evento(103, "Pasó a completed", ordenCompletada);
export const eventoReclamable = evento(104, "Pasó a claimable", ordenReclamable);

/** Reintento: mismo `eventId` y mismo cuerpo. Se responde 200 sin procesarlo otra vez. */
export const eventoRepetido: Entrega<EventoOrdenActualizada> = {
  ...structuredClone(eventoCompletada),
  caso: "Reintento de completed con el mismo eventId",
};
