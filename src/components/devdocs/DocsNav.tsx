"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { useLang } from "@/components/i18n/Idioma";

export type NavItem = { id: string; label: string; method?: string; badge?: "live" | "beta" };
export type NavSection = { title: string; items: NavItem[] };

/* Sección activa: la que cruza la línea de lectura (bajo la barra principal, y el selector en móvil).
   Con IntersectionObserver sobre una franja de 1 px en esa línea: sin getBoundingClientRect en cada
   cuadro de scroll. Al llegar al final de la página gana la última sección EN LA PÁGINA (no la última del índice:
   «SDK» va 8.º en el índice pero al final de la página). */
function enOrdenDePagina(ids: string[]) {
  return ids
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => el !== null)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map((el) => el.id);
}

function useScrollSpy(key: string) {
  const [active, setActive] = useState(key.split("|")[0] ?? "");
  useEffect(() => {
    const ids = enOrdenDePagina(key.split("|"));
    if (!ids.length) return;
    const cruzan = new Set<string>();
    let cruce = ids[0];
    let alFinal = false;
    let io: IntersectionObserver | null = null;
    let frame = 0;
    const elegir = () => setActive(alFinal ? ids[ids.length - 1] : cruce);
    const crear = () => {
      io?.disconnect();
      cruzan.clear();
      const line = window.innerWidth >= 1024 ? 150 : 180; // un poco debajo del margen de ancla (scroll-mt-36 = 144 px)
      const abajo = Math.max(0, window.innerHeight - line - 1);
      io = new IntersectionObserver(
        (es) => {
          for (const e of es) {
            const id = e.target.id;
            if (e.isIntersecting) cruzan.add(id);
            else {
              cruzan.delete(id);
              // arriba de la primera sección: la primera
              if (id === ids[0] && e.boundingClientRect.top > line) cruce = ids[0];
            }
          }
          for (let i = ids.length - 1; i >= 0; i--) {
            if (cruzan.has(ids[i])) {
              cruce = ids[i];
              break;
            }
          }
          elegir();
        },
        { rootMargin: `-${line}px 0px -${abajo}px 0px` },
      );
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) io.observe(el);
      }
    };
    const revisarFinal = () => {
      frame = 0;
      const f = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (f !== alFinal) {
        alFinal = f;
        elegir();
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(revisarFinal);
    };
    const onResize = () => {
      crear();
      onScroll();
    };
    crear();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      io?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return [active, setActive] as const;
}

/* Después de saltar, vuelve a alinear el destino hasta que la página deje de moverse (fuentes, código que se
   colorea, pestañas que hidratan). Se detiene si la persona toca, gira la rueda o usa el teclado. */
let alineando = 0;
function alinear(id: string) {
  cancelAnimationFrame(alineando);
  const inicio = performance.now();
  let quieto = 0;
  let antes = NaN;
  const parar = () => {
    cancelAnimationFrame(alineando);
    quitar();
  };
  const quitar = () => {
    for (const ev of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(ev, parar);
  };
  for (const ev of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(ev, parar, { passive: true, once: true });
  const paso = () => {
    const el = document.getElementById(id);
    if (!el || performance.now() - inicio > 4000) return quitar();
    const top = el.getBoundingClientRect().top;
    const meta = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    const alFinal = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    // Mientras dura el scroll suave, top cambia en cada cuadro: solo se corrige cuando ya se detuvo.
    if (Math.abs(top - antes) < 0.5) {
      if (Math.abs(top - meta) > 2 && !(alFinal && top > meta)) {
        window.scrollBy({ top: top - meta, behavior: "auto" });
        quieto = 0;
      } else if (++quieto >= 20) return quitar();
    }
    antes = top;
    alineando = requestAnimationFrame(paso);
  };
  alineando = requestAnimationFrame(paso);
}

function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
  alinear(id);
}

const TEXTOS = {
  es: { ir: "Ir a la sección", indice: "Índice de la documentación", vivo: "En vivo", vivoSr: "(en vivo)" },
  en: { ir: "Jump to section", indice: "Documentation index", vivo: "Live", vivoSr: "(live)" },
} as const;

const METHOD_TONE: Record<string, string> = {
  GET: "text-leaf-fg",
  POST: "text-banana-fg",
  PUT: "text-info",
  DELETE: "text-danger",
};

export function DocsNav({ sections }: { sections: NavSection[] }) {
  const x = TEXTOS[useLang()];
  const [active, setActive] = useScrollSpy(sections.flatMap((s) => s.items.map((i) => i.id)).join("|"));

  // Al abrir la página con #ancla (por ejemplo /desarrolladores#sdk), el navegador salta antes de que todo tome su
  // altura final: se vuelve a alinear hasta que se estabilice.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id && document.getElementById(id)) alinear(id);
    return () => cancelAnimationFrame(alineando);
  }, []);

  return (
    <>
      {/* Móvil y tableta: selector fijo bajo la barra principal */}
      <div className="sticky top-[4.75rem] z-30 -mx-5 mb-6 border-y border-line bg-bg/85 px-5 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:hidden">
        <label htmlFor="docs-jump" className="sr-only">
          {x.ir}
        </label>
        <select
          id="docs-jump"
          value={active}
          onChange={(e) => {
            setActive(e.target.value);
            goTo(e.target.value);
          }}
          className="min-h-11 w-full cursor-pointer rounded-xl border border-line-strong bg-surface-2 px-4 text-[15px] font-medium text-ink outline-none focus:border-accent"
        >
          {sections.map((s) => (
            <optgroup key={s.title} label={s.title}>
              {s.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.method ? `${i.method} · ` : ""}
                  {i.label}
                  {i.badge === "beta" ? " (beta)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Escritorio: índice fijo con scroll-spy */}
      <nav
        aria-label={x.indice}
        /* Fondo propio (del color de la página): las bananas decorativas del fondo animado no pasan por detrás
           del texto del índice. */
        className="code-scroll sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-2xl bg-bg/90 pb-8 pr-2 backdrop-blur-md lg:block"
      >
        {sections.map((s) => (
          <div key={s.title} className="mb-5">
            <p className="text-eyebrow mb-2 px-3 text-subtle">{s.title}</p>
            <ul className="space-y-0.5">
              {s.items.map((i) => {
                const on = i.id === active;
                return (
                  <li key={i.id}>
                    <a
                      href={`#${i.id}`}
                      aria-current={on ? "location" : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        setActive(i.id);
                        goTo(i.id);
                      }}
                      className={`relative flex min-h-9 items-center gap-2 rounded-lg px-3 py-1 text-sm transition-colors ${
                        on ? "text-ink" : "text-muted hover:text-ink"
                      }`}
                    >
                      {on && (
                        <motion.span
                          layoutId="docs-nav-pill"
                          className="absolute inset-0 rounded-lg bg-surface-2"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      {on && (
                        <motion.span
                          layoutId="docs-nav-bar"
                          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-banana"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                        />
                      )}
                      {i.method && (
                        <span className={`relative w-10 shrink-0 font-mono text-xs font-bold ${METHOD_TONE[i.method] ?? "text-muted"}`}>
                          {i.method}
                        </span>
                      )}
                      {/* Sin recorte: las etiquetas largas (más en español) bajan a un segundo renglón. */}
                      <span className="relative min-w-0 flex-1 leading-snug">{i.label}</span>
                      {i.badge === "live" && (
                        <span className="relative size-1.5 shrink-0 rounded-full bg-leaf" title={x.vivo}>
                          <span className="sr-only">{x.vivoSr}</span>
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
