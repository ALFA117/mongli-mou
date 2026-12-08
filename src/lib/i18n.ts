/* Idiomas del sitio. Inglés es el idioma por omisión y va SIN prefijo (/rampas); español va bajo /es
   (/es/rampas). Por dentro las dos viven en app/[lang]: next.config.ts reescribe /x → /en/x, así que /en
   (la página para revisores) es por dentro /en/en. Las URL públicas en inglés nunca llevan /en delante. */
export const LANGS = ["en", "es"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "en";

export const esLang = (v: string | undefined | null): v is Lang => v === "en" || v === "es";

/** Atributo lang del <html> y locale de Open Graph. */
export const HTML_LANG: Record<Lang, string> = { en: "en", es: "es-MX" };
export const OG_LOCALE: Record<Lang, string> = { en: "en_US", es: "es_MX" };

/** Ruta pública de una página en un idioma: ruta("es", "/rampas#x") → "/es/rampas#x"; ruta("en", "/") → "/". */
export function ruta(lang: Lang, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/api/") || path.startsWith("/.well-known/")) return path;
  if (/^\/[^#?]*\.[a-z0-9]+([?#].*)?$/i.test(path)) return path; // archivos (/openapi.json, /brand/x.png)
  if (lang === "en") return path;
  // /en (página para revisores) solo existe en inglés: desde español se enlaza tal cual.
  if (path === "/en" || /^\/en[/#?]/.test(path)) return path;
  if (path === "/") return "/es";
  if (path.startsWith("/#") || path.startsWith("/?")) return "/es" + path.slice(1);
  return "/es" + path;
}

/** Separa el idioma de una ruta pública: "/es/rampas" → { lang: "es", path: "/rampas" }; "/rampas" → { lang: "en", … }. */
export function partirRuta(pathname: string): { lang: Lang; path: string } {
  if (pathname === "/es" || pathname.startsWith("/es/")) return { lang: "es", path: pathname.slice(3) || "/" };
  return { lang: "en", path: pathname || "/" };
}

/** La misma página en el otro idioma. /en (revisores, solo en inglés) ↔ /es (inicio en español). */
export function otroIdioma(pathname: string): { lang: Lang; href: string } {
  const { lang, path } = partirRuta(pathname);
  const destino: Lang = lang === "en" ? "es" : "en";
  if (lang === "en" && (path === "/en" || path.startsWith("/en/"))) return { lang: destino, href: "/es" };
  return { lang: destino, href: ruta(destino, path) };
}

/** Canonical y hreflang de una página que existe en los dos idiomas. */
export function alternos(lang: Lang, path: string) {
  return {
    canonical: ruta(lang, path),
    languages: { en: ruta("en", path), "es-MX": ruta("es", path), "x-default": ruta("en", path) },
  };
}

/** Elige el texto del idioma: t(lang, { en: "Hello", es: "Hola" }). */
export function t<T>(lang: Lang, textos: Record<Lang, T>): T {
  return textos[lang];
}

/* Marca de agua / contacto del equipo. */
export const SITIO_CORTO = "mongli-mou.vercel.app";
export const CONTACTO = {
  telegrams: ["alfa_edg", "Onii_Diego"] as const,
  linea: {
    en: "Hi, we're Mongli.mou. Message us on Telegram: @alfa_edg and @Onii_Diego",
    es: "Hola, somos Mongli.mou. Escríbenos por Telegram: @alfa_edg y @Onii_Diego",
  } satisfies Record<Lang, string>,
};
