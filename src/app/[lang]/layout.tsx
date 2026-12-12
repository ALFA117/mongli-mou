import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { lang as langParam } from "next/root-params";
import "../globals.css";
import { RaizHtml, VIEWPORT } from "@/components/layout/RaizHtml";
import { SITE, ogImage } from "@/lib/site";
import { LANGS, OG_LOCALE, alternos, esLang } from "@/lib/i18n";

/* Layout raíz único para los dos idiomas. Inglés va sin prefijo (next.config.ts reescribe /x → /en/x) y
   español bajo /es. Solo existen "en" y "es": el layout llama a notFound() con cualquier otro valor
   (con Cache Components no se puede usar dynamicParams = false). */
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

const TEXTOS = {
  en: {
    title: "Mongli.mou — Money infrastructure on Stellar",
    description:
      "Peso infrastructure for apps on Stellar: verification API, passkey wallets and MXN ↔ USDC/XLM ramps. Testnet beta, with what is simulated clearly marked.",
    og: "Mongli.mou — Get your own Mongli",
    keywords: ["Stellar", "Soroban", "payments", "API", "MXN ramp", "USDC", "XLM", "passkeys", "SEP-1", "stellar.toml", "SCF", "Mexico"],
  },
  es: {
    title: "Mongli.mou — Infraestructura de dinero sobre Stellar",
    description: SITE.description,
    og: "Mongli.mou — Ten tu propio Mongli",
    keywords: ["Stellar", "Soroban", "pagos", "API", "rampa MXN", "USDC", "XLM", "passkeys", "SEP-1", "stellar.toml", "SCF", "México"],
  },
} as const;

export async function generateMetadata(): Promise<Metadata> {
  const l = await langParam();
  if (!esLang(l)) return {};
  const x = TEXTOS[l];
  return {
    metadataBase: new URL(SITE.url),
    title: { default: x.title, template: "%s · Mongli.mou" },
    description: x.description,
    applicationName: "Mongli.mou",
    keywords: [...x.keywords],
    alternates: alternos(l, "/"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[l],
      siteName: "Mongli.mou",
      title: x.og,
      description: x.description,
      // La tarjeta vive fuera de [lang] (app/opengraph-image.tsx y app/opengraph-image-es): se declara aquí.
      images: [ogImage(l)],
    },
    twitter: { card: "summary_large_image", title: x.og, description: x.description, images: [ogImage(l)] },
    robots: { index: true, follow: true },
  };
}

export const viewport = VIEWPORT;

export default async function RaizLayout({ children }: { children: React.ReactNode }) {
  const l = await langParam();
  if (!esLang(l)) notFound();
  return <RaizHtml lang={l}>{children}</RaizHtml>;
}
