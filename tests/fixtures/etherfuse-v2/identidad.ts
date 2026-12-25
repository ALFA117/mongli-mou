/** Fixtures: nuestra organización y los activos que se pueden cotizar. Todo inventado; ver comun.ts. */

import type { ActivosSoportados, Yo } from "../../../src/lib/etherfuse/tipos";
import { CETES, EMISOR_CETES, ID, direccionInventada, type Intercambio } from "./comun";

/** GET /me con el KYB aprobado: ya se puede cotizar. */
export const yoAprobado: Intercambio<never, Yo> = {
  operationId: "v2GetMe",
  operacion: "GET /me",
  caso: "Organización con KYB aprobado",
  peticion: null,
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      id: ID.organizacion,
      displayName: "Organización de prueba",
      approvedAt: "2030-01-04T16:00:00Z",
      partnerFeeDefaultBps: 0,
    },
  },
};

/** GET /me con el KYB sin aprobar: `approvedAt` null, y cotizar responde 409 organization-not-approved. */
export const yoSinAprobar: Intercambio<never, Yo> = {
  ...yoAprobado,
  caso: "Organización con el KYB todavía en revisión",
  respuesta: { ...yoAprobado.respuesta, cuerpo: { ...yoAprobado.respuesta.cuerpo, approvedAt: null } },
};

/**
 * GET /supported_assets?chain=stellar. Con el filtro `chain` no vienen mercados, solo tokens.
 * El emisor falso para probar el catálogo de D1-03 está abajo, en `CETES_FALSO`.
 */
export const activosStellar: Intercambio<never, ActivosSoportados> = {
  operationId: "v2ListSupportedAssets",
  operacion: "GET /supported_assets",
  caso: "?chain=stellar: solo tokens de Stellar",
  peticion: null,
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      markets: [],
      tokens: [
        {
          asset: CETES,
          chain: "stellar",
          currency: "MXN",
          symbol: "CETES",
          name: "Etherfuse CETES",
          image: null,
          bridgeDestinations: ["solana"],
        },
        {
          asset: `USTRY:${EMISOR_CETES}`,
          chain: "stellar",
          currency: "USD",
          symbol: "USTRY",
          name: "Etherfuse USTRY",
          image: null,
          bridgeDestinations: [],
        },
      ],
    },
  },
};

/** GET /supported_assets sin filtros: mercados y tokens de todas las cadenas. */
export const activosTodos: Intercambio<never, ActivosSoportados> = {
  ...activosStellar,
  caso: "Sin filtros: mercados y tokens",
  respuesta: {
    ...activosStellar.respuesta,
    cuerpo: {
      markets: [{ asset: "MXN", country: "MX", currency: "MXN", rails: ["spei"] }],
      tokens: activosStellar.respuesta.cuerpo.tokens,
    },
  },
};

/** Mismo código, otro emisor: el catálogo (D1-03) debe rechazarlo. No es una respuesta de Etherfuse. */
export const CETES_FALSO = `CETES:${direccionInventada("emisor-falso")}`;
