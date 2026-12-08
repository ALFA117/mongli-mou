import { PageShell } from "@/components/layout/PageShell";
import { Contenido404 } from "./Contenido404";

/* 404 del sitio. Lo usan app/[lang]/not-found.tsx y app/global-not-found.tsx. El texto va en el idioma de la URL
   (ver Contenido404). */
export function NoEncontrada() {
  return (
    <PageShell>
      <Contenido404 />
    </PageShell>
  );
}
