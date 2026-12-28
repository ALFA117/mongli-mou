import Link from "next/link";
import { FileJson, ShieldAlert, Gauge, KeyRound, BookOpen, TriangleAlert, Webhook, ArrowLeftRight, Send } from "lucide-react";
import { IconCode } from "@/components/brand/icons";
import { MonkeyMark } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { Rutas } from "@/components/compacto/Rutas";
import { CodeBlock } from "./CodeBlock";
import { DocsNav, type NavItem, type NavSection } from "./DocsNav";
import { EndpointSection, StatusBadge, TextoPartido, esTextoLargo } from "./EndpointSection";
import { API_BASE, GROUPS, endpoints, errorCodes, groups } from "./spec";
import {
  ATTEMPTS_PER_HOUR_PER_APP,
  ATTEMPTS_PER_HOUR_PER_IP,
  MAX_SOURCE_XLM_FOR_USDC,
  MOVEMENTS_PER_HOUR_GLOBAL,
  MOVEMENTS_PER_HOUR_PER_APP,
  MOVEMENTS_PER_HOUR_PER_IP,
  PAYMENT_CAPS,
} from "@/lib/server/payments";
import { ETHERFUSE_SANDBOX_MAX_MXN } from "@/lib/server/etherfuse";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";
import { QUOTE_LIMITS } from "@/lib/server/quote";
import { walletProofText } from "@/lib/ramp-wallet";
import { ruta, type Lang } from "@/lib/i18n";

const GUIDES: Record<Lang, NavItem[]> = {
  es: [
    { id: "introduccion", label: "Introducción" },
    { id: "autenticacion", label: "Autenticación" },
    { id: "webhooks", label: "Webhooks" },
    { id: "rampa-testnet-guia", label: "Rampa en testnet" },
    { id: "pagos-testnet-guia", label: "Pagos en testnet" },
    { id: "errores", label: "Errores" },
    { id: "limites", label: "Límites" },
    { id: "sdk", label: "SDK" },
  ],
  en: [
    { id: "introduccion", label: "Introduction" },
    { id: "autenticacion", label: "Authentication" },
    { id: "webhooks", label: "Webhooks" },
    { id: "rampa-testnet-guia", label: "Testnet ramp" },
    { id: "pagos-testnet-guia", label: "Testnet payments" },
    { id: "errores", label: "Errors" },
    { id: "limites", label: "Limits" },
    { id: "sdk", label: "SDK" },
  ],
};

const HOST = API_BASE.replace(/^https?:\/\//, "").replace(/\/api\/v1$/, "");

const QUICKSTART = `curl -X POST "${API_BASE}/verify/clabe" \\
  -H "Content-Type: application/json" \\
  -d '{"clabe":"002180012345678906"}'`;

/* Los ejemplos de código existen en los dos idiomas (comentarios, variables y mensajes del lado del cliente).
   Lo que responde la API (códigos y mensajes) queda igual en los dos: la API no se traduce. */
const CREATE_KEYS: Record<Lang, string> = {
  es: `# 1. Crea un par de llaves de prueba (5 por hora por IP)
curl -X POST "${API_BASE}/keys"

# 2. Guarda la sk_test en tu servidor y úsala como Bearer
export MONGLI_SECRET_KEY="sk_test_..."
curl "${API_BASE}/me" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY"`,
  en: `# 1. Create a pair of test keys (5 per hour per IP)
curl -X POST "${API_BASE}/keys"

# 2. Keep the sk_test on your server and send it as a Bearer token
export MONGLI_SECRET_KEY="sk_test_..."
curl "${API_BASE}/me" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY"`,
};

const RAMP_FLOW: Record<Lang, string> = {
  es: `# Las órdenes de Etherfuse piden tu sk_test_ (gratis en /consola): export MONGLI_SECRET_KEY=sk_test_…

# 0. Una sola vez: tu wallet de prueba, con trustline al USDC de Circle y registrada en Etherfuse
stellar keys generate prueba --network testnet --fund
export MI_CUENTA_G="$(stellar keys address prueba)"
stellar tx new change-trust --source-account prueba --network testnet \\
  --line "USDC:${TESTNET_USDC_ISSUER}"
FIRMA=$(stellar message sign "${walletProofText("$MI_CUENTA_G")}" --sign-with-key prueba)
curl -X POST "${API_BASE}/ramp/wallets" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"address":"'$MI_CUENTA_G'","signature":"'$FIRMA'"}'
# → 201 {"provider":"etherfuse_sandbox","registered":true,"ready":true,…}

# 1. Orden de prueba en USDC: la cotiza y la procesa el sandbox de Etherfuse
curl -X POST "${API_BASE}/ramp/orders" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"'$MI_CUENTA_G'"}'
# → 201 {"provider":"etherfuse_sandbox","id":"onr_test_6x7prsgdt6aw","status":"awaiting_deposit",
#        "amountOut":10.0057647,"token":"ord_…","payment":{"simulated":true,…}}
# ¿Se cortó la red? Repite con la MISMA llave → 200, la misma orden y el mismo token

# 2. Simula el SPEI: Etherfuse empieza a entregar el USDC en la testnet de Stellar
curl -X POST "${API_BASE}/ramp/orders/onr_test_6x7prsgdt6aw/simulate-deposit" \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'
# → 200 {"status":"sending","reused":false,…}
# Repetirlo no paga dos veces: responde con "reused": true.

# 3. Consulta el estado cada 5 segundos; la entrega tarda unos 2 minutos
curl "${API_BASE}/ramp/orders/onr_test_6x7prsgdt6aw" -H "X-Order-Token: ord_…"
# → 200 {"status":"completed","settlement":{"asset":"USDC","amount":"10.0057647",
#        "hash":"9c5c7851…286bc1","ledger":6392201,"signedByEtherfuse":true,…}}

# Sin wallet registrada ni llave: con "asset":"XLM" paga nuestra cuenta y el paso 2 ya responde "completed".`,
  en: `# Etherfuse orders need your sk_test_ (free at /consola): export MONGLI_SECRET_KEY=sk_test_…

# 0. Once: your test wallet, with a trustline to the USDC from Circle and registered with Etherfuse
stellar keys generate tester --network testnet --fund
export MY_G_ACCOUNT="$(stellar keys address tester)"
stellar tx new change-trust --source-account tester --network testnet \\
  --line "USDC:${TESTNET_USDC_ISSUER}"
SIGNATURE=$(stellar message sign "${walletProofText("$MY_G_ACCOUNT")}" --sign-with-key tester)
curl -X POST "${API_BASE}/ramp/wallets" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"address":"'$MY_G_ACCOUNT'","signature":"'$SIGNATURE'"}'
# → 201 {"provider":"etherfuse_sandbox","registered":true,"ready":true,…}

# 1. Test order in USDC: the Etherfuse sandbox quotes it and processes it
curl -X POST "${API_BASE}/ramp/orders" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"'$MY_G_ACCOUNT'"}'
# → 201 {"provider":"etherfuse_sandbox","id":"onr_test_6x7prsgdt6aw","status":"awaiting_deposit",
#        "amountOut":10.0057647,"token":"ord_…","payment":{"simulated":true,…}}
# Network dropped? Repeat with the SAME key → 200, the same order and the same token

# 2. Simulate the SPEI: Etherfuse starts delivering the USDC on the Stellar testnet
curl -X POST "${API_BASE}/ramp/orders/onr_test_6x7prsgdt6aw/simulate-deposit" \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'
# → 200 {"status":"sending","reused":false,…}
# Repeating it never pays twice: it returns "reused": true.

# 3. Check the status every 5 seconds; delivery takes about 2 minutes
curl "${API_BASE}/ramp/orders/onr_test_6x7prsgdt6aw" -H "X-Order-Token: ord_…"
# → 200 {"status":"completed","settlement":{"asset":"USDC","amount":"10.0057647",
#        "hash":"9c5c7851…286bc1","ledger":6392201,"signedByEtherfuse":true,…}}

# No registered wallet or key? With "asset":"XLM" our account pays and step 2 already returns "completed".`,
};

const RAMP_CONFIRM: Record<Lang, string> = {
  es: `// Simula el SPEI y espera la confirmación de testnet sin pagar dos veces.
const REINTENTABLES = new Set(["settlement_pending", "horizon_lagging", "settlement_lookup_incomplete", "global_limit_unavailable", "horizon_unavailable", "lookups_limited", "provider_unavailable"]);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function liquidar(id: string, token: string) {
  const orden = \`${API_BASE}/ramp/orders/\${id}\`;
  const simular = () =>
    fetch(\`\${orden}/simulate-deposit\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

  let res = await simular();
  let pausa = 2_000;
  for (let intento = 0; intento < 24; intento++) { // unos 7 minutos
    const data = await res.json();
    if (res.ok && data.status === "completed") return data; // data.settlement.hash
    if (res.ok && ["expired", "failed", "refunded"].includes(data.status)) throw new Error(\`La orden terminó sin entrega: \${data.status}\`);
    if (!res.ok && !REINTENTABLES.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
    if (res.ok && data.status === "awaiting_deposit" && data.depositAccepted !== false) {
      res = await simular(); // nada salió y sigue vigente: volver a simular es seguro, no paga dos veces
      continue;
    }
    // 503, 429 lookups_limited, «sending» (lo normal con Etherfuse, unos 2 minutos) o vencida sin confirmar (depositAccepted: false):
    // espera lo que pida Retry-After, nunca menos que la pausa creciente, y vuelve a consultar
    const retryAfter = Number(res.headers.get("Retry-After")) * 1000 || 0;
    await espera(Math.max(retryAfter, pausa));
    pausa = Math.min(pausa * 2, 20_000);
    res = await fetch(orden, { headers: { "X-Order-Token": token } });
  }
  throw new Error("Testnet no confirmó a tiempo. Consulta más tarde: no se pagará dos veces.");
}`,
  en: `// Simulate the SPEI and wait for the testnet confirmation without paying twice.
const RETRYABLE = new Set(["settlement_pending", "horizon_lagging", "settlement_lookup_incomplete", "global_limit_unavailable", "horizon_unavailable", "lookups_limited", "provider_unavailable"]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function settle(id: string, token: string) {
  const order = \`${API_BASE}/ramp/orders/\${id}\`;
  const simulate = () =>
    fetch(\`\${order}/simulate-deposit\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

  let res = await simulate();
  let pause = 2_000;
  for (let attempt = 0; attempt < 24; attempt++) { // about 7 minutes
    const data = await res.json();
    if (res.ok && data.status === "completed") return data; // data.settlement.hash
    if (res.ok && ["expired", "failed", "refunded"].includes(data.status)) throw new Error(\`The order ended without a delivery: \${data.status}\`);
    if (!res.ok && !RETRYABLE.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
    if (res.ok && data.status === "awaiting_deposit" && data.depositAccepted !== false) {
      res = await simulate(); // nothing went out and it's still open: simulating again is safe, it never pays twice
      continue;
    }
    // 503, 429 lookups_limited, "sending" (normal with Etherfuse, about 2 minutes) or expired but not confirmed yet (depositAccepted: false):
    // wait as long as Retry-After asks, never less than the growing pause, and look it up again
    const retryAfter = Number(res.headers.get("Retry-After")) * 1000 || 0;
    await wait(Math.max(retryAfter, pause));
    pause = Math.min(pause * 2, 20_000);
    res = await fetch(order, { headers: { "X-Order-Token": token } });
  }
  throw new Error("Testnet did not confirm in time. Check again later: it will not pay twice.");
}`,
};

const PAYMENTS_FLOW: Record<Lang, string> = {
  es: `export MONGLI_SECRET_KEY="sk_test_..."   # de POST /keys, solo en tu servidor

# 1. Pago real en testnet: 1 XLM de prueba a una cuenta G…
curl -X POST "${API_BASE}/payments" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: pedido-1042" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00"}'
# → 201 {"id":"pay_d8e2437d…a794","status":"completed","amount":"1.0000000",
#        "hash":"d8e2437d…a794","ledger":6099478,"explorerUrl":"https://stellar.expert/…"}

# 2. ¿Se cortó la red? Repite EXACTAMENTE la misma petición (misma Idempotency-Key)
# → 200 + Idempotent-Replayed: true, el mismo id y el mismo hash. No sale otro pago.
#   Con la misma llave y otro monto → 422 idempotency_mismatch.

# 3. Consulta el pago cuando quieras (se reconstruye desde Horizon)
curl "${API_BASE}/payments/pay_d8e2437d…a794" -H "Authorization: Bearer $MONGLI_SECRET_KEY"

# 4. «Te mandé dinero, reclámalo»: saldo reclamable por 7 días
curl -X POST "${API_BASE}/claims" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: regalo-ana-1" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00","expiresInDays":7}'
# → 201 {"id":"clm_02110fa0…cd2a","status":"pending","balanceId":"00000000eeefa2e9…a9dc",
#        "expiresAt":"2026-12-13T01:37:23Z","claimPage":"/reclamar/clm_02110fa0…cd2a"}

curl "${API_BASE}/claims/clm_02110fa0…cd2a" -H "Authorization: Bearer $MONGLI_SECRET_KEY"
# → 200 {"status":"claimed","claimHash":"a04b131d…c4ca",…}   (pending · expired · claimed · reclaimed)`,
  en: `export MONGLI_SECRET_KEY="sk_test_..."   # from POST /keys, on your server only

# 1. Real testnet payment: 1 test XLM to a G… account
curl -X POST "${API_BASE}/payments" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: order-1042" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00"}'
# → 201 {"id":"pay_d8e2437d…a794","status":"completed","amount":"1.0000000",
#        "hash":"d8e2437d…a794","ledger":6099478,"explorerUrl":"https://stellar.expert/…"}

# 2. Network dropped? Repeat the EXACT same request (same Idempotency-Key)
# → 200 + Idempotent-Replayed: true, the same id and the same hash. No second payment goes out.
#   Same key with a different amount → 422 idempotency_mismatch.

# 3. Look up the payment whenever you want (rebuilt from Horizon)
curl "${API_BASE}/payments/pay_d8e2437d…a794" -H "Authorization: Bearer $MONGLI_SECRET_KEY"

# 4. "I sent you money, claim it": claimable balance for 7 days
curl -X POST "${API_BASE}/claims" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: gift-ana-1" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00","expiresInDays":7}'
# → 201 {"id":"clm_02110fa0…cd2a","status":"pending","balanceId":"00000000eeefa2e9…a9dc",
#        "expiresAt":"2026-12-13T01:37:23Z","claimPage":"/reclamar/clm_02110fa0…cd2a"}

curl "${API_BASE}/claims/clm_02110fa0…cd2a" -H "Authorization: Bearer $MONGLI_SECRET_KEY"
# → 200 {"status":"claimed","claimHash":"a04b131d…c4ca",…}   (pending · expired · claimed · reclaimed)`,
};

const PAYMENTS_RETRY: Record<Lang, string> = {
  es: `// Paga una vez aunque la red se corte: la Idempotency-Key sale de TU id de pedido.
const REINTENTABLES = new Set(["idempotency_in_progress", "payment_pending", "horizon_lagging", "idempotency_lookup_incomplete", "movements_busy", "global_limit_unavailable", "horizon_unavailable"]);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function pagar(pedidoId: string, destino: string, monto: string) {
  let pausa = 2_000;
  for (let intento = 0; intento < 6; intento++) {
    const res = await fetch("${API_BASE}/payments", {
      method: "POST",
      headers: {
        Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,
        "Idempotency-Key": \`pedido-\${pedidoId}\`, // la MISMA en cada reintento
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ destination: destino, asset: "XLM", amount: monto }),
    }).catch(() => null); // corte de red: reintentar con la misma llave es seguro
    if (res) {
      const data = await res.json();
      if (res.ok) return data; // 201 nuevo o 200 con Idempotent-Replayed: true
      if (!REINTENTABLES.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
      pausa = Math.max(pausa, Number(res.headers.get("Retry-After")) * 1000 || 0);
    }
    await espera(pausa);
    pausa = Math.min(pausa * 2, 30_000);
  }
  throw new Error("Testnet no respondió a tiempo. Reintenta más tarde con la misma llave: no se pagará dos veces.");
}`,
  en: `// Pay once even if the network drops: the Idempotency-Key comes from YOUR order id.
const RETRYABLE = new Set(["idempotency_in_progress", "payment_pending", "horizon_lagging", "idempotency_lookup_incomplete", "movements_busy", "global_limit_unavailable", "horizon_unavailable"]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function pay(orderId: string, destination: string, amount: string) {
  let pause = 2_000;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch("${API_BASE}/payments", {
      method: "POST",
      headers: {
        Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,
        "Idempotency-Key": \`order-\${orderId}\`, // the SAME on every retry
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ destination, asset: "XLM", amount }),
    }).catch(() => null); // network drop: retrying with the same key is safe
    if (res) {
      const data = await res.json();
      if (res.ok) return data; // 201 new, or 200 with Idempotent-Replayed: true
      if (!RETRYABLE.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
      pause = Math.max(pause, Number(res.headers.get("Retry-After")) * 1000 || 0);
    }
    await wait(pause);
    pause = Math.min(pause * 2, 30_000);
  }
  throw new Error("Testnet did not answer in time. Retry later with the same key: it will not pay twice.");
}`,
};

const AUTH_HEADER = `GET /api/v1/me HTTP/1.1
Host: ${HOST}
Authorization: Bearer sk_test_eyJ2IjoxLCJhcHAiOi...

HTTP/1.1 200 OK
Cache-Control: no-store

{"ok":true,"app":"app_e8k2QQ6CZBBCTSUY","mode":"test","revocable":false,...}`;

const WEBHOOK_REQUEST = `POST /webhooks/mongli HTTP/1.1
Content-Type: application/json
User-Agent: Mongli-Webhooks/0.1 (+modo prueba)
webhook-id: msg_NPDo2B91xYmf
webhook-timestamp: 1796450091
webhook-signature: v1,dOU9BuDA3cDuvWuiIw/1Dq83/DENGnOR/DzzzMuaS3A=

{"type":"ramp.order.completed","timestamp":"2026-12-05T05:54:51.634Z",
 "data":{"app":"app_e8k2QQ6CZBBCTSUY","livemode":false,"simulated":true,...}}`;

const WEBHOOK_VERIFY: Record<Lang, string> = {
  es: `import { createHmac, timingSafeEqual } from "node:crypto";

// El whsec_… de GET /api/v1/webhooks/secret, guardado en una variable de entorno.
const SECRET = process.env.MONGLI_WEBHOOK_SECRET!;

export function verificarWebhook(headers: Headers, cuerpoCrudo: string) {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const firmas = headers.get("webhook-signature");
  if (!id || !ts || !firmas) throw new Error("Faltan encabezados");
  // Rechaza envíos de hace más de 5 minutos (o del futuro).
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Fuera de tiempo");

  const llave = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const esperada = createHmac("sha256", llave).update(\`\${id}.\${ts}.\${cuerpoCrudo}\`).digest();
  const valida = firmas.split(" ").some((f) => {
    const [version, firma = ""] = f.split(",");
    const recibida = Buffer.from(firma, "base64");
    return version === "v1" && recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
  });
  if (!valida) throw new Error("Firma inválida");
  return JSON.parse(cuerpoCrudo) as { type: string; data: Record<string, unknown> };
}

// Next.js: app/webhooks/mongli/route.ts
export async function POST(request: Request) {
  const cuerpo = await request.text(); // crudo: re-serializar el JSON rompe la firma
  try {
    const evento = verificarWebhook(request.headers, cuerpo);
    // Deduplica con webhook-id: es el mismo en cada reintento.
    console.log(evento.type);
    return new Response(null, { status: 204 });
  } catch {
    return new Response("firma inválida", { status: 400 });
  }
}`,
  en: `import { createHmac, timingSafeEqual } from "node:crypto";

// The whsec_… from GET /api/v1/webhooks/secret, kept in an environment variable.
const SECRET = process.env.MONGLI_WEBHOOK_SECRET!;

export function verifyWebhook(headers: Headers, rawBody: string) {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !ts || !signatures) throw new Error("Missing headers");
  // Reject deliveries older than 5 minutes (or from the future).
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Outside the time window");

  const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(\`\${id}.\${ts}.\${rawBody}\`).digest();
  const valid = signatures.split(" ").some((s) => {
    const [version, signature = ""] = s.split(",");
    const received = Buffer.from(signature, "base64");
    return version === "v1" && received.length === expected.length && timingSafeEqual(received, expected);
  });
  if (!valid) throw new Error("Invalid signature");
  return JSON.parse(rawBody) as { type: string; data: Record<string, unknown> };
}

// Next.js: app/webhooks/mongli/route.ts
export async function POST(request: Request) {
  const body = await request.text(); // raw: re-serializing the JSON breaks the signature
  try {
    const event = verifyWebhook(request.headers, body);
    // Deduplicate with webhook-id: it is the same on every retry.
    console.log(event.type);
    return new Response(null, { status: 204 });
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
}`,
};

const ERROR_EXAMPLE = `{
  "error": {
    "code": "missing_clabe",
    "message": "Falta el campo «clabe» (CLABE de 18 dígitos)."
  }
}`;

const RATE_EXAMPLE = `HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: 42
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1796433790

{"error":{"code":"rate_limited","message":"Demasiadas solicitudes. El límite es de 60 por minuto; intenta de nuevo en 42 s."}}`;

const BACKOFF: Record<Lang, string> = {
  es: `// Reintenta 429 y 5xx con espera exponencial (0.5 s, 1 s, 2 s, 4 s).
async function conReintentos(url: string, init?: RequestInit, intentos = 4) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    const reintentable = res.status === 429 || res.status >= 500;
    if (!reintentable || i >= intentos) return res;
    const espera = Number(res.headers.get("Retry-After")) * 1000 || 500 * 2 ** i;
    await new Promise((r) => setTimeout(r, espera));
  }
}`,
  en: `// Retry 429 and 5xx with exponential backoff (0.5 s, 1 s, 2 s, 4 s).
async function withRetries(url: string, init?: RequestInit, attempts = 4) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || i >= attempts) return res;
    const wait = Number(res.headers.get("Retry-After")) * 1000 || 500 * 2 ** i;
    await new Promise((r) => setTimeout(r, wait));
  }
}`,
};

function SectionTitle({ id, eyebrow, title, icon }: { id: string; eyebrow: string; title: string; icon: React.ReactNode }) {
  return (
    <header className="mb-5">
      <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
        {icon}
        {eyebrow}
      </p>
      <h2 id={`${id}-title`} className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight tracking-tight text-ink [font-family:var(--ff-display)]">
        {title}
      </h2>
    </header>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed text-muted [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">{children}</div>;
}

/* Texto secundario plegado, con el mismo estilo de prosa. Sin resumen, Detalle pone «Ver detalles» / «Show details». */
function Mas({ resumen, children }: { resumen?: string; children: React.ReactNode }) {
  return (
    <Detalle resumen={resumen}>
      <div className="space-y-3 text-[15px] leading-relaxed [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">{children}</div>
    </Detalle>
  );
}

/* Varios bloques de código de una guía en pestañas: se ve uno a la vez. */
function Codigos({ etiqueta, items }: { etiqueta: string; items: { id: string; label: string; bloque: React.ReactNode }[] }) {
  return <Pestanas etiqueta={etiqueta} tabs={items.map((i) => ({ id: i.id, label: i.label, contenido: i.bloque }))} />;
}

const SECTION = "scroll-mt-36 border-t border-line py-10 lg:scroll-mt-24";
const LINK = "font-semibold text-banana-fg underline-offset-4 hover:underline";
const LINK_TINTA = "font-semibold text-ink underline underline-offset-4";

export function DocsBody({ lang }: { lang: Lang }) {
  const en = lang === "en";
  const r = (path: string) => ruta(lang, path);
  const num = (n: number) => n.toLocaleString(en ? "en-US" : "es-MX");
  // Textos de la referencia en el idioma de la página (mismos ids y orden en los dos).
  const ENDPOINTS = endpoints(lang);
  const ERROR_CODES = errorCodes(lang);
  const grupos = groups(lang);
  const live = ENDPOINTS.filter((e) => e.status === "live");
  const beta = ENDPOINTS.filter((e) => e.status === "beta");

  const nav: NavSection[] = [
    { title: en ? "Guides" : "Guías", items: GUIDES[lang] },
    ...grupos.map((g) => ({
      title: g.title,
      items: ENDPOINTS.filter((e) => e.group === g.id).map((e) => ({
        id: e.id,
        label: e.title,
        method: e.method,
        badge: e.status,
      })),
    })),
  ];

  return (
    <>
    {/* La ruta va primero, antes del selector fijo de móvil, como en el resto del sitio. */}
    <Rutas />
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <aside className="contents lg:block lg:pt-2">
        <DocsNav sections={nav} />
      </aside>

      <div className="min-w-0">
        {/* ───────── Introducción ───────── */}
        <section id="introduccion" aria-labelledby="introduccion-title" className="scroll-mt-36 pb-10 lg:scroll-mt-24">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface/75 p-5 shadow-1 backdrop-blur-md sm:p-7">
            <div className="pointer-events-none absolute right-6 top-6 hidden rotate-6 sm:block" aria-hidden>
              <MonkeyMark className="size-16 drop-shadow-xl md:size-20" />
            </div>
            <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
              <IconCode className="size-4" /> {en ? "Documentation · v1" : "Documentación · v1"}
            </p>
            <h1 id="introduccion-title" className="max-w-xl text-h2 text-ink">
              {en ? "The Mongli.mou API" : "La API de Mongli.mou"}
            </h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-lg">
              {en ? (
                <>
                  A JSON REST API to validate data, read the Stellar network, quote peso deposits and withdrawals, and test signed
                  webhooks. <strong className="text-ink">Live</strong> answers today; <strong className="text-ink">Beta</strong> is the
                  design of what comes next.
                </>
              ) : (
                <>
                  API REST con JSON para validar datos, leer la red Stellar, cotizar depósitos y retiros en pesos y probar webhooks firmados.{" "}
                  <strong className="text-ink">En vivo</strong> responde hoy; <strong className="text-ink">Beta</strong> es el diseño
                  de lo que sigue.
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href="/openapi.json"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-banana px-4 text-[15px] font-semibold text-banana-ink shadow-glow transition-colors hover:bg-banana-strong"
              >
                <FileJson className="size-4" aria-hidden /> OpenAPI 3.1
              </a>
              <Link
                href={r("/desarrolladores/inicio-rapido")}
                prefetch={false}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-banana/50 bg-banana-soft/40 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-banana"
              >
                <Send className="size-4 text-banana-fg" aria-hidden /> {en ? "Quickstart" : "Inicio rápido"}
              </Link>
              <a
                href="#status"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
              >
                <Gauge className="size-4" aria-hidden /> {en ? "Service status" : "Estado del servicio"}
              </a>
            </div>
            <p className="mt-3 text-sm text-muted">
              {en ? (
                <>
                  Quickstart for the money flow, in six curl steps: keys, a testnet account, a quote, a ramp order settled on testnet
                  (simulated SPEI), a payment and a claimable balance.
                </>
              ) : (
                <>
                  Quickstart del flujo de dinero, en seis pasos con curl: llaves, cuenta de testnet, cotización, orden de rampa liquidada en
                  testnet (SPEI simulado), pago y saldo reclamable. <span lang="en">In English.</span>
                </>
              )}
            </p>
            <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm">
              {(en
                ? [
                    { k: "Live", v: String(live.length), d: "endpoints" },
                    { k: "Beta", v: String(beta.length), d: "endpoints" },
                    { k: "Limit", v: "60", d: "requests/min" },
                    { k: "Format", v: "JSON", d: "UTF-8" },
                  ]
                : [
                    { k: "En vivo", v: String(live.length), d: "endpoints" },
                    { k: "Beta", v: String(beta.length), d: "endpoints" },
                    { k: "Límite", v: "60", d: "peticiones/min" },
                    { k: "Formato", v: "JSON", d: "UTF-8" },
                  ]
              ).map((s) => (
                <div key={s.k} className="flex items-baseline gap-1.5">
                  <dt className="text-subtle">{s.k}</dt>
                  <dd className="font-mono font-bold text-ink">
                    {s.v} <span className="text-xs font-medium text-muted">{s.d}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <p>
                  Every route lives under <code>{API_BASE}</code>. JSON in and out, dates in ISO 8601 (UTC).
                </p>
              ) : (
                <p>
                  Todas las rutas viven bajo <code>{API_BASE}</code>. JSON de ida y vuelta, fechas en ISO 8601 (UTC).
                </p>
              )}
              <Mas resumen={en ? "Amounts, data sources and OpenAPI" : "Montos, fuentes de datos y OpenAPI"}>
                {en ? (
                  <>
                    <p>
                      In the beta endpoints, amounts will be decimal strings (<code>&quot;25.00&quot;</code>) so no cents are lost.
                    </p>
                    <p>
                      The live endpoints query real services: Stellar&apos;s <strong>Horizon</strong> (mainnet and testnet), the Stellar
                      order book (SDEX), a public exchange-rate provider and DNS for MX records. If one of them fails, the response says
                      so; we never make up the data.
                    </p>
                    <p>
                      Prefer your own client? Import the{" "}
                      <a href="/openapi.json" className={LINK}>
                        OpenAPI 3.1
                      </a>{" "}
                      spec into Postman, Insomnia or your favorite SDK generator.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      En los endpoints beta los montos irán como decimal en texto (<code>&quot;25.00&quot;</code>) para no perder
                      centavos.
                    </p>
                    <p>
                      Los endpoints en vivo consultan servicios reales: <strong>Horizon</strong> de Stellar (mainnet y testnet), el
                      libro de órdenes de Stellar (SDEX), un proveedor público de tipo de cambio y DNS para los registros MX. Si uno
                      falla, la respuesta lo dice; nunca inventamos el dato.
                    </p>
                    <p>
                      ¿Prefieres tu propio cliente? Importa la especificación{" "}
                      <a href="/openapi.json" className={LINK}>
                        OpenAPI 3.1
                      </a>{" "}
                      en Postman, Insomnia o tu generador de SDK favorito.
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0">
              <p className="mb-2 text-sm font-semibold text-ink">{en ? "Your first request" : "Tu primera petición"}</p>
              <CodeBlock code={QUICKSTART} lang="bash" title={en ? "Validate a CLABE" : "Validar una CLABE"} />
            </div>
          </div>
        </section>

        {/* ───────── Autenticación ───────── */}
        <section id="autenticacion" aria-labelledby="autenticacion-title" className={SECTION}>
          <SectionTitle
            id="autenticacion"
            eyebrow={en ? "Guide" : "Guía"}
            title={en ? "Authentication" : "Autenticación"}
            icon={<KeyRound className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    <strong>No key:</strong> verification, network, quotes and status are public (limited per IP).{" "}
                    <strong>With a test key:</strong> create a pair in the{" "}
                    <Link href={r("/consola")} className={LINK}>
                      console
                    </Link>{" "}
                    or with <code>POST /keys</code>, with no account or email, and send it as <code>Authorization: Bearer …</code>.
                  </p>
                  <ul className="space-y-2">
                    <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                      <code>sk_test_…</code> <Badge tone="danger" className="ml-1">secret</Badge>
                      <p className="mt-1">
                        Server only. It unlocks <code>/me</code>, <code>/webhooks/*</code>, <code>/payments</code>, <code>/claims</code>{" "}
                        and the ramp&apos;s Etherfuse orders, and on <code>/verify/*</code> and{" "}
                        <code>/quote</code> it raises your limit to 300 per minute. Never in the browser, a mobile app or a repository.
                      </p>
                    </li>
                    <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                      <code>pk_test_…</code> <Badge tone="neutral" className="ml-1">publishable</Badge>
                      <p className="mt-1">
                        Can go in the frontend. On <code>/verify/*</code> and <code>/quote</code> it identifies your app but does not
                        raise the limit; on private endpoints it gets a <code>403</code>.
                      </p>
                    </li>
                  </ul>
                  <p>
                    Test keys <strong>expire after 30 days</strong> and <strong>cannot be revoked</strong> yet.{" "}
                    <code>_live_</code> keys do not exist yet; they will come with mainnet.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Sin llave:</strong> verificación, red, cotización y estado son públicos (límite por IP).{" "}
                    <strong>Con llave de prueba:</strong> crea un par en la{" "}
                    <Link href={r("/consola")} className={LINK}>
                      consola
                    </Link>{" "}
                    o con <code>POST /keys</code>, sin cuenta ni correo, y mándala como <code>Authorization: Bearer …</code>.
                  </p>
                  <ul className="space-y-2">
                    <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                      <code>sk_test_…</code> <Badge tone="danger" className="ml-1">secreta</Badge>
                      <p className="mt-1">
                        Solo en tu servidor. Abre <code>/me</code>, <code>/webhooks/*</code>, <code>/payments</code>, <code>/claims</code> y
                        las órdenes de Etherfuse de la rampa, y en <code>/verify/*</code> y{" "}
                        <code>/quote</code> sube tu límite a 300 por minuto. Nunca en el navegador, una app móvil ni un repositorio.
                      </p>
                    </li>
                    <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                      <code>pk_test_…</code> <Badge tone="neutral" className="ml-1">publicable</Badge>
                      <p className="mt-1">
                        Puede ir en el frontend. En <code>/verify/*</code> y <code>/quote</code> identifica tu app pero no sube el
                        límite; en los endpoints privados responde <code>403</code>.
                      </p>
                    </li>
                  </ul>
                  <p>
                    Las llaves de prueba <strong>vencen a los 30 días</strong> y todavía <strong>no se pueden revocar</strong>. Las{" "}
                    <code>_live_</code> no existen todavía; llegarán con mainnet.
                  </p>
                </>
              )}
              <Mas resumen={en ? "CORS, revocation and idempotency (beta)" : "CORS, revocación e idempotencia (beta)"}>
                {en ? (
                  <>
                    <p>
                      <strong>CORS:</strong> <code>/verify/*</code>, <code>/quote</code> and <code>/sponsor</code> answer pages on
                      other domains (<code>Access-Control-Allow-Origin: *</code>, no credentials: the browser sends no cookies). The
                      preflight allows <code>Content-Type</code> and <code>X-Mongli-Client</code> (the SDK always sends it), plus{" "}
                      <code>Authorization</code> on <code>/verify/*</code> and <code>/quote</code> (from a browser, only your{" "}
                      <code>pk_test</code>; never your <code>sk_test</code>) and <code>X-Client-Name</code> /{" "}
                      <code>X-Client-Version</code> on <code>/sponsor</code>. <code>X-RateLimit-*</code> and <code>Retry-After</code>{" "}
                      are exposed to your code. Routes that use <code>sk_test</code> have no CORS.
                    </p>
                    <p>They cannot be revoked yet: they are signed and we don&apos;t record them.</p>
                    <p>
                      <strong>Idempotency</strong> <span className="ml-1 align-middle"><StatusBadge status="beta" lang={lang} /></span>:{" "}
                      <code>POST /ramp/orders</code>, <code>/payments</code> and <code>/claims</code> require the{" "}
                      <code>Idempotency-Key</code> header (any string of yours, up to 255 characters, scoped to your app; an order without a{" "}
                      <code>sk_test</code> shares its space with everyone&apos;s, so use a UUID). If the network drops and you retry with the
                      same key, you get the same order or movement (<code>200</code> + <code>Idempotent-Replayed: true</code>) and{" "}
                      <strong>nothing is paid twice</strong>; the same key with a different body returns{" "}
                      <code>422 idempotency_mismatch</code>; if the first one is still running, <code>409 idempotency_in_progress</code>{" "}
                      (retry with the same key). Payments and claims do it without a database, so the key is valid as long as the testnet
                      exists (how, in <a href="#pagos-testnet-guia">testnet payments</a>). Simulating a deposit takes no key: each
                      order takes a single one.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      <strong>CORS:</strong> <code>/verify/*</code>, <code>/quote</code> y <code>/sponsor</code> responden a páginas
                      de otro dominio (<code>Access-Control-Allow-Origin: *</code>, sin credenciales: el navegador no manda cookies). El
                      preflight admite <code>Content-Type</code> y <code>X-Mongli-Client</code> (el SDK lo manda siempre), además de{" "}
                      <code>Authorization</code> en <code>/verify/*</code> y <code>/quote</code> (desde un navegador, solo tu{" "}
                      <code>pk_test</code>; nunca tu <code>sk_test</code>) y <code>X-Client-Name</code> /{" "}
                      <code>X-Client-Version</code> en <code>/sponsor</code>. Tu código puede leer <code>X-RateLimit-*</code> y{" "}
                      <code>Retry-After</code>. Las rutas que usan <code>sk_test</code> no tienen CORS.
                    </p>
                    <p>Todavía no se pueden revocar: van firmadas y no las anotamos.</p>
                    <p>
                      <strong>Idempotencia</strong> <span className="ml-1 align-middle"><StatusBadge status="beta" lang={lang} /></span>:{" "}
                      <code>POST /ramp/orders</code>, <code>/payments</code> y <code>/claims</code> exigen el encabezado{" "}
                      <code>Idempotency-Key</code> (cualquier texto tuyo, hasta 255 caracteres, por app; una orden sin{" "}
                      <code>sk_test</code> comparte espacio con las de cualquiera, así que usa un UUID). Si la red se corta y reintentas con la
                      misma llave, recibes la misma orden o el mismo movimiento (<code>200</code> +{" "}
                      <code>Idempotent-Replayed: true</code>) y <strong>nada se paga dos veces</strong>; la
                      misma llave con otro cuerpo da <code>422 idempotency_mismatch</code>, y si la primera sigue en curso,{" "}
                      <code>409 idempotency_in_progress</code> (reintenta con la misma llave). Los pagos y saldos reclamables lo hacen sin base
                      de datos, así que la llave vale mientras exista la testnet (cómo, en{" "}
                      <a href="#pagos-testnet-guia">pagos de testnet</a>). Simular el depósito no la pide: cada orden acepta uno solo.
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0 space-y-4">
              <Codigos
                etiqueta={en ? "Authentication examples" : "Ejemplos de autenticación"}
                items={[
                  {
                    id: "crear",
                    label: en ? "Create key" : "Crear llave",
                    bloque: <CodeBlock code={CREATE_KEYS[lang]} lang="bash" title={en ? "Create and use a key" : "Crear y usar una llave"} />,
                  },
                  {
                    id: "peticion",
                    label: en ? "Request" : "Petición",
                    bloque: <CodeBlock code={AUTH_HEADER} lang="http" title={en ? "Authenticated request" : "Petición autenticada"} />,
                  },
                ]}
              />
              <div role="note" className="flex gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-ink">
                <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                {en ? (
                  <p>
                    If a secret key leaks, stop using it and create another one: today there is no way to revoke it, and it expires on
                    its own after 30 days. Test keys do not touch money. Mongli will never ask for your key by email or chat.
                  </p>
                ) : (
                  <p>
                    Si una llave secreta se filtra, deja de usarla y crea otra: hoy no hay forma de revocarla y vence sola a los 30
                    días. Las de prueba no tocan dinero. Mongli nunca te pedirá tu llave por correo ni por chat.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ───────── Webhooks ───────── */}
        <section id="webhooks" aria-labelledby="webhooks-title" className={SECTION}>
          <SectionTitle
            id="webhooks"
            eyebrow={en ? "Guide · test mode" : "Guía · modo prueba"}
            title={en ? "Signed webhooks" : "Webhooks firmados"}
            icon={<Webhook className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    We sign with <strong>Standard Webhooks</strong>: any library for that standard can verify them.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      Get your secret with <code>GET /webhooks/secret</code> and keep it on your server (<code>whsec_…</code>).
                    </li>
                    <li>
                      Read the <strong>raw</strong> body, compute the signature and compare it in constant time. Reject timestamps more
                      than 5 minutes off.
                    </li>
                    <li>
                      Answer <code>2xx</code> within 5 seconds and do the slow work afterwards. If you do not, we try again. We do not
                      follow redirects.
                    </li>
                  </ol>
                  <p>
                    <strong>Ramp orders:</strong> create the order with <code>webhookUrl</code> and you get{" "}
                    <code>ramp.order.funded</code>, then <code>ramp.order.completed</code> with the hash, or{" "}
                    <code>ramp.order.failed</code>, <code>ramp.order.expired</code> or <code>ramp.order.refunded</code>. Each event gets 10
                    attempts over about 3 days, and <code>GET /webhooks/deliveries</code> shows what your receiver answered to each one. A
                    retry can arrive after a newer event: go by <code>data.status</code>.
                  </p>
                  <p>
                    <strong>Payments and claims:</strong> <code>payment.completed</code> and <code>claim.created</code> also go to the{" "}
                    <code>webhookUrl</code> of the request, with 3 attempts in about 15 seconds. To test your receiver,{" "}
                    <code>POST /webhooks/test</code> sends a sample of any event with <code>simulated: true</code>. There is no single URL
                    for your whole app yet.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Firmamos con <strong>Standard Webhooks</strong>: cualquier librería de ese estándar los verifica.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      Pide tu secreto con <code>GET /webhooks/secret</code> y guárdalo en tu servidor (<code>whsec_…</code>).
                    </li>
                    <li>
                      Lee el cuerpo <strong>crudo</strong>, calcula la firma y compárala en tiempo constante. Rechaza timestamps con más
                      de 5 minutos de diferencia.
                    </li>
                    <li>
                      Responde <code>2xx</code> en menos de 5 segundos y deja lo lento para después. Si no, lo volvemos a intentar. No
                      seguimos redirecciones.
                    </li>
                  </ol>
                  <p>
                    <strong>Órdenes de la rampa:</strong> crea la orden con <code>webhookUrl</code> y te llega{" "}
                    <code>ramp.order.funded</code>, luego <code>ramp.order.completed</code> con el hash, o{" "}
                    <code>ramp.order.failed</code>, <code>ramp.order.expired</code> o <code>ramp.order.refunded</code>. Cada evento se intenta
                    10 veces en unos 3 días, y <code>GET /webhooks/deliveries</code> muestra qué contestó tu receptor a cada intento. Un
                    reintento puede llegar después de un evento más nuevo: guíate por <code>data.status</code>.
                  </p>
                  <p>
                    <strong>Pagos y saldos reclamables:</strong> <code>payment.completed</code> y <code>claim.created</code> también llegan a la{" "}
                    <code>webhookUrl</code> de la petición, con 3 intentos en unos 15 segundos. Para probar tu receptor,{" "}
                    <code>POST /webhooks/test</code> manda un ejemplo de cualquier evento con <code>simulated: true</code>. Todavía no hay una
                    sola URL para toda tu app.
                  </p>
                </>
              )}
              <Mas resumen={en ? "Headers and allowed URLs" : "Encabezados y URLs permitidas"}>
                {en ? (
                  <>
                    <p>
                      Every delivery carries three headers: <code>webhook-id</code> (the same on every retry, for deduplication),{" "}
                      <code>webhook-timestamp</code> (Unix seconds) and <code>webhook-signature</code> (<code>v1,</code> + base64
                      HMAC-SHA256 of <code>id.timestamp.body</code>).
                    </p>
                    <p>
                      We only deliver to <code>https</code> on port 443, to domains that resolve to public IPs. We reject hand-written
                      IPs, internal hosts, credentials in the URL, and private, metadata or documentation networks.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      Cada envío trae tres encabezados: <code>webhook-id</code> (igual en todos los reintentos, para deduplicar),{" "}
                      <code>webhook-timestamp</code> (segundos Unix) y <code>webhook-signature</code> (<code>v1,</code> + HMAC-SHA256
                      en base64 de <code>id.timestamp.cuerpo</code>).
                    </p>
                    <p>
                      Solo enviamos a <code>https</code> en el puerto 443, a dominios que resuelven a IPs públicas. Rechazamos IPs
                      escritas a mano, hosts internos, credenciales en la URL y redes privadas, de metadatos o de documentación.
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta={en ? "Webhook examples" : "Ejemplos de webhooks"}
                items={[
                  {
                    id: "verificar",
                    label: en ? "Verify signature" : "Verificar firma",
                    bloque: (
                      <CodeBlock
                        code={WEBHOOK_VERIFY[lang]}
                        lang="ts"
                        title={en ? "Verify the signature (Node, no dependencies)" : "Verificar la firma (Node, sin dependencias)"}
                        maxHeight="28rem"
                      />
                    ),
                  },
                  {
                    id: "recibe",
                    label: en ? "What you receive" : "Lo que recibes",
                    bloque: <CodeBlock code={WEBHOOK_REQUEST} lang="http" title={en ? "What your server receives" : "Lo que recibe tu servidor"} />,
                  },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Rampa en testnet ───────── */}
        <section id="rampa-testnet-guia" aria-labelledby="rampa-testnet-guia-title" className={SECTION}>
          <SectionTitle
            id="rampa-testnet-guia"
            eyebrow={en ? "Guide · testnet" : "Guía · testnet"}
            title={en ? "Test ramp with real settlement" : "Rampa de prueba con liquidación real"}
            icon={<ArrowLeftRight className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    The SPEI is <strong>simulated</strong>; the delivery is <strong>real on the Stellar testnet</strong>, with a hash
                    and ledger you can open on stellar.expert. The <strong>Etherfuse sandbox</strong> quotes, processes and delivers
                    USDC orders.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      <code>POST /ramp/wallets</code> registers your test wallet, once. It needs a trustline to Circle&apos;s test USDC
                      and signs a text to prove it is yours. This call and the next one need your <code>sk_test_</code>. On{" "}
                      <Link href={r("/rampas")} className={LINK_TINTA}>
                        /rampas
                      </Link>{" "}
                      we create and register one for you.
                    </li>
                    <li>
                      <code>POST /ramp/orders</code> creates the order (<strong>
                        {QUOTE_LIMITS.minMxn} to {ETHERFUSE_SANDBOX_MAX_MXN} MXN
                      </strong>) and returns a signed <code>token</code>. Keep it: it is the only way to check or settle the order. It
                      expires after 25 minutes. Up to 3 orders per app can wait for their deposit (20 across every app); one more
                      returns <code>429 pending_orders_limit</code>.
                    </li>
                    <li>
                      <code>POST /ramp/orders/{"{id}"}/simulate-deposit</code> simulates the SPEI and returns <code>sending</code>:
                      Etherfuse delivers the USDC about 2 minutes later.
                    </li>
                    <li>
                      <code>GET /ramp/orders/{"{id}"}</code> returns the status: <code>awaiting_deposit</code>, <code>sending</code>,{" "}
                      <code>completed</code>, <code>expired</code>, <code>failed</code> or <code>refunded</code>. <code>expired</code> is final: right after
                      the 25 minutes the order stays in <code>awaiting_deposit</code> with <code>depositAccepted: false</code> until we
                      confirm that no payment is on its way.
                    </li>
                  </ol>
                  <p>
                    <strong>Without Etherfuse:</strong> orders in XLM or with{" "}
                    <code>provider: &quot;self_test&quot;</code> are paid by our public testnet account as soon as you simulate the
                    deposit, with the memo <code>mongli:onr_test_…</code>. They accept up to {num(QUOTE_LIMITS.maxMxn)} MXN, need no
                    registration or key, and pay out up to {SETTLEMENT_CAPS.USDC} USDC or {SETTLEMENT_CAPS.XLM} XLM.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    El SPEI es <strong>simulado</strong>; la entrega es <strong>real en la testnet de Stellar</strong>, con hash y ledger
                    que puedes abrir en stellar.expert. Las órdenes en USDC las cotiza, las procesa y las entrega el{" "}
                    <strong>sandbox de Etherfuse</strong>.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      <code>POST /ramp/wallets</code> registra tu wallet de prueba, una sola vez. Necesita trustline al USDC de prueba de
                      Circle y firma un texto para probar que es tuya. Esta llamada y la siguiente piden tu <code>sk_test_</code>. En{" "}
                      <Link href={r("/rampas")} className={LINK_TINTA}>
                        /rampas
                      </Link>{" "}
                      te creamos y registramos una.
                    </li>
                    <li>
                      <code>POST /ramp/orders</code> crea la orden (<strong>
                        de {QUOTE_LIMITS.minMxn} a {ETHERFUSE_SANDBOX_MAX_MXN} MXN
                      </strong>) y te devuelve un <code>token</code> firmado. Guárdalo: es la única forma de consultar o liquidar la
                      orden. Vence a los 25 minutos. Cada app puede tener 3 órdenes sin depósito (20 entre todas); una más
                      responde <code>429 pending_orders_limit</code>.
                    </li>
                    <li>
                      <code>POST /ramp/orders/{"{id}"}/simulate-deposit</code> simula el SPEI y responde <code>sending</code>: Etherfuse
                      entrega el USDC unos 2 minutos después.
                    </li>
                    <li>
                      <code>GET /ramp/orders/{"{id}"}</code> devuelve el estado: <code>awaiting_deposit</code>, <code>sending</code>,{" "}
                      <code>completed</code>, <code>expired</code>, <code>failed</code> o <code>refunded</code>. <code>expired</code> es
                      definitivo: justo después de los 25 minutos la orden sigue en <code>awaiting_deposit</code> con{" "}
                      <code>depositAccepted: false</code> hasta confirmar que no hay un pago en camino.
                    </li>
                  </ol>
                  <p>
                    <strong>Sin Etherfuse:</strong> las órdenes en XLM o con{" "}
                    <code>provider: &quot;self_test&quot;</code> las paga nuestra cuenta pública de testnet en cuanto simulas el
                    depósito, con el memo <code>mongli:onr_test_…</code>. Aceptan hasta {num(QUOTE_LIMITS.maxMxn)} MXN, no piden
                    registro ni llave y entregan como máximo {SETTLEMENT_CAPS.USDC} USDC o {SETTLEMENT_CAPS.XLM} XLM.
                  </p>
                </>
              )}
              <Mas resumen={en ? "Idempotency, retries and evidence" : "Idempotencia, reintentos y evidencia"}>
                {en ? (
                  <>
                    <p>
                      The order is saved in our database, but not its token: that is why the token is the only way to follow it. If you lose
                      it, repeat the same request with the same <code>Idempotency-Key</code> and you get it again.
                    </p>
                    <p>
                      <strong>A single payment per order:</strong> an Etherfuse order takes a single deposit. In orders our account
                      pays, each settlement also creates a 1 test XLM marker account that only our server can derive from the order id.
                      Before paying we look it up on Horizon; if it exists, we return that payment&apos;s hash, and if two sends race,
                      the network rejects the second one. Retrying after an error or a network drop is safe.
                    </p>
                    <p>
                      <strong>If the network is slow</strong> (orders our account pays): <code>503 settlement_pending</code> (the payment may have gone out and
                      Horizon does not show it yet) and <code>503 horizon_lagging</code> (Horizon is behind and we cannot rule out that
                      it was already paid) carry <code>Retry-After: 30</code>; <code>settlement_lookup_incomplete</code> carries{" "}
                      <code>Retry-After: 60</code> and sent nothing. They are not payment failures: wait as long as the header asks,
                      check <code>GET /ramp/orders/{"{id}"}</code> with a growing wait and, if it is still{" "}
                      <code>awaiting_deposit</code> with <code>depositAccepted: true</code>, simulate again (with{" "}
                      <code>depositAccepted: false</code> the order expired: keep checking until <code>completed</code> or{" "}
                      <code>expired</code>). Status lookups that reach Horizon are capped at 30 per minute per IP (
                      <code>429 lookups_limited</code>, with <code>Retry-After</code>). The widget on{" "}
                      <Link href={r("/rampas")} className={LINK_TINTA}>
                        /rampas
                      </Link>{" "}
                      does exactly that.
                    </p>
                    <p>
                      Every settlement is on{" "}
                      <Link href={r("/evidencia")} className={LINK_TINTA}>
                        /evidencia
                      </Link>{" "}
                      and the account is listed under <code>ACCOUNTS</code> in our{" "}
                      <a href="/.well-known/stellar.toml" className={LINK_TINTA}>
                        stellar.toml
                      </a>{" "}
                      (SEP-1, testnet).
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      La orden se guarda en nuestra base de datos, pero su token no: por eso el token es la única forma de seguirla. Si lo
                      pierdes, repite la misma petición con la misma <code>Idempotency-Key</code> y lo recibes otra vez.
                    </p>
                    <p>
                      <strong>Un solo pago por orden:</strong> una orden de Etherfuse acepta un solo depósito. En las que paga nuestra
                      cuenta, cada liquidación crea también una cuenta marcador de 1 XLM de prueba que solo nuestro servidor puede
                      calcular a partir del id de la orden. Antes de pagar la buscamos en Horizon; si existe, devolvemos el hash de ese
                      pago, y si dos envíos compiten, la red rechaza el segundo. Reintentar después de un error o de un corte de red es
                      seguro.
                    </p>
                    <p>
                      <strong>Si la red tarda</strong> (órdenes que paga nuestra cuenta): <code>503 settlement_pending</code> (el pago pudo salir y Horizon aún no lo muestra) y{" "}
                      <code>503 horizon_lagging</code> (Horizon va atrasado y no podemos descartar que ya se haya pagado) traen{" "}
                      <code>Retry-After: 30</code>; <code>settlement_lookup_incomplete</code> trae <code>Retry-After: 60</code> y no envió
                      nada. No son fallas del pago: espera lo que pide el encabezado, consulta <code>GET /ramp/orders/{"{id}"}</code> con espera
                      creciente y, si sigue en <code>awaiting_deposit</code> con <code>depositAccepted: true</code>, vuelve a simular (con{" "}
                      <code>depositAccepted: false</code> la orden ya venció: sigue consultando hasta ver <code>completed</code> o{" "}
                      <code>expired</code>). Las consultas de estado que llegan a Horizon tienen un tope de 30 por minuto por IP (
                      <code>429 lookups_limited</code>, con <code>Retry-After</code>). El widget de{" "}
                      <Link href={r("/rampas")} className={LINK_TINTA}>
                        /rampas
                      </Link>{" "}
                      hace exactamente eso.
                    </p>
                    <p>
                      Todas las liquidaciones están en{" "}
                      <Link href={r("/evidencia")} className={LINK_TINTA}>
                        /evidencia
                      </Link>{" "}
                      y la cuenta aparece en <code>ACCOUNTS</code> de nuestro{" "}
                      <a href="/.well-known/stellar.toml" className={LINK_TINTA}>
                        stellar.toml
                      </a>{" "}
                      (SEP-1, red de testnet).
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta={en ? "Test ramp examples" : "Ejemplos de la rampa de prueba"}
                items={[
                  {
                    id: "curl",
                    label: "curl",
                    bloque: (
                      <CodeBlock
                        code={RAMP_FLOW[lang]}
                        lang="bash"
                        title={en ? "From order to hash, with curl (real responses, shortened)" : "Del pedido al hash, con curl (respuestas reales, abreviadas)"}
                        maxHeight="28rem"
                      />
                    ),
                  },
                  {
                    id: "ts",
                    label: en ? "Confirmation (TS)" : "Confirmación (TS)",
                    bloque: (
                      <CodeBlock
                        code={RAMP_CONFIRM[lang]}
                        lang="ts"
                        title={en ? "Wait for confirmation, honoring Retry-After" : "Esperar la confirmación respetando Retry-After"}
                        maxHeight="28rem"
                      />
                    ),
                  },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Pagos en testnet ───────── */}
        <section id="pagos-testnet-guia" aria-labelledby="pagos-testnet-guia-title" className={SECTION}>
          <SectionTitle
            id="pagos-testnet-guia"
            eyebrow={en ? "Guide · testnet" : "Guía · testnet"}
            title={en ? "Payments and claimable balances on testnet" : "Pagos y saldos reclamables en testnet"}
            icon={<Send className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    With your <code>sk_test</code> you move <strong>real test XLM and USDC on the Stellar testnet</strong> from our
                    public account, with a hash, a ledger and a stellar.expert link. They have no real value and mainnet is not
                    available.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      <code>POST /payments</code> pays a G… account directly. If it does not exist and you send 1 XLM or more, the
                      payment creates it. For USDC the account needs a trustline to Circle&apos;s test USDC; we buy it on the testnet DEX
                      with XLM.
                    </li>
                    <li>
                      <code>POST /claims</code> leaves a <strong>claimable balance</strong> that can be claimed from testnet within N
                      days (7 by default, up to 30). After that, only our account can take it back.
                    </li>
                    <li>
                      <code>GET /payments/{"{id}"}</code> and <code>GET /claims/{"{id}"}</code> rebuild everything from Horizon.
                    </li>
                  </ol>
                  <p>
                    <strong>Caps and limits:</strong> {PAYMENT_CAPS.XLM} XLM or {PAYMENT_CAPS.USDC} USDC per movement (for USDC we spend up
                    to {MAX_SOURCE_XLM_FOR_USDC} XLM on the DEX), {MOVEMENTS_PER_HOUR_PER_APP} per hour per app, {MOVEMENTS_PER_HOUR_PER_IP}{" "}
                    per IP and {MOVEMENTS_PER_HOUR_GLOBAL} in total; on top of that, {ATTEMPTS_PER_HOUR_PER_APP} attempts per hour per app and{" "}
                    {ATTEMPTS_PER_HOUR_PER_IP} per IP, counting those rejected for destination or trustline (<code>429 attempts_limited</code>).
                    Idempotent retries do not use up the limit.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Con tu <code>sk_test</code> mueves <strong>XLM y USDC de prueba reales en la testnet de Stellar</strong> desde
                    nuestra cuenta pública, con hash, ledger y enlace a stellar.expert. No tienen valor real y mainnet no está
                    disponible.
                  </p>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    <li>
                      <code>POST /payments</code> paga directo a una cuenta G…. Si no existe y mandas 1 XLM o más, el pago la crea. En
                      USDC la cuenta necesita trustline al USDC de prueba de Circle; lo compramos en el DEX de testnet con XLM.
                    </li>
                    <li>
                      <code>POST /claims</code> deja un <strong>saldo reclamable</strong> que se reclama desde testnet antes de N días
                      (7 por omisión, hasta 30). Después del plazo solo nuestra cuenta lo puede recuperar.
                    </li>
                    <li>
                      <code>GET /payments/{"{id}"}</code> y <code>GET /claims/{"{id}"}</code> reconstruyen todo desde Horizon.
                    </li>
                  </ol>
                  <p>
                    <strong>Topes y límites:</strong> {PAYMENT_CAPS.XLM} XLM o {PAYMENT_CAPS.USDC} USDC por movimiento (para USDC gastamos hasta{" "}
                    {MAX_SOURCE_XLM_FOR_USDC} XLM en el DEX), {MOVEMENTS_PER_HOUR_PER_APP} por hora por app, {MOVEMENTS_PER_HOUR_PER_IP} por IP y{" "}
                    {MOVEMENTS_PER_HOUR_GLOBAL} en total; además, {ATTEMPTS_PER_HOUR_PER_APP} intentos por hora por app y {ATTEMPTS_PER_HOUR_PER_IP} por
                    IP, contando los rechazados por destino o trustline (<code>429 attempts_limited</code>). Los reintentos idempotentes no
                    gastan límite.
                  </p>
                </>
              )}
              <Mas resumen={en ? "Idempotency-Key, destinations and webhooks" : "Idempotency-Key, destinos y webhooks"}>
                {en ? (
                  <>
                    <p>
                      The claimable balance can be claimed, for example, from Stellar Laboratory with Freighter. It does not need an
                      account or a trustline for us to create it. <code>GET</code> lookups only answer the app that created the
                      movement.
                    </p>
                    <p>
                      <strong>Idempotency-Key is required, with no database.</strong> We turn your key (with HMAC and your app) into a
                      32-byte mark that travels in the transaction&apos;s hash memo, and that same transaction creates a{" "}
                      <strong>marker account</strong> with 1 test XLM that only our server can derive. Before sending we look for that
                      account: if it already exists, we answer <code>200</code> with <code>Idempotent-Replayed: true</code>; if the body
                      is different, <code>422 idempotency_mismatch</code>. There is no 24 h window: the key is valid as long as the
                      testnet exists, and if two requests with the same key race, the network rejects the second one. That is why we
                      do not accept a custom <code>memo</code> yet, and why in a block explorer each movement shows a second operation,{" "}
                      <code>create_account</code> with 1 test XLM to an address you don&apos;t know: that is the marker, paid by us, not a
                      fee charged to you. Test ramp settlements carry the same kind of marker, one per order.
                    </p>
                    <p>
                      <code>C…</code> contracts and <code>M…</code> accounts arrive in the next phase (<code>400 unsupported_destination</code>).
                    </p>
                    <p>
                      <strong>Webhooks:</strong> send <code>webhookUrl</code> in the body and, when it finishes, you get{" "}
                      <code>payment.completed</code> or <code>claim.created</code> signed with your <code>whsec_</code> (Standard
                      Webhooks, up to 3 attempts in ~15 s, with no later retries). An idempotent retry does not resend it, unless the first attempt answered <code>503 payment_pending</code> on the same
                      instance. To test your receiver without moving money, use <code>POST /webhooks/test</code> with those types.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      El saldo reclamable se reclama, por ejemplo, desde Stellar Laboratory con Freighter. No necesita cuenta ni
                      trustline para que lo creemos. Las consultas <code>GET</code> solo responden a la app que creó el movimiento.
                    </p>
                    <p>
                      <strong>Idempotency-Key obligatoria y sin base de datos.</strong> Convertimos tu llave (con HMAC y tu app) en una marca de
                      32 bytes que viaja en el memo hash de la transacción, y esa misma transacción crea una <strong>cuenta marcador</strong>{" "}
                      de 1 XLM de prueba que solo nuestro servidor puede calcular. Antes de enviar buscamos esa cuenta: si ya existe, respondemos{" "}
                      <code>200</code> con <code>Idempotent-Replayed: true</code>; si el cuerpo es otro, <code>422 idempotency_mismatch</code>.
                      No hay ventana de 24 h: la llave vale mientras exista la testnet, y si dos envíos con la misma llave compiten, la red
                      rechaza el segundo. Por eso todavía no aceptamos un <code>memo</code> propio, y por eso en un explorador cada movimiento
                      muestra una segunda operación, <code>create_account</code> de 1 XLM de prueba a una dirección que no conoces: es el
                      marcador, lo pagamos nosotros y no es una comisión para ti. Las liquidaciones de la rampa de prueba llevan el mismo tipo
                      de marcador, uno por orden.
                    </p>
                    <p>
                      Contratos <code>C…</code> y cuentas <code>M…</code> llegan en la siguiente fase (<code>400 unsupported_destination</code>).
                    </p>
                    <p>
                      <strong>Webhooks:</strong> manda <code>webhookUrl</code> en el cuerpo y, al terminar, te llega{" "}
                      <code>payment.completed</code> o <code>claim.created</code> firmado con tu <code>whsec_</code> (Standard Webhooks, hasta 3
                      intentos en ~15 s, sin reintentos posteriores). Un reintento idempotente no lo reenvía, salvo que el primer intento respondiera <code>503 payment_pending</code> en la misma instancia. Para probar tu receptor sin mover dinero usa <code>POST /webhooks/test</code> con esos tipos.
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta={en ? "Testnet payment examples" : "Ejemplos de pagos en testnet"}
                items={[
                  {
                    id: "curl",
                    label: "curl",
                    bloque: (
                      <CodeBlock
                        code={PAYMENTS_FLOW[lang]}
                        lang="bash"
                        title={en ? "Payment and claimable balance with curl (real responses, shortened)" : "Pago y saldo reclamable con curl (respuestas reales, abreviadas)"}
                        maxHeight="28rem"
                      />
                    ),
                  },
                  {
                    id: "ts",
                    label: en ? "Retries (TS)" : "Reintentos (TS)",
                    bloque: (
                      <CodeBlock
                        code={PAYMENTS_RETRY[lang]}
                        lang="ts"
                        title={en ? "Retry without paying twice" : "Reintentar sin pagar dos veces"}
                        maxHeight="28rem"
                      />
                    ),
                  },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Errores ───────── */}
        <section id="errores" aria-labelledby="errores-title" className={SECTION}>
          <SectionTitle
            id="errores"
            eyebrow={en ? "Guide" : "Guía"}
            title={en ? "Errors" : "Errores"}
            icon={<TriangleAlert className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    <code>2xx</code> means it worked, <code>4xx</code> means something in the request needs fixing and <code>5xx</code>{" "}
                    is a failure on our side or in an external service. Every error carries a stable <code>code</code> in{" "}
                    <code>snake_case</code> and a human <code>message</code>, in Spanish by default and in English if you send{" "}
                    <code>Accept-Language: en</code> (the response says which in <code>Content-Language</code>). Decide with the{" "}
                    <code>code</code>, not the text (the text may improve).
                  </p>
                  <p>
                    A verification that does not pass (for example, a CLABE with a wrong check digit) <strong>is not an error</strong>:
                    it answers <code>200</code> with <code>ok: false</code> and the details in <code>checks</code>.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <code>2xx</code> salió bien, <code>4xx</code> hay algo que corregir en la petición y <code>5xx</code> es falla
                    nuestra o de un servicio externo. Todo error trae un <code>code</code> estable en <code>snake_case</code> y un{" "}
                    <code>message</code> para personas, en español por omisión y en inglés si mandas <code>Accept-Language: en</code> (la
                    respuesta lo dice en <code>Content-Language</code>). Decide con el <code>code</code>, no con el texto (el texto puede
                    mejorar).
                  </p>
                  <p>
                    Una verificación que no pasa (por ejemplo, una CLABE con dígito incorrecto) <strong>no es un error</strong>: responde{" "}
                    <code>200</code> con <code>ok: false</code> y el detalle en <code>checks</code>.
                  </p>
                </>
              )}
            </Prose>
            <div className="min-w-0">
              <CodeBlock code={ERROR_EXAMPLE} lang="json" title={en ? "Error body · 400" : "Cuerpo de error · 400"} />
            </div>
          </div>
          <Detalle resumen={en ? `Show the ${ERROR_CODES.length} error codes` : `Ver los ${ERROR_CODES.length} códigos de error`} className="mt-5">
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">{en ? "Error codes" : "Códigos de error"}</caption>
                <thead className="bg-surface-2 text-xs text-subtle">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      HTTP<span className="sm:hidden"> · code</span>
                    </th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">code</th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold md:table-cell">{en ? "When it happens" : "Cuándo pasa"}</th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">{en ? "Available" : "Disponible"}</th>
                  </tr>
                </thead>
                <tbody>
                  {ERROR_CODES.map((e) => (
                    <tr key={`${e.http}:${e.code}`} className="border-t border-line">
                      <td className="px-4 py-3 align-top font-mono font-semibold text-ink">
                        {e.http}
                        <div className="mt-1 break-words text-[13px] font-normal text-banana-fg sm:hidden">{e.code}</div>
                        <p className="mt-1.5 font-sans font-normal text-muted md:hidden">{e.when}</p>
                        <div className="mt-2 sm:hidden">
                          <StatusBadge status={e.live ? "live" : "beta"} lang={lang} />
                        </div>
                      </td>
                      <td className="hidden break-words px-4 py-3 align-top font-mono text-[13px] text-banana-fg sm:table-cell">{e.code}</td>
                      <td className="hidden px-4 py-3 align-top text-muted md:table-cell">{e.when}</td>
                      <td className="hidden px-4 py-3 align-top sm:table-cell">
                        <StatusBadge status={e.live ? "live" : "beta"} lang={lang} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Detalle>
        </section>

        {/* ───────── Límites ───────── */}
        <section id="limites" aria-labelledby="limites-title" className={SECTION}>
          <SectionTitle
            id="limites"
            eyebrow={en ? "Guide" : "Guía"}
            title={en ? "Limits and caching" : "Límites y caché"}
            icon={<Gauge className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              {en ? (
                <>
                  <p>
                    Without a key, each IP can make <strong>60 requests per minute</strong>; with an <code>sk_test</code> on{" "}
                    <code>/verify/*</code> and <code>/quote</code> it goes up to <strong>300 per minute per app</strong>. Go over it and
                    you get <code>429 rate_limited</code> with <code>Retry-After</code> in seconds.
                  </p>
                  <p>
                    Separate limits: <strong>5 key pairs per hour</strong> from one IP and <strong>10 test webhooks per minute</strong>{" "}
                    per key.
                  </p>
                  <p>
                    <strong>
                      Test ramp: {QUOTE_LIMITS.minMxn} to {num(QUOTE_LIMITS.maxMxn)} MXN per order
                    </strong>{" "}
                    (up to {ETHERFUSE_SANDBOX_MAX_MXN} with Etherfuse; for withdrawals, the equivalent in USDC or XLM). Out of range: <code>400 amount_too_low</code> or{" "}
                    <code>amount_too_high</code>.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Sin llave, cada IP puede hacer <strong>60 peticiones por minuto</strong>; con una <code>sk_test</code> en{" "}
                    <code>/verify/*</code> y <code>/quote</code> sube a <strong>300 por minuto por app</strong>. Al pasarte recibes{" "}
                    <code>429 rate_limited</code> con <code>Retry-After</code> en segundos.
                  </p>
                  <p>
                    Límites propios: <strong>5 pares de llaves por hora</strong> desde una IP y <strong>10 webhooks de prueba por
                    minuto</strong> por llave.
                  </p>
                  <p>
                    <strong>
                      Rampa de prueba: de {QUOTE_LIMITS.minMxn} a {num(QUOTE_LIMITS.maxMxn)} MXN por orden
                    </strong>{" "}
                    (hasta {ETHERFUSE_SANDBOX_MAX_MXN} con Etherfuse; en retiro, su equivalente en USDC o XLM). Fuera de rango: <code>400 amount_too_low</code> o{" "}
                    <code>amount_too_high</code>.
                  </p>
                </>
              )}
              <Mas resumen={en ? "Headers, caching and timeouts" : "Encabezados, caché y tiempos de espera"}>
                {en ? (
                  <>
                    <p>
                      The 429 uses the usual error format. Responses that are not cached carry <code>X-RateLimit-Limit</code>,{" "}
                      <code>X-RateLimit-Remaining</code> and <code>X-RateLimit-Reset</code> (Unix epoch) so you know how much you have
                      left; errors and 429s always do. Responses the CDN caches (<code>/network</code>, <code>/status</code>,{" "}
                      <code>/evidence</code>, <code>/ramp/evidence</code>, <code>/quote</code> without a key and{" "}
                      <code>GET /sponsor</code>) do not, because the CDN would repeat them to other clients.
                    </p>
                    <p>
                      Network reads have a short cache to go easy on Horizon: <code>/network</code> 10 s, <code>/quote</code> 15 s and{" "}
                      <code>/status</code> 20 s. Every call to an external service is cut off after <strong>6 s</strong> and reported as
                      an error (<code>503</code>) instead of hanging. Every <code>503</code> carries <code>Retry-After</code>, except{" "}
                      <code>not_configured</code> and <code>mainnet_account_rejected</code> (server configuration: waiting does not fix
                      them).
                    </p>
                    <p>
                      Status lookups that reach Horizon (<code>GET /ramp/orders/{"{id}"}</code>, <code>/payments/{"{id}"}</code>,{" "}
                      <code>/claims/{"{id}"}</code> and the lookups inside <code>simulate-deposit</code>, <code>POST /payments</code> and{" "}
                      <code>/claims</code>) have their own cap: <strong>30 per minute per IP</strong> (<code>429 lookups_limited</code>).
                      Answers served from the cache do not count.
                    </p>
                    <p>
                      Responses made with a key carry <code>X-Mongli-App</code> and <code>Cache-Control: private, no-store</code>. The
                      counters live in each server&apos;s memory: they are basic protection, not an exact quota.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      El 429 usa el formato de error de siempre. Las respuestas que no se guardan en caché traen{" "}
                      <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code> y <code>X-RateLimit-Reset</code> (época Unix)
                      para que sepas cuánto te queda; los errores y los 429 siempre los traen. Las que guarda la CDN (
                      <code>/network</code>, <code>/status</code>, <code>/evidence</code>, <code>/ramp/evidence</code>,{" "}
                      <code>/quote</code> sin llave y <code>GET /sponsor</code>) no, porque la CDN se los repetiría a otros clientes.
                    </p>
                    <p>
                      Las lecturas de red tienen caché corta para cuidar a Horizon: <code>/network</code> 10 s, <code>/quote</code>{" "}
                      15 s y <code>/status</code> 20 s. Cada consulta a un servicio externo se corta a los <strong>6 s</strong> y se
                      informa como error (<code>503</code>) en lugar de quedarse colgada. Todo <code>503</code> trae{" "}
                      <code>Retry-After</code>, salvo <code>not_configured</code> y <code>mainnet_account_rejected</code> (configuración
                      del servidor: esperar no los arregla).
                    </p>
                    <p>
                      Las consultas de estado que llegan a Horizon (<code>GET /ramp/orders/{"{id}"}</code>,{" "}
                      <code>/payments/{"{id}"}</code>, <code>/claims/{"{id}"}</code> y las búsquedas dentro de{" "}
                      <code>simulate-deposit</code>, <code>POST /payments</code> y <code>/claims</code>) tienen su propio tope:{" "}
                      <strong>30 por minuto por IP</strong> (<code>429 lookups_limited</code>). Lo que sale de la caché no cuenta.
                    </p>
                    <p>
                      Las respuestas con llave llevan <code>X-Mongli-App</code> y <code>Cache-Control: private, no-store</code>. Los
                      contadores viven en la memoria de cada servidor: son una protección básica, no una cuota exacta.
                    </p>
                  </>
                )}
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta={en ? "Limit examples" : "Ejemplos de límites"}
                items={[
                  { id: "429", label: en ? "429 response" : "Respuesta 429", bloque: <CodeBlock code={RATE_EXAMPLE} lang="http" title={en ? "429 response" : "Respuesta 429"} /> },
                  {
                    id: "backoff",
                    label: "Backoff",
                    bloque: <CodeBlock code={BACKOFF[lang]} lang="ts" title={en ? "Retries with backoff" : "Reintentos con backoff"} />,
                  },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Referencia ───────── */}
        {grupos.map((g, i) => (
          <div key={g.id} id={g.id} className="scroll-mt-36 pt-8 lg:scroll-mt-24">
            <div className="rounded-2xl border border-line bg-surface/60 px-5 py-4 backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2.5">
                <BookOpen className="size-5 text-banana-fg" aria-hidden />
                <h2 className="text-xl font-bold text-ink">{g.title}</h2>
                <StatusBadge status={g.status} lang={lang} />
                <span className="text-sm text-subtle">
                  {ENDPOINTS.filter((e) => e.group === g.id).length} endpoints
                </span>
              </div>
              <TextoPartido texto={g.description} partir={esTextoLargo(GROUPS[i].description)} className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted" />
            </div>
            {ENDPOINTS.filter((e) => e.group === g.id).map((ep) => (
              <EndpointSection key={ep.id} ep={ep} lang={lang} />
            ))}
          </div>
        ))}

        <p className="mt-6 border-t border-line pt-6 text-sm text-subtle">
          {en
            ? "Something missing, or found a mistake in the docs? The full specification lives at "
            : "¿Falta algo o encontraste un error en la documentación? La especificación completa vive en "}
          <a href="/openapi.json" className={LINK}>
            /openapi.json
          </a>
          .
        </p>
      </div>
    </div>
    </>
  );
}
