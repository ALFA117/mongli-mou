import Link from "next/link";
import { Send } from "lucide-react";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Badge } from "@/components/ui/primitives";
import { Rutas } from "@/components/compacto/Rutas";
import { QuickstartPasos } from "@/components/devdocs/QuickstartPasos";
import { ruta } from "@/lib/i18n";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

const META = {
  es: {
    title: "Inicio rápido",
    description:
      "Seis pasos con curl contra la API en vivo, unos 10 minutos: llaves de prueba, una cuenta de testnet, una cotización, una orden de rampa liquidada en testnet (SPEI simulado), un pago y un saldo reclamable.",
  },
  en: {
    title: "Quickstart",
    description:
      "Six curl steps against the live API, about 10 minutes: test keys, a testnet account, a quote, a ramp order settled on testnet (simulated SPEI), a payment and a claimable balance.",
  },
};

export async function generateMetadata() {
  return metaPagina("/desarrolladores/inicio-rapido", META);
}

export default async function InicioRapidoPage() {
  const lang = await idioma();
  const en = lang === "en";
  const r = (path: string) => ruta(lang, path);
  const linkCls = "font-semibold text-banana-fg underline-offset-4 hover:underline";
  return (
    <>
      <Nav />
      <main id="contenido" className="pb-16 pt-6">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <Rutas />
          <header className="rounded-2xl border border-line bg-surface/75 p-5 shadow-1 backdrop-blur-md sm:p-7">
            <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
              <Send className="size-4" aria-hidden /> {en ? "Quickstart · money flow" : "Inicio rápido · flujo de dinero"}
            </p>
            <h1 className="text-h2 text-ink">{en ? "From zero to a testnet hash with curl." : "De cero a un hash de testnet con curl."}</h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-lg">
              {en
                ? "Six copy-and-paste steps against the live API, about 10 minutes: keys, a funded testnet account, a quote, a ramp order settled on testnet, then a payment and a claimable balance."
                : "Seis pasos para copiar y pegar contra la API en vivo, unos 10 minutos: llaves, una cuenta de testnet con fondos, una cotización, una orden de rampa liquidada en testnet y, al final, un pago y un saldo reclamable."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone="info">{en ? "Testnet only" : "Solo testnet"}</Badge>
              <Badge tone="neutral">{en ? "Simulated SPEI" : "SPEI simulado"}</Badge>
            </div>
            <p className="mt-3 max-w-2xl text-sm text-subtle">
              {en ? (
                <>
                  You need <span className="font-mono">curl</span>, <span className="font-mono">python3</span> and either the Stellar
                  CLI or Stellar Lab in a browser. The CLABE and reference are demo data: do not transfer money. Payments are real on
                  the Stellar testnet, with test assets that have no value.
                </>
              ) : (
                <>
                  Necesitas <span className="font-mono">curl</span>, <span className="font-mono">python3</span> y la CLI de Stellar o
                  Stellar Lab en el navegador. La CLABE y la referencia son de demostración: no transfieras dinero. Los pagos son
                  reales en la testnet de Stellar, con activos de prueba sin valor.
                </>
              )}
            </p>
          </header>

          <section aria-label={en ? "Steps" : "Pasos"} className="mt-8">
            <QuickstartPasos lang={lang} />
          </section>

          <p className="mt-6 max-w-3xl text-sm text-muted">
            {en ? (
              <>
                Next: the full reference on{" "}
                <Link href={r("/desarrolladores")} className={linkCls}>
                  /desarrolladores
                </Link>{" "}
                or the same flow in TypeScript with the{" "}
                <Link href={r("/desarrolladores/sdk")} className={linkCls}>
                  SDK
                </Link>
                .
              </>
            ) : (
              <>
                Después: la referencia completa en{" "}
                <Link href={r("/desarrolladores")} className={linkCls}>
                  /desarrolladores
                </Link>{" "}
                o el mismo flujo en TypeScript con el{" "}
                <Link href={r("/desarrolladores/sdk")} className={linkCls}>
                  SDK
                </Link>
                .
              </>
            )}
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
