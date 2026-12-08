"use client";

/* Demo REAL en la testnet de Stellar, hecha 100 % en el navegador.
   - Las llaves se generan aquí (Keypair.random) y viven solo en memoria (useRef).
   - Nunca se envían a nuestro servidor: hablamos directo con Friendbot y Horizon testnet.
   - El SDK se carga con import() dinámico dentro de los handlers para no tocar el SSR. */

import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, Copy, ExternalLink, KeyRound, RotateCcw, Send, TriangleAlert } from "lucide-react";
import { Button, Card, Mono } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { IconBanana, IconMonkey, IconShield } from "@/components/brand/icons";

const HORIZON = "https://horizon-testnet.stellar.org";
const FRIENDBOT = "https://friendbot.stellar.org";
const EXPERT = "https://stellar.expert/explorer/testnet";
const AMOUNT = "25";
const TIMEOUT_MS = 30_000;

type Phase = "idle" | "creating" | "ready" | "sending" | "sent" | "error";
type Side = "a" | "b";
type Wallet = { publicKey: string; secret: string; funded: boolean };
type Balances = Record<Side, string | null>;
type Failure = { during: "create" | "send"; cause: string; fix: string };
type StepState = "pending" | "active" | "done" | "error";

const CREATE_STEPS = [
  "Generar dos llaves en tu navegador",
  "Fondear la wallet A con Friendbot",
  "Fondear la wallet B con Friendbot",
  "Leer saldos reales en Horizon testnet",
] as const;

const SEND_STEPS = [
  "Leer la secuencia de A en Horizon",
  "Construir y firmar el pago en tu navegador",
  "Enviar a la red y esperar el cierre del ledger",
] as const;

const fmt = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 7 });

/** Error ya traducido: lo que pasó y qué hacer, en español. */
class TestnetError extends Error {
  constructor(
    public reason: string,
    public fix: string,
  ) {
    super(reason);
    this.name = "TestnetError";
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(onTimeout()), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Segundos a esperar según Retry-After (si viene), acotado a algo razonable. */
function retryAfter(res: Response): number | null {
  const v = res.headers.get("retry-after");
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n)) return Math.min(Math.max(Math.round(n), 1), 600);
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.min(Math.max(Math.round((at - Date.now()) / 1000), 1), 600);
}

async function fund(publicKey: string) {
  const res = await fetch(`${FRIENDBOT}/?addr=${encodeURIComponent(publicKey)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return;
  const body = await res.text().catch(() => "");
  // Reintento: la cuenta ya existe ("account already funded…" / op_already_exists). La damos por fondeada.
  if (res.status === 400 && /already|exist/i.test(body)) return;
  if (res.status === 429) {
    const s = retryAfter(res);
    throw new TestnetError(
      "Friendbot está limitando peticiones (429).",
      `Es el límite del grifo público de la testnet de Stellar, no un error tuyo. Espera ${s ? `${s} s` : "un minuto"} y reintenta: conservamos las llaves y lo ya fondeado.`,
    );
  }
  if (res.status >= 500) {
    throw new TestnetError(
      `Friendbot está saturado o en mantenimiento (${res.status}).`,
      "Pasa seguido en la testnet. Reintenta en unos segundos: conservamos las llaves y lo ya fondeado.",
    );
  }
  throw new TestnetError(`Friendbot rechazó la petición (${res.status}).`, "Reintenta; si persiste, empieza de nuevo con llaves nuevas.");
}

async function readBalance(publicKey: string): Promise<string> {
  const res = await fetch(`${HORIZON}/accounts/${publicKey}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (res.status === 404) {
    throw new TestnetError(
      "Horizon testnet todavía no ve la cuenta (404).",
      "A veces tarda unos segundos en indexarla, o la testnet se reinició. Reintenta; si persiste, empieza de nuevo.",
    );
  }
  if (res.status === 429) {
    throw new TestnetError("Horizon testnet está limitando peticiones (429).", "Espera un minuto y vuelve a intentarlo.");
  }
  if (!res.ok) throw new TestnetError(`Horizon testnet respondió ${res.status}.`, "Reintenta en unos segundos.");
  const json = (await res.json()) as { balances?: { asset_type: string; balance: string }[] };
  return json.balances?.find((b) => b.asset_type === "native")?.balance ?? "0";
}

/** Traduce los errores de Friendbot / Horizon / red a una causa y un arreglo en español. */
function explain(err: unknown, during: Failure["during"]): Failure {
  if (err instanceof TestnetError) return { during, cause: err.reason, fix: err.fix };
  const e = err as {
    name?: string;
    message?: string;
    response?: { status?: number; data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } } };
  };
  const codes = e?.response?.data?.extras?.result_codes;
  const op = codes?.operations?.find((c) => c !== "op_success");
  const tx = codes?.transaction;
  const known: Record<string, string> = {
    tx_bad_seq: "La secuencia de la cuenta cambió antes de enviar el pago.",
    tx_insufficient_balance: "La wallet A no tiene saldo suficiente para el pago y la comisión.",
    op_underfunded: "La wallet A no tiene saldo suficiente para enviar 25 XLM.",
    op_no_destination: "La wallet B ya no existe en testnet (la red pudo reiniciarse).",
    tx_no_source_account: "La wallet A ya no existe en testnet (la red pudo reiniciarse).",
    tx_too_late: "La transacción expiró antes de llegar a la red (límite de 30 s).",
    tx_insufficient_fee: "La red está congestionada y la comisión base no alcanzó.",
  };
  const key = op ?? tx;
  if (key && known[key]) {
    return { during, cause: known[key], fix: `Código de Horizon: ${key}. Reintenta; si persiste, empieza de nuevo con wallets nuevas.` };
  }
  const status = e?.response?.status;
  if (status === 404) {
    return {
      during,
      cause: "Horizon testnet ya no encuentra la wallet (404).",
      fix: "La testnet se reinicia de vez en cuando y borra las cuentas. Empieza de nuevo para crear wallets nuevas.",
    };
  }
  if (status === 429) {
    return { during, cause: "Horizon testnet está limitando peticiones (429).", fix: "Espera un minuto y reintenta." };
  }
  if (status === 504) {
    return {
      during,
      cause: "Horizon no confirmó a tiempo (504).",
      fix: "El pago pudo entrar igual. Actualiza los saldos antes de reintentar para no mandarlo dos veces.",
    };
  }
  if (status && status >= 500) {
    return { during, cause: `Horizon testnet tuvo un error (${status}).`, fix: "Suele ser pasajero. Reintenta en unos segundos." };
  }
  if (e?.name === "TimeoutError" || e?.name === "AbortError") {
    return {
      during,
      cause: "La red de prueba tardó demasiado en responder.",
      fix: "Friendbot y Horizon testnet a veces se saturan. Espera unos segundos y reintenta.",
    };
  }
  if (e instanceof TypeError) {
    return {
      during,
      cause: "No pudimos conectar con la testnet de Stellar.",
      fix: "Revisa tu conexión o si un bloqueador corta friendbot.stellar.org u horizon-testnet.stellar.org.",
    };
  }
  return {
    during,
    cause: "Algo falló al hablar con la testnet.",
    fix:
      (during === "create"
        ? "Reintenta: conservamos las llaves y solo fondeamos lo que falte."
        : "Reintenta el pago; tus llaves siguen en memoria.") + (e?.message ? ` Detalle técnico: ${e.message}` : ""),
  };
}

export function TestnetWallet() {
  const toast = useToast();
  const reduce = useReducedMotion();
  const wallets = useRef<Record<Side, Wallet> | null>(null);
  const running = useRef(false); // evita dobles clics mientras hay una operación en curso
  const primaryRef = useRef<HTMLButtonElement>(null);
  const [addresses, setAddresses] = useState<Record<Side, string> | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [steps, setSteps] = useState<StepState[]>([]);
  const [stepLabels, setStepLabels] = useState<readonly string[]>(CREATE_STEPS);
  const [balances, setBalances] = useState<Balances>({ a: null, b: null });
  const [txHash, setTxHash] = useState<string | null>(null);
  const [payments, setPayments] = useState(0);
  const [failure, setFailure] = useState<Failure | null>(null);

  const mark = (i: number, s: StepState) =>
    setSteps((prev) => prev.map((v, j) => (j === i ? s : j < i && v !== "error" ? "done" : v)));

  const refreshBalances = useCallback(async () => {
    const w = wallets.current;
    if (!w) return;
    const [a, b] = await Promise.all([readBalance(w.a.publicKey), readBalance(w.b.publicKey)]);
    // Si mientras tanto se empezó de nuevo, no pintamos saldos de wallets viejas.
    if (wallets.current === w) setBalances({ a, b });
  }, []);

  const create = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setFailure(null);
    setTxHash(null);
    setPhase("creating");
    setStepLabels(CREATE_STEPS);
    setSteps(CREATE_STEPS.map(() => "pending"));
    let i = 0;
    try {
      // 1. Llaves: se reusan en un reintento para no tirar lo ya fondeado.
      mark((i = 0), "active");
      if (!wallets.current) {
        const { Keypair } = await import("@stellar/stellar-sdk");
        const a = Keypair.random();
        const b = Keypair.random();
        wallets.current = {
          a: { publicKey: a.publicKey(), secret: a.secret(), funded: false },
          b: { publicKey: b.publicKey(), secret: b.secret(), funded: false },
        };
        setPayments(0);
        setBalances({ a: null, b: null });
      }
      const w = wallets.current;
      setAddresses({ a: w.a.publicKey, b: w.b.publicKey });
      mark(i, "done");

      // 2 y 3. Friendbot, uno tras otro para no topar su límite de tasa.
      // A Friendbot solo le mandamos la llave pública.
      for (const side of ["a", "b"] as const) {
        mark((i = side === "a" ? 1 : 2), "active");
        if (!w[side].funded) {
          await fund(w[side].publicKey);
          w[side].funded = true;
        }
        mark(i, "done");
      }

      // 4. Saldos reales (Horizon puede tardar un instante en indexar la cuenta recién creada).
      mark((i = 3), "active");
      for (let attempt = 0; ; attempt++) {
        try {
          await refreshBalances();
          break;
        } catch (err) {
          if (attempt >= 2) throw err;
          await wait(1500);
        }
      }
      mark(i, "done");
      setPhase("ready");
      toast({ tone: "success", title: "Wallets listas en testnet", body: "Cada una tiene 10,000 XLM de prueba de Friendbot." });
    } catch (err) {
      mark(i, "error");
      setFailure(explain(err, "create"));
      setPhase("error");
    } finally {
      running.current = false;
    }
  }, [refreshBalances, toast]);

  const send = useCallback(async () => {
    const w = wallets.current;
    if (!w || running.current) return;
    running.current = true;
    setFailure(null);
    setPhase("sending");
    setStepLabels(SEND_STEPS);
    setSteps(SEND_STEPS.map(() => "pending"));
    let i = 0;
    try {
      const { Horizon, Keypair, Asset, Memo, Operation, TransactionBuilder, Networks, BASE_FEE } = await import(
        "@stellar/stellar-sdk"
      );
      const server = new Horizon.Server(HORIZON);

      mark((i = 0), "active");
      const source = await withTimeout(
        server.loadAccount(w.a.publicKey),
        TIMEOUT_MS,
        () => new TestnetError("Horizon testnet no respondió en 30 s.", "Espera unos segundos y reintenta; tus llaves siguen en memoria."),
      );
      mark(i, "done");

      // La firma ocurre aquí, en el navegador. A Horizon solo viaja la transacción firmada, nunca la llave secreta.
      mark((i = 1), "active");
      const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
        .addOperation(Operation.payment({ destination: w.b.publicKey, asset: Asset.native(), amount: AMOUNT }))
        .addMemo(Memo.text("Mongli.mou demo"))
        .setTimeout(30)
        .build();
      tx.sign(Keypair.fromSecret(w.a.secret));
      mark(i, "done");

      mark((i = 2), "active");
      const res = await withTimeout(
        server.submitTransaction(tx),
        TIMEOUT_MS + 15_000,
        () =>
          new TestnetError(
            "No supimos a tiempo si el pago entró.",
            "Horizon tardó más de 45 s en contestar. Pulsa «Actualizar saldos» antes de reintentar para no mandarlo dos veces.",
          ),
      );
      mark(i, "done");
      if (wallets.current !== w) return; // se empezó de nuevo mientras tanto

      setTxHash(res.hash);
      setPayments((n) => n + 1);
      setPhase("sent");
      toast({ tone: "success", title: "Pago confirmado en testnet", body: `25 XLM de A a B en el ledger ${res.ledger}.` });
      refreshBalances().catch(() => {
        /* el pago ya quedó; si falla la lectura, los saldos se actualizan con «Actualizar saldos» */
      });
    } catch (err) {
      mark(i, "error");
      setFailure(explain(err, "send"));
      setPhase("error");
    } finally {
      running.current = false;
    }
  }, [refreshBalances, toast]);

  const reset = () => {
    if (running.current) return;
    wallets.current = null;
    setAddresses(null);
    setBalances({ a: null, b: null });
    setTxHash(null);
    setPayments(0);
    setFailure(null);
    setSteps([]);
    setPhase("idle");
    // El botón «Empezar de nuevo» desaparece: llevamos el foco al botón principal para no perderlo.
    primaryRef.current?.focus();
  };

  const retry = () => {
    if (failure?.during === "send") void send();
    else void create();
  };

  const busy = phase === "creating" || phase === "sending";
  const canSend = !!addresses && balances.a !== null && balances.b !== null;

  // Un solo botón principal que cambia de texto: así el foco del teclado no se pierde entre fases.
  const primaryInert = busy || ((phase === "ready" || phase === "sent") && !canSend);
  const primaryLabel =
    phase === "idle"
      ? "Crear wallets de prueba"
      : phase === "creating"
        ? "Creando wallets…"
        : phase === "sending"
          ? "Enviando pago…"
          : phase === "error"
            ? "Reintentar"
            : phase === "sent"
              ? "Enviar otros 25 XLM de A a B"
              : "Enviar 25 XLM de A a B";
  const primaryIcon =
    phase === "idle" ? (
      <IconMonkey className="size-5" />
    ) : busy ? (
      <BananaSpinner className="size-5" />
    ) : phase === "error" ? (
      <RotateCcw className="size-4" aria-hidden />
    ) : (
      <Send className="size-4" aria-hidden />
    );
  const onPrimary = () => {
    if (phase === "idle") void create();
    else if (phase === "error") retry();
    else if ((phase === "ready" || phase === "sent") && canSend) void send();
  };

  // Texto para lectores de pantalla (región viva fija; solo se anuncia cuando cambia).
  const activeStep = steps.findIndex((s) => s === "active");
  const announcement = busy
    ? activeStep >= 0
      ? `Paso ${activeStep + 1} de ${stepLabels.length}: ${stepLabels[activeStep]}.`
      : ""
    : phase === "ready" && balances.a !== null && balances.b !== null
      ? `Wallets listas. Saldo de A: ${fmt.format(Number(balances.a))} XLM. Saldo de B: ${fmt.format(Number(balances.b))} XLM.`
      : phase === "sent" && txHash
        ? `Pago confirmado: 25 XLM de A a B.${
            balances.a !== null && balances.b !== null
              ? ` Saldo de A: ${fmt.format(Number(balances.a))} XLM. Saldo de B: ${fmt.format(Number(balances.b))} XLM.`
              : ""
          }`
        : "";

  return (
    <Card className="overflow-hidden">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-2.5 py-1 font-mono text-xs font-semibold text-leaf-fg">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full rounded-full bg-leaf opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex size-2 rounded-full bg-leaf" />
              </span>
              Testnet real
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold text-muted">
              Stellar · Horizon testnet
            </span>
          </div>
          <h3 className="text-h3 text-ink">Dos wallets, un pago real</h3>
          <p className="mt-1.5 max-w-xl text-sm text-muted">
            Creamos dos cuentas en la testnet de Stellar, las fondeamos con Friendbot y mandamos 25 XLM de una a otra.
            Todo pasa en tu navegador y queda registrado en el explorador público.
          </p>
        </div>
        <div className="flex shrink-0 items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted sm:max-w-[16rem]">
          <IconShield className="mt-0.5 size-5 shrink-0 text-leaf-fg" />
          <p>
            Son <strong className="text-ink">llaves de prueba que solo existen en tu navegador</strong>. Nunca se envían a
            nuestro servidor y desaparecen al recargar la página.
          </p>
        </div>
      </div>

      {/* Wallets */}
      <div className="relative grid gap-3 p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch sm:p-6">
        <WalletCard side="a" label="Wallet A" role="Envía" address={addresses?.a} balance={balances.a} loading={phase === "creating"} />
        <div className="flex items-center justify-center text-subtle" aria-hidden>
          <motion.div
            animate={phase === "sending" && !reduce ? { x: [0, 8, 0] } : { x: 0 }}
            transition={phase === "sending" && !reduce ? { repeat: Infinity, duration: 0.9, ease: "easeInOut" } : { duration: 0.2 }}
            className="grid size-11 place-items-center rounded-full border border-line bg-surface-2"
          >
            <ArrowRight className="size-5 rotate-90 sm:rotate-0" />
          </motion.div>
        </div>
        <WalletCard side="b" label="Wallet B" role="Recibe" address={addresses?.b} balance={balances.b} loading={phase === "creating"} />
      </div>

      {/* Pasos en curso */}
      <AnimatePresence initial={false}>
        {busy && steps.length > 0 && (
          <motion.ol
            key={`steps-${phase}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="mx-5 mb-5 space-y-2 rounded-xl border border-line bg-surface-2 p-4 sm:mx-6"
            aria-label={phase === "creating" ? "Progreso de la creación de wallets" : "Progreso del pago"}
          >
            {stepLabels.map((label, i) => (
              <StepRow key={label} label={label} state={steps[i] ?? "pending"} />
            ))}
          </motion.ol>
        )}
      </AnimatePresence>

      {/* Resultado / error / acciones */}
      <div className="border-t border-line p-5 sm:p-6">
        <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </p>
        <AnimatePresence mode="wait" initial={false}>
          {phase === "error" && failure ? (
            <motion.div
              key="error"
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="mb-4 flex gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4"
            >
              <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
              <div className="min-w-0">
                <p className="break-words font-semibold text-ink">{failure.cause}</p>
                <p className="mt-1 break-words text-sm text-muted">{failure.fix}</p>
              </div>
            </motion.div>
          ) : phase === "sent" && txHash ? (
            <motion.div
              key={`sent-${txHash}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="mb-4 rounded-xl border border-leaf/40 bg-leaf-soft p-4"
            >
              <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                <Check className="size-5 text-leaf-fg" aria-hidden />
                Pago confirmado: 25 XLM de A a B
                {payments > 1 && <span className="font-mono text-xs text-muted">(pago #{payments})</span>}
              </p>
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                <span className="text-muted">Hash</span>
                <Mono value={txHash} keep={10} className="min-w-0 text-ink" />
                <CopyButton value={txHash} label="Copiar hash" />
                <a
                  href={`${EXPERT}/tx/${txHash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 font-semibold text-leaf-fg underline-offset-4 hover:underline"
                >
                  Ver en stellar.expert <ExternalLink className="size-4" aria-hidden />
                  <span className="sr-only">(se abre en otra pestaña)</span>
                </a>
              </div>
            </motion.div>
          ) : phase === "idle" ? (
            <motion.p
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="mb-4 flex items-center gap-2 text-sm text-muted"
            >
              <KeyRound className="size-4 shrink-0" aria-hidden />
              No hay wallets todavía. Crea dos para empezar; tarda unos segundos.
            </motion.p>
          ) : null}
        </AnimatePresence>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button
            ref={primaryRef}
            onClick={onPrimary}
            aria-disabled={primaryInert || undefined}
            aria-busy={busy || undefined}
            whileHover={primaryInert ? {} : { scale: 1.03 }}
            whileTap={primaryInert ? {} : { scale: 0.97 }}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
          >
            {primaryIcon} {primaryLabel}
          </Button>

          {(phase === "ready" || phase === "sent" || phase === "error") && addresses && (
            <Button
              variant="secondary"
              onClick={() =>
                refreshBalances().catch((e) =>
                  toast({ tone: "error", title: "No pudimos leer los saldos", body: explain(e, "send").cause }),
                )
              }
            >
              <IconBanana className="size-5" /> Actualizar saldos
            </Button>
          )}

          {(phase === "ready" || phase === "sent" || phase === "error") && (
            <Button variant="ghost" onClick={reset}>
              Empezar de nuevo
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

function WalletCard({
  side,
  label,
  role,
  address,
  balance,
  loading,
}: {
  side: Side;
  label: string;
  role: string;
  address?: string;
  balance: string | null;
  loading: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span
            className={`grid size-8 place-items-center rounded-full font-mono text-sm font-bold ${
              side === "a" ? "bg-banana text-banana-ink" : "bg-leaf text-banana-ink"
            }`}
            aria-hidden
          >
            {side.toUpperCase()}
          </span>
          {label}
        </span>
        <span className="text-xs text-subtle">{role}</span>
      </div>

      <div className="flex min-h-11 min-w-0 items-center gap-1">
        {address ? (
          <>
            <a
              href={`${EXPERT}/account/${address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 truncate rounded text-sm text-ink underline-offset-4 hover:underline"
              aria-label={`${label}: ver la cuenta ${address.slice(0, 6)}…${address.slice(-6)} en stellar.expert (se abre en otra pestaña)`}
            >
              <Mono value={address} keep={6} />
            </a>
            <CopyButton value={address} label={`Copiar dirección de ${label}`} />
          </>
        ) : loading ? (
          <span className="h-4 w-40 animate-pulse rounded bg-surface-3" aria-hidden />
        ) : (
          <span className="text-sm text-subtle">Sin crear</span>
        )}
      </div>

      <div className="mt-2">
        <p className="text-xs text-subtle">Saldo en testnet</p>
        <div className="flex h-9 items-baseline gap-1.5">
          {balance !== null ? (
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={balance}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="font-mono text-2xl font-semibold tabular-nums text-ink"
              >
                {fmt.format(Number(balance))}
              </motion.span>
            </AnimatePresence>
          ) : loading && address ? (
            <span className="mt-2 h-6 w-28 animate-pulse rounded bg-surface-3" aria-hidden />
          ) : (
            <span className="font-mono text-2xl font-semibold text-subtle">—</span>
          )}
          <span className="font-mono text-sm text-muted">XLM</span>
        </div>
      </div>
    </div>
  );
}

function StepRow({ label, state }: { label: string; state: StepState }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      <span className="grid size-5 shrink-0 place-items-center">
        {state === "active" ? (
          <BananaSpinner className="size-5 text-banana-fg" />
        ) : state === "done" ? (
          <Check className="size-4 text-leaf-fg" aria-hidden />
        ) : state === "error" ? (
          <TriangleAlert className="size-4 text-danger" aria-hidden />
        ) : (
          <span className="size-2 rounded-full bg-line-strong" aria-hidden />
        )}
      </span>
      <span className={state === "pending" ? "text-subtle" : state === "error" ? "text-danger" : "text-ink"}>{label}</span>
      <span className="sr-only">
        {state === "done" ? "listo" : state === "active" ? "en curso" : state === "error" ? "falló" : "pendiente"}
      </span>
    </li>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast({ tone: "error", title: "No se pudo copiar", body: "Tu navegador bloqueó el portapapeles." });
        }
      }}
      aria-label={label}
      title={label}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-banana"
    >
      {copied ? <Check className="size-4 text-leaf-fg" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}
