import { PageShell } from "@/components/layout/PageShell";
import { AvisoSaldo } from "@/components/paginas/AvisoSaldo";

/* Saldo reclamable que no existe (id inventado, de otra red o con la forma equivocada). Es una ruta de dinero:
   sin mascota y con un mensaje concreto, en lugar del 404 general del sitio. El texto está en AvisoSaldo (cliente,
   con useLang: en un not-found no conviene leer los root params).
   Estado HTTP: saber si el saldo existe exige leer Horizon, y eso pasa ya en streaming (Next 16 con Cache Components
   manda primero el esqueleto con 200), así que la respuesta queda en 200 con <meta name="robots" content="noindex">.
   Ver node_modules/next/dist/docs/app/guides/streaming.md («Status codes»). */
export default function SaldoNoEncontrado() {
  return (
    <PageShell>
      <AvisoSaldo />
    </PageShell>
  );
}
