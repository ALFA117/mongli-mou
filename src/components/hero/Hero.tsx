"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, stagger, useAnimate, useReducedMotion } from "motion/react";
import { ArrowRight, BadgeCheck, Building2, Copy, Check, Mail, Wallet, Zap } from "lucide-react";
import { ButtonLink, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

const HeroOrb = dynamic(() => import("./HeroOrb"), {
  ssr: false,
  loading: () => <div className="size-full rounded-full" />,
});

const EVENTS = [
  { icon: Mail, tone: "info", name: "email.verified", detail: "ana@tuapp.mx", time: "0.4 s" },
  { icon: Wallet, tone: "accent", name: "wallet.created", detail: "passkey · C…QX4F", time: "1.1 s" },
  { icon: Building2, tone: "gold", name: "ramp.mxn_received", detail: "$500.00 MXN · SPEI", time: "—" },
  { icon: Zap, tone: "accent", name: "payment.settled", detail: "27.13 USDC", time: "≈5 s" },
  { icon: BadgeCheck, tone: "info", name: "kyc.approved", detail: "nivel 1 · SEP-12", time: "—" },
] as const;

const TONE = { accent: "text-accent bg-accent-soft", info: "text-info bg-info-soft", gold: "text-gold bg-gold-soft" };

function EventStream() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setI((x) => (x + 1) % EVENTS.length), 2400);
    return () => clearInterval(id);
  }, [reduce]);
  const visible = [EVENTS[i], EVENTS[(i + 1) % EVENTS.length], EVENTS[(i + 2) % EVENTS.length]];
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 flex flex-col items-center gap-2 sm:bottom-6 sm:left-auto sm:right-0 sm:items-end">
      <AnimatePresence mode="popLayout" initial={false}>
        {visible.map((e, k) => {
          const Icon = e.icon;
          return (
            <motion.div
              key={e.name}
              layout
              initial={{ opacity: 0, x: 30, scale: 0.94 }}
              animate={{ opacity: k === 2 ? 0.5 : k === 1 ? 0.8 : 1, x: 0, scale: 1 - k * 0.03 }}
              exit={{ opacity: 0, x: -20, scale: 0.94, transition: { duration: 0.2 } }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="flex w-[min(19rem,88vw)] items-center gap-3 rounded-2xl border border-line bg-surface/85 px-3 py-2.5 shadow-2 backdrop-blur-md"
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${TONE[e.tone]}`}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13px] font-semibold text-ink">{e.name}</span>
                <span className="block truncate text-xs text-muted">{e.detail}</span>
              </span>
              <span className="font-mono text-xs text-subtle">{e.time}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function InstallLine() {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const cmd = "curl https://api.mongli.mou/v1/ping";
  return (
    <div className="flex w-full max-w-md items-center gap-2 rounded-2xl border border-line bg-code/90 py-1.5 pl-4 pr-1.5 font-mono text-sm text-[#cfe3ff] shadow-1">
      <span className="select-none text-[#3df5a6]">$</span>
      <span className="min-w-0 flex-1 truncate">{cmd}</span>
      <button
        type="button"
        aria-label="Copiar comando"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(cmd);
            setCopied(true);
            toast({ tone: "success", title: "Copiado", body: "La API pública llega con la beta en testnet." });
            setTimeout(() => setCopied(false), 1600);
          } catch {
            toast({ tone: "error", title: "No se pudo copiar", body: "Tu navegador bloqueó el portapapeles; selecciónalo a mano." });
          }
        }}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#9fb0c9] transition-colors hover:bg-white/10 hover:text-white"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? "ok" : "copy"}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
          >
            {copied ? <Check className="size-4 text-[#3df5a6]" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

export function Hero() {
  const [scope, animate] = useAnimate();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animate(
      "[data-hero-reveal]",
      { opacity: [0, 1], y: [18, 0] },
      { duration: 0.6, delay: stagger(0.09, { startDelay: 0.05 }), ease: [0.16, 1, 0.3, 1] },
    );
  }, [animate]);

  return (
    <section ref={scope} className="relative mx-auto grid max-w-6xl items-center gap-6 px-5 pb-10 pt-10 sm:px-6 md:pt-16 lg:grid-cols-[1.08fr_0.92fr] lg:gap-4 lg:pb-20">
      <div className="relative z-10 min-w-0">
        <div data-hero-reveal>
          <Badge tone="accent" className="mb-6">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-accent" />
            </span>
            Infraestructura sobre Stellar · beta en testnet
          </Badge>
        </div>
        <h1 className="text-display text-ink">
          <span data-hero-reveal className="block">
            Ten tu propio
          </span>
          <span data-hero-reveal className="block">
            <span className="bg-gradient-to-r from-accent via-info to-gold bg-clip-text text-transparent">Mongli</span>
            <span className="text-accent">.</span>
          </span>
        </h1>
        <p data-hero-reveal className="text-lead mt-6 max-w-xl">
          Una sola API para que tu app tenga <strong className="font-semibold text-ink">wallets con passkeys</strong>, pagos en
          segundos, <strong className="font-semibold text-ink">rampas de pesos a USDC y XLM</strong>, verificación de correo,
          KYC y webhooks. Tú construyes el producto; nosotros ponemos los rieles.
        </p>
        <div data-hero-reveal className="mt-8 flex flex-wrap items-center gap-3">
          <ButtonLink href="/#api">
            Probar la API <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
          <ButtonLink href="/demo" variant="secondary">
            Ver la consola demo
          </ButtonLink>
        </div>
        <div data-hero-reveal className="mt-8">
          <InstallLine />
          <p className="mt-2 text-xs text-subtle">Dominio y endpoints ilustrativos: la API pública abre con la beta.</p>
        </div>
      </div>

      <div data-hero-reveal className="relative mx-auto aspect-square w-full max-w-[34rem]">
        <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,var(--accent-soft),transparent_65%)]" />
        <HeroOrb />
        <EventStream />
        <span className="absolute left-2 top-4 rounded-full border border-line bg-surface/80 px-3 py-1 font-mono text-xs text-subtle backdrop-blur">
          eventos simulados
        </span>
      </div>
    </section>
  );
}
