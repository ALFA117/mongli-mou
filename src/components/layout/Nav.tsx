"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

/* wide: en la barra de escritorio solo caben desde xl (1280 px); en el menú móvil siempre aparecen. */
const LINKS: { href: string; label: string; en: string; wide?: boolean }[] = [
  { href: "/#productos", label: "Productos", en: "Products" },
  { href: "/rampas", label: "Rampas", en: "Ramps" },
  { href: "/wallets", label: "Wallets", en: "Wallets" },
  { href: "/desarrolladores", label: "Desarrolladores", en: "Developers" },
  { href: "/consola", label: "Consola", en: "Console", wide: true },
  { href: "/precios", label: "Precios", en: "Pricing" },
  { href: "/seguridad", label: "Seguridad", en: "Security" },
  { href: "/estado", label: "Estado", en: "Status", wide: true },
];

/** ¿Página en inglés? Solo /en (la entrada para revisores); el resto del sitio, y cualquier /en/… que no
    existe (el 404 sale en español), está en español. */
export const enIngles = (pathname: string | null) => pathname === "/en";

/* Al pasar a inglés guardamos la página de origen para que «ES» regrese ahí y no siempre al inicio.
   Solo se acepta una ruta interna en español (nada de «//otro-sitio»): no abre un redirect. En el servidor
   y sin JS el enlace va a «/». Un evento propio avisa a las barras que ya estaban montadas. */
const DESDE = "mongli-desde";
const EVENTO_DESDE = "mongli-desde";
const subscribeDesde = (cb: () => void) => {
  window.addEventListener(EVENTO_DESDE, cb);
  return () => window.removeEventListener(EVENTO_DESDE, cb);
};
const leerDesde = () => {
  try {
    const d = sessionStorage.getItem(DESDE);
    return d && d.startsWith("/") && !d.startsWith("//") && !d.startsWith("/\\") && !enIngles(d.split(/[?#]/)[0]) ? d : "/";
  } catch {
    return "/";
  }
};
const desdeServidor = () => "/";

/** Enlace para saltar al contenido, en el idioma de la página (vive en el layout raíz). */
export function SaltarContenido() {
  const en = enIngles(usePathname());
  return (
    <a
      href="#contenido"
      lang={en ? "en" : undefined}
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-banana focus:px-4 focus:py-3 focus:font-semibold focus:text-banana-ink"
    >
      {en ? "Skip to content" : "Saltar al contenido"}
    </a>
  );
}

/* Selector de idioma. Desde sm: los dos idiomas a la vista, el actual marcado y el otro como enlace.
   En celular angosto no cabe (a 360 px la barra se salía): un solo botón con el OTRO idioma, así siempre
   se puede volver. Cada botón mide 44 px para el dedo. */
function Idioma({ en, pathname, cerrar }: { en: boolean; pathname: string | null; cerrar: () => void }) {
  const vuelta = useSyncExternalStore(subscribeDesde, leerDesde, desdeServidor);
  const guardar = () => {
    cerrar();
    if (en || !pathname) return;
    try {
      sessionStorage.setItem(DESDE, pathname + window.location.search);
      window.dispatchEvent(new Event(EVENTO_DESDE));
    } catch {}
  };
  const base = "grid h-11 w-11 place-items-center rounded-full font-mono text-xs font-semibold transition-colors";
  const actual = `${base} bg-banana text-banana-ink`;
  const otro = `${base} text-muted hover:text-banana-fg`;
  const destino = en
    ? { href: vuelta, hrefLang: "es-MX", lang: "es-MX", "aria-label": "Ver el sitio en español", texto: "ES" }
    : { href: "/en", hrefLang: "en", lang: "en", "aria-label": "English version for reviewers", texto: "EN" };
  const { texto, ...resto } = destino;
  const enlace = { ...resto, onClick: guardar };
  return (
    <>
      <Link {...enlace} className={`${otro} border border-line hover:border-banana sm:hidden`}>
        {texto}
      </Link>
      <div role="group" aria-label={en ? "Language" : "Idioma"} className="hidden items-center rounded-full border border-line sm:flex">
        {en ? (
          <Link {...enlace} className={otro}>
            ES
          </Link>
        ) : (
          <span aria-current="true" className={actual} title="Español">
            ES
          </span>
        )}
        {en ? (
          <span aria-current="true" className={actual} title="English">
            EN
          </span>
        ) : (
          <Link {...enlace} className={otro}>
            EN
          </Link>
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
  const pathname = usePathname();
  const en = enIngles(pathname);
  const [hash, setHash] = useState("");
  const [open, setOpen] = useState(false);
  /* Con cacheComponents, Next deja la página anterior oculta en <Activity> con su estado: al ocultarla
     (cualquier navegación, atrás/adelante incluidos) cerramos el menú para que no reaparezca abierto. */
  useLayoutEffect(() => () => setOpen(false), []);
  const cerrar = () => setOpen(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));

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

  const isActive = (href: string) =>
    href.startsWith("/#") ? pathname === "/" && hash === href.slice(2) : pathname.startsWith(href);

  return (
    <header lang={en ? "en" : undefined} className="sticky top-0 z-50 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
      <nav
        aria-label={en ? "Main" : "Principal"}
        className={`mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full border px-3 py-2 transition-[background-color,border-color,box-shadow] duration-300 sm:px-4 ${
          scrolled ? "border-line bg-surface/80 shadow-1 backdrop-blur-xl" : "border-transparent bg-transparent"
        }`}
      >
        <Link href="/" onClick={cerrar} className="flex min-h-11 items-center gap-2 rounded-full pr-2" aria-label={en ? "Mongli.mou, home (Spanish)" : "Mongli.mou, inicio"}>
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href} className={l.wide ? "hidden xl:block" : undefined}>
              <Link
                href={l.href}
                className="relative flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted transition-colors hover:text-ink"
              >
                {isActive(l.href) && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-1 rounded-full bg-surface-3"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
                <span className={`relative ${isActive(l.href) ? "text-ink" : ""}`}>{en ? l.en : l.label}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <Idioma en={en} pathname={pathname} cerrar={cerrar} />
          <ThemeToggle en={en} />
          <Link
            href="/desarrolladores"
            onClick={cerrar}
            className="hidden min-h-11 items-center gap-1.5 rounded-full bg-banana px-4 text-sm font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong active:translate-y-0 sm:flex"
          >
            {en ? "Try the API" : "Probar la API"}
          </Link>
          <button
            type="button"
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
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.15 } }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className="mx-auto mt-2 max-w-6xl rounded-3xl border border-line bg-surface/95 p-2 shadow-2 backdrop-blur-xl xl:hidden"
          >
            <ul className="grid gap-1">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-12 items-center rounded-2xl px-4 font-medium text-ink hover:bg-surface-2"
                  >
                    {en ? l.en : l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
