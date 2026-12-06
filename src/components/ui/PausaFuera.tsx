"use client";

import { useEffect, useRef } from "react";

/* Pausa las animaciones CSS infinitas de su contenido mientras no se ve (data-pausa + CSS
   animation-play-state: paused en globals.css). Sin repintados fuera de pantalla. */
export function PausaFuera({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => el.toggleAttribute("data-pausa", !e.isIntersecting), { rootMargin: "80px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={className} data-pausa="">
      {children}
    </div>
  );
}
