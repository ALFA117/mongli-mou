"use client";

import { useSyncExternalStore } from "react";
import { MonoHero } from "@/components/hero/MonoHero";

/* The 3D monkey only on wide screens (lg+). On phones it sat above the title and pushed what the page
   is and where to go below the fold; here it is not mounted at all, so three.js never loads there. */
const CONSULTA = "(min-width: 1024px)";
const suscribir = (cb: () => void) => {
  const mq = window.matchMedia(CONSULTA);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function MonoEscritorio() {
  const ancho = useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
  return ancho ? <MonoHero /> : null;
}
