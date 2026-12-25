# Evidence: what exists today and what the sprint will produce

> **Original snapshot:** checked on **December 5, 2026, 21:36 Mexico City time (2026-12-06 03:36 UTC)** with read-only GET requests to the live deployment (https://mongli-mou.vercel.app) and to Horizon testnet. Sections 1, 2 and 2.1 are that December 5 snapshot. Later updates are dated where they appear: the test-count row in §3 is from **December 7, 2026**, and the newer backup in §2 is linked separately.
> Everything runs on **Stellar testnet** or **reads** public mainnet data. No real money moves and there are no documented users outside the team. Anything simulated is labeled "Simulated" in the product.

## 1. Live pages and API (built before the sprint, not billed; December 5 snapshot)

All URLs answered HTTP 200 at the time above, except where noted.

| What | Link | Real or simulated |
|---|---|---|
| Reviewer page in English | https://mongli-mou.vercel.app/en | Real site; lists what is live and what is simulated |
| Peso ramp widget | https://mongli-mou.vercel.app/rampas | Quote and wallet/CLABE validation **real**; the SPEI deposit and the whole withdrawal flow are **simulated** and labeled |
| Test on-ramp with real testnet settlement | `POST /api/v1/ramp/orders` → `POST /api/v1/ramp/orders/{id}/simulate-deposit` | SPEI deposit **simulated**; our server then sends a **real** testnet payment (test XLM or test USDC) with memo `mongli:<order id>` |
| Public evidence page | https://mongli-mou.vercel.app/evidencia · JSON: https://mongli-mou.vercel.app/api/v1/ramp/evidence | **Real**: settlements read live from Horizon testnet, each linked to stellar.expert |
| Testnet payments and claimable balances | `POST /api/v1/payments` · `POST /api/v1/claims` (`sk_test` + `Idempotency-Key`; a GET answers 405) · `GET /api/v1/payments/{id}` | **Real on testnet**. Idempotent without a database: the key becomes a tag in the transaction's hash memo plus a marker account created in the same transaction |
| Claim page | `https://mongli-mou.vercel.app/reclamar/clm_<tx hash>` | **Real**: reads the claimable balance from Horizon testnet |
| Passkey smart wallets | https://mongli-mou.vercel.app/wallets | **Real on testnet**: OpenZeppelin `stellar-accounts` smart account via `smart-account-kit` 0.11. Fees are paid by a temporary testnet account created in the browser |
| Developer console | https://mongli-mou.vercel.app/consola | **Real** stateless `sk_test_`/`pk_test_` keys (HMAC-signed, 30-day expiry); the console's test delivery sends a signed **sample** event marked `simulated: true`. Real signed events (`payment.completed`, `claim.created`, `ramp.order.completed` with `simulated: false` and the real hash) are sent when a `webhookUrl` is passed to payments, claims or test ramp orders |
| API docs and SDK guide | https://mongli-mou.vercel.app/desarrolladores · https://mongli-mou.vercel.app/desarrolladores/sdk | Real calls to the public API. `@mongli-mou/sdk` 0.2.0 is in the repo (`packages/mongli-js`), **not on npm** |
| OpenAPI | https://mongli-mou.vercel.app/openapi.json | OpenAPI 3.1.0 |
| SEP-1 | https://mongli-mou.vercel.app/.well-known/stellar.toml | Declares testnet and the settlement account `GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K` |
| Status | https://mongli-mou.vercel.app/estado · `GET /api/v1/status` | **Real** live checks of Horizon mainnet/testnet, Stellar RPC testnet, Friendbot and two FX sources |
| Security | https://mongli-mou.vercel.app/seguridad · https://mongli-mou.vercel.app/.well-known/security.txt | Real |

### 1.1 Public API endpoints (`/api/v1`)

| Endpoint | What it does |
|---|---|
| `GET /status` · `GET /network` | Health and latest ledgers of mainnet and testnet |
| `GET /quote?amount=500&to=USDC` · `GET /quote?amount=50&from=USDC&to=MXN` | MXN ↔ USDC/XLM quotes (FX + Horizon mainnet path finding), 2-minute expiry |
| `POST /verify/clabe` · `/rfc` · `/curp` · `/email` · `/stellar` | CLABE check digit and bank catalog; RFC/CURP format, date and check digit; email syntax, MX record, disposable and role inboxes; Stellar G/M/C checksum plus existence on Horizon or RPC (never echoes a pasted secret key) |
| `POST /keys` · `GET /me` | Create and inspect stateless test keys |
| `GET /webhooks/secret` · `POST /webhooks/test` | Per-key `whsec_` secret and signed sample deliveries (up to 3 attempts, SSRF protection) |
| `POST /ramp/orders` · `GET /ramp/orders/{id}` · `POST /ramp/orders/{id}/simulate-deposit` · `GET /ramp/evidence` | Test on-ramp: simulated SPEI deposit, real testnet settlement, public evidence |
| `POST /payments` · `GET /payments/{id}` · `POST /claims` · `GET /claims/{id}` | Real testnet payments and claimable balances, idempotent, capped per movement |
| `GET /evidence` | Every ramp settlement, payment and claimable balance from our account, classified from Horizon (`counts`, `truncated`). Added on December 6, 2026; live in production |

Reproduce (read-only):

```bash
curl -s https://mongli-mou.vercel.app/api/v1/status
curl -s "https://mongli-mou.vercel.app/api/v1/quote?amount=500&to=USDC"
curl -s https://mongli-mou.vercel.app/api/v1/ramp/evidence
curl -s https://mongli-mou.vercel.app/.well-known/stellar.toml
curl -s "https://horizon-testnet.stellar.org/accounts/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K/operations?order=desc&limit=200&join=transactions"
```

## 2. Snapshot of real testnet transactions (December 5 original snapshot)

Source account (our testnet settlement account, declared in `stellar.toml`): `GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K` ([stellar.expert](https://stellar.expert/explorer/testnet/account/GDPGQODZV7HLCKH37QKAXSBFJOLICEZAGZ5ZHGLBRXWEOVRJZQGNAW2K)).

- Queried: 2026-12-06 03:36 UTC (December 5, 21:36 Mexico City), from Horizon testnet (full account history at that time: 50 operations) and `GET /api/v1/ramp/evidence` (18 settlements, `complete: true`). The team kept testing afterwards, so the live counts on `/evidencia` and Horizon are **higher** than this snapshot: read these numbers as "at least".
- How each row was classified: **Ramp** = text memo `mongli:onr_test_…` (settlement of a test order after a simulated SPEI deposit). **Payment** and **Claimable balance** = hash memo with the API's idempotency tag (`mgp…` for payments, `mgc…` for claims); the newer ones (9 of 20) also create the 1-XLM idempotency marker account in the same transaction (not counted as an amount).
- Counts in the snapshot: **at least 18 ramp settlements, 10 payments, 10 claimable balances = 38 transactions.** Not counted: the first transaction, which funded the account from Friendbot (`e7c860581e72…`).
- To our knowledge every transaction was created by the team while testing; there are no documented external users. Testnet assets have no value.
- **Testnet resets wipe history.** If SDF resets testnet, these links will stop resolving; this table is the record of what existed on this date.
- A newer machine-readable backup is kept in [`respaldos/evidence-2026-12-08.json`](respaldos/evidence-2026-12-08.json): the full `GET /api/v1/evidence?limit=200` response on December 8, 2026 with **51 transactions** (23 ramp settlements, 14 payments, 14 claimable balances), each with its hash. The table below is the December 5 snapshot and is a minimum.

| # | Date (UTC) | Type | Amount (testnet) | To | Transaction hash (stellar.expert) |
|---:|---|---|---:|---|---|
| 1 | 2026-12-05 16:16:18 | Ramp (test on-ramp) (memo `mongli:onr_test_kwivw8mdpj9i`) | 50 XLM | `GBHV…LT7T` | [`d8542e6d726cd19c83d86b74de7380a7e111fda3a8e28ac1fa147a3c599a372f`](https://stellar.expert/explorer/testnet/tx/d8542e6d726cd19c83d86b74de7380a7e111fda3a8e28ac1fa147a3c599a372f) |
| 2 | 2026-12-05 16:16:58 | Ramp (test on-ramp) (memo `mongli:onr_test_j4exbi652rms`) | 50 XLM | `GBHV…LT7T` | [`d400874d08357e9a4b65cac504c2b986a2a6cd659be03b2c531658d869caf2fc`](https://stellar.expert/explorer/testnet/tx/d400874d08357e9a4b65cac504c2b986a2a6cd659be03b2c531658d869caf2fc) |
| 3 | 2026-12-05 16:17:13 | Ramp (test on-ramp) (memo `mongli:onr_test_6qsfbsfbwynm`) | 10.03 USDC | `GBKS…IFF5` | [`a6c15cdbc23f33ed7ba247f66b9f47c025e515cddb011c205ace8e5df69fd96b`](https://stellar.expert/explorer/testnet/tx/a6c15cdbc23f33ed7ba247f66b9f47c025e515cddb011c205ace8e5df69fd96b) |
| 4 | 2026-12-05 16:24:43 | Ramp (test on-ramp) (memo `mongli:onr_test_rwib47jvga6e`) | 25 USDC | `GBKS…IFF5` | [`98e3a0c253d65d820bc03a5939519632a47732a83ad3a612b5a14fd5cc954e36`](https://stellar.expert/explorer/testnet/tx/98e3a0c253d65d820bc03a5939519632a47732a83ad3a612b5a14fd5cc954e36) |
| 5 | 2026-12-05 16:26:33 | Ramp (test on-ramp) (memo `mongli:onr_test_s7sbhh9sai7n`) | 50 XLM | `GBHV…LT7T` | [`765b82bea494c2fa92098bb5afe836454196a01a74c2fbe3790fba22dd1995a8`](https://stellar.expert/explorer/testnet/tx/765b82bea494c2fa92098bb5afe836454196a01a74c2fbe3790fba22dd1995a8) |
| 6 | 2026-12-05 16:39:08 | Ramp (test on-ramp) (memo `mongli:onr_test_2dppgj8yqhsf`) | 50 XLM | `GASS…GPOF` | [`2427c9868763a4cd6bc3d0ce385e48e61a1f838073b892db75cec289d9bda8db`](https://stellar.expert/explorer/testnet/tx/2427c9868763a4cd6bc3d0ce385e48e61a1f838073b892db75cec289d9bda8db) |
| 7 | 2026-12-05 16:47:18 | Ramp (test on-ramp) (memo `mongli:onr_test_qsi977sa444r`) | 50 XLM | `GDP3…OAOY` | [`682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759`](https://stellar.expert/explorer/testnet/tx/682e2be743734cb8338c84db8a1a93f877fa8af3baefbd37631b8106baf41759) |
| 8 | 2026-12-05 16:49:28 | Ramp (test on-ramp) (memo `mongli:onr_test_aqgdrf2b7zqf`) | 10.03 USDC | `GBBN…RYXQ` | [`5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310`](https://stellar.expert/explorer/testnet/tx/5ac9daa15bea2fe47e97f65ccf185f469c6d4177f6c0a929142515d5385a0310) |
| 9 | 2026-12-05 16:58:38 | Ramp (test on-ramp) (memo `mongli:onr_test_a5hzw8cew4v9`) | 50 XLM | `GDP3…OAOY` | [`bfcef6ef6d1925782c6fefd9e9465cdf5fad1f3bcf46b9cb95e977ce552339d2`](https://stellar.expert/explorer/testnet/tx/bfcef6ef6d1925782c6fefd9e9465cdf5fad1f3bcf46b9cb95e977ce552339d2) |
| 10 | 2026-12-05 17:00:13 | Ramp (test on-ramp) (memo `mongli:onr_test_2hzmz8te6hux`) | 50 XLM | `GDP3…OAOY` | [`4fb6f0170fdf00f5ffc8faad7c92edc060b19aaf54fad9b72577838441ffa6e6`](https://stellar.expert/explorer/testnet/tx/4fb6f0170fdf00f5ffc8faad7c92edc060b19aaf54fad9b72577838441ffa6e6) |
| 11 | 2026-12-05 17:00:48 | Ramp (test on-ramp) (memo `mongli:onr_test_f32h5dabpu4m`) | 50 XLM | `GDP3…OAOY` | [`cc26a36a17c638c84c31aa34efc7d942e98ee7ba2ce1e0adfea8044a21926e32`](https://stellar.expert/explorer/testnet/tx/cc26a36a17c638c84c31aa34efc7d942e98ee7ba2ce1e0adfea8044a21926e32) |
| 12 | 2026-12-05 17:04:38 | Ramp (test on-ramp) (memo `mongli:onr_test_n35bk42baq4t`) | 50 XLM | `GAV7…QMAP` | [`96b5442bf724634a5ab8149a649671f1eda82303435bd1766cf364fededbf1b4`](https://stellar.expert/explorer/testnet/tx/96b5442bf724634a5ab8149a649671f1eda82303435bd1766cf364fededbf1b4) |
| 13 | 2026-12-05 17:05:33 | Ramp (test on-ramp) (memo `mongli:onr_test_7iyv7x4fvc4t`) | 50 XLM | `GAV7…QMAP` | [`f716d94244ea4650d2a10d71d1627ad236c789cf44858f3e141e368fe5d4367c`](https://stellar.expert/explorer/testnet/tx/f716d94244ea4650d2a10d71d1627ad236c789cf44858f3e141e368fe5d4367c) |
| 14 | 2026-12-05 17:47:28 | Ramp (test on-ramp) (memo `mongli:onr_test_nd5i4pbdzy7r`) | 50 XLM | `GCLY…36WE` | [`aa0e9b884a0434534e117cbad625d1b728eb949d786498380721de7ef940c4d1`](https://stellar.expert/explorer/testnet/tx/aa0e9b884a0434534e117cbad625d1b728eb949d786498380721de7ef940c4d1) |
| 15 | 2026-12-05 17:56:18 | Ramp (test on-ramp) (memo `mongli:onr_test_hhck9ri25rbr`) | 50 XLM | `GDP3…OAOY` | [`50fdd7f3bbdd83e37947640d362722b1b049f0d4d5ab9568fe6426c06557aeaa`](https://stellar.expert/explorer/testnet/tx/50fdd7f3bbdd83e37947640d362722b1b049f0d4d5ab9568fe6426c06557aeaa) |
| 16 | 2026-12-06 01:33:03 | Ramp (test on-ramp) (memo `mongli:onr_test_q68q8tcn6mpm`) | 43.6119 XLM | `GD3S…VBE7` | [`31fef96daab7bfd8bf3f7e61f727a85edd83c83b99de436300885549c2af7cf8`](https://stellar.expert/explorer/testnet/tx/31fef96daab7bfd8bf3f7e61f727a85edd83c83b99de436300885549c2af7cf8) |
| 17 | 2026-12-06 01:37:18 | Payment | 1 XLM | `GDWE…SN5I` | [`d8e2437d85ce5ba1416d0ee7a091ac2f670e05916e95e6ecd68b3b4d9604a794`](https://stellar.expert/explorer/testnet/tx/d8e2437d85ce5ba1416d0ee7a091ac2f670e05916e95e6ecd68b3b4d9604a794) |
| 18 | 2026-12-06 01:37:23 | Claimable balance | 1 XLM | `GDWE…SN5I` | [`02110fa0fa40868dd645a1dbcb71737c687c390137be2b3b10ecb69843facd2a`](https://stellar.expert/explorer/testnet/tx/02110fa0fa40868dd645a1dbcb71737c687c390137be2b3b10ecb69843facd2a) |
| 19 | 2026-12-06 01:38:13 | Payment | 2.5 XLM | `GC3P…WDJZ` | [`023bcc03a700ddee99ea1a23419a0f667c58aed7d545cc0ab1ceee85d14a1ac5`](https://stellar.expert/explorer/testnet/tx/023bcc03a700ddee99ea1a23419a0f667c58aed7d545cc0ab1ceee85d14a1ac5) |
| 20 | 2026-12-06 01:38:18 | Claimable balance | 1 XLM | `GC3P…WDJZ` | [`7910ec583c1fc3f08526daf57b66b9b36c6591bb9abceb039e667a8549e023d9`](https://stellar.expert/explorer/testnet/tx/7910ec583c1fc3f08526daf57b66b9b36c6591bb9abceb039e667a8549e023d9) |
| 21 | 2026-12-06 01:46:58 | Payment | 1 XLM | `GBPQ…F7QK` | [`3f7cdf586930a1719208bb7e6929c52ab8072553c7ebfb58918130b401feec0c`](https://stellar.expert/explorer/testnet/tx/3f7cdf586930a1719208bb7e6929c52ab8072553c7ebfb58918130b401feec0c) |
| 22 | 2026-12-06 01:47:03 | Claimable balance | 1 XLM | `GBPQ…F7QK` | [`f6fe4bf7a211adae19fdd97805fe33b2feaeeaf5eaa07b3600de52201865ea49`](https://stellar.expert/explorer/testnet/tx/f6fe4bf7a211adae19fdd97805fe33b2feaeeaf5eaa07b3600de52201865ea49) |
| 23 | 2026-12-06 01:50:28 | Payment | 0.1 XLM | `GCTB…CWT5` | [`873a37ba6b765aaebb9d5a51c9c3f9b82a769d75b85f4c11ba5753382335c55c`](https://stellar.expert/explorer/testnet/tx/873a37ba6b765aaebb9d5a51c9c3f9b82a769d75b85f4c11ba5753382335c55c) |
| 24 | 2026-12-06 01:50:38 | Claimable balance | 0.2 XLM | `GCTB…CWT5` | [`ffbaa467fd7705991b535575e829d399841213c44e788928a30b83d81f0720a0`](https://stellar.expert/explorer/testnet/tx/ffbaa467fd7705991b535575e829d399841213c44e788928a30b83d81f0720a0) |
| 25 | 2026-12-06 01:51:38 | Claimable balance | 0.2 XLM | `GCTB…CWT5` | [`3c761f6e22194c14283a473812743ca9dfb1a93b30eb8458906c82aca1b205e3`](https://stellar.expert/explorer/testnet/tx/3c761f6e22194c14283a473812743ca9dfb1a93b30eb8458906c82aca1b205e3) |
| 26 | 2026-12-06 01:51:43 | Payment | 0.2 XLM | `GCTB…CWT5` | [`589d4d2a7d282b46fd89c0eeb79592e0dbbb21ae8db72e956c8b44e2effb7f68`](https://stellar.expert/explorer/testnet/tx/589d4d2a7d282b46fd89c0eeb79592e0dbbb21ae8db72e956c8b44e2effb7f68) |
| 27 | 2026-12-06 01:51:48 | Claimable balance | 0.1 USDC | `GCTB…CWT5` | [`7886196e65f6cd8e629a79ea50f3b5a98763f96721deaa60f13da082aaa6f8f8`](https://stellar.expert/explorer/testnet/tx/7886196e65f6cd8e629a79ea50f3b5a98763f96721deaa60f13da082aaa6f8f8) |
| 28 | 2026-12-06 02:17:03 | Payment | 1 XLM | `GBIR…JKHN` | [`13ee7c6b63f13046e90e372a3e9012215293f72060e3fec742ddc980cd0960c9`](https://stellar.expert/explorer/testnet/tx/13ee7c6b63f13046e90e372a3e9012215293f72060e3fec742ddc980cd0960c9) |
| 29 | 2026-12-06 02:17:08 | Claimable balance | 1 XLM | `GBIR…JKHN` | [`5af626cc12765fc4ac81212d6ec98adb9a373e4ef1c5ae761a2a5227999edb18`](https://stellar.expert/explorer/testnet/tx/5af626cc12765fc4ac81212d6ec98adb9a373e4ef1c5ae761a2a5227999edb18) |
| 30 | 2026-12-06 02:20:08 | Payment | 1 XLM | `GBCM…2ZFY` | [`53e28b92ac22757c54ac211b5f16e9316365d648760c00a9dede543cdbc96db2`](https://stellar.expert/explorer/testnet/tx/53e28b92ac22757c54ac211b5f16e9316365d648760c00a9dede543cdbc96db2) |
| 31 | 2026-12-06 02:20:13 | Claimable balance | 1 XLM | `GBCM…2ZFY` | [`39f34d99c723cb9895c0251d7bcd1da4c4b9e87bcc56ec7ca4d14b5881312d22`](https://stellar.expert/explorer/testnet/tx/39f34d99c723cb9895c0251d7bcd1da4c4b9e87bcc56ec7ca4d14b5881312d22) |
| 32 | 2026-12-06 03:24:33 | Ramp (test on-ramp) (memo `mongli:onr_test_n4qq2n2nhf3h`) | 50 XLM | `GBJD…R7NF` | [`cfc660ef5ee25b99328da09823439156b824f25d3454614dcbc2f96912aadab6`](https://stellar.expert/explorer/testnet/tx/cfc660ef5ee25b99328da09823439156b824f25d3454614dcbc2f96912aadab6) |
| 33 | 2026-12-06 03:24:48 | Payment | 1 XLM | `GCEC…STDH` | [`d9f9c486ebf8fab166cce046578e3fe0bcc9c15ed6aae47960bda579a10df66a`](https://stellar.expert/explorer/testnet/tx/d9f9c486ebf8fab166cce046578e3fe0bcc9c15ed6aae47960bda579a10df66a) |
| 34 | 2026-12-06 03:24:53 | Payment | 2 XLM | `GBJD…R7NF` | [`fc11d52eec9cafa0372f16369832ee5505ade8f0e27e0506e0c25457aeeb84f2`](https://stellar.expert/explorer/testnet/tx/fc11d52eec9cafa0372f16369832ee5505ade8f0e27e0506e0c25457aeeb84f2) |
| 35 | 2026-12-06 03:24:58 | Claimable balance | 1 XLM | `GCEC…STDH` | [`fc1c25b8e7f27f7043b621c319130d6fd8e823cba278c971a3acc43e3456838d`](https://stellar.expert/explorer/testnet/tx/fc1c25b8e7f27f7043b621c319130d6fd8e823cba278c971a3acc43e3456838d) |
| 36 | 2026-12-06 03:25:03 | Claimable balance | 1.5 XLM | `GBJD…R7NF` | [`e0dd5d254affd966f6ef7e2376428020ad162281ec0df3c6742b60ac88068851`](https://stellar.expert/explorer/testnet/tx/e0dd5d254affd966f6ef7e2376428020ad162281ec0df3c6742b60ac88068851) |
| 37 | 2026-12-06 03:25:08 | Ramp (test on-ramp) (memo `mongli:onr_test_hkt95mfjmbp9`) | 50 XLM | `GCEC…STDH` | [`c3878f0f526110e1ac7fbff42300ce1ce871a82ebb7d9e3e80666c0f4efbef6b`](https://stellar.expert/explorer/testnet/tx/c3878f0f526110e1ac7fbff42300ce1ce871a82ebb7d9e3e80666c0f4efbef6b) |
| 38 | 2026-12-06 03:25:13 | Payment | 0.5 XLM | `GCEC…STDH` | [`95e7c7b3d5b4f2eeb6bc00fdcefa4dac9804288491377555aa9dcd29ba2d23b2`](https://stellar.expert/explorer/testnet/tx/95e7c7b3d5b4f2eeb6bc00fdcefa4dac9804288491377555aa9dcd29ba2d23b2) |

### 2.1 Quickstart dry run (December 5, 2026, 11:17 p.m. Mexico City time)

The six steps on https://mongli-mou.vercel.app/en#quickstart were run exactly as written against production, using Stellar CLI 30.0.1 for the account and the USDC trustline (Option A). Total time: 26 seconds of commands.

| Step | Result |
|---|---|
| 1 · Test API keys | `sk_test` / `pk_test` issued |
| 2 · `stellar keys generate … --fund` | Testnet account created and funded by Friendbot |
| 3 · `stellar tx new change-trust … --line "USDC:<issuer>"` | Trustline to Circle's test USDC added |
| 4 · Live quote | USD/MXN and Horizon DEX price returned |
| 5 · Ramp order + simulated SPEI | `completed`; 10.03 test USDC delivered on testnet: https://stellar.expert/explorer/testnet/tx/40214e3aa08742a2f27d1e15b181a570eb56a9b7fc84039acbf22aefbe1299a1 (repeating simulate-deposit returned the same hash, `reused: true`) |
| 6 · Payment and claimable balance | Payment `completed`: https://stellar.expert/explorer/testnet/tx/15e3dd30968f2c9c498b88e08446d2fd0609d21beacc489de53ad23b86c32e24 · Claim `pending`: https://stellar.expert/explorer/testnet/tx/f687034a098bf3625617400d62e2b8e71d4e8c4bf3d3e2a0d0f5a54bdc0d5adb |

## 3. Code and tests (public repo: https://github.com/ALFA117/mongli-mou; test row updated December 7, 2026)

| What | Where | Result (December 5, 2026, unless another date is given; the tests row is from December 7, 2026) |
|---|---|---|
| Unit and API tests (validators, quotes, HTTP layer, keys, webhooks, test on-ramp, settlement, payments, claims, SDK) | `tests/*.test.ts` | `pnpm exec tsx --test tests/*.test.ts` → **331/331 pass** on December 6, 2026 and **346/346 pass** on December 7, 2026 (stated as "330+" elsewhere) |
| Database schema: double-entry ledger (deferred zero-sum trigger, immutable entries), idempotency keys, `ramp_orders` state machine, hash-chained audit log, RLS, least-privilege `mongli_api` role | `supabase/migrations/`, `docs/BASE-DE-DATOS.md` | `node scripts/test-db.mjs` → **40/40 pass** (Postgres in memory via PGlite). **Not deployed**: the live API is stateless |
| TypeScript SDK `@mongli-mou/sdk` 0.2.0 (Apache-2.0) | `packages/mongli-js` | In the repo; **not published on npm** |
| Passkey wallet code | `src/lib/passkey/*`, `src/components/live/PasskeyWallet.tsx` | Runs on testnet from `/wallets` |
| License and CI | `LICENSE` (Apache-2.0), `.github/workflows/ci.yml` | Public at https://github.com/ALFA117/mongli-mou; the CI workflow passed on `main` (run 47925041191, December 7, 2026) |
| Architecture | `docs/ARCHITECTURE.md`, `docs/PLAN.md` | Docs |

## 4. What does **not** exist yet (be explicit with reviewers)

- No ramp provider: the peso deposit is simulated and the test on-ramp settles from our own testnet account. Etherfuse is not connected.
- No database in production: orders live in a signed token, nothing is persisted, test keys cannot be revoked before they expire.
- No server-side fee sponsor: passkey wallet fees come from a throwaway browser account.
- Outbound webhooks have no persisted retries: each event gets up to 3 attempts in about 15 seconds inside the request. The only ramp event is `ramp.order.completed` from our own test settlement; Etherfuse-driven `ramp.order.*` events with persisted retries are part of Deliverable 1.
- `@mongli-mou/sdk` is not on npm.
- No users or pilot sessions yet; no chapter contributions yet.
- No mainnet transactions and no custom Soroban contracts.
- Video walkthrough: to be filled by the team.
- AI assistance: most code and docs were drafted with Claude (Anthropic) via Claude Code. Human review status: to be filled by the team.

## 5. Evidence the sprint will produce

| Deliverable | Evidence | Where a reviewer checks it | Target |
|---|---|---|---|
| D1 · Etherfuse sandbox on-ramp | Completed **Etherfuse sandbox** orders with their delivery transaction. The delivery comes from an Etherfuse sandbox account, **not** from `GDPGQ…NAW2K`, and each row shows the Etherfuse order ID, so they cannot be confused with the 18 self-settled orders in §2 | `https://mongli-mou.vercel.app/evidencia` (separate section) → `https://stellar.expert/explorer/testnet/tx/<hash>` | ≥ 20 orders |
| D1 | External developers completing an order from the quickstart | Closing report: GitHub handle (with consent) + order ID + hash | ≥ 2 developers |
| D1 | Idempotency and webhook-signature tests | CI in the public repo | Pass |
| D1 | Demo video | Link in the repo README | 2 minutes |
| D2 · Passkey + sponsor module | Module source, tagged release, example app | https://github.com/ALFA117/mongli-mou (+ npm page if published) | Release tag |
| D2 | Sponsored wallet deployments and transactions | Sponsor account history on `https://stellar.expert/explorer/testnet/account/<sponsor G address>`; count on `/evidencia` | ≥ 30 wallets (≥ 5 by pilot users outside the team), ≥ 30 sponsored tx |
| D3 · Persistence and reconciliation | Every sprint order in the ledger matched to its on-chain delivery | `/evidencia` + published SQL query | 100 % matched; 0 unmatched between ledger and Horizon |
| D3 | Uptime history (5-minute probes from a GitHub Actions schedule) | `https://mongli-mou.vercel.app/estado` | ≥ 14 days of data |
| D3 | Database tests on a real Postgres service + race test | Repo Actions tab | Green |
| D3 | Pilot | `docs/pilot/summary.md` (anonymized, with consent) | 5 sessions |

## 6. Closing report template (end of sprint)

1. Dates, team, hours actually spent per deliverable.
2. Table of Etherfuse sandbox orders: Etherfuse order ID, MXN amount, asset delivered, delivery hash, time to completion.
3. Sponsor account address, number of wallets and sponsored transactions (team vs pilot users), total testnet fees sponsored.
4. Reconciliation output: orders matched, orders unmatched (must be 0), ledger check per asset.
5. Uptime percentage and incidents.
6. Pilot findings and what changed because of them.
7. What did not get done and why.
