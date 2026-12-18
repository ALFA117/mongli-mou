import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { ruta } from "@/lib/i18n";

const PAGES: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
  ["", 1, "weekly"],
  ["/rampas", 0.9, "weekly"],
  ["/wallets", 0.8, "weekly"],
  ["/desarrolladores", 0.9, "weekly"],
  ["/desarrolladores/sdk", 0.7, "monthly"],
  ["/desarrolladores/inicio-rapido", 0.7, "monthly"],
  ["/precios", 0.7, "monthly"],
  ["/seguridad", 0.7, "monthly"],
  ["/estado", 0.6, "daily"],
  ["/hoja-de-ruta", 0.6, "monthly"],
  ["/comparativa", 0.5, "monthly"],
  ["/marca", 0.4, "monthly"],
  ["/recorrido", 0.6, "monthly"],
  ["/en", 0.6, "monthly"],
  ["/evidencia", 0.7, "daily"],
  // /consola no va aquí: es noindex. /demo redirige a /consola.
];

/* Cada página va en inglés (sin prefijo, el idioma por omisión) y en español (/es/…), con hreflang.
   /en (para revisores) solo existe en inglés. */
export default function sitemap(): MetadataRoute.Sitemap {
  const abs = (p: string) => `${SITE.url}${p === "/" ? "" : p}`;
  return PAGES.flatMap(([p, priority, changeFrequency]) => {
    const path = p || "/";
    if (path === "/en") return [{ url: abs("/en"), priority, changeFrequency }];
    const languages = { en: abs(ruta("en", path)), "es-MX": abs(ruta("es", path)), "x-default": abs(ruta("en", path)) };
    return (["en", "es"] as const).map((l) => ({ url: abs(ruta(l, path)), priority, changeFrequency, alternates: { languages } }));
  });
}
