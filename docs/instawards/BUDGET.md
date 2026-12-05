# Budget — Mongli.mou Instaward #1 (estimate)

> December 5, 2026. **All hours and rates are estimates** prepared for the BAF × Stellar Instawards LATAM application. They are not a quote and will be confirmed with the Chapter Lead and SDF.
> Requested amount: **USD 5,000**, paid in XLM at the CF Stellar Lumens-Dollar Settlement Price on the payment day (official rules). XLM volatility is not budgeted.

## 1. Assumptions

| Item | Value | Reasoning |
|---|---|---|
| Blended rate | **USD 40 / hour** | Mid-level full-stack TypeScript/Postgres developer in Mexico, contractor basis. Same rate used in `docs/SCF/03-entregables-y-tramos.md`. |
| Total effort | **125 hours** over 30 calendar days | About 30 h/week for one engineer, or split across two part-time people. |
| Infrastructure | **USD 0** in the budget | Vercel (current plan), Supabase free tier, Etherfuse sandbox (free, self-service), Stellar testnet, Horizon, public RPC and Friendbot are free. Any overage is paid by the team, not by the award. |
| Not funded | — | Work completed before the sprint (site, public API, validators, schema, tests), legal work, company formation, audits, marketing, paid incentives, bounties. |
| Margin | Included in task estimates | Each task estimate already includes testing and review time. If the work takes longer, the extra hours are the team's contribution; the scope does not change. |

## 2. Budget per deliverable

| Deliverable | Hours | USD |
|---|---:|---:|
| D1 · MXN → Stellar on-ramp through the Mongli.mou API (Etherfuse v2 sandbox) | 55 | 2,200 |
| D2 · Passkey wallets with sponsored fees as an open-source SDK | 35 | 1,400 |
| D3 · Persistence, public evidence and pilot | 35 | 1,400 |
| **Total** | **125** | **5,000** |

Check: 55 + 35 + 35 = 125 h; 125 × 40 = 5,000; 2,200 + 1,400 + 1,400 = **5,000**.

## 3. Task breakdown (hours, with the week each task falls in)

### D1 · On-ramp (55 h · USD 2,200)

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| Etherfuse v2 sandbox adapter: business org + API key, customer organization with KYC test persona, CLABE and wallet payment accounts, quotes | 1 | 12 | 480 |
| Rebuild `POST/GET /api/v1/ramp/orders` on Etherfuse orders: persisted orders, mandatory Idempotency-Key, mapping of Etherfuse states to our state machine | 2 | 12 | 480 |
| Inbound webhooks: HMAC-SHA256 over canonical JSON (RFC 8785), dedupe by order + status + updatedAt, confirm with GET before changing state | 2 | 8 | 320 |
| Outbound `ramp.order.*` events signed with Standard Webhooks for real orders + Node verification example | 2 | 6 | 240 |
| Trustlines and claimable balances for brand-new wallets | 3 | 5 | 200 |
| `/rampas` widget wired to the sandbox, label "Etherfuse sandbox · testnet" | 3 | 4 | 160 |
| Quickstart, sessions with ≥ 2 external developers, 2-minute demo video | 4 | 8 | 320 |
| **Subtotal** | | **55** | **2,200** |

### D2 · Passkey wallet SDK with sponsored fees (35 h · USD 1,400)

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| Extract `src/lib/passkey` into a standalone TypeScript package, public API and build | 3 | 8 | 320 |
| Server-side testnet fee sponsor (own account or OpenZeppelin Channels): rate limit per wallet, allowlisted calls, max fee per transaction | 3 | 10 | 400 |
| Example Next.js app and docs (run in < 15 min) | 4 | 7 | 280 |
| Unit tests for the sponsor policy, wired into CI | 4 | 5 | 200 |
| Wallet sessions with pilot users (≥ 30 wallets, ≥ 5 of them by people outside the team; ≥ 30 sponsored transactions), metrics on `/evidencia` and release tag | 4 | 5 | 200 |
| **Subtotal** | | **35** | **1,400** |

### D3 · Persistence, public evidence and pilot (35 h · USD 1,400)

| Task | Week | Hours | USD |
|---|:-:|---:|---:|
| CI job running the 40 database tests against a real Postgres service + concurrent-connection race test (not possible in PGlite) | 1 | 4 | 160 |
| Supabase project, apply `supabase/migrations/0001_mongli_core.sql`, least-privilege `mongli_api` role, database tests against it | 1 | 6 | 240 |
| Persistent test API keys (prefix + SHA-256, revocable) replacing stateless keys | 1 | 6 | 240 |
| Ledger postings per order and published zero-sum check query | 2 | 5 | 200 |
| 5-minute uptime probes from an external scheduler (GitHub Actions) and history on `/estado` | 2 | 4 | 160 |
| Extend `/evidencia` (built before the sprint: test-account payments from Horizon) with persisted Etherfuse orders, sponsored wallets and ledger check | 3 | 6 | 240 |
| Pilot: 5 sessions with consent, anonymized summary in the repo | 4 | 4 | 160 |
| **Subtotal** | | **35** | **1,400** |

## 4. Budget per week

| Week | Dates (if the sprint starts Jan 4, 2027) | D1 h | D2 h | D3 h | Total h | USD |
|---|---|---:|---:|---:|---:|---:|
| Week 1 | Jan 4 – Jan 10 | 12 | 0 | 16 | 28 | 1,120 |
| Week 2 | Jan 11 – Jan 17 | 26 | 0 | 9 | 35 | 1,400 |
| Week 3 | Jan 18 – Jan 24 | 9 | 18 | 6 | 33 | 1,320 |
| Week 4 | Jan 25 – Feb 2 | 8 | 17 | 4 | 29 | 1,160 |
| **Total** | | **55** | **35** | **35** | **125** | **5,000** |

Check by column: D1 12+26+9+8 = 55; D2 0+0+18+17 = 35; D3 16+9+6+4 = 35; USD 1,120+1,400+1,320+1,160 = 5,000.

## 5. What the team pays outside the award

| Item | Expected cost | Notes |
|---|---|---|
| Supabase paid plan (only if the free tier pauses the project) | USD 0–25 / month | Free projects pause after inactivity; the uptime probes keep it active. |
| Domain (the `.mou` name is not a real TLD) | ~USD 15–40 / year | Optional during the sprint; the beta stays on `mongli-mou.vercel.app`. |
| npm organization | USD 0 | Public packages are free. |

## 6. Fallback if the Chapter Lead suggests a smaller first award

The official rules say initial Instawards are typically USD 1,000–5,000 "depending on scope and readiness". With the stage at *Idea or prototype* and little chapter engagement so far, a reviewer may ask for a smaller first sprint. Pre-agreed fallback, so the numbers stay exact:

| Option | Deliverables | Hours | USD | What changes |
|---|---|---:|---:|---|
| Full (requested) | D1 + D2 + D3 | 125 | 5,000 | — |
| Reduced | D1 + D3 | 90 | 3,600 | D2 moves to the follow-on Instaward; D3 (d) drops "sponsored wallets" from `/evidencia`; Week 3 loses the 18 h of D2 and Week 4 the 17 h (weeks: 28 + 35 + 15 + 12 h) |

Check: 55 + 35 = 90 h; 90 × 40 = 3,600; 2,200 + 1,400 = 3,600. Only use it if the Chapter Lead or SDF asks; then update the SOW, the form budget field and the requested amount together.
