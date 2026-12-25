"use client";

import { useRutaActual, usePathnamePublico } from "@/components/i18n/Idioma";
import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { HTML_LANG, otroIdioma, partirRuta, ruta } from "@/lib/i18n";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

/* wide: en la barra de escritorio solo caben desde xl (1280 px); en el menú móvil siempre aparecen.
   Las rutas son las públicas en inglés; en español se les pone /es delante con ruta(). */
const LINKS: { href: string; es: string; en: string; wide?: boolean }[] = [
  { href: "/#productos", es: "Productos", en: "Products" },
  { href: "/rampas", es: "Rampas", en: "Ramps" },
  { href: "/wallets", es: "Wallets", en: "Wallets" },
  { href: "/desarrolladores", es: "Desarrolladores", en: "Developers" },
  { href: "/consola", es: "Consola", en: "Console", wide: true },
  { href: "/precios", es: "Precios", en: "Pricing" },
  { href: "/seguridad", es: "Seguridad", en: "Security" },
  { href: "/estado", es: "Estado", en: "Status", wide: true },
];

/** ¿Página en inglés? Todo lo que no empieza con /es (inglés es el idioma por omisión). */
export const enIngles = (pathname: string | null) => partirRuta(pathname ?? "/").lang === "en";

/* El #ancla actual, para que al cambiar de idioma se quede en la misma sección. En el servidor, vacío. */
const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const leerHash = () => window.location.hash;
const hashServidor = () => "";
const subscribeRuta = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};
const leerRuta = () => window.location.pathname;

/* Selector de idioma: la MISMA página en el otro idioma (/rampas ↔ /es/rampas). Desde sm: los dos idiomas a
   la vista, el actual marcado y el otro como enlace. En celular angosto no cabe: un solo botón con el OTRO
   idioma. Cada botón mide 44 px para el dedo. */
function Idioma({ pathname, cerrar }: { pathname: string; cerrar: () => void }) {
  const lang = partirRuta(pathname).lang;
  const hash = useSyncExternalStore(subscribeHash, leerHash, hashServidor);
  /* En las páginas de 404 la ruta de los segmentos es la de destino (/reclamar/no-encontrado, /no-encontrada), no la
     que pidió el usuario. Ya en el navegador se usa la URL real, para que el otro idioma muestre la misma dirección.
     En el servidor y al hidratar se usa la de los segmentos (igual en los dos lados: sin #418). Solo en esas páginas:
     en una navegación normal la URL del navegador cambia después del render y por un momento sería la anterior. */
  const real = useSyncExternalStore(subscribeRuta, leerRuta, () => pathname);
  const otro = otroIdioma(/\/no-encontrad[ao]$/.test(pathname) ? real : pathname);
  const base = "grid h-11 w-11 place-items-center rounded-full font-mono text-xs font-semibold transition-colors";
  const actualCls = `${base} bg-banana text-banana-ink`;
  const otroCls = `${base} text-muted hover:text-banana-fg`;
  const enlace = {
    href: otro.href + (otro.href === "/es" && pathname === "/en" ? "" : hash),
    hrefLang: HTML_LANG[otro.lang],
    lang: HTML_LANG[otro.lang],
    "aria-label": otro.lang === "es" ? "ES: Ver esta página en español" : "EN: View this page in English",
    onClick: cerrar,
    /* Cambiar de idioma cambia el layout raíz ([lang]): Next recarga la página completa. Precargarla no sirve y, desde
       /es, la precarga RSC de la ruta reescrita en inglés respondía 404 en producción. */
    prefetch: false,
  };
  const texto = otro.lang === "es" ? "ES" : "EN";
  return (
    <>
      <Link {...enlace} className={`${otroCls} border border-line hover:border-banana sm:hidden`}>
        {texto}
      </Link>
      <div role="group" aria-label={lang === "en" ? "Language" : "Idioma"} className="hidden items-center rounded-full border border-line sm:flex">
        {(["en", "es"] as const).map((l) =>
          l === lang ? (
            <span key={l} aria-current="true" className={actualCls} title={l === "en" ? "English" : "Español"}>
              {l.toUpperCase()}
            </span>
          ) : (
            <Link key={l} {...enlace} className={otroCls}>
              {l.toUpperCase()}
            </Link>
          ),
        )}
      </div>
    </>
  );
}

/* El tema vive en <html data-theme>: lo leemos de ahí (y lo seguimos con un MutationObserver)
   en lugar de copiarlo a un estado dentro de un efecto. En el servidor se asume "dark". */
function subscribeTheme(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const readTheme = (): "dark" | "light" => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const serverTheme = (): "dark" | "light" => "dark";

function ThemeToggle({ en }: { en: boolean }) {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("mongli-theme", next);
    } catch {}
  };
  return (
    <motion.button
      type="button"
      onClick={toggle}
      aria-label={
        en ? (theme === "dark" ? "Switch to light mode" : "Switch to dark mode") : theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"
      }
      whileTap={{ scale: 0.92 }}
      transition={{ type: "spring", stiffness: 400, damping: 20 }}
      className="grid size-11 cursor-pointer place-items-center rounded-full border border-line text-muted transition-colors hover:border-banana hover:text-banana-fg"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ opacity: 0, rotate: -90, scale: 0.6 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 90, scale: 0.6 }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
        >
          {theme === "dark" ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export function Nav() {
  const pathname = usePathnamePublico();
  const { lang, path } = useRutaActual();
  const en = lang === "en";
  const r = (href: string) => ruta(lang, href);
  const [hash, setHash] = useState("");
  const [open, setOpen] = useState(false);
  /* Con cacheComponents, Next deja la página anterior oculta en <Activity> con su estado: al ocultarla
     (cualquier navegación, atrás/adelante incluidos) cerramos el menú para que no reaparezca abierto. */
  useLayoutEffect(() => () => setOpen(false), []);
  const cerrar = () => setOpen(false);
  const menuId = useId();
  const botonMenu = useRef<HTMLButtonElement>(null);
  /* El menú nace del botón y regresa a él: el origen de la escala es el centro del botón, en px del panel.
     offsetLeft/Top no cambian con la escala (getBoundingClientRect sí). */
  const nacerDelBoton = useCallback((panel: HTMLDivElement | null) => {
    const b = botonMenu.current;
    const cabecera = panel?.offsetParent;
    if (!panel || !b || !cabecera) return;
    const rb = b.getBoundingClientRect();
    const rc = cabecera.getBoundingClientRect();
    panel.style.transformOrigin = `${rb.left + rb.width / 2 - rc.left - panel.offsetLeft}px ${rb.top + rb.height / 2 - rc.top - panel.offsetTop}px`;
  }, []);
  /* Escape cierra el menú móvil y devuelve el foco a su botón. */
  useEffect(() => {
    if (!open) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      botonMenu.current?.focus();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [open]);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));
  const sobreFoto = path === "/recorrido" && !scrolled;

  useEffect(() => {
    const ids = [...LINKS.filter((l) => l.href.startsWith("/#")).map((l) => l.href.slice(2)), "api", "garantias", "stellar", "novedades"];
    /* Secciones dentro de la franja central; si no hay ninguna (arriba, en el hero) no se marca nada. */
    const visibles = new Set<string>();
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) visibles.add(e.target.id);
          else visibles.delete(e.target.id);
        });
        setHash(ids.find((id) => visibles.has(id)) ?? "");
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => {
      obs.disconnect();
      setHash("");
    };
  }, [pathname]);

  const isActive = (href: string) => (href.startsWith("/#") ? path === "/" && hash === href.slice(2) : path.startsWith(href));

  return (
    <header
      data-barra-principal
      /* En /recorrido la barra va sobre la foto de la selva, que en el centro tiene un cielo muy claro: arriba usa los
         colores de noche y un velo oscuro translúcido para que los enlaces se lean sobre cualquier parte de la foto. */
      data-theme={sobreFoto ? "dark" : undefined}
      className="sticky top-0 z-50 px-3 max-[360px]:px-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
      <nav
        aria-label={en ? "Main" : "Principal"}
        className={`mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full border px-3 py-2 max-[360px]:gap-1 max-[360px]:px-1 transition-[background-color,border-color,box-shadow] duration-300 sm:px-4 ${
          scrolled
            ? "border-line bg-surface/80 shadow-1 backdrop-blur-xl"
            : sobreFoto
              ? "border-line bg-bg/70 backdrop-blur-md"
              : "border-transparent bg-transparent"
        }`}
      >
        <Link href={r("/")} onClick={cerrar} className="flex min-h-11 items-center gap-2 rounded-full pr-2 max-[360px]:pr-0" aria-label={en ? "Mongli.mou, home" : "Mongli.mou, inicio"}>
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href} className={l.wide ? "hidden xl:block" : undefined}>
              <Link
                href={r(l.href)}
                aria-current={isActive(l.href) ? "page" : undefined}
                className="relative flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                {isActive(l.href) && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-1 rounded-full bg-surface-3"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
                <span className={`relative ${isActive(l.href) ? "text-ink" : ""}`}>{en ? l.en : l.es}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1.5 max-[360px]:gap-1 sm:gap-2">
          <Idioma pathname={pathname} cerrar={cerrar} />
          <ThemeToggle en={en} />
          <Link
            href={r("/desarrolladores")}
            onClick={cerrar}
            className="hidden min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-banana px-4 text-sm font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong active:translate-y-0 sm:flex"
          >
            {en ? "Try the API" : "Probar la API"}
          </Link>
          <button
            ref={botonMenu}
            type="button"
            aria-controls={menuId}
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-line text-ink xl:hidden"
            aria-label={en ? (open ? "Close menu" : "Open menu") : open ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            ref={nacerDelBoton}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5, transition: { duration: 0.14, ease: "easeIn" } }}
            transition={{ type: "spring", stiffness: 520, damping: 32, opacity: { duration: 0.09 } }}
            className="mx-auto mt-2 max-w-6xl rounded-3xl border border-line bg-surface/95 p-2 shadow-2 backdrop-blur-xl xl:hidden"
          >
            <ul className="grid gap-1">
              {LINKS.map((l, i) => (
                <motion.li key={l.href} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16, delay: i * 0.025 }}>
                  <Link
                    href={r(l.href)}
                    aria-current={isActive(l.href) ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center rounded-2xl px-4 font-medium text-ink hover:bg-surface-2"
                  >
                    {en ? l.en : l.es}
                  </Link>
                </motion.li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
