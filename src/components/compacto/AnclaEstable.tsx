"use client";

import { useEffect } from "react";

/* Al abrir una página con #ancla (/estado#testnet), el contenido en vivo que está arriba (tablero de estado, evidencia)
   llega después y cambia el alto de la página: el ancla se movía y se aterrizaba en otra sección. Mientras la página
   cambie de alto, se vuelve a alinear el ancla, hasta 4 s o hasta que la persona haga scroll o use el teclado.
   Solo en la carga inicial: los clics a #ancla dentro de la página ya caen bien. */
export function AnclaEstable() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    let alto = document.documentElement.scrollHeight;
    const ro = new ResizeObserver(() => {
      const nuevo = document.documentElement.scrollHeight;
      if (nuevo !== alto) {
        alto = nuevo;
        el.scrollIntoView({ block: "start" });
      }
    });
    ro.observe(document.body);
    const soltar = () => ro.disconnect();
    const t = setTimeout(soltar, 4000);
    const opts = { once: true, passive: true } as const;
    window.addEventListener("wheel", soltar, opts);
    window.addEventListener("touchstart", soltar, opts);
    window.addEventListener("keydown", soltar, { once: true });
    window.addEventListener("hashchange", soltar, { once: true });
    return () => {
      clearTimeout(t);
      soltar();
      window.removeEventListener("wheel", soltar);
      window.removeEventListener("touchstart", soltar);
      window.removeEventListener("keydown", soltar);
      window.removeEventListener("hashchange", soltar);
    };
  }, []);
  return null;
}
