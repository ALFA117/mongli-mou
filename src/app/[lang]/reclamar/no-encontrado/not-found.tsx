import type { Metadata } from "next";
import { meta404 } from "@/lib/idioma-servidor";

/* Mismo aviso que un saldo reclamable que no existe (ver ../[id]/not-found.tsx). Los metadatos van también aquí:
   el HTML del 404 sale de este archivo y, sin ellos, traía los de la portada (robots index, canonical al inicio). */
export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await meta404({ en: "Test balance not found", es: "Saldo de prueba no encontrado" })),
    robots: { index: false, follow: false },
  };
}

export { default } from "../[id]/not-found";
