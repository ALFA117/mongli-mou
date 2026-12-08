import Link from "next/link";
import { ArrowRight, Package, RotateCcw, ShieldCheck, Webhook } from "lucide-react";
import { Pestanas } from "@/components/compacto/Pestanas";
import { Badge } from "@/components/ui/primitives";
import { CodeBlock } from "../CodeBlock";
import { SDK_FIRST_ORDER, SDK_INSTALL, SDK_PACKAGE, SDK_VERSION } from "./snippets";

/* Sección «SDK de TypeScript» al final de /desarrolladores. La guía completa vive en /desarrolladores/sdk.
   Sin mascota: aquí hay llaves y montos. */

const FEATURES = [
  { icon: ShieldCheck, title: "Montos en texto", body: "Nunca números: \"25.00\" no pierde centavos. La sk_test se bloquea en el navegador." },
  { icon: RotateCcw, title: "Idempotencia y reintentos", body: "Idempotency-Key automática al mover dinero; reintenta 429 y 5xx solo si repetir es seguro." },
  { icon: Webhook, title: "Webhooks firmados", body: "verifyWebhook con WebCrypto: Node, Edge, Deno y Workers. Standard Webhooks v1." },
];

export function SdkSection() {
  return (
    <section id="sdk" aria-labelledby="sdk-title" className="scroll-mt-36 border-t border-line py-10 lg:scroll-mt-24">
      <header className="mb-5">
        <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
          <Package className="size-4" aria-hidden />
          Guía · SDK
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="sdk-title"
            className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight tracking-tight text-ink [font-family:var(--ff-display)]"
          >
            SDK de TypeScript
          </h2>
          <Badge tone="neutral">
            {SDK_PACKAGE} {SDK_VERSION}
          </Badge>
          <Badge tone="info">Solo testnet</Badge>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
        <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed text-muted [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">
          <p>
            Un cliente tipado para toda la API, sin dependencias: usa <code>fetch</code> y WebCrypto nativos. Todavía{" "}
            <strong>no está en npm</strong>: se compila y se instala desde el repositorio. Licencia Apache-2.0.
          </p>
          <p>
            Los datos SPEI de la rampa son <strong>simulados</strong>; la liquidación es <strong>real en la testnet de Stellar</strong>{" "}
            (sin valor). Usa tu <code>sk_test</code> solo desde tu servidor.
          </p>
          <ul className="space-y-2">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-2.5">
                <f.icon className="mt-1 size-4 shrink-0 text-banana-fg" aria-hidden />
                <p className="text-sm">
                  <span className="font-semibold text-ink">{f.title}.</span> {f.body}
                </p>
              </li>
            ))}
          </ul>
          <Link
            href="/desarrolladores/sdk"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-5 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
          >
            Guía completa del SDK <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="min-w-0">
          <Pestanas
            etiqueta="Ejemplos del SDK"
            tabs={[
              { id: "instalar", label: "Instalación", contenido: <CodeBlock code={SDK_INSTALL} lang="bash" title="Instalación local" /> },
              { id: "orden", label: "Primera orden", contenido: <CodeBlock code={SDK_FIRST_ORDER} lang="ts" title="Primera orden de rampa (testnet)" /> },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
