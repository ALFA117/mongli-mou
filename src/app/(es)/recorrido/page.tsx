import type { Metadata } from "next";
import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Recorrido } from "@/components/cine/Recorrido";

export const metadata: Metadata = {
  title: "Recorrido",
  description:
    "Un recorrido cinematográfico por la selva de Mongli.mou: verificación, wallets con passkey, rampas MXN ↔ USDC y la red Stellar, con el mono 3D al final.",
  alternates: { canonical: "/recorrido" },
};

export default function RecorridoPage() {
  return (
    <>
      <Nav />
      <main id="contenido">
        <Recorrido />
      </main>
      <Footer />
    </>
  );
}
