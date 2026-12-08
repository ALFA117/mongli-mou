"use client";

/* Si algo truena al pintar /estado, mostramos una salida digna con Reintentar
   en lugar de la pantalla en blanco. Next 16: la prop es `retry` (estable desde 16.3). */

import { useEffect } from "react";
import Link from "next/link";
import { ErrorState } from "@/components/ui/primitives";
import { useLang, useRuta } from "@/components/i18n/Idioma";

const TX = {
  es: {
    h1: "Estado de la infraestructura",
    cause: "No pudimos mostrar la página de estado.",
    fix: "Fue un error de nuestro lado al pintar la página. Reintenta; si sigue, vuelve en un momento.",
    inicio: "Volver al inicio",
  },
  en: {
    h1: "Infrastructure status",
    cause: "We couldn't show the status page.",
    fix: "It was an error on our side while rendering the page. Retry; if it continues, come back in a moment.",
    inicio: "Back to home",
  },
} as const;

export default function EstadoError({ error, retry }: { error: unknown; retry: () => void }) {
  const x = TX[useLang()];
  const r = useRuta();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="contenido" className="mx-auto max-w-2xl px-5 py-24 sm:px-6">
      <h1 className="sr-only">{x.h1}</h1>
      <ErrorState cause={x.cause} fix={x.fix} onRetry={retry} />
      <p className="text-center text-sm text-muted">
        <Link href={r("/")} className="font-semibold text-ink underline underline-offset-4">
          {x.inicio}
        </Link>
      </p>
    </main>
  );
}
