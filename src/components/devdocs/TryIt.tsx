"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { KeyRound, Play, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { CodeBlock } from "./CodeBlock";
import type { Auth, Method, TryField } from "./spec";

/* Llave de prueba compartida por todos los paneles «Probar» de la página.
   Vive solo en memoria: no se guarda en localStorage y se pierde al recargar. */
let sharedKey = "";
const keyListeners = new Set<() => void>();
function setSharedKey(v: string) {
  sharedKey = v;
  keyListeners.forEach((l) => l());
}
function subscribeKey(l: () => void) {
  keyListeners.add(l);
  return () => {
    keyListeners.delete(l);
  };
}
function useSharedKey() {
  return useSyncExternalStore(
    subscribeKey,
    () => sharedKey,
    () => "",
  );
}

function maskKey(k: string) {
  return k.length > 24 ? `${k.slice(0, 14)}…${k.slice(-4)}` : k;
}

/** Panel para poner o crear la sk_test que usan los endpoints privados. */
function KeyPanel() {
  const key = useSharedKey();
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "loading" } | { kind: "error"; message: string }>({ kind: "idle" });

  const create = async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/v1/keys", { method: "POST", cache: "no-store" });
      const data = (await res.json().catch(() => null)) as { secretKey?: string; error?: { message?: string } } | null;
      if (!res.ok || !data?.secretKey) {
        setState({ kind: "error", message: data?.error?.message ?? `La API respondió ${res.status}.` });
        return;
      }
      setSharedKey(data.secretKey);
      setEditing(false);
      setState({ kind: "idle" });
    } catch {
      setState({ kind: "error", message: "No pudimos conectar con la API. Revisa tu conexión y reintenta." });
    }
  };

  if (key && !editing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface/70 px-3 py-2">
        <p className="flex min-w-0 items-center gap-2 text-sm text-muted">
          <KeyRound className="size-4 shrink-0 text-banana-fg" aria-hidden />
          <span className="min-w-0 break-all font-mono text-[13px] text-ink">{maskKey(key)}</span>
        </p>
        <Button
          type="button"
          variant="ghost"
          className="px-3"
          onClick={() => {
            setSharedKey("");
            setEditing(true);
          }}
        >
          <X className="size-4" aria-hidden /> Cambiar llave
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <Input
          label="Llave secreta de prueba"
          value={key}
          placeholder="sk_test_…"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0"
          onChange={(e) => setSharedKey(e.target.value.trim())}
        />
        <Button type="button" variant="secondary" loading={state.kind === "loading"} onClick={create}>
          {state.kind === "loading" ? "Creando…" : "Crear llave de prueba"}
        </Button>
      </div>
      {state.kind === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : (
        <p className="text-sm text-subtle">
          Solo vive en esta pestaña: no la guardamos y se borra al recargar. Fuera de esta página, la sk_test va solo en tu servidor.
        </p>
      )}
    </div>
  );
}

type Result =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "response"; http: number; ms: number; body: string; isJson: boolean }
  | { kind: "failed"; cause: string; fix: string };

const TIMEOUT_MS = 15_000;

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-ink">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full cursor-pointer rounded-xl border border-line-strong bg-surface-2 px-4 py-2.5 text-base text-ink outline-none transition-colors focus:border-accent"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function buildRequest(method: Method, path: string, fields: TryField[], values: Record<string, string>) {
  const query = new URLSearchParams();
  const body: Record<string, string | number> = {};
  for (const f of fields) {
    const raw = (values[f.name] ?? "").trim();
    if (f.target === "query") {
      if (raw) query.set(f.name, raw);
    } else {
      body[f.name] = f.kind === "number" && raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
    }
  }
  const qs = query.toString();
  const url = `/api/v1${path}${qs ? `?${qs}` : ""}`;
  const hasBody = method !== "GET" && Object.keys(body).length > 0;
  return { url, body: hasBody ? JSON.stringify(body) : undefined };
}

function statusTone(http: number) {
  if (http >= 200 && http < 300) return "bg-leaf-soft text-leaf-fg";
  if (http === 429 || (http >= 400 && http < 500)) return "bg-banana-soft text-banana-fg";
  return "bg-danger-soft text-danger";
}

export function TryIt({ method, path, fields, auth }: { method: Method; path: string; fields: TryField[]; auth?: Auth }) {
  const key = useSharedKey();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.defaultValue])),
  );
  const [result, setResult] = useState<Result>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  // Si el usuario sale de la página a mitad de una petición, se cancela y el panel vuelve a reposo
  // (con cacheComponents la página queda oculta, no desmontada: al volver no debe decir «tardó más de 15 s»).
  useEffect(
    () => () => {
      const ctrl = abortRef.current;
      if (!ctrl) return;
      abortRef.current = null;
      ctrl.abort("salida");
      setResult((r) => (r.kind === "loading" ? { kind: "idle" } : r));
    },
    [],
  );

  const preview = buildRequest(method, path, fields, values);

  const run = async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const timer = setTimeout(() => ctrl.abort("tiempo"), TIMEOUT_MS);
    setResult({ kind: "loading" });
    const t0 = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (preview.body) headers["Content-Type"] = "application/json";
      if (auth === "secret" && key) headers.Authorization = `Bearer ${key}`;
      const res = await fetch(preview.url, {
        method,
        headers,
        body: preview.body,
        signal: ctrl.signal,
        cache: "no-store",
      });
      const text = await res.text();
      const ms = Math.round(performance.now() - t0);
      let body = text;
      let isJson = false;
      try {
        const parsed = JSON.parse(text) as { secretKey?: unknown };
        // Al crear llaves desde «Probar», la sk_test queda lista para los endpoints privados.
        if (path === "/keys" && res.ok && typeof parsed?.secretKey === "string") setSharedKey(parsed.secretKey);
        body = JSON.stringify(parsed, null, 2);
        isJson = true;
      } catch {
        /* respuesta no JSON: se muestra tal cual */
      }
      if (!isJson && !res.ok) {
        setResult({
          kind: "failed",
          cause: res.status === 404 ? "Este endpoint todavía no responde en este servidor." : `El servidor respondió ${res.status} sin JSON.`,
          fix: "Puede estar desplegándose. Espera unos segundos y reintenta.",
        });
        return;
      }
      setResult({ kind: "response", http: res.status, ms, body: body || "(sin cuerpo)", isJson });
    } catch {
      if (ctrl !== abortRef.current) return; // otra petición la reemplazó
      const timedOut = ctrl.signal.aborted && ctrl.signal.reason === "tiempo";
      setResult({
        kind: "failed",
        cause: timedOut ? "La petición tardó más de 15 s." : "No pudimos conectar con la API.",
        fix: timedOut
          ? "Un servicio externo (Horizon o el tipo de cambio) puede estar lento. Reintenta en un momento."
          : "Revisa tu conexión a internet y reintenta.",
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const loading = result.kind === "loading";

  return (
    <div className="rounded-2xl border border-line bg-surface-2/60 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span className="grid size-7 place-items-center rounded-lg bg-banana text-banana-ink">
            <Play className="size-3.5" aria-hidden />
          </span>
          Probar en vivo
        </p>
        <span className="text-xs text-subtle">
          {auth === "secret" ? "Petición real desde tu navegador, con tu llave de prueba." : "Petición real desde tu navegador, sin llave."}
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
        className="space-y-3"
      >
        {auth === "secret" && <KeyPanel />}
        {fields.length > 0 && (
          <div
            className={`grid gap-3 ${
              fields.length > 2 ? "sm:grid-cols-3" : fields.length > 1 ? "sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)]" : ""
            }`}
          >
            {fields.map((f) =>
              f.kind === "select" ? (
                <Select
                  key={f.name}
                  label={f.label}
                  value={values[f.name]}
                  options={f.options ?? []}
                  onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))}
                />
              ) : (
                <Input
                  key={f.name}
                  label={f.label}
                  value={values[f.name]}
                  placeholder={f.placeholder}
                  hint={f.hint}
                  inputMode={f.inputMode}
                  type={f.kind === "number" ? "number" : "text"}
                  step={f.kind === "number" ? "any" : undefined}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="min-w-0"
                  onChange={(e) => setValues((s) => ({ ...s, [f.name]: e.target.value }))}
                />
              ),
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={false} disabled={loading} className="min-w-36">
            {loading ? <BananaSpinner className="size-4" /> : <Play className="size-4" aria-hidden />}
            {loading ? "Consultando…" : "Enviar petición"}
          </Button>
          <code className="min-w-0 break-all font-mono text-xs text-muted">
            <span className="font-semibold text-banana-fg">{method}</span> {preview.url}
          </code>
        </div>
      </form>

      <div aria-live="polite" aria-busy={loading} className="mt-4">
        <AnimatePresence mode="wait" initial={false}>
          {result.kind === "loading" && (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-3 rounded-xl border border-dashed border-line-strong px-4 py-6 text-sm text-muted"
            >
              <span className="text-banana-fg">
                <BananaSpinner className="size-6" />
              </span>
              Esperando respuesta de la API…
            </motion.div>
          )}

          {result.kind === "response" && (
            <motion.div
              key={`res-${result.http}-${result.ms}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-2"
            >
              <CodeBlock
                code={result.body}
                lang={result.isJson ? "json" : "text"}
                maxHeight="22rem"
                title={
                  <span className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 ${statusTone(result.http)}`}>HTTP {result.http}</span>
                    <span>{result.ms} ms</span>
                  </span>
                }
              />
              {result.http >= 400 && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                  <span>
                    {result.http === 429
                      ? "Llegaste a un límite de la API. Espera lo que dice el mensaje y reintenta."
                      : result.http === 401 && auth === "secret"
                        ? "Falta la llave o no es válida: crea una llave de prueba arriba y reintenta."
                        : "La API respondió con error; el cuerpo trae el código y el motivo."}
                  </span>
                  <Button variant="secondary" onClick={run} type="button">
                    <RotateCcw className="size-4" aria-hidden /> Reintentar
                  </Button>
                </div>
              )}
            </motion.div>
          )}

          {result.kind === "failed" && (
            <motion.div
              key="failed"
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex gap-3">
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                <div>
                  <p className="font-semibold text-ink">{result.cause}</p>
                  <p className="text-sm text-muted">{result.fix}</p>
                </div>
              </div>
              <Button variant="secondary" onClick={run} type="button" className="shrink-0">
                <RotateCcw className="size-4" aria-hidden /> Reintentar
              </Button>
            </motion.div>
          )}

          {result.kind === "idle" && (
            <motion.p
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-sm text-subtle"
            >
              {fields.length ? "Cambia los datos y envía la petición." : "Este endpoint no lleva parámetros: solo envía la petición."}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
