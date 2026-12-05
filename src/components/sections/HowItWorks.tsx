"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, Play, RotateCcw } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { useToast } from "@/components/ui/Toast";
import { SITE } from "@/lib/site";

const STEPS = [
  { n: "01", t: "Verifica", d: "Correo, CLABE, RFC y CURP antes de mover un peso." },
  { n: "02", t: "Crea la wallet", d: "Una cuenta en Stellar que se firma con la passkey del teléfono." },
  { n: "03", t: "Recibe pesos", d: "Tu usuario paga por SPEI o CoDi; conciliamos la referencia." },
  { n: "04", t: "Liquida en USDC", d: "El saldo llega en un ledger (≈5 s) y tu servidor recibe un webhook." },
];

const SAMPLE = "002010077777777771";
const URL_PATH = "/api/v1/verify/clabe";

const SNIPPETS: Record<string, string> = {
  cURL: `curl -X POST ${SITE.url}${URL_PATH} \\
  -H "Content-Type: application/json" \\
  -d '{"clabe":"${SAMPLE}"}'`,
  Node: `const r = await fetch("${SITE.url}${URL_PATH}", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ clabe: "${SAMPLE}" }),
});
const data = await r.json();`,
  Python: `import requests

r = requests.post(
    "${SITE.url}${URL_PATH}",
    json={"clabe": "${SAMPLE}"},
)
print(r.json())`,
};

type Run = { status: number; ms: number; body: string } | null;

export function HowItWorks() {
  const toast = useToast();
  const [tab, setTab] = useState<keyof typeof SNIPPETS>("cURL");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [run, setRun] = useState<Run>(null);
  const [error, setError] = useState("");

  const execute = async () => {
    setLoading(true);
    setError("");
    const t0 = performance.now();
    try {
      const r = await fetch(URL_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clabe: SAMPLE }),
      });
      const json = await r.json();
      setRun({ status: r.status, ms: Math.round(performance.now() - t0), body: JSON.stringify(json, null, 2) });
    } catch {
      setError("No hubo respuesta. Revisa tu conexión y vuelve a intentar.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SNIPPETS[tab]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast({ tone: "error", title: "No se pudo copiar", body: "Selecciona el código a mano." });
    }
  };

  return (
    <Section id="api">
      <SectionHead
        eyebrow="Cómo funciona"
        title="De pesos a USDC en cuatro pasos."
        lead="El primer paso ya está abierto: prueba la verificación de CLABE contra nuestra API, aquí mismo."
      />
      <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
        <StaggerGroup className="relative grid content-start gap-1">
          <div aria-hidden className="absolute bottom-6 left-[19px] top-6 w-px bg-line" />
          {STEPS.map((s, i) => (
            <StaggerItem key={s.n} className="relative flex gap-4 rounded-xl p-2">
              <span
                className={`relative z-10 grid size-10 shrink-0 place-items-center rounded-full border font-mono text-sm ${
                  i === 0 ? "border-banana bg-banana text-banana-ink" : "border-line-strong bg-surface text-muted"
                }`}
              >
                {s.n}
              </span>
              <span className="pt-1.5">
                <span className="block font-medium text-ink">{s.t}</span>
                <span className="block text-[15px] text-muted">{s.d}</span>
              </span>
            </StaggerItem>
          ))}
        </StaggerGroup>

        <Reveal className="min-w-0">
          <div className="overflow-hidden rounded-2xl border border-line-strong bg-code shadow-2">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 pt-2">
              <div role="tablist" aria-label="Lenguaje" className="flex">
                {Object.keys(SNIPPETS).map((k) => (
                  <button
                    key={k}
                    role="tab"
                    type="button"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                    className={`relative min-h-11 cursor-pointer px-3.5 font-mono text-[13px] transition-colors ${
                      tab === k ? "text-[#f3f0e5]" : "text-[#8f8a78] hover:text-[#d8d4c4]"
                    }`}
                  >
                    {k}
                    {tab === k && (
                      <motion.span layoutId="code-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[#ffd23f]" />
                    )}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={copy}
                aria-label="Copiar código"
                className="grid size-11 cursor-pointer place-items-center rounded-lg text-[#8f8a78] transition-colors hover:bg-white/5 hover:text-white"
              >
                {copied ? <Check className="size-4 text-[#4cd08a]" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
            </div>
            <pre className="code-scroll overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-[#e8e4d6]">
              <code>{SNIPPETS[tab]}</code>
            </pre>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
              <p className="font-mono text-xs text-[#8f8a78]">
                CLABE de ejemplo · <span className="text-[#e8e4d6]">{SAMPLE}</span>
              </p>
              <button
                type="button"
                onClick={execute}
                disabled={loading}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-[#ffd23f] px-4 text-sm font-semibold text-[#16140c] transition-[background-color,transform] hover:-translate-y-px hover:bg-[#ffc414] disabled:cursor-wait disabled:opacity-70"
              >
                {loading ? <BananaSpinner className="size-4" /> : run ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                {loading ? "Ejecutando…" : run ? "Ejecutar otra vez" : "Ejecutar en vivo"}
              </button>
            </div>
            <AnimatePresence initial={false}>
              {(run || error) && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 30 }}
                  className="overflow-hidden border-t border-white/10"
                >
                  {error ? (
                    <p role="alert" className="p-5 text-sm text-[#ff7a6b]">
                      {error}
                    </p>
                  ) : (
                    run && (
                      <div aria-live="polite">
                        <p className="flex items-center gap-3 px-5 pt-4 font-mono text-xs">
                          <span className={run.status < 300 ? "text-[#4cd08a]" : "text-[#ff7a6b]"}>HTTP {run.status}</span>
                          <span className="text-[#8f8a78]">{run.ms} ms · respuesta real de la API</span>
                        </p>
                        <pre className="code-scroll max-h-72 overflow-auto p-5 pt-3 font-mono text-[12.5px] leading-relaxed text-[#cfe9d9]">
                          <code>{run.body}</code>
                        </pre>
                      </div>
                    )
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
