import type { Metadata } from "next";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Roadmap } from "@/components/sections/Roadmap";
import { Latest } from "@/components/sections/Latest";
import { Cta } from "@/components/sections/Closing";

export const metadata: Metadata = {
  title: "Hoja de ruta",
  description: "De la beta en testnet a mainnet: fases, entregables verificables y el camino por el Stellar Community Fund.",
  alternates: { canonical: "/hoja-de-ruta" },
};

export default function RutaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Hoja de ruta"
        title="De testnet a mainnet, con entregables que se pueden verificar."
        lead="Primero beta en testnet, luego Instawards del Stellar Community Fund y, con el award, producción con límites bajos al inicio."
        image={{ src: "/brand/mono-cohete.webp", alt: "Mongli montado en un cohete con forma de banana", w: 566, h: 720 }}
      />
      <Roadmap />
      <Latest />
      <Cta />
    </PageShell>
  );
}
