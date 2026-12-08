import { corsPreflight, handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { validateCurp } from "@/lib/server/validators/curp";

/** POST /api/v1/verify/curp  { curp } */
export const POST = handle(async (request) => {
  const { value } = await readStringField(request, "curp", "CURP de 18 caracteres");
  return validateCurp(value);
}, { cors: true });

const notAllowed = methodNotAllowed("POST", { cors: true });
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
/** CORS abierto sin credenciales: se puede llamar desde el navegador de cualquier sitio, sin llave. */
export const OPTIONS = corsPreflight("POST");
