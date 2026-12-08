"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { BananaDots } from "@/components/brand/BananaLoader";
import { MonoHero } from "./MonoHero";

type Quote = { amountMxn: number; amountOut: number; to: string; fx?: { usdMxn?: number; source?: string }; fees?: { totalMxn?: number } };

/* Tarjeta de cotización: pide una cotización real a /api/v1/quote (tipo de cambio público en vivo).
   Si falla, muestra el ejemplo y lo dice. Vive en la tarjeta de Rampas (Products), lejos del mono: regla de marca,
   nada de montos junto a Mongli. */
export function QuoteCard() {
  const [q, setQ] = useState<Quote | null>(null);
  const [state, setState] = useState<"loading" | "live" | "fallback">("loading");
  useEffect(() => {
    const ctl = new AbortController();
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
    return () => ctl.abort();
  }, []);

  const out = q ? q.amountOut.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "27.13";
  return (
    <div className="w-[min(19rem,86vw)] rounded-2xl border border-line-strong bg-surface/90 p-4 shadow-2 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2">
        <p className="text-eyebrow text-subtle">Rampa · cotización</p>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[12px] ${
            state === "live" ? "bg-leaf-soft text-leaf-fg" : "bg-surface-3 text-subtle"
          }`}
        >
          {state === "live" ? "en vivo" : state === "loading" ? "…" : "ejemplo"}
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-xs text-subtle">Envías</p>
          <p className="tabular whitespace-nowrap font-mono text-base font-medium text-ink">$500.00 MXN</p>
        </div>
        <ArrowRight className="mb-1.5 size-4 text-subtle" aria-hidden />
        <div className="text-right">
          <p className="text-xs text-subtle">Recibes</p>
          {state === "loading" ? (
            <BananaDots label="Cotizando" />
          ) : (
            <p className="tabular whitespace-nowrap font-mono text-base font-medium text-banana-fg">{out} USDC</p>
          )}
        </div>
      </div>
      <p className="mt-3 border-t border-line pt-2.5 text-xs text-subtle">
        {state === "live" && q?.fx?.usdMxn
          ? `USD/MXN ${q.fx.usdMxn.toFixed(4)} · ${q.fx.source ?? "fuente pública"} · informativa`
          : "SPEI → USDC en Stellar · liquidación ≈ 5 s"}
      </p>
    </div>
  );
}

const PROOF = [
  "Valida CLABE, RFC, CURP y correo en vivo",
  "Wallets con passkey en testnet de Stellar",
  "Llaves de prueba y webhooks firmados",
];

/* Entrada del hero con keyframes CSS (mismos tiempos que el stagger de antes: 0.55 s, 0.05 s + 0.08 s
   por elemento): empieza con el primer pintado, sin esperar la hidratación. */
const rv = (i: number) => ({ "--i": i }) as CSSProperties;

export function Hero() {
  return (
    <section className="relative mx-auto grid max-w-6xl items-center gap-1 px-5 pb-8 pt-2 sm:gap-4 sm:px-6 sm:pt-10 md:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pb-20">
      <div className="relative z-10 min-w-0">
        <p data-hero-reveal style={rv(0)} className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1.5 font-mono text-xs text-muted backdrop-blur">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-leaf opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-leaf" />
          </span>
          Beta en testnet · Stellar
        </p>
        <h1 className="text-display text-ink">
          <span data-hero-reveal style={rv(1)} className="block">
            La infraestructura
          </span>
          <span data-hero-reveal style={rv(2)} className="block">
            de pesos para <span className="serif-accent text-banana-fg">tu app</span>.
          </span>
        </h1>
        <p data-hero-reveal style={rv(3)} className="text-lead mt-4 max-w-[32rem]">
          Verifica a tus usuarios, ábreles una wallet con passkey y conecta sus pesos con USDC sobre Stellar. Hoy en testnet: lo que
          funciona se prueba y lo simulado se dice.
        </p>
        <div data-hero-reveal style={rv(4)} className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
          <ButtonLink href="/desarrolladores">
            Probar la API <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
          <ButtonLink href="/rampas" variant="secondary">
            Ver las rampas
          </ButtonLink>
          <Link
            href="/recorrido"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-medium text-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
          >
            Ver el recorrido <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </div>
        <ul data-hero-reveal style={rv(5)} className="mt-6 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-muted">
          {PROOF.map((p) => (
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
