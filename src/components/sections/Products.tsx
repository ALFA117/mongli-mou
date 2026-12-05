"use client";

import { motion } from "motion/react";
import { Check, Fingerprint } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { IconBridge, IconBunch, IconPaw, IconShield, IconVineHook } from "@/components/brand/icons";

/* Bento de 5 productos. Cada tarjeta muestra una mini-interfaz del producto en lugar de párrafos. */

function Card({
  icon: Icon,
  name,
  line,
  endpoint,
  status,
  children,
  className = "",
}: {
  icon: (p: { className?: string }) => React.ReactNode;
  name: string;
  line: string;
  endpoint: string;
  status: "vivo" | "testnet" | "pronto";
  children: React.ReactNode;
  className?: string;
}) {
  const tone =
    status === "vivo" ? "bg-leaf-soft text-leaf-fg" : status === "testnet" ? "bg-banana-soft text-banana-fg" : "bg-surface-3 text-subtle";
  const label = status === "vivo" ? "En vivo" : status === "testnet" ? "Testnet" : "En construcción";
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
          <span className="block truncate font-mono text-xs text-subtle">CDLZ…QX4F · secp256r1</span>
        </span>
      </div>
      <p className="mt-3 text-xs text-muted">Sin frase semilla. Comisiones patrocinadas.</p>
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
      <p className="text-[#8f8a78]">mongli-signature: t=…,v1=9f2c…</p>
      <p>
        {"{ "}
        <span className="text-[#7db6ff]">&quot;type&quot;</span>: &quot;ramp.settled&quot;{" }"}
      </p>
      <p className="mt-1 text-[#4cd08a]">← 200 OK · 1 intento</p>
    </div>
  );
}

export function Products() {
  return (
    <Section id="productos">
      <SectionHead
        eyebrow="Productos"
        title="Cinco bloques. Una sola API."
        lead="Se usan juntos o por separado. Cada uno con sus eventos, sus límites y sus validaciones en la base de datos."
      />
      <StaggerGroup className="grid gap-4 lg:grid-cols-3">
        <StaggerItem className="lg:col-span-2">
          <Card
            icon={IconBridge}
            name="Rampas MXN ↔ USDC"
            line="Pesos por SPEI o CoDi entran y salen como USDC en Stellar, con cotización con tiempo límite y conciliación automática."
            endpoint="POST /v1/ramps/quotes · SEP-24 · SEP-38"
            status="testnet"
          >
            <RampMini />
          </Card>
        </StaggerItem>
        <StaggerItem>
          <Card
            icon={IconPaw}
            name="Verificación"
            line="CLABE, RFC, CURP, correo y direcciones de Stellar, validados con reglas oficiales."
            endpoint="POST /api/v1/verify/*"
            status="vivo"
          >
            <VerifyMini />
          </Card>
        </StaggerItem>
        <StaggerItem>
          <Card icon={IconShield} name="Wallets con passkey" line="Cuentas que se abren con huella o Face ID." endpoint="POST /v1/wallets · Soroban" status="testnet">
            <WalletMini />
          </Card>
        </StaggerItem>
        <StaggerItem>
          <Card icon={IconBunch} name="Pagos y dispersión" line="Paga a muchas personas en una llamada." endpoint="POST /v1/payouts/batch" status="pronto">
            <PayoutMini />
          </Card>
        </StaggerItem>
        <StaggerItem>
          <Card icon={IconVineHook} name="Webhooks y ledger" line="Eventos firmados y un libro que siempre cuadra." endpoint="POST /v1/webhooks · HMAC" status="pronto">
            <WebhookMini />
          </Card>
        </StaggerItem>
      </StaggerGroup>
    </Section>
  );
}
