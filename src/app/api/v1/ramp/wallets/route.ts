import { connection } from "next/server";
import { ApiError, handle, isCrossSiteBrowserRequest, methodNotAllowed, readStringField } from "@/lib/server/http";
import { registerTestWallet } from "../_etherfuse";
import { requireClientApp, requireServerSecret } from "../_shared";

/**
 * POST /api/v1/ramp/wallets — registra una wallet de PRUEBA en el sandbox de Etherfuse para que pueda recibir USDC.
 * Cuerpo: { address: "G…", signature: "<base64>" }; signature es la firma SEP-53 de walletProofText(address)
 * (src/lib/ramp-wallet.ts) hecha con la llave de esa wallet. La llave secreta nunca se manda.
 * Pide Authorization: Bearer sk_test_…, salvo desde nuestra página: la wallet queda en nuestra cuenta de Etherfuse.
 * La wallet debe existir en testnet, tener trustline al USDC de prueba de Circle y no existir en la red principal.
 * 201 al registrarla, 200 si ya estaba. `ready: false` = Etherfuse todavía la está revisando.
 */
export const POST = handle(async (request) => {
  await connection();
  if (isCrossSiteBrowserRequest(request)) {
    throw new ApiError(403, "cross_site_forbidden", "Registra wallets desde Mongli.mou o con curl desde tu servidor, no desde otra página web.");
  }
  requireClientApp(request, requireServerSecret());
  const { value, body } = await readStringField(request, "address", "cuenta G… de la testnet de Stellar");
  const r = await registerTestWallet(request, value, body.signature);
  return Response.json(r.body, { status: r.status });
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
