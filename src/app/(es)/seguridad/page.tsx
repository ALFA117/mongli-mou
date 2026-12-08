import type { Metadata } from "next";
import { Database, Fingerprint, Gauge, KeyRound, Lock, Scale, ShieldAlert, Webhook } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { Architecture } from "@/components/sections/Architecture";
import { Guarantees } from "@/components/sections/Trust";

export const metadata: Metadata = {
  title: "Seguridad y regulación",
  description:
    "Cómo cuida Mongli.mou el dinero y los datos: passkeys en el dispositivo, validaciones en la base de datos, idempotencia, webhooks firmados de prueba, límites de tasa y qué falta antes de mainnet.",
  alternates: { canonical: "/seguridad" },
};

const PRACTICES = [
  {
    icon: Fingerprint,
    t: "No vemos llaves privadas",
    d: "Las wallets con passkey (demo en /wallets, testnet) se firman con la passkey de tu dispositivo (secp256r1) y el contrato verifica la firma. Nosotros solo vemos la llave pública; si tu passkey se sincroniza, la guarda tu sistema (iCloud o Google), no Mongli.",
  },
  { icon: Database, t: "Reglas en la base de datos", d: "CLABE, RFC, CURP, montos y transiciones de estado se validan con CHECK y triggers en Postgres, además del código." },
  {
    icon: KeyRound,
    t: "Idempotencia en el esquema",
    d: "Cada operación que mueve dinero exige Idempotency-Key. Hoy ya aplica en los pagos y saldos reclamables de prueba en testnet: la llave se convierte en una marca dentro de la transacción y un reintento devuelve el mismo pago; una cuenta marcador en la misma transacción hace que la red rechace un segundo envío con esa llave. Con dinero real, la base guardará la respuesta; el esquema ya lo tiene.",
  },
  {
    icon: Webhook,
    t: "Webhooks firmados (modo prueba)",
    d: "Desde /consola mandas eventos de ejemplo a tu URL, firmados con HMAC-SHA256 y marca de tiempo (Standard Webhooks), con hasta 3 intentos y espera creciente. Aún no hay eventos reales ni historial para reenviar.",
  },
  {
    icon: Gauge,
    t: "Límites por IP y por llave",
    d: "Sin llave, la API responde 429 después de 60 peticiones por minuto por IP. Con una llave sk_test, verificación y cotización suben a 300 por minuto por app. El contador vive en la memoria de cada instancia del servidor; las llaves de prueba no guardan estado y vencen a los 30 días.",
  },
  { icon: Lock, t: "Datos mínimos", d: "Hoy no pedimos documentos de identidad. Cuando haya KYC, los procesará el proveedor y nosotros guardaremos el resultado y el nivel, no las fotos." },
];

const REG = [
  {
    t: "Contraparte para pesos (planeada)",
    d: "Planeamos que la conversión MXN ↔ USDC y los SPEI los haga Etherfuse. Todavía no hay acuerdo firmado y antes de mainnet revisaremos su licencia en México; hoy esa parte está simulada. Mongli.mou no es banco ni institución de fondos de pago electrónico.",
  },
  {
    t: "Prevención de lavado (PLD)",
    d: "Los activos virtuales son actividad vulnerable (LFPIORPI, art. 17, fr. XVI). Antes de mainnet: opinión legal, umbrales de aviso y KYC por niveles con límites por usuario.",
  },
  {
    t: "Datos personales",
    d: "Aviso de privacidad conforme a la ley mexicana de datos personales antes de recolectar correos o identidad. Hoy la lista de espera no guarda datos.",
  },
];

export default function SeguridadPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Seguridad"
        title="Cómo cuidamos el dinero y los datos."
        lead="Infraestructura de pagos significa que un error cuesta dinero de alguien. Estas son las reglas con las que construimos, y lo que todavía falta."
      />
      <Section id="practicas" className="pt-6 md:pt-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PRACTICES.map((p) => {
            const Icon = p.icon;
            return (
              <article key={p.t} className="rounded-2xl border border-line bg-surface/85 p-6">
                <Icon className="size-5 text-banana-fg" aria-hidden />
                <h2 className="text-h3 mt-4 text-ink">{p.t}</h2>
                <p className="mt-2 text-[15px] text-muted">{p.d}</p>
              </article>
            );
          })}
        </div>
      </Section>
      <Guarantees />
      <Architecture />
      <Section id="regulacion">
        <SectionHead
          eyebrow="Regulación"
          title="Quién hace qué, y bajo qué reglas."
          lead="Lo decimos claro para que nadie confunda una beta con un banco."
        />
        <div className="grid gap-4 md:grid-cols-3">
          {REG.map((r) => (
            <article key={r.t} className="rounded-2xl border border-line bg-surface/85 p-6">
              <Scale className="size-5 text-subtle" aria-hidden />
              <h3 className="text-h3 mt-4 text-ink">{r.t}</h3>
              <p className="mt-2 text-[15px] text-muted">{r.d}</p>
            </article>
          ))}
        </div>
        <p className="mt-6 rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <strong className="text-ink">Estado actual:</strong> beta en testnet de Stellar. No custodiamos ni movemos dinero real. Los flujos de pesos de
          esta página son diseño y simulación hasta tener el sandbox de Etherfuse y la opinión legal.
        </p>
      </Section>
      <Section id="divulgacion" className="pb-28">
        <div className="grid gap-6 rounded-2xl border border-line bg-surface/85 p-6 sm:p-10 md:grid-cols-[auto_1fr] md:items-start">
          <ShieldAlert className="size-8 text-banana-fg" aria-hidden />
          <div>
            <h2 className="text-h2 text-ink">Divulgación responsable</h2>
            <p className="text-lead mt-3 max-w-2xl">
              Si encuentras una falla, no la explotes ni accedas a datos de otros. Repórtala en privado y te respondemos en menos de 72 horas.
            </p>
            <ul className="mt-5 grid gap-2 text-[15px] text-muted">
              <li>· Incluye pasos para reproducir y el endpoint afectado.</li>
              <li>· No hagas pruebas de carga ni de denegación de servicio.</li>
              <li>
                · Nuestro archivo{" "}
                <a
                  href="/.well-known/security.txt"
                  className="font-mono text-[14px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-banana"
                >
                  security.txt
                </a>{" "}
                (RFC 9116) ya está publicado. Todavía no hay correo del equipo: lo agregaremos ahí y aquí al abrir la beta privada.
              </li>
            </ul>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
