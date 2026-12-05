import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

const PAGES: [string, number, MetadataRoute.Sitemap[number]["changeFrequency"]][] = [
  ["", 1, "weekly"],
  ["/rampas", 0.9, "weekly"],
  ["/desarrolladores", 0.9, "weekly"],
  ["/precios", 0.7, "monthly"],
  ["/seguridad", 0.7, "monthly"],
  ["/estado", 0.6, "daily"],
  ["/hoja-de-ruta", 0.6, "monthly"],
  ["/comparativa", 0.5, "monthly"],
  ["/marca", 0.4, "monthly"],
  ["/demo", 0.4, "monthly"],
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map(([p, priority, changeFrequency]) => ({ url: `${SITE.url}${p}`, priority, changeFrequency }));
}
