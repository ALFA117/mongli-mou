# Approved Instaward scope: Mongli.mou (December 2026 cohort)

> **This is the scope that was submitted and approved.** It was accepted on December 14, 2026 for an Instaward of **USD 5,000 paid in XLM** (BAF × Stellar, Stellar Ambassador program, Mexico chapter).
> On December 24, 2026 the BAF team shared the approved SOW in the follow-up group. It matches [`SOW-oficial.docx`](SOW-oficial.docx) / [`SOW-oficial.pdf`](SOW-oficial.pdf) in this folder, word for word, except for the team's names and contact details, which are not in this repo.
> `SOW.md`, `SOW.html`, `SOW.pdf`, `SOW.docx`, `BUDGET.md` and `APPLICATION.md` are **earlier drafts that were not submitted**. Where they differ from `SOW-oficial` (order counts, wallet counts, persistence, uptime, pilots, budget split), **`SOW-oficial` and this file win**.
> (Until December 24 this file described a smaller 10-order version written without the source document. That version is replaced.)
> **Package name (decided December 25, 2026):** the SOW calls the SDK `@mongli/sdk`. That npm scope belongs to someone else, so the same package is named **`@mongli-mou/sdk`** in the repo and will be published under that name. The scope of work does not change.
> Team details, the wallet address and KYC data are not in this repo.

## Sprint dates

**January 4 to February 2, 2027** (30 calendar days), as suggested in the SOW. The BAF team said on December 24 that the payment is scheduled for January and that the team should keep making progress and collecting evidence in the meantime.

## Objective

At the end of 30 days, a developer can create an MXN → Stellar on-ramp order through the Mongli.mou API against the **Etherfuse API v2 sandbox** and see the delivery on stellar.expert; end users can create **passkey wallets without holding XLM for fees**; and **every sprint order is persisted in a double-entry ledger and reconciled against Horizon** on a public page.

## Deliverables

| # | What | Targets | USD |
|---|---|---|---|
| **D1** | **Etherfuse v2 sandbox on-ramp through the Mongli.mou API.** Replace the simulated deposit in `POST /api/v1/ramp/orders` with real Etherfuse v2 sandbox orders: (1) Etherfuse v2 client (organization, sandbox KYC test persona, CLABE and wallet payment accounts, quotes); (2) orders persisted with a mandatory `Idempotency-Key` and a state machine; (3) inbound Etherfuse webhooks verified (HMAC-SHA256), deduplicated and confirmed; (4) outbound `ramp.order.*` events with persisted retries; (5) claimable-balance deliveries shown on `/reclamar`; (6) widget relabeled “Etherfuse sandbox · testnet”; quickstart and demo video. | **≥ 20 completed sandbox orders** (100–500 MXN) with a delivery hash on stellar.expert; **≥ 2 external developers** complete an order from the quickstart; a repeated `Idempotency-Key` returns the same order; an invalid signature returns 401. | 2,200 |
| **D2** | **Passkey + fee-sponsor module for `@mongli/sdk`.** (1) Reusable browser passkey module (smart-account-kit + OpenZeppelin stellar-accounts) with reconnecting from a second synced device; (2) server-side testnet fee sponsor with per-wallet rate limit, allowlisted contract calls and a maximum fee per transaction; (3) example Next.js app, docs, sponsor-policy tests in CI and a tagged release. | **≥ 30 passkey wallets** created through the sponsor (**≥ 5 by pilot users outside the team**, reported separately); **≥ 30 sponsored transactions**; example app runs from the README in **under 15 minutes**. | 1,400 |
| **D3** | **Persistence, reconciliation, uptime and pilot.** (1) Existing Postgres schema on Supabase with a least-privilege role; (2) database tests in CI against real Postgres plus a race test; (3) ledger postings per order with a per-asset zero-sum check; (4) reconciliation job matching every sprint order to its on-chain delivery in Horizon, with the SQL published; (5) persistent, revocable test API keys; (6) 5-minute uptime probes with history on `/estado`; (7) 5 documented pilot sessions with developers or small businesses. | **100 % of sprint orders matched** to an on-chain hash; 0 unmatched records; CI green; **≥ 14 days of uptime history**; **5 pilot sessions**. | 1,400 |
| | | **Total** | **5,000** |

Budget: 125 engineering hours at USD 40/h (D1 55 h, D2 35 h, D3 35 h). Infrastructure runs on free tiers.

## Evidence promised

| # | Evidence |
|---|---|
| D1 | Public repo with the ramp code and CI; ≥ 20 Etherfuse sandbox orders listed on https://mongli-mou.vercel.app/evidencia (order ID, amount, asset), each linked to its testnet transaction on stellar.expert; quickstart; 2-minute demo video; external developers’ order IDs (with consent) in the closing report. |
| D2 | Module source and tagged release; example app; sponsor account address with its history on stellar.expert showing ≥ 30 wallet deployments and sponsored transactions; wallet count on `/evidencia` (team and pilot users counted separately). |
| D3 | CI runs in the repo; `/evidencia` with the reconciliation result (matched / unmatched) and the published SQL; `/estado` with ≥ 14 days of uptime history; anonymized pilot summary in the repo. |

## Out of scope

Mainnet and any real money; custody of user funds; Mexican licenses, regulatory filings or legal opinions; production KYC/KYB (the sandbox uses Etherfuse’s test persona); off-ramp through Etherfuse (our withdrawal flow stays simulated and labeled); SEP-24 / SEP-38 Anchor Platform, custom Soroban contracts and security audits, CoDi, native mobile apps, marketing and paid incentives. Work completed before the sprint is not billed.

## Weekly plan

| Week | Work | Expected output |
|---|---|---|
| 1 · Jan 4–10 | Etherfuse sandbox organization and API key; v2 client; Supabase with the existing schema and least-privilege role; database tests in CI on real Postgres; persistent test API keys; uptime probes. | First Etherfuse sandbox quote through the Mongli.mou API; CI green against real Postgres. |
| 2 · Jan 11–17 | Order endpoints on Etherfuse (persisted, mandatory `Idempotency-Key`, state machine); inbound webhook verification; ledger postings with zero-sum check; reconciliation job ledger ↔ Horizon. | First completed sandbox order with a delivery hash on stellar.expert, matched by the reconciliation job. |
| 3 · Jan 18–24 | Outbound `ramp.order.*` events with persisted retries; claimable-balance deliveries on `/reclamar`; widget relabeled; passkey module in `@mongli/sdk`; testnet fee sponsor with limits. | First sponsored passkey wallets on testnet. |
| 4 · Jan 25 – Feb 2 | Quickstart and webhook example; sessions with ≥ 2 external developers; SDK example app, docs, tests and release; evidence page extended; 5 pilot sessions; demo video; closing report. | All targets measured and published; closing report with every order ID, hash and metric. |

Etherfuse retires its v1 ramp API on **January 17, 2027**: everything is built on v2.

## Progress before the sprint (not billed)

- **D2 sponsor and passkey module** were built and deployed on December 24, 2026 ([PR #10](https://github.com/ALFA117/mongli-mou/pull/10), evidence in [`docs/sprint/D2-evidencia.md`](../sprint/D2-evidencia.md)). The D2 wallet and transaction targets are counted from the sprint start; the pre-sprint transactions are listed separately.

## Follow-up and payment (as explained by the BAF team on Telegram)

- After the KYC and tax forms are cleared, SDF sends a **test transaction** to the team wallet; the team confirms it, posts a screenshot in the follow-up group, and then the **full award is paid in one transfer**. On December 24 the BAF team said the payment is scheduled for **January**.
- Two follow-up checkpoints with BAF (Fernanda Tello and Gerardo Vela), which also record the work for Stellar: **checkpoint 1 two weeks** and **checkpoint 2 four weeks** after the funds are received.
- **After the four weeks, a closing form** collects the evidence of the work. Stellar does the final review with that evidence and the checkpoint records.
- **BAF and Stellar are on holiday from December 23, 2026 to January 4, 2027.**
- Every team member should be in the Telegram group.

(Updated December 24, 2026.)

## After the sprint

Apply to the SCF Build Award (Integration Track: Etherfuse, Stellar Wallets Kit) and, if eligible, a follow-on Instaward (tiered KYC with the provider, three-way reconciliation provider ↔ ledger ↔ Horizon, threat model).
