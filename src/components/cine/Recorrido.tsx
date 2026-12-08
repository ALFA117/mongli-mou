"use client";

import { useEffect, useRef } from "react";
import { iniciar } from "./controlador";
import { CARDS, SCENES, urlImg } from "./escenas";
import { CineFinal } from "./Final";

/* Recorrido cinematográfico: un SOLO canvas WebGL fijo detrás del contenido dibuja la escena activa
   (imagen + mapa de profundidad) con avance de cámara guiado por el scroll y disolvencia guiada por
   profundidad entre escenas. Cada escena mide lo mismo en el scroll (bloques .cine-escena vacíos);
   los textos viven en una capa sticky y aparecen con el mismo valor suavizado del scroll que mueve
   la cámara. En el mismo shader van los títulos grandes (pasan por detrás de lo cercano) y Mongli de
   plastilina en la portada, en «Mongli corta camino» y en Desarrolladores. Al final, Mongli en 3D. */

export function Recorrido() {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layers = useRef<HTMLDivElement>(null);
  const imgs = useRef<HTMLImageElement[]>([]);
  const dust = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const escenas = useRef<HTMLElement[]>([]);
  const hero = useRef<HTMLDivElement>(null);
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
    const h = hero.current;
    const fi = finale.current;
    if (!r || !st || !cv || !ly || !du || !f || !b || !h || !fi) return;
    return iniciar({
      root: r,
      stage: st,
      canvas: cv,
      layers: ly,
      imgs: imgs.current,
      dust: du,
      fx: f,
      bar: b,
      escenas: escenas.current,
      hero: h,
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
              // Mismas URL que el motor (caché inmutable, una sola descarga): v1456 en vertical y h2560 en horizontal.
              <picture key={s.id}>
                <source media="(orientation: portrait)" srcSet={urlImg("hero", "v1456")} />
                <img
                  ref={(n) => {
                    if (n) imgs.current[j] = n;
                  }}
                  src={urlImg("hero", "h2560")}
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
        {/* Respaldo de las capas 3D (sin WebGL o con el contexto perdido): título como texto (entra letra
            por letra) y Mongli como <img>. Con WebGL se ocultan: el shader los dibuja con oclusión. */}
        <div className="cine-deco">
          {SCENES.map((s, j) => (
            <div key={s.id}>
              <p
                ref={(n) => {
                  if (n) decoT.current[j] = n;
                }}
                className="cine-deco-title"
              >
                {[...s.rotulo.palabra].map((ch, k) =>
                  ch === " " ? (
                    <span key={k}>{" "}</span>
                  ) : (
                    <span key={k} data-letra="" className="cine-letra">
                      {ch}
                    </span>
                  ),
                )}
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

      {/* Efectos: barra de progreso, polvo de luciérnagas (con bokeh cercano), viñeta y grano. El grano
          SVG solo se ve en modo CSS: con WebGL al frente lo dibuja el shader (sin capa a pantalla
          completa con mix-blend-overlay). */}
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

      {/* Pista: una capa sticky con los textos (portada + tarjetas de cada escena) y, debajo, un bloque
          vacío por escena que da el largo del scroll. Todas las escenas miden lo mismo (--cine-L). */}
      <div className="cine-pista relative z-[1]">
        <div className="cine-fija">
          <section className="cine-capa cine-capa-hero" aria-labelledby="cine-titulo">
            <div ref={hero} className="cine-hero">
              <div className="cine-hero-copy mx-auto w-full max-w-6xl">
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
                <p className="-ml-3 mt-4 w-fit max-w-xl rounded-xl bg-[rgba(11,14,10,0.42)] px-3 py-1.5 text-[17px] leading-relaxed text-[#f4efe1] backdrop-blur-[3px] [text-shadow:0_1px_2px_rgba(0,0,0,0.6)]">
                  Seis escenas de la selva para contar qué hace Mongli.mou. Al final te espera el mono.
                </p>
                <p className="sr-only">Escena: {SCENES[0].alt}.</p>
              </div>
              <p aria-hidden className="cine-hint absolute bottom-6 left-1/2 font-mono text-[12px] tracking-[0.25em] text-[#bdb7a6]">
                DESLIZA
              </p>
            </div>
          </section>
          {SCENES.slice(1).map((scene) => (
            <section key={scene.id} className="cine-capa" aria-label={scene.alt}>
              {CARDS.map((c, i) =>
                SCENES[c.scene] !== scene ? null : (
                  <div
                    key={i}
                    ref={(n) => {
                      if (n) cards.current[i] = n;
                    }}
                    className="cine-card"
                    data-pos={c.card.pos}
                  >
                    {c.k === 0 && <p className="sr-only">Escena: {scene.alt}.</p>}
                    <p className="cine-kicker">{c.card.kicker}</p>
                    <h2 className="cine-card-title">{c.card.titulo}</h2>
                    <p className="text-[16px] leading-relaxed text-[#d9d4c4]">{c.card.texto}</p>
                  </div>
                ),
              )}
            </section>
          ))}
        </div>
        {SCENES.map((s, j) => (
          <div
            key={s.id}
            ref={(n) => {
              if (n) escenas.current[j] = n;
            }}
            aria-hidden
            className="cine-escena"
            data-escena={j}
          />
        ))}
        {/* El final va dentro de la pista: la capa sticky (ya vacía) no sube encima del escenario
            mientras el final entra. */}
        <CineFinal ref={finale} />
      </div>
    </div>
  );
}
