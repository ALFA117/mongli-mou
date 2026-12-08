import { corsPreflight, handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { verifyEmail } from "@/lib/server/validators/email";

/** POST /api/v1/verify/email  { email } */
export const POST = handle(async (request) => {
  const { value } = await readStringField(request, "email", "correo a verificar");
  return verifyEmail(value);
}, { cors: true });

const notAllowed = methodNotAllowed("POST", { cors: true });
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
/** CORS abierto sin credenciales: se puede llamar desde el navegador de cualquier sitio, sin llave. */
export const OPTIONS = corsPreflight("POST");
