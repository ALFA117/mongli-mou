"use client";

import { useSyncExternalStore } from "react";

/* `useReducedMotion` de Motion 15 lee la preferencia una sola vez, al montar. Este hook también reacciona si la
   persona la cambia con la página abierta. */
const CONSULTA = "(prefers-reduced-motion: reduce)";
const suscribir = (cb: () => void) => {
  const mq = window.matchMedia(CONSULTA);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export const useMovimientoReducido = () =>
  useSyncExternalStore(
    suscribir,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
