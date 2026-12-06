import type { Metadata } from "next";
import Link from "next/link";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { StatusBoard } from "@/components/live/StatusBoard";
import { TestnetWallet } from "@/components/live/TestnetWallet";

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
      <main id="contenido" className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:px-6">
        <header className="mb-8 max-w-2xl">
          <p className="text-eyebrow mb-3 text-accent-fg">Estado en vivo</p>
          <h1 className="text-h2 text-ink">Así está la infraestructura ahora mismo</h1>
          <p className="text-lead mt-4">
            Nuestro servidor consulta la red de Stellar y el tipo de cambio en cada revisión. Nada aquí es simulado: si algo
            falla, lo verás en rojo.
          </p>
          <p className="mt-3 text-sm text-muted">
            Los pagos que hace nuestra cuenta de testnet, con su hash, están en{" "}
            <Link href="/evidencia" className="font-semibold text-banana-fg underline-offset-4 hover:underline">
              /evidencia
            </Link>
            .
          </p>
        </header>

        <StatusBoard />

        <section aria-labelledby="pruebalo" className="mt-16 scroll-mt-24" id="testnet">
          <div className="mb-6 max-w-2xl">
            <p className="text-eyebrow mb-3 text-accent-fg">Demo en tu navegador</p>
            <h2 id="pruebalo" className="text-h2 text-ink">
              Pruébalo tú: testnet real
            </h2>
            <p className="text-lead mt-4">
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
