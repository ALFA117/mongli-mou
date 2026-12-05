"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";

export type NavItem = { id: string; label: string; method?: string; badge?: "live" | "beta" };
export type NavSection = { title: string; items: NavItem[] };

function useScrollSpy(key: string) {
  const [active, setActive] = useState(key.split("|")[0] ?? "");
  useEffect(() => {
    const ids = key.split("|");
    let frame = 0;
    const update = () => {
      frame = 0;
      // Franja de lectura: bajo la barra principal (y el selector en móvil).
      const line = window.innerWidth >= 1024 ? 120 : 180;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      // Al llegar al final de la página, la última sección gana.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = ids[ids.length - 1];
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return [active, setActive] as const;
}

function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  history.replaceState(null, "", `#${id}`);
}

const METHOD_TONE: Record<string, string> = {
  GET: "text-leaf-fg",
  POST: "text-banana-fg",
  PUT: "text-info",
  DELETE: "text-danger",
};

export function DocsNav({ sections }: { sections: NavSection[] }) {
  const [active, setActive] = useScrollSpy(sections.flatMap((s) => s.items.map((i) => i.id)).join("|"));

  return (
    <>
      {/* Móvil y tableta: selector fijo bajo la barra principal */}
      <div className="sticky top-[4.75rem] z-30 -mx-5 mb-6 border-y border-line bg-bg/85 px-5 py-2 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:hidden">
        <label htmlFor="docs-jump" className="sr-only">
          Ir a la sección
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
        aria-label="Índice de la documentación"
        className="code-scroll sticky top-24 hidden max-h-[calc(100dvh-7rem)] overflow-y-auto pb-8 pr-2 lg:block"
      >
        {sections.map((s) => (
          <div key={s.title} className="mb-6">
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
                      className={`relative flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors ${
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
                        <span className={`relative w-9 shrink-0 font-mono text-[10px] font-bold ${METHOD_TONE[i.method] ?? "text-muted"}`}>
                          {i.method}
                        </span>
                      )}
                      <span className="relative min-w-0 flex-1 truncate">{i.label}</span>
                      {i.badge === "live" && (
                        <span className="relative size-1.5 shrink-0 rounded-full bg-leaf" title="En vivo">
                          <span className="sr-only">(en vivo)</span>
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
