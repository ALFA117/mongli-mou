# Instawards LATAM (BAF × Stellar): application answers for Mongli.mou

> Prepared December 5, 2026 for the BAF form at https://www.thebafnetwork.com/stellar/instawards/baf
> Deadline: **Monday, December 7, 2026, 11:59 p.m. Mexico City time**. Every answer must be in **English**: BAF returns anything in Spanish or Portuguese and cannot send it to SDF.
> Fields appear **in the same order as the form**. Copy the text inside each code block as-is. Each block shows its length against the form's own `maxLength` (read from the form HTML on December 5, 2026).
> `[FILL IN: …]` marks data only the team can provide. Lines starting with **Fill in:** or **Recommendation:** are internal notes: do not paste them.
> **Do not use browser autofill.** The form has a hidden anti-spam field labeled "Company" (`hp_check`); autofill can fill it and get the application discarded. There is no visible Company field.
> Supporting files: [SOW.pdf](SOW.pdf) (upload this), [SOW.docx](SOW.docx), [SOW.md](SOW.md), [BUDGET.md](BUDGET.md), [EVIDENCE.md](EVIDENCE.md), team checklist in Spanish: [CHECKLIST-ES.md](CHECKLIST-ES.md).

---

## 01 · The project

### Project name (max 80)

```
Mongli.mou
```

### Country / chapter

Select: `Mexico`

### What are you building? (one or two sentences, max 400)

```
Mongli.mou is a Stripe-style API for Mexican apps on Stellar: CLABE, RFC and CURP checks, live MXN quotes, an MXN-to-Stellar on-ramp, idempotent testnet payments and claimable balances, passkey smart wallets and signed webhooks. It is the server-side layer behind consumer wallets; a public beta already settles real transactions on Stellar testnet.
```

(349/400 characters; measured with `wc -m`)

### Website, repo or demo (optional, max 300)

```
https://mongli-mou.vercel.app/en
```

**Fill in (optional):** once the repo is public you can append `, [FILL IN: GitHub repo URL]`.

---

## 02 · The team

The **first member is the main contact** (the project is registered under this email). Add one block per person with "+ Add member".

| Field (max) | Member 1 (main contact) | Member 2 | Member 3 (if any) |
|---|---|---|---|
| Full name (120) | `[FILL IN: legal name]` | `[FILL IN: legal name]` | `[FILL IN: legal name]` |
| Email (254) | `[FILL IN: email]` | `[FILL IN: email]` | `[FILL IN: email]` |
| Telegram (80) | `[FILL IN: Telegram]` | `[FILL IN: Telegram]` | `[FILL IN: Telegram]` |
| Role | `[FILL IN: role]` | `[FILL IN: role]` | `[FILL IN: role]` |

**Fill in:** legal names exactly as on the ID used for SDF KYC. Telegram must be a public `@username`. Roles available: *Founder or CEO*, *Engineering / technical*, *Product / design*, *Business / growth*, *Other*. Everyone listed must be 18+ and not in a sanctioned jurisdiction. The SCF Official Rules (§1.2) ask for a Representative and at least 2 eligible people; list at least two real members if you can. Never invent a member.

---

## 03 · Is your project a fit?

### How does your team take part in your country's Ambassador chapter?

Exact options in the form: *Actively: meetups, workshops, demos or collaboration* · *We have attended one or two events* · *We don't take part yet*

Select: `[FILL IN: choose truthfully]`

**Recommendation:** pick what is true on the day you submit. As of December 5, 2026 the team has no record of chapter participation, so the honest answer today is *We don't take part yet*. Choose *We have attended one or two events* only if that has actually happened before you submit. Do not choose *Actively* unless the Chapter Lead can confirm it: the official rules say active engagement goes beyond joining a Discord or attending one event, the Chapter Lead assesses it and SDF reviews it. This is an eligibility requirement and the weakest point of the application (CHECKLIST-ES.md §0).

### Chapter Lead or ambassador you have worked with (optional in the form, max 120)

```
[FILL IN: Chapter Lead name, only with their permission]
```

**Fill in:** the form marks this optional, but the Instawards Official Rules require applicants to identify the Chapter Lead who assists with the submission. Write a name only if that person has actually reviewed the project and agreed to be named. Same name in the SOW (§1).

### Are you building on Stellar?

Select: `Yes, we already build on Stellar`

**Recommendation:** true and verifiable: real testnet transactions from our settlement account (EVIDENCE.md §2), passkey smart accounts on testnet (`/wallets`), live reads of Horizon mainnet and testnet and Stellar RPC (`/estado`), and a SEP-1 `stellar.toml`.

### What stage is the project at?

Select: `Idea or prototype`

**Recommendation:** there is a public, working testnet prototype, but no documented users outside the team. Choose *MVP with test users* only if, before submitting, people outside the team have used the beta and you can show it (names with consent, notes or screenshots). Never *Live with users*: nothing runs on mainnet and no real money moves.

### Have you talked to potential users or customers?

Select: `[FILL IN: choose truthfully]`

**Recommendation:** *Some informal conversations* only if they happened (for example, developers who tried the quickstart and left written notes). Otherwise *Not yet*. *Yes, and we have evidence (interviews, demos, pilots)* only with notes, recordings or agreements you could share.

### Have you received an Instaward before?

Select: `No, this would be the first`

### Can your team dedicate itself to this sprint over the next 30 days?

Select: `[FILL IN: choose truthfully]`

**Recommendation:** *Yes* only if the team can commit about 125 hours (≈ 30 h/week) between January 4 and February 2, 2027. Otherwise *Partially*.

---

## 04 · The proposal (SOW)

### GitHub repository (max 300)

```
[FILL IN: GitHub repo URL]
```

**Fill in:** the repo has no remote yet. It must be pushed from a **personal** GitHub account (never a company account), public, and scanned for secrets first (CHECKLIST-ES.md §3).

### Team Stellar wallet (starts with G, max 80)

```
[FILL IN: G… mainnet wallet]
```

**Fill in:** a **mainnet** address the team controls, already activated with a little XLM. Not an exchange deposit address. Never share the secret key (S…) or the recovery phrase.

### Requested amount (USD, up to 5,000)

```
5000
```

**Fallback:** if the Chapter Lead suggests a smaller first award, use `3600` with the reduced plan in BUDGET.md §6 and change the SOW and the budget field together.

### Suggested sprint start date

Date picker: `2027-01-04` (30 calendar days: January 4 to February 2, 2027, after the December holidays).

**Alternative:** `2026-12-14` (December 14, 2026 to January 12, 2027) if the team can work through the holidays. Then change the dates in SOW §1 and §5 and in BUDGET.md §4.

### SOW file (PDF or Word, up to 10 MB, in English)

Upload `docs/instawards/SOW.pdf`. Fill the `[FILL IN]` fields in `SOW.html` first and regenerate (CHECKLIST-ES.md §5).

### Other documents (optional, Google Docs link, max 300)

```
[FILL IN: 2-min video link or public Google Doc with EVIDENCE.md, or leave empty]
```

### Problem statement & objective (max 2,000)

```
Problem: a Mexican app that wants to take pesos and settle in Stellar assets rebuilds the same plumbing every time: a ramp-provider integration (KYB, bank accounts, quotes, HMAC webhooks, claimable balances for new wallets), payouts that never pay twice, Mexican checks (CLABE bank account, RFC tax ID, CURP national ID), wallets without seed phrases or XLM for fees, and reconciliation between bank, provider and chain. Consumer wallet SDKs exist; we did not find an open, self-hostable server-side API for this plumbing focused on Mexican apps.

Where we are today (public testnet beta, https://mongli-mou.vercel.app/en): live MXN quotes from the Stellar DEX plus an FX source; a validation API for CLABE, RFC, CURP, email and Stellar addresses; a test on-ramp whose SPEI deposit is simulated and whose settlement is a real testnet payment, listed on /evidencia; real testnet payments and claimable balances with Idempotency-Key (/api/v1/payments, /api/v1/claims, /reclamar/{id}); passkey smart accounts (/wallets); test API keys and signed Standard Webhooks for payments, claims and test orders; a TypeScript SDK (@mongli/sdk 0.1.0, not on npm yet); stellar.toml and an OpenAPI 3.1 spec; a Postgres double-entry ledger schema with 40 database tests (not deployed); 330+ unit/API tests. Missing: a real ramp provider, persistence and sponsored wallet fees.

Objective (30 days): a developer creates an MXN-to-Stellar order through our API against the Etherfuse v2 sandbox and sees the delivery on stellar.expert; end users create passkey wallets without holding XLM; every sprint order is persisted and reconciled against Horizon. Targets: 20+ Etherfuse sandbox orders, 30+ sponsored passkey wallets, 2+ external developers, 5 pilot sessions, 100% of sprint orders matched to an on-chain delivery hash.
```

### Deliverable 1 · What you will deliver (max 2,000)

```
Connect the existing ramp API to a real provider: the Etherfuse API v2 sandbox on Stellar testnet. Today POST /api/v1/ramp/orders simulates the SPEI deposit and settles from our own testnet account (GDPGQ…NAW2K); after the sprint the same API creates real Etherfuse sandbox orders.
(1) Etherfuse v2 client, porting the Etherfuse client pattern of the Apache-2.0 Regional Starter Pack (github.com/ElliotFriend/regional-starter-pack) to v2 (v1 retires January 17, 2027, per docs.etherfuse.com/migration-guide): customer organization with the sandbox KYC test persona, CLABE and wallet payment accounts, quotes.
(2) Orders persisted in Postgres with a mandatory Idempotency-Key and our order state machine.
(3) Inbound Etherfuse webhooks verified (HMAC-SHA256 over canonical JSON), deduplicated and confirmed with a GET before any state change.
(4) Outbound ramp.order.* events driven by Etherfuse status (funded, completed, failed, expired), with retries persisted in the database. Today only ramp.order.completed exists, fired once by our own test settlement with in-process retries.
(5) When Etherfuse delivers as a claimable balance, the existing /reclamar/{id} page shows it and how to claim it.
(6) /rampas relabeled "Etherfuse sandbox · testnet".
Delivered asset: CETES, or USDC only if the sandbox offers it on Stellar; we will report which. Sandbox orders are easy to tell apart from today's self-settled test orders: the delivery comes from an Etherfuse sandbox account, not from GDPGQ…, and each row shows the Etherfuse order ID.
Targets: at least 20 completed Etherfuse sandbox orders (100 to 500 MXN each) with a delivery hash on stellar.expert, counted separately from the self-settled test orders already on /evidencia; at least 2 developers outside the team complete an order from the quickstart; a repeated Idempotency-Key returns the same order; an invalid webhook signature gets 401.
```

### Deliverable 1 · Evidence (max 600)

```
Public repo with the ramp code, tests and CI. https://mongli-mou.vercel.app/evidencia lists every Etherfuse sandbox order (Etherfuse order ID, MXN amount, asset) with its delivery hash linked to stellar.expert/explorer/testnet, in a section separate from today's self-settled test orders. Quickstart with a Node webhook-verification example. 2-minute demo video. Closing report with the external developers' GitHub handles (with consent) and their order IDs.
```

### Deliverable 2 · What you will deliver (optional, max 2,000)

```
Passkey wallets whose users never hold XLM for fees, shipped as an extension of the existing @mongli/sdk (the TypeScript API client already exists and is not billed).
(1) Extract the passkey code that already runs on /wallets (create a wallet with a passkey, send a payment; not billed) into a reusable browser module wrapping smart-account-kit and OpenZeppelin stellar-accounts, and add what is new: reconnecting from a second device where the passkey is synced, and paying fees through the sponsor below instead of a throwaway browser account.
(2) Server-side testnet fee sponsor (our own sponsor account, or OpenZeppelin Channels on testnet if we get a testnet key) with a per-wallet rate limit, an allowlist of contract calls and a maximum fee per transaction.
(3) Runnable example Next.js app and docs.
npm scope and publication to be confirmed; at minimum a tagged GitHub release.
Targets: at least 30 passkey smart wallets created on testnet through the sponsor, at least 5 of them by pilot users outside the team (reported separately); at least 30 sponsored transactions; the example app runs from the README in under 15 minutes; sponsor-policy tests run in CI.
```

### Deliverable 2 · Evidence (max 600)

```
Module source, tests and tagged release in the public repo (npm page if published); example app in the repo; the sponsor account's public address with its history on stellar.expert/explorer/testnet showing wallet deployments and sponsored transactions; wallet count on https://mongli-mou.vercel.app/evidencia, with team-created and pilot-created wallets counted separately.
```

### Deliverable 3 · What you will deliver (optional, max 2,000)

```
Persistence and reconciliation, so every sprint order can be audited by anyone.
(1) Deploy the existing Postgres schema (double-entry ledger, idempotency keys, order state machine, hash-chained audit log; 40 database tests today, run in memory) to Supabase behind a least-privilege role.
(2) CI job running the database tests against a real Postgres service, plus a concurrent-connection race test.
(3) Ledger postings per order with a per-asset zero-sum check.
(4) Reconciliation job that matches every sprint order in the ledger to its on-chain delivery in Horizon; result and SQL published so anyone can rerun it.
(5) Persistent, revocable test API keys (prefix + SHA-256).
(6) 5-minute uptime probes from a GitHub Actions schedule, with history on /estado.
(7) 5 pilot sessions with developers or small businesses, documented with consent.
Targets: 100% of sprint orders matched to an on-chain delivery hash; 0 unmatched records between ledger and Horizon; CI green; at least 14 days of uptime history by sprint end; 5 documented pilot sessions.
```

### Deliverable 3 · Evidence (max 600)

```
CI runs in the public repo; https://mongli-mou.vercel.app/evidencia with the reconciliation result (orders matched and unmatched) and the published SQL query; https://mongli-mou.vercel.app/estado with at least 14 days of uptime history; anonymized pilot summary (who, what they tried, what failed, what we changed) committed to the repo.
```

### Out of scope (max 2,000)

```
Mainnet and any real money; custody of user funds (Etherfuse is the counterparty; passkey wallets are user-controlled); Mexican licenses, regulatory filings or legal opinions; production KYC/KYB (the sandbox uses Etherfuse's test persona); off-ramp through Etherfuse (our withdrawal flow stays simulated and labeled); SEP-24/SEP-38 Anchor Platform; custom Soroban contracts and security audits; CoDi; native mobile apps; marketing and paid user incentives.

Already built before the sprint and NOT billed: the website and API docs; the verification API (CLABE, RFC, CURP, email, Stellar addresses); quotes; the test on-ramp (simulated SPEI deposit, real testnet settlement); real testnet payments and claimable balances (/api/v1/payments, /api/v1/claims) and the /reclamar page; passkey smart accounts on /wallets; test API keys; signed Standard Webhooks for payments, claims and the test ramp (ramp.order.completed); @mongli/sdk 0.1.0 (TypeScript API client, not on npm); stellar.toml (SEP-1); the OpenAPI 3.1 spec; /evidencia and /estado; the Postgres schema and its 40 database tests; 330+ unit/API tests; LICENSE and a CI workflow.
```

### Budget per deliverable (must add up to the requested amount, max 2,000)

```
Deliverable 1 (Etherfuse v2 sandbox on-ramp through the Mongli.mou API): USD 2,200 (55 h)
Deliverable 2 (passkey and fee-sponsor module for @mongli/sdk): USD 1,400 (35 h)
Deliverable 3 (persistence, reconciliation, uptime, pilot): USD 1,400 (35 h)
Total: USD 5,000 = 125 engineering hours at a blended USD 40/h estimate. Infrastructure uses free tiers (Vercel, Supabase, Etherfuse sandbox, Stellar testnet); any overage is paid by the team. Work built before the sprint is not billed. Task-level hours are in the SOW.
```

Check: 2,200 + 1,400 + 1,400 = **5,000** = requested amount; 55 + 35 + 35 = 125 h × USD 40 = 5,000.

### Week 1 (max 600)

```
Etherfuse sandbox organization and API key; v2 client for customer organization, KYC test persona, CLABE and wallet payment accounts, and quotes. Supabase project with the existing schema and a least-privilege role; database tests in CI on real Postgres plus a race test; persistent, revocable test API keys; 5-minute uptime probes. Output: first Etherfuse sandbox quote through our API; CI green against real Postgres. (27 h)
```

### Week 2 (optional, max 600)

```
Ramp order endpoints rebuilt on Etherfuse orders, persisted, with mandatory Idempotency-Key and state machine; inbound Etherfuse webhook verification (canonical-JSON HMAC, dedupe, confirm by GET); ledger postings per order with a zero-sum check; reconciliation job between ledger and Horizon. Output: first completed sandbox order with a delivery hash on stellar.expert, matched by the reconciliation job. (33 h)
```

### Week 3 (optional, max 600)

```
Outbound ramp.order.* events driven by Etherfuse status, with persisted retries; Etherfuse claimable-balance deliveries shown on /reclamar; /rampas relabeled "Etherfuse sandbox · testnet"; passkey module in @mongli/sdk; server-side testnet fee sponsor with rate limit, call allowlist and fee cap. Output: first sponsored passkey wallets on testnet. (32 h)
```

### Week 4 (optional, max 600)

```
Quickstart and webhook-verification example; sessions with 2+ external developers; SDK example app, docs, sponsor-policy tests and release; /evidencia extended with Etherfuse orders, sponsored wallets and the reconciliation result; 5 pilot sessions; 2-minute demo video; closing report with every order ID, hash and metric. Output: all targets measured and published. (33 h)
```

### What comes after the sprint? (check one or more)

- [x] Apply for a follow-on Instaward (if eligible)
- [x] Apply to SCF Build Award
- [ ] Continue development independently
- [ ] Seek other ecosystem support
- [ ] Other

### What have you contributed to the Ambassador chapter? (optional, max 2,000)

Leave empty unless it is true. If the team presents at a chapter session before submitting, you can write:

```
[FILL IN: date]: presented the Mongli.mou testnet demo (test on-ramp, testnet payments and passkey wallets) at [FILL IN: event or call name] of the Stellar Mexico chapter.
```

---

## Acknowledgments (all 7 are required)

All 7 match this plan:

1. The scope will be completed within 30 days or less. → January 4 to February 2, 2027.
2. Instawards support execution, not open-ended exploration. → Three deliverables with numeric, on-chain-verifiable targets.
3. A project may receive no more than two follow-on Instawards.
4. Each Instaward is capped at $5,000. → We request 5,000 (or 3,600 in the reduced plan).
5. Total Instawards funding may not exceed $15,000.
6. SDF requires KYC before any payment and the team meets the eligibility requirements. → Every person who receives funds passes SDF KYC, is 18+ and is not in a sanctioned jurisdiction.
7. BAF may contact the team by email and Telegram; applying does not guarantee an Instaward.

## Length check (December 6, 2026)

Every block above measured against the form's `maxlength` (characters, as the browser counts them). Re-run after any edit.

| Field | Length / limit |
|---|---|
| Project name | 10 / 80 OK |
| What are you building? | 349 / 400 OK |
| Website, repo or demo | 32 / 300 OK |
| Chapter Lead or ambassador you have worked with | 56 / 120 OK |
| GitHub repository | 26 / 300 OK |
| Team Stellar wallet | 28 / 80 OK |
| Other documents | 81 / 300 OK |
| Problem statement & objective | 1,804 / 2,000 OK |
| Deliverable 1 · What you will deliver | 1,899 / 2,000 OK |
| Deliverable 1 · Evidence | 458 / 600 OK |
| Deliverable 2 · What you will deliver | 1,169 / 2,000 OK |
| Deliverable 2 · Evidence | 373 / 600 OK |
| Deliverable 3 · What you will deliver | 1,049 / 2,000 OK |
| Deliverable 3 · Evidence | 337 / 600 OK |
| Out of scope | 1,135 / 2,000 OK |
| Budget per deliverable | 517 / 2,000 OK |
| Week 1 | 426 / 600 OK |
| Week 2 | 412 / 600 OK |
| Week 3 | 355 / 600 OK |
| Week 4 | 374 / 600 OK |
| What have you contributed to the Ambassador chapter? | 171 / 2,000 OK |

## Final check before pressing "Submit application"

- [ ] No `[FILL IN` left in the form or in SOW.pdf (`grep -c "FILL IN" docs/instawards/SOW.html` → 0).
- [ ] Every answer in English. Browser autofill **off**.
- [ ] Budget lines add up to the requested amount.
- [ ] The GitHub repo opens in a private window without logging in.
- [ ] The wallet is a mainnet G address the team controls and it is activated.
- [ ] SOW.pdf has the same names, dates, amount and wallet as the form.
- [ ] The Chapter Lead is named in the form and in the SOW **only with their permission**.
- [ ] The live site matches the text: https://mongli-mou.vercel.app/en and /evidencia open, and any change described in this application has been deployed.
- [ ] 7/7 acknowledgments checked.
