"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { BananaDots } from "@/components/brand/BananaLoader";
import { EnlaceMagnetico } from "@/components/micro/EnlaceMagnetico";
import { MonoHero } from "./MonoHero";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

type Quote = { amountMxn: number; amountOut: number; to: string; fx?: { usdMxn?: number; source?: string }; fees?: { totalMxn?: number } };

/* Tarjeta de cotización: pide una cotización real a /api/v1/quote (tipo de cambio público en vivo).
   Si falla, muestra el ejemplo y lo dice. Vive en la tarjeta de Rampas (Products), lejos del mono: regla de marca,
   nada de montos junto a Mongli. */
const COTIZA = {
  en: {
    titulo: "Ramp · quote",
    vivo: "live",
    ejemplo: "example",
    envias: "You send",
    recibes: "You receive",
    cotizando: "Getting a quote",
    fuente: "public source",
    informativa: "for reference only",
    pie: "Simulated SPEI → test USDC/XLM · settles in ≈ 5 s",
  },
  es: {
    titulo: "Rampa · cotización",
    vivo: "en vivo",
    ejemplo: "ejemplo",
    envias: "Envías",
    recibes: "Recibes",
    cotizando: "Cotizando",
    fuente: "fuente pública",
    informativa: "informativa",
    pie: "SPEI simulado → USDC/XLM de prueba · liquida en ≈ 5 s",
  },
} satisfies Record<Lang, Record<string, string>>;

const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX" };

export function QuoteCard() {
  const lang = useLang();
  const x = COTIZA[lang];
  const [q, setQ] = useState<Quote | null>(null);
  const [state, setState] = useState<"loading" | "live" | "fallback">("loading");
  const caja = useRef<HTMLDivElement>(null);
  /* La tarjeta vive abajo del pliegue: la cotización se pide cuando está a 400 px de entrar en pantalla
     (antes salía con la primera carga, compitiendo con el hero aunque nadie bajara). */
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ctl = new AbortController();
    const pedir = () =>
      fetch("/api/v1/quote?amount=500&to=USDC", { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: Quote) => {
          if (typeof d?.amountOut !== "number") throw new Error("forma");
          setQ(d);
          setState("live");
        })
        .catch(() => {
          if (!ctl.signal.aborted) setState("fallback");
        });
    const io = new IntersectionObserver(
      (es) => {
        if (!es.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void pedir();
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      ctl.abort();
    };
  }, []);

  const out = q ? q.amountOut.toLocaleString(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "27.13";
  return (
    <div ref={caja} className="w-[min(19rem,86vw)] rounded-2xl border border-line-strong bg-surface/90 p-4 shadow-2 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2">
        <p className="text-eyebrow text-subtle">{x.titulo}</p>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[12px] ${
            state === "live" ? "bg-leaf-soft text-leaf-fg" : "bg-surface-3 text-subtle"
          }`}
        >
          {state === "live" ? x.vivo : state === "loading" ? "…" : x.ejemplo}
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-subtle">{x.envias}</p>
          <p className="tabular whitespace-nowrap font-mono text-base font-medium text-ink">$500.00 MXN</p>
        </div>
        <ArrowRight className="mb-1.5 size-4 text-subtle" aria-hidden />
        <div className="text-right">
          <p className="text-xs text-subtle">{x.recibes}</p>
          {state === "loading" ? (
            <BananaDots label={x.cotizando} />
          ) : (
            <p className="tabular whitespace-nowrap font-mono text-base font-medium text-banana-fg">{out} USDC</p>
          )}
        </div>
      </div>
      <p className="mt-3 border-t border-line pt-2.5 text-xs text-subtle">
        {state === "live" && q?.fx?.usdMxn
          ? `USD/MXN ${q.fx.usdMxn.toFixed(4)} · ${q.fx.source ?? x.fuente} · ${x.informativa}`
          : x.pie}
      </p>
    </div>
  );
}

const TEXTOS = {
  en: {
    insignia: "Testnet beta · Stellar",
    linea1: "Peso infrastructure",
    linea2: "for ",
    acento: "your app",
    lead: "Verify your users and connect their pesos with USDC on Stellar. Passkey wallets can already be tried in a browser demo. On testnet today: what works can be tried, and what is simulated says so.",
    api: "Try the API",
    rampas: "See the ramps",
    recorrido: "Take the tour",
    proof: ["Validates CLABE, RFC, CURP and email live", "Passkey wallets on Stellar testnet", "Test keys and signed webhooks"],
  },
  es: {
    insignia: "Beta en testnet · Stellar",
    linea1: "La infraestructura",
    linea2: "de pesos para ",
    acento: "tu app",
    lead: "Verifica a tus usuarios y conecta sus pesos con USDC sobre Stellar. Las wallets con passkey ya se prueban en una demo en el navegador. Hoy en testnet: lo que funciona se prueba y lo simulado se dice.",
    api: "Probar la API",
    rampas: "Ver las rampas",
    recorrido: "Ver el recorrido",
    proof: ["Valida CLABE, RFC, CURP y correo en vivo", "Wallets con passkey en testnet de Stellar", "Llaves de prueba y webhooks firmados"],
  },
} satisfies Record<Lang, unknown>;

/* Entrada del hero con keyframes CSS (mismos tiempos que el stagger de antes: 0.55 s, 0.05 s + 0.08 s
   por elemento): empieza con el primer pintado, sin esperar la hidratación. */
const rv = (i: number) => ({ "--i": i }) as CSSProperties;

export function Hero() {
  const x = TEXTOS[useLang()];
  const r = useRuta();
  return (
    <section className="relative mx-auto grid max-w-6xl items-center gap-1 px-5 pb-8 pt-2 sm:gap-4 sm:px-6 sm:pt-10 md:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pb-20">
      <div className="relative z-10 min-w-0">
        <p data-hero-reveal style={rv(0)} className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1.5 font-mono text-xs text-muted backdrop-blur">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-leaf opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-leaf" />
          </span>
          {x.insignia}
        </p>
        <h1 className="text-display text-ink">
          <span data-hero-reveal style={rv(1)} className="block">
            {x.linea1}
          </span>
          <span data-hero-reveal style={rv(2)} className="block">
            {x.linea2}
            <span className="serif-accent text-banana-fg">{x.acento}</span>.
          </span>
        </h1>
        <p data-hero-reveal style={rv(3)} className="text-lead mt-4 max-w-[32rem]">
          {x.lead}
        </p>
        <div data-hero-reveal style={rv(4)} className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
          <EnlaceMagnetico href={r("/desarrolladores")}>
            {x.api} <ArrowRight className="size-4" aria-hidden />
          </EnlaceMagnetico>
          <ButtonLink href={r("/rampas")} variant="secondary">
            {x.rampas}
          </ButtonLink>
          <Link
            href={r("/recorrido")}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            {x.recorrido} <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        <ul data-hero-reveal style={rv(5)} className="mt-6 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
          {x.proof.map((p) => (
            <li key={p} className="flex items-center gap-1.5">
              <Check className="size-3.5 shrink-0 text-leaf-fg" aria-hidden />
              {p}
            </li>
          ))}
        </ul>
      </div>

      {/* Mascota 3D: en celular va arriba del título y más chica, para que el título, los botones y el índice
          de la página quepan en la primera pantalla. Sin montos cerca (regla de marca): la cotización en vivo
          va en la tarjeta de Rampas, más abajo. */}
      <div className="order-first mx-auto w-full max-w-[15rem] sm:max-w-none lg:order-none">
        <MonoHero data-hero-reveal="" style={rv(6)} />
      </div>
    </section>
  );
}
