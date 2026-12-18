# Budget: Mongli.mou Instaward #1 (estimate)

> **Draft, not submitted.** The SOW that was submitted and approved (December 14, 2026, USD 5,000) is summarized in [APPROVED-SCOPE.md](APPROVED-SCOPE.md); where they differ, APPROVED-SCOPE.md wins.

> December 5, 2026. **All hours and rates are estimates** prepared for the BAF × Stellar Instawards LATAM application. They are not a quote and will be confirmed with the Chapter Lead and SDF.
> Requested amount: **USD 5,000**, paid in XLM at the CF Benchmarks XLM/USD rate on the payment day (official rules). XLM volatility is not budgeted.

## 1. Assumptions

| Item | Value | Reasoning |
|---|---|---|
| Blended rate | **USD 40 / hour** | Mid-level full-stack TypeScript/Postgres developer in Mexico, contractor basis. Same rate as `docs/SCF/03-entregables-y-tramos.md`. |
| Total effort | **125 hours** over 30 calendar days | About 30 h/week, for one engineer or split across two part-time people. |
| Infrastructure | **USD 0** in the budget | Vercel (current plan), Supabase free tier, Etherfuse sandbox (free, self-service), Stellar testnet, Horizon, public RPC and Friendbot are free. Any overage is paid by the team. |
| Margin | Inside each task estimate | Each estimate includes testing and review. Extra hours are the team's contribution; the scope does not grow. |

### Built before the sprint and **not billed**

Everything below is live on https://mongli-mou.vercel.app (testnet) or in the repo today. No hour of this budget pays for it:

- Website, `/en` reviewer page, API docs (`/desarrolladores`) and the `/desarrolladores/sdk` guide.
- Verification API: CLABE, RFC, CURP, email and Stellar G/M/C addresses.
- MXN quotes (Horizon mainnet DEX plus an FX source with a fallback).
- Test on-ramp: `POST /api/v1/ramp/orders` with a **simulated** SPEI deposit and **real** testnet settlement from our account `GDPGQ…NAW2K`.
- Real testnet **payments** and **claimable balances** with `Idempotency-Key` (`/api/v1/payments`, `/api/v1/claims`) and the public `/reclamar/{id}` page.
- Passkey smart accounts on testnet (`/wallets`).
- Stateless `sk_test`/`pk_test` keys (`/consola`) and Standard Webhooks: real `payment.completed`, `claim.created` and `ramp.order.completed` events when a `webhookUrl` is given (in-process retries only), plus signed sample events.
- **`@mongli/sdk` 0.1.0** (TypeScript API client in `packages/mongli-js`, Apache-2.0, **not published on npm**).
- `stellar.toml` (SEP-1) and the OpenAPI 3.1 spec (`/openapi.json`).
- `/evidencia` (testnet settlements read live from Horizon) and `/estado`.
- Postgres schema (double-entry ledger, idempotency keys, order state machine, hash-chained audit log) with 40 database tests in memory (not deployed).
- 330+ unit/API tests, Apache-2.0 `LICENSE`, GitHub Actions CI workflow (runs on every push and pull request).
- Also not funded: legal work, company formation, audits, marketing, paid incentives, bounties.

## 2. Budget per deliverable

| Deliverable | Hours | USD |
|---|---:|---:|
| D1 · Etherfuse v2 sandbox on-ramp through the Mongli.mou API | 55 | 2,200 |
| D2 · Passkey + fee-sponsor module as an extension of `@mongli/sdk` | 35 | 1,400 |
| D3 · Persistence, reconciliation, uptime and pilot | 35 | 1,400 |
| **Total** | **125** | **5,000** |

## 3. Task breakdown (hours, with the week each task falls in)

### D1 · Etherfuse v2 sandbox on-ramp (55 h · USD 2,200)

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| Etherfuse v2 client: sandbox org + API key, customer organization with KYC test persona, CLABE and wallet payment accounts, quotes (porting the Etherfuse client pattern of the Apache-2.0 Stellar Regional Starter Pack from v1 to v2) | 1 | 12 | 480 |
| Rebuild `POST/GET /api/v1/ramp/orders` on Etherfuse orders: persisted, mandatory `Idempotency-Key`, Etherfuse states mapped to our state machine | 2 | 12 | 480 |
| Inbound Etherfuse webhooks: HMAC-SHA256 over canonical JSON, dedupe, confirm with GET before changing state | 2 | 8 | 320 |
| Outbound `ramp.order.*` events driven by Etherfuse status (funded, completed, failed, expired) with retries persisted in the database; reuses the existing signer and the existing `ramp.order.completed` payload | 3 | 5 | 200 |
| Surface Etherfuse claimable-balance deliveries through the existing `/reclamar/{id}` flow | 3 | 5 | 200 |
| `/rampas` widget wired to the sandbox, labeled "Etherfuse sandbox · testnet" | 3 | 4 | 160 |
| Quickstart, sessions with ≥ 2 external developers, 2-minute demo video | 4 | 9 | 360 |
| **Subtotal** | | **55** | **2,200** |

### D2 · Passkey + fee-sponsor module for `@mongli/sdk` (35 h · USD 1,400)

The API client in `@mongli/sdk` already exists and is not billed. D2 adds a browser module and a server-side sponsor.

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| Extract the passkey code already on `/wallets` (create, send; not billed) into a browser module in `@mongli/sdk`, and add reconnect from a synced second device and payment through the sponsor | 3 | 8 | 320 |
| Server-side testnet fee sponsor (own account or OpenZeppelin Channels on testnet): per-wallet rate limit, allowlisted calls, max fee per transaction | 3 | 10 | 400 |
| Example Next.js app and docs (runs in < 15 min) | 4 | 7 | 280 |
| Unit tests for the sponsor policy, wired into CI | 4 | 5 | 200 |
| Wallet sessions with pilot users (≥ 30 wallets, ≥ 5 by people outside the team; ≥ 30 sponsored tx), metrics on `/evidencia`, release tag (npm scope to be confirmed) | 4 | 5 | 200 |
| **Subtotal** | | **35** | **1,400** |

### D3 · Persistence, reconciliation, uptime and pilot (35 h · USD 1,400)

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| CI job running the 40 database tests against a real Postgres service + concurrent-connection race test | 1 | 4 | 160 |
| Supabase project, apply `supabase/migrations/`, least-privilege `mongli_api` role, database tests against it | 1 | 6 | 240 |
| Persistent test API keys (prefix + SHA-256, revocable) | 1 | 3 | 120 |
| 5-minute uptime probes from a GitHub Actions schedule, history on `/estado` | 1 | 2 | 80 |
| Ledger postings per order with a per-asset zero-sum check | 2 | 5 | 200 |
| Reconciliation job: every sprint order in the ledger matched to its on-chain delivery in Horizon; published SQL | 2 | 8 | 320 |
| Extend `/evidencia` with Etherfuse orders, sponsored wallets and the reconciliation result | 4 | 4 | 160 |
| Pilot: 5 sessions with consent, anonymized summary in the repo | 4 | 3 | 120 |
| **Subtotal** | | **35** | **1,400** |

## 4. Budget per week

| Week | Dates (sprint from Jan 4, 2027) | D1 h | D2 h | D3 h | Total h | USD |
|---|---|---:|---:|---:|---:|---:|
| Week 1 | Jan 4 – Jan 10 | 12 | 0 | 15 | 27 | 1,080 |
| Week 2 | Jan 11 – Jan 17 | 20 | 0 | 13 | 33 | 1,320 |
| Week 3 | Jan 18 – Jan 24 | 14 | 18 | 0 | 32 | 1,280 |
| Week 4 | Jan 25 – Feb 2 | 9 | 17 | 7 | 33 | 1,320 |
| **Total** | | **55** | **35** | **35** | **125** | **5,000** |

Alternative start: December 14, 2026 (weeks Dec 14–20, Dec 21–27, Dec 28–Jan 3, Jan 4–12). Hours do not change.

## 5. Consistency check (every number in the SOW and the form)

| Check | Calculation | Result |
|---|---|---|
| D1 hours = tasks | 12 + 12 + 8 + 5 + 5 + 4 + 9 | 55 ✓ |
| D2 hours = tasks | 8 + 10 + 7 + 5 + 5 | 35 ✓ |
| D3 hours = tasks | 4 + 6 + 3 + 2 + 5 + 8 + 4 + 3 | 35 ✓ |
| D1 USD | 55 × 40 | 2,200 ✓ |
| D2 USD | 35 × 40 | 1,400 ✓ |
| D3 USD | 35 × 40 | 1,400 ✓ |
| Total by deliverable | 2,200 + 1,400 + 1,400 | 5,000 ✓ |
| D1 by week | 12 + 20 + 14 + 9 | 55 ✓ |
| D2 by week | 0 + 0 + 18 + 17 | 35 ✓ |
| D3 by week | 15 + 13 + 0 + 7 | 35 ✓ |
| Hours by week | 27 + 33 + 32 + 33 | 125 ✓ |
| USD by week | 1,080 + 1,320 + 1,280 + 1,320 | 5,000 ✓ |
| Requested amount | form field | 5000 ✓ |

## 6. Variants (only if the Chapter Lead or SDF asks)

The official rules say first Instawards are typically USD 1,000–5,000 "depending on scope and readiness". With the stage at *Idea or prototype* and little chapter engagement so far, a reviewer may ask for less.

| Option | Deliverables | Hours | USD | What changes |
|---|---|---:|---:|---|
| Full (requested) | D1 + D2 + D3 | 125 | 5,000 | — |
| **Reduced (plan B)** | D1 + D3 | 90 | 3,600 | D2 moves to the follow-on Instaward; `/evidencia` drops the sponsored-wallet count. Weeks: 27 + 33 + 14 + 16 h |
| Reconciliation instead of passkeys | D1 + D2-alt + D3 | 125 | 5,000 | D2 becomes three-way reconciliation; passkey sponsor moves to the follow-on |

Reduced check: 55 + 35 = 90 h; 90 × 40 = 3,600; weeks 27 + 33 + 14 + 16 = 90.

**D2-alt · Three-way reconciliation (35 h · USD 1,400):** pull Etherfuse order status and match it with the ledger and Horizon (10 h); classify mismatches and alert the team through a signed webhook (8 h); daily reconciliation report on `/evidencia` (7 h); tests in CI (5 h); runbook for each mismatch type (5 h). Target: 100 % of sprint orders matched across provider, ledger and Horizon; every mismatch classified within 24 h. Same weeks as D2 (18 h in week 3, 17 h in week 4).

When a variant is used, change the SOW, the form budget field and the requested amount together.

## 7. What the team pays outside the award

| Item | Expected cost | Notes |
|---|---|---|
| Supabase paid plan (only if the free tier pauses the project) | USD 0–25 / month | The 5-minute probes keep it active. |
| Testnet XLM | USD 0 | Friendbot refills the settlement account; testnet assets have no value. |
| Domain (optional) | ~USD 15–40 / year | The beta stays on `mongli-mou.vercel.app`. |
| npm organization | USD 0 | Public packages are free. |
