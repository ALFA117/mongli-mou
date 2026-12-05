import { Nav } from "@/components/layout/Nav";
import { Hero } from "@/components/hero/Hero";
import { Products } from "@/components/sections/Products";
import { Playground } from "@/components/sections/Playground";
import { RampDemo } from "@/components/sections/RampDemo";
import { Architecture } from "@/components/sections/Architecture";
import { Comparison } from "@/components/sections/Comparison";
import { Facts } from "@/components/sections/Facts";
import { Roadmap } from "@/components/sections/Roadmap";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Cta, Footer, Marquee } from "@/components/sections/Closing";

export default function Home() {
  return (
    <>
      <Nav />
      <main id="contenido">
        <Hero />
        <Marquee />
        <Products />
        <Playground />
        <RampDemo />
        <Architecture />
        <Facts />
        <Comparison />
        <Pricing />
        <Roadmap />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
