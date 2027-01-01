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

/** Cotización del sandbox de Etherfuse: quote({ amount, provider: "etherfuse_sandbox" }). */
export type EtherfuseQuote = {
  ok: true;
  direction: "onramp";
  provider: "etherfuse_sandbox";
  amountMxn: number;
  to: "USDC";
  fx: QuoteSource & { usdMxn: number };
  fees: EtherfuseFees;
  amountOut: number;
  expiresAt: string;
  live: boolean;
};

/** Comisión que cobra el sandbox de Etherfuse. */
export type EtherfuseFees = { etherfuseBps: number; totalMxn: number };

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

export type Quote = OnrampQuote | EtherfuseQuote | OfframpQuote;

/** Depósito: pesos → activo. `amount` en MXN. */
export type OnrampQuoteParams = { amount: DecimalString; to?: Asset | undefined; from?: "MXN" | undefined; provider?: "self_test" | undefined };
/** Depósito a USDC con el precio y la comisión del sandbox de Etherfuse (de 50 a 500 MXN). */
export type EtherfuseQuoteParams = { amount: DecimalString; to?: "USDC" | undefined; from?: "MXN" | undefined; provider: "etherfuse_sandbox" };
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
  | "ramp.order.funded"
  | "ramp.order.completed"
  | "ramp.order.failed"
  | "ramp.order.expired"
  | "ramp.order.refunded"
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

/** Un evento ramp.order.* que mandamos, o que vamos a mandar, a la webhookUrl de una orden. */
export type WebhookDelivery = {
  /** El webhook-id que recibe tu app, el mismo en cada intento. */
  id: string;
  type: WebhookEventType;
  /** Id de la orden. */
  order: string;
  url: string;
  /** failed = ya no habrá más intentos. */
  status: "pending" | "delivered" | "failed";
  createdAt: string;
  deliveredAt: string | null;
  /** null si ya se entregó o ya no habrá más intentos. */
  nextAttemptAt: string | null;
  attempts: { attempt: number; sentAt: string; /** null = no hubo respuesta. */ status: number | null; ok: boolean; error?: string }[];
};

export type WebhookDeliveries = {
  ok: true;
  mode: "test";
  app: string;
  /** Hasta 50, del más reciente al más viejo. */
  deliveries: WebhookDelivery[];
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

/** Quién procesa la orden: el sandbox de Etherfuse o la cuenta de testnet de Mongli.mou. */
export type RampProvider = "etherfuse_sandbox" | "self_test";

/** `failed` y `refunded` solo salen en órdenes de Etherfuse. */
export type RampOrderStatus = "awaiting_deposit" | "sending" | "completed" | "expired" | "failed" | "refunded";

/** Liquidación de una orden `self_test`: paga la cuenta de Mongli.mou. */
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

/** Entrega de una orden de Etherfuse. Trae `hash` cuando Etherfuse ya entregó el USDC. */
export type EtherfuseSettlement = {
  network: "testnet";
  real: true;
  asset: "USDC";
  usdcIssuer: string;
  to: string;
  note: string;
} & (
  | {
      amount: DecimalString;
      hash: string;
      /** null (igual que createdAt, from y signedByEtherfuse) = Horizon todavía no muestra la transacción. */
      ledger: number | null;
      createdAt: string | null;
      from: string | null;
      /** true = la cuenta de fondeo de Etherfuse firmó la transacción. */
      signedByEtherfuse: boolean | null;
      explorerUrl: string;
    }
  | { amount?: DecimalString; hash?: undefined }
);

type RampOrderBase = {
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
  spei?: { simulated: true; receivedAt?: string };
  /** true si el depósito ya estaba hecho (un reintento no paga dos veces). */
  reused?: boolean;
};

/** Orden que paga la cuenta de testnet de Mongli.mou. */
export type SelfTestRampOrder = RampOrderBase & {
  provider: "self_test";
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
};

/** Orden que cotiza, procesa y entrega el sandbox de Etherfuse. */
export type EtherfuseRampOrder = RampOrderBase & {
  provider: "etherfuse_sandbox";
  asset: "USDC";
  /** La misma orden en Etherfuse y su estado allá, tal cual lo reporta. */
  providerOrderId: string;
  providerStatus: string;
  /** Solo si `status` es "failed": el motivo que dio Etherfuse. */
  failureCode?: string;
  /** Datos SPEI del sandbox. Los que Etherfuse no dio vienen en null. No transfieras dinero. */
  payment: {
    simulated: true;
    rail: "spei";
    clabe: string | null;
    reference: string | null;
    bankName: string | null;
    beneficiary: string | null;
    amountMxn: number;
    note: string;
  };
  settlement: EtherfuseSettlement;
  /** Solo en cancel(): true = Etherfuse recibió la cancelación; el estado cambia unos segundos después. */
  cancelRequested?: boolean;
};

/** `provider` dice cuál de las dos es. */
export type RampOrder = EtherfuseRampOrder | SelfTestRampOrder;

export type CreatedRampOrder = {
  /** ord_…: guárdalo; es la única forma de consultar o liquidar la orden. */
  token: string;
  /** Lo agrega el SDK: true si esa Idempotency-Key ya había creado la orden y es la misma. */
  replayed?: boolean;
  links: { status: string; simulateDeposit: string };
  warning: string;
} & (
  /** En `dex`, xlmPerUsdc es null solo si la orden es en USDC y el DEX falló. */
  | (SelfTestRampOrder & { quote: Pick<OnrampQuote, "fx" | "dex" | "fees" | "amountOut" | "live"> })
  | (EtherfuseRampOrder & { quote: Pick<EtherfuseQuote, "fx" | "fees" | "amountOut" | "live"> })
);

export type CreateRampOrderParams = {
  /** Pesos como texto con hasta 2 decimales, por ejemplo "200" o "200.00". De 50 a 500 con Etherfuse; hasta 20,000 con self_test. */
  amountMxn: DecimalString;
  /** Por omisión USDC. */
  asset?: Asset | undefined;
  /**
   * Cuenta G… que ya exista en la testnet de Stellar. Para Etherfuse, además con trustline al USDC de prueba de Circle y
   * registrada con `ramp.wallets.register()`. Con self_test y sin trustline, llega XLM de prueba.
   */
  destination: string;
  /**
   * Si no lo pasas decide la API: el USDC lo entrega el sandbox de Etherfuse (necesita tu sk_test_) y el XLM lo paga la
   * cuenta de Mongli.mou. Con "self_test", esa cuenta paga también el USDC.
   */
  provider?: RampProvider | undefined;
  /**
   * URL https (hasta 320 caracteres ya codificada) que recibe los eventos ramp.order.* cuando la orden cambia: funded,
   * completed, failed, expired y refunded, firmados con tu whsec_. Si no contesta 2xx se reintenta durante unos 3 días
   * (`webhooks.deliveries()` muestra cada intento).
   * Necesita tu sk_test_ (new Mongli({ apiKey })): el SDK la manda solo cuando pasas webhookUrl.
   */
  webhookUrl?: string | undefined;
};

export type RegisterRampWalletParams = {
  /** Cuenta G… solo de testnet, con trustline al USDC de prueba de Circle. */
  address: string;
  /** Firma SEP-53 en base64 de `walletProofText(address)`, hecha con la llave de esa wallet. La llave nunca se manda. */
  signature: string;
};

export type RegisteredRampWallet = {
  ok: true;
  mode: "test";
  provider: "etherfuse_sandbox";
  network: "testnet";
  address: string;
  registered: true;
  /** false = Etherfuse todavía la está revisando: espera unos segundos y vuelve a registrarla para ver si ya está lista. */
  ready: boolean;
  /** true = ya estaba registrada. */
  reused: boolean;
};

/** Datos de ramp.order.* (mismo cuerpo en el ejemplo de webhooks.test() y en el evento real). */
export type RampOrderEventData = {
  object: "ramp_order";
  id: string;
  direction: "onramp";
  /** El de la orden cuando ocurrió el evento, con los nombres de `ramp.orders.get()`. */
  status: RampOrderStatus;
  /** true = evento de ejemplo (webhooks.test()); false = una orden real en testnet. */
  simulated: boolean;
  /** El SPEI de la beta siempre es simulado. */
  simulatedDeposit: true;
  source: { amount: DecimalString; currency: "MXN"; rail: "spei"; simulated: true };
  destination: { amount: DecimalString; asset: Asset; network: "stellar-testnet"; address: string };
  createdAt: string;
  completedAt?: string;
  memo?: string;
  /** Solo en ramp.order.failed. */
  failureCode?: string;
  /** Solo en ramp.order.completed. `ledger` y `from` son null si el evento salió antes de leer la transacción en Horizon. */
  settlement: { hash: string; ledger: number | null; explorerUrl: string; from: string | null; to: string } | null;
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
  /** Órdenes que entregó el sandbox de Etherfuse: no salen de `account`. null = sin llave de Etherfuse o no respondió. */
  etherfuse?: EtherfuseEvidence | null;
};

export type EtherfuseEvidenceItem = {
  /** onr_test_… */
  id: string;
  providerOrderId: string;
  at: string;
  amountMxn: DecimalString;
  amountUsdc: DecimalString;
  /** Primeras y últimas letras de la wallet, como las da Etherfuse. */
  destination: string | null;
  hash: string;
  ledger: number | null;
  /** true = la firmó Etherfuse; false = la transacción no es suya; null = Horizon todavía no la muestra. */
  verified: boolean | null;
  explorerUrl: string;
};

export type EtherfuseEvidence = {
  provider: "etherfuse_sandbox";
  /** Qué órdenes cuentan: creadas desde `from` y antes de `to`, de `minMxn` a `maxMxn`. */
  window: { from: string; to: string; minMxn: number; maxMxn: number };
  /** completed: según Etherfuse. verified: además, su entrega se revisó en Horizon. outside: completadas que no cuentan. */
  counts: { created: number; completed: number; verified: number; outside: number };
  items: EtherfuseEvidenceItem[];
  /** Completadas que no cuentan, por su fecha o su monto: las 50 más recientes. */
  outside: EtherfuseEvidenceItem[];
  fetchedAt: string;
  truncated: boolean;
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
