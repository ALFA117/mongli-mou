import Link from "next/link";
import { FileJson, ShieldAlert, Gauge, KeyRound, BookOpen, TriangleAlert, Webhook, ArrowLeftRight, Send } from "lucide-react";
import { IconCode } from "@/components/brand/icons";
import { MonkeyMark } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { Rutas } from "@/components/compacto/Rutas";
import { CodeBlock } from "./CodeBlock";
import { DocsNav, type NavSection } from "./DocsNav";
import { EndpointSection, StatusBadge, TextoPartido } from "./EndpointSection";
import { API_BASE, ENDPOINTS, ERROR_CODES, GROUPS } from "./spec";
import {
  ATTEMPTS_PER_HOUR_PER_APP,
  ATTEMPTS_PER_HOUR_PER_IP,
  MAX_SOURCE_XLM_FOR_USDC,
  MOVEMENTS_PER_HOUR_GLOBAL,
  MOVEMENTS_PER_HOUR_PER_APP,
  MOVEMENTS_PER_HOUR_PER_IP,
  PAYMENT_CAPS,
} from "@/lib/server/payments";
import { SETTLEMENT_CAPS } from "@/lib/server/settlement";
import { QUOTE_LIMITS } from "@/lib/server/quote";

const GUIDES = [
  { id: "introduccion", label: "Introducción" },
  { id: "autenticacion", label: "Autenticación" },
  { id: "webhooks", label: "Webhooks" },
  { id: "rampa-testnet-guia", label: "Rampa en testnet" },
  { id: "pagos-testnet-guia", label: "Pagos en testnet" },
  { id: "errores", label: "Errores" },
  { id: "limites", label: "Límites" },
  { id: "sdk", label: "SDK" },
];

const HOST = API_BASE.replace(/^https?:\/\//, "").replace(/\/api\/v1$/, "");

const QUICKSTART = `curl -X POST "${API_BASE}/verify/clabe" \\
  -H "Content-Type: application/json" \\
  -d '{"clabe":"002180012345678906"}'`;

const CREATE_KEYS = `# 1. Crea un par de llaves de prueba (5 por hora por IP)
curl -X POST "${API_BASE}/keys"

# 2. Guarda la sk_test en tu servidor y úsala como Bearer
export MONGLI_SECRET_KEY="sk_test_..."
curl "${API_BASE}/me" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY"`;

const RAMP_FLOW = `# 0. Una cuenta de testnet con XLM de prueba (Friendbot)
curl "https://friendbot.stellar.org/?addr=$MI_CUENTA_G"

# 1. Orden de prueba: cotización real, SPEI simulado
curl -X POST "${API_BASE}/ramp/orders" \\
  -H "Content-Type: application/json" \\
  -d '{"amountMxn":200,"asset":"USDC","destination":"'$MI_CUENTA_G'"}'
# → 201 {"id":"onr_test_aqgdrf2b7zqf","status":"awaiting_deposit",
#        "token":"ord_eyJ2IjoxLCJpIjoib25yX3Rlc3RfYXFnZHJm…","payment":{"simulated":true,…}}

# 2. Simula el SPEI: sale un pago REAL en la testnet de Stellar
curl -X POST "${API_BASE}/ramp/orders/onr_test_aqgdrf2b7zqf/simulate-deposit" \\
  -H "Content-Type: application/json" \\
  -d '{"token":"ord_…"}'
# → 200 {"status":"completed","settlement":{"asset":"USDC","amount":"10.03",
#        "hash":"5ac9daa1…a0310","ledger":6093144,"memo":"mongli:onr_test_aqgdrf2b7zqf"},"reused":false}
# Sin trustline a USDC llegan XLM de prueba (tope ${SETTLEMENT_CAPS.XLM}): settlement.note dice por qué.

# 3. Consulta el estado (no gasta el límite de liquidaciones).
#    Repetir el paso 2 también devuelve el mismo hash, con "reused": true.
curl "${API_BASE}/ramp/orders/onr_test_aqgdrf2b7zqf" -H "X-Order-Token: ord_…"
# → 200 {"status":"completed","settlement":{"hash":"5ac9daa1…a0310",…}}`;

const RAMP_CONFIRM = `// Simula el SPEI y espera la confirmación de testnet sin pagar dos veces.
const REINTENTABLES = new Set(["settlement_pending", "horizon_lagging", "settlement_lookup_incomplete", "horizon_unavailable"]);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function liquidar(id: string, token: string) {
  const orden = \`${API_BASE}/ramp/orders/\${id}\`;
  const simular = () =>
    fetch(\`\${orden}/simulate-deposit\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

  let res = await simular();
  let pausa = 2_000;
  for (let intento = 0; intento < 8; intento++) {
    const data = await res.json();
    if (res.ok && data.status === "completed") return data; // data.settlement.hash
    if (res.ok && data.status === "expired") throw new Error("La orden venció sin pago");
    if (!res.ok && !REINTENTABLES.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
    if (res.ok && data.status === "awaiting_deposit") {
      res = await simular(); // nada salió: volver a simular es seguro (idempotente por memo)
      continue;
    }
    // 503 o «sending»: espera lo que pida Retry-After, nunca menos que la pausa creciente
    const retryAfter = Number(res.headers.get("Retry-After")) * 1000 || 0;
    await espera(Math.max(retryAfter, pausa));
    pausa = Math.min(pausa * 2, 30_000);
    res = await fetch(orden, { headers: { "X-Order-Token": token } });
  }
  throw new Error("Testnet no confirmó a tiempo. Consulta más tarde: no se pagará dos veces.");
}`;

const PAYMENTS_FLOW = `export MONGLI_SECRET_KEY="sk_test_..."   # de POST /keys, solo en tu servidor

# 1. Pago real en testnet: 1 XLM de prueba a una cuenta G…
curl -X POST "${API_BASE}/payments" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: pedido-1042" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00"}'
# → 201 {"id":"pay_d8e2437d…a794","status":"completed","amount":"1.0000000",
#        "hash":"d8e2437d…a794","ledger":6099478,"explorerUrl":"https://stellar.expert/…"}

# 2. ¿Se cortó la red? Repite EXACTAMENTE la misma petición (misma Idempotency-Key)
# → 200 + Idempotent-Replayed: true, el mismo id y el mismo hash. No sale otro pago.
#   Con la misma llave y otro monto → 422 idempotency_mismatch.

# 3. Consulta el pago cuando quieras (se reconstruye desde Horizon)
curl "${API_BASE}/payments/pay_d8e2437d…a794" -H "Authorization: Bearer $MONGLI_SECRET_KEY"

# 4. «Te mandé dinero, reclámalo»: saldo reclamable por 7 días
curl -X POST "${API_BASE}/claims" \\
  -H "Authorization: Bearer $MONGLI_SECRET_KEY" \\
  -H "Idempotency-Key: regalo-ana-1" \\
  -H "Content-Type: application/json" \\
  -d '{"destination":"GDWEMA37…SN5I","asset":"XLM","amount":"1.00","expiresInDays":7}'
# → 201 {"id":"clm_02110fa0…cd2a","status":"pending","balanceId":"00000000eeefa2e9…a9dc",
#        "expiresAt":"2026-12-13T01:37:23Z","claimPage":"/reclamar/clm_02110fa0…cd2a"}

curl "${API_BASE}/claims/clm_02110fa0…cd2a" -H "Authorization: Bearer $MONGLI_SECRET_KEY"
# → 200 {"status":"claimed","claimHash":"a04b131d…c4ca",…}   (pending · expired · claimed · reclaimed)`;

const PAYMENTS_RETRY = `// Paga una vez aunque la red se corte: la Idempotency-Key sale de TU id de pedido.
const REINTENTABLES = new Set(["idempotency_in_progress", "payment_pending", "horizon_lagging", "idempotency_lookup_incomplete", "movements_busy", "horizon_unavailable"]);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function pagar(pedidoId: string, destino: string, monto: string) {
  let pausa = 2_000;
  for (let intento = 0; intento < 6; intento++) {
    const res = await fetch("${API_BASE}/payments", {
      method: "POST",
      headers: {
        Authorization: \`Bearer \${process.env.MONGLI_SECRET_KEY}\`,
        "Idempotency-Key": \`pedido-\${pedidoId}\`, // la MISMA en cada reintento
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ destination: destino, asset: "XLM", amount: monto }),
    }).catch(() => null); // corte de red: reintentar con la misma llave es seguro
    if (res) {
      const data = await res.json();
      if (res.ok) return data; // 201 nuevo o 200 con Idempotent-Replayed: true
      if (!REINTENTABLES.has(data.error.code)) throw new Error(\`\${data.error.code}: \${data.error.message}\`);
      pausa = Math.max(pausa, Number(res.headers.get("Retry-After")) * 1000 || 0);
    }
    await espera(pausa);
    pausa = Math.min(pausa * 2, 30_000);
  }
  throw new Error("Testnet no respondió a tiempo. Reintenta más tarde con la misma llave: no se pagará dos veces.");
}`;

const AUTH_HEADER = `GET /api/v1/me HTTP/1.1
Host: ${HOST}
Authorization: Bearer sk_test_eyJ2IjoxLCJhcHAiOi...

HTTP/1.1 200 OK
Cache-Control: no-store

{"ok":true,"app":"app_e8k2QQ6CZBBCTSUY","mode":"test","revocable":false,...}`;

const WEBHOOK_REQUEST = `POST /webhooks/mongli HTTP/1.1
Content-Type: application/json
User-Agent: Mongli-Webhooks/0.1 (+modo prueba)
webhook-id: msg_NPDo2B91xYmf
webhook-timestamp: 1796450091
webhook-signature: v1,dOU9BuDA3cDuvWuiIw/1Dq83/DENGnOR/DzzzMuaS3A=

{"type":"ramp.order.completed","timestamp":"2026-12-05T05:54:51.634Z",
 "data":{"app":"app_e8k2QQ6CZBBCTSUY","livemode":false,"simulated":true,...}}`;

const WEBHOOK_VERIFY = `import { createHmac, timingSafeEqual } from "node:crypto";

// El whsec_… de GET /api/v1/webhooks/secret, guardado en una variable de entorno.
const SECRET = process.env.MONGLI_WEBHOOK_SECRET!;

export function verificarWebhook(headers: Headers, cuerpoCrudo: string) {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const firmas = headers.get("webhook-signature");
  if (!id || !ts || !firmas) throw new Error("Faltan encabezados");
  // Rechaza envíos de hace más de 5 minutos (o del futuro).
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Fuera de tiempo");

  const llave = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
  const esperada = createHmac("sha256", llave).update(\`\${id}.\${ts}.\${cuerpoCrudo}\`).digest();
  const valida = firmas.split(" ").some((f) => {
    const [version, firma = ""] = f.split(",");
    const recibida = Buffer.from(firma, "base64");
    return version === "v1" && recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
  });
  if (!valida) throw new Error("Firma inválida");
  return JSON.parse(cuerpoCrudo) as { type: string; data: Record<string, unknown> };
}

// Next.js: app/webhooks/mongli/route.ts
export async function POST(request: Request) {
  const cuerpo = await request.text(); // crudo: re-serializar el JSON rompe la firma
  try {
    const evento = verificarWebhook(request.headers, cuerpo);
    // Deduplica con webhook-id: es el mismo en cada reintento.
    console.log(evento.type);
    return new Response(null, { status: 204 });
  } catch {
    return new Response("firma inválida", { status: 400 });
  }
}`;

const ERROR_EXAMPLE = `{
  "error": {
    "code": "missing_clabe",
    "message": "Falta el campo «clabe» (CLABE de 18 dígitos)."
  }
}`;

const RATE_EXAMPLE = `HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: 42
X-RateLimit-Limit: 60
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1796433790

{"error":{"code":"rate_limited","message":"Demasiadas solicitudes. El límite es de 60 por minuto; intenta de nuevo en 42 s."}}`;

const BACKOFF = `// Reintenta 429 y 5xx con espera exponencial (0.5 s, 1 s, 2 s, 4 s).
async function conReintentos(url: string, init?: RequestInit, intentos = 4) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    const reintentable = res.status === 429 || res.status >= 500;
    if (!reintentable || i >= intentos) return res;
    const espera = Number(res.headers.get("Retry-After")) * 1000 || 500 * 2 ** i;
    await new Promise((r) => setTimeout(r, espera));
  }
}`;

function SectionTitle({ id, eyebrow, title, icon }: { id: string; eyebrow: string; title: string; icon: React.ReactNode }) {
  return (
    <header className="mb-5">
      <p className="text-eyebrow mb-1.5 flex items-center gap-2 text-banana-fg">
        {icon}
        {eyebrow}
      </p>
      <h2 id={`${id}-title`} className="text-[clamp(1.4rem,2.6vw,1.9rem)] font-bold leading-tight tracking-tight text-ink [font-family:var(--ff-display)]">
        {title}
      </h2>
    </header>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed text-muted [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">{children}</div>;
}

/* Texto secundario plegado, con el mismo estilo de prosa. */
function Mas({ resumen = "Ver detalles", children }: { resumen?: string; children: React.ReactNode }) {
  return (
    <Detalle resumen={resumen}>
      <div className="space-y-3 text-[15px] leading-relaxed [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-ink [&_strong]:text-ink">{children}</div>
    </Detalle>
  );
}

/* Varios bloques de código de una guía en pestañas: se ve uno a la vez. */
function Codigos({ etiqueta, items }: { etiqueta: string; items: { id: string; label: string; bloque: React.ReactNode }[] }) {
  return <Pestanas etiqueta={etiqueta} tabs={items.map((i) => ({ id: i.id, label: i.label, contenido: i.bloque }))} />;
}

const SECTION = "scroll-mt-36 border-t border-line py-10 lg:scroll-mt-24";
const LINK = "font-semibold text-banana-fg underline-offset-4 hover:underline";

export function DocsBody() {
  const live = ENDPOINTS.filter((e) => e.status === "live");
  const beta = ENDPOINTS.filter((e) => e.status === "beta");

  const nav: NavSection[] = [
    { title: "Guías", items: GUIDES },
    ...GROUPS.map((g) => ({
      title: g.title,
      items: ENDPOINTS.filter((e) => e.group === g.id).map((e) => ({
        id: e.id,
        label: e.title,
        method: e.method,
        badge: e.status,
      })),
    })),
  ];

  return (
    <>
    {/* La ruta va primero, antes del selector fijo de móvil, como en el resto del sitio. */}
    <Rutas />
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <aside className="contents lg:block lg:pt-2">
        <DocsNav sections={nav} />
      </aside>

      <div className="min-w-0">
        {/* ───────── Introducción ───────── */}
        <section id="introduccion" aria-labelledby="introduccion-title" className="scroll-mt-36 pb-10 lg:scroll-mt-24">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface/75 p-5 shadow-1 backdrop-blur-md sm:p-7">
            <div className="pointer-events-none absolute right-6 top-6 hidden rotate-6 sm:block" aria-hidden>
              <MonkeyMark className="size-16 drop-shadow-xl md:size-20" />
            </div>
            <p className="text-eyebrow mb-2 flex items-center gap-2 text-banana-fg">
              <IconCode className="size-4" /> Documentación · v1
            </p>
            <h1 id="introduccion-title" className="max-w-xl text-h2 text-ink">
              La API de Mongli.mou
            </h1>
            <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-lg">
              API REST con JSON para validar datos, leer la red Stellar, cotizar depósitos y retiros en pesos y probar webhooks firmados.{" "}
              <strong className="text-ink">En vivo</strong> responde hoy; <strong className="text-ink">Beta</strong> es el diseño
              de lo que sigue.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a
                href="/openapi.json"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-banana px-4 text-[15px] font-semibold text-banana-ink shadow-glow transition-colors hover:bg-banana-strong"
              >
                <FileJson className="size-4" aria-hidden /> OpenAPI 3.1
              </a>
              <Link
                href="/en#quickstart"
                hrefLang="en"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-banana/50 bg-banana-soft/40 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-banana"
              >
                <Send className="size-4 text-banana-fg" aria-hidden /> Quickstart
              </Link>
              <a
                href="#status"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 text-[15px] font-semibold text-ink transition-colors hover:border-accent hover:text-accent-fg"
              >
                <Gauge className="size-4" aria-hidden /> Estado del servicio
              </a>
            </div>
            <p className="mt-3 text-sm text-muted">
              Quickstart del flujo de dinero, en seis pasos con curl: llaves, cuenta de testnet, cotización, orden de rampa liquidada en
              testnet (SPEI simulado), pago y saldo reclamable. <span lang="en">In English.</span>
            </p>
            <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm">
              {[
                { k: "En vivo", v: String(live.length), d: "endpoints" },
                { k: "Beta", v: String(beta.length), d: "endpoints" },
                { k: "Límite", v: "60", d: "peticiones/min" },
                { k: "Formato", v: "JSON", d: "UTF-8" },
              ].map((s) => (
                <div key={s.k} className="flex items-baseline gap-1.5">
                  <dt className="text-subtle">{s.k}</dt>
                  <dd className="font-mono font-bold text-ink">
                    {s.v} <span className="text-xs font-medium text-muted">{s.d}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-8 grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                Todas las rutas viven bajo <code>{API_BASE}</code>. JSON de ida y vuelta, fechas en ISO 8601 (UTC).
              </p>
              <Mas resumen="Montos, fuentes de datos y OpenAPI">
                <p>
                  En los endpoints beta los montos irán como decimal en texto (<code>&quot;25.00&quot;</code>) para no perder
                  centavos.
                </p>
                <p>
                  Los endpoints en vivo consultan servicios reales: <strong>Horizon</strong> de Stellar (mainnet y testnet), el
                  libro de órdenes de Stellar (SDEX), un proveedor público de tipo de cambio y DNS para los registros MX. Si uno
                  falla, la respuesta lo dice; nunca inventamos el dato.
                </p>
                <p>
                  ¿Prefieres tu propio cliente? Importa la especificación{" "}
                  <a href="/openapi.json" className={LINK}>
                    OpenAPI 3.1
                  </a>{" "}
                  en Postman, Insomnia o tu generador de SDK favorito.
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0">
              <p className="mb-2 text-sm font-semibold text-ink">Tu primera petición</p>
              <CodeBlock code={QUICKSTART} lang="bash" title="Validar una CLABE" />
            </div>
          </div>
        </section>

        {/* ───────── Autenticación ───────── */}
        <section id="autenticacion" aria-labelledby="autenticacion-title" className={SECTION}>
          <SectionTitle id="autenticacion" eyebrow="Guía" title="Autenticación" icon={<KeyRound className="size-4" aria-hidden />} />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                <strong>Sin llave:</strong> verificación, red, cotización y estado son públicos (límite por IP).{" "}
                <strong>Con llave de prueba:</strong> crea un par en la{" "}
                <Link href="/consola" className={LINK}>
                  consola
                </Link>{" "}
                o con <code>POST /keys</code>, sin cuenta ni correo, y mándala como <code>Authorization: Bearer …</code>.
              </p>
              <ul className="space-y-2">
                <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                  <code>sk_test_…</code> <Badge tone="danger" className="ml-1">secreta</Badge>
                  <p className="mt-1">
                    Solo en tu servidor. Abre <code>/me</code> y <code>/webhooks/*</code>, y en <code>/verify/*</code> y{" "}
                    <code>/quote</code> sube tu límite a 300 por minuto. Nunca en el navegador, una app móvil ni un repositorio.
                  </p>
                </li>
                <li className="rounded-xl border border-line bg-surface-2/50 px-4 py-3">
                  <code>pk_test_…</code> <Badge tone="neutral" className="ml-1">publicable</Badge>
                  <p className="mt-1">
                    Puede ir en el frontend. En <code>/verify/*</code> y <code>/quote</code> identifica tu app pero no sube el
                    límite; en los endpoints privados responde <code>403</code>.
                  </p>
                </li>
              </ul>
              <p>
                Las llaves de prueba <strong>vencen a los 30 días</strong> y todavía <strong>no se pueden revocar</strong>. Las{" "}
                <code>_live_</code> no existen todavía; llegarán con mainnet.
              </p>
              <Mas resumen="CORS, revocación e idempotencia (beta)">
                <p>
                  <strong>CORS:</strong> <code>/verify/*</code> y <code>/quote</code> responden a páginas de otro dominio
                  (<code>Access-Control-Allow-Origin: *</code>, sin credenciales). El preflight solo admite{" "}
                  <code>Content-Type</code>, así que desde otro sitio esas llamadas van sin llave y cuentan por IP. Las rutas que
                  usan <code>sk_test</code> no tienen CORS.
                </p>
                <p>No se pueden revocar porque no hay base de datos donde anotarlas.</p>
                <p>
                  <strong>Idempotencia</strong> <span className="ml-1 align-middle"><StatusBadge status="beta" /></span>: los{" "}
                  <code>POST</code> beta que creen un recurso o muevan dinero exigirán el encabezado <code>Idempotency-Key</code> (un
                  UUID tuyo). Si la red se corta y reintentas con la misma llave, recibes la misma respuesta y{" "}
                  <strong>nunca se cobra dos veces</strong>. La llave se guardará 24 h; reusarla con otro cuerpo dará{" "}
                  <code>422 idempotency_mismatch</code> y si la primera sigue en curso, <code>409 idempotency_in_progress</code>.
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0 space-y-4">
              <Codigos
                etiqueta="Ejemplos de autenticación"
                items={[
                  { id: "crear", label: "Crear llave", bloque: <CodeBlock code={CREATE_KEYS} lang="bash" title="Crear y usar una llave" /> },
                  { id: "peticion", label: "Petición", bloque: <CodeBlock code={AUTH_HEADER} lang="http" title="Petición autenticada" /> },
                ]}
              />
              <div role="note" className="flex gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-ink">
                <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                <p>
                  Si una llave secreta se filtra, deja de usarla y crea otra: hoy no hay forma de revocarla y vence sola a los 30
                  días. Las de prueba no tocan dinero. Mongli nunca te pedirá tu llave por correo ni por chat.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ───────── Webhooks ───────── */}
        <section id="webhooks" aria-labelledby="webhooks-title" className={SECTION}>
          <SectionTitle id="webhooks" eyebrow="Guía · modo prueba" title="Webhooks firmados" icon={<Webhook className="size-4" aria-hidden />} />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                Firmamos con <strong>Standard Webhooks</strong>: cualquier librería de ese estándar los verifica.
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  Pide tu secreto con <code>GET /webhooks/secret</code> y guárdalo en tu servidor (<code>whsec_…</code>).
                </li>
                <li>
                  Lee el cuerpo <strong>crudo</strong>, calcula la firma y compárala en tiempo constante. Rechaza timestamps con más
                  de 5 minutos de diferencia.
                </li>
                <li>
                  Responde <code>2xx</code> rápido. Si respondes 5xx, 408 o 429, o no contestas en 5 s, reintentamos: 3 intentos
                  con espera de 0.8 s y 2 s. No seguimos redirecciones.
                </li>
              </ol>
              <p>
                <strong>Lo que existe hoy:</strong> <code>POST /webhooks/test</code> manda un evento de ejemplo (
                <code>ramp.order.created</code>, <code>ramp.order.completed</code> o <code>verification.completed</code>) con{" "}
                <code>simulated: true</code> y <code>livemode: false</code>, y te devuelve el registro de intentos. Todavía no se
                registran URLs para eventos reales: eso llega con la base de datos.
              </p>
              <Mas resumen="Encabezados y URLs permitidas">
                <p>
                  Cada envío trae tres encabezados: <code>webhook-id</code> (igual en todos los reintentos, para deduplicar),{" "}
                  <code>webhook-timestamp</code> (segundos Unix) y <code>webhook-signature</code> (<code>v1,</code> + HMAC-SHA256
                  en base64 de <code>id.timestamp.cuerpo</code>).
                </p>
                <p>
                  Solo enviamos a <code>https</code> en el puerto 443, a dominios que resuelven a IPs públicas. Rechazamos IPs
                  escritas a mano, hosts internos, credenciales en la URL y redes privadas, de metadatos o de documentación.
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta="Ejemplos de webhooks"
                items={[
                  { id: "verificar", label: "Verificar firma", bloque: <CodeBlock code={WEBHOOK_VERIFY} lang="ts" title="Verificar la firma (Node, sin dependencias)" maxHeight="28rem" /> },
                  { id: "recibe", label: "Lo que recibes", bloque: <CodeBlock code={WEBHOOK_REQUEST} lang="http" title="Lo que recibe tu servidor" /> },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Rampa en testnet ───────── */}
        <section id="rampa-testnet-guia" aria-labelledby="rampa-testnet-guia-title" className={SECTION}>
          <SectionTitle
            id="rampa-testnet-guia"
            eyebrow="Guía · testnet"
            title="Rampa de prueba con liquidación real"
            icon={<ArrowLeftRight className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                El SPEI es <strong>simulado</strong> (la CLABE y la referencia son de demostración); la liquidación es{" "}
                <strong>real en la testnet de Stellar</strong>: un pago firmado desde nuestra cuenta pública, con memo de texto{" "}
                <code>mongli:onr_test_…</code>, hash y ledger que puedes abrir en stellar.expert.
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  <code>POST /ramp/orders</code> cotiza en vivo (<strong>
                    de {QUOTE_LIMITS.minMxn} a {QUOTE_LIMITS.maxMxn.toLocaleString("en-US")} MXN por orden
                  </strong>) y te devuelve un <code>token</code> firmado. Guárdalo: es la única
                  forma de consultar o liquidar la orden. Vence a los 25 minutos.
                </li>
                <li>
                  <code>POST /ramp/orders/{"{id}"}/simulate-deposit</code> envía USDC de prueba de Circle si tu cuenta tiene
                  trustline y hay liquidez en el DEX de testnet; si no, XLM de prueba con equivalencia simbólica. Tope: {SETTLEMENT_CAPS.USDC} USDC o{" "}
                  {SETTLEMENT_CAPS.XLM} XLM por orden.
                </li>
                <li>
                  <code>GET /ramp/orders/{"{id}"}?token=…</code> deriva el estado de Horizon: <code>awaiting_deposit</code>,{" "}
                  <code>sending</code>, <code>completed</code> o <code>expired</code>.
                </li>
              </ol>
              <Mas resumen="Idempotencia, reintentos y evidencia">
                <p>
                  No hay base de datos: por eso el token es la única forma de seguir la orden. Los estados usan los mismos nombres
                  que la base.
                </p>
                <p>
                  <strong>Idempotencia sin base:</strong> antes de pagar buscamos en Horizon un pago de nuestra cuenta con el memo de la
                  orden. Si ya existe, devolvemos ese hash. Reintentar después de un error o de un corte de red es seguro.
                </p>
                <p>
                  <strong>Si la red tarda:</strong> <code>503 settlement_pending</code> (el pago pudo salir y Horizon aún no lo muestra) y{" "}
                  <code>503 horizon_lagging</code> (Horizon va atrasado y no podemos descartar que ya se haya pagado) traen{" "}
                  <code>Retry-After: 30</code>; <code>settlement_lookup_incomplete</code> trae <code>Retry-After: 60</code> y no envió
                  nada. No son fallas del pago: espera lo que pide el encabezado, consulta <code>GET /ramp/orders/{"{id}"}</code> con espera
                  creciente y, si sigue en <code>awaiting_deposit</code>, vuelve a simular. El widget de{" "}
                  <Link href="/rampas" className="font-semibold text-ink underline underline-offset-4">
                    /rampas
                  </Link>{" "}
                  hace exactamente eso.
                </p>
                <p>
                  Todas las liquidaciones están en{" "}
                  <Link href="/evidencia" className="font-semibold text-ink underline underline-offset-4">
                    /evidencia
                  </Link>{" "}
                  y la cuenta aparece en <code>ACCOUNTS</code> de nuestro{" "}
                  <a href="/.well-known/stellar.toml" className="font-semibold text-ink underline underline-offset-4">
                    stellar.toml
                  </a>{" "}
                  (SEP-1, red de testnet).
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta="Ejemplos de la rampa de prueba"
                items={[
                  { id: "curl", label: "curl", bloque: <CodeBlock code={RAMP_FLOW} lang="bash" title="Del pedido al hash, con curl (respuestas reales, abreviadas)" maxHeight="28rem" /> },
                  { id: "ts", label: "Confirmación (TS)", bloque: <CodeBlock code={RAMP_CONFIRM} lang="ts" title="Esperar la confirmación respetando Retry-After" maxHeight="28rem" /> },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Pagos en testnet ───────── */}
        <section id="pagos-testnet-guia" aria-labelledby="pagos-testnet-guia-title" className={SECTION}>
          <SectionTitle
            id="pagos-testnet-guia"
            eyebrow="Guía · testnet"
            title="Pagos y saldos reclamables en testnet"
            icon={<Send className="size-4" aria-hidden />}
          />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                Con tu <code>sk_test</code> mueves <strong>XLM y USDC de prueba reales en la testnet de Stellar</strong> desde
                nuestra cuenta pública, con hash, ledger y enlace a stellar.expert. No tienen valor real y mainnet no está
                disponible.
              </p>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  <code>POST /payments</code> paga directo a una cuenta G…. Si no existe y mandas 1 XLM o más, el pago la crea. En
                  USDC la cuenta necesita trustline al USDC de prueba de Circle; lo compramos en el DEX de testnet con XLM.
                </li>
                <li>
                  <code>POST /claims</code> deja un <strong>saldo reclamable</strong> que se reclama desde testnet antes de N días
                  (7 por omisión, hasta 30). Después del plazo solo nuestra cuenta lo puede recuperar.
                </li>
                <li>
                  <code>GET /payments/{"{id}"}</code> y <code>GET /claims/{"{id}"}</code> reconstruyen todo desde Horizon.
                </li>
              </ol>
              <p>
                <strong>Topes y límites:</strong> {PAYMENT_CAPS.XLM} XLM o {PAYMENT_CAPS.USDC} USDC por movimiento (para USDC gastamos hasta{" "}
                {MAX_SOURCE_XLM_FOR_USDC} XLM en el DEX), {MOVEMENTS_PER_HOUR_PER_APP} por hora por app, {MOVEMENTS_PER_HOUR_PER_IP} por IP y{" "}
                {MOVEMENTS_PER_HOUR_GLOBAL} en total; además, {ATTEMPTS_PER_HOUR_PER_APP} intentos por hora por app y {ATTEMPTS_PER_HOUR_PER_IP} por
                IP, contando los rechazados por destino o trustline (<code>429 attempts_limited</code>). Los reintentos idempotentes no
                gastan límite.
              </p>
              <Mas resumen="Idempotency-Key, destinos y webhooks">
                <p>
                  El saldo reclamable se reclama, por ejemplo, desde Stellar Laboratory con Freighter. No necesita cuenta ni
                  trustline para que lo creemos. Las consultas <code>GET</code> solo responden a la app que creó el movimiento.
                </p>
                <p>
                  <strong>Idempotency-Key obligatoria y sin base de datos.</strong> Convertimos tu llave (con HMAC y tu app) en una marca de
                  32 bytes que viaja en el memo hash de la transacción, y esa misma transacción crea una <strong>cuenta marcador</strong>{" "}
                  de 1 XLM de prueba que solo nuestro servidor puede calcular. Antes de enviar buscamos esa cuenta: si ya existe, respondemos{" "}
                  <code>200</code> con <code>Idempotent-Replayed: true</code>; si el cuerpo es otro, <code>422 idempotency_mismatch</code>.
                  No hay ventana de 24 h: la llave vale mientras exista la testnet, y si dos envíos con la misma llave compiten, la red
                  rechaza el segundo. Por eso todavía no aceptamos un <code>memo</code> propio.
                </p>
                <p>
                  Contratos <code>C…</code> y cuentas <code>M…</code> llegan en la siguiente fase (<code>400 unsupported_destination</code>).
                </p>
                <p>
                  <strong>Webhooks:</strong> manda <code>webhookUrl</code> en el cuerpo y, al terminar, te llega{" "}
                  <code>payment.completed</code> o <code>claim.created</code> firmado con tu <code>whsec_</code> (Standard Webhooks, hasta 3
                  intentos en ~15 s). Sin base de datos no hay registro de URLs ni reintentos posteriores; un reintento idempotente no lo
                  reenvía, salvo que el primer intento respondiera <code>503 payment_pending</code> en la misma instancia. Para probar tu receptor sin mover dinero usa <code>POST /webhooks/test</code> con esos tipos.
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta="Ejemplos de pagos en testnet"
                items={[
                  { id: "curl", label: "curl", bloque: <CodeBlock code={PAYMENTS_FLOW} lang="bash" title="Pago y saldo reclamable con curl (respuestas reales, abreviadas)" maxHeight="28rem" /> },
                  { id: "ts", label: "Reintentos (TS)", bloque: <CodeBlock code={PAYMENTS_RETRY} lang="ts" title="Reintentar sin pagar dos veces" maxHeight="28rem" /> },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Errores ───────── */}
        <section id="errores" aria-labelledby="errores-title" className={SECTION}>
          <SectionTitle id="errores" eyebrow="Guía" title="Errores" icon={<TriangleAlert className="size-4" aria-hidden />} />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                <code>2xx</code> salió bien, <code>4xx</code> hay algo que corregir en la petición y <code>5xx</code> es falla
                nuestra o de un servicio externo. Todo error trae un <code>code</code> estable en <code>snake_case</code> y un{" "}
                <code>message</code> en español: decide con el <code>code</code>, no con el texto (el texto puede mejorar).
              </p>
              <p>
                Una verificación que no pasa (por ejemplo, una CLABE con dígito incorrecto) <strong>no es un error</strong>: responde{" "}
                <code>200</code> con <code>ok: false</code> y el detalle en <code>checks</code>.
              </p>
            </Prose>
            <div className="min-w-0">
              <CodeBlock code={ERROR_EXAMPLE} lang="json" title="Cuerpo de error · 400" />
            </div>
          </div>
          <Detalle resumen={`Ver los ${ERROR_CODES.length} códigos de error`} className="mt-5">
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">Códigos de error</caption>
                <thead className="bg-surface-2 text-xs text-subtle">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      HTTP<span className="sm:hidden"> · code</span>
                    </th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">code</th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold md:table-cell">Cuándo pasa</th>
                    <th scope="col" className="hidden px-4 py-2.5 font-semibold sm:table-cell">Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {ERROR_CODES.map((e) => (
                    <tr key={`${e.http}:${e.code}`} className="border-t border-line">
                      <td className="px-4 py-3 align-top font-mono font-semibold text-ink">
                        {e.http}
                        <div className="mt-1 break-words text-[13px] font-normal text-banana-fg sm:hidden">{e.code}</div>
                        <p className="mt-1.5 font-sans font-normal text-muted md:hidden">{e.when}</p>
                        <div className="mt-2 sm:hidden">
                          <StatusBadge status={e.live ? "live" : "beta"} />
                        </div>
                      </td>
                      <td className="hidden break-words px-4 py-3 align-top font-mono text-[13px] text-banana-fg sm:table-cell">{e.code}</td>
                      <td className="hidden px-4 py-3 align-top text-muted md:table-cell">{e.when}</td>
                      <td className="hidden px-4 py-3 align-top sm:table-cell">
                        <StatusBadge status={e.live ? "live" : "beta"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Detalle>
        </section>

        {/* ───────── Límites ───────── */}
        <section id="limites" aria-labelledby="limites-title" className={SECTION}>
          <SectionTitle id="limites" eyebrow="Guía" title="Límites y caché" icon={<Gauge className="size-4" aria-hidden />} />
          <div className="grid gap-6 xl:grid-cols-2 xl:gap-8">
            <Prose>
              <p>
                Sin llave, cada IP puede hacer <strong>60 peticiones por minuto</strong>; con una <code>sk_test</code> en{" "}
                <code>/verify/*</code> y <code>/quote</code> sube a <strong>300 por minuto por app</strong>. Al pasarte recibes{" "}
                <code>429 rate_limited</code> con <code>Retry-After</code> en segundos.
              </p>
              <p>
                Límites propios: <strong>5 pares de llaves por hora</strong> desde una IP y <strong>10 webhooks de prueba por
                minuto</strong> por llave.
              </p>
              <p>
                <strong>
                  Rampa de prueba: de {QUOTE_LIMITS.minMxn} a {QUOTE_LIMITS.maxMxn.toLocaleString("en-US")} MXN por orden
                </strong>{" "}
                (en retiro, su equivalente en USDC o XLM). Fuera de rango: <code>400 amount_too_low</code> o{" "}
                <code>amount_too_high</code>.
              </p>
              <Mas resumen="Encabezados, caché y tiempos de espera">
                <p>
                  El 429 usa el formato de error de siempre. Cada respuesta trae <code>X-RateLimit-Limit</code>,{" "}
                  <code>X-RateLimit-Remaining</code> y <code>X-RateLimit-Reset</code> (época Unix) para que sepas cuánto te queda.
                </p>
                <p>
                  Las lecturas de red tienen caché corta para cuidar a Horizon: <code>/network</code> 10 s, <code>/quote</code>{" "}
                  15 s y <code>/status</code> 20 s. Cada consulta a un servicio externo se corta a los <strong>6 s</strong> y se
                  informa como error (<code>503</code>) en lugar de quedarse colgada.
                </p>
                <p>
                  Las respuestas con llave llevan <code>X-Mongli-App</code> y <code>Cache-Control: private, no-store</code>. Los
                  contadores viven en la memoria de cada servidor: son una protección básica, no una cuota exacta.
                </p>
              </Mas>
            </Prose>
            <div className="min-w-0">
              <Codigos
                etiqueta="Ejemplos de límites"
                items={[
                  { id: "429", label: "Respuesta 429", bloque: <CodeBlock code={RATE_EXAMPLE} lang="http" title="Respuesta 429" /> },
                  { id: "backoff", label: "Backoff", bloque: <CodeBlock code={BACKOFF} lang="ts" title="Reintentos con backoff" /> },
                ]}
              />
            </div>
          </div>
        </section>

        {/* ───────── Referencia ───────── */}
        {GROUPS.map((g) => (
          <div key={g.id} id={g.id} className="scroll-mt-36 pt-8 lg:scroll-mt-24">
            <div className="rounded-2xl border border-line bg-surface/60 px-5 py-4 backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2.5">
                <BookOpen className="size-5 text-banana-fg" aria-hidden />
                <h2 className="text-xl font-bold text-ink">{g.title}</h2>
                <StatusBadge status={g.status} />
                <span className="text-sm text-subtle">
                  {ENDPOINTS.filter((e) => e.group === g.id).length} endpoints
                </span>
              </div>
              <TextoPartido texto={g.description} className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted" />
            </div>
            {ENDPOINTS.filter((e) => e.group === g.id).map((ep) => (
              <EndpointSection key={ep.id} ep={ep} />
            ))}
          </div>
        ))}

        <p className="mt-6 border-t border-line pt-6 text-sm text-subtle">
          ¿Falta algo o encontraste un error en la documentación? La especificación completa vive en{" "}
          <a href="/openapi.json" className={LINK}>
            /openapi.json
          </a>
          .
        </p>
      </div>
    </div>
    </>
  );
}
