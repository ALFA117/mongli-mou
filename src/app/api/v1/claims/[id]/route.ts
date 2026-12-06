import { handle, methodNotAllowed } from "@/lib/server/http";
import { getMovement } from "@/lib/server/movement-route";

/**
 * GET /api/v1/claims/{id} — estado del saldo reclamable consultando Horizon de testnet:
 * pending · expired · claimed · reclaimed. Solo responde a la app que lo creó.
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async (req) => getMovement("claim", req, (await ctx.params).id))(request);
}

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
