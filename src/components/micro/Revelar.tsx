"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useMovimientoReducido } from "./useMovimientoReducido";

/* Esqueleto que se revela: mientras carga pasa un brillo; al llegar los datos, una franja cruza una vez y va
   destapando el contenido real. Esqueleto y contenido comparten la misma celda, así que nada salta: dale al esqueleto
   las mismas medidas (lo más fácil es repetir el marcado con `HUESO` en cada texto).
   - `fondo` debe ser el color opaco de la tarjeta que lo contiene.
   - `directo`: sin barrido. Para errores, que no se «revelan». */
const BARRIDO = { duration: 0.62, ease: [0.35, 0.1, 0.65, 0.9] as [number, number, number, number] };
const GRADOS = 14;
const ATAJO_MS = 120;

/* Con colores forzados el navegador pintaría el texto de relleno y parecería un dato: se conservan los colores propios. */
export const HUESO = "rounded bg-surface-3 text-transparent select-none forced-colors:[forced-color-adjust:none]";

export function Revelar({
  cargando,
  esqueleto,
  directo = false,
  retraso = 0,
  fondo,
  className = "",
  children,
}: {
  cargando: boolean;
  esqueleto: React.ReactNode;
  directo?: boolean;
  /** Segundos, para escalonar varias tarjetas. */
  retraso?: number;
  fondo: string;
  className?: string;
  children: React.ReactNode;
}) {
  const reducido = useMovimientoReducido();
  const [lista, setLista] = useState(!cargando);
  const [antes, setAntes] = useState(cargando);
  if (antes !== cargando) {
    setAntes(cargando);
    if (cargando) setLista(false);
  }

  const contenido = useRef<HTMLDivElement>(null);
  const franja = useRef<HTMLSpanElement>(null);
  const desde = useRef(0);
  /* Un solo valor, la posición del frente, mueve el recorte y el brillo: nunca se desfasan. */
  const frente = useMotionValue(-10000);
  const medidas = useRef({ alto: 0, banda: 0, sesgo: 0 });
  const clipPath = useTransform(frente, (x) => {
    const { alto, sesgo } = medidas.current;
    return `polygon(-1px -1px, ${x + sesgo}px -1px, ${x - sesgo}px ${alto + 1}px, -1px ${alto + 1}px)`;
  });
  const brilloX = useTransform(frente, (x) => x - medidas.current.banda / 2);
  const opacity = useMotionValue(1);

  useEffect(() => {
    if (cargando) {
      desde.current = performance.now();
      return;
    }
    if (lista) return;
    const c = contenido.current;
    const f = franja.current;
    let a: { stop: () => void } | undefined;
    const fin = () => setLista(true);
    if (!c || !f || directo || performance.now() - desde.current < ATAJO_MS) {
      a = animate(0, 1, { duration: 0, onComplete: fin });
    } else if (reducido) {
      a = animate(opacity, [0, 1], { duration: 0.18, ease: "linear", onComplete: fin });
    } else {
      const sesgo = (c.offsetHeight / 2) * Math.tan((GRADOS * Math.PI) / 180);
      const borde = f.offsetWidth / 2 + sesgo;
      medidas.current = { alto: c.offsetHeight, banda: f.offsetWidth, sesgo };
      frente.jump(-borde);
      a = animate(frente, c.offsetWidth + borde, { ...BARRIDO, delay: retraso, onComplete: fin });
    }
    return () => {
      a?.stop();
      opacity.set(1);
    };
  }, [cargando, lista, directo, reducido, retraso, frente, opacity]);

  const revelando = !cargando && !lista;
  const barrido = revelando && !reducido && !directo;
  return (
    <div data-revelar={cargando ? "cargando" : lista ? "lista" : "revelando"} aria-busy={!lista} className={`relative isolate grid overflow-hidden ${className}`}>
      <div aria-hidden className={`relative col-start-1 row-start-1 min-w-0 overflow-hidden ${lista ? "invisible" : ""}`}>
        {esqueleto}
        {cargando && <span className="revelar-brillo" />}
      </div>
      {!cargando && (
        <motion.div ref={contenido} className={`col-start-1 row-start-1 min-w-0 ${fondo}`} style={{ clipPath: barrido ? clipPath : "none", opacity }}>
          {children}
        </motion.div>
      )}
      <motion.span ref={franja} aria-hidden className="revelar-franja" style={{ x: brilloX, skewX: -GRADOS, opacity: barrido ? 1 : 0 }} />
    </div>
  );
}
