import Link from "next/link";
import { ArrowRight, Package, RotateCcw, ShieldCheck, Webhook } from "lucide-react";
import { Pestanas } from "@/components/compacto/Pestanas";
import { Badge } from "@/components/ui/primitives";
import { ruta, type Lang } from "@/lib/i18n";
import { CodeBlock } from "../CodeBlock";
import { SDK_FIRST_ORDER, SDK_INSTALL_I18N, SDK_PACKAGE, SDK_VERSION } from "./snippets";

/* Sección «SDK de TypeScript» al final de /desarrolladores. La guía completa vive en /desarrolladores/sdk.
   Sin mascota: aquí hay llaves y montos. */

const TEXTOS = {
  es: {
    eyebrow: "Guía · SDK",
    titulo: "SDK de TypeScript",
    soloTestnet: "Solo testnet",
    p1: (
      <>
        Un cliente tipado para toda la API, sin dependencias: usa <code>fetch</code> y WebCrypto nativos. Todavía{" "}
        <strong>no está en npm</strong>: se compila y se instala desde el repositorio. Licencia Apache-2.0.
      </>
    ),
    p2: (
      <>
        Los datos SPEI de la rampa son <strong>simulados</strong>; la liquidación es <strong>real en la testnet de Stellar</strong>{" "}
        (sin valor). Usa tu <code>sk_test</code> solo desde tu servidor.
      </>
    ),
    features: [
      { icon: ShieldCheck, title: "Montos en texto", body: "Nunca números: \"25.00\" no pierde centavos. La sk_test se bloquea en el navegador." },
      { icon: RotateCcw, title: "Idempotencia y reintentos", body: "Idempotency-Key automática al mover dinero; reintenta 429, 5xx, 409 idempotency_in_progress, una red caída y un tiempo agotado (una sola vez), solo si repetir es seguro." },
      { icon: Webhook, title: "Webhooks firmados", body: "verifyWebhook con WebCrypto: Node, Edge, Deno y Workers. Standard Webhooks v1." },
    ],
    guia: "Guía completa del SDK",
    ejemplos: "Ejemplos del SDK",
    instalacion: "Instalación",
    instalacionTitulo: "Instalación local",
    orden: "Primera orden",
    ordenTitulo: "Primera orden de rampa (testnet)",
  },
  en: {
    eyebrow: "Guide · SDK",
    titulo: "TypeScript SDK",
    soloTestnet: "Testnet only",
    p1: (
      <>
        A typed client for the whole API, with zero dependencies: it uses native <code>fetch</code> and WebCrypto. It is{" "}
        <strong>not on npm yet</strong>: you build it and install it from the repository. Apache-2.0 license.
      </>
    ),
    p2: (
      <>
        The ramp&apos;s SPEI details are <strong>simulated</strong>; the settlement is <strong>real on the Stellar testnet</strong>{" "}
        (no real value). Use your <code>sk_test</code> from your server only.
      </>
    ),
    features: [
      { icon: ShieldCheck, title: "Amounts as strings", body: "Never numbers: \"25.00\" never loses cents. The sk_test is blocked in the browser." },
      { icon: RotateCcw, title: "Idempotency and retries", body: "Automatic Idempotency-Key when moving money; retries 429, 5xx, 409 idempotency_in_progress, a network failure and a timeout (once), only when repeating is safe." },
      { icon: Webhook, title: "Signed webhooks", body: "verifyWebhook with WebCrypto: Node, Edge, Deno and Workers. Standard Webhooks v1." },
    ],
    guia: "Full SDK guide",
    ejemplos: "SDK examples",
    instalacion: "Install",
    instalacionTitulo: "Local install",
    orden: "First order",
    ordenTitulo: "First ramp order (testnet)",
  },
} satisfies Record<Lang, unknown>;

export function SdkSection({ lang }: { lang: Lang }) {
  const x = TEXTOS[lang];
  return (
    <section id="sdk" aria-labelledby="sdk-title" className="scroll-mt-36 border-t border-line py-10 lg:scroll-mt-24">
      <header className="mb-5">
        <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
          <Package className="size-4" aria-hidden />
          {x.eyebrow}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="sdk-title"
            className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight tracking-tight text-ink [font-family:var(--ff-display)]"
          >
            {x.titulo}
          </h2>
          <Badge tone="neutral">
            {SDK_PACKAGE} {SDK_VERSION}
          </Badge>
          <Badge tone="info">{x.soloTestnet}</Badge>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
        <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed text-muted [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">
          <p>{x.p1}</p>
          <p>{x.p2}</p>
          <ul className="space-y-2">
            {x.features.map((f) => (
              <li key={f.title} className="flex gap-2.5">
                <f.icon className="mt-1 size-4 shrink-0 text-banana-fg" aria-hidden />
                <p className="text-sm">
                  <span className="font-semibold text-ink">{f.title}.</span> {f.body}
                </p>
              </li>
            ))}
          </ul>
          <Link
            href={ruta(lang, "/desarrolladores/sdk")}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-5 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
          >
            {x.guia} <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="min-w-0">
          <Pestanas
            etiqueta={x.ejemplos}
            tabs={[
              { id: "instalar", label: x.instalacion, contenido: <CodeBlock code={SDK_INSTALL_I18N[lang]} lang="bash" title={x.instalacionTitulo} /> },
              { id: "orden", label: x.orden, contenido: <CodeBlock code={SDK_FIRST_ORDER[lang]} lang="ts" title={x.ordenTitulo} /> },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
