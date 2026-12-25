"use client";

/* Tablero de estado en vivo: consume /api/v1/status y /api/v1/network,
   se refresca cada 20 s (pausa si la pestaña está oculta) y muestra skeletons,
   error con Reintentar y fallos parciales por componente. */

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, CircleAlert, Droplets, HandCoins, RefreshCw, TriangleAlert, Wallet } from "lucide-react";
import { Button, Card, ErrorState, Skeleton } from "@/components/ui/primitives";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { IconBanana, IconCode, IconLedger, IconNetwork } from "@/components/brand/icons";
import { Detalle } from "@/components/compacto/Detalle";
import { Pestanas } from "@/components/compacto/Pestanas";
import { useLang } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";

const REFRESH_MS = 20_000;

/* Textos del tablero. El español es el original; el inglés dice lo mismo. */
const TX = {
  es: {
    e404: (url: string) => `${url} todavía no está disponible (404).`,
    e429: "Demasiadas consultas seguidas (429). Espera un minuto.",
    eStatus: (url: string, n: number) => `${url} respondió ${n}.`,
    eNoJson: (url: string) => `${url} no respondió JSON.`,
    eTimeout: "La consulta tardó más de 15 s.",
    eNet: "No hay conexión con el servidor.",
    eUnknown: "Error desconocido.",
    hace: (n: number, u: string) => `hace ${n} ${u}`,
    caido: "Caído",
    sinMedir: "Sin medir",
    rapido: "Rápido",
    lento: "Lento",
    muyLento: "Muy lento",
    noEstado: "No pudimos leer el estado de la infraestructura.",
    todosOk: "Todos los componentes responden.",
    conProblemas: (n: number, total: number, nombres: string) => `${n} de ${total} componentes con problemas: ${nombres}.`,
    conAvisos: (n: number, nombres: string) => `Los servicios funcionan, con ${n} aviso${n === 1 ? "" : "s"}: ${nombres}.`,
    noComponentes: "No pudimos leer los componentes.",
    noRedes: "No pudimos leer las redes de Stellar.",
    componentes: "Componentes",
    sinComponentes: "El servidor no reportó componentes en esta revisión.",
    redes: "Redes de Stellar",
    publica: "Pública",
    pruebas: "Pruebas",
    noRedesT: "No pudimos leer las redes de Stellar",
    tablero: "Tablero de estado",
    consultando: "Consultando la red…",
    actualizado: "Actualizado",
    siguiente: (n: number) => ` · siguiente en ${n} s`,
    preparando: "Preparando…",
    actualizar: "Actualizar ahora",
    todosOkT: "Todos los componentes responden",
    conProblemasT: (n: number, total: number) => `${n} de ${total} componente${total === 1 ? "" : "s"} con problemas`,
    conAvisosT: (n: number) => `Los servicios funcionan, con ${n} aviso${n === 1 ? "" : "s"}`,
    revision: (hace: string) => `Revisión real hecha por nuestro servidor ${hace}.`,
    noComponentesT: "No pudimos leer el estado de los componentes",
    detalle: "Detalle del estado",
    conFallas: "(con fallas)",
    conFondos: "Con fondos",
    saldoBajo: "Saldo bajo",
    noDisponible: "No disponible",
    saldoPrueba: "Saldo de prueba",
    piso: ["XLM de prueba, sin valor. Piso: 300 XLM; debajo no envía nada (", ")."],
    queEs: "Qué es esta cuenta",
    queEsTexto:
      "Cuenta de testnet que paga la rampa de prueba, los pagos y los saldos reclamables. Si un envío la dejaría debajo de su piso y Friendbot no la recarga, responde 503 treasury_low sin enviar nada.",
    minimo: ["XLM de prueba, sin valor. Saldo sano: 1,000 XLM o más; con menos de 21 XLM ya no patrocina (", ")."],
    queEsPatrocinador:
      "Cuenta de testnet que paga las comisiones de las wallets con passkey: quien prueba una wallet no necesita XLM. Si baja de 1,000 XLM, intenta recargarse con Friendbot en el siguiente envío patrocinado.",
    operando: "Operando",
    conFallasT: "Con fallas",
    avisoT: "Con aviso",
    latencia: "Latencia: ",
    enVivo: "En vivo",
    sinRespuesta: "Sin respuesta",
    ultimoLedger: "Último ledger",
    cerro: "Cerró",
    protocolo: "Protocolo",
    comision: "Comisión base",
    reserva: "Reserva base",
    reintentar: "Reintentar",
    cargando: "Cargando estado",
  },
  en: {
    e404: (url: string) => `${url} isn't available yet (404).`,
    e429: "Too many requests in a row (429). Wait a minute.",
    eStatus: (url: string, n: number) => `${url} responded ${n}.`,
    eNoJson: (url: string) => `${url} didn't respond with JSON.`,
    eTimeout: "The request took longer than 15 s.",
    eNet: "No connection to the server.",
    eUnknown: "Unknown error.",
    hace: (n: number, u: string) => `${n} ${u} ago`,
    caido: "Down",
    sinMedir: "Not measured",
    rapido: "Fast",
    lento: "Slow",
    muyLento: "Very slow",
    noEstado: "We couldn't read the infrastructure status.",
    todosOk: "All components are responding.",
    conProblemas: (n: number, total: number, nombres: string) => `${n} of ${total} components with issues: ${nombres}.`,
    conAvisos: (n: number, nombres: string) => `Services are working, with ${n} warning${n === 1 ? "" : "s"}: ${nombres}.`,
    noComponentes: "We couldn't read the components.",
    noRedes: "We couldn't read the Stellar networks.",
    componentes: "Components",
    sinComponentes: "The server reported no components in this check.",
    redes: "Stellar networks",
    publica: "Public",
    pruebas: "Testing",
    noRedesT: "We couldn't read the Stellar networks",
    tablero: "Status board",
    consultando: "Querying the network…",
    actualizado: "Updated",
    siguiente: (n: number) => ` · next in ${n} s`,
    preparando: "Getting ready…",
    actualizar: "Refresh now",
    todosOkT: "All components are responding",
    conProblemasT: (n: number, total: number) => `${n} of ${total} component${total === 1 ? "" : "s"} with issues`,
    conAvisosT: (n: number) => `Services are working, with ${n} warning${n === 1 ? "" : "s"}`,
    revision: (hace: string) => `Real check run by our server ${hace}.`,
    noComponentesT: "We couldn't read the component status",
    detalle: "Status details",
    conFallas: "(with failures)",
    conFondos: "Funded",
    saldoBajo: "Low balance",
    noDisponible: "Unavailable",
    saldoPrueba: "Test balance",
    piso: ["Test XLM, no real value. Floor: 300 XLM; below it nothing is sent (", ")."],
    queEs: "What this account is",
    queEsTexto:
      "Testnet account that pays for the test ramp, payments and claimable balances. If a transfer would leave it below its floor and Friendbot doesn't top it up, it responds 503 treasury_low without sending anything.",
    minimo: ["Test XLM, no real value. Healthy balance: 1,000 XLM or more; below 21 XLM it no longer sponsors (", ")."],
    queEsPatrocinador:
      "Testnet account that pays the fees of passkey wallets, so whoever tries a wallet needs no XLM. If it drops below 1,000 XLM, it tries to top itself up with Friendbot on the next sponsored transaction.",
    operando: "Operational",
    conFallasT: "Failing",
    avisoT: "Warning",
    latencia: "Latency: ",
    enVivo: "Live",
    sinRespuesta: "No response",
    ultimoLedger: "Latest ledger",
    cerro: "Closed",
    protocolo: "Protocol",
    comision: "Base fee",
    reserva: "Base reserve",
    reintentar: "Retry",
    cargando: "Loading status",
  },
} satisfies Record<Lang, unknown>;

type Tx = (typeof TX)[Lang];

/* Nombres de los componentes por idioma. En español se usa el nombre que manda el servidor (salvo la tesorería). */
const NOMBRES: Record<Lang, Record<string, string>> = {
  es: { treasury: "Tesorería de testnet (cuenta caliente)" },
  en: {
    horizon_mainnet: "Horizon mainnet",
    horizon_testnet: "Horizon testnet",
    rpc_testnet: "Stellar RPC testnet",
    friendbot: "Friendbot (testnet)",
    fx_primary: "Exchange rate (open.er-api.com)",
    fx_fallback: "Backup exchange rate (Frankfurter)",
    treasury: "Testnet treasury (hot account)",
    sponsor: "Fee sponsor (testnet)",
  },
};

/* El detalle llega del servidor en español (la API no se traduce). En inglés se muestra traducido solo para
   la pantalla; lo que no reconocemos se deja igual. */
const DETALLE_EN: [RegExp, (...m: string[]) => string][] = [
  [/^Ledger ([\d,.]+) · protocolo (\d+) · cerró hace (\d+) s$/, (_, l, p, s) => `Ledger ${l} · protocol ${p} · closed ${s} s ago`],
  [/^Último ledger (\d+) cerró hace (\d+) s \(atrasado\)$/, (_, l, s) => `Latest ledger ${l} closed ${s} s ago (behind)`],
  [/^Saludable · ledger (.+)$/, (_, l) => `Healthy · ledger ${l}`],
  [/^Estado «(.+)»$/, (_, e) => `Status "${e}"`],
  [/^Responde \(HTTP (\d+), sin fondear\)$/, (_, n) => `Responding (HTTP ${n}, nothing funded)`],
  [/^Respondió HTTP (\d+)$/, (_, n) => `Responded HTTP ${n}`],
  [/^Sin respuesta en (\d+) s$/, (_, n) => `No response in ${n} s`],
  [/^No se pudo conectar$/, () => "Couldn't connect"],
  [/^Respuesta no es JSON$/, () => "Response is not JSON"],
  [/^Respuesta RPC sin resultado$/, () => "RPC response without a result"],
  [/^Respuesta sin MXN$/, () => "Response without MXN"],
  [/^Horizon no devolvió ledgers$/, () => "Horizon returned no ledgers"],
  [/^Error desconocido$/, () => "Unknown error"],
  [/^Cuenta de testnet no configurada en este servidor$/, () => "Testnet account not configured on this server"],
  [
    /^La cuenta no existe en testnet \(se recrea con Friendbot en el siguiente envío\)$/,
    () => "The account doesn't exist on testnet (it's recreated with Friendbot on the next transfer)",
  ],
  [
    /^\(?debajo del piso de (\d+) XLM: los envíos responden treasury_low\)?$/,
    (_, n) => `below the ${n} XLM floor: transfers respond treasury_low`,
  ],
  [/^Patrocinador no configurado en este servidor$/, () => "Sponsor not configured on this server"],
  [
    /^La cuenta no existe en testnet \(se crea con Friendbot en el siguiente envío\)$/,
    () => "The account doesn't exist on testnet (it's created with Friendbot on the next transaction)",
  ],
  [/^Horizon no devolvió un saldo válido$/, () => "Horizon didn't return a valid balance"],
  [
    /^menos de ([\d,]+) XLM: sigue pagando e intenta recargarse en el siguiente envío$/,
    (_, n) => `below ${n} XLM: still paying; it tries to top up on the next transaction`,
  ],
  [/^menos de (\d+) XLM: los envíos responden sponsor_low$/, (_, n) => `below ${n} XLM: transactions respond sponsor_low`],
  [/^Horizon de testnet no respondió\. Intenta de nuevo en unos segundos\.$/, () => "Testnet Horizon didn't respond. Try again in a few seconds."],
  [
    /^Horizon de testnet respondió HTTP (\d+)\. Intenta de nuevo en unos segundos\.$/,
    (_, n) => `Testnet Horizon responded HTTP ${n}. Try again in a few seconds.`,
  ],
  [/^Horizon de testnet devolvió una respuesta que no es JSON\.$/, () => "Testnet Horizon returned a response that isn't JSON."],
  [/^Horizon (mainnet|testnet): (.+)$/, (_, net, rest) => `Horizon ${net}: ${detalle("en", rest)}`],
];

export function detalle(lang: Lang, d: string): string {
  if (lang === "es") return d;
  for (const [re, f] of DETALLE_EN) {
    const m = re.exec(d);
    if (m) return f(...m);
  }
  return d;
}

/* latencyMs puede faltar: los componentes de saldo («treasury» y «sponsor») no la muestran. */
type Component = { id: string; name: string; ok: boolean; latencyMs?: number | null; detail: string };
type StatusRes = { ok: boolean; checkedAt: string; components: Component[] };
type NetOk = {
  ok: true;
  ledger: number;
  closedAt: string;
  protocol: number;
  baseFeeStroops: number;
  baseReserveXlm: number;
};
type NetInfo = NetOk | { ok: false; error: string };
type NetworkRes = { mainnet: NetInfo; testnet: NetInfo; fetchedAt: string };

type Result<T> = { data: T; error: null } | { data: null; error: string };

async function getJson<T>(url: string, tx: Tx): Promise<T> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* respuesta no JSON (p. ej. 404 en HTML) */
  }
  if (!res.ok) {
    // El mensaje de la API viene en español (la API no se traduce): en inglés usamos el nuestro.
    const msg = tx === TX.es ? (body as { error?: { message?: string } } | null)?.error?.message : undefined;
    if (res.status === 404) throw new Error(tx.e404(url));
    if (res.status === 429) throw new Error(msg ?? tx.e429);
    throw new Error(msg ?? tx.eStatus(url, res.status));
  }
  if (body === null) throw new Error(tx.eNoJson(url));
  return body as T;
}

async function settle<T>(p: Promise<T>, tx: Tx): Promise<Result<T>> {
  try {
    return { data: await p, error: null };
  } catch (e) {
    const err = e as Error;
    const msg =
      err?.name === "TimeoutError" ? tx.eTimeout : err instanceof TypeError ? tx.eNet : err?.message;
    return { data: null, error: msg || tx.eUnknown };
  }
}

const NF: Record<Lang, Intl.NumberFormat> = { es: new Intl.NumberFormat("es-MX"), en: new Intl.NumberFormat("en-US") };

function ago(iso: string | number | undefined, now: number, tx: Tx) {
  if (!iso || !now) return "—";
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return tx.hace(s, "s");
  const m = Math.round(s / 60);
  if (m < 60) return tx.hace(m, "min");
  return tx.hace(Math.round(m / 60), "h");
}

function ComponentIcon({ id, className }: { id: string; className?: string }) {
  const k = id.toLowerCase();
  // Sin mascota junto a saldos: la tesorería lleva un ícono neutro.
  if (k === "treasury") return <Wallet className={className} aria-hidden />;
  if (k === "sponsor") return <HandCoins className={className} aria-hidden />;
  // Friendbot reparte XLM de prueba: ícono neutro, sin mascota (queda junto a la tarjeta de saldo).
  if (k.includes("friendbot")) return <Droplets className={className} aria-hidden />;
  if (k.includes("rpc") || k.includes("soroban")) return <IconCode className={className} />;
  if (k.includes("horizon")) return <IconLedger className={className} />;
  if (k.includes("fx") || k.includes("cambio") || k.includes("rate") || k.includes("usd")) return <IconBanana className={className} />;
  return <IconNetwork className={className} />;
}

function latencyTone(ms: number | null, ok: boolean, tx: Tx, aviso: boolean) {
  if (!ok) return aviso ? { text: "text-banana-fg", bar: "bg-banana", label: tx.caido } : { text: "text-danger", bar: "bg-danger", label: tx.caido };
  if (ms === null) return { text: "text-muted", bar: "bg-line-strong", label: tx.sinMedir };
  if (ms < 500) return { text: "text-leaf-fg", bar: "bg-leaf", label: tx.rapido };
  if (ms < 1500) return { text: "text-banana-fg", bar: "bg-banana", label: tx.lento };
  return { text: "text-danger", bar: "bg-danger", label: tx.muyLento };
}

export function StatusBoard() {
  const lang = useLang();
  const tx = TX[lang];
  const [status, setStatus] = useState<Result<StatusRes> | null>(null);
  const [network, setNetwork] = useState<Result<NetworkRes> | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastAt, setLastAt] = useState(0);
  const [now, setNow] = useState(0);
  const inflight = useRef(false);
  const lastAtRef = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    setLoading(true);
    const [s, n] = await Promise.all([
      settle(getJson<StatusRes>("/api/v1/status", tx), tx),
      settle(getJson<NetworkRes>("/api/v1/network", tx), tx),
    ]);
    setStatus(s);
    setNetwork(n);
    setLastAt(Date.now());
    setLoading(false);
    inflight.current = false;
  }, [tx]);

  // Primera carga + refresco cada 20 s (solo con la pestaña visible).
  useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    const onVis = () => {
      if (document.visibilityState === "visible" && Date.now() - lastAtRef.current > REFRESH_MS) void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  useEffect(() => {
    lastAtRef.current = lastAt;
  }, [lastAt]);

  // Reintentar desde un error: el botón puede desaparecer al llegar los datos; el foco pasa al tablero.
  const retry = useCallback(async () => {
    await load();
    // setTimeout (no rAF): corre aunque la pestaña esté en segundo plano y después de que React pinte.
    setTimeout(() => {
      const el = document.activeElement;
      if (!el || el === document.body || !el.isConnected) boardRef.current?.focus();
    }, 50);
  }, [load]);

  // Reloj para "hace N s" y la cuenta regresiva.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0); // tras hidratar, para no desfasar el HTML del servidor
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const first = status === null || network === null;
  const bothFailed = !first && status.error !== null && network.error !== null;
  const nextIn = lastAt && now ? Math.max(0, Math.ceil((lastAt + REFRESH_MS - now) / 1000)) : null;

  const comps = status?.data?.components ?? [];
  const down = comps.filter((c) => !c.ok);
  const allOk = status?.data?.ok === true && down.length === 0;
  // La API dice ok aunque un componente falle cuando el servicio sigue en pie (una fuente de cambio de respaldo o el
  // patrocinador con saldo bajo): eso es un aviso en amarillo, no una caída en rojo.
  const soloAvisos = status?.data?.ok === true && down.length > 0;

  // Resumen para lectores de pantalla: solo cambia (y se anuncia) cuando cambia el estado, no cada segundo.
  const summary = first
    ? ""
    : bothFailed
      ? tx.noEstado
      : [
          status.data
            ? allOk
              ? tx.todosOk
              : soloAvisos
                ? tx.conAvisos(down.length, down.map((c) => nombre(lang, c)).join(", "))
                : tx.conProblemas(down.length, comps.length, down.map((c) => nombre(lang, c)).join(", "))
            : tx.noComponentes,
          network.data ? "" : tx.noRedes,
        ]
          .filter(Boolean)
          .join(" ");

  const netBad = !network?.data || !network.data.mainnet.ok || !network.data.testnet.ok;

  const componentsSection = status?.data ? (
    <section aria-labelledby="componentes">
      <h2 id="componentes" className="sr-only scroll-mt-40">
        {tx.componentes}
      </h2>
      {comps.length === 0 ? (
        <Card className="p-6 text-sm text-muted">{tx.sinComponentes}</Card>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {comps.map((c, i) => (
              <motion.li
                key={c.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: i * 0.04 }}
                className="min-w-0"
              >
                <ComponentCard c={c} aviso={soloAvisos} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  ) : null;

  const networkSection = (
    <section aria-labelledby="redes">
      <h2 id="redes" className={status?.data ? "sr-only scroll-mt-40" : "text-eyebrow mb-3 text-muted"}>
        {tx.redes}
      </h2>
      {network?.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          <NetworkCard name="Mainnet" tag={tx.publica} info={network.data.mainnet} now={now} />
          <NetworkCard name="Testnet" tag={tx.pruebas} info={network.data.testnet} now={now} />
        </div>
      ) : (
        <InlineError title={tx.noRedesT} detail={network?.error ?? ""} onRetry={() => void retry()} />
      )}
    </section>
  );

  return (
    <div ref={boardRef} tabIndex={-1} className="space-y-4 outline-none" aria-label={tx.tablero}>
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {summary}
      </p>
      {/* Barra de refresco (sin aria-live: el reloj cambia cada segundo y saturaría al lector de pantalla) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-2.5 text-sm text-muted">
          <span className="relative flex size-2.5 shrink-0" aria-hidden>
            <span className={`absolute inline-flex size-full rounded-full opacity-60 ${loading ? "bg-banana motion-safe:animate-ping" : "bg-leaf"}`} />
            <span className={`relative inline-flex size-2.5 rounded-full ${loading ? "bg-banana" : "bg-leaf"}`} />
          </span>
          {loading ? (
            <span>{tx.consultando}</span>
          ) : lastAt ? (
            <span>
              {tx.actualizado} {ago(lastAt, now, tx)}
              {nextIn !== null && <span className="text-subtle">{tx.siguiente(nextIn)}</span>}
            </span>
          ) : (
            <span>{tx.preparando}</span>
          )}
        </div>
        <Button
          variant="secondary"
          onClick={() => void load()}
          aria-disabled={loading || undefined}
          aria-busy={loading || undefined}
          whileHover={loading ? {} : { scale: 1.03 }}
          whileTap={loading ? {} : { scale: 0.97 }}
          className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 max-sm:w-11 max-sm:px-0"
        >
          {loading ? <BananaSpinner className="size-4" /> : <RefreshCw className="size-4" aria-hidden />}
          {/* En celular solo el ícono (44 × 44) para que quepa en la misma fila; el nombre sigue para lectores de pantalla. */}
          <span className="sr-only sm:not-sr-only">{tx.actualizar}</span>
        </Button>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        {lastAt > 0 && !loading && (
          <motion.div
            key={lastAt}
            className="h-full origin-left rounded-full bg-banana/70"
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: REFRESH_MS / 1000, ease: "linear" }}
          />
        )}
      </div>

      {first ? (
        <BoardSkeleton />
      ) : bothFailed ? (
        <Card>
          <ErrorState
            cause={tx.noEstado}
            fix={`${status.error} ${network.error}`}
            onRetry={() => void retry()}
          />
        </Card>
      ) : (
        <>
          {/* Resumen general */}
          {status.data ? (
            <motion.div
              key={allOk ? "ok" : soloAvisos ? "aviso" : "warn"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={`flex items-center gap-3 rounded-2xl border p-4 sm:p-5 ${
                allOk ? "border-leaf/40 bg-leaf-soft" : soloAvisos ? "border-banana/40 bg-banana-soft" : "border-danger/40 bg-danger-soft"
              }`}
            >
              {allOk ? (
                <CheckCircle2 className="size-6 shrink-0 text-leaf-fg" aria-hidden />
              ) : (
                <CircleAlert className={`size-6 shrink-0 ${soloAvisos ? "text-banana-fg" : "text-danger"}`} aria-hidden />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-ink">
                  {allOk ? tx.todosOkT : soloAvisos ? tx.conAvisosT(down.length) : tx.conProblemasT(down.length, comps.length)}
                </p>
                <p className="text-sm text-muted">{tx.revision(ago(status.data.checkedAt, now, tx))}</p>
              </div>
            </motion.div>
          ) : (
            <InlineError title={tx.noComponentesT} detail={status.error} onRetry={() => void retry()} />
          )}

          {/* Componentes y redes en pestañas: el resumen de arriba ya dice si algo falla, y la pestaña con
              problemas lleva un punto rojo para que no pase desapercibida. */}
          {status.data ? (
            <Pestanas
              etiqueta={tx.detalle}
              tabs={[
                {
                  id: "t-componentes",
                  label: <TabLabel text={tx.componentes} n={comps.length} bad={down.length > 0 && !soloAvisos} />,
                  contenido: componentsSection,
                },
                { id: "t-redes", label: <TabLabel text={tx.redes} n={2} bad={netBad} />, contenido: networkSection },
              ]}
            />
          ) : (
            networkSection
          )}
        </>
      )}
    </div>
  );
}

/* Etiqueta de pestaña: nombre, cuántos hay y un punto rojo si alguno falla. */
function TabLabel({ text, n, bad }: { text: string; n: number; bad: boolean }) {
  const tx = TX[useLang()];
  return (
    <span className="inline-flex items-center gap-1.5">
      {text}{" "}
      <span className="font-mono text-xs">{n}</span>
      {bad && (
        <>
          <span className="size-2 rounded-full bg-danger" aria-hidden />
          <span className="sr-only">{tx.conFallas}</span>
        </>
      )}
    </span>
  );
}

const nombre = (lang: Lang, c: Component) => NOMBRES[lang][c.id] ?? c.name;

/* Saldo de una cuenta de testnet: la tesorería (treasury) o el patrocinador de comisiones (sponsor).
   `aviso`: el servicio sigue en pie, así que un saldo bajo va en amarillo y no en rojo. */
function BalanceCard({ c, aviso }: { c: Component; aviso: boolean }) {
  const lang = useLang();
  const tx = TX[lang];
  const patrocinador = c.id === "sponsor";
  // Límites: TREASURY_FLOOR_XLM en settlement.ts (300); SPONSOR_MIN_XLM y SPONSOR_STOP_XLM en status.ts (1,000 y 21).
  const limite = patrocinador ? tx.minimo : tx.piso;
  const mal = aviso ? "text-banana-fg" : "text-danger";
  // detail llega como «12,345 XLM» o «120 XLM (debajo del piso…)», o un mensaje si no se pudo leer.
  const m = /^[\d,.]+ XLM/.exec(c.detail);
  const amount = m ? m[0] : "—";
  const extra = detalle(lang, (m ? c.detail.slice(m[0].length) : c.detail).trim().replace(/^\((.*)\)$/, "$1"));
  // Sin monto leído (Horizon no respondió o la cuenta no está configurada) no es «saldo bajo»: es «no disponible».
  const label = c.ok ? tx.conFondos : m ? tx.saldoBajo : tx.noDisponible;
  return (
    <Card className="flex h-full flex-col gap-2 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink">
            <ComponentIcon id={c.id} className="size-[18px]" />
          </span>
          <span className="min-w-0 break-words font-semibold leading-snug text-ink">{nombre(lang, c)}</span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            c.ok ? "bg-leaf-soft text-leaf-fg" : aviso ? "bg-banana-soft text-banana-fg" : "bg-danger-soft text-danger"
          }`}
        >
          <span className={`size-1.5 rounded-full ${c.ok ? "bg-leaf" : aviso ? "bg-banana" : "bg-danger"}`} aria-hidden />
          {label}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-subtle">{tx.saldoPrueba}</span>
        <span className={`text-right font-mono font-semibold tabular-nums ${c.ok ? "text-ink" : mal}`}>{amount}</span>
      </div>
      {extra && <p className={`break-words text-sm ${mal}`}>{extra}</p>}
      {/* El límite va siempre a la vista: debajo de él no se envía. */}
      <p className="text-sm text-muted">
        {limite[0]}
        <code className="font-mono text-[13px]">503 {patrocinador ? "sponsor_low" : "treasury_low"}</code>
        {limite[1]}
      </p>
      <Detalle resumen={tx.queEs} className="-my-1.5">
        {patrocinador ? tx.queEsPatrocinador : tx.queEsTexto}
      </Detalle>
    </Card>
  );
}

/* Una fuente que no responde va en amarillo (`aviso`) si el servicio sigue en pie, igual que en el resumen. */
export function ComponentCard({ c, aviso }: { c: Component; aviso: boolean }) {
  const lang = useLang();
  const tx = TX[lang];
  if (c.id === "treasury" || c.id === "sponsor") return <BalanceCard c={c} aviso={aviso} />;
  const ms = typeof c.latencyMs === "number" ? c.latencyMs : null;
  const tone = latencyTone(ms, c.ok, tx, aviso);
  const pct = ms === null ? 0 : Math.min(100, Math.max(4, (ms / 2000) * 100));
  return (
    <Card className="flex h-full flex-col gap-2 p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink">
            <ComponentIcon id={c.id} className="size-[18px]" />
          </span>
          <span className="min-w-0 break-words font-semibold leading-snug text-ink">{nombre(lang, c)}</span>
        </span>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            c.ok ? "bg-leaf-soft text-leaf-fg" : aviso ? "bg-banana-soft text-banana-fg" : "bg-danger-soft text-danger"
          }`}
        >
          <span className={`size-1.5 rounded-full ${c.ok ? "bg-leaf" : aviso ? "bg-banana" : "bg-danger"}`} aria-hidden />
          {c.ok ? tx.operando : aviso ? tx.avisoT : tx.conFallasT}
        </span>
      </div>
      {/* Detalle a la izquierda y latencia a la derecha, en una sola línea cuando cabe. */}
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="min-w-0 break-words text-muted">{detalle(lang, c.detail)}</p>
        <span className={`shrink-0 font-mono font-semibold tabular-nums ${tone.text}`}>
          <span className="sr-only">{tx.latencia}</span>
          {ms === null ? "—" : `${NF[lang].format(ms)} ms`}
          <span className="sr-only"> ({tone.label})</span>
        </span>
      </div>
      <div className="mt-auto h-1 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <motion.div
          className={`h-full origin-left rounded-full ${tone.bar}`}
          initial={false}
          animate={{ scaleX: pct / 100 }}
          transition={{ duration: 0.4 }}
        />
      </div>
    </Card>
  );
}

function NetworkCard({ name, tag, info, now }: { name: string; tag: string; info: NetInfo; now: number }) {
  const lang = useLang();
  const tx = TX[lang];
  const nf = NF[lang];
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl bg-surface-2 text-ink">
            <IconNetwork className="size-[18px]" />
          </span>
          <span>
            <span className="block font-semibold text-ink">{name}</span>
            <span className="block text-xs text-subtle">{tag}</span>
          </span>
        </span>
        {info.ok ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-2.5 py-1 font-mono text-xs font-semibold text-leaf-fg">
            <span className="size-1.5 rounded-full bg-leaf" aria-hidden /> {tx.enVivo}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger">
            {tx.sinRespuesta}
          </span>
        )}
      </div>
      {info.ok ? (
        <dl className="grid grid-cols-3 gap-x-3 gap-y-2.5 text-sm">
          <Stat label={tx.ultimoLedger}>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={info.ledger}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="inline-block"
              >
                {nf.format(info.ledger)}
              </motion.span>
            </AnimatePresence>
          </Stat>
          <Stat label={tx.cerro}>{ago(info.closedAt, now, tx)}</Stat>
          <Stat label={tx.protocolo}>v{info.protocol}</Stat>
          <Stat label={tx.comision}>{nf.format(info.baseFeeStroops)} stroops</Stat>
          <Stat label={tx.reserva}>{info.baseReserveXlm} XLM</Stat>
        </dl>
      ) : (
        <p role="alert" className="flex items-start gap-2 text-sm text-danger">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {detalle(lang, info.error)}
        </p>
      )}
    </Card>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-subtle">{label}</dt>
      <dd className="truncate font-mono font-semibold tabular-nums text-ink">{children}</dd>
    </div>
  );
}

function InlineError({ title, detail, onRetry }: { title: string; detail: string; onRetry: () => void }) {
  const tx = TX[useLang()];
  return (
    <Card role="alert" className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
        <div className="min-w-0">
          <p className="font-semibold text-ink">{title}</p>
          <p className="break-words text-sm text-muted">{detail}</p>
        </div>
      </div>
      <Button variant="secondary" onClick={onRetry} className="shrink-0">
        <RefreshCw className="size-4" aria-hidden /> {tx.reintentar}
      </Button>
    </Card>
  );
}

function BoardSkeleton() {
  const tx = TX[useLang()];
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="sr-only" role="status">
        {tx.cargando}
      </span>
      <Skeleton className="h-[76px] w-full rounded-2xl" />
      <div>
        <Skeleton className="mb-3 h-3 w-28" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-3 rounded-2xl border border-line bg-surface/75 p-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-9 w-40" />
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
              <Skeleton className="h-1.5 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-4 rounded-2xl border border-line bg-surface/75 p-5">
            <Skeleton className="h-9 w-32" />
            <div className="grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, j) => (
                <Skeleton key={j} className="h-10" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
