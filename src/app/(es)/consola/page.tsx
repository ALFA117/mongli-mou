import type { Metadata } from "next";
import { PageHero, PageShell } from "@/components/layout/PageShell";
import { ConsoleApp } from "@/components/console/ConsoleApp";

export const metadata: Metadata = {
  title: "Consola · modo prueba",
  description:
    "Crea llaves de API de prueba (sk_test / pk_test), consulta tu app y manda webhooks de prueba firmados con Standard Webhooks. Modo prueba: eventos simulados, sin dinero real.",
  alternates: { canonical: "/consola" },
  robots: { index: false, follow: true },
};

export default function ConsolaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Consola · Modo prueba"
        title="Llaves de prueba y webhooks firmados"
        lead={
          <>
            Crea una llave, revisa tus límites y prueba la firma de un webhook en tu servidor.{" "}
            <strong className="font-semibold text-ink">Todo es de prueba:</strong> las llaves no tocan dinero y los eventos son simulados.
          </>
        }
      />
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <ConsoleApp />
      </div>
    </PageShell>
  );
}
