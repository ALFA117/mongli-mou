import type { Metadata } from "next";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Console } from "@/components/demo/Console";

export const metadata: Metadata = {
  title: "Consola demo",
  description: "Así se ve la consola de Mongli.mou: transacciones, rampas, webhooks y llaves de testnet. Datos de ejemplo.",
  alternates: { canonical: "/demo" },
};

export default function DemoPage() {
  return (
    <>
      <Nav />
      <main id="contenido" className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:px-6">
        <Console />
      </main>
      <Footer />
    </>
  );
}
