/**
 * Tipos de las respuestas de /api/v1. Salen de las respuestas reales de la API (ver
 * /desarrolladores y /openapi.json). La API puede agregar campos nuevos sin aviso; nunca quita
 * ni renombra campos dentro de v1.
 */

/** Monto decimal en texto, por ejemplo "25.00". Nunca un número: así no se pierden centavos. */
export type DecimalString = string;
export type Asset = "USDC" | "XLM";
export type StellarNetwork = "testnet" | "mainnet";

/* ------------------------------------------------------------------ */
/* Verificación                                                        */
/* ------------------------------------------------------------------ */

export type EmailVerification = {
  ok: boolean;
  email: string;
  /** El mismo correo con el dominio en punycode (igual a `email` si ya era ASCII). null si la sintaxis no es válida. */
  emailAscii: string | null;
  checks: { syntax: boolean; mx: boolean; disposable: boolean; role: boolean };
  mx: string[];
  suggestion?: string | null;
};

export type ClabeVerification = {
  ok: boolean;
  clabe: string;
  bank?: { code: string; name: string } | null;
  plaza?: string;
  account?: string;
  checkDigit?: { expected: number; got: number };
};

export type RfcVerification = {
  ok: boolean;
  rfc: string;
  type?: "fisica" | "moral";
  checks: { format: boolean; date: boolean; checkDigit: boolean };
  birthOrIncorporation?: string | null;
};

export type CurpVerification = {
  ok: boolean;
  curp: string;
  checks: { format: boolean; date: boolean; state: boolean; checkDigit: boolean };
  data?: { birthdate: string; sex: string; state: string } | null;
};

export type StellarVerification = {
  ok: boolean;
  address: string;
  kind: "G" | "M" | "C" | null;
  valid: boolean;
  /** null si no se pudo saber: la red no respondió, contrato C en mainnet o el servidor agotó sus consultas a mainnet. */
  exists: boolean | null;
  network: StellarNetwork;
};

/* ------------------------------------------------------------------ */
/* Cotización                                                          */
/* ------------------------------------------------------------------ */

type QuoteSource = { source: string; at: string };

/**
 * Solo si se usó el último valor bueno guardado (hasta 10 min): las dos fuentes del tipo de cambio fallaron, o Horizon
 * mainnet falló o el servidor llegó a su tope de consultas. `ageSeconds` es su antigüedad.
 */
export type StaleMark = { stale?: true; ageSeconds?: number };

/** Tipo de cambio USD/MXN de la cotización. */
export type QuoteFx = QuoteSource & StaleMark & { usdMxn: number };

export type OnrampQuote = {
  ok: true;
  direction: "onramp";
  amountMxn: number;
  to: Asset;
  fx: QuoteFx;
  /**
   * Con to=USDC, GET /quote no consulta Horizon mainnet: xlmPerUsdc es el último precio que conoce el servidor
   * (informativo) o null.
   */
  dex: QuoteSource & StaleMark & { xlmPerUsdc: number | null };
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOut: number;
  expiresAt: string;
  live: boolean;
};

export type OfframpQuote = {
  ok: true;
  direction: "offramp";
  from: Asset;
  to: "MXN";
  amountIn: number;
  assetIn: Asset;
  fx: QuoteFx;
  /** Con USDC, xlmPerUsdc y usdcOut vienen en null (no hace falta el libro de órdenes). */
  dex: QuoteSource & StaleMark & { xlmPerUsdc: number | null; usdcOut: number | null };
  grossMxn: number;
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOutMxn: number;
  amountOut: number;
  limits: { minMxn: number; maxMxn: number; minIn: number; maxIn: number };
  expiresAt: string;
  live: boolean;
};

export type Quote = OnrampQuote | OfframpQuote;

/** Depósito: pesos → activo. `amount` en MXN. */
export type OnrampQuoteParams = { amount: DecimalString; to?: Asset | undefined; from?: "MXN" | undefined };
/** Retiro: activo → pesos. `amount` en el activo de origen. */
export type OfframpQuoteParams = { amount: DecimalString; from: Asset; to?: "MXN" | undefined };

/* ------------------------------------------------------------------ */
/* Red y estado                                                        */
/* ------------------------------------------------------------------ */

export type LedgerSnapshot =
  | { ok: true; ledger: number; closedAt: string; protocol: number; baseFeeStroops: number; baseReserveXlm: number }
  | { ok: false; error: string };

export type NetworkInfo = { mainnet: LedgerSnapshot; testnet: LedgerSnapshot; fetchedAt: string };

export type ServiceStatus = {
  ok: boolean;
  checkedAt: string;
  components: { id: string; name: string; ok: boolean; latencyMs: number | null; detail: string }[];
};

/* ------------------------------------------------------------------ */
/* Llaves y cuenta                                                     */
/* ------------------------------------------------------------------ */

export type TestLimits = {
  requestsPerMinute: number;
  webhookTestsPerMinute: number;
  keysPerHourPerIp: number;
  keyLifetimeDays: number;
};

export type KeyPair = {
  ok: true;
  mode: "test";
  app: string;
  /** sk_test_…: solo en tu servidor. No se vuelve a mostrar. */
  secretKey: string;
  /** pk_test_…: puede ir en el navegador (solo identifica tu app). */
  publishableKey: string;
  createdAt: string;
  expiresAt: string;
  limits: TestLimits;
  devSecret: boolean;
  warning: string;
  note: string;
};

export type Me = {
  ok: true;
  app: string;
  mode: "test";
  createdAt: string;
  expiresAt: string;
  revocable: boolean;
  limits: TestLimits;
};

/* ------------------------------------------------------------------ */
/* Webhooks                                                            */
/* ------------------------------------------------------------------ */

export type WebhookEventType =
  | "ramp.order.created"
  | "ramp.order.completed"
  | "verification.completed"
  | "payment.completed"
  | "claim.created"
  | (string & {});

export type WebhookSecret = {
  ok: true;
  app: string;
  mode: "test";
  /** whsec_…: guárdalo en una variable de entorno de tu servidor. */
  secret: string;
  scheme: string;
  headers: string[];
  toleranceSeconds: number;
  eventTypes: string[];
  note: string;
};

export type WebhookAttempt = {
  attempt: number;
  sentAt: string;
  status: number | null;
  ok: boolean;
  latencyMs: number;
  excerpt: string;
  error?: string;
};

export type WebhookTestResult = {
  ok: true;
  mode: "test";
  simulated: true;
  delivered: boolean;
  url: string;
  event: { id: string; type: WebhookEventType };
  /** El cuerpo exacto que se firmó y se envió. */
  payload: string;
  headers: Record<string, string>;
  attempts: WebhookAttempt[];
};

/** Evento que llega a tu receptor. `data` depende de `type`. */
export type WebhookEvent<D = Record<string, unknown>> = {
  type: WebhookEventType;
  timestamp: string;
  data: D & { app?: string; livemode?: boolean; simulated?: boolean; id?: string };
};

/* ------------------------------------------------------------------ */
/* Rampa de prueba (SPEI simulado, liquidación real en testnet)         */
/* ------------------------------------------------------------------ */

export type RampOrderStatus = "awaiting_deposit" | "sending" | "completed" | "expired";

export type RampSettlement =
  | {
      network: "testnet";
      real: true;
      asset: Asset;
      /** Monto entregado en testnet, como texto. */
      amount: DecimalString;
      hash: string;
      ledger: number;
      createdAt: string;
      memo: string;
      from: string;
      to: string;
      explorerUrl: string;
      note: string;
    }
  | {
      network: "testnet";
      real: true;
      from: string;
      fromExplorerUrl: string;
      caps: Record<Asset, number>;
      usdcIssuer: string;
      note: string;
      hash?: undefined;
    };

export type RampOrder = {
  ok: true;
  mode: "test";
  id: string;
  /** «expired» es definitivo: solo cuando pasó expiresAt y Horizon ya ingirió un ledger cerrado después. */
  status: RampOrderStatus;
  statusText: string;
  /**
   * true si simulateDeposit() todavía liquida la orden: solo en awaiting_deposit y antes de expiresAt. Pasado
   * expiresAt, la orden sigue en awaiting_deposit con depositAccepted: false hasta que Horizon confirma que no hay pago.
   */
  depositAccepted: boolean;
  createdAt: string;
  expiresAt: string;
  amountMxn: number;
  feesMxn: number;
  asset: Asset;
  amountOut: number;
  destination: string;
  memo: string;
  /** Datos SPEI SIMULADOS: la CLABE no existe. No transfieras dinero. */
  payment: {
    simulated: true;
    rail: "spei";
    clabe: string;
    reference: string;
    beneficiary: string;
    amountMxn: number;
    note: string;
    /** "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI". */
    clabeNote?: string;
  };
  /** Solo si la orden se creó con webhookUrl. */
  webhookUrl?: string;
  /** Solo en simulateDeposit() de una orden con webhookUrl, la primera vez que se liquida: ramp.order.completed programado. */
  webhook?: { id?: string; type?: "ramp.order.completed"; url: string; scheduled: boolean; note?: string; error?: string };
  settlement: RampSettlement;
  spei?: { simulated: true; receivedAt?: string };
  /** true si la liquidación ya existía (un reintento no paga dos veces). */
  reused?: boolean;
};

export type CreatedRampOrder = RampOrder & {
  /** ord_…: guárdalo; sin base de datos, es la única forma de consultar o liquidar la orden. */
  token: string;
  quote: {
    fx: QuoteFx;
    /** POST /ramp/orders sí consulta el DEX; con USDC, xlmPerUsdc es null solo si el DEX falló. */
    dex: QuoteSource & StaleMark & { xlmPerUsdc: number | null };
    fees: { mongliBps: number; fxBps: number; totalMxn: number };
    amountOut: number;
    live: boolean;
  };
  links: { status: string; simulateDeposit: string };
  warning: string;
};

export type CreateRampOrderParams = {
  /** Pesos como texto con hasta 2 decimales, por ejemplo "500" o "500.00" (50 a 20,000). */
  amountMxn: DecimalString;
  /** Por omisión USDC. Sin trustline al USDC de prueba de Circle, llega XLM de prueba. */
  asset?: Asset | undefined;
  /** Cuenta G… que ya exista en la testnet de Stellar. */
  destination: string;
  /**
   * URL https (hasta 320 caracteres ya codificada) que recibe ramp.order.completed al liquidar, firmado con tu whsec_.
   * Necesita tu sk_test_ (new Mongli({ apiKey })): el SDK la manda solo cuando pasas webhookUrl.
   */
  webhookUrl?: string | undefined;
};

/** Datos de ramp.order.completed (mismo cuerpo en el ejemplo de webhooks.test() y en el evento real). */
export type RampOrderEventData = {
  object: "ramp_order";
  id: string;
  direction: "onramp";
  status: "awaiting_deposit" | "completed";
  /** true = evento de ejemplo (webhooks.test()); false = liquidación real en testnet. */
  simulated: boolean;
  /** El SPEI de la beta siempre es simulado. */
  simulatedDeposit: true;
  source: { amount: DecimalString; currency: "MXN"; rail: "spei"; simulated: true };
  destination: { amount: DecimalString; asset: Asset; network: "stellar-testnet"; address: string };
  createdAt: string;
  completedAt?: string;
  memo?: string;
  settlement: { hash: string; ledger: number | null; explorerUrl: string; from: string; to: string } | null;
};

/** GET /api/v1/evidence: rampa, pagos y saldos reclamables reales en testnet, leídos de Horizon. */
export type AllEvidence = {
  ok: true;
  network: "testnet";
  account: string;
  counts: { ramp: number; payment: number; claim: number; total: number };
  items: {
    type: "ramp" | "payment" | "claim";
    id: string | null;
    hash: string;
    at: string;
    asset: Asset;
    amount: DecimalString;
    destination: string;
    explorerUrl: string;
  }[];
  fetchedAt: string;
  /** true = la historia es más larga de lo que se revisó: los conteos son un mínimo. */
  truncated?: boolean;
  scanned?: number;
  explorerAccountUrl?: string;
};

export type RampEvidence = {
  ok: true;
  account: string;
  network: "testnet";
  horizon: string;
  explorerAccountUrl: string;
  total: number;
  complete: boolean;
  scanned: number;
  totals: Record<Asset, DecimalString>;
  items: {
    orderId: string;
    memo: string;
    hash: string;
    ledger: number;
    createdAt: string;
    to: string;
    asset: Asset;
    amount: DecimalString;
    sourceAmountXlm: DecimalString | null;
    explorerUrl: string;
  }[];
  updatedAt: string;
};

/* ------------------------------------------------------------------ */
/* Pagos y saldos reclamables (reales en testnet)                       */
/* ------------------------------------------------------------------ */

export type CreatePaymentParams = {
  /** Cuenta G… de la testnet de Stellar. Si no existe y el activo es XLM, el pago la crea (mínimo 1 XLM). */
  destination: string;
  asset: Asset;
  /** Monto como texto, por ejemplo "2.50" (hasta 7 decimales; tope de la beta: 10 XLM o 10 USDC por pago). */
  amount: DecimalString;
  /** URL https que recibe el evento payment.completed, firmado con tu whsec_. */
  webhookUrl?: string | undefined;
};

export type CreateClaimParams = {
  /** Cuenta G… que podrá reclamar el saldo (puede no existir todavía en testnet). */
  destination: string;
  asset: Asset;
  /** Monto como texto, por ejemplo "5.00" (hasta 7 decimales). */
  amount: DecimalString;
  /** Días para reclamarlo, de 1 a 30 (por omisión 7). Después solo Mongli.mou lo puede recuperar. */
  expiresInDays?: number | undefined;
  /** URL https que recibe el evento claim.created, firmado con tu whsec_. */
  webhookUrl?: string | undefined;
};

/** Aviso del webhook programado al crear el movimiento (solo si mandaste webhookUrl). */
export type ScheduledWebhook = { id: string; type: WebhookEventType; url: string; scheduled: true; note: string };

type MovementBase = {
  ok: true;
  mode: "test";
  network: "testnet";
  /** true: movimiento real en la testnet de Stellar (sin valor). */
  real: true;
  asset: Asset;
  amount: DecimalString;
  destination: string;
  from: string;
  hash: string;
  ledger: number | null;
  createdAt: string;
  explorerUrl: string;
  note: string;
  webhook?: ScheduledWebhook;
  /**
   * Lo agrega el SDK: true si el servidor respondió con Idempotent-Replayed (la misma
   * Idempotency-Key ya había movido el dinero y no se volvió a mover). Solo en create().
   */
  replayed?: boolean;
};

export type Payment = MovementBase & {
  object: "payment";
  /** pay_ + 64 caracteres hexadecimales (el hash de la transacción). */
  id: string;
  status: "completed";
  operation: "payment" | "create_account" | "path_payment_strict_receive";
};

export type ClaimStatus = "pending" | "expired" | "claimed" | "reclaimed";

export type Claim = MovementBase & {
  object: "claim";
  /** clm_ + 64 caracteres hexadecimales. */
  id: string;
  status: ClaimStatus;
  statusText: string;
  /** Id del saldo reclamable en Stellar. */
  balanceId: string | null;
  expiresInDays: number | null;
  expiresAt: string | null;
  claimedAt: string | null;
  claimHash: string | null;
  claimExplorerUrl: string | null;
  /** Página pública para reclamarlo, en inglés (relativa al sitio). */
  claimPage: string;
  /** La misma página en español. */
  claimPageEs?: string;
};

/* ------------------------------------------------------------------ */
/* Patrocinador de comisiones (/sponsor)                               */
/* ------------------------------------------------------------------ */

/** `{ func, auth }` en XDR base64: lo mismo que smart-account-kit le manda a un relayer. */
export type SponsorSubmitParams = {
  /** Función de host (invokeContract o createContractV2), XDR base64. */
  func: string;
  /** Autorizaciones ya firmadas (1 a 8), XDR base64. */
  auth: string[];
};

export type SponsoredTransaction = {
  success: true;
  network: "testnet";
  hash: string;
  /** "pending": ya se envió pero aún no se confirma; sondea el hash en el RPC. */
  status: "confirmed" | "pending";
  ledger?: number;
  kind: "deploy" | "transfer";
  /** Wallet a la que se le cuenta el límite diario. */
  wallet: string;
  /** "XLM" o "USDC" en una transferencia. */
  token?: string;
  /** Comisión que pagó la cuenta patrocinadora, en stroops (texto). */
  feeStroops: string;
  /** Cuenta G que pagó la comisión. */
  sponsor: string;
};

/** GET /api/v1/sponsor. Un servidor sin configurar responde 503 not_configured (MongliError), no available: false. */
export type SponsorInfo = {
  network: "testnet";
  available: boolean;
  sponsor: string | null;
  protocol: string;
  sponsors: Array<
    /** verifiers: contratos verificadores WebAuthn aceptados para los firmantes de la wallet. */
    | { kind: "deploy"; description: string; accountWasmHashes: string[]; verifiers: string[] }
    | { kind: "transfer"; description: string; tokens: Array<{ symbol: string; contract: string }> }
  >;
  limits: {
    /** Comisión máxima por transacción, en XLM de prueba (1). */
    maxFeeXlm: number;
    /** Topes de recursos de la simulación: instrucciones de CPU, bytes escritos y entradas del ledger. */
    maxInstructions: number;
    maxWriteBytes: number;
    maxFootprintEntries: number;
    perWalletPerDay: number;
    perIpPerHour: number;
    globalPerDay: number;
  };
};
