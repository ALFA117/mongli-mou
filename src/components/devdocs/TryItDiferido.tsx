"use client";

import dynamic from "next/dynamic";
import { startTransition, useEffect, useRef, useState, type ComponentProps } from "react";
import type { TryIt as TryItReal } from "./TryIt";

/* «Probar en vivo» de cada endpoint va dentro de un <details> cerrado (Detalle). Antes se renderizaban e
   hidrataban los 14 formularios al cargar /desarrolladores aunque nadie los abriera; ahora el panel se monta
   la primera vez que se abre su <details> y su código se baja al acercar el puntero o el foco al resumen.
   Al cerrarlo se queda montado (conserva lo escrito y la respuesta, como antes). El texto de la
   documentación no vive aquí: este panel es solo el formulario, así que sacarlo del HTML no le quita nada
   a los buscadores. */

const cargar = () => import("./TryIt").then((m) => m.TryIt);

/** Respaldo mientras llega el código (una fracción de segundo): un bloque del alto de la cabecera del panel. */
function Respaldo() {
  return <div aria-hidden className="h-36 animate-pulse rounded-2xl border border-line bg-surface-2" />;
}

const TryIt = dynamic(cargar, { ssr: false, loading: Respaldo });

export function TryItDiferido(props: ComponentProps<typeof TryItReal>) {
  const marca = useRef<HTMLSpanElement>(null);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    const details = marca.current?.closest("details");
    if (!details) {
      setAbierto(true);
      return;
    }
    if (details.open) {
      setAbierto(true);
      return;
    }
    const resumen = details.querySelector(":scope > summary");
    const precargar = () => void cargar();
    const alAbrir = () => {
      if (!details.open) return;
      startTransition(() => setAbierto(true));
    };
    details.addEventListener("toggle", alAbrir);
    resumen?.addEventListener("pointerenter", precargar, { once: true });
    resumen?.addEventListener("focus", precargar, { once: true });
    resumen?.addEventListener("touchstart", precargar, { once: true, passive: true });
    return () => {
      details.removeEventListener("toggle", alAbrir);
      resumen?.removeEventListener("pointerenter", precargar);
      resumen?.removeEventListener("focus", precargar);
      resumen?.removeEventListener("touchstart", precargar);
    };
  }, []);

  if (abierto) return <TryIt {...props} />;
  return <span ref={marca} hidden />;
}
