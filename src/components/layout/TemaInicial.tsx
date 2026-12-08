"use client";

import { useLayoutEffect } from "react";
import type { Lang } from "@/lib/i18n";

/* Tema guardado (claro u oscuro) en <html data-theme>, antes de pintar.
   - Carga completa: el <script> corre mientras el navegador lee el HTML (sin parpadeo).
   - Navegación del lado del cliente que vuelve a montar el layout raíz (cambiar de idioma con el selector
     EN/ES cambia el parámetro [lang]) y el 404 en desarrollo (se pinta en el cliente): React no ejecuta un
     <script> que él mismo pinta, y además vuelve a poner data-theme="dark" en <html>. El useLayoutEffect
     aplica el tema guardado antes de que se vea la página.
   En el cliente el <script> sale como text/plain: React no avisa («Encountered a script tag…») y el navegador
   no lo ejecuta. suppressHydrationWarning cubre la diferencia del atributo type
   (node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md). */

const CLAVE = "mongli-theme";

export const TEMA_SCRIPT = `(function(){document.documentElement.setAttribute('data-js','');try{var t=localStorage.getItem('${CLAVE}');if(t!=='light'&&t!=='dark'){t='dark'}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='dark'}})()`;

function aplicarTema() {
  const html = document.documentElement;
  html.setAttribute("data-js", "");
  let tema = "dark";
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado === "light" || guardado === "dark") tema = guardado;
  } catch {}
  if (html.dataset.theme !== tema) html.dataset.theme = tema;
}

export function TemaInicial({ lang }: { lang: Lang }) {
  useLayoutEffect(() => {
    aplicarTema();
  }, [lang]);
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: TEMA_SCRIPT }}
    />
  );
}
