import { connection } from "next/server";
import { getEtherfuseEvidence } from "@/lib/server/etherfuse-evidence";
import { getAllEvidence } from "@/lib/server/evidence";
import { handle, methodNotAllowed } from "@/lib/server/http";

/**
 * GET /api/v1/evidence — rampa, pagos y saldos reclamables reales en la testnet de Stellar, leídos de la historia
 * de la cuenta caliente en Horizon. ?limit=1..200 (por omisión 50). Caché de 15 s.
 * etherfuse: órdenes que entregó el sandbox de Etherfuse, aparte porque no salen de nuestra cuenta (null si no está
 * configurado o no respondió). Cuenta solo las del sprint: su rango de fechas y montos va en etherfuse.window.
 * truncated: true = la historia es más larga de lo que revisamos y los conteos son un mínimo.
 */
export const GET = handle(
  async (request) => {
    await connection();
    const raw = new URL(request.url).searchParams.get("limit");
    const n = raw !== null && /^\d{1,3}$/.test(raw.trim()) ? Number(raw.trim()) : 50;
    const [e, etherfuse] = await Promise.all([getAllEvidence(Math.max(1, Math.min(200, n))), getEtherfuseEvidence().catch(() => null)]);
    return { ok: true, ...e, etherfuse };
  },
  { cacheSeconds: 15 },
);

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
