import type { Metadata } from "next";
import { Nav } from "@/components/layout/Nav";
import { Hero } from "@/components/hero/Hero";
import { BuiltOn } from "@/components/sections/BuiltOn";
import { Products } from "@/components/sections/Products";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Guarantees, WhyStellar } from "@/components/sections/Trust";
import { Latest } from "@/components/sections/Latest";
import { Cta, Footer } from "@/components/sections/Closing";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { SITE } from "@/lib/site";
import type { Lang } from "@/lib/i18n";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

/* Portada en los dos idiomas: / (inglés) y /es (español), con canonical y hreflang recíprocos. El título va
   completo (sin el template «%s · Mongli.mou» del layout). */
export async function generateMetadata(): Promise<Metadata> {
  const m = await metaPagina("/", {
    en: {
      title: "Mongli.mou — Money infrastructure on Stellar",
      description:
        "Peso infrastructure for apps on Stellar: verification API, passkey wallets and MXN ↔ USDC/XLM ramps. Testnet beta, with what is simulated clearly marked.",
      ogTitle: "Mongli.mou — Get your own Mongli",
    },
    es: {
      title: "Mongli.mou — Infraestructura de dinero sobre Stellar",
      description: SITE.description,
      ogTitle: "Mongli.mou — Ten tu propio Mongli",
    },
  });
  return { ...m, title: { absolute: String(m.title) } };
}

/* Índice de la portada: cada sección es un resumen que manda a su página interior. Mismos ids en los dos idiomas. */
const APARTADOS: Record<Lang, { id: string; label: string }[]> = {
  en: [
    { id: "productos", label: "Products" },
    { id: "api", label: "How it works" },
    { id: "garantias", label: "Guarantees" },
    { id: "stellar", label: "Stellar" },
    { id: "novedades", label: "What's new" },
  ],
  es: [
    { id: "productos", label: "Productos" },
    { id: "api", label: "Cómo funciona" },
    { id: "garantias", label: "Garantías" },
    { id: "stellar", label: "Stellar" },
    { id: "novedades", label: "Novedades" },
  ],
};

export default async function Home() {
  const lang = await idioma();
  return (
    <>
      <Nav />
      <main id="contenido">
        <Hero />
        <BuiltOn lang={lang} />
        <EnEstaPagina items={APARTADOS[lang]} />
        <Products />
        <HowItWorks />
        <Guarantees />
        <WhyStellar />
        <Latest resumen />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
