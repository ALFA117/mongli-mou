/* Genera public/openapi.json a partir de spec.ts, en INGLÉS (el idioma por omisión del sitio): títulos, resúmenes y
   parámetros salen de endpoints("en") y groups("en"). Los ejemplos de respuesta y los mensajes de error quedan como
   los devuelve la API por omisión, en español (con Accept-Language: en la API manda los mensajes en inglés).
   Uso (desde la raíz): pnpm exec tsx src/components/devdocs/generate-openapi.ts */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { API_BASE, endpoints, groups, missingEnglish, type ErrorSpec } from "./spec";
import { CONTACTO } from "@/lib/i18n";
import { EVENT_TYPES } from "@/lib/server/webhooks";

// El documento sale en inglés: si falta un texto en inglés en spec.ts, mejor fallar que publicar español mezclado.
const faltan = missingEnglish();
if (faltan.length) throw new Error(`Faltan textos en inglés en spec.ts: ${faltan.join(", ")}`);
const ENDPOINTS = endpoints("en");
const GROUPS = groups("en");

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

/** stale y ageSeconds del precio del DEX (solo si se usó el último precio conocido del tramo). */
const DEX_STALE = {
  const: true,
  description: "Only when Horizon mainnet failed or this server reached its mainnet lookup cap and the tranche's last known price was used (up to 10 minutes old).",
};
const DEX_AGE = { type: "integer", minimum: 0, description: "Only with stale: age of the price used, in seconds." };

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
          message: {
            type: "string",
            description:
              "Human-readable message to show or log. Spanish (Mexico) by default; send Accept-Language: en to get it in English (Content-Language says which one you got). The examples here are in Spanish. Use code for program logic: it never changes.",
          },
        },
      },
    },
  },
  VerifyEmailResponse: {
    type: "object",
    required: ["ok", "email", "emailAscii", "checks", "mx", "suggestion"],
    properties: {
      ok: { type: "boolean" },
      email: { type: "string" },
      emailAscii: {
        type: ["string", "null"],
        description: "The same address with the domain in punycode (equal to email if it was already ASCII). null if the syntax is invalid.",
      },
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
      exists: {
        type: ["boolean", "null"],
        description: "null when it couldn't be determined: the network didn't respond, a C contract on mainnet, or this server ran out of Horizon mainnet lookups.",
      },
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
    oneOf: [ref("OnrampQuote"), ref("EtherfuseQuote"), ref("OfframpQuote")],
  },
  Fx: {
    type: "object",
    required: ["usdMxn", "source", "at"],
    properties: {
      usdMxn: { type: "number" },
      source: { type: "string" },
      at: { type: "string", format: "date-time" },
      stale: { const: true, description: "Only when both sources failed (or a value older than 60 s is being refreshed) and the last good value was used, up to 10 minutes old." },
      ageSeconds: { type: "integer", minimum: 0, description: "Only with stale: age of the value used, in seconds." },
    },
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
        description:
          "With to=USDC, GET /quote doesn't query Horizon mainnet: xlmPerUsdc is the last price this server knows (informational) or null. POST /ramp/orders always queries the DEX (null with USDC only if it failed).",
        properties: {
          xlmPerUsdc: { type: ["number", "null"] },
          source: { const: "Horizon mainnet (SDEX)" },
          at: { type: "string", format: "date-time" },
          stale: DEX_STALE,
          ageSeconds: DEX_AGE,
        },
      },
      fees: ref("Fees"),
      amountOut: { type: "number" },
      expiresAt: { type: "string", format: "date-time" },
      live: { const: true },
      warnings: { type: "array", items: { type: "string" }, description: "Only if you sent parameters that /quote doesn't use (for example direction or asset)." },
    },
  },
  EtherfuseFees: {
    type: "object",
    required: ["etherfuseBps", "totalMxn"],
    properties: { etherfuseBps: { type: "number", description: "Fee charged by the Etherfuse sandbox, in basis points." }, totalMxn: { type: "number" } },
  },
  EtherfuseQuote: {
    type: "object",
    description: "Deposit quote with provider=etherfuse_sandbox: price and fee from the Etherfuse sandbox.",
    required: ["ok", "direction", "provider", "amountMxn", "to", "fx", "fees", "amountOut", "live", "expiresAt"],
    properties: {
      ok: { const: true },
      direction: { const: "onramp" },
      provider: { const: "etherfuse_sandbox" },
      amountMxn: { type: "number" },
      to: { const: "USDC" },
      fx: ref("Fx"),
      fees: ref("EtherfuseFees"),
      amountOut: { type: "number" },
      live: { const: true },
      expiresAt: { type: "string", format: "date-time" },
      warnings: { type: "array", items: { type: "string" }, description: "Only if you sent parameters that /quote doesn't use." },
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
      amountIn: { type: "number", description: "Amount in the source asset." },
      assetIn: { enum: ["USDC", "XLM"] },
      fx: ref("Fx"),
      dex: {
        type: "object",
        required: ["xlmPerUsdc", "usdcOut", "source", "at"],
        description: "With USDC, xlmPerUsdc and usdcOut are null.",
        properties: {
          xlmPerUsdc: { type: ["number", "null"] },
          usdcOut: { type: ["number", "null"] },
          source: { const: "Horizon mainnet (SDEX)" },
          at: { type: "string", format: "date-time" },
          stale: DEX_STALE,
          ageSeconds: DEX_AGE,
        },
      },
      grossMxn: { type: "number", description: "Value in pesos before fees." },
      fees: ref("Fees"),
      amountOutMxn: { type: "number", description: "Pesos you would receive." },
      amountOut: { type: "number", description: "Same as amountOutMxn." },
      limits: {
        type: "object",
        required: ["minMxn", "maxMxn", "minIn", "maxIn"],
        properties: { minMxn: { type: "number" }, maxMxn: { type: "number" }, minIn: { type: "number" }, maxIn: { type: "number" } },
      },
      expiresAt: { type: "string", format: "date-time" },
      live: { const: true },
      warnings: { type: "array", items: { type: "string" }, description: "Only if you sent parameters that the withdrawal doesn't use (for example amountMxn)." },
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
      devSecret: { type: "boolean", description: "true only on a local server without MONGLI_KEY_SECRET." },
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
      eventTypes: { type: "array", items: { enum: [...EVENT_TYPES] } },
      note: { type: "string" },
    },
  },
  WebhookDeliveriesResponse: {
    type: "object",
    required: ["ok", "mode", "app", "deliveries"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      app: { type: "string" },
      deliveries: {
        type: "array",
        maxItems: 50,
        items: {
          type: "object",
          required: ["id", "type", "order", "url", "status", "createdAt", "deliveredAt", "nextAttemptAt", "attempts"],
          properties: {
            id: { type: "string", description: "The webhook-id header: the same on every attempt." },
            type: { enum: EVENT_TYPES.filter((t) => t.startsWith("ramp.order.") && t !== "ramp.order.created") },
            order: { type: "string", pattern: "^onr_test_" },
            url: { type: "string", format: "uri" },
            status: { enum: ["pending", "delivered", "failed"], description: "failed: no more attempts." },
            createdAt: { type: "string", format: "date-time" },
            deliveredAt: { type: ["string", "null"], format: "date-time" },
            nextAttemptAt: { type: ["string", "null"], format: "date-time" },
            attempts: {
              type: "array",
              items: {
                type: "object",
                required: ["attempt", "sentAt", "status", "ok"],
                properties: {
                  attempt: { type: "integer" },
                  sentAt: { type: "string", format: "date-time" },
                  status: { type: ["integer", "null"], description: "HTTP status your receiver returned; null if there was no response." },
                  ok: { type: "boolean" },
                  error: { type: "string", description: "Only if the attempt failed (in Spanish)." },
                },
              },
            },
          },
        },
      },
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
      payload: { type: "string", description: "Exact body that was signed and sent." },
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
            excerpt: { type: "string", description: "Up to 300 bytes of what your server replied." },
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
    description: "Test order. Same body in POST /ramp/orders, GET /ramp/orders/{id}, POST …/simulate-deposit and POST …/cancel (each one adds its own fields). provider says who processes it.",
    required: ["ok", "mode", "provider", "id", "status", "statusText", "depositAccepted", "createdAt", "expiresAt", "amountMxn", "feesMxn", "asset", "amountOut", "destination", "memo", "payment", "settlement"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      provider: {
        enum: ["etherfuse_sandbox", "self_test"],
        description: "etherfuse_sandbox: the Etherfuse sandbox quotes, processes and delivers the order. self_test: our own testnet account pays it.",
      },
      id: ref("OrderId"),
      providerOrderId: { type: "string", format: "uuid", description: "Only with etherfuse_sandbox: the same order at Etherfuse." },
      providerStatus: { type: "string", description: "Only with etherfuse_sandbox: the order's status at Etherfuse, as it reports it (created, funded, completed, canceled…)." },
      failureCode: { type: "string", description: "Only with etherfuse_sandbox and status failed: the reason Etherfuse gave." },
      status: {
        enum: ["awaiting_deposit", "sending", "completed", "expired", "failed", "refunded"],
        description:
          "Same names as ramp_orders.status. failed and refunded only happen with etherfuse_sandbox. expired is final: with self_test it only shows up once expiresAt has passed and Horizon has ingested a ledger closed after it. Until then an order past expiresAt stays in awaiting_deposit with depositAccepted: false.",
      },
      statusText: { type: "string" },
      depositAccepted: {
        type: "boolean",
        description: "Whether POST …/simulate-deposit still settles this order: true only in awaiting_deposit and before expiresAt.",
      },
      createdAt: { type: "string", format: "date-time" },
      expiresAt: { type: "string", format: "date-time", description: "25 minutes after creation: until then the deposit can be simulated." },
      amountMxn: { type: "number" },
      feesMxn: { type: "number" },
      asset: { enum: ["USDC", "XLM"], description: "Asset you asked for. With self_test, test XLM may arrive if there's no USDC trustline." },
      amountOut: { type: "number", description: "What the real quote said." },
      destination: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      memo: { type: "string", pattern: "^mongli:onr_test_[a-z2-9]{12}$" },
      payment: {
        type: "object",
        description: "Test SPEI details: don't send money. With self_test the CLABE doesn't exist; with etherfuse_sandbox they come from its sandbox, and the ones it didn't give are null.",
        required: ["simulated", "rail", "clabe", "reference", "beneficiary", "amountMxn", "note"],
        properties: {
          simulated: { const: true },
          rail: { const: "spei" },
          clabe: { type: ["string", "null"], pattern: "^[0-9]{18}$" },
          reference: { type: ["string", "null"] },
          bankName: { type: ["string", "null"], description: "Only with etherfuse_sandbox." },
          beneficiary: { type: ["string", "null"] },
          amountMxn: { type: "number" },
          note: { type: "string" },
          clabeNote: { const: "Simulated CLABE: intentionally invalid check digit, cannot receive SPEI", description: "Only with self_test." },
        },
      },
      webhookUrl: { type: "string", format: "uri", description: "Only if the order was created with webhookUrl (and sk_test)." },
      webhook: {
        type: "object",
        description: "Only in POST …/simulate-deposit for a self_test order with webhookUrl, the first time it settles: ramp.order.completed scheduled.",
        properties: {
          id: { type: "string", description: "The webhook-id header." },
          type: { const: "ramp.order.completed" },
          url: { type: "string" },
          scheduled: { type: "boolean" },
          note: { type: "string" },
          error: { type: "string", description: "Only if it couldn't be scheduled (the settlement went out anyway)." },
        },
      },
      settlement: { anyOf: [ref("RampSettlement"), ref("RampSettlementPlan"), ref("EtherfuseSettlement")] },
      token: { type: "string", pattern: "^ord_", description: "Only in POST /ramp/orders. Save it: it's the only way to look up or settle the order." },
      quote: {
        type: "object",
        description: "Only in POST /ramp/orders: the quote used. With etherfuse_sandbox, fx and fees come from Etherfuse and there's no dex. fx and dex may carry stale and ageSeconds, as in GET /quote.",
        required: ["fx", "fees", "amountOut", "live"],
        properties: {
          fx: ref("Fx"),
          dex: { type: "object", description: "Only with self_test." },
          fees: { oneOf: [ref("Fees"), ref("EtherfuseFees")] },
          amountOut: { type: "number" },
          live: { const: true },
        },
      },
      links: {
        type: "object",
        description: "Only in POST /ramp/orders.",
        required: ["status", "simulateDeposit"],
        properties: { status: { type: "string" }, simulateDeposit: { type: "string" } },
      },
      warning: { type: "string" },
      spei: {
        type: "object",
        description: "Only in POST …/simulate-deposit.",
        required: ["simulated"],
        properties: { simulated: { const: true }, receivedAt: { type: "string", format: "date-time", description: "Missing when reused is true." } },
      },
      reused: { type: "boolean", description: "Only in POST …/simulate-deposit: true if the deposit was already made (it wasn't paid twice)." },
      cancelRequested: { type: "boolean", description: "Only in POST …/cancel: true = Etherfuse received the cancellation; false = the order was already canceled." },
    },
  },
  OrderId: { type: "string", pattern: "^onr_test_[a-z2-9]{12}$", examples: ["onr_test_aqgdrf2b7zqf"] },
  SponsorInfoResponse: {
    type: "object",
    description: "GET /sponsor: the testnet account that pays the fees, what it sponsors and its limits.",
    required: ["network", "available", "sponsor", "protocol", "sponsors", "limits"],
    properties: {
      network: { const: "testnet" },
      available: { const: true, description: "An unconfigured server returns 503 not_configured instead." },
      sponsor: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      protocol: { type: "string" },
      sponsors: {
        type: "array",
        items: {
          type: "object",
          required: ["kind", "description"],
          properties: {
            kind: { enum: ["deploy", "transfer"] },
            description: { type: "string" },
            accountWasmHashes: { type: "array", items: { type: "string", pattern: "^[0-9a-f]{64}$" }, description: "Only in deploy." },
            verifiers: { type: "array", items: { type: "string", pattern: "^C[A-Z2-7]{55}$" }, description: "Only in deploy: accepted WebAuthn verifier contracts." },
            tokens: {
              type: "array",
              description: "Only in transfer.",
              items: { type: "object", required: ["symbol", "contract"], properties: { symbol: { type: "string" }, contract: { type: "string" } } },
            },
          },
        },
      },
      limits: {
        type: "object",
        required: ["maxFeeXlm", "maxInstructions", "maxWriteBytes", "maxFootprintEntries", "perWalletPerDay", "perIpPerHour", "globalPerDay"],
        properties: {
          maxFeeXlm: { type: "number", description: "Maximum fee per transaction, in test XLM." },
          maxInstructions: { type: "integer", description: "Maximum CPU instructions in the simulation." },
          maxWriteBytes: { type: "integer", description: "Maximum bytes written by the simulation." },
          maxFootprintEntries: { type: "integer", description: "Maximum ledger entries the simulation may touch." },
          perWalletPerDay: { type: "integer" },
          perIpPerHour: { type: "integer" },
          globalPerDay: { type: "integer" },
        },
      },
    },
  },
  PaymentId: {
    type: "string",
    pattern: "^pay_[0-9a-f]{64}$",
    description: "pay_ + the transaction hash on testnet.",
    examples: ["pay_d8e2437d85ce5ba1416d0ee7a091ac2f670e05916e95e6ecd68b3b4d9604a794"],
  },
  ClaimId: {
    type: "string",
    pattern: "^clm_[0-9a-f]{64}$",
    description: "clm_ + the hash of the transaction that created the claimable balance.",
    examples: ["clm_02110fa0fa40868dd645a1dbcb71737c687c390137be2b3b10ecb69843facd2a"],
  },
  PaymentResponse: {
    type: "object",
    description: "Real payment on the Stellar testnet. Same body in POST /payments (201, or 200 with Idempotent-Replayed: true) and GET /payments/{id}.",
    required: ["ok", "object", "mode", "network", "real", "id", "status", "asset", "amount", "destination", "from", "operation", "hash", "ledger", "createdAt", "explorerUrl", "note"],
    properties: {
      ok: { const: true },
      object: { const: "payment" },
      mode: { const: "test" },
      network: { const: "testnet" },
      real: { const: true },
      id: ref("PaymentId"),
      status: { const: "completed", description: "We only respond once the transaction is in a ledger." },
      asset: { enum: ["XLM", "USDC"] },
      amount: { type: "string", pattern: "^[0-9]+\\.[0-9]{7}$", description: "Decimal string with 7 decimals (Horizon format)." },
      destination: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      from: { type: "string", description: "Mongli.mou testnet account (ACCOUNTS in /.well-known/stellar.toml)." },
      operation: { enum: ["payment", "create_account", "path_payment_strict_receive"], description: "create_account: the destination didn't exist and this payment created it." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      explorerUrl: { type: "string", format: "uri" },
      note: { type: "string" },
      webhook: {
        type: "object",
        description: "Only in the POST that created the payment and if you sent webhookUrl: the payment.completed event is sent after the response.",
        required: ["id", "type", "url", "scheduled", "note"],
        properties: { id: { type: "string" }, type: { const: "payment.completed" }, url: { type: "string" }, scheduled: { const: true }, note: { type: "string" } },
      },
    },
  },
  ClaimResponse: {
    type: "object",
    description: "Real claimable balance on the Stellar testnet. Same body in POST /claims and GET /claims/{id}; status is read from Horizon on every lookup.",
    required: ["ok", "object", "mode", "network", "real", "id", "status", "statusText", "asset", "amount", "destination", "from", "balanceId", "expiresInDays", "expiresAt", "hash", "ledger", "createdAt", "explorerUrl", "claimedAt", "claimHash", "claimExplorerUrl", "claimPage", "claimPageEs", "note"],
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
      balanceId: { type: ["string", "null"], pattern: "^[0-9a-f]{72}$", description: "Claimable balance id (used by the Claim Claimable Balance operation)." },
      expiresInDays: { type: ["integer", "null"] },
      expiresAt: { type: ["string", "null"], format: "date-time" },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      explorerUrl: { type: "string", format: "uri" },
      claimedAt: { type: ["string", "null"], format: "date-time" },
      claimHash: { type: ["string", "null"] },
      claimExplorerUrl: { type: ["string", "null"], format: "uri" },
      claimPage: { type: "string", description: "Public page with the status and how to claim it (in English)." },
      claimPageEs: { type: "string", description: "The same page in Spanish." },
      note: { type: "string" },
      webhook: { type: "object", description: "Only in the POST that created it and if you sent webhookUrl (claim.created event)." },
    },
  },
  RampSettlement: {
    type: "object",
    description: "Real payment on the Stellar testnet (status completed).",
    required: ["network", "real", "asset", "amount", "hash", "ledger", "createdAt", "memo", "from", "to", "explorerUrl", "note"],
    properties: {
      network: { const: "testnet" },
      real: { const: true },
      asset: { enum: ["USDC", "XLM"] },
      amount: { type: "string", description: "Decimal string (up to 7 decimals)." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      createdAt: { type: "string", format: "date-time" },
      memo: { type: "string" },
      from: { type: "string", description: "Mongli.mou settlement account (listed in ACCOUNTS in /.well-known/stellar.toml)." },
      to: { type: "string" },
      explorerUrl: { type: "string", format: "uri" },
      note: { type: "string", description: "What was sent and why (for example, test XLM because there was no trustline)." },
    },
  },
  RampSettlementPlan: {
    type: "object",
    description: "No payment yet: where it will come from and with what caps.",
    required: ["network", "real", "from", "fromExplorerUrl", "caps", "usdcIssuer", "note"],
    properties: {
      network: { const: "testnet" },
      real: { const: true },
      from: { type: "string" },
      fromExplorerUrl: { type: "string", format: "uri" },
      caps: { type: "object", required: ["XLM", "USDC"], properties: { XLM: { type: "number" }, USDC: { type: "number" } } },
      usdcIssuer: { type: "string", description: "Issuer of Circle's test USDC on testnet." },
      note: { type: "string" },
    },
  },
  EtherfuseSettlement: {
    type: "object",
    description: "Delivery of an etherfuse_sandbox order. amount, hash and the fields below them appear when Etherfuse completes it.",
    required: ["network", "real", "asset", "usdcIssuer", "to", "note"],
    properties: {
      network: { const: "testnet" },
      real: { const: true },
      asset: { const: "USDC" },
      usdcIssuer: { type: "string", description: "Issuer of Circle's test USDC on testnet." },
      to: { type: "string" },
      amount: { type: "string", description: "Decimal string (up to 7 decimals)." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"], description: "null (same for createdAt, from and signedByEtherfuse) = Horizon doesn't show the transaction yet." },
      createdAt: { type: ["string", "null"], format: "date-time" },
      from: { type: ["string", "null"], description: "Etherfuse account that sent the USDC." },
      signedByEtherfuse: { type: ["boolean", "null"], description: "true = we checked on Horizon that Etherfuse's funding account signed the transaction." },
      explorerUrl: { type: "string", format: "uri" },
      note: { type: "string" },
    },
  },
  RampWalletResponse: {
    type: "object",
    description: "Test wallet registered with the Etherfuse sandbox (201), or already registered (200 with reused: true).",
    required: ["ok", "mode", "provider", "network", "address", "registered", "ready", "reused"],
    properties: {
      ok: { const: true },
      mode: { const: "test" },
      provider: { const: "etherfuse_sandbox" },
      network: { const: "testnet" },
      address: { type: "string", pattern: "^G[A-Z2-7]{55}$" },
      registered: { const: true },
      ready: { type: "boolean", description: "false = Etherfuse is still reviewing it: wait a few seconds and repeat the call." },
      reused: { type: "boolean" },
    },
  },
  EtherfuseEvidenceItem: {
    type: "object",
    required: ["id", "providerOrderId", "at", "amountMxn", "amountUsdc", "destination", "hash", "ledger", "verified", "explorerUrl"],
    properties: {
      id: ref("OrderId"),
      providerOrderId: { type: "string", format: "uuid" },
      at: { type: "string", format: "date-time" },
      amountMxn: { type: "string" },
      amountUsdc: { type: "string" },
      destination: { type: ["string", "null"], description: "First and last characters of the wallet, as Etherfuse gives it." },
      hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
      ledger: { type: ["integer", "null"] },
      verified: { type: ["boolean", "null"], description: "true = Etherfuse's funding account signed it; false = the transaction isn't theirs; null = Horizon doesn't show it yet." },
      explorerUrl: { type: "string", format: "uri" },
    },
  },
  EtherfuseEvidence: {
    type: ["object", "null"],
    description: "Orders delivered by the Etherfuse sandbox: they don't come from account. null = no Etherfuse key on the server, or its sandbox didn't respond.",
    required: ["provider", "window", "counts", "items", "outside", "fetchedAt", "truncated"],
    properties: {
      provider: { const: "etherfuse_sandbox" },
      window: {
        type: "object",
        description: "Which orders count: created from `from` up to, but not including, `to`, for minMxn to maxMxn pesos.",
        required: ["from", "to", "minMxn", "maxMxn"],
        properties: {
          from: { type: "string", format: "date-time" },
          to: { type: "string", format: "date-time" },
          minMxn: { type: "number" },
          maxMxn: { type: "number" },
        },
      },
      counts: {
        type: "object",
        description: "Orders in window: created and completed as reported by Etherfuse; verified = also checked on Horizon. outside = completed orders that don't count.",
        required: ["created", "completed", "verified", "outside"],
        properties: { created: { type: "integer" }, completed: { type: "integer" }, verified: { type: "integer" }, outside: { type: "integer" } },
      },
      items: { type: "array", description: "Completed orders in window.", items: ref("EtherfuseEvidenceItem") },
      outside: {
        type: "array",
        description: "Completed orders that don't count because of their date or amount: the 50 most recent.",
        items: ref("EtherfuseEvidenceItem"),
      },
      fetchedAt: { type: "string", format: "date-time" },
      truncated: { type: "boolean" },
    },
  },
  EvidenceResponse: {
    type: "object",
    description:
      "Real ramp settlements, payments and claimable balances from the hot account on the Stellar testnet and, separately, the orders delivered by the Etherfuse sandbox (GET /evidence).",
    required: ["ok", "network", "account", "counts", "items", "fetchedAt", "truncated", "scanned", "explorerAccountUrl", "etherfuse"],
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
            id: { type: ["string", "null"], description: "onr_test_… (ramp), pay_<hash> or clm_<hash>." },
            hash: { type: "string", pattern: "^[0-9a-f]{64}$" },
            at: { type: "string", format: "date-time" },
            asset: { enum: ["XLM", "USDC"] },
            amount: { type: "string", description: "Seven decimals, as in Horizon." },
            destination: { type: "string" },
            explorerUrl: { type: "string", format: "uri" },
          },
        },
      },
      fetchedAt: { type: "string", format: "date-time" },
      truncated: { type: "boolean", description: "true = there's more history than was checked (5 pages of 200): the counts are a minimum." },
      scanned: { type: "integer" },
      explorerAccountUrl: { type: "string", format: "uri" },
      etherfuse: ref("EtherfuseEvidence"),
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
      complete: { type: "boolean", description: "false = there's more history than was checked and total is a minimum." },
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
      sourceAmountXlm: { type: ["string", "null"], description: "Test XLM spent on the DEX when USDC was delivered." },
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
  "webhooks-deliveries": "WebhookDeliveriesResponse",
  "ramp-orders-create-test": "RampOrderResponse",
  "ramp-orders-simulate-deposit": "RampOrderResponse",
  "ramp-orders-get": "RampOrderResponse",
  "ramp-orders-cancel": "RampOrderResponse",
  "ramp-wallets-create": "RampWalletResponse",
  "ramp-evidence": "RampEvidenceResponse",
  evidence: "EvidenceResponse",
  "payments-create": "PaymentResponse",
  "payments-get": "PaymentResponse",
  "claims-create": "ClaimResponse",
  "claims-get": "ClaimResponse",
  "sponsor-info": "SponsorInfoResponse",
};

const TAGS: Record<string, string> = {
  verificacion: "Verification",
  "red-y-precios": "Network, pricing and status",
  "llaves-y-webhooks": "Test keys and webhooks",
  "rampa-testnet": "Test ramp (testnet)",
  "pagos-testnet": "Testnet payments",
  beta: "Beta",
};

const TAG_DESCRIPTIONS: Record<string, string> = {
  Verification: "Validation of email, CLABE, RFC, CURP and Stellar addresses.",
  "Network, pricing and status": "Live Stellar reads, deposit and withdrawal quotes in Mexican pesos, and service status.",
  "Test keys and webhooks": "Stateless sk_test/pk_test keys, sample webhooks signed with Standard Webhooks and the delivery log of your ramp orders' webhooks.",
  "Test ramp (testnet)":
    "Deposit orders with a required Idempotency-Key and a signed token per order. The SPEI transfer is simulated; the delivery is a real Stellar testnet transaction. The Etherfuse sandbox quotes, processes and delivers USDC orders to registered wallets; orders in XLM or with provider \"self_test\" are paid by our own testnet account, idempotent through a marker account.",
  "Testnet payments":
    "Real payments and claimable balances on the Stellar testnet with sk_test and a required Idempotency-Key. No database: the id is the transaction hash and the key travels as a marker in the memo hash, together with a 1 XLM marker account that makes it unique on the network (no time window). Test assets only, with no real value.",
  Beta: "Money movement: planned, not implemented yet. Today these routes return 501 not_implemented in JSON.",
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
      const wait = e.retryAfter === undefined ? "" : e.retryAfter === "variable" ? " · Retry-After: seconds remaining" : ` · Retry-After: ${e.retryAfter}`;
      examples[key] = { summary: `${e.code}${wait}`, value: { error: { code: e.code, message: e.message } } };
    }
    const retry = list.filter((e) => e.retryAfter !== undefined);
    const fixed = [...new Set(retry.filter((e) => typeof e.retryAfter === "number").map((e) => `${e.code}: ${e.retryAfter} s`))];
    const variable = [...new Set(retry.filter((e) => e.retryAfter === "variable").map((e) => e.code))];
    const windowed = variable.filter((code) => code !== "pending_orders_limit");
    const retryText = [
      fixed.length ? fixed.join(", ") : "",
      windowed.length ? `${windowed.join(", ")}: time until the window resets` : "",
      windowed.length < variable.length ? "pending_orders_limit: time until the oldest unpaid order expires" : "",
    ]
      .filter(Boolean)
      .join("; ");
    out[String(status)] = {
      description: codes.join(", ") + (retryText ? `. Retry-After (${retryText}).` : "."),
      ...(retry.length
        ? { headers: { "Retry-After": { schema: { type: "integer", minimum: 1 }, description: `Seconds to wait before retrying (${retryText}).` } } }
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
    "X-Request-Id": { schema: { type: "string", pattern: "^req_[0-9a-f]{32}$" }, description: "Id of this request. Send it to us when you report a problem. Responses cached by the CDN do not carry it." },
    "X-RateLimit-Limit": { schema: { type: "integer" }, description: "Requests allowed per minute (60 per IP; 300 per app with sk_test on /verify/* and /quote)." },
    "X-RateLimit-Remaining": { schema: { type: "integer" }, description: "Requests you have left in the window." },
    "X-RateLimit-Reset": { schema: { type: "integer" }, description: "Unix epoch when the window resets." },
  };
  // Una respuesta que guarda la CDN (cache: público) no lleva X-RateLimit-*: los repetiría a otros clientes. Con llave
  // (/quote con Authorization) sí los lleva, pero ese caso no cambia el contrato público.
  const okRateHeaders = ep.status === "live" && !ep.cache;
  const responses: Record<string, object> = {
    [String(ep.responseStatus)]: {
      description: ep.cache ? `OK. Public response cached by the CDN (${ep.cache}): no X-RateLimit-* headers.` : ep.responseStatus === 201 ? "Created" : "OK",
      ...(okRateHeaders ? { headers: rateHeaders } : {}),
      content: { "application/json": { schema: okSchema, example: ep.response } },
    },
  };
  if (ep.errors) {
    Object.assign(responses, errorResponses(ep.errors));
  } else if (ep.method === "POST" && bodyParams.length) {
    responses["400"] = errorResp(
      ep.id === "verify-clabe"
        ? "Invalid body: invalid_json, invalid_body, missing_clabe or invalid_clabe_format."
        : ep.id === "verify-stellar"
          ? "Invalid body: invalid_json, invalid_body, missing_address, invalid_network or secret_key_detected (you sent an S… secret key: we don't store it, but rotate it)."
          : "Invalid body: invalid_json, invalid_body, missing_<field> or invalid_<field>.",
    );
    responses["413"] = errorResp("The body is larger than 8 KB (payload_too_large).");
    responses["415"] = errorResp("Content-Type other than application/json (unsupported_media_type).");
  }
  if (ep.id === "quote")
    responses["400"] = errorResp(
      "missing_amount, invalid_amount, conflicting_amount, amount_too_low, amount_too_high, amount_out_of_range (Etherfuse only), invalid_asset, invalid_source_asset, invalid_pair, invalid_provider or provider_asset_not_supported.",
    );
  // Registrar otra vez la misma wallet no crea nada: 200 en lugar de 201.
  if (ep.id === "ramp-wallets-create")
    responses["200"] = { description: "The wallet was already registered (reused: true).", headers: rateHeaders, content: { "application/json": { schema: okSchema } } };
  if (ep.id === "webhooks-test")
    responses["400"] = errorResp(
      "invalid_json, invalid_body, missing_url, invalid_url, invalid_type or a rejected URL: url_scheme, url_port, url_credentials, url_numeric_host, url_host_encoded, url_internal_host, url_blocked_ip, dns_failed.",
    );
  if (ep.status === "live") responses["405"] = errorResp(`Method not allowed; use ${ep.method} (method_not_allowed). Includes the Allow header.`);
  if (ep.status === "beta") {
    // Planeado: la forma de arriba es el diseño. Hoy la ruta existe y responde 501 en JSON.
    responses["501"] = {
      description: "Not implemented yet (not_implemented). This is what the route returns today.",
      content: {
        "application/json": {
          schema: ref("Error"),
          example: { error: { code: "not_implemented", message: `${ep.method} /api/v1${ep.path} es un endpoint planeado (beta en /openapi.json) y todavía no está implementado. Lo que ya funciona en testnet está en /desarrolladores.` } },
        },
      },
    };
  }
  if (ep.auth === "secret") {
    responses["401"] ??= errorResp("missing_api_key, invalid_api_key or expired_api_key. Includes WWW-Authenticate: Bearer.");
    responses["403"] ??= errorResp("You used a pk_test_ on a private endpoint (publishable_key_not_allowed).");
  }
  if (ep.auth === "optional" || ep.group === "verificacion") {
    responses["401"] = errorResp(
      ep.id === "ramp-orders-create-test"
        ? "An Etherfuse order (the default in USDC) or webhookUrl without a key (missing_api_key), or an invalid key (invalid_api_key, expired_api_key). Orders in XLM or with provider self_test need no key."
        : "You sent Authorization with an invalid key (invalid_api_key, expired_api_key). Without Authorization no key is needed.",
    );
    responses["503"] ??= errorResp("You sent Authorization but the server has no keys configured (not_configured).");
  }
  if (ep.idempotent) {
    // Con errores declarados (endpoints en vivo), 409 y 422 ya traen sus ejemplos reales: no los pisamos.
    responses["409"] ??= errorResp("Another request with the same Idempotency-Key is still in progress.");
    responses["422"] ??= errorResp("Idempotency-Key reused with a different body.");
    if (ep.status === "live" && ep.responseStatus === 201) {
      responses["200"] = {
        description: "Retry with the same Idempotency-Key: the same resource with its current status, without creating it or moving money again.",
        headers: { ...rateHeaders, "Idempotent-Replayed": { schema: { const: "true" }, description: "This response is for a resource that already existed." } },
        content: { "application/json": { schema: okSchema } },
      };
    }
  }
  // Con errores declarados, el 429 ya viene en ep.errors (rate_limited y los límites propios).
  if (!ep.errors?.some((e) => e.http === 429)) {
    responses["429"] = {
      ...errorResp(
        ep.id === "keys-create"
          ? "rate_limited or key_creation_limited (5 pairs per hour per IP)."
          : ep.id === "webhooks-test"
            ? "rate_limited or webhook_test_limited (10 sends per minute per key)."
            : "Per-minute request limit (rate_limited).",
      ),
      headers: { "Retry-After": { schema: { type: "integer" }, description: "Seconds to wait." } },
    };
  }
  responses["500"] = errorResp("Unexpected error (internal_error).");
  if (ep.id === "quote")
    responses["502"] = errorResp("With provider=etherfuse_sandbox: its sandbox rejected the quote (provider_rejected) or returned something unexpected (provider_unexpected_response).");
  if (ep.id === "quote")
    responses["503"] = {
      ...errorResp(
        "fx_unavailable: no exchange rate and no saved value from the last 10 minutes (Retry-After: 30). dex_unavailable: no XLM/USDC price from Horizon mainnet and no saved one (Retry-After: 10, or the time until this server has mainnet lookups again). provider_unavailable: with provider=etherfuse_sandbox, its sandbox didn't respond (Retry-After). provider_asset_unavailable: its sandbox no longer offers Circle's test USDC (Retry-After: 300). Also not_configured if that provider has no key on this server, or if you sent Authorization and the server has no keys configured (no Retry-After).",
      ),
      headers: { "Retry-After": { schema: { type: "integer", minimum: 1 }, description: "Seconds to wait (not on not_configured)." } },
    };
  if (ep.group === "llaves-y-webhooks")
    responses["503"] = errorResp(
      ep.id === "webhooks-deliveries"
        ? "The server doesn't have the key secret or a database configured (not_configured), or the database didn't respond (database_unavailable)."
        : "The server doesn't have the key secret configured (not_configured).",
    );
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
    summary: "Mexican peso money infrastructure on Stellar.",
    description:
      "Endpoints with x-status: live respond today. Verification, network, quote and status need no key (60/min per IP; an optional sk_test raises it to 300/min on /verify/* and /quote). /me and /webhooks/* require Bearer sk_test_, created with POST /keys (test mode: keys expire after 30 days, can't be revoked, /webhooks/test events are simulated). The test ramp (/ramp/*) creates an order with a signed token, simulates the SPEI transfer and settles for real on the Stellar testnet. The Etherfuse sandbox quotes, processes and delivers USDC orders to wallets registered with POST /ramp/wallets; both calls need Bearer sk_test_, with up to 3 unpaid orders per app and 20 overall (429 pending_orders_limit) (poll GET /ramp/orders/{id} until it's no longer sending); orders in XLM or with provider self_test need no key and are paid by our own testnet account (idempotent through a marker account; 503 settlement_pending and horizon_lagging include Retry-After). /payments and /claims move real test XLM or USDC on testnet, with no real value, using sk_test and a required Idempotency-Key (cap of 10 XLM or 10 USDC per movement; if the testnet account would fall below its 300 XLM floor, 503 treasury_low without sending anything); there is no mainnet here. GET /evidence lists the real testnet ramp settlements, payments and claimable balances, and the orders Etherfuse delivered. /verify/*, /quote and /sponsor have open CORS without credentials (Access-Control-Allow-Origin: *; the preflight allows Content-Type and X-Mongli-Client, plus Authorization on /verify/* and /quote and X-Client-Name/X-Client-Version on /sponsor; X-RateLimit-*, Retry-After and X-Request-Id are exposed); routes that use sk_test have no CORS. Responses cached by the CDN (network, status, evidence, quote without a key, GET /sponsor) carry no X-RateLimit-* or X-Request-Id headers; errors and no-store responses do. A path with an invalid percent-encoding returns 400 invalid_path. Every 503 carries Retry-After except not_configured and mainnet_account_rejected. Status lookups that reach Horizon (GET /ramp/orders/{id}, /payments/{id}, /claims/{id} and the lookups inside simulate-deposit, /payments and /claims) are capped at 30 per minute per IP (429 lookups_limited). Endpoints with x-status: beta are planned and return 501 not_implemented today; their shape may change. A route that doesn't exist returns 404 not_found in JSON. Error messages (error.message) are in Spanish by default and in English with Accept-Language: en; use error.code in your code. Human-readable docs: /desarrolladores. " +
      CONTACTO.linea.en +
      ".",
    contact: { name: "Mongli.mou team", url: "https://t.me/alfa_edg" },
    "x-telegram": CONTACTO.telegrams.map((u) => `@${u}`),
    "x-docs": API_BASE.replace(/\/api\/v1$/, "/desarrolladores"),
  },
  servers: [{ url: API_BASE, description: "Production (public demo)" }, { url: "/api/v1", description: "Same origin (local or preview)" }],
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
          "A unique value of yours (a UUID works). On /ramp/orders the order and its key are stored: the same key returns the same order and token. On /payments and /claims, with no database: the key is turned with HMAC into a marker that goes in the testnet transaction's memo hash, and that transaction creates a 1 XLM marker account that only the server can compute: it's recognized as long as the testnet exists, and the network rejects a second send with the same key. Retrying with the same key returns the same resource (200 + Idempotent-Replayed: true); with a different body, 422.",
        schema: { type: "string", minLength: 1, maxLength: 255, pattern: "^[\\x21-\\x7e](?:[\\x20-\\x7e]*[\\x21-\\x7e])?$" },
      },
    },
    securitySchemes: {
      secretKey: { type: "http", scheme: "bearer", description: "Secret key sk_test_… (server only). Created with POST /keys; expires after 30 days." },
    },
  },
};

writeFileSync(join(process.cwd(), "public/openapi.json"), JSON.stringify(doc, null, 2) + "\n");
console.log("paths", Object.keys(paths).length, "ops", ENDPOINTS.length, "tags", doc.tags.length);
