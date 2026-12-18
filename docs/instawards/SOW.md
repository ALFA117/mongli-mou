# Instawards Statement of Work (SOW)

> **Draft, not submitted.** The SOW that was submitted and approved (December 14, 2026, USD 5,000) is summarized in [APPROVED-SCOPE.md](APPROVED-SCOPE.md); where they differ, APPROVED-SCOPE.md wins.

**30-Day Scoped Engagement · Mongli.mou**

> Source of truth for `SOW.html`, from which `build/build_sow.py` generates `SOW.pdf` and `SOW.docx`. Structure follows the nine sections of the Instawards SOW template as described in the program material (the template file itself could not be downloaded; check it against the official template before uploading); risks (§4.3) and sustainability (§7.2) are added inside it.
> Replace every `[FILL IN: …]` in `SOW.html` before generating the files that are uploaded.

## 1. Project & Team Information

| Field | Answer |
|---|---|
| Project Name | Mongli.mou |
| Builder / Team Name | Mongli.mou team: [FILL IN: legal name] ([FILL IN: role]), [FILL IN: legal name] ([FILL IN: role]) |
| Primary Contact (Name + Email) | [FILL IN: legal name] · [FILL IN: email] · Telegram [FILL IN: Telegram] |
| Ambassador Chapter | Stellar Mexico |
| Ambassador Chapter Lead | [FILL IN: Chapter Lead name, only with their permission] |
| Date Submitted | December 7, 2026 |
| Suggested Sprint Start Date | January 4, 2027 (30 calendar days, ends February 2, 2027). Alternative: December 14, 2026 |
| Requested Amount | USD 5,000 (paid in XLM) |
| GitHub Repository | https://github.com/ALFA117/mongli-mou (Apache-2.0) |
| Team Stellar Wallet | [FILL IN: G… mainnet wallet] |
| Public beta (testnet) | https://mongli-mou.vercel.app/en · live evidence: https://mongli-mou.vercel.app/evidencia |

## 2. Instawards Overview & Intent

### 2.1 Instawards Purpose (for Builder Context)

Instawards are designed to support short, clearly scoped, execution-focused work that helps a project make tangible progress toward building on Stellar. Instawards are meant to fund specific, achievable outcomes that can be completed and demonstrated within 30 days or less.

Once the Ambassador Chapter Lead named in §1 has reviewed it, this SOW represents a shared commitment between the Builder and that Chapter Lead on what will be delivered, why it matters, and how success will be verified. Until then it is the Builder's proposal.

## 3. Problem Statement & Objective

### Problem Being Addressed

A Mexican app that wants to take pesos and settle in Stellar assets rebuilds the same plumbing every time:

- a ramp-provider integration (business verification, CLABE accounts, quotes, HMAC webhooks over canonical JSON, claimable balances for wallets without a trustline);
- payouts that never pay twice when a request is retried;
- Mexican identity and bank checks (CLABE bank account numbers, RFC tax IDs, CURP national IDs);
- wallets that ordinary users can use without a seed phrase and without buying XLM for fees;
- reconciliation between bank, provider and chain.

Consumer wallet SDKs exist; we did not find an open, self-hostable server-side API for this plumbing focused on Mexican apps.

**Why Stellar.** Native issued assets with trustlines and claimable balances (the way ramp providers deliver to new wallets), a built-in DEX that already powers our live MXN quotes, fees of a fraction of a cent that make small peso payments viable, and Soroban smart accounts that make passkey wallets possible. The MXN ramp we target, Etherfuse, already delivers on Stellar.

**What already exists (built before this sprint, not billed).** Everything below can be checked today on Stellar testnet:

- MXN ↔ USDC/XLM quotes from the Horizon mainnet DEX plus an FX source with a fallback; status page (`/estado`).
- Validation API for CLABE, RFC, CURP, email and Stellar G/M/C addresses.
- Test on-ramp (`POST /api/v1/ramp/orders`): the SPEI deposit is **simulated**; the settlement is a **real** testnet payment from our account `GDPGQ…NAW2K`, listed live on `/evidencia`.
- Real testnet payments and claimable balances with `Idempotency-Key` (`/api/v1/payments`, `/api/v1/claims`) and a public claim page (`/reclamar/{id}`).
- Snapshot of December 5, 2026 (hashes in EVIDENCE.md): at least 18 ramp settlements, 10 payments and 10 claimable balances on testnet, all created by the team while testing. The live page keeps growing as we test.
- Passkey smart accounts on testnet (OpenZeppelin `stellar-accounts` through `smart-account-kit` 0.11) at `/wallets`.
- Stateless test API keys (`/consola`) and webhooks signed with Standard Webhooks: real `payment.completed`, `claim.created` and `ramp.order.completed` events when a `webhookUrl` is given, plus signed sample events from the console.
- `@mongli/sdk` 0.1.0, a TypeScript API client (Apache-2.0, not published on npm yet).
- `stellar.toml` (SEP-1) and an OpenAPI 3.1 spec (`/openapi.json`).
- A Postgres schema with a double-entry ledger, idempotency keys, an order state machine and a hash-chained audit log, with 40 database tests (in memory; not deployed).
- 330+ unit/API tests; Apache-2.0 license; a GitHub Actions CI workflow that runs on every push and pull request.

**What is missing.** No ramp provider (deposit simulated, settlement from our own test account); nothing persisted in a database; wallet fees paid by a throwaway in-browser account; outbound webhooks are retried only in-process (up to 3 attempts in about 15 s, nothing persisted).

### Objective of This Instaward

At the end of 30 days, a developer can create an MXN → Stellar on-ramp order through the Mongli.mou API against the Etherfuse API v2 sandbox and see the delivery on stellar.expert; end users can create passkey wallets without holding XLM for fees; and every sprint order is persisted in a double-entry ledger and reconciled against Horizon on a public page.

**Why now, and how this differs.** Etherfuse retires its v1 ramp API on January 17, 2027 (https://docs.etherfuse.com/migration-guide), so integrations must move to v2. Good open building blocks exist and we build on them: the community Regional Starter Pack (https://github.com/ElliotFriend/regional-starter-pack, Apache-2.0) provides portable client code for Etherfuse and other anchors, and we will port its Etherfuse client pattern to v2. Accesly (https://accesly.xyz) and Pollar (https://docs.pollar.xyz) give consumer apps embedded wallets with social or passkey login and fiat ramps. Mongli.mou is a different layer: a server-side API that a Mexican fintech or marketplace runs behind any wallet, with idempotent payouts, Standard Webhooks, Mexican identity and bank validation, an auditable ledger, and an Apache-2.0 codebase anyone can self-host (https://github.com/ALFA117/mongli-mou).

## 4. Scope of Work (30-Day Deliverables)

The scope fits in 30 calendar days: 125 engineering hours, about 30 hours per week.

### 4.1 In-Scope Deliverables

| Deliverable | Description (what will be built or produced) | Why this matters |
|---|---|---|
| **Deliverable 1 · Etherfuse v2 sandbox on-ramp through the Mongli.mou API** | Today `POST /api/v1/ramp/orders` simulates the SPEI deposit and settles from our own testnet account; after the sprint the same API creates real Etherfuse sandbox orders. (1) Etherfuse v2 client, porting the Starter Pack's Etherfuse client pattern to v2: customer organization with the sandbox KYC test persona, CLABE and wallet payment accounts, quotes. (2) Orders persisted with a mandatory Idempotency-Key and our state machine. (3) Inbound Etherfuse webhooks verified (HMAC-SHA256 over canonical JSON), deduplicated and confirmed with a GET. (4) Outbound `ramp.order.*` events driven by Etherfuse status (funded, completed, failed, expired), with retries persisted in the database; today only `ramp.order.completed` exists, fired once by our own test settlement with in-process retries. (5) Etherfuse claimable-balance deliveries shown through the existing `/reclamar/{id}` page. (6) `/rampas` relabeled "Etherfuse sandbox · testnet". Delivered asset: CETES, or USDC only if the sandbox offers it on Stellar. Sandbox orders are told apart from today's test orders because the delivery comes from an Etherfuse sandbox account, not `GDPGQ…`, and each row shows the Etherfuse order ID. **Targets:** ≥ 20 completed Etherfuse sandbox orders (100–500 MXN each) with a delivery hash on stellar.expert, counted separately from the self-settled test orders already on `/evidencia`; ≥ 2 external developers complete an order from the quickstart; repeated Idempotency-Key returns the same order; invalid signature → 401. | Replaces our simulated deposit and self-settlement with a real ramp provider's flow that any Mexican app can call through one API. |
| **Deliverable 2 · Passkey + fee-sponsor module for `@mongli/sdk`** | Extension of the existing `@mongli/sdk` (the API client already exists and is not billed). (1) Extract the passkey code that already runs on `/wallets` (create a wallet with a passkey, send a payment; not billed) into a reusable browser module wrapping `smart-account-kit` and OpenZeppelin `stellar-accounts`, and add what is new: reconnecting from a second device where the passkey is synced, and paying fees through the sponsor in (2). (2) Server-side testnet fee sponsor (own account, or OpenZeppelin Channels on testnet) with per-wallet rate limit, allowlisted contract calls and a maximum fee per transaction; replaces the throwaway in-browser fee account. (3) Example Next.js app and docs. npm scope and publication to be confirmed; at minimum a tagged GitHub release. **Targets:** ≥ 30 passkey smart wallets created through the sponsor, ≥ 5 of them by pilot users outside the team (reported separately); ≥ 30 sponsored transactions; example app runs from the README in < 15 min; sponsor-policy tests in CI. | Users get a Stellar wallet with Face ID or a fingerprint, no seed phrase and no XLM to buy first. Other Stellar builders can reuse the module. |
| **Deliverable 3 · Persistence, reconciliation, uptime and pilot** | (1) Existing Postgres schema deployed to Supabase with a least-privilege role. (2) CI job running the database tests against a real Postgres service, plus a concurrent-connection race test. (3) Ledger postings per order with a per-asset zero-sum check. (4) Reconciliation job matching every sprint order in the ledger to its on-chain delivery in Horizon; result and SQL published. (5) Persistent, revocable test API keys (prefix + SHA-256). (6) 5-minute uptime probes from a GitHub Actions schedule, history on `/estado`. (7) 5 pilot sessions with developers or small businesses, documented with consent. **Targets:** 100 % of sprint orders matched to an on-chain delivery hash; 0 unmatched records between ledger and Horizon; CI green; ≥ 14 days of uptime history at sprint end; 5 documented pilot sessions. | Makes the beta auditable by anyone: every order, token and hash can be checked, and real feedback shapes the follow-on sprint. |

### Out-of-Scope (Explicitly Not Included)

- Mainnet and any real money.
- Custody of user funds (Etherfuse is the counterparty; passkey wallets are controlled by the user).
- Mexican licenses, regulatory filings or legal opinions.
- Production KYC/KYB (the sandbox uses Etherfuse's test persona).
- Off-ramp through Etherfuse (our withdrawal flow stays simulated and labeled).
- SEP-24 / SEP-38 Anchor Platform; custom Soroban contracts and security audits; CoDi; native mobile apps; marketing and paid incentives.
- **Work completed before the sprint (not billed):** website and API docs; verification API; quotes; the test on-ramp; testnet payments, claimable balances and `/reclamar`; passkey smart accounts; test keys; signed webhooks for payments, claims and the test ramp (`ramp.order.completed`); `@mongli/sdk` 0.1.0; `stellar.toml` (SEP-1); OpenAPI 3.1 spec; `/evidencia` and `/estado`; database schema and its 40 tests; 330+ unit/API tests; license and CI workflow.

### 4.2 Deliverable-Aligned Budget Request

| Requested Budget Amount | Rationale for Budget Request | USD |
|---|---|---:|
| **USD 5,000** (paid in XLM) | 125 engineering hours at a blended estimate of USD 40/h (mid-level full-stack rate in Mexico). Infrastructure runs on free tiers (Vercel, Supabase, Etherfuse sandbox, Stellar testnet); any overage is paid by the team. | — |
| Deliverable 1 · 55 h | Etherfuse v2 client (12), orders + idempotency + state machine (12), inbound webhook verification (8), outbound Etherfuse-driven events with persisted retries (5), claimable-balance deliveries on `/reclamar` (5), widget (4), quickstart + external developer sessions + demo video (9). | 2,200 |
| Deliverable 2 · 35 h | Passkey module extracted from /wallets + second-device reconnect (8), testnet fee sponsor with limits (10), example app + docs (7), sponsor-policy tests (5), pilot wallet sessions, metrics and release (5). | 1,400 |
| Deliverable 3 · 35 h | Database tests in CI on real Postgres + race test (4), Supabase + least-privilege role (6), persistent API keys (3), uptime probes (2), ledger postings + zero-sum check (5), reconciliation job (8), `/evidencia` extension (4), pilot sessions + summary (3). | 1,400 |
| **Total · 125 h** | 2,200 + 1,400 + 1,400 | **5,000** |

All figures are estimates. If the Chapter Lead or SDF prefers a smaller first award, a reduced plan of USD 3,600 (Deliverables 1 and 3, 90 h) is ready.

### 4.3 Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Etherfuse sandbox access or behavior (account not created yet; 500 MXN per quote; orders take seconds to index) | Create the sandbox account before the sprint; week 1 is reserved for the client. If the sandbox is down for more than 3 days, we tell the Chapter Lead, keep the labeled test settlement running and report the gap. |
| Delivered asset: CETES or USDC | Targets count completed deliveries of whichever Stellar asset the sandbox supports; the closing report says which. |
| No OpenZeppelin Channels key for testnet | Use our own sponsor account with the same limits (the default plan). |
| Holidays and small team | Start on January 4 (or December 14); provider and database foundations come first (weeks 1–2); the reduced USD 3,600 plan is ready. |

## 5. 30-Day Execution Plan & Timeline

### 5.1 Weekly Breakdown

| Week | Planned Work | Expected Output |
|---|---|---|
| **Week 1** (Jan 4–10) · 27 h | Etherfuse sandbox organization and API key; v2 client (customer organization, KYC test persona, payment accounts, quotes); Supabase with the existing schema and least-privilege role; database tests in CI on real Postgres + race test; persistent test API keys; 5-minute uptime probes. | First Etherfuse sandbox quote through the Mongli.mou API; CI green against real Postgres. |
| **Week 2** (Jan 11–17) · 33 h | Order endpoints rebuilt on Etherfuse, persisted, with mandatory Idempotency-Key and state machine; inbound webhook verification (canonical JSON HMAC, dedupe, confirm by GET); ledger postings with zero-sum check; reconciliation job ledger ↔ Horizon. | First completed sandbox order with a delivery hash on stellar.expert, matched by the reconciliation job. |
| **Week 3** (Jan 18–24) · 32 h | Etherfuse-driven `ramp.order.*` events with persisted retries; Etherfuse claimable-balance deliveries on `/reclamar`; `/rampas` relabeled; passkey module in `@mongli/sdk`; server-side testnet fee sponsor with limits. | First sponsored passkey wallets on testnet. |
| **Week 4** (Jan 25 – Feb 2) · 33 h | Quickstart and webhook-verification example; sessions with ≥ 2 external developers; SDK example app, docs, tests and release; `/evidencia` extended with Etherfuse orders, wallets and the reconciliation result; 5 pilot sessions; demo video; closing report. | All targets measured and published; closing report with every order ID, hash and metric. |

## 6. Evidence of Completion (Required)

### 6.1 Planned Evidence to Be Submitted

| Deliverable | Evidence Type | Description |
|---|---|---|
| Deliverable 1 | Repo, tx hashes, demo, doc, video | Public repo with the ramp code and CI; ≥ 20 Etherfuse sandbox orders on `https://mongli-mou.vercel.app/evidencia` (Etherfuse order ID, amount, asset), each linked to `stellar.expert/explorer/testnet/tx/<hash>`, separate from today's self-settled orders; quickstart with a Node webhook-verification example; 2-minute demo video; external developers' order IDs (with consent) in the closing report. |
| Deliverable 2 | Repo, release, tx history, demo | Module source and tagged release (npm page if published); example app; sponsor account address with its history on stellar.expert showing ≥ 30 wallet deployments and sponsored transactions; wallet count on `/evidencia`, team and pilot users counted separately. |
| Deliverable 3 | Repo, live pages, doc, query | CI runs in the repo; `/evidencia` with the reconciliation result (matched / unmatched) and the published SQL; `/estado` with ≥ 14 days of uptime history; anonymized pilot summary committed to the repo. |

### 6.2 Evidence Verification Checklist (For Ambassador Use)

| Deliverable | Evidence Present | Evidence Partial | Evidence Missing | Comments |
|---|---|---|---|---|
| Deliverable 1 | ☐ | ☐ | ☐ | |
| Deliverable 2 | ☐ | ☐ | ☐ | |
| Deliverable 3 | ☐ | ☐ | ☐ | |

## 7. Next-Step Alignment

### 7.1 Anticipated Next Step After Completion

- ☒ Apply to SCF Build Award (Integration Track: Etherfuse, Anchor Platform, Stellar Wallets Kit)
- ☐ Continue development independently
- ☒ Apply for a follow-on Instaward (if eligible): tiered KYC with the sandbox provider, three-way reconciliation (provider ↔ ledger ↔ Horizon), threat model and Stellar Wallets Kit support
- ☐ Seek other ecosystem support
- ☐ Other

### 7.2 Sustainability

The testnet beta stays free. The pricing on `/precios` (for example 0.50 % per ramp operation) is a hypothesis we have not validated. Target customers are Mexican fintechs and marketplaces that need peso on-ramps and payouts on Stellar. We have no signed customers or partners today; the pilot in Deliverable 3 is the first test of demand.

## 8. Instawards Constraints Acknowledgement

By submitting this SOW, the Builder acknowledges:

- ☒ This scope will be completed within 30 days or less.
- ☒ Instawards support execution, not open-ended exploration.
- ☒ A project may receive no more than two follow-on Instawards.
- ☒ Each Instaward is capped at $5,000.
- ☒ Total Instawards funding may not exceed $15,000.

## 9. Submission Confirmation

Once finalized, this Statement of Work will be submitted through the BAF × Stellar Instawards LATAM application form (December 2026 cohort) for review by BAF and decision by the Stellar Development Foundation. Any disbursement requires completing SDF's KYC.

*Disclosure: this document was drafted with AI assistance (Claude, Anthropic) from the project's code and docs. [FILL IN: after a full human review, replace this marker with "The team has reviewed it and is responsible for its content."]*
