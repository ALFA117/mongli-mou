import type { Metadata } from "next";
import { Database, Fingerprint, Gauge, KeyRound, Lock, Scale, ShieldAlert, Webhook } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section } from "@/components/sections/Section";
import { Architecture } from "@/components/sections/Architecture";
import { Guarantees } from "@/components/sections/Trust";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";

export const metadata: Metadata = {
  title: "Seguridad y regulación",
  description:
    "Cómo cuida Mongli.mou el dinero y los datos: passkeys en el dispositivo, validaciones en la base de datos, idempotencia, webhooks firmados de prueba, límites de tasa y qué falta antes de mainnet.",
  alternates: { canonical: "/seguridad" },
};

/* `corto` siempre a la vista (lleva los avisos de testnet / modo prueba); `d` es la explicación completa, plegada. */
const PRACTICES = [
  {
    icon: Fingerprint,
    t: "No vemos llaves privadas",
    corto: "Las wallets con passkey (demo en /wallets, testnet) se firman en tu dispositivo.",
    d: "Se firman con la passkey de tu dispositivo (secp256r1) y el contrato verifica la firma. Nosotros solo vemos la llave pública; si tu passkey se sincroniza, la guarda tu sistema (iCloud o Google), no Mongli.",
  },
  {
    icon: Database,
    t: "Reglas en la base de datos",
    corto: "CLABE, RFC, CURP, montos y estados se validan en Postgres, además del código.",
    d: "Las transiciones de estado y los montos se validan con CHECK y triggers en Postgres.",
  },
  {
    icon: KeyRound,
    t: "Idempotencia en el esquema",
    corto: "Cada operación que mueve dinero exige Idempotency-Key. Hoy aplica en pagos y saldos reclamables de prueba en testnet.",
    d: "La llave se convierte en una marca dentro de la transacción y un reintento devuelve el mismo pago; una cuenta marcador en la misma transacción hace que la red rechace un segundo envío con esa llave. Con dinero real, la base guardará la respuesta; el esquema ya lo tiene.",
  },
  {
    icon: Webhook,
    t: "Webhooks firmados (modo prueba)",
    corto: "Eventos de ejemplo desde /consola, firmados con HMAC-SHA256. Aún no hay eventos reales.",
    d: "Los mandas a tu URL con marca de tiempo (Standard Webhooks), con hasta 3 intentos y espera creciente. Todavía no hay historial para reenviar.",
  },
  {
    icon: Gauge,
    t: "Límites por IP y por llave",
    corto: "Sin llave: 60 peticiones/min por IP (luego 429). Con sk_test, verificación y cotización suben a 300/min por app. Las llaves de prueba vencen a los 30 días.",
    d: "El contador vive en la memoria de cada instancia del servidor, y las llaves de prueba no guardan estado.",
  },
  {
    icon: Lock,
    t: "Datos mínimos",
    corto: "Hoy no pedimos documentos de identidad.",
    d: "Cuando haya KYC, los procesará el proveedor y nosotros guardaremos el resultado y el nivel, no las fotos.",
  },
];

const REG = [
  {
    t: "Contraparte para pesos (planeada)",
    corto: "Planeamos usar Etherfuse para MXN ↔ USDC y SPEI. Todavía no hay acuerdo firmado: hoy esa parte está simulada.",
    d: "Antes de mainnet revisaremos su licencia en México.",
  },
  {
    t: "Prevención de lavado (PLD)",
    corto: "Antes de mainnet: opinión legal, umbrales de aviso y KYC por niveles con límites por usuario.",
    d: "Los activos virtuales son actividad vulnerable (LFPIORPI, art. 17, fr. XVI).",
  },
  {
    t: "Datos personales",
    corto: "Hoy la lista de espera no guarda datos.",
    d: "Publicaremos un aviso de privacidad conforme a la ley mexicana de datos personales antes de recolectar correos o identidad.",
  },
];

const APARTADOS = [
  { id: "practicas", label: "Prácticas" },
  { id: "garantias", label: "Garantías" },
  { id: "arquitectura", label: "Arquitectura" },
  { id: "regulacion", label: "Regulación" },
  { id: "divulgacion", label: "Reportar fallas" },
];

export default function SeguridadPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Seguridad"
        title="Cómo cuidamos el dinero y los datos."
        lead="Un error en pagos cuesta dinero de alguien. Estas son nuestras reglas, y lo que todavía falta."
      />
      <EnEstaPagina items={APARTADOS} />
      <Section id="practicas" className="pt-8 md:pt-10">
        <h2 className="text-eyebrow mb-4 flex items-center gap-2.5 text-subtle">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
          Prácticas
        </h2>
        {/* Celular: una sola lista con separadores (menos bordes y huecos); desde sm, tarjetas en retícula. */}
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface/85 sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent lg:grid-cols-3">
          {PRACTICES.map((p) => {
            const Icon = p.icon;
            return (
              <article key={p.t} className="px-4 pb-1 pt-3.5 sm:rounded-2xl sm:border sm:border-line sm:bg-surface/85 sm:p-5">
                <h3 className="flex items-center gap-2.5 font-semibold text-ink">
                  <Icon className="size-5 shrink-0 text-banana-fg" aria-hidden />
                  {p.t}
                </h3>
                <p className="mt-1.5 text-[15px] text-muted">{p.corto}</p>
                <Detalle className="mt-0.5">{p.d}</Detalle>
              </article>
            );
          })}
        </div>
      </Section>
      <Guarantees enSeguridad />
      <Architecture />
      <Section id="regulacion">
        <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
          Regulación
        </p>
        <h2 className="text-h2 max-w-2xl text-ink">Quién hace qué, y bajo qué reglas.</h2>
        <p className="mt-4 max-w-3xl rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <strong className="text-ink">Estado actual:</strong> beta en testnet de Stellar. No custodiamos ni movemos dinero real. Mongli.mou no es banco ni
          institución de fondos de pago electrónico. Los flujos de pesos de esta página son diseño y simulación hasta tener el sandbox de Etherfuse y la
          opinión legal.
        </p>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface/85">
          {REG.map((r) => (
            <li key={r.t} className="grid gap-1 px-4 pb-1 pt-3.5 sm:p-5 md:grid-cols-[16rem_1fr] md:gap-6">
              <h3 className="flex items-start gap-2.5 font-semibold text-ink">
                <Scale className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden />
                {r.t}
              </h3>
              <div>
                <p className="text-[15px] text-muted">{r.corto}</p>
                <Detalle className="mt-0.5">{r.d}</Detalle>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="divulgacion" className="pb-20 md:pb-24">
        <div className="grid gap-4 rounded-2xl border border-line bg-surface/85 p-5 sm:p-8 md:grid-cols-[auto_1fr] md:items-start md:gap-6">
          <ShieldAlert className="size-7 text-banana-fg" aria-hidden />
          <div>
            <h2 className="text-h3 text-ink">Divulgación responsable</h2>
            <p className="mt-2 max-w-2xl text-[15px] text-muted">
              Si encuentras una falla, no la explotes ni accedas a datos de otros. Repórtala en privado y te respondemos en menos de 72 horas.
            </p>
            <p className="mt-3 max-w-2xl text-[15px] text-muted">
              Nuestro{" "}
              <a
                href="/.well-known/security.txt"
                className="inline-flex min-h-10 items-center font-mono text-[14px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-banana"
              >
                security.txt
              </a>{" "}
              (RFC 9116) ya está publicado. Todavía no hay correo del equipo: lo agregaremos en security.txt y aquí al abrir la beta
              privada.
            </p>
            <Detalle resumen="Cómo reportar">
              <ul className="grid gap-1.5">
                <li>· Incluye pasos para reproducir y el endpoint afectado.</li>
                <li>· No hagas pruebas de carga ni de denegación de servicio.</li>
              </ul>
            </Detalle>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
