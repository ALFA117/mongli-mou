"use client";

import { useRutaActual } from "@/components/i18n/Idioma";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ruta, type Lang } from "@/lib/i18n";

/* Ruta de navegación («Home › Developers › SDK» / «Inicio › Desarrolladores › SDK») arriba del título de cada
   página interior. Se arma con la URL (sin el /es): cada tramo enlaza a su página, el último es la actual. */
const NOMBRES: Record<string, Record<Lang, string>> = {
  desarrolladores: { en: "Developers", es: "Desarrolladores" },
  sdk: { en: "SDK", es: "SDK" },
  "inicio-rapido": { en: "Quickstart", es: "Inicio rápido" },
  rampas: { en: "Ramps", es: "Rampas" },
  wallets: { en: "Wallets", es: "Wallets" },
  consola: { en: "Console", es: "Consola" },
  precios: { en: "Pricing", es: "Precios" },
  seguridad: { en: "Security", es: "Seguridad" },
  estado: { en: "Status", es: "Estado" },
  evidencia: { en: "Evidence", es: "Evidencia" },
  "hoja-de-ruta": { en: "Roadmap", es: "Hoja de ruta" },
  comparativa: { en: "Comparison", es: "Comparativa" },
  marca: { en: "Brand", es: "Marca" },
  recorrido: { en: "Jungle tour", es: "Recorrido" },
  reclamar: { en: "Claimable balance", es: "Saldo reclamable" },
  en: { en: "For reviewers", es: "For reviewers" },
};
/* Tramos que no son página propia (no se enlazan). */
const SIN_PAGINA = new Set(["reclamar"]);

export function Rutas({ actual }: { actual?: string }) {
  const { lang, path } = useRutaActual();
  const partes = path.split("/").filter(Boolean);
  if (!partes.length) return null;
  const tramos = partes.map((p, i) => ({
    href: ruta(lang, "/" + partes.slice(0, i + 1).join("/")),
    nombre: i === partes.length - 1 && actual ? actual : (NOMBRES[p]?.[lang] ?? decodeURIComponent(p)),
    enlace: i < partes.length - 1 && !SIN_PAGINA.has(p),
  }));
  return (
    <nav aria-label={lang === "en" ? "Breadcrumb" : "Ruta"} className="mb-3">
      <ol className="flex flex-wrap items-center gap-1 font-mono text-xs text-subtle">
        <li className="flex items-center gap-1">
          <Link href={ruta(lang, "/")} className="inline-flex min-h-10 items-center rounded-md px-1 transition-colors hover:text-ink">
            {lang === "en" ? "Home" : "Inicio"}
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
