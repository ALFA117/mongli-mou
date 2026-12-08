import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, CircleCheck, CircleDashed, Clock, TriangleAlert, Undo2 } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Rutas } from "@/components/compacto/Rutas";
import { ApiError } from "@/lib/server/http";
import { CLAIM_ID_RE, getClaimState, readMovement, type ClaimState, type ClaimStatus, type Movement } from "@/lib/server/payments";
import { explorerAccount, getHotAccount } from "@/lib/server/settlement";
import { Detalle } from "@/components/compacto/Detalle";

/* Página pública de un saldo reclamable de PRUEBA (POST /api/v1/claims). Todo se lee en vivo de Horizon de testnet:
   no hay base de datos. Sin mascota: aquí hay montos. */

/* Única página con parámetro dinámico: el Nav y el fondo del layout leen usePathname() fuera de Suspense, y con un [id]
   esa ruta no se conoce al prerenderizar. La página se arma por petición (lee Horizon), así que la sacamos de la
   validación de navegación instantánea en vez de tocar componentes compartidos. */
export const instant = false;

export const metadata: Metadata = {
  title: "Reclamar saldo de prueba (testnet)",
  description: "Estado de un saldo reclamable de prueba en la testnet de Stellar y cómo reclamarlo. Sin valor real.",
  robots: { index: false, follow: false },
  // Sin canonical: el del layout raíz («/») no aplica a un saldo, y la página no se indexa.
  alternates: { canonical: null },
};

const LAB = "https://lab.stellar.org/";
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "long", timeStyle: "short" });
const short = (v: string, keep = 6) => (v.length > keep * 2 + 1 ? `${v.slice(0, keep)}…${v.slice(-keep)}` : v);

const STATUS: Record<ClaimStatus, { label: string; text: string; icon: React.ReactNode; tone: string }> = {
  pending: {
    label: "Por reclamar",
    text: "La cuenta destino todavía puede reclamar este saldo.",
    icon: <Clock className="size-5" aria-hidden />,
    tone: "border-banana/50 bg-banana-soft text-ink",
  },
  expired: {
    label: "Venció",
    text: "Pasó el plazo sin reclamarse. Ahora solo la cuenta de Mongli.mou lo puede recuperar.",
    icon: <CircleDashed className="size-5" aria-hidden />,
    tone: "border-line-strong bg-surface-2 text-ink",
  },
  claimed: {
    label: "Reclamado",
    text: "La cuenta destino ya lo reclamó.",
    icon: <CircleCheck className="size-5 text-leaf-fg" aria-hidden />,
    tone: "border-leaf/40 bg-leaf-soft text-ink",
  },
  reclaimed: {
    label: "Recuperado",
    text: "Venció y la cuenta de Mongli.mou lo recuperó.",
    icon: <Undo2 className="size-5" aria-hidden />,
    tone: "border-line-strong bg-surface-2 text-ink",
  },
};

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-banana-fg underline-offset-4 hover:underline">
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
  );
}

type Loaded = { ok: true; m: Movement; state: ClaimState; hot: string } | { ok: false; message: string } | null;

async function load(id: string): Promise<Loaded> {
  try {
    const hot = await getHotAccount();
    const m = await readMovement(id.slice(4), hot);
    if (!m || m.kind !== "claim") return null;
    return { ok: true, m, state: await getClaimState(m, hot), hot: hot.publicKey };
  } catch (err) {
    return { ok: false, message: err instanceof ApiError ? err.message : "No pudimos leer Horizon de testnet en este momento." };
  }
}

async function ClaimDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  // El enrutador de Next no distingue mayúsculas en la reescritura de next.config.ts: «CLM_<HEX>» llega aquí.
  // Es el mismo hash en hex, así que se normaliza a minúsculas y se muestra el mismo saldo (no un 200 vacío).
  const id = (await params).id.toLowerCase();
  if (!CLAIM_ID_RE.test(id)) notFound();
  const res = await load(id);
  if (res === null) notFound();
  if (!res.ok) {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-5">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div>
          <p className="font-semibold text-ink">No pudimos cargar el saldo</p>
          <p className="mt-1 text-sm text-muted">{res.message} Recarga la página en unos segundos.</p>
        </div>
      </div>
    );
  }
  const { m, state } = res;
  const st = STATUS[state.status];
  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr] lg:gap-6">
      <section aria-labelledby="saldo-title" className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 id="saldo-title" className="sr-only">
          Saldo
        </h2>
        <p className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${st.tone}`}>
          {st.icon} {st.label}
        </p>
        <p className="mt-2 text-sm text-muted">{st.text}</p>
        <p className="mt-4 font-mono text-4xl font-bold text-ink">
          {Number(m.amount).toLocaleString("es-MX", { maximumFractionDigits: 7 })} <span className="text-2xl">{m.asset}</span>
        </p>
        <p className="mt-1 text-sm text-subtle">De prueba, en la testnet de Stellar. No tiene valor real.</p>
        <dl className="mt-4 grid gap-2.5 text-sm">
          <div>
            <dt className="text-subtle">Lo puede reclamar</dt>
            <dd className="mt-0.5 break-all font-mono text-ink">{m.destination}</dd>
          </div>
          {m.expiresAt && (
            <div>
              <dt className="text-subtle">{state.status === "pending" ? "Vence" : "Venció o vence"}</dt>
              <dd className="mt-0.5 text-ink">{fmtDate(m.expiresAt)} (hora del centro de México)</dd>
            </div>
          )}
          <div>
            <dt className="text-subtle">Id del saldo (balanceId)</dt>
            <dd className="mt-0.5 break-all font-mono text-[13px] text-ink select-all">{m.balanceId}</dd>
          </div>
          {state.claimHash && (
            <div>
              <dt className="text-subtle">{state.status === "reclaimed" ? "Recuperado" : "Reclamado"}</dt>
              <dd className="mt-0.5 text-ink">
                {state.claimedAt ? `${fmtDate(state.claimedAt)} · ` : ""}
                <ExtLink href={`https://stellar.expert/explorer/testnet/tx/${state.claimHash}`}>transacción {short(state.claimHash)}</ExtLink>
              </dd>
            </div>
          )}
        </dl>
        <Detalle resumen="Origen y transacción" className="mt-3">
          <dl className="grid gap-2.5">
            <div>
              <dt className="text-subtle">Creado</dt>
              <dd className="mt-0.5 text-ink">
                {fmtDate(m.createdAt)} · <ExtLink href={`https://stellar.expert/explorer/testnet/tx/${m.hash}`}>transacción {short(m.hash)}</ExtLink>
              </dd>
            </div>
            <div>
              <dt className="text-subtle">Enviado por</dt>
              <dd className="mt-0.5">
                <ExtLink href={explorerAccount(res.hot)}>cuenta de Mongli.mou en testnet ({short(res.hot)})</ExtLink>
              </dd>
            </div>
          </dl>
        </Detalle>
      </section>

      <section aria-labelledby="como-title" className="rounded-2xl border border-line bg-surface/70 p-5 sm:p-6">
        <h2 id="como-title" className="text-h3 text-ink">
          Cómo reclamarlo
        </h2>
        {state.status === "pending" ? (
          <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-[15px] text-muted">
            <li>
              Abre <strong className="text-ink">Freighter</strong> y cámbialo a <strong className="text-ink">Testnet</strong>. Usa la
              cuenta que termina en <span className="font-mono text-ink">{m.destination.slice(-6)}</span>. Si todavía no existe en
              testnet, fondéala primero con Friendbot (desde <a href="/estado" className="font-semibold text-ink underline underline-offset-4">/estado</a>).
            </li>
            <li>
              En <ExtLink href={LAB}>Stellar Laboratory</ExtLink>, elige la red Testnet y arma una transacción con la operación{" "}
              <strong className="text-ink">Claim Claimable Balance</strong>. Pega el balanceId de esta página.
            </li>
            <li>Fírmala con Freighter y envíala. En unos segundos esta página dirá «Reclamado».</li>
            {m.asset === "USDC" && (
              <li>
                Para recibir USDC de prueba tu cuenta necesita trustline al USDC de Circle (emisor{" "}
                <span className="break-all font-mono text-[13px] text-ink">GBBD47IF…LFLA5</span>) antes de reclamar.
              </li>
            )}
          </ol>
        ) : (
          <p className="mt-4 text-[15px] text-muted">
            {state.status === "claimed"
              ? "Ya se reclamó: el saldo está en la cuenta destino. No hay nada más que hacer."
              : "Venció: la cuenta destino ya no lo puede reclamar."}
          </p>
        )}
        <p className="mt-4 rounded-xl border border-line bg-surface-2/60 p-3.5 text-sm text-muted">
          Nunca pegues tu llave secreta (empieza con S) en una página web. Mongli.mou no te la va a pedir.
        </p>
      </section>
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <span className="sr-only">Cargando el saldo desde Horizon de testnet…</span>
      <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface-2/60" />
      <div className="h-80 animate-pulse rounded-2xl border border-line bg-surface-2/40" />
    </div>
  );
}

export default function ReclamarPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <PageShell>
      {/* Encabezado propio (mismo estilo que PageHero) para que la ruta diga «Este saldo» y no el id clm_… completo. */}
      <header className="mx-auto max-w-6xl px-5 pb-6 pt-6 sm:px-6 md:pt-10">
        <Rutas actual="Este saldo" />
        <p className="text-eyebrow mb-3 flex items-center gap-2.5 text-subtle">
          <span aria-hidden className="h-0.5 w-5 rounded-full bg-banana" />
          Saldo reclamable · testnet
        </p>
        <h1 className="text-h2 max-w-3xl text-ink md:text-[2.9rem]">Te mandaron un saldo de prueba</h1>
        <p className="text-lead mt-3 max-w-2xl">
          Un claimable balance real en la testnet de Stellar, leído en vivo de Horizon. Lo reclamas con tu propia wallet. No tiene valor real.
        </p>
      </header>
      <div className="mx-auto max-w-6xl px-5 pb-16 sm:px-6">
        <Suspense fallback={<Skeleton />}>
          <ClaimDetail params={params} />
        </Suspense>
      </div>
    </PageShell>
  );
}
