/**
 * Tipos de la API v2 de Etherfuse que va a usar la rampa (P-06, preparación del sprint). Solo tipos y listas de
 * valores: aquí no hay cliente ni ninguna llamada a la red. Mongli.mou todavía NO está conectado a Etherfuse;
 * el cliente es la tarea D1-01.
 *
 * Fuente: https://api.etherfuse.com/openapi-v2.json, versión 2.0.0, leída el 25-dic-2026, y docs.etherfuse.com.
 * Están escritos a mano. La especificación se declara «Proprietary», así que no se copia en este repo (que es
 * público). tests/etherfuse-fixtures.test.ts compara estos tipos con una copia descargada en el momento:
 *
 *   ETHERFUSE_OPENAPI=descargar pnpm exec tsx --test tests/etherfuse-fixtures.test.ts
 *
 * La marca @esquema dice a qué esquema del OpenAPI corresponde cada tipo; esa prueba la lee.
 *
 * Reglas al usarlos:
 *  - Los montos son cadenas decimales. Nunca se pasan a Number para calcular.
 *  - Un campo con `?` puede no venir; uno con `| null` viene siempre, a veces vacío. No son lo mismo.
 *  - Estas listas son las de la 2.0.0: el cliente debe tolerar un valor nuevo sin romperse.
 */

// ---------------------------------------------------------------------
// Entorno
// ---------------------------------------------------------------------

/** Versión del OpenAPI contra la que se escribieron estos tipos. */
export const ETHERFUSE_OPENAPI_VERSION = "2.0.0";

/** Única base permitida en el sprint: el sandbox (testnet). La de producción no se escribe a propósito. */
export const ETHERFUSE_SANDBOX_URL = "https://api.sand.etherfuse.com";

/** Decimal como cadena, por ejemplo "100" o "86.5000000". */
export type Decimal = string;
/** Fecha y hora RFC 3339, por ejemplo "2030-01-07T18:00:00Z". */
export type FechaHora = string;
export type Uuid = string;

// ---------------------------------------------------------------------
// Listas de valores (enum del OpenAPI)
// ---------------------------------------------------------------------

/** @esquema PaymentRail */
export const RIELES = ["spei", "pix", "solana", "base", "polygon", "monad", "stellar", "avalanche"] as const;
export type Riel = (typeof RIELES)[number];

/** @esquema Chain */
export const CADENAS = ["stellar", "solana", "base", "polygon", "monad", "avalanche"] as const;
export type Cadena = (typeof CADENAS)[number];

/** @esquema AccountType */
export const TIPOS_DE_ORGANIZACION = ["personal", "business"] as const;
export type TipoDeOrganizacion = (typeof TIPOS_DE_ORGANIZACION)[number];

/** @esquema PaymentAccountKind */
export const CLASES_DE_CUENTA = ["bank", "wallet", "debitCard", "cash", "embeddedWallet", "virtualAccount"] as const;
export type ClaseDeCuenta = (typeof CLASES_DE_CUENTA)[number];

/** @esquema PaymentAccountStatus */
export const ESTADOS_DE_CUENTA = ["pending", "actionNeeded", "ready", "rejected", "disabled"] as const;
export type EstadoDeCuenta = (typeof ESTADOS_DE_CUENTA)[number];

/** Estado de una dirección (origen o destino) de un riel. Solo se cotiza con `ready`. @esquema RouteRegistrationStatus */
export const ESTADOS_DE_RUTA = ["pending", "ready", "rejected", "disabled"] as const;
export type EstadoDeRuta = (typeof ESTADOS_DE_RUTA)[number];

/** @esquema PaymentAccountDisabledBy */
export const QUIEN_DESHABILITO = ["etherfuse", "yourOrganization", "anotherOrganization", "paymentProvider"] as const;
export type QuienDeshabilito = (typeof QUIEN_DESHABILITO)[number];

/** @esquema RegistrationRejectionCode */
export const RECHAZOS_DE_REGISTRO = [
  "registeredInV1",
  "taxIdHasActiveAccount",
  "registrationDetailsChanged",
  "invalidRegistrationInfo",
  "invalidAccountNumber",
  "unknownBank",
  "inactiveBank",
  "accountBlocked",
  "holderNameMismatch",
  "railUnavailable",
  "registrationFailed",
  "registrationCanceled",
  "organizationNotApproved",
  "providerRejected",
] as const;
export type RechazoDeRegistro = (typeof RECHAZOS_DE_REGISTRO)[number];

/** @esquema FeeType */
export const TIPOS_DE_COMISION = [
  "transactionFee",
  "partnerFee",
  "walletSponsor",
  "bridge",
  "networkFee",
  "walletSigning",
] as const;
export type TipoDeComision = (typeof TIPOS_DE_COMISION)[number];

/**
 * Los ocho estados de una orden. No existe `finalized` (era de v1).
 * created → funded → completed; en Stellar puede parar antes en `claimable`.
 * @esquema OrderStatus
 */
export const ESTADOS_DE_ORDEN = [
  "created",
  "funded",
  "sourcingLiquidity",
  "claimable",
  "completed",
  "failed",
  "canceled",
  "refunded",
] as const;
export type EstadoDeOrden = (typeof ESTADOS_DE_ORDEN)[number];

/** @esquema OrderCancelReason */
export const MOTIVOS_DE_CANCELACION = ["requested", "fundingDeadlinePassed", "sourceAssetNotHeld"] as const;
export type MotivoDeCancelacion = (typeof MOTIVOS_DE_CANCELACION)[number];

/** @esquema OrderFailureCode */
export const CODIGOS_DE_FALLA = ["fulfillmentFailed"] as const;
export type CodigoDeFalla = (typeof CODIGOS_DE_FALLA)[number];

/** @esquema VerificationStatus */
export const ESTADOS_DE_KYC = ["notStarted", "inProgress", "submitted", "approved", "denied"] as const;
export type EstadoDeKyc = (typeof ESTADOS_DE_KYC)[number];

/** @esquema Requirement */
export const REQUISITOS_DE_KYC = [
  "emailConfirmation",
  "personalData",
  "identityDocument",
  "proofOfAddress",
  "selfie",
  "occupation",
  "customerAgreement",
] as const;
export type RequisitoDeKyc = (typeof REQUISITOS_DE_KYC)[number];

/** @esquema RequirementStatus */
export const ESTADOS_DE_REQUISITO = ["satisfied", "pending", "awaitingReview", "actionRequired"] as const;
export type EstadoDeRequisito = (typeof ESTADOS_DE_REQUISITO)[number];

/** @esquema SimulatedReviewResult */
export const RESULTADOS_SIMULADOS = ["approved", "denied"] as const;
export type ResultadoSimulado = (typeof RESULTADOS_SIMULADOS)[number];

/** @esquema SimulatedRejectType */
export const RECHAZOS_SIMULADOS = ["final", "retry"] as const;
export type RechazoSimulado = (typeof RECHAZOS_SIMULADOS)[number];

/** Eventos a los que se puede suscribir un webhook (una suscripción por evento y URL). @esquema WebhookEventType */
export const EVENTOS_DE_WEBHOOK = ["orderUpdated", "paymentAccountUpdated", "kycUpdated", "kybUpdated"] as const;
export type EventoDeWebhook = (typeof EVENTOS_DE_WEBHOOK)[number];

// ---------------------------------------------------------------------
// Errores (application/problem+json, RFC 9457)
// ---------------------------------------------------------------------

/**
 * Prefijo del campo `type` de todos los errores v2. OJO: contiene la palabra «ramp» aunque es de v2. Es un
 * identificador (la página de la documentación), no una ruta de la API; las rutas de v1 sí están prohibidas.
 */
export const PREFIJO_DE_PROBLEMA = "https://docs.etherfuse.com/ramp/v2/errors/";

/** Problemas que la rampa puede encontrarse. La lista completa está en https://docs.etherfuse.com/errors */
export const TIPOS_DE_PROBLEMA = [
  "invalid-request",
  "validation-error",
  "quote-expired",
  "amount-out-of-range",
  "order-limit-exceeded",
  "volume-limit-exceeded",
  "sandbox-limit-exceeded",
  "unauthorized",
  "forbidden",
  "not-found",
  "conflict",
  "organization-not-approved",
  "payment-account-unavailable",
  "payment-account-disabled",
  "payment-account-not-ready",
  "under-maintenance",
  "order-not-cancelable",
  "pending-order-same-amount",
  "order-not-claimable",
  "payload-too-large",
  "rate-limit-exceeded",
  "quote-unavailable",
  "registration-info-required",
  "holder-tax-id-mismatch",
  "unsupported",
  "internal-error",
  "service-unavailable",
] as const;
export type TipoDeProblema = (typeof TIPOS_DE_PROBLEMA)[number];

/** @esquema FieldViolation */
export interface CampoInvalido {
  /** Puntero JSON al campo, por ejemplo "#/accountDetails/clabe". */
  pointer: string;
  detail: string;
}

/**
 * Cuerpo de cualquier error v2. Se decide por `type`, nunca por el texto de `detail`.
 * @esquema Problem
 */
export interface Problema {
  type: `${typeof PREFIJO_DE_PROBLEMA}${string}`;
  title: string;
  status: number;
  detail: string;
  /** Identificador único de este error; es lo que pide soporte. */
  instance: string;
  traceId?: string;
  errors?: CampoInvalido[];
  /** Punteros JSON de los datos que pide el registro (registration-info-required). */
  required?: string[];
  missing?: string[];
  minimumSourceAmount?: Decimal;
  sandboxLimitAmount?: Decimal;
  sandboxLimitCurrency?: string;
  volumeLimitHolder?: "organization" | "parentOrganization";
  windowKind?: "calendarDay" | "calendarMonth" | "rolling";
  windowHours?: number;
  maxVolumeUsd?: Decimal;
  remainingVolumeUsd?: Decimal;
}

// ---------------------------------------------------------------------
// Organización y activos
// ---------------------------------------------------------------------

/** GET /me: nuestra organización. `approvedAt` null = todavía no puede cotizar. @esquema Me */
export interface Yo {
  id: Uuid;
  displayName: string;
  approvedAt: FechaHora | null;
  partnerFeeDefaultBps: number;
}

/** Una moneda en un país y los rieles que la mueven. @esquema MarketAsset */
export interface ActivoDeMercado {
  asset: string;
  country: string;
  currency: string;
  rails: Riel[];
}

/** Un token en una cadena. En Stellar, `asset` es "CODE:EMISOR" y se manda tal cual. @esquema TokenAsset */
export interface ActivoToken {
  asset: string;
  chain: Cadena;
  currency: string | null;
  symbol: string;
  name: string;
  image: string | null;
  bridgeDestinations: Cadena[];
}

/** GET /supported_assets. De aquí sale el emisor de CETES; nunca se escribe en el código. @esquema SupportedAssets */
export interface ActivosSoportados {
  markets: ActivoDeMercado[];
  tokens: ActivoToken[];
}

// ---------------------------------------------------------------------
// Cuentas de pago (CLABE y wallets)
// ---------------------------------------------------------------------

/** Identificador de la cuenta: `kind` y los campos que pide esa clase, ni uno más. */
export type DatosDeCuenta =
  | { kind: "clabe"; clabe: string }
  | { kind: "address"; address: string; chain: Cadena };

/** POST /organization/{organizationId}/payment_account. Es la única petición que lee `Idempotency-Key`. */
export type CrearCuentaDePago =
  | {
      kind: "bank";
      label: string;
      country: string;
      currency: string;
      accountDetails: Extract<DatosDeCuenta, { kind: "clabe" }>;
      /** Titular y RFC, solo si Etherfuse no los tiene ya de la organización verificada. */
      registrationInfo?: { accountHolderName?: string; taxId?: string };
    }
  | {
      /** Una wallet no lleva país ni moneda. */
      kind: "wallet";
      label: string;
      accountDetails: Extract<DatosDeCuenta, { kind: "address" }>;
    };

/** @esquema RegistrationRejection */
export interface RechazoDeCuenta {
  code: RechazoDeRegistro;
  message: string;
}

/** Una dirección de un riel: si se puede usar y con qué topes. @esquema RailTransferDetails */
export interface DireccionDeRiel {
  isDefault: boolean;
  status: EstadoDeRuta;
  isUnderMaintenance: boolean;
  limitCurrency?: string;
  minAmount?: Decimal;
  minAmountUsd?: Decimal;
  maxAmount?: Decimal;
  maxAmountUsd?: Decimal;
  remainingDailyVolume?: Decimal;
  remainingDailyVolumeUsd?: Decimal;
  remaining30DayVolume?: Decimal;
  remaining30DayVolumeUsd?: Decimal;
  remaining30DayVolumeResetsAt?: FechaHora;
  rejection?: RechazoDeCuenta;
}

/** @esquema AccountRail */
export interface RielDeCuenta {
  /** Moneda del riel bancario; no viene en una wallet. */
  currency?: string;
  source: DireccionDeRiel | null;
  destination: DireccionDeRiel | null;
}

/** Datos públicos de la cuenta. La CLABE completa no se devuelve: solo sus últimos 4 dígitos. */
export type DetalleDeCuenta =
  | { kind: "wallet"; address: string }
  | { kind: "embeddedWallet"; address: string }
  | { kind: "bank"; identifierLastFour: string }
  | { kind: "virtualAccount"; clabe: string; bankName: string; beneficiaryName: string };

/** @esquema TermsDocumentLink */
export interface EnlaceDeTerminos {
  documentKey: string;
  displayName: string;
  url: string;
}

/** Pendiente del titular. SPEI no pide ninguno, según la guía de México. */
export type RequisitoDeCuenta = { kind: "termsAcceptance"; version: string; documentLinks: EnlaceDeTerminos[] };

/** Conversión automática de una cuenta virtual. No se usa en el sprint. @esquema PaymentAccountDefaultOrder */
export interface OrdenPorDefecto {
  destinationAccountId: Uuid;
  destinationAsset: string;
  destinationRail: Riel;
}

/** @esquema PaymentAccount */
export interface CuentaDePago {
  id: Uuid;
  kind: ClaseDeCuenta;
  status: EstadoDeCuenta;
  label: string;
  /** Una entrada por riel que la cuenta puede usar ("spei", "stellar"…); los demás no vienen. */
  rails: Partial<Record<Riel, RielDeCuenta>>;
  createdAt: FechaHora;
  details?: DetalleDeCuenta;
  requirements?: RequisitoDeCuenta[];
  defaultOrder?: OrdenPorDefecto;
  disabledBy?: QuienDeshabilito;
}

// ---------------------------------------------------------------------
// Cotización
// ---------------------------------------------------------------------

/** Referencia a una cuenta ya registrada. La forma `inline` existe en el esquema, pero la cotización la rechaza. */
export interface RefDeCuenta {
  type: "stored";
  id: Uuid;
}

/** POST /organization/{organizationId}/quote. @esquema CreateQuoteRequest */
export interface CrearCotizacion {
  source: RefDeCuenta;
  destination: RefDeCuenta;
  sourceAmount: Decimal;
  sourceAsset: string;
  destinationAsset: string;
  sourceRail?: Riel;
  destinationRail?: Riel;
  partnerFeeBpsOverride?: number;
}

/** @esquema Fee */
export interface Comision {
  type: TipoDeComision;
  amount: Decimal;
  /** Activo en que se cobra; puede no ser el mismo en todas las líneas. */
  asset: string;
  /** Siempre null en una cotización. */
  bps: number | null;
  payoutMonth?: string;
}

/** Vale 2 minutos. `quoteId` será el `id` de la orden. @esquema Quote */
export interface Cotizacion {
  quoteId: Uuid;
  sourceAmount: Decimal;
  /** Lo que recibe el destino, ya sin comisiones. */
  destinationAmount: Decimal;
  sourceAsset: string;
  destinationAsset: string;
  sourceRail: Riel;
  destinationRail: Riel;
  rateBeforeFees: Decimal;
  rateAfterFees: Decimal;
  /** Solo si hay cambio de moneda; en MXN → CETES no viene. */
  midMarketRate?: Decimal;
  feeBps: number;
  /** Total en el activo de origen, redondeado hacia abajo. */
  feeAmount: Decimal;
  /** Solo líneas mayores a cero. */
  fees: Comision[];
  createdAt: FechaHora;
  expiresAt: FechaHora;
}

// ---------------------------------------------------------------------
// Orden
// ---------------------------------------------------------------------

/** POST /organization/{organizationId}/order. Repetir el mismo `quoteId` devuelve la misma orden. @esquema CreateOrderRequest */
export interface CrearOrden {
  quoteId: Uuid;
  /** Hasta 255 caracteres. */
  memo?: string;
}

/** POST …/order/{id}/fiat_received (solo sandbox). @esquema SimulateFiatReceivedRequest */
export interface SimularDeposito {
  /** Hasta dos decimales. */
  amount: Decimal;
}

/** Un lado de la orden. @esquema OrderAmount */
export interface LadoDeOrden {
  paymentAccountId: Uuid;
  amount: Decimal;
  asset: string;
  rail: Riel;
  accountLabel: string;
  amountInFiat?: Decimal;
  /** Primeros y últimos 4 caracteres de la wallet; no viene en cuentas bancarias. */
  walletAddressPreview?: string;
}

/** A dónde se manda el dinero. En la rampa de entrada por SPEI llega la forma con `clabe`. */
export type DestinoDeFondeo = { expiresAt: FechaHora | null } & (
  | { clabe: string; bankName: string; recipientName: string }
  | { brCode: string }
  | { address: string; memo?: string; preparedTransaction?: { transaction: string; refreshAfter: FechaHora | null } }
  | { authorizationId: Uuid }
);

/** @esquema FundingInstructions */
export interface InstruccionesDeFondeo {
  rail: Riel;
  /** Referencia numérica del SPEI. Solo en `spei` y `pix`. */
  reference?: string;
  /** NO viene en la respuesta 201 de crear la orden: llega después, por webhook o con GET. */
  destination?: DestinoDeFondeo;
  /** Se lee de cada orden; la documentación pide no fijar la duración en el código. */
  fundingDeadline: FechaHora;
}

/** Transacción del reclamo, sin firmar. Se vence, y también si la wallet manda otra antes. @esquema PreparedClaimTransaction */
export interface ReclamoPreparado {
  /** Sobre de transacción (XDR en base64) que firma y envía la wallet del cliente. */
  transaction: string;
  expiresAt: FechaHora;
}

/** Lo que falta para que el cliente reciba el saldo reclamable. */
export interface InstruccionesDeReclamo {
  kind: "stellarClaimableBalance";
  balanceId: string;
  asset: string;
  amount: Decimal;
  claimant: string;
  expiresAt: FechaHora | null;
  /** Solo después de pedirlo con POST …/order/{id}/claim. */
  preparedTransaction?: ReclamoPreparado;
}

/** Un depósito que Etherfuse regresó porque no cuadraba. No cambia el estado de la orden. @esquema ReturnedDeposit */
export interface DepositoDevuelto {
  depositTransactionId: string;
  returnTransactionId: string | null;
  amount: Decimal;
  asset: string;
  returnedAt: FechaHora;
}

/** @esquema OrderFailure */
export interface FallaDeOrden {
  code: CodigoDeFalla;
  message: string;
}

/** Autorización de una wallet embebida. En el sprint no se usan: siempre debería venir null. @esquema OrderAuthorization */
export interface AutorizacionDeOrden {
  id: Uuid;
  reason: "funding" | "claim";
  method: { kind: "signature"; algorithm: "es256"; message: string };
  expiresAt: FechaHora;
}

/** @esquema Order */
export interface Orden {
  /** Igual al `quoteId` del que salió. */
  id: Uuid;
  organizationId: Uuid;
  status: EstadoDeOrden;
  memo: string | null;
  source: LadoDeOrden;
  destination: LadoDeOrden;
  fees: Comision[];
  midMarketRate?: Decimal;
  fundingInstructions: InstruccionesDeFondeo;
  fundingTransactionId?: string;
  fundingProviderReference?: string;
  fundingReference?: string;
  returnedDeposits: DepositoDevuelto[];
  /** Solo mientras está `claimable`. */
  claimInstructions: InstruccionesDeReclamo | null;
  authorization: AutorizacionDeOrden | null;
  /**
   * Hash de la entrega o, si fue saldo reclamable, el del reclamo del cliente. Puede ser null aunque la orden
   * esté `completed`: la documentación pide no leer ese null como «no entregado».
   */
  deliveryTransactionId: string | null;
  bankTrackingCode: string | null;
  payoutProviderReference?: string;
  payoutReference?: string;
  /** Solo en `failed`. */
  failure?: FallaDeOrden;
  /** Solo en `canceled`, y solo si se guardó el motivo. */
  cancelReason?: MotivoDeCancelacion;
  createdAt: FechaHora;
  updatedAt: FechaHora;
  fundedAt: FechaHora | null;
  completedAt: FechaHora | null;
  canceledAt: FechaHora | null;
}

// ---------------------------------------------------------------------
// Webhooks
// ---------------------------------------------------------------------

/** POST /webhook_subscription. @esquema CreateWebhookSubscriptionRequest */
export interface CrearSuscripcion {
  url: string;
  eventType: EventoDeWebhook;
}

/** Respuesta 201: la única vez que se ve el secreto (32 bytes en base64 URL-safe, con «=»). */
export interface SuscripcionCreada {
  id: Uuid;
  eventType: EventoDeWebhook;
  url: string;
  createdAt: FechaHora;
  updatedAt: FechaHora;
  secret: string;
}

/**
 * Evento orderUpdated. Se deduplica por `eventId` (un reintento trae el mismo) y puede llegar desordenado: la
 * orden se confirma con GET antes de cambiar nada. @esquema OrderUpdatedWebhook
 */
export interface EventoOrdenActualizada {
  event: "orderUpdated";
  eventId: Uuid;
  occurredAt: FechaHora;
  order: Orden;
}

// ---------------------------------------------------------------------
// Persona de prueba de KYC (solo sandbox)
// ---------------------------------------------------------------------

/** Quién es la persona de la organización cliente. @esquema UserInfo */
export interface DatosDeContacto {
  email: string;
  displayName: string;
}

/** POST /organization, para una organización cliente personal. */
export interface CrearOrganizacion {
  /** UUID propio: si se repite, responde 409 conflict y no crea otra. */
  id?: Uuid | null;
  accountType: TipoDeOrganizacion;
  displayName?: string | null;
  /**
   * Opcional en el OpenAPI, pero la guía de KYC por API pide el correo para el registro de verificación. El de la
   * persona de prueba sale de una variable de entorno: nunca se escribe en el repo.
   */
  userInfo?: DatosDeContacto | null;
}

/** @esquema Organization */
export interface Organizacion {
  id: Uuid;
  displayName: string;
  accountType: TipoDeOrganizacion;
  approvedAt: FechaHora | null;
  createdAt: FechaHora;
  updatedAt: FechaHora;
  partnerFeeDefaultBps: number | null;
  hasEarnings: boolean;
  payoutPaymentAccountId: Uuid | null;
  payoutAsset: string | null;
  payoutRail: Riel | null;
}

/** El país va en ISO alfa-3 ("MEX"), no "MX". México pide además `region` y `postalCode`. @esquema VerificationAddress */
export interface DomicilioDeKyc {
  street: string;
  city: string;
  country: string;
  buildingNumber?: string | null;
  flatNumber?: string | null;
  region?: string | null;
  postalCode?: string | null;
}

/** POST /organization/{organizationId}/verification. @esquema SubmitVerificationRequest */
export interface EnviarVerificacion {
  firstName: string;
  lastName: string;
  /** AAAA-MM-DD. */
  dateOfBirth: string;
  /** RFC de un cliente mexicano. */
  taxId: string;
  country: string;
  address: DomicilioDeKyc;
  additionalInfo?: { curp?: string | null };
}

/** POST /organization/{organizationId}/verification/questionnaire, cuestionario de ocupación. */
export interface EnviarOcupacion {
  type: "occupation";
  jobTitle: string;
  /** Un `code` de GET /verification/occupations. */
  industry: string;
}

/** Respuesta 202 de los dos envíos anteriores: aceptado, no aprobado. @esquema VerificationStatusResponse */
export interface EstadoDeVerificacion {
  organizationId: Uuid;
  status: EstadoDeKyc;
}

/** @esquema RequirementState */
export interface EstadoDelRequisito {
  type: RequisitoDeKyc;
  status: EstadoDeRequisito;
  requiresLaunch: boolean;
}

/** GET /organization/{organizationId}/kyc. @esquema Kyc */
export interface Kyc {
  organizationId: Uuid;
  status: EstadoDeKyc;
  currentRejectionReason: string | null;
  approvedAt: FechaHora | null;
  needsWork: boolean;
  userMessage: string | null;
  /** Solo con ?requirements=true y cuando ya se conocen los requisitos del país. */
  requirements?: EstadoDelRequisito[];
}

/** POST /organization/{organizationId}/kyc/simulate (solo sandbox). @esquema SimulateReviewRequest */
export interface SimularRevision {
  result: ResultadoSimulado;
  /** Solo con `denied`. */
  rejectType?: RechazoSimulado | null;
  rejectLabels?: string[] | null;
}
