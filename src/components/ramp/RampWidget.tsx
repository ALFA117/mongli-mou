"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownUp, ArrowLeft, Check, CircleAlert, Copy, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { BananaDots, BananaSpinner } from "@/components/brand/BananaLoader";
import { useToast } from "@/components/ui/Toast";

/* Widget de rampa MXN ↔ USDC/XLM.
   Depósito (MXN → USDC/XLM)
     Real: cotización (/api/v1/quote, tipo de cambio público + SDEX) y validación de la wallet en testnet (/api/v1/verify/stellar).
     Simulado y marcado así: la CLABE de pago, la referencia y la liquidación (todavía sin Etherfuse sandbox).
   Retiro (USDC/XLM → MXN por SPEI)
     Real: cotización inversa (/api/v1/quote?from=USDC|XLM&to=MXN) y validación de la CLABE (/api/v1/verify/clabe).
     Simulado y marcado así: dirección de depósito, memo, recepción de la cripto, SPEI y clave de rastreo. */

type Asset = "USDC" | "XLM";
type Quote = {
  direction?: "onramp";
  amountMxn: number;
  to: Asset;
  fx: { usdMxn: number; source: string; at: string };
  dex?: { xlmPerUsdc: number; source: string };
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOut: number;
  expiresAt: string;
};
type OffQuote = {
  direction: "offramp";
  amountIn: number;
  assetIn: Asset;
  fx: { usdMxn: number; source: string; at: string };
  dex: { xlmPerUsdc: number | null; usdcOut: number | null; source: string };
  grossMxn: number;
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOutMxn: number;
  amountOut: number;
  limits: { minMxn: number; maxMxn: number; minIn: number; maxIn: number };
  expiresAt: string;
};
type Step = "monto" | "destino" | "pagar" | "seguimiento";
/* Los estados usan los mismos nombres que ramp_orders.status en la base (supabase/migrations/0001_mongli_core.sql),
   tanto en depósito como en retiro. «awaiting_deposit» es esperar el SPEI (depósito) o la cripto (retiro), y «sending» es
   mandar la cripto a la wallet (depósito) o el SPEI a la CLABE (retiro). */
type Status = "awaiting_deposit" | "deposit_received" | "converting" | "sending" | "completed";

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

/** Cotización viva con renovación al vencer. `query` es la cadena de consulta de /api/v1/quote. */
function useQuote<Q extends { amountOut: number; expiresAt: string }>(query: string, enabled: boolean) {
  const [quote, setQuote] = useState<Q | null>(null);
  const [prevOut, setPrevOut] = useState<number | null>(null);
  const [rawState, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [err, setErr] = useState("");
  const [errCode, setErrCode] = useState("");
  const [left, setLeft] = useState(0);
  const reqId = useRef(0);
  const current = useRef<{ query: string; out: number } | null>(null);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setState("loading");
    let code = "";
    try {
      const r = await fetch(`/api/v1/quote?${query}`);
      const d = await r.json();
      if (id !== reqId.current) return;
      if (!r.ok) {
        code = typeof d?.error?.code === "string" ? d.error.code : "";
        throw new Error(d?.error?.message ?? "No se pudo cotizar.");
      }
      const c = current.current;
      setPrevOut(c && c.query === query ? c.out : null);
      current.current = { query, out: d.amountOut };
      setQuote(d);
      setErrCode("");
      setState("ok");
    } catch (e) {
      if (id !== reqId.current) return;
      setErr(e instanceof Error && code ? e.message : "No se pudo cotizar. Revisa tu conexión.");
      setErrCode(code);
      setState("error");
    }
  }, [query]);

  useEffect(() => {
    if (!enabled) {
      reqId.current++;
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
      if (s <= 0 && enabled && document.visibilityState === "visible") load();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quote, load, enabled]);

  const state = enabled ? rawState : "idle";
  return { quote, prevOut, state, err, errCode, left, reload: load };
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

/** Desglose de comisiones sobre `base` (pesos que se depositan o valor en pesos de la cripto que se retira). */
function FeeRows({
  base,
  fees,
  extra = [],
  network = [mxn(0), "la pagamos"],
}: {
  base: number;
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  extra?: [string, string, string?][];
  network?: [string, string];
}) {
  const fx = (base * fees.fxBps) / 10000;
  const mongli = (base * fees.mongliBps) / 10000;
  const pct = ((fees.totalMxn / base) * 100).toFixed(2);
  const rows: [string, string, string?][] = [
    ["Comisión de cambio", mxn(fx), `${fees.fxBps} bps`],
    ["Servicio Mongli", mxn(mongli), `${fees.mongliBps} bps`],
    ["Comisión de la app", mxn(0)],
    ["Red Stellar", network[0], network[1]],
    ...extra,
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {rows.map(([k, v, n]) => (
        <div key={k} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">
            {k} {n && <span className="font-mono text-xs text-subtle">· {n}</span>}
          </dt>
          <dd className="tabular shrink-0 whitespace-nowrap font-mono text-ink">{v}</dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <dt className="font-medium text-ink">Total de comisiones</dt>
        <dd className="tabular font-mono font-medium text-ink">
          {mxn(fees.totalMxn)} <span className="text-xs text-subtle">({pct} %)</span>
        </dd>
      </div>
    </dl>
  );
}

/* ───────────────────────── Retiro: USDC/XLM → MXN por SPEI ───────────────────────── */

type OffStep = "monto" | "destino" | "enviar" | "seguimiento";
type OffStatus = Status;
type OffOrder = {
  id: string;
  memo: string;
  deadline: number;
  quote: OffQuote;
  clabe: string;
  bank: string;
  holder: string;
  ready: boolean;
  tracking: string | null;
};

const OFF_STEPS: { id: OffStep; label: string }[] = [
  { id: "monto", label: "Monto" },
  { id: "destino", label: "Destino" },
  { id: "enviar", label: "Envío" },
  { id: "seguimiento", label: "Seguimiento" },
];
const OFF_CHIPS: Record<Asset, number[]> = { USDC: [10, 25, 100, 500], XLM: [100, 250, 1000, 5000] };
const OFF_DECIMALS: Record<Asset, number> = { USDC: 2, XLM: 7 };
const OFF_WINDOW_MIN = 25;
/* Dirección de ejemplo derivada de sha256("mongli-mou/offramp-demo"): es una llave pública sin llave privada conocida.
   Nadie la controla; solo sirve para mostrar el formato. */
const DEMO_DEPOSIT = "GB7AVFUROHQSNAJZLYD3Z7LBPMZ7KA7FETSJVXLFFHYF6GFX4K6PDJB2";
/* CLABE de ejemplo de Banamex (dígito verificador correcto, publicada en la documentación de Banxico). */
const EXAMPLE_CLABE = "002010077777777771";

const OFF_TIMELINE: { id: OffStatus; t: string }[] = [
  { id: "awaiting_deposit", t: "Esperando tu cripto" },
  { id: "deposit_received", t: "Cripto recibida" },
  { id: "converting", t: "Convirtiendo a pesos" },
  { id: "sending", t: "Enviando el SPEI" },
  { id: "completed", t: "Completado" },
];

const fmtIn = (n: number, a: Asset) => n.toLocaleString("es-MX", { minimumFractionDigits: a === "USDC" ? 2 : 0, maximumFractionDigits: a === "USDC" ? 2 : 7 });
const clabeGroups = (c: string) => `${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6, 17)} ${c.slice(17)}`;
const clabeMasked = (c: string) => `${c.slice(0, 3)} ••• ••••••• ${c.slice(-4)}`;
const randId = (n: number, alphabet = "abcdefghijkmnpqrstuvwxyz23456789") =>
  Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");

/** Pesos por unidad del activo, con el precio sin redondear (grossMxn ya viene truncado a centavos). */
const offRate = (q: OffQuote) => ((q.dex.usdcOut ?? q.amountIn) * q.fx.usdMxn) / q.amountIn;

function offAmountError(raw: string, asset: Asset) {
  const s = raw.replace(/,/g, "").trim();
  if (!s) return `Escribe cuántos ${asset} quieres retirar.`;
  const d = OFF_DECIMALS[asset];
  if (!new RegExp(`^\\d+(\\.\\d{1,${d}})?$`).test(s)) {
    return `Solo números y hasta ${d} decimales, por ejemplo ${asset === "USDC" ? "25.50" : "250"}.`;
  }
  if (Number(s) <= 0) return "El monto debe ser mayor que cero.";
  return "";
}

function holderError(name: string) {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return "Escribe el nombre del titular de la cuenta.";
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(n)) return "Solo letras, espacios, puntos, apóstrofos y guiones.";
  if (n.replace(/[^\p{L}]/gu, "").length < 3 || n.length < 5) return "Escribe el nombre completo, como aparece en tu banco.";
  return "";
}

function StepBar({ steps, current }: { steps: { id: string; label: string }[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 px-5 pt-4" aria-label="Pasos">
      {steps.map((s, i) => (
        <li key={s.id} className="flex flex-1 flex-col gap-1.5" aria-current={i === current ? "step" : undefined}>
          <span className={`h-1 rounded-full transition-colors duration-500 ${i < current ? "bg-leaf" : i === current ? "bg-banana" : "bg-surface-3"}`} />
          <span className={`text-[12px] ${i === current ? "text-ink" : "text-subtle"}`}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function SimBadge({ children = "Simulado" }: { children?: React.ReactNode }) {
  return <span className="inline-flex shrink-0 items-center rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[12px] text-subtle">{children}</span>;
}

function OfframpFlow({ active }: { active: boolean }) {
  const toast = useToast();
  const [step, setStep] = useState<OffStep>("monto");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [raw, setRaw] = useState("25");
  const [inverted, setInverted] = useState(false);
  const aErr = offAmountError(raw, asset);
  const amount = aErr ? 0 : Number(raw.replace(/,/g, "").trim());
  const { quote, prevOut, state, err, errCode, left, reload } = useQuote<OffQuote>(
    `from=${asset}&to=MXN&amount=${amount}`,
    active && !aErr && (step === "monto" || step === "destino"),
  );
  const limitErr = state === "error" && (errCode === "amount_too_low" || errCode === "amount_too_high");
  const fresh = !!quote && quote.assetIn === asset && quote.amountIn === amount && !aErr && state !== "error";
  const changed = fresh && prevOut !== null && Math.abs(quote.amountOutMxn - prevOut) / prevOut > 0.005;

  // Destino
  const [clabe, setClabe] = useState("");
  const [clabeState, setClabeState] = useState<"idle" | "checking" | "ok" | "bad" | "neterr">("idle");
  const [clabeMsg, setClabeMsg] = useState("");
  const [bank, setBank] = useState("");
  const clabeReq = useRef(0);
  const [holder, setHolder] = useState("");
  const [holderTouched, setHolderTouched] = useState(false);
  const hErr = holderError(holder);

  // Orden y seguimiento
  const [order, setOrder] = useState<OffOrder | null>(null);
  const [status, setStatus] = useState<OffStatus>("awaiting_deposit");
  const [now, setNow] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!order) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [order]);

  // Al cambiar de paso, el foco pasa al contenido nuevo (teclado y lector de pantalla).
  const moved = useRef(false);
  const go = (s: OffStep) => {
    moved.current = true;
    setStep(s);
  };
  const focusOnMount = useCallback((el: HTMLDivElement | null) => {
    if (el && moved.current) {
      moved.current = false;
      el.focus({ preventScroll: true });
      if (el.getBoundingClientRect().top < 96) el.scrollIntoView({ block: "start" });
    }
  }, []);

  const rateText = useMemo(() => {
    if (!quote) return "";
    const perUnit = offRate(quote);
    return inverted ? `1 MXN = ${(1 / perUnit).toFixed(4)} ${quote.assetIn}` : `1 ${quote.assetIn} = ${num(perUnit, 4)} MXN`;
  }, [quote, inverted]);

  const checkClabe = async (value: string) => {
    const digits = value.replace(/[\s-]/g, "");
    const id = ++clabeReq.current;
    if (!/^\d{18}$/.test(digits)) {
      setClabeState("bad");
      setClabeMsg(/\D/.test(digits) ? "La CLABE solo lleva números." : `La CLABE tiene 18 dígitos; llevas ${digits.length}.`);
      return;
    }
    setClabeState("checking");
    try {
      const r = await fetch("/api/v1/verify/clabe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clabe: digits }),
      });
      const d = await r.json();
      if (id !== clabeReq.current) return;
      if (!r.ok) {
        setClabeState(r.status >= 500 || r.status === 429 ? "neterr" : "bad");
        setClabeMsg(d?.error?.message ?? "No pudimos validar la CLABE.");
        return;
      }
      if (d.ok && d.bank?.name) {
        setBank(d.bank.name);
        setClabeState("ok");
        setClabeMsg(`CLABE válida · ${d.bank.name}`);
      } else if (!d.bank) {
        setClabeState("bad");
        setClabeMsg(`Los primeros 3 dígitos (${digits.slice(0, 3)}) no corresponden a ningún banco de SPEI.`);
      } else {
        setClabeState("bad");
        setClabeMsg(`El dígito verificador no cuadra para ${d.bank.name}. Revisa que la hayas copiado completa.`);
      }
    } catch {
      if (id !== clabeReq.current) return;
      setClabeState("neterr");
      setClabeMsg("No pudimos validar la CLABE. Revisa tu conexión e intenta de nuevo.");
    }
  };

  const createOrder = () => {
    if (!quote || !fresh) return;
    setOrder({
      id: `ofr_test_${randId(8)}`,
      memo: `MGL-${randId(8, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789")}`,
      deadline: Date.now() + OFF_WINDOW_MIN * 60 * 1000,
      quote,
      clabe: clabe.replace(/[\s-]/g, ""),
      bank,
      holder: holder.trim().replace(/\s+/g, " "),
      ready: false,
      tracking: null,
    });
    setStatus("awaiting_deposit");
    go("enviar");
    timers.current.push(setTimeout(() => setOrder((o) => (o ? { ...o, ready: true } : o)), 1100));
  };

  const simulate = () => {
    setStatus("deposit_received");
    const seq: [OffStatus, number][] = [
      ["converting", 1400],
      ["sending", 2900],
      ["completed", 4600],
    ];
    seq.forEach(([s, ms]) =>
      timers.current.push(
        setTimeout(() => {
          if (s === "sending") {
            const d = new Date();
            const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
            const tracking = `MGLDEMO${ymd}${randId(8, "0123456789")}`;
            setOrder((o) => (o ? { ...o, tracking } : o));
          }
          setStatus(s);
        }, ms),
      ),
    );
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setOrder(null);
    setStatus("awaiting_deposit");
    go("monto");
  };

  const stepIdx = OFF_STEPS.findIndex((s) => s.id === step);
  const deadlineLeft = order && now ? Math.max(0, Math.round((order.deadline - now) / 1000)) : OFF_WINDOW_MIN * 60;
  const expired = !!order && now > 0 && deadlineLeft === 0 && status === "awaiting_deposit";
  const statusIdx = OFF_TIMELINE.findIndex((t) => t.id === status);
  const oq = order?.quote;

  const timelineDesc = (id: OffStatus): string => {
    if (!oq) return "";
    switch (id) {
      case "awaiting_deposit":
        return `Envía ${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn} con el memo antes de que venza el plazo.`;
      case "deposit_received":
        return "Encontramos el pago en Stellar con tu memo y el monto exacto.";
      case "converting":
        return oq.assetIn === "XLM" ? "XLM → USDC por el DEX y USDC → MXN al precio de la cotización." : "USDC → MXN al precio de la cotización.";
      case "sending":
        return `SPEI por ${mxn(oq.amountOutMxn)} a tu CLABE en ${order?.bank}.`;
      case "completed":
        return "El dinero llega a tu cuenta. El recibo trae la clave de rastreo.";
    }
  };

  const primaryBtn =
    "inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0";

  return (
    <>
      <StepBar steps={OFF_STEPS} current={stepIdx} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          ref={focusOnMount}
          tabIndex={-1}
          aria-label={`Paso ${stepIdx + 1} de ${OFF_STEPS.length}: ${OFF_STEPS[stepIdx].label}`}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -14 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="scroll-mt-28 p-5"
          // Contenedor que recibe el foco al cambiar de paso: sin anillo (el anillo global es para controles).
          style={{ outline: "none" }}
        >
          {step === "monto" && (
            <div>
              <label htmlFor="off-amount" className="text-sm font-medium text-ink">
                Retiras
              </label>
              <div
                className={`mt-2 flex items-center gap-2 rounded-xl border bg-surface-2 py-1 pl-4 pr-1.5 transition-colors focus-within:border-banana ${aErr || limitErr ? "border-danger" : "border-line"}`}
              >
                <input
                  id="off-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  value={raw}
                  onChange={(e) => setRaw(e.target.value.replace(/[^\d.,]/g, ""))}
                  aria-invalid={!!aErr || limitErr}
                  aria-describedby="off-amount-msg"
                  className="tabular min-h-12 w-full min-w-0 bg-transparent font-mono text-2xl text-ink outline-none"
                />
                <div className="flex shrink-0 gap-1 rounded-lg bg-surface-3 p-1" role="radiogroup" aria-label="Activo a retirar">
                  {(["USDC", "XLM"] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      role="radio"
                      aria-checked={asset === a}
                      onClick={() => {
                        if (a !== asset) setRaw(String(OFF_CHIPS[a][1]));
                        setAsset(a);
                      }}
                      className={`min-h-11 cursor-pointer rounded-md px-3 font-mono text-[13px] transition-colors ${asset === a ? "bg-surface text-ink shadow-1" : "text-muted hover:text-ink"}`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
              <p id="off-amount-msg" className={`mt-1.5 min-h-5 text-xs ${aErr || limitErr ? "text-danger" : "text-subtle"}`} aria-live="polite">
                {aErr ||
                  (limitErr ? err : null) ||
                  (quote && quote.assetIn === asset
                    ? `Mínimo ≈ ${fmtIn(quote.limits.minIn, asset)} · máximo ≈ ${fmtIn(quote.limits.maxIn, asset)} ${asset} (equivale a ${mxn(MIN)} – ${mxn(MAX)})`
                    : `Equivale a ${mxn(MIN)} – ${mxn(MAX)} por retiro en la beta`)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {OFF_CHIPS[asset].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRaw(String(c))}
                    aria-label={`${c} ${asset}`}
                    className={`min-h-11 cursor-pointer rounded-full border px-3.5 font-mono text-[13px] transition-colors ${
                      amount === c ? "border-banana bg-banana-soft text-banana-fg" : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    {c.toLocaleString("es-MX")}
                  </button>
                ))}
              </div>

              <p className="mt-5 text-sm font-medium text-ink">Recibes en tu banco</p>
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
                <div className="min-w-0" aria-live="polite">
                  {fresh ? (
                    <motion.p
                      key={quote.amountOutMxn}
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1 }}
                      className={`tabular truncate font-mono text-2xl ${changed ? "text-banana-fg" : "text-ink"}`}
                    >
                      {num(quote.amountOutMxn)}
                    </motion.p>
                  ) : state === "loading" && !aErr ? (
                    <BananaDots label="Cotizando" />
                  ) : (
                    <p className="font-mono text-2xl text-subtle">—</p>
                  )}
                </div>
                <span className="shrink-0 font-mono text-sm text-muted">MXN · SPEI</span>
              </div>
              {changed && prevOut !== null && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-banana-fg">
                  <Info className="size-3.5 shrink-0" aria-hidden /> El precio cambió: antes {mxn(prevOut)}, ahora {mxn(quote!.amountOutMxn)}.
                </p>
              )}

              {state === "error" && !aErr && !limitErr && (
                <div role="alert" className="mt-4 flex flex-wrap items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{err}</p>
                    <p className="text-muted">Puede ser la fuente de tipo de cambio o el DEX de Stellar. Reintenta en unos segundos.</p>
                  </div>
                  <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                    Reintentar
                  </button>
                </div>
              )}

              {fresh && (
                <div className="mt-4 rounded-xl border border-line p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setInverted((v) => !v)}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-mono text-muted hover:text-ink"
                      aria-label={`Tipo de cambio: ${rateText}. Invertir`}
                    >
                      {rateText} <ArrowDownUp className="size-3.5" aria-hidden />
                    </button>
                    <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                      {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                      Precio válido {mmss(Math.max(0, left))}
                    </span>
                  </div>
                  <dl className="mb-2 grid gap-1.5 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted">
                        Valor de tus {quote.assetIn} <span className="font-mono text-xs text-subtle">· {fmtIn(quote.amountIn, quote.assetIn)}</span>
                      </dt>
                      <dd className="tabular font-mono text-ink">{mxn(quote.grossMxn)}</dd>
                    </div>
                  </dl>
                  <FeeRows
                    base={quote.grossMxn}
                    fees={quote.fees}
                    network={["<$0.01", "la paga tu wallet"]}
                    extra={[["Envío SPEI", mxn(0), "incluido"]]}
                  />
                  <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm">
                    <span className="font-medium text-ink">Recibes</span>
                    <span className="tabular font-mono font-medium text-ink">{mxn(quote.amountOutMxn)}</span>
                  </div>
                  <p className="mt-3 text-xs text-subtle">
                    Tipo de cambio: {quote.fx.source}
                    {quote.assetIn === "XLM" ? ` · XLM → USDC: ${quote.dex.source}` : ""}. Precio real; el retiro es simulado en la beta.
                  </p>
                </div>
              )}

              <button type="button" disabled={!fresh || state === "loading"} onClick={() => go("destino")} className={`mt-5 ${primaryBtn}`}>
                Continuar
              </button>
            </div>
          )}

          {step === "destino" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-4 py-3 text-xs">
                <span className="text-muted">
                  Retiras <span className="tabular font-mono text-ink">{fmtIn(amount, asset)} {asset}</span> → recibes{" "}
                  <span className="tabular font-mono text-ink">{fresh ? mxn(quote.amountOutMxn) : "…"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                  {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                  {fresh ? `precio válido ${mmss(Math.max(0, left))}` : "actualizando precio"}
                </span>
              </div>
              {state === "error" && (
                <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                  <TriangleAlert className="size-4 shrink-0 text-danger" aria-hidden />
                  <p className="min-w-0 flex-1 text-ink">{err}</p>
                  <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                    Reintentar
                  </button>
                </div>
              )}

              <label htmlFor="off-clabe" className="mt-5 block text-sm font-medium text-ink">
                CLABE de tu cuenta
              </label>
              <p className="mt-1 text-xs text-muted">18 dígitos. La validamos de verdad (banco y dígito verificador).</p>
              <input
                id="off-clabe"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                value={clabe}
                placeholder="002 010 07777777777 1"
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d\s-]/g, "");
                  setClabe(v);
                  const digits = v.replace(/[\s-]/g, "");
                  if (digits.length === 18) checkClabe(v);
                  else {
                    clabeReq.current++;
                    setClabeState("idle");
                  }
                }}
                onBlur={() => clabe.trim() && clabeState === "idle" && checkClabe(clabe)}
                aria-invalid={clabeState === "bad"}
                aria-describedby="off-clabe-msg"
                className={`tabular mt-2 min-h-12 w-full rounded-xl border bg-surface-2 px-4 font-mono text-[16px] text-ink outline-none transition-colors focus:border-banana ${
                  clabeState === "bad" ? "border-danger" : clabeState === "ok" ? "border-leaf" : "border-line"
                }`}
              />
              <div id="off-clabe-msg" className="mt-1.5 min-h-5 text-xs" aria-live="polite">
                {clabeState === "checking" && <BananaDots label="Validando CLABE" />}
                {clabeState === "ok" && (
                  <span className="inline-flex items-center gap-1.5 text-leaf-fg">
                    <Check className="size-3.5" aria-hidden /> {clabeMsg}
                  </span>
                )}
                {(clabeState === "bad" || clabeState === "neterr") && (
                  <span className="inline-flex items-start gap-1.5 text-danger">
                    <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {clabeMsg}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4">
                {clabeState === "neterr" && (
                  <button type="button" onClick={() => checkClabe(clabe)} className="min-h-11 cursor-pointer text-xs text-ink underline underline-offset-4">
                    Reintentar validación
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setClabe(clabeGroups(EXAMPLE_CLABE));
                    checkClabe(EXAMPLE_CLABE);
                  }}
                  className="min-h-11 cursor-pointer text-xs text-muted underline-offset-4 hover:text-ink hover:underline"
                >
                  Usar CLABE de ejemplo (Banamex)
                </button>
              </div>

              <label htmlFor="off-holder" className="mt-3 block text-sm font-medium text-ink">
                Nombre del titular
              </label>
              <input
                id="off-holder"
                autoComplete="name"
                maxLength={80}
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                onBlur={() => setHolderTouched(true)}
                aria-invalid={holderTouched && !!hErr}
                aria-describedby="off-holder-msg"
                placeholder="Como aparece en tu banco"
                className={`mt-2 min-h-12 w-full rounded-xl border bg-surface-2 px-4 text-[16px] text-ink outline-none transition-colors focus:border-banana ${
                  holderTouched && hErr ? "border-danger" : "border-line"
                }`}
              />
              <p id="off-holder-msg" className={`mt-1.5 min-h-5 text-xs ${holderTouched && hErr ? "text-danger" : "text-subtle"}`}>
                {holderTouched && hErr ? hErr : "Va en la orden SPEI. En la beta no lo comparamos contra el banco."}
              </p>

              <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
                <button
                  type="button"
                  onClick={() => go("monto")}
                  className="min-h-12 min-w-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink"
                  aria-label="Regresar al monto"
                >
                  <ArrowLeft className="mx-auto size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={clabeState !== "ok" || !!hErr || !fresh || left <= 0}
                  onClick={() => {
                    setHolderTouched(true);
                    createOrder();
                  }}
                  className={primaryBtn}
                >
                  Crear retiro de prueba
                </button>
              </div>
              {(clabeState !== "ok" || hErr) && (
                <p className="mt-2 text-xs text-subtle">
                  {clabeState !== "ok" ? "Falta una CLABE válida" : ""}
                  {clabeState !== "ok" && hErr ? " y " : ""}
                  {hErr ? (clabeState !== "ok" ? "el nombre del titular" : "Falta el nombre del titular") : ""}.
                </p>
              )}
            </div>
          )}

          {step === "enviar" && order && oq && (
            <div>
              <div role="note" className="flex items-start gap-2.5 rounded-xl border border-banana/50 bg-banana-soft p-3 text-xs text-ink">
                <TriangleAlert className="mt-px size-4 shrink-0 text-banana-fg" aria-hidden />
                <p>
                  <strong className="block text-sm">Datos simulados: no envíes fondos.</strong>
                  La dirección, el memo y el plazo son de demostración en testnet. Nadie controla esa dirección: lo que mandes no se recupera.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                <span className="text-muted">
                  Envía {fmtIn(oq.amountIn, oq.assetIn)} {oq.assetIn} exactos en Stellar
                </span>
                <span className={`tabular font-mono ${expired ? "text-danger" : "text-subtle"}`}>
                  {expired ? "plazo vencido" : `quedan ${mmss(deadlineLeft)}`}
                </span>
              </div>
              <div className="mt-2 rounded-xl border border-line px-4">
                {!order.ready ? (
                  <div className="py-6">
                    <BananaDots label="Generando las instrucciones de envío" />
                    <p className="mt-2 text-xs text-subtle">Generando las instrucciones de envío…</p>
                  </div>
                ) : (
                  <>
                    <CopyRow
                      label="Dirección de depósito · testnet (simulada)"
                      value={DEMO_DEPOSIT}
                      display={`${DEMO_DEPOSIT.slice(0, 6)}…${DEMO_DEPOSIT.slice(-6)}`}
                      hint="Red Stellar testnet · Mongli (demo)"
                    />
                    <CopyRow label="Memo (texto) · obligatorio" value={order.memo} hint="Sin memo no sabemos que el envío es tuyo." />
                    <CopyRow
                      label="Monto exacto"
                      value={String(oq.amountIn)}
                      display={`${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn}`}
                      hint={oq.assetIn === "USDC" ? "USDC de Circle. Si llega otra cantidad, te la regresamos." : "XLM nativo. Si llega otra cantidad, te la regresamos."}
                    />
                    <div className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-xs text-subtle">Plazo</p>
                        <p className="text-[15px] text-ink">
                          {OFF_WINDOW_MIN} min · hasta las{" "}
                          {new Date(order.deadline).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">Después, el precio deja de valer y la orden se cancela sola.</p>
                      </div>
                    </div>
                  </>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">
                Recibirás <span className="tabular font-mono text-ink">{mxn(oq.amountOutMxn)}</span> en {order.bank} · CLABE{" "}
                <span className="font-mono">{clabeMasked(order.clabe)}</span> · folio <span className="font-mono">{order.id}</span>
              </p>
              {expired && (
                <p role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-ink">
                  Se venció el plazo de {OFF_WINDOW_MIN} minutos. Crea un retiro nuevo para tener precio fresco.
                </p>
              )}
              <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
                <button type="button" disabled={!order.ready || expired} onClick={() => go("seguimiento")} className={primaryBtn}>
                  Ir al seguimiento
                </button>
                <button type="button" onClick={reset} className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink">
                  Cancelar retiro
                </button>
              </div>
            </div>
          )}

          {step === "seguimiento" && order && oq && (
            <div>
              {status === "completed" ? (
                <div className="flex items-start gap-3">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 18 }}
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-fg"
                  >
                    <Check className="size-5" aria-hidden />
                  </motion.span>
                  <div>
                    <p className="text-h3 text-ink">Retiro completado</p>
                    <p className="mt-0.5 text-sm text-muted">Simulación terminada: así se verá el recibo. No se movió dinero.</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  Folio <span className="font-mono text-ink">{order.id}</span> · memo <span className="font-mono text-ink">{order.memo}</span>. Simulación: la orden
                  solo avanza en esta pantalla; con la integración real cada cambio llegará por webhook.
                </p>
              )}
              <p className="sr-only" aria-live="polite">
                Estado: {OFF_TIMELINE[statusIdx]?.t}
              </p>

              <ol className="relative mt-5 grid gap-4">
                <div aria-hidden className="absolute bottom-3 left-[11px] top-3 w-px bg-line" />
                {OFF_TIMELINE.map((t, i) => {
                  const done = i < statusIdx || status === "completed";
                  const current = i === statusIdx && status !== "completed";
                  return (
                    <li key={t.id} className="relative flex gap-3" aria-current={current ? "step" : undefined}>
                      <span
                        className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface transition-colors ${
                          done ? "bg-leaf text-[#06210f]" : current ? "bg-banana text-banana-ink" : "bg-surface-3 text-subtle"
                        }`}
                      >
                        {done ? <Check className="size-3.5" aria-hidden /> : current ? <BananaSpinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                      </span>
                      <span className="min-w-0">
                        <span className={`block text-sm font-medium ${done || current ? "text-ink" : "text-subtle"}`}>
                          {t.t} <span className="font-mono text-[12px] font-normal text-subtle">{t.id}</span>
                        </span>
                        <span className="block text-xs text-muted">{timelineDesc(t.id)}</span>
                        {t.id === "sending" && order.tracking && (
                          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-subtle">Clave de rastreo:</span>
                            <span className="break-all font-mono text-ink">{order.tracking}</span>
                            <SimBadge>Simulada</SimBadge>
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {status === "awaiting_deposit" && (
                <div className="mt-5">
                  <button type="button" onClick={simulate} className={primaryBtn}>
                    Simular cripto recibida
                  </button>
                  <p className="mt-2 text-center text-xs text-subtle">Avanza la orden como si hubiera llegado tu envío. No se mueve nada en la red.</p>
                </div>
              )}

              {status === "completed" && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-xl border border-line p-4">
                  <p className="mb-2 flex items-center justify-between gap-2 text-xs text-subtle">
                    <span>Recibo</span>
                    <SimBadge>Simulado · testnet</SimBadge>
                  </p>
                  <dl className="grid gap-1.5 text-sm">
                    {(
                      [
                        ["Folio", order.id],
                        ["Enviaste", `${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn}`],
                        ["Precio", `1 ${oq.assetIn} = ${num(offRate(oq), 4)} MXN`],
                        ["Valor en pesos", mxn(oq.grossMxn)],
                        ["Comisiones", mxn(oq.fees.totalMxn)],
                        ["Recibiste", mxn(oq.amountOutMxn)],
                        ["Banco", order.bank],
                        ["CLABE", clabeMasked(order.clabe)],
                        ["Titular", order.holder],
                        ["Clave de rastreo", `${order.tracking ?? "—"} (simulada)`],
                        ["Hash de Stellar", "simulado"],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3">
                        <dt className="shrink-0 text-muted">{k}</dt>
                        <dd className={`tabular min-w-0 text-right font-mono text-ink ${k === "Clave de rastreo" ? "break-all" : "truncate"}`}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </motion.div>
              )}

              {(status === "completed" || status === "awaiting_deposit") && (
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    if (status === "completed") toast({ tone: "info", title: "Nuevo retiro", body: "Pedimos una cotización nueva." });
                  }}
                  className="mt-3 min-h-12 w-full cursor-pointer rounded-xl border border-line px-5 text-sm font-medium text-ink hover:border-line-strong"
                >
                  {status === "completed" ? "Hacer otro retiro" : "Cancelar retiro"}
                </button>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

/* ───────────────────────── Depósito: MXN → USDC/XLM ───────────────────────── */

const TIMELINE: { id: Status; t: string; d: string }[] = [
  { id: "awaiting_deposit", t: "Esperando tu transferencia", d: "Tienes 25 minutos para enviar el monto exacto." },
  { id: "deposit_received", t: "Pago recibido", d: "Conciliamos la referencia SPEI contra la orden." },
  { id: "converting", t: "Convirtiendo", d: "MXN → USDC o XLM al precio de la cotización." },
  { id: "sending", t: "Enviando a tu wallet", d: "El envío se confirma en un ledger de Stellar (≈5 s)." },
  { id: "completed", t: "Listo", d: "El saldo ya está en tu wallet." },
];

export function RampWidget() {
  const toast = useToast();
  const [mode, setModeState] = useState<"on" | "off">("on");
  // Al cambiar de pestaña a mano, la URL refleja el modo (sin agregar historial), así un enlace a #retirar siempre dispara hashchange.
  const setMode = (m: "on" | "off") => {
    setModeState(m);
    const url = m === "off" ? "#retirar" : `${window.location.pathname}${window.location.search}`;
    if ((m === "off") !== (window.location.hash === "#retirar")) window.history.replaceState(window.history.state, "", url);
  };
  // /rampas#retirar abre directo la pestaña de retiro.
  useEffect(() => {
    const sync = () => {
      if (window.location.hash === "#retirar") setModeState("off");
      else if (window.location.hash === "#depositar") setModeState("on");
    };
    const first = setTimeout(sync, 0);
    window.addEventListener("hashchange", sync);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  const [step, setStepState] = useState<Step>("monto");
  // Igual que en el retiro: al cambiar de paso el foco pasa al contenido nuevo (el botón pulsado desaparece).
  const stepMoved = useRef(false);
  const setStep = (s: Step) => {
    stepMoved.current = true;
    setStepState(s);
  };
  const focusStep = useCallback((el: HTMLDivElement | null) => {
    if (el && stepMoved.current) {
      stepMoved.current = false;
      el.focus({ preventScroll: true });
      if (el.getBoundingClientRect().top < 96) el.scrollIntoView({ block: "start" });
    }
  }, []);
  const [raw, setRaw] = useState("500");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [inverted, setInverted] = useState(false);
  const aErr = amountError(raw);
  const amount = Number(raw.replace(/,/g, "")) || 0;
  const { quote, prevOut, state, err, left, reload } = useQuote<Quote>(
    `amount=${amount}&to=${asset}`,
    !aErr && mode === "on" && step === "monto",
  );
  // La cotización corresponde al monto y activo que se ven (no a una anterior que sigue en pantalla mientras llega la nueva).
  const quoteFresh = !!quote && quote.to === asset && Math.abs(quote.amountMxn - amount) < 0.005;

  const [addr, setAddr] = useState("");
  const [addrState, setAddrState] = useState<"idle" | "checking" | "ok" | "bad">("idle");
  const [addrMsg, setAddrMsg] = useState("");

  const [order, setOrder] = useState<{ id: string; clabe: string; ref: string; deadline: number; quote: Quote; ready: boolean } | null>(null);
  const [status, setStatus] = useState<Status>("awaiting_deposit");
  const [now, setNow] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!order) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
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
        setAddrMsg("La dirección es válida, pero esa cuenta no existe en testnet. Fondéala con Friendbot en la página Estado (sección de testnet).");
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
    setStatus("awaiting_deposit");
    setStep("pagar");
    timers.current.push(setTimeout(() => setOrder((o) => (o ? { ...o, ready: true } : o)), 1300));
  };

  const simulate = () => {
    setStep("seguimiento");
    setStatus("awaiting_deposit");
    const seq: [Status, number][] = [
      ["deposit_received", 1200],
      ["converting", 2300],
      ["sending", 3300],
      ["completed", 4300],
    ];
    seq.forEach(([s, ms]) => timers.current.push(setTimeout(() => setStatus(s), ms)));
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    setOrder(null);
    setStep("monto");
    setStatus("awaiting_deposit");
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
            id={`ramp-tab-${m}`}
            role="tab"
            type="button"
            aria-selected={mode === m}
            aria-controls={`ramp-panel-${m}`}
            tabIndex={mode === m ? 0 : -1}
            onClick={() => setMode(m)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const next = e.key === "Home" ? "on" : e.key === "End" ? "off" : m === "on" ? "off" : "on";
              setMode(next);
              document.getElementById(`ramp-tab-${next}`)?.focus();
            }}
            className={`relative min-h-11 cursor-pointer rounded-xl text-sm font-medium transition-colors ${mode === m ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {mode === m && <motion.span layoutId="ramp-mode" className="absolute inset-0 rounded-xl bg-surface-3" transition={{ type: "spring", stiffness: 380, damping: 32 }} />}
            <span className="relative">{m === "on" ? "Depositar pesos" : "Retirar a tu banco"}</span>
          </button>
        ))}
      </div>

      {/* Los dos flujos quedan montados: cambiar de pestaña no borra lo que llevabas. */}
      <div id="ramp-panel-off" role="tabpanel" aria-labelledby="ramp-tab-off" hidden={mode !== "off"}>
        <OfframpFlow active={mode === "off"} />
      </div>

      <div id="ramp-panel-on" role="tabpanel" aria-labelledby="ramp-tab-on" hidden={mode !== "on"}>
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
              ref={focusStep}
              tabIndex={-1}
              aria-label={`Paso ${STEPS.findIndex((s) => s.id === step) + 1} de ${STEPS.length}: ${STEPS.find((s) => s.id === step)?.label}`}
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="scroll-mt-28 p-5"
              style={{ outline: "none" }}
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
                        className={`min-h-11 cursor-pointer rounded-full border px-3 font-mono text-[13px] transition-colors ${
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
                          className={`min-h-11 cursor-pointer rounded-md px-3 font-mono text-[13px] transition-colors ${asset === a ? "bg-surface text-ink shadow-1" : "text-muted hover:text-ink"}`}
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
                      <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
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
                          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-mono text-muted hover:text-ink"
                          aria-label="Invertir tipo de cambio"
                        >
                          {rateText} <ArrowDownUp className="size-3.5" aria-hidden />
                        </button>
                        <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                          {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                          Precio válido {mmss(Math.max(0, left))}
                        </span>
                      </div>
                      <FeeRows base={quote.amountMxn} fees={quote.fees} />
                      <p className="mt-3 text-xs text-subtle">
                        Tipo de cambio: {quote.fx.source}
                        {asset === "XLM" && quote.dex ? ` · XLM: ${quote.dex.source}` : ""}. Informativo en la beta.
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!!aErr || !quoteFresh || state === "error"}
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
                    <Link href="/estado#testnet" className="text-banana-fg underline-offset-4 hover:underline">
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
                    <button type="button" onClick={checkAddr} className="mt-2 min-h-11 cursor-pointer text-xs text-muted underline-offset-4 hover:underline">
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
                          label="CLABE · simulada"
                          value={order.clabe}
                          display={`${order.clabe.slice(0, 3)} ${order.clabe.slice(3, 6)} ${order.clabe.slice(6, 17)} ${order.clabe.slice(17)}`}
                          hint="STP · beneficiario: Mongli (demo)"
                        />
                        <CopyRow label="Referencia numérica · simulada" value={order.ref} hint="Escríbela en el campo «Referencia numérica» de tu banco." />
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
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 220, damping: 14 }}
                        className="mx-auto grid size-14 place-items-center rounded-full bg-leaf text-[#06210f]"
                      >
                        <Check className="size-7" aria-hidden />
                      </motion.div>
                      <p className="text-h3 mt-3 text-ink">Listo: así se verá cuando llegue a tu wallet.</p>
                      <p className="mt-1 text-sm text-muted">Simulación terminada. No se movió dinero ni cripto.</p>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">Simulación: la orden avanza sola en esta pantalla. Con la integración real cada cambio llegará por webhook.</p>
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
                            <span className={`block text-sm font-medium ${done || active ? "text-ink" : "text-subtle"}`}>
                              {t.t} <span className="font-mono text-[12px] font-normal text-subtle">{t.id}</span>
                            </span>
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
                      <p className="mb-1 flex items-center justify-between gap-2 text-xs text-subtle">
                        Recibo <SimBadge>Simulado · testnet</SimBadge>
                      </p>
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
      </div>

      <p className="border-t border-line bg-surface-2/60 px-5 py-3 text-xs text-subtle">
        {mode === "on"
          ? "Modo prueba · testnet. Cotización y wallet: reales. Pago y liquidación: simulados. No se mueve dinero real."
          : "Modo prueba · testnet. Cotización y CLABE: reales. Envío de cripto, SPEI y liquidación: simulados. No se mueve dinero real."}
      </p>
    </div>
  );
}
