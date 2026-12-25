/**
 * Fixtures: persona de prueba de KYC del sandbox (la que nombra el SOW).
 *
 * El nombre, el RFC y el formato de la CURP son los valores FICTICIOS que publica Etherfuse para su sandbox:
 * https://docs.etherfuse.com/guides/countries/mexico (sección Sandbox, leída el 25-dic-2026). No es una persona
 * real. Con otro nombre, el sandbox marca `personalData` como actionRequired. El correo de `userInfo` usa el dominio
 * reservado «.invalid», que no puede existir; el de verdad sale de una variable de entorno (decisión 19 de
 * docs/sprint/D1-decisiones.md). Lo demás es inventado; ver comun.ts.
 */

import type {
  CrearOrganizacion,
  EnviarOcupacion,
  EnviarVerificacion,
  EstadoDeVerificacion,
  Kyc,
  Organizacion,
  SimularRevision,
} from "../../../src/lib/etherfuse/tipos";
import { ID, type Intercambio } from "./comun";

const LEER = {
  operationId: "v2GetKyc",
  operacion: "GET /organization/{organizationId}/kyc",
  peticion: null,
} as const;

const enCurso: EstadoDeVerificacion = { organizationId: ID.personaDePrueba, status: "inProgress" };

/** 1. Organización cliente personal, con un UUID propio para poder repetir la petición sin crear otra. */
export const personaCreada: Intercambio<CrearOrganizacion, Organizacion> = {
  operationId: "v2CreateOrganization",
  operacion: "POST /organization",
  caso: "Organización cliente personal para la persona de prueba",
  peticion: {
    id: ID.personaDePrueba,
    accountType: "personal",
    displayName: "Persona de prueba",
    userInfo: { email: "persona@ejemplo.invalid", displayName: "Persona de prueba" },
  },
  respuesta: {
    estado: 201,
    tipo: "application/json",
    cuerpo: {
      id: ID.personaDePrueba,
      displayName: "Persona de prueba",
      accountType: "personal",
      approvedAt: null,
      createdAt: "2030-01-07T16:00:00Z",
      updatedAt: "2030-01-07T16:00:00Z",
      partnerFeeDefaultBps: null,
      hasEarnings: false,
      payoutPaymentAccountId: null,
      payoutAsset: null,
      payoutRail: null,
    },
  },
};

/** 2. Datos personales: 202 = recibidos, no aprobados. */
export const datosEnviados: Intercambio<EnviarVerificacion, EstadoDeVerificacion> = {
  operationId: "v2SubmitVerification",
  operacion: "POST /organization/{organizationId}/verification",
  caso: "Datos de la persona de prueba",
  peticion: {
    firstName: "CARLOS",
    lastName: "RAMIREZ LOPEZ",
    dateOfBirth: "1990-01-01",
    taxId: "HEGL900101AB6",
    country: "MEX",
    address: {
      street: "Calle de Prueba",
      buildingNumber: "1",
      city: "Ciudad de Mexico",
      region: "CDMX",
      postalCode: "06000",
      country: "MEX",
    },
    additionalInfo: { curp: "HEGL900101MDFRNT00" },
  },
  respuesta: { estado: 202, tipo: "application/json", cuerpo: enCurso },
};

/** 3. Hay que esperar a que aparezca `requirements` antes de mandar el cuestionario. */
export const kycEnCurso: Intercambio<never, Kyc> = {
  ...LEER,
  caso: "?requirements=true: datos recibidos, falta la ocupación",
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      organizationId: ID.personaDePrueba,
      status: "inProgress",
      currentRejectionReason: null,
      approvedAt: null,
      needsWork: false,
      userMessage: null,
      requirements: [
        { type: "personalData", status: "satisfied", requiresLaunch: false },
        { type: "identityDocument", status: "pending", requiresLaunch: false },
        { type: "occupation", status: "pending", requiresLaunch: false },
        { type: "selfie", status: "pending", requiresLaunch: true },
      ],
    },
  },
};

/** 4. Cuestionario de ocupación. `industry` es un `code` de GET /verification/occupations. */
export const ocupacionEnviada: Intercambio<EnviarOcupacion, EstadoDeVerificacion> = {
  operationId: "v2SubmitVerificationQuestionnaire",
  operacion: "POST /organization/{organizationId}/verification/questionnaire",
  caso: "Ocupación de la persona de prueba",
  peticion: { type: "occupation", jobTitle: "Persona de prueba", industry: "1000000" },
  respuesta: { estado: 202, tipo: "application/json", cuerpo: enCurso },
};

/** 5. Aprobación simulada: 202 sin cuerpo. */
export const aprobacionSimulada: Intercambio<SimularRevision, null> = {
  operationId: "v2SimulateKyc",
  operacion: "POST /organization/{organizationId}/kyc/simulate",
  caso: "Aprobar a la persona de prueba",
  soloSandbox: true,
  peticion: { result: "approved" },
  respuesta: { estado: 202, tipo: null, cuerpo: null },
};

/** 6. Resultado que se anota en docs/sprint/D1-evidencia.md. */
export const kycAprobado: Intercambio<never, Kyc> = {
  ...LEER,
  caso: "Persona de prueba aprobada",
  respuesta: {
    estado: 200,
    tipo: "application/json",
    cuerpo: {
      organizationId: ID.personaDePrueba,
      status: "approved",
      currentRejectionReason: null,
      approvedAt: "2030-01-07T16:05:00Z",
      needsWork: false,
      userMessage: null,
    },
  },
};
