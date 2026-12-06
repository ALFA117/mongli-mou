import { handle, methodNotAllowed } from "@/lib/server/http";
import { getMovement } from "@/lib/server/movement-route";

/**
 * GET /api/v1/payments/{id} — reconstruye el pago consultando Horizon de testnet (no hay base de datos).
 * Solo responde a la app que lo creó (Authorization: Bearer sk_test_…).
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => getMovement("payment", req, (await ctx.params).id))(request);
}

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
