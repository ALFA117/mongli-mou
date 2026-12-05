import type { Metadata } from "next";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Comparison } from "@/components/sections/Comparison";
import { Cta } from "@/components/sections/Closing";

export const metadata: Metadata = {
  title: "Comparativa",
  description: "Qué cubren hoy otras herramientas de infraestructura en Stellar, qué ya funciona en la beta de Mongli.mou y qué está planeado, con fuentes públicas.",
  alternates: { canonical: "/comparativa" },
};

export default function ComparativaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Comparativa"
        title="Lo que ya existe en Stellar y lo que falta."
        lead="Revisamos código, documentación y rondas del Stellar Community Fund. Es una foto de diciembre de 2026: si algo cambió, avísanos y lo corregimos. En la columna de Mongli.mou, «sí» es lo que ya puedes probar hoy en la beta (testnet), «parcial» es lo que funciona a medias o con partes simuladas, y «no» es lo planeado que todavía no existe."
      />
      <Comparison />
      <Cta />
    </PageShell>
  );
}
