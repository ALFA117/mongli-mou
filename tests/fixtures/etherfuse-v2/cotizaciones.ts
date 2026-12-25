/** Fixtures: cotización MXN → CETES. Precios inventados; ver comun.ts. */

import type { Cotizacion, CrearCotizacion } from "../../../src/lib/etherfuse/tipos";
import { CETES, ID, type Intercambio } from "./comun";

const COTIZAR = {
  operationId: "v2CreateQuote",
  operacion: "POST /organization/{organizationId}/quote",
} as const;

/** A una wallet con trustline. Según la página de comisiones, MXN → CETES no cruza monedas: sin líneas en `fees`. */
export const cotizacionDirecta: Intercambio<CrearCotizacion, Cotizacion> = {
  ...COTIZAR,
  caso: "100 MXN a una wallet con trustline de CETES",
  peticion: {
    source: { type: "stored", id: ID.cuentaClabe },
    destination: { type: "stored", id: ID.walletConTrustline },
    sourceAmount: "100",
    sourceAsset: "MXN",
    destinationAsset: CETES,
  },
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      quoteId: ID.ordenDirecta,
      sourceAmount: "100",
      destinationAmount: "86.5000000",
      sourceAsset: "MXN",
      destinationAsset: CETES,
      sourceRail: "spei",
      destinationRail: "stellar",
      rateBeforeFees: "0.865",
      rateAfterFees: "0.865",
      feeBps: 0,
      feeAmount: "0",
      fees: [],
      createdAt: "2030-01-07T18:00:00Z",
      expiresAt: "2030-01-07T18:02:00Z",
    },
  },
};

/** A una wallet sin trustline: Etherfuse descuenta `walletSponsor` en CETES y entregará un saldo reclamable. */
export const cotizacionSinTrustline: Intercambio<CrearCotizacion, Cotizacion> = {
  ...COTIZAR,
  caso: "200 MXN a una wallet sin trustline de CETES",
  peticion: {
    source: { type: "stored", id: ID.cuentaClabe },
    destination: { type: "stored", id: ID.walletSinTrustline },
    sourceAmount: "200",
    sourceAsset: "MXN",
    destinationAsset: CETES,
  },
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      quoteId: ID.ordenReclamable,
      sourceAmount: "200",
      destinationAmount: "170.0000000",
      sourceAsset: "MXN",
      destinationAsset: CETES,
      sourceRail: "spei",
      destinationRail: "stellar",
      rateBeforeFees: "0.865",
      rateAfterFees: "0.85",
      feeBps: 173,
      feeAmount: "3.46",
      fees: [{ type: "walletSponsor", amount: "3.0000000", asset: CETES, bps: null }],
      createdAt: "2030-01-07T19:00:00Z",
      expiresAt: "2030-01-07T19:02:00Z",
    },
  },
};
