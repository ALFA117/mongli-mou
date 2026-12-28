import Link from "next/link";
import { PageShell } from "@/components/layout/PageShell";
import { RampWidget } from "@/components/ramp/RampWidget";
import { RampDetails, RampFees } from "@/components/ramp/RampSections";
import { Cta } from "@/components/sections/Closing";
import { Rutas } from "@/components/compacto/Rutas";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { idioma, metaPagina } from "@/lib/idioma-servidor";
import { readEtherfuseConfig } from "@/lib/server/etherfuse";
import { ruta } from "@/lib/i18n";

export async function generateMetadata() {
  return metaPagina("/rampas", {
    en: {
      title: "MXN ↔ USDC ramps",
      description:
        "Pesos to USDC or XLM on Stellar via SPEI, and back to your bank: a real quote with a time limit, fees in plain sight and tracking for every order. Testnet beta: SPEI and the withdrawal are simulated; the deposit settles for real on the Stellar testnet, with test assets that have no value.",
    },
    es: {
      title: "Rampas MXN ↔ USDC",
      description:
        "Pesos a USDC o XLM sobre Stellar con SPEI, y de regreso a tu banco: cotización real con tiempo límite, comisiones a la vista y seguimiento de cada orden. Beta en testnet: el SPEI y el retiro son simulados; el depósito se liquida de verdad en la testnet de Stellar, con activos de prueba sin valor.",
    },
  });
}

const TEXTOS = {
  en: {
    /* Cobertura, Estados y API viven en pestañas de «Cómo funciona»: su pastilla abre la pestaña por #ancla. */
    apartados: [
      { id: "rampa", label: "Ramp" },
      { id: "comisiones", label: "Fees" },
      { id: "cobertura", label: "Coverage" },
      { id: "estados", label: "States" },
      { id: "api-rampas", label: "API" },
    ],
    eyebrow: "Ramps · testnet beta",
    titulo: "Pesos ↔ USDC in minutes, via SPEI (simulated today) and with no surprises.",
    lead: "A real quote with a time limit, fees in plain sight and tracking at every step.",
    betaFuerte: "Testnet beta.",
    simulacionFuerte: "Simulation, without Etherfuse.",
    simulacion: "This server isn't connected to the Etherfuse sandbox: SPEI and the withdrawal are simulated, and the test payment comes from our own account on the Stellar testnet, with assets that have no value. These orders don't count as Etherfuse deliveries.",
    betaEf: "SPEI is simulated and so is the withdrawal. Deposits to USDC are quoted, processed and delivered by the Etherfuse sandbox on the Stellar testnet; deposits to XLM settle from our own account. Test assets with no value, and no production agreement yet.",
    cifras: [
      ["2 min", "real quote lifetime"],
      ["25 min", "to transfer (simulated)"],
      ["≈5 s", "per Stellar ledger"],
    ],
    cifraEf: ["≈2 min", "for Etherfuse to deliver"],
    evidencia: "See every payment in the public evidence →",
  },
  es: {
    apartados: [
      { id: "rampa", label: "Rampa" },
      { id: "comisiones", label: "Comisiones" },
      { id: "cobertura", label: "Cobertura" },
      { id: "estados", label: "Estados" },
      { id: "api-rampas", label: "API" },
    ],
    eyebrow: "Rampas · beta en testnet",
    titulo: "Pesos ↔ USDC en minutos, con SPEI (hoy simulado) y sin sorpresas.",
    lead: "Cotización real con tiempo límite, comisiones a la vista y seguimiento en cada paso.",
    betaFuerte: "Beta en testnet.",
    simulacionFuerte: "Simulación, sin Etherfuse.",
    simulacion: "Este servidor no está conectado al sandbox de Etherfuse: el SPEI y el retiro son simulados, y el pago de prueba sale de nuestra propia cuenta en la testnet de Stellar, con activos sin valor. Estas órdenes no cuentan como entregas de Etherfuse.",
    betaEf: "El SPEI es simulado y el retiro también. Los depósitos a USDC los cotiza, procesa y entrega el sandbox de Etherfuse en la testnet de Stellar; los de XLM salen de nuestra cuenta. Son activos de prueba sin valor, y todavía no hay acuerdo para producción.",
    cifras: [
      ["2 min", "dura la cotización real"],
      ["25 min", "para transferir (simulado)"],
      ["≈5 s", "por ledger en Stellar"],
    ],
    cifraEf: ["≈2 min", "tarda la entrega de Etherfuse"],
    evidencia: "Ver cada pago en la evidencia pública →",
  },
};

export default async function RampasPage() {
  const lang = await idioma();
  const x = TEXTOS[lang];
  // Con la llave del sandbox, los depósitos a USDC los procesa Etherfuse. Sin ella son una simulación nuestra, y se dice.
  const etherfuse = readEtherfuseConfig(process.env).ok;
  const cifras = etherfuse ? [...x.cifras.slice(0, 2), x.cifraEf] : x.cifras;
  return (
    <PageShell>
      {/* El índice va antes de la rampa: así, mientras se ve la rampa, la pastilla activa es «Rampa». */}
      <EnEstaPagina items={x.apartados} />
      {/* Celular: encabezado corto → widget → cifras. Desde lg: encabezado y cifras a la izquierda, widget a la derecha. */}
      <section id="rampa" className="mx-auto grid max-w-6xl scroll-mt-36 gap-6 px-5 pb-10 pt-6 sm:px-6 md:pt-10 lg:grid-cols-[1fr_440px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-14 lg:gap-y-8">
        <header className="min-w-0 lg:col-start-1 lg:row-start-1 lg:pt-6">
          <Rutas />
          <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
            <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
            {x.eyebrow}
          </p>
          <h1 className="text-h2 text-ink md:text-[2.9rem]">{x.titulo}</h1>
          <p className="text-lead mt-3 max-w-xl">{x.lead}</p>
          {/* Aviso de beta o de simulación: siempre a la vista. */}
          <p className="mt-4 max-w-xl rounded-xl border border-banana/40 bg-banana-soft px-3.5 py-2.5 text-sm text-ink">
            <strong className="font-semibold">{etherfuse ? x.betaFuerte : x.simulacionFuerte}</strong> {etherfuse ? x.betaEf : x.simulacion}
          </p>
        </header>
        {/* id="retirar": los enlaces a /rampas#retirar llegan aquí y abren la pestaña de retiro.
            min-h: el alto final del widget ya hidratado (medido: 904 px en 375–390, 836 px de sm a lg y
            852 px desde lg); sin él lo de abajo brincaba al hidratar (CLS). */}
        <div
          id="retirar"
          className="min-h-[904px] min-w-0 scroll-mt-36 sm:min-h-[836px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[852px]"
        >
          <RampWidget etherfuse={etherfuse} />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <dl className="grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-5">
            {cifras.map(([v, l]) => (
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
            href={ruta(lang, "/evidencia")}
            className="mt-3 inline-flex min-h-10 items-center text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
          >
            {x.evidencia}
          </Link>
        </div>
      </section>
      <RampFees etherfuse={etherfuse} />
      <RampDetails etherfuse={etherfuse} />
      <Cta mascota={false} />
    </PageShell>
  );
}
