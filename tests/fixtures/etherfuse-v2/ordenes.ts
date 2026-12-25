/** Fixtures: la orden en cada uno de sus ocho estados. Todo inventado; ver comun.ts. */

import { Account, Asset, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { CrearOrden, Orden, SimularDeposito } from "../../../src/lib/etherfuse/tipos";
import {
  CETES,
  CLABE_DEPOSITO,
  EMISOR_CETES,
  ID,
  WALLET_CON_TRUSTLINE,
  WALLET_SIN_TRUSTLINE,
  hashInventado,
  type Intercambio,
} from "./comun";
import { cotizacionSinTrustline } from "./cotizaciones";

const CREAR = {
  operationId: "v2CreateOrder",
  operacion: "POST /organization/{organizationId}/order",
} as const;
const LEER = {
  operationId: "v2GetOrder",
  operacion: "GET /organization/{organizationId}/order/{id}",
  peticion: null,
} as const;

const vista = (direccion: string) => `${direccion.slice(0, 4)}...${direccion.slice(-4)}`;

const leida = (caso: string, cuerpo: Orden): Intercambio<never, Orden> => ({
  ...LEER,
  caso,
  respuesta: { estado: 200, tipo: "application/json", cuerpo },
});

// ---------------------------------------------------------------------
// Orden de 100 MXN a una wallet con trustline (entrega directa)
// ---------------------------------------------------------------------

/** Como responde el 201: con `reference`, pero SIN `destination` (la CLABE llega después). */
const recienCreada: Orden = {
  id: ID.ordenDirecta,
  organizationId: ID.organizacion,
  status: "created",
  memo: "orden-de-prueba-1",
  source: {
    paymentAccountId: ID.cuentaClabe,
    amount: "100",
    asset: "MXN",
    rail: "spei",
    accountLabel: "CLABE de prueba",
  },
  destination: {
    paymentAccountId: ID.walletConTrustline,
    amount: "86.5000000",
    asset: CETES,
    rail: "stellar",
    accountLabel: "Wallet de testnet",
    walletAddressPreview: vista(WALLET_CON_TRUSTLINE),
  },
  fees: [],
  fundingInstructions: { rail: "spei", reference: "1000001", fundingDeadline: "2030-01-07T18:26:00Z" },
  returnedDeposits: [],
  claimInstructions: null,
  authorization: null,
  deliveryTransactionId: null,
  bankTrackingCode: null,
  createdAt: "2030-01-07T18:01:00Z",
  updatedAt: "2030-01-07T18:01:00Z",
  fundedAt: null,
  completedAt: null,
  canceledAt: null,
};

const conInstrucciones: Orden = {
  ...recienCreada,
  fundingInstructions: {
    ...recienCreada.fundingInstructions,
    destination: {
      clabe: CLABE_DEPOSITO,
      bankName: "Banco de prueba",
      recipientName: "Receptor de prueba",
      expiresAt: null,
    },
  },
  updatedAt: "2030-01-07T18:01:03Z",
};

const fondeada: Orden = {
  ...conInstrucciones,
  status: "funded",
  // Así lo documenta la guía de México para un depósito simulado.
  fundingTransactionId: `simulated-fiat-received:${ID.ordenDirecta}`,
  fundingProviderReference: `simulated-fiat-received:${ID.ordenDirecta}`,
  fundedAt: "2030-01-07T18:03:00Z",
  updatedAt: "2030-01-07T18:03:00Z",
};

const completada: Orden = {
  ...fondeada,
  status: "completed",
  deliveryTransactionId: hashInventado("entrega-directa"),
  completedAt: "2030-01-07T18:03:20Z",
  updatedAt: "2030-01-07T18:03:20Z",
};

export const ordenCreada: Intercambio<CrearOrden, Orden> = {
  ...CREAR,
  caso: "created: orden nueva, todavía sin CLABE de depósito",
  peticion: { quoteId: ID.ordenDirecta, memo: "orden-de-prueba-1" },
  respuesta: { estado: 201, tipo: "application/json", cuerpo: recienCreada },
};

/** Repetir el mismo quoteId devuelve la orden que ya existe, con 200 y sin cambios. */
export const ordenRepetida: Intercambio<CrearOrden, Orden> = {
  ...ordenCreada,
  caso: "Mismo quoteId otra vez: la misma orden, con 200",
  respuesta: { estado: 200, tipo: "application/json", cuerpo: conInstrucciones },
};

export const ordenEsperando = leida("created: ya con la CLABE de depósito", conInstrucciones);
export const ordenFondeada = leida("funded: depósito recibido", fondeada);
export const ordenBuscandoLiquidez = leida("sourcingLiquidity: la entrega espera fondos de Etherfuse", {
  ...fondeada,
  status: "sourcingLiquidity",
  updatedAt: "2030-01-07T18:03:05Z",
});
export const ordenCompletada = leida("completed: entrega directa con hash", completada);

/** Caso documentado: completada sin hash. No significa «no entregada»; hay que buscar la transacción. */
export const ordenCompletadaSinHash = leida("completed con deliveryTransactionId null", {
  ...completada,
  deliveryTransactionId: null,
});

export const ordenFallida = leida("failed", {
  ...fondeada,
  status: "failed",
  failure: { code: "fulfillmentFailed", message: "Falla de prueba." },
  updatedAt: "2030-01-07T18:05:00Z",
});

export const ordenDevuelta = leida("refunded: la orden terminó y se regresó el depósito", {
  ...fondeada,
  status: "refunded",
  updatedAt: "2030-01-07T18:10:00Z",
});

export const ordenVencida = leida("canceled porque pasó fundingDeadline", {
  ...conInstrucciones,
  status: "canceled",
  cancelReason: "fundingDeadlinePassed",
  canceledAt: "2030-01-07T18:26:05Z",
  updatedAt: "2030-01-07T18:26:05Z",
});

export const ordenCancelada = leida("canceled a petición nuestra", {
  ...conInstrucciones,
  status: "canceled",
  cancelReason: "requested",
  canceledAt: "2030-01-07T18:02:05Z",
  updatedAt: "2030-01-07T18:02:05Z",
});

/** Un SPEI con la referencia correcta y otro monto: se regresa, y la orden sigue en `created`. */
export const ordenConDepositoDevuelto = leida("created con un depósito devuelto", {
  ...conInstrucciones,
  returnedDeposits: [
    {
      depositTransactionId: "DEPOSITO-INVENTADO-1",
      returnTransactionId: "DEVOLUCION-INVENTADA-1",
      amount: "90",
      asset: "MXN",
      returnedAt: "2030-01-07T18:04:00Z",
    },
  ],
  updatedAt: "2030-01-07T18:04:00Z",
});

// ---------------------------------------------------------------------
// Orden de 200 MXN a una wallet sin trustline (saldo reclamable)
// ---------------------------------------------------------------------

const ID_DEL_SALDO = `00000000${hashInventado("saldo-reclamable")}`;

const reclamable: Orden = {
  ...recienCreada,
  id: ID.ordenReclamable,
  status: "claimable",
  memo: "orden-de-prueba-2",
  source: { ...recienCreada.source, amount: "200" },
  destination: {
    paymentAccountId: ID.walletSinTrustline,
    amount: "170.0000000",
    asset: CETES,
    rail: "stellar",
    accountLabel: "Wallet de testnet",
    walletAddressPreview: vista(WALLET_SIN_TRUSTLINE),
  },
  fees: cotizacionSinTrustline.respuesta.cuerpo.fees,
  fundingInstructions: {
    ...conInstrucciones.fundingInstructions,
    reference: "1000002",
    fundingDeadline: "2030-01-07T19:26:00Z",
  },
  fundingTransactionId: `simulated-fiat-received:${ID.ordenReclamable}`,
  fundingProviderReference: `simulated-fiat-received:${ID.ordenReclamable}`,
  claimInstructions: {
    kind: "stellarClaimableBalance",
    balanceId: ID_DEL_SALDO,
    asset: CETES,
    amount: "170.0000000",
    claimant: WALLET_SIN_TRUSTLINE,
    expiresAt: null,
  },
  createdAt: "2030-01-07T19:01:00Z",
  fundedAt: "2030-01-07T19:03:00Z",
  updatedAt: "2030-01-07T19:03:20Z",
};

const VENCE_EL_RECLAMO = "2030-01-07T20:00:00Z";

/**
 * Transacción de reclamo SIN FIRMAR, armada aquí con stellar-sdk según lo que describe la documentación: agrega la
 * trustline y reclama el saldo, con la wallet del cliente como origen. La que arme Etherfuse puede ser distinta.
 */
const reclamoSinFirmar = new TransactionBuilder(new Account(WALLET_SIN_TRUSTLINE, "1"), {
  fee: "100",
  networkPassphrase: Networks.TESTNET,
  timebounds: { minTime: 0, maxTime: Date.parse(VENCE_EL_RECLAMO) / 1000 },
})
  .addOperation(Operation.changeTrust({ asset: new Asset("CETES", EMISOR_CETES) }))
  .addOperation(Operation.claimClaimableBalance({ balanceId: ID_DEL_SALDO }))
  .build()
  .toXDR();

export const ordenReclamable = leida("claimable: entregada, sin reclamo preparado", reclamable);

export const ordenReclamablePreparada = leida("claimable: con la transacción de reclamo lista para firmar", {
  ...reclamable,
  claimInstructions: {
    ...reclamable.claimInstructions!,
    preparedTransaction: { transaction: reclamoSinFirmar, expiresAt: VENCE_EL_RECLAMO },
  },
  updatedAt: "2030-01-07T19:10:00Z",
});

/** Aquí `deliveryTransactionId` es el hash del reclamo del cliente, no el de la entrega de Etherfuse. */
export const ordenReclamada = leida("completed: el cliente ya reclamó", {
  ...reclamable,
  status: "completed",
  claimInstructions: null,
  deliveryTransactionId: hashInventado("reclamo-del-cliente"),
  completedAt: "2030-01-07T19:15:00Z",
  updatedAt: "2030-01-07T19:15:00Z",
});

// ---------------------------------------------------------------------
// Acciones sobre la orden
// ---------------------------------------------------------------------

/** Depósito simulado: 200 sin cuerpo. El cambio se ve después, por webhook o con GET. */
export const depositoSimulado: Intercambio<SimularDeposito, null> = {
  operationId: "v2SimulateFiatReceived",
  operacion: "POST /organization/{organizationId}/order/{id}/fiat_received",
  caso: "Depósito simulado por el monto exacto",
  soloSandbox: true,
  peticion: { amount: "100" },
  respuesta: { estado: 200, tipo: null, cuerpo: null },
};

/** El 202 trae la orden como estaba ANTES de cancelar: sigue en `created` unos segundos. */
export const cancelacionPedida: Intercambio<never, Orden> = {
  operationId: "v2CancelOrder",
  operacion: "POST /organization/{organizationId}/order/{id}/cancel",
  caso: "Cancelación aceptada, todavía sin aplicar",
  peticion: null,
  respuesta: { estado: 202, tipo: "application/json", cuerpo: conInstrucciones },
};

/** 202 sin cuerpo: la transacción llega después en `claimInstructions.preparedTransaction`. */
export const reclamoPedido: Intercambio<never, null> = {
  operationId: "v2PrepareClaim",
  operacion: "POST /organization/{organizationId}/order/{id}/claim",
  caso: "Pedir la transacción de reclamo",
  peticion: null,
  respuesta: { estado: 202, tipo: null, cuerpo: null },
};
