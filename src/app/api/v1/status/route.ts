import { connection } from "next/server";
import { handle, methodNotAllowed } from "@/lib/server/http";
import { getStatus } from "@/lib/server/status";

/** GET /api/v1/status — salud de Horizon, RPC, Friendbot, tipo de cambio y saldos de testnet (caché 20 s). */
export const GET = handle(
  async () => {
    await connection();
    return getStatus();
  },
  { cacheSeconds: 20 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
