/*
 * Inicio rápido de seis pasos (flujo de dinero), en inglés y en español. Se muestra en /en#quickstart (revisores,
 * solo inglés) y en /desarrolladores/inicio-rapido (los dos idiomas). Cada comando se corrió contra la API tal como
 * está escrito: los comandos y los nombres de variables son los mismos en los dos idiomas; solo cambian los textos y
 * los comentarios. Mantenerlo al día con src/app/api/v1 (campos, encabezados) y con los topes de src/lib/server.
 */

import { KEYS_PER_HOUR_PER_IP } from "@/lib/server/apikeys";
import { SETTLEMENTS_PER_HOUR_PER_IP } from "@/lib/server/orders";
import { MOVEMENTS_PER_HOUR_PER_APP, PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";
import type { Lang } from "@/lib/i18n";

export const API_BASE = "https://mongli-mou.vercel.app";

export const STELLAR_LAB_CREATE = "https://lab.stellar.org/account/create";
export const STELLAR_LAB_BUILD = "https://lab.stellar.org/transaction/build";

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
      body: `Stateless sk_test / pk_test keys, HMAC-signed, valid for 30 days. No sign-up. Keep the sk_test on your machine: it is only needed for payments and claims (step 6). Every block below copies and runs as-is in bash or zsh (it uses python3 to read the JSON); the limit is ${KEYS_PER_HOUR_PER_IP} keys per hour per IP.`,
      c1: `# {"secretKey":"sk_test_…","publishableKey":"pk_test_…", …}`,
    },
    account: {
      tab: "Account",
      title: "Create and fund a Stellar testnet account",
      body: "Any G… account on testnet works. With the Stellar CLI it is one command; without it, create a keypair in Stellar Lab (pick Testnet in the network menu) and fund it with Friendbot.",
      a: "# Option A: Stellar CLI",
      b: "# Option B (no CLI): create a keypair in Stellar Lab (Testnet), then\n# uncomment these two lines and paste your public key:",
      check: "# must print your G… address before you continue",
      link: "Stellar Lab: create a testnet account",
    },
    trust: {
      tab: "Trustline",
      title: "Optional: add a trustline to test USDC",
      body: `Only needed to receive Circle's test USDC. Without it, the ramp settles in test XLM (and says so in the response) and step 6 uses XLM. Issuer: ${TESTNET_USDC_ISSUER}.`,
      a: "# Option A: Stellar CLI",
      b: `# Option B: Stellar Lab → Build transaction → operation "Change Trust",\n# asset USDC, issuer ${TESTNET_USDC_ISSUER}`,
      link: "Stellar Lab: build a testnet transaction",
    },
    quote: {
      tab: "Quote",
      title: "Get a live quote",
      body: "Real public USD/MXN rate and the Stellar mainnet DEX price via Horizon path finding (read-only). No key needed.",
    },
    ramp: {
      tab: "Ramp order",
      title: "Create a ramp order, simulate the SPEI, read the order",
      body: `The SPEI deposit is SIMULATED (the CLABE and reference are demo data; no pesos move). After simulate-deposit the server sends a REAL Stellar testnet payment to your account with memo mongli:<order id>, capped at ${SETTLEMENT_CAPS.USDC} test USDC or ${SETTLEMENT_CAPS.XLM} test XLM per order. Repeating simulate-deposit never pays twice.`,
      c1: `# "id":"onr_test_…", "token":"ord_…", demo CLABE and reference`,
      c2: `# → "status":"completed" with settlement.hash and settlement.explorerUrl`,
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
      body: `Llaves sk_test / pk_test sin base de datos, firmadas con HMAC, válidas 30 días. Sin registro. Guarda la sk_test en tu máquina: solo se usa para pagos y saldos reclamables (paso 6). Cada bloque se copia y corre tal cual en bash o zsh (usa python3 para leer el JSON); el límite es de ${KEYS_PER_HOUR_PER_IP} llaves por hora por IP.`,
      c1: `# {"secretKey":"sk_test_…","publishableKey":"pk_test_…", …}`,
    },
    account: {
      tab: "Cuenta",
      title: "Crea y fondea una cuenta de la testnet de Stellar",
      body: "Sirve cualquier cuenta G… de testnet. Con la CLI de Stellar es un comando; sin ella, crea un par de llaves en Stellar Lab (elige Testnet en el menú de red) y fondéala con Friendbot.",
      a: "# Opción A: CLI de Stellar",
      b: "# Opción B (sin CLI): crea un par de llaves en Stellar Lab (Testnet),\n# quita el # de estas dos líneas y pega tu llave pública:",
      check: "# debe mostrar tu dirección G… antes de seguir",
      link: "Stellar Lab: crear una cuenta de testnet",
    },
    trust: {
      tab: "Trustline",
      title: "Opcional: agrega una trustline al USDC de prueba",
      body: `Solo hace falta para recibir el USDC de prueba de Circle. Sin ella, la rampa liquida en XLM de prueba (y lo dice en la respuesta) y el paso 6 usa XLM. Emisor: ${TESTNET_USDC_ISSUER}.`,
      a: "# Opción A: CLI de Stellar",
      b: `# Opción B: Stellar Lab → Build transaction → operación "Change Trust",\n# activo USDC, emisor ${TESTNET_USDC_ISSUER}`,
      link: "Stellar Lab: armar una transacción de testnet",
    },
    quote: {
      tab: "Cotización",
      title: "Pide una cotización en vivo",
      body: "Tipo de cambio USD/MXN público real y precio del DEX de Stellar mainnet con path finding de Horizon (solo lectura). No necesita llave.",
    },
    ramp: {
      tab: "Orden de rampa",
      title: "Crea una orden de rampa, simula el SPEI y lee la orden",
      body: `El depósito SPEI es SIMULADO (la CLABE y la referencia son de demostración; no se mueven pesos). Después de simulate-deposit, el servidor manda un pago REAL en la testnet de Stellar a tu cuenta con memo mongli:<id de la orden>, con tope de ${SETTLEMENT_CAPS.USDC} USDC o ${SETTLEMENT_CAPS.XLM} XLM de prueba por orden. Repetir simulate-deposit nunca paga dos veces.`,
      c1: `# "id":"onr_test_…", "token":"ord_…", CLABE y referencia de demostración`,
      c2: `# → "status":"completed" con settlement.hash y settlement.explorerUrl`,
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
      code: `KEYS=$(curl -s -X POST ${API_BASE}/api/v1/keys)
echo "$KEYS"   ${t.keys.c1}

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

echo "DEST=$DEST"   ${t.account.check}`,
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

${t.trust.b}`,
      link: { href: STELLAR_LAB_BUILD, label: t.trust.link },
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
      code: `ORDER=$(curl -s -X POST ${API_BASE}/api/v1/ramp/orders \\
  -H "Content-Type: application/json" \\
  -d "{\\"amountMxn\\":200,\\"asset\\":\\"USDC\\",\\"destination\\":\\"$DEST\\"}")
echo "$ORDER"   ${t.ramp.c1}

export ORDER_ID=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
export ORDER_TOKEN=$(echo "$ORDER" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')

curl -s -X POST "${API_BASE}/api/v1/ramp/orders/$ORDER_ID/simulate-deposit" \\
  -H "X-Order-Token: $ORDER_TOKEN"
${t.ramp.c2}

curl -s "${API_BASE}/api/v1/ramp/orders/$ORDER_ID" -H "X-Order-Token: $ORDER_TOKEN"`,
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
 * las constantes del servidor. Los pasos 2 a 4 no usan llave ni gastan estos topes.
 */
export function avisoTaller(lang: Lang): { titulo: string; intro: string; puntos: string[] } {
  return lang === "en"
    ? {
        titulo: "Running a workshop on one network?",
        intro: `Everyone on the same Wi-Fi usually shares one public IP, so the whole room shares these hourly limits: ${KEYS_PER_HOUR_PER_IP} new keys (step 1) and ${SETTLEMENTS_PER_HOUR_PER_IP} settled ramp orders (step 5).`,
        puntos: [
          `Work in teams: up to ${KEYS_PER_HOUR_PER_IP} teams per hour on one network, each with one key and one ramp order. Only step 6 needs the key.`,
          `Creating keys before the session does not raise the ramp limit: step 5 still settles at most ${SETTLEMENTS_PER_HOUR_PER_IP} ramp orders per hour per network, even if every team already has a key. Extra teams use another connection, such as a phone hotspot, or skip step 5: step 6 does not depend on it.`,
          `If you do create keys in advance, you get ${KEYS_PER_HOUR_PER_IP} per hour at most, and they last 30 days. Hand each team its own sk_test in private: never on the projector, in a group chat or in a repo.`,
          `Teammates sharing a key must each change the Idempotency-Key in step 6: reusing it with another destination answers 422. A key allows ${MOVEMENTS_PER_HOUR_PER_APP} payments and claims per hour.`,
          "If step 1 prints key_creation_limited, or step 5 settlement_limited, the room hit the limit: the response says how many minutes to wait. In step 1 you will also see a Python KeyError, because no key came back.",
        ],
      }
    : {
        titulo: "¿Vas a dar un taller con una sola red?",
        intro: `Quienes usan el mismo Wi-Fi casi siempre salen con la misma IP pública, así que toda la sala comparte estos topes por hora: ${KEYS_PER_HOUR_PER_IP} llaves nuevas (paso 1) y ${SETTLEMENTS_PER_HOUR_PER_IP} órdenes de rampa liquidadas (paso 5).`,
        puntos: [
          `Trabajen en equipos: hasta ${KEYS_PER_HOUR_PER_IP} equipos por hora en una red, cada uno con una llave y una orden de rampa. La llave solo se usa en el paso 6.`,
          `Crear las llaves antes de la sesión no sube el tope de la rampa: el paso 5 sigue liquidando a lo más ${SETTLEMENTS_PER_HOUR_PER_IP} órdenes por hora por red, aunque cada equipo ya tenga su llave. Los equipos de más usan otra conexión, como los datos de un celular, o se saltan el paso 5: el paso 6 no depende de él.`,
          `Si de todos modos las preparas, son a lo más ${KEYS_PER_HOUR_PER_IP} por hora y duran 30 días. Dale a cada equipo su sk_test en privado: nunca en el proyector, en un chat de grupo ni en un repo.`,
          `Quienes comparten llave deben cambiar cada uno la Idempotency-Key del paso 6: repetirla con otro destino responde 422. Cada llave permite ${MOVEMENTS_PER_HOUR_PER_APP} pagos y saldos reclamables por hora.`,
          "Si el paso 1 muestra key_creation_limited, o el paso 5 settlement_limited, la sala llegó al tope: la respuesta dice cuántos minutos esperar. En el paso 1 también verás un KeyError de Python, porque no llegó ninguna llave.",
        ],
      };
}

/** El de /en (revisores, solo inglés). */
export const QUICKSTART: QuickStep[] = quickstart("en");
