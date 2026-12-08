"use client";

import { createContext, useContext } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { ruta, type Lang } from "@/lib/i18n";

/* Idioma de la página para los componentes de cliente. Lo pone el layout raíz ([lang]). En componentes de
   servidor se usa `lang()` de next/root-params (o el prop que pasa la página). */
const Ctx = createContext<Lang>("en");
const RutaCtx = createContext<string>("/");

/* Ruta pública de la página SIN el prefijo de idioma ("/", "/rampas", "/en"...). No se usa usePathname(): al
   prerenderizar una página en inglés el servidor ve la ruta interna reescrita (/en/rampas) y el navegador la pública
   (/rampas), y esa diferencia rompía la hidratación (React #418) en todas las páginas interiores en inglés. Los
   segmentos debajo del layout [lang] son los mismos en el servidor y en el navegador. */
function rutaDeSegmentos(segs: string[] | null): string {
  const limpios = (segs ?? []).filter((s) => s && !s.startsWith("__") && !s.startsWith("(") && !s.startsWith("/"));
  return "/" + limpios.join("/");
}

export function IdiomaProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const path = rutaDeSegmentos(useSelectedLayoutSegments());
  return (
    <Ctx.Provider value={lang}>
      <RutaCtx.Provider value={path}>{children}</RutaCtx.Provider>
    </Ctx.Provider>
  );
}

/** Idioma y ruta pública (sin /es) de la página actual, iguales en el servidor y en el navegador. */
export function useRutaActual(): { lang: Lang; path: string } {
  return { lang: useContext(Ctx), path: useContext(RutaCtx) };
}

/** URL pública de la página actual: "/rampas" en inglés, "/es/rampas" en español. */
export function usePathnamePublico(): string {
  const { lang, path } = useRutaActual();
  return ruta(lang, path);
}

export const useLang = () => useContext(Ctx);

/** ruta() con el idioma actual: const r = useRuta(); <Link href={r("/rampas")}>. */
export function useRuta() {
  const lang = useContext(Ctx);
  return (path: string) => ruta(lang, path);
}
