import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { meta404 } from "@/lib/idioma-servidor";

/* Destino del Proxy (src/proxy.ts) para /reclamar/{id} con un id mal formado, o con forma válida pero sin saldo en
   testnet (lo confirma Horizon): llama a notFound() sin leer nada de la petición, así que la respuesta sale con HTTP 404 (no hay streaming previo). La UI es la de
   ./not-found.tsx: el mismo aviso de /reclamar/[id], sin mascota. */

/* Siempre termina en notFound(): la validación de navegación instantánea (solo en desarrollo) no puede renderizar el
   segmento y lo reportaba como error en consola. */
export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await meta404({ en: "Test balance not found", es: "Saldo de prueba no encontrado" })),
    robots: { index: false, follow: false },
  };
}

export default function SaldoMalFormado(): never {
  notFound();
}
