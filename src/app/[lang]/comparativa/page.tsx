import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Comparison } from "@/components/sections/Comparison";
import { Cta } from "@/components/sections/Closing";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/comparativa", {
    es: {
      title: "Comparativa",
      description:
        "Qué cubren hoy otras herramientas de infraestructura en Stellar, qué ya funciona en la beta de Mongli.mou y qué está planeado, con fuentes públicas.",
    },
    en: {
      title: "Comparison",
      description:
        "What other Stellar infrastructure tools cover today, what already works in the Mongli.mou beta and what is planned, with public sources.",
    },
  });
}

const TEXTO = {
  es: {
    eyebrow: "Comparativa",
    title: "Lo que ya existe en Stellar y lo que falta.",
    lead: "Revisamos código, documentación y rondas del Stellar Community Fund. Es una foto de diciembre de 2026: si algo cambió, avísanos y lo corregimos.",
  },
  en: {
    eyebrow: "Comparison",
    title: "What already exists on Stellar, and what's missing.",
    lead: "We reviewed code, documentation and Stellar Community Fund rounds. It's a snapshot from December 2026: if something changed, let us know and we'll fix it.",
  },
};

export default async function ComparativaPage() {
  const x = TEXTO[await idioma()];
  return (
    <PageShell>
      <PageHero eyebrow={x.eyebrow} title={x.title} lead={x.lead} />
      <Comparison />
      <Cta />
    </PageShell>
  );
}
