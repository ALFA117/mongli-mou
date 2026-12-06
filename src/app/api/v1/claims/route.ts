import { handle, methodNotAllowed } from "@/lib/server/http";
import { postMovement } from "@/lib/server/movement-route";

/**
 * POST /api/v1/claims — saldo reclamable REAL en la testnet de Stellar («te mandé dinero, reclámalo»).
 * Encabezados: Authorization: Bearer sk_test_… e Idempotency-Key (obligatorios).
 * Cuerpo: { destination: "G…", asset: "XLM" | "USDC", amount: "5.00", expiresInDays?: 1–30, webhookUrl? }
 * El destino lo reclama antes de N días; después solo la cuenta de Mongli.mou lo puede recuperar.
 */
export const POST = handle((request) => postMovement("claim", request));

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
