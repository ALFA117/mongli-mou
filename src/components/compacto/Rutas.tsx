"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

/* Ruta de navegación («Inicio › Desarrolladores › SDK») arriba del título de cada página interior.
   Se arma con la URL: cada tramo enlaza a su página, el último es la página actual. */
const NOMBRES: Record<string, string> = {
  desarrolladores: "Desarrolladores",
  sdk: "SDK",
  rampas: "Rampas",
  wallets: "Wallets",
  consola: "Consola",
  precios: "Precios",
  seguridad: "Seguridad",
  estado: "Estado",
  evidencia: "Evidencia",
  "hoja-de-ruta": "Hoja de ruta",
  comparativa: "Comparativa",
  marca: "Marca",
  recorrido: "Recorrido",
  reclamar: "Saldo reclamable",
  en: "For reviewers",
};
/* Tramos que no son página propia (no se enlazan). */
const SIN_PAGINA = new Set(["reclamar"]);

export function Rutas({ actual }: { actual?: string }) {
  const pathname = usePathname() ?? "/";
  const en = pathname === "/en";
  const partes = pathname.split("/").filter(Boolean);
  if (!partes.length) return null;
  const tramos = partes.map((p, i) => ({
    href: "/" + partes.slice(0, i + 1).join("/"),
    nombre: i === partes.length - 1 && actual ? actual : (NOMBRES[p] ?? decodeURIComponent(p)),
    enlace: i < partes.length - 1 && !SIN_PAGINA.has(p),
  }));
  return (
    <nav aria-label={en ? "Breadcrumb" : "Ruta"} className="mb-3">
      <ol className="flex flex-wrap items-center gap-1 font-mono text-xs text-subtle">
        <li className="flex items-center gap-1">
          <Link href="/" className="inline-flex min-h-10 items-center rounded-md px-1 transition-colors hover:text-ink" lang={en ? "es-MX" : undefined}>
            {en ? "Mongli.mou" : "Inicio"}
          </Link>
        </li>
        {tramos.map((t, i) => (
          <li key={t.href} className="flex min-w-0 items-center gap-1">
            <ChevronRight className="size-3 shrink-0" aria-hidden />
            {t.enlace ? (
              <Link href={t.href} className="inline-flex min-h-10 items-center rounded-md px-1 transition-colors hover:text-ink">
                {t.nombre}
              </Link>
            ) : (
              <span aria-current={i === tramos.length - 1 ? "page" : undefined} className="truncate px-1 text-muted">
                {t.nombre}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
