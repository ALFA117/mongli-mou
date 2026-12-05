"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownUp, ArrowLeft, Check, CircleAlert, Copy, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { BananaDots, BananaSpinner } from "@/components/brand/BananaLoader";
import { useToast } from "@/components/ui/Toast";

/* Widget de rampa MXN → USDC/XLM.
   Real: cotización (/api/v1/quote, tipo de cambio público + SDEX) y validación de la wallet en testnet (/api/v1/verify/stellar).
   Simulado y marcado así: la CLABE de pago, la referencia y la liquidación (todavía sin Etherfuse sandbox). */

type Asset = "USDC" | "XLM";
type Quote = {
  amountMxn: number;
  to: Asset;
  fx: { usdMxn: number; source: string; at: string };
  dex?: { xlmPerUsdc: number; source: string };
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOut: number;
  expiresAt: string;
};
type Step = "monto" | "destino" | "pagar" | "seguimiento";
type Status = "awaiting_funds" | "funds_received" | "processing" | "completed" | "expired";

const MIN = 50;
const MAX = 20000;
const CHIPS = [200, 500, 1000, 5000];
const STEPS: { id: Step; label: string }[] = [
  { id: "monto", label: "Monto" },
  { id: "destino", label: "Destino" },
  { id: "pagar", label: "Pagar" },
  { id: "seguimiento", label: "Seguimiento" },
];

const mxn = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
const num = (n: number, d = 2) => n.toLocaleString("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, "0")}`;

function clabeCheck(d17: string) {
  const w = [3, 7, 1];
  const t = d17.split("").reduce((a, c, i) => a + ((Number(c) * w[i % 3]) % 10), 0);
  return String((10 - (t % 10)) % 10);
}
function demoClabe() {
  let s = "646180";
  for (let i = 0; i < 11; i++) s += Math.floor(Math.random() * 10);
  return s + clabeCheck(s);
}

function amountError(raw: string) {
  const v = Number(raw.replace(/,/g, ""));
  if (!raw) return "Escribe cuántos pesos quieres depositar.";
  if (!/^\d+(\.\d{1,2})?$/.test(raw.replace(/,/g, ""))) return "Solo números y hasta dos decimales, por ejemplo 500 o 1250.50.";
  if (v < MIN) return `El mínimo es ${mxn(MIN)}. Sube el monto para cotizar.`;
  if (v > MAX) return `En la beta el máximo por orden es ${mxn(MAX)} (KYC nivel 1).`;
  return "";
}

function useQuote(amount: number, to: Asset, enabled: boolean) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [prevOut, setPrevOut] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [err, setErr] = useState("");
  const [left, setLeft] = useState(0);
  const reqId = useRef(0);
  const current = useRef<Quote | null>(null);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setState("loading");
    try {
      const r = await fetch(`/api/v1/quote?amount=${amount}&to=${to}`);
      const d = await r.json();
      if (id !== reqId.current) return;
      if (!r.ok) throw new Error(d?.error?.message ?? "No se pudo cotizar.");
      const q = current.current;
      setPrevOut(q && q.to === d.to && q.amountMxn === d.amountMxn ? q.amountOut : null);
      current.current = d;
      setQuote(d);
      setState("ok");
    } catch (e) {
      if (id !== reqId.current) return;
      setErr(e instanceof Error ? e.message : "No se pudo cotizar.");
      setState("error");
    }
  }, [amount, to]);

  useEffect(() => {
    if (!enabled) {
      setState("idle");
      return;
    }
    const t = setTimeout(load, 350);
    return () => clearTimeout(t);
  }, [enabled, load]);

  useEffect(() => {
    if (!quote) return;
    const tick = () => {
      const s = Math.round((new Date(quote.expiresAt).getTime() - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && document.visibilityState === "visible") load();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quote, load]);

  return { quote, prevOut, state, err, left, reload: load };
}

function CopyRow({ label, value, display, hint }: { label: string; value: string; display?: string; hint?: string }) {
  const toast = useToast();
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-xs text-subtle">{label}</p>
        <p className="tabular truncate font-mono text-[15px] text-ink">{display ?? value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      <button
        type="button"
        aria-label={`Copiar ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setOk(true);
            setTimeout(() => setOk(false), 1400);
          } catch {
            toast({ tone: "error", title: "No se pudo copiar", body: "Selecciónalo a mano." });
          }
        }}
        className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border border-line text-muted transition-colors hover:border-line-strong hover:text-ink"
      >
        {ok ? <Check className="size-4 text-leaf-fg" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

function FeeRows({ q }: { q: Quote }) {
  const fx = (q.amountMxn * q.fees.fxBps) / 10000;
  const mongli = (q.amountMxn * q.fees.mongliBps) / 10000;
  const pct = ((q.fees.totalMxn / q.amountMxn) * 100).toFixed(2);
  const rows: [string, string, string?][] = [
    ["Comisión de cambio", mxn(fx), `${q.fees.fxBps} bps`],
    ["Servicio Mongli", mxn(mongli), `${q.fees.mongliBps} bps`],
    ["Comisión de la app", mxn(0)],
    ["Red Stellar", mxn(0), "la pagamos"],
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {rows.map(([k, v, n]) => (
        <div key={k} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">
            {k} {n && <span className="font-mono text-xs text-subtle">· {n}</span>}
          </dt>
          <dd className="tabular font-mono text-ink">{v}</dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <dt className="font-medium text-ink">Total de comisiones</dt>
        <dd className="tabular font-mono font-medium text-ink">
          {mxn(q.fees.totalMxn)} <span className="text-xs text-subtle">({pct} %)</span>
        </dd>
      </div>
    </dl>
  );
}

const TIMELINE: { id: Status; t: string; d: string }[] = [
  { id: "awaiting_funds", t: "Esperando tu transferencia", d: "Tienes 25 minutos para enviar el monto exacto." },
  { id: "funds_received", t: "Pago recibido", d: "Conciliamos la referencia SPEI contra la orden." },
  { id: "processing", t: "Convirtiendo y enviando", d: "MXN → USDC y envío a tu wallet en un ledger." },
  { id: "completed", t: "Listo", d: "El saldo ya está en tu wallet." },
];

export function RampWidget() {
  const toast = useToast();
  const [mode, setMode] = useState<"on" | "off">("on");
  const [step, setStep] = useState<Step>("monto");
  const [raw, setRaw] = useState("500");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [inverted, setInverted] = useState(false);
  const aErr = amountError(raw);
  const amount = Number(raw.replace(/,/g, "")) || 0;
  const { quote, prevOut, state, err, left, reload } = useQuote(amount, asset, !aErr && mode === "on" && step === "monto");

  const [addr, setAddr] = useState("");
  const [addrState, setAddrState] = useState<"idle" | "checking" | "ok" | "bad">("idle");
  const [addrMsg, setAddrMsg] = useState("");

  const [order, setOrder] = useState<{ id: string; clabe: string; ref: string; deadline: number; quote: Quote; ready: boolean } | null>(null);
  const [status, setStatus] = useState<Status>("awaiting_funds");
  const [now, setNow] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!order) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [order]);

  const changed = quote && prevOut !== null && Math.abs(quote.amountOut - prevOut) / prevOut > 0.005;
  const rateText = useMemo(() => {
    if (!quote) return "";
    const perUsdc = quote.fx.usdMxn;
    if (asset === "USDC") return inverted ? `1 MXN = ${(1 / perUsdc).toFixed(4)} USDC` : `1 USDC = ${num(perUsdc, 4)} MXN`;
    const perXlm = perUsdc / (quote.dex?.xlmPerUsdc ?? 1);
    return inverted ? `1 MXN = ${(1 / perXlm).toFixed(4)} XLM` : `1 XLM = ${num(perXlm, 4)} MXN`;
  }, [quote, asset, inverted]);

  const checkAddr = async () => {
    const a = addr.trim().toUpperCase();
    if (!/^[GC][A-Z2-7]{55}$/.test(a)) {
      setAddrState("bad");
      setAddrMsg("Una dirección de Stellar empieza con G (cuenta) o C (contrato) y tiene 56 caracteres.");
      return;
    }
    setAddrState("checking");
    try {
      const r = await fetch("/api/v1/verify/stellar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: a, network: "testnet" }),
      });
      const d = await r.json();
      if (!r.ok || !d.valid) {
        setAddrState("bad");
        setAddrMsg(d?.error?.message ?? "La suma de verificación de la dirección no coincide. Revisa que esté completa.");
      } else if (d.kind === "G" && d.exists === false) {
        setAddrState("bad");
        setAddrMsg("La dirección es válida, pero esa cuenta no existe en testnet. Fondéala con Friendbot desde Desarrolladores.");
      } else {
        setAddrState("ok");
        setAddrMsg(d.kind === "C" ? "Contrato válido (smart wallet)." : "Cuenta activa en testnet.");
      }
    } catch {
      setAddrState("bad");
      setAddrMsg("No pudimos consultar la red. Revisa tu conexión e intenta de nuevo.");
    }
  };

  const createOrder = () => {
    if (!quote) return;
    setOrder({
      id: `onr_test_${Math.random().toString(36).slice(2, 10)}`,
      clabe: demoClabe(),
      ref: String(Math.floor(1000000 + Math.random() * 8999999)),
      deadline: Date.now() + 25 * 60 * 1000,
      quote,
      ready: false,
    });
    setStatus("awaiting_funds");
    setStep("pagar");
    timers.current.push(setTimeout(() => setOrder((o) => (o ? { ...o, ready: true } : o)), 1300));
  };

  const simulate = () => {
    setStep("seguimiento");
    setStatus("awaiting_funds");
    const seq: [Status, number][] = [
      ["funds_received", 1200],
      ["processing", 2600],
      ["completed", 4300],
    ];
    seq.forEach(([s, ms]) => timers.current.push(setTimeout(() => setStatus(s), ms)));
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    setOrder(null);
    setStep("monto");
    setStatus("awaiting_funds");
  };

  const stepIdx = STEPS.findIndex((s) => s.id === step);
  const deadlineLeft = order && now ? Math.max(0, Math.round((order.deadline - now) / 1000)) : 25 * 60;
  const statusIdx = TIMELINE.findIndex((t) => t.id === status);

  return (
    <div className="w-full overflow-hidden rounded-[1.4rem] border border-line-strong bg-surface shadow-2">
      {/* Dirección */}
      <div className="grid grid-cols-2 gap-1 border-b border-line p-1.5" role="tablist" aria-label="Dirección de la rampa">
        {(["on", "off"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`relative min-h-11 cursor-pointer rounded-xl text-sm font-medium transition-colors ${mode === m ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {mode === m && <motion.span layoutId="ramp-mode" className="absolute inset-0 rounded-xl bg-surface-3" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
            <span className="relative">{m === "on" ? "Depositar pesos" : "Retirar a tu banco"}</span>
          </button>
        ))}
      </div>

      {mode === "off" ? (
        <div className="p-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-surface-3 px-2.5 py-0.5 font-mono text-xs text-subtle">En construcción</p>
          <h3 className="text-h3 mt-4 text-ink">USDC → SPEI llega después del depósito.</h3>
          <p className="mt-2 text-[15px] text-muted">
            El retiro se autoriza con la passkey de tu wallet y el SPEI lo envía Etherfuse a tu CLABE registrada. Lo abrimos cuando el depósito
            funcione completo en sandbox.
          </p>
          <button type="button" onClick={() => setMode("on")} className="mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-banana-fg">
            <ArrowLeft className="size-4" aria-hidden /> Volver a depositar
          </button>
        </div>
      ) : (
        <>
          {/* Progreso */}
          <ol className="flex items-center gap-2 px-5 pt-4" aria-label="Pasos">
            {STEPS.map((s, i) => (
              <li key={s.id} className="flex flex-1 flex-col gap-1.5" aria-current={i === stepIdx ? "step" : undefined}>
                <span className={`h-1 rounded-full transition-colors duration-500 ${i < stepIdx ? "bg-leaf" : i === stepIdx ? "bg-banana" : "bg-surface-3"}`} />
                <span className={`text-[12px] ${i === stepIdx ? "text-ink" : "text-subtle"}`}>{s.label}</span>
              </li>
            ))}
          </ol>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="p-5"
            >
              {step === "monto" && (
                <div>
                  <label htmlFor="ramp-amount" className="text-sm font-medium text-ink">
                    Depositas
                  </label>
                  <div
                    className={`mt-2 flex items-center gap-2 rounded-xl border bg-surface-2 px-4 transition-colors focus-within:border-banana ${aErr ? "border-danger" : "border-line"}`}
                  >
                    <span className="font-mono text-lg text-subtle">$</span>
                    <input
                      id="ramp-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      value={raw}
                      onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))}
                      aria-invalid={!!aErr}
                      aria-describedby="ramp-amount-msg"
                      className="tabular min-h-14 w-full min-w-0 bg-transparent font-mono text-2xl text-ink outline-none"
                    />
                    <span className="font-mono text-sm text-muted">MXN</span>
                  </div>
                  <p id="ramp-amount-msg" className={`mt-1.5 min-h-5 text-xs ${aErr ? "text-danger" : "text-subtle"}`}>
                    {aErr || `Mínimo ${mxn(MIN)} · máximo ${mxn(MAX)} por orden en la beta`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {CHIPS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setRaw(String(c))}
                        className={`min-h-9 cursor-pointer rounded-full border px-3 font-mono text-[13px] transition-colors ${
                          amount === c ? "border-banana bg-banana-soft text-banana-fg" : "border-line text-muted hover:text-ink"
                        }`}
                      >
                        ${c.toLocaleString("es-MX")}
                      </button>
                    ))}
                  </div>

                  <p className="mt-5 text-sm font-medium text-ink">Recibes</p>
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
                    <div className="min-w-0" aria-live="polite">
                      {state === "loading" && !quote ? (
                        <BananaDots label="Cotizando" />
                      ) : quote && !aErr ? (
                        <motion.p
                          key={quote.amountOut}
                          initial={{ opacity: 0.4 }}
                          animate={{ opacity: 1 }}
                          className={`tabular truncate font-mono text-2xl ${changed ? "text-banana-fg" : "text-ink"}`}
                        >
                          {num(quote.amountOut, asset === "XLM" ? 4 : 2)}
                        </motion.p>
                      ) : (
                        <p className="font-mono text-2xl text-subtle">—</p>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1 rounded-lg bg-surface-3 p-1" role="radiogroup" aria-label="Activo a recibir">
                      {(["USDC", "XLM"] as const).map((a) => (
                        <button
                          key={a}
                          type="button"
                          role="radio"
                          aria-checked={asset === a}
                          onClick={() => setAsset(a)}
                          className={`min-h-9 cursor-pointer rounded-md px-3 font-mono text-[13px] transition-colors ${asset === a ? "bg-surface text-ink shadow-1" : "text-muted hover:text-ink"}`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                  {changed && prevOut !== null && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-banana-fg">
                      <Info className="size-3.5" aria-hidden /> El precio cambió: antes {num(prevOut, asset === "XLM" ? 4 : 2)}, ahora{" "}
                      {num(quote!.amountOut, asset === "XLM" ? 4 : 2)} {asset}.
                    </p>
                  )}

                  {state === "error" && !aErr && (
                    <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <div className="flex-1">
                        <p className="text-ink">{err}</p>
                        <p className="text-muted">Puede ser la fuente de tipo de cambio. Reintenta en unos segundos.</p>
                      </div>
                      <button type="button" onClick={reload} className="min-h-9 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                        Reintentar
                      </button>
                    </div>
                  )}

                  {quote && !aErr && (
                    <div className="mt-4 rounded-xl border border-line p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setInverted((v) => !v)}
                          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 font-mono text-muted hover:text-ink"
                          aria-label="Invertir tipo de cambio"
                        >
                          {rateText} <ArrowDownUp className="size-3.5" aria-hidden />
                        </button>
                        <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                          {state === "loading" ? <RefreshCw className="size-3 animate-spin" aria-hidden /> : null}
                          Precio válido {mmss(Math.max(0, left))}
                        </span>
                      </div>
                      <FeeRows q={quote} />
                      <p className="mt-3 text-xs text-subtle">
                        Tipo de cambio: {quote.fx.source}
                        {asset === "XLM" && quote.dex ? ` · XLM: ${quote.dex.source}` : ""}. Informativo en la beta.
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!!aErr || !quote || state === "error"}
                    onClick={() => setStep("destino")}
                    className="mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                  >
                    Continuar
                  </button>
                </div>
              )}

              {step === "destino" && (
                <div>
                  <label htmlFor="ramp-addr" className="text-sm font-medium text-ink">
                    Wallet de Stellar que recibe
                  </label>
                  <p className="mt-1 text-xs text-muted">Testnet. Pega una dirección G… o C… y la revisamos contra la red.</p>
                  <textarea
                    id="ramp-addr"
                    rows={2}
                    spellCheck={false}
                    value={addr}
                    onChange={(e) => {
                      setAddr(e.target.value);
                      setAddrState("idle");
                    }}
                    onBlur={() => addr.trim() && checkAddr()}
                    aria-invalid={addrState === "bad"}
                    aria-describedby="ramp-addr-msg"
                    placeholder="GABC…XYZ"
                    className={`mt-2 w-full resize-none rounded-xl border bg-surface-2 px-4 py-3 font-mono text-[13px] text-ink outline-none transition-colors focus:border-banana ${
                      addrState === "bad" ? "border-danger" : addrState === "ok" ? "border-leaf" : "border-line"
                    }`}
                  />
                  <div id="ramp-addr-msg" className="mt-1.5 min-h-5 text-xs" aria-live="polite">
                    {addrState === "checking" && <BananaDots label="Revisando en testnet" />}
                    {addrState === "ok" && (
                      <span className="inline-flex items-center gap-1.5 text-leaf-fg">
                        <Check className="size-3.5" aria-hidden /> {addrMsg}
                      </span>
                    )}
                    {addrState === "bad" && (
                      <span className="inline-flex items-start gap-1.5 text-danger">
                        <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {addrMsg}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-subtle">
                    ¿No tienes una?{" "}
                    <Link href="/desarrolladores#testnet" className="text-banana-fg underline-offset-4 hover:underline">
                      Crea una wallet de testnet en un clic
                    </Link>
                    .
                  </p>
                  <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
                    <button
                      type="button"
                      onClick={() => setStep("monto")}
                      className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink"
                      aria-label="Regresar al monto"
                    >
                      <ArrowLeft className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      disabled={addrState !== "ok"}
                      onClick={createOrder}
                      className="min-h-12 cursor-pointer rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                    >
                      Crear orden de prueba
                    </button>
                  </div>
                  {addrState !== "ok" && addr.trim() && addrState !== "checking" && (
                    <button type="button" onClick={checkAddr} className="mt-2 min-h-9 cursor-pointer text-xs text-muted underline-offset-4 hover:underline">
                      Revisar dirección
                    </button>
                  )}
                </div>
              )}

              {step === "pagar" && order && (
                <div>
                  <div className="flex items-start gap-2.5 rounded-xl border border-banana/40 bg-banana-soft p-3 text-xs text-ink">
                    <Info className="mt-px size-4 shrink-0 text-banana-fg" aria-hidden />
                    <p>
                      <strong>Datos simulados.</strong> La CLABE y la referencia son de demostración: no transfieras. Con el sandbox de Etherfuse
                      aquí aparecen los datos reales de prueba.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="text-muted">Paga {mxn(order.quote.amountMxn)} exactos por SPEI</span>
                    <span className="tabular font-mono text-subtle">quedan {mmss(deadlineLeft)}</span>
                  </div>
                  <div className="mt-2 rounded-xl border border-line px-4">
                    {!order.ready ? (
                      <div className="py-6">
                        <BananaDots label="Generando tus datos de pago" />
                        <p className="mt-2 text-xs text-subtle">Generando tus datos de pago…</p>
                      </div>
                    ) : (
                      <>
                        <CopyRow
                          label="CLABE"
                          value={order.clabe}
                          display={`${order.clabe.slice(0, 3)} ${order.clabe.slice(3, 6)} ${order.clabe.slice(6, 17)} ${order.clabe.slice(17)}`}
                          hint="STP · beneficiario: Mongli (demo)"
                        />
                        <CopyRow label="Referencia numérica" value={order.ref} hint="Escríbela en el campo «Referencia numérica» de tu banco." />
                        <CopyRow
                          label="Monto exacto"
                          value={order.quote.amountMxn.toFixed(2)}
                          display={mxn(order.quote.amountMxn)}
                          hint="Si envías otra cantidad, te la regresamos."
                        />
                      </>
                    )}
                  </div>
                  <p className="mt-3 text-xs text-muted">
                    Recibirás <span className="tabular font-mono text-ink">{num(order.quote.amountOut, order.quote.to === "XLM" ? 4 : 2)} {order.quote.to}</span> · folio{" "}
                    <span className="font-mono">{order.id}</span>
                  </p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
                    <button
                      type="button"
                      disabled={!order.ready}
                      onClick={simulate}
                      className="min-h-12 cursor-pointer rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-wait disabled:opacity-60"
                    >
                      Simular SPEI recibido
                    </button>
                    <button type="button" onClick={reset} className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink">
                      Cancelar orden
                    </button>
                  </div>
                </div>
              )}

              {step === "seguimiento" && order && (
                <div>
                  {status === "completed" ? (
                    <div className="text-center">
                      <motion.div
                        initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
                        animate={{ scale: 1, opacity: 1, rotate: 0 }}
                        transition={{ type: "spring", stiffness: 220, damping: 14 }}
                        className="mx-auto w-32"
                      >
                        <Image src="/brand/mono-rampa.webp" alt="" width={632} height={720} className="h-auto w-full" />
                      </motion.div>
                      <p className="text-h3 mt-3 text-ink">¡Listo! Llegó a tu wallet.</p>
                      <p className="mt-1 text-sm text-muted">Simulación terminada. Así se verá el recibo.</p>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">Puedes cerrar esta ventana: te avisamos por webhook en cada cambio.</p>
                  )}

                  <ol className="relative mt-5 grid gap-4">
                    <div aria-hidden className="absolute bottom-3 left-[11px] top-3 w-px bg-line" />
                    {TIMELINE.map((t, i) => {
                      const done = i < statusIdx || status === "completed";
                      const active = i === statusIdx && status !== "completed";
                      return (
                        <li key={t.id} className="relative flex gap-3">
                          <span
                            className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface transition-colors ${
                              done ? "bg-leaf text-[#06210f]" : active ? "bg-banana text-banana-ink" : "bg-surface-3 text-subtle"
                            }`}
                          >
                            {done ? <Check className="size-3.5" aria-hidden /> : active ? <BananaSpinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                          </span>
                          <span>
                            <span className={`block text-sm font-medium ${done || active ? "text-ink" : "text-subtle"}`}>{t.t}</span>
                            <span className="block text-xs text-muted">{t.d}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ol>

                  {status === "completed" && (
                    <motion.dl
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-5 grid gap-1.5 rounded-xl border border-line p-4 text-sm"
                    >
                      {[
                        ["Folio", order.id],
                        ["Pagaste", mxn(order.quote.amountMxn)],
                        ["Comisiones", mxn(order.quote.fees.totalMxn)],
                        ["Recibiste", `${num(order.quote.amountOut, order.quote.to === "XLM" ? 4 : 2)} ${order.quote.to}`],
                        ["Wallet", `${addr.trim().slice(0, 4)}…${addr.trim().slice(-4)}`],
                        ["Hash de Stellar", "simulado"],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-3">
                          <dt className="text-muted">{k}</dt>
                          <dd className="tabular truncate font-mono text-ink">{v}</dd>
                        </div>
                      ))}
                    </motion.dl>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      toast({ tone: "info", title: "Nueva orden", body: "Pedimos una cotización nueva." });
                    }}
                    className="mt-5 min-h-12 w-full cursor-pointer rounded-xl border border-line px-5 text-sm font-medium text-ink hover:border-line-strong"
                  >
                    Hacer otra orden
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </>
      )}

      <p className="border-t border-line bg-surface-2/60 px-5 py-3 text-xs text-subtle">
        Modo prueba · testnet. Cotización y wallet: reales. Pago y liquidación: simulados. No se mueve dinero real.
      </p>
    </div>
  );
}
