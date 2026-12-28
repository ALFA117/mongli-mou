import { connection } from "next/server";
import { database } from "@/lib/server/db";
import { deriveEtherfuseStatus, etherfuseClient, failureReason } from "@/lib/server/etherfuse";
import { readOrderEvent, signatureIsValid, webhookSecrets } from "@/lib/server/etherfuse-webhook";
import { ApiError, handle, methodNotAllowed, readJsonObject } from "@/lib/server/http";
import { confirmEvent, receiveEvent } from "@/lib/server/order-store";

/** El aviso trae la orden completa, que no cabe en el límite de las demás rutas. */
const MAX_EVENT_BYTES = 64 * 1024;
/** Todos los avisos salen de las mismas IP de Etherfuse: con el límite normal, muchas órdenes juntas los bloquearían. */
const EVENTS_PER_MINUTE = 600;
/** Estados de los que una orden de Etherfuse ya no regresa a uno en curso. */
const FINAL = ["completed", "failed", "canceled", "refunded"];

/**
 * POST /api/v1/webhooks/etherfuse — lo llama Etherfuse (suscripción «orderUpdated») cuando cambia una orden.
 *
 *   1. Verifica la firma: 401 si falta o no coincide, sin tocar nada.
 *   2. Guarda el aviso. Si su eventId ya se había confirmado, responde 200 sin repetir nada.
 *   3. Consulta la orden en Etherfuse y guarda ESE estado, no el que dice el aviso.
 *
 * Etherfuse intenta hasta 3 veces, cada 5 s, y no reintenta un 400, 401, 403, 404, 405, 410 ni 422: por eso lo pasajero
 * (la base o Etherfuse no contestan) responde 5xx. Si se pierden los tres, la orden se pone al día en la siguiente consulta.
 */
export const POST = handle(
  async (request) => {
    await connection();
    const secrets = webhookSecrets(process.env);
    const signature = request.headers.get("x-signature");
    if (!signature) throw invalidSignature();
    const body = await readJsonObject(request, MAX_EVENT_BYTES);
    if (!signatureIsValid(body, signature, secrets)) throw invalidSignature();

    const event = readOrderEvent(body);
    if (!event) return { received: true, ignored: "event_type" };
    const db = database();
    if (!db) throw new ApiError(503, "not_configured", "Este servidor no tiene base de datos: no hay dónde anotar el aviso (falta DATABASE_URL).");
    const saved = await receiveEvent(db, event);
    // La organización de Etherfuse también tiene órdenes hechas en su panel o en otra copia de este servidor.
    if (!saved) return { received: true, ignored: "unknown_order" };
    if (saved.confirmed) return { received: true, duplicate: true };

    const remote = await etherfuseClient().findOrder(event.orderId);
    // La consulta puede ir atrás del aviso. Darlo por confirmado así perdería el final o el hash: que lo repita.
    if (!remote || (FINAL.includes(event.status) && !FINAL.includes(remote.status)) || (event.hasHash && !remote.deliveryHash)) {
      throw new ApiError(503, "event_not_confirmed", "Etherfuse todavía no muestra lo que dice el aviso al consultarle la orden. Vuelve a mandarlo.", {
        "Retry-After": "5",
      });
    }
    const status = deriveEtherfuseStatus(saved.order, remote, Date.now());
    await confirmEvent(db, event.eventId, {
      id: saved.order.id,
      status,
      providerStatus: remote.status,
      failureCode: failureReason(remote),
      settlement: { hash: remote.deliveryHash ?? undefined, amount: remote.destinationAmount, asset: "USDC" },
    });
    return { received: true, status };
  },
  { perMinute: EVENTS_PER_MINUTE },
);

const invalidSignature = () => new ApiError(401, "invalid_signature", "La firma del aviso (X-Signature) falta o no coincide.");

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
