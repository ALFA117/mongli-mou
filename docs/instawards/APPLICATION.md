# Instawards LATAM (BAF × Stellar) — Application answers for Mongli.mou

> Prepared December 5, 2026 for the BAF form at https://www.thebafnetwork.com/stellar/instawards/baf
> Deadline: **Monday, December 7, 2026, 11:59 p.m. Mexico City time**. Every answer must be in **English**.
> Fields appear **in the same order as the form**. Copy the text inside each block as-is.
> Anything in `[SQUARE BRACKETS]` is a placeholder the team must replace. A line starting with **Fill in:** explains what goes there; do not paste that line.
> A line starting with **Recommendation:** is an internal note for multiple-choice questions; do not paste it.
> Supporting files: [SOW.pdf](SOW.pdf) (upload this one), [SOW.docx](SOW.docx), [SOW.md](SOW.md), [BUDGET.md](BUDGET.md), [EVIDENCE.md](EVIDENCE.md), team checklist in Spanish: [CHECKLIST-ES.md](CHECKLIST-ES.md).

---

## 01 · The project

### Company (the form checked on December 5, 2026 has no such field; skip this unless it appears)

```
Mongli.mou (independent team, not yet incorporated)
```

**Fill in:** if the team operates under an existing legal entity, write its legal name instead. Do not claim a company that does not exist.

### Project name

```
Mongli.mou
```

### Country / chapter (these 6 countries only)

Select: `Mexico`

### What are you building? (1–2 sentences)

```
Mongli.mou is an open-source, Stripe-style API that lets Mexican apps add peso on-ramps (SPEI to Stellar assets via Etherfuse), passkey smart wallets with no seed phrase, and signed webhooks on Stellar, with every movement recorded in a double-entry ledger. A public testnet beta already serves live quotes, CLABE/RFC/CURP/Stellar address validation and passkey smart accounts at https://mongli-mou.vercel.app.
```

### Website, repo or demo (optional)

```
https://mongli-mou.vercel.app
```

**Fill in (optional):** once the repo is public, you can add it after a comma: `, https://github.com/[GITHUB ORG OR USER]/mongli-mou`.

---

## 02 · The team

The **first member is the main contact**. Add one block per person with "+ Add member".

| Field | Member 1 (main contact) | Member 2 | Member 3 (if any) |
|---|---|---|---|
| Full name | `[MAIN CONTACT FULL NAME]` | `[MEMBER 2 FULL NAME]` | `[MEMBER 3 FULL NAME]` |
| Email | `[MAIN CONTACT EMAIL]` | `[MEMBER 2 EMAIL]` | `[MEMBER 3 EMAIL]` |
| Telegram | `[@MAIN_CONTACT_TELEGRAM]` | `[@MEMBER2_TELEGRAM]` | `[@MEMBER3_TELEGRAM]` |
| Role | `Founder or CEO` | `Engineering / technical` | `[ROLE]` |

**Fill in:** legal names exactly as they will appear on the SDF KYC (the person who passes KYC should be listed). Use an email that someone reads daily: BAF contacts teams by email and Telegram. Telegram must be a public `@username`, not a phone number.

---

## 03 · Is your project a fit?

### How does your team take part in your country's Ambassador chapter?

Options (exact form text): *Actively (meetups, workshops, demos or collaboration)* · *We have attended one or two events* · *We don't take part yet*

**Recommendation:** choose the option that is **true today**. As of December 5, 2026 our docs show the team had not yet joined the Stellar Mexico chapter (ClickUp form, Telegram, Luma events). If you join and attend a session before Monday, choose *We have attended one or two events*. Otherwise choose *We don't take part yet*. Do not choose *Actively* unless the Chapter Lead can confirm it: the official rules say active engagement "goes beyond joining a Discord or attending one event", the Chapter Lead assesses it and SDF reviews it, and it is an eligibility requirement. This is the weakest point of the application (see CHECKLIST-ES.md).

### Chapter Lead or ambassador you have worked with (optional)

```
[NAME OF CHAPTER LEAD OR AMBASSADOR, e.g. the Stellar Mexico Chapter Lead, only if you have actually spoken with them]
```

**Fill in:** the form marks this optional, but the official rules say applicants **must identify the Chapter Lead who assisted with the submission**, and the SOW has a Chapter Lead field. Contact the Stellar Mexico Chapter Lead before Monday (docs/investigacion/04-scf-instawards.md §2.6), share the demo and this SOW, and write their name here only if they actually know the project. Leaving it empty is honest but weakens the application.

### Are you building on Stellar?

Select: `Yes, we already build on Stellar`

**Recommendation:** true. The live beta reads Horizon mainnet and testnet, calls Stellar RPC testnet, validates G/M/C addresses with the Stellar SDK, and creates OpenZeppelin smart accounts with passkeys on testnet (`/wallets`).

### What stage is the project at?

Options: *Idea or prototype* · *MVP with test users* · *Live with users*

**Recommendation:** `Idea or prototype`.
Reason: there is a public, working testnet prototype, but as of December 5, 2026 we have **no documented test users outside the team**. Choose `MVP with test users` **only** if, before submitting, at least a few people outside the team have used the beta and you can show it (names with consent, notes or screenshots). Never choose `Live with users`: nothing runs on mainnet and no real money moves.

### Have you talked to potential users or customers?

Options: *Yes, and we have evidence (interviews, demos, pilots)* · *Some informal conversations* · *Not yet*

**Recommendation:** choose `Some informal conversations` only if that is true (for example, conversations with developers or merchants about peso payments). If not, choose `Not yet`. Choose `Yes, and we have evidence` only with interview notes, demo recordings or pilot agreements you could share. The sprint itself includes 5 documented pilot sessions (Deliverable 3), so this improves during the sprint.

### Have you received an Instaward before?

Select: `No, this would be the first`

### Can your team dedicate itself to this sprint over the next 30 days?

Options: *Yes* · *Partially* · *No*

**Recommendation:** `Yes` if at least one engineer can commit about 125 hours (≈ 30 h/week) between January 4 and February 2, 2027. If the team has other jobs and cannot guarantee that, choose `Partially` and keep the scope; do not overpromise.

---

## 04 · The proposal (SOW)

### GitHub repository

```
https://github.com/[GITHUB ORG OR USER]/mongli-mou
```

**Fill in:** the repo does not exist on GitHub yet (local git only). Push it before submitting and make it public, or give read access to reviewers. Check that no `.env*` file or secret is pushed (see CHECKLIST-ES.md).

### Team (if the SOW section asks for it again)

```
[MAIN CONTACT FULL NAME] (Founder, main contact), [MEMBER 2 FULL NAME] (Engineering), [MEMBER 3 FULL NAME] ([ROLE])
```

### Stellar wallet (starts with G)

```
[TEAM STELLAR MAINNET PUBLIC ADDRESS, starts with G, 56 characters]
```

**Fill in:** a **mainnet** address controlled by the team (Freighter, LOBSTR or similar), activated with a small XLM balance. Never an exchange deposit address that needs a memo. Never paste the secret key (starts with S) or the recovery phrase anywhere. You can check the address with `curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/stellar -H 'content-type: application/json' -d '{"address":"G...","network":"mainnet"}'`.

### Requested amount (USD, up to 5,000)

```
5000
```

### Suggested sprint start date

Date picker: **January 4, 2027** (`2027-01-04`).

**Note:** 30 calendar days: January 4 to February 2, 2027. This avoids the December holidays. If the team can start earlier, December 14, 2026 also works (ends January 12, 2027); then update the SOW dates too.

### SOW file (PDF or Word, up to 10 MB, in English)

Upload **`docs/instawards/SOW.pdf`** (Word version: `SOW.docx`). Replace the placeholders in the SOW first (names, email, wallet, repo URL) and regenerate both files (see CHECKLIST-ES.md, section "Regenerar el SOW").

### Other documents (optional, Google Docs link)

**Fill in (optional):** a public "anyone with the link can view" Google Doc with the contents of `EVIDENCE.md`, or leave empty.

### Problem statement and objective

```
Problem: A Mexican app that wants to take pesos and settle in Stellar assets has to build everything itself: a ramp-provider integration (KYB, CLABE accounts, quotes, HMAC webhooks over canonical JSON, trustlines and claimable balances), wallets that ordinary users can use without a seed phrase or XLM for fees, and reconciliation between bank, provider and chain so money never gets lost or charged twice. Each team rebuilds this, so most stop at a demo.

Where we are today (public testnet beta, https://mongli-mou.vercel.app): live MXN/USDC quotes from the Horizon mainnet DEX plus an FX source with a fallback; validation of CLABE, RFC, CURP, email and Stellar G/M/C addresses as a public API; passkey smart accounts on Stellar testnet with OpenZeppelin stellar-accounts through smart-account-kit; stateless test API keys and signed sample webhooks (Standard Webhooks); a Postgres schema with a double-entry ledger, idempotency and an order state machine, covered by 40 database tests plus 150+ unit/API tests. A test on-ramp that settles real test USDC/XLM from our own testnet account after a simulated SPEI deposit, with an evidence page (/evidencia), is finished in the repository and not yet deployed (December 5, 2026). What is missing: no real ramp provider (the peso deposit is simulated and the testnet settlement comes from our own test account), nothing is persisted in a database, the ledger is not deployed, and wallet fees are paid by a throwaway browser account.

Objective (30 days): any developer can create an MXN-to-Stellar on-ramp order through the Mongli.mou API against a real provider's sandbox (Etherfuse API v2, simulated SPEI deposit) and see the tokens arrive on Stellar testnet with a hash on stellar.expert; end users can create passkey wallets without holding XLM for fees through an open-source package; and every order is persisted in a double-entry ledger and shown on a public evidence page. Targets: 20+ completed sandbox orders, 30+ sponsored passkey wallets, 2+ external developers, 5 pilot sessions, 0 ledger imbalances.
```

### Deliverable 1

**What you will deliver (concrete and measurable)**

```
End-to-end MXN-to-Stellar on-ramp on testnet through the Mongli.mou API, using the Etherfuse API v2 sandbox. The existing test endpoints POST /api/v1/ramp/orders and GET /api/v1/ramp/orders/{id} move from our own test settlement to the Etherfuse sandbox, with persisted orders and a mandatory Idempotency-Key: customer organization with the sandbox KYC test persona, CLABE and wallet payment accounts, 2-minute quote, order, simulated SPEI deposit, delivery to the user's Stellar testnet wallet (USDC where the sandbox offers it for Stellar, otherwise Etherfuse CETES; we will report which), including trustline/claimable-balance handling for new wallets. Inbound Etherfuse webhooks verified (HMAC-SHA256 over canonical JSON, deduplicated, confirmed with a GET before any state change); outbound ramp.order.* events signed with Standard Webhooks for real orders; the /rampas widget switches from "Simulated" to "Etherfuse sandbox · testnet". Targets: at least 20 completed orders (100–500 MXN each, the sandbox cap) with a delivery hash on stellar.expert; at least 2 developers outside the team complete an order by following the quickstart; same Idempotency-Key returns the same order; invalid signatures are rejected with 401.
```

**Evidence (how you will prove it)**

```
Public GitHub repo (PRs, tests in CI); public list of completed orders on https://mongli-mou.vercel.app/evidencia with each delivery transaction linked to stellar.expert/explorer/testnet; quickstart in the repo with a Node webhook-verification example; 2-minute demo video of the full flow; names (with consent) or GitHub handles of the 2 external developers and their order IDs in the closing report.
```

### Deliverable 2 (optional)

**What you will deliver**

```
Passkey smart wallets with sponsored network fees, packaged as an open-source TypeScript SDK (working name @mongli/passkey-wallet, Apache-2.0). It wraps smart-account-kit 0.11 and OpenZeppelin stellar-accounts on testnet: create a wallet with a passkey (no seed phrase), reconnect to it from a second device where the passkey is synced, send a payment. A server-side testnet fee sponsor (our own sponsor account or OpenZeppelin Channels on testnet) replaces today's throwaway in-browser fee account, with a per-wallet rate limit, an allowlist of contract calls and a maximum fee per transaction, so the end user never pays network fees. Includes docs and a runnable example Next.js app. Targets: at least 30 passkey smart wallets created on testnet through the sponsor, at least 5 of them by pilot users outside the team, and at least 30 sponsored transactions; a developer can run the example app from the README in under 15 minutes; package released (npm or a tagged GitHub release).
```

**Evidence**

```
Package source and release tag in the public repo (and npm page if published); example app in the repo; sponsor account public address with its transaction history on stellar.expert/explorer/testnet showing the wallet deployments and sponsored transactions; wallet count on the public evidence page; unit tests for the sponsor policy running in CI.
```

### Deliverable 3 (optional)

**What you will deliver**

```
Production persistence, operations and a small pilot. (a) Deploy the existing Postgres schema (double-entry ledger, idempotency keys, order state machine, append-only audit log) to a hosted Supabase project, accessed through a least-privilege role; every sprint order posts ledger entries that sum to zero per asset. (b) Persistent test API keys stored only as prefix + SHA-256, revocable. (c) A CI job that runs the 40 database tests against a real Postgres service, plus the concurrent-connection race test the in-memory database cannot run. (d) Extend the evidence page (/evidencia, built before the sprint, which lists our test account's testnet payments read from Horizon) with persisted Etherfuse orders, sponsored wallets and the per-asset ledger balance check. (e) Uptime history on the status page from probes every 5 minutes run by an external scheduler (GitHub Actions). (f) Pilot with at least 5 test users (developers or small businesses), each session documented with consent. Targets: 0 ledger imbalances across all sprint orders; CI green; at least 14 days of uptime history at sprint end; 5 documented pilot sessions.
```

**Evidence**

```
CI runs in the public repo; https://mongli-mou.vercel.app/evidencia showing orders, hashes, wallets and the ledger check; https://mongli-mou.vercel.app/estado with the uptime history; anonymized pilot summary (who, what they tried, what failed, what we changed) committed to the repo; the SQL query used for the ledger check published in the docs so anyone can rerun it.
```

### Out of scope

```
Mainnet and any real money; holding or custodying user funds (Etherfuse is the counterparty; passkey wallets are user-controlled); Mexican regulatory filings or licenses (LFPIORPI notices, SPPLD registration) and legal opinions; production KYC/KYB (the sandbox uses Etherfuse's fixed test persona); off-ramp through Etherfuse (our off-ramp stays simulated and labeled as such); SEP-24/SEP-38 Anchor Platform; our own Soroban contracts and security audits; CoDi collections; native mobile apps; marketing, paid user incentives and bounties. Work already done before the sprint (current site, public API, validators, schema, tests, the test on-ramp with our own testnet settlement, the evidence page, license and CI) is not billed.
```

### Budget per deliverable (must add up to the requested amount)

```
Deliverable 1 (on-ramp through Etherfuse sandbox): USD 2,200 (55 h)
Deliverable 2 (passkey wallet SDK with sponsored fees): USD 1,400 (35 h)
Deliverable 3 (persistence, evidence page, status, pilot): USD 1,400 (35 h)
Total: USD 5,000 (125 engineering hours at a blended USD 40/h estimate). Infrastructure runs on free tiers (Vercel, Supabase, Etherfuse sandbox, Stellar testnet); any overage is paid by the team. Detail by task and week in the SOW.
```

Check: 2,200 + 1,400 + 1,400 = **5,000** = requested amount.

### Week 1

```
Database tests in CI against a real Postgres service. Supabase project with the existing schema and a least-privilege API role; database tests also run against it. Persistent, revocable test API keys (prefix + SHA-256). Etherfuse sandbox business organization and API key; v2 adapter for customer organization, KYC test persona, CLABE and wallet payment accounts, and quotes. Output: green CI, first sandbox quote through our API.
```

### Week 2 (optional)

```
POST/GET /api/v1/ramp/orders rebuilt on Etherfuse orders, persisted, with mandatory Idempotency-Key and state machine; inbound Etherfuse webhook verification (canonical JSON HMAC, dedupe, confirm by GET); outbound signed ramp.order.* events for real orders; ledger postings per order with a zero-sum check; uptime probes every 5 minutes (GitHub Actions schedule). Output: first completed sandbox order with a delivery hash on stellar.expert.
```

### Week 3 (optional)

```
Trustline and claimable-balance handling for brand-new wallets; /rampas widget wired to the sandbox and relabeled; passkey wallet SDK extracted into a standalone package; server-side testnet fee sponsor with rate limit, call allowlist and fee cap; evidence page extended with persisted orders and wallets. Output: first sponsored passkey wallets; /evidencia shows them.
```

### Week 4 (optional)

```
Quickstart and webhook-verification example; sessions with 2+ external developers completing orders; example app and docs for the SDK, package release; sponsored-wallet target (30+); 5 pilot sessions and anonymized summary; 2-minute demo video; closing report with every order ID, transaction hash and metric. Output: all targets measured and published.
```

### What comes after the sprint? (check one or more)

Options: *Apply for a follow-on Instaward (if eligible)* · *Apply to SCF Build Award* · *Continue development independently* · *Seek other ecosystem support* · *Other*. Check:

- [x] Apply for a follow-on Instaward (if eligible)
- [x] Apply to SCF Build Award

Optional text if "Other" is used (leave unchecked otherwise):

```
Follow-on sprint: tiered KYC with the sandbox provider, daily three-way reconciliation (provider, ledger, Horizon), STRIDE threat model and Stellar Wallets Kit support. Then an SCF Build Award (Integration Track) for the SEP-24/38 Anchor Platform facade and a mainnet launch with Etherfuse as the regulated counterparty.
```

### What have you contributed to the Ambassador chapter? (optional)

**Recommendation:** leave empty unless it is true. If the team presents a demo at a chapter session before Monday, you can write:

```
[DATE]: presented the Mongli.mou testnet demo (passkey wallets and peso quotes) at [EVENT OR CALL NAME] of the Stellar Mexico chapter.
```

---

## Acknowledgments (all 7 are required)

Read each one; they all match this plan:

1. The scope will be completed within 30 days or less. → Sprint January 4 – February 2, 2027.
2. Instawards support execution, not open-ended exploration. → Three deliverables with numeric targets.
3. A project may receive no more than two follow-on Instawards.
4. Each Instaward is capped at $5,000. → We request exactly 5,000.
5. Total Instawards funding may not exceed $15,000.
6. SDF requires KYC before any payment, and the team meets the eligibility requirements. → Every person who will receive funds must pass the SDF KYC (https://stellar.org/bd-kyc, link sent by SDF), be 18+ and not be in a sanctioned jurisdiction. Official rules: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules
7. BAF may contact the team by email and Telegram, and applying does not guarantee an Instaward.

## Final check before pressing "Submit application"

- [ ] Every answer above is in English and has no `[PLACEHOLDER]` left.
- [ ] Budget lines add up to exactly the requested amount (5,000).
- [ ] GitHub repo opens for someone who is not logged in (or reviewers have access).
- [ ] Wallet is a mainnet G address controlled by the team and is activated.
- [ ] SOW.pdf has the same names, dates, amounts and wallet as the form.
- [ ] The Chapter Lead is named in the form and in the SOW (official rules), or the team accepts the risk of leaving it empty.
- [ ] https://mongli-mou.vercel.app/evidencia opens (HTTP 200). If it does, delete "and not yet deployed (December 5, 2026)" from the Problem statement; if it does not, leave the sentence as it is.
- [ ] 7/7 acknowledgments checked.
