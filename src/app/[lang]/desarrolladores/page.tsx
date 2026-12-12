import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { DocsBody } from "@/components/devdocs/DocsBody";
import { SdkSection } from "@/components/devdocs/sdk/SdkSection";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

const TEXTOS = {
  es: {
    title: "Documentación de la API para desarrolladores",
    description:
      "Documentación de la API de Mongli.mou: verificación de correo, CLABE, RFC, CURP y direcciones Stellar, cotización de depósito y retiro en pesos, estado de la red, llaves de prueba y webhooks firmados, en vivo. Más pagos y rampas de prueba en testnet, y el diseño planeado de dispersiones y ledger.",
    ogTitle: "API de Mongli.mou · Documentación",
    keywords: [
      "API",
      "documentación",
      "Stellar",
      "CLABE",
      "RFC",
      "CURP",
      "verificar correo",
      "USDC",
      "XLM",
      "rampa MXN",
      "OpenAPI",
      "webhooks",
      "idempotencia",
    ],
  },
  en: {
    title: "API documentation for developers",
    description:
      "Mongli.mou API docs: live email, CLABE, RFC, CURP and Stellar address verification, peso deposit and withdrawal quotes, network status, test keys and signed webhooks. Plus testnet payments and test ramps, and the planned design for payouts and the ledger.",
    ogTitle: "Mongli.mou API · Documentation",
    keywords: [
      "API",
      "documentation",
      "Stellar",
      "CLABE",
      "RFC",
      "CURP",
      "email verification",
      "USDC",
      "XLM",
      "MXN ramp",
      "OpenAPI",
      "webhooks",
      "idempotency",
    ],
  },
};

export async function generateMetadata() {
  const meta = await metaPagina("/desarrolladores", TEXTOS);
  const l = await idioma();
  return {
    ...meta,
    keywords: TEXTOS[l].keywords,
    alternates: { ...meta.alternates, types: { "application/json": "/openapi.json" } },
  };
}

export default async function DesarrolladoresPage() {
  const lang = await idioma();
  return (
    <>
      <Nav />
      <main id="contenido" className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-6">
        <DocsBody lang={lang} />
        {/* Misma columna que el contenido de DocsBody (a la derecha del índice en escritorio). */}
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <div className="min-w-0 lg:col-start-2">
            <SdkSection lang={lang} />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
