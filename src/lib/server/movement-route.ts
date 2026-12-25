/**
 * Lógica HTTP compartida por POST/GET /api/v1/payments y /api/v1/claims (pagos y saldos reclamables en testnet).
 * Las rutas solo la llaman dentro de handle(); la red y la idempotencia viven en payments.ts.
 *
 * Solo para el servidor.
 */

import { after, connection } from "next/server";
import { authenticateSecretKey, getServerSecret, isProduction, type KeyInfo } from "./apikeys";
import { ApiError, clientIp, isCrossSiteBrowserRequest, peekRateLimit, readJsonObject, releaseRateLimit, takeRateLimit, takeStatusLookup } from "./http";
import { idempotencyFor, memoBelongsTo, parseIdempotencyMemo, readIdempotencyKey } from "./idempotency";
import {
  ATTEMPTS_PER_HOUR_PER_APP,
  ATTEMPTS_PER_HOUR_PER_IP,
  CLAIM_ID_RE,
  claimView,
  getClaimState,
  MOVEMENTS_PER_HOUR_GLOBAL,
  MOVEMENTS_PER_HOUR_PER_APP,
  MOVEMENTS_PER_HOUR_PER_IP,
  PAYMENT_ID_RE,
  parseMovementBody,
  paymentView,
  readMovement,
  sendMovement,
  type MovementKind,
  type MovementLimits,
} from "./payments";
import { getHotAccount, requireGlobalRoom } from "./settlement";
import { checkWebhookUrl, resolvePublic, SsrfError, type SafeTarget } from "./ssrf";
import { deliverWebhook, deriveWebhookSecret, eventMessageId } from "./webhooks";

const HOUR = 60 * 60 * 1000;

function requireSecretKey(request: Request): KeyInfo {
  const auth = authenticateSecretKey(request);
  if (!auth.ok) {
    throw new ApiError(auth.status, auth.code, auth.message, auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
  }
  return auth;
}

type Check = [key: string, limit: number, text: string];

/**
 * Revisa TODAS las cubetas antes de gastar alguna: un 429 por IP o global no gasta el cupo de la app. Con `spend`,
 * devuelve lo gastado (para devolverlo con releaseRateLimit si el envío no sale).
 */
function limited(code: string, checks: Check[], spend: boolean): { key: string; resetAt: number }[] {
  const now = Date.now();
  for (const [key, limit, text] of checks) {
    const rl = peekRateLimit(key, limit, now);
    if (!rl.allowed) {
      const retry = Math.max(1, Math.ceil((rl.resetAt - now) / 1000));
      throw new ApiError(429, code, `${text} Intenta en ${Math.ceil(retry / 60)} min.`, { "Retry-After": String(retry) });
    }
  }
  if (!spend) return [];
  return checks.map(([key]) => ({ key, resetAt: takeRateLimit(key, Number.MAX_SAFE_INTEGER, HOUR, now).resetAt }));
}

/**
 * Límites por hora:
 * - envíos por app y por IP (en memoria de cada instancia; en desarrollo local ×5, porque todo sale de la misma IP):
 *   se revisan sin gastar antes de validar y se gastan al firmar.
 * - envíos en total (`globalPerHour`, sin ×5): contados en Horizon dentro de la cola, justo antes de firmar, así que
 *   valen para todas las instancias; si Horizon no responde, 503 global_limit_unavailable sin enviar.
 * - intentos: por app y por IP (en memoria), para todo lo que llega a Horizon sin ser replay (también los 400 de destino).
 * - búsqueda de replay en Horizon: una consulta de estado de la IP (takeStatusLookup), salvo acierto de la caché.
 * - si el envío termina sin que nada pudiera entrar a la red (rechazo definitivo, treasury_low…), los envíos por app e
 *   IP gastados se devuelven (giveBack).
 */
export function movementLimits(app: string, ip: string, dev = !isProduction(), globalPerHour = MOVEMENTS_PER_HOUR_GLOBAL): MovementLimits {
  const factor = dev ? 5 : 1;
  const perApp = MOVEMENTS_PER_HOUR_PER_APP * factor;
  const perIp = MOVEMENTS_PER_HOUR_PER_IP * factor;
  const sends: Check[] = [
    [`movements:app:${app}`, perApp, `Ya hiciste ${perApp} pagos o saldos reclamables de prueba en la última hora con esta app.`],
    [`movements:ip:${ip}`, perIp, `Ya hiciste ${perIp} pagos o saldos reclamables de prueba en la última hora desde esta conexión.`],
  ];
  const attemptsApp = ATTEMPTS_PER_HOUR_PER_APP * factor;
  const attemptsIp = ATTEMPTS_PER_HOUR_PER_IP * factor;
  const attempts: Check[] = [
    [`movement-attempts:app:${app}`, attemptsApp, `Ya hiciste ${attemptsApp} intentos de pago de prueba en la última hora con esta app (cuentan también los rechazados por destino o trustline).`],
    [`movement-attempts:ip:${ip}`, attemptsIp, `Ya hiciste ${attemptsIp} intentos de pago de prueba en la última hora desde esta conexión.`],
  ];
  let taken: { key: string; resetAt: number }[] = [];
  return {
    check: () => void limited("payment_limited", sends, false),
    attempt: () => void limited("attempts_limited", attempts, true),
    take: () => {
      taken = limited("payment_limited", sends, true);
    },
    global: (deps, hot) => requireGlobalRoom("movement", globalPerHour, deps, hot),
    lookup: () => takeStatusLookup(ip, Date.now(), dev),
    giveBack: () => {
      for (const t of taken) releaseRateLimit(t.key, t.resetAt);
      taken = [];
    },
  };
}

/** Revisa «webhookUrl» contra SSRF (https:443, sin IPs privadas ni hosts internos). Lanza 400 con el código de ssrf.ts. */
export async function checkWebhookTarget(raw: string): Promise<SafeTarget> {
  try {
    const target = checkWebhookUrl(raw);
    if (!target.allowLoopback || target.host === "localhost") await resolvePublic(target.host, target.allowLoopback);
    return target;
  } catch (err) {
    if (err instanceof SsrfError) throw new ApiError(400, err.code, `«webhookUrl»: ${err.message}`);
    throw err;
  }
}

/**
 * Programa un webhook real (después de responder, best effort: hasta 3 intentos en ~15 s; sin base de datos no hay
 * reintentos posteriores). Firmado con Standard Webhooks y el whsec_ del app. Devuelve lo que va en la respuesta.
 */
export function scheduleWebhook(input: {
  target: SafeTarget;
  serverSecret: string;
  app: string;
  type: "payment.completed" | "claim.created" | "ramp.order.completed";
  /** Hash de la transacción en Stellar: identifica al evento. */
  hash: string;
  data: Record<string, unknown>;
}): { id: string; type: string; url: string; scheduled: true } {
  const { target, type } = input;
  const id = eventMessageId(input.serverSecret, input.app, type, input.hash);
  const body = JSON.stringify({ type, timestamp: new Date().toISOString(), data: { ...input.data, app: input.app, livemode: false } });
  const secret = deriveWebhookSecret(input.serverSecret, input.app);
  after(async () => {
    const r = await deliverWebhook({ target, secret, id, body }).catch(() => null);
    if (!r?.delivered) console.warn(`[webhooks] ${type} ${id} no se entregó`);
  });
  return { id, type, url: target.url.toString(), scheduled: true };
}

/** POST /payments o POST /claims. */
export async function postMovement(kind: MovementKind, request: Request): Promise<Response> {
  await connection();
  const auth = requireSecretKey(request);
  if (isCrossSiteBrowserRequest(request)) {
    throw new ApiError(403, "cross_site_forbidden", "Mueve dinero de prueba desde tu servidor con tu sk_test, no desde otra página web.");
  }
  const idemKey = readIdempotencyKey(request);
  const input = parseMovementBody(kind, await readJsonObject(request));
  // La URL del webhook se revisa ANTES de mover dinero: un error aquí no debe dejar un pago hecho a medias.
  const target = input.webhookUrl ? await checkWebhookTarget(input.webhookUrl) : null;

  const server = getServerSecret()!; // authenticateSecretKey ya respondió 503 si falta
  const idem = idempotencyFor(server.value, kind, auth.app, idemKey);
  const { movement, replayed, announce } = await sendMovement(input, idem, movementLimits(auth.app, clientIp(request)));
  const hot = await getHotAccount();

  const view: Record<string, unknown> =
    kind === "payment"
      ? paymentView(movement, hot)
      : claimView(movement, hot, replayed ? await getClaimState(movement, hot) : { status: "pending", claimedAt: null, claimHash: null });

  // Un replay no reenvía el evento, salvo que el primer intento en esta instancia terminara en 503 payment_pending
  // (la transacción entró después y nadie avisó). Entre instancias distintas no hay forma de saberlo sin base.
  if ((!replayed || announce) && target) {
    const type = kind === "payment" ? "payment.completed" : "claim.created";
    const data = { ...view };
    delete data.ok;
    view.webhook = {
      ...scheduleWebhook({ target, serverSecret: server.value, app: auth.app, type, hash: movement.hash, data: { ...data, simulated: false } }),
      note: "Se envía después de responder, firmado con tu whsec_ (Standard Webhooks), con hasta 3 intentos en ~15 s. No se reenvía en reintentos idempotentes (salvo que el primer intento respondiera 503 payment_pending en esta misma instancia).",
    };
  }

  return Response.json(view, {
    status: replayed ? 200 : 201,
    headers: replayed ? { "Idempotent-Replayed": "true" } : {},
  });
}

/** GET /payments/{id} o GET /claims/{id}: reconstruye el movimiento consultando Horizon de testnet. */
export async function getMovement(kind: MovementKind, request: Request, id: string): Promise<unknown> {
  await connection();
  const auth = requireSecretKey(request);
  const notFound = () =>
    kind === "payment"
      ? new ApiError(404, "payment_not_found", "No encontramos un pago con ese id para esta app (tiene la forma pay_ + 64 caracteres hexadecimales).")
      : new ApiError(404, "claim_not_found", "No encontramos un saldo reclamable con ese id para esta app (tiene la forma clm_ + 64 caracteres hexadecimales).");
  if (!(kind === "payment" ? PAYMENT_ID_RE : CLAIM_ID_RE).test(id)) throw notFound();

  const hot = await getHotAccount();
  takeStatusLookup(clientIp(request)); // antes de consultar Horizon
  const m = await readMovement(id.slice(4), hot);
  const parsed = m ? parseIdempotencyMemo(m.memo) : null;
  if (!m || m.kind !== kind || !parsed || !memoBelongsTo(getServerSecret()!.value, parsed, auth.app)) throw notFound();
  return kind === "payment" ? paymentView(m, hot) : claimView(m, hot, await getClaimState(m, hot));
}
