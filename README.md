# Mongli.mou

<!-- CI badge: replace OWNER once the repository is on GitHub.
[![CI](https://github.com/OWNER/mongli-mou/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/mongli-mou/actions/workflows/ci.yml)
-->

**Peso (MXN) infrastructure for apps, built on Stellar.** One API to verify users (CLABE, RFC, CURP, email and Stellar addresses), open passkey wallets, and move between Mexican pesos and USDC or XLM over SPEI, with public prices in pesos. The name comes from *mono* (monkey): the brand is a monkey with a banana.

> [!IMPORTANT]
> **Testnet beta. No real money moves.** The API reads Stellar mainnet only for prices; every transaction happens on testnet. The peso side (SPEI) is simulated; the Stellar payment that settles a test deposit is real, on testnet, with test assets that have no value. Anything simulated is labelled on screen and listed below.

- **Live site:** https://mongli-mou.vercel.app (product pages are in Spanish)
- **For reviewers (English):** https://mongli-mou.vercel.app/en
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **API reference:** [/desarrolladores](https://mongli-mou.vercel.app/desarrolladores) and [/openapi.json](https://mongli-mou.vercel.app/openapi.json) (OpenAPI 3.1)
- **License:** [Apache-2.0](LICENSE) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

## What works today vs. what is simulated

Checked against `https://mongli-mou.vercel.app` on 2026-12-05.

| Area | Status | Try it | What is real |
|:--|:--|:--|:--|
| Verification API | **Live** | [/desarrolladores](https://mongli-mou.vercel.app/desarrolladores) | `POST /api/v1/verify/{clabe,rfc,curp,email,stellar}`: CLABE check digit and bank catalog; RFC and CURP format, real dates and check digit; email syntax, MX records, disposable and role mailboxes, typo suggestions; Stellar StrKey checksum (G/M/C), secret-key detection and account or contract existence on Horizon / RPC |
| On-ramp quote MXN → USDC/XLM | **Live, read-only** | [/rampas](https://mongli-mou.vercel.app/rampas) | `GET /api/v1/quote?amount=500&to=USDC` with a public USD/MXN rate (open.er-api.com, Frankfurter as fallback), Stellar mainnet DEX price via Horizon `paths/strict-send`, fees and a 2-minute expiry |
| Off-ramp quote USDC/XLM → MXN | **Live, read-only** | [/rampas#retirar](https://mongli-mou.vercel.app/rampas#retirar) | `GET /api/v1/quote?from=USDC&amount=25&to=MXN`, with the payout CLABE validated by the API |
| Network and status | **Live** | [/estado](https://mongli-mou.vercel.app/estado) | `GET /api/v1/network` and `GET /api/v1/status`: real latency of Horizon mainnet/testnet, Stellar RPC testnet, Friendbot and both FX sources |
| Browser testnet wallet | **Testnet** | [/estado#testnet](https://mongli-mou.vercel.app/estado#testnet) | Keypair generated in the browser, funded with Friendbot, payment signed client-side. Keys never reach our server |
| Passkey wallets | **Testnet** | [/wallets](https://mongli-mou.vercel.app/wallets) | WebAuthn passkey → OpenZeppelin smart account on Soroban via `smart-account-kit` 0.11.0, funded with test XLM, payments signed with the passkey. Fees are paid by a test G account created in the browser (no relayer yet) |
| Test API keys and signed webhooks | **Testnet** | [/consola](https://mongli-mou.vercel.app/consola) | `POST /api/v1/keys` issues stateless `sk_test_`/`pk_test_` keys (HMAC-signed, 30-day expiry); `GET /api/v1/me`; `GET /api/v1/webhooks/secret`; `POST /api/v1/webhooks/test` delivers a **sample** event with [Standard Webhooks](https://www.standardwebhooks.com/) signatures, up to 3 attempts and SSRF protection |
| Test on-ramp with real testnet settlement | **Testnet** | [/rampas](https://mongli-mou.vercel.app/rampas) · [/evidencia](https://mongli-mou.vercel.app/evidencia) | `POST /api/v1/ramp/orders` creates a deposit order from a real quote, signed into a token (no database). The SPEI is simulated: `POST /api/v1/ramp/orders/{id}/simulate-deposit` marks it as received, and the server then sends a **real Stellar testnet payment** from its own account (test USDC if the wallet has a trustline and the testnet DEX has liquidity, otherwise test XLM; capped at 25 USDC or 50 XLM per order) with memo `mongli:<order id>`, idempotent by memo. `GET /api/v1/ramp/evidence` and `/evidencia` list those payments live from Horizon, each linked to stellar.expert |
| Testnet payments and claimable balances | **Testnet** | [/desarrolladores#pagos-testnet-guia](https://mongli-mou.vercel.app/desarrolladores#pagos-testnet-guia) | `POST /api/v1/payments` sends **real test XLM or USDC on Stellar testnet** from the same account to a `G…` address (creating it with ≥ 1 XLM); `POST /api/v1/claims` creates a claimable balance the recipient can claim within N days (public status page at `/reclamar/{id}`). Both require `sk_test` and `Idempotency-Key`, are capped at 100 per movement and need no database: the id is the transaction hash and the idempotency key travels as an HMAC tag in the hash memo plus a 1 XLM marker account created in the same transaction (one `GET` to look it up, no time window, and the network rejects a second send with the same key). Optional `webhookUrl` gets a signed `payment.completed` / `claim.created` event. Mainnet, `C…` and `M…` destinations are rejected |
| stellar.toml (SEP-1) | **Testnet** | [/.well-known/stellar.toml](https://mongli-mou.vercel.app/.well-known/stellar.toml) | Testnet passphrase, Horizon URL, the public account that settles the test ramp and the organization details |
| Guided tour | **Live** | [/recorrido](https://mongli-mou.vercel.app/recorrido) | Scroll-driven walkthrough of the product |

The test on-ramp, `/evidencia`, `stellar.toml` and `/en` are in this repository; on 2026-12-05 they were not deployed to `mongli-mou.vercel.app` yet (those URLs answered 404).

**Simulated (and labelled “Simulado” in the UI):**

- The peso side of the deposit: the CLABE, the payment reference and the SPEI transfer. No pesos move; a button marks the SPEI as received. Only the testnet payment that follows is real.
- Withdrawals (USDC/XLM → MXN), end to end: the deposit address, the crypto receipt, the SPEI payout, the tracking key and the order timeline.
- The ramp provider: the Etherfuse sandbox is not connected yet, so deposits are settled from our own testnet account.
- Webhook payloads: the signature and delivery are real; the events are samples with `simulated: true`.
- The double-entry ledger, orders, stored idempotency responses and persistent API keys exist **only as a SQL schema** ([supabase/migrations/0001_mongli_core.sql](supabase/migrations/0001_mongli_core.sql)) tested in an in-memory Postgres. It is not deployed and the API does not use a database yet.
- Rate limits are in memory per server instance; test keys cannot be revoked before they expire.
- The waitlist form on the home page does not store or send anything (the page says so).

## Stack

Next.js 16.5 (App Router, Turbopack, Cache Components) · React 19.3 · TypeScript 5 · Tailwind CSS 4.3 · Motion 15 · Three.js 0.187 · `@stellar/stellar-sdk` 17 · `smart-account-kit` 0.11.0 · PGlite (SQL tests) · Vercel.

## Run it locally

Requirements: Node.js 22 or newer and pnpm 12. On Node 22 and 24, `corepack enable` picks the exact pnpm version from `package.json`; Node 25 and newer no longer bundle Corepack, so install pnpm with `npm install -g pnpm@12` instead.

```bash
pnpm install
cp .env.example .env.local   # optional: everything works locally without variables
pnpm dev                     # http://localhost:3000
```

Without `MONGLI_KEY_SECRET`, local development signs test keys and order tokens with a public development-only secret. Without `MONGLI_TESTNET_SECRET`, local development creates a testnet settlement account, funds it with Friendbot and saves its key to `.env.local`. In production the key, webhook and ramp-order routes answer `503 not_configured` until those are set. See [.env.example](.env.example).

## Tests

```bash
pnpm exec next typegen && pnpm exec tsc --noEmit -p .   # types
pnpm exec eslint .                                       # lint
pnpm exec tsx --test tests/*.test.ts                     # 170+ unit and API tests
node scripts/test-db.mjs                                 # 40 database tests (PGlite, no Docker)
pnpm build                                               # production build
```

- `tests/` covers validators (CLABE, RFC, CURP, email, Stellar), quotes and the HTTP wrapper (errors, rate limits, body limits), test keys, webhook signing (including the Standard Webhooks test vector), SSRF checks, the off-ramp, the test on-ramp (signed order tokens, settlement plans, memo idempotency and fail-closed checks against a mocked Horizon), and testnet payments and claimable balances (Idempotency-Key replay and 422, caps, marker-account lookup immune to incoming spam, races between instances, limits checked before any network call, missing destination or trustline, mainnet rejection).
- `scripts/test-db.mjs` applies every migration to PGlite and checks the database invariants: balanced double-entry postings, legal status transitions only, idempotency, KYC limits, an append-only audit log and least-privilege roles.
- The same steps are set up to run in GitHub Actions on every pull request and every push to `main` ([.github/workflows/ci.yml](.github/workflows/ci.yml)), with read-only permissions and no secrets.

## Project structure

| Path | What it holds |
|:--|:--|
| `src/app/` | Pages (App Router): home, `/rampas`, `/wallets`, `/consola`, `/desarrolladores`, `/estado`, `/recorrido`, `/precios`, `/seguridad`, `/comparativa`, `/hoja-de-ruta`, `/marca`, `/en`, `/evidencia`; `.well-known/stellar.toml` |
| `src/app/api/v1/` | Public API route handlers: `verify/*`, `quote`, `network`, `status`, `keys`, `me`, `webhooks/{secret,test}`, `ramp/orders`, `ramp/orders/{id}`, `ramp/orders/{id}/simulate-deposit`, `ramp/evidence` |
| `src/lib/server/` | Server code: HTTP wrapper and rate limits (`http.ts`), validators, FX and quotes, Stellar helpers, stateless keys (`apikeys.ts`), webhooks (`webhooks.ts`), SSRF guard (`ssrf.ts`), test-ramp orders (`orders.ts`) and testnet settlement (`settlement.ts`), cache |
| `src/lib/passkey/` | Passkey wallet demo: smart-account-kit config, fee-payer test account |
| `src/components/` | UI: layout, sections, ramp widget, live demos, developer docs, brand assets |
| `public/openapi.json` | OpenAPI 3.1, generated with `pnpm exec tsx src/components/devdocs/generate-openapi.ts` |
| `public/.well-known/security.txt` | Vulnerability disclosure contact (RFC 9116) |
| `supabase/migrations/` | Postgres schema with CHECKs, triggers and RLS ([docs/BASE-DE-DATOS.md](docs/BASE-DE-DATOS.md)) |
| `scripts/test-db.mjs` | Database test runner |
| `tests/` | Node test runner suites (`tsx --test`) |
| `docs/` | Architecture, plan, providers, UI guide, research and SCF drafts (mostly in Spanish) |

## Roadmap (short)

1. **Instaward 1 (30 days):** move the test on-ramp from our own testnet settlement to the Etherfuse API v2 sandbox, so an MXN → USDC order created through the API reaches `completed` with a provider-delivered transaction hash on `/evidencia`; persistent API keys (prefix + SHA-256, revocable), idempotent orders, real signed webhooks and the double-entry ledger in Postgres; the passkey wallets as an open-source SDK with sponsored testnet fees. Requested: USD 5,000 ([docs/instawards/BUDGET.md](docs/instawards/BUDGET.md)).
2. **Instaward 2:** tiered KYC, daily three-way reconciliation, STRIDE threat model and monitoring plan, Stellar Wallets Kit, a minimal TypeScript SDK.
3. **Build Award (Integration Track):** Anchor Platform (SEP-1/10/12/24/38), sponsored fees for passkey wallets, then mainnet.

Details and acceptance criteria: [docs/SCF/03-entregables-y-tramos.md](docs/SCF/03-entregables-y-tramos.md) (Spanish).

## License

[Apache License 2.0](LICENSE). Stellar, USDC, Etherfuse and other names belong to their owners; Mongli.mou is not affiliated with them.

---

## Resumen en español

**La infraestructura de pesos para tu app, sobre Stellar.** Una API para verificar usuarios (CLABE, RFC, CURP, correo y direcciones de Stellar), abrir wallets con passkey y conectar pesos con USDC o XLM por SPEI. **Beta en testnet: no se mueve dinero real.**

- **Funciona de verdad:** la API de verificación, la cotización de depósito y de retiro (tipo de cambio público y DEX de Stellar, solo lectura), el estado de la red, la wallet de testnet en el navegador, las wallets con passkey en testnet, las llaves de prueba `sk_test`/`pk_test` con webhooks de ejemplo firmados y la liquidación del depósito de prueba: al simular el SPEI, el servidor manda un pago real en la testnet de Stellar (USDC o XLM de prueba, memo `mongli:<orden>`), listado en [/evidencia](https://mongli-mou.vercel.app/evidencia).
- **Está simulado y marcado así:** la CLABE de pago, la referencia y el SPEI del depósito; el retiro completo (dirección, recepción de la cripto, SPEI y clave de rastreo), porque falta el sandbox de Etherfuse; y los eventos de los webhooks. El ledger de doble partida existe solo en el esquema SQL.
- **Correrlo:** `pnpm install` y `pnpm dev`. Pruebas: `pnpm exec tsx --test tests/*.test.ts` y `node scripts/test-db.mjs`.
- **Documentos:** [plan maestro](docs/PLAN.md) · [proveedores](docs/PROVEEDORES.md) · [base de datos](docs/BASE-DE-DATOS.md) · [guía de UI](docs/GUIA-UI.md) · [investigación](docs/investigacion) · [borradores para el SCF](docs/SCF/README.md).
- **Diseño:** un solo acento (banana `#FFD23F`), verde solo para éxito, y la mascota nunca aparece junto a montos, llaves ni temas de seguridad. Guía visual: [docs/GUIA-UI.md](docs/GUIA-UI.md) y [/marca](https://mongli-mou.vercel.app/marca).
- **Reportes de seguridad:** [SECURITY.md](SECURITY.md) · https://mongli-mou.vercel.app/seguridad#divulgacion
