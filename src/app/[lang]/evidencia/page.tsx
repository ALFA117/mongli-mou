import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowUpRight, CircleCheck, CircleDashed, FileText, TriangleAlert } from "lucide-react";
import { PageShell, PageHero } from "@/components/layout/PageShell";
import { ApiError } from "@/lib/server/http";
import { ETHERFUSE_SANDBOX_MAX_MXN, readEtherfuseConfig } from "@/lib/server/etherfuse";
import { getEtherfuseEvidence, type EtherfuseEvidence, type EtherfuseEvidenceItem } from "@/lib/server/etherfuse-evidence";
import { PAYMENT_CAPS } from "@/lib/server/payments";
import { SETTLEMENT_CAPS, TESTNET_USDC_ISSUER } from "@/lib/server/settlement";
import { loadEvidence, type EvidenceItem, type EvidenceView } from "./source";
import { RefreshButton } from "./Refresh";
import { EnEstaPagina } from "@/components/compacto/EnEstaPagina";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { CodeBlock } from "@/components/devdocs/CodeBlock";
import { idioma, metaPagina } from "@/lib/idioma-servidor";
import { ruta, type Lang } from "@/lib/i18n";

export async function generateMetadata() {
  return metaPagina("/evidencia", {
    es: {
      title: "Evidencia on-chain",
      description:
        "Liquidaciones de la rampa de prueba, pagos y saldos reclamables reales de Mongli.mou en la testnet de Stellar, leídos en vivo de Horizon: tipo, hash, monto y enlace al explorador.",
    },
    en: {
      title: "On-chain evidence",
      description:
        "Real test-ramp settlements, payments and claimable balances from Mongli.mou on Stellar testnet, read live from Horizon: type, hash, amount and explorer link.",
    },
  });
}

/* Copia permanente de la evidencia en el repo (la testnet se reinicia y borra la historia). */
const GITHUB = "https://github.com/ALFA117/mongli-mou/blob/main";
const EVIDENCE_MD = `${GITHUB}/docs/instawards/EVIDENCE.md`;
const EVIDENCE_JSON = `${GITHUB}/docs/instawards/respaldos/evidence-2026-12-08.json`;

const HORIZON_PAYMENTS = (account: string) =>
  `https://horizon-testnet.stellar.org/accounts/${account}/payments?order=desc&limit=20&join=transactions`;

const LOCALE: Record<Lang, string> = { es: "es-MX", en: "en-US" };
const short = (v: string, keep = 6) => (v.length > keep * 2 + 1 ? `${v.slice(0, keep)}…${v.slice(-keep)}` : v);
const fmtAmount = (lang: Lang, amount: string, asset: string) =>
  `${Number(amount).toLocaleString(LOCALE[lang], { maximumFractionDigits: asset === "USDC" ? 2 : 7 })} ${asset}`;
const fmtDate = (lang: Lang, iso: string) =>
  new Date(iso).toLocaleString(LOCALE[lang], {
    timeZone: "America/Mexico_City",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

const fmtDay = (lang: Lang, t: number) =>
  new Date(t).toLocaleDateString(LOCALE[lang], { timeZone: "America/Mexico_City", day: "numeric", month: "long", year: "numeric" });

const TEXTO = {
  es: {
    newTab: "(se abre en otra pestaña)",
    loadError: "No pudimos leer Horizon de testnet en este momento.",
    loadErrorTitle: "No pudimos cargar la evidencia",
    retry: "Reintentar",
    rampOnly:
      "Por ahora solo pudimos leer las liquidaciones de la rampa; los pagos y saldos reclamables no se muestran en esta carga.",
    cRamp: "Liquidaciones de rampa",
    cPayment: "Pagos",
    cClaim: "Saldos reclamables",
    cTotal: "Total en testnet",
    payingAccount: "Cuenta que paga (testnet)",
    latest: "Últimos movimientos",
    readFrom: "Leído de Horizon:",
    zona: "· horas de la Ciudad de México (UTC−6)",
    emptyTitle: "Todavía no hay movimientos",
    emptyA: "Haz una orden de prueba en",
    emptyB: "y aparecerá aquí.",
    byType: "Movimientos por tipo",
    resetA: "La testnet se reinicia de vez en cuando y borra esta historia; guardamos una copia de los hashes en",
    resetB: "y un",
    resetJson: "respaldo en JSON",
    countSummary: "Qué contamos",
    count:
      "Solo contamos transacciones exitosas que salen de la cuenta de arriba: pagos de la rampa (memo «mongli:onr_test_…»), pagos de la API y saldos reclamables.",
    countPlus: " Revisamos la historia más reciente: los conteos son un mínimo.",
    to: "a",
    hType: "Tipo",
    hDate: "Fecha",
    hAmount: "Monto",
    hDest: "Destino",
    listLabel: "Movimientos en testnet",
    more: (n: number) => `Ver ${n} más`,
    moreLabel: "Más movimientos en testnet",
    loading: "Cargando evidencia",
    ef: {
      title: "Órdenes del sprint que procesa Etherfuse (sandbox)",
      lead: "Etherfuse cotizó la orden, recibió el depósito SPEI simulado y mandó el USDC de prueba. La lista sale de su API y cada hash se revisa en Horizon: la comisión de la transacción la paga su cuenta de fondeo.",
      verified: "Entregas revisadas en Horizon",
      completed: "Completadas según Etherfuse",
      created: "Órdenes creadas en el sprint",
      window: (desde: string, hasta: string, min: number, max: number) => `Cuentan las creadas del ${desde} al ${hasta} (hora de la Ciudad de México), de ${min} a ${max} MXN.`,
      starts: (desde: string) => `El conteo empieza el ${desde}.`,
      outside: (n: number) => `Órdenes de prueba fuera del conteo (${n})`,
      outsideNote: "También las completó Etherfuse, pero se hicieron en otra fecha o por otro monto, así que no suman. Se muestran las 50 más recientes.",
      ours: "Movimientos de nuestra cuenta",
      oursNote: "Son pagos de prueba que salen de nuestra propia cuenta de testnet, sin Etherfuse: no cuentan para las 20 órdenes del sprint.",
      list: "Órdenes completadas por Etherfuse",
      moreList: "Más órdenes completadas por Etherfuse",
      ok: "Entrega de Etherfuse, revisada en Horizon",
      no: "La transacción no lleva la firma de Etherfuse",
      unknown: "Sin revisar: Horizon no la mostró en esta carga",
      empty: "Todavía no hay órdenes del sprint completadas. Haz una en",
      error: "El sandbox de Etherfuse no respondió. Sus órdenes no se muestran en esta carga.",
      heroDetail:
        "Cada pago, cada saldo reclamable y cada orden de la rampa que paga nuestra cuenta terminan en una transacción verificable desde ella. Los depósitos a USDC de la página de rampas los entrega el sandbox de Etherfuse desde su propia cuenta y van en su propia lista. Todo se lee en vivo de Horizon y de Etherfuse, no de nuestra base de datos.",
      s1a: "Abre un hash de «Últimos movimientos» en stellar.expert: el origen es la cuenta de arriba; las de la rampa llevan memo de texto",
      s1b: "En las órdenes de Etherfuse, la comisión la paga su cuenta de fondeo y nuestro folio está en su orden, no en el memo de Stellar.",
      s4: "Repetir «simular depósito» no paga dos veces: en nuestros pagos buscamos antes el memo en Horizon; en los de Etherfuse, su orden acepta un solo depósito.",
      valor: "El valor: XLM y USDC de testnet no valen nada. Si nuestra cuenta no puede mandar USDC, manda XLM como equivalencia simbólica; Etherfuse siempre entrega USDC de prueba.",
    },
    type: { ramp: "Rampa", payment: "Pago", claim: "Reclamable" } as Record<EvidenceItem["type"], string>,
    eyebrow: "Evidencia on-chain",
    title: "Movimientos reales en la testnet de Stellar",
    lead: "Cada orden de prueba cuyo depósito SPEI simulado se confirmó, cada pago y cada saldo reclamable terminan en una transacción de testnet leída en vivo de Horizon.",
    heroMore: "Más detalle",
    heroDetail:
      "Cada orden de prueba de la rampa (con su depósito SPEI simulado ya confirmado), cada pago y cada saldo reclamable de la API terminan en una transacción verificable desde nuestra cuenta de testnet, leída en vivo de Horizon, no de nuestra base de datos.",
    indice: { realSim: "Real/simulado", vivo: "En vivo", verifica: "Verifícalo", mas: "Más" },
    realSimTitle: "Qué es real y qué es simulado",
    realSimNote: "Solo testnet · depósito SPEI simulado · sin valor real",
    real: "Real",
    simulated: "Simulado",
    liveTitle: "En vivo desde Horizon",
    verifyTitle: "Verifícalo tú",
    caps: (r: { usdc: number; xlm: number; efMxn: number; pXlm: number; pUsdc: number }) =>
      `Topes: rampa, ${r.usdc} USDC o ${r.xlm} XLM de prueba por orden si paga nuestra cuenta y ${r.efMxn} MXN por orden con Etherfuse; pagos y reclamables ${r.pXlm} XLM o ${r.pUsdc} USDC de prueba por movimiento. USDC de prueba de Circle:`,
    howTo: "Cómo verificar",
    steps: "Paso a paso",
    s1a: "Abre un hash en stellar.expert: el origen es la cuenta de arriba; las de la rampa llevan memo de texto",
    s2a: "La misma cuenta aparece en",
    s2b: "de nuestro",
    s2c: "(SEP-1, passphrase de testnet).",
    s3a: "Haz tu propia orden en",
    s3b: "o con la API, y mira tu pago aparecer aquí.",
    s4: "Repetir «simular depósito» no paga dos veces: antes de enviar buscamos el memo en Horizon.",
    withApi: "Con la API",
    curl: (etherfuse: boolean) => `${
      etherfuse
        ? `# 1. Orden de prueba (SPEI simulado). El USDC lo entrega Etherfuse:
#    antes crea una wallet de prueba en /rampas (queda registrada) o registra la tuya con
#    POST /api/v1/ramp/wallets. Pide tu llave gratis de /consola en MONGLI_SECRET_KEY.
#    Con "asset":"XLM" paga nuestra cuenta, sin registro ni llave.
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"G…"}'

# 2. Simular el SPEI → entrega REAL en testnet (Etherfuse tarda unos 2 minutos)`
        : `# 1. Orden de prueba (SPEI simulado). Es una simulación: paga nuestra cuenta, sin Etherfuse
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"G…","provider":"self_test"}'

# 2. Simular el SPEI → pago REAL en testnet`
    }
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders/onr_test_…/simulate-deposit \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'

# 3. Estado y hash de tu orden
curl https://mongli-mou.vercel.app/api/v1/ramp/orders/onr_test_… \\
  -H "X-Order-Token: ord_…"

# 4. Evidencia en JSON: todo (Etherfuse, rampa, pagos, reclamables) o solo la rampa que paga nuestra cuenta
curl https://mongli-mou.vercel.app/api/v1/evidence
curl https://mongli-mou.vercel.app/api/v1/ramp/evidence`,
    quickA: "Pagos y saldos reclamables, paso a paso:",
    quickLink: "inicio rápido con curl",
    githubTitle: "Copia permanente en GitHub",
    githubLead:
      "La testnet se reinicia y borra la historia, así que guardamos los hashes y su respaldo en el repositorio público.",
    githubMd: "EVIDENCE.md: hashes y enlaces al explorador",
    githubJson: "Respaldo en JSON (evidence-2026-12-08.json)",
    moreNav: "Más evidencia",
    cards: [
      { href: "/estado", t: "Estado en vivo", d: "Horizon, RPC, Friendbot y tipo de cambio." },
      { href: "/wallets", t: "Wallets con passkey", d: "Smart accounts reales en testnet." },
      { href: "/desarrolladores", t: "Desarrolladores", d: "Referencia de la API y OpenAPI." },
      { href: "/rampas", t: "Rampa de prueba", d: "Cotiza, simula el SPEI y recibe en testnet." },
    ],
  },
  en: {
    newTab: "(opens in a new tab)",
    loadError: "We couldn't read testnet Horizon right now.",
    loadErrorTitle: "We couldn't load the evidence",
    retry: "Retry",
    rampOnly: "For now we could only read the ramp settlements; payments and claimable balances aren't shown in this load.",
    cRamp: "Ramp settlements",
    cPayment: "Payments",
    cClaim: "Claimable balances",
    cTotal: "Total on testnet",
    payingAccount: "Paying account (testnet)",
    latest: "Latest transactions",
    readFrom: "Read from Horizon:",
    zona: "· times in Mexico City (UTC−6)",
    emptyTitle: "No transactions yet",
    emptyA: "Create a test order on",
    emptyB: "and it will show up here.",
    byType: "Transactions by type",
    resetA: "Testnet is reset from time to time and wipes this history; we keep a copy of the hashes in",
    resetB: "and a",
    resetJson: "JSON backup",
    countSummary: "What we count",
    count:
      "We only count successful transactions sent from the account above: ramp payments (memo “mongli:onr_test_…”), API payments and claimable balances.",
    countPlus: " We scan the most recent history, so the counts are a minimum.",
    to: "to",
    hType: "Type",
    hDate: "Date",
    hAmount: "Amount",
    hDest: "Destination",
    listLabel: "Testnet transactions",
    more: (n: number) => `Show ${n} more`,
    moreLabel: "More testnet transactions",
    loading: "Loading evidence",
    ef: {
      title: "Sprint orders processed by Etherfuse (sandbox)",
      lead: "Etherfuse quoted the order, received the simulated SPEI deposit and sent the test USDC. The list comes from its API and each hash is checked on Horizon: its funding account pays the transaction fee.",
      verified: "Deliveries checked on Horizon",
      completed: "Completed per Etherfuse",
      created: "Orders created in the sprint",
      window: (desde: string, hasta: string, min: number, max: number) => `Orders created from ${desde} to ${hasta} (Mexico City time), for ${min} to ${max} MXN, count.`,
      starts: (desde: string) => `The count starts on ${desde}.`,
      outside: (n: number) => `Test orders outside the count (${n})`,
      outsideNote: "Etherfuse completed these too, but they were made on another date or for another amount, so they don't add up. The 50 most recent are shown.",
      ours: "Transactions from our account",
      oursNote: "These are test payments from our own testnet account, without Etherfuse: they don't count toward the 20 sprint orders.",
      list: "Orders completed by Etherfuse",
      moreList: "More orders completed by Etherfuse",
      ok: "Delivered by Etherfuse, checked on Horizon",
      no: "The transaction is not signed by Etherfuse",
      unknown: "Not checked: Horizon didn't show it in this load",
      empty: "No completed sprint orders yet. Create one on",
      error: "The Etherfuse sandbox didn't respond. Its orders aren't shown in this load.",
      heroDetail:
        "Every payment, every claimable balance and every ramp order paid by our account ends in a verifiable transaction from it. Deposits to USDC on the ramps page are delivered by the Etherfuse sandbox from its own account and have their own list. Everything is read live from Horizon and Etherfuse, not from our database.",
      s1a: "Open a hash under “Latest transactions” on stellar.expert: the source is the account above; ramp payments carry the text memo",
      s1b: "For Etherfuse orders, its funding account pays the fee, and our order ID is on its order, not in the Stellar memo.",
      s4: "Repeating “simulate deposit” never pays twice: for our payments we look up the memo on Horizon first; an Etherfuse order takes a single deposit.",
      valor: "Value: testnet XLM and USDC are worthless. If our account can't send USDC, it sends XLM as a symbolic equivalent; Etherfuse always delivers test USDC.",
    },
    type: { ramp: "Ramp", payment: "Payment", claim: "Claim" },
    eyebrow: "On-chain evidence",
    title: "Real transactions on Stellar testnet",
    lead: "Every test order whose simulated SPEI deposit was confirmed, every payment and every claimable balance ends in a testnet transaction read live from Horizon.",
    heroMore: "More detail",
    heroDetail:
      "Every test ramp order (once its simulated SPEI deposit is confirmed), every API payment and every claimable balance ends in a verifiable transaction from our testnet account, read live from Horizon, not from our database.",
    indice: { realSim: "Real/simulated", vivo: "Live", verifica: "Verify it", mas: "More" },
    realSimTitle: "What is real and what is simulated",
    realSimNote: "Testnet only · SPEI deposit simulated · no real value",
    real: "Real",
    simulated: "Simulated",
    liveTitle: "Live from Horizon",
    verifyTitle: "Verify it yourself",
    caps: (r: { usdc: number; xlm: number; efMxn: number; pXlm: number; pUsdc: number }) =>
      `Caps: ramp, ${r.usdc} USDC or ${r.xlm} test XLM per order when our account pays and ${r.efMxn} MXN per order with Etherfuse; payments and claims ${r.pXlm} XLM or ${r.pUsdc} test USDC per transaction. Circle's test USDC:`,
    howTo: "How to verify",
    steps: "Step by step",
    s1a: "Open any hash on stellar.expert: the source is the account above; ramp payments carry the text memo",
    s2a: "The same account is listed under",
    s2b: "in our",
    s2c: "(SEP-1, testnet passphrase).",
    s3a: "Create your own order on",
    s3b: "or with the API, and watch your payment show up here.",
    s4: "Repeating “simulate deposit” never pays twice: before sending we look up the memo on Horizon.",
    withApi: "With the API",
    curl: (etherfuse: boolean) => `${
      etherfuse
        ? `# 1. Test order (simulated SPEI). Etherfuse delivers the USDC:
#    first create a test wallet on /rampas (it gets registered) or register yours with
#    POST /api/v1/ramp/wallets. It needs your free key from /consola in MONGLI_SECRET_KEY.
#    With "asset":"XLM" our account pays, with no registration or key.
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"G…"}'

# 2. Simulate the SPEI deposit → REAL delivery on testnet (Etherfuse takes about 2 minutes)`
        : `# 1. Test order (simulated SPEI). This is a simulation: our account pays, without Etherfuse
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders \\
  -H "Idempotency-Key: $(uuidgen)" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"G…","provider":"self_test"}'

# 2. Simulate the SPEI deposit → REAL payment on testnet`
    }
curl -X POST https://mongli-mou.vercel.app/api/v1/ramp/orders/onr_test_…/simulate-deposit \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'

# 3. Status and hash of your order
curl https://mongli-mou.vercel.app/api/v1/ramp/orders/onr_test_… \\
  -H "X-Order-Token: ord_…"

# 4. Evidence as JSON: everything (Etherfuse, ramp, payments, claims) or just the ramp payments from our account
curl https://mongli-mou.vercel.app/api/v1/evidence
curl https://mongli-mou.vercel.app/api/v1/ramp/evidence`,
    quickA: "Payments and claimable balances, step by step:",
    quickLink: "the curl quickstart",
    githubTitle: "Permanent copy on GitHub",
    githubLead: "Testnet resets wipe the history, so we keep the hashes and a backup in the public repository.",
    githubMd: "EVIDENCE.md: hashes and explorer links",
    githubJson: "JSON backup (evidence-2026-12-08.json)",
    moreNav: "More evidence",
    cards: [
      { href: "/estado", t: "Live status", d: "Horizon, RPC, Friendbot and the exchange rate." },
      { href: "/wallets", t: "Passkey wallets", d: "Real smart accounts on testnet." },
      { href: "/desarrolladores", t: "Developers", d: "API reference and OpenAPI." },
      { href: "/rampas", t: "Test ramp", d: "Get a quote, simulate SPEI and receive on testnet." },
    ],
  },
};
type Textos = (typeof TEXTO)["es"];

function ExtLink({ href, children, x, className = "" }: { href: string; children: React.ReactNode; x: Textos; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1 text-banana-fg underline-offset-4 hover:underline ${className}`}
    >
      {children}
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">{x.newTab}</span>
    </a>
  );
}

/* ───────────── Bloque en vivo (Horizon) ───────────── */

async function safeLoad(lang: Lang): Promise<{ ok: true; v: EvidenceView } | { ok: false; message: string }> {
  try {
    return { ok: true, v: await loadEvidence(30) };
  } catch (err) {
    // Los mensajes de ApiError vienen del servidor en español: en inglés mostramos el texto propio con su código.
    if (err instanceof ApiError) return { ok: false, message: lang === "es" ? err.message : `${TEXTO.en.loadError} (${err.code})` };
    return { ok: false, message: TEXTO[lang].loadError };
  }
}

function Counter({ label, value, plus, big, lang }: { label: string; value: number; plus: boolean; big?: boolean; lang: Lang }) {
  return (
    <div className={`rounded-2xl border px-4 py-3 ${big ? "border-line-strong bg-surface-2" : "border-line bg-surface"}`}>
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="tabular mt-0.5 font-mono text-2xl text-ink">
        {value.toLocaleString(LOCALE[lang])}
        {plus && <span className="text-base text-subtle">+</span>}
      </dd>
    </div>
  );
}

async function LiveEvidence({ lang }: { lang: Lang }) {
  await connection();
  const x = TEXTO[lang];
  const res = await safeLoad(lang);
  if (!res.ok) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-5">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <TriangleAlert className="size-5 text-danger" aria-hidden /> {x.loadErrorTitle}
        </p>
        <p className="text-sm text-muted">{res.message}</p>
        <RefreshButton label={x.retry} />
      </div>
    );
  }
  const { v } = res;
  const e = v.data;
  const plus = v.truncated;
  const tipos = (v.scope === "all" ? (["ramp", "payment", "claim"] as const) : (["ramp"] as const)).filter(
    (t) => v.scope === "ramp" || e.items.some((s) => s.type === t),
  );
  return (
    <div className="grid gap-5">
      {v.scope === "ramp" && (
        <p role="status" className="rounded-2xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
          {x.rampOnly}
        </p>
      )}
      <dl className={`grid gap-2.5 ${v.scope === "all" ? "grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-1"}`}>
        <Counter label={x.cRamp} value={e.counts.ramp} plus={plus} lang={lang} />
        {v.scope === "all" && (
          <>
            <Counter label={x.cPayment} value={e.counts.payment} plus={plus} lang={lang} />
            <Counter label={x.cClaim} value={e.counts.claim} plus={plus} lang={lang} />
            <Counter label={x.cTotal} value={e.counts.total} plus={plus} big lang={lang} />
          </>
        )}
      </dl>

      <div className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm">
        <p className="text-xs text-subtle">{x.payingAccount}</p>
        <p className="mt-1 break-all font-mono text-[13px] text-ink">{e.account}</p>
        <p className="mt-1 flex flex-wrap gap-x-4">
          <ExtLink href={v.explorerAccountUrl} x={x} className="min-h-10">
            stellar.expert
          </ExtLink>
          <ExtLink href={HORIZON_PAYMENTS(e.account)} x={x} className="min-h-10">
            Horizon (JSON)
          </ExtLink>
          <ExtLink href="/.well-known/stellar.toml" x={x} className="min-h-10">
            stellar.toml (SEP-1)
          </ExtLink>
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="text-lg font-semibold text-ink">{x.latest}</h3>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-subtle">
            {x.readFrom} <time dateTime={e.fetchedAt}>{fmtDate(lang, e.fetchedAt)}</time> {x.zona}
          </p>
          <RefreshButton />
        </div>
      </div>

      {e.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong p-6 text-center">
          <CircleDashed className="mx-auto size-8 text-subtle" aria-hidden />
          <p className="mt-3 font-semibold text-ink">{x.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted">
            {x.emptyA}{" "}
            <Link href={ruta(lang, "/rampas")} className="text-banana-fg underline underline-offset-4">
              /rampas
            </Link>{" "}
            {x.emptyB}
          </p>
        </div>
      ) : tipos.length > 1 ? (
        <Pestanas
          etiqueta={x.byType}
          tabs={tipos.map((t) => {
            const lista = e.items.filter((s) => s.type === t);
            return {
              id: `tipo-${t}`,
              label: x.type[t],
              contenido: <MovementList items={lista} lang={lang} />,
            };
          })}
        />
      ) : (
        <MovementList items={e.items} conTipo={v.scope === "all"} lang={lang} />
      )}
      <p className="text-xs text-subtle">
        {x.resetA}{" "}
        <ExtLink href={EVIDENCE_MD} x={x} className="underline">
          EVIDENCE.md
        </ExtLink>{" "}
        {x.resetB}{" "}
        <ExtLink href={EVIDENCE_JSON} x={x} className="underline">
          {x.resetJson}
        </ExtLink>
        .
      </p>
      <Detalle resumen={x.countSummary} className="-mt-3">
        <p>
          {x.count}
          {plus ? x.countPlus : ""}
        </p>
      </Detalle>
    </div>
  );
}

/* Lista de un tipo: las primeras 5 a la vista y el resto plegado. */
const VISIBLES = 5;
function MovementList({ items, conTipo = false, lang }: { items: EvidenceItem[]; conTipo?: boolean; lang: Lang }) {
  const x = TEXTO[lang];
  const fila = (s: EvidenceItem) => (
    <li
      key={`${s.type}:${s.hash}`}
      className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm md:grid-cols-[7rem_10rem_10.5rem_1fr_auto] md:gap-x-4 md:py-3"
    >
      {/* En celular el tipo lo dice la pestaña; sin pestañas (un solo tipo) se ve en la fila. */}
      <p className={conTipo ? undefined : "hidden md:block"}>
        <span
          className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[12px] ${
            s.type === "ramp" ? "bg-banana-soft text-banana-fg" : s.type === "payment" ? "bg-leaf-soft text-leaf-fg" : "bg-surface-3 text-ink"
          }`}
        >
          {x.type[s.type]}
        </span>
      </p>
      <p className="flex items-center gap-1.5 text-xs text-muted md:text-sm">
        <CircleCheck className="size-3.5 shrink-0 text-leaf-fg md:size-4" aria-hidden />
        <time dateTime={s.at}>{fmtDate(lang, s.at)}</time>
      </p>
      <p className="tabular order-first font-mono text-ink md:order-none">{fmtAmount(lang, s.amount, s.asset)}</p>
      <div className="min-w-0">
        <p className="text-xs text-subtle">
          {x.to}{" "}
          <span className="font-mono text-ink" title={s.destination}>
            {short(s.destination)}
          </span>
        </p>
        {s.id && (
          <p className="truncate font-mono text-xs text-subtle" title={s.id}>
            {s.type === "claim" && /^clm_[0-9a-f]{64}$/.test(s.id) ? (
              <Link href={ruta(lang, `/reclamar/${s.id}`)} prefetch={false} className="text-banana-fg underline-offset-4 hover:underline">
                {short(s.id, 10)}
              </Link>
            ) : (
              s.id
            )}
          </p>
        )}
      </div>
      <ExtLink
        href={s.explorerUrl}
        x={x}
        className="col-start-2 row-span-3 row-start-1 min-h-11 font-mono text-[13px] md:col-start-auto md:row-span-1 md:row-start-auto md:justify-self-end"
      >
        {short(s.hash, 8)}
      </ExtLink>
    </li>
  );
  const resto = items.slice(VISIBLES);
  return (
    <div>
      <div aria-hidden className="hidden gap-x-4 px-4 pb-2 text-xs text-subtle md:grid md:grid-cols-[7rem_10rem_10.5rem_1fr_auto]">
        <span>{x.hType}</span>
        <span>{x.hDate}</span>
        <span>{x.hAmount}</span>
        <span>{x.hDest}</span>
        <span>Hash</span>
      </div>
      <ol className="grid gap-2" aria-label={x.listLabel}>
        {items.slice(0, VISIBLES).map(fila)}
      </ol>
      {resto.length > 0 && (
        <Detalle resumen={x.more(resto.length)} className="mt-2">
          <ol className="grid gap-2" aria-label={x.moreLabel}>
            {resto.map(fila)}
          </ol>
        </Detalle>
      )}
    </div>
  );
}

/* ───────────── Órdenes que entregó Etherfuse ───────────── */

async function EtherfuseBlock({ lang }: { lang: Lang }) {
  await connection();
  const x = TEXTO[lang];
  let e: EtherfuseEvidence | null;
  try {
    e = await getEtherfuseEvidence();
  } catch {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-strong bg-surface-2 p-4 text-sm text-muted">
        <p className="min-w-0 flex-1">{x.ef.error}</p>
        <RefreshButton label={x.retry} />
      </div>
    );
  }
  if (!e) return null;
  const fila = (o: EtherfuseEvidenceItem) => <EtherfuseRow key={o.providerOrderId} o={o} lang={lang} />;
  const resto = e.items.slice(VISIBLES);
  const { from, to, minMxn, maxMxn } = e.window;
  const empieza = Date.parse(from);
  const desde = fmtDay(lang, empieza);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted">
        {x.ef.window(desde, fmtDay(lang, Date.parse(to) - 1), minMxn, maxMxn)}
        {Date.parse(e.fetchedAt) < empieza && <strong className="font-semibold text-ink"> {x.ef.starts(desde)}</strong>}
      </p>
      <dl className="grid grid-cols-3 gap-2.5">
        <Counter label={x.ef.verified} value={e.counts.verified} plus={e.truncated} big lang={lang} />
        <Counter label={x.ef.completed} value={e.counts.completed} plus={e.truncated} lang={lang} />
        <Counter label={x.ef.created} value={e.counts.created} plus={e.truncated} lang={lang} />
      </dl>
      {e.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line-strong p-5 text-center text-sm text-muted">
          {x.ef.empty}{" "}
          <Link href={ruta(lang, "/rampas")} className="text-banana-fg underline-offset-4 hover:underline">
            /rampas
          </Link>
          .
        </p>
      ) : (
        <div>
          <ol className="grid gap-2" aria-label={x.ef.list}>
            {e.items.slice(0, VISIBLES).map(fila)}
          </ol>
          {resto.length > 0 && (
            <Detalle resumen={x.more(resto.length)} className="mt-2">
              <ol className="grid gap-2" aria-label={x.ef.moreList}>
                {resto.map(fila)}
              </ol>
            </Detalle>
          )}
        </div>
      )}
      {e.outside.length > 0 && (
        <Detalle resumen={x.ef.outside(e.counts.outside)}>
          <p className="mb-3">{x.ef.outsideNote}</p>
          <ol className="grid gap-2" aria-label={x.ef.outside(e.counts.outside)}>
            {e.outside.map(fila)}
          </ol>
        </Detalle>
      )}
    </div>
  );
}

function EtherfuseRow({ o, lang }: { o: EtherfuseEvidenceItem; lang: Lang }) {
  const x = TEXTO[lang];
  const estado = o.verified ? x.ef.ok : o.verified === false ? x.ef.no : x.ef.unknown;
  const Icono = o.verified ? CircleCheck : o.verified === false ? TriangleAlert : CircleDashed;
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm md:grid-cols-[15rem_10rem_1fr_auto] md:gap-x-4 md:py-3">
      <p className="tabular font-mono text-ink">
        {Number(o.amountMxn).toLocaleString(LOCALE[lang])} MXN → {fmtAmount(lang, o.amountUsdc, "USDC")}
      </p>
      <p className="flex items-center gap-1.5 text-xs text-muted md:text-sm" title={estado}>
        <Icono className={`size-3.5 shrink-0 md:size-4 ${o.verified ? "text-leaf-fg" : o.verified === false ? "text-danger" : "text-subtle"}`} aria-hidden />
        <span className="sr-only">{estado}.</span>
        <time dateTime={o.at}>{fmtDate(lang, o.at)}</time>
      </p>
      <div className="min-w-0">
        {o.destination && (
          <p className="text-xs text-subtle">
            {x.to} <span className="font-mono text-ink">{o.destination.replace("...", "…")}</span>
          </p>
        )}
        <p className="truncate font-mono text-xs text-subtle" title={`${o.id} · Etherfuse ${o.providerOrderId}`}>
          {o.id}
        </p>
      </div>
      <ExtLink
        href={o.explorerUrl}
        x={x}
        className="col-start-2 row-span-3 row-start-1 min-h-11 font-mono text-[13px] md:col-start-auto md:row-span-1 md:row-start-auto md:justify-self-end"
      >
        {short(o.hash, 8)}
      </ExtLink>
    </li>
  );
}

function LiveSkeleton({ label }: { label: string }) {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={label}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[86px] animate-pulse rounded-2xl bg-surface-3" />
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-3" />
      ))}
    </div>
  );
}

/* ───────────── Página ───────────── */

/** Lo que se suma cuando el servidor tiene la llave del sandbox de Etherfuse. */
const ETHERFUSE_REAL = {
  real: true,
  es: "Con el sandbox de Etherfuse: la cotización y la entrega del USDC de prueba, que firma su cuenta de fondeo.",
  en: "With the Etherfuse sandbox: the quote and the test USDC delivery, signed by its funding account.",
};
const VALOR = { real: false, es: "El valor: XLM y USDC de testnet no valen nada; si no hay USDC, mandamos XLM como equivalencia simbólica.", en: "Value: testnet XLM and USDC are worthless; without USDC we send XLM as a symbolic equivalent." };
const REAL_VS_SIM: { real: boolean; es: string; en: string }[] = [
  { real: true, es: "El pago en la testnet de Stellar: transacción firmada, hash, ledger y memo verificables.", en: "The Stellar testnet payment: signed transaction, hash, ledger and memo you can verify." },
  { real: true, es: "Los pagos y saldos reclamables de la API (POST /payments y /claims), con Idempotency-Key.", en: "API payments and claimable balances (POST /payments and /claims), with Idempotency-Key." },
  { real: true, es: "La cotización (tipo de cambio público y libro de órdenes de mainnet).", en: "The quote (public FX rate and the mainnet order book)." },
  { real: true, es: "USDC de prueba de Circle comprado en el DEX de testnet cuando tu cuenta tiene trustline.", en: "Circle's test USDC bought on the testnet DEX when your account has a trustline." },
  { real: false, es: "El SPEI: la CLABE y la referencia son de demostración (nuestra CLABE tiene un dígito verificador inválido a propósito) o del sandbox de Etherfuse. No hay pesos de por medio.", en: "The SPEI transfer: CLABE and reference are demo data (our CLABE has an intentionally invalid check digit) or Etherfuse sandbox data. No pesos involved." },
  VALOR,
];

export default async function EvidenciaPage() {
  const lang = await idioma();
  const x = TEXTO[lang];
  // Sin la llave del sandbox la página queda como siempre.
  const conEtherfuse = readEtherfuseConfig(process.env).ok;
  const sim = REAL_VS_SIM.filter((r) => !r.real).map((r) => (conEtherfuse && r === VALOR ? { ...r, [lang]: x.ef.valor } : r));
  const real = [...REAL_VS_SIM.filter((r) => r.real), ...(conEtherfuse ? [ETHERFUSE_REAL] : [])];
  return (
    <PageShell>
      <PageHero eyebrow={x.eyebrow} title={x.title} lead={x.lead}>
        <Detalle resumen={x.heroMore} className="-mt-2">
          <p>{conEtherfuse ? x.ef.heroDetail : x.heroDetail}</p>
        </Detalle>
      </PageHero>

      <EnEstaPagina
        items={[
          { id: "real-sim", label: x.indice.realSim },
          { id: "en-vivo", label: x.indice.vivo },
          { id: "verifica", label: x.indice.verifica },
          { id: "mas-evidencia", label: x.indice.mas },
        ]}
      />

      <div className="mx-auto max-w-6xl px-5 pb-20 pt-6 sm:px-6">
        <section id="real-sim" aria-labelledby="real-sim-titulo" className="mb-10 scroll-mt-36 rounded-2xl border border-line p-4 sm:p-5">
          <h2 id="real-sim-titulo" className="text-lg font-semibold text-ink">
            {x.realSimTitle}
          </h2>
          <p className="mt-1 text-sm text-subtle">{x.realSimNote}</p>
          <div className="mt-3 grid gap-4 md:grid-cols-2 md:gap-6">
            <div>
              <p className="mb-2">
                <span className="rounded-full bg-banana-soft px-2 py-0.5 font-mono text-[12px] text-banana-fg">{x.real}</span>
              </p>
              <ul className="grid gap-1.5 text-sm">
                {real.map((r) => (
                  <li key={r.es} className="flex gap-2 text-ink">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-leaf-fg" aria-hidden />
                    {r[lang]}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-2">
                <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[12px] text-subtle">{x.simulated}</span>
              </p>
              <ul className="grid gap-2 text-sm">
                {sim.map((r) => (
                  <li key={r.es} className="flex gap-2">
                    <CircleDashed className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden />
                    <span className="text-ink">{r[lang]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="en-vivo" aria-labelledby="en-vivo-titulo" className="scroll-mt-36">
          <h2 id="en-vivo-titulo" className="text-h3 mb-4 text-ink">
            {x.liveTitle}
          </h2>
          {conEtherfuse && (
            <div className="mb-10">
              <h3 className="text-lg font-semibold text-ink">{x.ef.title}</h3>
              <p className="mb-4 mt-1 max-w-3xl text-sm text-muted">{x.ef.lead}</p>
              <Suspense fallback={<div className="h-44 animate-pulse rounded-2xl bg-surface-3" aria-busy="true" aria-label={x.loading} />}>
                <EtherfuseBlock lang={lang} />
              </Suspense>
              <h3 className="mt-10 text-lg font-semibold text-ink">{x.ef.ours}</h3>
              <p className="mt-1 max-w-3xl text-sm text-muted">{x.ef.oursNote}</p>
            </div>
          )}
          <Suspense fallback={<LiveSkeleton label={x.loading} />}>
            <LiveEvidence lang={lang} />
          </Suspense>
        </section>

        <section id="verifica" aria-labelledby="verifica-titulo" className="mt-12 scroll-mt-36">
          <h2 id="verifica-titulo" className="text-h3 text-ink">
            {x.verifyTitle}
          </h2>
          <p className="mt-2 text-xs text-subtle">
            {x.caps({ usdc: SETTLEMENT_CAPS.USDC, xlm: SETTLEMENT_CAPS.XLM, efMxn: ETHERFUSE_SANDBOX_MAX_MXN, pXlm: PAYMENT_CAPS.XLM, pUsdc: PAYMENT_CAPS.USDC })}{" "}
            <span className="break-all font-mono">{TESTNET_USDC_ISSUER}</span>.
          </p>
          <Pestanas
            etiqueta={x.howTo}
            className="mt-4"
            tabs={[
              {
                id: "pasos",
                label: x.steps,
                contenido: (
                  <ol className="grid max-w-3xl list-decimal gap-3 pl-5 text-sm text-muted marker:text-subtle">
                    <li>
                      {conEtherfuse ? x.ef.s1a : x.s1a} <span className="font-mono text-ink">mongli:onr_test_…</span>.{conEtherfuse && ` ${x.ef.s1b}`}
                    </li>
                    <li>
                      {x.s2a} <span className="font-mono text-ink">ACCOUNTS</span> {x.s2b}{" "}
                      <a href="/.well-known/stellar.toml" className="text-banana-fg underline underline-offset-4">
                        stellar.toml
                      </a>{" "}
                      {x.s2c}
                    </li>
                    <li>
                      {x.s3a}{" "}
                      <Link href={ruta(lang, "/rampas")} className="text-banana-fg underline underline-offset-4">
                        /rampas
                      </Link>{" "}
                      {x.s3b}
                    </li>
                    <li>{conEtherfuse ? x.ef.s4 : x.s4}</li>
                  </ol>
                ),
              },
              {
                id: "api",
                label: x.withApi,
                contenido: (
                  <div className="min-w-0 max-w-3xl">
                    {/* CodeBlock: al copiar agrega la marca de agua con el contacto del equipo. */}
                    <CodeBlock code={x.curl(conEtherfuse)} lang="bash" title="curl" />
                    <p className="mt-3 text-sm text-muted">
                      {x.quickA}{" "}
                      <Link href={ruta(lang, "/desarrolladores/inicio-rapido")} prefetch={false} className="font-semibold text-banana-fg underline underline-offset-4">
                        {x.quickLink}
                      </Link>
                      .
                    </p>
                  </div>
                ),
              },
            ]}
          />
          <div className="mt-6 rounded-2xl border border-line-strong bg-surface-2 p-4 text-sm sm:p-5">
            <h3 className="font-semibold text-ink">{x.githubTitle}</h3>
            <p className="mt-1 text-muted">{x.githubLead}</p>
            <p className="mt-2 flex flex-col gap-x-5 sm:flex-row sm:flex-wrap">
              <ExtLink href={EVIDENCE_MD} x={x} className="min-h-11 font-semibold">
                {x.githubMd}
              </ExtLink>
              <ExtLink href={EVIDENCE_JSON} x={x} className="min-h-11 font-semibold">
                {x.githubJson}
              </ExtLink>
            </p>
          </div>
        </section>

        <nav
          id="mas-evidencia"
          aria-label={x.moreNav}
          className="mt-12 grid scroll-mt-36 grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
        >
          {x.cards.map((l) => (
            <Link
              key={l.href}
              href={ruta(lang, l.href)}
              className="group flex min-h-11 flex-col gap-0.5 rounded-2xl border border-line p-3 transition-colors hover:border-banana sm:p-4"
            >
              <span className="flex items-start gap-2 text-sm font-semibold text-ink sm:text-base">
                <FileText className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden /> {l.t}
              </span>
              <span className="text-xs text-muted sm:text-sm">{l.d}</span>
            </Link>
          ))}
        </nav>
      </div>
    </PageShell>
  );
}
