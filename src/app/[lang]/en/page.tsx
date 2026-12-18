import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ArrowUpRight, Boxes, FileJson, FlaskConical, FolderGit2, Network, Package, Receipt, Activity, Users } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { Badge } from "@/components/ui/primitives";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS } from "@/lib/server/settlement";
import { REPO_URL, TEST_COUNTS, ogImage } from "@/lib/site";
import { MonoEscritorio } from "@/components/en/MonoEscritorio";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { QUICKSTART } from "./quickstart";
import { idioma, meta404 } from "@/lib/idioma-servidor";

const META: Metadata = {
  // Mismo segmento que su layout raíz: ahí no aplica el template «%s · Mongli.mou», va completo.
  title: { absolute: "For reviewers · Mongli.mou" },
  description:
    "Mongli.mou for Instawards / SDF reviewers: a 10-minute curl quickstart, what runs live on Stellar testnet today, what is simulated, and the architecture.",
  // Página solo en inglés (/es/en da 404): canonical propio y sin hreflang a español.
  alternates: { canonical: "/en" },
  openGraph: {
    type: "website",
    siteName: "Mongli.mou",
    locale: "en_US",
    url: "/en",
    title: "Mongli.mou — For reviewers",
    description: "A curl quickstart, what runs live on Stellar testnet today, and what is simulated.",
    images: [ogImage("revisores")],
  },
  // Without this, X/Twitter cards inherit the home page title and description of the root layout.
  twitter: {
    card: "summary_large_image",
    title: "Mongli.mou — For reviewers",
    description: "A curl quickstart, what runs live on Stellar testnet today, and what is simulated.",
    images: [ogImage("revisores")],
  },
};

/* /es/en es un 404 a propósito (la página solo existe en inglés): ahí van los metadatos del 404, no los de revisores. */
export async function generateMetadata(): Promise<Metadata> {
  return (await idioma()) === "es" ? meta404() : META;
}

/* En español termina en notFound(): la validación de navegación instantánea (solo en desarrollo) no puede renderizar
   el segmento y lo reportaba como error en consola. */
export const instant = false;

/*
 * file: true for non-page URLs (route handlers, static JSON), which get a plain <a> instead of <Link>.
 * short is the one line shown on the card; body is the full description, folded under "Details".
 * cap (money limits) is always shown on the card, never folded.
 */
type Live = {
  href: string;
  title: string;
  tag: "Live" | "Testnet" | "Live · read-only";
  short: string;
  body: string;
  cap?: string;
  file?: true;
};

/* Every claim below maps to code in this repo; see README.md and docs/ARCHITECTURE.md. */
const LIVE: Live[] = [
  {
    href: "/desarrolladores",
    title: "Developer docs and API",
    tag: "Live",
    short: "Verification API for CLABE, RFC, CURP, email and Stellar addresses, with “Try it” panels.",
    body: "Verification endpoints for CLABE (bank catalog and check digit), RFC, CURP, email (syntax, MX records, disposable domains) and Stellar addresses (StrKey checksum, account or contract existence). Every live endpoint has a “Try it” panel and an OpenAPI 3.1 file.",
  },
  {
    href: "/rampas",
    title: "Ramp quotes, both directions",
    tag: "Live · read-only",
    short: "MXN ⇄ USDC/XLM quotes from a public USD/MXN rate and the Stellar mainnet DEX, read-only.",
    body: "MXN → USDC/XLM and USDC/XLM → MXN quotes with a public USD/MXN rate (with a fallback source) and the Stellar mainnet DEX via Horizon path finding, read-only. The recipient wallet is checked on testnet.",
  },
  {
    href: "/evidencia",
    title: "Test on-ramp with real testnet settlement",
    tag: "Testnet",
    short: "Simulated SPEI deposit, then a real Stellar testnet payment, listed live on /evidencia.",
    cap: `At most ${SETTLEMENT_CAPS.USDC} USDC or ${SETTLEMENT_CAPS.XLM} XLM per order (test assets).`,
    body: `Create a deposit order on /rampas (or POST /api/v1/ramp/orders) and press “Simulate SPEI received”: the SPEI is simulated, but the server then sends a real Stellar testnet payment (test USDC if the wallet has a USDC trustline and the testnet DEX has liquidity, otherwise test XLM; at most ${SETTLEMENT_CAPS.USDC} USDC or ${SETTLEMENT_CAPS.XLM} XLM per order) with memo mongli:<order id>, idempotent through a marker account created in the same transaction. /evidencia lists those payments live from Horizon, each with its hash and a stellar.expert link.`,
  },
  {
    href: "/desarrolladores#pagos-testnet-guia",
    title: "Payments and claimable balances API",
    tag: "Testnet",
    short: "Real test XLM or USDC payments and claimable balances, with a required Idempotency-Key.",
    cap: `Caps: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC per movement. Mainnet is rejected.`,
    body: `POST /api/v1/payments sends real test XLM or USDC on Stellar testnet from our public account (creating the account if needed); POST /api/v1/claims creates a claimable balance the recipient can claim within N days, with a public status page at /reclamar/{id}. sk_test and Idempotency-Key are required; with no database, the key becomes an HMAC tag in the transaction's hash memo, plus a marker account created in the same transaction, so a retry returns the same payment and the network itself rejects a second send with that key. The id is the transaction hash and GET rebuilds it from Horizon. Caps: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC per movement. Mainnet is rejected.`,
  },
  {
    href: "/desarrolladores/sdk",
    title: "TypeScript SDK (@mongli/sdk 0.1.0)",
    tag: "Testnet",
    short: "Typed, zero-dependency client for the whole API, Apache-2.0. Not published on npm yet.",
    body: `A typed, zero-dependency client for the API: verification, quotes, the test ramp, payments and claims with automatic Idempotency-Key, and Standard Webhooks verification. Apache-2.0, in packages/mongli-js. Not published on npm yet${REPO_URL ? ": install it from the repository or call the REST API with curl." : "; until the repository link is public, call the REST API with curl (quickstart below)."}`,
  },
  {
    href: "/.well-known/stellar.toml",
    title: "stellar.toml (SEP-1)",
    tag: "Testnet",
    short: "Testnet passphrase, Horizon URL, the settlement account and organization details.",
    body: "Declares the testnet network passphrase, Horizon URL, the public account that settles the test ramp (ACCOUNTS) and the organization details. Served as text/plain with CORS, as SEP-1 asks.",
    file: true,
  },
  {
    href: "/wallets",
    title: "Passkey wallets",
    tag: "Testnet",
    short: "WebAuthn passkey → OpenZeppelin smart account on Soroban testnet.",
    body: "WebAuthn passkey → OpenZeppelin smart account on Soroban (smart-account-kit 0.11.0), funded with test XLM and a payment signed with the passkey. Network fees are paid by a test G account created in the browser.",
  },
  {
    href: "/consola",
    title: "Test keys and signed webhooks",
    tag: "Testnet",
    short: "Stateless sk_test / pk_test keys and Standard Webhooks signed events.",
    body: "Stateless sk_test / pk_test keys signed with HMAC (30-day expiry). Signed webhooks with Standard Webhooks signatures, up to 3 attempts and SSRF protection: a sample event from the console, or a real payment.completed / claim.created event when a payment or claim is created with webhookUrl.",
  },
  {
    href: "/estado",
    title: "System status",
    tag: "Live",
    short: "Real latency of Horizon, Stellar RPC, Friendbot and both FX sources.",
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

/* t is a short bold label so the list can be scanned; d is the full statement, always visible. */
const SIMULATED: { t: string; d: string }[] = [
  {
    t: "SPEI deposit.",
    d: "The peso side of the deposit: the CLABE, the payment reference and the SPEI transfer itself. The CLABE is demo data with an intentionally invalid check digit, so it cannot receive a SPEI transfer. No pesos move; a button marks the SPEI as received. Only the Stellar payment that follows is real, on testnet, with test assets that have no value.",
  },
  {
    t: "Withdrawals.",
    d: "Withdrawals (USDC/XLM → MXN), end to end: the deposit address, the crypto receipt, the SPEI payout, the tracking key and the order timeline. The withdrawal screen shows a simulation notice, and the address, tracking key and receipt are marked “Simulated”.",
  },
  {
    t: "Ramp provider.",
    d: "The ramp provider: the Etherfuse sandbox is not connected yet. Today our own testnet account settles deposits, and orders live in a signed token instead of a database.",
  },
  {
    t: "Test webhook.",
    d: "The console's test webhook (POST /api/v1/webhooks/test) sends a sample event marked simulated: true; its signature and delivery are real.",
  },
  {
    t: "Database.",
    d: "The double-entry ledger, stored orders, stored idempotency responses and persistent API keys exist only as a Postgres schema with 40 tests (PGlite). It is not deployed and the API does not use a database yet.",
  },
  {
    t: "Rate limits and keys.",
    d: "Rate limits live in memory per server instance, and test keys cannot be revoked before they expire (there is no database to record them).",
  },
  { t: "Waitlist.", d: "The waitlist form does not store or send anything; the page says so." },
  {
    t: "No real money.",
    d: "No real money moves. The API only reads mainnet (FX and DEX prices) and every transaction happens on testnet.",
  },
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

/* Short tab labels for the six quickstart steps (the full title stays inside each panel). */
const STEP_LABEL: Record<string, string> = {
  "qs-keys": "Keys",
  "qs-account": "Account",
  "qs-trustline": "Trustline",
  "qs-quote": "Quote",
  "qs-ramp": "Ramp order",
  "qs-payments": "Payments",
};

const ON_THIS_PAGE = [
  { id: "exists-vs-simulated", label: "Summary" },
  { id: "quickstart", label: "Quickstart" },
  { id: "live", label: "Live today" },
  { id: "simulated", label: "Simulated" },
  { id: "architecture", label: "Architecture" },
  { id: "team-and-plan", label: "Team" },
];

const chipCls =
  "group flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors";
const linkCls =
  "inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline";

/* One link that picks <a> (anchors, files, external) or <Link> (pages). */
function Go({
  href,
  file,
  external,
  className,
  children,
}: {
  href: string;
  file?: true;
  external?: true;
  className: string;
  children: React.ReactNode;
}) {
  if (external)
    return (
      <a href={href} className={className} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  if (file || href.startsWith("#"))
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

export default async function ReviewersPage() {
  // Solo existe en inglés: /es/en no es una página.
  if ((await idioma()) === "es") notFound();
  return (
    <PageShell>
      <div lang="en">
        <PageHero
          eyebrow="For Instawards / SDF reviewers · Testnet beta"
          aside={<MonoEscritorio />}
          title={
            <>
              Peso infrastructure for apps, built on <span className="serif-accent text-banana-fg">Stellar</span>.
            </>
          }
          lead="Mongli.mou is one API for Mexican fintech builders: validate user data (CLABE, RFC, CURP, email), send testnet payments and claimable balances, and quote MXN ⇄ USDC or XLM. SPEI deposits are simulated and settle for real on testnet; withdrawals are fully simulated; passkey wallets run as a browser demo, not through the API yet."
        >
          {/* 30-second summary: where the evidence is. Bodies are restated in the sections below. */}
          <nav aria-label="Start here">
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {START.map((s, i) => {
                const Icon = s.icon;
                const tone =
                  i === 0
                    ? "border-banana bg-banana text-banana-ink hover:bg-banana-strong"
                    : "border-line bg-surface/85 text-ink hover:border-line-strong";
                return (
                  <li key={s.href}>
                    <Go href={s.href} file={s.file} external={s.external} className={`${chipCls} h-full ${tone}`}>
                      <Icon className={`size-4 shrink-0 ${i === 0 ? "" : "text-banana-fg"}`} aria-hidden />
                      <span className="min-w-0">
                        <span className="block">{s.title}</span>
                        <span className={`hidden text-xs font-normal sm:block ${i === 0 ? "text-banana-ink/80" : "text-muted"}`}>
                          {s.body}
                        </span>
                      </span>
                      {s.external && <span className="sr-only">(opens in a new tab)</span>}
                    </Go>
                  </li>
                );
              })}
            </ul>
          </nav>
          <p className="mt-3 text-sm text-subtle">English entry point for reviewers. The whole site is in English, with a Spanish version under /es.</p>
        </PageHero>

        <EnEstaPagina items={ON_THIS_PAGE} />

        <Section id="exists-vs-simulated" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="30-second summary"
            title="What exists vs. what is simulated."
            lead="The left column opens and works today: money moves on Stellar testnet, and quotes read Stellar mainnet DEX prices read-only. Everything on the right is labelled “Simulated” on screen."
          />
          <div className="grid gap-3 md:grid-cols-2">
            <article className="rounded-2xl border border-line bg-surface/85 p-5">
              <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Badge tone="info">Exists</Badge> Real and live today
              </h3>
              <ul className="mt-3 grid gap-1.5 text-sm text-muted">
                {EXISTS.map((e) => (
                  <li key={e} className="flex gap-2.5">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-leaf" />
                    {e}
                  </li>
                ))}
                <li className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-leaf" />
                  {TEST_COUNTS.unit} unit and API tests, {TEST_COUNTS.db} database tests
                </li>
              </ul>
            </article>
            <article className="rounded-2xl border border-line-strong bg-surface-2 p-5">
              <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                <Badge tone="neutral">Simulated</Badge> Labelled on screen
              </h3>
              <ul className="mt-3 grid gap-1.5 text-sm text-muted">
                {SIMULATED_SHORT.map((e) => (
                  <li key={e} className="flex gap-2.5">
                    <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" />
                    {e}
                  </li>
                ))}
              </ul>
              <a href="#simulated" className={`${linkCls} mt-1`}>
                Full list below
              </a>
            </article>
          </div>
        </Section>

        <Section id="quickstart" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="Quickstart: money flow"
            title="From zero to a testnet hash with curl."
            lead={
              <>
                Six copy-and-paste steps against the live API, about 10 minutes: keys, a funded testnet account, a quote, a ramp
                order settled on testnet (simulated SPEI), then a payment and a claimable balance. You need{" "}
                <span className="font-mono text-[0.95em]">curl</span> and either the Stellar CLI or Stellar Lab in a browser. Testnet
                only; assets have no value.
              </>
            }
          />
          <Pestanas
            etiqueta="Quickstart steps"
            tabs={QUICKSTART.map((s, i) => {
              const next = QUICKSTART[i + 1];
              return {
                id: `step-${i + 1}`,
                label: `${i + 1} · ${STEP_LABEL[s.id] ?? s.title}`,
                contenido: (
                  <article
                    id={s.id}
                    className="grid scroll-mt-52 gap-4 rounded-2xl border border-line bg-surface/85 p-5 sm:p-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8"
                  >
                    <div className="min-w-0">
                      <p className="text-eyebrow flex items-center gap-2 text-banana-fg">
                        Step {i + 1} of {QUICKSTART.length}
                        {s.optional && <Badge tone="neutral">Optional</Badge>}
                      </p>
                      <h3 className="text-h3 mt-2 text-ink">{s.title}</h3>
                      <p className="mt-2 break-words text-[15px] text-muted">{s.body}</p>
                      <div className="mt-2 flex flex-wrap gap-x-5">
                        {s.link &&
                          (s.link.href.startsWith("http") ? (
                            <a href={s.link.href} target="_blank" rel="noopener noreferrer" className={linkCls}>
                              {s.link.label}
                              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                              <span className="sr-only">(opens in a new tab)</span>
                            </a>
                          ) : (
                            <Link href={s.link.href} className={linkCls}>
                              {s.link.label}
                              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                            </Link>
                          ))}
                        {next && (
                          <a href={`#${next.id}`} className={linkCls}>
                            Next: step {i + 2} <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                          </a>
                        )}
                      </div>
                    </div>
                    <CodeBlock code={s.code} lang="bash" title={`Step ${i + 1} · Terminal`} uiLang="en" />
                  </article>
                ),
              };
            })}
          />
          {REPO_URL && (
            <p className="mt-4 max-w-3xl text-sm text-subtle">
              Tried it? Leave two minutes of{" "}
              <a
                href={`${REPO_URL}/issues/new?template=quickstart_feedback.yml`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center font-semibold text-banana-fg underline-offset-4 hover:underline"
              >
                quickstart feedback<span className="sr-only"> (opens GitHub in a new tab)</span>
              </a>{" "}
              (no secrets, testnet only).
            </p>
          )}
          <Detalle resumen="API language and rate limits" className="mt-1 max-w-3xl">
            The API answers in Spanish (error messages and notes); field names and error codes are stable English identifiers. Per-IP
            and global hourly limits apply; a 429 says when to retry.
          </Detalle>
        </Section>

        <Section id="live" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="What runs today"
            title="Open it and try it."
            lead="These pages call the real API and real Stellar networks. Testnet assets have no value and testnet is reset from time to time."
          />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LIVE.map((item) => (
              <li key={item.href} className="flex flex-col rounded-2xl border border-line bg-surface/85 px-4 pb-2 pt-3 sm:px-5">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0">
                    <Go
                      href={item.href}
                      file={item.file}
                      className="group block min-h-11 py-2.5 text-base font-semibold leading-snug text-ink underline-offset-4 hover:underline"
                    >
                      {item.title}
                      <ArrowUpRight className="ml-1 inline size-4 align-[-2px] text-subtle transition-colors group-hover:text-banana-fg" aria-hidden />
                    </Go>
                  </h3>
                  <Badge tone={item.tag === "Testnet" ? "info" : "neutral"} className="mt-2.5 shrink-0">
                    {item.tag}
                  </Badge>
                </div>
                <p className="text-sm text-muted">{item.short}</p>
                {item.cap && <p className="mt-1.5 text-sm font-medium text-ink">{item.cap}</p>}
                <Detalle resumen="Details" className="mt-auto pt-1">
                  <span className="mb-1 block break-all font-mono text-xs text-subtle">{item.href}</span>
                  {item.body}
                </Detalle>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="simulated" className="pb-0 md:pb-0">
          <SectionHead
            eyebrow="What is simulated"
            title="Honest about the gaps."
            lead="Anything that is not real is labelled on screen. This is the full list."
          />
          <div className="rounded-2xl border border-line-strong bg-surface-2 p-4 sm:p-5">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Badge tone="neutral">Simulated</Badge> Each item below is simulated in this beta
            </p>
            <ul className="mt-3 grid gap-x-6 gap-y-3 text-sm text-muted md:grid-cols-2">
              {SIMULATED.map((s) => (
                <li key={s.t} className="flex gap-2.5">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" />
                  <span className="min-w-0">
                    <strong className="font-semibold text-ink">{s.t}</strong> {s.d}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="architecture" className="pb-0 md:pb-0">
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
          <div className="grid gap-3 md:grid-cols-3">
            {ARCH.map((a) => {
              const Icon = a.icon;
              return (
                <article key={a.t} className="rounded-2xl border border-line bg-surface/85 p-5">
                  <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                    <Icon className="size-4 shrink-0 text-banana-fg" aria-hidden />
                    {a.t}
                  </h3>
                  <p className="mt-2 text-sm text-muted">{a.d}</p>
                </article>
              );
            })}
          </div>
        </Section>

        <Section id="team-and-plan" className="pb-20">
          <div className="grid gap-3 md:grid-cols-2">
            <article className="rounded-2xl border border-line bg-surface/85 p-5">
              <h2 className="flex items-center gap-2 text-h3 text-ink">
                <Users className="size-5 shrink-0 text-banana-fg" aria-hidden />
                Team
              </h2>
              {TEAM.length > 0 ? (
                <ul className="mt-2 grid gap-2 text-sm text-muted">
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
                <p className="mt-2 text-sm text-muted">
                  An independent team based in Mexico, not incorporated. Names, roles and contact details are in our Instawards
                  application.
                </p>
              )}
            </article>
            <article className="rounded-2xl border border-line bg-surface/85 p-5">
              <p className="text-eyebrow text-subtle">Approved Instaward · not built yet</p>
              <h2 className="text-h3 mt-2 text-ink">The next 30-day sprint, in one line</h2>
              <p className="mt-2 text-sm text-muted">
                Etherfuse sandbox on-ramp, an SDK passkey and fee-sponsor module, and on-chain reconciliation of every sprint order.
              </p>
              <Detalle resumen="Sprint details" className="mt-1">
                Connect the test on-ramp to the Etherfuse API v2 sandbox, so an MXN order created through this API completes with a
                provider-delivered testnet transaction hash on <span className="font-mono">/evidencia</span>; extend{" "}
                <span className="font-mono">@mongli/sdk</span> with a browser passkey and fee-sponsor module; and reconcile every
                sprint order against its on-chain delivery hash. Approved on December 14, 2026; the scope, milestones and budget are in
                docs/instawards/APPROVED-SCOPE.md in the repo.
              </Detalle>
            </article>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
