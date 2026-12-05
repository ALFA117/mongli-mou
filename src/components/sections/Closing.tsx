"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { MARQUEE } from "@/lib/content";
import { Reveal } from "@/components/ui/Reveal";
import { Button, Input } from "@/components/ui/primitives";
import { Logo } from "@/components/layout/Logo";

export function Marquee() {
  const items = [...MARQUEE, ...MARQUEE];
  return (
    <div className="relative overflow-hidden border-y border-line bg-surface/40 py-4 backdrop-blur-sm [mask-image:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]">
      <ul className="marquee flex w-max gap-3" aria-label="Tecnologías que usa Mongli.mou">
        {items.map((m, i) => (
          <li
            key={i}
            aria-hidden={i >= MARQUEE.length || undefined}
            className="rounded-full border border-line bg-surface/70 px-4 py-1.5 font-mono text-sm text-muted"
          >
            {m}
          </li>
        ))}
      </ul>
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function Cta() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Revisa el correo: debe verse como nombre@dominio.com.");
      return;
    }
    setError("");
    setState("loading");
    // Demo: aún no hay backend de lista de espera; no se guarda ni se envía nada.
    setTimeout(() => setState("done"), 900);
  };

  return (
    <section className="mx-auto max-w-6xl px-5 pb-20 sm:px-6">
      <Reveal>
        <div className="relative overflow-hidden rounded-[2rem] border border-line-strong bg-surface/85 p-8 shadow-2 backdrop-blur-xl sm:p-12">
          <div aria-hidden className="absolute -right-24 -top-24 size-72 rounded-full bg-accent opacity-20 blur-3xl" />
          <div aria-hidden className="absolute -bottom-24 -left-16 size-64 rounded-full bg-info opacity-15 blur-3xl" />
          <div className="relative grid items-center gap-8 lg:grid-cols-2">
            <div>
              <p className="text-eyebrow mb-3 text-accent">Beta en testnet</p>
              <h2 className="text-h2 text-ink">Conecta tu app y ten tu propio Mongli.</h2>
              <p className="text-lead mt-4">Abrimos la beta a pocos equipos. Déjanos tu correo y te avisamos cuando tengas llaves de testnet.</p>
            </div>
            <AnimatePresence mode="wait">
              {state === "done" ? (
                <motion.div
                  key="ok"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 24 }}
                  role="status"
                  className="flex items-start gap-3 rounded-2xl border border-accent bg-accent-soft p-5"
                >
                  <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden />
                  <div>
                    <p className="font-semibold text-ink">Listo, te tenemos en la mira.</p>
                    <p className="text-sm text-muted">Demo: este formulario todavía no guarda datos. En la beta llegará a tu correo.</p>
                  </div>
                </motion.div>
              ) : (
                <motion.form key="form" onSubmit={submit} noValidate exit={{ opacity: 0, y: -8 }} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-start">
                  <Input
                    label="Correo de trabajo"
                    type="email"
                    autoComplete="email"
                    placeholder="tu@empresa.mx"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    error={error}
                  />
                  <Button type="submit" loading={state === "loading"} className="sm:mt-7">
                    Quiero acceso <ArrowRight className="size-4" aria-hidden />
                  </Button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line bg-surface/50 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <Logo />
          <p className="mt-2 max-w-sm text-sm text-muted">Infraestructura de dinero sobre Stellar. Hecho en México.</p>
        </div>
        <p className="max-w-md text-xs text-subtle">
          Demo de presentación. Los montos, tipos de cambio, eventos y respuestas de la API son simulados. Stellar, USDC y los demás nombres
          pertenecen a sus dueños; Mongli.mou no está afiliado a ellos.
        </p>
      </div>
    </footer>
  );
}
