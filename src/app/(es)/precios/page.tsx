import type { Metadata } from "next";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Cta } from "@/components/sections/Closing";

export const metadata: Metadata = {
  title: "Precios",
  description: "Precios públicos en pesos para la API de Mongli.mou: sandbox gratis, rampas al 0.50 % más el costo del proveedor y planes sin saldo mínimo.",
  alternates: { canonical: "/precios" },
};

export default function PreciosPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Precios"
        title="Sabes cuánto cuesta antes de escribir una línea."
        lead="Precios públicos en pesos. Cada recibo de rampa desglosa la red, el tipo de cambio, el proveedor y nuestra parte."
      />
      <Pricing />
      <Faq />
      <Cta />
    </PageShell>
  );
}
