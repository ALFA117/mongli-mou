# Architecture

> Last reviewed against the code on 2026-12-24 (request lifecycle, caches, CORS, fee sponsor), on 2026-12-25 (`sponsor` in `/status`, claim button, uptime SQL) and on 2026-12-28 (Etherfuse sandbox, saved orders, webhooks). Every component says whether it **exists** in this repository or is **planned**. Paths are relative to the repository root. A longer Spanish version with the SCF deliverables is in [docs/SCF/02-arquitectura-tecnica.md](SCF/02-arquitectura-tecnica.md).

Mongli.mou is a single Next.js 16.5 application deployed on Vercel. It serves the marketing and product pages, the developer documentation and a public JSON API under `/api/v1`. Postgres stores only the test ramp orders, their status history and their idempotency keys, and there is no custom Soroban contract: the server talks to public Stellar infrastructure and public FX sources, the wallet demos and the claim button of `/reclamar/{id}` talk to Stellar testnet directly from the browser, and the server signs testnet transactions itself from one hot account: the **real testnet payment** that settles a test deposit order in XLM (the SPEI before it is simulated), and the testnet payments and claimable balances of `POST /payments` and `POST /claims`. USDC deposit orders are different: the Etherfuse sandbox processes them and delivers the test USDC from its own account.

## 1. Components

| Component | Status | Where | Notes |
|:--|:--|:--|:--|
| Web app (App Router, Cache Components, Turbopack) | Exists, deployed | `src/app/*`, `src/components/*` | Bilingual pages under one root layout, `src/app/[lang]/layout.tsx` (`<html lang="en">` or `"es-MX"`): English is the default with no prefix (`src/proxy.ts` rewrites `/x` → `/en/x`), Spanish lives under `/es`, and `/en` (internally `src/app/[lang]/en`) is the page for reviewers; unmatched URLs use `src/app/global-not-found.tsx` |
| Public API `/api/v1` | Exists, deployed | `src/app/api/v1/**/route.ts` | Route handlers wrapped by `handle()` |
| HTTP layer | Exists | `src/lib/server/http.ts`, `mensajes-en.ts` | Single error shape `{error:{code,message}}` (message in Spanish, or English with `Accept-Language: en`), rate limits, body limit, `fetch` with timeout, cache headers, default `Retry-After` on every 503, open CORS for `/verify/*`, `/quote` and `/sponsor` |
| Validators | Exists, tested | `src/lib/server/validators/*` | CLABE (weights 3-7-1 and bank catalog), RFC and CURP (format, real date, check digit), email (syntax, MX lookup, disposable and role mailboxes, typo suggestions), Stellar (StrKey checksum for G/M/C, secret-seed detection) |
| FX and quotes | Exists, tested | `src/lib/server/fx.ts`, `quote.ts` | USD/MXN from open.er-api.com with Frankfurter (ECB) as fallback, cached 15 s; if both fail, the last good value (up to 10 min) is served with `stale: true` and `ageSeconds`. Horizon mainnet `paths/strict-send` for XLM ↔ USDC, fetched per 1-2-5 amount tranche and scaled, cached 15 s, with the last price kept up to 10 min (`stale`); a per-instance token bucket caps Horizon mainnet lookups at 30 per minute (10 of them for `/verify/stellar`). `GET /quote` to USDC does not query the DEX. Fees of 50 + 20 bps; 2-minute quote expiry |
| Stellar helpers | Exists | `src/lib/server/stellar.ts` | Horizon mainnet/testnet, RPC testnet (`getHealth`, `getLedgerEntries`), Friendbot probe, account and contract existence (cached 60 s when it exists, 10 s when it does not; `null` when unknown is not cached) |
| Status | Exists | `src/lib/server/status.ts`, `src/components/live/StatusBoard.tsx` | Parallel probes with latency for 6 upstreams, plus two testnet balances read from Horizon: the hot account (`treasury`, not OK below its 300 XLM floor) and the fee sponsor (`sponsor`, not OK below 1,000 XLM). The overall `ok` drops when a core component fails, both FX sources fail, or the sponsor can no longer pay (below 21 XLM, or not configured). One FX source down, a low sponsor balance that still pays or a sponsor balance that could not be read keep `ok: true`, and `/estado` shows them in yellow, in the summary and on the card. The `sponsor` component was added on Dec 25, 2026 |
| Stateless test API keys | Exists, tested | `src/lib/server/apikeys.ts`, `api/v1/{keys,me}` | `sk_test_`/`pk_test_` = base64url payload + truncated HMAC-SHA256; 30-day expiry; no revocation |
| Signed webhooks | Exists, tested | `src/lib/server/webhooks.ts`, `ssrf.ts`, `api/v1/webhooks/{secret,test}` | Standard Webhooks signatures, 3 attempts within ~14 s, SSRF guard. `POST /webhooks/test` sends a sample event (`simulated: true`); payments and claims created with `webhookUrl` send a real `payment.completed` / `claim.created` event |
| Ramp order events with persisted retries | Exists, tested; on Vercel the clock is not set up yet | `src/lib/server/order-events.ts`, `api/v1/webhooks/{deliver,deliveries}` | Orders created with `webhookUrl` send `ramp.order.funded`, `completed`, `failed`, `expired` and `refunded`. Each event is stored in the same transaction as the status change (`webhook_deliveries`), sent after the response and retried on the Standard Webhooks example schedule: 10 attempts over ~3 days, same `webhook-id`, one row per attempt (`webhook_attempts`). `410` stops the retries. `POST /webhooks/deliver` (Bearer `CRON_SECRET`) is the clock: it re-reads open orders nobody is polling and sends what is due; `scripts/db-local.mjs` calls it every 10 s in development, and publishing needs a scheduler, still to be chosen ([PROVEEDORES.md](PROVEEDORES.md)). `GET /webhooks/deliveries` shows an app its events and attempts. `scripts/app-ejemplo.mjs` is a sample receiver |
| In-memory cache | Exists | `src/lib/server/cache.ts` | Per-instance TTL cache (FX, DEX, ledgers) |
| Browser testnet wallet | Exists | `src/components/live/TestnetWallet.tsx` | Keypair in browser memory, Friendbot, client-signed payment |
| Passkey smart-account wallet | Exists, testnet | `src/lib/passkey/*`, `src/components/live/PasskeyWallet.tsx` | `smart-account-kit` 0.11.1 + OpenZeppelin `stellar-accounts` contracts already deployed on testnet. Fees paid by the fee sponsor below; if it is unavailable, by a test G account created in the browser |
| Fee sponsor (testnet) | Exists, tested, deployed | `src/lib/server/sponsor.ts`, `api/v1/sponsor` | `POST { func, auth }` (the OpenZeppelin relayer protocol, so `smart-account-kit` uses it as `relayerUrl`): builds the transaction and pays the fee from a testnet G account derived from `MONGLI_KEY_SECRET`. Only deploying a passkey wallet (accepted account WASM, WebAuthn signers of the accepted verifier, no policies) and `transfer` of testnet XLM/USDC; the simulation may only run the accepted wallet and verifier code, with caps on instructions (25M), bytes written (16 KB) and ledger entries (40). Max fee 1 XLM; 20 per wallet per day, 30 per IP per hour, 1000 per day (in memory per instance). Refilled with Friendbot below 1,000 XLM; if paying the maximum fee would leave it under a 20 XLM floor, it answers `503 sponsor_low`. `GET /sponsor` publishes the policy; without `MONGLI_KEY_SECRET` both answer `503 not_configured` |
| Test on-ramp orders | Exists, tested, deployed | `src/lib/server/orders.ts`, `api/v1/ramp/orders`, `api/v1/ramp/orders/{id}` | Order from a real quote, signed into an `ord_…` token with HMAC and stored in Postgres (`order-store.ts`, `db.ts`); a required `Idempotency-Key` returns the same order when the request is repeated, also after a crash halfway through; 25-minute deposit window; payment CLABE and reference are **simulated**; 20 orders per hour per IP. `provider` picks who delivers: when it is omitted, USDC goes to `etherfuse_sandbox` and XLM to `self_test` (our own account, next row); a server without `ETHERFUSE_API_KEY` answers `503 not_configured` for USDC instead of switching. Etherfuse orders need an `sk_test_` key, except from our own page, and are capped at 3 unpaid orders per app (or per connection on the page) and 20 overall (`429 pending_orders_limit`) |
| Testnet settlement | Exists, tested, deployed | `src/lib/server/settlement.ts`, `api/v1/ramp/orders/{id}/simulate-deposit` | Marks the SPEI as received (simulated) and sends a **real Stellar testnet payment** from the server's hot account: test USDC via `pathPaymentStrictReceive` when the destination has a trustline and the testnet DEX has liquidity, otherwise test XLM; caps of 25 USDC / 50 XLM per order; text memo `mongli:<order id>` plus, in the same transaction, a 1 XLM «marker» account derived (HMAC with the hot account secret) from the order id; idempotent in O(1) by looking up that marker (the network rejects a second payment with `op_already_exists`), with the older memo search over history only for orders issued before the marker (token v1); fails closed when Horizon history is behind. If Friendbot cannot refill the hot account and it would drop below its 300 XLM floor, settlements, payments and claims answer `503 treasury_low` and send nothing |
| Etherfuse API v2 adapter (sandbox) | Exists, tested | `src/lib/server/etherfuse.ts`, `etherfuse-evidence.ts`, `api/v1/ramp/_etherfuse.ts`, `api/v1/ramp/wallets`, `api/v1/ramp/orders/{id}/cancel` | Sandbox only: the host is fixed and only `api_sand:` keys are accepted. Registers test wallets (the owner signs a SEP-53 message; the account must have the USDC trustline and must not exist on mainnet), quotes, creates, cancels and reads MXN → USDC orders of 50 to 500 MXN, and simulates the SPEI with `fiat_received`. An Etherfuse order has the same id as its quote, so creating it can be retried without duplicates. Etherfuse delivers the USDC; the API reads the transaction on Horizon and reports `signedByEtherfuse` when the Etherfuse funding account signed it. Etherfuse errors are mapped to our own codes |
| Inbound Etherfuse webhooks | Exists, tested; not subscribed yet (Etherfuse needs a public URL) | `src/lib/server/etherfuse-webhook.ts`, `order-store.ts`, `api/v1/webhooks/etherfuse` | Verifies `X-Signature` (HMAC-SHA256 over RFC 8785 canonical JSON; `401` when missing or wrong), stores each `eventId` once in `etherfuse_events` and answers `200`; then it reads the order back from Etherfuse and stores that status, not the one in the notice. If the database is down it answers `503` so that Etherfuse retries (3 attempts, 5 s apart). If the read fails, the clock (`POST /webhooks/deliver`) repeats it for 24 h; it also polls every open Etherfuse order in case a notice never arrives. `scripts/avisos-etherfuse.mjs` plays Etherfuse's part on a local server |
| Testnet payments and claimable balances | Exists, tested, deployed | `src/lib/server/payments.ts`, `idempotency.ts`, `movement-route.ts`, `api/v1/payments`, `api/v1/claims`, `src/app/[lang]/reclamar/[id]` | `POST /payments` sends test XLM (creating the account when needed, ≥ 1 XLM) or test USDC (path payment from XLM, destination needs a trustline) from the same hot account; `POST /claims` creates a claimable balance (destination before N days, hot account after). `sk_test` and `Idempotency-Key` required; caps of 10 XLM / 10 USDC per movement and at most 25 XLM spent on the DEX for USDC. No database: the id is the transaction hash (`pay_…`, `clm_…`) and `GET` rebuilds it from Horizon; the idempotency key becomes an HMAC tag in the hash memo plus a 1 XLM marker account (key derived from the server secret) created in the same transaction, so the lookup is a single `GET /accounts/{marker}` (no time window, immune to incoming spam) and the network rejects a second send with the same key. Cheap checks first (replay → limits without spending → attempts per app/IP → 16 in flight), destination validation outside the queue, and only signing/submitting inside the ramp's shared queue. Per-app and per-IP rate limits live in each instance's memory; the overall hourly cap is counted on Horizon (see Abuse below). `C…`/`M…` destinations are rejected |
| Claim button (Freighter, now Varial) | Exists; tested with a simulated extension, not yet with the real one | `src/components/reclamar/*`, `src/lib/reclamar/*` | On `/reclamar/{id}`, testnet only. The page builds the transaction (`claimClaimableBalance`, plus `changeTrust` for test USDC if the person accepts), the extension signs it and the page submits it to Horizon. Network and USDC issuer are fixed in the code; asset, amount and recipient are compared with Horizon before asking for a signature, and the signed hash must match the built one. If the response is lost it looks up the same hash and never asks for a second signature. After a claim the page is **not** read again from the server: the balance card updates from the confirmed result (`SaldoEnVivo.tsx`), so a failed read cannot hide the success and its hash. The code loads on demand. Tested end to end on testnet with a **simulated** extension (`tests/reclamar-freighter.e2e.ts`), not with the real one. Pending: `@stellar/freighter-api` 6.0.2 is deprecated on npm in favor of `@stellar/varial-sdk`; migrate and drop its `semver` override in `pnpm-workspace.yaml` |
| Evidence page and endpoints | Exists, deployed | `src/app/[lang]/evidencia`, `src/lib/server/evidence.ts`, `api/v1/evidence`, `api/v1/ramp/evidence` | Reads the hot account's history live from Horizon testnet and classifies it as ramp settlements (memo `mongli:onr_test_…`), API payments or claimable balances, with counts per type, hash, amount, destination and stellar.expert link. `/api/v1/ramp/evidence` keeps the ramp-only view. Testnet resets wipe this history; a snapshot is kept in `docs/instawards/EVIDENCE.md`. `/evidencia` and `/api/v1/evidence` also list the orders completed by Etherfuse, read from its API and checked one by one on Horizon |
| `stellar.toml` (SEP-1) | Exists, deployed | `src/app/.well-known/stellar.toml/route.ts` | Testnet passphrase, Horizon URL, `ACCOUNTS` = the settlement account, organization details |
| Postgres schema (ledger, orders, keys, webhooks, audit) | Exists, tested, **not applied to a hosted database yet**; the API uses only `ramp_orders`, `ramp_order_events`, `idempotency_keys`, `etherfuse_events`, `webhook_deliveries` and `webhook_attempts` | `supabase/migrations/` (0001 to 0006) | 71 tests on PGlite (`scripts/test-db.mjs`); see [BASE-DE-DATOS.md](BASE-DE-DATOS.md) |
| Persistent API keys and one registered webhook URL per app | Planned | Tables already in the schema | Instawards sprint |
| Anchor Platform (SEP-10/12/24/38; SEP-1 above already exists) | Planned | — | Build Award |

## 2. System overview

Solid lines exist today; dotted lines are planned.

```mermaid
flowchart LR
  subgraph Client
    DEV[Developer app or curl]
    WEB[Browser<br/>mongli-mou.vercel.app]
  end

  subgraph Vercel["Vercel · Next.js 16.5"]
    PAGES[Pages and docs<br/>App Router]
    API["/api/v1<br/>verify · quote · network · status<br/>keys · me · webhooks · ramp"]
    LIB[src/lib/server<br/>validators · fx · quote · stellar<br/>apikeys · webhooks · ssrf<br/>orders · settlement · payments]
  end

  subgraph Public["Public services, no API keys"]
    HZM[Horizon mainnet<br/>read-only]
    HZT[Horizon testnet]
    RPC[Stellar RPC testnet]
    FB[Friendbot]
    FX[open.er-api.com<br/>Frankfurter fallback]
    DNS[DNS MX lookup]
    IDX[Mercury indexer<br/>testnet, read-only]
  end

  RECV[Developer webhook receiver]

  EF[Etherfuse API v2 sandbox<br/>needs a sandbox key]

  DB[(Postgres<br/>test ramp orders · idempotency keys)]

  subgraph Planned
    LEDGER[(Same Postgres<br/>ledger · customers · API keys)]
    AP[Anchor Platform<br/>SEP-10/12/24/38]
  end

  DEV --> API
  WEB --> PAGES
  WEB --> API
  API --> LIB
  LIB --> HZM
  LIB --> HZT
  LIB -- signed test-ramp payments --> HZT
  LIB -- USDC deposit orders --> EF
  EF -- test USDC deliveries --> HZT
  LIB --> RPC
  LIB --> FB
  LIB --> FX
  LIB --> DNS
  LIB -- signed sample events --> RECV
  WEB -- passkey wallet and testnet wallet --> RPC
  WEB --> HZT
  WEB --> FB
  WEB --> IDX

  LIB -- test ramp orders --> DB
  API -.-> LEDGER
  AP -.-> EF
```

## 3. Request lifecycle

Every route handler is wrapped by `handle()` in `src/lib/server/http.ts`:

1. **Optional key.** On `verify/*` and `quote`, a `Bearer sk_test_…` header is verified; a valid secret key raises the limit from 60 per IP to 300 per app per minute. An invalid key fails closed with `401`.
2. **Rate limit.** Fixed one-minute window, in memory per server instance (`ip:` and `app:` buckets never mix). Non-cached responses, errors and 429s carry `X-RateLimit-*` headers; responses the CDN caches (`public`) do not, because the CDN would repeat them to other clients. `429 rate_limited` includes `Retry-After`. Status lookups that reach Horizon (`GET /ramp/orders/{id}`, `/payments/{id}`, `/claims/{id}` and the lookups inside simulate-deposit, `/payments` and `/claims`) have their own cap of 30 per minute per IP (`429 lookups_limited`); cache hits do not count. The Etherfuse notices route allows 600 per minute, because they all come from the same few IPs.
3. **Handler.** Route handlers call `await connection()` before reading request-time data, as Cache Components requires. JSON bodies are capped at 8 KB (64 KB for Etherfuse's notices; `413`), must be JSON (`415`), and unsupported methods answer `405`.
4. **Upstreams.** Outbound calls use `fetchTimed()` with a 6 s timeout. FX, DEX and ledger snapshots are cached in memory for a few seconds; ramp settlements and payments that were found are cached 10 min per instance and a "not there yet" 5 s.
5. **Response.** `ApiError` becomes `{error:{code,message}}` with its HTTP status (the message in English with `Accept-Language: en`); anything else becomes `500 internal_error` without internal details. Every 503 gets a `Retry-After` (its own, or a default per code) except `not_configured` and `mainnet_account_rejected`. Public GETs get `s-maxage` CDN caching; keyed responses are `private, no-store`.
6. **CORS.** `/verify/*`, `/quote` and `/sponsor` send `Access-Control-Allow-Origin: *` without credentials and expose `X-RateLimit-*` and `Retry-After`. Their preflight allows `Content-Type` and `X-Mongli-Client`, plus `Authorization` on `/verify/*` and `/quote` and `X-Client-Name`/`X-Client-Version` on `/sponsor`. Routes that use `sk_test` have no `OPTIONS` and no CORS.

## 4. Ramp flow

**Today (test on-ramp).** `/rampas` and the API run this flow. Only the SPEI is simulated; the delivery on Stellar testnet is real, and every delivery appears on `/evidencia`. There are two providers.

**USDC → Etherfuse sandbox** (`provider: "etherfuse_sandbox"`, the default for USDC; needs an `sk_test_` key, except from `/rampas`):

```mermaid
sequenceDiagram
  autonumber
  participant A as Developer app or /rampas
  participant M as Mongli.mou API
  participant E as Etherfuse v2 sandbox
  participant H as Stellar testnet

  A->>M: POST /api/v1/ramp/wallets {address, signature} (once per wallet)
  M->>H: account exists, USDC trustline, not on mainnet
  M->>E: register the wallet
  M-->>A: registered
  A->>M: POST /api/v1/ramp/orders {amountMxn, asset: USDC, destination}
  M->>E: quote, then order (same id, safe to retry)
  E-->>M: order, deposit reference
  M-->>A: order + signed token (ord_…), awaiting_deposit
  A->>M: POST /api/v1/ramp/orders/{id}/simulate-deposit
  M->>E: fiat_received (simulated SPEI)
  M-->>A: sending
  E->>H: delivers test USDC from its own account
  loop until completed, usually within about 2 minutes
    A->>M: GET /api/v1/ramp/orders/{id}
    M->>E: order status and hash
    M->>H: is the transaction there, signed by the Etherfuse funding account?
  end
  M-->>A: completed + hash + stellar.expert link
```

With `webhookUrl` the app does not have to poll: it receives `ramp.order.funded` and then `ramp.order.completed`.

**XLM → our own testnet account** (`provider: "self_test"`):

```mermaid
sequenceDiagram
  autonumber
  participant A as Developer app or /rampas
  participant M as Mongli.mou API
  participant H as Horizon testnet

  A->>M: POST /api/v1/ramp/orders {amountMxn, asset, destination}
  M->>H: destination account exists?
  M-->>A: order + signed token (ord_…), simulated CLABE and reference
  A->>M: POST /api/v1/ramp/orders/{id}/simulate-deposit {token}
  Note over A,M: The SPEI is simulated: this call marks it as received.
  M->>H: marker account of the order already there? (fail closed if history is behind)
  M->>H: payment or pathPaymentStrictReceive from the hot account + marker account, memo mongli:{id}
  H-->>M: transaction hash
  M-->>A: completed + hash + stellar.expert link
```

**Target (after the sprint).** The same Etherfuse flow with KYC limits, provider webhooks and the ledger. Stored orders, `Idempotency-Key`, the endpoint for Etherfuse's webhooks and the events to the developer already exist; until the Etherfuse subscription and the clock are set up on the published site, the status moves when the order is read.

```mermaid
sequenceDiagram
  autonumber
  participant U as End user
  participant A as Developer app
  participant M as Mongli.mou API
  participant DB as Postgres
  participant E as Etherfuse v2 sandbox
  participant S as Stellar testnet

  A->>M: GET /api/v1/quote?amount=500&to=USDC
  M-->>A: quote (FX source, DEX price, fees, expiresAt +2 min)
  A->>M: POST /api/v1/verify/stellar {address, network: testnet}
  M->>S: Horizon /accounts/{G…}
  M-->>A: valid, exists
  Note over A,M: From here on, the KYC limits and the ledger are planned.
  A->>M: POST /api/v1/ramp/orders + Idempotency-Key
  M->>DB: insert ramp_order (quote_created), enforce KYC limits
  M->>E: create quote and order (idempotent)
  E-->>M: deposit CLABE and reference
  M->>DB: awaiting_deposit
  M-->>A: 201 {id, status: awaiting_deposit, funding}
  U->>E: SPEI transfer (simulated by the sandbox)
  E-->>M: HMAC-signed webhook
  M->>E: GET order (confirm before moving anything)
  M->>DB: deposit_received → converting → sending
  E->>S: deliver USDC to the user's wallet
  M->>S: confirm transaction hash
  M->>DB: completed (hash required) + balanced ledger postings
  M-->>A: Standard Webhooks event ramp.order.completed
```

The order state machine is defined in the SQL schema (`status_transitions` table; tested on PGlite): `quote_created → awaiting_deposit → deposit_received → converting → sending → completed`, with `expired`, `failed` and `refund_pending → refunded` branches. Illegal jumps fail with `illegal_transition`.

The off-ramp (`/rampas#retirar`, USDC/XLM → MXN) mirrors it, but stays fully simulated after the quote: the quote and the payout CLABE validation are real; the crypto receipt, SPEI payout and tracking are simulated.

## 5. Passkey wallet flow (testnet)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant K as smart-account-kit 0.11.1
  participant FP as Fee-payer G account (browser memory)
  participant R as Stellar RPC testnet
  participant F as Friendbot

  B->>F: fund a fresh fee-payer G account
  B->>K: createWallet()
  K->>B: WebAuthn create (secp256r1 passkey)
  K->>R: deploy OpenZeppelin smart account (C…), signer = passkey
  FP->>R: pays the network fee
  FP->>R: sends 100 test XLM to the C account
  B->>K: transfer(XLM SAC, destination, amount)
  K->>B: WebAuthn get (sign the auth entry)
  K->>R: simulate, then submit (fee paid by FP)
  R-->>B: transaction hash (linked to stellar.expert)
```

- Since Dec 24, 2026 the demo and `@mongli-mou/sdk/passkey` send `{ func, auth }` to the fee sponsor (`/api/v1/sponsor`), which pays the deploy and payment fees. The diagram above shows the fallback the demo uses when the sponsor is unavailable: a fee-payer G account in browser memory.
- The passkey private key never leaves the device or its passkey manager; the app stores only public data in `localStorage`.
- The fee-payer secret lives only in memory and disappears on reload. It cannot move wallet funds: only the passkey signs for the smart account.
- Reconnecting from another browser uses the public Mercury indexer on testnet; if the indexer cannot confirm how the wallet was created, the kit refuses to connect it.
- `smart-account-kit` has no independent audit yet, which is one more reason this stays on testnet.

## 6. Security

| Topic | What the code does |
|:--|:--|
| Secrets | One server secret, `MONGLI_KEY_SECRET`, with purpose-specific subkeys derived by HMAC (`apikey:v1`, `whsec:v1`). In production a missing, short (< 32 chars), low-entropy or development value is refused and the routes answer `503 not_configured`. A public development secret is used only outside production. Order tokens use their own subkey (`ramp-order:v1`), and so do the payment idempotency tags (`payment-idem:v1`). `ETHERFUSE_API_KEY` only travels in the `Authorization` header to the fixed sandbox host, redirects are not followed, and a key that is not from the sandbox is refused. The test-ramp hot account uses `MONGLI_TESTNET_SECRET`: only the testnet passphrase and Horizon are accepted, and a key whose account exists on mainnet is refused. In development a missing key is generated, funded with Friendbot and saved to `.env.local`; in production the ramp routes answer `503 not_configured`. |
| API keys | Stateless, HMAC-SHA256 signature truncated to 128 bits, constant-time comparison, 30-day expiry, small clock-skew tolerance. Key creation: 5 per hour per IP and blocked for cross-site browser requests (`Sec-Fetch-Site: cross-site`). |
| Webhooks | Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature: v1,…`), per-app `whsec_` derived from the server secret, 10 test sends per minute per key, responses truncated to 300 bytes. Test, payment and claim events get 3 attempts inside a 14 s budget; stored `ramp.order.*` events get 10 over about 3 days, and the URL is checked again on every attempt. The route that sends the retries needs `Authorization: Bearer CRON_SECRET`. |
| SSRF | Webhook URLs must be `https` on port 443, with no credentials, no IP literals or encoded hosts, no internal suffixes (`.local`, `.internal`, …). DNS answers are checked against blocked IPv4/IPv6 ranges, and the socket connects only to the vetted address (no DNS rebinding). |
| Input | 8 KB JSON body limit, strict content type, length-checked fields. The Stellar verifier detects pasted `S…` secret seeds and never echoes them back. |
| Abuse | Per-IP and per-app rate limits (in memory per instance today; a shared store is planned with the database). The overall hourly caps are counted on Horizon from the hot account’s transactions of the last hour, so they hold across instances; if Horizon cannot be read, nothing is sent (`503 global_limit_unavailable`). The count reads at most 10 pages of 200 transactions and is reused for 15 s per instance (sends made since then by that instance are added from memory). Horizon also lists third-party transactions sent TO the hot account, so if incoming spam fills that window the service keeps working: it counts our own sends it did see plus the instance's own, and the cap may then fall short across instances (as before it was counted on Horizon). A `503`/`429` from the overall cap on the ramp gives back the per-IP attempt, as payments already did. Test ramp: 20 orders per hour per IP, 6 settlements per hour per IP in production (30 in development) and 80 per hour overall, and caps of 25 USDC / 50 XLM of test assets per order. Etherfuse orders do not use the settlement limits, because our account sends nothing: 20 simulated deposits and 12 wallet registrations per hour per IP, and at most 300 registered wallets. Test payments and claimable balances: 20 per hour per app, 40 per IP and 150 overall (×5 per app and IP in development), 10 XLM / 10 USDC per movement; idempotent retries do not spend the limit. Treasury floor: nothing is sent if the hot account would drop below 300 test XLM and Friendbot cannot refill it (`503 treasury_low`). |
| Client keys | Testnet keypairs and the fee-payer account exist only in the browser; they are never sent to the server. |
| Database (today only test ramp orders and their idempotency keys use it) | TLS with a verified certificate outside localhost. Defensive schema: balanced double-entry enforced at commit, immutable postings, legal state transitions only, idempotency keys, KYC limits, hash-chained append-only `audit_log`, RLS per app and a least-privilege `mongli_api` role. |
| Disclosure | Reports go through GitHub private vulnerability reporting (https://github.com/ALFA117/mongli-mou/security/advisories/new), listed in [SECURITY.md](../SECURITY.md), `/.well-known/security.txt` (RFC 9116) and `/seguridad#divulgacion`. |

Known limitations: in-memory rate limits and caches are per serverless instance (client IPs are read from proxy headers only on Vercel or with `TRUST_PROXY=1`); test keys cannot be revoked early. `next.config.ts` sets `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, a `Permissions-Policy` that leaves WebAuthn (passkeys) allowed and a minimal Content-Security-Policy (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`); there is no `script-src` policy yet, because the 3D scenes and passkeys load resources a strict policy would break.

## 7. Testing

- `pnpm exec tsx --test tests/*.test.ts`: 910+ tests (Node test runner) for validators, quotes and off-ramp, the HTTP wrapper, keys, webhook signing (including the Standard Webhooks test vector), SSRF, the test on-ramp (order tokens, settlement caps, memo idempotency, double-pay attacks against a mocked Horizon), testnet payments and claimable balances (`tests/payments.test.ts`: validation, caps, Idempotency-Key replay and 422, fail-closed lookup window, ambiguous submissions, `tx_bad_seq` from another instance, mainnet rejection, missing destination and trustline, caps and the `treasury_low` floor), the Etherfuse sandbox path (`tests/etherfuse.test.ts`, `ramp-routes.test.ts`, `ramp-wallets.test.ts`, against a simulated Etherfuse API), the events to the developer's app (`tests/order-events.test.ts`, against a real local HTTP receiver), the evidence classifier (`evidence.ts`) against a mocked Horizon, the TypeScript SDK (`tests/sdk.test.ts`) and QA regressions. External calls are injected or stubbed.
- `tests/reclamar-freighter.e2e.ts` (by hand, not in CI): real testnet claims from a local server and a real browser, with a simulated extension. It also cuts the server off after a claim and checks that the result, its hash and the focus stay.
- `node scripts/test-db.mjs`: 71 tests that apply the migrations to PGlite (Postgres in WebAssembly, in memory) and attack their invariants, including the uptime probes with simulated `pg_cron` and `pg_net` (with the grants pg_net really gives).
- CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) runs type-checking, lint, both suites and a production build on every pull request and every push to `main`, with read-only permissions and no secrets.

## 8. Stellar pieces used

| Piece | Use | File |
|:--|:--|:--|
| `@stellar/stellar-sdk` 17 (`StrKey`, `MuxedAccount`, `Address`, `xdr`) | Address validation, contract existence via `getLedgerEntries` | `src/lib/server/validators/stellar.ts`, `src/lib/server/stellar.ts` |
| Horizon mainnet (read-only) | Ledger snapshot, `paths/strict-send` DEX prices for XLM ↔ USDC (Circle USDC issuer) | `src/lib/server/stellar.ts`, `quote.ts` |
| Horizon testnet, RPC testnet, Friendbot | Account existence, health, funding test accounts | `src/lib/server/stellar.ts`, `src/components/live/*` |
| `smart-account-kit` + OpenZeppelin `stellar-accounts` | Passkey smart accounts on Soroban testnet | `src/lib/passkey/*` |
| Stellar Asset Contract for native XLM | Passkey-signed payments | `src/lib/passkey/config.ts` |
| Horizon testnet transaction submission (`payment`, `pathPaymentStrictReceive`, text memo; Circle test USDC issuer) | Real settlement of `self_test` deposit orders from the server's hot account, refilled with Friendbot | `src/lib/server/settlement.ts` |
| `createAccount`, `createClaimableBalance` (`Claimant.predicateBeforeRelativeTime` / `predicateNot`), `changeTrust`, hash memo | Test payments (`pay_…`) and claimable balances (`clm_…`) from the hot account; status read from `/claimable_balances/{id}` and its operations | `src/lib/server/payments.ts` |
| `claimClaimableBalance`, `changeTrust`, `@stellar/freighter-api` 6 | Claiming a test balance from the browser with the recipient's own wallet | `src/lib/reclamar/flujo.ts` |

No custom Soroban contracts are deployed and no mainnet transactions are sent.
