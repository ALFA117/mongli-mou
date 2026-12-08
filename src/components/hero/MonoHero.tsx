"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { MonkeyMark } from "@/components/brand/Logo";
import { hayWebGL } from "./webgl";

const Marca = () => (
  <div className="grid size-full place-items-center">
    <MonkeyMark className="size-40 opacity-90" />
  </div>
);

const MonkeyScene = dynamic(() => import("./MonkeyScene"), { ssr: false, loading: Marca });

/* Mono 3D del hero (portada y página en inglés): el mismo cuadro, el mismo brillo. three.js (el chunk más
   pesado del sitio) se pide solo cuando el cuadro está en pantalla o a 200 px de entrar, y aun así en un
   momento ocioso: no compite con la primera carga ni se baja si alguien abre la página ya desplazada y no
   sube, ni cuando el navegador no tiene WebGL. Mientras tanto se ve el isotipo, del mismo tamaño. Con
   movimiento reducido MonkeyScene dibuja un solo cuadro fijo (sin bucle ni seguimiento del puntero).
   En celular va arriba del título.
   Regla de marca: nada de montos cerca del mono. */
export function MonoHero({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  const caja = useRef<HTMLDivElement>(null);
  const [mono, setMono] = useState(false);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    let cancelar: (() => void) | null = null;
    /* Si el cuadro sale de la vista antes del momento ocioso (p. ej. al llegar con un #ancla y el scroll
       suave todavía pasa por arriba), se cancela y se espera a que vuelva. */
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) {
          cancelar?.();
          cancelar = null;
          return;
        }
        if (cancelar) return;
        if (!hayWebGL()) {
          io.disconnect(); // sin WebGL se queda el isotipo y three.js no se baja
          return;
        }
        const montar = () => {
          io.disconnect();
          setMono(true);
        };
        if (typeof window.requestIdleCallback === "function") {
          const id = window.requestIdleCallback(montar, { timeout: 1500 });
          cancelar = () => window.cancelIdleCallback(id);
        } else {
          const id = window.setTimeout(montar, 200);
          cancelar = () => window.clearTimeout(id);
        }
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelar?.();
    };
  }, []);

  return (
    <div {...rest} className={`relative order-first mx-auto w-full max-w-[26rem] sm:max-w-[30rem] lg:order-none lg:max-w-[32rem] ${className}`}>
      <div ref={caja} className="relative aspect-[3/2] w-full lg:aspect-[6/5]">
        <div aria-hidden className="absolute inset-[8%_22%] rounded-full lg:inset-[10%] bg-[radial-gradient(circle,var(--banana-soft),transparent_68%)]" />
        {mono ? <MonkeyScene /> : <Marca />}
      </div>
    </div>
  );
}
