import { PageShell } from "@/components/layout/PageShell";
import { AvisoSaldo } from "@/components/paginas/AvisoSaldo";

/* Saldo reclamable que no existe (id inventado, de otra red o con la forma equivocada). Es una ruta de dinero:
   sin mascota y con un mensaje concreto, en lugar del 404 general del sitio. El texto está en AvisoSaldo (cliente,
   con useLang: en un not-found no conviene leer los root params).
   Estado HTTP: con Cache Components la página manda primero el esqueleto con 200, así que un notFound() adentro ya no
   cambia el estado. Por eso el Proxy (src/proxy.ts → src/lib/server/reclamar-proxy.ts) consulta Horizon ANTES de
   renderizar y, si el saldo no existe, reescribe a /{idioma}/reclamar/no-encontrado: 404 real con este mismo aviso.
   Si el Proxy no pudo saberlo (Horizon lento o caído) y la página descubre que no existe, queda en 200 con
   <meta name="robots" content="noindex">. Ver node_modules/next/dist/docs/app/guides/streaming.md («Status codes»). */
export default function SaldoNoEncontrado() {
  return (
    <PageShell>
      <AvisoSaldo />
    </PageShell>
  );
}
