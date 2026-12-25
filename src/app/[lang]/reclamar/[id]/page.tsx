import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { headers } from "next/headers";
import { ArrowUpRight, CircleCheck, CircleDashed, Clock, TriangleAlert, Undo2 } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Rutas } from "@/components/compacto/Rutas";
import { ApiError, clientIpFromHeaders } from "@/lib/server/http";
import { CLAIM_ID_RE, type ClaimState, type ClaimStatus, type Movement } from "@/lib/server/payments";
import { leerSaldo } from "@/lib/server/reclamar-saldo";
import { explorerAccount } from "@/lib/server/settlement";
import { Detalle } from "@/components/compacto/Detalle";
import { ReclamarConFreighter } from "@/components/reclamar/ReclamarConFreighter";
import { SaldoEnVivo, SegunEstado } from "@/components/reclamar/SaldoEnVivo";
import { idioma } from "@/lib/idioma-servidor";
import { ruta, type Lang } from "@/lib/i18n";

/* Página pública de un saldo reclamable de PRUEBA (POST /api/v1/claims). Todo se lee en vivo de Horizon de testnet:
   no hay base de datos. Sin mascota: aquí hay montos. */

/* Única página con parámetro dinámico: el Nav y el fondo del layout leen usePathname() fuera de Suspense, y con un [id]
   esa ruta no se conoce al prerenderizar. La página se arma por petición (lee Horizon), así que la sacamos de la
   validación de navegación instantánea en vez de tocar componentes compartidos. */
export const instant = false;

const META = {
  en: {
    // Neutro: el título sale antes de saber si el saldo existe (si no existe, la página muestra el aviso).
    title: "Test balance (testnet)",
    description: "Status of a test claimable balance on Stellar testnet and how to claim it. No real value.",
  },
  es: {
    title: "Saldo de prueba (testnet)",
    description: "Estado de un saldo reclamable de prueba en la testnet de Stellar y cómo reclamarlo. Sin valor real.",
  },
} satisfies Record<Lang, { title: string; description: string }>;

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...META[await idioma()],
    robots: { index: false, follow: false },
    // Sin canonical: el del layout raíz («/») no aplica a un saldo, y la página no se indexa.
    alternates: { canonical: null },
  };
}

const LAB = "https://lab.stellar.org/";
const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX" };
const fmtDate = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleString(LOCALE[lang], { timeZone: "America/Mexico_City", dateStyle: "long", timeStyle: "short" });
const short = (v: string, keep = 6) => (v.length > keep * 2 + 1 ? `${v.slice(0, keep)}…${v.slice(-keep)}` : v);

const STATUS_TX: Record<Lang, Record<ClaimStatus, { label: string; text: string }>> = {
  en: {
    pending: { label: "Ready to claim", text: "The destination account can still claim this balance." },
    expired: { label: "Expired", text: "The deadline passed without a claim. Now only the Mongli.mou account can reclaim it." },
    claimed: { label: "Claimed", text: "The destination account already claimed it." },
    reclaimed: { label: "Reclaimed", text: "It expired and the Mongli.mou account reclaimed it." },
  },
  es: {
    pending: { label: "Por reclamar", text: "La cuenta destino todavía puede reclamar este saldo." },
    expired: { label: "Venció", text: "Pasó el plazo sin reclamarse. Ahora solo la cuenta de Mongli.mou lo puede recuperar." },
    claimed: { label: "Reclamado", text: "La cuenta destino ya lo reclamó." },
    reclaimed: { label: "Recuperado", text: "Venció y la cuenta de Mongli.mou lo recuperó." },
  },
};

const STATUS: Record<ClaimStatus, { icon: React.ReactNode; tone: string }> = {
  pending: {
    icon: <Clock className="size-5" aria-hidden />,
    tone: "border-banana/50 bg-banana-soft text-ink",
  },
  expired: {
    icon: <CircleDashed className="size-5" aria-hidden />,
    tone: "border-line-strong bg-surface-2 text-ink",
  },
  claimed: {
    icon: <CircleCheck className="size-5 text-leaf-fg" aria-hidden />,
    tone: "border-leaf/40 bg-leaf-soft text-ink",
  },
  reclaimed: {
    icon: <Undo2 className="size-5" aria-hidden />,
    tone: "border-line-strong bg-surface-2 text-ink",
  },
};

const TX = {
  en: {
    nuevaPestana: "(opens in a new tab)",
    horizon: "We couldn't read Stellar testnet Horizon right now.",
    limitado: "Too many balance lookups right now.",
    errTitulo: "We couldn't load the balance",
    errRecarga: "Reload the page in a few seconds.",
    saldo: "Balance",
    sinValor: "Test asset on Stellar testnet. It has no real value.",
    puede: "Can be claimed by",
    vence: "Expires",
    vencio: "Expired or expires",
    horaMx: "(Central Mexico time)",
    balanceId: "Balance id (balanceId)",
    reclamado: "Claimed",
    recuperado: "Reclaimed",
    tx: "transaction",
    origen: "Origin and transaction",
    creado: "Created",
    enviado: "Sent by",
    cuenta: "Mongli.mou testnet account",
    como: "How to claim it",
    vencioTexto: "It expired: the destination account can no longer claim it.",
    yaTexto: "Already claimed: the balance is in the destination account. Nothing else to do.",
    llave: "Never paste your secret key (it starts with S) into a web page. Mongli.mou will never ask for it.",
    cargando: "Loading the balance from testnet Horizon…",
    rutaActual: "This balance",
    eyebrow: "Claimable balance · testnet",
    h1: "You were sent a test balance",
    h1Cargando: "Test balance",
    lead: "A real claimable balance on Stellar testnet, read live from Horizon. You claim it with your own wallet. It has no real value.",
  },
  es: {
    nuevaPestana: "(se abre en otra pestaña)",
    horizon: "No pudimos leer Horizon de testnet en este momento.",
    limitado: "Demasiadas consultas de saldos en este momento.",
    errTitulo: "No pudimos cargar el saldo",
    errRecarga: "Recarga la página en unos segundos.",
    saldo: "Saldo",
    sinValor: "De prueba, en la testnet de Stellar. No tiene valor real.",
    puede: "Lo puede reclamar",
    vence: "Vence",
    vencio: "Venció o vence",
    horaMx: "(hora del centro de México)",
    balanceId: "Id del saldo (balanceId)",
    reclamado: "Reclamado",
    recuperado: "Recuperado",
    tx: "transacción",
    origen: "Origen y transacción",
    creado: "Creado",
    enviado: "Enviado por",
    cuenta: "cuenta de Mongli.mou en testnet",
    como: "Cómo reclamarlo",
    vencioTexto: "Venció: la cuenta destino ya no lo puede reclamar.",
    yaTexto: "Ya se reclamó: el saldo está en la cuenta destino. No hay nada más que hacer.",
    llave: "Nunca pegues tu llave secreta (empieza con S) en una página web. Mongli.mou no te la va a pedir.",
    cargando: "Cargando el saldo desde Horizon de testnet…",
    rutaActual: "Este saldo",
    eyebrow: "Saldo reclamable · testnet",
    h1: "Te mandaron un saldo de prueba",
    h1Cargando: "Saldo de prueba",
    lead: "Un claimable balance real en la testnet de Stellar, leído en vivo de Horizon. Lo reclamas con tu propia wallet. No tiene valor real.",
  },
} satisfies Record<Lang, unknown>;

function ExtLink({ href, lang, children }: { href: string; lang: Lang; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-banana-fg underline-offset-4 hover:underline">
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{TX[lang].nuevaPestana}</span>
    </a>
  );
}

type Loaded = { ok: true; m: Movement; state: ClaimState; hot: string } | { ok: false; message: string } | null;

async function load(id: string, ip: string, lang: Lang): Promise<Loaded> {
  try {
    // Memoria corta compartida por todas las visitas (src/lib/server/reclamar-saldo.ts): no consulta Horizon cada vez.
    // Lo que sí llega a Horizon gasta cupo de la IP y de la instancia ahí mismo: esta página también se pide sin pasar
    // por el Proxy (peticiones RSC), así que el límite del Proxy no basta.
    const saldo = await leerSaldo(id, ip);
    if (!saldo) return null;
    return { ok: true, ...saldo };
  } catch (err) {
    if (err instanceof ApiError && err.code === "lookups_limited") return { ok: false, message: TX[lang].limitado };
    // Los mensajes de la API están en español: en inglés se muestra el aviso general.
    return { ok: false, message: err instanceof ApiError && lang === "es" ? err.message : TX[lang].horizon };
  }
}

async function ClaimDetail({ params, lang }: { params: Promise<{ id: string }>; lang: Lang }) {
  const x = TX[lang];
  await connection();
  // El Proxy (src/proxy.ts) deja pasar «CLM_<HEX>» sin distinguir mayúsculas: llega aquí.
  // Es el mismo hash en hex, así que se normaliza a minúsculas y se muestra el mismo saldo (no un 200 vacío).
  const id = (await params).id.toLowerCase();
  if (!CLAIM_ID_RE.test(id)) notFound();
  const res = await load(id, clientIpFromHeaders(await headers()), lang);
  if (res === null) notFound();
  if (!res.ok) {
    return (
      <>
        <Encabezado lang={lang} h1={x.h1Cargando} lead={x.lead} />
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-5">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          <div>
            <p className="font-semibold text-ink">{x.errTitulo}</p>
            <p className="mt-1 text-sm text-muted">
              {res.message} {x.errRecarga}
            </p>
          </div>
        </div>
      </>
    );
  }
  const { m, state } = res;
  const r = (href: string, children: React.ReactNode) => (
    <ExtLink href={href} lang={lang}>
      {children}
    </ExtLink>
  );
  const insignia = (s: ClaimStatus) => (
    <>
      <p className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${STATUS[s].tone}`}>
        {STATUS[s].icon} {STATUS_TX[lang][s].label}
      </p>
      <p className="mt-2 text-sm text-muted">{STATUS_TX[lang][s].text}</p>
    </>
  );
  return (
    <SaldoEnVivo>
      <Encabezado lang={lang} h1={x.h1} lead={x.lead} />
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:gap-6">
        <section aria-labelledby="saldo-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="saldo-title" className="sr-only">
            {x.saldo}
          </h2>
          <SegunEstado
            servidor={state.status}
            vistas={{ pending: insignia("pending"), expired: insignia("expired"), claimed: insignia("claimed"), reclaimed: insignia("reclaimed") }}
          />
          <p className="mt-4 font-mono text-4xl font-bold text-ink">
            {Number(m.amount).toLocaleString(LOCALE[lang], { maximumFractionDigits: 7 })} <span className="text-2xl">{m.asset}</span>
          </p>
          <p className="mt-1 text-sm text-subtle">{x.sinValor}</p>
          <dl className="mt-4 grid gap-2.5 text-sm">
            <div>
              <dt className="text-subtle">{x.puede}</dt>
              <dd className="mt-0.5 break-all font-mono text-ink">{m.destination}</dd>
            </div>
            {m.expiresAt && (
              <div>
                <dt className="text-subtle">
                  <SegunEstado servidor={state.status} vistas={{ pending: x.vence, expired: x.vencio, claimed: x.vencio, reclaimed: x.vencio }} />
                </dt>
                <dd className="mt-0.5 text-ink">
                  {fmtDate(m.expiresAt, lang)} {x.horaMx}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-subtle">{x.balanceId}</dt>
              <dd className="mt-0.5 break-all font-mono text-[13px] text-ink select-all">{m.balanceId}</dd>
            </div>
            {state.claimHash && (
              <div>
                <dt className="text-subtle">{state.status === "reclaimed" ? x.recuperado : x.reclamado}</dt>
                <dd className="mt-0.5 text-ink">
                  {state.claimedAt ? `${fmtDate(state.claimedAt, lang)} · ` : ""}
                  {r(`https://stellar.expert/explorer/testnet/tx/${state.claimHash}`, `${x.tx} ${short(state.claimHash)}`)}
                </dd>
              </div>
            )}
          </dl>
          <Detalle resumen={x.origen} className="mt-3">
            <dl className="grid gap-2.5">
              <div>
                <dt className="text-subtle">{x.creado}</dt>
                <dd className="mt-0.5 text-ink">
                  {fmtDate(m.createdAt, lang)} · {r(`https://stellar.expert/explorer/testnet/tx/${m.hash}`, `${x.tx} ${short(m.hash)}`)}
                </dd>
              </div>
              <div>
                <dt className="text-subtle">{x.enviado}</dt>
                <dd className="mt-0.5">
                  {r(explorerAccount(res.hot), `${x.cuenta} (${short(res.hot)})`)}
                </dd>
              </div>
            </dl>
          </Detalle>
        </section>

        <section aria-labelledby="como-title" className="rounded-2xl border border-line bg-surface/70 p-5 sm:p-6">
          <h2 id="como-title" className="text-h3 text-ink">
            {x.como}
          </h2>
          {/* Después de reclamar no se vuelve a pedir esta página: el resultado y su hash se quedan aunque el servidor o
              Horizon fallen, y la tarjeta de al lado cambia con lo que confirmó el botón. */}
          <ReclamarConFreighter
            saldo={{ balanceId: m.balanceId!, asset: m.asset, amount: m.amount, destination: m.destination, expiresAt: m.expiresAt }}
            cerrado={state.status === "pending" ? undefined : state.status === "claimed" ? x.yaTexto : x.vencioTexto}
            aMano={<PasosAMano lang={lang} m={m} />}
          />
          <p className="mt-4 rounded-xl border border-line bg-surface-2/60 p-3.5 text-sm text-muted">
            {x.llave}
          </p>
        </section>
      </div>
    </SaldoEnVivo>
  );
}

/** Los pasos para reclamar sin el botón: con Freighter y Stellar Laboratory. */
function PasosAMano({ lang, m }: { lang: Lang; m: Movement }) {
  const lab = (
    <ExtLink href={LAB} lang={lang}>
      Stellar Laboratory
    </ExtLink>
  );
  return lang === "es" ? (
    <ol className="list-decimal space-y-2.5 pl-5">
      <li>
        Abre <strong className="text-ink">Freighter</strong> y cámbialo a <strong className="text-ink">Testnet</strong>. Usa la
        cuenta que termina en <span className="font-mono text-ink">{m.destination.slice(-6)}</span>. Si todavía no existe en
        testnet, fondéala primero con Friendbot (desde{" "}
        <a href={ruta(lang, "/estado")} className="font-semibold text-ink underline underline-offset-4">
          /estado
        </a>
        ).
      </li>
      <li>
        En {lab}, elige la red Testnet y arma una transacción con la operación{" "}
        <strong className="text-ink">Claim Claimable Balance</strong>. Pega el balanceId de esta página.
      </li>
      <li>Fírmala con Freighter y envíala. Recarga esta página unos segundos después: dirá «Reclamado».</li>
      {m.asset === "USDC" && (
        <li>
          Para recibir USDC de prueba tu cuenta necesita trustline al USDC de Circle (emisor{" "}
          <span className="break-all font-mono text-[13px] text-ink">GBBD47IF…LFLA5</span>) antes de reclamar.
        </li>
      )}
    </ol>
  ) : (
    <ol className="list-decimal space-y-2.5 pl-5">
      <li>
        Open <strong className="text-ink">Freighter</strong> and switch it to <strong className="text-ink">Testnet</strong>. Use
        the account ending in <span className="font-mono text-ink">{m.destination.slice(-6)}</span>. If it doesn&apos;t exist on
        testnet yet, fund it first with Friendbot (from{" "}
        <a href={ruta(lang, "/estado")} className="font-semibold text-ink underline underline-offset-4">
          /estado
        </a>
        ).
      </li>
      <li>
        In {lab}, pick the Testnet network and build a transaction with the{" "}
        <strong className="text-ink">Claim Claimable Balance</strong> operation. Paste the balanceId from this page.
      </li>
      <li>Sign it with Freighter and submit it. Reload this page a few seconds later: it will say “Claimed”.</li>
      {m.asset === "USDC" && (
        <li>
          To receive test USDC your account needs a trustline to Circle&apos;s USDC (issuer{" "}
          <span className="break-all font-mono text-[13px] text-ink">GBBD47IF…LFLA5</span>) before claiming.
        </li>
      )}
    </ol>
  );
}

function Skeleton({ lang }: { lang: Lang }) {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <span className="sr-only">{TX[lang].cargando}</span>
      <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface-2/60" />
      <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface-2/40" />
    </div>
  );
}

/* Encabezado propio (mismo estilo que PageHero) para que la ruta diga «Este saldo» y no el id clm_… completo.
   Va DENTRO del <Suspense>: mientras se lee Horizon sale un título neutro («Saldo de prueba»). Si el saldo no
   existe, el aviso de no encontrado reemplaza todo y nunca se lee «Te mandaron un saldo de prueba». */
function Encabezado({ lang, h1, lead }: { lang: Lang; h1: string; lead: string }) {
  const x = TX[lang];
  return (
    <header className="pb-6 pt-6 md:pt-10">
      <Rutas actual={x.rutaActual} />
      <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
        <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
        {x.eyebrow}
      </p>
      <h1 className="text-h2 max-w-3xl text-ink md:text-[2.9rem]">{h1}</h1>
      <p className="text-lead mt-3 max-w-2xl">{lead}</p>
    </header>
  );
}

export default async function ReclamarPage({ params }: { params: Promise<{ id: string }> }) {
  const lang = await idioma();
  const x = TX[lang];
  return (
    <PageShell>
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <Suspense
          fallback={
            <>
              <Encabezado lang={lang} h1={x.h1Cargando} lead={x.cargando} />
              <Skeleton lang={lang} />
            </>
          }
        >
          <ClaimDetail params={params} lang={lang} />
        </Suspense>
      </div>
    </PageShell>
  );
}
