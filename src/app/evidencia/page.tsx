import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, CircleCheck, CircleDashed, FileText, TriangleAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { ApiError } from "@/lib/server/http";
import { PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";
import { loadEvidence, type EvidenceItem, type EvidenceView } from "./source";
import { RefreshButton } from "./Refresh";

export const metadata: Metadata = {
  title: "Evidencia on-chain · On-chain evidence",
  description:
    "Liquidaciones de la rampa de prueba, pagos y saldos reclamables reales de Mongli.mou en la testnet de Stellar, leídos en vivo de Horizon: tipo, hash, monto y enlace al explorador. Real ramp settlements, payments and claimable balances on Stellar testnet.",
  alternates: { canonical: "/evidencia" },
};

const HORIZON_PAYMENTS = (account: string) =>
  `https://horizon-testnet.stellar.org/accounts/${account}/payments?order=desc&limit=20&join=transactions`;

const short = (v: string, keep = 6) => (v.length > keep * 2 + 1 ? `${v.slice(0, keep)}…${v.slice(-keep)}` : v);
const fmtAmount = (amount: string, asset: string) =>
  `${Number(amount).toLocaleString("es-MX", { maximumFractionDigits: asset === "USDC" ? 2 : 7 })} ${asset}`;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function ExtLink({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1 text-banana-fg underline-offset-4 hover:underline ${className}`}
    >
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">(se abre en otra pestaña · opens in a new tab)</span>
    </a>
  );
}

/* ───────────── Bloque en vivo (Horizon) ───────────── */

const TYPE_LABEL: Record<EvidenceItem["type"], { es: string; en: string }> = {
  ramp: { es: "Rampa", en: "Ramp" },
  payment: { es: "Pago", en: "Payment" },
  claim: { es: "Reclamable", en: "Claim" },
};

async function safeLoad(): Promise<{ ok: true; v: EvidenceView } | { ok: false; message: string }> {
  try {
    return { ok: true, v: await loadEvidence(30) };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof ApiError ? err.message : "No pudimos leer Horizon de testnet en este momento.",
    };
  }
}

function Counter({ label, value, plus, big }: { label: string; value: number; plus: boolean; big?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${big ? "border-line-strong bg-surface-2" : "border-line bg-surface"}`}>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="tabular mt-1 font-mono text-3xl text-ink">
        {value.toLocaleString("es-MX")}
        {plus && <span className="text-base text-subtle">+</span>}
      </dd>
    </div>
  );
}

async function LiveEvidence() {
  await connection();
  const res = await safeLoad();
  if (!res.ok) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-5">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <TriangleAlert className="size-5 text-danger" aria-hidden /> No pudimos cargar la evidencia · Could not load the evidence
        </p>
        <p className="text-sm text-muted">{res.message}</p>
        <RefreshButton label="Reintentar · Retry" />
      </div>
    );
  }
  const { v } = res;
  const e = v.data;
  const plus = v.truncated;
  return (
    <div className="grid gap-6">
      {v.scope === "ramp" && (
        <p role="status" className="rounded-2xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          Por ahora solo pudimos leer las liquidaciones de la rampa; los pagos y saldos reclamables no se muestran en esta carga.{" "}
          <span className="text-subtle">Only ramp settlements could be loaded right now; payments and claims are not shown.</span>
        </p>
      )}
      <dl className={`grid gap-3 ${v.scope === "all" ? "grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-1"}`}>
        <Counter label="Liquidaciones de rampa · Ramp settlements" value={e.counts.ramp} plus={plus} />
        {v.scope === "all" && (
          <>
            <Counter label="Pagos · Payments" value={e.counts.payment} plus={plus} />
            <Counter label="Saldos reclamables · Claims" value={e.counts.claim} plus={plus} />
            <Counter label="Total en testnet · Total on testnet" value={e.counts.total} plus={plus} big />
          </>
        )}
      </dl>

      <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
        <p className="text-xs text-subtle">Cuenta que paga (testnet) · Paying account (testnet)</p>
        <p className="mt-1 break-all font-mono text-[13px] text-ink">{e.account}</p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <ExtLink href={v.explorerAccountUrl}>stellar.expert</ExtLink>
          <ExtLink href={HORIZON_PAYMENTS(e.account)}>Horizon (JSON)</ExtLink>
          <ExtLink href="/.well-known/stellar.toml">stellar.toml (SEP-1)</ExtLink>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-ink">Últimos movimientos · Latest transactions</h3>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-subtle">
            Leído de Horizon · Read from Horizon: <time dateTime={e.fetchedAt}>{fmtDate(e.fetchedAt)}</time>
          </p>
          <RefreshButton />
        </div>
      </div>

      {e.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center">
          <CircleDashed className="mx-auto size-8 text-subtle" aria-hidden />
          <p className="mt-3 font-semibold text-ink">Todavía no hay movimientos · No transactions yet</p>
          <p className="mt-1 text-sm text-muted">
            Haz una orden de prueba en{" "}
            <Link href="/rampas" className="text-banana-fg underline-offset-4 hover:underline">
              /rampas
            </Link>{" "}
            y aparecerá aquí · Create a test order and it will show up here.
          </p>
        </div>
      ) : (
        <div>
          <div
            aria-hidden
            className="hidden gap-x-4 px-4 pb-2 text-xs text-subtle md:grid md:grid-cols-[7.5rem_10rem_10.5rem_1fr_auto]"
          >
            <span>Tipo · Type</span>
            <span>Fecha · Date</span>
            <span>Monto · Amount</span>
            <span>Destino · Destination</span>
            <span>Hash</span>
          </div>
          <ol className="grid gap-2" aria-label="Movimientos en testnet · Testnet transactions">
            {e.items.map((s) => (
              <li
                key={`${s.type}:${s.hash}`}
                className="grid gap-x-4 gap-y-1.5 rounded-xl border border-line bg-surface p-4 text-sm md:grid-cols-[7.5rem_10rem_10.5rem_1fr_auto] md:items-center"
              >
                <p>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[12px] ${
                      s.type === "ramp" ? "bg-banana-soft text-banana-fg" : s.type === "payment" ? "bg-leaf-soft text-leaf-fg" : "bg-surface-3 text-ink"
                    }`}
                  >
                    {TYPE_LABEL[s.type].es}
                    <span className="sr-only"> · {TYPE_LABEL[s.type].en}</span>
                  </span>
                </p>
                <p className="flex items-center gap-1.5 text-muted">
                  <CircleCheck className="size-4 shrink-0 text-leaf-fg" aria-hidden />
                  <time dateTime={s.at}>{fmtDate(s.at)}</time>
                </p>
                <p className="tabular font-mono text-ink">{fmtAmount(s.amount, s.asset)}</p>
                <div className="min-w-0">
                  <p className="text-xs text-subtle">
                    a · to <span className="font-mono text-ink" title={s.destination}>{short(s.destination)}</span>
                  </p>
                  {s.id && (
                    <p className="truncate font-mono text-xs text-subtle" title={s.id}>
                      {s.type === "claim" && /^clm_[0-9a-f]{64}$/.test(s.id) ? (
                        <Link href={`/reclamar/${s.id}`} className="text-banana-fg underline-offset-4 hover:underline">
                          {short(s.id, 10)}
                        </Link>
                      ) : (
                        s.id
                      )}
                    </p>
                  )}
                </div>
                <ExtLink href={s.explorerUrl} className="min-h-11 font-mono text-[13px] md:justify-self-end">
                  {short(s.hash, 8)}
                </ExtLink>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-xs text-subtle">
        Solo contamos transacciones exitosas que salen de la cuenta de arriba: pagos de la rampa (memo «mongli:onr_test_…»), pagos de la
        API y saldos reclamables.{plus ? " Revisamos la historia más reciente: los conteos son un mínimo." : ""} La testnet se reinicia de vez
        en cuando y borra esta historia; guardamos una copia de los hashes en docs/instawards/EVIDENCE.md.{" "}
        <span lang="en">
          Testnet resets wipe history; a snapshot of the hashes is kept in EVIDENCE.md.
        </span>
      </p>
    </div>
  );
}

function LiveSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Cargando evidencia · Loading evidence">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[86px] animate-pulse rounded-2xl bg-surface-3" />
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-3" />
      ))}
    </div>
  );
}

/* ───────────── Página ───────────── */

const REAL_VS_SIM: { real: boolean; es: string; en: string }[] = [
  { real: true, es: "El pago en la testnet de Stellar: transacción firmada, hash, ledger y memo verificables.", en: "The Stellar testnet payment: signed transaction, hash, ledger and memo you can verify." },
  { real: true, es: "Los pagos y saldos reclamables de la API (POST /payments y /claims), con Idempotency-Key.", en: "API payments and claimable balances (POST /payments and /claims), with Idempotency-Key." },
  { real: true, es: "La cotización (tipo de cambio público y libro de órdenes de mainnet).", en: "The quote (public FX rate and the mainnet order book)." },
  { real: true, es: "USDC de prueba de Circle comprado en el DEX de testnet cuando tu cuenta tiene trustline.", en: "Circle's test USDC bought on the testnet DEX when your account has a trustline." },
  { real: false, es: "El SPEI: la CLABE y la referencia son de demostración (la CLABE tiene un dígito verificador inválido a propósito). No hay pesos de por medio.", en: "The SPEI transfer: CLABE and reference are demo data (the CLABE has an intentionally invalid check digit). No pesos involved." },
  { real: false, es: "El valor: XLM y USDC de testnet no valen nada; si no hay USDC, mandamos XLM como equivalencia simbólica.", en: "Value: testnet XLM and USDC are worthless; without USDC we send XLM as a symbolic equivalent." },
];

export default function EvidenciaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Evidencia on-chain · On-chain evidence"
        title={
          <>
            Movimientos reales en la testnet de Stellar
            <span className="mt-2 block text-[0.55em] font-normal leading-tight text-muted">Real transactions on Stellar testnet</span>
          </>
        }
        lead={
          <>
            Cada orden de prueba de la rampa cuyo depósito SPEI simulado se confirmó, cada pago y cada saldo reclamable de la API termina en una transacción verificable desde
            nuestra cuenta de testnet. Esta lista se lee en vivo de Horizon, no de una base de datos nuestra.{" "}
            <span className="text-subtle" lang="en">
              Every test ramp order whose simulated SPEI deposit was confirmed, every API payment and every claimable balance ends in a verifiable transaction from our testnet account. This list
              is read live from Horizon, not from our own database.
            </span>
          </>
        }
      />

      <div className="mx-auto max-w-6xl px-5 pb-20 sm:px-6">
        <section aria-labelledby="real-sim" className="mb-12 grid gap-3 rounded-2xl border border-line p-5 md:grid-cols-2">
          <h2 id="real-sim" className="text-lg font-semibold text-ink md:col-span-2">
            Qué es real y qué es simulado · What is real and what is simulated
          </h2>
          {REAL_VS_SIM.map((r) => (
            <p key={r.es} className="flex gap-2.5 text-sm">
              <span
                className={`mt-0.5 h-fit shrink-0 rounded-full px-2 py-0.5 font-mono text-[12px] ${r.real ? "bg-banana-soft text-banana-fg" : "bg-surface-3 text-subtle"}`}
              >
                {r.real ? "Real" : "Simulado"}
              </span>
              <span>
                <span className="text-ink">{r.es}</span> <span className="text-subtle">{r.en}</span>
              </span>
            </p>
          ))}
        </section>

        <section aria-labelledby="en-vivo" className="scroll-mt-24">
          <h2 id="en-vivo" className="text-h3 mb-5 text-ink">
            En vivo desde Horizon · Live from Horizon
          </h2>
          <Suspense fallback={<LiveSkeleton />}>
            <LiveEvidence />
          </Suspense>
        </section>

        <section aria-labelledby="verifica" className="mt-16 grid gap-8 lg:grid-cols-2">
          <div>
            <h2 id="verifica" className="text-h3 text-ink">
              Verifícalo tú · Verify it yourself
            </h2>
            <ol className="mt-4 grid list-decimal gap-3 pl-5 text-sm text-muted marker:text-subtle">
              <li>
                Abre un hash en stellar.expert: el origen es la cuenta de arriba; las de la rampa llevan memo de texto{" "}
                <span className="font-mono text-ink">mongli:onr_test_…</span>.{" "}
                <span className="text-subtle">Open any hash: the source is the account above; ramp payments carry a text memo.</span>
              </li>
              <li>
                La misma cuenta aparece en <span className="font-mono text-ink">ACCOUNTS</span> de nuestro{" "}
                <a href="/.well-known/stellar.toml" className="text-banana-fg underline-offset-4 hover:underline">
                  stellar.toml
                </a>{" "}
                (SEP-1, passphrase de testnet). <span className="text-subtle">The same account is listed in our SEP-1 file.</span>
              </li>
              <li>
                Haz tu propia orden en{" "}
                <Link href="/rampas" className="text-banana-fg underline-offset-4 hover:underline">
                  /rampas
                </Link>{" "}
                o con la API, y mira tu pago aparecer aquí. <span className="text-subtle">Create your own order and watch it appear.</span>
              </li>
              <li>
                Repetir «simular depósito» no paga dos veces: antes de enviar buscamos el memo en Horizon.{" "}
                <span className="text-subtle">Retrying never pays twice: we look up the memo on Horizon first.</span>
              </li>
            </ol>
            <p className="mt-4 text-xs text-subtle">
              Topes · Caps: rampa {SETTLEMENT_CAPS.USDC} USDC o {SETTLEMENT_CAPS.XLM} XLM de prueba por orden; pagos y reclamables{" "}
              {PAYMENT_CAPS.XLM} XLM o {PAYMENT_CAPS.USDC} USDC de prueba por movimiento. USDC de prueba de Circle:{" "}
              <span className="break-all font-mono">{TESTNET_USDC_ISSUER}</span>.
            </p>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">Con la API · With the API</h3>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-code p-4 font-mono text-[12px] leading-relaxed text-ink">
              {`# 1. Orden de prueba (cotización real, SPEI simulado)
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":500,"asset":"USDC","destination":"G…"}'

# 2. Simular el SPEI → pago REAL en testnet
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders/onr_test_…/simulate-deposit \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'

# 3. Evidencia en JSON: todo (rampa, pagos, reclamables) o solo la rampa
curl https://mongli-mou.vercel.app/api/v1/evidence
curl https://mongli-mou.vercel.app/api/v1/ramp/evidence`}
            </pre>
            <p className="mt-3 text-sm text-muted">
              Pagos y saldos reclamables, paso a paso:{" "}
              <Link href="/en#quickstart" hrefLang="en" className="font-semibold text-banana-fg underline-offset-4 hover:underline">
                quickstart con curl (en inglés)
              </Link>
              . <span className="text-subtle" lang="en">Full curl quickstart in English.</span>
            </p>
          </div>
        </section>

        <nav aria-label="Más evidencia · More evidence" className="mt-16 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: "/estado", t: "Estado en vivo", en: "Live status", d: "Horizon, RPC, Friendbot y tipo de cambio." },
            { href: "/wallets", t: "Wallets con passkey", en: "Passkey wallets", d: "Smart accounts reales en testnet." },
            { href: "/desarrolladores", t: "Desarrolladores", en: "Developers", d: "Referencia de la API y OpenAPI." },
            { href: "/rampas", t: "Rampa de prueba", en: "Test ramp", d: "Cotiza, simula el SPEI y recibe en testnet." },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="group flex min-h-11 flex-col gap-1 rounded-2xl border border-line p-4 transition-colors hover:border-banana"
            >
              <span className="flex items-center gap-2 font-semibold text-ink">
                <FileText className="size-4 text-subtle" aria-hidden /> {l.t}
              </span>
              <span className="text-xs text-subtle">{l.en}</span>
              <span className="text-sm text-muted">{l.d}</span>
            </Link>
          ))}
        </nav>
      </div>
    </PageShell>
  );
}
