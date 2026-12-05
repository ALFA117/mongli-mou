import { handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { validateCurp } from "@/lib/server/validators/curp";

/** POST /api/v1/verify/curp  { curp } */
export const POST = handle(async (request) => {
  const { value } = await readStringField(request, "curp", "CURP de 18 caracteres");
  return validateCurp(value);
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
