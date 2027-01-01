import Link from "next/link";
import { ArrowDown, BookOpen, KeyRound, Package, RotateCcw, Webhook, ArrowLeftRight, ListChecks } from "lucide-react";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Badge } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { Detalle } from "@/components/compacto/Detalle";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Pestanas } from "@/components/compacto/Pestanas";
import { Rutas } from "@/components/compacto/Rutas";
import {
  SDK_ENV,
  SDK_ERRORS,
  SDK_FIRST_ORDER,
  SDK_INSTALL_I18N,
  SDK_METHODS,
  SDK_PACKAGE,
  SDK_VERIFY,
  SDK_VERSION,
  SDK_WEBHOOK,
} from "@/components/devdocs/sdk/snippets";
import { REPO_URL } from "@/lib/site";
import { ruta, type Lang } from "@/lib/i18n";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

const META = {
  es: {
    title: "SDK de TypeScript",
    description:
      "SDK oficial de TypeScript de Mongli.mou: cliente tipado sin dependencias para verificación, cotizaciones, rampa MXN en testnet, pagos con Idempotency-Key y verificación de webhooks firmados. Apache-2.0.",
    keywords: ["SDK", "TypeScript", "Stellar", "testnet", "webhooks", "idempotencia", "USDC", "XLM", "MXN"],
  },
  en: {
    title: "TypeScript SDK",
    description:
      "Official Mongli.mou TypeScript SDK: a typed, zero-dependency client for verification, quotes, the testnet MXN ramp, payments with Idempotency-Key and signed webhook verification. Apache-2.0.",
    keywords: ["SDK", "TypeScript", "Stellar", "testnet", "webhooks", "idempotency", "USDC", "XLM", "MXN"],
  },
};

export async function generateMetadata() {
  const meta = await metaPagina("/desarrolladores/sdk", META);
  return { ...meta, keywords: META[await idioma()].keywords };
}

function Step({
  id,
  n,
  paso,
  title,
  minutes,
  icon,
  children,
}: {
  id: string;
  n: number;
  paso: string;
  title: string;
  minutes: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36 border-t border-line py-7">
      <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
        {icon}
        {paso} {n} · {minutes}
      </p>
      <h2 id={`${id}-title`} className="mb-4 text-xl font-bold leading-snug text-ink sm:text-2xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed text-muted [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">
      {children}
    </div>
  );
}

/* Explicación secundaria plegada, con el mismo estilo de prosa. Sin resumen, Detalle pone «Ver detalles» / «Show details». */
function Mas({ resumen, children }: { resumen?: string; children: React.ReactNode }) {
  return (
    <Detalle resumen={resumen}>
      <div className="space-y-3 text-[15px] leading-relaxed [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">
        {children}
      </div>
    </Detalle>
  );
}

const LINK = "font-semibold text-banana-fg underline-offset-4 hover:underline";
const CODE_MAX = "16rem";

const APARTADOS: Record<Lang, { id: string; label: string }[]> = {
  es: [
    { id: "instalar", label: "Instalar" },
    { id: "llaves", label: "Llaves" },
    { id: "primera-orden", label: "Primera orden" },
    { id: "webhook", label: "Webhook" },
    { id: "errores-sdk", label: "Errores" },
    { id: "referencia-sdk", label: "Métodos" },
  ],
  en: [
    { id: "instalar", label: "Install" },
    { id: "llaves", label: "Keys" },
    { id: "primera-orden", label: "First order" },
    { id: "webhook", label: "Webhook" },
    { id: "errores-sdk", label: "Errors" },
    { id: "referencia-sdk", label: "Methods" },
  ],
};

export default async function SdkPage() {
  const lang = await idioma();
  const en = lang === "en";
  const r = (path: string) => ruta(lang, path);
  const tablaCaption = en ? "SDK methods, API endpoint and the key they need" : "Métodos del SDK, endpoint de la API y llave que necesitan";
  return (
    <>
      <Nav />
      <main id="contenido" className="pb-16 pt-6">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Rutas />
          <header className="rounded-2xl border border-line bg-surface/75 p-5 shadow-1 backdrop-blur-md sm:p-7">
            <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
              <Package className="size-4" aria-hidden /> {en ? "Official SDK · Apache-2.0" : "SDK oficial · Apache-2.0"}
            </p>
            <h1 className="text-h2 text-ink">{en ? "TypeScript SDK" : "SDK de TypeScript"}</h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-lg">
              {en ? (
                <>
                  A typed, zero-dependency client for the whole API (Node 20+, Edge, Deno, Workers): your first settlement on the
                  Stellar testnet in under 15 minutes.
                </>
              ) : (
                <>
                  Cliente tipado y sin dependencias para toda la API (Node 20+, Edge, Deno, Workers): tu primera liquidación en la
                  testnet de Stellar en menos de 15 minutos.
                </>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone="neutral">
                {SDK_PACKAGE} {SDK_VERSION}
              </Badge>
              <Badge tone="info">{en ? "Testnet only" : "Solo testnet"}</Badge>
              <Badge tone="gold">{en ? "Not published on npm" : "Sin publicar en npm"}</Badge>
            </div>
            <p className="mt-3 max-w-2xl text-sm text-subtle">
              {en ? (
                <>
                  The ramp&apos;s SPEI details are test data: you must not transfer money. Settlements and payments are real on the
                  Stellar testnet, with no real value.
                </>
              ) : (
                <>
                  Los datos SPEI de la rampa son de prueba: no debes transferir dinero. Las liquidaciones y los pagos son reales en la
                  testnet de Stellar, sin valor.
                </>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="#instalar"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-banana px-4 text-[15px] font-semibold text-banana-ink shadow-glow transition-colors hover:bg-banana-strong"
              >
                {en ? "Get started" : "Empezar"} <ArrowDown className="size-4" aria-hidden />
              </a>
              <Link
                href={r("/desarrolladores")}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
              >
                <BookOpen className="size-4" aria-hidden /> {en ? "Documentation" : "Documentación"}
              </Link>
            </div>
          </header>
        </div>

        <EnEstaPagina items={APARTADOS[lang]} />

        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Step
            id="instalar"
            n={1}
            paso={en ? "Step" : "Paso"}
            title={en ? "Install the SDK from the repository" : "Instala el SDK desde el repositorio"}
            minutes="3 min"
            icon={<Package className="size-4" aria-hidden />}
          >
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  <strong>{en ? "Not on npm yet." : "Todavía no está en npm."}</strong>{" "}
                  {REPO_URL ? (
                    <>
                      {en ? "Install it from the public repository:" : "Instálalo desde el repositorio público:"}{" "}
                      <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
                        {REPO_URL.replace(/^https?:\/\//, "")}
                      </a>
                      .
                    </>
                  ) : en ? (
                    <>The public repository has no link yet; meanwhile, the REST API works just the same with curl.</>
                  ) : (
                    <>El repositorio público todavía no tiene enlace; mientras tanto, la API REST funciona igual con curl.</>
                  )}
                </p>
                <Mas resumen={en ? "How it is packaged and where it runs" : "Cómo se empaqueta y dónde funciona"}>
                  {en ? (
                    <>
                      <p>
                        The package lives in <code>packages/mongli-js</code>: build it with the repository&apos;s TypeScript and pack it
                        into a <code>.tgz</code> file you can install in any project with pnpm or npm.
                      </p>
                      <p>
                        No repository at hand? Everything the SDK does is the REST API: the{" "}
                        <Link href="/desarrolladores/inicio-rapido" prefetch={false} className={LINK}>
                          curl quickstart
                        </Link>{" "}
                        walks through keys, the ramp, payments and claimable balances without installing anything.
                      </p>
                      <p>
                        It has no dependencies: it uses native <code>fetch</code> and WebCrypto, so it runs on Node 20 or newer, Vercel
                        Edge, Deno, Bun and Cloudflare Workers.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        El paquete vive en <code>packages/mongli-js</code>: compílalo con el TypeScript del repositorio y empaquétalo en
                        un archivo <code>.tgz</code> que puedes instalar en cualquier proyecto con pnpm o npm.
                      </p>
                      <p>
                        ¿Sin el repositorio a mano? Todo lo que hace el SDK es la API REST: el{" "}
                        <Link href="/es/desarrolladores/inicio-rapido" prefetch={false} className={LINK}>
                          inicio rápido con curl
                        </Link>{" "}
                        recorre llaves, rampa, pagos y saldos reclamables sin instalar nada.
                      </p>
                      <p>
                        No tiene dependencias: usa <code>fetch</code> y WebCrypto nativos, así que funciona en Node 20 o más reciente,
                        Vercel Edge, Deno, Bun y Cloudflare Workers.
                      </p>
                    </>
                  )}
                </Mas>
              </Prose>
              <CodeBlock code={SDK_INSTALL_I18N[lang]} lang="bash" title="Terminal" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step
            id="llaves"
            n={2}
            paso={en ? "Step" : "Paso"}
            title={en ? "Create your test keys" : "Crea tus llaves de prueba"}
            minutes="2 min"
            icon={<KeyRound className="size-4" aria-hidden />}
          >
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                {en ? (
                  <>
                    <p>
                      Create a pair in the{" "}
                      <Link href={r("/consola")} className={LINK}>
                        console
                      </Link>
                      . The <code>sk_test</code> is secret: it goes on your server only. The <code>pk_test</code> can go in the browser
                      and only identifies your app.
                    </p>
                    <p>
                      If the SDK detects a web page, a Web Worker, React Native or Expo, or an Electron window and gets an{" "}
                      <code>sk_</code>, it throws <code>secret_key_in_browser</code>.{" "}
                      <code>*_live_</code> keys do not exist: the SDK rejects them.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      Crea un par en la{" "}
                      <Link href={r("/consola")} className={LINK}>
                        consola
                      </Link>
                      . La <code>sk_test</code> es secreta: va solo en tu servidor. La <code>pk_test</code> puede ir en el navegador y
                      solo identifica tu app.
                    </p>
                    <p>
                      Si el SDK detecta una página web, un Web Worker, React Native o Expo, o una ventana de Electron y recibe una{" "}
                      <code>sk_</code>, lanza <code>secret_key_in_browser</code>. Las llaves{" "}
                      <code>*_live_</code> no existen: el SDK las rechaza.
                    </p>
                  </>
                )}
              </Prose>
              <CodeBlock code={SDK_ENV[lang]} lang="bash" title={en ? ".env.local (server)" : ".env.local (servidor)"} maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step
            id="primera-orden"
            n={3}
            paso={en ? "Step" : "Paso"}
            title={en ? "Your first ramp order" : "Tu primera orden de rampa"}
            minutes="5 min"
            icon={<ArrowLeftRight className="size-4" aria-hidden />}
          >
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                {en ? (
                  <>
                    <p>
                      The <strong>Etherfuse sandbox</strong> quotes, processes and delivers USDC orders. It only delivers to registered
                      wallets: fund a testnet <code>G…</code> account with Friendbot, add a trustline to Circle&apos;s test USDC and
                      register it once. Orders and registration use your <code>sk_test_</code>.
                    </p>
                    <p>
                      Amounts always go as decimal strings: a number is rejected before it reaches the network.
                    </p>
                    <p>
                      Keep <code>order.token</code>: it is the only way to check or settle the order. Pass your own{" "}
                      <code>idempotencyKey</code> and repeating the call returns the same order, not another one.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      El <strong>sandbox de Etherfuse</strong> cotiza, procesa y entrega las órdenes en USDC. Solo entrega a wallets
                      registradas: fondea una cuenta <code>G…</code> de testnet con Friendbot, agrégale trustline al USDC de prueba de
                      Circle y regístrala una vez. El registro y las órdenes usan tu <code>sk_test_</code>.
                    </p>
                    <p>
                      Los montos van siempre como texto decimal: un número se rechaza antes de salir a la red.
                    </p>
                    <p>
                      Guarda <code>orden.token</code>: es la única forma de consultar o liquidar la orden. Pasa tu propia{" "}
                      <code>idempotencyKey</code> y repetir la llamada devuelve la misma orden, no otra.
                    </p>
                  </>
                )}
                <Mas resumen={en ? "XLM, token header and idempotency" : "XLM, encabezado del token e idempotencia"}>
                  {en ? (
                    <>
                      <p>
                        Without a registered wallet, ask for <code>asset: &quot;XLM&quot;</code> or{" "}
                        <code>provider: &quot;self_test&quot;</code>: our own testnet account pays, and{" "}
                        <code>simulateDeposit</code> already returns <code>completed</code> with the hash.
                      </p>
                      <p>
                        The SDK sends the token in the <code>X-Order-Token</code> header, not in the URL.
                      </p>
                      <p>
                        <code>create</code> and <code>simulateDeposit</code> carry an automatic <code>Idempotency-Key</code>. An order takes
                        a single deposit: repeating it never pays twice and returns <code>reused: true</code>.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        Sin wallet registrada, pide <code>asset: &quot;XLM&quot;</code> o{" "}
                        <code>provider: &quot;self_test&quot;</code>: paga nuestra cuenta de testnet y <code>simulateDeposit</code> ya
                        responde <code>completed</code> con el hash.
                      </p>
                      <p>
                        El SDK manda el token en el encabezado <code>X-Order-Token</code>, no en la URL.
                      </p>
                      <p>
                        <code>create</code> y <code>simulateDeposit</code> llevan <code>Idempotency-Key</code> automática. Cada orden acepta un
                        solo depósito: repetirlo no paga dos veces y responde con <code>reused: true</code>.
                      </p>
                    </>
                  )}
                </Mas>
              </Prose>
              <CodeBlock code={SDK_FIRST_ORDER[lang]} lang="ts" title={en ? "first-order.ts" : "primera-orden.ts"} maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step
            id="webhook"
            n={4}
            paso={en ? "Step" : "Paso"}
            title={en ? "Verify a webhook" : "Verifica un webhook"}
            minutes="3 min"
            icon={<Webhook className="size-4" aria-hidden />}
          >
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                {en ? (
                  <p>
                    Get your <code>whsec_</code> with <code>mongli.webhooks.secret()</code>, keep it in an environment variable and
                    verify every delivery with <code>verifyWebhook</code>. Pass the <strong>raw</strong> body.
                  </p>
                ) : (
                  <p>
                    Pide tu <code>whsec_</code> con <code>mongli.webhooks.secret()</code>, guárdalo en una variable de entorno y
                    verifica cada envío con <code>verifyWebhook</code>. Pasa el cuerpo <strong>crudo</strong>.
                  </p>
                )}
                <Mas resumen={en ? "Algorithm and test event" : "Algoritmo y evento de prueba"}>
                  {en ? (
                    <>
                      <p>
                        <code>verifyWebhook</code> uses the same algorithm as the server (Standard Webhooks v1), a 5-minute tolerance
                        and constant-time comparison.
                      </p>
                      <p>
                        With your receiver published over https, <code>mongli.webhooks.test({"{ url }"})</code> sends you a signed
                        sample event.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        <code>verifyWebhook</code> usa el mismo algoritmo que el servidor (Standard Webhooks v1), tolerancia de 5
                        minutos y comparación en tiempo constante.
                      </p>
                      <p>
                        Con tu receptor publicado en https, <code>mongli.webhooks.test({"{ url }"})</code> te manda un evento de ejemplo
                        firmado.
                      </p>
                    </>
                  )}
                </Mas>
              </Prose>
              <CodeBlock code={SDK_WEBHOOK[lang]} lang="ts" title="app/webhooks/mongli/route.ts" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <section id="errores-sdk" aria-labelledby="errores-sdk-title" className="scroll-mt-36 border-t border-line py-7">
            <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
              <RotateCcw className="size-4" aria-hidden /> {en ? "Errors, idempotency and retries" : "Errores, idempotencia y reintentos"}
            </p>
            <h2 id="errores-sdk-title" className="mb-4 text-xl font-bold leading-snug text-ink sm:text-2xl">
              {en ? "Failing well" : "Fallar bien"}
            </h2>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                {en ? (
                  <>
                    <p>
                      Every error is a <code>MongliError</code> with a <code>status</code>, a stable <code>code</code> and a message in
                      Spanish. <code>toProblem()</code> gives it in RFC 9457 form. If there was no response (local validation, network
                      down or timeout), <code>status</code> is <code>0</code>.
                    </p>
                    <p>
                      Use a new <code>Idempotency-Key</code> for each different order or payment: the same key with a different
                      destination, asset or amount throws <code>MongliError</code> <code>422 idempotency_mismatch</code>.
                    </p>
                  </>
                ) : (
                  <>
                    <p>
                      Todo error es un <code>MongliError</code> con <code>status</code>, un <code>code</code> estable y un mensaje en
                      español. <code>toProblem()</code> lo da en forma RFC 9457. Si no hubo respuesta (validación local, red caída o
                      tiempo agotado), <code>status</code> vale <code>0</code>.
                    </p>
                    <p>
                      Usa una <code>Idempotency-Key</code> nueva por cada orden o pago distinto: la misma llave con otro destino, activo o
                      monto lanza <code>MongliError</code> <code>422 idempotency_mismatch</code>.
                    </p>
                  </>
                )}
                <Mas resumen={en ? "Retries, replays and timeouts" : "Reintentos, repeticiones y tiempos máximos"}>
                  {en ? (
                    <>
                      <p>
                        The SDK retries only when repeating is safe: a GET, or a POST that creates an order or moves money (
                        <code>ramp.orders.create</code>, <code>simulateDeposit</code>, <code>payments.create</code>,{" "}
                        <code>claims.create</code>) with its <code>Idempotency-Key</code> (the same one on
                        every attempt). It retries on <code>429</code>, <code>5xx</code>, <code>409 idempotency_in_progress</code>, a
                        network failure and a timeout (the timeout only once), up to <code>maxRetries</code> times (2 by default), with
                        exponential backoff. It honors <code>Retry-After</code>; if the server asks to wait more than 30 s, it does not
                        wait and returns the error to you with <code>retryAfter</code>. When attempts run out, the error carries the{" "}
                        <code>idempotencyKey</code> so you can repeat later safely.
                      </p>
                      <p>
                        Repeating a key with the <strong>same</strong> body returns the original order or movement with{" "}
                        <code>replayed: true</code>.
                      </p>
                      <p>
                        Each attempt has a timeout (130 s on methods with an Idempotency-Key, 60 s on the rest) and you can cancel with an{" "}
                        <code>AbortSignal</code>. <code>timeoutMs</code> is per attempt, not per call: a payment whose first attempt
                        times out takes about 2 × <code>timeoutMs</code> plus the waits before failing (≈ 260 s by default), and in the
                        worst case <code>(maxRetries + 1) × timeoutMs</code> plus the waits. If your code has its own deadline (for
                        example a 60 s serverless function), pass it as a <code>signal</code> (it also cuts the waits) or set{" "}
                        <code>maxRetries: 0</code>.
                      </p>
                      <p>
                        In <code>@mongli-mou/sdk/passkey</code>, <code>createPasskeyWallet</code>, <code>fundTestnetWallet</code>,{" "}
                        <code>payXlm</code> and <code>payToken</code> throw <code>PasskeyWalletError</code> with a <code>code</code>:{" "}
                        <code>failed</code> (it did not go out, or it landed and the network rejected it: you can retry),{" "}
                        <code>cancelled</code> (the passkey prompt was cancelled or expired: nothing was sent),{" "}
                        <code>unconfirmed</code> (sent, with a <code>hash</code>: look it up before retrying), <code>timeout</code>{" "}
                        (unknown whether it went out: check the balance before retrying) or <code>invalid_amount</code>. If the
                        Mongli.mou sponsor is unavailable, <code>createMongliPasskeyKit</code> accepts <code>sponsorUrl</code> (your own
                        relayer) or <code>relayer</code> (an object with <code>send</code>); <code>kit.relayer</code> is read-only.
                      </p>
                      <p>
                        With your own relayer, the SDK can only tell <code>failed</code> from <code>timeout</code> if the relayer
                        returns the <code>hash</code> whenever it sent the transaction (even in an error); a <code>4xx</code> or{" "}
                        <code>{"{ success: false }"}</code> without a hash means nothing was sent, and anything else without a hash
                        counts as <code>timeout</code>. Two operations at once on the same kit (or direct kit calls in between) get a
                        conservative code: wait for one to finish before starting the next. In <code>fundTestnetWallet</code> a failure
                        without a hash is <code>timeout</code>, because the kit reports a Friendbot failure the same way as an RPC failure
                        after sending: read the balance again before asking for more. Details in the SDK README.
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        El SDK reintenta solo si repetir es seguro: un GET, o un POST que crea una orden o mueve dinero (
                        <code>ramp.orders.create</code>, <code>simulateDeposit</code>, <code>payments.create</code>,{" "}
                        <code>claims.create</code>) con su <code>Idempotency-Key</code> (la misma en
                        todos los intentos). Reintenta ante <code>429</code>, <code>5xx</code>, <code>409 idempotency_in_progress</code>,
                        una red caída y un tiempo agotado (este, una sola vez), hasta <code>maxRetries</code> veces (2 por omisión), con
                        espera exponencial. Respeta <code>Retry-After</code>; si el servidor pide esperar más de 30 s, no espera y te
                        devuelve el error con <code>retryAfter</code>. Si se agotan los intentos, el error trae la{" "}
                        <code>idempotencyKey</code> para que repitas más tarde sin riesgo.
                      </p>
                      <p>
                        Repetir una llave con el <strong>mismo</strong> cuerpo devuelve la orden o el movimiento original con{" "}
                        <code>replayed: true</code>.
                      </p>
                      <p>
                        Cada intento tiene un tiempo máximo (130 s en los métodos con Idempotency-Key, 60 s en los demás) y puedes
                        cancelar con un <code>AbortSignal</code>. <code>timeoutMs</code> es por intento, no por llamada: un pago cuyo
                        primer intento se agota tarda unos 2 × <code>timeoutMs</code> más las esperas antes de fallar (≈ 260 s por
                        omisión), y en el peor caso <code>(maxRetries + 1) × timeoutMs</code> más las esperas. Si tu código tiene un
                        plazo propio (por ejemplo, una función serverless de 60 s), pásalo como <code>signal</code> (corta también las
                        esperas) o usa <code>maxRetries: 0</code>.
                      </p>
                      <p>
                        En <code>@mongli-mou/sdk/passkey</code>, <code>createPasskeyWallet</code>, <code>fundTestnetWallet</code>,{" "}
                        <code>payXlm</code> y <code>payToken</code> lanzan <code>PasskeyWalletError</code> con un <code>code</code>:{" "}
                        <code>failed</code> (no salió, o entró y la red la rechazó: puedes reintentar), <code>cancelled</code> (se
                        canceló o venció el aviso de la passkey: no se envió nada), <code>unconfirmed</code> (se envió, con{" "}
                        <code>hash</code>: consúltalo antes de reintentar), <code>timeout</code> (no se sabe si salió: revisa el saldo
                        antes de reintentar) o <code>invalid_amount</code>. Si el patrocinador de Mongli.mou no está disponible,{" "}
                        <code>createMongliPasskeyKit</code> acepta <code>sponsorUrl</code> (tu relayer) o <code>relayer</code> (un
                        objeto con <code>send</code>); <code>kit.relayer</code> es de solo lectura.
                      </p>
                      <p>
                        Con un relayer propio, el SDK solo distingue <code>failed</code> de <code>timeout</code> si el relayer devuelve
                        el <code>hash</code> siempre que envió la transacción (aunque sea en un error); un <code>4xx</code> o{" "}
                        <code>{"{ success: false }"}</code> sin hash significa que no se envió nada, y lo demás sin hash cuenta como{" "}
                        <code>timeout</code>. Dos operaciones a la vez sobre el mismo kit (o llamadas directas al kit en medio) reciben
                        un código conservador: espera a que termine una antes de lanzar la siguiente. En <code>fundTestnetWallet</code>{" "}
                        un fallo sin hash es <code>timeout</code>, porque el kit reporta igual un fallo de Friendbot que uno del RPC
                        después de enviar: vuelve a leer el saldo antes de pedir más. Detalles en el README del SDK.
                      </p>
                    </>
                  )}
                </Mas>
              </Prose>
              <Pestanas
                etiqueta={en ? "Error and verification examples" : "Ejemplos de errores y verificación"}
                className="min-w-0"
                tabs={[
                  {
                    id: "errores-ej",
                    label: en ? "Errors" : "Errores",
                    contenido: (
                      <CodeBlock code={SDK_ERRORS[lang]} lang="ts" title={en ? "Errors and idempotency" : "Errores e idempotencia"} maxHeight={CODE_MAX} />
                    ),
                  },
                  {
                    id: "verificar-ej",
                    label: en ? "Verify and quote" : "Verificar y cotizar",
                    contenido: (
                      <CodeBlock code={SDK_VERIFY[lang]} lang="ts" title={en ? "Verify and quote" : "Verificar y cotizar"} maxHeight={CODE_MAX} />
                    ),
                  },
                ]}
              />
            </div>
          </section>

          <section id="referencia-sdk" aria-labelledby="referencia-sdk-title" className="scroll-mt-36 border-t border-line py-7">
            <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
              <ListChecks className="size-4" aria-hidden /> {en ? "Reference" : "Referencia"}
            </p>
            <h2 id="referencia-sdk-title" className="mb-4 text-xl font-bold leading-snug text-ink sm:text-2xl">
              {en ? "Methods" : "Métodos"}
            </h2>
            <p className="mb-4 max-w-2xl text-sm text-subtle">
              {en ? (
                <>
                  Paths are relative to <code className="font-mono text-ink">/api/v1</code>. Payments and claimable balances are real
                  on the Stellar testnet (no real value) and carry an automatic Idempotency-Key.
                </>
              ) : (
                <>
                  Las rutas son relativas a <code className="font-mono text-ink">/api/v1</code>. Los pagos y los saldos reclamables son
                  reales en la testnet de Stellar (sin valor) y llevan Idempotency-Key automática.
                </>
              )}
            </p>
            <Detalle resumen={en ? `Show the ${SDK_METHODS.length} methods` : `Ver los ${SDK_METHODS.length} métodos`} className="md:hidden">
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface/60" aria-label={tablaCaption}>
                {SDK_METHODS.map((m) => (
                  <li key={m.method} className="px-4 py-2.5">
                    <p className="break-words font-mono text-[13px] text-ink">{m.method}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                      <span className="break-all font-mono">{m.endpoint}</span>
                      <span className="text-subtle">
                        · {en ? "key" : "llave"}: {m.auth[lang]}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            </Detalle>
            <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{tablaCaption}</caption>
                <thead className="bg-surface-2/70 text-xs uppercase tracking-wide text-subtle">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      {en ? "Method" : "Método"}
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Endpoint
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      {en ? "Key" : "Llave"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {SDK_METHODS.map((m) => (
                    <tr key={m.method} className="bg-surface/60">
                      <td className="px-4 py-2.5 font-mono text-[13px] text-ink">{m.method}</td>
                      <td className="px-4 py-2.5 font-mono text-[13px] text-muted">{m.endpoint}</td>
                      <td className="px-4 py-2.5 text-muted">{m.auth[lang]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
