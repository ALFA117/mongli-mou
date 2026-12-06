"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Menu, Moon, Sun, X } from "lucide-react";
import { Logo } from "@/components/brand/Logo";

/* wide: en la barra de escritorio solo caben desde xl (1280 px); en el menú móvil siempre aparecen. */
const LINKS: { href: string; label: string; wide?: boolean }[] = [
  { href: "/#productos", label: "Productos" },
  { href: "/rampas", label: "Rampas" },
  { href: "/wallets", label: "Wallets" },
  { href: "/desarrolladores", label: "Desarrolladores" },
  { href: "/consola", label: "Consola", wide: true },
  { href: "/precios", label: "Precios" },
  { href: "/seguridad", label: "Seguridad" },
  { href: "/estado", label: "Estado", wide: true },
];

/* El tema vive en <html data-theme>: lo leemos de ahí (y lo seguimos con un MutationObserver)
   en lugar de copiarlo a un estado dentro de un efecto. En el servidor se asume "dark". */
function subscribeTheme(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
const readTheme = (): "dark" | "light" => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
const serverTheme = (): "dark" | "light" => "dark";

function ThemeToggle() {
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
      aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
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
  const [hash, setHash] = useState("");
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));

  useEffect(() => {
    const ids = [...LINKS.filter((l) => l.href.startsWith("/#")).map((l) => l.href.slice(2)), "api", "garantias", "stellar", "novedades"];
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setHash(e.target.id);
        });
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [pathname]);

  const isActive = (href: string) =>
    href.startsWith("/#") ? pathname === "/" && hash === href.slice(2) : pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-50 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
      <nav
        aria-label="Principal"
        className={`mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full border px-3 py-2 transition-[background-color,border-color,box-shadow] duration-300 sm:px-4 ${
          scrolled ? "border-line bg-surface/80 shadow-1 backdrop-blur-xl" : "border-transparent bg-transparent"
        }`}
      >
        <Link href="/" className="flex min-h-11 items-center gap-2 rounded-full pr-2" aria-label="Mongli.mou, inicio">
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
                <span className={`relative ${isActive(l.href) ? "text-ink" : ""}`}>{l.label}</span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2">
          <Link
            href="/en"
            hrefLang="en"
            lang="en"
            aria-label="English version for reviewers"
            aria-current={pathname === "/en" ? "page" : undefined}
            className={`grid size-11 place-items-center rounded-full border font-mono text-xs font-semibold transition-colors hover:border-banana hover:text-banana-fg ${
              pathname === "/en" ? "border-banana text-banana-fg" : "border-line text-muted"
            }`}
          >
            EN
          </Link>
          <ThemeToggle />
          <Link
            href="/desarrolladores"
            className="hidden min-h-11 items-center gap-1.5 rounded-full bg-banana px-4 text-sm font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong active:translate-y-0 sm:flex"
          >
            Probar la API
          </Link>
          <button
            type="button"
            className="grid size-11 cursor-pointer place-items-center rounded-full border border-line text-ink xl:hidden"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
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
                    {l.label}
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
