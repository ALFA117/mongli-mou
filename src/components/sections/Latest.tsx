"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";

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

export function Latest() {
  return (
    <Section id="novedades">
      <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div>
          <SectionHead eyebrow="Lo nuevo" title="Cada semana, algo funciona de verdad." />
          <StaggerGroup className="grid">
            {CHANGELOG.map((c) => (
              <StaggerItem key={c.t}>
                <Link href={c.href} className="group grid gap-1 border-t border-line py-5 sm:grid-cols-[8rem_1fr_auto] sm:gap-6">
                  <span className="font-mono text-xs text-subtle sm:pt-1">{c.date}</span>
                  <span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-ink">{c.t}</span>
                      <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[12px] text-subtle">{c.tag}</span>
                    </span>
                    <span className="mt-1 block text-[15px] text-muted">{c.d}</span>
                  </span>
                  <ArrowRight className="hidden size-4 self-center text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink sm:block" aria-hidden />
                </Link>
              </StaggerItem>
            ))}
          </StaggerGroup>
          <Link href="/hoja-de-ruta" className="group mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
            Ver la hoja de ruta completa
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>

        <StaggerGroup className="grid content-start gap-4 lg:pt-24">
          <StaggerItem className="rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur-md">
            <p className="text-eyebrow text-subtle">Precios</p>
            <p className="mt-3 text-h3 text-ink">Públicos y en pesos.</p>
            <p className="mt-2 text-[15px] text-muted">
              Sandbox gratis. Rampas al <span className="tabular font-mono text-ink">0.50 %</span> más el costo del proveedor, desglosado en
              cada recibo.
            </p>
            <Link href="/precios" className="group mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-banana-fg">
              Ver precios <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </StaggerItem>
          <StaggerItem className="rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur-md">
            <p className="text-eyebrow text-subtle">Comparativa</p>
            <p className="mt-3 text-h3 text-ink">¿Y frente a lo que ya existe?</p>
            <p className="mt-2 text-[15px] text-muted">Qué cubren hoy otras herramientas de Stellar y el hueco que llenamos, con fuentes.</p>
            <Link href="/comparativa" className="group mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-banana-fg">
              Ver comparativa <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </StaggerItem>
        </StaggerGroup>
      </div>
    </Section>
  );
}
