import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

const PAGES: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
  ["", 1, "weekly"],
  ["/rampas", 0.9, "weekly"],
  ["/wallets", 0.8, "weekly"],
  ["/desarrolladores", 0.9, "weekly"],
  ["/desarrolladores/sdk", 0.7, "monthly"],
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

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map(([p, priority, changeFrequency]) => ({ url: `${SITE.url}${p}`, priority, changeFrequency }));
}
