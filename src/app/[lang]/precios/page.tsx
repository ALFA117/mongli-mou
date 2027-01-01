import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Pricing } from "@/components/sections/Pricing";
import { Faq } from "@/components/sections/Faq";
import { Cta } from "@/components/sections/Closing";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/precios", {
    es: {
      title: "Precios",
      description: "Propuesta de precios públicos en pesos para la API de Mongli.mou: sandbox gratis y, al salir de la beta, rampas al 0.50 % más el costo del proveedor. Nada se cobra en la beta en testnet.",
    },
    en: {
      title: "Pricing",
      description: "Proposed public pricing in Mexican pesos for the Mongli.mou API: free sandbox and, after the beta, ramps at 0.50 % plus the provider's cost. Nothing is charged during the testnet beta.",
    },
  });
}

const TEXTO = {
  es: {
    eyebrow: "Precios",
    title: "Sabes cuánto cuesta antes de escribir una línea.",
    lead: "Propuesta de precios públicos en pesos; nada se cobra en la beta. Hoy la cotización desglosa nuestra comisión y una comisión de cambio estimada; un depósito a USDC que procesa el sandbox de Etherfuse solo paga la comisión de Etherfuse.",
  },
  en: {
    eyebrow: "Pricing",
    title: "Know what it costs before you write a line of code.",
    lead: "Proposed public pricing in Mexican pesos; nothing is charged during the beta. Today the quote itemizes our fee and an estimated exchange fee; a USDC deposit processed by the Etherfuse sandbox only pays Etherfuse's fee.",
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
