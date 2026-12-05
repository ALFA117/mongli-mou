"use client";

import { useEffect, useRef } from "react";
import { iniciar } from "./controlador";
import { DIR, SCENES, SLIDES } from "./escenas";
import { CineFinal } from "./Final";

/* Recorrido cinematográfico: un SOLO canvas WebGL fijo detrás del contenido dibuja la escena activa
   (imagen + mapa de profundidad) con avance de cámara guiado por el scroll y disolvencia guiada por
   profundidad entre escenas. Los textos van en el flujo normal (una diapositiva por tarjeta) y
   aparecen con el mismo valor suavizado del scroll que mueve la cámara. En el mismo shader van los
   títulos grandes (pasan por detrás de lo cercano) y Mongli de plastilina en la portada, en «Mongli
   corta camino» y en Desarrolladores. Al final, Mongli en 3D. */

export function Recorrido() {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layers = useRef<HTMLDivElement>(null);
  const imgs = useRef<HTMLImageElement[]>([]);
  const dust = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const slides = useRef<HTMLElement[]>([]);
  const cards = useRef<HTMLElement[]>([]);
  const finale = useRef<HTMLElement>(null);
  const decoT = useRef<HTMLElement[]>([]);
  const decoM = useRef<(HTMLImageElement | undefined)[]>([]);

  useEffect(() => {
    const r = root.current;
    const st = stage.current;
    const cv = canvas.current;
    const ly = layers.current;
    const du = dust.current;
    const f = fx.current;
    const b = bar.current;
    const fi = finale.current;
    if (!r || !st || !cv || !ly || !du || !f || !b || !fi) return;
    return iniciar({
      root: r,
      stage: st,
      canvas: cv,
      layers: ly,
      imgs: imgs.current,
      dust: du,
      fx: f,
      bar: b,
      slides: slides.current,
      cards: cards.current,
      finale: fi,
      decoT: decoT.current,
      decoM: decoM.current,
    });
  }, []);

  return (
    <div ref={root} className="cine dark relative bg-[#0b0e0a] text-[#f4efe2]">
      {/* Escenario fijo: <img> de respaldo (la portada va en el HTML y se ve de inmediato; también sirve
          sin WebGL o si se pierde el contexto) + el canvas WebGL encima */}
      <div ref={stage} aria-hidden className="cine-stage">
        <div ref={layers} className="cine-layers">
          {SCENES.map((s, j) =>
            j === 0 ? (
              <picture key={s.id}>
                <source media="(orientation: portrait)" srcSet={`${DIR}/hero_m.webp`} />
                <img
                  ref={(n) => {
                    if (n) imgs.current[j] = n;
                  }}
                  src={`${DIR}/hero.webp`}
                  alt=""
                  fetchPriority="high"
                  decoding="async"
                  className="cine-layer"
                  style={{ opacity: 1 }}
                />
              </picture>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={s.id}
                ref={(n) => {
                  if (n) imgs.current[j] = n;
                }}
                alt=""
                decoding="async"
                className="cine-layer"
              />
            ),
          )}
        </div>
        {/* Respaldo de las capas 3D (sin WebGL o con el contexto perdido): título como texto y Mongli
            como <img>, estáticos. Con WebGL se ocultan: el shader los dibuja con oclusión. */}
        <div className="cine-deco">
          {SCENES.map((s, j) => (
            <div key={s.id}>
              <p
                ref={(n) => {
                  if (n) decoT.current[j] = n;
                }}
                className="cine-deco-title"
              >
                {s.rotulo.palabra}
              </p>
              {s.mongli && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={(n) => {
                    if (n) decoM.current[j] = n;
                  }}
                  alt=""
                  decoding="async"
                  className="cine-deco-mono"
                />
              )}
            </div>
          ))}
        </div>
        <canvas ref={canvas} className="cine-canvas" />
        <div className="cine-shade" />
      </div>

      {/* Efectos: barra de progreso, polvo de luciérnagas, viñeta y grano */}
      <div ref={bar} aria-hidden className="fixed left-0 top-0 z-[100] h-[3px] w-full origin-left scale-x-0 bg-banana" />
      <div ref={fx} aria-hidden>
        <canvas ref={dust} className="cine-dust" />
        <div className="cine-vignette" />
        <svg className="cine-grain pointer-events-none fixed -inset-1/2 z-[90] h-[200%] w-[200%] opacity-[0.08] mix-blend-overlay">
          <filter id="cine-grano">
            <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#cine-grano)" />
        </svg>
      </div>

      {/* Diapositivas en el flujo normal del documento */}
      <div className="relative z-[1]">
        {SLIDES.map((sl, i) => {
          const scene = SCENES[sl.scene];
          const setSlide = (n: HTMLElement | null) => {
            if (n) slides.current[i] = n;
          };
          const setCard = (n: HTMLElement | null) => {
            if (n) cards.current[i] = n;
          };
          if (!sl.card) {
            return (
              <section key="hero" ref={setSlide} className="cine-slide cine-slide-hero" aria-labelledby="cine-titulo">
                <div ref={setCard} className="cine-hero-copy mx-auto w-full max-w-6xl">
                  <p className="cine-kicker">Mongli.mou · Un recorrido</p>
                  <h1 id="cine-titulo" className="cine-title mt-4 max-w-[15ch]">
                    {"Del peso a la red, sin trepar".split(" ").map((w, k) => (
                      <span key={k} className="cine-word" style={{ animationDelay: `${0.25 + k * 0.07}s` }}>
                        {w}
                      </span>
                    ))}
                    <span className="cine-word serif-accent text-banana" style={{ animationDelay: "0.75s" }}>
                      lianas.
                    </span>
                  </h1>
                  <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-[#d9d4c4]">
                    Seis escenas de la selva para contar qué hace Mongli.mou. Al final te espera el mono.
                  </p>
                  <p className="sr-only">Escena: {scene.alt}.</p>
                </div>
                <p aria-hidden className="cine-hint absolute bottom-6 left-1/2 font-mono text-[12px] tracking-[0.25em] text-[#bdb7a6]">
                  DESLIZA
                </p>
              </section>
            );
          }
          const c = sl.card;
          return (
            <section key={`${scene.id}-${i}`} ref={setSlide} className={`cine-slide cine-slide-${c.pos}`} aria-label={c.titulo}>
              <div ref={setCard} className="cine-card">
                {sl.first && <p className="sr-only">Escena: {scene.alt}.</p>}
                <p className="cine-kicker">{c.kicker}</p>
                <h2 className="cine-card-title">{c.titulo}</h2>
                <p className="text-[16px] leading-relaxed text-[#d9d4c4]">{c.texto}</p>
              </div>
            </section>
          );
        })}
        <CineFinal ref={finale} />
      </div>
    </div>
  );
}
