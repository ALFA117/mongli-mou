import { connection } from "next/server";
import { handle, methodNotAllowed } from "@/lib/server/http";
import { getEvidence } from "@/lib/server/settlement";

/**
 * GET /api/v1/ramp/evidence — liquidaciones reales de la rampa de prueba en la testnet de Stellar,
 * leídas de Horizon (cuenta caliente, memos «mongli:onr_test_…»). Caché de 15 s.
 */
export const GET = handle(
  async () => {
    await connection();
    const e = await getEvidence(25);
    return { ok: true, ...e };
  },
  { cacheSeconds: 15 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
