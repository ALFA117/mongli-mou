import { PageHero, PageShell } from "@/components/layout/PageShell";
import { ConsoleApp } from "@/components/console/ConsoleApp";
import { idioma, metaPagina } from "@/lib/idioma-servidor";

export async function generateMetadata() {
  return metaPagina(
    "/consola",
    {
      en: {
        title: "Console · test mode",
        description:
          "Create test API keys (sk_test / pk_test), inspect your app and send signed test webhooks with Standard Webhooks. Test mode: simulated events, no real money.",
      },
      es: {
        title: "Consola · modo prueba",
        description:
          "Crea llaves de API de prueba (sk_test / pk_test), consulta tu app y manda webhooks de prueba firmados con Standard Webhooks. Modo prueba: eventos simulados, sin dinero real.",
      },
    },
    { robots: { index: false, follow: true } },
  );
}

export default async function ConsolaPage() {
  const lang = await idioma();
  return (
    <PageShell>
      {lang === "en" ? (
        <PageHero
          eyebrow="Console · Test mode"
          title="Test keys and signed webhooks"
          lead={
            <>
              Create a key, check your limits and test a webhook signature on your server.{" "}
              <strong className="font-semibold text-ink">Everything is for testing:</strong> the keys don&apos;t touch money and the events are
              simulated.
            </>
          }
        />
      ) : (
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
      )}
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <ConsoleApp />
      </div>
    </PageShell>
  );
}
