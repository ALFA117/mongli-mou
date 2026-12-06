"use client";

/* Consola de desarrollador en MODO PRUEBA.
   - Crea un par sk_test / pk_test firmado por el servidor (sin base de datos).
   - La sk_test se muestra completa una sola vez. Solo se guarda en localStorage si el usuario lo elige.
   - Lee /me y el whsec, y manda webhooks de prueba (eventos simulados) a la URL que el usuario escriba.
   Nada de esto mueve dinero: son llaves y eventos de prueba. */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  RotateCcw,
  Send,
  TriangleAlert,
  Webhook,
} from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { CodeBlock, CodeTabs, CopyButton } from "@/components/devdocs/CodeBlock";
import { SITE } from "@/lib/site";
import { curlSnippet, VERIFY_NODE } from "./snippets";

const STORAGE_KEY = "mongli.consola.sk_test";
const EVENT_TYPES = [
  { value: "ramp.order.created", label: "ramp.order.created · orden creada" },
  { value: "ramp.order.completed", label: "ramp.order.completed · orden completada" },
  { value: "verification.completed", label: "verification.completed · verificación lista" },
  { value: "payment.completed", label: "payment.completed · pago en testnet" },
  { value: "claim.created", label: "claim.created · saldo reclamable" },
] as const;

type ApiErr = { status: number; code: string; message: string };
type Limits = { requestsPerMinute: number; webhookTestsPerMinute: number; keysPerHourPerIp: number; keyLifetimeDays: number };
type Created = {
  app: string;
  secretKey: string;
  publishableKey: string;
  createdAt: string;
  expiresAt: string;
  devSecret: boolean;
};
type Me = { app: string; mode: string; createdAt: string; expiresAt: string; revocable: boolean; limits: Limits };
type Secret = { secret: string; toleranceSeconds: number };
type Attempt = { attempt: number; sentAt: string; status: number | null; ok: boolean; latencyMs: number; excerpt: string; error?: string };
type TestResult = {
  delivered: boolean;
  url: string;
  event: { id: string; type: string };
  payload: string;
  headers: Record<string, string>;
  attempts: Attempt[];
};
type Load<T> = { state: "idle" | "loading" | "ok" | "error"; data?: T; error?: ApiErr };

async function api<T>(path: string, init: RequestInit & { key?: string } = {}): Promise<T> {
  const { key, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw {
      status: 0,
      code: timeout ? "timeout" : "network",
      message: timeout ? "El servidor tardó demasiado en responder." : "No pudimos conectar con el servidor. Revisa tu conexión.",
    } satisfies ApiErr;
  }
  const json = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) {
    throw {
      status: res.status,
      code: json?.error?.code ?? "http_error",
      message: json?.error?.message ?? `El servidor respondió HTTP ${res.status}.`,
    } satisfies ApiErr;
  }
  return json as T;
}

const asErr = (e: unknown): ApiErr =>
  e && typeof e === "object" && "code" in e ? (e as ApiErr) : { status: 0, code: "unknown", message: "Algo falló. Intenta de nuevo." };

const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const mask = (v: string, keep = 10) => (v.length > keep + 6 ? `${v.slice(0, keep)}••••••${v.slice(-4)}` : v);

/* ------------------------------------------------------------------ */

export function ConsoleApp() {
  const toast = useToast();
  const [origin, setOrigin] = useState(SITE.url);
  const [key, setKey] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [showOnce, setShowOnce] = useState(false);
  const [remember, setRemember] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<ApiErr | null>(null);
  const [me, setMe] = useState<Load<Me>>({ state: "idle" });
  const [secret, setSecret] = useState<Load<Secret>>({ state: "idle" });
  const [pasted, setPasted] = useState("");
  const [pasteErr, setPasteErr] = useState<string | undefined>();
  const keyPanelRef = useRef<HTMLDivElement>(null);

  const loadMe = useCallback(async (k: string) => {
    setMe({ state: "loading" });
    try {
      setMe({ state: "ok", data: await api<Me>("/api/v1/me", { key: k }) });
    } catch (e) {
      setMe({ state: "error", error: asErr(e) });
    }
  }, []);

  const loadSecret = useCallback(async (k: string) => {
    setSecret({ state: "loading" });
    try {
      setSecret({ state: "ok", data: await api<Secret>("/api/v1/webhooks/secret", { key: k }) });
    } catch (e) {
      setSecret({ state: "error", error: asErr(e) });
    }
  }, []);

  const activateKey = useCallback(
    (k: string) => {
      setKey(k);
      void loadMe(k);
      void loadSecret(k);
    },
    [loadMe, loadSecret],
  );

  // Origen real y llave recordada (solo en el navegador, después de montar).
  useEffect(() => {
    const t = setTimeout(() => {
      setOrigin(window.location.origin);
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(STORAGE_KEY);
      } catch {
        /* almacenamiento bloqueado: seguimos sin llave recordada */
      }
      if (stored && /^sk_test_/.test(stored)) {
        setRemember(true);
        activateKey(stored);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [activateKey]);

  const persist = (k: string | null, on: boolean) => {
    try {
      if (on && k) window.localStorage.setItem(STORAGE_KEY, k);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* sin almacenamiento: la llave solo vive en esta pestaña */
    }
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setCreateErr(null);
    try {
      const data = await api<Created>("/api/v1/keys", { method: "POST" });
      setCreated(data);
      setShowOnce(true);
      persist(data.secretKey, remember);
      activateKey(data.secretKey);
      toast({ tone: "success", title: "Llave de prueba creada", body: "Cópiala ahora: no la volveremos a mostrar." });
      requestAnimationFrame(() => keyPanelRef.current?.focus());
    } catch (e) {
      setCreateErr(asErr(e));
    } finally {
      setCreating(false);
    }
  };

  const forget = () => {
    persist(null, false);
    setKey(null);
    setCreated(null);
    setShowOnce(false);
    setRemember(false);
    setMe({ state: "idle" });
    setSecret({ state: "idle" });
  };

  const onPaste = (e: React.FormEvent) => {
    e.preventDefault();
    const v = pasted.trim();
    if (!/^sk_test_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v)) {
      setPasteErr(v.startsWith("pk_test_") ? "Esa es la llave pública. Aquí va la secreta (sk_test_…)." : "Pega una llave que empiece con sk_test_.");
      return;
    }
    setPasteErr(undefined);
    setPasted("");
    setCreated(null);
    setShowOnce(false);
    persist(v, remember);
    activateKey(v);
  };

  const toggleRemember = (on: boolean) => {
    setRemember(on);
    persist(key, on);
  };

  return (
    <div className="grid min-w-0 gap-6">
      {/* 1. Llave */}
      <Card className="min-w-0 overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="accent">Modo prueba</Badge>
              <Badge tone="neutral">Sin base de datos</Badge>
            </div>
            <h2 className="text-h3 flex items-center gap-2 text-ink">
              <KeyRound className="size-5 shrink-0 text-banana-fg" aria-hidden /> 1. Tu llave de prueba
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted">
              Un par <code className="font-mono text-ink">sk_test_</code> (secreta, para tu servidor) y{" "}
              <code className="font-mono text-ink">pk_test_</code> (pública). Vencen a los 30 días y{" "}
              <strong className="text-ink">todavía no se pueden revocar</strong>: no hay base de datos donde anotarlas. Si se
              filtra una, deja de usarla y crea otra.
            </p>
          </div>
          {!key && (
            <Button onClick={create} disabled={creating} className="w-full shrink-0 sm:w-auto">
              {creating ? <BananaSpinner className="size-5" /> : <KeyRound className="size-4" aria-hidden />}
              {creating ? "Creando…" : "Crear llave de prueba"}
            </Button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {createErr && (
            <ErrorBox err={createErr} onRetry={create} retryLabel="Reintentar" className="mb-5" />
          )}

          {!key && !createErr && (
            <form onSubmit={onPaste} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label="¿Ya tienes una? Pega tu sk_test"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="sk_test_…"
                autoComplete="off"
                spellCheck={false}
                error={pasteErr}
                className="min-w-0"
              />
              <Button type="submit" variant="secondary" className="w-full sm:w-auto">
                Usar llave
              </Button>
            </form>
          )}

          {key && (
            <div ref={keyPanelRef} tabIndex={-1} className="grid min-w-0 gap-4 outline-none">
              {showOnce && created ? (
                <div className="min-w-0 rounded-xl border border-banana/50 bg-banana-soft p-4" role="region" aria-label="Llave secreta recién creada">
                  <p className="flex items-start gap-2 text-sm font-semibold text-ink">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-banana-fg" aria-hidden />
                    Copia tu llave secreta ahora. Es la única vez que la mostramos completa.
                  </p>
                  <div className="mt-3 flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
                    <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">
                      {created.secretKey}
                    </code>
                    <CopyButton value={created.secretKey} label="Copiar llave secreta" />
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Úsala solo desde tu servidor (variable de entorno). Nunca la pongas en el navegador ni en un repositorio.
                  </p>
                  <Button variant="secondary" className="mt-3" onClick={() => setShowOnce(false)}>
                    <Check className="size-4" aria-hidden /> Ya la guardé, ocultarla
                  </Button>
                </div>
              ) : (
                <KeyRow label="Llave secreta" value={mask(key, 14)} />
              )}

              {created && <KeyRow label="Llave pública" value={created.publishableKey} copy hint="Esta sí puede ir en el navegador." />}
              {created?.devSecret && (
                <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Este servidor está en desarrollo y firma con un secreto de desarrollo público: estas llaves solo sirven aquí.
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => toggleRemember(e.target.checked)}
                    className="size-5 shrink-0 cursor-pointer accent-[var(--banana)]"
                  />
                  <span>
                    Recordar la llave en este navegador
                    <span className="block text-xs text-subtle">Se guarda en localStorage de este equipo. Desmárcalo en equipos compartidos.</span>
                  </span>
                </label>
                <Button variant="ghost" onClick={forget} className="self-start sm:self-auto">
                  <LogOut className="size-4" aria-hidden /> Olvidar llave
                </Button>
              </div>
            </div>
          )}
        </div>
      </Card>

      {key && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <MeCard load={me} onRetry={() => loadMe(key)} onForget={forget} />
          <SecretCard load={secret} onRetry={() => loadSecret(key)} />
        </div>
      )}

      {key && <WebhookTester sk={key} />}

      {/* Snippets */}
      <Card className="min-w-0 p-5 sm:p-6">
        <h2 className="text-h3 text-ink">Verifica la firma en tu servidor</h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          Firmamos con <strong className="text-ink">Standard Webhooks</strong>: encabezados{" "}
          <code className="font-mono text-ink">webhook-id</code>, <code className="font-mono text-ink">webhook-timestamp</code> y{" "}
          <code className="font-mono text-ink">webhook-signature</code>. También funciona cualquier librería compatible con ese
          estándar.
        </p>
        <CodeTabs
          className="mt-4"
          tabs={[
            { label: "Node", lang: "ts", code: VERIFY_NODE },
            { label: "cURL", lang: "bash", code: curlSnippet(origin) },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function KeyRow({ label, value, copy, hint }: { label: string; value: string; copy?: boolean; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-sm font-medium text-ink">{label}</p>
      <div className="flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
        <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">{value}</code>
        {copy && <CopyButton value={value} label={`Copiar ${label.toLowerCase()}`} />}
      </div>
      {hint && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

function ErrorBox({
  err,
  onRetry,
  retryLabel = "Reintentar",
  className = "",
}: {
  err: ApiErr;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={`flex min-w-0 gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 ${className}`}>
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0">
        <p className="break-words font-semibold text-ink">{err.message}</p>
        <p className="mt-1 font-mono text-xs text-muted">
          {err.status ? `HTTP ${err.status} · ` : ""}
          {err.code}
        </p>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            <RotateCcw className="size-4" aria-hidden /> {retryLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="flex min-h-24 items-center justify-center text-sm text-muted">
      <BananaSpinner className="size-5 text-banana" label={label} />
    </div>
  );
}

const KEY_DEAD = new Set(["invalid_api_key", "expired_api_key"]);

function MeCard({ load, onRetry, onForget }: { load: Load<Me>; onRetry: () => void; onForget: () => void }) {
  const d = load.data;
  return (
    <Card className="min-w-0 p-5 sm:p-6">
      <h2 className="text-h3 text-ink">2. Quién soy</h2>
      <p className="mt-1 font-mono text-xs text-subtle">GET /api/v1/me</p>
      <div className="mt-4">
        {load.state === "loading" && <Loading label="Leyendo tu llave…" />}
        {load.state === "error" && load.error && (
          <ErrorBox
            err={load.error}
            onRetry={KEY_DEAD.has(load.error.code) ? onForget : onRetry}
            retryLabel={KEY_DEAD.has(load.error.code) ? "Olvidar esta llave y crear otra" : "Reintentar"}
          />
        )}
        {load.state === "ok" && d && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
            <dt className="text-muted">App</dt>
            <dd className="min-w-0 break-all font-mono text-ink">{d.app}</dd>
            <dt className="text-muted">Modo</dt>
            <dd>
              <Badge tone="accent">Prueba</Badge>
            </dd>
            <dt className="text-muted">Creada</dt>
            <dd className="tabular text-ink">{fmtDate(d.createdAt)}</dd>
            <dt className="text-muted">Vence</dt>
            <dd className="tabular text-ink">{fmtDate(d.expiresAt)}</dd>
            <dt className="text-muted">Límite</dt>
            <dd className="text-ink">
              {d.limits.requestsPerMinute} peticiones por minuto en verify y quote
            </dd>
            <dt className="text-muted">Webhooks</dt>
            <dd className="text-ink">{d.limits.webhookTestsPerMinute} de prueba por minuto</dd>
            <dt className="text-muted">Revocable</dt>
            <dd className="text-ink">{d.revocable ? "Sí" : "No (vence sola)"}</dd>
          </dl>
        )}
      </div>
    </Card>
  );
}

function SecretCard({ load, onRetry }: { load: Load<Secret>; onRetry: () => void }) {
  const [reveal, setReveal] = useState(false);
  const d = load.data;
  return (
    <Card className="min-w-0 p-5 sm:p-6">
      <h2 className="text-h3 text-ink">3. Secreto de webhooks</h2>
      <p className="mt-1 font-mono text-xs text-subtle">GET /api/v1/webhooks/secret</p>
      <div className="mt-4">
        {load.state === "loading" && <Loading label="Pidiendo el secreto…" />}
        {load.state === "error" && load.error && KEY_DEAD.has(load.error.code) && (
          <p className="text-sm text-muted">Necesitas una llave válida para ver el secreto de webhooks.</p>
        )}
        {load.state === "error" && load.error && !KEY_DEAD.has(load.error.code) && (
          <ErrorBox err={load.error} onRetry={onRetry} />
        )}
        {load.state === "ok" && d && (
          <div className="grid min-w-0 gap-3">
            <div className="flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
              <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">
                {reveal ? d.secret : mask(d.secret, 10)}
              </code>
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? "Ocultar secreto" : "Mostrar secreto"}
                aria-pressed={reveal}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#b4b8a7] transition-colors hover:bg-white/5 hover:text-[#ffd23f]"
              >
                {reveal ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
              <CopyButton value={d.secret} label="Copiar secreto de webhooks" />
            </div>
            <p className="text-sm text-muted">
              Guárdalo en tu servidor como <code className="font-mono text-ink">MONGLI_WEBHOOK_SECRET</code>. Es el mismo para
              todas las llaves de esta app y por ahora no se puede rotar. Tolerancia de reloj: {Math.round(d.toleranceSeconds / 60)} min.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function WebhookTester({ sk }: { sk: string }) {
  const typeId = useId();
  const [url, setUrl] = useState("");
  const [type, setType] = useState<string>(EVENT_TYPES[0].value);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [fieldErr, setFieldErr] = useState<string | undefined>();

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending) return;
    const u = url.trim();
    if (!u) {
      setFieldErr("Escribe la URL de tu receptor.");
      return;
    }
    if (!/^https?:\/\//i.test(u)) {
      setFieldErr("La URL debe empezar con https://");
      return;
    }
    setFieldErr(undefined);
    setErr(null);
    setResult(null);
    setSending(true);
    try {
      setResult(await api<TestResult>("/api/v1/webhooks/test", { method: "POST", key: sk, body: JSON.stringify({ url: u, type }) }));
    } catch (x) {
      const a = asErr(x);
      if (a.status === 400 && a.code.startsWith("url_")) setFieldErr(a.message);
      else if (a.status === 400 && (a.code === "invalid_url" || a.code === "dns_failed")) setFieldErr(a.message);
      else setErr(a);
    } finally {
      setSending(false);
    }
  };

  const lastOk = result?.attempts.find((a) => a.ok);

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge tone="accent">Evento simulado</Badge>
          <Badge tone="neutral">Hasta 3 intentos · ~15 s</Badge>
        </div>
        <h2 className="text-h3 flex items-center gap-2 text-ink">
          <Webhook className="size-5 shrink-0 text-banana-fg" aria-hidden /> 4. Manda un webhook de prueba
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          Mandamos un evento de ejemplo firmado a la URL que escribas. Los datos son inventados (dicen{" "}
          <code className="font-mono text-ink">&quot;simulated&quot;: true</code>): no hay órdenes ni dinero reales detrás.
        </p>
      </div>

      <form onSubmit={send} className="grid gap-4 p-5 sm:p-6 md:grid-cols-[1fr_16rem]" noValidate>
        <Input
          label="URL de tu receptor"
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://tu-dominio.com/webhooks/mongli"
          autoComplete="off"
          spellCheck={false}
          error={fieldErr}
          hint="Solo https:// en el puerto 443. Para probar puedes usar un servicio de inspección como webhook.site. En desarrollo local también se acepta http://localhost."
          className="min-w-0"
        />
        <div className="min-w-0">
          <label htmlFor={typeId} className="mb-1.5 block text-sm font-medium text-ink">
            Tipo de evento
          </label>
          <select
            id={typeId}
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="min-h-11 w-full min-w-0 cursor-pointer rounded-xl border border-line-strong bg-surface-2 px-4 py-2.5 text-base text-ink outline-none transition-colors focus:border-accent"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <Button type="submit" disabled={sending} className="w-full sm:w-auto">
            {sending ? <BananaSpinner className="size-5" /> : <Send className="size-4" aria-hidden />}
            {sending ? "Enviando… (hasta 15 s)" : "Mandar webhook de prueba"}
          </Button>
        </div>
      </form>

      <div className="border-t border-line p-5 sm:p-6" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {err ? (
            <motion.div key="err" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <ErrorBox err={err} onRetry={err.status === 429 ? undefined : () => void send()} />
            </motion.div>
          ) : result ? (
            <motion.div
              key={result.event.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="grid min-w-0 gap-4"
            >
              {result.delivered ? (
                <p className="flex items-start gap-2 rounded-xl border border-leaf/40 bg-leaf-soft p-4 font-semibold text-ink">
                  <Check className="mt-0.5 size-5 shrink-0 text-leaf-fg" aria-hidden />
                  <span className="min-w-0">
                    Entregado en el intento {lastOk?.attempt}{" "}
                    <span className="whitespace-nowrap font-mono text-sm font-semibold text-muted">
                      HTTP {lastOk?.status} · {lastOk?.latencyMs} ms
                    </span>
                  </span>
                </p>
              ) : (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft p-4 font-semibold text-ink">
                  <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                  <span className="min-w-0">
                    No se entregó después de {result.attempts.length} {result.attempts.length === 1 ? "intento" : "intentos"}
                  </span>
                </p>
              )}

              <ol className="grid gap-2" aria-label="Registro de intentos">
                {result.attempts.map((a) => (
                  <li key={a.attempt} className="min-w-0 rounded-xl border border-line bg-surface-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-ink">Intento {a.attempt}</span>
                      <span className={`font-mono text-xs font-semibold ${a.ok ? "text-leaf-fg" : "text-danger"}`}>
                        {a.status === null ? "sin respuesta" : `HTTP ${a.status}`}
                      </span>
                      <span className="tabular font-mono text-xs text-muted">{a.latencyMs} ms</span>
                      <span className="tabular font-mono text-xs text-subtle">{a.sentAt.slice(11, 19)} UTC</span>
                    </div>
                    {a.error && <p className="mt-1.5 break-words text-muted">{a.error}</p>}
                    {a.excerpt && (
                      <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-code p-2.5 font-mono text-xs text-[#e9e6d6]">
                        {a.excerpt}
                      </pre>
                    )}
                  </li>
                ))}
              </ol>

              <CodeBlock
                lang="http"
                title="Último envío · encabezados y cuerpo"
                maxHeight="20rem"
                code={`POST ${result.url}\n${Object.entries(result.headers)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join("\n")}\n\n${JSON.stringify(JSON.parse(result.payload), null, 2)}`}
              />
              <p className="text-xs text-subtle">
                El cuerpo se muestra con sangría para leerlo; la firma se calcula sobre el JSON compacto que viaja.
              </p>
            </motion.div>
          ) : (
            <motion.p key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-sm text-muted">
              Aquí verás cada intento: código HTTP, latencia y los primeros 300 bytes de lo que respondió tu receptor.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}
