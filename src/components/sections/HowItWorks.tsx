"use client";

import { useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { ArrowRight, Check, Copy, Play, RotateCcw } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { useToast } from "@/components/ui/Toast";
import { SITE } from "@/lib/site";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

const TEXTOS = {
  en: {
    steps: [
      { n: "01", t: "Verify", d: "Email, CLABE, RFC and CURP before a single peso moves." },
      { n: "02", t: "Create the wallet", d: "A Stellar smart account signed with the phone's passkey. Today it's a browser demo on testnet; there's no wallet API yet." },
      { n: "03", t: "Receive pesos", d: "Today SPEI is simulated; real SPEI and CoDi, with reconciliation, are planned." },
      { n: "04", t: "Settle in USDC", d: "On testnet, the Etherfuse sandbox delivers test USDC in about 2 minutes. Test XLM comes from our own account in about 5 s, with a webhook if you ask for one." },
    ],
    eyebrow: "How it works",
    title: "From pesos to USDC in four steps.",
    lead: "The first step is already open: try CLABE verification right here.",
    docs: "Read the full documentation",
    tabs: "Language",
    copiar: "Copy code",
    sinRespuesta: "No response. Check your connection and try again.",
    noCopia: "Couldn't copy",
    noCopiaBody: "Select the code by hand.",
    ejemplo: "Sample CLABE",
    ejecutando: "Running…",
    otraVez: "Run again",
    ejecutar: "Run live",
    real: "real API response",
  },
  es: {
    steps: [
      { n: "01", t: "Verifica", d: "Correo, CLABE, RFC y CURP antes de mover un peso." },
      { n: "02", t: "Crea la wallet", d: "Una cuenta inteligente en Stellar que se firma con la passkey del teléfono. Hoy es una demo en el navegador, en testnet; aún no hay API de wallets." },
      { n: "03", t: "Recibe pesos", d: "Hoy el SPEI es simulado; SPEI real y CoDi, con conciliación, están planeados." },
      { n: "04", t: "Liquida en USDC", d: "En testnet, el sandbox de Etherfuse entrega USDC de prueba en unos 2 minutos. El XLM de prueba sale de nuestra cuenta en unos 5 s, con webhook si lo pides." },
    ],
    eyebrow: "Cómo funciona",
    title: "De pesos a USDC en cuatro pasos.",
    lead: "El primer paso ya está abierto: prueba la verificación de CLABE aquí mismo.",
    docs: "Ver la documentación completa",
    tabs: "Lenguaje",
    copiar: "Copiar código",
    sinRespuesta: "No hubo respuesta. Revisa tu conexión y vuelve a intentar.",
    noCopia: "No se pudo copiar",
    noCopiaBody: "Selecciona el código a mano.",
    ejemplo: "CLABE de ejemplo",
    ejecutando: "Ejecutando…",
    otraVez: "Ejecutar otra vez",
    ejecutar: "Ejecutar en vivo",
    real: "respuesta real de la API",
  },
} satisfies Record<Lang, unknown>;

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
  const x = TEXTOS[useLang()];
  const enlace = useRuta(); // no se llama r: dentro de execute() r es la respuesta del fetch
  const [tab, setTab] = useState<keyof typeof SNIPPETS>("cURL");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [run, setRun] = useState<Run>(null);
  const [error, setError] = useState("");
  const tabId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const langs = Object.keys(SNIPPETS);

  /* Pestañas accesibles: flechas, Inicio/Fin y foco móvil (solo la activa entra con Tab). */
  const moveTab = (i: number) => {
    const n = (i + langs.length) % langs.length;
    setTab(langs[n]);
    tabRefs.current[n]?.focus();
  };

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
      setError(x.sinRespuesta);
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
      toast({ tone: "error", title: x.noCopia, body: x.noCopiaBody });
    }
  };

  return (
    <Section id="api">
      <SectionHead
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
      />
      <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
        <div className="min-w-0">
          <StaggerGroup className="relative grid content-start gap-0.5 sm:gap-1">
            <div aria-hidden className="absolute bottom-5 left-[21px] top-5 w-px bg-line" />
            {x.steps.map((s, i) => (
              <StaggerItem key={s.n} className="relative flex gap-3 rounded-xl p-1.5 sm:gap-4">
                <span
                  className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border font-mono text-xs ${
                    i === 0 ? "border-banana bg-banana text-banana-ink" : "border-line-strong bg-surface text-muted"
                  }`}
                >
                  {s.n}
                </span>
                <span className="pt-0.5">
                  <span className="block font-medium text-ink">{s.t}</span>
                  <span className="block text-sm text-muted">{s.d}</span>
                </span>
              </StaggerItem>
            ))}
          </StaggerGroup>
          <Link
            href={enlace("/desarrolladores")}
            className="group mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink"
          >
            {x.docs}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        </div>

        <Reveal className="min-w-0">
          <div className="overflow-hidden rounded-2xl border border-line-strong bg-code shadow-2">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 pt-2">
              <div role="tablist" aria-label={x.tabs} className="flex">
                {langs.map((k, i) => (
                  <button
                    key={k}
                    ref={(el) => {
                      tabRefs.current[i] = el;
                    }}
                    id={`${tabId}-tab-${i}`}
                    role="tab"
                    type="button"
                    aria-selected={tab === k}
                    aria-controls={`${tabId}-panel`}
                    tabIndex={tab === k ? 0 : -1}
                    onClick={() => setTab(k)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") moveTab(i + 1);
                      else if (e.key === "ArrowLeft") moveTab(i - 1);
                      else if (e.key === "Home") moveTab(0);
                      else if (e.key === "End") moveTab(langs.length - 1);
                      else return;
                      e.preventDefault();
                    }}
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
                aria-label={x.copiar}
                className="grid size-11 cursor-pointer place-items-center rounded-lg text-[#8f8a78] transition-colors hover:bg-white/5 hover:text-white"
              >
                {copied ? <Check className="size-4 text-[#4cd08a]" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
            </div>
            <pre
              id={`${tabId}-panel`}
              role="tabpanel"
              aria-labelledby={`${tabId}-tab-${langs.indexOf(tab)}`}
              tabIndex={0}
              className="code-scroll overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-[#e8e4d6] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#ffd23f] sm:p-5"
            >
              <code>{SNIPPETS[tab]}</code>
            </pre>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
              <p className="font-mono text-xs text-[#8f8a78]">
                {x.ejemplo} · <span className="text-[#e8e4d6]">{SAMPLE}</span>
              </p>
              <button
                type="button"
                onClick={execute}
                disabled={loading}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-[#ffd23f] px-4 text-sm font-semibold text-[#16140c] transition-[background-color,transform] hover:-translate-y-px hover:bg-[#ffc414] disabled:cursor-wait disabled:opacity-70"
              >
                {loading ? <BananaSpinner className="size-4" /> : run ? <RotateCcw className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                {loading ? x.ejecutando : run ? x.otraVez : x.ejecutar}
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
                          <span className="text-[#8f8a78]">{run.ms} ms · {x.real}</span>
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
