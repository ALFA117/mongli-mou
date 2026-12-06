"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { MonkeyMark } from "@/components/brand/Logo";
import { BananaDots } from "@/components/brand/BananaLoader";

const MonkeyScene = dynamic(() => import("./MonkeyScene"), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <MonkeyMark className="size-40 opacity-90" />
    </div>
  ),
});

type Quote = { amountMxn: number; amountOut: number; to: string; fx?: { usdMxn?: number; source?: string }; fees?: { totalMxn?: number } };

/* Tarjeta de cotización: pide una cotización real a /api/v1/quote (tipo de cambio público en vivo).
   Si falla, muestra el ejemplo y lo dice. */
function QuoteCard() {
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
  "Validación de CLABE, RFC, CURP y correo en vivo",
  "Wallets con passkey en la testnet de Stellar",
  "Llaves de prueba y webhooks firmados",
];

/* Entrada del hero con keyframes CSS (mismos tiempos que el stagger de antes: 0.55 s, 0.05 s + 0.08 s
   por elemento): empieza con el primer pintado, sin esperar la hidratación. */
const rv = (i: number) => ({ "--i": i }) as CSSProperties;

export function Hero() {
  // el mono 3D (three.js) se baja y se monta en un momento ocioso: no compite con la primera carga
  const [mono, setMono] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setMono(true), { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => setMono(true), 200);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <>
      <section
        className="relative mx-auto grid max-w-6xl items-center gap-2 px-5 pb-16 pt-4 sm:gap-4 sm:px-6 sm:pt-12 md:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:pb-28"
      >
        <div className="relative z-10 min-w-0">
          <p data-hero-reveal style={rv(0)} className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1.5 font-mono text-xs text-muted backdrop-blur">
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
          <p data-hero-reveal style={rv(3)} className="text-lead mt-6 max-w-[34rem]">
            Verifica a tus usuarios, ábreles una wallet con passkey y conecta sus pesos con USDC sobre Stellar. Hoy en testnet: lo
            que ya funciona lo puedes probar y lo simulado lo decimos.
          </p>
          <div data-hero-reveal style={rv(4)} className="mt-8 flex flex-wrap items-center gap-3">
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
          <ul data-hero-reveal style={rv(5)} className="mt-9 grid gap-2.5 text-sm text-muted">
            {PROOF.map((p) => (
              <li key={p} className="flex items-center gap-2.5">
                <span className="grid size-5 place-items-center rounded-full bg-leaf-soft text-leaf-fg">
                  <Check className="size-3" aria-hidden />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>

        {/* Mascota 3D: en celular va arriba del título (compacta) para que se vea en la primera pantalla.
            Sin montos cerca (regla de marca): la cotización va DESPUÉS de la sección del hero, fuera de la primera
            pantalla en escritorio (1440×900) y lejos del mono en celular. */}
        <div data-hero-reveal style={rv(6)} className="relative order-first mx-auto w-full max-w-[26rem] sm:max-w-[30rem] lg:order-none lg:max-w-[32rem]">
          <div className="relative aspect-[3/2] w-full lg:aspect-[6/5]">
            <div aria-hidden className="absolute inset-[8%_22%] rounded-full lg:inset-[10%] bg-[radial-gradient(circle,var(--banana-soft),transparent_68%)]" />
            {mono ? (
              <MonkeyScene />
            ) : (
              <div className="grid size-full place-items-center">
                <MonkeyMark className="size-40 opacity-90" />
              </div>
            )}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-5 pb-12 sm:px-6 lg:pt-12">
        <div className="hero-quote">
          <QuoteCard />
        </div>
      </div>
    </>
  );
}
