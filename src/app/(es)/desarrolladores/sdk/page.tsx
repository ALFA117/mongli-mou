import type { Metadata } from "next";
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
  SDK_INSTALL,
  SDK_METHODS,
  SDK_PACKAGE,
  SDK_VERIFY,
  SDK_VERSION,
  SDK_WEBHOOK,
} from "@/components/devdocs/sdk/snippets";
import { OG_IMAGE, REPO_URL } from "@/lib/site";

const DESCRIPTION =
  "SDK oficial de TypeScript de Mongli.mou: cliente tipado sin dependencias para verificación, cotizaciones, rampa MXN en testnet, pagos con Idempotency-Key y verificación de webhooks firmados. Apache-2.0.";

export const metadata: Metadata = {
  title: "SDK de TypeScript",
  description: DESCRIPTION,
  keywords: ["SDK", "TypeScript", "Stellar", "testnet", "webhooks", "idempotencia", "USDC", "XLM", "MXN"],
  alternates: { canonical: "/desarrolladores/sdk" },
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "Mongli.mou",
    url: "/desarrolladores/sdk",
    title: "SDK de TypeScript · Mongli.mou",
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image", title: "SDK de TypeScript · Mongli.mou", description: DESCRIPTION, images: [OG_IMAGE] },
};

function Step({
  id,
  n,
  title,
  minutes,
  icon,
  children,
}: {
  id: string;
  n: number;
  title: string;
  minutes: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36 border-t border-line py-7">
      <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
        {icon}
        Paso {n} · {minutes}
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

/* Explicación secundaria plegada, con el mismo estilo de prosa. */
function Mas({ resumen = "Ver detalles", children }: { resumen?: string; children: React.ReactNode }) {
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

const APARTADOS = [
  { id: "instalar", label: "Instalar" },
  { id: "llaves", label: "Llaves" },
  { id: "primera-orden", label: "Primera orden" },
  { id: "webhook", label: "Webhook" },
  { id: "errores-sdk", label: "Errores" },
  { id: "referencia-sdk", label: "Métodos" },
];

export default function SdkPage() {
  return (
    <>
      <Nav />
      <main id="contenido" className="pb-16 pt-6">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Rutas />
          <header className="rounded-2xl border border-line bg-surface/75 p-5 shadow-1 backdrop-blur-md sm:p-7">
            <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
              <Package className="size-4" aria-hidden /> SDK oficial · Apache-2.0
            </p>
            <h1 className="text-h2 text-ink">SDK de TypeScript</h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-lg">
              Cliente tipado y sin dependencias para toda la API (Node 20+, Edge, Deno, Workers): tu primera liquidación en la
              testnet de Stellar en menos de 15 minutos.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone="neutral">
                {SDK_PACKAGE} {SDK_VERSION}
              </Badge>
              <Badge tone="info">Solo testnet</Badge>
              <Badge tone="gold">Sin publicar en npm</Badge>
            </div>
            <p className="mt-3 max-w-2xl text-sm text-subtle">
              Los datos SPEI de la rampa son simulados: la CLABE no existe y no debes transferir dinero. Las liquidaciones y los pagos
              son reales en la testnet de Stellar, sin valor.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href="#instalar"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-banana px-4 text-[15px] font-semibold text-banana-ink shadow-glow transition-colors hover:bg-banana-strong"
              >
                Empezar <ArrowDown className="size-4" aria-hidden />
              </a>
              <Link
                href="/desarrolladores"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
              >
                <BookOpen className="size-4" aria-hidden /> Documentación
              </Link>
            </div>
          </header>
        </div>

        <EnEstaPagina items={APARTADOS} />

        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Step id="instalar" n={1} title="Instala el SDK desde el repositorio" minutes="3 min" icon={<Package className="size-4" aria-hidden />}>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  <strong>Todavía no está en npm.</strong>{" "}
                  {REPO_URL ? (
                    <>
                      Instálalo desde el repositorio público:{" "}
                      <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={LINK}>
                        {REPO_URL.replace(/^https?:\/\//, "")}
                      </a>
                      .
                    </>
                  ) : (
                    <>El repositorio público todavía no tiene enlace; mientras tanto, la API REST funciona igual con curl.</>
                  )}
                </p>
                <Mas resumen="Cómo se empaqueta y dónde funciona">
                  <p>
                    El paquete vive en <code>packages/mongli-js</code>: compílalo con el TypeScript del repositorio y empaquétalo en
                    un archivo <code>.tgz</code> que puedes instalar en cualquier proyecto con pnpm o npm.
                  </p>
                  <p>
                    ¿Sin el repositorio a mano? Todo lo que hace el SDK es la API REST: el{" "}
                    <Link href="/en#quickstart" hrefLang="en" className={LINK}>
                      quickstart con curl
                    </Link>{" "}
                    (en inglés) recorre llaves, rampa, pagos y saldos reclamables sin instalar nada.
                  </p>
                  <p>
                    No tiene dependencias: usa <code>fetch</code> y WebCrypto nativos, así que funciona en Node 20 o más reciente,
                    Vercel Edge, Deno, Bun y Cloudflare Workers.
                  </p>
                </Mas>
              </Prose>
              <CodeBlock code={SDK_INSTALL} lang="bash" title="Terminal" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step id="llaves" n={2} title="Crea tus llaves de prueba" minutes="2 min" icon={<KeyRound className="size-4" aria-hidden />}>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  Crea un par en la{" "}
                  <Link href="/consola" className={LINK}>
                    consola
                  </Link>
                  . La <code>sk_test</code> es secreta: va solo en tu servidor. La <code>pk_test</code> puede ir en el navegador y
                  solo identifica tu app.
                </p>
                <p>
                  Si el SDK detecta un navegador y recibe una <code>sk_</code>, lanza <code>secret_key_in_browser</code>. Las llaves{" "}
                  <code>*_live_</code> no existen: el SDK las rechaza.
                </p>
              </Prose>
              <CodeBlock code={SDK_ENV} lang="bash" title=".env.local (servidor)" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step id="primera-orden" n={3} title="Tu primera orden de rampa" minutes="5 min" icon={<ArrowLeftRight className="size-4" aria-hidden />}>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  Fondea una cuenta <code>G…</code> de testnet con Friendbot y crea la orden. Los montos van siempre como texto
                  decimal: un número se rechaza antes de salir a la red.
                </p>
                <p>
                  Guarda <code>orden.token</code>: sin base de datos, es la única forma de consultar o liquidar la orden.
                </p>
                <Mas resumen="Encabezado del token e idempotencia">
                  <p>
                    El SDK manda el token en el encabezado <code>X-Order-Token</code>, no en la URL.
                  </p>
                  <p>
                    <code>simulateDeposit</code> lleva <code>Idempotency-Key</code> automática y el servidor reconoce el pago por su
                    memo en Horizon: repetirlo devuelve el mismo hash con <code>reused: true</code>.
                  </p>
                </Mas>
              </Prose>
              <CodeBlock code={SDK_FIRST_ORDER} lang="ts" title="primera-orden.ts" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <Step id="webhook" n={4} title="Verifica un webhook" minutes="3 min" icon={<Webhook className="size-4" aria-hidden />}>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  Pide tu <code>whsec_</code> con <code>mongli.webhooks.secret()</code>, guárdalo en una variable de entorno y
                  verifica cada envío con <code>verifyWebhook</code>. Pasa el cuerpo <strong>crudo</strong>.
                </p>
                <Mas resumen="Algoritmo y evento de prueba">
                  <p>
                    <code>verifyWebhook</code> usa el mismo algoritmo que el servidor (Standard Webhooks v1), tolerancia de 5
                    minutos y comparación en tiempo constante.
                  </p>
                  <p>
                    Con tu receptor publicado en https, <code>mongli.webhooks.test({"{ url }"})</code> te manda un evento de ejemplo
                    firmado.
                  </p>
                </Mas>
              </Prose>
              <CodeBlock code={SDK_WEBHOOK} lang="ts" title="app/webhooks/mongli/route.ts" maxHeight={CODE_MAX} />
            </div>
          </Step>

          <section id="errores-sdk" aria-labelledby="errores-sdk-title" className="scroll-mt-36 border-t border-line py-7">
            <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
              <RotateCcw className="size-4" aria-hidden /> Errores, idempotencia y reintentos
            </p>
            <h2 id="errores-sdk-title" className="mb-4 text-xl font-bold leading-snug text-ink sm:text-2xl">
              Fallar bien
            </h2>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Prose>
                <p>
                  Todo error es un <code>MongliError</code> con <code>status</code>, un <code>code</code> estable y un mensaje en
                  español. <code>toProblem()</code> lo da en forma RFC 9457. Si no hubo respuesta (validación local, red caída o
                  tiempo agotado), <code>status</code> vale <code>0</code>.
                </p>
                <p>
                  Usa una <code>Idempotency-Key</code> nueva por cada pago distinto: la misma llave con otro destino, activo, monto o
                  días lanza <code>MongliError</code> <code>422 idempotency_mismatch</code>.
                </p>
                <Mas resumen="Reintentos, repeticiones y tiempos máximos">
                  <p>
                    El SDK reintenta solo ante <code>429</code> y <code>5xx</code>, y solo si repetir es seguro: un GET, o un POST
                    que mueve dinero (<code>payments.create</code>, <code>claims.create</code>, <code>simulateDeposit</code>) con su{" "}
                    <code>Idempotency-Key</code>. Respeta <code>Retry-After</code>; si el servidor pide esperar más de 30 s, no
                    espera y te devuelve el error.
                  </p>
                  <p>
                    Repetir una llave con el <strong>mismo</strong> cuerpo devuelve el movimiento original con{" "}
                    <code>replayed: true</code>.
                  </p>
                  <p>
                    Cada intento tiene un tiempo máximo (130 s en los métodos que mueven dinero, 60 s en los demás) y puedes
                    cancelar con un <code>AbortSignal</code>.
                  </p>
                </Mas>
              </Prose>
              <Pestanas
                etiqueta="Ejemplos de errores y verificación"
                className="min-w-0"
                tabs={[
                  { id: "errores-ej", label: "Errores", contenido: <CodeBlock code={SDK_ERRORS} lang="ts" title="Errores e idempotencia" maxHeight={CODE_MAX} /> },
                  { id: "verificar-ej", label: "Verificar y cotizar", contenido: <CodeBlock code={SDK_VERIFY} lang="ts" title="Verificar y cotizar" maxHeight={CODE_MAX} /> },
                ]}
              />
            </div>
          </section>

          <section id="referencia-sdk" aria-labelledby="referencia-sdk-title" className="scroll-mt-36 border-t border-line py-7">
            <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
              <ListChecks className="size-4" aria-hidden /> Referencia
            </p>
            <h2 id="referencia-sdk-title" className="mb-4 text-xl font-bold leading-snug text-ink sm:text-2xl">
              Métodos
            </h2>
            <p className="mb-4 max-w-2xl text-sm text-subtle">
              Las rutas son relativas a <code className="font-mono text-ink">/api/v1</code>. Los pagos y los saldos reclamables son
              reales en la testnet de Stellar (sin valor) y llevan Idempotency-Key automática.
            </p>
            <Detalle resumen={`Ver los ${SDK_METHODS.length} métodos`} className="md:hidden">
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface/60" aria-label="Métodos del SDK, endpoint de la API y llave que necesitan">
                {SDK_METHODS.map((m) => (
                  <li key={m.method} className="px-4 py-2.5">
                    <p className="break-words font-mono text-[13px] text-ink">{m.method}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                      <span className="break-all font-mono">{m.endpoint}</span>
                      <span className="text-subtle">· llave: {m.auth}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </Detalle>
            <div className="hidden overflow-x-auto rounded-xl border border-line md:block">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Métodos del SDK, endpoint de la API y llave que necesitan</caption>
                <thead className="bg-surface-2/70 text-xs uppercase tracking-wide text-subtle">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Método
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Endpoint
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Llave
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {SDK_METHODS.map((m) => (
                    <tr key={m.method} className="bg-surface/60">
                      <td className="px-4 py-2.5 font-mono text-[13px] text-ink">{m.method}</td>
                      <td className="px-4 py-2.5 font-mono text-[13px] text-muted">{m.endpoint}</td>
                      <td className="px-4 py-2.5 text-muted">{m.auth}</td>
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
