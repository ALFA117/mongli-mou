import type { Metadata } from "next";
import Image from "next/image";
import { PageShell } from "@/components/layout/PageShell";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
  alternates: { canonical: null },
};

export default function NotFound() {
  return (
    <PageShell>
      <section className="mx-auto grid max-w-3xl place-items-center px-5 py-20 text-center sm:px-6 md:py-28">
        <Image src="/brand/mono-dormido.webp" alt="Mongli dormido sobre un montón de bananas" width={675} height={720} preload className="h-auto w-52" />
        <p className="text-eyebrow mt-8 text-subtle">Error 404</p>
        <h1 className="text-h2 mt-3 text-ink">Esta rama no existe.</h1>
        <p className="text-lead mt-4 max-w-md">El enlace está roto o la página se movió. Mongli se quedó dormido buscándola.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/">Ir al inicio</ButtonLink>
          <ButtonLink href="/desarrolladores" variant="secondary">
            Ver la documentación
          </ButtonLink>
        </div>
      </section>
    </PageShell>
  );
}
