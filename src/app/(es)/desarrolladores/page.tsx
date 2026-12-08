import type { Metadata } from "next";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { DocsBody } from "@/components/devdocs/DocsBody";
import { SdkSection } from "@/components/devdocs/sdk/SdkSection";
import { OG_IMAGE } from "@/lib/site";

const DESCRIPTION =
  "Documentación de la API de Mongli.mou: verificación de correo, CLABE, RFC, CURP y direcciones Stellar, cotización de depósito y retiro en pesos, estado de la red, llaves de prueba y webhooks firmados, en vivo. Más la referencia beta de pagos, rampas, dispersiones y ledger.";

export const metadata: Metadata = {
  title: "Documentación de la API para desarrolladores",
  description: DESCRIPTION,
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
  alternates: {
    canonical: "/desarrolladores",
    types: { "application/json": "/openapi.json" },
  },
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "Mongli.mou",
    url: "/desarrolladores",
    title: "API de Mongli.mou · Documentación",
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "API de Mongli.mou · Documentación",
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
};

export default function DesarrolladoresPage() {
  return (
    <>
      <Nav />
      <main id="contenido" className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-6">
        <DocsBody />
        {/* Misma columna que el contenido de DocsBody (a la derecha del índice en escritorio). */}
        <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
          <div className="min-w-0 lg:col-start-2">
            <SdkSection />
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
