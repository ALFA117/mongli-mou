/* Ejemplos del SDK de TypeScript (packages/mongli-js) para /desarrolladores y /desarrolladores/sdk.
   Mismos nombres y firmas que el paquete: si cambias el SDK, cambia esto también. */

import { REPO_URL } from "@/lib/site";

export const SDK_PACKAGE = "@mongli/sdk";
export const SDK_VERSION = "0.1.0";

const BUILD = `pnpm install
pnpm exec tsc -p packages/mongli-js/tsconfig.json
cd packages/mongli-js && pnpm pack        # → mongli-sdk-${SDK_VERSION}.tgz

# En tu proyecto
pnpm add /ruta/a/mongli-mou/packages/mongli-js/mongli-sdk-${SDK_VERSION}.tgz`;

// Sin REPO_URL no se muestra ningún «git clone» con un marcador: solo los pasos desde una copia del código.
export const SDK_INSTALL = REPO_URL
  ? `# El paquete todavía no está en npm: se compila desde el repositorio
git clone ${REPO_URL} mongli-mou && cd mongli-mou
${BUILD}

# ¿Sin el repositorio? La API REST funciona con curl: /en#quickstart`
  : `# El paquete todavía no está en npm y el repositorio público todavía no tiene enlace.
# Mientras tanto, la API REST funciona con curl: /en#quickstart
# Con una copia del código de Mongli.mou, desde su carpeta:
${BUILD}`;

export const SDK_ENV = `# .env.local de TU servidor: nunca en el repositorio ni en el navegador
MONGLI_SECRET_KEY=sk_test_...
MONGLI_WEBHOOK_SECRET=whsec_...`;

export const SDK_FIRST_ORDER = `import { Mongli } from "${SDK_PACKAGE}";

const mongli = new Mongli(); // lee MONGLI_SECRET_KEY del entorno

// Orden de PRUEBA: cotización real, SPEI simulado. Montos como texto.
const orden = await mongli.ramp.orders.create({
  amountMxn: "200.00",
  asset: "XLM",
  destination: "TU_CUENTA_G", // fondéala antes con Friendbot
});

// Simula el SPEI: sale un pago REAL en la testnet de Stellar.
// Lleva Idempotency-Key automática; repetirlo nunca paga dos veces.
const liquidada = await mongli.ramp.orders.simulateDeposit(orden.id, orden.token);
console.log(liquidada.settlement.explorerUrl);`;

export const SDK_WEBHOOK = `// app/webhooks/mongli/route.ts (Next.js)
import { verifyWebhook, WebhookVerificationError } from "${SDK_PACKAGE}";

export async function POST(request: Request) {
  const cuerpo = await request.text(); // crudo: re-serializar el JSON rompe la firma
  try {
    const evento = await verifyWebhook(cuerpo, request.headers, process.env.MONGLI_WEBHOOK_SECRET!);
    console.log(evento.type); // deduplica con el encabezado webhook-id
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof WebhookVerificationError) return new Response(err.code, { status: 400 });
    throw err;
  }
}`;

export const SDK_ERRORS = `import { MongliError } from "${SDK_PACKAGE}";

try {
  await mongli.payments.create(
    { destination: "G…", asset: "XLM", amount: "10.00" },
    { idempotencyKey: \`pedido-\${pedido.id}\` }, // para reintentar más tarde sin pagar dos veces
  );
} catch (err) {
  if (err instanceof MongliError) {
    // 422 idempotency_mismatch si esa llave ya pagó con otro cuerpo; 409 idempotency_in_progress si sigue en curso
    console.log(err.status, err.code, err.message);
    console.log(err.toProblem()); // { type, title, status, detail, code } (RFC 9457)
  }
}`;

export const SDK_VERIFY = `const clabe = await mongli.verify.clabe("002180012345678906");
const cotizacion = await mongli.quote({ amount: "500", to: "USDC" });
const retiro = await mongli.quote({ amount: "25.50", from: "USDC" });`;

export type SdkMethod = { method: string; endpoint: string; auth: string };

export const SDK_METHODS: SdkMethod[] = [
  { method: "verify.email · clabe · rfc · curp · stellar", endpoint: "POST /verify/*", auth: "opcional" },
  { method: "quote({ amount, to }) · quote({ amount, from })", endpoint: "GET /quote", auth: "opcional" },
  { method: "status() · network()", endpoint: "GET /status · /network", auth: "no" },
  { method: "keys.create()", endpoint: "POST /keys", auth: "no" },
  { method: "me()", endpoint: "GET /me", auth: "sk_test" },
  { method: "webhooks.secret() · webhooks.test()", endpoint: "GET /webhooks/secret · POST /webhooks/test", auth: "sk_test" },
  { method: "webhooks.verify() · verifyWebhook()", endpoint: "local (WebCrypto)", auth: "whsec_" },
  { method: "ramp.orders.create · get · simulateDeposit", endpoint: "/ramp/orders…", auth: "token ord_" },
  { method: "ramp.evidence()", endpoint: "GET /ramp/evidence", auth: "no" },
  { method: "payments.create · get", endpoint: "POST /payments · GET /payments/{id}", auth: "sk_test" },
  { method: "claims.create · get", endpoint: "POST /claims · GET /claims/{id}", auth: "sk_test" },
];
