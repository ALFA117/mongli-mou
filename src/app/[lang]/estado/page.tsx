import Link from "next/link";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { StatusBoard } from "@/components/live/StatusBoard";
import { TestnetWallet } from "@/components/live/TestnetWallet";
import { Rutas } from "@/components/compacto/Rutas";
import { ruta, type Lang } from "@/lib/i18n";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/estado", {
    en: {
      title: "Status",
      description:
        "Live status of Mongli.mou's infrastructure: Horizon mainnet and testnet, Soroban RPC, Friendbot and the exchange rate, with latency, latest ledger and protocol. Includes a real demo on the Stellar testnet.",
    },
    es: {
      title: "Estado",
      description:
        "Estado en vivo de la infraestructura de Mongli.mou: Horizon mainnet y testnet, RPC de Soroban, Friendbot y tipo de cambio, con latencia, último ledger y protocolo. Incluye una demo real en testnet de Stellar.",
    },
  });
}

const TX = {
  es: {
    eyebrow: "Estado en vivo",
    h1: "Así está la infraestructura ahora mismo",
    lead: "Nuestro servidor consulta la red de Stellar y el tipo de cambio en cada revisión. Nada aquí es simulado: si algo falla, el tablero lo marca.",
    atajos: "Atajos",
    pruebalo: "Pruébalo en testnet ↓",
    evidencia: "Pagos de nuestra cuenta de testnet, con hash →",
    demoEyebrow: "Demo en tu navegador",
    h2: "Pruébalo tú: testnet real",
    demoLead:
      "Crea dos wallets en la testnet de Stellar y manda un pago entre ellas. Es dinero de prueba, sin valor, pero la red, las firmas y el explorador son los reales.",
  },
  en: {
    eyebrow: "Live status",
    h1: "How the infrastructure is doing right now",
    lead: "Our server queries the Stellar network and the exchange rate on every check. Nothing here is simulated: if something fails, the board flags it.",
    atajos: "Shortcuts",
    pruebalo: "Try it on testnet ↓",
    evidencia: "Payments from our testnet account, with hash →",
    demoEyebrow: "Demo in your browser",
    h2: "Try it yourself: real testnet",
    demoLead:
      "Create two wallets on the Stellar testnet and send a payment between them. It's test money with no value, but the network, the signatures and the explorer are the real ones.",
  },
} satisfies Record<Lang, Record<string, string>>;

export default async function EstadoPage() {
  const lang = await idioma();
  const x = TX[lang];
  return (
    <>
      <Nav />
      <main id="contenido" className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-6 md:pt-10">
        <header className="mb-6 max-w-2xl">
          <Rutas />
          <p className="text-eyebrow mb-3 text-accent-fg">{x.eyebrow}</p>
          <h1 className="text-h2 text-ink">{x.h1}</h1>
          <p className="text-lead mt-3">{x.lead}</p>
          {/* A dónde ir desde aquí */}
          <nav aria-label={x.atajos} className="mt-4 flex flex-wrap gap-2">
            <a
              href="#testnet"
              className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm font-medium text-ink transition-colors hover:border-banana/60"
            >
              {x.pruebalo}
            </a>
            <Link
              href={ruta(lang, "/evidencia")}
              className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm font-medium text-ink transition-colors hover:border-banana/60"
            >
              {x.evidencia}
            </Link>
          </nav>
        </header>

        <StatusBoard />

        <section aria-labelledby="pruebalo" className="mt-12 scroll-mt-24 border-t border-line pt-10" id="testnet">
          <div className="mb-5 max-w-2xl">
            <p className="text-eyebrow mb-3 text-accent-fg">{x.demoEyebrow}</p>
            <h2 id="pruebalo" className="text-h2 text-ink">
              {x.h2}
            </h2>
            <p className="text-lead mt-3">{x.demoLead}</p>
          </div>
          <TestnetWallet />
        </section>
      </main>
      <Footer />
    </>
  );
}
