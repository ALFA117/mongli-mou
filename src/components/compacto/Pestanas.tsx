"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Pildora } from "@/components/micro/Pildora";

export type Pestana = { id: string; label: React.ReactNode; contenido: React.ReactNode };

/* Pestañas accesibles (flechas, Inicio/Fin). Todos los paneles van en el HTML y los inactivos llevan
   `hidden`: el texto sigue indexable y un enlace con #ancla abre la pestaña que lo contiene. */
export function Pestanas({ tabs, etiqueta, className = "" }: { tabs: Pestana[]; etiqueta: string; className?: string }) {
  const [activa, setActiva] = useState(tabs[0]?.id ?? "");
  const base = useId();
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const clave = tabs.map((t) => t.id).join("|");

  const [bajar, setBajar] = useState(0);
  const lista = useRef<HTMLDivElement>(null);
  /* A dónde bajar cuando la pestaña ya se pintó (antes de eso el destino está oculto y no se puede). */
  const destino = useRef<string | null>(null);

  useEffect(() => {
    const abrir = (h: string) => {
      if (!h) return;
      const ids = clave.split("|");
      const dueña =
        ids.find((id) => id === h) ??
        ids.find((id) => document.getElementById(`${base}-panel-${id}`)?.querySelector(`#${CSS.escape(h)}`));
      if (!dueña) return;
      destino.current = h;
      setActiva(dueña);
      setBajar((n) => n + 1);
    };
    const desdeHash = () => abrir(decodeURIComponent(window.location.hash.slice(1)));
    // Un enlace al mismo #ancla que ya está en la URL no dispara hashchange: se atiende aquí.
    const alClic = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='#']");
      const h = a ? decodeURIComponent(a.getAttribute("href")!.slice(1)) : "";
      if (h && h === decodeURIComponent(window.location.hash.slice(1))) abrir(h);
    };
    desdeHash();
    window.addEventListener("hashchange", desdeHash);
    document.addEventListener("click", alClic);
    return () => {
      window.removeEventListener("hashchange", desdeHash);
      document.removeEventListener("click", alClic);
    };
  }, [clave, base]);

  useEffect(() => {
    const h = destino.current;
    if (!bajar || !h) return;
    destino.current = null;
    // Si el ancla es la pestaña misma (sin elemento con ese id), se baja a la fila de pestañas.
    const el = document.getElementById(h) ?? lista.current;
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    // Si arriba se carga contenido en vivo (streaming), la página crece y el destino se mueve: se vuelve a
    // alinear mientras la página cambie de alto, hasta 2 s o hasta que la persona haga scroll.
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
    const t = setTimeout(soltar, 2000);
    window.addEventListener("wheel", soltar, { once: true, passive: true });
    window.addEventListener("touchstart", soltar, { once: true, passive: true });
    return () => {
      clearTimeout(t);
      soltar();
      window.removeEventListener("wheel", soltar);
      window.removeEventListener("touchstart", soltar);
    };
  }, [bajar]);

  const mover = (i: number) => {
    const n = (i + tabs.length) % tabs.length;
    setActiva(tabs[n].id);
    const b = botones.current[n];
    b?.focus();
    // Que la pestaña elegida no quede cortada en una fila que se desliza de lado.
    const fila = lista.current;
    if (b && fila) {
      const izq = b.getBoundingClientRect().left - fila.getBoundingClientRect().left + fila.scrollLeft;
      if (izq < fila.scrollLeft || izq + b.offsetWidth > fila.scrollLeft + fila.clientWidth)
        fila.scrollTo({ left: Math.max(0, izq - 8) });
    }
  };

  return (
    <div className={className}>
      <div
        ref={lista}
        role="tablist"
        aria-label={etiqueta}
        className="scroll-mt-36 overflow-x-auto rounded-full border border-line bg-surface/70 p-1 [scrollbar-width:none]"
      >
        <div className="relative flex w-max gap-1">
        {tabs.map((t, i) => {
          const sel = t.id === activa;
          return (
            <button
              key={t.id}
              ref={(el) => {
                botones.current[i] = el;
              }}
              id={`${base}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={sel}
              aria-controls={`${base}-panel-${t.id}`}
              tabIndex={sel ? 0 : -1}
              onClick={() => setActiva(t.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") mover(i + 1);
                else if (e.key === "ArrowLeft") mover(i - 1);
                else if (e.key === "Home") mover(0);
                else if (e.key === "End") mover(tabs.length - 1);
                else return;
                e.preventDefault();
              }}
              className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
                sel ? "bg-banana text-banana-ink in-data-pildora:bg-transparent in-data-pildora:text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          );
        })}
        <Pildora indice={tabs.findIndex((t) => t.id === activa)} className="flex gap-1 bg-banana text-banana-ink">
          {tabs.map((t) => (
            <span key={t.id} className="inline-flex min-h-10 shrink-0 items-center whitespace-nowrap px-4 text-sm font-medium">
              {t.label}
            </span>
          ))}
        </Pildora>
        </div>
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          id={`${base}-panel-${t.id}`}
          role="tabpanel"
          aria-labelledby={`${base}-tab-${t.id}`}
          hidden={t.id !== activa}
          tabIndex={0}
          className="mt-5 focus-visible:outline-none"
        >
          {t.contenido}
        </div>
      ))}
    </div>
  );
}
