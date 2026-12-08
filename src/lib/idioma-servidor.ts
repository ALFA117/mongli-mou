import type { Metadata } from "next";
import { lang as langParam } from "next/root-params";
import { ogImage } from "@/lib/site";
import { OG_LOCALE, alternos, esLang, ruta, type Lang } from "@/lib/i18n";

/** Idioma de la página en un componente de SERVIDOR (no sirve en "use client": ahí va useLang()). */
export async function idioma(): Promise<Lang> {
  const l = await langParam();
  return esLang(l) ? l : "en";
}

/**
 * Metadatos de una página que existe en los dos idiomas: título, descripción, canonical, hreflang y Open
 * Graph/Twitter propios (para que al compartir no salga el título de la portada).
 *   export async function generateMetadata() {
 *     return metaPagina("/rampas", { en: { title, description }, es: { title, description } });
 *   }
 * path es la ruta pública en inglés (sin /es).
 */
export async function metaPagina(
  path: string,
  textos: Record<Lang, { title: string; description: string; ogTitle?: string }>,
  extra?: Partial<Metadata>,
): Promise<Metadata> {
  const l = await idioma();
  const x = textos[l];
  const og = x.ogTitle ?? `${x.title} · Mongli.mou`;
  return {
    title: x.title,
    description: x.description,
    alternates: alternos(l, path),
    openGraph: {
      type: "website",
      siteName: "Mongli.mou",
      locale: OG_LOCALE[l],
      url: ruta(l, path),
      title: og,
      description: x.description,
      images: [ogImage(l)],
    },
    twitter: { card: "summary_large_image", title: og, description: x.description, images: [ogImage(l)] },
    ...extra,
  };
}

/** Metadatos de una página 404 en su idioma: sin índice y sin canonical ni hreflang (no los hereda de la portada). */
export async function meta404(title?: Record<Lang, string>): Promise<Metadata> {
  const l = await idioma();
  return {
    title: (title ?? { en: "Page not found", es: "Página no encontrada" })[l],
    robots: { index: false, follow: true },
    alternates: { canonical: null },
  };
}
