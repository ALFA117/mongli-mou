import { Nav } from "@/components/layout/Nav";
import { Footer } from "@/components/sections/Closing";
import { Recorrido } from "@/components/cine/Recorrido";
import { Rutas } from "@/components/compacto/Rutas";
import { metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina("/recorrido", {
    en: {
      title: "Jungle tour",
      description:
        "A cinematic tour through the Mongli.mou jungle: verification, passkey wallets, MXN ↔ USDC ramps and the Stellar network, with the 3D monkey at the end.",
    },
    es: {
      title: "Recorrido",
      description:
        "Un recorrido cinematográfico por la selva de Mongli.mou: verificación, wallets con passkey, rampas MXN ↔ USDC y la red Stellar, con el mono 3D al final.",
    },
  });
}

export default function RecorridoPage() {
  return (
    <>
      <Nav />
      <main id="contenido" className="relative">
        {/* Ruta sobre la portada del recorrido (oscura en los dos temas), debajo de la barra (que crece con el notch, igual que su padding): pastilla con tokens del tema oscuro. */}
        <div data-theme="dark" className="pointer-events-none absolute inset-x-0 top-[calc(66px_+_max(0.75rem,env(safe-area-inset-top)))] z-[3] mx-auto max-w-6xl px-5 sm:px-6">
          <div className="pointer-events-auto inline-flex rounded-full bg-black/55 px-2 backdrop-blur-md [&_nav]:mb-0">
            <Rutas />
          </div>
        </div>
        <Recorrido />
      </main>
      <Footer />
    </>
  );
}
