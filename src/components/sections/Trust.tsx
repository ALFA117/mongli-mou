"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, KeyRound, Scale, RefreshCcw } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Skeleton } from "@/components/ui/primitives";

/* ─────────── El dinero siempre cuadra ─────────── */

const GUARANTEES = [
  {
    icon: KeyRound,
    t: "Idempotencia obligatoria",
    d: "Cada operación que mueve dinero exige Idempotency-Key: si tu servidor reintenta, se procesa una sola vez. Ya funciona en los pagos de prueba en testnet (POST /payments y /claims), sin base de datos: la llave viaja como marca en la propia transacción. Con dinero real, la base guardará la respuesta.",
    code: "Idempotency-Key: 6f1c…e9",
  },
  {
    icon: Scale,
    t: "Ledger de doble partida",
    d: "Montos en enteros (centavos y stroops) y un trigger que rechaza cualquier asiento que no sume cero. Ya está en el esquema y tiene pruebas.",
    code: "CHECK (sum(debit) = sum(credit))",
  },
  {
    icon: RefreshCcw,
    t: "Conciliación diaria (planeada)",
    d: "Banco ↔ ledger ↔ cadena: una diferencia de un centavo abrirá un incidente antes de liquidar. Llega con la rampa real; hoy no hay dinero que conciliar.",
    code: "spei.ref = ledger.ref = tx.memo",
  },
];

export function Guarantees() {
  return (
    <Section id="garantias">
      <SectionHead
        eyebrow="Garantías"
        title="El dinero siempre cuadra."
        lead="Las reglas viven en la base de datos, no solo en el código: si algo no cuadra, ni siquiera se puede escribir."
      />
      <StaggerGroup className="grid gap-4 md:grid-cols-3">
        {GUARANTEES.map((g) => {
          const Icon = g.icon;
          return (
            <StaggerItem key={g.t} className="flex flex-col rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur-md">
              <Icon className="size-5 text-banana-fg" aria-hidden />
              <h3 className="text-h3 mt-5 text-ink">{g.t}</h3>
              <p className="mt-2 flex-1 text-[15px] text-muted">{g.d}</p>
              <p className="mt-5 truncate rounded-lg bg-code px-3 py-2 font-mono text-xs text-[#e8e4d6]">{g.code}</p>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
      <Reveal className="mt-8">
        <Link href="/seguridad" className="group inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
          Cómo cuidamos el dinero y los datos
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </Reveal>
    </Section>
  );
}

/* ─────────── Por qué Stellar (con datos en vivo) ─────────── */

type Net = { ok: boolean; ledger?: number; closedAt?: string; protocol?: number; baseFeeStroops?: number; baseReserveXlm?: number };
type NetResp = { mainnet?: Net; testnet?: Net; fetchedAt?: string };

function useNetwork() {
  const [data, setData] = useState<NetResp | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/v1/network")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: NetResp) => alive && (setData(d), setFailed(false)))
        .catch(() => alive && setFailed(true));
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return { data, failed };
}

function ago(iso?: string) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
}

const FACTS = [
  { v: "≈5 s", l: "por ledger", d: "Un pago es final en un solo ledger.", src: "https://developers.stellar.org/docs/learn/fundamentals/stellar-consensus-protocol" },
  { v: "0.00001", l: "XLM de comisión base", d: "100 stroops por operación; con gas patrocinado tu usuario paga cero.", src: "https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering" },
  { v: "secp256r1", l: "passkeys nativas", d: "La huella del teléfono firma directo desde el Protocolo 21.", src: "https://developers.stellar.org/docs/build/apps/smart-wallets" },
];

export function WhyStellar() {
  const { data, failed } = useNetwork();
  const rows: [string, Net | undefined][] = [
    ["Mainnet", data?.mainnet],
    ["Testnet", data?.testnet],
  ];
  return (
    <Section id="stellar">
      <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-16">
        <div>
          <SectionHead
            eyebrow="Por qué Stellar"
            title="Una red hecha para pagos."
            lead="Elegimos Stellar porque es rápida, barata y ya tiene rampas de pesos mexicanos. Estas cifras salen de su documentación oficial."
          />
          <StaggerGroup className="grid gap-6 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {FACTS.map((f) => (
              <StaggerItem key={f.l}>
                <p className="tabular font-mono text-2xl font-medium text-ink">{f.v}</p>
                <p className="text-sm text-banana-fg">{f.l}</p>
                <p className="mt-1.5 text-sm text-muted">{f.d}</p>
                <a href={f.src} target="_blank" rel="noreferrer" className="-ml-1 inline-flex min-h-11 min-w-11 items-center gap-1 px-1 text-xs text-subtle hover:text-ink">
                  Fuente <ExternalLink className="size-3" aria-hidden />
                </a>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>

        <Reveal>
          <div className="rounded-2xl border border-line-strong bg-surface/90 p-6 shadow-2 backdrop-blur-xl">
            <div className="flex items-center justify-between gap-3">
              <p className="text-eyebrow text-subtle">La red, ahora mismo</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-2.5 py-0.5 font-mono text-xs text-leaf-fg">
                <span className="size-1.5 animate-pulse rounded-full bg-leaf" aria-hidden /> en vivo
              </span>
            </div>
            <div className="mt-5 grid gap-3" aria-live="polite">
              {rows.map(([name, n]) => (
                <div key={name} className="rounded-xl bg-surface-2 p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-medium text-ink">{name}</p>
                    {n?.ok ? <p className="text-xs text-subtle">{ago(n.closedAt)}</p> : null}
                  </div>
                  {!data && !failed ? (
                    <Skeleton className="mt-3 h-6 w-2/3" />
                  ) : n?.ok ? (
                    <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                      <div>
                        <dt className="text-xs text-subtle">Ledger</dt>
                        <dd className="tabular font-mono text-ink">#{n.ledger?.toLocaleString("es-MX")}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-subtle">Protocolo</dt>
                        <dd className="tabular font-mono text-ink">v{n.protocol}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-subtle">Comisión</dt>
                        <dd className="tabular font-mono text-ink">{n.baseFeeStroops} st</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="mt-2 text-sm text-muted">No respondió Horizon. Reintentamos cada 15 s.</p>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-subtle">
              Datos de Horizon vía <span className="font-mono">GET /api/v1/network</span>, con caché de 10 s.{" "}
              <Link href="/estado" className="underline decoration-line-strong underline-offset-4 hover:text-ink">
                Ver estado completo
              </Link>
            </p>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
