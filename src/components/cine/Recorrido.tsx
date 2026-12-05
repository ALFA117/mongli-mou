"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MonkeyMark } from "@/components/brand/Logo";

/* Recorrido cinematográfico: imágenes generadas en local (FLUX.2 Klein), con su mapa de profundidad
   (Depth Anything V2) y movimientos de cámara 2.5D convertidos en secuencias de cuadros que avanzan
   con el scroll. Al final aparece Mongli en 3D. Sin librerías extra: sticky + requestAnimationFrame. */

const MonkeyScene = dynamic(() => import("@/components/hero/MonkeyScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <MonkeyMark className="size-40 opacity-80" />
    </div>
  ),
});

type Card = { en: number; hasta: number; pos: "izq" | "der" | "centro"; kicker: string; titulo: string; texto: string };
type Scene = { id: string; cuadros: number; cuadrosMovil: number; alto: string; tinte: string; alt: string; tarjetas: Card[] };

const HERO = {
  imagen: "/cine/hero.webp",
  profundidad: "/cine/hero_depth.png",
  fuerza: 0.035,
};

const SCENES: Scene[] = [
  {
    id: "e1",
    cuadros: 96,
    cuadrosMovil: 72,
    alto: "320vh",
    tinte: "#2f4a2a",
    alt: "Lianas viejas y cadenas oxidadas en una selva oscura",
    tarjetas: [
      { en: 0.08, hasta: 0.46, pos: "izq", kicker: "01 · Hoy", titulo: "Mover pesos todavía es trepar lianas viejas.", texto: "Intermediarios, horarios bancarios y comisiones que nadie te explica antes de pagar." },
      { en: 0.54, hasta: 0.93, pos: "der", kicker: "La idea", titulo: "Mongli corta camino.", texto: "Una API para verificar, abrir wallets y convertir pesos sobre Stellar, con precios públicos en pesos." },
    ],
  },
  {
    id: "e2",
    cuadros: 96,
    cuadrosMovil: 72,
    alto: "330vh",
    tinte: "#ffd23f",
    alt: "Huella de mano de mono sobre musgo en una losa antigua con glifos que brillan",
    tarjetas: [
      { en: 0.08, hasta: 0.46, pos: "izq", kicker: "02 · Verificación · En vivo", titulo: "Primero, saber quién es quién.", texto: "CLABE con su banco, RFC, CURP, correo y direcciones de Stellar, validados en milisegundos por la API real." },
      { en: 0.54, hasta: 0.93, pos: "der", kicker: "Wallets · Testnet", titulo: "Tu huella es la llave.", texto: "Wallets con passkey: la firma vive en tu dispositivo, sin frases semilla. Ya funcionan en la testnet de Stellar." },
    ],
  },
  {
    id: "e3",
    cuadros: 64,
    cuadrosMovil: 72,
    alto: "340vh",
    tinte: "#e0a458",
    alt: "Puente colgante de cuerda que cruza un cañón con neblina al atardecer",
    tarjetas: [
      { en: 0.08, hasta: 0.46, pos: "izq", kicker: "03 · Rampas", titulo: "Un puente de pesos a dólares digitales.", texto: "Cotización real de MXN a USDC o XLM, válida 2 minutos, con cada comisión a la vista." },
      { en: 0.54, hasta: 0.93, pos: "der", kicker: "Beta · Simulado", titulo: "Ida y vuelta.", texto: "Depósito por SPEI y retiro a tu CLABE. Hoy el pago es simulado; conectar el sandbox de Etherfuse es el siguiente paso." },
    ],
  },
  {
    id: "e4",
    cuadros: 64,
    cuadrosMovil: 72,
    alto: "320vh",
    tinte: "#3b4a7a",
    alt: "Cielo estrellado sobre la selva con luciérnagas unidas como una constelación",
    tarjetas: [
      { en: 0.08, hasta: 0.46, pos: "izq", kicker: "04 · Red Stellar", titulo: "Una red que cierra cada 5 segundos.", texto: "Comisión base de 0.00001 XLM por operación y USDC emitido de forma nativa." },
      { en: 0.54, hasta: 0.93, pos: "der", kicker: "En vivo", titulo: "La vemos latir.", texto: "Nuestra página de estado consulta mainnet y testnet en cada revisión, con su latencia real." },
    ],
  },
  {
    id: "e5",
    cuadros: 96,
    cuadrosMovil: 72,
    alto: "330vh",
    tinte: "#ffd23f",
    alt: "Racimo de bananas maduras que brillan al amanecer entre hojas grandes",
    tarjetas: [
      { en: 0.08, hasta: 0.46, pos: "izq", kicker: "05 · Desarrolladores", titulo: "Un racimo de herramientas.", texto: "Llaves sk_test al instante, webhooks firmados con el estándar Standard Webhooks y especificación OpenAPI 3.1." },
      { en: 0.54, hasta: 0.93, pos: "der", kicker: "Garantías", titulo: "Cada peso tiene que cuadrar.", texto: "Ledger de doble partida, idempotencia y transiciones de estado validadas en la base. Conectarla en producción viene después." },
    ],
  },
];

const pad = (i: number) => String(i).padStart(4, "0");

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const r = Math.max(w / img.width, h / img.height);
  const iw = img.width * r;
  const ih = img.height * r;
  ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
}

function fit(cv: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = cv.getBoundingClientRect();
  const w = Math.round(r.width * dpr);
  const h = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
}

/* Avance 0..1 de una sección alta con su contenido pegado (sticky). */
function progressOf(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const total = r.height - window.innerHeight;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, -r.top / total));
}

/* ---------------- Hero: paralaje 2.5D en WebGL (imagen + profundidad) ---------------- */
function CineHero() {
  const ref = useRef<HTMLCanvasElement>(null);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const sec = section.current;
    if (!cv || !sec) return;
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = cv.getContext("webgl", { premultipliedAlpha: false });
    let raf = 0;
    let alive = true;
    const cleanups: (() => void)[] = [];
    const load = (src: string) =>
      new Promise<HTMLImageElement>((ok, bad) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = bad;
        i.src = src;
      });

    Promise.all([load(HERO.imagen), load(HERO.profundidad)])
      .then(([img, dep]) => {
        if (!alive) return;
        if (!gl) {
          const c2 = cv.getContext("2d");
          fit(cv);
          if (c2) cover(c2, img, cv.width, cv.height);
          return;
        }
        const vs = "attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;uv.y=1.-uv.y;gl_Position=vec4(p,0,1);}";
        const fs =
          "precision mediump float;varying vec2 uv;uniform sampler2D img,dep;uniform vec2 m,esc;uniform float z,f;" +
          "void main(){vec2 c=(uv-.5)*esc/z+.5;float d=texture2D(dep,c).r;vec2 o=c+m*f*(d-.35);gl_FragColor=texture2D(img,o);}";
        const sh = (t: number, src: string) => {
          const x = gl.createShader(t)!;
          gl.shaderSource(x, src);
          gl.compileShader(x);
          return x;
        };
        const pr = gl.createProgram()!;
        gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs));
        gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(pr);
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const lp = gl.getAttribLocation(pr, "p");
        gl.enableVertexAttribArray(lp);
        gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 0, 0);
        [img, dep].forEach((im, k) => {
          const t = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + k);
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        });
        const U = (n: string) => gl.getUniformLocation(pr, n);
        gl.uniform1i(U("img"), 0);
        gl.uniform1i(U("dep"), 1);
        let mx = 0,
          my = 0,
          tx = 0,
          ty = 0;
        const onMove = (e: PointerEvent) => {
          tx = (e.clientX / window.innerWidth - 0.5) * 2;
          ty = (e.clientY / window.innerHeight - 0.5) * 2;
        };
        const onTilt = (e: DeviceOrientationEvent) => {
          if (e.gamma != null && e.beta != null) {
            tx = Math.max(-1, Math.min(1, e.gamma / 30));
            ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
          }
        };
        const size = () => {
          fit(cv);
          gl.viewport(0, 0, cv.width, cv.height);
          const ra = cv.width / cv.height;
          const ri = img.width / img.height;
          gl.uniform2f(U("esc"), ra > ri ? 1 : ra / ri, ra > ri ? ri / ra : 1);
        };
        size();
        window.addEventListener("resize", size);
        cleanups.push(() => window.removeEventListener("resize", size));
        if (!quiet) {
          window.addEventListener("pointermove", onMove, { passive: true });
          window.addEventListener("deviceorientation", onTilt);
          cleanups.push(() => window.removeEventListener("pointermove", onMove));
          cleanups.push(() => window.removeEventListener("deviceorientation", onTilt));
        }
        const loop = () => {
          if (!alive) return;
          mx += (tx - mx) * 0.06;
          my += (ty - my) * 0.06;
          const r = sec.getBoundingClientRect();
          const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
          gl.uniform2f(U("m"), quiet ? 0 : -mx, quiet ? 0 : -my);
          gl.uniform1f(U("z"), quiet ? 1.06 : 1.06 + p * 0.22);
          gl.uniform1f(U("f"), HERO.fuerza);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          if (r.bottom > 0 && !document.hidden) raf = requestAnimationFrame(loop);
          else raf = window.setTimeout(() => requestAnimationFrame(loop), 250) as unknown as number;
        };
        loop();
      })
      .catch(() => {});

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(raf);
      cleanups.forEach((f) => f());
    };
  }, []);

  return (
    <section ref={section} className="cine-hero relative -mt-[76px] h-[100svh] min-h-[560px] overflow-hidden bg-[#0b0e0a]">
      <canvas ref={ref} aria-hidden className="absolute inset-0 size-full" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,.45),transparent_30%,transparent_45%,rgba(11,14,10,.92))]" />
      <div className="absolute inset-x-0 bottom-[12vh] z-[2] mx-auto max-w-6xl px-5 sm:px-6">
        <p className="cine-kicker">Mongli.mou · Un recorrido</p>
        <h1 className="cine-title mt-4 max-w-[15ch]">
          {"Del peso a la red, sin trepar".split(" ").map((w, i) => (
            <span key={i} className="cine-word" style={{ animationDelay: `${0.25 + i * 0.07}s` }}>
              {w}
            </span>
          ))}
          <span className="cine-word serif-accent text-banana" style={{ animationDelay: "0.75s" }}>
            lianas.
          </span>
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-[#d9d4c4]">
          Cinco escenas de la selva para contar qué hace Mongli.mou. Al final te espera el mono.
        </p>
      </div>
      <p aria-hidden className="cine-hint absolute bottom-6 left-1/2 z-[2] -translate-x-1/2 font-mono text-[12px] tracking-[0.25em] text-[#bdb7a6]">
        DESLIZA
      </p>
    </section>
  );
}

/* ---------------- Escena: secuencia de cuadros que avanza con el scroll ---------------- */
function CineScene({ s, n }: { s: Scene; n: number }) {
  const sec = useRef<HTMLElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<boolean[]>(() => s.tarjetas.map(() => false));

  useEffect(() => {
    const el = sec.current;
    const canvas = cv.current;
    const fd = fade.current;
    if (!el || !canvas || !fd) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 700px)").matches;
    const total = mobile ? s.cuadrosMovil : s.cuadros;
    const folder = `/cine/${s.id}${mobile ? "_movil" : ""}`;
    const imgs: (HTMLImageElement | undefined)[] = new Array(total);
    let current = 0;
    let alive = true;
    let last: boolean[] = s.tarjetas.map(() => false);

    const paint = (i: number) => {
      let k = i;
      while (k > 0 && !imgs[k]) k--;
      const im = imgs[k];
      if (!im) return;
      fit(canvas);
      cover(ctx, im, canvas.width, canvas.height);
    };
    const load = (i: number) =>
      new Promise<void>((ok) => {
        const im = new Image();
        im.decoding = "async";
        im.onload = () => {
          imgs[i] = im;
          if (alive && Math.abs(i - current) <= 8) paint(current);
          ok();
        };
        im.onerror = () => ok();
        im.src = `${folder}/${pad(i)}.webp`;
      });
    // carga progresiva: 1 de cada 8, luego 1 de cada 4, 2 y el resto
    const order: number[] = [];
    const seen = new Set<number>();
    for (const step of quiet ? [total] : [8, 4, 2, 1]) {
      for (let i = 0; i < total; i += step) {
        if (seen.has(i)) continue;
        seen.add(i);
        order.push(i);
      }
    }
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      (async () => {
        for (let k = 0; k < order.length && alive; k += 6) await Promise.all(order.slice(k, k + 6).map(load));
      })();
    };
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting) {
          start();
          io.disconnect();
        }
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(el);
    if (n === 0) start();

    let ticking = false;
    const update = () => {
      ticking = false;
      if (!alive) return;
      const p = progressOf(el);
      const i = Math.min(total - 1, Math.round((quiet ? 0 : p) * (total - 1)));
      if (i !== current) {
        current = i;
        paint(i);
      }
      // corte de cine: fundido a negro al entrar y al salir
      fd.style.opacity = String(Math.max(0, (p - 0.9) / 0.1, n > 0 ? (0.06 - p) / 0.06 : 0) * 0.9);
      const now = s.tarjetas.map((t) => (quiet ? p >= t.en - 0.05 && p <= t.hasta : p >= t.en && p <= t.hasta));
      if (now.some((v, k) => v !== last[k])) {
        last = now;
        setVisible(now);
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    const onResize = () => {
      paint(current);
      onScroll();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    update();
    return () => {
      alive = false;
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [s, n]);

  return (
    <section ref={sec} className="relative" style={{ height: s.alto }} aria-label={s.tarjetas[0]?.titulo}>
      <div className="sticky top-0 h-[100svh] overflow-hidden bg-[#0b0e0a]">
        <canvas ref={cv} role="img" aria-label={s.alt} className="absolute inset-0 size-full" />
        <div aria-hidden className="pointer-events-none absolute inset-0 opacity-40 mix-blend-soft-light" style={{ background: s.tinte }} />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,.4),transparent_35%,transparent_55%,rgba(0,0,0,.65))]" />
        <div ref={fade} aria-hidden className="pointer-events-none absolute inset-0 bg-[#0b0e0a] opacity-0" />
        {s.tarjetas.map((t, k) => (
          <div key={t.titulo} className={`cine-card cine-${t.pos}`} data-on={visible[k] ? "1" : "0"} aria-hidden={!visible[k]}>
            <p className="cine-kicker">{t.kicker}</p>
            <h2 className="cine-card-title">{t.titulo}</h2>
            <p className="text-[16px] leading-relaxed text-[#d9d4c4]">{t.texto}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------------- Cierre: Mongli en 3D ---------------- */
function CineFinale() {
  const ref = useRef<HTMLElement>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es[0].isIntersecting) {
          setShow(true);
          io.disconnect();
        }
      },
      { rootMargin: "60% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section ref={ref} className="relative overflow-hidden bg-[#0b0e0a] pb-24 pt-10 text-center">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-full bg-[radial-gradient(50%_45%_at_50%_38%,rgba(255,210,63,.16),transparent_70%)]" />
      <div className="relative mx-auto h-[min(62vh,560px)] w-full max-w-3xl">{show && <MonkeyScene bananas={5} />}</div>
      <div className="relative mx-auto max-w-2xl px-5">
        <p className="cine-kicker">Fin del recorrido</p>
        <h2 className="cine-title mx-auto mt-4 max-w-[16ch] text-[clamp(2.2rem,6vw,4.4rem)]">
          Hola, soy <span className="serif-accent text-banana">Mongli.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-[#d9d4c4]">
          La infraestructura de pesos para tu app. Mueve el cursor o el dedo: te sigo con la mirada.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/desarrolladores" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-banana px-6 font-medium text-[#1a1405] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-banana">
            Probar la API <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link href="/" className="inline-flex min-h-12 items-center rounded-full border border-white/25 px-6 font-medium text-[#f4efe2] transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-banana">
            Volver al inicio
          </Link>
        </div>
        <p className="mt-10 font-mono text-[12px] text-[#9d988a]">
          Imágenes generadas en local con FLUX.2 Klein · profundidad con Depth Anything V2 · cámara 2.5D
        </p>
      </div>
    </section>
  );
}

/* ---------------- Efectos globales: barra, polvo de luciérnagas, viñeta y grano ---------------- */
function CineFx() {
  const bar = useRef<HTMLDivElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 700px)").matches;
    const b = bar.current;
    const cv = dust.current;
    let raf = 0;
    let alive = true;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (b) b.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    let resize = () => {};
    if (cv && !quiet) {
      const ctx = cv.getContext("2d")!;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      resize = () => {
        cv.width = window.innerWidth * dpr;
        cv.height = window.innerHeight * dpr;
      };
      resize();
      window.addEventListener("resize", resize);
      const N = mobile ? 26 : 56;
      // posiciones fijas por índice (sin Math.random en render): pseudoaleatorio determinista
      const rnd = (i: number, k: number) => {
        const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
        return x - Math.floor(x);
      };
      const ps = Array.from({ length: N }, (_, i) => ({ x: rnd(i, 1), y: rnd(i, 2), z: rnd(i, 3), v: 0.2 + rnd(i, 4) * 0.6 }));
      let lastY = window.scrollY;
      const loop = () => {
        if (!alive) return;
        const dv = (window.scrollY - lastY) / window.innerHeight;
        lastY = window.scrollY;
        ctx.clearRect(0, 0, cv.width, cv.height);
        const t = performance.now();
        for (const p of ps) {
          p.y -= 0.0004 * p.v + dv * p.z * 0.6;
          p.x += Math.sin(t / 3000 + p.z * 9) * 0.0002;
          if (p.y < -0.02) p.y = 1.02;
          if (p.y > 1.02) p.y = -0.02;
          const glow = 0.1 + p.z * 0.35 * (0.6 + 0.4 * Math.sin(t / 700 + p.z * 20));
          ctx.beginPath();
          ctx.arc(p.x * cv.width, p.y * cv.height, (0.7 + p.z * 1.9) * dpr, 0, 7);
          ctx.fillStyle = `rgba(255,214,90,${glow})`;
          ctx.fill();
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    }
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <>
      <div ref={bar} aria-hidden className="fixed left-0 top-0 z-[100] h-[3px] w-full origin-left scale-x-0 bg-banana" />
      <canvas ref={dust} aria-hidden className="pointer-events-none fixed inset-0 z-[70] size-full" />
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[80] bg-[radial-gradient(120%_90%_at_50%_50%,transparent_55%,rgba(0,0,0,.55)_100%)]" />
      <svg aria-hidden className="cine-grain pointer-events-none fixed -inset-1/2 z-[90] h-[200%] w-[200%] opacity-[0.08] mix-blend-overlay">
        <filter id="cine-grano">
          <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#cine-grano)" />
      </svg>
    </>
  );
}

export function Recorrido() {
  return (
    <div className="cine dark relative bg-[#0b0e0a] text-[#f4efe2]">
      <CineFx />
      <CineHero />
      {SCENES.map((s, n) => (
        <CineScene key={s.id} s={s} n={n} />
      ))}
      <CineFinale />
    </div>
  );
}
