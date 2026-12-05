import { Nav } from "@/components/layout/Nav";
import { Hero } from "@/components/hero/Hero";
import { BuiltOn } from "@/components/sections/BuiltOn";
import { Products } from "@/components/sections/Products";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { Guarantees, WhyStellar } from "@/components/sections/Trust";
import { Latest } from "@/components/sections/Latest";
import { Cta, Footer } from "@/components/sections/Closing";

export default function Home() {
  return (
    <>
      <Nav />
      <main id="contenido">
        <Hero />
        <BuiltOn />
        <Products />
        <HowItWorks />
        <Guarantees />
        <WhyStellar />
        <Latest />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
