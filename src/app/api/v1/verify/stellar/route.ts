import { StrKey } from "@stellar/stellar-sdk";
import { ApiError, corsPreflight, handle, methodNotAllowed, readStringField } from "@/lib/server/http";
import { isNetwork } from "@/lib/server/stellar";
import { verifyStellarAddress } from "@/lib/server/validators/stellar";

/** POST /api/v1/verify/stellar  { address, network?: "testnet" | "mainnet" } */
export const POST = handle(async (request) => {
  const { value, body } = await readStringField(request, "address", "dirección G, M o C");
  const rawNetwork = body.network ?? "testnet";
  const network = typeof rawNetwork === "string" ? rawNetwork.trim().toLowerCase() : rawNetwork;
  if (!isNetwork(network)) {
    throw new ApiError(400, "invalid_network", "La red debe ser «testnet» o «mainnet».");
  }
  // Si alguien pega su llave secreta (S…) no la devolvemos en la respuesta y le avisamos.
  if (StrKey.isValidEd25519SecretSeed(value.trim().toUpperCase())) {
    throw new ApiError(
      400,
      "secret_key_detected",
      "Eso es una llave secreta (empieza con S), no una dirección. No la compartas con nadie; usa tu dirección pública G.",
    );
  }
  return verifyStellarAddress(value, network);
}, { cors: true });

const notAllowed = methodNotAllowed("POST", { cors: true });
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
/** CORS abierto sin credenciales: se puede llamar desde el navegador de cualquier sitio, sin llave. */
export const OPTIONS = corsPreflight("POST");
