"use client";

import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, MouseEvent } from "react";
import { animate, motion, useMotionValue, useTransform, type MotionValue } from "motion/react";
import { useMovimientoReducido } from "./useMovimientoReducido";

/* Interruptor elástico (role="switch"), para ajustes que se aplican al instante. Los dos bordes de la bolita son dos
   resortes: el de adelante llega primero y el de atrás ≈150 ms después; por eso se estira y aterriza redonda. Se toca, se
   arrastra o se usa con Espacio/Intro. La bolita usa `--surface` (oscura en el tema oscuro, blanca en el claro) para
   que contraste con la pista en los dos estados. */
type Spring = { stiffness: number; damping: number };
type Playback = { stop: () => void };

const LEAD: Spring = { stiffness: 260, damping: 28 }; // borde delantero (ζ≈0.87)
const TRAIL: Spring = { stiffness: 65, damping: 12.5 }; // borde trasero (ζ≈0.78), llega ≈150 ms después
const PRESS_STRETCH = 0.22; // al presionar se estira 22 % del diámetro
const DRAG_SLOP = 4; // px antes de considerar arrastre
const FLICK = 0.35; // px/ms: un "flick" decide por velocidad
const MIN_SQUASH = 0.9; // nunca más angosta que 90 % del diámetro

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const width = 58;
const height = 32;
const padding = 3;
const W = width - padding * 2; // ancho interior
const S = height - padding * 2; // diámetro
const restL = (on: boolean) => (on ? W - S : 0);

export function InterruptorElastico({
  id,
  checked,
  onCheckedChange,
  describedBy,
}: {
  /** El nombre accesible sale de un <label htmlFor={id}>. */
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  describedBy?: string;
}) {
  const reduce = useMovimientoReducido();

  const L = useMotionValue(restL(checked));
  const R = useMotionValue(restL(checked) + S);
  const fade = useMotionValue(checked ? 1 : 0); // solo con movimiento reducido

  const clipPath = useTransform([L, R], ([l, r]: number[]) => {
    // paredes: ningún borde sale de la pista
    let left = clamp(l, 0, W);
    let right = clamp(r, 0, W);
    // aplastamiento máximo: si se cierra de más, se abre desde el centro
    const minW = S * MIN_SQUASH;
    if (right - left < minW) {
      const mid = clamp((left + right) / 2, minW / 2, W - minW / 2);
      left = mid - minW / 2;
      right = mid + minW / 2;
    }
    return `inset(0px ${(W - right).toFixed(2)}px 0px ${left.toFixed(2)}px round ${S / 2}px)`;
  });
  const fill = useTransform([L, R], ([l, r]: number[]) =>
    clamp(((l + r) / 2 - S / 2) / (W - S), 0, 1),
  );

  // --- motor: dos resortes de Motion, uno por borde ---
  const anims = useRef<{ l?: Playback; r?: Playback }>({});
  const aim = useCallback(
    (l: number, r: number, dir: 1 | -1) => {
      const lt = clamp(l, 0, W - S);
      const rt = clamp(r, S, W);
      anims.current.l?.stop();
      anims.current.r?.stop();
      if (reduce) {
        L.set(lt);
        R.set(rt);
        return;
      }
      const go = (mv: MotionValue<number>, to: number, s: Spring) =>
        animate(mv, to, {
          type: "spring",
          ...s,
          mass: 1,
          velocity: mv.getVelocity(),
          restDelta: 0.01,
          restSpeed: 1,
          onComplete: () => mv.set(to), // queda exacta en su lugar (sin 25.96 px)
        });
      anims.current.l = go(L, lt, dir > 0 ? TRAIL : LEAD);
      anims.current.r = go(R, rt, dir > 0 ? LEAD : TRAIL);
    },
    [L, R, reduce],
  );

  // --- estado de gesto (refs: no re-renderiza a cada movimiento) ---
  const g = useRef({ pressed: false, dragging: false, pointerId: -1, startX: 0, startL: 0, pos: 0, lastX: 0, lastT: 0, vx: 0, suppressClick: false });
  const checkedRef = useRef(checked);
  useEffect(() => {
    checkedRef.current = checked;
  }, [checked]);

  const goRest = useCallback(
    (on: boolean, dir?: 1 | -1) => {
      const l = restL(on);
      aim(l, l + S, dir ?? (on ? 1 : -1));
    },
    [aim],
  );

  // Cuando cambia el estado (clic, teclado, arrastre o prop) → viaja a su lugar.
  useEffect(() => {
    goRest(checked);
    if (reduce) animate(fade, checked ? 1 : 0, { duration: 0.16, ease: "linear" });
    else fade.set(checked ? 1 : 0);
  }, [checked, goRest, reduce, fade]);

  const commit = useCallback(
    (next: boolean) => {
      if (next === checkedRef.current) {
        goRest(next);
        return;
      }
      onCheckedChange(next);
      // Controlado: si el padre rechaza el cambio (o lo deja para después de un
      // confirm/async), la prop no cambia y el efecto no corre. Tras el render,
      // si el estado sigue igual, la bolita regresa a su forma de reposo.
      const prev = !next;
      setTimeout(() => {
        if (checkedRef.current === prev) goRest(prev);
      }, 0);
    },
    [goRest, onCheckedChange],
  );

  const press = useCallback(() => {
    if (g.current.pressed) return;
    g.current.pressed = true;
    if (reduce) return;
    const ext = S * PRESS_STRETCH; // anticipación hacia donde va a ir
    const l = restL(checkedRef.current);
    if (checkedRef.current) aim(l - ext, l + S, -1);
    else aim(l, l + S + ext, 1);
  }, [aim, reduce]);

  const unpress = useCallback(() => {
    if (!g.current.pressed) return;
    g.current.pressed = false;
    if (!g.current.dragging) goRest(checkedRef.current);
  }, [goRest]);

  // Listeners de ventana para el gesto (se quitan al soltar y al desmontar).
  const btnRef = useRef<HTMLButtonElement>(null);
  const winHandlers = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  const detach = useCallback(() => {
    const h = winHandlers.current;
    if (!h) return;
    window.removeEventListener("pointermove", h.move);
    window.removeEventListener("pointerup", h.up);
    window.removeEventListener("pointercancel", h.up);
    winHandlers.current = null;
  }, []);

  useEffect(
    () => () => {
      detach();
      anims.current.l?.stop();
      anims.current.r?.stop();
    },
    [detach],
  );

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const s = g.current;
    Object.assign(s, { suppressClick: false, dragging: false, pointerId: e.pointerId, startX: e.clientX, lastX: e.clientX, lastT: e.timeStamp, vx: 0 });
    s.startL = s.pos = restL(checkedRef.current);

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== s.pointerId) return;
      const dx = ev.clientX - s.startX;
      if (!s.dragging && Math.abs(dx) > DRAG_SLOP) {
        s.dragging = true;
        try {
          btnRef.current?.setPointerCapture(s.pointerId);
        } catch {
          /* puntero ya liberado */
        }
      }
      if (!s.dragging) return;
      const dt = Math.max(1, ev.timeStamp - s.lastT);
      s.vx = 0.7 * s.vx + 0.3 * ((ev.clientX - s.lastX) / dt);
      s.lastX = ev.clientX;
      s.lastT = ev.timeStamp;
      const pos = (s.pos = clamp(s.startL + dx, 0, W - S));
      const ext = reduce ? 0 : S * PRESS_STRETCH * 0.6;
      if (s.vx >= 0) aim(pos, pos + S + ext, 1);
      else aim(pos - ext, pos + S, -1);
      if (reduce) fade.set(pos / (W - S));
      ev.preventDefault();
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== s.pointerId) return;
      s.pointerId = -1;
      detach();
      if (s.dragging) {
        s.dragging = false;
        s.pressed = false;
        if (ev.type === "pointercancel") {
          // El sistema cortó el gesto (llamada, giro de pantalla): no se aplica nada.
          goRest(checkedRef.current);
          if (reduce) fade.set(checkedRef.current ? 1 : 0);
          return;
        }
        /* El click que sigue a un arrastre con mouse no alterna. Con el dedo no llega ningún click: la marca caduca sola
           para no comerse el próximo toque en la etiqueta. */
        s.suppressClick = true;
        setTimeout(() => {
          s.suppressClick = false;
        }, 50);
        let next = s.pos / (W - S) > 0.5;
        if (ev.timeStamp - s.lastT < 80 && Math.abs(s.vx) > FLICK) next = s.vx > 0;
        commit(next);
        if (reduce) animate(fade, next ? 1 : 0, { duration: 0.16, ease: "linear" });
      } else if (ev.type === "pointercancel") {
        unpress();
      } else {
        setTimeout(unpress, 0); // toque simple: el click alterna; si soltó fuera, regresa
      }
    };
    detach();
    winHandlers.current = { move, up };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    press();
  };

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (g.current.suppressClick) {
      g.current.suppressClick = false;
      e.preventDefault();
      return;
    }
    g.current.pressed = false;
    commit(!checkedRef.current);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " && !e.repeat) press(); // Enter y Space ya disparan click (es un <button>)
  };

  return (
    <button
      ref={btnRef}
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      style={{ width, height }}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onBlur={unpress}
      className="relative shrink-0 cursor-pointer touch-pan-y select-none rounded-full bg-subtle focus-visible:rounded-full! before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] forced-colors:border"
    >
      <motion.span className="pointer-events-none absolute inset-0 rounded-full bg-leaf forced-colors:bg-[Highlight]" style={{ opacity: reduce ? fade : fill }} />
      <span className="pointer-events-none absolute drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.22)]" style={{ inset: padding }}>
        <motion.span data-bolita className="absolute inset-0 bg-surface forced-colors:bg-[ButtonText]" style={{ clipPath }} />
      </span>
    </button>
  );
}
