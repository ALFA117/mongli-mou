# Instawards Statement of Work (SOW)

**30-Day Scoped Engagement · Mongli.mou**

> Source of truth for `SOW.docx` and `SOW.pdf` (generated from `SOW.html`). Structure follows the official Instawards SOW template (sections 1–9).
> Replace every `[PLACEHOLDER]` before generating the files that are uploaded.

## 1. Project & Team Information

| Field | Answer |
|---|---|
| Project Name | Mongli.mou |
| Builder / Team Name | Mongli.mou team: [MAIN CONTACT FULL NAME], [MEMBER 2 FULL NAME], [MEMBER 3 FULL NAME] |
| Primary Contact (Name + Email) | [MAIN CONTACT FULL NAME] · [MAIN CONTACT EMAIL] · Telegram [@MAIN_CONTACT_TELEGRAM] |
| Ambassador Chapter | Stellar Mexico |
| Ambassador Chapter Lead | [CHAPTER LEAD NAME, the Stellar Mexico Chapter Lead who reviewed this SOW] |
| Date Submitted | December 7, 2026 |
| Suggested Sprint Start Date | January 4, 2027 (30 calendar days, ends February 2, 2027) |
| Requested Amount | USD 5,000 (paid in XLM) |
| GitHub Repository | https://github.com/[GITHUB ORG OR USER]/mongli-mou |
| Team Stellar Wallet | [TEAM STELLAR MAINNET PUBLIC ADDRESS, G…] |
| Public beta | https://mongli-mou.vercel.app (Stellar testnet; no real money) |

## 2. Instawards Overview & Intent

### 2.1 Instawards Purpose (for Builder Context)

Instawards are designed to support short, clearly scoped, execution-focused work that helps a project make tangible progress toward building on Stellar. Instawards are meant to fund specific, achievable outcomes that can be completed and demonstrated within 30 days or less.

This SOW represents a shared commitment between the Builder and the Ambassador Chapter Lead on what will be delivered, why it matters, and how success will be verified.

## 3. Problem Statement & Objective

### Problem Being Addressed

A Mexican app that wants to take pesos and settle in Stellar assets has to build everything itself:

- a ramp-provider integration (business verification, CLABE accounts, 2-minute quotes, HMAC webhooks over canonical JSON, trustlines and claimable balances for new wallets);
- wallets that ordinary users can use without a seed phrase and without buying XLM for fees;
- reconciliation between bank, provider and chain, so money is never lost or charged twice.

Each team rebuilds this from scratch, so most stop at a demo.

**What already exists (built before this sprint, not billed).** A public beta on Stellar testnet at https://mongli-mou.vercel.app:

- live MXN ↔ USDC quotes (Horizon mainnet DEX plus an FX source with a fallback) and a public status page;
- a public validation API for CLABE, RFC, CURP, email and Stellar G/M/C addresses;
- passkey smart accounts on Stellar testnet (OpenZeppelin `stellar-accounts` through `smart-account-kit` 0.11) at `/wallets`;
- stateless test API keys and signed sample webhooks (Standard Webhooks) at `/consola`;
- a test on-ramp (`POST /api/v1/ramp/orders`): the SPEI deposit is simulated and our server settles real test USDC/XLM on Stellar testnet from its own account, listed on an evidence page (`/evidencia`) read live from Horizon (finished in the repository; not yet deployed to the public beta as of December 5, 2026);
- a Postgres schema with a double-entry ledger, idempotency keys, an order state machine and an append-only audit log;
- 150+ unit/API tests and 40 database tests (Postgres in memory) passing: 174 and 40 on December 5, 2026.

**What is missing.** The peso deposit is still simulated and settlement comes from our own test account, not a ramp provider; nothing is persisted in a database; the ledger is not deployed; wallet fees are paid by a throwaway in-browser testnet account; the code is not yet public.

### Objective of This Instaward

At the end of 30 days, any developer can create an MXN → Stellar on-ramp order through the Mongli.mou API against a real provider's sandbox (Etherfuse API v2, with a simulated SPEI deposit) and see the tokens arrive on Stellar testnet (hash on stellar.expert); end users can create passkey wallets without holding XLM for fees through an open-source package; and every order is persisted in a double-entry ledger and shown on a public evidence page.

**Why now.** Etherfuse retires its v1 ramp API on January 17, 2027, so new integrations must target v2; we have not found an open-source, reusable peso-ramp layer for Stellar with a public sandbox flow; and the existing beta already covers quotes, validation and passkey wallets, so 30 days is enough to connect the real sandbox rails.

## 4. Scope of Work (30-Day Deliverables)

The scope fits in 30 calendar days for a small team (125 engineering hours, about 30 hours per week).

### 4.1 In-Scope Deliverables

| Deliverable | Description (what will be built or produced) | Why this matters |
|---|---|---|
| **Deliverable 1 · MXN → Stellar on-ramp on testnet through the Mongli.mou API (Etherfuse v2 sandbox)** | The existing test endpoints `POST /api/v1/ramp/orders` and `GET /api/v1/ramp/orders/{id}` move from our own test settlement to the Etherfuse sandbox, with persisted orders and a mandatory Idempotency-Key: customer organization with the sandbox KYC test persona, CLABE and wallet payment accounts, quote, order, simulated SPEI deposit, delivery to the user's testnet wallet (USDC where the sandbox offers it for Stellar, otherwise Etherfuse CETES; reported in the closing report), trustline/claimable-balance handling. Inbound Etherfuse webhooks verified (HMAC-SHA256 over canonical JSON), deduplicated and confirmed with a GET before any state change. Outbound `ramp.order.*` events signed with Standard Webhooks. `/rampas` widget relabeled "Etherfuse sandbox · testnet". **Targets:** ≥ 20 completed orders (100–500 MXN each, the sandbox cap) with a delivery hash on stellar.expert; ≥ 2 external developers complete an order from the quickstart; repeated Idempotency-Key returns the same order; invalid signature → 401. | Replaces our own simulated deposit and test settlement with a real ramp provider's flow that any Mexican app can call with one API, using the MXN ramp that SDF developer starter kits use as their reference. |
| **Deliverable 2 · Passkey wallets with sponsored fees as an open-source SDK** | TypeScript package (working name `@mongli/passkey-wallet`, Apache-2.0) wrapping `smart-account-kit` 0.11 and OpenZeppelin `stellar-accounts` on testnet: create a wallet with a passkey, reconnect to it from a second device where the passkey is synced, send a payment. Server-side testnet fee sponsor (own sponsor account or OpenZeppelin Channels on testnet) with per-wallet rate limit, allowlisted contract calls and a maximum fee per transaction; replaces the throwaway in-browser fee account. Docs and a runnable example Next.js app. **Targets:** ≥ 30 passkey smart wallets created through the sponsor, at least 5 of them by pilot users outside the team; ≥ 30 sponsored transactions; example app runs from the README in < 15 min; tagged release (and npm if published). | Users get a Stellar wallet with Face ID or a fingerprint, no seed phrase and no XLM to buy first: the biggest onboarding blocker for non-crypto users. Other Stellar builders can reuse the package. |
| **Deliverable 3 · Persistence, public evidence and pilot** | (a) Existing Postgres schema deployed to Supabase with a least-privilege API role; every order posts ledger entries that sum to zero per asset. (b) Persistent test API keys stored as prefix + SHA-256, revocable. (c) CI job running the 40 database tests against a real Postgres service, plus the concurrent-connection race test the in-memory database cannot run. (d) Extend the evidence page `/evidencia` (built before the sprint: our test account's testnet payments read from Horizon) with persisted Etherfuse orders, sponsored wallets and the per-asset ledger check. (e) Uptime history on `/estado` from 5-minute probes run by an external scheduler (GitHub Actions). (f) Pilot with ≥ 5 test users (developers or small businesses), sessions documented with consent. **Targets:** 0 ledger imbalances; CI green; ≥ 14 days of uptime history at sprint end; 5 documented pilot sessions. | Makes the beta auditable by anyone: every peso, token and hash can be checked, and real feedback shapes the follow-on sprint. |

### Out-of-Scope (Explicitly Not Included)

- Mainnet and any real money.
- Holding or custodying user funds (Etherfuse is the counterparty; passkey wallets are controlled by the user).
- Mexican regulatory filings, licenses or legal opinions (LFPIORPI notices, SPPLD registration).
- Production KYC/KYB (the sandbox uses Etherfuse's fixed test persona).
- Off-ramp through Etherfuse (our current off-ramp stays simulated and labeled as such).
- SEP-24 / SEP-38 Anchor Platform facade.
- Custom Soroban contracts and security audits.
- CoDi collections, native mobile apps.
- Marketing, paid user incentives and bounties.
- Work completed before the sprint (current site, public API, validators, schema, tests, the test on-ramp with our own testnet settlement, the evidence page, license and CI).

### 4.2 Deliverable-Aligned Budget Request

| Requested Budget Amount | Rationale for Budget Request |
|---|---|
| **USD 5,000** (paid in XLM) | 125 engineering hours at a blended estimate of USD 40/h (mid-level full-stack rate in Mexico). Infrastructure runs on free tiers (Vercel, Supabase, Etherfuse sandbox, Stellar testnet); any overage is paid by the team. |
| Deliverable 1 · USD 2,200 | 55 h: Etherfuse v2 adapter (12), orders + idempotency + state machine (12), inbound webhook verification (8), outbound signed events (6), trustlines/claimable balances (5), widget (4), quickstart + external developer sessions + demo video (8). |
| Deliverable 2 · USD 1,400 | 35 h: package extraction and API (8), testnet fee sponsor with limits (10), example app + docs (7), tests for the sponsor policy (5), wallet sessions with pilot users, metrics and release tag (5). |
| Deliverable 3 · USD 1,400 | 35 h: database tests in CI on real Postgres + race test (4), Supabase deployment + least-privilege role (6), persistent API keys (6), ledger postings + zero-sum check (5), evidence page extension (6), uptime probes + history (4), pilot sessions + summary (4). |
| **Total** | 2,200 + 1,400 + 1,400 = **USD 5,000** |

All figures are estimates; see `BUDGET.md` for the week-by-week split.

## 5. 30-Day Execution Plan & Timeline

### 5.1 Weekly Breakdown

| Week | Planned Work | Expected Output |
|---|---|---|
| **Week 1** (Jan 4–10) · 28 h | Database tests in CI against real Postgres; Supabase project with the existing schema and least-privilege role; persistent, revocable test API keys; Etherfuse sandbox organization and API key; v2 adapter for customer organization, KYC test persona, payment accounts and quotes. | Database tests passing in CI and against Supabase; first sandbox quote through the Mongli.mou API. |
| **Week 2** (Jan 11–17) · 35 h | Order endpoints rebuilt on Etherfuse, persisted, with mandatory Idempotency-Key and state machine; inbound webhook verification (canonical JSON HMAC, dedupe, confirm by GET); outbound signed `ramp.order.*` events; ledger postings with zero-sum check; 5-minute uptime probes (GitHub Actions schedule). | First completed sandbox order with a delivery hash on stellar.expert; ledger entries for it; uptime history starts. |
| **Week 3** (Jan 18–24) · 33 h | Trustline and claimable-balance handling for new wallets; `/rampas` widget wired to the sandbox; passkey SDK extracted into a package; server-side testnet fee sponsor with limits; evidence page extended with persisted orders and wallets. | First sponsored passkey wallets on testnet; `/evidencia` shows persisted orders, hashes and wallets. |
| **Week 4** (Jan 25 – Feb 2) · 29 h | Quickstart and webhook-verification example; sessions with ≥ 2 external developers; SDK example app, docs and release; reach ≥ 30 sponsored wallets and ≥ 20 orders; 5 pilot sessions; demo video; closing report. | All targets measured and published; closing report with every order ID, hash and metric. |

## 6. Evidence of Completion (Required)

### 6.1 Planned Evidence to Be Submitted

| Deliverable | Evidence Type | Description |
|---|---|---|
| Deliverable 1 | Repo, tx hashes, demo, doc, video | Public GitHub repo with the ramp code and CI; list of ≥ 20 completed orders on `https://mongli-mou.vercel.app/evidencia`, each linked to `stellar.expert/explorer/testnet/tx/<hash>`; quickstart with a Node webhook-verification example; 2-minute demo video; external developers' order IDs (with consent) in the closing report. |
| Deliverable 2 | Repo, release, tx history, demo | Package source and tagged release (npm page if published); example app in the repo; sponsor account address with its history on stellar.expert showing ≥ 30 wallet deployments and sponsored transactions; live wallet count on `/evidencia`. |
| Deliverable 3 | Repo, live pages, doc, query | CI runs in the repo; `/evidencia` with the per-asset ledger check (published SQL query anyone can rerun); `/estado` with ≥ 14 days of uptime history; anonymized pilot summary committed to the repo. |

### 6.2 Evidence Verification Checklist (For Ambassador Use)

| Deliverable | Evidence Present | Evidence Partial | Evidence Missing | Comments |
|---|---|---|---|---|
| Deliverable 1 | ☐ | ☐ | ☐ | |
| Deliverable 2 | ☐ | ☐ | ☐ | |
| Deliverable 3 | ☐ | ☐ | ☐ | |

## 7. Next-Step Alignment

### 7.1 Anticipated Next Step After Completion

After this Instaward, the most likely next step is:

- ☒ Apply to SCF Build Award (Integration Track: Etherfuse, Anchor Platform, Stellar Wallets Kit)
- ☐ Continue development independently
- ☒ Apply for a follow-on Instaward (if eligible): tiered KYC with the sandbox provider, daily three-way reconciliation (provider ↔ ledger ↔ Horizon), STRIDE threat model and Stellar Wallets Kit support
- ☐ Seek other ecosystem support
- ☐ Other

## 8. Instawards Constraints Acknowledgement

By submitting this SOW, the Builder acknowledges:

- ☒ This scope will be completed within 30 days or less.
- ☒ Instawards support execution, not open-ended exploration.
- ☒ A project may receive no more than two follow-on Instawards.
- ☒ Each Instaward is capped at $5,000.
- ☒ Total Instawards funding may not exceed $15,000.

## 9. Submission Confirmation

Once finalized, this Statement of Work will be submitted through the BAF × Stellar Instawards LATAM application form (December 2026 cohort) for review by BAF and decision by the Stellar Development Foundation. Any disbursement requires completing SDF's KYC.

*Disclosure: this document was drafted with AI assistance (Claude, Anthropic) from the project's code and docs; the team has reviewed it and is responsible for its content.*
