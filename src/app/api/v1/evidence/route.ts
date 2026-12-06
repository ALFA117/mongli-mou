import { connection } from "next/server";
import { getAllEvidence } from "@/lib/server/evidence";
import { handle, methodNotAllowed } from "@/lib/server/http";

/**
 * GET /api/v1/evidence — rampa, pagos y saldos reclamables reales en la testnet de Stellar, leídos de la historia
 * de la cuenta caliente en Horizon. ?limit=1..200 (por omisión 50). Caché de 15 s.
 * truncated: true = la historia es más larga de lo que revisamos y los conteos son un mínimo.
 */
export const GET = handle(
  async (request) => {
    await connection();
    const raw = new URL(request.url).searchParams.get("limit");
    const n = raw !== null && /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : 50;
    const e = await getAllEvidence(Math.max(1, Math.min(200, n)));
    return { ok: true, ...e };
  },
  { cacheSeconds: 15 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
