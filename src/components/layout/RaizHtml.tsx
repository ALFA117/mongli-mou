import type { Viewport } from "next";
import { Geist_Mono, Instrument_Sans, Instrument_Serif } from "next/font/google";
import { AmbientBackground } from "@/components/ambient/AmbientBackground";
import { Providers } from "@/components/Providers";
import { IdiomaProvider } from "@/components/i18n/Idioma";
import { MarcaDeAgua } from "@/components/i18n/MarcaDeAgua";
import { AnclaEstable } from "@/components/compacto/AnclaEstable";
import { HTML_LANG, type Lang } from "@/lib/i18n";
import { TemaInicial } from "./TemaInicial";

/* <html> y <body> del layout raíz app/[lang] (y del 404 global). lang="en" o "es-MX" sale desde el servidor. */

const display = Instrument_Sans({
  variable: "--ff-display",
  subsets: ["latin"],
  axes: ["wdth"],
});
/* El cuerpo usa la misma familia variable que los títulos (eje wdth en 100 por defecto): una
   descarga menos. --ff-body se define en globals.css como var(--ff-display). */
const serif = Instrument_Serif({
  variable: "--ff-serif",
  subsets: ["latin"],
  weight: "400",
  style: "italic",
});
const mono = Geist_Mono({
  variable: "--ff-mono",
  subsets: ["latin"],
});

export const VIEWPORT: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0e0a" },
    { media: "(prefers-color-scheme: light)", color: "#faf7ee" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const SALTAR: Record<Lang, string> = {
  es: "Saltar al contenido",
  en: "Skip to content",
};

export function RaizHtml({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <html
      lang={HTML_LANG[lang]}
      data-theme="dark"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${display.variable} ${serif.variable} ${mono.variable} antialiased`}
    >
      {/* Es el <head> del layout raíz (App Router), no el de pages/: la regla solo reconoce app/layout.tsx. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <TemaInicial lang={lang} />
      </head>
      <body className="min-h-dvh">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-banana focus:px-4 focus:py-3 focus:font-semibold focus:text-banana-ink"
        >
          {SALTAR[lang]}
        </a>
        <IdiomaProvider lang={lang}>
          <Providers>
            <AmbientBackground />
            <MarcaDeAgua />
            <AnclaEstable />
            {children}
          </Providers>
        </IdiomaProvider>
      </body>
    </html>
  );
}
