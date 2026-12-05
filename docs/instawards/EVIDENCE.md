# Evidence — what exists today and what the sprint will produce

> Checked on **December 5, 2026** against the live deployment (https://mongli-mou.vercel.app) and the local repo.
> Everything runs on **Stellar testnet** or **reads** public mainnet data. No real money moves and there are no users yet. Anything simulated is labeled "Simulated" in the product.

## 1. Evidence that exists today (built before the sprint, not billed)

### 1.1 Live pages

| What | Link | Real or simulated |
|---|---|---|
| Landing and product overview | https://mongli-mou.vercel.app | Real site |
| Peso on/off-ramp widget | https://mongli-mou.vercel.app/rampas | **Quote and wallet/CLABE validation are real**; the deposit, conversion, SPEI and tracking steps are **simulated** and labeled |
| Passkey smart wallets on testnet | https://mongli-mou.vercel.app/wallets | **Real on testnet**: OpenZeppelin `stellar-accounts` v0.8 smart account via `smart-account-kit` 0.11 and the deployed WebAuthn verifier. Network fees are paid by a temporary testnet account created in the browser (key only in memory) |
| Developer console: test API keys and signed webhooks | https://mongli-mou.vercel.app/consola | **Real** stateless `sk_test_`/`pk_test_` keys (HMAC-signed, 30-day expiry) and **sample** webhook events signed with Standard Webhooks (events are marked `simulated: true`) |
| API docs and playground | https://mongli-mou.vercel.app/desarrolladores | Real calls to the public API |
| Network status + browser testnet wallet | https://mongli-mou.vercel.app/estado | Real live checks of Horizon mainnet/testnet, Stellar RPC testnet, Friendbot and FX sources; testnet wallet with keys only in the browser |
| Test on-ramp with real testnet settlement + public evidence page | `POST /api/v1/ramp/orders`, `POST /api/v1/ramp/orders/{id}/simulate-deposit` · https://mongli-mou.vercel.app/evidencia | **In progress on Dec 5, 2026: in the local repo, not deployed** (on Dec 5, 2026 at 16:30 UTC production answered 404 for `/evidencia` and `/api/v1/ramp/orders`). Confirm before submitting. SPEI deposit simulated; the server pays real test USDC (or test XLM) on Stellar testnet from its own account with memo `mongli:<order id>`; `/evidencia` lists those payments live from Horizon |
| Security policy | https://mongli-mou.vercel.app/seguridad · https://mongli-mou.vercel.app/.well-known/security.txt | Real |
| Pricing, comparison, roadmap | https://mongli-mou.vercel.app/precios · /comparativa · /hoja-de-ruta | Informational |

### 1.2 Public API (`/api/v1`, all live)

| Endpoint | What it does |
|---|---|
| `GET /api/v1/status` | Health of Horizon mainnet/testnet, RPC testnet, Friendbot and two FX sources, with latency |
| `GET /api/v1/network` | Latest ledgers on mainnet and testnet |
| `GET /api/v1/quote?amount=500&to=USDC` | MXN → USDC/XLM quote (FX + Horizon mainnet `paths/strict-send`), 2-minute expiry |
| `GET /api/v1/quote?amount=50&from=USDC&to=MXN` | Reverse (off-ramp) quote |
| `POST /api/v1/verify/clabe` · `/rfc` · `/curp` · `/email` · `/stellar` | Validators: CLABE check digit and bank catalog; RFC/CURP format, real date and check digit; email syntax, MX record, disposable and role inboxes; Stellar G/M/C StrKey checksum plus existence on Horizon or RPC; detects a pasted secret key and never echoes it |
| `POST /api/v1/keys` · `GET /api/v1/me` | Create and inspect stateless test keys (401 with `{error:{code,message}}` without a key) |
| `GET /api/v1/webhooks/secret` · `POST /api/v1/webhooks/test` | Per-key `whsec_` secret and signed sample deliveries (up to 3 attempts, SSRF protection) |

Reproduce:

```bash
curl -s https://mongli-mou.vercel.app/api/v1/status
curl -s "https://mongli-mou.vercel.app/api/v1/quote?amount=500&to=USDC"
curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/clabe \
  -H 'content-type: application/json' -d '{"clabe":"032180000118359719"}'
curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/stellar \
  -H 'content-type: application/json' \
  -d '{"address":"GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN","network":"mainnet"}'
```

### 1.3 Code and tests (local repo; public once pushed to GitHub)

| What | Where | Result on Dec 5, 2026 |
|---|---|---|
| Unit and API tests (validators, quotes, HTTP layer, keys, webhooks, off-ramp, QA rounds) | `tests/*.test.ts` | `pnpm exec tsx --test tests/*.test.ts` → **174/174 pass** (127 committed + 47 new test-ramp and settlement tests, not yet committed) |
| Database schema: 15 tables incl. double-entry ledger (deferred zero-sum trigger, immutable entries), idempotency keys, `ramp_orders` state machine (17 allowed transitions), hash-chained audit log, RLS, least-privilege `mongli_api` role | `supabase/migrations/0001_mongli_core.sql`, details in `docs/BASE-DE-DATOS.md` | `node scripts/test-db.mjs` → **40/40 pass** (Postgres in memory via PGlite). **Not deployed yet** |
| Passkey wallet code | `src/lib/passkey/*`, `src/components/live/PasskeyWallet.tsx` | Runs on testnet from `/wallets` |
| Architecture and research | `docs/SCF/02-arquitectura-tecnica.md`, `docs/investigacion/05-etherfuse-rampas-mxn.md` | Docs (Spanish) |

### 1.4 What does **not** exist yet (be explicit with reviewers)

- No Etherfuse or other ramp-provider integration: the peso deposit is simulated, and the test on-ramp settles from our own testnet account. That test on-ramp and `/evidencia` are not deployed to production yet.
- No database in production: nothing is persisted; test keys cannot be revoked before they expire.
- No server-side fee sponsor: passkey wallet fees come from a throwaway browser account.
- No public GitHub repo yet. An Apache-2.0 `LICENSE` and a GitHub Actions CI workflow were being added on Dec 5, 2026 (uncommitted at the time of writing).
- No users or pilot sessions yet; no chapter contributions yet.
- No mainnet transactions and no custom Soroban contracts.
- AI assistance: most code and docs were drafted with Claude (Anthropic) via Claude Code and reviewed by the team (`docs/SCF/04-uso-de-ia.md`).

## 2. Evidence the sprint will produce

| Deliverable | Evidence | Where a reviewer checks it | Target |
|---|---|---|---|
| D1 · On-ramp | Completed **Etherfuse sandbox** orders with delivery transaction (distinct from today's self-settled test orders) | `https://mongli-mou.vercel.app/evidencia` → each row links to `https://stellar.expert/explorer/testnet/tx/<hash>` | ≥ 20 orders |
| D1 | External developers completing an order from the quickstart | Closing report: GitHub handle (with consent) + order ID + hash | ≥ 2 developers |
| D1 | Idempotency and signature tests | CI run in the public repo | Pass |
| D1 | Demo video | Link in the repo README | 2 minutes |
| D2 · Passkey SDK | Package source, tagged release, example app | `https://github.com/[GITHUB ORG OR USER]/mongli-mou` (+ npm page if published) | Release tag |
| D2 | Sponsored wallet deployments and transactions | Sponsor account history on `https://stellar.expert/explorer/testnet/account/<SPONSOR G ADDRESS>`; count on `/evidencia` | ≥ 30 wallets (≥ 5 by pilot users outside the team), ≥ 30 sponsored tx |
| D3 · Persistence | Ledger zero-sum check per asset over all sprint orders | `/evidencia` + published SQL query in the repo | 0 imbalances |
| D3 | Uptime history (5-minute probes from a GitHub Actions schedule) | `https://mongli-mou.vercel.app/estado` | ≥ 14 days of data |
| D3 | Database tests on a real Postgres service + race test | Repo Actions tab | Green |
| D3 | Pilot | `docs/pilot/summary.md` (anonymized, with consent) | 5 sessions |

## 3. Closing report template (end of sprint)

1. Dates, team, hours actually spent per deliverable.
2. Table of orders: order ID, MXN amount, asset delivered, delivery hash, time to completion.
3. Sponsor account address, number of wallets and sponsored transactions, total testnet fees sponsored.
4. Ledger check output (per asset: debits − credits = 0).
5. Uptime percentage and incidents.
6. Pilot findings and what changed because of them.
7. What did not get done and why.
