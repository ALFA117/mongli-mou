/* Genera public/openapi.json a partir de spec.ts.
   Uso (desde la raíz): pnpm exec tsx src/components/devdocs/generate-openapi.ts */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ENDPOINTS, API_BASE, GROUPS, type ErrorSpec } from "./spec";

const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const nullable = (s: object) => ({ oneOf: [s, { type: "null" }] });

const NetworkSide = {
  oneOf: [
    {
      type: "object",
      required: ["ok", "ledger", "closedAt", "protocol", "baseFeeStroops", "baseReserveXlm"],
      properties: {
        ok: { const: true },
        ledger: { type: "integer" },
        closedAt: { type: "string", format: "date-time" },
        protocol: { type: "integer" },
        baseFeeStroops: { type: "integer" },
        baseReserveXlm: { type: "number" },
      },
    },
    { type: "object", required: ["ok", "error"], properties: { ok: { const: false }, error: { type: "string" } } },
  ],
};

const schemas: Record<string, object> = {
  Error: {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", pattern: "^[a-z0-9_]+$", examples: ["invalid_json", "missing_clabe", "rate_limited", "fx_unavailable"] },
          message: { type: "string", description: "Texto en español para mostrar o registrar." },
        },
      },
    },
  },
  VerifyEmailResponse: {
    type: "object",
    required: ["ok", "email", "checks", "mx", "suggestion"],
    properties: {
      ok: { type: "boolean" },
      email: { type: "string" },
      checks: {
        type: "object",
        required: ["syntax", "mx", "disposable", "role"],
        properties: { syntax: { type: "boolean" }, mx: { type: "boolean" }, disposable: { type: "boolean" }, role: { type: "boolean" } },
      },
      mx: { type: "array", items: { type: "string" } },
      suggestion: nullable({ type: "string" }),
    },
  },
  VerifyClabeResponse: {
    type: "object",
    required: ["ok", "clabe", "bank", "plaza", "account", "checkDigit"],
    properties: {
      ok: { type: "boolean" },
      clabe: { type: "string" },
      bank: nullable({ type: "object", required: ["code", "name"], properties: { code: { type: "string" }, name: { type: "string" } } }),
      plaza: { type: "string" },
      account: { type: "string" },
      checkDigit: { type: "object", required: ["expected", "got"], properties: { expected: { type: "integer" }, got: { type: "integer" } } },
    },
  },
  VerifyRfcResponse: {
    type: "object",
    required: ["ok", "rfc", "type", "checks", "birthOrIncorporation"],
    properties: {
      ok: { type: "boolean" },
      rfc: { type: "string" },
      type: { enum: ["fisica", "moral", null] },
      checks: {
        type: "object",
        required: ["format", "date", "checkDigit"],
        properties: { format: { type: "boolean" }, date: { type: "boolean" }, checkDigit: { type: "boolean" } },
      },
      birthOrIncorporation: nullable({ type: "string", format: "date" }),
    },
  },
  VerifyCurpResponse: {
    type: "object",
    required: ["ok", "curp", "checks", "data"],
    properties: {
      ok: { type: "boolean" },
      curp: { type: "string" },
      checks: {
        type: "object",
        required: ["format", "date", "state", "checkDigit"],
        properties: { format: { type: "boolean" }, date: { type: "boolean" }, state: { type: "boolean" }, checkDigit: { type: "boolean" } },
      },
      data: {
        type: "object",
        required: ["birthdate", "sex", "state"],
        properties: {
          birthdate: nullable({ type: "string", format: "date" }),
          sex: { enum: ["H", "M", "X", null] },
          state: nullable({ type: "string" }),
        },
      },
    },
  },
  VerifyStellarResponse: {
    type: "object",
    required: ["ok", "address", "kind", "valid", "exists", "network"],
    properties: {
      ok: { type: "boolean" },
      address: { type: "string" },
      kind: { enum: ["G", "C", "M", null] },
      valid: { type: "boolean" },
      exists: { type: ["boolean", "null"] },
      network: { enum: ["testnet", "mainnet"] },
    },
  },
  NetworkSide,
  NetworkResponse: {
    type: "object",
    required: ["mainnet", "testnet", "fetchedAt"],
    properties: { mainnet: ref("NetworkSide"), testnet: ref("NetworkSide"), fetchedAt: { type: "string", format: "date-time" } },
  },
  QuoteResponse: {
    oneOf: [ref("OnrampQuote"), ref("OfframpQuote")],
    discriminator: { propertyName: "direction" },
  },
  Fx: {
    type: "object",
    required: ["usdMxn", "source", "at"],
    properties: { usdMxn: { type: "number" }, source: { type: "string" }, at: { type: "string", format: "date-time" } },
  },
  Fees: {
    type: "object",
    required: ["mongliBps", "fxBps", "totalMxn"],
    properties: { mongliBps: { const: 50 }, fxBps: { const: 20 }, totalMxn: { type: "number" } },
  },
  OnrampQuote: {
    type: "object",
    required: ["ok", "direction", "amountMxn", "to", "fx", "dex", "fees", "amountOut", "expiresAt", "live"],
    properties: {
      ok: { type: "boolean" },
      direction: { const: "onramp" },
      amountMxn: { type: "number" },
      to: { enum: ["USDC", "XLM"] },
      fx: ref("Fx"),
      dex: {
        type: "object",
        required: ["xlmPerUsdc", "source", "at"],
        properties: {
          xlmPerUsdc: { type: ["number", "null"] },
          source: { const: "Horizon mainnet (SDEX)" },
          at: { type: "string", format: "date-time" },
        },
      },
      fees: ref("Fees"),
      amountOut: { type: "number" },
      expiresAt: { type: "string", format: "date-time" },
      live: { const: true },
      warnings: { type: "array", items: { type: "string" }, description: "Solo si mandaste parámetros que /quote no usa (por ejemplo direction o asset)." },
    },
  },
  OfframpQuote: {
    type: "object",
    required: ["ok", "direction", "from", "to", "amountIn", "assetIn", "fx", "dex", "grossMxn", "fees", "amountOutMxn", "amountOut", "limits", "expiresAt", "live"],
    properties: {
      ok: { type: "boolean" },
      direction: { const: "offramp" },
      from: { enum: ["USDC", "XLM"] },
      to: { const: "MXN" },
      amountIn: { type: "number", description: "Monto en el activo de origen." },
      assetIn: { enum: ["USDC", "XLM"] },
      fx: ref("Fx"),
      dex: {
        type: "object",
        required: ["xlmPerUsdc", "usdcOut", "source", "at"],
        description: "Con USDC, xlmPerUsdc y usdcOut vienen en null.",
        properties: {
          xlmPerUsdc: { type: ["number", "null"] },
          usdcOut: { type: ["number", "null"] },
          source: { const: "Horizon mainnet (SDEX)" },
          at: { type: "string", format: "date-time" },
        },
      },
      grossMxn: { type: "number", description: "Valor en pesos antes de comisiones." },
      fees: ref("Fees"),
      amountOutMxn: { type: "number", description: "Pesos que recibirías." },
      amountOut: { type: "number", description: "Igual a amountOutMxn." },
      limits: {
        type: "object",
        required: ["minMxn", "maxMxn", "minIn", "maxIn"],
        properties: { minMxn: { type: "number" }, maxMxn: { type: "number" }, minIn: { type: "number" }, maxIn: { type: "number" } },
      },
      expiresAt: { type: "string", format: "date-time" },
      live: { const: true },
      warnings: { type: "array", items: { type: "string" }, description: "Solo si mandaste parámetros que el retiro no usa (por ejemplo amountMxn)." },
    },
  },
  TestLimits: {
    type: "object",
    required: ["requestsPerMinute", "webhookTestsPerMinute", "keysPerHourPerIp", "keyLifetimeDays"],
    properties: {
      requestsPerMinute: { type: "integer" },
      webhookTestsPerMinute: { type: "integer" },
      keysPerHourPerIp: { type: "integer" },
      keyLifetimeDays: { type: "integer" },
    },
  },
  KeysResponse: {
    type: "object",
    required: ["ok", "mode", "app", "secretKey", "publishableKey", "createdAt", "expiresAt", "limits", "devSecret", "warning", "note"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      app: { type: "string", pattern: "^app_[A-Za-z0-9]{8,40}$" },
      secretKey: { type: "string", pattern: "^sk_test_" },
      publishableKey: { type: "string", pattern: "^pk_test_" },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time" },
      limits: ref("TestLimits"),
      devSecret: { type: "boolean", description: "true solo en un servidor local sin MONGLI_KEY_SECRET." },
      warning: { type: "string" },
      note: { type: "string" },
    },
  },
  MeResponse: {
    type: "object",
    required: ["ok", "app", "mode", "createdAt", "expiresAt", "revocable", "limits"],
    properties: {
      ok: { const: true },
      app: { type: "string" },
      mode: { const: "test" },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time" },
      revocable: { const: false },
      limits: ref("TestLimits"),
    },
  },
  WebhookSecretResponse: {
    type: "object",
    required: ["ok", "app", "mode", "secret", "scheme", "headers", "toleranceSeconds", "eventTypes", "note"],
    properties: {
      ok: { const: true },
      app: { type: "string" },
      mode: { const: "test" },
      secret: { type: "string", pattern: "^whsec_" },
      scheme: { type: "string" },
      headers: { type: "array", items: { type: "string" } },
      toleranceSeconds: { type: "integer" },
      eventTypes: { type: "array", items: { enum: ["ramp.order.created", "ramp.order.completed", "verification.completed"] } },
      note: { type: "string" },
    },
  },
  WebhookTestResponse: {
    type: "object",
    required: ["ok", "mode", "simulated", "delivered", "url", "event", "payload", "headers", "attempts"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      simulated: { const: true },
      delivered: { type: "boolean" },
      url: { type: "string", format: "uri" },
      event: { type: "object", required: ["id", "type"], properties: { id: { type: "string" }, type: { type: "string" } } },
      payload: { type: "string", description: "Cuerpo exacto que se firmó y envió." },
      headers: { type: "object", additionalProperties: { type: "string" } },
      attempts: {
        type: "array",
        items: {
          type: "object",
          required: ["attempt", "sentAt", "status", "ok", "latencyMs", "excerpt"],
          properties: {
            attempt: { type: "integer" },
            sentAt: { type: "string", format: "date-time" },
            status: { type: ["integer", "null"] },
            ok: { type: "boolean" },
            latencyMs: { type: "integer" },
            excerpt: { type: "string", description: "Hasta 300 bytes de lo que respondió tu servidor." },
            error: { type: "string" },
          },
        },
      },
    },
  },
  StatusResponse: {
    type: "object",
    required: ["ok", "checkedAt", "components"],
    properties: {
      ok: { type: "boolean" },
      checkedAt: { type: "string", format: "date-time" },
      components: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "name", "ok", "latencyMs", "detail"],
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            ok: { type: "boolean" },
            latencyMs: { type: ["integer", "null"] },
            detail: { type: "string" },
          },
        },
      },
    },
  },
  RampOrderResponse: {
    type: "object",
    description: "Orden de prueba. Mismo cuerpo en POST /ramp/orders, GET /ramp/orders/{id} y POST …/simulate-deposit (cada uno agrega sus campos).",
    required: ["ok", "mode", "id", "status", "statusText", "createdAt", "expiresAt", "amountMxn", "feesMxn", "asset", "amountOut", "destination", "memo", "payment", "settlement"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      id: ref("OrderId"),
      status: { enum: ["awaiting_deposit", "sending", "completed", "expired"], description: "Mismos nombres que ramp_orders.status." },
      statusText: { type: "string" },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time", description: "25 minutos después de crearla: hasta entonces se puede simular el depósito." },
      amountMxn: { type: "number" },
      feesMxn: { type: "number" },
      asset: { enum: ["USDC", "XLM"], description: "Activo que pediste (puede llegar XLM de prueba si no hay trustline a USDC)." },
      amountOut: { type: "number", description: "Lo que dijo la cotización real." },
      destination: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      memo: { type: "string", pattern: "^mongli:onr_test_[a-z2-9]{12}$" },
      payment: {
        type: "object",
        description: "Datos de pago SPEI SIMULADOS: la CLABE no existe.",
        required: ["simulated", "rail", "clabe", "reference", "beneficiary", "amountMxn", "note"],
        properties: {
          simulated: { const: true },
          rail: { const: "spei" },
          clabe: { type: "string", pattern: "^[0-9]{18}$" },
          reference: { type: "string", pattern: "^[0-9]{7}$" },
          beneficiary: { type: "string" },
          amountMxn: { type: "number" },
          note: { type: "string" },
          clabeNote: { const: "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI" },
        },
      },
      webhookUrl: { type: "string", format: "uri", description: "Solo si la orden se creó con webhookUrl (y sk_test)." },
      webhook: {
        type: "object",
        description: "Solo en POST …/simulate-deposit de una orden con webhookUrl, la primera vez que se liquida: ramp.order.completed programado.",
        properties: {
          id: { type: "string", pattern: "^msg_" },
          type: { const: "ramp.order.completed" },
          url: { type: "string" },
          scheduled: { type: "boolean" },
          note: { type: "string" },
          error: { type: "string", description: "Solo si no se pudo programar (la liquidación ya salió de todos modos)." },
        },
      },
      settlement: { oneOf: [ref("RampSettlement"), ref("RampSettlementPlan")] },
      token: { type: "string", pattern: "^ord_", description: "Solo en POST /ramp/orders. Guárdalo: es la única forma de consultar o liquidar la orden." },
      quote: { type: "object", description: "Solo en POST /ramp/orders: fx, dex, fees y amountOut de la cotización usada." },
      links: {
        type: "object",
        description: "Solo en POST /ramp/orders.",
        required: ["status", "simulateDeposit"],
        properties: { status: { type: "string" }, simulateDeposit: { type: "string" } },
      },
      warning: { type: "string" },
      spei: {
        type: "object",
        description: "Solo en POST …/simulate-deposit.",
        required: ["simulated"],
        properties: { simulated: { const: true }, receivedAt: { type: "string", format: "date-time", description: "Falta cuando reused es true." } },
      },
      reused: { type: "boolean", description: "Solo en POST …/simulate-deposit: true si devolvimos un pago que ya existía (no se pagó dos veces)." },
    },
  },
  OrderId: { type: "string", pattern: "^onr_test_[a-z2-9]{12}$", examples: ["onr_test_aqgdrf2b7zqf"] },
  PaymentId: {
    type: "string",
    pattern: "^pay_[0-9a-f]{64}$",
    description: "pay_ + el hash de la transacción en testnet.",
    examples: ["pay_d8e2437d85ce5ba1416d0ee7a091ac2f670e05916e95e6ecd68b3b4d9604a794"],
  },
  ClaimId: {
    type: "string",
    pattern: "^clm_[0-9a-f]{64}$",
    description: "clm_ + el hash de la transacción que creó el saldo reclamable.",
    examples: ["clm_02110fa0fa40868dd645a1dbcb71737c687c390137be2b3b10ecb69843facd2a"],
  },
  PaymentResponse: {
    type: "object",
    description: "Pago real en la testnet de Stellar. Mismo cuerpo en POST /payments (201, o 200 con Idempotent-Replayed: true) y GET /payments/{id}.",
    required: ["ok", "object", "mode", "network", "real", "id", "status", "asset", "amount", "destination", "from", "operation", "hash", "ledger", "createdAt", "explorerUrl", "note"],
    properties: {
      ok: { const: true },
      object: { const: "payment" },
      mode: { const: "test" },
      network: { const: "testnet" },
      real: { const: true },
      id: ref("PaymentId"),
      status: { const: "completed", description: "Solo respondemos cuando la transacción ya está en un ledger." },
      asset: { enum: ["XLM", "USDC"] },
      amount: { type: "string", pattern: "^[0-9]+\\.[0-9]{7}$", description: "Decimal en texto con 7 decimales (formato de Horizon)." },
      destination: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      from: { type: "string", description: "Cuenta de Mongli.mou en testnet (ACCOUNTS de /.well-known/stellar.toml)." },
      operation: { enum: ["payment", "create_account", "path_payment_strict_receive"], description: "create_account: el destino no existía y este pago lo creó." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      explorerUrl: { type: "string", format: "uri" },
      note: { type: "string" },
      webhook: {
        type: "object",
        description: "Solo en el POST que creó el pago y si mandaste webhookUrl: el evento payment.completed se envía después de responder.",
        required: ["id", "type", "url", "scheduled", "note"],
        properties: { id: { type: "string" }, type: { const: "payment.completed" }, url: { type: "string" }, scheduled: { const: true }, note: { type: "string" } },
      },
    },
  },
  ClaimResponse: {
    type: "object",
    description: "Saldo reclamable real en la testnet de Stellar. Mismo cuerpo en POST /claims y GET /claims/{id}; status se lee de Horizon en cada consulta.",
    required: ["ok", "object", "mode", "network", "real", "id", "status", "statusText", "asset", "amount", "destination", "from", "balanceId", "expiresInDays", "expiresAt", "hash", "ledger", "createdAt", "explorerUrl", "claimedAt", "claimHash", "claimExplorerUrl", "claimPage", "note"],
    properties: {
      ok: { const: true },
      object: { const: "claim" },
      mode: { const: "test" },
      network: { const: "testnet" },
      real: { const: true },
      id: ref("ClaimId"),
      status: { enum: ["pending", "expired", "claimed", "reclaimed"] },
      statusText: { type: "string" },
      asset: { enum: ["XLM", "USDC"] },
      amount: { type: "string" },
      destination: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      from: { type: "string" },
      balanceId: { type: ["string", "null"], pattern: "^[0-9a-f]{72}$", description: "Id del claimable balance (lo usa la operación Claim Claimable Balance)." },
      expiresInDays: { type: ["integer", "null"] },
      expiresAt: { type: ["string", "null"], format: "date-time" },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      explorerUrl: { type: "string", format: "uri" },
      claimedAt: { type: ["string", "null"], format: "date-time" },
      claimHash: { type: ["string", "null"] },
      claimExplorerUrl: { type: ["string", "null"], format: "uri" },
      claimPage: { type: "string", description: "Página pública con el estado y cómo reclamarlo." },
      note: { type: "string" },
      webhook: { type: "object", description: "Solo en el POST que lo creó y si mandaste webhookUrl (evento claim.created)." },
    },
  },
  RampSettlement: {
    type: "object",
    description: "Pago real en la testnet de Stellar (status completed).",
    required: ["network", "real", "asset", "amount", "hash", "ledger", "createdAt", "memo", "from", "to", "explorerUrl", "note"],
    properties: {
      network: { const: "testnet" },
      real: { const: true },
      asset: { enum: ["USDC", "XLM"] },
      amount: { type: "string", description: "Decimal en texto (hasta 7 decimales)." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      memo: { type: "string" },
      from: { type: "string", description: "Cuenta de liquidación de Mongli.mou (está en ACCOUNTS de /.well-known/stellar.toml)." },
      to: { type: "string" },
      explorerUrl: { type: "string", format: "uri" },
      note: { type: "string", description: "Qué se envió y por qué (por ejemplo, XLM de prueba por falta de trustline)." },
    },
  },
  RampSettlementPlan: {
    type: "object",
    description: "Todavía no hay pago: de dónde saldrá y con qué topes.",
    required: ["network", "real", "from", "fromExplorerUrl", "caps", "usdcIssuer", "note"],
    properties: {
      network: { const: "testnet" },
      real: { const: true },
      from: { type: "string" },
      fromExplorerUrl: { type: "string", format: "uri" },
      caps: { type: "object", required: ["XLM", "USDC"], properties: { XLM: { type: "number" }, USDC: { type: "number" } } },
      usdcIssuer: { type: "string", description: "Emisor del USDC de prueba de Circle en testnet." },
      note: { type: "string" },
    },
  },
  EvidenceResponse: {
    type: "object",
    description: "Rampa, pagos y saldos reclamables reales de la cuenta caliente en la testnet de Stellar (GET /evidence).",
    required: ["ok", "network", "account", "counts", "items", "fetchedAt", "truncated", "scanned", "explorerAccountUrl"],
    properties: {
      ok: { const: true },
      network: { const: "testnet" },
      account: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      counts: {
        type: "object",
        required: ["ramp", "payment", "claim", "total"],
        properties: { ramp: { type: "integer" }, payment: { type: "integer" }, claim: { type: "integer" }, total: { type: "integer" } },
      },
      items: {
        type: "array",
        items: {
          type: "object",
          required: ["type", "id", "hash", "at", "asset", "amount", "destination", "explorerUrl"],
          properties: {
            type: { enum: ["ramp", "payment", "claim"] },
            id: { type: ["string", "null"], description: "onr_test_… (rampa), pay_<hash> o clm_<hash>." },
            hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
            at: { type: "string", format: "date-time" },
            asset: { enum: ["XLM", "USDC"] },
            amount: { type: "string", description: "Siete decimales, como en Horizon." },
            destination: { type: "string" },
            explorerUrl: { type: "string", format: "uri" },
          },
        },
      },
      fetchedAt: { type: "string", format: "date-time" },
      truncated: { type: "boolean", description: "true = hay más historia de la revisada (5 páginas de 200): los conteos son un mínimo." },
      scanned: { type: "integer" },
      explorerAccountUrl: { type: "string", format: "uri" },
    },
  },
  RampEvidenceResponse: {
    type: "object",
    required: ["ok", "account", "network", "horizon", "explorerAccountUrl", "total", "complete", "scanned", "totals", "items", "updatedAt"],
    properties: {
      ok: { const: true },
      account: { type: "string" },
      network: { const: "testnet" },
      horizon: { type: "string", format: "uri" },
      explorerAccountUrl: { type: "string", format: "uri" },
      total: { type: "integer" },
      complete: { type: "boolean", description: "false = hay más historia de la revisada y total es un mínimo." },
      scanned: { type: "integer" },
      totals: { type: "object", required: ["XLM", "USDC"], properties: { XLM: { type: "string" }, USDC: { type: "string" } } },
      items: { type: "array", maxItems: 25, items: ref("RampEvidenceItem") },
      updatedAt: { type: "string", format: "date-time" },
    },
  },
  RampEvidenceItem: {
    type: "object",
    required: ["orderId", "memo", "hash", "ledger", "createdAt", "to", "asset", "amount", "sourceAmountXlm", "explorerUrl"],
    properties: {
      orderId: ref("OrderId"),
      memo: { type: "string" },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      to: { type: "string" },
      asset: { enum: ["USDC", "XLM"] },
      amount: { type: "string" },
      sourceAmountXlm: { type: ["string", "null"], description: "XLM de prueba gastados en el DEX cuando se entregó USDC." },
      explorerUrl: { type: "string", format: "uri" },
    },
  },
};

const RESPONSE_SCHEMA: Record<string, string> = {
  "verify-email": "VerifyEmailResponse",
  "verify-clabe": "VerifyClabeResponse",
  "verify-rfc": "VerifyRfcResponse",
  "verify-curp": "VerifyCurpResponse",
  "verify-stellar": "VerifyStellarResponse",
  network: "NetworkResponse",
  quote: "QuoteResponse",
  status: "StatusResponse",
  "keys-create": "KeysResponse",
  me: "MeResponse",
  "webhooks-secret": "WebhookSecretResponse",
  "webhooks-test": "WebhookTestResponse",
  "ramp-orders-create-test": "RampOrderResponse",
  "ramp-orders-simulate-deposit": "RampOrderResponse",
  "ramp-orders-get": "RampOrderResponse",
  "ramp-evidence": "RampEvidenceResponse",
  evidence: "EvidenceResponse",
  "payments-create": "PaymentResponse",
  "payments-get": "PaymentResponse",
  "claims-create": "ClaimResponse",
  "claims-get": "ClaimResponse",
};

const TAGS: Record<string, string> = {
  verificacion: "Verificación",
  "red-y-precios": "Red, precios y estado",
  "llaves-y-webhooks": "Llaves de prueba y webhooks",
  "rampa-testnet": "Rampa de prueba (testnet)",
  "pagos-testnet": "Pagos en testnet",
  beta: "Beta",
};

const TAG_DESCRIPTIONS: Record<string, string> = {
  Verificación: "Validación de correo, CLABE, RFC, CURP y direcciones Stellar.",
  "Red, precios y estado": "Lecturas en vivo de Stellar, cotización de depósito y retiro en pesos, y estado del servicio.",
  "Llaves de prueba y webhooks": "Llaves sk_test/pk_test sin estado y webhooks de ejemplo firmados con Standard Webhooks.",
  "Rampa de prueba (testnet)":
    "Órdenes de depósito sin base de datos (token firmado). El SPEI es simulado; la liquidación es un pago real en la testnet de Stellar con memo «mongli:<id>», idempotente por memo.",
  "Pagos en testnet":
    "Pagos y saldos reclamables reales en la testnet de Stellar con sk_test e Idempotency-Key obligatoria. Sin base de datos: el id es el hash de la transacción y la llave viaja como marca en el memo hash, junto con una cuenta marcador de 1 XLM que la hace única en la red (sin ventana de tiempo).",
  Beta: "Dinero en movimiento: planeado, todavía no implementado. Hoy estas rutas responden 501 not_implemented en JSON.",
};

// Cada grupo de spec.ts necesita su etiqueta: sin esto saldría «tags: [null]».
for (const g of GROUPS) {
  const tag = TAGS[g.id];
  if (!tag) throw new Error(`Falta la etiqueta OpenAPI del grupo «${g.id}» en TAGS.`);
  if (!TAG_DESCRIPTIONS[tag]) throw new Error(`Falta la descripción de la etiqueta «${tag}».`);
}

/** Esquema del parámetro de ruta según la ruta (el «id» de /ramp, /payments y /claims tiene formas distintas). */
function pathParamSchema(path: string, name: string): object | undefined {
  if (name !== "id") return undefined;
  if (path.startsWith("/payments/")) return ref("PaymentId");
  if (path.startsWith("/claims/")) return ref("ClaimId");
  if (path.startsWith("/ramp/")) return ref("OrderId");
  return undefined;
}

/** Respuestas de error reales agrupadas por código HTTP, con un ejemplo por cada mensaje. */
function errorResponses(errors: ErrorSpec[]): Record<string, object> {
  const byStatus = new Map<number, ErrorSpec[]>();
  for (const e of errors) byStatus.set(e.http, [...(byStatus.get(e.http) ?? []), e]);
  const out: Record<string, object> = {};
  for (const [status, list] of [...byStatus].sort((a, b) => a[0] - b[0])) {
    const codes = [...new Set(list.map((e) => e.code))];
    const examples: Record<string, object> = {};
    for (const e of list) {
      let key = e.code;
      for (let n = 2; key in examples; n++) key = `${e.code}_${n}`;
      const wait = e.retryAfter === undefined ? "" : e.retryAfter === "variable" ? " · Retry-After: segundos que faltan" : ` · Retry-After: ${e.retryAfter}`;
      examples[key] = { summary: `${e.code}${wait}`, value: { error: { code: e.code, message: e.message } } };
    }
    const retry = list.filter((e) => e.retryAfter !== undefined);
    const fixed = [...new Set(retry.filter((e) => typeof e.retryAfter === "number").map((e) => `${e.code}: ${e.retryAfter} s`))];
    const variable = [...new Set(retry.filter((e) => e.retryAfter === "variable").map((e) => e.code))];
    const retryText = [
      fixed.length ? fixed.join(", ") : "",
      variable.length ? `${variable.join(", ")}: lo que falta para que se reinicie la ventana` : "",
    ]
      .filter(Boolean)
      .join("; ");
    out[String(status)] = {
      description: codes.join(", ") + (retryText ? `. Retry-After (${retryText}).` : "."),
      ...(retry.length
        ? { headers: { "Retry-After": { schema: { type: "integer", minimum: 1 }, description: `Segundos a esperar antes de reintentar (${retryText}).` } } }
        : {}),
      content: { "application/json": { schema: ref("Error"), examples } },
    };
  }
  return out;
}

function typeToSchema(t: string): object {
  if (t.includes("|") || /^".+"$/.test(t)) {
    const vals = t.split("|").map((v) => v.trim().replace(/^"|"$/g, ""));
    return { type: "string", enum: vals };
  }
  if (t === "string[]") return { type: "array", items: { type: "string" } };
  if (t === "integer") return { type: "integer" };
  if (t === "number") return { type: "number" };
  if (t === "array") return { type: "array", items: { type: "object" } };
  if (t === "object") return { type: "object", additionalProperties: { type: "string" } };
  return { type: "string" };
}

/** El default va con el tipo del esquema (un entero como número, no como texto). */
const withDefault = (schema: { type?: string }, def?: string) => {
  if (def === undefined) return schema;
  const value = schema.type === "integer" || schema.type === "number" ? Number(def) : schema.type === "boolean" ? def === "true" : def;
  return { ...schema, default: value };
};

const errorResp = (d: string) => ({ description: d, content: { "application/json": { schema: ref("Error") } } });

const paths: Record<string, Record<string, object>> = {};
for (const ep of ENDPOINTS) {
  const op: Record<string, unknown> = {
    operationId: ep.id.replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
    summary: ep.title,
    description: ep.summary,
    tags: [TAGS[ep.group]],
    "x-status": ep.status,
  };
  if (ep.status === "beta" || ep.auth === "secret") op.security = [{ secretKey: [] }];
  else if (ep.auth === "optional" || ep.group === "verificacion") op.security = [{}, { secretKey: [] }];
  else op.security = [];
  const params: object[] = ep.params
    .filter((p) => p.in === "path" || p.in === "query" || p.in === "header")
    .map((p) => ({
      name: p.name,
      in: p.in,
      // OpenAPI exige required: true en los parámetros de ruta.
      required: p.in === "path" ? true : p.required,
      description: p.description,
      schema: (p.in === "path" && pathParamSchema(ep.path, p.name)) || withDefault(typeToSchema(p.type), p.default),
    }));
  for (const name of ep.path.match(/\{([^}]+)\}/g)?.map((m) => m.slice(1, -1)) ?? []) {
    if (!ep.params.some((p) => p.in === "path" && p.name === name)) throw new Error(`${ep.id}: falta declarar el parámetro de ruta «${name}».`);
  }
  if (ep.idempotent)
    params.push({ $ref: "#/components/parameters/IdempotencyKey" });
  if (ep.id === "quote") {
    const amount = params.find((p) => (p as { name?: string }).name === "amount") as { schema: Record<string, unknown> } | undefined;
    if (amount) amount.schema = { type: "number", exclusiveMinimum: 0 };
  }
  if (params.length) op.parameters = params;

  const bodyParams = ep.params.filter((p) => p.in === "body");
  if (bodyParams.length) {
    const props: Record<string, object> = {};
    for (const p of bodyParams) {
      const [root, child] = p.name.split(".");
      if (child) {
        const parent = (props[root] ??= { type: "object", properties: {} }) as { properties: Record<string, object> };
        parent.properties[child] = { ...withDefault(typeToSchema(p.type), p.default), description: p.description };
      } else props[root] = { ...withDefault(typeToSchema(p.type), p.default), description: p.description };
    }
    op.requestBody = {
      required: !ep.bodyOptional,
      content: {
        "application/json": {
          schema: { type: "object", required: bodyParams.filter((p) => p.required && !p.name.includes(".")).map((p) => p.name), properties: props },
          example: ep.body,
        },
      },
    };
  }
  const okSchema = RESPONSE_SCHEMA[ep.id] ? ref(RESPONSE_SCHEMA[ep.id]) : { type: "object" };
  const rateHeaders = {
    "X-RateLimit-Limit": { schema: { type: "integer" }, description: "Peticiones permitidas por minuto (60 por IP; 300 por app con sk_test en /verify/* y /quote)." },
    "X-RateLimit-Remaining": { schema: { type: "integer" }, description: "Peticiones que te quedan en la ventana." },
    "X-RateLimit-Reset": { schema: { type: "integer" }, description: "Época Unix en que se reinicia la ventana." },
  };
  const responses: Record<string, object> = {
    [String(ep.responseStatus)]: {
      description: ep.responseStatus === 201 ? "Creado" : "Correcto",
      ...(ep.status === "live" ? { headers: rateHeaders } : {}),
      content: { "application/json": { schema: okSchema, example: ep.response } },
    },
  };
  if (ep.errors) {
    Object.assign(responses, errorResponses(ep.errors));
  } else if (ep.method === "POST" && bodyParams.length) {
    responses["400"] = errorResp(
      ep.id === "verify-clabe"
        ? "Cuerpo inválido: invalid_json, invalid_body, missing_clabe o invalid_clabe_format."
        : ep.id === "verify-stellar"
          ? "Cuerpo inválido: invalid_json, invalid_body, missing_address, invalid_network o secret_key_detected (mandaste una llave secreta S…: no la guardamos, pero rótala)."
          : "Cuerpo inválido: invalid_json, invalid_body, missing_<campo> o invalid_<campo>.",
    );
    responses["413"] = errorResp("El cuerpo pasa de 8 KB (payload_too_large).");
    responses["415"] = errorResp("Content-Type distinto de application/json (unsupported_media_type).");
  }
  if (ep.id === "quote") responses["400"] = errorResp("missing_amount, invalid_amount, conflicting_amount, amount_too_low, amount_too_high, invalid_asset, invalid_source_asset o invalid_pair.");
  if (ep.id === "webhooks-test")
    responses["400"] = errorResp(
      "invalid_json, invalid_body, missing_url, invalid_url, invalid_type o URL rechazada: url_scheme, url_port, url_credentials, url_numeric_host, url_host_encoded, url_internal_host, url_blocked_ip, dns_failed.",
    );
  if (ep.status === "live") responses["405"] = errorResp(`Método no permitido; usa ${ep.method} (method_not_allowed). Trae el encabezado Allow.`);
  if (ep.status === "beta") {
    // Planeado: la forma de arriba es el diseño. Hoy la ruta existe y responde 501 en JSON.
    responses["501"] = {
      description: "Todavía no implementado (not_implemented). Es lo que responde hoy esta ruta.",
      content: {
        "application/json": {
          schema: ref("Error"),
          example: { error: { code: "not_implemented", message: `${ep.method} /api/v1${ep.path} es un endpoint planeado (beta en /openapi.json) y todavía no está implementado. Lo que ya funciona en testnet está en /desarrolladores.` } },
        },
      },
    };
  }
  if (ep.auth === "secret") {
    responses["401"] ??= errorResp("missing_api_key, invalid_api_key o expired_api_key. Trae WWW-Authenticate: Bearer.");
    responses["403"] ??= errorResp("Usaste una pk_test_ en un endpoint privado (publishable_key_not_allowed).");
  }
  if (ep.auth === "optional" || ep.group === "verificacion") {
    responses["401"] = errorResp("Mandaste Authorization con una llave inválida (invalid_api_key, expired_api_key). Sin Authorization no hace falta llave.");
    responses["503"] ??= errorResp("Mandaste Authorization pero el servidor no tiene llaves configuradas (not_configured).");
  }
  if (ep.idempotent) {
    // Con errores declarados (endpoints en vivo), 409 y 422 ya traen sus ejemplos reales: no los pisamos.
    responses["409"] ??= errorResp("Otra petición con la misma Idempotency-Key sigue en curso.");
    responses["422"] ??= errorResp("Idempotency-Key reutilizada con otro cuerpo.");
    if (ep.status === "live" && ep.responseStatus === 201) {
      responses["200"] = {
        description: "Reintento con la misma Idempotency-Key: el mismo recurso, sin mover dinero otra vez.",
        headers: { ...rateHeaders, "Idempotent-Replayed": { schema: { const: "true" }, description: "Esta respuesta es de un movimiento que ya existía." } },
        content: { "application/json": { schema: okSchema } },
      };
    }
  }
  // Con errores declarados, el 429 ya viene en ep.errors (rate_limited y los límites propios).
  if (!ep.errors?.some((e) => e.http === 429)) {
    responses["429"] = {
      ...errorResp(
        ep.id === "keys-create"
          ? "rate_limited o key_creation_limited (5 pares por hora por IP)."
          : ep.id === "webhooks-test"
            ? "rate_limited o webhook_test_limited (10 envíos por minuto por llave)."
            : "Límite de peticiones por minuto (rate_limited).",
      ),
      headers: { "Retry-After": { schema: { type: "integer" }, description: "Segundos a esperar." } },
    };
  }
  responses["500"] = errorResp("Error inesperado (internal_error).");
  if (ep.id === "quote") responses["503"] = errorResp("Tipo de cambio u Horizon sin respuesta en 6 s (fx_unavailable, dex_unavailable).");
  if (ep.group === "llaves-y-webhooks") responses["503"] = errorResp("El servidor no tiene configurado el secreto de llaves (not_configured).");
  op.responses = responses;
  if (ep.cache) op["x-cache-ttl"] = ep.cache;
  (paths[ep.path] ??= {})[ep.method.toLowerCase()] = op;
}

const doc = {
  openapi: "3.1.0",
  info: {
    title: "Mongli.mou API (Stellar testnet beta)",
    version: "1.0.0-beta",
    license: { name: "Apache-2.0", identifier: "Apache-2.0" },
    summary: "Infraestructura de dinero en pesos sobre Stellar.",
    description:
      "Endpoints con x-status: live responden hoy. Verificación, red, cotización y estado no piden llave (60/min por IP; una sk_test opcional sube a 300/min en /verify/* y /quote). /me y /webhooks/* exigen Bearer sk_test_, que se crea con POST /keys (modo prueba: vencen a los 30 días, no se pueden revocar, eventos simulados). La rampa de prueba (/ramp/*) no pide llave: crea una orden con token firmado, simula el SPEI y liquida con un pago real en la testnet de Stellar (idempotente por memo; 503 settlement_pending y horizon_lagging traen Retry-After). /payments y /claims mueven XLM o USDC de prueba reales en testnet con sk_test e Idempotency-Key obligatoria (tope 10 XLM o 10 USDC por movimiento; si la cuenta de testnet quedaría debajo de su piso de 300 XLM, 503 treasury_low sin enviar nada); mainnet no existe aquí. GET /evidence lista la rampa, los pagos y los saldos reclamables reales de testnet. /verify/* y /quote tienen CORS abierto sin credenciales. Endpoints con x-status: beta están planeados y hoy responden 501 not_implemented; su forma puede cambiar. Una ruta que no existe responde 404 not_found en JSON. Documentación legible: /desarrolladores.",
    contact: { name: "Mongli.mou", url: API_BASE.replace(/\/api\/v1$/, "/desarrolladores") },
  },
  servers: [{ url: API_BASE, description: "Producción (demo pública)" }, { url: "/api/v1", description: "Mismo origen (local o vista previa)" }],
  tags: [...new Set(GROUPS.map((g) => TAGS[g.id]))].map((name) => ({ name, description: TAG_DESCRIPTIONS[name] })),
  paths,
  components: {
    schemas,
    parameters: {
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        required: true,
        description:
          "Valor único tuyo (un UUID funciona). En /payments y /claims, sin base de datos: la llave se convierte con HMAC en una marca que va en el memo hash de la transacción de testnet, y esa transacción crea una cuenta marcador de 1 XLM que solo el servidor puede calcular: se reconoce mientras exista la testnet y la red rechaza un segundo envío con la misma llave. Reintentar con la misma llave devuelve el mismo movimiento (200 + Idempotent-Replayed: true); con otro cuerpo, 422.",
        schema: { type: "string", minLength: 1, maxLength: 255, pattern: "^[\\x21-\\x7e](?:[\\x20-\\x7e]*[\\x21-\\x7e])?$" },
      },
    },
    securitySchemes: {
      secretKey: { type: "http", scheme: "bearer", description: "Llave secreta sk_test_… (solo servidor). Se crea con POST /keys; vence a los 30 días." },
    },
  },
};

writeFileSync(join(process.cwd(), "public/openapi.json"), JSON.stringify(doc, null, 2) + "\n");
console.log("paths", Object.keys(paths).length, "ops", ENDPOINTS.length, "tags", doc.tags.length);
