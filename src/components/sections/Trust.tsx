"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, KeyRound, Scale, RefreshCcw } from "lucide-react";
import { Section, SectionHead } from "./Section";
import { Reveal, StaggerGroup, StaggerItem } from "@/components/ui/Reveal";
import { HUESO, Revelar } from "@/components/micro/Revelar";
import { Detalle } from "@/components/compacto/Detalle";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

/* ─────────── El dinero siempre cuadra ─────────── */

/* d: lo que se lee de un vistazo (incluye siempre qué funciona hoy y qué está planeado). mas: la letra chica,
   plegada en «Cómo funciona». */
const GUARANTEES_EN = [
  {
    icon: KeyRound,
    t: "Mandatory idempotency",
    d: "If your server retries, the operation is processed only once. Already working in test payments on testnet.",
    mas: "Testnet payments and claimable balances (POST /payments and /claims) require an Idempotency-Key and work without a database: the key travels as a marker inside the transaction itself. The test ramp doesn't take one: a per-order marker account prevents paying twice. With real money, the database will store the response.",
    code: "Idempotency-Key: 6f1c…e9",
  },
  {
    icon: Scale,
    t: "Double-entry ledger",
    d: "In the schema (tested in CI, not deployed yet), a trigger rejects any entry that doesn't sum to zero. The API doesn't write to a ledger yet.",
    mas: "In the schema (not deployed yet), amounts will be stored as integers (cents and stroops). Today no amounts are stored in any database.",
    code: "CHECK (sum(debit) = sum(credit))",
  },
  {
    icon: RefreshCcw,
    t: "Daily reconciliation (planned)",
    d: "Bank ↔ ledger ↔ chain. It arrives with the real ramp; today there is no money to reconcile.",
    mas: "A one-cent difference will open an incident before settling.",
    code: "spei.ref = ledger.ref = tx.memo",
  },
];

const GUARANTEES_ES = [
  {
    icon: KeyRound,
    t: "Idempotencia obligatoria",
    d: "Si tu servidor reintenta, la operación se procesa una sola vez. Ya funciona en los pagos de prueba en testnet.",
    mas: "Los pagos y saldos reclamables de testnet (POST /payments y /claims) exigen Idempotency-Key y funcionan sin base de datos: la llave viaja como marca en la propia transacción. La rampa de prueba no la pide: evita pagar dos veces con una cuenta marcador por orden. Con dinero real, la base guardará la respuesta.",
    code: "Idempotency-Key: 6f1c…e9",
  },
  {
    icon: Scale,
    t: "Ledger de doble partida",
    d: "En el esquema (probado en CI, aún sin desplegar), un trigger rechaza cualquier asiento que no sume cero. Hoy la API no escribe en ningún ledger.",
    mas: "En el esquema (aún sin desplegar), los montos se guardarán en enteros (centavos y stroops). Hoy no guardamos montos en ninguna base de datos.",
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

const GUARANTEES: Record<Lang, typeof GUARANTEES_ES> = { en: GUARANTEES_EN, es: GUARANTEES_ES };

const G_TEXTOS = {
  en: {
    eyebrow: "Guarantees",
    title: "Designed so the money always adds up.",
    lead: "The rules will live in the database, not just in the code: the schema exists and is tested, but isn't deployed yet.",
    como: "How it works",
    seguridad: "How we look after the money and the data",
  },
  es: {
    eyebrow: "Garantías",
    title: "Diseñado para que el dinero siempre cuadre.",
    lead: "Las reglas vivirán en la base de datos, no solo en el código: el esquema ya existe y tiene pruebas, pero aún no está desplegado.",
    como: "Cómo funciona",
    seguridad: "Cómo cuidamos el dinero y los datos",
  },
} satisfies Record<Lang, unknown>;

/* enSeguridad: dentro de /seguridad el detalle va abierto y no se enlaza a la misma página. */
export function Guarantees({ enSeguridad = false }: { enSeguridad?: boolean }) {
  const lang = useLang();
  const x = G_TEXTOS[lang];
  const r = useRuta();
  return (
    <Section id="garantias">
      <SectionHead
        eyebrow={x.eyebrow}
        title={x.title}
        lead={x.lead}
      />
      <StaggerGroup className="grid gap-3 sm:gap-4 md:grid-cols-3">
        {GUARANTEES[lang].map((g) => {
          const Icon = g.icon;
          return (
            <StaggerItem key={g.t} className="flex flex-col rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur-md sm:p-6">
              <h3 className="text-h3 flex items-center gap-2.5 text-ink">
                <Icon className="size-5 shrink-0 text-banana-fg" aria-hidden />
                {g.t}
              </h3>
              <p className="mt-2 text-[15px] text-muted">{g.d}</p>
              <Detalle resumen={x.como} className="mt-2 flex-1" abierto={enSeguridad}>
                <p>{g.mas}</p>
                <p className="mt-3 truncate rounded-lg bg-code px-3 py-2 font-mono text-xs text-[#e8e4d6]">{g.code}</p>
              </Detalle>
            </StaggerItem>
          );
        })}
      </StaggerGroup>
      {!enSeguridad && (
      <Reveal className="mt-4">
        <Link href={r("/seguridad")} className="group inline-flex min-h-11 items-center gap-2 text-sm font-medium text-ink">
          {x.seguridad}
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

/** Datos de la red cada 15 s, pero solo mientras la sección `id` está en pantalla (o a 400 px) y la pestaña
    visible: la sección vive al final de la portada y antes se consultaba desde la primera carga aunque nadie
    bajara. Al volver a verla, si el dato tiene más de 15 s, se pide de inmediato. */
function useNetwork(id: string) {
  const [data, setData] = useState<NetResp | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let enVista = false;
    let ultimo = 0;
    const load = () => {
      ultimo = Date.now();
      return fetch("/api/v1/network")
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: NetResp) => alive && (setData(d), setFailed(false)))
        .catch(() => alive && setFailed(true));
    };
    const el = document.getElementById(id);
    const io = new IntersectionObserver(
      (es) => {
        enVista = es.some((e) => e.isIntersecting);
        if (enVista && Date.now() - ultimo >= 15000) void load();
      },
      { rootMargin: "400px 0px" },
    );
    if (el) io.observe(el);
    else {
      enVista = true;
      void load();
    }
    const iv = setInterval(() => enVista && document.visibilityState === "visible" && load(), 15000);
    return () => {
      alive = false;
      io.disconnect();
      clearInterval(iv);
    };
  }, [id]);
  return { data, failed };
}

function ago(iso: string | undefined, lang: Lang) {
  if (!iso) return "";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (lang === "en") return s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`;
  return s < 60 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
}

const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX" };

const FACTS_EN = [
  { v: "≈5 s", l: "per ledger", d: "A payment is final in a single ledger.", src: "https://developers.stellar.org/docs/learn/fundamentals/stellar-consensus-protocol" },
  { v: "0.00001", l: "XLM base fee", d: "100 stroops per operation; the network allows sponsoring it (planned for Mongli).", src: "https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering" },
  { v: "secp256r1", l: "native passkeys", d: "The phone's fingerprint signs directly since Protocol 21.", src: "https://developers.stellar.org/docs/build/apps/smart-wallets" },
];

const FACTS_ES = [
  { v: "≈5 s", l: "por ledger", d: "Un pago es final en un solo ledger.", src: "https://developers.stellar.org/docs/learn/fundamentals/stellar-consensus-protocol" },
  { v: "0.00001", l: "XLM de comisión base", d: "100 stroops por operación; la red permite patrocinarla (en Mongli está planeado).", src: "https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering" },
  { v: "secp256r1", l: "passkeys nativas", d: "La huella del teléfono firma directo desde el Protocolo 21.", src: "https://developers.stellar.org/docs/build/apps/smart-wallets" },
];

const FACTS: Record<Lang, typeof FACTS_ES> = { en: FACTS_EN, es: FACTS_ES };

const S_TEXTOS = {
  en: {
    eyebrow: "Why Stellar",
    title: "A network built for payments.",
    lead: "Fast, cheap and already with Mexican peso ramps. The figures come from its official documentation.",
    fuente: (l: string) => `Source: ${l} (Stellar documentation)`,
    fuenteCorta: "Source",
    ahora: "The network, right now",
    vivo: "live",
    protocolo: "Protocol",
    comision: "Fee",
    sinHorizon: "Horizon didn't respond. We retry every 15 s.",
    datos: "Horizon data via",
    cache: ", cached for 10 s.",
    estado: "See full status",
  },
  es: {
    eyebrow: "Por qué Stellar",
    title: "Una red hecha para pagos.",
    lead: "Rápida, barata y ya con rampas de pesos mexicanos. Las cifras salen de su documentación oficial.",
    fuente: (l: string) => `Fuente: ${l} (documentación de Stellar)`,
    fuenteCorta: "Fuente",
    ahora: "La red, ahora mismo",
    vivo: "en vivo",
    protocolo: "Protocolo",
    comision: "Comisión",
    sinHorizon: "No respondió Horizon. Reintentamos cada 15 s.",
    datos: "Datos de Horizon vía",
    cache: ", con caché de 10 s.",
    estado: "Ver estado completo",
  },
} satisfies Record<Lang, unknown>;

/* La misma tarjeta sirve de esqueleto (`hueso`): textos de relleno tapados, con las medidas del dato real. */
function RedTarjeta({
  nombre,
  edad,
  datos,
  x,
  hueso = false,
}: {
  nombre: string;
  edad: string;
  datos: [string, string, string];
  x: { protocolo: string; comision: string };
  hueso?: boolean;
}) {
  const h = hueso ? HUESO : "";
  return (
    <div className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium text-ink">{nombre}</p>
        <p className="text-xs text-subtle">
          <span className={h}>{edad}</span>
        </p>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
        {["Ledger", x.protocolo, x.comision].map((t, i) => (
          <div key={t}>
            <dt className="text-xs text-subtle">{t}</dt>
            <dd className="tabular font-mono text-ink">
              <span className={h}>{datos[i]}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function WhyStellar() {
  const { data, failed } = useNetwork("stellar");
  const lang = useLang();
  const x = S_TEXTOS[lang];
  const r = useRuta();
  const rows: [string, Net | undefined][] = [
    ["Mainnet", data?.mainnet],
    ["Testnet", data?.testnet],
  ];
  return (
    <Section id="stellar">
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-16">
        <div>
          <SectionHead
            eyebrow={x.eyebrow}
            title={x.title}
            lead={x.lead}
          />
          <StaggerGroup className="-mt-2 grid divide-y divide-line">
            {FACTS[lang].map((f) => (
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
                  aria-label={x.fuente(f.l)}
                  title={x.fuenteCorta}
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
              <p className="text-eyebrow text-subtle">{x.ahora}</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-2.5 py-0.5 font-mono text-xs text-leaf-fg">
                <span className="size-1.5 animate-pulse rounded-full bg-leaf" aria-hidden /> {x.vivo}
              </span>
            </div>
            <div className="mt-4 grid gap-2.5" aria-live="polite">
              {rows.map(([name, n], i) => (
                <Revelar
                  key={name}
                  cargando={!data && !failed}
                  directo={!n?.ok}
                  retraso={i * 0.08}
                  fondo="bg-surface-2"
                  className="rounded-xl bg-surface-2"
                  esqueleto={<RedTarjeta nombre={name} edad="00 s" datos={["#00,000,000", "v00", "000 st"]} x={x} hueso />}
                >
                  {n?.ok ? (
                    <RedTarjeta
                      nombre={name}
                      edad={ago(n.closedAt, lang)}
                      datos={[`#${n.ledger?.toLocaleString(LOCALE[lang])}`, `v${n.protocol}`, `${n.baseFeeStroops} st`]}
                      x={x}
                    />
                  ) : (
                    <div className="px-4 py-3">
                      <p className="font-medium text-ink">{name}</p>
                      <p className="mt-2 text-sm text-muted">{x.sinHorizon}</p>
                    </div>
                  )}
                </Revelar>
              ))}
            </div>
            <p className="mt-4 text-xs text-subtle">
              {x.datos} <span className="font-mono">GET /api/v1/network</span>
              {x.cache}{" "}
              <Link href={r("/estado")} className="underline decoration-line-strong underline-offset-4 hover:text-ink">
                {x.estado}
              </Link>
            </p>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
