"use client";

import Image from "next/image";
import { ButtonLink } from "@/components/ui/primitives";
import { useLang } from "@/components/i18n/Idioma";
import { ruta, type Lang } from "@/lib/i18n";

const T = {
  en: {
    alt: "Mongli asleep on a pile of bananas",
    h1: "This branch doesn't exist.",
    lead: "The link is broken or the page moved. Mongli fell asleep looking for it.",
    home: "Go to the home page",
    docs: "Read the docs",
  },
  es: {
    alt: "Mongli dormido sobre un montón de bananas",
    h1: "Esta rama no existe.",
    lead: "El enlace está roto o la página se movió. Mongli se quedó dormido buscándola.",
    home: "Ir al inicio",
    docs: "Ver la documentación",
  },
} satisfies Record<Lang, Record<string, string>>;

/* 404 del sitio. Lo usan app/[lang]/not-found.tsx y app/global-not-found.tsx. El idioma sale del layout [lang]
   (useLang); en global-not-found (/api/... y archivos) el proveedor no está y queda en inglés. */
export function Contenido404() {
  const lang = useLang();
  const x = T[lang];
  return (
    <section className="mx-auto grid max-w-3xl place-items-center px-5 py-20 text-center sm:px-6 md:py-28">
      <Image
        src="/brand/mono-dormido.webp"
        alt={x.alt}
        width={675}
        height={720}
        preload
        className="h-auto w-52"
      />
      <p className="text-eyebrow mt-8 text-subtle">Error 404</p>
      <h1 className="text-h2 mt-3 text-ink">{x.h1}</h1>
      <p className="text-lead mt-4 max-w-md">{x.lead}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href={ruta(lang, "/")}>{x.home}</ButtonLink>
        <ButtonLink href={ruta(lang, "/desarrolladores")} variant="secondary">
          {x.docs}
        </ButtonLink>
      </div>
    </section>
  );
}
