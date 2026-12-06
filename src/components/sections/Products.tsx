"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Check, Fingerprint } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { IconBridge, IconBunch, IconPaw, IconShield, IconVineHook } from "@/components/brand/icons";

/* Bento de 5 productos. Cada tarjeta muestra una mini-interfaz del producto en lugar de párrafos
   y dice con honestidad qué funciona hoy: En vivo, Testnet, Modo prueba, Simulado o En construcción. */

type Status = "vivo" | "testnet" | "prueba" | "simulado" | "pronto";

const STATUS: Record<Status, { tone: string; label: string }> = {
  vivo: { tone: "bg-leaf-soft text-leaf-fg", label: "En vivo" },
  testnet: { tone: "bg-banana-soft text-banana-fg", label: "Testnet" },
  prueba: { tone: "bg-banana-soft text-banana-fg", label: "Modo prueba" },
  simulado: { tone: "bg-surface-3 text-muted", label: "Simulado" },
  pronto: { tone: "bg-surface-3 text-subtle", label: "En construcción" },
};

function Card({
  icon: Icon,
  name,
  line,
  endpoint,
  status,
  cta,
  children,
  className = "",
}: {
  icon: (p: { className?: string }) => React.ReactNode;
  name: string;
  line: string;
  endpoint: string;
  status: Status;
  cta?: { href: string; label: string };
  children: React.ReactNode;
  className?: string;
}) {
  const { tone, label } = STATUS[status];
  return (
    <motion.article
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 300, damping: 24 }}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur-md transition-colors hover:border-line-strong ${className}`}
    >
      <div className="mb-5 flex items-center justify-between gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-banana-soft text-banana-fg">
          <Icon className="size-6" aria-hidden />
        </span>
        <span className={`rounded-full px-2.5 py-0.5 font-mono text-xs ${tone}`}>{label}</span>
      </div>
      <h3 className="text-h3 text-ink">{name}</h3>
      <p className="mt-1.5 max-w-md text-[15px] text-muted">{line}</p>
      <div className="mt-6 flex-1">{children}</div>
      <p className="mt-5 truncate font-mono text-xs text-subtle">{endpoint}</p>
      {cta && (
        <Link
          href={cta.href}
          className="group/cta mt-2 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-semibold text-banana-fg underline-offset-4 hover:underline"
        >
          {cta.label}
          <ArrowRight className="size-4 transition-transform group-hover/cta:translate-x-0.5" aria-hidden />
        </Link>
      )}
    </motion.article>
  );
}

const RAMP_STEPS = [
  { t: "Cotización", d: "500.00 MXN · válida 2 min", at: "0 s" },
  { t: "SPEI recibido", d: "ref. 7731 · conciliado", at: "~40 s" },
  { t: "Conversión", d: "MXN → USDC", at: "+3 s" },
  { t: "USDC en la wallet", d: "1 ledger de Stellar", at: "+5 s" },
];

function RampMini() {
  return (
    <ol className="relative grid gap-3 sm:grid-cols-4 sm:gap-2">
      <div aria-hidden className="absolute left-[11px] top-3 bottom-3 w-px bg-line sm:left-3 sm:right-3 sm:top-[11px] sm:bottom-auto sm:h-px sm:w-auto" />
      {RAMP_STEPS.map((s, i) => {
        const last = i === RAMP_STEPS.length - 1;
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

const CHECKS = [
  ["CLABE", "002 · Banamex · dígito ok"],
  ["RFC", "persona física · fecha ok"],
  ["CURP", "entidad y dígito ok"],
  ["Correo", "MX ok · no desechable"],
];

function VerifyMini() {
  return (
    <ul className="grid gap-2">
      {CHECKS.map(([k, v]) => (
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
  return (
    <div className="rounded-xl bg-surface-2 p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-banana-soft text-banana-fg">
          <Fingerprint className="size-5" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink">Firmado con passkey</span>
          <span className="block truncate font-mono text-xs text-subtle">CBWM…EVJR · secp256r1</span>
        </span>
      </div>
      <p className="mt-3 text-xs text-muted">Sin frase semilla. Smart account de OpenZeppelin en Soroban.</p>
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
  return (
    <div className="rounded-xl bg-code p-3.5 font-mono text-[12.5px] leading-relaxed text-[#e8e4d6]">
      <p>
        <span className="text-[#ffd23f]">POST</span> /tu-servidor/webhooks
      </p>
      <p className="truncate text-[#8f8a78]">webhook-signature: v1,dOU9…S3A=</p>
      <p>
        {"{ "}
        <span className="text-[#7db6ff]">&quot;type&quot;</span>: &quot;ramp.order.completed&quot;{" }"}
      </p>
      <p className="mt-1 text-[#4cd08a]">← 200 OK · 1 intento · evento de ejemplo</p>
    </div>
  );
}

export function Products() {
  return (
    <Section id="productos">
      <SectionHead
        eyebrow="Productos"
        title="Cinco bloques. Una sola API."
        lead="Se usan juntos o por separado. Cada tarjeta dice qué funciona hoy y qué sigue en construcción."
      />
      <StaggerGroup className="grid gap-4 lg:grid-cols-3">
        <StaggerItem className="min-w-0 lg:col-span-2">
          <Card
            icon={IconBridge}
            name="Rampas MXN ↔ USDC"
            line="Pesos por SPEI entran como USDC o XLM y salen de vuelta a tu CLABE. La cotización es real y el depósito se liquida de verdad en la testnet de Stellar, con hash público en /evidencia. El SPEI y el retiro siguen simulados mientras llega el sandbox del proveedor."
            endpoint="GET /api/v1/quote · POST /api/v1/ramp/orders"
            status="testnet"
            cta={{ href: "/rampas", label: "Probar la rampa" }}
          >
            <RampMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconPaw}
            name="Verificación"
            line="CLABE, RFC, CURP, correo y direcciones de Stellar, validados con reglas oficiales."
            endpoint="POST /api/v1/verify/*"
            status="vivo"
            cta={{ href: "/desarrolladores#verificacion", label: "Probar la API" }}
          >
            <VerifyMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconShield}
            name="Wallets con passkey"
            line="Cuentas que se abren con huella o Face ID. Ya funcionan en la testnet de Stellar, desde el navegador."
            endpoint="smart-account-kit · Soroban testnet"
            status="testnet"
            cta={{ href: "/wallets", label: "Crear una wallet" }}
          >
            <WalletMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconBunch}
            name="Pagos y dispersión"
            line="Pagos y saldos reclamables reales en la testnet de Stellar con tu sk_test e Idempotency-Key. La dispersión a muchas personas en una llamada viene después."
            endpoint="POST /api/v1/payments · /claims · testnet"
            status="testnet"
            cta={{ href: "/desarrolladores#pagos-testnet-guia", label: "Ver la guía" }}
          >
            <PayoutMini />
          </Card>
        </StaggerItem>
        <StaggerItem className="min-w-0">
          <Card
            icon={IconVineHook}
            name="Webhooks y ledger"
            line="Webhooks firmados con Standard Webhooks, ya en vivo con eventos de ejemplo. El ledger de doble partida hoy solo existe en el esquema de la base de datos."
            endpoint="POST /api/v1/webhooks/test · Standard Webhooks"
            status="prueba"
            cta={{ href: "/consola", label: "Mandar un webhook de prueba" }}
          >
            <WebhookMini />
          </Card>
        </StaggerItem>
      </StaggerGroup>
    </Section>
  );
}
