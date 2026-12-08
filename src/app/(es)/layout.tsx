import type { Metadata } from "next";
import "../globals.css";
import { RaizHtml, VIEWPORT } from "@/components/layout/RaizHtml";
import { OG_IMAGE, SITE } from "@/lib/site";

/* Layout raíz del sitio en español (todas las rutas salvo /en). */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "Mongli.mou — Infraestructura de dinero sobre Stellar",
    template: "%s · Mongli.mou",
  },
  description: SITE.description,
  applicationName: "Mongli.mou",
  keywords: ["Stellar", "Soroban", "pagos", "API", "rampa MXN", "USDC", "XLM", "passkeys", "SEP-24", "SCF", "México"],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_MX",
    url: "/",
    siteName: "Mongli.mou",
    title: "Mongli.mou — Ten tu propio Mongli",
    description: SITE.description,
    // app/opengraph-image.tsx vive en la raíz (fuera de este grupo) para seguir en /opengraph-image: se declara aquí.
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "Mongli.mou — Ten tu propio Mongli",
    description: SITE.description,
    images: [OG_IMAGE],
  },
  robots: { index: true, follow: true },
};

export const viewport = VIEWPORT;

export default function RaizEspanol({ children }: { children: React.ReactNode }) {
  return <RaizHtml lang="es-MX">{children}</RaizHtml>;
}
