"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { ArrowDownLeft, ArrowUpRight, Eye, EyeOff, KeyRound, RefreshCw, Search, Webhook, WifiOff } from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorState, Mono, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";

type Tx = {
  id: string;
  kind: "ramp_on" | "ramp_off" | "payment" | "payout";
  amount: string;
  asset: string;
  counterparty: string;
  status: "completed" | "pending" | "failed";
  at: string;
};

const TXS: Tx[] = [
  { id: "rmp_01HZXA9Q", kind: "ramp_on", amount: "500.00", asset: "MXN→USDC", counterparty: "SPEI 6461…0021", status: "completed", at: "hace 2 min" },
  { id: "pay_01HZXB2K", kind: "payment", amount: "10.00", asset: "USDC", counterparty: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H", status: "completed", at: "hace 5 min" },
  { id: "pyt_01HZXC7M", kind: "payout", amount: "1,240.00", asset: "USDC", counterparty: "lote de 48 personas", status: "pending", at: "hace 12 min" },
  { id: "rmp_01HZXD1R", kind: "ramp_off", amount: "80.00", asset: "USDC→MXN", counterparty: "CLABE 0121…5583", status: "completed", at: "hace 31 min" },
  { id: "pay_01HZXE5T", kind: "payment", amount: "3.50", asset: "XLM", counterparty: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", status: "failed", at: "hace 1 h" },
  { id: "rmp_01HZXF8W", kind: "ramp_on", amount: "1,250.00", asset: "MXN→USDC", counterparty: "CoDi · KioPay", status: "completed", at: "hace 2 h" },
];

const HOOKS = [
  { event: "ramp.completed", code: 200, tries: 1, at: "hace 2 min" },
  { event: "payment.settled", code: 200, tries: 1, at: "hace 5 min" },
  { event: "payout.batch.processing", code: 503, tries: 3, at: "hace 12 min" },
  { event: "wallet.created", code: 200, tries: 1, at: "hace 40 min" },
];

const STATUS = {
  completed: { tone: "accent" as const, label: "completada" },
  pending: { tone: "gold" as const, label: "pendiente" },
  failed: { tone: "danger" as const, label: "fallida" },
};

const TABS = [
  { id: "tx", label: "Transacciones" },
  { id: "hooks", label: "Webhooks" },
  { id: "keys", label: "Llaves" },
] as const;

type Load = "loading" | "ready" | "error";

export function Console() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("tx");
  const [load, setLoad] = useState<Load>("loading");
  const [failNext, setFailNext] = useState(false);
  const [q, setQ] = useState("");
  const [reveal, setReveal] = useState(false);
  const toast = useToast();

  const fetchData = useCallback(() => {
    setLoad("loading");
    const t = setTimeout(() => {
      if (failNext) {
        setLoad("error");
        setFailNext(false);
      } else setLoad("ready");
    }, 900);
    return () => clearTimeout(t);
  }, [failNext]);

  useEffect(() => fetchData(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? TXS.filter((t) => `${t.id} ${t.asset} ${t.counterparty} ${STATUS[t.status].label}`.toLowerCase().includes(s)) : TXS;
  }, [q]);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-eyebrow mb-2 text-accent-fg">Consola · testnet</p>
          <h1 className="text-h2 text-ink">Tu Mongli, por dentro.</h1>
          <p className="mt-2 max-w-xl text-muted">Así verá un equipo su operación. Todo lo de esta pantalla son datos de ejemplo.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => { setFailNext(true); toast({ tone: "info", title: "La próxima carga fallará", body: "Para ver el estado de error con reintento." }); }}>
            <WifiOff className="size-4" aria-hidden /> Simular caída
          </Button>
          <Button variant="secondary" onClick={fetchData} loading={load === "loading"}>
            <RefreshCw className="size-4" aria-hidden /> Recargar
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { k: "Volumen hoy", v: "$3,080.00 MXN", s: "6 operaciones" },
          { k: "Wallets activas", v: "1,284", s: "+38 esta semana" },
          { k: "Gas patrocinado", v: "0.4120 XLM", s: "≈ 41,200 operaciones" },
          { k: "Webhooks OK", v: "98.7 %", s: "últimas 24 h" },
        ].map((m) => (
          <Card key={m.k} className="p-5">
            <p className="text-sm text-muted">{m.k}</p>
            <AnimatePresence mode="wait">
              {load === "loading" ? (
                <motion.div key="sk" exit={{ opacity: 0 }}>
                  <Skeleton className="mt-2 h-8 w-32" />
                  <Skeleton className="mt-2 h-4 w-24" />
                </motion.div>
              ) : (
                <motion.div key="v" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
                  <p className="mt-1 font-mono text-2xl font-bold text-ink">{load === "error" ? "—" : m.v}</p>
                  <p className="text-sm text-subtle">{load === "error" ? "sin datos" : m.s}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <LayoutGroup id="console-tabs">
          <div role="tablist" aria-label="Secciones de la consola" className="flex gap-1 border-b border-line p-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className="relative min-h-11 cursor-pointer rounded-xl px-4 text-sm font-semibold text-muted aria-selected:text-ink"
              >
                {tab === t.id && (
                  <motion.span layoutId="console-pill" className="absolute inset-0 rounded-xl bg-surface-3" transition={{ type: "spring", stiffness: 380, damping: 30 }} />
                )}
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
        </LayoutGroup>

        <div role="tabpanel" className="min-h-[22rem]">
          {load === "error" ? (
            <ErrorState cause="No pudimos leer tu ledger." fix="La API de la demo no respondió (lo provocaste con «Simular caída»). Tus datos están a salvo; vuelve a intentar." onRetry={fetchData} />
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }} transition={{ duration: 0.2 }}>
                {tab === "tx" && (
                  <div>
                    <div className="p-4">
                      <label className="relative block">
                        <span className="sr-only">Buscar transacciones</span>
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
                        <input
                          value={q}
                          onChange={(e) => setQ(e.target.value)}
                          placeholder="Buscar por id, moneda, estado…"
                          className="min-h-11 w-full rounded-xl border border-line-strong bg-surface-2 py-2 pl-10 pr-4 text-base text-ink outline-none placeholder:text-subtle focus:border-accent"
                        />
                      </label>
                    </div>
                    {load === "loading" ? (
                      <ul className="divide-y divide-line" aria-label="Cargando transacciones">
                        {Array.from({ length: 5 }, (_, i) => (
                          <li key={i} className="flex items-center gap-4 px-4 py-4">
                            <Skeleton className="size-10 rounded-xl" />
                            <div className="flex-1 space-y-2">
                              <Skeleton className="h-4 w-40" />
                              <Skeleton className="h-3 w-56" />
                            </div>
                            <Skeleton className="h-6 w-20 rounded-full" />
                          </li>
                        ))}
                      </ul>
                    ) : rows.length === 0 ? (
                      <EmptyState
                        title="Sin coincidencias"
                        body={`Nada coincide con «${q}». Prueba con un id como rmp_ o con «pendiente».`}
                        action={<Button variant="ghost" onClick={() => setQ("")}>Limpiar búsqueda</Button>}
                      />
                    ) : (
                      <motion.ul layout className="divide-y divide-line">
                        <AnimatePresence initial={false}>
                          {rows.map((t, i) => {
                            const inbound = t.kind === "ramp_on";
                            return (
                              <motion.li
                                key={t.id}
                                layout
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04 } }}
                                exit={{ opacity: 0 }}
                                className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-2/60"
                              >
                                <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${inbound ? "bg-gold-soft text-gold" : "bg-info-soft text-info"}`}>
                                  {inbound ? <ArrowDownLeft className="size-5" aria-hidden /> : <ArrowUpRight className="size-5" aria-hidden />}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-ink">
                                    <span className="font-mono">{t.amount}</span> <span className="text-muted">{t.asset}</span>
                                  </p>
                                  <p className="truncate text-sm text-subtle">
                                    <Mono value={t.id} keep={7} /> · <Mono value={t.counterparty} keep={6} /> · {t.at}
                                  </p>
                                </div>
                                <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                              </motion.li>
                            );
                          })}
                        </AnimatePresence>
                      </motion.ul>
                    )}
                  </div>
                )}

                {tab === "hooks" && (
                  <ul className="divide-y divide-line">
                    {HOOKS.map((h) => (
                      <li key={h.event + h.at} className="flex flex-wrap items-center gap-3 px-4 py-4">
                        <Webhook className="size-5 text-subtle" aria-hidden />
                        <span className="font-mono text-sm font-semibold text-ink">{h.event}</span>
                        <Badge tone={h.code === 200 ? "accent" : "danger"}>{h.code}</Badge>
                        <span className="text-sm text-subtle">{h.tries} {h.tries === 1 ? "intento" : "intentos"} · {h.at}</span>
                        {h.code !== 200 && (
                          <Button variant="ghost" className="ml-auto" onClick={() => toast({ tone: "success", title: "Webhook reenviado", body: `${h.event} volvió a la cola (demo).` })}>
                            Reenviar
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {tab === "keys" && (
                  <div className="space-y-3 p-4">
                    {[
                      { name: "Publicable · testnet", value: "pk_test_51Mng8ZsXq4f0aDemo", secret: false },
                      { name: "Secreta · testnet", value: "sk_test_ejemplo_no_funciona_0000", secret: true },
                    ].map((k) => (
                      <div key={k.name} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface-2/50 p-4">
                        <KeyRound className="size-5 text-gold" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-ink">{k.name}</p>
                          <p className="truncate font-mono text-sm text-muted">{k.secret && !reveal ? "sk_test_••••••••••••••••" : k.value}</p>
                        </div>
                        {k.secret && (
                          <button
                            type="button"
                            onClick={() => setReveal((r) => !r)}
                            aria-label={reveal ? "Ocultar llave secreta" : "Mostrar llave secreta"}
                            className="grid size-11 cursor-pointer place-items-center rounded-xl text-subtle hover:bg-surface-3 hover:text-ink"
                          >
                            {reveal ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                          </button>
                        )}
                      </div>
                    ))}
                    <p className="text-sm text-subtle">Llaves de ejemplo: no funcionan. Las secretas nunca viajan al navegador en la versión real; solo se muestran una vez al crearlas.</p>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </Card>
    </div>
  );
}
