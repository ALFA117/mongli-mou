"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Info } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { Button, Input } from "@/components/ui/primitives";
import { Logo } from "@/components/brand/Logo";
import { useLang } from "@/components/i18n/Idioma";
import { CONTACTO, ruta, type Lang } from "@/lib/i18n";
import { Send } from "lucide-react";
import { BananaArt } from "@/components/brand/BananaArt";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const CTA = {
  es: {
    errorCorreo: "Revisa el correo: debe verse como nombre@dominio.com.",
    eyebrow: "Beta en testnet · cupo limitado",
    h2a: "Ten tu propio ",
    lead: "Abrimos la beta a pocos equipos en México. Aviso honesto: la lista de espera todavía no guarda correos, así que por ahora no podemos escribirte.",
    gracias: "Gracias por tu interés.",
    noGuardado: "Tu correo no se guardó ni se envió: la lista de espera todavía no tiene backend. Mientras, sigue los avances en la ",
    hoja: "hoja de ruta",
    correo: "Correo de trabajo",
    placeholder: "tu@empresa.mx",
    quiero: "Quiero acceso",
    alt: "Mongli, el mono de la marca, saluda con una banana en la mano",
  },
  en: {
    errorCorreo: "Check the email: it should look like name@domain.com.",
    eyebrow: "Testnet beta · limited spots",
    h2a: "Get your own ",
    lead: "We're opening the beta to a few teams in Mexico. Honest note: the waitlist doesn't store emails yet, so for now we can't write to you.",
    gracias: "Thanks for your interest.",
    noGuardado: "Your email was not stored or sent: the waitlist has no backend yet. Meanwhile, follow progress on the ",
    hoja: "roadmap",
    correo: "Work email",
    placeholder: "you@company.com",
    quiero: "Request access",
    alt: "Mongli, the brand's monkey, waves with a banana in hand",
  },
} satisfies Record<Lang, Record<string, string>>;

/* mascota={false} en páginas con montos o precios (/precios, /rampas, /hoja-de-ruta con su tarjeta de precios):
   la marca nunca pone al mono junto al dinero (ver /marca). */
export function Cta({ mascota = true }: { mascota?: boolean }) {
  const lang = useLang();
  const x = CTA[lang];
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError(x.errorCorreo);
      return;
    }
    setError("");
    setState("loading");
    // Lista de espera aún sin backend: no se guarda ni se envía nada (lo decimos en pantalla).
    setTimeout(() => setState("done"), 900);
  };

  return (
    <section className="mx-auto max-w-6xl px-5 pb-14 sm:px-6 md:pb-20">
      <Reveal>
        <div className="relative overflow-hidden rounded-[1.75rem] border border-line-strong bg-surface p-6 shadow-2 sm:p-10">
          <BananaArt id="cta-bg" className="pointer-events-none absolute -bottom-24 -left-20 size-[26rem] rotate-[-18deg] opacity-[0.07]" />
          <div className={`relative grid items-center gap-4 sm:gap-8 ${mascota ? "lg:grid-cols-[1.1fr_0.9fr]" : ""}`}>
            <div>
              <p className={`text-eyebrow mb-3 text-subtle ${mascota ? "pr-24 sm:pr-0" : ""}`}>{x.eyebrow}</p>
              <h2 className={`text-h2 text-ink ${mascota ? "pr-24 sm:pr-0" : ""}`}>
                {x.h2a}<span className="serif-accent text-banana-fg">Mongli</span>.
              </h2>
              <p className="text-lead mt-3 max-w-lg">{x.lead}</p>
              <AnimatePresence mode="wait">
                {state === "done" ? (
                  <motion.div
                    key="ok"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 280, damping: 24 }}
                    role="status"
                    className="mt-5 flex max-w-lg items-start gap-3 rounded-2xl border border-line-strong bg-surface-2 p-5"
                  >
                    <Info className="mt-0.5 size-6 shrink-0 text-subtle" aria-hidden />
                    <div>
                      <p className="font-semibold text-ink">{x.gracias}</p>
                      <p className="text-sm text-muted">
                        {x.noGuardado}
                        <Link href={ruta(lang, "/hoja-de-ruta")} className="inline-flex min-h-11 items-center text-ink underline decoration-line-strong underline-offset-4 hover:decoration-banana">
                          {x.hoja}
                        </Link>
                        .
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="form"
                    onSubmit={submit}
                    noValidate
                    exit={{ opacity: 0, y: -8 }}
                    className="mt-5 grid max-w-lg gap-3 sm:grid-cols-[1fr_auto] sm:items-start"
                  >
                    <Input
                      label={x.correo}
                      type="email"
                      autoComplete="email"
                      placeholder={x.placeholder}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      error={error}
                    />
                    <Button type="submit" loading={state === "loading"} className="sm:mt-7">
                      {x.quiero} <ArrowRight className="size-4" aria-hidden />
                    </Button>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
            {mascota && (
              <div className="absolute right-0 top-0 w-20 sm:relative sm:mx-auto sm:w-48 lg:w-64">
                <div aria-hidden className="absolute inset-x-6 bottom-2 h-10 rounded-[50%] bg-black/30 blur-xl" />
                <motion.div
                  initial={{ rotate: -2 }}
                  whileInView={{ rotate: [-2, 3, -2] }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.6, ease: "easeInOut" }}
                >
                  <Image
                    src="/brand/mono-saluda.webp"
                    alt={x.alt}
                    width={567}
                    height={720}
                    sizes="(min-width: 1024px) 16rem, (min-width: 640px) 12rem, 5rem"
                    className="relative h-auto w-full drop-shadow-[0_20px_30px_rgb(0_0_0/0.35)]"
                  />
                </motion.div>
              </div>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* Rutas públicas en inglés; en español ruta() les pone /es delante. */
const COLS: { title: string; en: string; links: { href: string; label: string; en?: string; ext?: boolean }[] }[] = [
  {
    title: "Productos",
    en: "Products",
    links: [
      { href: "/rampas", label: "Rampas MXN ↔ USDC", en: "MXN ↔ USDC ramps" },
      { href: "/wallets", label: "Wallets con passkey", en: "Passkey wallets" },
      { href: "/desarrolladores#verificacion", label: "Verificación", en: "Verification" },
      { href: "/desarrolladores#webhooks", label: "Webhooks firmados", en: "Signed webhooks" },
      { href: "/precios", label: "Precios", en: "Pricing" },
    ],
  },
  {
    title: "Desarrolladores",
    en: "Developers",
    links: [
      { href: "/desarrolladores", label: "Documentación", en: "Docs" },
      { href: "/openapi.json", label: "OpenAPI 3.1" },
      { href: "/consola", label: "Consola (modo prueba)", en: "Console (test mode)" },
      { href: "/estado", label: "Estado del sistema", en: "System status" },
      { href: "/hoja-de-ruta", label: "Hoja de ruta", en: "Roadmap" },
    ],
  },
  {
    title: "Empresa",
    en: "Company",
    links: [
      { href: "/en", label: "Para revisores (en inglés)", en: "For reviewers" },
      { href: "/recorrido", label: "Recorrido", en: "Jungle tour" },
      { href: "/comparativa", label: "Comparativa", en: "Comparison" },
      { href: "/marca", label: "Marca y mascota", en: "Brand and mascot" },
      { href: "https://communityfund.stellar.org", label: "Stellar Community Fund", ext: true },
    ],
  },
  {
    title: "Confianza",
    en: "Trust",
    links: [
      { href: "/evidencia", label: "Evidencia en testnet", en: "Testnet evidence" },
      { href: "/seguridad", label: "Seguridad", en: "Security" },
      { href: "/seguridad#divulgacion", label: "Divulgación responsable", en: "Responsible disclosure" },
      { href: "/seguridad#regulacion", label: "Regulación", en: "Regulation" },
    ],
  },
];

export function Footer() {
  const lang = useLang();
  const en = lang === "en";
  return (
    <footer className="border-t border-line bg-surface/60 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-5 pt-10 sm:px-6 md:pt-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-[1.3fr_repeat(4,1fr)] md:gap-10">
          <div className="col-span-2 max-w-xs md:col-span-1">
            <Logo />
            <p className="mt-4 text-sm text-muted">
              {en
                ? "Money infrastructure on Stellar: verification, payments and a test peso ramp in one API, plus passkey wallets in the browser. Testnet beta."
                : "Infraestructura de dinero sobre Stellar: verificación, pagos y una rampa de prueba de pesos en una sola API, más wallets con passkey en el navegador. Beta en testnet."}
            </p>
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 font-mono text-xs text-subtle">
              <span className="size-1.5 rounded-full bg-leaf" aria-hidden /> {en ? "Made in Mexico" : "Hecho en México"}
            </p>
          </div>
          {COLS.map((c) => (
            <nav key={c.title} aria-label={en ? c.en : c.title}>
              <p className="text-eyebrow mb-2 text-subtle md:mb-4">{en ? c.en : c.title}</p>
              <ul className="grid md:gap-1">
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.ext ? (
                      <a href={l.href} target="_blank" rel="noreferrer" className="flex min-h-10 items-center text-sm text-muted transition-colors hover:text-ink md:min-h-11">
                        {en ? (l.en ?? l.label) : l.label} <span className="ml-1 text-subtle" aria-hidden>↗</span>
                      </a>
                    ) : (
                      <Link href={ruta(lang, l.href)} prefetch={false} className="flex min-h-10 items-center text-sm text-muted transition-colors hover:text-ink md:min-h-11">
                        {en ? (l.en ?? l.label) : l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <Contacto lang={lang} />
        <div className="rule-fade mt-8 md:mt-12" />
        <div className="flex flex-col gap-3 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-xs text-subtle sm:flex-row sm:items-start sm:justify-between">
          <p>
            {en
              ? "© 2026 Mongli.mou · Beta on Stellar testnet: no real money moves. Not a bank, payment institution or financial advisor."
              : "© 2026 Mongli.mou · Beta en testnet de Stellar: no opera dinero real. No es banco, institución de pago ni asesor financiero."}
          </p>
          <p className="max-w-xl sm:text-right">
            {en
              ? "Stellar, USDC, Etherfuse and other names belong to their owners; Mongli.mou is not affiliated with them. Quotes use live public data and are informational."
              : "Stellar, USDC, Etherfuse y los demás nombres pertenecen a sus dueños; Mongli.mou no está afiliado a ellos. Las cotizaciones usan datos públicos en vivo y son informativas."}
          </p>
        </div>
      </div>
    </footer>
  );
}

/* Contacto del equipo (también es la «marca de agua» del sitio): Telegram de @alfa_edg y @Onii_Diego. */
function Contacto({ lang }: { lang: Lang }) {
  return (
    <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/60 p-4 sm:flex-row sm:items-center sm:justify-between md:mt-10">
      <p className="text-sm text-ink">
        <Send className="mr-2 inline size-4 text-banana-fg" aria-hidden />
        {CONTACTO.linea[lang]}
      </p>
      <ul className="flex flex-wrap gap-2">
        {CONTACTO.telegrams.map((u) => (
          <li key={u}>
            <a
              href={`https://t.me/${u}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-full border border-line px-4 font-mono text-sm text-ink transition-colors hover:border-banana"
            >
              @{u}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
