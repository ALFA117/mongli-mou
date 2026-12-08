"use client";

import { ChevronDown } from "lucide-react";
import { useLang } from "@/components/i18n/Idioma";

/* Texto largo plegado: se ve una línea («Ver detalles») y el resto se abre al tocar. El contenido sigue en
   el HTML (buscadores, lectores de pantalla y Ctrl+F lo encuentran). No esconder aquí avisos de «simulado»,
   «testnet» ni límites de dinero: esos van siempre a la vista. */
export function Detalle({
  resumen,
  children,
  className = "",
  abierto,
}: {
  resumen?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  abierto?: boolean;
}) {
  const lang = useLang();
  return (
    <details className={`group ${className}`} open={abierto}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-banana-fg [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        {resumen ?? (lang === "en" ? "Show details" : "Ver detalles")}
      </summary>
      <div className="mt-2 text-sm text-muted">{children}</div>
    </details>
  );
}
