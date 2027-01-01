import { connection } from "next/server";
import { ApiError, handle, isCrossSiteBrowserRequest, methodNotAllowed, takeKeyCreationSlot } from "@/lib/server/http";
import { createKeyPair, getServerSecret, KEY_TTL_DAYS, NOT_CONFIGURED, TEST_LIMITS } from "@/lib/server/apikeys";

/**
 * POST /api/v1/keys — crea un par de llaves de PRUEBA (sk_test_ / pk_test_) para una app nueva.
 * Las llaves son firmadas y sin estado: no se guardan en la base. Vencen a los 30 días y no se pueden revocar.
 * Límite extra: 5 por hora por IP (además del general de 60/min).
 * Un navegador en OTRO sitio (Sec-Fetch-Site: cross-site) recibe 403: así una página ajena no gasta
 * el límite de llaves de quien la visita. curl y servidores no mandan ese encabezado.
 */
export const POST = handle(async (request) => {
  await connection();
  const server = getServerSecret();
  if (!server) throw new ApiError(NOT_CONFIGURED.status, NOT_CONFIGURED.code, NOT_CONFIGURED.message);
  if (isCrossSiteBrowserRequest(request)) {
    throw new ApiError(
      403,
      "cross_site_forbidden",
      "Crea tus llaves desde la consola de Mongli.mou o con curl desde tu servidor, no desde otra página web.",
    );
  }

  takeKeyCreationSlot(request);

  const pair = createKeyPair(server.value);
  return {
    ok: true,
    mode: "test",
    app: pair.app,
    secretKey: pair.secretKey,
    publishableKey: pair.publishableKey,
    createdAt: pair.createdAt.toISOString(),
    expiresAt: pair.expiresAt.toISOString(),
    limits: TEST_LIMITS,
    devSecret: server.source === "dev",
    warning:
      "Guarda la sk_test ahora: no la volveremos a mostrar. Úsala solo desde tu servidor; la pk_test sí puede ir en el navegador.",
    note: `Modo prueba: las llaves vencen en ${KEY_TTL_DAYS} días y todavía no se pueden revocar (no las anotamos). Si se filtra una, deja de usarla y crea otra.`,
  };
});

const notAllowed = methodNotAllowed("POST");
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
