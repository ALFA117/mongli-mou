import { handle, methodNotAllowed } from "@/lib/server/http";
import { postMovement } from "@/lib/server/movement-route";

/**
 * Plazo máximo de la función (Vercel con Fluid compute: 300 s es el valor por omisión y el máximo del plan Hobby). El
 * peor caso (envío 30 s + sondeo de una respuesta ambigua hasta maxTime + 90 s + recarga con Friendbot) ronda
 * 150-200 s: así queda explícito y el cliente recibe 503 payment_pending y no un 504 sin formato.
 */
export const maxDuration = 300;

/**
 * POST /api/v1/payments — pago REAL en la testnet de Stellar desde la cuenta de Mongli.mou.
 * Encabezados: Authorization: Bearer sk_test_… e Idempotency-Key (obligatorios).
 * Cuerpo: { destination: "G…", asset: "XLM" | "USDC", amount: "2.50" (tope de la beta: 10 XLM o 10 USDC), webhookUrl? }
 * 201 con el pago (id pay_<hash>); un reintento con la misma Idempotency-Key responde 200 + Idempotent-Replayed: true.
 */
export const POST = handle((request) => postMovement("payment", request));

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
