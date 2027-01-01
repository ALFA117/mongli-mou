/* Ejemplos del SDK de TypeScript (packages/mongli-js) para /desarrolladores y /desarrolladores/sdk.
   Mismos nombres y firmas que el paquete: si cambias el SDK, cambia esto también. */

import { REPO_URL } from "@/lib/site";
import type { Lang } from "@/lib/i18n";

export const SDK_PACKAGE = "@mongli-mou/sdk";
export const SDK_VERSION = "0.2.0";

/* Cada ejemplo existe en los dos idiomas (comentarios y nombres de variables): SDK_X[lang]. */
const BUILD: Record<Lang, string> = {
  es: `pnpm install
cd packages/mongli-js && pnpm pack        # → mongli-mou-sdk-${SDK_VERSION}.tgz

# En tu proyecto. El segundo paquete solo firma el registro de tu wallet en la rampa
pnpm add /ruta/a/mongli-mou/packages/mongli-js/mongli-mou-sdk-${SDK_VERSION}.tgz
pnpm add @stellar/stellar-sdk`,
  en: `pnpm install
cd packages/mongli-js && pnpm pack        # → mongli-mou-sdk-${SDK_VERSION}.tgz

# In your project. The second package only signs your wallet registration for the ramp
pnpm add /path/to/mongli-mou/packages/mongli-js/mongli-mou-sdk-${SDK_VERSION}.tgz
pnpm add @stellar/stellar-sdk`,
};

// Sin REPO_URL no se muestra ningún «git clone» con un marcador: solo los pasos desde una copia del código.
export const SDK_INSTALL_I18N: Record<Lang, string> = REPO_URL
  ? {
      es: `# El paquete todavía no está en npm: se compila desde el repositorio
git clone ${REPO_URL} mongli-mou && cd mongli-mou
${BUILD.es}

# ¿Sin el repositorio? La API REST funciona con curl: /es/desarrolladores/inicio-rapido`,
      en: `# The package is not on npm yet: build it from the repository
git clone ${REPO_URL} mongli-mou && cd mongli-mou
${BUILD.en}

# No repository at hand? The REST API works with curl: /desarrolladores/inicio-rapido`,
    }
  : {
      es: `# El paquete todavía no está en npm y el repositorio público todavía no tiene enlace.
# Mientras tanto, la API REST funciona con curl: /es/desarrolladores/inicio-rapido
# Con una copia del código de Mongli.mou, desde su carpeta:
${BUILD.es}`,
      en: `# The package is not on npm yet and the public repository has no link yet.
# Meanwhile, the REST API works with curl: /desarrolladores/inicio-rapido
# With a copy of the Mongli.mou source, from its folder:
${BUILD.en}`,
    };

/** Versión en español como texto (la usan las pruebas); las páginas usan SDK_INSTALL_I18N[lang]. */
export const SDK_INSTALL = SDK_INSTALL_I18N.es;

export const SDK_ENV: Record<Lang, string> = {
  es: `# .env.local de TU servidor: nunca en el repositorio ni en el navegador
MONGLI_SECRET_KEY=sk_test_...
MONGLI_WEBHOOK_SECRET=whsec_...`,
  en: `# .env.local on YOUR server: never in the repository or the browser
MONGLI_SECRET_KEY=sk_test_...
MONGLI_WEBHOOK_SECRET=whsec_...`,
};

/* Con Etherfuse de principio a fin: es lo que hace la API con USDC si no pides otro provider. */
export const SDK_FIRST_ORDER: Record<Lang, string> = {
  es: `import { Keypair } from "@stellar/stellar-sdk";
import { Mongli, walletProofText } from "${SDK_PACKAGE}";

const mongli = new Mongli(); // lee MONGLI_SECRET_KEY del entorno

// 1. Una sola vez por wallet: regístrala para que el sandbox de Etherfuse le pueda entregar USDC.
//    Debe existir solo en testnet y tener trustline al USDC de prueba de Circle. Su llave no se manda: firma un texto.
const wallet = Keypair.fromSecret(process.env.TEST_WALLET_SECRET!);
const address = wallet.publicKey();
const signature = Buffer.from(wallet.signMessage(walletProofText(address))).toString("base64");
await mongli.ramp.wallets.register({ address, signature });

// 2. Orden de PRUEBA de 50 a 500 MXN: la cotiza y la procesa Etherfuse. Montos como texto.
const orden = await mongli.ramp.orders.create({ amountMxn: "200.00", destination: address });

// 3. Simula el SPEI: Etherfuse entrega USDC de prueba en la testnet de Stellar unos 2 minutos después.
let estado = await mongli.ramp.orders.simulateDeposit(orden.id, orden.token);
while (estado.status === "sending" || estado.status === "awaiting_deposit") {
  await new Promise((listo) => setTimeout(listo, 5_000));
  estado = await mongli.ramp.orders.get(orden.id, orden.token);
}
console.log(estado.status); // completed
if (estado.settlement.hash) console.log(estado.settlement.explorerUrl);`,
  en: `import { Keypair } from "@stellar/stellar-sdk";
import { Mongli, walletProofText } from "${SDK_PACKAGE}";

const mongli = new Mongli(); // reads MONGLI_SECRET_KEY from the environment

// 1. Once per wallet: register it so the Etherfuse sandbox can deliver USDC to it.
//    It must exist only on testnet and have a trustline to Circle's test USDC. Its key is never sent: it signs a text.
const wallet = Keypair.fromSecret(process.env.TEST_WALLET_SECRET!);
const address = wallet.publicKey();
const signature = Buffer.from(wallet.signMessage(walletProofText(address))).toString("base64");
await mongli.ramp.wallets.register({ address, signature });

// 2. TEST order from 50 to 500 MXN: Etherfuse quotes it and processes it. Amounts as strings.
const order = await mongli.ramp.orders.create({ amountMxn: "200.00", destination: address });

// 3. Simulate the SPEI: Etherfuse delivers test USDC on the Stellar testnet about 2 minutes later.
let state = await mongli.ramp.orders.simulateDeposit(order.id, order.token);
while (state.status === "sending" || state.status === "awaiting_deposit") {
  await new Promise((done) => setTimeout(done, 5_000));
  state = await mongli.ramp.orders.get(order.id, order.token);
}
console.log(state.status); // completed
if (state.settlement.hash) console.log(state.settlement.explorerUrl);`,
};

export const SDK_WEBHOOK: Record<Lang, string> = {
  es: `// app/webhooks/mongli/route.ts (Next.js)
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
}`,
  en: `// app/webhooks/mongli/route.ts (Next.js)
import { verifyWebhook, WebhookVerificationError } from "${SDK_PACKAGE}";

export async function POST(request: Request) {
  const body = await request.text(); // raw: re-serializing the JSON breaks the signature
  try {
    const event = await verifyWebhook(body, request.headers, process.env.MONGLI_WEBHOOK_SECRET!);
    console.log(event.type); // deduplicate with the webhook-id header
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof WebhookVerificationError) return new Response(err.code, { status: 400 });
    throw err;
  }
}`,
};

export const SDK_ERRORS: Record<Lang, string> = {
  es: `import { MongliError } from "${SDK_PACKAGE}";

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
}`,
  en: `import { MongliError } from "${SDK_PACKAGE}";

try {
  await mongli.payments.create(
    { destination: "G…", asset: "XLM", amount: "10.00" },
    { idempotencyKey: \`order-\${order.id}\` }, // so you can retry later without paying twice
  );
} catch (err) {
  if (err instanceof MongliError) {
    // 422 idempotency_mismatch if that key already paid with another body; 409 idempotency_in_progress if still running
    console.log(err.status, err.code, err.message);
    console.log(err.toProblem()); // { type, title, status, detail, code } (RFC 9457)
  }
}`,
};

export const SDK_VERIFY: Record<Lang, string> = {
  es: `const clabe = await mongli.verify.clabe("002180012345678906");
const cotizacion = await mongli.quote({ amount: "500", to: "USDC" });
const retiro = await mongli.quote({ amount: "25.50", from: "USDC" });`,
  en: `const clabe = await mongli.verify.clabe("002180012345678906");
const deposit = await mongli.quote({ amount: "500", to: "USDC" });
const withdrawal = await mongli.quote({ amount: "25.50", from: "USDC" });`,
};

export type SdkMethod = { method: string; endpoint: string; auth: Record<Lang, string> };

const OPCIONAL = { es: "opcional", en: "optional" };
const NO = { es: "no", en: "none" };
const SK = { es: "sk_test", en: "sk_test" };

export const SDK_METHODS: SdkMethod[] = [
  { method: "verify.email · clabe · rfc · curp · stellar", endpoint: "POST /verify/*", auth: OPCIONAL },
  { method: "quote({ amount, to }) · quote({ amount, from })", endpoint: "GET /quote", auth: OPCIONAL },
  { method: "status() · network()", endpoint: "GET /status · /network", auth: NO },
  { method: "keys.create()", endpoint: "POST /keys", auth: NO },
  { method: "me()", endpoint: "GET /me", auth: SK },
  { method: "webhooks.secret() · webhooks.test()", endpoint: "GET /webhooks/secret · POST /webhooks/test", auth: SK },
  { method: "webhooks.deliveries({ order? })", endpoint: "GET /webhooks/deliveries", auth: SK },
  { method: "webhooks.verify() · verifyWebhook()", endpoint: "local (WebCrypto)", auth: { es: "whsec_", en: "whsec_" } },
  { method: "ramp.wallets.register()", endpoint: "POST /ramp/wallets", auth: SK },
  { method: "ramp.orders.create()", endpoint: "POST /ramp/orders", auth: { es: "sk_test (opcional con self_test)", en: "sk_test (optional with self_test)" } },
  { method: "ramp.orders.get · simulateDeposit · cancel", endpoint: "/ramp/orders/{id}…", auth: { es: "token ord_", en: "ord_ token" } },
  { method: "ramp.evidence()", endpoint: "GET /ramp/evidence", auth: NO },
  { method: "payments.create · get", endpoint: "POST /payments · GET /payments/{id}", auth: SK },
  { method: "claims.create · get", endpoint: "POST /claims · GET /claims/{id}", auth: SK },
];
