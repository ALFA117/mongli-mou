import type { Metadata, Viewport } from "next";
import { Geist_Mono, Instrument_Sans, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { AmbientBackground } from "@/components/ambient/AmbientBackground";
import { Providers } from "@/components/Providers";
import { SITE } from "@/lib/site";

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
  },
  twitter: {
    card: "summary_large_image",
    title: "Mongli.mou — Ten tu propio Mongli",
    description: SITE.description,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0e0a" },
    { media: "(prefers-color-scheme: light)", color: "#faf7ee" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeScript = `(function(){document.documentElement.setAttribute('data-js','');try{var t=localStorage.getItem('mongli-theme');if(t!=='light'&&t!=='dark'){t='dark'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-MX"
      data-theme="dark"
      suppressHydrationWarning
      className={`${display.variable} ${serif.variable} ${mono.variable} antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-banana focus:px-4 focus:py-3 focus:font-semibold focus:text-banana-ink"
        >
          Saltar al contenido
        </a>
        <Providers>
          <AmbientBackground />
          {children}
        </Providers>
      </body>
    </html>
  );
}
