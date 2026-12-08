"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, KeyRound, Scale, RefreshCcw } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { Skeleton } from "@/components/ui/primitives";
import { Detalle } from "@/components/compacto/Detalle";

/* ─────────── El dinero siempre cuadra ─────────── */

/* d: lo que se lee de un vistazo (incluye siempre qué funciona hoy y qué está planeado). mas: la letra chica,
   plegada en «Cómo funciona». */
const GUARANTEES = [
  {
    icon: KeyRound,
    t: "Idempotencia obligatoria",
    d: "Si tu servidor reintenta, la operación se procesa una sola vez. Ya funciona en los pagos de prueba en testnet.",
    mas: "Cada operación que mueve dinero exige Idempotency-Key. En testnet (POST /payments y /claims) funciona sin base de datos: la llave viaja como marca en la propia transacción. Con dinero real, la base guardará la respuesta.",
    code: "Idempotency-Key: 6f1c…e9",
  },
  {
    icon: Scale,
    t: "Ledger de doble partida",
    d: "Un trigger rechaza cualquier asiento que no sume cero. Ya está en el esquema y tiene pruebas.",
    mas: "Los montos se guardan en enteros (centavos y stroops).",
    code: "CHECK (sum(debit) = sum(credit))",
  },
  {
    icon: RefreshCcw,
    t: "Conciliación diaria (planeada)",
    d: "Banco ↔ ledger ↔ cadena. Llega con la rampa real; hoy no hay dinero que conciliar.",
    mas: "Una diferencia de un centavo abrirá un incidente antes de liquidar.",
    code: "spei.ref = ledger.ref = tx.memo",
  },
];

/* enSeguridad: dentro de /seguridad el detalle va abierto y no se enlaza a la misma página. */
export function Guarantees({ enSeguridad = false }: { enSeguridad?: boolean }) {
  return (
    <Section id="garantias">
      <SectionHead
        eyebrow="Garantías"
        title="El dinero siempre cuadra."
        lead="Las reglas viven en la base de datos, no solo en el código: si algo no cuadra, ni siquiera se puede escribir."
      />
      <StaggerGroup className="grid gap-3 sm:gap-4 md:grid-cols-3">
        {GUARANTEES.map((g) => {
          const Icon = g.icon;
          return (
            <StaggerItem key={g.t} className="flex flex-col rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur-md sm:p-6">
              <h3 className="text-h3 flex items-center gap-2.5 text-ink">
                <Icon className="size-5 shrink-0 text-banana-fg" aria-hidden />
                {g.t}
              </h3>
              <p className="mt-2 text-[15px] text-muted">{g.d}</p>
              <Detalle resumen="Cómo funciona" className="mt-2 flex-1" abierto={enSeguridad}>
                <p>{g.mas}</p>
                <p className="mt-3 truncate rounded-lg bg-code px-3 py-2 font-mono text-xs text-[#e8e4d6]">{g.code}</p>
              </Detalle>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
      {!enSeguridad && (
      <Reveal className="mt-4">
        <Link href="/seguridad" className="group inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
          Cómo cuidamos el dinero y los datos
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </Reveal>
      )}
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
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-16">
        <div>
          <SectionHead
            eyebrow="Por qué Stellar"
            title="Una red hecha para pagos."
            lead="Rápida, barata y ya con rampas de pesos mexicanos. Las cifras salen de su documentación oficial."
          />
          <StaggerGroup className="-mt-2 grid divide-y divide-line">
            {FACTS.map((f) => (
              <StaggerItem key={f.l} className="grid grid-cols-[6.5rem_1fr_auto] items-start gap-x-3 py-3 sm:grid-cols-[8rem_1fr_auto]">
                <p className="tabular pt-0.5 font-mono text-lg font-medium text-ink sm:text-xl">{f.v}</p>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-banana-fg">{f.l}</p>
                  <p className="text-sm text-muted">{f.d}</p>
                </div>
                <a
                  href={f.src}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Fuente: ${f.l} (documentación de Stellar)`}
                  title="Fuente"
                  className="-mr-2 grid size-10 place-items-center rounded-lg text-subtle transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <ExternalLink className="size-4" aria-hidden />
                </a>
              </StaggerItem>
            ))}
          </StaggerGroup>
        </div>

        <Reveal>
          <div className="rounded-2xl border border-line-strong bg-surface/90 p-5 shadow-2 backdrop-blur-xl sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-eyebrow text-subtle">La red, ahora mismo</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-2.5 py-0.5 font-mono text-xs text-leaf-fg">
                <span className="size-1.5 animate-pulse rounded-full bg-leaf" aria-hidden /> en vivo
              </span>
            </div>
            <div className="mt-4 grid gap-2.5" aria-live="polite">
              {rows.map(([name, n]) => (
                <div key={name} className="rounded-xl bg-surface-2 px-4 py-3">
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
