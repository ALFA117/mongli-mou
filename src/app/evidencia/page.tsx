import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, CircleCheck, CircleDashed, FileText, TriangleAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { ApiError } from "@/lib/server/http";
import { getEvidence, SETTLEMENT_CAPS, TESTNET_USDC_ISSUER, type Evidence } from "@/lib/server/settlement";
import { RefreshButton } from "./Refresh";

export const metadata: Metadata = {
  title: "Evidencia on-chain · On-chain evidence",
  description:
    "Pagos reales de la rampa de prueba de Mongli.mou en la testnet de Stellar, leídos en vivo de Horizon: hash, monto, memo y enlace al explorador. Real settlements of Mongli.mou's test ramp on Stellar testnet.",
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

async function loadEvidence(): Promise<{ ok: true; e: Evidence } | { ok: false; message: string }> {
  try {
    return { ok: true, e: await getEvidence(25) };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof ApiError ? err.message : "No pudimos leer Horizon de testnet en este momento.",
    };
  }
}

async function LiveEvidence() {
  await connection();
  const res = await loadEvidence();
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
  const { e } = res;
  return (
    <div className="grid gap-6">
      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <dt className="text-xs text-subtle">Liquidaciones · Settlements</dt>
          <dd className="tabular mt-1 font-mono text-3xl text-ink">
            {e.total.toLocaleString("es-MX")}
            {!e.complete && <span className="text-base text-subtle">+</span>}
          </dd>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <dt className="text-xs text-subtle">XLM de prueba enviados · Test XLM sent</dt>
          <dd className="tabular mt-1 font-mono text-2xl text-ink">{fmtAmount(e.totals.XLM, "XLM")}</dd>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <dt className="text-xs text-subtle">USDC de prueba enviados · Test USDC sent</dt>
          <dd className="tabular mt-1 font-mono text-2xl text-ink">{fmtAmount(e.totals.USDC, "USDC")}</dd>
        </div>
      </dl>

      <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
        <p className="text-xs text-subtle">Cuenta de liquidación (testnet) · Settlement account (testnet)</p>
        <p className="mt-1 break-all font-mono text-[13px] text-ink">{e.account}</p>
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <ExtLink href={e.explorerAccountUrl}>stellar.expert</ExtLink>
          <ExtLink href={HORIZON_PAYMENTS(e.account)}>Horizon (JSON)</ExtLink>
          <ExtLink href="/.well-known/stellar.toml">stellar.toml (SEP-1)</ExtLink>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-ink">Últimos pagos · Latest payments</h3>
        <div className="flex items-center gap-3">
          <p className="text-xs text-subtle">
            Leído de Horizon · Read from Horizon: <time dateTime={e.updatedAt}>{fmtDate(e.updatedAt)}</time>
          </p>
          <RefreshButton />
        </div>
      </div>

      {e.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center">
          <CircleDashed className="mx-auto size-8 text-subtle" aria-hidden />
          <p className="mt-3 font-semibold text-ink">Todavía no hay liquidaciones · No settlements yet</p>
          <p className="mt-1 text-sm text-muted">
            Haz una orden de prueba en{" "}
            <Link href="/rampas" className="text-banana-fg underline-offset-4 hover:underline">
              /rampas
            </Link>{" "}
            y aparecerá aquí · Create a test order and it will show up here.
          </p>
        </div>
      ) : (
        <ol className="grid gap-2">
          {e.items.map((s) => (
            <li
              key={s.hash}
              className="grid gap-x-4 gap-y-1.5 rounded-xl border border-line bg-surface p-4 text-sm md:grid-cols-[10.5rem_11.5rem_1fr_auto] md:items-center"
            >
              <p className="flex items-center gap-1.5 text-muted">
                <CircleCheck className="size-4 shrink-0 text-leaf-fg" aria-hidden />
                <time dateTime={s.createdAt}>{fmtDate(s.createdAt)}</time>
              </p>
              <p className="tabular font-mono text-ink">
                {fmtAmount(s.amount, s.asset)}
                {s.sourceAmountXlm && <span className="block text-xs text-subtle">vía DEX · {fmtAmount(s.sourceAmountXlm, "XLM")}</span>}
              </p>
              <div className="min-w-0">
                <p className="truncate font-mono text-[13px] text-ink" title={s.memo}>
                  {s.memo}
                </p>
                <p className="text-xs text-subtle">
                  a · to <span className="font-mono">{short(s.to)}</span>
                  {s.ledger ? <> · ledger <span className="font-mono">{s.ledger.toLocaleString("es-MX")}</span></> : null}
                </p>
              </div>
              <ExtLink href={s.explorerUrl} className="min-h-11 font-mono text-[13px] md:justify-self-end">
                {short(s.hash, 8)}
              </ExtLink>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-subtle">
        Revisamos {e.scanned.toLocaleString("es-MX")} operaciones de la cuenta{e.complete ? " (toda su historia)" : " (las más recientes; el total es un mínimo)"}. Solo
        contamos pagos salientes con memo «mongli:onr_test_…» · We count outgoing payments with a «mongli:onr_test_…» memo only.
      </p>
    </div>
  );
}

function LiveSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Cargando evidencia · Loading evidence">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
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
  { real: true, es: "La cotización (tipo de cambio público y libro de órdenes de mainnet).", en: "The quote (public FX rate and the mainnet order book)." },
  { real: true, es: "USDC de prueba de Circle comprado en el DEX de testnet cuando tu cuenta tiene trustline.", en: "Circle's test USDC bought on the testnet DEX when your account has a trustline." },
  { real: false, es: "El SPEI: la CLABE y la referencia son de demostración. No hay pesos de por medio.", en: "The SPEI transfer: CLABE and reference are demo data. No pesos involved." },
  { real: false, es: "El valor: XLM y USDC de testnet no valen nada; si no hay USDC, mandamos XLM como equivalencia simbólica.", en: "Value: testnet XLM and USDC are worthless; without USDC we send XLM as a symbolic equivalent." },
];

export default function EvidenciaPage() {
  return (
    <PageShell>
      <PageHero
        eyebrow="Evidencia on-chain · On-chain evidence"
        title={
          <>
            Pagos reales en la testnet de Stellar
            <span className="mt-2 block text-[0.55em] font-normal leading-tight text-muted">Real payments on Stellar testnet</span>
          </>
        }
        lead={
          <>
            Cada orden de prueba de la rampa termina en un pago verificable desde nuestra cuenta de liquidación. Esta lista se lee en vivo de
            Horizon, no de una base de datos nuestra.{" "}
            <span className="text-subtle">
              Every test ramp order ends in a verifiable payment from our settlement account. This list is read live from Horizon, not from
              our own database.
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
                Abre un hash en stellar.expert: memo de texto <span className="font-mono text-ink">mongli:onr_test_…</span>, origen igual a la
                cuenta de arriba. <span className="text-subtle">Open any hash: text memo and source account match.</span>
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
              Topes por orden · Per-order caps: {SETTLEMENT_CAPS.USDC} USDC o {SETTLEMENT_CAPS.XLM} XLM de prueba. USDC de prueba de Circle:{" "}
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

# 3. Evidencia en JSON
curl https://mongli-mou.vercel.app/api/v1/ramp/evidence`}
            </pre>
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
