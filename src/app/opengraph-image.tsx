import { tarjetaOg } from "@/lib/og-imagen";
import { OG_TAMANO, OG_TEXTOS } from "@/lib/site";

/* Tarjeta para redes en inglés (páginas sin /es). La de español es /opengraph-image-es y la de /en,
   /opengraph-image-revisores. app/[lang] la declara a mano con ogImage() (src/lib/site.ts). */
export const alt = OG_TEXTOS.en.alt;
export const size = OG_TAMANO;
export const contentType = "image/png";

export default function Image() {
  return tarjetaOg("en");
}
