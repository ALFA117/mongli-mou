"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useMovimientoReducido } from "./useMovimientoReducido";

/* Píldora que se desliza: marca la opción activa de una fila de pestañas o de un selector.
   Sus dos bordes son dos resortes: el de adelante sale rápido y el de atrás lo alcanza 80 ms después, así se estira
   y luego se encoge. Se dibuja con clip-path (las puntas redondas no se deforman) y no mueve el diseño.

   Se pone dentro de un contenedor `relative` cuyos hijos directos son los botones (role="tab" o role="radio").
   - Sin hijos: es solo el fondo; va antes de los botones, y estos llevan `relative`.
   - Con hijos: lleva una copia de las etiquetas en el color de encima, para que el texto se lea en cada cuadro aunque
     la píldora vaya a la mitad; va después de los botones.
   Mientras no hay medidas (sin JavaScript, o dentro de un panel oculto) es invisible, y el botón activo pinta su propio
   fondo: usa `in-data-pildora:bg-transparent` para quitárselo cuando la píldora ya está. */
const ADELANTE = { type: "spring", stiffness: 900, damping: 66 } as const;
const ATRAS = { type: "spring", stiffness: 260, damping: 32 } as const;
const RETRASO = 0.08;

export function Pildora({ indice, className = "", children }: { indice: number; className?: string; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reducido = useMovimientoReducido();
  const colocada = useRef(false);

  const izq = useMotionValue(0);
  const der = useMotionValue(0);
  const ancho = useMotionValue(0);
  const arriba = useMotionValue(0);
  const abajo = useMotionValue(0);
  const opacity = useMotionValue(0);
  const clipPath = useTransform(
    () =>
      `inset(${arriba.get()}px ${(ancho.get() - der.get()).toFixed(2)}px ${abajo.get()}px ${izq.get().toFixed(2)}px round var(--pildora-radio, 999px))`,
  );

  const medir = useCallback(() => {
    const caja = ref.current?.parentElement;
    const boton = caja?.querySelectorAll<HTMLElement>(":scope > [role=tab], :scope > [role=radio]")[indice];
    if (!caja || !boton || !boton.offsetWidth) return null;
    return { caja, i: boton.offsetLeft, d: boton.offsetLeft + boton.offsetWidth, t: boton.offsetTop, b: boton.offsetTop + boton.offsetHeight };
  }, [indice]);

  const colocar = useCallback(() => {
    const m = medir();
    if (!m || !ref.current) return;
    izq.stop();
    der.stop();
    ancho.set(ref.current.offsetWidth);
    arriba.set(m.t);
    abajo.set(ref.current.offsetHeight - m.b);
    izq.jump(m.i);
    der.jump(m.d);
    opacity.set(1);
    m.caja.dataset.pildora = "";
    colocada.current = true;
  }, [medir, izq, der, ancho, arriba, abajo, opacity]);

  const reducidoRef = useRef(reducido);
  useLayoutEffect(() => {
    reducidoRef.current = reducido;
    if (reducido) colocar();
  }, [reducido, colocar]);

  /* Cambió la opción: viajar desde donde vaya, con la velocidad que lleve. */
  useLayoutEffect(() => {
    const m = medir();
    if (!m) return;
    if (!colocada.current || reducidoRef.current) {
      const cambia = colocada.current && izq.get() !== m.i;
      colocar();
      if (!cambia) return;
      const a = animate(opacity, [0.35, 1], { duration: 0.16, ease: "easeOut" });
      return () => a.stop();
    }
    /* La ventana cambió mientras la página estaba oculta (Activity vuelve a correr los efectos): medir de nuevo. */
    const el = ref.current;
    if (!el || ancho.get() !== el.offsetWidth || arriba.get() !== m.t || abajo.get() !== el.offsetHeight - m.b) {
      colocar();
      return;
    }
    if (izq.get() === m.i && der.get() === m.d) return;
    const aDerecha = m.i + m.d > izq.get() + der.get();
    const [delante, detras] = aDerecha ? [der, izq] : [izq, der];
    const a1 = animate(delante, aDerecha ? m.d : m.i, ADELANTE);
    const a2 = animate(detras, aDerecha ? m.i : m.d, { ...ATRAS, delay: Math.abs(detras.getVelocity()) > 5 ? 0 : RETRASO });
    return () => {
      a1.stop();
      a2.stop();
    };
  }, [medir, colocar, izq, der, ancho, arriba, abajo, opacity]);

  /* Cambió el tamaño (ventana, fuente, o el panel dejó de estar oculto): recolocar sin animar. */
  useEffect(() => {
    const caja = ref.current?.parentElement;
    if (!caja) return;
    let w = caja.offsetWidth;
    let h = caja.offsetHeight;
    const ro = new ResizeObserver(() => {
      if (caja.offsetWidth === w && caja.offsetHeight === h) return;
      w = caja.offsetWidth;
      h = caja.offsetHeight;
      colocar();
    });
    ro.observe(caja);
    return () => ro.disconnect();
  }, [colocar]);

  return (
    <motion.div ref={ref} aria-hidden data-pildora-marca className={`pointer-events-none absolute inset-0 select-none ${className}`} style={{ clipPath, opacity }}>
      {children}
    </motion.div>
  );
}
