import { tarjetaOg } from "@/lib/og-imagen";

/* Tarjeta para redes de /en (página para revisores, solo en inglés). Antes era app/[lang]/en/opengraph-image.tsx,
   pero ese archivo genera la URL interna /en/en/opengraph-image, que con la reescritura de next.config.ts da 404. */
export function GET() {
  return tarjetaOg("revisores");
}
