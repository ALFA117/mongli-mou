import type { Metadata } from "next";
import { notFound } from "next/navigation";

/* Destino de la reescritura de next.config.ts para /reclamar/{id} con un id mal formado: llama a notFound() sin
   leer nada de la petición, así que la respuesta sale con HTTP 404 (no hay streaming previo). La UI es la de
   ./not-found.tsx: el mismo aviso de /reclamar/[id], sin mascota. */

export const metadata: Metadata = { title: "Saldo de prueba no encontrado", robots: { index: false, follow: false } };

export default function SaldoMalFormado(): never {
  notFound();
}
