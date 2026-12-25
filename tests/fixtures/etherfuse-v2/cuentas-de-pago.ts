/** Fixtures: registro y lectura de la CLABE de origen y de la wallet de destino. Todo inventado; ver comun.ts. */

import type { CrearCuentaDePago, CuentaDePago } from "../../../src/lib/etherfuse/tipos";
import { CLABE_ORIGEN, ID, WALLET_CON_TRUSTLINE, WALLET_SIN_TRUSTLINE, type Intercambio } from "./comun";

const CREAR = {
  operationId: "v2CreatePaymentAccount",
  operacion: "POST /organization/{organizationId}/payment_account",
} as const;
const LEER = {
  operationId: "v2GetPaymentAccount",
  operacion: "GET /organization/{organizationId}/payment_account/{id}",
} as const;

const pendiente = { isDefault: true, status: "pending", isUnderMaintenance: false } as const;
const lista = { isDefault: true, status: "ready", isUnderMaintenance: false } as const;

/** XAXX010101000 es el RFC genérico que la guía de México indica para el sandbox. */
const peticionClabe: CrearCuentaDePago = {
  kind: "bank",
  label: "CLABE de prueba",
  country: "MX",
  currency: "MXN",
  accountDetails: { kind: "clabe", clabe: CLABE_ORIGEN },
  registrationInfo: { accountHolderName: "Organización de prueba", taxId: "XAXX010101000" },
};

const cuentaClabe: CuentaDePago = {
  id: ID.cuentaClabe,
  kind: "bank",
  status: "pending",
  label: "CLABE de prueba",
  rails: { spei: { currency: "MXN", source: pendiente, destination: pendiente } },
  details: { kind: "bank", identifierLastFour: CLABE_ORIGEN.slice(-4) },
  createdAt: "2030-01-07T17:00:00Z",
};

/** Alta nueva: 201 y `pending`. Todavía no se puede cotizar con ella. */
export const clabeCreada: Intercambio<CrearCuentaDePago, CuentaDePago> = {
  ...CREAR,
  caso: "CLABE nueva",
  peticion: peticionClabe,
  respuesta: { estado: 201, tipo: "application/json", cuerpo: cuentaClabe },
};

/** La misma cuenta segundos después: el origen en `spei` ya está `ready`. */
export const clabeLista: Intercambio<never, CuentaDePago> = {
  ...LEER,
  caso: "CLABE lista para cotizar",
  peticion: null,
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      ...cuentaClabe,
      status: "ready",
      rails: {
        spei: {
          currency: "MXN",
          source: { ...lista, limitCurrency: "MXN", minAmount: "20", maxAmount: "150000" },
          destination: lista,
        },
      },
    },
  },
};

/** Registrar otra vez la misma CLABE: 200 con la cuenta que ya existía, sin cambios. */
export const clabeRepetida: Intercambio<CrearCuentaDePago, CuentaDePago> = {
  ...CREAR,
  caso: "CLABE ya registrada por nuestra organización",
  peticion: peticionClabe,
  respuesta: { estado: 200, tipo: "application/json", cuerpo: clabeLista.respuesta.cuerpo },
};

const cuentaWallet = (id: string, address: string): CuentaDePago => ({
  id,
  kind: "wallet",
  status: "ready",
  label: "Wallet de testnet",
  rails: { stellar: { source: lista, destination: lista } },
  details: { kind: "wallet", address },
  createdAt: "2030-01-07T17:01:00Z",
});

/** Alta de la wallet de destino. No lleva país ni moneda. */
export const walletCreada: Intercambio<CrearCuentaDePago, CuentaDePago> = {
  ...CREAR,
  caso: "Wallet de Stellar nueva",
  peticion: {
    kind: "wallet",
    label: "Wallet de testnet",
    accountDetails: { kind: "address", address: WALLET_CON_TRUSTLINE, chain: "stellar" },
  },
  respuesta: {
    estado: 201,
    tipo: "application/json",
    cuerpo: {
      ...cuentaWallet(ID.walletConTrustline, WALLET_CON_TRUSTLINE),
      status: "pending",
      rails: { stellar: { source: pendiente, destination: pendiente } },
    },
  },
};

export const walletLista: Intercambio<never, CuentaDePago> = {
  ...LEER,
  caso: "Wallet con trustline, lista",
  peticion: null,
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: cuentaWallet(ID.walletConTrustline, WALLET_CON_TRUSTLINE),
  },
};

/** Una wallet sin trustline también queda `ready`: la falta se nota en la cotización (walletSponsor). */
export const walletSinTrustlineLista: Intercambio<never, CuentaDePago> = {
  ...LEER,
  caso: "Wallet sin trustline de CETES, lista",
  peticion: null,
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: cuentaWallet(ID.walletSinTrustline, WALLET_SIN_TRUSTLINE),
  },
};
