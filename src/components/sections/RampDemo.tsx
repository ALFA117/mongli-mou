"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ArrowDown, Building2, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal } from "@/components/ui/Reveal";
import { Badge, Button, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

/* Tipos de cambio FIJOS de ejemplo para la demo. No son cotizaciones reales. */
const RATE_MXN_PER_USDC = 18.3;
const RATE_USDC_PER_XLM = 0.26;
const FEE_PCT = 0.007; // 0.5 % Mongli + 0.2 % cambio (Etherfuse), ejemplo
const MIN = 50;
const MAX_L1 = 20000;

const NODES = [
  { icon: Building2, title: "Tu banco", sub: "SPEI o CoDi" },
  { icon: ShieldCheck, title: "Mongli", sub: "KYC, límites, ledger" },
  { icon: Sparkles, title: "Anchor", sub: "Etherfuse · liquidación regulada" },
  { icon: Wallet, title: "Wallet", sub: "Stellar testnet" },
];

function fmt(n: number, d = 2) {
  return n.toLocaleString("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function RampDemo() {
  const reduce = useReducedMotion();
  const toast = useToast();
  const [amount, setAmount] = useState("500");
  const [asset, setAsset] = useState<"USDC" | "XLM">("USDC");
  const [stage, setStage] = useState(-1);
  const [running, setRunning] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const value = Number(amount.replace(/,/g, ""));
  const error = !amount
    ? "Escribe un monto en pesos."
    : !Number.isFinite(value)
      ? "Solo números, por ejemplo 500 o 1250.50."
      : value < MIN
        ? `El mínimo es $${MIN} MXN.`
        : value > MAX_L1
          ? `Con KYC nivel 1 el máximo por operación es $${fmt(MAX_L1, 0)} MXN.`
          : !/^\d+(\.\d{1,2})?$/.test(amount.replace(/,/g, ""))
            ? "Máximo dos decimales."
            : "";

  const quote = useMemo(() => {
    if (error) return null;
    const fee = value * FEE_PCT;
    const usdc = (value - fee) / RATE_MXN_PER_USDC;
    const out = asset === "USDC" ? usdc : usdc / RATE_USDC_PER_XLM;
    return { fee, out };
  }, [value, asset, error]);

  const start = () => {
    if (error || !quote) return;
    timers.current.forEach(clearTimeout);
    setRunning(true);
    setStage(0);
    const step = reduce ? 200 : 1100;
    [1, 2, 3].forEach((s) => timers.current.push(setTimeout(() => setStage(s), step * s)));
    timers.current.push(
      setTimeout(() => {
        setRunning(false);
        toast({ tone: "success", title: "Rampa simulada completa", body: `${fmt(quote.out, asset === "USDC" ? 2 : 4)} ${asset} acreditados (demo).` });
      }, step * 3 + 300),
    );
  };

  return (
    <Section id="rampa">
      <SectionHead
        eyebrow="Rampa de pesos"
        title={
          <>
            De <span className="text-gold">SPEI</span> a <span className="text-accent">USDC</span> en una sola llamada.
          </>
        }
        lead="Cobro CoDi con lo que ya validamos en KioPay, SPEI y liquidación con Etherfuse, y acreditación en Stellar. Juega con el monto: las reglas son las mismas que aplicará la base de datos."
      />

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Reveal>
          <div className="rounded-3xl border border-line bg-surface/80 p-6 shadow-2 backdrop-blur-md">
            <div className="mb-5 flex items-center justify-between">
              <p className="text-h3 text-ink">Cotizar</p>
              <Badge tone="gold">ejemplo · no es cotización real</Badge>
            </div>
            <Input
              label="Mandas (MXN)"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))}
              error={error}
              hint={`Mínimo $${MIN} · máximo $${fmt(MAX_L1, 0)} con KYC nivel 1`}
            />
            <div className="my-4 flex justify-center">
              <motion.span
                animate={reduce ? undefined : { y: [0, 4, 0] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                className="grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-muted"
              >
                <ArrowDown className="size-4" aria-hidden />
              </motion.span>
            </div>
            <p className="mb-1.5 text-sm font-medium text-ink">Recibes</p>
            <LayoutGroup id="asset">
              <div role="radiogroup" aria-label="Moneda de destino" className="mb-3 flex gap-1 rounded-2xl bg-surface-2 p-1">
                {(["USDC", "XLM"] as const).map((a) => (
                  <button
                    key={a}
                    role="radio"
                    aria-checked={asset === a}
                    onClick={() => setAsset(a)}
                    className="relative min-h-11 flex-1 cursor-pointer rounded-xl font-mono text-sm font-semibold text-muted aria-checked:text-ink"
                  >
                    {asset === a && (
                      <motion.span layoutId="asset-pill" className="absolute inset-0 rounded-xl bg-surface shadow-1" transition={{ type: "spring", stiffness: 380, damping: 30 }} />
                    )}
                    <span className="relative">{a}</span>
                  </button>
                ))}
              </div>
            </LayoutGroup>
            <div className="rounded-2xl border border-line bg-surface-2/60 p-4">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.p
                  key={`${asset}-${quote ? quote.out.toFixed(4) : "x"}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                  className="font-mono text-3xl font-bold tracking-tight text-ink"
                >
                  {quote ? fmt(quote.out, asset === "USDC" ? 2 : 4) : "—"} <span className="text-accent">{asset}</span>
                </motion.p>
              </AnimatePresence>
              <dl className="mt-3 space-y-1 text-sm text-muted">
                <div className="flex justify-between gap-4">
                  <dt>Comisión (0.5 % + 0.2 % cambio)</dt>
                  <dd className="font-mono">{quote ? `$${fmt(quote.fee)} MXN` : "—"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Tipo de cambio fijo de demo</dt>
                  <dd className="font-mono">{asset === "USDC" ? `1 USDC = $${RATE_MXN_PER_USDC}` : `1 XLM = ${RATE_USDC_PER_XLM} USDC`}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Vigencia de la cotización</dt>
                  <dd className="font-mono">2 min</dd>
                </div>
              </dl>
            </div>
            <Button className="mt-5 w-full" onClick={start} loading={running} disabled={!!error}>
              {running ? "Moviendo pesos…" : "Simular rampa"}
            </Button>
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="relative h-full overflow-hidden rounded-3xl border border-line bg-surface/70 p-6 shadow-1 backdrop-blur-md">
            <p className="text-eyebrow mb-6 text-subtle">Recorrido del dinero</p>
            <ol className="relative grid gap-4">
              <span aria-hidden className="absolute bottom-8 left-[27px] top-8 w-px bg-line-strong" />
              <motion.span
                aria-hidden
                className="absolute left-[27px] top-8 w-px origin-top bg-accent"
                style={{ height: "calc(100% - 4rem)" }}
                initial={false}
                animate={{ scaleY: stage < 0 ? 0 : stage / 3 }}
                transition={{ type: "spring", stiffness: 120, damping: 22 }}
              />
              {NODES.map((n, i) => {
                const Icon = n.icon;
                const on = stage >= i;
                const current = running && stage === i;
                return (
                  <li key={n.title} className="relative flex items-center gap-4">
                    <motion.span
                      animate={{ scale: current ? 1.08 : 1 }}
                      transition={{ type: "spring", stiffness: 300, damping: 18 }}
                      className={`relative z-10 grid size-14 shrink-0 place-items-center rounded-2xl border transition-colors duration-300 ${
                        on ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface-2 text-subtle"
                      }`}
                    >
                      <Icon className="size-6" aria-hidden />
                      {current && !reduce && (
                        <motion.span
                          className="absolute inset-0 rounded-2xl border border-accent"
                          initial={{ opacity: 0.8, scale: 1 }}
                          animate={{ opacity: 0, scale: 1.5 }}
                          transition={{ duration: 1, repeat: Infinity }}
                        />
                      )}
                    </motion.span>
                    <div className="min-w-0 flex-1 rounded-2xl border border-line bg-surface-2/50 px-4 py-3">
                      <p className="font-semibold text-ink">{n.title}</p>
                      <p className="text-sm text-muted">{n.sub}</p>
                    </div>
                    <AnimatePresence>
                      {on && (
                        <motion.span
                          initial={{ opacity: 0, scale: 0.6 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0 }}
                          className="hidden font-mono text-xs text-accent sm:block"
                        >
                          {i === 0 ? `$${fmt(value || 0)} MXN` : i === 3 && quote ? `${fmt(quote.out, 2)} ${asset}` : "ok"}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
            <p className="mt-6 text-sm text-muted">
              Cada paso queda en el ledger con su referencia SPEI, el hash de Stellar y el estado. Si algo falla, se reembolsa con el
              proveedor del riel y te avisamos por webhook.
            </p>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
