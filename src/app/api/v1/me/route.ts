import { connection } from "next/server";
import { ApiError, handle, methodNotAllowed } from "@/lib/server/http";
import { authenticateSecretKey, TEST_LIMITS } from "@/lib/server/apikeys";

/** GET /api/v1/me — datos de la llave con Authorization: Bearer sk_test_… */
export const GET = handle(async (request) => {
  await connection();
  const auth = authenticateSecretKey(request);
  if (!auth.ok) {
    throw new ApiError(auth.status, auth.code, auth.message, auth.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined);
  }
  return {
    ok: true,
    app: auth.app,
    mode: "test",
    createdAt: auth.createdAt.toISOString(),
    expiresAt: auth.expiresAt.toISOString(),
    revocable: false,
    limits: TEST_LIMITS,
  };
});

const notAllowed = methodNotAllowed("GET");
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
