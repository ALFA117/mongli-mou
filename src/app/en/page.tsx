import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Boxes, FlaskConical, Network, Users } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { Section, SectionHead } from "@/components/sections/Section";
import { Badge, ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "For reviewers",
  description:
    "Mongli.mou for Stellar Community Fund reviewers: what runs live on Stellar testnet today, what is simulated, the architecture and the next 30-day sprint.",
  alternates: { canonical: "/en", languages: { en: "/en", "es-MX": "/" } },
  openGraph: {
    type: "website",
    siteName: "Mongli.mou",
    locale: "en_US",
    url: "/en",
    title: "Mongli.mou — For reviewers",
    description: "What runs live on Stellar testnet today, what is simulated, and what comes next.",
  },
  // Without this, X/Twitter cards inherit the Spanish title and description of the root layout.
  twitter: {
    card: "summary_large_image",
    title: "Mongli.mou — For reviewers",
    description: "What runs live on Stellar testnet today, what is simulated, and what comes next.",
  },
};

/* file: true for non-page URLs (route handlers such as stellar.toml), which get a plain <a> instead of <Link>. */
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
    body: "Create a deposit order on /rampas (or POST /api/v1/ramp/orders) and press “Simular SPEI recibido”: the SPEI is simulated, but the server then sends a real Stellar testnet payment (test USDC if the wallet has a USDC trustline and the testnet DEX has liquidity, otherwise test XLM) with memo mongli:<order id>, idempotent by memo. /evidencia lists those payments live from Horizon, each with its hash and a stellar.expert link.",
  },
  {
    href: "/desarrolladores#pagos-testnet-guia",
    title: "Payments and claimable balances API",
    tag: "Testnet",
    body: "POST /api/v1/payments sends real test XLM or USDC on Stellar testnet from our public account (creating the account if needed); POST /api/v1/claims creates a claimable balance the recipient can claim within N days. sk_test and Idempotency-Key are required; with no database, the key becomes an HMAC tag in the transaction's hash memo, plus a marker account created in the same transaction, so a retry returns the same payment and the network itself rejects a second send with that key (no time window). The id is the transaction hash and GET rebuilds it from Horizon. Caps: 100 per movement. Mainnet is rejected.",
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
    body: "Stateless sk_test / pk_test keys signed with HMAC (30-day expiry). Sample events delivered to your URL with Standard Webhooks signatures, up to 3 attempts and SSRF protection.",
  },
  {
    href: "/estado",
    title: "System status",
    tag: "Live",
    body: "Real latency of Horizon mainnet and testnet, Stellar RPC testnet, Friendbot and both FX sources, plus an in-browser testnet wallet (Friendbot + a client-signed payment).",
  },
  {
    href: "/recorrido",
    title: "Guided tour",
    tag: "Live",
    body: "A scroll-driven walkthrough of the product: verification, passkey wallets, MXN ↔ USDC ramps and the Stellar network.",
  },
];

const SIMULATED = [
  "The peso side of the deposit: the CLABE, the payment reference and the SPEI transfer itself. No pesos move; a button marks the SPEI as received. Only the Stellar payment that follows is real, on testnet, with test assets that have no value.",
  "Withdrawals (USDC/XLM → MXN), end to end: the deposit address, the crypto receipt, the SPEI payout, the tracking key and the order timeline. Every step of the withdrawal says on screen that it is simulated.",
  "The ramp provider: the Etherfuse sandbox is not connected yet. Today our own testnet account settles deposits, and orders live in a signed token instead of a database.",
  "Webhook events: signatures and delivery are real, but the payloads are sample events marked simulated: true.",
  "The double-entry ledger, orders, idempotency and persistent API keys exist only as a Postgres schema with 40 tests (PGlite). It is not deployed and the API does not use a database yet.",
  "Rate limits live in memory per server instance, and test keys cannot be revoked before they expire (there is no database to record them).",
  "The waitlist form does not store or send anything; the page says so.",
  "No real money moves. The API only reads mainnet (FX and DEX prices) and every transaction happens on testnet.",
];

const ARCH = [
  { icon: Boxes, t: "One Next.js app", d: "Next.js 16.5 App Router on Vercel serves the site and the public API under /api/v1 as route handlers. One error shape: {error: {code, message}}." },
  { icon: Network, t: "Public Stellar infrastructure", d: "Horizon (mainnet read-only, testnet), Stellar RPC testnet and Friendbot. No custom Soroban contracts: passkey wallets use OpenZeppelin's deployed contracts." },
  { icon: FlaskConical, t: "Tested", d: "170+ unit and API tests (validators, quotes, keys, webhooks, SSRF, and test-ramp orders and settlement against a mocked Horizon) and 40 database tests that apply the SQL migration to an in-memory Postgres. The same checks are set up to run in GitHub Actions on every pull request." },
];

/*
 * Team: fill this in before the submission (name, role, and a public profile link).
 * While it is empty the page says the details are in the application instead of
 * showing a placeholder to reviewers.
 */
type Member = { name: string; role: string; href?: string };
const TEAM: Member[] = [];

export default function ReviewersPage() {
  return (
    <PageShell>
      <div lang="en">
        <PageHero
          eyebrow="For SCF reviewers · Testnet beta"
          title={
            <>
              Peso infrastructure for apps, built on <span className="serif-accent text-banana-fg">Stellar</span>.
            </>
          }
          lead="Mongli.mou is one API for Mexican fintech builders: verify users (CLABE, RFC, CURP, email, Stellar addresses), open passkey wallets, and move between MXN and USDC or XLM over SPEI. This page is the short English version of the site for reviewers; the product pages are in Spanish."
        >
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/desarrolladores">
              Try the API <ArrowUpRight className="size-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="/estado" variant="secondary">
              Live status
            </ButtonLink>
          </div>
        </PageHero>

        <Section id="live" className="pt-4 md:pt-8">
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
                repository.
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
                  An independent team based in Mexico, not yet incorporated. Names, roles and contact details are in our Stellar
                  Community Fund application.
                </p>
              )}
            </article>
            <article className="rounded-2xl border border-line bg-surface/85 p-6">
              <p className="text-eyebrow text-subtle">Next 30-day sprint</p>
              <h2 className="text-h3 mt-4 text-ink">Instaward 1, in one line</h2>
              <p className="mt-2 text-[15px] text-muted">
                Move the test on-ramp from our own testnet settlement to the Etherfuse API v2 sandbox, so an MXN → USDC order
                created through the API reaches <span className="font-mono">completed</span> with a provider-delivered transaction
                hash on <span className="font-mono">/evidencia</span>, backed by persistent API keys, idempotent orders, real signed
                webhooks and a double-entry ledger in Postgres, plus the passkey wallets as an open-source SDK with sponsored testnet
                fees.
              </p>
            </article>
          </div>
        </Section>
      </div>
    </PageShell>
  );
}
