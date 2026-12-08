import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { meta404 } from "@/lib/idioma-servidor";

/* Destino de la reescritura «fallback» de next.config.ts para cualquier URL que no es una página (/es/lo-que-sea y
   /lo-que-sea → /en/lo-que-sea). Es estática y llama a notFound() sin leer nada de la petición, así que la respuesta
   sale con HTTP 404 y el 404 se pinta dentro del layout del idioma correcto (<html lang>, menú y pie).
   No se usa una ruta comodín [...resto]: con parámetros desconocidos el layout empieza a mandar la página (HTTP 200)
   antes de llegar a notFound(). */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return meta404();
}

export default function PaginaInexistente(): never {
  notFound();
}
