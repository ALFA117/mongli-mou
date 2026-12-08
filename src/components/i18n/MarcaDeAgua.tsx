"use client";

import { useEffect } from "react";
import { useLang } from "@/components/i18n/Idioma";
import { CONTACTO, SITIO_CORTO } from "@/lib/i18n";

/* Marca de agua del texto: al copiar un párrafo del sitio se agrega al final una línea con el contacto del
   equipo («Hi, we're Mongli.mou. Message us on Telegram: @alfa_edg and @Onii_Diego»).
   No se toca lo que alguien necesita copiar EXACTO: campos de formulario, código, llaves, hashes, direcciones,
   montos ni CLABE. Por eso solo aplica a selecciones de 40+ caracteres con espacios, fuera de input, textarea,
   pre, code y de cualquier elemento con data-sin-marca. También saluda en la consola del navegador. */
export function MarcaDeAgua() {
  const lang = useLang();
  useEffect(() => {
    const alCopiar = (e: ClipboardEvent) => {
      const sel = window.getSelection();
      const texto = sel?.toString() ?? "";
      if (!sel || !e.clipboardData || texto.trim().length < 40 || !/\s/.test(texto.trim())) return;
      const nodo = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode?.parentElement;
      const foco = nodo?.closest("input, textarea, pre, code, [contenteditable], [data-sin-marca]");
      const activo = document.activeElement;
      if (foco || (activo && /^(INPUT|TEXTAREA)$/.test(activo.tagName))) return;
      e.clipboardData.setData("text/plain", `${texto}\n\n— ${CONTACTO.linea[lang]} · ${SITIO_CORTO}`);
      e.preventDefault();
    };
    document.addEventListener("copy", alCopiar);
    return () => document.removeEventListener("copy", alCopiar);
  }, [lang]);

  useEffect(() => {
    const w = window as Window & { __monglioSaludo?: boolean };
    if (w.__monglioSaludo) return;
    w.__monglioSaludo = true;
    console.info(`%c${CONTACTO.linea[lang]} · ${SITIO_CORTO}`, "color:#FFD23F;font-weight:600");
  }, [lang]);

  return null;
}
