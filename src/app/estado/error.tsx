"use client";

/* Si algo truena al pintar /estado, mostramos una salida digna con Reintentar
   en lugar de la pantalla en blanco. Next 16: la prop es `retry` (estable desde 16.3). */

import { useEffect } from "react";
import Link from "next/link";
import { ErrorState } from "@/components/ui/primitives";

export default function EstadoError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="contenido" className="mx-auto max-w-2xl px-5 py-24 sm:px-6">
      <h1 className="sr-only">Estado de la infraestructura</h1>
      <ErrorState
        cause="No pudimos mostrar la página de estado."
        fix="Fue un error de nuestro lado al pintar la página. Reintenta; si sigue, vuelve en un momento."
        onRetry={retry}
      />
      <p className="text-center text-sm text-muted">
        <Link href="/" className="font-semibold text-ink underline underline-offset-4">
          Volver al inicio
        </Link>
      </p>
    </main>
  );
}
