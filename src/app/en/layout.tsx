import type { Metadata } from "next";
import "../globals.css";
import { RaizHtml, VIEWPORT } from "@/components/layout/RaizHtml";
import { SITE } from "@/lib/site";

/* Layout raíz de la entrada en inglés para revisores: <html lang="en">. La página define título,
   descripción, canonical, hreflang y Open Graph propios. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "Mongli.mou — Money infrastructure on Stellar",
    template: "%s · Mongli.mou",
  },
  applicationName: "Mongli.mou",
  keywords: ["Stellar", "Soroban", "payments", "API", "MXN ramp", "USDC", "XLM", "passkeys", "SEP-24", "SCF", "Mexico"],
  robots: { index: true, follow: true },
};

export const viewport = VIEWPORT;

export default function RaizIngles({ children }: { children: React.ReactNode }) {
  return <RaizHtml lang="en">{children}</RaizHtml>;
}
