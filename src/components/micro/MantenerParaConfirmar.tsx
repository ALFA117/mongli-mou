"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform, type AnimationPlaybackControls } from "motion/react";
import { useMovimientoReducido } from "./useMovimientoReducido";

/* Botón que solo confirma si lo mantienes 1.5 s (mouse, dedo, Espacio o Intro). Si sueltas antes, se vacía y no pasa
   nada. Para acciones que no se pueden deshacer.
   Quien usa lector de pantalla, control por voz o un interruptor no puede «mantener»: pon SIEMPRE al lado otra ruta
   con confirmación normal. El resultado lo anuncia quien lo usa (aviso o región en vivo). */
const RESORTE = { type: "spring", stiffness: 520, damping: 24 } as const;
const MANTENER_MS = 1500;
const VACIAR_MS = 900;
const VER_HECHO_MS = 700;
const MARGEN_PX = 10;

export function MantenerParaConfirmar({
  alConfirmar,
  alTerminar,
  etiqueta,
  hecho,
  ayuda,
  icono,
  className = "",
}: {
  /** En cuanto se completa: aquí se hace el cambio. */
  alConfirmar: () => void;
  /** Cuando ya se vio «hecho» y la persona soltó la tecla o el dedo: aquí se puede quitar el botón y mover el foco. Si se
      hiciera antes, la tecla que sigue abajo activaría el botón que reciba el foco. */
  alTerminar: () => void;
  etiqueta: string;
  hecho: string;
  /** Para lector de pantalla: qué hay que hacer y cuánto dura. */
  ayuda: string;
  icono?: React.ReactNode;
  className?: string;
}) {
  const reducido = useMovimientoReducido();
  const ayudaId = useId();
  const progreso = useMotionValue(0);
  const escala = useMotionValue(1);
  /* Con movimiento reducido el relleno avanza en 4 escalones. */
  const relleno = useTransform(progreso, (p) => (reducido && p < 1 ? Math.floor(p * 4 + 1e-6) / 4 : p));
  const [listo, setListo] = useState(false);
  const listoRef = useRef(false);
  const manteniendo = useRef(false);
  const puntero = useRef<number | null>(null);
  const tecla = useRef<string | null>(null);
  const anim = useRef<AnimationPlaybackControls | null>(null);
  const animEscala = useRef<AnimationPlaybackControls | null>(null);
  /* Pendiente de terminar: null si no aplica; si no, si ya pasó el tiempo para ver «hecho». */
  const porTerminar = useRef<{ visto: boolean; reloj: ReturnType<typeof setTimeout> } | null>(null);
  const alTerminarRef = useRef(alTerminar);
  useEffect(() => {
    alTerminarRef.current = alTerminar;
  }, [alTerminar]);
  const terminar = useCallback((yaMismo = false) => {
    const p = porTerminar.current;
    if (!p || (!yaMismo && (!p.visto || puntero.current !== null || tecla.current !== null))) return;
    clearTimeout(p.reloj);
    porTerminar.current = null;
    alTerminarRef.current();
  }, []);

  const escalar = useCallback(
    (a: number, velocity = 0) => {
      animEscala.current?.stop();
      if (reducido) escala.set(1);
      else animEscala.current = animate(escala, a, { ...RESORTE, velocity });
    },
    [reducido, escala],
  );

  const empezar = () => {
    if (listoRef.current || manteniendo.current) return;
    manteniendo.current = true;
    anim.current?.stop();
    escalar(0.97);
    /* Motion calcula con el reloj, no sumando cuadros: en una página lenta sigue tardando 1.5 s. */
    anim.current = animate(progreso, 1, {
      duration: ((1 - progreso.get()) * MANTENER_MS) / 1000,
      ease: "linear",
      onComplete: () => {
        if (!manteniendo.current || listoRef.current) return;
        listoRef.current = true;
        manteniendo.current = false;
        setListo(true);
        escalar(1, 0.9);
        const pendiente = {
          visto: false,
          reloj: setTimeout(() => {
            pendiente.visto = true;
            terminar();
          }, VER_HECHO_MS),
        };
        porTerminar.current = pendiente;
        alConfirmar();
      },
    });
  };

  const soltar = useCallback(() => {
    puntero.current = null;
    tecla.current = null;
    terminar();
    if (!manteniendo.current) return;
    manteniendo.current = false;
    anim.current?.stop();
    escalar(1);
    if (reducido) progreso.set(0);
    else anim.current = animate(progreso, 0, { duration: Math.max(200, VACIAR_MS * progreso.get()) / 1000, ease: [0.33, 1, 0.68, 1] });
  }, [escalar, progreso, reducido, terminar]);

  useEffect(() => {
    const alOcultar = () => {
      if (document.hidden) soltar();
    };
    document.addEventListener("visibilitychange", alOcultar);
    return () => document.removeEventListener("visibilitychange", alOcultar);
  }, [soltar]);
  useEffect(
    () => () => {
      manteniendo.current = false;
      anim.current?.stop();
      animEscala.current?.stop();
      /* Se fue a otra página antes de terminar (Next la oculta y guarda su estado): se termina ya. */
      terminar(true);
    },
    [terminar],
  );

  const capa = "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-opacity duration-150 motion-reduce:transition-none";
  return (
    <>
      <motion.button
        type="button"
        data-mantener
        aria-describedby={ayudaId}
        aria-disabled={listo || undefined}
        onPointerDown={(e) => {
          if (e.button !== 0 || puntero.current !== null) return;
          puntero.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          empezar();
        }}
        onPointerMove={(e) => {
          /* Salirse del botón cancela, como en cualquier botón. */
          if (!manteniendo.current || e.pointerId !== puntero.current) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left - MARGEN_PX || e.clientX > r.right + MARGEN_PX || e.clientY < r.top - MARGEN_PX || e.clientY > r.bottom + MARGEN_PX) soltar();
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onLostPointerCapture={soltar}
        onKeyDown={(e) => {
          if (e.key !== " " && e.key !== "Enter") return;
          e.preventDefault(); // Intro no debe disparar el clic nativo
          if (e.repeat || tecla.current) return;
          tecla.current = e.key;
          empezar();
        }}
        onKeyUp={(e) => {
          if (e.key !== tecla.current) return;
          e.preventDefault();
          soltar();
        }}
        onBlur={soltar}
        onContextMenu={(e) => e.preventDefault()}
        style={{ scale: escala }}
        className={`relative isolate inline-grid min-h-12 cursor-pointer touch-none select-none place-items-center overflow-hidden rounded-full border border-danger/40 focus-visible:rounded-full! px-5 text-[15px] font-semibold text-danger [-webkit-touch-callout:none] aria-disabled:cursor-default ${className}`}
      >
        <motion.span aria-hidden data-relleno className="absolute inset-0 -z-10 origin-left bg-danger/22" style={{ scaleX: relleno }} />
        <span aria-hidden className={`absolute inset-0 -z-10 bg-danger transition-opacity duration-150 motion-reduce:transition-none ${listo ? "opacity-100" : "opacity-0"}`} />
        <span aria-hidden={listo || undefined} className={`${capa} ${listo ? "opacity-0" : ""}`}>
          {icono}
          {etiqueta}
        </span>
        <span aria-hidden={!listo || undefined} className={`${capa} text-bg ${listo ? "" : "opacity-0"}`}>
          {icono}
          {hecho}
        </span>
      </motion.button>
      <span id={ayudaId} className="sr-only">
        {ayuda}
      </span>
    </>
  );
}
