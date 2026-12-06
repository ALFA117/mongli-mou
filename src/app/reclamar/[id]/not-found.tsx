import { SearchX } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { ButtonLink } from "@/components/ui/primitives";

/* Saldo reclamable que no existe (id inventado, de otra red o con la forma equivocada). Es una ruta de dinero:
   sin mascota y con un mensaje concreto, en lugar del 404 general del sitio.
   Estado HTTP: saber si el saldo existe exige leer Horizon, y eso pasa ya en streaming (Next 16 con Cache Components
   manda primero el esqueleto con 200), así que la respuesta queda en 200 con <meta name="robots" content="noindex">.
   Ver node_modules/next/dist/docs/app/guides/streaming.md («Status codes»). */

export default function SaldoNoEncontrado() {
  return (
    <PageShell>
      <section className="mx-auto max-w-3xl px-5 py-20 sm:px-6 md:py-28">
        <div role="alert" className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
          <SearchX className="size-8 text-muted" aria-hidden />
          <p className="text-eyebrow mt-6 text-subtle">Saldo reclamable · testnet</p>
          <h1 className="text-h2 mt-3 text-ink">No encontramos ese saldo de prueba</h1>
          <p className="text-lead mt-4 max-w-xl">
            El enlace no corresponde a ningún saldo reclamable creado por Mongli.mou en la testnet de Stellar. Revisa que lo
            copiaste completo: tiene la forma <span className="break-all font-mono text-[0.9em] text-ink">clm_</span> seguida de
            64 caracteres.
          </p>
          <p className="mt-4 max-w-xl text-[15px] text-muted">
            Si el saldo es de hace tiempo, puede que la testnet se haya reiniciado: cada reinicio borra cuentas y saldos de
            prueba. Nada de esto tiene valor real.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/desarrolladores#pagos-testnet-guia">Cómo funcionan los saldos reclamables</ButtonLink>
            <ButtonLink href="/" variant="secondary">
              Ir al inicio
            </ButtonLink>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
