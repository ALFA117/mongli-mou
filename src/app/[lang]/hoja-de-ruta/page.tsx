import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Roadmap } from "@/components/sections/Roadmap";
import { Latest } from "@/components/sections/Latest";
import { Cta } from "@/components/sections/Closing";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { ROADMAP } from "@/lib/content";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/hoja-de-ruta", {
    es: {
      title: "Hoja de ruta",
      description: "De la beta en testnet a mainnet: fases, entregables verificables y el camino por el Stellar Community Fund.",
    },
    en: {
      title: "Roadmap",
      description: "From the testnet beta to mainnet: phases, verifiable deliverables and the path through the Stellar Community Fund.",
    },
  });
}

const TEXTO = {
  es: {
    eyebrow: "Hoja de ruta",
    title: "De testnet a mainnet, con entregables que se pueden verificar.",
    lead: "Primero beta en testnet; luego el Instaward aprobado, un sprint de 30 días también en testnet; después el Build Award del SCF. Mainnet llega al final, con límites bajos al inicio.",
    alt: "Mongli montado en un cohete con forma de banana",
    novedades: "Novedades",
  },
  en: {
    eyebrow: "Roadmap",
    title: "From testnet to mainnet, with deliverables you can verify.",
    lead: "First a testnet beta; then the approved Instaward, a 30-day sprint also on testnet; then the SCF Build Award. Mainnet comes last, with low limits at launch.",
    alt: "Mongli riding a banana-shaped rocket",
    novedades: "Updates",
  },
};

/* Una pastilla por fase (mismos ids que arma Roadmap: #fase-0 … #fase-5) y otra para las novedades. */
const CORTO: Record<string, { es: string; en: string }> = {
  "fase-0": { es: "Demo", en: "Demo" },
  "fase-1": { es: "Beta testnet", en: "Testnet beta" },
};

export default async function RutaPage() {
  const lang = await idioma();
  const x = TEXTO[lang];
  const apartados = [
    ...ROADMAP.map((r) => ({ id: r.id, label: CORTO[r.id]?.[lang] ?? r[lang].title })),
    { id: "novedades", label: x.novedades },
  ];
  return (
    <PageShell>
      <PageHero
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
        image={{ src: "/brand/mono-cohete.webp", alt: x.alt, w: 566, h: 720 }}
      />
      <EnEstaPagina items={apartados} />
      <Roadmap />
      <Latest enHojaDeRuta />
      <Cta mascota={false} />
    </PageShell>
  );
}
