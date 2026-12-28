import { Database, Fingerprint, Gauge, KeyRound, Lock, Scale, ShieldAlert, Webhook } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section } from "@/components/sections/Section";
import { Architecture } from "@/components/sections/Architecture";
import { Guarantees } from "@/components/sections/Trust";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";
import { idioma, metaPagina } from "@/lib/idioma-servidor";
import Link from "next/link";
import { ruta, type Lang } from "@/lib/i18n";

export async function generateMetadata() {
  return metaPagina("/seguridad", {
    es: {
      title: "Seguridad y regulación",
      description:
        "Cómo cuida Mongli.mou el dinero y los datos: passkeys en el dispositivo, reglas en la base de datos, idempotencia, webhooks firmados de prueba, límites de tasa y qué falta antes de mainnet.",
    },
    en: {
      title: "Security and regulation",
      description:
        "How Mongli.mou protects money and data: passkeys on the device, database rules, idempotency, signed test webhooks, rate limits and what's still missing before mainnet.",
    },
  });
}

type Texto = { t: string; corto: React.ReactNode; d: string };

/* Enlace a otra página del sitio en el idioma del texto (/wallets o /es/wallets). */
function Ir({ lang, href }: { lang: Lang; href: string }) {
  return (
    <Link href={ruta(lang, href)} className="font-medium text-ink underline underline-offset-4 hover:text-banana-fg">
      {href}
    </Link>
  );
}

/* `corto` siempre a la vista (lleva los avisos de testnet / modo prueba); `d` es la explicación completa, plegada. */
const PRACTICES: ({ icon: typeof Fingerprint } & Record<Lang, Texto>)[] = [
  {
    icon: Fingerprint,
    es: {
      t: "No vemos llaves privadas",
      corto: (
        <>
          Las wallets con passkey (demo en <Ir lang="es" href="/wallets" />, testnet) se firman en tu dispositivo.
        </>
      ),
      d: "Se firman con la passkey de tu dispositivo (secp256r1) y el contrato verifica la firma. Nosotros solo vemos la llave pública; si tu passkey se sincroniza, la guarda tu sistema (iCloud o Google), no Mongli.",
    },
    en: {
      t: "We never see private keys",
      corto: (
        <>
          Passkey wallets (demo at <Ir lang="en" href="/wallets" />, testnet) are signed on your device.
        </>
      ),
      d: "They're signed with your device's passkey (secp256r1) and the contract verifies the signature. We only see the public key; if your passkey syncs, your system (iCloud or Google) stores it, not us.",
    },
  },
  {
    icon: Database,
    es: {
      t: "Reglas en la base de datos",
      corto: "Las órdenes de prueba de la rampa se guardan en Postgres, que valida sus montos y no deja saltarse estados.",
      d: "Se valida con CHECK y triggers, no solo en el código. El mismo esquema ya trae el ledger, los topes KYC y la CLABE de retiro, probados en CI; la API todavía no los usa.",
    },
    en: {
      t: "Rules in the database",
      corto: "Test ramp orders are stored in Postgres, which validates their amounts and doesn't let states be skipped.",
      d: "CHECK constraints and triggers enforce it, not just the code. The same schema already has the ledger, KYC limits and payout CLABE, tested in CI; the API doesn't use them yet.",
    },
  },
  {
    icon: KeyRound,
    es: {
      t: "Idempotencia en órdenes y pagos",
      corto: "Las órdenes de la rampa, los pagos y los saldos reclamables de prueba exigen Idempotency-Key: repetir la petición devuelve lo mismo y no crea ni paga otra vez.",
      d: "En la rampa, la base guarda qué orden creó cada llave, y cada orden se paga una sola vez. En los pagos, la llave se convierte en una marca dentro de la transacción, y una cuenta marcador hace que la red rechace un segundo envío con esa llave.",
    },
    en: {
      t: "Idempotency on orders and payments",
      corto: "Test ramp orders, payments and claimable balances require an Idempotency-Key: repeating the request returns the same thing and never creates or pays again.",
      d: "On the ramp, the database stores which order each key created, and each order is paid only once. On payments, the key becomes a marker inside the transaction, and a marker account makes the network reject a second submission with that key.",
    },
  },
  {
    icon: Webhook,
    es: {
      t: "Webhooks firmados (testnet)",
      corto: (
        <>
          Firmados con HMAC-SHA256: payment.completed, claim.created y los ramp.order.* llegan a tu webhookUrl; también hay
          eventos de ejemplo desde <Ir lang="es" href="/consola" />.
        </>
      ),
      d: "Llevan marca de tiempo (Standard Webhooks). Los de la rampa se guardan con la orden y se intentan 10 veces en unos 3 días; puedes consultar cada intento. Los de pagos y saldos reclamables se intentan 3 veces y no se guardan.",
    },
    en: {
      t: "Signed webhooks (testnet)",
      corto: (
        <>
          Signed with HMAC-SHA256: payment.completed, claim.created and the ramp.order.* events reach your webhookUrl; sample events
          are also available from <Ir lang="en" href="/consola" />.
        </>
      ),
      d: "They carry a timestamp (Standard Webhooks). Ramp events are stored with the order and get 10 attempts over about 3 days; you can look up every attempt. Payment and claim events get 3 attempts and aren't stored.",
    },
  },
  {
    icon: Gauge,
    es: {
      t: "Límites por IP y por llave",
      corto: "Sin llave: 60 peticiones/min por IP (luego 429). Con sk_test, verificación y cotización suben a 300/min por app. Las llaves de prueba vencen a los 30 días.",
      d: "El contador vive en la memoria de cada instancia del servidor, y las llaves de prueba no guardan estado. Los topes globales de la beta (patrocinador de comisiones, pagos y saldos reclamables de prueba, liquidaciones de la rampa y órdenes de Etherfuse sin depósito) los comparten todas las apps y se pueden gastar sin cuenta (las llaves de prueba se crean sin registrarse): unas pocas conexiones pueden agotarlos y, hasta que se renueva su ventana, nadie puede usar esa parte. Llevarlos a la base de datos con cupos por app está en el plan; todavía no está hecho.",
    },
    en: {
      t: "Limits per IP and per key",
      corto: "Without a key: 60 requests/min per IP (then 429). With sk_test, verification and quotes go up to 300/min per app. Test keys expire after 30 days.",
      d: "The counter lives in the memory of each server instance, and test keys are stateless. The beta's global caps (fee sponsor, test payments and claimable balances, ramp settlements and Etherfuse orders without a deposit) are shared by every app and can be spent without an account (test keys are created without signing up): a few connections can use them up, and until their window resets nobody can use that part. Moving them to the database with per-app quotas is planned; it isn't done yet.",
    },
  },
  {
    icon: Lock,
    es: {
      t: "Datos mínimos",
      corto: "Hoy no pedimos documentos de identidad.",
      d: "Cuando haya KYC, los procesará el proveedor y nosotros guardaremos el resultado y el nivel, no las fotos.",
    },
    en: {
      t: "Minimal data",
      corto: "Today we don't ask for ID documents.",
      d: "When there's KYC, the provider will process the documents and we'll store the result and the level, not the photos.",
    },
  },
];

const REG: Record<Lang, Texto[]> = {
  es: [
    {
      t: "Contraparte para pesos (planeada)",
      corto: "Planeamos usar Etherfuse para MXN ↔ USDC y SPEI. Hoy solo usamos su sandbox, con pesos simulados y USDC de prueba; todavía no hay acuerdo firmado para producción.",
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
  ],
  en: [
    {
      t: "Peso counterparty (planned)",
      corto: "We plan to use Etherfuse for MXN ↔ USDC and SPEI. Today we only use its sandbox, with simulated pesos and test USDC; there's no signed production agreement yet.",
      d: "Before mainnet we'll review its license in Mexico.",
    },
    {
      t: "Anti-money laundering (AML)",
      corto: "Before mainnet: a legal opinion, reporting thresholds and tiered KYC with per-user limits.",
      d: "Virtual assets are a vulnerable activity under Mexican AML law (LFPIORPI, art. 17, sec. XVI).",
    },
    {
      t: "Personal data",
      corto: "Today the waitlist stores no data.",
      d: "We'll publish a privacy notice under Mexico's personal data protection law before collecting emails or identity data.",
    },
  ],
};

const TEXTO = {
  es: {
    apartados: ["Prácticas", "Garantías", "Arquitectura", "Regulación", "Reportar fallas"],
    eyebrow: "Seguridad",
    title: "Cómo cuidamos el dinero y los datos.",
    lead: "Un error en pagos cuesta dinero de alguien. Estas son nuestras reglas, y lo que todavía falta.",
    practicas: "Prácticas",
    regulacion: "Regulación",
    regH2: "Quién hace qué, y bajo qué reglas.",
    estado: "Estado actual:",
    estadoTxt:
      " beta en testnet de Stellar. No custodiamos ni movemos dinero real. Mongli.mou no es banco ni institución de fondos de pago electrónico. Los flujos de pesos de esta página son diseño y simulación, hoy con el sandbox de Etherfuse, hasta tener un acuerdo de producción y la opinión legal.",
    divH2: "Divulgación responsable",
    divP: "Si encuentras una falla, no la explotes ni accedas a datos de otros. Repórtala en privado y te respondemos en menos de 72 horas.",
    canal: "Repórtala con el reporte privado de vulnerabilidades de GitHub:",
    canalLink: "Reportar una vulnerabilidad",
    canalNota: "Solo tú y el equipo ven el reporte (necesitas una cuenta de GitHub). No abras un issue público ni lo mandes por Telegram.",
    nuestro: "Nuestro",
    publicado:
      "(RFC 9116) ya está publicado y apunta al mismo canal. Todavía no hay correo del equipo para reportes.",
    comoReportar: "Cómo reportar",
    pasos: ["· Incluye pasos para reproducir y el endpoint afectado.", "· No hagas pruebas de carga ni de denegación de servicio."],
  },
  en: {
    apartados: ["Practices", "Guarantees", "Architecture", "Regulation", "Report a flaw"],
    eyebrow: "Security",
    title: "How we protect money and data.",
    lead: "A bug in payments costs someone money. These are our rules, and what's still missing.",
    practicas: "Practices",
    regulacion: "Regulation",
    regH2: "Who does what, and under which rules.",
    estado: "Current status:",
    estadoTxt:
      " Stellar testnet beta. We don't hold or move real money. Mongli.mou is not a bank or an electronic payment funds institution. The peso flows on this page are design and simulation, today with the Etherfuse sandbox, until we have a production agreement and a legal opinion.",
    divH2: "Responsible disclosure",
    divP: "If you find a flaw, don't exploit it or access other people's data. Report it privately and we'll reply within 72 hours.",
    canal: "Report it through GitHub private vulnerability reporting:",
    canalLink: "Report a vulnerability",
    canalNota: "Only you and the team can see the report (you need a GitHub account). Don't open a public issue or send it over Telegram.",
    nuestro: "Our",
    publicado: "(RFC 9116) is already published and points to the same channel. There's no team email for reports yet.",
    comoReportar: "How to report",
    pasos: ["· Include steps to reproduce and the affected endpoint.", "· Don't run load or denial-of-service tests."],
  },
};

const IDS = ["practicas", "garantias", "arquitectura", "regulacion", "divulgacion"];

/** Canal de reportes: el reporte privado de vulnerabilidades de GitHub (activado en el repositorio). */
const REPORTE_GITHUB = "https://github.com/ALFA117/mongli-mou/security/advisories/new";

export default async function SeguridadPage() {
  const lang = await idioma();
  const x = TEXTO[lang];
  const apartados = IDS.map((id, i) => ({ id, label: x.apartados[i] }));
  return (
    <PageShell>
      <PageHero eyebrow={x.eyebrow} title={x.title} lead={x.lead} />
      <EnEstaPagina items={apartados} />
      <Section id="practicas" className="pt-8 md:pt-10">
        <h2 className="text-eyebrow mb-4 flex items-center gap-2.5 text-subtle">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
          {x.practicas}
        </h2>
        {/* Celular: una sola lista con separadores (menos bordes y huecos); desde sm, tarjetas en retícula. */}
        <div className="divide-y divide-line rounded-2xl border border-line bg-surface/85 sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent lg:grid-cols-3">
          {PRACTICES.map((practica) => {
            const Icon = practica.icon;
            const p = practica[lang];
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
          {x.regulacion}
        </p>
        <h2 className="text-h2 max-w-2xl text-ink">{x.regH2}</h2>
        <p className="mt-4 max-w-3xl rounded-xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          <strong className="text-ink">{x.estado}</strong>
          {x.estadoTxt}
        </p>
        <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface/85">
          {REG[lang].map((r) => (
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
            <h2 className="text-h3 text-ink">{x.divH2}</h2>
            <p className="mt-2 max-w-2xl text-[15px] text-muted">{x.divP}</p>
            <p className="mt-3 max-w-2xl text-[15px] text-muted">
              {x.canal}{" "}
              <a
                href={REPORTE_GITHUB}
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-banana"
              >
                {x.canalLink}
              </a>
              . {x.canalNota}
            </p>
            <p className="mt-3 max-w-2xl text-[15px] text-muted">
              {x.nuestro}{" "}
              <a
                href="/.well-known/security.txt"
                className="inline-flex min-h-10 items-center font-mono text-[14px] text-ink underline decoration-line-strong underline-offset-4 hover:decoration-banana"
              >
                security.txt
              </a>{" "}
              {x.publicado}
            </p>
            <Detalle resumen={x.comoReportar}>
              <ul className="grid gap-1.5">
                {x.pasos.map((paso) => (
                  <li key={paso}>{paso}</li>
                ))}
              </ul>
            </Detalle>
          </div>
        </div>
      </Section>
    </PageShell>
  );
}
