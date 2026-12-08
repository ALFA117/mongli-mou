"use client";

/* Wallet con passkey REAL en la testnet de Stellar, hecha en el navegador.
   - La passkey (secp256r1) la crea tu dispositivo con WebAuthn; su llave privada se queda en él o en tu
     gestor de passkeys (que puede sincronizarla cifrada entre tus dispositivos). Nunca llega a la app.
   - La wallet es una smart account de OpenZeppelin (contrato C…) desplegada con stellar/smart-account-kit.
   - Las comisiones las paga una cuenta G de testnet creada aquí y fondeada con Friendbot; su llave
     solo vive en memoria. No hay llaves de proveedor ni servidor nuestro de por medio.
   - En localStorage solo quedan datos públicos (id de credencial, dirección C, llave pública, hashes).
   - El SDK se carga con import() dinámico dentro de los handlers para no tocar el SSR/prerender. */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, ExternalLink, Info, LogOut, RefreshCw, RotateCcw, Send, TriangleAlert, Wallet } from "lucide-react";
import { Button, Card, Mono } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { IconPaw, IconShield } from "@/components/brand/icons";
import { DEFAULT_PAYMENT_XLM, FUND_AMOUNT_XLM, PASSKEY_APP_NAME, PASSKEY_STORAGE_KEY, PASSKEY_TESTNET } from "@/lib/passkey/config";
import { explainPasskeyError, type Explained } from "@/lib/passkey/errors";
import type { SmartAccountKit } from "@/lib/passkey/kit";
import type { TestnetFeePayer } from "@/lib/passkey/fee-payer";

const EXPERT = PASSKEY_TESTNET.explorerUrl;

type Phase =
  | "checking" // detectando soporte de WebAuthn
  | "unsupported"
  | "restoring" // reconectando con datos guardados
  | "idle"
  | "creating" // esperando la passkey
  | "deploying" // desplegando / fondeando
  | "connecting"
  | "ready"
  | "funding"
  | "sending"
  | "sent"
  | "cancelled"
  | "error";
type Op = "create" | "connect" | "restore" | "fund" | "send" | "balance";
type StepState = "pending" | "active" | "done" | "error";
type Failure = Explained & { during: Op };
type Tx = { hash: string; kind: "deploy" | "fund" | "payment"; amount?: string; to?: string };

const CREATE_STEPS = [
  "Crear la cuenta de comisiones con Friendbot",
  "Crear tu passkey (huella, rostro o PIN)",
  "Desplegar tu smart account en testnet",
  `Fondearla con ${FUND_AMOUNT_XLM} XLM de prueba`,
  "Leer el saldo en Soroban",
] as const;
const CONNECT_STEPS = ["Elegir tu passkey", "Verificar la wallet en testnet", "Leer el saldo"] as const;
const FUND_STEPS = ["Preparar la cuenta de comisiones", `Transferir ${FUND_AMOUNT_XLM} XLM de prueba a tu wallet`, "Leer el saldo"] as const;
const SEND_STEPS = ["Preparar la cuenta de comisiones", "Firmar con tu passkey y enviar a testnet", "Leer el saldo nuevo"] as const;

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/i;
const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;
const AMOUNT_RE = /^\d{1,9}(\.\d{1,7})?$/;
const fmt = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 7 });

async function loadSdk() {
  const [kitMod, payerMod] = await Promise.all([import("@/lib/passkey/kit"), import("@/lib/passkey/fee-payer")]);
  return { ...kitMod, ...payerMod };
}

export function PasskeyWallet() {
  const toast = useToast();
  const kitRef = useRef<SmartAccountKit | null>(null);
  const payerRef = useRef<TestnetFeePayer | null>(null);
  const running = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  // Progreso de la creación: permite reintentar desde el paso que falló sin crear otra passkey.
  const progress = useRef<{ credentialId?: string; contractId?: string; deployed: boolean; funded: boolean }>({
    deployed: false,
    funded: false,
  });

  const [phase, setPhase] = useState<Phase>("checking");
  const [unsupportedWhy, setUnsupportedWhy] = useState("");
  const [userName, setUserName] = useState("prueba-mongli");
  const [nameError, setNameError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<{ contractId: string; credentialId: string } | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [feePayer, setFeePayer] = useState<string | null>(null);
  const [steps, setSteps] = useState<StepState[]>([]);
  const [stepLabels, setStepLabels] = useState<readonly string[]>(CREATE_STEPS);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [lastTx, setLastTx] = useState<Tx | null>(null);
  const [destination, setDestination] = useState("");
  const [amount, setAmount] = useState(String(DEFAULT_PAYMENT_XLM));
  const [formError, setFormError] = useState<{ field: "destination" | "amount"; msg: string } | null>(null);

  const mark = (i: number, s: StepState) =>
    setSteps((prev) => prev.map((v, j) => (j === i ? s : j < i && v !== "error" ? "done" : v)));
  const startSteps = (labels: readonly string[]) => {
    setStepLabels(labels);
    setSteps(labels.map(() => "pending"));
  };

  const getSdk = useCallback(async () => {
    const sdk = await loadSdk();
    if (!payerRef.current) payerRef.current = new sdk.TestnetFeePayer();
    if (!kitRef.current) kitRef.current = sdk.createPasskeyKit({ payer: payerRef.current });
    return { sdk, kit: kitRef.current, payer: payerRef.current };
  }, []);

  const refreshBalance = useCallback(
    async (contractId: string) => {
      const { sdk } = await getSdk();
      const stroops = await sdk.readXlmBalance(contractId);
      setBalance(sdk.stroopsToXlm(stroops));
    },
    [getSdk],
  );

  // El kit reporta "contrato no encontrado" también cuando el RPC no responde. Antes de decir que la
  // testnet se reinició (y sugerir olvidar la wallet), comprobamos que el RPC esté vivo.
  const diagnose = useCallback(
    async (err: unknown): Promise<unknown> => {
      if (!(err instanceof Error) || !/not found on-chain/i.test(err.message)) return err;
      try {
        const { sdk } = await getSdk();
        await sdk.createRpc().getHealth();
        return err;
      } catch (rpcErr) {
        return rpcErr;
      }
    },
    [getSdk],
  );

  const fail = (err: unknown, during: Op) => {
    const ex = explainPasskeyError(err);
    setFailure({ ...ex, during });
    setPhase(ex.kind === "cancelled" ? "cancelled" : "error");
  };

  // Reconexión silenciosa con los datos públicos guardados (no pide la passkey).
  const restore = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setFailure(null);
    setPhase("restoring");
    startSteps(["Leer tu wallet guardada en este navegador", "Verificar la wallet en testnet", "Leer el saldo"]);
    let i = 0;
    try {
      mark(i, "active");
      const { kit } = await getSdk();
      mark((i = 1), "active");
      let result = await kit.connectWallet();
      if (!result) {
        // La sesión expiró, pero la credencial verificada sigue guardada: reconectamos sin pedir la passkey.
        const creds = await kit.credentials.getAll();
        const deployed = creds.find((c) => c.deploymentStatus === "deployed");
        if (deployed) result = await kit.connectWallet({ credentialId: deployed.credentialId });
      }
      if (!result) {
        setSteps([]);
        setPhase("idle");
        return;
      }
      setWallet({ contractId: result.contractId, credentialId: result.credentialId });
      mark((i = 2), "active");
      await refreshBalance(result.contractId);
      mark(i, "done");
      setPhase("ready");
    } catch (err) {
      mark(i, "error");
      fail(await diagnose(err), "restore");
    } finally {
      running.current = false;
    }
  }, [diagnose, getSdk, refreshBalance]);

  // Al montar: ¿hay WebAuthn? ¿hay una wallet guardada? Todo en el navegador, nada en el render inicial.
  // Solo una vez: con cacheComponents, volver a /wallets vuelve a correr este efecto y no hay que reconectar
  // una wallet que ya está lista.
  const revisado = useRef(false);
  useEffect(() => {
    if (revisado.current) return;
    const t = setTimeout(() => {
      revisado.current = true;
      const hasApi = "PublicKeyCredential" in window && !!navigator.credentials;
      if (!window.isSecureContext || !hasApi) {
        setUnsupportedWhy(
          !window.isSecureContext
            ? "Las passkeys solo funcionan en páginas seguras (HTTPS o localhost)."
            : "Este navegador no expone WebAuthn (la API de passkeys).",
        );
        setPhase("unsupported");
        return;
      }
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(PASSKEY_STORAGE_KEY);
      } catch {
        /* almacenamiento bloqueado: seguimos sin reconexión */
      }
      if (saved && saved !== "{}") void restore();
      else setPhase("idle");
    }, 0);
    return () => clearTimeout(t);
  }, [restore]);

  const create = useCallback(async () => {
    if (running.current) return;
    const name = userName.trim();
    if (!progress.current.credentialId && !USERNAME_RE.test(name)) {
      setNameError("Usa de 3 a 32 letras, números, punto, guion o guion bajo. Sin espacios ni correos.");
      return;
    }
    setNameError(null);
    running.current = true;
    setFailure(null);
    setLastTx(null);
    setPhase("creating");
    startSteps(CREATE_STEPS);
    let i = 0;
    try {
      const { kit, payer } = await getSdk();
      const p = progress.current;

      // 1. Cuenta de comisiones (antes de la passkey: si Friendbot falla, no dejamos una passkey huérfana).
      mark((i = 0), "active");
      setFeePayer(await payer.ensureFunded());
      mark(i, "done");

      // 2 y 3. Passkey + despliegue. El kit avisa cuando la passkey ya existe y pasa a desplegar.
      if (!p.credentialId) {
        mark((i = 1), "active");
        const off = kit.events.on("credentialCreated", ({ credential }) => {
          p.credentialId = credential.credentialId;
          p.contractId = credential.contractId;
          mark(1, "done");
          mark((i = 2), "active");
          setPhase("deploying");
        });
        try {
          const res = await kit.createWallet(PASSKEY_APP_NAME, name, { autoSubmit: true });
          p.credentialId = res.credentialId;
          p.contractId = res.contractId;
          if (!res.submitResult?.success) throw res.submitResult?.error ?? new Error("Deployment failed");
          p.deployed = true;
          setLastTx({ hash: res.submitResult.hash, kind: "deploy" });
        } finally {
          off();
        }
      } else if (!p.deployed) {
        // Reintento: la passkey ya existe; solo volvemos a desplegar (sin pedir otra passkey).
        mark((i = 2), "active");
        setPhase("deploying");
        const res = await kit.credentials.deploy(p.credentialId, { autoSubmit: true });
        if (!res.submitResult?.success) {
          // Pudo haber entrado en el intento anterior aunque no lo confirmamos: probamos conectar.
          const connected = await kit.connectWallet({ credentialId: p.credentialId }).catch(() => null);
          if (!connected) throw res.submitResult?.error ?? new Error("Deployment failed");
        } else {
          setLastTx({ hash: res.submitResult.hash, kind: "deploy" });
        }
        p.deployed = true;
      }
      mark((i = 2), "done");
      setPhase("deploying");
      const contractId = p.contractId!;
      setWallet({ contractId, credentialId: p.credentialId! });

      // 4. Fondeo desde la cuenta de comisiones (Friendbot no fondea contratos C).
      mark((i = 3), "active");
      if (!p.funded) {
        const r = await payer.fundContract(contractId);
        if (!r.success) throw new Error(r.error ?? "Funding failed");
        p.funded = true;
      }
      mark(i, "done");

      // 5. Saldo real.
      mark((i = 4), "active");
      await refreshBalance(contractId);
      mark(i, "done");
      progress.current = { deployed: false, funded: false };
      setPhase("ready");
      toast({ tone: "success", title: "Wallet con passkey lista", body: `Desplegada en testnet con ${FUND_AMOUNT_XLM} XLM de prueba.` });
    } catch (err) {
      mark(i, "error");
      fail(err, "create");
    } finally {
      running.current = false;
    }
  }, [getSdk, refreshBalance, toast, userName]);

  const connect = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setFailure(null);
    setLastTx(null);
    setPhase("connecting");
    startSteps(CONNECT_STEPS);
    let i = 0;
    try {
      const { kit } = await getSdk();
      mark((i = 0), "active");
      // Pide la passkey, busca la wallet en el indexador público y verifica en la red que esa passkey la controla.
      const result = await kit.connectWallet({ fresh: true });
      if (!result) throw new Error("No wallet");
      mark((i = 1), "done");
      setWallet({ contractId: result.contractId, credentialId: result.credentialId });
      mark((i = 2), "active");
      await refreshBalance(result.contractId);
      mark(i, "done");
      setPhase("ready");
    } catch (err) {
      mark(i, "error");
      fail(await diagnose(err), "connect");
    } finally {
      running.current = false;
    }
  }, [diagnose, getSdk, refreshBalance]);

  const fund = useCallback(async () => {
    if (running.current || !wallet) return;
    running.current = true;
    setFailure(null);
    setPhase("funding");
    startSteps(FUND_STEPS);
    let i = 0;
    try {
      const { payer } = await getSdk();
      mark((i = 0), "active");
      setFeePayer(await payer.ensureFunded());
      mark((i = 1), "active");
      const r = await payer.fundContract(wallet.contractId);
      if (!r.success || !r.hash) throw new Error(r.error ?? "Funding failed");
      setLastTx({ hash: r.hash, kind: "fund", amount: String(FUND_AMOUNT_XLM) });
      mark((i = 2), "active");
      await refreshBalance(wallet.contractId);
      mark(i, "done");
      setPhase("sent");
    } catch (err) {
      mark(i, "error");
      fail(err, "fund");
    } finally {
      running.current = false;
    }
  }, [getSdk, refreshBalance, wallet]);

  const send = useCallback(async () => {
    if (running.current || !wallet) return;
    const to = destination.trim().toUpperCase();
    const amt = amount.trim().replace(",", ".");
    if (!ADDRESS_RE.test(to)) {
      setFormError({ field: "destination", msg: "Pega una dirección de Stellar: empieza con G (cuenta) o C (contrato) y tiene 56 caracteres." });
      return;
    }
    if (to === wallet.contractId) {
      setFormError({ field: "destination", msg: "Esa es tu propia wallet. Manda a otra dirección." });
      return;
    }
    if (!AMOUNT_RE.test(amt) || Number(amt) <= 0) {
      setFormError({ field: "amount", msg: "Escribe un monto mayor que cero, con hasta 7 decimales." });
      return;
    }
    if (balance !== null && Number(amt) > Number(balance)) {
      setFormError({ field: "amount", msg: `Tu saldo es ${fmt.format(Number(balance))} XLM. Manda menos o fondea la wallet.` });
      return;
    }
    setFormError(null);
    running.current = true;
    setFailure(null);
    setPhase("sending");
    startSteps(SEND_STEPS);
    let i = 0;
    try {
      const { kit, sdk, payer } = await getSdk();
      if (!sdk.isValidStellarAddress(to)) {
        throw new Error("Invalid destination checksum");
      }
      mark((i = 0), "active");
      setFeePayer(await payer.ensureFunded());
      mark((i = 1), "active");
      // El kit simula, te pide la passkey para firmar la autorización, re-simula y la cuenta de comisiones la envía.
      const r = await kit.transfer(PASSKEY_TESTNET.nativeTokenContract, to, Number(amt));
      if (!r.success) throw r.error;
      setLastTx({ hash: r.hash, kind: "payment", amount: amt, to });
      mark((i = 2), "active");
      await refreshBalance(wallet.contractId);
      mark(i, "done");
      setPhase("sent");
      toast({ tone: "success", title: "Pago firmado con passkey", body: `${fmt.format(Number(amt))} XLM enviados en testnet.` });
    } catch (err) {
      mark(i, "error");
      if (err instanceof Error && err.message === "Invalid destination checksum") {
        setFailure(null);
        setSteps([]);
        setPhase("ready");
        setFormError({ field: "destination", msg: "La dirección tiene un error de dedo (su suma de verificación no cuadra). Revísala." });
      } else {
        fail(err, "send");
      }
    } finally {
      running.current = false;
    }
  }, [amount, balance, destination, getSdk, refreshBalance, toast, wallet]);

  const refresh = useCallback(async () => {
    if (!wallet || running.current) return;
    try {
      await refreshBalance(wallet.contractId);
    } catch (err) {
      toast({ tone: "error", title: "No pudimos leer el saldo", body: explainPasskeyError(err).cause });
    }
  }, [refreshBalance, toast, wallet]);

  const forget = useCallback(async () => {
    if (running.current) return;
    try {
      await kitRef.current?.disconnect();
    } catch {
      /* sin sesión activa */
    }
    try {
      localStorage.removeItem(PASSKEY_STORAGE_KEY);
      // Sesión del kit para este adaptador (por si el SDK nunca llegó a cargar).
      localStorage.removeItem(`smart-account-kit:session:${PASSKEY_STORAGE_KEY}`);
    } catch {
      /* almacenamiento bloqueado */
    }
    progress.current = { deployed: false, funded: false };
    setWallet(null);
    setBalance(null);
    setLastTx(null);
    setFailure(null);
    setSteps([]);
    setPhase("idle");
    primaryRef.current?.focus();
  }, []);

  const retry = () => {
    const during = failure?.during;
    if (during === "send") void send();
    else if (during === "fund") void fund();
    else if (during === "connect") void connect();
    else if (during === "restore") void restore();
    else void create();
  };

  const busy = ["restoring", "creating", "deploying", "connecting", "funding", "sending"].includes(phase);
  const hasWallet = !!wallet && (phase === "ready" || phase === "sent" || phase === "funding" || phase === "sending" || ((phase === "error" || phase === "cancelled") && failure?.during !== "create" && failure?.during !== "connect" && failure?.during !== "restore"));
  const activeStep = steps.findIndex((s) => s === "active");

  const announcement = busy
    ? activeStep >= 0
      ? `Paso ${activeStep + 1} de ${stepLabels.length}: ${stepLabels[activeStep]}.`
      : ""
    : phase === "ready" && balance !== null
      ? `Wallet lista. Saldo: ${fmt.format(Number(balance))} XLM.`
      : phase === "sent" && lastTx
        ? lastTx.kind === "payment"
          ? `Pago enviado: ${lastTx.amount} XLM.`
          : `Wallet fondeada con ${lastTx.amount} XLM.`
        : "";

  return (
    <Card className="overflow-hidden">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-banana-soft px-2.5 py-1 font-mono text-xs font-semibold text-banana-fg">
              Testnet
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 font-mono text-xs font-semibold text-muted">
              Passkey · Soroban · OpenZeppelin
            </span>
          </div>
          <h3 className="text-h3 text-ink">Tu wallet con passkey</h3>
          <p className="mt-1.5 max-w-xl text-sm text-muted">
            Creas una passkey en tu dispositivo, desplegamos una smart account en la testnet de Stellar que solo esa passkey
            puede mover, la fondeamos con XLM de prueba y firmas un pago con tu huella, rostro o PIN.
          </p>
        </div>
        <div className="flex shrink-0 items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted sm:max-w-[17rem]">
          <IconShield className="mt-0.5 size-5 shrink-0 text-banana-fg" />
          <p>
            La llave privada de la passkey <strong className="text-ink">nunca llega a nosotros</strong>: vive en tu
            dispositivo o en tu gestor de passkeys. En este navegador solo guardamos datos públicos: el id de la
            credencial, la dirección C y la llave pública.
          </p>
        </div>
      </div>

      {/* Cuerpo */}
      <div className="p-5 sm:p-6">
        {phase === "checking" ? (
          <div className="h-24 animate-pulse rounded-xl bg-surface-2" aria-hidden />
        ) : phase === "unsupported" ? (
          <div role="status" className="flex gap-3 rounded-xl border border-line-strong bg-surface-2 p-4">
            <Info className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="font-semibold text-ink">Tu navegador no puede crear passkeys aquí</p>
              <p className="mt-1 text-muted">
                {unsupportedWhy} Prueba con Chrome, Safari, Edge o Firefox recientes, en un teléfono o computadora con
                huella, rostro o PIN. Mientras, puedes ver la demo con llaves normales en{" "}
                <Link href="/estado#testnet" className="font-semibold text-ink underline underline-offset-4">
                  Estado
                </Link>
                .
              </p>
            </div>
          </div>
        ) : hasWallet && wallet ? (
          <WalletPanel
            contractId={wallet.contractId}
            balance={balance}
            feePayer={feePayer}
            loadingBalance={phase === "funding" || phase === "sending"}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="pk-user" className="mb-1.5 block text-sm font-medium text-ink">
                Nombre de usuario de prueba
              </label>
              <input
                id="pk-user"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                disabled={busy}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={32}
                aria-invalid={!!nameError || undefined}
                aria-describedby={nameError ? "pk-user-err" : "pk-user-hint"}
                className={`min-h-11 w-full rounded-xl border bg-surface-2 px-4 py-2.5 text-base text-ink outline-none transition-colors placeholder:text-subtle focus:border-accent disabled:opacity-60 ${
                  nameError ? "border-danger" : "border-line-strong"
                }`}
              />
              {nameError ? (
                <p id="pk-user-err" role="alert" className="mt-1.5 text-sm text-danger">
                  {nameError}
                </p>
              ) : (
                <p id="pk-user-hint" className="mt-1.5 text-sm text-subtle">
                  Así aparecerá en tu gestor de passkeys. Usa uno de prueba, no tu correo.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Formulario de pago */}
        {hasWallet && wallet && (
          <form
            className="mt-5 grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-[1fr_9rem]"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            noValidate
          >
            <p className="text-sm font-semibold text-ink sm:col-span-2">Enviar XLM de prueba firmando con tu passkey</p>
            <div className="min-w-0">
              <label htmlFor="pk-to" className="mb-1.5 block text-sm font-medium text-ink">
                Dirección destino (G… o C…)
              </label>
              <input
                id="pk-to"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                disabled={busy}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="G… o C…"
                aria-invalid={formError?.field === "destination" || undefined}
                aria-describedby={formError?.field === "destination" ? "pk-to-err" : undefined}
                className={`min-h-11 w-full rounded-xl border bg-surface-2 px-4 py-2.5 font-mono text-sm text-ink outline-none transition-colors placeholder:text-subtle focus:border-accent disabled:opacity-60 ${
                  formError?.field === "destination" ? "border-danger" : "border-line-strong"
                }`}
              />
              {formError?.field === "destination" && (
                <p id="pk-to-err" role="alert" className="mt-1.5 text-sm text-danger">
                  {formError.msg}
                </p>
              )}
              {feePayer && (
                <button
                  type="button"
                  onClick={() => setDestination(feePayer)}
                  disabled={busy}
                  className="mt-1 inline-flex min-h-11 cursor-pointer items-center rounded-full px-1 text-left text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline disabled:opacity-60"
                >
                  Usar la cuenta de comisiones como destino
                </button>
              )}
            </div>
            <div>
              <label htmlFor="pk-amount" className="mb-1.5 block text-sm font-medium text-ink">
                Monto (XLM)
              </label>
              <input
                id="pk-amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={busy}
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={formError?.field === "amount" || undefined}
                aria-describedby={formError?.field === "amount" ? "pk-amount-err" : undefined}
                className={`tabular min-h-11 w-full rounded-xl border bg-surface-2 px-4 py-2.5 font-mono text-base text-ink outline-none transition-colors focus:border-accent disabled:opacity-60 ${
                  formError?.field === "amount" ? "border-danger" : "border-line-strong"
                }`}
              />
              {formError?.field === "amount" && (
                <p id="pk-amount-err" role="alert" className="mt-1.5 text-sm text-danger">
                  {formError.msg}
                </p>
              )}
            </div>
            <div className="sm:col-span-2">
              <Button
                type="submit"
                aria-disabled={busy || undefined}
                aria-busy={phase === "sending" || undefined}
                className="w-full aria-disabled:cursor-not-allowed aria-disabled:opacity-60 sm:w-auto"
              >
                {phase === "sending" ? <BananaSpinner className="size-5" /> : <IconPaw className="size-5" />}
                {phase === "sending" ? "Firmando y enviando…" : "Firmar con passkey y enviar"}
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Pasos en curso */}
      <AnimatePresence initial={false}>
        {busy && steps.length > 0 && (
          <motion.ol
            key={`steps-${stepLabels[0]}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="mx-5 mb-5 space-y-2 rounded-xl border border-line bg-surface-2 p-4 sm:mx-6"
            aria-label="Progreso"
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
                {failure.code && <p className="mt-1 break-all font-mono text-xs text-subtle">{failure.code}</p>}
              </div>
            </motion.div>
          ) : phase === "cancelled" && failure ? (
            <motion.div
              key="cancelled"
              role="status"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="mb-4 flex gap-3 rounded-xl border border-line-strong bg-surface-2 p-4"
            >
              <Info className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0">
                <p className="font-semibold text-ink">{failure.cause}</p>
                <p className="mt-1 text-sm text-muted">{failure.fix}</p>
              </div>
            </motion.div>
          ) : (phase === "sent" || phase === "ready") && lastTx ? (
            <motion.div
              key={`tx-${lastTx.hash}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="mb-4 rounded-xl border border-leaf/40 bg-leaf-soft p-4"
            >
              <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                <Check className="size-5 text-leaf-fg" aria-hidden />
                {lastTx.kind === "payment"
                  ? `Pago confirmado: ${fmt.format(Number(lastTx.amount))} XLM firmados con tu passkey`
                  : lastTx.kind === "fund"
                    ? `Wallet fondeada con ${lastTx.amount} XLM de prueba`
                    : "Smart account desplegada en testnet"}
              </p>
              {lastTx.to && (
                <p className="mt-1 text-sm text-muted">
                  A <Mono value={lastTx.to} keep={6} className="text-ink" />
                </p>
              )}
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="text-muted">Hash</span>
                <Mono value={lastTx.hash} keep={8} className="min-w-0 text-ink" />
                <CopyButton value={lastTx.hash} label="Copiar hash" />
                <ExternalA href={`${EXPERT}/tx/${lastTx.hash}`}>Ver en stellar.expert</ExternalA>
              </div>
            </motion.div>
          ) : (phase === "idle" || phase === "creating" || phase === "deploying" || phase === "connecting") && !failure ? (
            <motion.p
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="mb-4 flex items-start gap-2 text-sm text-muted"
            >
              <Wallet className="mt-0.5 size-4 shrink-0" aria-hidden />
              Tu navegador te pedirá crear una passkey. Después desplegamos la wallet; tarda unos 20 segundos.
            </motion.p>
          ) : null}
        </AnimatePresence>

        {phase !== "checking" && phase !== "unsupported" && (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {!hasWallet ? (
              <>
                <Button
                  ref={primaryRef}
                  onClick={() => (failure?.during === "connect" ? connect() : failure?.during === "restore" ? retry() : create())}
                  aria-disabled={busy || undefined}
                  aria-busy={busy || undefined}
                  whileHover={busy ? {} : { scale: 1.03 }}
                  whileTap={busy ? {} : { scale: 0.97 }}
                  className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                >
                  {busy ? (
                    <BananaSpinner className="size-5" />
                  ) : phase === "error" || phase === "cancelled" ? (
                    <RotateCcw className="size-4" aria-hidden />
                  ) : (
                    <IconPaw className="size-5" />
                  )}
                  {phase === "creating"
                    ? "Esperando tu passkey…"
                    : phase === "deploying"
                      ? "Desplegando en testnet…"
                      : phase === "connecting"
                        ? "Conectando…"
                        : phase === "restoring"
                          ? "Reconectando…"
                          : phase === "error"
                            ? "Reintentar"
                            : phase === "cancelled"
                              ? "Intentar de nuevo"
                              : "Crear wallet con passkey"}
                </Button>
                {(phase === "idle" || phase === "cancelled" || (phase === "error" && failure?.during !== "create")) && (
                  <Button variant="secondary" onClick={() => void connect()}>
                    <IconPaw className="size-5" /> Ya tengo una passkey
                  </Button>
                )}
                {phase === "error" && failure?.during === "restore" && (
                  <Button variant="ghost" onClick={() => void forget()}>
                    <LogOut className="size-4" aria-hidden /> Olvidar la wallet guardada
                  </Button>
                )}
              </>
            ) : (
              <>
                {(phase === "error" || phase === "cancelled") && (
                  <Button ref={primaryRef} onClick={retry}>
                    <RotateCcw className="size-4" aria-hidden /> {phase === "cancelled" ? "Intentar de nuevo" : "Reintentar"}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  onClick={() => void fund()}
                  aria-disabled={busy || undefined}
                  aria-busy={phase === "funding" || undefined}
                  className="aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                >
                  {phase === "funding" ? <BananaSpinner className="size-5" /> : <Send className="size-4 -rotate-45" aria-hidden />}
                  {phase === "funding" ? "Fondeando…" : `Fondear con ${FUND_AMOUNT_XLM} XLM de prueba`}
                </Button>
                <Button variant="ghost" onClick={() => void refresh()} aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
                  <RefreshCw className="size-4" aria-hidden /> Actualizar saldo
                </Button>
                <Button variant="ghost" onClick={() => void forget()} aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
                  <LogOut className="size-4" aria-hidden /> Olvidar en este navegador
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function WalletPanel({
  contractId,
  balance,
  feePayer,
  loadingBalance,
}: {
  contractId: string;
  balance: string | null;
  feePayer: string | null;
  loadingBalance: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-semibold text-ink">
            <span className="grid size-8 place-items-center rounded-full bg-banana text-banana-ink" aria-hidden>
              <IconPaw className="size-4" />
            </span>
            Smart account
          </span>
          <span className="text-xs text-subtle">Firma: tu passkey</span>
        </div>
        <div className="flex min-h-11 min-w-0 items-center gap-1">
          <a
            href={`${EXPERT}/contract/${contractId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 min-w-0 items-center truncate rounded text-sm text-ink underline-offset-4 hover:underline"
            aria-label={`Ver la smart account ${contractId.slice(0, 6)}…${contractId.slice(-6)} en stellar.expert (se abre en otra pestaña)`}
          >
            <Mono value={contractId} keep={6} />
          </a>
          <CopyButton value={contractId} label="Copiar dirección de la wallet" />
        </div>
        <p className="mt-2 text-xs text-subtle">Saldo en testnet</p>
        <div className="flex h-9 items-baseline gap-1.5">
          {balance !== null ? (
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={balance}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className={`tabular font-mono text-2xl font-semibold text-ink ${loadingBalance ? "opacity-60" : ""}`}
              >
                {fmt.format(Number(balance))}
              </motion.span>
            </AnimatePresence>
          ) : (
            <span className="mt-2 h-6 w-28 animate-pulse rounded bg-surface-3" aria-hidden />
          )}
          <span className="font-mono text-sm text-muted">XLM</span>
        </div>
      </div>
      <div className="min-w-0 rounded-xl border border-line p-4 text-sm">
        <p className="font-semibold text-ink">Cuenta de comisiones</p>
        <p className="mt-1 text-xs text-muted">
          Cuenta G temporal de testnet, creada en este navegador con Friendbot. Paga la comisión de red; no puede mover tu
          wallet. Su llave vive en memoria y se pierde al recargar.
        </p>
        <div className="mt-1 flex min-h-11 min-w-0 items-center gap-1">
          {feePayer ? (
            <a
              href={`${EXPERT}/account/${feePayer}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 min-w-0 items-center truncate rounded text-ink underline-offset-4 hover:underline"
              aria-label="Ver la cuenta de comisiones en stellar.expert (se abre en otra pestaña)"
            >
              <Mono value={feePayer} keep={6} />
            </a>
          ) : (
            <span className="text-subtle">Se crea al fondear o enviar</span>
          )}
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

function ExternalA({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 font-semibold text-leaf-fg underline-offset-4 hover:underline"
    >
      {children} <ExternalLink className="size-4" aria-hidden />
      <span className="sr-only">(se abre en otra pestaña)</span>
    </a>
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
