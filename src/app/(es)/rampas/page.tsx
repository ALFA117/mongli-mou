import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/layout/PageShell";
import { RampWidget } from "@/components/ramp/RampWidget";
import { RampDetails, RampFees } from "@/components/ramp/RampSections";
import { Cta } from "@/components/sections/Closing";
import { Rutas } from "@/components/compacto/Rutas";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";

export const metadata: Metadata = {
  title: "Rampas MXN ↔ USDC",
  description:
    "Pesos a USDC o XLM sobre Stellar con SPEI, y de regreso a tu banco: cotización real con tiempo límite, comisiones a la vista y seguimiento de cada orden. Beta en testnet: el SPEI es simulado y el depósito se liquida de verdad en la testnet de Stellar, con activos de prueba sin valor.",
  alternates: { canonical: "/rampas" },
};

/* Cobertura, Estados y API viven en pestañas de «Cómo funciona»: su pastilla abre la pestaña por #ancla. */
const APARTADOS = [
  { id: "rampa", label: "Rampa" },
  { id: "comisiones", label: "Comisiones" },
  { id: "cobertura", label: "Cobertura" },
  { id: "estados", label: "Estados" },
  { id: "api-rampas", label: "API" },
];

export default function RampasPage() {
  return (
    <PageShell>
      {/* El índice va antes de la rampa: así, mientras se ve la rampa, la pastilla activa es «Rampa». */}
      <EnEstaPagina items={APARTADOS} />
      {/* Celular: encabezado corto → widget → cifras. Desde lg: encabezado y cifras a la izquierda, widget a la derecha. */}
      <section id="rampa" className="mx-auto grid max-w-6xl scroll-mt-36 gap-6 px-5 pb-10 pt-6 sm:px-6 md:pt-10 lg:grid-cols-[1fr_440px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-14 lg:gap-y-8">
        <header className="min-w-0 lg:col-start-1 lg:row-start-1 lg:pt-6">
          <Rutas />
          <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
            <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
            Rampas · beta en testnet
          </p>
          <h1 className="text-h2 text-ink md:text-[2.9rem]">Pesos ↔ USDC en minutos, con SPEI y sin sorpresas.</h1>
          <p className="text-lead mt-3 max-w-xl">Cotización real con tiempo límite, comisiones a la vista y seguimiento en cada paso.</p>
          {/* Aviso de beta: siempre a la vista. */}
          <p className="mt-4 max-w-xl rounded-xl border border-banana/40 bg-banana-soft px-3.5 py-2.5 text-sm text-ink">
            <strong className="font-semibold">Beta en testnet.</strong> El SPEI es simulado y el retiro también; el depósito se liquida de verdad en
            la testnet de Stellar con activos de prueba sin valor. Etherfuse como contraparte del SPEI está planeado, todavía sin acuerdo firmado.
          </p>
        </header>
        {/* id="retirar": los enlaces a /rampas#retirar llegan aquí y abren la pestaña de retiro.
            min-h: el alto final del widget ya hidratado (medido: 904 px en 375–390, 836 px de sm a lg y
            852 px desde lg); sin él lo de abajo brincaba al hidratar (CLS). */}
        <div
          id="retirar"
          className="min-h-[904px] min-w-0 scroll-mt-36 sm:min-h-[836px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[852px]"
        >
          <RampWidget />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <dl className="grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-5">
            {[
              ["2 min", "dura la cotización real"],
              ["25 min", "para transferir (simulado)"],
              ["≈5 s", "por ledger en Stellar"],
            ].map(([v, l]) => (
              <div key={l}>
                <dt className="sr-only">{l}</dt>
                <dd>
                  <span className="tabular block font-mono text-xl text-ink">{v}</span>
                  <span className="block text-xs text-subtle">{l}</span>
                </dd>
              </div>
            ))}
          </dl>
          <Link
            href="/evidencia"
            className="mt-3 inline-flex min-h-10 items-center text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
          >
            Ver cada pago en la evidencia pública →
          </Link>
        </div>
      </section>
      <RampFees />
      <RampDetails />
      <Cta />
    </PageShell>
  );
}
