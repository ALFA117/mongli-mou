"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { ArrowRight, Check, Fingerprint } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Detalle } from "@/components/compacto/Detalle";
import { QuoteCard } from "@/components/hero/Hero";
import { IconBridge, IconBunch, IconPaw, IconShield, IconVineHook } from "@/components/brand/icons";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

/* Bento de 5 productos. Cada tarjeta dice en una línea qué hace y qué funciona hoy (En vivo, Testnet, Modo prueba,
   Simulado o En construcción) y enlaza a su página. La mini-interfaz de ejemplo y la letra chica van plegadas en
   celular («Ver ejemplo») y abiertas en escritorio, donde sí caben. */

type Status = "vivo" | "testnet" | "prueba" | "simulado" | "pronto";

const STATUS: Record<Status, { tone: string; label: Record<Lang, string> }> = {
  vivo: { tone: "bg-leaf-soft text-leaf-fg", label: { en: "Live", es: "En vivo" } },
  testnet: { tone: "bg-banana-soft text-banana-fg", label: { en: "Testnet", es: "Testnet" } },
  prueba: { tone: "bg-banana-soft text-banana-fg", label: { en: "Test mode", es: "Modo prueba" } },
  simulado: { tone: "bg-surface-3 text-muted", label: { en: "Simulated", es: "Simulado" } },
  pronto: { tone: "bg-surface-3 text-subtle", label: { en: "In progress", es: "En construcción" } },
};

/* true en pantallas anchas (lg). En el servidor y en la hidratación vale false: las tarjetas nacen plegadas. */
const LG = "(min-width: 1024px)";
function useAncho() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(LG);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(LG).matches,
    () => false,
  );
}

function Card({
  icon: Icon,
  name,
  line,
  vivo,
  more,
  endpoint,
  status,
  cta,
  abierto,
  children,
  className = "",
}: {
  icon: (p: { className?: string }) => React.ReactNode;
  name: string;
  line: React.ReactNode;
  /* Muestra en vivo, siempre a la vista (p. ej. la cotización real). */
  vivo?: React.ReactNode;
  more?: React.ReactNode;
  endpoint: string;
  status: Status;
  cta?: { href: string; label: string };
  abierto: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const lang = useLang();
  const { tone } = STATUS[status];
  const label = STATUS[status].label[lang];
  return (
    <motion.article
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur-md transition-colors hover:border-line-strong sm:p-6 ${className}`}
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-banana-soft text-banana-fg">
          <Icon className="size-5" aria-hidden />
        </span>
        <h3 className="text-h3 min-w-0 flex-1 text-ink">{name}</h3>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs ${tone}`}>{label}</span>
      </div>
      <div className={`mt-3 ${vivo ? "grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start" : ""}`}>
        <p className="max-w-md text-[15px] text-muted">{line}</p>
        {vivo}
      </div>
      {/* «Ver ejemplo» y el enlace comparten renglón: el enlace va fijo abajo a la derecha y, con el ejemplo
          abierto, el <details> le deja su espacio (pb). */}
      <Detalle resumen={lang === "en" ? "See example" : "Ver ejemplo"} abierto={abierto} className={`mt-2 flex-1 ${cta ? "[&[open]]:pb-12" : ""}`}>
        {more && <p className="mb-3">{more}</p>}
        {children}
        <p className="mt-3 break-words font-mono text-xs text-subtle">{endpoint}</p>
      </Detalle>
      {cta && (
        <Link
          href={cta.href}
          className="group/cta absolute bottom-[18px] right-5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-banana-fg underline-offset-4 hover:underline sm:bottom-[22px] sm:right-6"
        >
          {cta.label}
          <ArrowRight className="size-4 transition-transform group-hover/cta:translate-x-0.5" aria-hidden />
        </Link>
      )}
    </motion.article>
  );
}

const RAMP_STEPS: Record<Lang, { t: string; d: string; at: string }[]> = {
  en: [
    { t: "Quote", d: "500.00 MXN · valid for 2 min", at: "0 s" },
    { t: "Simulated SPEI", d: "ref. 7731 · test deposit", at: "~40 s" },
    { t: "Conversion (simulated)", d: "no provider yet", at: "+3 s" },
    { t: "Test USDC in the wallet", d: "1 ledger · testnet", at: "+5 s" },
  ],
  es: [
    { t: "Cotización", d: "500.00 MXN · válida 2 min", at: "0 s" },
    { t: "SPEI simulado", d: "ref. 7731 · depósito de prueba", at: "~40 s" },
    { t: "Conversión (simulada)", d: "sin proveedor aún", at: "+3 s" },
    { t: "USDC de prueba en la wallet", d: "1 ledger · testnet", at: "+5 s" },
  ],
};

function RampMini() {
  const pasos = RAMP_STEPS[useLang()];
  return (
    <ol className="relative grid gap-3 sm:grid-cols-4 sm:gap-2">
      <div aria-hidden className="absolute left-[11px] top-3 bottom-3 w-px bg-line sm:left-3 sm:right-3 sm:top-[11px] sm:bottom-auto sm:h-px sm:w-auto" />
      {pasos.map((s, i) => {
        const last = i === pasos.length - 1;
        return (
          <motion.li
            key={s.t}
            initial={{ opacity: 0, y: 8 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ delay: 0.15 + i * 0.18, duration: 0.35 }}
            className="relative flex items-start gap-3 sm:flex-col sm:gap-2.5"
          >
            <span
              className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface ${
                last ? "bg-banana text-banana-ink" : "bg-leaf text-[#06210f]"
              }`}
            >
              <Check className="size-3.5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">{s.t}</span>
              <span className="block text-xs text-subtle">{s.d}</span>
              <span className="tabular mt-0.5 block font-mono text-xs text-muted">{s.at}</span>
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

const CHECKS: Record<Lang, [string, string][]> = {
  en: [
    ["CLABE", "002 · Banamex · check digit ok"],
    ["RFC", "individual · date ok"],
    ["CURP", "state and check digit ok"],
    ["Email", "MX ok · not disposable"],
  ],
  es: [
    ["CLABE", "002 · Banamex · dígito ok"],
    ["RFC", "persona física · fecha ok"],
    ["CURP", "entidad y dígito ok"],
    ["Correo", "MX ok · no desechable"],
  ],
};

function VerifyMini() {
  return (
    <ul className="grid gap-2">
      {CHECKS[useLang()].map(([k, v]) => (
        <li key={k} className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2">
          <span className="w-14 font-mono text-xs text-subtle">{k}</span>
          <span className="min-w-0 flex-1 truncate text-sm text-ink">{v}</span>
          <Check className="size-4 shrink-0 text-leaf-fg" aria-hidden />
        </li>
      ))}
    </ul>
  );
}

function WalletMini() {
  const en = useLang() === "en";
  return (
    <div className="rounded-xl bg-surface-2 p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-banana-soft text-banana-fg">
          <Fingerprint className="size-5" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">{en ? "Signed with a passkey" : "Firmado con passkey"}</span>
          <span className="block truncate font-mono text-xs text-subtle">CBWM…EVJR · secp256r1</span>
        </span>
      </div>
      <p className="mt-3 text-xs text-muted">
        {en ? "No seed phrase. OpenZeppelin smart account on Soroban." : "Sin frase semilla. Smart account de OpenZeppelin en Soroban."}
      </p>
    </div>
  );
}

function PayoutMini() {
  const rows = [
    ["Ana", "1,200.00"],
    ["Luis", "850.00"],
    ["Marisol", "2,040.00"],
  ];
  return (
    <ul className="grid gap-1.5">
      {rows.map(([n, a]) => (
        <li key={n} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <span className="text-ink">{n}</span>
          <span className="tabular font-mono text-muted">${a} MXN</span>
        </li>
      ))}
    </ul>
  );
}

function WebhookMini() {
  const en = useLang() === "en";
  return (
    <div className="rounded-xl bg-code p-3.5 font-mono text-[12.5px] leading-relaxed text-[#e8e4d6]">
      <p>
        <span className="text-[#ffd23f]">POST</span> {en ? "/your-server/webhooks" : "/tu-servidor/webhooks"}
      </p>
      <p className="truncate text-[#8f8a78]">webhook-signature: v1,dOU9…S3A=</p>
      <p>
        {"{ "}
        <span className="text-[#7db6ff]">&quot;type&quot;</span>: &quot;ramp.order.completed&quot;{" }"}
      </p>
      <p className="mt-1 text-[#4cd08a]">{en ? "← 200 OK · 1 attempt · sample event" : "← 200 OK · 1 intento · evento de ejemplo"}</p>
    </div>
  );
}

const TEXTOS = {
  en: {
    eyebrow: "Products",
    title: "Five building blocks. One API.",
    lead: "Use them together or on their own. Each card says what works today.",
    rampa: {
      name: "MXN ↔ USDC ramps",
      line: "Built so pesos sent by SPEI come in as USDC or XLM and go back out to your CLABE. Today: real quotes and test deposits that settle on Stellar testnet; the SPEI and withdrawals are simulated.",
      more: "Every test deposit leaves a public hash on /evidencia. Connecting the Etherfuse sandbox is planned for the Instaward sprint; withdrawals stay simulated after that.",
      cta: "Try the ramp",
    },
    verif: { name: "Verification", line: "CLABE, RFC, CURP, email and Stellar addresses, validated against the official rules.", cta: "Try the API" },
    wallet: { name: "Passkey wallets", line: "They open with a fingerprint or Face ID. Already working on Stellar testnet, right from the browser.", cta: "Create a wallet" },
    pagos: {
      name: "Payments and payouts",
      line: "Real payments and claimable balances on Stellar testnet. Paying many people in a single call comes later.",
      more: "Use them with your sk_test and an Idempotency-Key.",
      cta: "Read the guide",
    },
    hooks: {
      name: "Webhooks and ledger",
      line: "Signed webhooks are already live, with sample events. The double-entry ledger only exists in the database schema for now.",
      more: "Signatures follow the Standard Webhooks spec.",
      cta: "Try webhooks",
    },
  },
  es: {
    eyebrow: "Productos",
    title: "Cinco bloques. Una sola API.",
    lead: "Se usan juntos o por separado. Cada tarjeta dice qué funciona hoy.",
    rampa: {
      name: "Rampas MXN ↔ USDC",
      line: "Diseñada para que los pesos por SPEI entren como USDC o XLM y regresen a tu CLABE. Hoy: cotización real y depósitos de prueba que se liquidan de verdad en la testnet de Stellar; el SPEI y el retiro son simulados.",
      more: "Cada depósito de prueba deja un hash público en /evidencia. Conectar el sandbox de Etherfuse está planeado para el sprint del Instaward; el retiro seguirá simulado después de eso.",
      cta: "Probar la rampa",
    },
    verif: { name: "Verificación", line: "CLABE, RFC, CURP, correo y direcciones de Stellar, validados con reglas oficiales.", cta: "Probar la API" },
    wallet: { name: "Wallets con passkey", line: "Se abren con huella o Face ID. Ya funcionan en la testnet de Stellar, desde el navegador.", cta: "Crear una wallet" },
    pagos: {
      name: "Pagos y dispersión",
      line: "Pagos y saldos reclamables reales en la testnet de Stellar. La dispersión a muchas personas en una llamada viene después.",
      more: "Se usan con tu sk_test y una Idempotency-Key.",
      cta: "Ver la guía",
    },
    hooks: {
      name: "Webhooks y ledger",
      line: "Webhooks firmados ya en vivo, con eventos de ejemplo. El ledger de doble partida hoy solo existe en el esquema de la base de datos.",
      more: "La firma sigue el estándar Standard Webhooks.",
      cta: "Probar webhooks",
    },
  },
} satisfies Record<Lang, unknown>;

export function Products() {
  const abierto = useAncho();
  const x = TEXTOS[useLang()];
  const r = useRuta();
  return (
    <Section id="productos">
      <SectionHead
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
      />
      <StaggerGroup className="grid gap-3 sm:gap-4 lg:grid-cols-3">
        <StaggerItem className="min-w-0 lg:col-span-2">
          <Card
            icon={IconBridge}
            name={x.rampa.name}
            line={x.rampa.line}
            more={x.rampa.more}
            endpoint="GET /api/v1/quote · POST /api/v1/ramp/orders"
            status="testnet"
            abierto={abierto}
            vivo={<QuoteCard />}
            cta={{ href: r("/rampas"), label: x.rampa.cta }}
          >
            <RampMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconPaw}
            name={x.verif.name}
            line={x.verif.line}
            endpoint="POST /api/v1/verify/*"
            status="vivo"
            abierto={abierto}
            cta={{ href: r("/desarrolladores#verificacion"), label: x.verif.cta }}
          >
            <VerifyMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconShield}
            name={x.wallet.name}
            line={x.wallet.line}
            endpoint="smart-account-kit · Soroban testnet"
            status="testnet"
            abierto={abierto}
            cta={{ href: r("/wallets"), label: x.wallet.cta }}
          >
            <WalletMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconBunch}
            name={x.pagos.name}
            line={x.pagos.line}
            more={x.pagos.more}
            endpoint="POST /api/v1/payments · /claims · testnet"
            status="testnet"
            abierto={abierto}
            cta={{ href: r("/desarrolladores#pagos-testnet-guia"), label: x.pagos.cta }}
          >
            <PayoutMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconVineHook}
            name={x.hooks.name}
            line={x.hooks.line}
            more={x.hooks.more}
            endpoint="POST /api/v1/webhooks/test · Standard Webhooks"
            status="prueba"
            abierto={abierto}
            cta={{ href: r("/consola"), label: x.hooks.cta }}
          >
            <WebhookMini />
          </Card>
        </StaggerItem>
      </StaggerGroup>
    </Section>
  );
}
