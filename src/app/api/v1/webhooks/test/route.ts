import { connection } from "next/server";
import { ApiError, handle, methodNotAllowed, readStringField, takeRateLimit } from "@/lib/server/http";
import { authenticateSecretKey, getServerSecret, WEBHOOK_TESTS_PER_MINUTE } from "@/lib/server/apikeys";
import { checkWebhookUrl, resolvePublic, SsrfError } from "@/lib/server/ssrf";
import {
  buildSampleEvent,
  deliverWebhook,
  deriveWebhookSecret,
  EVENT_TYPES,
  isEventType,
  newMessageId,
} from "@/lib/server/webhooks";

/**
 * POST /api/v1/webhooks/test  { url, type? } con Authorization: Bearer sk_test_…
 * Manda un evento de EJEMPLO (simulado) firmado con Standard Webhooks a tu URL: hasta 3 intentos
 * con espera creciente, todo en ~15 s. Devuelve el registro de intentos.
 */
export const POST = handle(async (request) => {
  await connection();
  const auth = authenticateSecretKey(request);
  if (!auth.ok) {
    throw new ApiError(auth.status, auth.code, auth.message, auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
  }

  const { value: rawUrl, body } = await readStringField(request, "url", "URL https de tu receptor");
  const type = body.type ?? "ramp.order.created";
  if (!isEventType(type)) {
    throw new ApiError(400, "invalid_type", `El campo «type» debe ser uno de: ${EVENT_TYPES.join(", ")}.`);
  }

  // Revisión de la URL y del DNS antes de gastar un envío del límite.
  let target;
  try {
    target = checkWebhookUrl(rawUrl);
    if (!target.allowLoopback || target.host === "localhost") {
      await resolvePublic(target.host, target.allowLoopback);
    }
  } catch (err) {
    if (err instanceof SsrfError) throw new ApiError(400, err.code, err.message);
    throw err;
  }

  const rl = takeRateLimit(`webhooks:${auth.app}`, WEBHOOK_TESTS_PER_MINUTE);
  if (!rl.allowed) {
    const retry = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    throw new ApiError(
      429,
      "webhook_test_limited",
      `Puedes mandar ${WEBHOOK_TESTS_PER_MINUTE} webhooks de prueba por minuto con esta llave. Intenta de nuevo en ${retry} s.`,
      { "Retry-After": String(retry) },
    );
  }

  const secret = deriveWebhookSecret(getServerSecret()!.value, auth.app);
  const event = buildSampleEvent(type, auth.app);
  const id = newMessageId();
  const payload = JSON.stringify(event);
  const result = await deliverWebhook({ target, secret, id, body: payload });

  return {
    ok: true,
    mode: "test",
    simulated: true,
    delivered: result.delivered,
    url: target.url.toString(),
    event: { id, type },
    payload,
    headers: result.lastHeaders,
    attempts: result.attempts,
  };
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
