import { tarjetaOg } from "@/lib/og-imagen";

/* Tarjeta para redes en español (páginas bajo /es). Ruta fuera de app/[lang]: next.config.ts no reescribe
   las rutas que empiezan con «opengraph-image». */
export function GET() {
  return tarjetaOg("es");
}
