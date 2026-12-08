import { ChevronDown } from "lucide-react";

/* Texto largo plegado: se ve una línea («Ver detalles») y el resto se abre al tocar. El contenido sigue en
   el HTML (buscadores, lectores de pantalla y Ctrl+F lo encuentran). No esconder aquí avisos de «simulado»,
   «testnet» ni límites de dinero: esos van siempre a la vista. */
export function Detalle({
  resumen = "Ver detalles",
  children,
  className = "",
  abierto,
}: {
  resumen?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  abierto?: boolean;
}) {
  return (
    <details className={`group ${className}`} open={abierto}>
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-banana-fg [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        {resumen}
      </summary>
      <div className="mt-2 text-sm text-muted">{children}</div>
    </details>
  );
}
