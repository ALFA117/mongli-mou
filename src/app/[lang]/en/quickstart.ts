/*
 * Inicio rápido de seis pasos (flujo de dinero), en inglés y en español. Se muestra en /en#quickstart (revisores,
 * solo inglés) y en /desarrolladores/inicio-rapido (los dos idiomas). Cada comando se corrió contra la API tal como
 * está escrito: los comandos y los nombres de variables son los mismos en los dos idiomas; solo cambian los textos y
 * los comentarios. El zsh de fábrica de macOS no acepta comentarios al pegar: van en su propia línea, sin apóstrofos,
 * paréntesis ni llaves, para que ahí solo salga «command not found: #» (tests/quickstart.test.ts lo revisa). Mantenerlo al día con src/app/api/v1 (campos, encabezados) y con los topes de src/lib/server.
 */

import { KEYS_PER_HOUR_PER_IP } from "@/lib/server/apikeys";
import { ORDERS_PER_HOUR_PER_IP, SETTLEMENTS_PER_HOUR_PER_IP, WALLETS_PER_HOUR_PER_IP } from "@/lib/server/orders";
import { MOVEMENTS_PER_HOUR_PER_APP, PAYMENT_CAPS } from "@/lib/server/payments";
import { walletProofText } from "@/lib/ramp-wallet";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";
import type { Lang } from "@/lib/i18n";

export const API_BASE = "https://mongli-mou.vercel.app";

export const STELLAR_LAB_CREATE = "https://lab.stellar.org/account/create";

export type QuickStep = {
  id: string;
  /** Etiqueta corta de la pestaña. */
  tab: string;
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

const T = {
  en: {
    keys: {
      tab: "Keys",
      title: "Create test API keys",
      body: `Stateless sk_test / pk_test keys, HMAC-signed, valid for 30 days. No sign-up. Keep the sk_test on your machine: USDC ramp orders (steps 3 and 5) and payments and claims (step 6) need it. Every block below copies and runs as-is in bash or zsh (it uses python3 to read the JSON; the first line only lets zsh accept comments); the limit is ${KEYS_PER_HOUR_PER_IP} keys per hour per IP.`,
    },
    account: {
      tab: "Account",
      title: "Create and fund a Stellar testnet account",
      body: "Any G… account on testnet works. With the Stellar CLI it is one command; without it, create a keypair in Stellar Lab (pick Testnet in the network menu) and fund it with Friendbot.",
      a: "# Option A: Stellar CLI",
      b: "# Option B, without the CLI: create a keypair in Stellar Lab on Testnet,\n# then uncomment these two lines and paste your public key:",
      check: "# This must print your G… address before you continue",
      link: "Stellar Lab: create a testnet account",
    },
    trust: {
      tab: "USDC wallet",
      title: "Optional: get the wallet ready for USDC from Etherfuse",
      body: "The Etherfuse sandbox delivers test USDC only to registered wallets that have a trustline to Circle's test USDC. With the Stellar CLI (it signs a short text, SEP-53, to prove the wallet is yours; the secret key never leaves your machine) this block does both. Without the CLI, skip it: step 5 then asks for test XLM. Or use /rampas, which creates and registers a test wallet for you.",
      a: "# Stellar CLI only: trustline to the test USDC from Circle",
      b: "# Register the wallet so the Etherfuse sandbox can deliver to it",
      c: `# → "registered":true. Step 5 will ask for USDC`,
      link: "Or do it in the browser, on /rampas",
    },
    quote: {
      tab: "Quote",
      title: "Get a live quote",
      body: "Real public USD/MXN rate and the Stellar mainnet DEX price via Horizon path finding (read-only). No key needed.",
    },
    ramp: {
      tab: "Ramp order",
      title: "Create a ramp order, simulate the SPEI, read the order",
      body: `The SPEI deposit is SIMULATED (no pesos move); the delivery is a REAL Stellar testnet transaction. If you did step 3, the order is in USDC: the Etherfuse sandbox quotes it, processes it and delivers the USDC in about 2 minutes (50 to 500 MXN per order). If you skipped it, the order is in XLM and our own testnet account pays right away, up to ${SETTLEMENT_CAPS.XLM} test XLM. Repeating simulate-deposit never pays twice.`,
      c0: "# Amount in MXN: a random one avoids clashing with another waiting order.\n# Repeating the request with the same key returns the same order, never a second one",
      c1: `# → "id":"onr_test_…", "provider", "token":"ord_…"`,
      c2: `# → "status":"sending" for USDC from Etherfuse, "completed" for XLM`,
      c3: "# Read the order until it is delivered",
      c4: `# → "status":"completed" with settlement.hash and settlement.explorerUrl`,
      link: "Your settlement appears on /evidencia",
    },
    pay: {
      tab: "Payments",
      title: "Send a payment and a claimable balance",
      body: `Real test XLM on Stellar testnet from our public account. Both need your sk_test and an Idempotency-Key (any string you choose, scoped to your app): retrying with the same key returns the same transaction instead of paying twice. Caps: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC per movement. Open the claim's claimPage (/reclamar/clm_…) to see its live status.`,
      k1: "review-pay-1",
      k2: "review-claim-1",
      c1: `# → "id":"pay_…", "hash", "explorerUrl". Run it again: same id, nothing is paid twice.`,
      c2: `# → "id":"clm_…", "claimPage":"/reclamar/clm_…"`,
      link: "Full payments reference",
    },
    name: "reviewer",
  },
  es: {
    keys: {
      tab: "Llaves",
      title: "Crea llaves de prueba",
      body: `Llaves sk_test / pk_test sin base de datos, firmadas con HMAC, válidas 30 días. Sin registro. Guarda la sk_test en tu máquina: la piden las órdenes de rampa en USDC (pasos 3 y 5) y los pagos y saldos reclamables (paso 6). Cada bloque se copia y corre tal cual en bash o zsh (usa python3 para leer el JSON; la primera línea solo hace que zsh acepte comentarios); el límite es de ${KEYS_PER_HOUR_PER_IP} llaves por hora por IP.`,
    },
    account: {
      tab: "Cuenta",
      title: "Crea y fondea una cuenta de la testnet de Stellar",
      body: "Sirve cualquier cuenta G… de testnet. Con la CLI de Stellar es un comando; sin ella, crea un par de llaves en Stellar Lab (elige Testnet en el menú de red) y fondéala con Friendbot.",
      a: "# Opción A: CLI de Stellar",
      b: "# Opción B, sin la CLI: crea un par de llaves en Stellar Lab, en Testnet,\n# quita el # de estas dos líneas y pega tu llave pública:",
      check: "# Esto debe mostrar tu dirección G… antes de seguir",
      link: "Stellar Lab: crear una cuenta de testnet",
    },
    trust: {
      tab: "Wallet USDC",
      title: "Opcional: prepara la wallet para recibir USDC de Etherfuse",
      body: "El sandbox de Etherfuse entrega USDC de prueba solo a wallets registradas y con trustline al USDC de prueba de Circle. Con la CLI de Stellar (firma un texto corto, SEP-53, para probar que la wallet es tuya; la llave secreta no sale de tu máquina) este bloque hace las dos cosas. Sin la CLI, sáltalo: el paso 5 pide XLM de prueba. O usa /rampas, que te crea y registra una wallet de prueba.",
      a: "# Solo con la CLI de Stellar: trustline al USDC de prueba de Circle",
      b: "# Registra la wallet para que el sandbox de Etherfuse le pueda entregar",
      c: `# → "registered":true. El paso 5 pedirá USDC`,
      link: "O hazlo en el navegador, en /rampas",
    },
    quote: {
      tab: "Cotización",
      title: "Pide una cotización en vivo",
      body: "Tipo de cambio USD/MXN público real y precio del DEX de Stellar mainnet con path finding de Horizon (solo lectura). No necesita llave.",
    },
    ramp: {
      tab: "Orden de rampa",
      title: "Crea una orden de rampa, simula el SPEI y lee la orden",
      body: `El depósito SPEI es SIMULADO (no se mueven pesos); la entrega es una transacción REAL en la testnet de Stellar. Si hiciste el paso 3, la orden es en USDC: el sandbox de Etherfuse la cotiza, la procesa y entrega el USDC en unos 2 minutos (de 50 a 500 MXN por orden). Si lo saltaste, la orden es en XLM y paga enseguida nuestra cuenta de testnet, hasta ${SETTLEMENT_CAPS.XLM} XLM de prueba. Repetir simulate-deposit nunca paga dos veces.`,
      c0: "# Monto en MXN: uno al azar evita chocar con otra orden en espera.\n# Repetir la petición con la misma llave devuelve la misma orden, nunca otra",
      c1: `# → "id":"onr_test_…", "provider", "token":"ord_…"`,
      c2: `# → "status":"sending" con USDC de Etherfuse, "completed" con XLM`,
      c3: "# Lee la orden hasta que se entregue",
      c4: `# → "status":"completed" con settlement.hash y settlement.explorerUrl`,
      link: "Tu liquidación aparece en /evidencia",
    },
    pay: {
      tab: "Pagos",
      title: "Manda un pago y un saldo reclamable",
      body: `XLM de prueba real en la testnet de Stellar desde nuestra cuenta pública. Los dos piden tu sk_test y una Idempotency-Key (el texto que quieras, por app): si reintentas con la misma llave recibes la misma transacción y no se paga dos veces. Topes: ${PAYMENT_CAPS.XLM} XLM / ${PAYMENT_CAPS.USDC} USDC por movimiento. Abre la claimPage del saldo (/reclamar/clm_…) para ver su estado en vivo.`,
      k1: "prueba-pago-1",
      k2: "prueba-reclamo-1",
      c1: `# → "id":"pay_…", "hash", "explorerUrl". Córrelo otra vez: mismo id, nada se paga dos veces.`,
      c2: `# → "id":"clm_…", "claimPage":"/reclamar/clm_…"`,
      link: "Referencia completa de pagos",
    },
    name: "prueba",
  },
};

export function quickstart(lang: Lang): QuickStep[] {
  const t = T[lang];
  const pre = lang === "es" ? "/es" : "";
  return [
    {
      id: "qs-keys",
      tab: t.keys.tab,
      title: t.keys.title,
      body: t.keys.body,
      code: `[ -n "$ZSH_VERSION" ] && setopt interactive_comments
KEYS=$(curl -s -X POST ${API_BASE}/api/v1/keys)
echo "$KEYS"

export MONGLI_SK=$(echo "$KEYS" | python3 -c 'import json,sys; print(json.load(sys.stdin)["secretKey"])')`,
    },
    {
      id: "qs-account",
      tab: t.account.tab,
      title: t.account.title,
      body: t.account.body,
      code: `${t.account.a}
stellar keys generate ${t.name} --network testnet --fund
export DEST="$(stellar keys address ${t.name})"

${t.account.b}
# export DEST="G…"
# curl -s "https://friendbot.stellar.org?addr=$DEST" > /dev/null && echo funded

${t.account.check}
echo "DEST=$DEST"`,
      link: { href: STELLAR_LAB_CREATE, label: t.account.link },
    },
    {
      id: "qs-trustline",
      tab: t.trust.tab,
      title: t.trust.title,
      body: t.trust.body,
      code: `${t.trust.a}
stellar tx new change-trust --source-account ${t.name} --network testnet \\
  --line "USDC:${TESTNET_USDC_ISSUER}"

${t.trust.b}
SIGNATURE=$(stellar message sign "${walletProofText("$DEST")}" --sign-with-key ${t.name})
WALLET=$(curl -s -X POST ${API_BASE}/api/v1/ramp/wallets \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Content-Type: application/json" \\
  -d "{\\"address\\":\\"$DEST\\",\\"signature\\":\\"$SIGNATURE\\"}")
echo "$WALLET"
echo "$WALLET" | grep -q '"registered":true' && export ASSET=USDC
${t.trust.c}`,
      link: { href: `${pre}/rampas`, label: t.trust.link },
      optional: true,
    },
    {
      id: "qs-quote",
      tab: t.quote.tab,
      title: t.quote.title,
      body: t.quote.body,
      code: `curl -s "${API_BASE}/api/v1/quote?amount=200&to=USDC"`,
    },
    {
      id: "qs-ramp",
      tab: t.ramp.tab,
      title: t.ramp.title,
      body: t.ramp.body,
      code: `${t.ramp.c0}
AMOUNT=$((100 + RANDOM % 400))
KEY=$(python3 -c 'import uuid; print(uuid.uuid4())')
ORDER=$(curl -s -X POST ${API_BASE}/api/v1/ramp/orders \\
  \${MONGLI_SK:+-H} \${MONGLI_SK:+"Authorization: Bearer $MONGLI_SK"} \\
  -H "Idempotency-Key: $KEY" \\
  -H "Content-Type: application/json" \\
  -d "{\\"amountMxn\\":$AMOUNT,\\"asset\\":\\"\${ASSET:-XLM}\\",\\"destination\\":\\"$DEST\\"}")
echo "$ORDER"
${t.ramp.c1}

export ORDER_ID=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
export ORDER_TOKEN=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')

curl -s -X POST "${API_BASE}/api/v1/ramp/orders/$ORDER_ID/simulate-deposit" \\
  -H "X-Order-Token: $ORDER_TOKEN"
${t.ramp.c2}

${t.ramp.c3}
while STATE=$(curl -s "${API_BASE}/api/v1/ramp/orders/$ORDER_ID" -H "X-Order-Token: $ORDER_TOKEN")
  echo "$STATE" | grep -qE '"status":"(sending|awaiting_deposit)"'; do sleep 5; done
echo "$STATE"
${t.ramp.c4}`,
      link: { href: `${pre}/evidencia`, label: t.ramp.link },
    },
    {
      id: "qs-payments",
      tab: t.pay.tab,
      title: t.pay.title,
      body: t.pay.body,
      code: `curl -s -X POST ${API_BASE}/api/v1/payments \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Idempotency-Key: ${t.pay.k1}" \\
  -H "Content-Type: application/json" \\
  -d "{\\"destination\\":\\"$DEST\\",\\"asset\\":\\"XLM\\",\\"amount\\":\\"${PAY_AMOUNT}\\"}"
${t.pay.c1}

curl -s -X POST ${API_BASE}/api/v1/claims \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Idempotency-Key: ${t.pay.k2}" \\
  -H "Content-Type: application/json" \\
  -d "{\\"destination\\":\\"$DEST\\",\\"asset\\":\\"XLM\\",\\"amount\\":\\"${CLAIM_AMOUNT}\\",\\"expiresInDays\\":7}"
${t.pay.c2}`,
      link: { href: `${pre}/desarrolladores#pagos-testnet-guia`, label: t.pay.link },
    },
  ];
}

/**
 * Aviso para talleres: toda la sala sale a internet con la misma IP y comparte los topes por hora. Los números salen de
 * las constantes del servidor. Usan llave el paso 3, el 5 en USDC y el 6.
 */
export function avisoTaller(lang: Lang): { titulo: string; intro: string; puntos: string[] } {
  return lang === "en"
    ? {
        titulo: "Running a workshop on one network?",
        intro: `Everyone on the same Wi-Fi usually shares one public IP, so the whole room shares these hourly limits: ${KEYS_PER_HOUR_PER_IP} new keys (step 1), ${WALLETS_PER_HOUR_PER_IP} wallet registrations (step 3), and in step 5 ${SETTLEMENTS_PER_HOUR_PER_IP} settled orders in XLM or ${ORDERS_PER_HOUR_PER_IP} in USDC.`,
        puntos: [
          `Work in teams: up to ${KEYS_PER_HOUR_PER_IP} teams per hour on one network, each with one key and one ramp order. Step 3, step 5 in USDC and step 6 need the key; step 5 in XLM does not.`,
          `Creating keys before the session does not raise the ramp limit: in XLM, step 5 still settles at most ${SETTLEMENTS_PER_HOUR_PER_IP} ramp orders per hour per network, even if every team already has a key. Extra teams with a key do step 3 to order in USDC; the others use another connection, such as a phone hotspot, or skip step 5: step 6 does not depend on it.`,
          `If you do create keys in advance, you get ${KEYS_PER_HOUR_PER_IP} per hour at most, and they last 30 days. Hand each team its own sk_test in private: never on the projector, in a group chat or in a repo.`,
          `Teammates sharing a key must each change the Idempotency-Key in step 6: reusing it with another destination answers 422. A key allows ${MOVEMENTS_PER_HOUR_PER_APP} payments and claims per hour.`,
          "If step 1 prints key_creation_limited, step 3 wallet_registration_limited, or step 5 settlement_limited, the room hit the limit: the response says how many minutes to wait. In step 1 you will also see a Python KeyError, because no key came back.",
        ],
      }
    : {
        titulo: "¿Vas a dar un taller con una sola red?",
        intro: `Quienes usan el mismo Wi-Fi casi siempre salen con la misma IP pública, así que toda la sala comparte estos topes por hora: ${KEYS_PER_HOUR_PER_IP} llaves nuevas (paso 1), ${WALLETS_PER_HOUR_PER_IP} registros de wallets (paso 3) y, en el paso 5, ${SETTLEMENTS_PER_HOUR_PER_IP} órdenes liquidadas en XLM o ${ORDERS_PER_HOUR_PER_IP} en USDC.`,
        puntos: [
          `Trabajen en equipos: hasta ${KEYS_PER_HOUR_PER_IP} equipos por hora en una red, cada uno con una llave y una orden de rampa. La piden el paso 3, el paso 5 en USDC y el paso 6; el paso 5 en XLM no.`,
          `Crear las llaves antes de la sesión no sube el tope de la rampa: en XLM, el paso 5 sigue liquidando a lo más ${SETTLEMENTS_PER_HOUR_PER_IP} órdenes por hora por red, aunque cada equipo ya tenga su llave. Los equipos de más que tengan llave hacen el paso 3 para pedirla en USDC; los demás usan otra conexión, como los datos de un celular, o se saltan el paso 5: el paso 6 no depende de él.`,
          `Si de todos modos las preparas, son a lo más ${KEYS_PER_HOUR_PER_IP} por hora y duran 30 días. Dale a cada equipo su sk_test en privado: nunca en el proyector, en un chat de grupo ni en un repo.`,
          `Quienes comparten llave deben cambiar cada uno la Idempotency-Key del paso 6: repetirla con otro destino responde 422. Cada llave permite ${MOVEMENTS_PER_HOUR_PER_APP} pagos y saldos reclamables por hora.`,
          "Si el paso 1 muestra key_creation_limited, el paso 3 wallet_registration_limited o el paso 5 settlement_limited, la sala llegó al tope: la respuesta dice cuántos minutos esperar. En el paso 1 también verás un KeyError de Python, porque no llegó ninguna llave.",
        ],
      };
}

/** El de /en (revisores, solo inglés). */
export const QUICKSTART: QuickStep[] = quickstart("en");
