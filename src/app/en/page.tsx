import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Boxes, FileJson, FlaskConical, FolderGit2, Network, Package, Receipt, Activity, Users } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { Badge, ButtonLink } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS } from "@/lib/server/settlement";
import { REPO_URL, TEST_COUNTS } from "@/lib/site";
import { MonoHero } from "@/components/hero/MonoHero";
import { QUICKSTART } from "./quickstart";

export const metadata: Metadata = {
  // Mismo segmento que su layout raíz: ahí no aplica el template «%s · Mongli.mou», va completo.
  title: { absolute: "For reviewers · Mongli.mou" },
  description:
    "Mongli.mou for Instawards / SDF reviewers: a 10-minute curl quickstart, what runs live on Stellar testnet today, what is simulated, and the architecture.",
  alternates: { canonical: "/en", languages: { en: "/en", "es-MX": "/", "x-default": "/" } },
  openGraph: {
    type: "website",
    siteName: "Mongli.mou",
    locale: "en_US",
    url: "/en",
    title: "Mongli.mou — For reviewers",
    description: "A curl quickstart, what runs live on Stellar testnet today, and what is simulated.",
  },
  // Without this, X/Twitter cards inherit the Spanish title and description of the root layout.
  twitter: {
    card: "summary_large_image",
    title: "Mongli.mou — For reviewers",
    description: "A curl quickstart, what runs live on Stellar testnet today, and what is simulated.",
  },
};

/* file: true for non-page URLs (route handlers, static JSON), which get a plain <a> instead of <Link>. */
type Live = { href: string; title: string; tag: "Live" | "Testnet" | "Live · read-only"; body: string; file?: true };

/* Every claim below maps to code in this repo; see README.md and docs/ARCHITECTURE.md. */
const LIVE: Live[] = [
  {
    href: "/desarrolladores",
    title: "Developer docs and API",
    tag: "Live",
    body: "Verification endpoints for CLABE (bank catalog and check digit), RFC, CURP, email (syntax, MX records, disposable domains) and Stellar addresses (StrKey checksum, account or contract existence). Every live endpoint has a “Try it” panel and an OpenAPI 3.1 file. The pages are in Spanish.",
  },
  {
    href: "/rampas",
    title: "Ramp quotes, both directions",
    tag: "Live · read-only",
    body: "MXN → USDC/XLM and USDC/XLM → MXN quotes with a public USD/MXN rate (with a fallback source) and the Stellar mainnet DEX via Horizon path finding, read-only. The recipient wallet is checked on testnet.",
  },
  {
    href: "/evidencia",
    title: "Test on-ramp with real testnet settlement",
    tag: "Testnet",
    body: `Create a deposit order on /rampas (or POST /api/v1/ramp/orders) and press “Simular SPEI recibido”: the SPEI is simulated, but the server then sends a real Stellar testnet payment (test USDC if the wallet has a USDC trustline and the testnet DEX has liquidity, otherwise test XLM; at most ${SETTLEMENT_CAPS.USDC} USDC or ${SETTLEMENT_CAPS.XLM} XLM per order) with memo mongli:<order id>, idempotent by memo. /evidencia lists those payments live from Horizon, each with its hash and a stellar.expert link.`,
  },
  {
    href: "/desarrolladores#pagos-testnet-guia",
    title: "Payments and claimable balances API",
    tag: "Testnet",
    body: `POST /api/v1/payments sends real test XLM or USDC on Stellar testnet from our public account (creating the account if needed); POST /api/v1/claims creates a claimable balance the recipient can claim within N days, with a public status page at /reclamar/{id}. sk_test and Idempotency-Key are required; with no database, the key becomes an HMAC tag in the transaction's hash memo, plus a marker account created in the same transaction, so a retry returns the same payment and the network itself rejects a second send with that key. The id is the transaction hash and GET rebuilds it from Horizon. Caps: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC per movement. Mainnet is rejected.`,
  },
  {
    href: "/desarrolladores/sdk",
    title: "TypeScript SDK (@mongli/sdk 0.1.0)",
    tag: "Testnet",
    body: `A typed, zero-dependency client for the API: verification, quotes, the test ramp, payments and claims with automatic Idempotency-Key, and Standard Webhooks verification. Apache-2.0, in packages/mongli-js. Not published on npm yet${REPO_URL ? ": install it from the repository or call the REST API with curl." : "; until the repository link is public, call the REST API with curl (quickstart below)."}`,
  },
  {
    href: "/.well-known/stellar.toml",
    title: "stellar.toml (SEP-1)",
    tag: "Testnet",
    body: "Declares the testnet network passphrase, Horizon URL, the public account that settles the test ramp (ACCOUNTS) and the organization details. Served as text/plain with CORS, as SEP-1 asks.",
    file: true,
  },
  {
    href: "/wallets",
    title: "Passkey wallets",
    tag: "Testnet",
    body: "WebAuthn passkey → OpenZeppelin smart account on Soroban (smart-account-kit 0.11.0), funded with test XLM and a payment signed with the passkey. Network fees are paid by a test G account created in the browser.",
  },
  {
    href: "/consola",
    title: "Test keys and signed webhooks",
    tag: "Testnet",
    body: "Stateless sk_test / pk_test keys signed with HMAC (30-day expiry). Signed webhooks with Standard Webhooks signatures, up to 3 attempts and SSRF protection: a sample event from the console, or a real payment.completed / claim.created event when a payment or claim is created with webhookUrl.",
  },
  {
    href: "/estado",
    title: "System status",
    tag: "Live",
    body: "Real latency of Horizon mainnet and testnet, Stellar RPC testnet, Friendbot and both FX sources, plus an in-browser testnet wallet (Friendbot + a client-signed payment).",
  },
];

/* Short side-by-side summary. The detailed list of simulated parts is SIMULATED below. */
const EXISTS = [
  "Verification API (CLABE, RFC, CURP, email, Stellar addresses)",
  "Live quotes: public USD/MXN rate + Stellar mainnet DEX, read-only",
  "Real Stellar testnet settlement of every test ramp order whose simulated SPEI deposit was confirmed, listed on /evidencia",
  "Real testnet payments and claimable balances with Idempotency-Key",
  "Passkey smart-account wallets on Soroban testnet",
  "Stateless test keys, signed webhooks, SSRF guard, stellar.toml (SEP-1)",
  "TypeScript SDK and OpenAPI 3.1 (SDK not on npm yet)",
];
const SIMULATED_SHORT = [
  "The SPEI deposit: CLABE (invalid on purpose), reference and transfer; no pesos move",
  "Withdrawals (USDC/XLM → MXN), end to end",
  "The ramp provider: Etherfuse is not connected; our own testnet account settles",
  "The database: the ledger exists only as a tested SQL schema",
  "Value: testnet assets are worthless; mainnet is never used to send",
];

const SIMULATED = [
  "The peso side of the deposit: the CLABE, the payment reference and the SPEI transfer itself. The CLABE is demo data with an intentionally invalid check digit, so it cannot receive a SPEI transfer. No pesos move; a button marks the SPEI as received. Only the Stellar payment that follows is real, on testnet, with test assets that have no value.",
  "Withdrawals (USDC/XLM → MXN), end to end: the deposit address, the crypto receipt, the SPEI payout, the tracking key and the order timeline. Every step of the withdrawal says on screen that it is simulated.",
  "The ramp provider: the Etherfuse sandbox is not connected yet. Today our own testnet account settles deposits, and orders live in a signed token instead of a database.",
  "The console's test webhook (POST /api/v1/webhooks/test) sends a sample event marked simulated: true; its signature and delivery are real.",
  "The double-entry ledger, stored orders, stored idempotency responses and persistent API keys exist only as a Postgres schema with 40 tests (PGlite). It is not deployed and the API does not use a database yet.",
  "Rate limits live in memory per server instance, and test keys cannot be revoked before they expire (there is no database to record them).",
  "The waitlist form does not store or send anything; the page says so.",
  "No real money moves. The API only reads mainnet (FX and DEX prices) and every transaction happens on testnet.",
];

const ARCH = [
  { icon: Boxes, t: "One Next.js app", d: "Next.js 16.5 App Router on Vercel serves the site and the public API under /api/v1 as route handlers. One error shape: {error: {code, message}}." },
  { icon: Network, t: "Public Stellar infrastructure", d: "Horizon (mainnet read-only, testnet), Stellar RPC testnet and Friendbot. No custom Soroban contracts: passkey wallets use OpenZeppelin's deployed contracts." },
  {
    icon: FlaskConical,
    t: "Tested",
    d: `${TEST_COUNTS.unit} unit and API tests (validators, quotes, keys, webhooks, SSRF, test-ramp orders and settlement, payments and claims against a mocked Horizon, and the SDK) and ${TEST_COUNTS.db} database tests that apply the SQL migration to an in-memory Postgres.${REPO_URL ? " The same checks run in GitHub Actions on every pull request." : ""}`,
  },
];

type Start = { href: string; title: string; body: string; icon: typeof Receipt; file?: true; external?: true };
const START: Start[] = [
  { href: "#quickstart", title: "Quickstart", body: "Six curl steps, about 10 minutes.", icon: Activity },
  { href: "/evidencia", title: "On-chain evidence", body: "Every testnet settlement, live from Horizon.", icon: Receipt },
  { href: "/estado", title: "Live status", body: "Horizon, RPC, Friendbot, FX and our testnet account.", icon: Network },
  { href: "/desarrolladores/sdk", title: "TypeScript SDK", body: "@mongli/sdk 0.1.0 (not on npm yet).", icon: Package },
  { href: "/openapi.json", title: "OpenAPI 3.1", body: "Machine-readable API reference.", icon: FileJson, file: true },
  ...(REPO_URL ? [{ href: REPO_URL, title: "Source code", body: "Apache-2.0 repository on GitHub.", icon: FolderGit2, external: true as const }] : []),
];

/*
 * Team: fill this in before the submission (name, role, and a public profile link).
 * While it is empty the page says the details are in the application instead of
 * showing a placeholder to reviewers.
 */
type Member = { name: string; role: string; href?: string };
const TEAM: Member[] = [];

const cardCls =
  "group flex h-full min-h-11 flex-col rounded-2xl border border-line bg-surface/85 p-5 transition-colors hover:border-line-strong";

export default function ReviewersPage() {
  return (
    <PageShell>
      <div lang="en">
        <PageHero
          eyebrow="For Instawards / SDF reviewers · Testnet beta"
          aside={<MonoHero />}
          title={
            <>
              Peso infrastructure for apps, built on <span className="serif-accent text-banana-fg">Stellar</span>.
            </>
          }
          lead="Mongli.mou is one API for Mexican fintech builders: verify users (CLABE, RFC, CURP, email, Stellar addresses), open passkey wallets, send testnet payments and claimable balances, and move between MXN and USDC or XLM over SPEI (simulated in this beta; settlement is real on testnet). This page is the English entry point for reviewers; the product pages are in Spanish."
        >
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="#quickstart">
              Start the quickstart <ArrowUpRight className="size-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="/evidencia" variant="secondary">
              On-chain evidence
            </ButtonLink>
          </div>
        </PageHero>

        <nav aria-label="Start here" className="mx-auto max-w-6xl px-5 sm:px-6">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {START.map((s) => {
              const Icon = s.icon;
              const inner = (
                <>
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <Icon className="size-4 shrink-0 text-banana-fg" aria-hidden />
                    {s.title}
                    <ArrowUpRight className="ml-auto size-4 shrink-0 text-subtle transition-colors group-hover:text-banana-fg" aria-hidden />
                  </span>
                  <span className="mt-1 text-sm text-muted">{s.body}</span>
                  <span className="mt-2 break-all font-mono text-xs text-subtle">{s.href}</span>
                </>
              );
              return (
                <li key={s.href}>
                  {s.external ? (
                    <a href={s.href} className={cardCls} target="_blank" rel="noopener noreferrer">
                      {inner}
                    </a>
                  ) : s.file || s.href.startsWith("#") ? (
                    <a href={s.href} className={cardCls}>
                      {inner}
                    </a>
                  ) : (
                    <Link href={s.href} className={cardCls}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <Section id="exists-vs-simulated" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="At a glance"
            title="What exists vs. what is simulated."
            lead="Everything on the left can be opened and checked today; money movement on the left happens on Stellar testnet, and quotes read Stellar mainnet DEX prices read-only. Everything on the right is labelled “Simulado” on screen."
          />
          <div className="grid gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-line bg-surface/85 p-6">
              <h3 className="flex items-center gap-2 text-h3 text-ink">
                <Badge tone="info">Exists</Badge> Real and live today
              </h3>
              <ul className="mt-4 grid gap-2 text-[15px] text-muted">
                {EXISTS.map((e) => (
                  <li key={e} className="flex gap-2.5">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-leaf" />
                    {e}
                  </li>
                ))}
              </ul>
            </article>
            <article className="rounded-2xl border border-line-strong bg-surface-2 p-6">
              <h3 className="flex items-center gap-2 text-h3 text-ink">
                <Badge tone="neutral">Simulated</Badge> Labelled on screen
              </h3>
              <ul className="mt-4 grid gap-2 text-[15px] text-muted">
                {SIMULATED_SHORT.map((e) => (
                  <li key={e} className="flex gap-2.5">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" />
                    {e}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-subtle">
                <a href="#simulated" className="text-banana-fg underline-offset-4 hover:underline">
                  Full list below
                </a>
                .
              </p>
            </article>
          </div>
        </Section>

        <Section id="quickstart" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="Quickstart: money flow"
            title="From zero to a testnet hash with curl."
            lead={
              <>
                Six copy-and-paste steps against the live API: keys, a funded testnet account, a quote, a ramp order settled on testnet
                (simulated SPEI), then a payment and a claimable balance. You need <span className="font-mono text-[0.95em]">curl</span>{" "}
                and either the Stellar CLI or a browser for Stellar Lab. Testnet only; assets have no value.
              </>
            }
          />
          <ol className="grid gap-6">
            {QUICKSTART.map((s, i) => (
              <li key={s.id} id={s.id} className="grid scroll-mt-24 gap-4 rounded-2xl border border-line bg-surface/85 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8">
                <div className="min-w-0">
                  <p className="text-eyebrow flex items-center gap-2 text-banana-fg">
                    Step {i + 1}
                    {s.optional && <Badge tone="neutral">Optional</Badge>}
                  </p>
                  <h3 className="text-h3 mt-2 text-ink">{s.title}</h3>
                  <p className="mt-2 break-words text-[15px] text-muted">{s.body}</p>
                  {s.link &&
                    (s.link.href.startsWith("http") ? (
                      <a
                        href={s.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
                      >
                        {s.link.label}
                        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    ) : (
                      <Link
                        href={s.link.href}
                        className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
                      >
                        {s.link.label}
                        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                      </Link>
                    ))}
                </div>
                <CodeBlock code={s.code} lang="bash" title={`Step ${i + 1} · Terminal`} uiLang="en" />
              </li>
            ))}
          </ol>
          <p className="mt-5 max-w-3xl text-sm text-subtle">
            The API answers in Spanish (error messages and notes); field names and error codes are stable English identifiers. Per-IP
            and global hourly limits apply; a 429 says when to retry.
            {REPO_URL && (
              <>
                {" "}
                Tried it? Leave two minutes of{" "}
                <a
                  href={`${REPO_URL}/issues/new?template=quickstart_feedback.yml`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-banana-fg underline-offset-4 hover:underline"
                >
                  quickstart feedback<span className="sr-only"> (opens GitHub in a new tab)</span>
                </a>{" "}
                (no secrets, testnet only).
              </>
            )}
          </p>
        </Section>

        <Section id="live">
          <SectionHead
            eyebrow="What runs today"
            title="Open it and try it."
            lead="These pages call the real API and real Stellar networks. Testnet assets have no value and testnet is reset from time to time."
          />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LIVE.map((item) => {
              const cls =
                "group flex h-full min-h-11 flex-col rounded-2xl border border-line bg-surface/85 p-6 transition-colors hover:border-line-strong";
              const inner = (
                <>
                  <span className="flex items-center justify-between gap-3">
                    <Badge tone={item.tag === "Testnet" ? "info" : "neutral"}>{item.tag}</Badge>
                    <span className="min-w-0 break-all text-right font-mono text-xs text-subtle">{item.href}</span>
                  </span>
                  <span className="text-h3 mt-4 flex items-center gap-1.5 text-ink">
                    {item.title}
                    <ArrowUpRight className="size-4 shrink-0 text-subtle transition-colors group-hover:text-banana-fg" aria-hidden />
                  </span>
                  <span className="mt-2 text-[15px] text-muted">{item.body}</span>
                </>
              );
              return (
                <li key={item.href}>
                  {item.file ? (
                    <a href={item.href} className={cls}>
                      {inner}
                    </a>
                  ) : (
                    <Link href={item.href} className={cls}>
                      {inner}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="simulated" className="pt-0 md:pt-0">
          <SectionHead
            eyebrow="What is simulated"
            title="Honest about the gaps."
            lead="Anything that is not real is labelled on screen. This is the full list."
          />
          <ul className="grid gap-3">
            {SIMULATED.map((s) => (
              <li key={s} className="flex flex-col items-start gap-2 rounded-xl border border-line-strong bg-surface-2 p-4 text-[15px] text-muted sm:flex-row sm:gap-3">
                <Badge tone="neutral" className="h-fit shrink-0">
                  Simulated
                </Badge>
                <span className="min-w-0">{s}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="architecture" className="pt-0 md:pt-0">
          <SectionHead
            eyebrow="Architecture"
            title="Small on purpose."
            lead={
              <>
                The full write-up, with diagrams, is <span className="font-mono text-[0.95em]">docs/ARCHITECTURE.md</span> in the
                repository{REPO_URL ? "" : " (the public repository link is in the application)"}.
              </>
            }
          />
          <div className="grid gap-4 md:grid-cols-3">
            {ARCH.map((a) => {
              const Icon = a.icon;
              return (
                <article key={a.t} className="rounded-2xl border border-line bg-surface/85 p-6">
                  <Icon className="size-5 text-banana-fg" aria-hidden />
                  <h3 className="text-h3 mt-4 text-ink">{a.t}</h3>
                  <p className="mt-2 text-[15px] text-muted">{a.d}</p>
                </article>
              );
            })}
          </div>
        </Section>

        <Section id="team-and-plan" className="pb-28 pt-0 md:pt-0">
          <div className="grid gap-4 md:grid-cols-2">
            <article className="rounded-2xl border border-line bg-surface/85 p-6">
              <Users className="size-5 text-banana-fg" aria-hidden />
              <h2 className="text-h3 mt-4 text-ink">Team</h2>
              {TEAM.length > 0 ? (
                <ul className="mt-2 grid gap-2 text-[15px] text-muted">
                  {TEAM.map((m) => (
                    <li key={m.name}>
                      {m.href ? (
                        <a href={m.href} className="inline-flex min-h-11 items-center font-medium text-ink underline-offset-4 hover:underline" rel="noopener noreferrer" target="_blank">
                          {m.name}
                        </a>
                      ) : (
                        <span className="font-medium text-ink">{m.name}</span>
                      )}
                      {" · "}
                      {m.role}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[15px] text-muted">
                  An independent team based in Mexico, not incorporated. Names, roles and contact details are in our Instawards
                  application.
                </p>
              )}
            </article>
            <article className="rounded-2xl border border-line bg-surface/85 p-6">
              <p className="text-eyebrow text-subtle">Planned, not built yet</p>
              <h2 className="text-h3 mt-4 text-ink">The next 30-day sprint, in one line</h2>
              <p className="mt-2 text-[15px] text-muted">
                Connect the test on-ramp to the Etherfuse API v2 sandbox, so an MXN order created through this API completes with a
                provider-delivered testnet transaction hash on <span className="font-mono">/evidencia</span>; extend{" "}
                <span className="font-mono">@mongli/sdk</span> with a browser passkey and fee-sponsor module; and reconcile every
                sprint order against its on-chain delivery hash. The scope, milestones and budget are in the application&apos;s
                statement of work.
              </p>
            </article>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
