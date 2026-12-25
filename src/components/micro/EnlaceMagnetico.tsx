"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { useMovimientoReducido } from "./useMovimientoReducido";

const MotionLink = motion.create(Link);
const RESORTE = { stiffness: 170, damping: 14, mass: 1 };
/* La zona empieza 56 px afuera del botón. El botón se mueve como máximo 10 px (la skill trae 14): al lado hay otro
   botón a 12 px y no deben encimarse. El texto se mueve un poco más que el botón y eso da la profundidad. */
const ZONA = 56;
const BOTON = { x: 10, y: 7 };
const TEXTO = { x: 8, y: 5 };

/* Enlace principal que se acerca al cursor. Solo con mouse o trackpad; en táctil y con movimiento reducido se queda
   quieto. Úsalo una vez por pantalla, nunca en acciones con dinero. */
export function EnlaceMagnetico({ href, className = "", children }: { href: string; className?: string; children: React.ReactNode }) {
  const caja = useRef<HTMLSpanElement>(null);
  const reducido = useMovimientoReducido();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const mtx = useMotionValue(0);
  const mty = useMotionValue(0);
  const x = useSpring(mx, RESORTE);
  const y = useSpring(my, RESORTE);
  const tx = useSpring(mtx, RESORTE);
  const ty = useSpring(mty, RESORTE);

  useEffect(() => {
    const fino = window.matchMedia("(hover: hover) and (pointer: fine)");
    let cerca = false;
    const soltar = () => {
      cerca = false;
      for (const v of [mx, my, mtx, mty]) v.set(0);
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !caja.current) return;
      const r = caja.current.getBoundingClientRect(); // la caja nunca se mueve: si midiera el botón, temblaría
      const nx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2 + ZONA);
      const ny = (e.clientY - (r.top + r.height / 2)) / (r.height / 2 + ZONA);
      if (Math.abs(nx) > 1 || Math.abs(ny) > 1) {
        if (cerca) soltar();
        return;
      }
      cerca = true;
      mx.set(nx * BOTON.x);
      my.set(ny * BOTON.y);
      mtx.set(nx * TEXTO.x);
      mty.set(ny * TEXTO.y);
    };
    const salir = (e: PointerEvent) => {
      if (!e.relatedTarget && cerca) soltar();
    };
    const quitar = () => {
      window.removeEventListener("pointermove", mover);
      document.removeEventListener("pointerout", salir);
      window.removeEventListener("blur", soltar);
    };
    const activar = () => {
      quitar();
      soltar();
      if (reducido || !fino.matches) {
        for (const v of [x, y, tx, ty]) v.jump(0);
        return;
      }
      window.addEventListener("pointermove", mover, { passive: true });
      document.addEventListener("pointerout", salir);
      window.addEventListener("blur", soltar);
    };
    activar();
    fino.addEventListener("change", activar);
    return () => {
      fino.removeEventListener("change", activar);
      quitar();
    };
  }, [reducido, mx, my, mtx, mty, x, y, tx, ty]);

  return (
    <span ref={caja} className="inline-flex">
      <MotionLink
        href={href}
        data-magnetico
        style={{ x, y }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
        className={`relative inline-flex min-h-11 cursor-pointer select-none items-center justify-center rounded-full bg-accent focus-visible:rounded-full! px-5 py-2.5 text-[15px] font-semibold text-accent-ink shadow-glow transition-colors duration-200 hover:bg-accent-strong ${className}`}
      >
        <motion.span className="pointer-events-none inline-flex items-center gap-2" style={{ x: tx, y: ty }}>
          {children}
        </motion.span>
      </MotionLink>
    </span>
  );
}
