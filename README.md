# Mongli.mou

[![CI](https://github.com/ALFA117/mongli-mou/actions/workflows/ci.yml/badge.svg)](https://github.com/ALFA117/mongli-mou/actions/workflows/ci.yml)

**Peso (MXN) infrastructure for apps, built on Stellar.** One API to verify users (CLABE, RFC, CURP, email and Stellar addresses), move between Mexican pesos and USDC or XLM over SPEI (simulated in this testnet beta; settlement on Stellar testnet is real) and send testnet payments and claimable balances, with public prices in pesos. Passkey wallets run today as a browser demo on testnet; the wallet API (`POST /wallets`) is planned. The name comes from *mono* (monkey): the brand is a monkey with a banana.

> [!IMPORTANT]
> **Testnet beta. No real money moves.** The API reads Stellar mainnet only for prices; every transaction happens on testnet. The peso side (SPEI) is simulated; the Stellar payment that settles a test deposit is real, on testnet, with test assets that have no value. Anything simulated is labelled on screen and listed below.

- **Live site:** https://mongli-mou.vercel.app (English by default; Spanish at [/es](https://mongli-mou.vercel.app/es))
- **For reviewers (English):** https://mongli-mou.vercel.app/en
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **API reference:** [/desarrolladores](https://mongli-mou.vercel.app/desarrolladores) and [/openapi.json](https://mongli-mou.vercel.app/openapi.json) (OpenAPI 3.1)
- **License:** [Apache-2.0](LICENSE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

## Instawards reviewers: start here

1. **[/en](https://mongli-mou.vercel.app/en)**: the English entry point, with what exists vs. what is simulated.
2. **[/en#quickstart](https://mongli-mou.vercel.app/en#quickstart)**: six copy-and-paste curl steps (test keys → funded testnet account → quote → ramp order settled on testnet with a simulated SPEI → payment and claimable balance). About 10 minutes, testnet only. Tried it? Leave [quickstart feedback](https://github.com/ALFA117/mongli-mou/issues/new?template=quickstart_feedback.yml) (no secrets).
3. **[/evidencia](https://mongli-mou.vercel.app/evidencia)**: every ramp settlement, payment and claimable balance sent by our testnet account, read live from Horizon, each linked to stellar.expert. JSON: [`/api/v1/ramp/evidence`](https://mongli-mou.vercel.app/api/v1/ramp/evidence).
4. **[/estado](https://mongli-mou.vercel.app/estado)**: live status of Horizon, Stellar RPC, Friendbot, the FX sources and the two testnet accounts that pay (settlement and fee sponsor).
5. **[/desarrolladores/sdk](https://mongli-mou.vercel.app/desarrolladores/sdk)** and **[/openapi.json](https://mongli-mou.vercel.app/openapi.json)**: the TypeScript SDK (`@mongli-mou/sdk` 0.2.0, not on npm yet) and the OpenAPI 3.1 file.

## Languages

The site is bilingual and both versions show the same sections, cards and buttons.

- **English is the default** and has no prefix: `https://mongli-mou.vercel.app/rampas`.
- **Spanish** lives under `/es`: `https://mongli-mou.vercel.app/es/rampas`.
- **For reviewers:** [/en](https://mongli-mou.vercel.app/en) is the English page written for Instawards reviewers (its Spanish counterpart is the Spanish home, `/es`).
- Page paths keep their Spanish slugs in both languages (`/rampas`, `/evidencia`, `/estado`…). API routes (`/api/v1/...`), `/openapi.json` and `/.well-known/*` are the same in both languages.
- In the code, every page lives in `src/app/[lang]/` and `src/proxy.ts` rewrites `/x` to `/en/x`. Helpers: `src/lib/i18n.ts` (`ruta()`, `alternos()`), `src/lib/idioma-servidor.ts` (server components) and `useLang()` (client components). Details in [docs/GUIA-UI.md](docs/GUIA-UI.md).

## What works today vs. what is simulated

Checked against `https://mongli-mou.vercel.app` on 2026-12-17: `bash docs/instawards/build/verify_live.sh` (28/28, read-only GETs) and the script that runs the 20 use cases in [docs/CASOS-DE-USO.md](docs/CASOS-DE-USO.md) (20/20). That script and the other smoke scripts that send POSTs (and move test funds) now default to a local server (`http://localhost:3017`); to run them against production you have to ask for it explicitly: `MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/casos-de-uso.mjs`. The Etherfuse sandbox path was added later and checked on 2026-12-22 from a local server, with real sandbox orders delivered on testnet.

| Area | Status | Try it | What is real |
|:--|:--|:--|:--|
| Verification API | **Live** | [/desarrolladores](https://mongli-mou.vercel.app/desarrolladores) | `POST /api/v1/verify/{clabe,rfc,curp,email,stellar}`: CLABE check digit and bank catalog; RFC and CURP format, real dates and check digit; email syntax, MX records, disposable and role mailboxes, typo suggestions; Stellar StrKey checksum (G/M/C), secret-key detection and account or contract existence on Horizon / RPC |
| On-ramp quote MXN → USDC/XLM | **Live, read-only** | [/rampas](https://mongli-mou.vercel.app/rampas) | `GET /api/v1/quote?amount=500&to=USDC` with a public USD/MXN rate (open.er-api.com, Frankfurter as fallback), Stellar mainnet DEX price via Horizon `paths/strict-send`, fees and a 2-minute expiry. `&provider=etherfuse_sandbox` (USDC deposits only, 50 to 500 MXN) returns the Etherfuse sandbox's own price and fee |
| Off-ramp quote USDC/XLM → MXN | **Live, read-only** | [/rampas#retirar](https://mongli-mou.vercel.app/rampas#retirar) | `GET /api/v1/quote?from=USDC&amount=25&to=MXN`, with the payout CLABE validated by the API |
| Network and status | **Live** | [/estado](https://mongli-mou.vercel.app/estado) | `GET /api/v1/network` and `GET /api/v1/status`: real latency of Horizon mainnet/testnet, Stellar RPC testnet, Friendbot and both FX sources, plus the test XLM balance of the settlement account (`treasury`) and the fee sponsor (`sponsor`). A failure that does not stop the service (one FX source, or a sponsor below 1,000 test XLM that can still pay) shows as a yellow warning and keeps the overall `ok: true` |
| Browser testnet wallet | **Testnet** | [/estado#testnet](https://mongli-mou.vercel.app/estado#testnet) | Keypair generated in the browser, funded with Friendbot, payment signed client-side. Keys never reach our server |
| Passkey wallets | **Testnet** | [/wallets](https://mongli-mou.vercel.app/wallets) | WebAuthn passkey → OpenZeppelin smart account on Soroban via `smart-account-kit` 0.11.1, funded with test XLM, payments signed with the passkey. Fees are paid by the Mongli.mou testnet fee sponsor (`/api/v1/sponsor`); if it is unavailable, by a test G account created in the browser |
| Test API keys and signed webhooks | **Testnet** | [/consola](https://mongli-mou.vercel.app/consola) | `POST /api/v1/keys` issues stateless `sk_test_`/`pk_test_` keys (HMAC-signed, 30-day expiry); `GET /api/v1/me`; `GET /api/v1/webhooks/secret`; `POST /api/v1/webhooks/test` delivers a **sample** event with [Standard Webhooks](https://www.standardwebhooks.com/) signatures, up to 3 attempts and SSRF protection |
| Test on-ramp with real testnet delivery | **Testnet** | [/rampas](https://mongli-mou.vercel.app/rampas) · [/evidencia](https://mongli-mou.vercel.app/evidencia) | `POST /api/v1/ramp/orders` creates a deposit order: it requires an `Idempotency-Key`, stores the order in Postgres and returns a signed token (repeating the key returns the same order). The SPEI is simulated with `POST /api/v1/ramp/orders/{id}/simulate-deposit`; the delivery on Stellar testnet is real. **USDC orders** go to the **Etherfuse API v2 sandbox**, which quotes, processes and delivers them from its own account (50 to 500 MXN, usually within about 2 minutes); they need an `sk_test` key, except from `/rampas`, with up to 3 unpaid orders per app and 20 overall; the wallet is registered once with `POST /api/v1/ramp/wallets`, and an unpaid order can be canceled with `POST /api/v1/ramp/orders/{id}/cancel`. **XLM orders** are paid by our own testnet account (capped at 25 USDC or 50 XLM per order) with memo `mongli:<order id>`, idempotent by memo. Orders created with a `webhookUrl` send signed `ramp.order.*` events (funded, completed, failed, expired, refunded), stored and retried for about 3 days; `GET /api/v1/webhooks/deliveries` lists every attempt. `/evidencia` and `GET /api/v1/evidence` list both kinds: Etherfuse deliveries come from its API, each hash is checked on Horizon, and only the sprint's orders count (January 4 to February 2, 2027, 100 to 500 MXN); our payments are read live from Horizon. `GET /api/v1/ramp/evidence` keeps only the ramp payments from our account |
| Testnet payments and claimable balances | **Testnet** | [/desarrolladores#pagos-testnet-guia](https://mongli-mou.vercel.app/desarrolladores#pagos-testnet-guia) | `POST /api/v1/payments` sends **real test XLM or USDC on Stellar testnet** from the same account to a `G…` address (creating it with ≥ 1 XLM); `POST /api/v1/claims` creates a claimable balance the recipient can claim within N days (public page at `/reclamar/{id}`, where the recipient can claim it with the Freighter extension, now called Varial: the page builds the testnet transaction, the extension signs it and we never see the secret key). Both require `sk_test` and `Idempotency-Key`, are capped at 10 XLM / 10 USDC per movement and need no database: the id is the transaction hash and the idempotency key travels as an HMAC tag in the hash memo plus a 1 XLM marker account created in the same transaction (one `GET` to look it up, no time window, and the network rejects a second send with the same key). Optional `webhookUrl` gets a signed `payment.completed` / `claim.created` event. Mainnet, `C…` and `M…` destinations are rejected |
| stellar.toml (SEP-1) | **Testnet** | [/.well-known/stellar.toml](https://mongli-mou.vercel.app/.well-known/stellar.toml) | Testnet passphrase, Horizon URL, the public account that settles the test ramp and the organization details |
| Guided tour | **Live** | [/recorrido](https://mongli-mou.vercel.app/recorrido) | Scroll-driven walkthrough of the product |

If the testnet account that pays drops below its floor of 300 test XLM and Friendbot cannot refill it, ramp settlements, payments and claims answer `503 treasury_low` and send nothing.

Browser access: `/verify/*`, `/quote` and `/sponsor` have open CORS without credentials, so any site can call them (with no key or with a `pk_test`); routes that need `sk_test` have no CORS and are meant to be called from your server. Error messages come in Spanish by default and in English with `Accept-Language: en`; the `code` never changes.

**Simulated (and labelled “Simulado” in the UI):**

- The peso side of the deposit: the CLABE, the payment reference and the SPEI transfer. No pesos move; a button marks the SPEI as received. Only the testnet payment that follows is real.
- Withdrawals (USDC/XLM → MXN), end to end: the deposit address, the crypto receipt, the SPEI payout, the tracking key and the order timeline.
- Production with Etherfuse: only its sandbox is connected, for USDC deposits. There is no production agreement yet. Without `ETHERFUSE_API_KEY`, USDC orders answer `503 not_configured`; `/rampas` then says it is a simulation and asks for `provider: "self_test"`, which our own testnet account pays and which does not count as Etherfuse evidence.
- The console's test webhook (`POST /api/v1/webhooks/test`): signature and delivery are real; the event is a sample marked `simulated: true`. (Payments, claims and test ramp orders created with `webhookUrl` send real `payment.completed`, `claim.created` and `ramp.order.*` events, shaped like the samples, with `simulated: false` and the real hash.)
- The API stores only test ramp orders, their status history, their `Idempotency-Key`s and their webhook deliveries in Postgres (`DATABASE_URL`). The double-entry ledger, customers, KYC limits and persistent API keys exist **only as a SQL schema** ([supabase/migrations](supabase/migrations)), tested in an in-memory Postgres.
- Rate limits are in memory per server instance; test keys cannot be revoked before they expire.
- The waitlist form on the home page does not store or send anything (the page says so).

## Stack

Next.js 16.5 (App Router, Turbopack, Cache Components) · React 19.3 · TypeScript 5 · Tailwind CSS 4.3 · Motion 15 · Three.js 0.187 · `@stellar/stellar-sdk` 17 · `smart-account-kit` 0.11.1 · PGlite (SQL tests) · Vercel.

## Run it locally

Requirements: Node.js 22 or newer and pnpm 12. On Node 22 and 24, `corepack enable` picks the exact pnpm version from `package.json`; Node 25 and newer no longer bundle Corepack, so install pnpm with `npm install -g pnpm@12` instead.

```bash
pnpm install
cp .env.example .env.local   # optional: everything works locally without variables
pnpm dev                     # http://localhost:3000, without a database
pnpm dev:db                  # the same, with a local Postgres (PGlite, no Docker) in .data/pg
```

With `pnpm dev` test ramp orders are not stored, so repeating an `Idempotency-Key` creates another order; `pnpm dev:db` stores them, like production.

Without `MONGLI_KEY_SECRET`, local development signs test keys and order tokens with a public development-only secret. Without `MONGLI_TESTNET_SECRET`, local development creates a testnet settlement account, funds it with Friendbot and saves its key to `.env.local`. In production the key, webhook and ramp-order routes answer `503 not_configured` until those are set. `ETHERFUSE_API_KEY` (a key from the Etherfuse **sandbox**; production keys are rejected) turns on the Etherfuse path for USDC orders. `ETHERFUSE_WEBHOOK_SECRET` lets the server accept Etherfuse's signed order notices; without it an order is brought up to date by the clock or when it is read. `CRON_SECRET` protects the clock (`POST /api/v1/webhooks/deliver`), the route that checks open orders and sends the webhook retries, which a scheduler has to call; `pnpm dev:db` does it every 10 seconds. See [.env.example](.env.example).

## Tests

```bash
pnpm exec next typegen && pnpm exec tsc --noEmit -p .   # types
pnpm exec eslint .                                       # lint
pnpm exec tsx --test tests/*.test.ts                     # 910+ unit and API tests
node scripts/test-db.mjs                                 # 59 database tests (PGlite, no Docker)
pnpm build                                               # production build
```

Smoke tests against a running server (testnet only; they send POSTs and move test funds, so by default they hit a local `pnpm dev -p 3017`; a remote server, production included, only with an explicit `MONGLI_BASE_URL`):

```bash
node scripts/casos-de-uso.mjs                                             # the 20 use cases, local server
MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/casos-de-uso.mjs   # the same against production
MONGLI_BASE_URL=https://mongli-mou.vercel.app pnpm exec tsx scripts/passkey-sponsor-e2e.mts 3   # sponsored passkey wallet
bash docs/instawards/build/verify_live.sh                                 # read-only GETs against production
```

- `tests/` covers validators (CLABE, RFC, CURP, email, Stellar), quotes and the HTTP wrapper (errors, rate limits, body limits), test keys, webhook signing (including the Standard Webhooks test vector), SSRF checks, the off-ramp, the test on-ramp (signed order tokens, settlement plans, memo idempotency and fail-closed checks against a mocked Horizon), the Etherfuse sandbox path (client, orders, wallet registration, signed notices and evidence against a simulated Etherfuse API), the events to the developer's app and their retries (against a real local receiver), testnet payments and claimable balances (Idempotency-Key replay and 422, caps, marker-account lookup immune to incoming spam, races between instances, limits checked before any network call, missing destination or trustline, mainnet rejection, the treasury floor), claiming with Freighter (`tests/reclamar-freighter.test.ts`, with a fake extension and network), the fee sponsor balance in `/status` and the TypeScript SDK (`tests/sdk.test.ts`, with a mocked `fetch`).
- `scripts/test-db.mjs` applies every migration to PGlite and checks the database invariants: balanced double-entry postings, legal status transitions only, idempotency, KYC limits, an append-only audit log and least-privilege roles.
- The same steps are set up to run in GitHub Actions on every pull request and every push to `main` ([.github/workflows/ci.yml](.github/workflows/ci.yml)), with read-only permissions and no secrets.

## Project structure

| Path | What it holds |
|:--|:--|
| `src/app/[lang]/` | Pages (App Router), one tree for both languages (`en` default, `es` under `/es`): home, `/rampas`, `/wallets`, `/consola`, `/desarrolladores` (+ `/sdk`), `/estado`, `/recorrido`, `/precios`, `/seguridad`, `/comparativa`, `/hoja-de-ruta`, `/marca`, `/en`, `/evidencia`, `/reclamar/{id}`. Outside `[lang]`: `src/app/.well-known/stellar.toml`, `sitemap.ts`, `manifest.ts` |
| `src/app/api/v1/` | Public API route handlers: `verify/*`, `quote`, `network`, `status`, `keys`, `me`, `webhooks/{secret,test,deliveries}`, `webhooks/etherfuse` (called only by Etherfuse), `webhooks/deliver` (called only by the scheduler), `ramp/wallets`, `ramp/orders`, `ramp/orders/{id}`, `ramp/orders/{id}/{simulate-deposit,cancel}`, `ramp/evidence`, `evidence`, `payments`, `payments/{id}`, `claims`, `claims/{id}`, `sponsor` (testnet fee sponsor for passkey wallets), plus a catch-all `[[...slug]]` that answers JSON 404 (or 501 for planned beta endpoints) |
| `src/lib/server/` | Server code: HTTP wrapper and rate limits (`http.ts`), validators, FX and quotes, Stellar helpers, stateless keys (`apikeys.ts`), webhooks (`webhooks.ts`), SSRF guard (`ssrf.ts`), test-ramp orders (`orders.ts`, stored by `order-store.ts` through `db.ts`), the Etherfuse sandbox client (`etherfuse.ts`, `etherfuse-evidence.ts`) and its signed notices (`etherfuse-webhook.ts`), the events to the developer's app (`order-events.ts`), testnet settlement (`settlement.ts`), payments and claimable balances (`payments.ts`, `idempotency.ts`, `movement-route.ts`), cache |
| `packages/mongli-js/` | TypeScript SDK `@mongli-mou/sdk` 0.2.0 (Apache-2.0, zero dependencies; `@mongli-mou/sdk/passkey` needs the optional peers `smart-account-kit` and `@stellar/stellar-sdk`; not published on npm) |
| `src/lib/passkey/` | Passkey wallet demo: smart-account-kit config, fee-payer test account |
| `src/components/` | UI: layout, sections, ramp widget, live demos, developer docs, brand assets |
| `public/openapi.json` | OpenAPI 3.1, generated with `pnpm exec tsx src/components/devdocs/generate-openapi.ts` |
| `public/.well-known/security.txt` | Vulnerability disclosure contact (RFC 9116) |
| `supabase/migrations/` | Postgres schema with CHECKs, triggers and RLS ([docs/BASE-DE-DATOS.md](docs/BASE-DE-DATOS.md)) |
| `supabase/jobs/` | Uptime probes for Supabase (`pg_cron` + `pg_net`), applied by hand; not running yet |
| `scripts/test-db.mjs` | Database test runner |
| `scripts/db-local.mjs` | Local database for development (`pnpm dev:db`) |
| `scripts/avisos-etherfuse.mjs` | Real sandbox order moved only by signed notices, with the script playing Etherfuse's part (Etherfuse cannot reach `localhost`) |
| `scripts/app-ejemplo.mjs` | Sample developer app, one file and no dependencies: creates an order, verifies its signed webhooks and prints every delivery attempt |
| `tests/` | Node test runner suites (`tsx --test`) |
| `docs/` | Architecture, plan, providers, UI guide, research, the Instawards application package (`docs/instawards/`) and earlier SCF drafts (mostly in Spanish) |

## Roadmap (short)

Planned work, built only where it says so. The pieces built before the award (the test ramp settled from our own account, payments, claims, `/reclamar`, the SDK client, `stellar.toml`, OpenAPI) are not billed.

1. **Instaward, approved on Dec 14, 2026 (USD 5,000 in XLM, 30-day sprint on testnet, Jan 4 – Feb 2, 2027):**
   - **D1:** replace the simulated deposit in `POST /api/v1/ramp/orders` with Etherfuse API v2 sandbox orders (persisted, mandatory `Idempotency-Key`, verified webhooks, outbound events); at least 20 completed sandbox orders on `/evidencia` and 2 external developers completing one from the quickstart. **The sandbox connection, the saved orders, the verified webhooks and the outbound events are built; the 20 sprint orders and the external developers are still to do.**
   - **D2:** passkey and fee-sponsor module for `@mongli-mou/sdk`, example Next.js app and a tagged release; at least 30 sponsored passkey wallets (5 by pilot users) and 30 sponsored transactions. The module and the testnet sponsor were built early, on Dec 24, 2026 ([evidence](docs/sprint/D2-evidencia.md)); the targets count from the sprint start.
   - **D3:** the existing Postgres schema on Supabase, ledger postings with a zero-sum check, reconciliation of every sprint order against Horizon, persistent API keys, uptime history on `/estado` and 5 pilot sessions.
   - Out of scope: mainnet and real money, real SPEI, withdrawals through Etherfuse, production KYC. Approved scope: [docs/instawards/APPROVED-SCOPE.md](docs/instawards/APPROVED-SCOPE.md).
2. **Next (SCF Build Award):** tiered KYC, daily three-way reconciliation, STRIDE threat model and monitoring plan, Stellar Wallets Kit.
3. **Later (Integration Track):** Anchor Platform (SEP-1/10/12/24/38), then mainnet.

Earlier, longer drafts (Spanish): [docs/SCF/03-entregables-y-tramos.md](docs/SCF/03-entregables-y-tramos.md).

## Contact

Hi, we're Mongli.mou. Message us on Telegram: **[@alfa_edg](https://t.me/alfa_edg)** · **[@Onii_Diego](https://t.me/Onii_Diego)**.
Security reports do not go to Telegram: see [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE). Stellar, USDC, Etherfuse and other names belong to their owners; Mongli.mou is not affiliated with them.

---

## Resumen en español

**La infraestructura de pesos para tu app, sobre Stellar.** Una API para verificar usuarios (CLABE, RFC, CURP, correo y direcciones de Stellar), abrir wallets con passkey y conectar pesos con USDC o XLM por SPEI (simulado en esta beta). **Beta en testnet: no se mueve dinero real.**

- **Funciona de verdad:** la API de verificación, la cotización de depósito y de retiro (tipo de cambio público y DEX de Stellar, solo lectura), el estado de la red, la wallet de testnet en el navegador, las wallets con passkey en testnet, las llaves de prueba `sk_test`/`pk_test` con webhooks firmados, la entrega del depósito de prueba (al simular el SPEI, el sandbox de Etherfuse manda el USDC de prueba y nuestra cuenta el XLM, siempre con una transacción real en la testnet de Stellar), y los pagos y saldos reclamables de la API en testnet, todo listado en [/evidencia](https://mongli-mou.vercel.app/evidencia). SDK de TypeScript en `packages/mongli-js` (sin publicar en npm).
- **Está simulado y marcado así:** la CLABE de pago, la referencia y el SPEI del depósito; el retiro completo (dirección, recepción de la cripto, SPEI y clave de rastreo); y el evento de prueba de la consola (`simulated: true`). El ledger de doble partida existe solo en el esquema SQL.
- **Correrlo:** `pnpm install` y `pnpm dev`. Pruebas: `pnpm exec tsx --test tests/*.test.ts` y `node scripts/test-db.mjs`.
- **Documentos:** [plan maestro](docs/PLAN.md) · [proveedores](docs/PROVEEDORES.md) · [base de datos](docs/BASE-DE-DATOS.md) · [guía de UI](docs/GUIA-UI.md) · [investigación](docs/investigacion) · [solicitud de Instawards](docs/instawards/) · [borradores anteriores (SCF)](docs/SCF/README.md).
- **Diseño:** un solo acento (banana `#FFD23F`), verde solo para éxito, y la mascota nunca aparece junto a montos, llaves ni temas de seguridad. Guía visual: [docs/GUIA-UI.md](docs/GUIA-UI.md) y [/marca](https://mongli-mou.vercel.app/marca).
- **Idiomas:** inglés por omisión, sin prefijo (`/rampas`); español en `/es` (`/es/rampas`); `/en` es la página para revisores.
- **Contacto:** Telegram [@alfa_edg](https://t.me/alfa_edg) · [@Onii_Diego](https://t.me/Onii_Diego).
- **Reportes de seguridad:** [SECURITY.md](SECURITY.md) · https://mongli-mou.vercel.app/seguridad#divulgacion
