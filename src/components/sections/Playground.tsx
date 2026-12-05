"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { CircleDashed, CheckCircle2, Loader2, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal } from "@/components/ui/Reveal";
import { Badge, Button } from "@/components/ui/primitives";

type Step = { label: string; ms: number };
type Example = {
  id: string;
  tab: string;
  lang: "curl" | "ts";
  code: string;
  steps: Step[];
  response: string;
};

const EXAMPLES: Example[] = [
  {
    id: "wallet",
    tab: "Crear wallet",
    lang: "ts",
    code: `import { Mongli } from "@mongli/sdk"; // en desarrollo

const mongli = new Mongli(process.env.MONGLI_KEY, { network: "testnet" });

const wallet = await mongli.wallets.create({
  user: "usr_ana",
  signer: "passkey",          // huella / Face ID
  sponsor: true,              // nosotros pagamos reserva y comisión
}, { idempotencyKey: "alta-usr_ana" });`,
    steps: [
      { label: "Validar llave y scopes", ms: 350 },
      { label: "Registrar passkey (WebAuthn)", ms: 700 },
      { label: "Desplegar cuenta de contrato en Soroban", ms: 1100 },
      { label: "Patrocinar reserva con fee-bump", ms: 650 },
    ],
    response: `{
  "id": "wal_01HZX8...",
  "object": "wallet",
  "network": "testnet",
  "address": "CDLZ...QX4F",
  "signer": { "type": "passkey", "device": "iPhone" },
  "sponsored": true,
  "status": "active"
}`,
  },
  {
    id: "email",
    tab: "Verificar correo",
    lang: "curl",
    code: `curl -X POST https://api.mongli.mou/v1/auth/email/otp \\
  -H "Authorization: Bearer sk_test_..." \\
  -H "Idempotency-Key: otp-ana-001" \\
  -d '{ "email": "ana@tuapp.mx" }'`,
    steps: [
      { label: "Revisar formato, MX del dominio y desechables", ms: 450 },
      { label: "Límite de intentos por IP y correo", ms: 300 },
      { label: "Enviar código de 6 dígitos (10 min)", ms: 800 },
    ],
    response: `{
  "id": "otp_01HZX9...",
  "object": "email_verification",
  "email": "ana@tuapp.mx",
  "checks": { "syntax": true, "mx": true, "disposable": false },
  "expires_in": 600,
  "status": "sent"
}`,
  },
  {
    id: "ramp",
    tab: "Rampa MXN → USDC",
    lang: "ts",
    code: `const quote = await mongli.ramps.quote({
  from: { asset: "MXN", amount: "500.00", rail: "spei" },
  to:   { asset: "USDC", wallet: "wal_01HZX8..." },
});

const ramp = await mongli.ramps.create({ quote: quote.id });
// ramp.instructions → CLABE de depósito y referencia única`,
    steps: [
      { label: "Cotizar (SEP-38) con vigencia de 2 min", ms: 600 },
      { label: "Validar KYC nivel 1 y límites del día", ms: 500 },
      { label: "Generar CLABE + referencia única", ms: 700 },
      { label: "Esperar depósito SPEI / CoDi", ms: 1200 },
      { label: "Acreditar USDC y emitir webhook", ms: 800 },
    ],
    response: `{
  "id": "rmp_01HZXA...",
  "object": "ramp",
  "direction": "on",
  "source": { "asset": "MXN", "amount": "500.00" },
  "destination": { "asset": "USDC", "amount": "27.13" },
  "rate_note": "tipo de cambio de ejemplo",
  "status": "completed"
}`,
  },
  {
    id: "pay",
    tab: "Enviar pago",
    lang: "curl",
    code: `curl -X POST https://api.mongli.mou/v1/payments \\
  -H "Authorization: Bearer sk_test_..." \\
  -H "Idempotency-Key: pago-8841" \\
  -d '{
    "from": "wal_01HZX8...",
    "to": "GBRP...7KQ2",
    "send": { "asset": "USDC", "amount": "10.00" },
    "receive": { "asset": "XLM", "min": "38.0" }
  }'`,
    steps: [
      { label: "Revisar saldo en el ledger (enteros)", ms: 350 },
      { label: "Buscar ruta en el DEX", ms: 600 },
      { label: "Firmar con passkey y enviar", ms: 700 },
      { label: "Confirmar en el ledger de Stellar", ms: 1000 },
    ],
    response: `{
  "id": "pay_01HZXB...",
  "object": "payment",
  "path": ["USDC", "XLM"],
  "sent": "10.00 USDC",
  "received": "38.41 XLM",
  "status": "settled"
}`,
  },
];

type RunState = "idle" | "running" | "done";

function highlight(code: string) {
  // Resaltado mínimo y seguro: separa cadenas, comentarios y palabras clave.
  const re = /(\/\/.*$|"[^"\n]*"|'[^'\n]*'|\b(?:const|await|new|import|from|curl|true|false)\b|-[HXd]\b)/gm;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const tok = m[0];
    const cls = tok.startsWith("//")
      ? "text-[#6f86a6] italic"
      : tok.startsWith('"') || tok.startsWith("'")
        ? "text-[#ffd479]"
        : tok.startsWith("-")
          ? "text-[#7cc8ff]"
          : "text-[#3df5a6]";
    out.push(
      <span key={k++} className={cls}>
        {tok}
      </span>,
    );
    last = m.index + tok.length;
  }
  out.push(code.slice(last));
  return out;
}

export function Playground() {
  const [active, setActive] = useState(EXAMPLES[0].id);
  const [state, setState] = useState<RunState>("idle");
  const [step, setStep] = useState(-1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const ex = EXAMPLES.find((e) => e.id === active)!;

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const select = (id: string) => {
    clear();
    setActive(id);
    setState("idle");
    setStep(-1);
  };

  const run = () => {
    clear();
    setState("running");
    setStep(0);
    let acc = 0;
    ex.steps.forEach((s, i) => {
      acc += s.ms;
      timers.current.push(
        setTimeout(() => {
          if (i === ex.steps.length - 1) setState("done");
          else setStep(i + 1);
        }, acc),
      );
    });
  };

  return (
    <Section id="api">
      <SectionHead
        eyebrow="API · pruébala aquí"
        title="Cuatro llamadas y tu app ya mueve dinero."
        lead="Elige un ejemplo y córrelo. Verás cada validación que hacemos antes de tocar la red. Es una simulación local para la demo: no se envía nada a Stellar."
      />
      <Reveal>
        <div className="overflow-hidden rounded-3xl border border-line bg-surface/80 shadow-2 backdrop-blur-md">
          <LayoutGroup id="playground">
            <div role="tablist" aria-label="Ejemplos de la API" className="flex gap-1 overflow-x-auto border-b border-line p-2 code-scroll">
              {EXAMPLES.map((e) => (
                <button
                  key={e.id}
                  role="tab"
                  aria-selected={active === e.id}
                  aria-controls={`panel-${e.id}`}
                  id={`tab-${e.id}`}
                  onClick={() => select(e.id)}
                  className="relative min-h-11 shrink-0 cursor-pointer rounded-xl px-4 text-sm font-semibold text-muted transition-colors hover:text-ink aria-selected:text-ink"
                >
                  {active === e.id && (
                    <motion.span
                      layoutId="pg-tab"
                      className="absolute inset-0 rounded-xl bg-surface-3"
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    />
                  )}
                  <span className="relative">{e.tab}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>

          <div id={`panel-${ex.id}`} role="tabpanel" aria-labelledby={`tab-${ex.id}`} className="grid lg:grid-cols-[1.15fr_0.85fr]">
            {/* Código */}
            <div className="relative min-w-0 border-b border-line bg-code lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between px-5 pt-4">
                <span className="flex gap-1.5" aria-hidden>
                  <span className="size-3 rounded-full bg-[#ff6b6b]/70" />
                  <span className="size-3 rounded-full bg-[#ffc94d]/70" />
                  <span className="size-3 rounded-full bg-[#3df5a6]/70" />
                </span>
                <span className="font-mono text-xs text-[#8da2c0]">{ex.lang === "ts" ? "TypeScript" : "cURL"}</span>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.pre
                  key={ex.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
                  transition={{ duration: 0.22 }}
                  className="code-scroll overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-[#d7e3f5]"
                >
                  <code>{highlight(ex.code)}</code>
                </motion.pre>
              </AnimatePresence>
              <div className="flex flex-wrap items-center gap-3 px-5 pb-5">
                {state === "done" ? (
                  <Button variant="secondary" onClick={run}>
                    <RotateCcw className="size-4" aria-hidden /> Correr de nuevo
                  </Button>
                ) : (
                  <Button onClick={run} loading={state === "running"}>
                    {state === "running" ? "Corriendo…" : (<><Play className="size-4" aria-hidden /> Correr ejemplo</>)}
                  </Button>
                )}
                <span className="font-mono text-xs text-[#8da2c0]">sk_test · testnet · simulación</span>
              </div>
            </div>

            {/* Resultado */}
            <div className="min-w-0 p-5" aria-live="polite">
              <p className="text-eyebrow mb-4 text-subtle">Lo que pasa por dentro</p>
              <ol className="space-y-2.5">
                {ex.steps.map((s, i) => {
                  const status =
                    state === "done" || (state === "running" && i < step) ? "ok" : state === "running" && i === step ? "run" : "wait";
                  return (
                    <li key={s.label} className="flex items-center gap-3 text-[15px]">
                      <span className="grid size-6 shrink-0 place-items-center">
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={status}
                            initial={{ scale: 0.5, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.5, opacity: 0 }}
                            transition={{ type: "spring", stiffness: 400, damping: 22 }}
                          >
                            {status === "ok" ? (
                              <CheckCircle2 className="size-5 text-accent" aria-label="listo" />
                            ) : status === "run" ? (
                              <Loader2 className="size-5 animate-spin text-info" aria-label="en curso" />
                            ) : (
                              <CircleDashed className="size-5 text-subtle" aria-label="pendiente" />
                            )}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                      <span className={status === "wait" ? "text-subtle" : "text-ink"}>{s.label}</span>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-5 min-h-[13rem]">
                <AnimatePresence mode="wait">
                  {state === "done" ? (
                    <motion.div
                      key="resp"
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ type: "spring", stiffness: 280, damping: 26 }}
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <Badge tone="accent">200 OK</Badge>
                        <Badge tone="neutral">
                          <ShieldCheck className="size-3.5" aria-hidden /> firmado
                        </Badge>
                      </div>
                      <pre className="code-scroll overflow-x-auto rounded-2xl bg-code p-4 font-mono text-[12.5px] leading-relaxed text-[#d7e3f5]">
                        {highlight(ex.response)}
                      </pre>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="wait"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="grid h-full min-h-[13rem] place-items-center rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-muted"
                    >
                      {state === "running" ? "Validando antes de tocar la red…" : "Pulsa «Correr ejemplo» para ver la respuesta."}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
