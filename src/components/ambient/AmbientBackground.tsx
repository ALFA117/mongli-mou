"use client";

import { motion, useReducedMotion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { Banana3D } from "@/components/brand/BananaArt";

/* Fondo ambiental fijo (z −10): papel/selva con retícula de puntos, dos halos (banana y hoja)
   y unas pocas bananas 3D que flotan en los bordes con parallax al hacer scroll.
   Regla de la marca: un solo efecto ambiental, nada sobre el texto, calma total con movimiento reducido. */

type B = { id: string; size: number; top: string; left?: string; right?: string; speed: number; spin: number; tilt: number; float: number; cls: string };

const BANANAS: B[] = [
  { id: "bg-a", size: 76, top: "14%", right: "4%", speed: -120, spin: 22, tilt: -24, float: 9, cls: "hidden md:block" },
  { id: "bg-b", size: 46, top: "58%", left: "2.5%", speed: -220, spin: 16, tilt: 30, float: 11, cls: "hidden lg:block" },
  { id: "bg-c", size: 34, top: "86%", right: "7%", speed: -300, spin: 14, tilt: -8, float: 8, cls: "hidden xl:block" },
  { id: "bg-d", size: 30, top: "40%", right: "1.5%", speed: -60, spin: 20, tilt: 40, float: 10, cls: "hidden xl:block opacity-70" },
  { id: "bg-e", size: 28, top: "92%", left: "-10px", speed: -90, spin: 24, tilt: 12, float: 12, cls: "block md:hidden opacity-60" },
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

export function AmbientBackground() {
  const reduce = useReducedMotion();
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
      {!reduce && BANANAS.map((b) => <Floating key={b.id} b={b} progress={scrollYProgress} />)}
      <div className="amb-vignette" />
    </div>
  );
}
