# Approved Instaward scope: Mongli.mou (December 2026 cohort)

> **This is the scope that was submitted and approved.** It was accepted on December 14, 2026 for an Instaward of **USD 5,000 paid in XLM** (BAF × Stellar, Stellar Ambassador program, Mexico chapter).
> `SOW.md`, `SOW.html`, `SOW.pdf`, `SOW.docx`, `SOW-oficial.*`, `BUDGET.md` and `APPLICATION.md` in this folder are **earlier drafts that were not submitted**. Where they differ from this file (order counts, wallet counts, persistence, uptime, pilots, budget split, npm), **this file wins**.
> Team details, the wallet address and KYC data are not in this repo.

## Objective

Connect the test on-ramp to the **Etherfuse API v2 sandbox**, so that an MXN order created through our API completes with a **provider-delivered testnet transaction hash**; extend our SDK with a **browser passkey and fee-sponsor module**; and **reconcile every sprint order** against its on-chain delivery hash.

Today the on-ramp is self-settled: our own testnet account pays out simulated SPEI deposits. The sprint replaces that path with the provider sandbox.

## Deliverables

| # | What | Evidence | USD |
|---|---|---|---|
| **D1** | **Etherfuse API v2 sandbox integration.** An MXN order created via `POST /api/v1/ramp/orders` is processed by the provider sandbox and completes with a provider-delivered testnet transaction hash, replacing our self-settlement path. | Public repo commits and PRs; a screen recording of an order from creation to completion; **at least 10 sandbox orders** listed on https://mongli-mou.vercel.app/evidencia, each with a hash verifiable on stellar.expert. | 2,500 |
| **D2** | **Extend `@mongli/sdk` with a browser passkey module and a fee-sponsor module** (sponsored fees for passkey smart-account wallets), and **publish the SDK on npm** with documented examples. | Published npm package; repo tag; README with working examples; **at least 3 passkey-signed testnet transactions with sponsored fees** visible on the explorer. | 1,500 |
| **D3** | **Reconciliation job** that matches every sprint order against its on-chain delivery hash and flags mismatches, plus a public report of the results. | Reconciliation script and tests in the repo; a report in the repo listing **100 % of sprint orders matched** to on-chain hashes (or the exceptions and why). | 1,000 |
| | | **Total** | **5,000** |

## Out of scope

Mainnet or real-money operations, real SPEI transfers, withdrawals (USDC/XLM to MXN), **a production database and double-entry ledger deployment**, custom Soroban contracts, and our own KYC or licensing. Everything runs on Stellar testnet and the provider sandbox.

## Weekly plan

| Week | Work |
|---|---|
| 1 | Obtain sandbox credentials, study the Etherfuse API v2, and build order creation and status polling against the sandbox. |
| 2 | Complete the on-ramp flow end to end with provider-delivered testnet hashes, and publish them on `/evidencia`. |
| 3 | Build the SDK browser passkey and fee-sponsor module with tests, examples and the npm release. |
| 4 | Build the reconciliation job and public report, run at least 10 sandbox orders through the full flow, and record the demo. |

## Follow-up and payment (as explained by the BAF team on Telegram)

- After the KYC and tax forms are cleared, SDF sends a **test transaction** to the team wallet; the team confirms it, posts a screenshot in the follow-up group, and then the **full award is paid in one transfer**.
- Progress reviews: **a meeting about 15 days into the sprint and another at the end**, with the BAF team and the Mexico chapter.

## After the sprint

Apply to the SCF Build Award and continue development independently.
