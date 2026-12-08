import type { Metadata } from "next";
import "./globals.css";
import { RaizHtml, VIEWPORT } from "@/components/layout/RaizHtml";
import { NoEncontrada } from "@/components/paginas/NoEncontrada";
import { SITE } from "@/lib/site";

/* 404 de las URL que no caen en ningún layout (app/[lang] es el único layout raíz y no cubre /api ni archivos).
   Next usa este archivo con experimental.globalNotFound. Va en inglés, el idioma por omisión. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: "Page not found · Mongli.mou",
  robots: { index: false, follow: true },
};

export const viewport = VIEWPORT;

export default function GlobalNotFound() {
  return (
    <RaizHtml lang="en">
      <NoEncontrada />
    </RaizHtml>
  );
}
