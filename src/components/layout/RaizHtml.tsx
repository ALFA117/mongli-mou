import type { Viewport } from "next";
import { Geist_Mono, Instrument_Sans, Instrument_Serif } from "next/font/google";
import { AmbientBackground } from "@/components/ambient/AmbientBackground";
import { Providers } from "@/components/Providers";

/* <html> y <body> compartidos por los dos layouts raíz: (es) para el sitio en español y en/ para la entrada
   en inglés. Así /en sale con lang="en" desde el servidor (lectores de pantalla y buscadores), no solo
   en el header. Pasar de un layout raíz al otro recarga la página completa (route-groups.md, «Full page load»). */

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

const themeScript = `(function(){document.documentElement.setAttribute('data-js','');try{var t=localStorage.getItem('mongli-theme');if(t!=='light'&&t!=='dark'){t='dark'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()`;

const SALTAR = {
  "es-MX": "Saltar al contenido",
  en: "Skip to content",
} as const;

export function RaizHtml({ lang, children }: { lang: keyof typeof SALTAR; children: React.ReactNode }) {
  return (
    <html
      lang={lang}
      data-theme="dark"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${display.variable} ${serif.variable} ${mono.variable} antialiased`}
    >
      {/* Es el <head> del layout raíz (App Router), no el de pages/: la regla solo reconoce app/layout.tsx. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-banana focus:px-4 focus:py-3 focus:font-semibold focus:text-banana-ink"
        >
          {SALTAR[lang]}
        </a>
        <Providers>
          <AmbientBackground />
          {children}
        </Providers>
      </body>
    </html>
  );
}
