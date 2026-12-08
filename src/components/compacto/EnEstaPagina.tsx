"use client";

import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/i18n/Idioma";

export type Apartado = { id: string; label: string };

/* Índice fijo «En esta página»: una fila de pastillas bajo la barra principal que lleva a cada sección y
   marca en la que vas. En celular se desliza de lado. Las secciones deben tener id (y scroll-mt para que
   el título no quede tapado: Section ya trae scroll-mt-36). */
export function EnEstaPagina({ items }: { items: Apartado[]; /** @deprecated el idioma sale de la página */ en?: boolean }) {
  const en = useLang() === "en";
  const [activo, setActivo] = useState(items[0]?.id ?? "");
  const fila = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const clave = items.map((i) => i.id).join("|");

  /* Marca la sección cuyo inicio ya pasó la línea de lectura (justo bajo la barra y este índice). Gana la
     que está más abajo de las que ya pasaron, así una sección anidada (#codigo dentro de #como-funciona)
     también se marca. Al llegar al final de la página se marca la última. Las que están en una pestaña
     oculta (alto 0) no cuentan. */
  useEffect(() => {
    const ids = clave.split("|");
    let cuadro = 0;
    const calcular = () => {
      cuadro = 0;
      // Donde termina el índice ya pegado (aunque todavía no se pegue), o un 30 % de la pantalla: así
      // también cuentan los bloques con scroll-mt grande (pestañas).
      const barra = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--alto-barra")) || 74;
      const linea = Math.max(barra + (nav.current?.offsetHeight ?? 58) + 24, window.innerHeight * 0.3);
      let mejor: { id: string; top: number } | null = null;
      for (const id of ids) {
        const r = document.getElementById(id)?.getBoundingClientRect();
        if (!r || r.height === 0) continue;
        if (r.top <= linea && (!mejor || r.top >= mejor.top)) mejor = { id, top: r.top };
      }
      const alFinal = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const ultimo = [...ids].reverse().find((id) => (document.getElementById(id)?.getBoundingClientRect().height ?? 0) > 0);
      setActivo(alFinal && ultimo && window.scrollY > 0 ? ultimo : (mejor?.id ?? ids[0]));
    };
    const pedir = () => {
      if (!cuadro) cuadro = requestAnimationFrame(calcular);
    };
    calcular();
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    window.addEventListener("hashchange", pedir);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      window.removeEventListener("hashchange", pedir);
    };
  }, [clave]);

  // Se pega justo debajo de la barra principal, mida lo que mida (notch, tamaño de letra).
  useEffect(() => {
    const barra = document.querySelector<HTMLElement>("[data-barra-principal]");
    if (!barra) return;
    const medir = () =>
      document.documentElement.style.setProperty("--alto-barra", `${Math.round(barra.getBoundingClientRect().height)}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(barra);
    return () => ro.disconnect();
  }, []);

  // La pastilla activa siempre a la vista dentro de la fila (celular).
  useEffect(() => {
    const caja = fila.current;
    const el = caja?.querySelector<HTMLElement>(`[data-id="${CSS.escape(activo)}"]`);
    if (!caja || !el) return;
    const izq = el.offsetLeft - caja.offsetLeft;
    if (izq < caja.scrollLeft || izq + el.offsetWidth > caja.scrollLeft + caja.clientWidth)
      caja.scrollTo({ left: Math.max(0, izq - 16), behavior: "smooth" });
  }, [activo]);

  if (items.length < 2) return null;
  return (
    <nav
      ref={nav}
      aria-label={en ? "On this page" : "En esta página"}
      className="sticky top-[var(--alto-barra,74px)] z-40 border-y border-line/60 bg-bg/80 backdrop-blur-xl"
    >
      <div ref={fila} className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-5 py-2 [scrollbar-width:none] sm:px-6">
        <span className="text-eyebrow mr-1 hidden shrink-0 text-subtle md:inline">{en ? "On this page" : "En esta página"}</span>
        {items.map((i) => (
          <a
            key={i.id}
            data-id={i.id}
            href={`#${i.id}`}
            aria-current={activo === i.id ? "location" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center rounded-full border px-3 text-sm transition-colors ${
              activo === i.id ? "border-banana/60 bg-banana/15 text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {i.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
