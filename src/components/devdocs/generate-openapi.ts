/* Genera public/openapi.json a partir de spec.ts.
   Uso (desde la raíz): pnpm exec tsx src/components/devdocs/generate-openapi.ts */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ENDPOINTS, API_BASE } from "./spec";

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
};

const TAGS: Record<string, string> = {
  verificacion: "Verificación",
  "red-y-precios": "Red, precios y estado",
  "llaves-y-webhooks": "Llaves de prueba y webhooks",
  beta: "Beta",
};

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

const withDefault = (schema: object, def?: string) => (def === undefined ? schema : { ...schema, default: def });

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
  else if (ep.auth === "optional") op.security = [{}, { secretKey: [] }];
  else op.security = [];
  const params: object[] = ep.params
    .filter((p) => p.in === "query")
    .map((p) => ({ name: p.name, in: "query", required: p.required, description: p.description, schema: withDefault(typeToSchema(p.type), p.default) }));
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
      required: true,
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
  if (ep.method === "POST" && bodyParams.length) {
    responses["400"] = errorResp("Cuerpo inválido: invalid_json, invalid_body, missing_<campo> o invalid_<campo>.");
    responses["413"] = errorResp("El cuerpo pasa de 8 KB (payload_too_large).");
    responses["415"] = errorResp("Content-Type distinto de application/json (unsupported_media_type).");
  }
  if (ep.id === "quote") responses["400"] = errorResp("missing_amount, invalid_amount, amount_too_low, amount_too_high, invalid_asset, invalid_source_asset o invalid_pair.");
  if (ep.id === "webhooks-test")
    responses["400"] = errorResp(
      "invalid_json, invalid_body, missing_url, invalid_url, invalid_type o URL rechazada: url_scheme, url_port, url_credentials, url_numeric_host, url_host_encoded, url_internal_host, url_blocked_ip, dns_failed.",
    );
  if (ep.status === "live") responses["405"] = errorResp(`Método no permitido; usa ${ep.method} (method_not_allowed). Trae el encabezado Allow.`);
  if (ep.status === "beta") responses["401"] = errorResp("Llave ausente o inválida.");
  if (ep.auth === "secret") {
    responses["401"] = errorResp("missing_api_key, invalid_api_key o expired_api_key. Trae WWW-Authenticate: Bearer.");
    responses["403"] = errorResp("Usaste una pk_test_ en un endpoint privado (publishable_key_not_allowed).");
  }
  if (ep.auth === "optional") responses["401"] = errorResp("Mandaste Authorization con una llave inválida (invalid_api_key, expired_api_key).");
  if (ep.idempotent) {
    responses["409"] = errorResp("Otra petición con la misma Idempotency-Key sigue en curso.");
    responses["422"] = errorResp("Idempotency-Key reutilizada con otro cuerpo.");
  }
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
    title: "API de Mongli.mou",
    version: "1.0.0-beta",
    summary: "Infraestructura de dinero en pesos sobre Stellar.",
    description:
      "Endpoints con x-status: live responden hoy. Verificación, red, cotización y estado no piden llave (60/min por IP; una sk_test opcional sube a 300/min en /verify/* y /quote). /me y /webhooks/* exigen Bearer sk_test_, que se crea con POST /keys (modo prueba: vencen a los 30 días, no se pueden revocar, eventos simulados). Endpoints con x-status: beta están planeados y todavía no responden; su forma puede cambiar. Documentación legible: /desarrolladores.",
    contact: { name: "Mongli.mou", url: API_BASE.replace(/\/api\/v1$/, "/desarrolladores") },
  },
  servers: [{ url: API_BASE, description: "Producción (demo pública)" }, { url: "/api/v1", description: "Mismo origen (local o vista previa)" }],
  tags: [
    { name: "Verificación", description: "Validación de correo, CLABE, RFC, CURP y direcciones Stellar." },
    { name: "Red, precios y estado", description: "Lecturas en vivo de Stellar, cotización de depósito y retiro en pesos, y estado del servicio." },
    { name: "Llaves de prueba y webhooks", description: "Llaves sk_test/pk_test sin estado y webhooks de ejemplo firmados con Standard Webhooks." },
    { name: "Beta", description: "Dinero en movimiento: planeado, todavía no responde." },
  ],
  paths,
  components: {
    schemas,
    parameters: {
      IdempotencyKey: {
        name: "Idempotency-Key",
        in: "header",
        required: true,
        description: "UUID tuyo. Se guarda 24 h; reintentar con la misma llave devuelve la misma respuesta.",
        schema: { type: "string", format: "uuid" },
      },
    },
    securitySchemes: {
      secretKey: { type: "http", scheme: "bearer", description: "Llave secreta sk_test_… (solo servidor). Se crea con POST /keys; vence a los 30 días." },
    },
  },
};

writeFileSync(join(process.cwd(), "public/openapi.json"), JSON.stringify(doc, null, 2) + "\n");
console.log("paths", Object.keys(paths).length, "ops", ENDPOINTS.length);
