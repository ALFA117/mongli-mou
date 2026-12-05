import { ApiError, handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { isClabeShape, normalizeClabe, validateClabe } from "@/lib/server/validators/clabe";

/** POST /api/v1/verify/clabe  { clabe } */
export const POST = handle(async (request) => {
  const { value } = await readStringField(request, "clabe", "CLABE de 18 dígitos");
  const clabe = normalizeClabe(value);
  if (!isClabeShape(clabe)) {
    throw new ApiError(400, "invalid_clabe_format", "La CLABE debe tener exactamente 18 dígitos (solo números).");
  }
  return validateClabe(clabe);
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
