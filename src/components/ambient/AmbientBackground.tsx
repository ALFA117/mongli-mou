"use client";

import { useRutaActual } from "@/components/i18n/Idioma";
import { useEffect, useState } from "react";
import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { Banana3D } from "@/components/brand/BananaArt";

/* Fondo ambiental fijo (z −10): papel/selva con retícula de puntos, dos halos (banana y hoja)
   y unas pocas bananas 3D que flotan en los bordes con parallax al hacer scroll.
   Regla de la marca: un solo efecto ambiental, nada sobre el texto, calma total con movimiento reducido.
   En /recorrido (y /es/recorrido) no se monta (el escenario lo tapa todo). En las demás páginas solo se montan las
   bananas del tamaño de pantalla actual (antes se montaban las 5 y se ocultaban con CSS: cada una
   con su resorte y su animación). */

/** `bp`: tamaño desde el que se ve (md, lg, xl) o "movil" (solo debajo de md). */
type B = { id: string; size: number; top: string; left?: string; right?: string; speed: number; spin: number; tilt: number; float: number; cls: string; bp: "movil" | "md" | "lg" | "xl" };

const BANANAS: B[] = [
  { id: "bg-a", size: 76, top: "14%", right: "4%", speed: -120, spin: 22, tilt: -24, float: 9, cls: "", bp: "md" },
  { id: "bg-b", size: 46, top: "58%", left: "2.5%", speed: -220, spin: 16, tilt: 30, float: 11, cls: "", bp: "lg" },
  { id: "bg-c", size: 34, top: "86%", right: "7%", speed: -300, spin: 14, tilt: -8, float: 8, cls: "", bp: "xl" },
  { id: "bg-d", size: 30, top: "40%", right: "1.5%", speed: -60, spin: 20, tilt: 40, float: 10, cls: "opacity-70", bp: "xl" },
  { id: "bg-e", size: 28, top: "92%", left: "-10px", speed: -90, spin: 24, tilt: 12, float: 12, cls: "opacity-60", bp: "movil" },
  { id: "bg-f", size: 26, top: "44%", right: "-12px", speed: -150, spin: 18, tilt: -20, float: 10, cls: "opacity-50", bp: "movil" },
];

function Floating({ b, progress }: { b: B; progress: MotionValue<number> }) {
  const y = useSpring(useTransform(progress, [0, 1], [0, b.speed]), { stiffness: 60, damping: 20 });
  return (
    <motion.div className={`absolute ${b.cls}`} style={{ top: b.top, left: b.left, right: b.right, y }}>
      <div className="drift" style={{ ["--float" as string]: `${b.float}s` }}>
        <Banana3D id={b.id} size={b.size} spin={b.spin} tilt={b.tilt} />
      </div>
    </motion.div>
  );
}

/** Ancho de pantalla actual según los cortes de Tailwind (md 48rem, lg 64rem, xl 80rem). */
function useCorte(): "movil" | "md" | "lg" | "xl" | null {
  const [c, setC] = useState<"movil" | "md" | "lg" | "xl" | null>(null);
  useEffect(() => {
    const qs = [
      ["xl", window.matchMedia("(min-width: 80rem)")],
      ["lg", window.matchMedia("(min-width: 64rem)")],
      ["md", window.matchMedia("(min-width: 48rem)")],
    ] as const;
    const leer = () => setC(qs.find(([, q]) => q.matches)?.[0] ?? "movil");
    /* Las bananas son decoración de los bordes: se montan en el primer momento ocioso, no en medio de la
       hidratación de la página (cada una trae su resorte y su animación CSS 3D). */
    let cancelar: () => void;
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(leer, { timeout: 1200 });
      cancelar = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(leer, 200);
      cancelar = () => window.clearTimeout(id);
    }
    for (const [, q] of qs) q.addEventListener("change", leer);
    return () => {
      cancelar();
      qs.forEach(([, q]) => q.removeEventListener("change", leer));
    };
  }, []);
  return c;
}

const RANGO = { movil: 0, md: 1, lg: 2, xl: 3 } as const;
const visible = (b: B, c: keyof typeof RANGO) => (b.bp === "movil" ? c === "movil" : RANGO[c] >= RANGO[b.bp]);

export function AmbientBackground() {
  // /recorrido y /es/recorrido: se compara la ruta sin el prefijo del idioma.
  const enRecorrido = useRutaActual().path.startsWith("/recorrido");
  if (enRecorrido) return null;
  return <Ambiente />;
}

function Ambiente() {
  const reduce = useReducedMotion();
  const corte = useCorte();
  const { scrollYProgress } = useScroll();
  const haloY = useTransform(scrollYProgress, [0, 1], [0, -180]);

  return (
    <div className="amb-root" aria-hidden>
      <motion.div className="amb-layer" style={{ y: reduce ? 0 : haloY }}>
        <div
          className="aurora"
          style={{ width: "46rem", height: "30rem", top: "-12rem", right: "-10rem", background: "var(--banana)", opacity: 0.12 }}
        />
        <div
          className="aurora"
          style={{ width: "40rem", height: "26rem", top: "8rem", left: "-16rem", background: "var(--leaf)", opacity: 0.09 }}
        />
      </motion.div>
      <div className="amb-grid" />
      {!reduce && corte && BANANAS.filter((b) => visible(b, corte)).map((b) => <Floating key={b.id} b={b} progress={scrollYProgress} />)}
      <div className="amb-vignette" />
    </div>
  );
}
