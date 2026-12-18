/*
 * Six-step money-flow quickstart for reviewers (English). Rendered on /en#quickstart and linked from
 * /desarrolladores. Every command was run against the API as written; keep it in sync with the
 * route handlers in src/app/api/v1 (field names, headers) and with the caps in src/lib/server.
 */

import { PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";

export const API_BASE = "https://mongli-mou.vercel.app";

export const STELLAR_LAB_CREATE = "https://lab.stellar.org/account/create";
export const STELLAR_LAB_BUILD = "https://lab.stellar.org/transaction/build";

export type QuickStep = {
  id: string;
  title: string;
  /** Short explanation, plain text. */
  body: string;
  code: string;
  /** Optional link shown under the step (Stellar Lab, a page of the site…). */
  link?: { href: string; label: string };
  optional?: true;
};

const PAY_AMOUNT = "5";
const CLAIM_AMOUNT = "2";

export const QUICKSTART: QuickStep[] = [
  {
    id: "qs-keys",
    title: "Create test API keys",
    body: "Stateless sk_test / pk_test keys, HMAC-signed, valid for 30 days. No sign-up. Keep the sk_test on your machine: it is only needed for payments and claims (step 6). Every block below copies and runs as-is in bash or zsh (it uses python3 to read the JSON); the limit is 5 keys per hour per IP.",
    code: `KEYS=$(curl -s -X POST ${API_BASE}/api/v1/keys)
echo "$KEYS"   # {"secretKey":"sk_test_…","publishableKey":"pk_test_…", …}

export MONGLI_SK=$(echo "$KEYS" | python3 -c 'import json,sys; print(json.load(sys.stdin)["secretKey"])')`,
  },
  {
    id: "qs-account",
    title: "Create and fund a Stellar testnet account",
    body: "Any G… account on testnet works. With the Stellar CLI it is one command; without it, create a keypair in Stellar Lab (pick Testnet in the network menu) and fund it with Friendbot.",
    code: `# Option A: Stellar CLI
stellar keys generate reviewer --network testnet --fund
export DEST="$(stellar keys address reviewer)"

# Option B (no CLI): create a keypair in Stellar Lab (Testnet), then
# uncomment these two lines and paste your public key:
# export DEST="G…"
# curl -s "https://friendbot.stellar.org?addr=$DEST" > /dev/null && echo funded

echo "DEST=$DEST"   # must print your G… address before you continue`,
    link: { href: STELLAR_LAB_CREATE, label: "Stellar Lab: create a testnet account" },
  },
  {
    id: "qs-trustline",
    title: "Optional: add a trustline to test USDC",
    body: `Only needed to receive Circle's test USDC. Without it, the ramp settles in test XLM (and says so in the response) and step 6 uses XLM. Issuer: ${TESTNET_USDC_ISSUER}.`,
    code: `# Option A: Stellar CLI
stellar tx new change-trust --source-account reviewer --network testnet \\
  --line "USDC:${TESTNET_USDC_ISSUER}"

# Option B: Stellar Lab → Build transaction → operation "Change Trust",
# asset USDC, issuer ${TESTNET_USDC_ISSUER}`,
    link: { href: STELLAR_LAB_BUILD, label: "Stellar Lab: build a testnet transaction" },
    optional: true,
  },
  {
    id: "qs-quote",
    title: "Get a live quote",
    body: "Real public USD/MXN rate and the Stellar mainnet DEX price via Horizon path finding (read-only). No key needed.",
    code: `curl -s "${API_BASE}/api/v1/quote?amount=200&to=USDC"`,
  },
  {
    id: "qs-ramp",
    title: "Create a ramp order, simulate the SPEI, read the order",
    body: `The SPEI deposit is SIMULATED (the CLABE and reference are demo data; no pesos move). After simulate-deposit the server sends a REAL Stellar testnet payment to your account with memo mongli:<order id>, capped at ${SETTLEMENT_CAPS.USDC} test USDC or ${SETTLEMENT_CAPS.XLM} test XLM per order. Repeating simulate-deposit never pays twice.`,
    code: `ORDER=$(curl -s -X POST ${API_BASE}/api/v1/ramp/orders \\
  -H "Content-Type: application/json" \\
  -d "{\\"amountMxn\\":200,\\"asset\\":\\"USDC\\",\\"destination\\":\\"$DEST\\"}")
echo "$ORDER"   # "id":"onr_test_…", "token":"ord_…", demo CLABE and reference

export ORDER_ID=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
export ORDER_TOKEN=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')

curl -s -X POST "${API_BASE}/api/v1/ramp/orders/$ORDER_ID/simulate-deposit" \\
  -H "X-Order-Token: $ORDER_TOKEN"
# → "status":"completed" with settlement.hash and settlement.explorerUrl

curl -s "${API_BASE}/api/v1/ramp/orders/$ORDER_ID" -H "X-Order-Token: $ORDER_TOKEN"`,
    link: { href: "/evidencia", label: "Your settlement appears on /evidencia" },
  },
  {
    id: "qs-payments",
    title: "Send a payment and a claimable balance",
    body: `Real test XLM on Stellar testnet from our public account. Both need your sk_test and an Idempotency-Key (any string you choose, scoped to your app): retrying with the same key returns the same transaction instead of paying twice. Caps: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC per movement. Open the claim's claimPage (/reclamar/clm_…) to see its live status.`,
    code: `curl -s -X POST ${API_BASE}/api/v1/payments \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Idempotency-Key: review-pay-1" \\
  -H "Content-Type: application/json" \\
  -d "{\\"destination\\":\\"$DEST\\",\\"asset\\":\\"XLM\\",\\"amount\\":\\"${PAY_AMOUNT}\\"}"
# → "id":"pay_…", "hash", "explorerUrl". Run it again: same id, nothing is paid twice.

curl -s -X POST ${API_BASE}/api/v1/claims \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Idempotency-Key: review-claim-1" \\
  -H "Content-Type: application/json" \\
  -d "{\\"destination\\":\\"$DEST\\",\\"asset\\":\\"XLM\\",\\"amount\\":\\"${CLAIM_AMOUNT}\\",\\"expiresInDays\\":7}"
# → "id":"clm_…", "claimPage":"/reclamar/clm_…"`,
    link: { href: "/desarrolladores#pagos-testnet-guia", label: "Full payments reference" },
  },
];
