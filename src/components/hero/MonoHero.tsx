"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type HTMLAttributes } from "react";
import { MonkeyMark } from "@/components/brand/Logo";

const Marca = () => (
  <div className="grid size-full place-items-center">
    <MonkeyMark className="size-40 opacity-90" />
  </div>
);

const MonkeyScene = dynamic(() => import("./MonkeyScene"), { ssr: false, loading: Marca });

/* Mono 3D del hero (portada en español y página en inglés): el mismo cuadro, el mismo brillo y el mismo
   montaje en un momento ocioso (three.js no compite con la primera carga). En celular va arriba del título.
   Regla de marca: nada de montos cerca del mono. */
export function MonoHero({ className = "", ...rest }: HTMLAttributes<HTMLDivElement>) {
  const [mono, setMono] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setMono(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => setMono(true), 200);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div {...rest} className={`relative order-first mx-auto w-full max-w-[26rem] sm:max-w-[30rem] lg:order-none lg:max-w-[32rem] ${className}`}>
      <div className="relative aspect-[3/2] w-full lg:aspect-[6/5]">
        <div aria-hidden className="absolute inset-[8%_22%] rounded-full lg:inset-[10%] bg-[radial-gradient(circle,var(--banana-soft),transparent_68%)]" />
        {mono ? <MonkeyScene /> : <Marca />}
      </div>
    </div>
  );
}
