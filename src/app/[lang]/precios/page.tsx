import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Cta } from "@/components/sections/Closing";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/precios", {
    es: {
      title: "Precios",
      description: "Precios públicos en pesos para la API de Mongli.mou: sandbox gratis, rampas al 0.50 % más el costo del proveedor y planes sin saldo mínimo.",
    },
    en: {
      title: "Pricing",
      description: "Public pricing in Mexican pesos for the Mongli.mou API: free sandbox, ramps at 0.50 % plus the provider's cost, and plans with no minimum balance.",
    },
  });
}

const TEXTO = {
  es: {
    eyebrow: "Precios",
    title: "Sabes cuánto cuesta antes de escribir una línea.",
    lead: "Precios públicos en pesos. Cada recibo de rampa desglosa la red, el tipo de cambio, el proveedor y nuestra parte.",
  },
  en: {
    eyebrow: "Pricing",
    title: "Know what it costs before you write a line of code.",
    lead: "Public pricing in Mexican pesos. Every ramp receipt itemizes the network, the exchange rate, the provider and our share.",
  },
};

export default async function PreciosPage() {
  const x = TEXTO[await idioma()];
  return (
    <PageShell>
      <PageHero eyebrow={x.eyebrow} title={x.title} lead={x.lead} />
      <Pricing />
      <Faq />
      <Cta mascota={false} />
    </PageShell>
  );
}
