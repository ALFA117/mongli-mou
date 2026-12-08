import { corsPreflight, handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { validateRfc } from "@/lib/server/validators/rfc";

/** POST /api/v1/verify/rfc  { rfc } */
export const POST = handle(async (request) => {
  const { value } = await readStringField(request, "rfc", "RFC de 12 o 13 caracteres");
  return validateRfc(value);
}, { cors: true });

const notAllowed = methodNotAllowed("POST", { cors: true });
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
/** CORS abierto sin credenciales: se puede llamar desde el navegador de cualquier sitio, sin llave. */
export const OPTIONS = corsPreflight("POST");
