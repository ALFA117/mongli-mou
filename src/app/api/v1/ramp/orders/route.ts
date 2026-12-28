import { connection } from "next/server";
import { authenticateSecretKey, readBearer } from "@/lib/server/apikeys";
import { database } from "@/lib/server/db";
import { ApiError, clientIp, handle, isCrossSiteBrowserRequest, methodNotAllowed, peekRateLimit, readStringField, takeRateLimit } from "@/lib/server/http";
import { readIdempotencyKey } from "@/lib/server/idempotency";
import { checkWebhookTarget } from "@/lib/server/movement-route";
import { createOnce, NO_DRAFT, recordStatus, type Draft, type SavedOrder } from "@/lib/server/order-store";
import {
  createOrder,
  orderProvider,
  ORDERS_PER_HOUR_PER_IP,
  parseCreateOrderBody,
  WEBHOOK_URL_MAX_LENGTH,
  type CreateOrderInput,
} from "@/lib/server/orders";
import { buildQuote, parseQuoteParams } from "@/lib/server/quote";
import { getHotAccount, loadAccount, defaultSettlementDeps } from "@/lib/server/settlement";
import { createEtherfuseOrder, replayEtherfuseOrder, resumeEtherfuseOrder } from "../_etherfuse";
import { createdExtra, orderView, readSelfTestOrder, requireClientApp, requireServerSecret, requireTokenFits, withPaymentData, type Webhook } from "../_shared";

/**
 * POST /api/v1/ramp/orders — crea una orden de depósito de PRUEBA (MXN → USDC/XLM) a partir de una cotización real.
 * Encabezado Idempotency-Key (obligatorio): un valor único por orden. Repetir la petición con la misma llave devuelve la
 * misma orden (200 + Idempotent-Replayed: true) con su estado de ahora, sin crear otra ni gastar cupo; con otro cuerpo, 422.
 * Cuerpo: { amountMxn: 500, asset: "USDC" | "XLM", destination: "G…" (cuenta que exista en testnet), webhookUrl?: "https://…" }
 * Devuelve 201 con un token firmado y datos de pago SPEI SIMULADOS. La orden queda guardada (order-store.ts) si este
 * servidor tiene DATABASE_URL; sin ella la crea igual, pero no puede reconocer una llave repetida.
 * Authorization: Bearer sk_test_… es obligatorio en las órdenes de Etherfuse, salvo desde nuestra página: la orden queda a
 * nombre de esa app, que tiene sus propias Idempotency-Key y hasta 3 órdenes esperando su depósito (20 entre todas; 429
 * pending_orders_limit). En las que paga nuestra cuenta es opcional.
 * webhookUrl es opcional y siempre la pide (los avisos se firman con el whsec_ de ese app): ahí llegan los eventos
 * ramp.order.* cuando la orden cambia, con reintentos si este servidor tiene base (order-events.ts).
 * Con POST /api/v1/ramp/orders/{id}/simulate-deposit la liquidación sale de verdad en la testnet de Stellar.
 *
 * provider (opcional): "etherfuse_sandbox" = cotiza, procesa y entrega el sandbox de Etherfuse (../_etherfuse.ts): solo
 * USDC, hasta 500 MXN y a wallets registradas con POST /api/v1/ramp/wallets. "self_test" = paga nuestra cuenta de testnet.
 * Sin provider decide orderProvider(): USDC va a Etherfuse (503 not_configured si este servidor no tiene su llave) y XLM a
 * nuestra cuenta.
 */
export const POST = handle(async (request) => {
  await connection();
  const secret = requireServerSecret();
  if (isCrossSiteBrowserRequest(request)) {
    throw new ApiError(403, "cross_site_forbidden", "Crea órdenes desde Mongli.mou o con curl desde tu servidor, no desde otra página web.");
  }
  const key = readIdempotencyKey(request);
  const { body } = await readStringField(request, "destination", "cuenta G… de la testnet de Stellar");
  const input = parseCreateOrderBody(body);
  if ("ok" in input) throw new ApiError(input.status, input.code, input.message);
  const db = database();
  const viaEtherfuse = orderProvider(input) === "etherfuse_sandbox";
  // El webhook lo firma el whsec_ de un app.
  const app = readApp(request, input.webhookUrl !== undefined);
  const clientApp = viaEtherfuse ? requireClientApp(request, secret) : app;

  const create = async (draft: Draft) => {
    takeCreationSlot(request);
    const hook = input.webhookUrl && app ? { webhookUrl: await checkedWebhookUrl(input.webhookUrl), app } : null;
    return viaEtherfuse ? createEtherfuseOrder(secret, input, hook, draft) : createSelfTestOrder(secret, input, hook, draft);
  };
  if (!db) return Response.json(await create(NO_DRAFT), { status: 201 });

  const allowNew = peekRateLimit(slotKey(request), ORDERS_PER_HOUR_PER_IP).allowed;
  const result = await createOnce<Awaited<ReturnType<typeof create>>>(db, { key, input, app, clientApp, allowNew }, {
    fresh: create,
    resume: (saved, draft) => (saved.order.etherfuseOrderId ? resumeEtherfuseOrder(secret, saved, draft) : resumeSelfTestOrder(request, secret, saved, draft)),
    replay: async (saved) => recordStatus(await (saved.order.etherfuseOrderId ? replayEtherfuseOrder(secret, saved) : replaySelfTestOrder(request, secret, saved))),
  });
  if (!result) throw tooManyOrders(request);
  return Response.json(result.value, result.replayed ? { status: 200, headers: { "Idempotent-Replayed": "true" } } : { status: 201 });
});

/** App de la sk_test_, si la petición trae una. Una pk_test_ no la identifica; una llave inválida se rechaza. */
function readApp(request: Request, forWebhook: boolean): string | null {
  if (readBearer(request) === null && !forWebhook) return null;
  const auth = authenticateSecretKey(request);
  if (auth.ok) return auth.app;
  if (auth.code === "publishable_key_not_allowed" && !forWebhook) return null;
  throw new ApiError(
    auth.status,
    auth.code,
    forWebhook ? `${auth.message} «webhookUrl» en una orden de prueba pide tu sk_test_ para firmar el evento con tu whsec_.` : auth.message,
    auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined,
  );
}

/** La URL ya revisada contra SSRF, como viajará en el token. */
async function checkedWebhookUrl(raw: string): Promise<string> {
  const normalized = (await checkWebhookTarget(raw)).url.toString();
  // Se mide la URL normalizada: codificar lo no ASCII la alarga.
  if (normalized.length > WEBHOOK_URL_MAX_LENGTH) {
    throw new ApiError(
      400,
      "invalid_webhook_url",
      `«webhookUrl» mide ${normalized.length} caracteres ya codificada; el máximo es ${WEBHOOK_URL_MAX_LENGTH}. Usa una URL más corta.`,
    );
  }
  return normalized;
}

/* ------------------------------------------------------------------ */
/* Cupo por hora                                                       */
/* ------------------------------------------------------------------ */

const slotKey = (request: Request) => `ramp-orders:${clientIp(request)}`;

function takeCreationSlot(request: Request): void {
  if (!takeRateLimit(slotKey(request), ORDERS_PER_HOUR_PER_IP, 60 * 60 * 1000).allowed) throw tooManyOrders(request);
}

function tooManyOrders(request: Request): ApiError {
  const { resetAt } = peekRateLimit(slotKey(request), ORDERS_PER_HOUR_PER_IP);
  const retry = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return new ApiError(
    429,
    "order_creation_limited",
    `Ya creaste ${ORDERS_PER_HOUR_PER_IP} órdenes de prueba en la última hora desde esta conexión. Intenta de nuevo en ${Math.ceil(retry / 60)} min.`,
    { "Retry-After": String(retry) },
  );
}

/* ------------------------------------------------------------------ */
/* Órdenes que paga nuestra cuenta de testnet                          */
/* ------------------------------------------------------------------ */

async function createSelfTestOrder(secret: string, input: CreateOrderInput, hook: Webhook | null, draft: Draft) {
  // Mismos límites que la cotización (50–20,000 MXN).
  const q = parseQuoteParams(new URLSearchParams({ amount: String(input.amountMxn), to: input.asset }));

  const hot = await getHotAccount();
  if (input.destination === hot.publicKey) {
    throw new ApiError(400, "invalid_destination", "El destino no puede ser la cuenta de liquidación de Mongli.mou.");
  }
  const dest = await loadAccount(defaultSettlementDeps, hot.horizon, input.destination);
  if (!dest) {
    throw new ApiError(
      400,
      "destination_not_found",
      "Esa cuenta no existe en la testnet de Stellar. Fondéala con Friendbot (en /estado puedes crear una en un clic) y vuelve a intentar.",
    );
  }

  const { fx, dex, fees, amountOut, amountMxn, to } = await buildQuote(q.amountMxn, q.to);
  const quote = { fx, dex, fees, amountOut, live: true };
  const { payload } = createOrder(secret, {
    amountMxn,
    asset: to,
    amountOut,
    xlmPerUsdc: dex.xlmPerUsdc,
    usdMxn: fx.usdMxn,
    feesMxn: fees.totalMxn,
    dest: input.destination,
    ...(hook ?? {}),
  });
  requireTokenFits(secret, payload);
  await draft.save(payload, quote);
  await draft.confirm();
  return orderView(payload, "awaiting_deposit", hot, null, null, createdExtra(secret, payload, quote));
}

/** Se guardó pero no se confirmó: aquí no hay nada que crear afuera, basta con confirmarla si no ha vencido. */
async function resumeSelfTestOrder(request: Request, secret: string, saved: SavedOrder, draft: Draft) {
  if (Date.now() >= saved.order.exp * 1000) {
    await draft.discard("not_confirmed");
    return null;
  }
  await draft.confirm();
  return replaySelfTestOrder(request, secret, saved);
}

const replaySelfTestOrder = (request: Request, secret: string, saved: SavedOrder) =>
  readSelfTestOrder(withPaymentData(secret, saved.order), request, createdExtra(secret, saved.order, saved.quote));

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
