"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { useLang } from "@/components/i18n/Idioma";
import { CONTACTO } from "@/lib/i18n";

/* Bloque de código de la documentación: fondo bg-code (siempre oscuro), resaltado
   sencillo por expresiones regulares y botón copiar. Los colores hex solo viven aquí,
   dentro del bloque oscuro, como permite la guía de UI. */

export type Lang = "bash" | "ts" | "json" | "http" | "text";

const C = {
  base: "#e9e6d6",
  string: "#b9e08d",
  key: "#ffd23f",
  number: "#f6b26b",
  keyword: "#8cc8ff",
  comment: "#7f8771",
  punct: "#9ea38f",
  flag: "#f4dcc0",
  fn: "#ffe58a",
} as const;

type Rule = { re: RegExp; color: (m: RegExpExecArray, src: string) => string };

const STR = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60(?:[^\x60\\]|\\.)*\x60`;

const RULES: Record<Exclude<Lang, "text">, Rule[]> = {
  json: [
    {
      re: new RegExp(String.raw`"(?:[^"\\\n]|\\.)*"`, "y"),
      color: (m, src) => (/^\s*:/.test(src.slice(m.index + m[0].length)) ? C.key : C.string),
    },
    { re: /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y, color: () => C.number },
    { re: /\b(?:true|false|null)\b/y, color: () => C.keyword },
    { re: /[{}[\],:]/y, color: () => C.punct },
  ],
  ts: [
    { re: /\/\/[^\n]*/y, color: () => C.comment },
    { re: new RegExp(STR, "y"), color: () => C.string },
    {
      re: /\b(?:const|let|await|async|return|if|throw|new|import|from|export|function|true|false|null|undefined)\b/y,
      color: () => C.keyword,
    },
    { re: /\b\d+(?:\.\d+)?\b/y, color: () => C.number },
    { re: /\b[A-Za-z_$][\w$]*(?=\()/y, color: () => C.fn },
    { re: /[A-Za-z_$][\w$-]*(?=\s*:)/y, color: () => C.key },
  ],
  bash: [
    { re: /#[^\n]*/y, color: () => C.comment },
    { re: new RegExp(STR, "y"), color: () => C.string },
    { re: /(?<=^|\s)--?[A-Za-z][\w-]*/y, color: () => C.flag },
    { re: /\b(?:curl|uuidgen|export)\b/y, color: () => C.keyword },
    { re: /\\$/my, color: () => C.punct },
  ],
  http: [
    { re: /^(?:GET|POST|PUT|DELETE|PATCH)\b/my, color: () => C.keyword },
    { re: /^[A-Za-z-]+(?=:)/my, color: () => C.key },
    { re: new RegExp(String.raw`"(?:[^"\\\n]|\\.)*"`, "y"), color: () => C.string },
    { re: /\b\d+(?:\.\d+)?\b/y, color: () => C.number },
  ],
};

function highlight(code: string, lang: Lang): React.ReactNode[] {
  if (lang === "text") return [code];
  const rules = RULES[lang];
  const out: React.ReactNode[] = [];
  let plain = "";
  let i = 0;
  let k = 0;
  while (i < code.length) {
    let matched = false;
    for (const rule of rules) {
      rule.re.lastIndex = i;
      const m = rule.re.exec(code);
      if (m && m.index === i && m[0].length > 0) {
        if (plain) {
          out.push(plain);
          plain = "";
        }
        out.push(
          <span key={k++} style={{ color: rule.color(m, code) }}>
            {m[0]}
          </span>,
        );
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      // Avanza por palabras completas para no partir identificadores (p. ej. «ledger» no debe pintar «r»).
      const word = /[\w$]+/y;
      word.lastIndex = i;
      const w = word.exec(code);
      const chunk = w && w.index === i ? w[0] : code[i];
      plain += chunk;
      i += chunk.length;
    }
  }
  if (plain) out.push(plain);
  return out;
}

const COPY_TEXT = {
  es: { label: "Copiar código", done: "Copiado", live: "Copiado al portapapeles" },
  en: { label: "Copy code", done: "Copied", live: "Copied to clipboard" },
} as const;

/* Marca de agua al copiar un ejemplo de código: una línea de comentario con el contacto del equipo al inicio.
   Solo en lenguajes con comentarios (bash, ts); JSON, HTTP y texto se copian tal cual. Nunca en llaves,
   secretos, hashes ni direcciones (esos CopyButton no pasan `marca`). */
export function conMarca(code: string, lang: Lang, ui: UiLang): string {
  const linea = CONTACTO.linea[ui];
  if (lang === "bash") return `# ${linea}\n${code}`;
  if (lang === "ts") return `// ${linea}\n${code}`;
  return code;
}

type UiLang = "es" | "en";

export function CopyButton({ value, label, uiLang, marca }: { value: string; label?: string; uiLang?: UiLang; marca?: Lang }) {
  const ctx = useLang();
  const ui = uiLang ?? ctx;
  const t = COPY_TEXT[ui];
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const copy = async () => {
    const texto = marca ? conMarca(value, marca, ui) : value;
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      // Respaldo para navegadores sin permiso de portapapeles.
      const ta = document.createElement("textarea");
      ta.value = texto;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <motion.button
      type="button"
      onClick={copy}
      whileTap={{ scale: 0.92 }}
      transition={{ type: "spring", stiffness: 400, damping: 22 }}
      aria-label={copied ? t.done : (label ?? t.label)}
      className="relative grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#b4b8a7] transition-colors hover:bg-white/5 hover:text-[#ffd23f]"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? "ok" : "copy"}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={{ duration: 0.15 }}
        >
          {copied ? <Check className="size-4 text-[#5fd39b]" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </motion.span>
      </AnimatePresence>
      <span className="sr-only" aria-live="polite">
        {copied ? t.live : ""}
      </span>
    </motion.button>
  );
}

export function CodeBlock({
  code,
  lang = "text",
  title,
  className = "",
  maxHeight = "28rem",
  uiLang,
}: {
  code: string;
  lang?: Lang;
  title?: React.ReactNode;
  className?: string;
  maxHeight?: string;
  uiLang?: "es" | "en";
}) {
  return (
    <div className={`min-w-0 overflow-hidden rounded-xl border border-line bg-code shadow-1 ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pl-4 pr-1">
        <span className="min-w-0 py-2 font-mono text-xs font-semibold leading-snug text-[#b4b8a7] [overflow-wrap:anywhere]">{title ?? lang.toUpperCase()}</span>
        <CopyButton value={code} uiLang={uiLang} marca={lang} />
      </div>
      <pre
        className="code-scroll overflow-auto p-4 font-mono text-[13px] leading-relaxed"
        style={{ color: C.base, maxHeight }}
        tabIndex={0}
      >
        <code>{highlight(code, lang)}</code>
      </pre>
    </div>
  );
}

/** Pestañas de ejemplos (cURL / TypeScript…) con un solo botón copiar para la pestaña activa. */
export function CodeTabs({
  tabs,
  className = "",
}: {
  tabs: { label: string; lang: Lang; code: string }[];
  className?: string;
}) {
  const [active, setActive] = useState(0);
  const uid = useId();
  const en = useLang() === "en";
  const tab = tabs[active];

  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const next =
      e.key === "ArrowRight" ? (active + 1) % tabs.length
      : e.key === "ArrowLeft" ? (active + tabs.length - 1) % tabs.length
      : e.key === "Home" ? 0
      : e.key === "End" ? tabs.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    setActive(next);
    document.getElementById(`${uid}-tab-${next}`)?.focus();
  };

  return (
    <div className={`min-w-0 overflow-hidden rounded-xl border border-line bg-code shadow-1 ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pl-2 pr-1">
        <div role="tablist" aria-label={en ? "Example language" : "Lenguaje del ejemplo"} className="flex min-w-0 gap-1 overflow-x-auto">
          {tabs.map((t, i) => (
            <button
              key={t.label}
              id={`${uid}-tab-${i}`}
              role="tab"
              type="button"
              aria-selected={i === active}
              aria-controls={`${uid}-panel`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={onKey}
              className={`relative min-h-11 cursor-pointer px-3 font-mono text-xs font-semibold transition-colors ${
                i === active ? "text-[#ffd23f]" : "text-[#8e9483] hover:text-[#e9e6d6]"
              }`}
            >
              {t.label}
              {i === active && (
                <motion.span
                  layoutId={`${uid}-underline`}
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[#ffd23f]"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                />
              )}
            </button>
          ))}
        </div>
        <CopyButton value={tab.code} label={en ? `Copy ${tab.label} example` : `Copiar ejemplo ${tab.label}`} marca={tab.lang} />
      </div>
      <pre
        id={`${uid}-panel`}
        role="tabpanel"
        aria-labelledby={`${uid}-tab-${active}`}
        tabIndex={0}
        className="code-scroll max-h-[28rem] overflow-auto p-4 font-mono text-[13px] leading-relaxed"
        style={{ color: C.base }}
      >
        <code>{highlight(tab.code, tab.lang)}</code>
      </pre>
    </div>
  );
}
