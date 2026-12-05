import type { Metadata } from "next";
import { PageShell } from "@/components/layout/PageShell";
import { RampWidget } from "@/components/ramp/RampWidget";
import { RampCoverage, RampDev, RampFees, RampStates } from "@/components/ramp/RampSections";
import { Cta } from "@/components/sections/Closing";

export const metadata: Metadata = {
  title: "Rampas MXN ↔ USDC",
  description:
    "Pesos a USDC o XLM sobre Stellar con SPEI: cotización con tiempo límite, comisiones a la vista y seguimiento de cada orden. Beta en testnet.",
  alternates: { canonical: "/rampas" },
};

const BADGES = ["SPEI", "Etherfuse", "Stellar", "Passkey"];

export default function RampasPage() {
  return (
    <PageShell>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-12 sm:px-6 md:pt-16 lg:grid-cols-[1fr_440px] lg:items-start lg:gap-14">
        <div className="order-2 min-w-0 lg:order-1 lg:pt-10">
          <p className="text-eyebrow mb-4 flex items-center gap-2.5 text-subtle">
            <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
            Rampas · beta en testnet
          </p>
          <h1 className="text-h2 text-ink md:text-[3.4rem]">Pesos ↔ USDC en minutos, con SPEI y sin sorpresas.</h1>
          <p className="text-lead mt-5 max-w-xl">
            Cotización con tiempo límite, todas las comisiones a la vista y seguimiento de la orden en cada paso. Sobre Stellar, con Etherfuse como
            socio regulado.
          </p>
          <ul className="mt-6 flex flex-wrap gap-2">
            {BADGES.map((b) => (
              <li key={b} className="rounded-full border border-line px-3 py-1 font-mono text-xs text-muted">
                {b}
              </li>
            ))}
          </ul>
          <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6">
            {[
              ["2 min", "precio garantizado"],
              ["25 min", "para transferir"],
              ["≈5 s", "liquidación en Stellar"],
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
        </div>
        <div className="order-1 lg:order-2">
          <RampWidget />
        </div>
      </section>
      <RampFees />
      <RampStates />
      <RampDev />
      <RampCoverage />
      <Cta />
    </PageShell>
  );
}
