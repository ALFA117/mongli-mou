"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { MonkeyMark } from "@/components/brand/Logo";

/* Cierre del recorrido: Mongli en 3D (segundo y último contexto WebGL de la página).
   El escenario se apaga en el último tramo de la escena 6 (u 0.80–0.98); con el margen de arriba
   (45svh) el mono asoma por abajo justo cuando la tarjeta de esa escena ya casi se fue (u ≈ 0.8) y
   llega al centro poco después de que el escenario se apaga: sin un tramo largo a oscuras.
   Carga: a 250 % de distancia se baja y evalúa el chunk de three en un momento ocioso (sin montar);
   a 60 % se monta. Si el final se aleja más de 150 % durante 2 s, se desmonta (pierde su contexto y
   suelta la GPU) y vuelve a montarse al regresar. */

const cargar = () => import("@/components/hero/MonkeyScene");
const MonkeyScene = dynamic(cargar, {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <MonkeyMark className="size-40 opacity-80" />
    </div>
  ),
});

export function CineFinal({ ref }: { ref?: Ref<HTMLElement> }) {
  const box = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let cancelarIdle: (() => void) | null = null;
    // lejos (250 %): solo se baja y evalúa el chunk, en un momento ocioso
    const pre = new IntersectionObserver(
      (es) => {
        if (!es[0].isIntersecting) return;
        pre.disconnect();
        if (typeof window.requestIdleCallback === "function") {
          const id = window.requestIdleCallback(() => void cargar(), { timeout: 2000 });
          cancelarIdle = () => window.cancelIdleCallback(id);
        } else void cargar();
      },
      { rootMargin: "250% 0px" },
    );
    // cerca (60 %): se monta
    const io = new IntersectionObserver((es) => es[0].isIntersecting && setShow(true), { rootMargin: "60% 0px" });
    // muy lejos (150 %) durante 2 s: se desmonta y libera
    let lejos = 0;
    const fuera = new IntersectionObserver(
      (es) => {
        window.clearTimeout(lejos);
        if (!es[0].isIntersecting) lejos = window.setTimeout(() => setShow(false), 2000);
      },
      { rootMargin: "150% 0px" },
    );
    pre.observe(el);
    io.observe(el);
    fuera.observe(el);
    return () => {
      cancelarIdle?.();
      window.clearTimeout(lejos);
      pre.disconnect();
      io.disconnect();
      fuera.disconnect();
    };
  }, []);

  return (
    <section ref={ref} className="cine-final relative overflow-hidden pb-24 pt-[45svh] text-center">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[35svh] h-[70vh] bg-[radial-gradient(50%_45%_at_50%_38%,rgba(255,210,63,.16),transparent_70%)]" />
      <div ref={box} className="relative mx-auto aspect-[5/4] w-full max-w-3xl sm:aspect-auto sm:h-[min(62vh,560px)]">
        {show && <MonkeyScene bananas={5} marca="size-40 opacity-80" />}
      </div>
      <div className="relative mx-auto max-w-2xl px-5">
        <p className="cine-kicker">Fin del recorrido</p>
        <h2 className="cine-title mx-auto mt-4 max-w-[16ch] text-[clamp(2.2rem,6vw,4.4rem)]">
          Hola, soy <span className="serif-accent text-banana">Mongli.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-[#d9d4c4]">
          La infraestructura de pesos para tu app. Mueve el cursor o el dedo: te sigo con la mirada.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/desarrolladores" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-banana px-6 font-medium text-[#1a1405] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-banana">
            Probar la API <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="/" className="inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 font-medium text-[#f4efe2] transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-banana">
            Volver al inicio
          </Link>
        </div>
        <p className="mt-10 font-mono text-[12px] text-[#9d988a]">
          Imágenes generadas en local con FLUX.2 Klein · profundidad con Depth Anything V2 · cámara 2.5D en WebGL
        </p>
      </div>
    </section>
  );
}
