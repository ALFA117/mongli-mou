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

/* hreflang recíproco con /en (Google descarta los que no se devuelven). Va aquí y no en el layout para que
   el 404 y otras páginas sin alternativa en inglés no hereden estos enlaces. */
export const metadata: Metadata = {
  alternates: { canonical: "/", languages: { "es-MX": "/", en: "/en", "x-default": "/" } },
};

/* Índice de la portada: cada sección es un resumen que manda a su página interior. */
const APARTADOS = [
  { id: "productos", label: "Productos" },
  { id: "api", label: "Cómo funciona" },
  { id: "garantias", label: "Garantías" },
  { id: "stellar", label: "Stellar" },
  { id: "novedades", label: "Novedades" },
];

export default function Home() {
  return (
    <>
      <Nav />
      <main id="contenido">
        <Hero />
        <BuiltOn />
        <EnEstaPagina items={APARTADOS} />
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
