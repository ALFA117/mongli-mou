import { after, connection } from "next/server";
import { database } from "@/lib/server/db";
import { etherfuseClient } from "@/lib/server/etherfuse";
import { readOrderEvent, signatureIsValid, webhookSecrets } from "@/lib/server/etherfuse-webhook";
import { ApiError, handle, methodNotAllowed, readJsonObject } from "@/lib/server/http";
import { AFTER_RESPONSE_MS, deliverDue } from "@/lib/server/order-events";
import { EVENT_ACTOR, receiveEvent } from "@/lib/server/order-store";
import { checkOrder } from "../../ramp/_check";

/** El aviso trae la orden completa, que no cabe en el límite de las demás rutas. */
const MAX_EVENT_BYTES = 64 * 1024;
/** Todos los avisos salen de las mismas IP de Etherfuse: con el límite normal, muchas órdenes juntas los bloquearían. */
const EVENTS_PER_MINUTE = 600;

/**
 * POST /api/v1/webhooks/etherfuse — lo llama Etherfuse (suscripción «orderUpdated») cuando cambia una orden.
 *
 *   1. Verifica la firma: 401 si falta o no coincide, sin tocar nada.
 *   2. Guarda el aviso y responde 200. Si la base no contesta responde 503: Etherfuse intenta hasta 3 veces, cada 5 s.
 *   3. Ya respondido, consulta la orden en Etherfuse y guarda ESE estado, no el que dice el aviso.
 *
 * Etherfuse no repite un aviso que ya recibió 200. Si el paso 3 falla o el proceso se cae antes, el aviso queda sin
 * confirmar y lo retoma el reloj (POST /api/v1/webhooks/deliver), que también revisa las órdenes cuyo aviso nunca llegó.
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
    // Sin la llave de Etherfuse no habría cómo confirmarlo: 503, y que lo vuelva a mandar.
    etherfuseClient();
    const db = database();
    if (!db) throw new ApiError(503, "not_configured", "Este servidor no tiene base de datos: no hay dónde anotar el aviso (falta DATABASE_URL).");
    const saved = await receiveEvent(db, event);
    // La organización de Etherfuse también tiene órdenes hechas en su panel o en otra copia de este servidor.
    if (!saved) return { received: true, ignored: "unknown_order" };
    if (saved.confirmed) return { received: true, duplicate: true };

    after(async () => {
      try {
        const queued = await checkOrder(db, EVENT_ACTOR, saved);
        if (queued.length > 0) await deliverDue(db, AFTER_RESPONSE_MS);
      } catch (err) {
        // Un ApiError es que Etherfuse o la base no contestaron: lo retoma el reloj.
        if (!(err instanceof ApiError)) console.error("[aviso de Etherfuse] error inesperado", err);
      }
    });
    return { received: true };
  },
  { perMinute: EVENTS_PER_MINUTE },
);

const invalidSignature = () => new ApiError(401, "invalid_signature", "La firma del aviso (X-Signature) falta o no coincide.");

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
