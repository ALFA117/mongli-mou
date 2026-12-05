"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";

/* Receta 2 (terreno de ondas) adaptada a pagos: la malla es la "red" por la que
   viajan pulsos de dinero (puntos menta que recorren las crestas), con una aurora
   lejana y monedas CSS 3D cercanas (MXN · USDC · XLM) como capa frontal. */

function readToken(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function useCanvasLoop(
  el: HTMLCanvasElement | null,
  reduce: boolean,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => void,
) {
  useEffect(() => {
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = 0;
    let h = 0;
    let raf = 0;
    const resize = () => {
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduce) draw(ctx, w, h, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    if (reduce) {
      draw(ctx, w, h, 0);
      return () => window.removeEventListener("resize", resize);
    }
    const loop = (t: number) => {
      draw(ctx, w, h, t / 1000);
      raf = requestAnimationFrame(loop);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [el, reduce, draw]);
}

function WaveTerrain({
  reduce,
  dense,
  px,
  py,
}: {
  reduce: boolean;
  dense: boolean;
  px: MotionValue<number>;
  py: MotionValue<number>;
}) {
  const [el, setEl] = useState<HTMLCanvasElement | null>(null);
  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, t: number) => {
      const accent = readToken("--accent") || "#3df5a6";
      const info = readToken("--info") || "#5cc8ff";
      const mobile = w < 768;
      const COLS = mobile ? 26 : dense ? 54 : 38;
      const ROWS = mobile ? 15 : 24;
      const FOV = 520;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      const tilt = px.get() * 0.16;
      const lift = py.get() * 18;
      const pts: Array<[number, number]> = [];
      for (let r = 0; r < ROWS; r++) {
        ctx.beginPath();
        for (let c = 0; c <= COLS; c++) {
          const x = (c / COLS - 0.5) * w * 2.3;
          const z = r * 62 + 40;
          const y =
            Math.sin(c * 0.33 + t * 0.7) * 24 +
            Math.cos(r * 0.42 + t * 0.55) * 20 +
            Math.sin((c + r) * 0.12 + t * 0.3) * 10 +
            170 + lift;
          const xr = x * Math.cos(tilt) - z * Math.sin(tilt);
          const zr = x * Math.sin(tilt) + z * Math.cos(tilt);
          const k = FOV / (FOV + zr);
          const sx = w / 2 + xr * k;
          const sy = h * 0.52 + y * k;
          if (c) ctx.lineTo(sx, sy);
          else ctx.moveTo(sx, sy);
          if (r % 3 === 0 && c % 6 === 0) pts.push([sx, sy]);
        }
        ctx.strokeStyle = r % 4 === 0 ? info : accent;
        ctx.globalAlpha = 0.34 * (1 - r / ROWS);
        ctx.stroke();
      }
      // Pulsos: "pagos" que brillan en los nodos de la malla.
      ctx.fillStyle = accent;
      pts.forEach(([sx, sy], i) => {
        const pulse = (Math.sin(t * 1.6 + i * 1.7) + 1) / 2;
        if (pulse < 0.82) return;
        ctx.globalAlpha = (pulse - 0.82) * 4;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    },
    [dense, px, py],
  );
  useCanvasLoop(el, reduce, draw);
  return (
    <canvas
      ref={setEl}
      className="amb-layer"
      style={{ width: "100%", height: "100%" }}
    />
  );
}

type CoinSpec = {
  label: string;
  top: string;
  left: string;
  size: number;
  spin: number;
  float: number;
  depth: number;
  tone: "accent" | "gold" | "info";
  mobile?: boolean;
};

const FULL_COINS: CoinSpec[] = [
  { label: "MXN", top: "7%", left: "44%", size: 74, spin: 13, float: 8, depth: 1, tone: "gold" },
  { label: "USDC", top: "72%", left: "92%", size: 90, spin: 11, float: 9, depth: 0.8, tone: "info" },
  { label: "XLM", top: "88%", left: "4%", size: 58, spin: 9, float: 7, depth: 0.6, tone: "accent", mobile: true },
  { label: "M", top: "22%", left: "92%", size: 46, spin: 15, float: 6, depth: 0.45, tone: "accent" },
];
const CALM_COINS: CoinSpec[] = [
  { label: "M", top: "78%", left: "92%", size: 52, spin: 16, float: 9, depth: 0.5, tone: "accent" },
];

function Coin({ c }: { c: CoinSpec }) {
  const r = c.size / 2;
  const thick = Math.max(6, c.size * 0.1);
  const color = `var(--${c.tone})`;
  const segs = 12;
  const segW = (2 * Math.PI * r) / segs + 1;
  return (
    <div className="coin-scene float-y" style={{ width: c.size, height: c.size, ["--float" as string]: `${c.float}s` }}>
      <div className="coin" style={{ width: c.size, height: c.size, ["--spin" as string]: `${c.spin}s` }}>
        {[1, -1].map((side) => (
          <div
            key={side}
            className="coin-face"
            style={{
              transform: `${side < 0 ? "rotateY(180deg) " : ""}translateZ(${thick / 2}px)`,
              background: `radial-gradient(circle at 32% 28%, color-mix(in srgb, ${color} 55%, white), ${color} 55%, color-mix(in srgb, ${color} 60%, black))`,
              boxShadow: `inset 0 0 0 ${Math.max(2, c.size * 0.05)}px color-mix(in srgb, ${color} 70%, black), 0 0 30px color-mix(in srgb, ${color} 35%, transparent)`,
              color: "color-mix(in srgb, " + color + " 25%, black)",
              fontSize: c.size * (c.label.length > 3 ? 0.22 : 0.28),
            }}
          >
            {c.label}
          </div>
        ))}
        {Array.from({ length: segs }, (_, i) => (
          <span
            key={i}
            className="coin-edge"
            style={{
              width: segW,
              height: thick,
              marginLeft: -segW / 2,
              marginTop: -thick / 2,
              background: `color-mix(in srgb, ${color} 55%, black)`,
              transform: `rotateY(${(i * 360) / segs}deg) translateZ(${r - 1}px) rotateX(90deg)`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function ParallaxCoin({
  c,
  px,
  py,
  scroll,
}: {
  c: CoinSpec;
  px: MotionValue<number>;
  py: MotionValue<number>;
  scroll: MotionValue<number>;
}) {
  const x = useTransform(px, (v) => v * 36 * c.depth);
  const yPointer = useTransform(py, (v) => v * 26 * c.depth);
  const yScroll = useTransform(scroll, (v) => v * -260 * c.depth);
  const y = useTransform(() => yPointer.get() + yScroll.get());
  return (
    <motion.div
      className={`absolute ${c.mobile ? "" : "hidden xl:block"}`}
      style={{ top: c.top, left: c.left, x, y, opacity: 0.55 + c.depth * 0.35 }}
    >
      <Coin c={c} />
    </motion.div>
  );
}

export function AmbientBackground() {
  const pathname = usePathname();
  const full = pathname === "/";
  const reduce = useReducedMotion() ?? false;
  const [mobile, setMobile] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const u = () => setMobile(mq.matches);
    u();
    mq.addEventListener("change", u);
    return () => mq.removeEventListener("change", u);
  }, []);

  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const px = useSpring(rx, { stiffness: 40, damping: 18 });
  const py = useSpring(ry, { stiffness: 40, damping: 18 });
  useEffect(() => {
    if (reduce || !window.matchMedia("(pointer: fine)").matches) return;
    const on = (e: PointerEvent) => {
      rx.set((e.clientX / window.innerWidth - 0.5) * 2);
      ry.set((e.clientY / window.innerHeight - 0.5) * 2);
    };
    window.addEventListener("pointermove", on, { passive: true });
    return () => window.removeEventListener("pointermove", on);
  }, [reduce, rx, ry]);

  const { scrollYProgress } = useScroll();
  const scrollRaw = useSpring(scrollYProgress, { stiffness: 60, damping: 20 });
  const still = useMotionValue(0);
  const scroll = reduce ? still : scrollRaw;
  const auroraY = useTransform(scroll, [0, 1], [0, -180]);
  const terrainY = useTransform(scroll, [0, 1], [0, 120]);

  const coins = full ? FULL_COINS : CALM_COINS;

  return (
    <div aria-hidden className={`amb-root ${full ? "amb-full" : "amb-calm"}`}>
      {/* Capa lejana: aurora + retícula */}
      <motion.div className="amb-layer" style={{ y: auroraY }}>
        <div className="aurora" style={{ width: "46vw", height: "46vw", top: "-12vw", left: "-8vw", background: "var(--accent)" , opacity: full ? undefined : 0.25 }} />
        <div className="aurora" style={{ width: "38vw", height: "38vw", top: "4vw", right: "-10vw", background: "var(--info)", opacity: full ? 0.32 : 0.18 }} />
        {!mobile && (
          <div className="aurora" style={{ width: "30vw", height: "30vw", top: "60vh", left: "40vw", background: "var(--gold)", opacity: 0.14 }} />
        )}
      </motion.div>
      <div className="amb-grid" />

      {/* Capa media: terreno de ondas */}
      <motion.div className="amb-layer" style={{ y: terrainY }}>
        <WaveTerrain reduce={reduce} dense={full} px={px} py={py} />
      </motion.div>

      {/* Capa cercana: monedas 3D */}
      {!reduce &&
        coins
          .filter((c) => !mobile || c.mobile)
          .map((c) => <ParallaxCoin key={c.label + c.top} c={c} px={px} py={py} scroll={scroll} />)}

      <div className="amb-vignette" />
    </div>
  );
}
