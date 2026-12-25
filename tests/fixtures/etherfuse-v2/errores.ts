/**
 * Fixtures: errores application/problem+json que la rampa tiene que manejar. Los `detail` son inventados.
 * El 429 rate-limit-exceeded no está aquí porque el OpenAPI 2.0.0 no lo declara en las operaciones que usamos
 * (sí aparece en la página general de errores): el cliente lo debe manejar igual.
 */

import type { CrearCotizacion, CrearCuentaDePago, CrearOrden, Problema, SimularRevision } from "../../../src/lib/etherfuse/tipos";
import { problema, type Intercambio } from "./comun";
import { cotizacionDirecta } from "./cotizaciones";
import { clabeCreada } from "./cuentas-de-pago";
import { aprobacionSimulada } from "./kyc";
import { cancelacionPedida, ordenCreada, ordenEsperando, reclamoPedido } from "./ordenes";
import { yoAprobado } from "./identidad";

/** La misma operación y petición de `base`, con un error como respuesta. */
const falla = <P>(base: Intercambio<P, unknown>, caso: string, cuerpo: Problema): Intercambio<P, Problema> => ({
  ...base,
  caso,
  respuesta: { estado: cuerpo.status, tipo: "application/problem+json", cuerpo },
});

export const montoEnEspera = falla<CrearOrden>(
  ordenCreada,
  "Ya hay una orden esperando el mismo monto en la misma CLABE",
  problema("pending-order-same-amount", 409, "Pending order with the same amount", "Detalle de prueba."),
);

export const cuentaDeOtraOrganizacion = falla<CrearCuentaDePago>(
  clabeCreada,
  "La CLABE es de otra organización: se genera otra",
  problema("payment-account-unavailable", 409, "Payment account unavailable", "Detalle de prueba."),
);

export const topeDelSandbox = falla<CrearCotizacion>(
  { ...cotizacionDirecta, peticion: { ...cotizacionDirecta.peticion!, sourceAmount: "500.01" } },
  "Más de 500 MXN en el sandbox",
  problema("sandbox-limit-exceeded", 400, "Sandbox limit exceeded", "Detalle de prueba.", {
    sandboxLimitAmount: "500",
    sandboxLimitCurrency: "MXN",
  }),
);

export const sinAprobar = falla<CrearCotizacion>(
  cotizacionDirecta,
  "KYB sin aprobar: no se puede cotizar",
  problema("organization-not-approved", 409, "Organization not approved", "Detalle de prueba."),
);

export const cuentaNoLista = falla<CrearCotizacion>(
  cotizacionDirecta,
  "La CLABE o la wallet siguen en pending",
  problema("payment-account-not-ready", 409, "Payment account not ready", "Detalle de prueba."),
);

export const sinPrecio = falla<CrearCotizacion>(
  cotizacionDirecta,
  "Sin precio por ahora: se reintenta con espera",
  problema("quote-unavailable", 422, "Quote unavailable", "Detalle de prueba."),
);

export const cotizacionVencida = falla<CrearOrden>(
  ordenCreada,
  "Pasaron los 2 minutos de la cotización",
  problema("quote-expired", 400, "Quote expired", "Detalle de prueba."),
);

export const ordenSimultanea = falla<CrearOrden>(
  ordenCreada,
  "Dos peticiones con el mismo quoteId a la vez: se lee la orden con GET",
  problema("conflict", 409, "Conflict", "Detalle de prueba."),
);

export const faltanDatosDelTitular = falla<CrearCuentaDePago>(
  clabeCreada,
  "Falta el RFC del titular",
  problema("registration-info-required", 422, "Registration information required", "Detalle de prueba.", {
    required: ["#/registrationInfo/accountHolderName", "#/registrationInfo/taxId"],
    missing: ["#/registrationInfo/taxId"],
  }),
);

export const clabeInvalida = falla<CrearCuentaDePago>(
  clabeCreada,
  "Dígito verificador incorrecto",
  problema("invalid-request", 400, "Invalid request", "Detalle de prueba.", {
    errors: [{ pointer: "#/accountDetails/clabe", detail: "Detalle de prueba." }],
  }),
);

export const llaveInvalida = falla<never>(
  yoAprobado,
  "Llave ausente o equivocada (va en Authorization, sin «Bearer»)",
  problema("unauthorized", 401, "Unauthorized", "Detalle de prueba."),
);

export const ordenDesconocida = falla<never>(
  ordenEsperando,
  "La orden no existe o no es de nuestra organización",
  problema("not-found", 404, "Not found", "Detalle de prueba."),
);

export const yaNoSeCancela = falla<never>(
  cancelacionPedida,
  "La orden ya recibió su depósito o ya terminó",
  problema("order-not-cancelable", 409, "Order not cancelable", "Detalle de prueba."),
);

export const nadaQueReclamar = falla<never>(
  reclamoPedido,
  "La orden no está en claimable",
  problema("order-not-claimable", 409, "Order not claimable", "Detalle de prueba."),
);

export const kycSinDatos = falla<SimularRevision>(
  aprobacionSimulada,
  "Se simuló antes de que llegaran los datos o la ocupación",
  problema("conflict", 409, "Conflict", "Detalle de prueba."),
);
