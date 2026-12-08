import { permanentRedirect } from "next/navigation";
import { ruta } from "@/lib/i18n";
import { idioma } from "@/lib/idioma-servidor";

/* La consola simulada vieja (datos de ejemplo) se reemplazó por /consola, que crea llaves de prueba
   reales y manda webhooks firmados. Los enlaces viejos a /demo llegan ahí con un 308, en su idioma
   (/demo → /consola, /es/demo → /es/consola). */
export default async function DemoPage() {
  permanentRedirect(ruta(await idioma(), "/consola"));
}
