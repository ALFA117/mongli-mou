import { connection } from "next/server";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { authenticateSecretKey, getServerSecret } from "@/lib/server/apikeys";
import { deriveWebhookSecret, EVENT_TYPES, WEBHOOK_TOLERANCE_SECONDS } from "@/lib/server/webhooks";

/** GET /api/v1/webhooks/secret — secreto whsec_ para verificar las firmas (Standard Webhooks). */
export const GET = handle(async (request) => {
  await connection();
  const auth = authenticateSecretKey(request);
  if (!auth.ok) {
    throw new ApiError(auth.status, auth.code, auth.message, auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
  }
  const server = getServerSecret()!; // authenticateSecretKey ya respondió 503 si falta
  return {
    ok: true,
    app: auth.app,
    mode: "test",
    secret: deriveWebhookSecret(server.value, auth.app),
    scheme: "Standard Webhooks v1 (HMAC-SHA256)",
    headers: ["webhook-id", "webhook-timestamp", "webhook-signature"],
    toleranceSeconds: WEBHOOK_TOLERANCE_SECONDS,
    eventTypes: EVENT_TYPES,
    note: "El secreto se deriva de tu app: es el mismo mientras uses llaves de esta app. Todavía no se puede rotar.",
  };
});

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
