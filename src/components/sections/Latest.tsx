"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";

export const CHANGELOG = [
  {
    date: "5 dic 2026",
    tag: "Testnet",
    t: "Depósito con liquidación real en testnet",
    d: "Al simular el SPEI, el servidor manda un pago real en la testnet de Stellar (USDC de prueba si tu wallet tiene trustline y hay liquidez en el DEX de testnet; si no, XLM de prueba) con memo mongli:<orden>. Cada pago queda público en /evidencia. El SPEI y los pesos siguen simulados.",
    href: "/evidencia",
  },
  {
    date: "5 dic 2026",
    tag: "Marca",
    t: "Recorrido cinematográfico nuevo",
    d: "Un paseo por la selva que avanza con el scroll: escenas con profundidad, qué funciona hoy en cada producto y Mongli en 3D al final.",
    href: "/recorrido",
  },
  {
    date: "5 dic 2026",
    tag: "Testnet",
    t: "Wallets con passkey",
    d: "Crea una smart account con tu huella o rostro, fondéala con XLM de prueba y firma un pago en la testnet de Stellar.",
    href: "/wallets",
  },
  {
    date: "5 dic 2026",
    tag: "API",
    t: "Llaves de prueba y webhooks firmados",
    d: "Crea sk_test y pk_test en un clic y manda a tu servidor un evento de ejemplo firmado con Standard Webhooks.",
    href: "/consola",
  },
  {
    date: "5 dic 2026",
    tag: "Rampas",
    t: "Retiro a pesos, con cotización real",
    d: "USDC o XLM a pesos con precio en vivo y CLABE validada. El envío, el SPEI y la liquidación están simulados.",
    href: "/rampas#retirar",
  },
  {
    date: "4 dic 2026",
    tag: "API",
    t: "Verificación pública",
    d: "CLABE, RFC, CURP, correo y direcciones de Stellar, con límites por IP y especificación OpenAPI.",
    href: "/desarrolladores",
  },
  {
    date: "4 dic 2026",
    tag: "Testnet",
    t: "Wallets reales en testnet",
    d: "Crea una cuenta con Friendbot y envía un pago firmado desde tu navegador.",
    href: "/estado#testnet",
  },
  {
    date: "4 dic 2026",
    tag: "Rampas",
    t: "Cotización con datos en vivo",
    d: "Tipo de cambio público y precio del DEX de Stellar, con desglose de comisiones.",
    href: "/rampas",
  },
];

type Entrada = (typeof CHANGELOG)[number];

/* Atajos a páginas interiores: toda la tarjeta es el enlace. */
const ATAJOS: { href: string; eyebrow: string; t: string; d: React.ReactNode }[] = [
  {
    href: "/precios",
    eyebrow: "Precios",
    t: "Públicos y en pesos.",
    d: (
      <>
        Sandbox gratis. Rampas al <span className="tabular font-mono text-ink">0.50 %</span> más el costo del proveedor, desglosado en cada
        recibo.
      </>
    ),
  },
  {
    href: "/comparativa",
    eyebrow: "Comparativa",
    t: "¿Y frente a lo que ya existe?",
    d: "Qué cubren hoy otras herramientas de Stellar y el hueco que llenamos, con fuentes.",
  },
];

function Fila({ c }: { c: Entrada }) {
  return (
    <Link href={c.href} className="group grid gap-1 border-t border-line py-4 sm:grid-cols-[7rem_1fr_auto] sm:gap-6">
      <span className="font-mono text-xs text-subtle sm:pt-1">{c.date}</span>
      <span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-ink">{c.t}</span>
          <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[12px] text-subtle">{c.tag}</span>
        </span>
        <span className="mt-1 block text-sm text-muted sm:text-[15px]">{c.d}</span>
      </span>
      <ArrowRight className="hidden size-4 self-center text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink sm:block" aria-hidden />
    </Link>
  );
}

/* resumen: en la portada se ven las 2 novedades más recientes y el resto queda plegado; en /hoja-de-ruta se
   ven todas. Regla: una novedad con algo simulado nunca va plegada (el aviso siempre a la vista). */
const SIMULADO = /simulad/i;
export function Latest({ resumen = false }: { resumen?: boolean }) {
  const aLaVista = (c: Entrada, i: number) => !resumen || i < 2 || SIMULADO.test(`${c.t} ${c.d}`);
  const visibles = CHANGELOG.filter(aLaVista);
  const resto = CHANGELOG.filter((c, i) => !aLaVista(c, i));
  return (
    <Section id="novedades">
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div>
          <SectionHead eyebrow="Lo nuevo" title="Cada semana, algo funciona de verdad." />
          <StaggerGroup className="grid">
            {visibles.map((c) => (
              <StaggerItem key={c.t}>
                <Fila c={c} />
              </StaggerItem>
            ))}
          </StaggerGroup>
          {resto.length > 0 && (
            <Detalle resumen={`Ver ${resto.length} novedades más`} className="border-t border-line pt-1">
              <div className="grid">
                {resto.map((c, i) => (
                  <div key={c.t} className={i === 0 ? "[&>a]:border-t-0" : undefined}>
                    <Fila c={c} />
                  </div>
                ))}
              </div>
            </Detalle>
          )}
          <Link href="/hoja-de-ruta" className="group mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
            Ver la hoja de ruta completa
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>

        <StaggerGroup className="grid content-start gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1 lg:pt-20">
          {ATAJOS.map((a) => (
            <StaggerItem key={a.href} className="min-w-0">
              <Link
                href={a.href}
                className="group flex h-full flex-col rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur-md transition-colors hover:border-line-strong sm:p-6"
              >
                <span className="text-eyebrow text-subtle">{a.eyebrow}</span>
                <span className="mt-2 flex items-center justify-between gap-3">
                  <span className="text-h3 text-ink">{a.t}</span>
                  <ArrowRight className="size-4 shrink-0 text-banana-fg transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
                <span className="mt-1.5 text-sm text-muted sm:text-[15px]">{a.d}</span>
              </Link>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </div>
    </Section>
  );
}
