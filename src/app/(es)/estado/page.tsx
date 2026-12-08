import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { StatusBoard } from "@/components/live/StatusBoard";
import { TestnetWallet } from "@/components/live/TestnetWallet";
import { Rutas } from "@/components/compacto/Rutas";

export const metadata: Metadata = {
  title: "Estado",
  description:
    "Estado en vivo de la infraestructura de Mongli.mou: Horizon mainnet y testnet, RPC de Soroban, Friendbot y tipo de cambio, con latencia, último ledger y protocolo. Incluye una demo real en testnet de Stellar.",
  alternates: { canonical: "/estado" },
};

export default function EstadoPage() {
  return (
    <>
      <Nav />
      <main id="contenido" className="mx-auto max-w-6xl px-5 pb-16 pt-6 sm:px-6 md:pt-10">
        <header className="mb-6 max-w-2xl">
          <Rutas />
          <p className="text-eyebrow mb-3 text-accent-fg">Estado en vivo</p>
          <h1 className="text-h2 text-ink">Así está la infraestructura ahora mismo</h1>
          <p className="text-lead mt-3">
            Nuestro servidor consulta la red de Stellar y el tipo de cambio en cada revisión. Nada aquí es simulado: si algo falla, lo verás en
            rojo.
          </p>
          {/* A dónde ir desde aquí */}
          <nav aria-label="Atajos" className="mt-4 flex flex-wrap gap-2">
            <a
              href="#testnet"
              className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm font-medium text-ink transition-colors hover:border-banana/60"
            >
              Pruébalo en testnet ↓
            </a>
            <Link
              href="/evidencia"
              className="inline-flex min-h-10 items-center rounded-full border border-line px-4 text-sm font-medium text-ink transition-colors hover:border-banana/60"
            >
              Pagos de nuestra cuenta de testnet, con hash →
            </Link>
          </nav>
        </header>

        <StatusBoard />

        <section aria-labelledby="pruebalo" className="mt-12 scroll-mt-24 border-t border-line pt-10" id="testnet">
          <div className="mb-5 max-w-2xl">
            <p className="text-eyebrow mb-3 text-accent-fg">Demo en tu navegador</p>
            <h2 id="pruebalo" className="text-h2 text-ink">
              Pruébalo tú: testnet real
            </h2>
            <p className="text-lead mt-3">
              Crea dos wallets en la testnet de Stellar y manda un pago entre ellas. Es dinero de prueba, sin valor, pero la
              red, las firmas y el explorador son los reales.
            </p>
          </div>
          <TestnetWallet />
        </section>
      </main>
      <Footer />
    </>
  );
}
