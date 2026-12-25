import { handle, methodNotAllowed } from "@/lib/server/http";
import { postMovement } from "@/lib/server/movement-route";

/**
 * Plazo máximo de la función (Vercel con Fluid compute: 300 s es el valor por omisión y el máximo del plan Hobby). El
 * peor caso (envío 30 s + sondeo de una respuesta ambigua hasta maxTime + 90 s + recarga con Friendbot) ronda
 * 150-200 s: así queda explícito y el cliente recibe 503 payment_pending y no un 504 sin formato.
 */
export const maxDuration = 300;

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
