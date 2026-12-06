import { handle, methodNotAllowed } from "@/lib/server/http";
import { postMovement } from "@/lib/server/movement-route";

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
