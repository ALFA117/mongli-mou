# Security policy

Mongli.mou is a **testnet beta**. It does not hold or move real money: the API reads Stellar mainnet only for prices, and every transaction happens on Stellar testnet. We still take every report seriously, because the same code will later run in production.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through **GitHub private vulnerability reporting**:

- **https://github.com/ALFA117/mongli-mou/security/advisories/new** (the “Report a vulnerability” button in this repository's *Security* tab). Only you and the maintainers can see the report. You need a GitHub account.

The same channel is listed in our [security.txt](https://mongli-mou.vercel.app/.well-known/security.txt) ([RFC 9116](https://www.rfc-editor.org/rfc/rfc9116)) and on the disclosure page of the site: https://mongli-mou.vercel.app/seguridad#divulgacion

The team does not have a dedicated security mailbox yet. If one is added, it will be published in `security.txt` and on the disclosure page first. Please do not send security reports through Telegram.

Please include:

- The affected URL or endpoint (for example `POST /api/v1/webhooks/test`) and the commit or date you tested.
- Steps to reproduce and the impact you observed.
- Whether any data other than your own was involved.

We aim to acknowledge reports within **72 hours**, as stated on the disclosure page, and will keep you informed until the issue is fixed. We are happy to credit you once a fix is out, unless you prefer to stay anonymous.

## Rules of engagement

- Only test against your own accounts, test keys and testnet wallets.
- Do not access, modify or delete data that is not yours.
- No load testing, denial of service, spam or social engineering.
- Never send real funds or mainnet secret keys to any part of the product. If you paste an `S…` secret seed into the Stellar verifier, the API rejects it with `secret_key_detected` and does not echo it back.

## Scope

In scope:

- The site and public API at `https://mongli-mou.vercel.app` (`/api/v1/*`).
- The code in this repository, including the SQL migration in `supabase/migrations/`.

Known limitations, documented and **not** considered vulnerabilities on their own:

- Test keys (`sk_test_`/`pk_test_`) are stateless and cannot be revoked before their 30-day expiry.
- Rate limits are kept in memory per server instance. Client IPs come from `x-forwarded-for` / `x-real-ip` only behind a trusted proxy (Vercel, or `TRUST_PROXY=1`); a self-hosted `next start` without either puts every request in one shared bucket instead of trusting spoofable headers.
- The development-only signing secret in `src/lib/server/apikeys.ts` is public by design; production refuses to use it and requires `MONGLI_KEY_SECRET`.
- SPEI deposits, the off-ramp and the Console's sample webhook events are simulated and labelled as such. Ramp settlement, payments and claimable balances are real, but only on Stellar testnet.

Out of scope: third-party services we call (Stellar Horizon, Stellar RPC, Friendbot, FX providers, OpenZeppelin contracts, `smart-account-kit`). Please report those to their maintainers.

## Supported versions

Only the latest commit on `main` and the current deployment are supported.
