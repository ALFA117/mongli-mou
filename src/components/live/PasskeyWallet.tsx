"use client";

/* Wallet con passkey REAL en la testnet de Stellar, hecha en el navegador.
   - La passkey (secp256r1) la crea tu dispositivo con WebAuthn; su llave privada se queda en él o en tu
     gestor de passkeys (que puede sincronizarla cifrada entre tus dispositivos). Nunca llega a la app.
   - La wallet es una smart account de OpenZeppelin (contrato C…) desplegada con stellar/smart-account-kit.
   - Las comisiones (desplegar y pagar) las paga el patrocinador de Mongli.mou (/api/v1/sponsor), que solo pone
     la comisión: no puede mover la wallet. Si no responde, las paga una cuenta G de testnet creada aquí.
   - El XLM de prueba sale de una cuenta G creada aquí y fondeada con Friendbot; su llave solo vive en memoria.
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
import { useLang, useRuta } from "@/components/i18n/Idioma";
import { leerMonto } from "@/lib/montos";
import { aStroops, revisarPago, segundosQueFaltan, type PagoPendiente } from "@/lib/passkey/envio";
import type { Lang } from "@/lib/i18n";
import type { SmartAccountKit } from "@/lib/passkey/kit";
import type { TestnetFeePayer } from "@/lib/passkey/fee-payer";

const EXPERT = PASSKEY_TESTNET.explorerUrl;
const SPONSOR_PATH = "/api/v1/sponsor";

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
/** "check": un pago pudo salir y hay que revisarlo en la red antes de permitir otro. "review": revisarlo en el explorador. */
type Op = "create" | "connect" | "restore" | "fund" | "send" | "balance" | "check" | "review";
type StepState = "pending" | "active" | "done" | "error";
type Failure = Explained & { during: Op; link?: string };
type Tx = { hash: string; kind: "deploy" | "fund" | "payment"; amount?: string; to?: string };

/* Textos de la interfaz en los dos idiomas. Los montos y llaves nunca van junto a la mascota. */
const ES = {
  createSteps: [
    "Pedir XLM de prueba a Friendbot",
    "Crear tu passkey (huella, rostro o PIN)",
    "Desplegar tu smart account en testnet",
    `Fondearla con ${FUND_AMOUNT_XLM} XLM de prueba`,
    "Leer el saldo en Soroban",
  ],
  connectSteps: ["Elegir tu passkey", "Verificar la wallet en testnet", "Leer el saldo"],
  fundSteps: ["Pedir XLM de prueba a Friendbot", `Transferir ${FUND_AMOUNT_XLM} XLM de prueba a tu wallet`, "Leer el saldo"],
  checkSteps: ["Buscar el pago en la red"],
  sendSteps: ["Preparar el pago", "Firmar con tu passkey y enviar a testnet", "Leer el saldo nuevo"],
  restoreSteps: ["Leer tu wallet guardada en este navegador", "Verificar la wallet en testnet", "Leer el saldo"],
  defaultUser: "prueba-mongli",
  noSecure: "Las passkeys solo funcionan en páginas seguras (HTTPS o localhost).",
  noApi: "Este navegador no expone WebAuthn (la API de passkeys).",
  nameRule: "Usa de 3 a 32 letras, números, punto, guion o guion bajo. Sin espacios ni correos.",
  readyTitle: "Wallet con passkey lista",
  readyBody: `Desplegada en testnet con ${FUND_AMOUNT_XLM} XLM de prueba.`,
  badAddress: "Pega una dirección de Stellar: empieza con G (cuenta) o C (contrato) y tiene 56 caracteres.",
  ownWallet: "Esa es tu propia wallet. Manda a otra dirección.",
  badAmount: "Escribe un monto mayor que cero, con hasta 7 decimales.",
  commaAmount: "Usa punto para los decimales: 50.50",
  maybeSent: "El pago pudo salir: se perdió la respuesta.",
  maybeSentFix: "No lo mandes otra vez todavía. Revisa en la red si entró.",
  stillWaiting: "El pago todavía no aparece en la red.",
  stillWaitingFix: (s: number) => `Aún puede entrar. Vuelve a revisar en unos ${s} s; después de eso ya será seguro mandarlo de nuevo.`,
  notSentTitle: "El pago no salió",
  notSentBody: "Tu saldo no cambió y la operación ya venció. Puedes mandarlo de nuevo.",
  otherMove: "Tu saldo cambió, pero no por el monto de este pago.",
  otherMoveFix: "Abre tu wallet en stellar.expert y confirma si el pago aparece antes de mandar otro.",
  checkSent: "Revisar si salió",
  reviewed: "Ya lo revisé",
  openWallet: "Ver mi wallet en stellar.expert",
  halfTitle: "Quedó una wallet a medias",
  halfBody: "Tu passkey ya existe, pero la wallet no terminó de desplegarse. Al continuar la terminamos, sin crear otra passkey.",
  finish: "Terminar de crear tu wallet",
  overBalance: (b: string) => `Tu saldo es ${b} XLM. Manda menos o fondea la wallet.`,
  sentTitle: "Pago firmado con passkey",
  sentBody: (a: string) => `${a} XLM enviados en testnet.`,
  checksum: "La dirección tiene un error de dedo (su suma de verificación no cuadra). Revísala.",
  balanceErr: "No pudimos leer el saldo",
  annStep: (n: number, total: number, label: string) => `Paso ${n} de ${total}: ${label}.`,
  annReady: (b: string) => `Wallet lista. Saldo: ${b} XLM.`,
  annSent: (a: string) => `Pago enviado: ${a} XLM.`,
  annFunded: (a: string) => `Wallet fondeada con ${a} XLM.`,
  title: "Tu wallet con passkey",
  intro:
    "Creas una passkey en tu dispositivo, desplegamos una smart account en la testnet de Stellar que solo esa passkey puede mover, la fondeamos con XLM de prueba y firmas un pago con tu huella, rostro o PIN.",
  keyA: "La llave privada de la passkey ",
  keyB: "nunca llega a nosotros",
  keyC: ": vive en tu dispositivo o en tu gestor de passkeys. En este navegador solo guardamos datos públicos: el id de la credencial, la dirección C y la llave pública.",
  unsupportedTitle: "Tu navegador no puede crear passkeys aquí",
  unsupportedBody:
    "Prueba con Chrome, Safari, Edge o Firefox recientes, en un teléfono o computadora con huella, rostro o PIN. Mientras, puedes ver la demo con llaves normales en",
  estado: "Estado",
  userLabel: "Nombre de usuario de prueba",
  userHint: "Así aparecerá en tu gestor de passkeys. Usa uno de prueba, no tu correo.",
  sendTitle: "Enviar XLM de prueba firmando con tu passkey",
  toLabel: "Dirección destino (G… o C…)",
  toPlaceholder: "G… o C…",
  useFeePayer: "Usar como destino la cuenta que paga las comisiones",
  amountLabel: "Monto (XLM)",
  signing: "Firmando y enviando…",
  signSend: "Firmar con passkey y enviar",
  progress: "Progreso",
  paid: (a: string) => `Pago confirmado: ${a} XLM firmados con tu passkey`,
  funded: (a: string) => `Wallet fondeada con ${a} XLM de prueba`,
  deployed: "Smart account desplegada en testnet",
  to: "A",
  copyHash: "Copiar hash",
  viewExpert: "Ver en stellar.expert",
  idle: "Tu navegador te pedirá crear una passkey. Después desplegamos la wallet; tarda unos 20 segundos.",
  waiting: "Esperando tu passkey…",
  deploying: "Desplegando en testnet…",
  connecting: "Conectando…",
  restoring: "Reconectando…",
  retry: "Reintentar",
  tryAgain: "Intentar de nuevo",
  create: "Crear wallet con passkey",
  haveOne: "Ya tengo una passkey",
  forgetSaved: "Olvidar la wallet guardada",
  fundBtn: `Fondear con ${FUND_AMOUNT_XLM} XLM de prueba`,
  funding: "Fondeando…",
  refresh: "Actualizar saldo",
  forget: "Olvidar en este navegador",
  signer: "Firma: tu passkey",
  viewAccount: (corta: string) => `Ver la smart account ${corta} en stellar.expert (se abre en otra pestaña)`,
  copyAddress: "Copiar dirección de la wallet",
  balanceLabel: "Saldo en testnet",
  feeTitle: "Quién paga las comisiones",
  feeBody:
    "Cuenta G temporal de testnet, creada en este navegador con Friendbot. Paga la comisión de red; no puede mover tu wallet. Su llave vive en memoria y se pierde al recargar.",
  feeBodySponsor:
    "El patrocinador de Mongli.mou: una cuenta G de testnet en nuestro servidor que pone la comisión de desplegar tu wallet y de tus pagos. No puede mover tu wallet. El XLM de prueba sale de Friendbot.",
  viewFee: "Ver en stellar.expert la cuenta que paga las comisiones (se abre en otra pestaña)",
  feeLater: "Se conoce al crear la wallet",
  stepState: { done: "listo", active: "en curso", error: "falló", pending: "pendiente" } as Record<StepState, string>,
  newTab: "(se abre en otra pestaña)",
  copyFail: "No se pudo copiar",
  copyFailBody: "Tu navegador bloqueó el portapapeles.",
};

const EN: typeof ES = {
  createSteps: [
    "Get test XLM from Friendbot",
    "Create your passkey (fingerprint, face or PIN)",
    "Deploy your smart account on testnet",
    `Fund it with ${FUND_AMOUNT_XLM} test XLM`,
    "Read the balance on Soroban",
  ],
  connectSteps: ["Pick your passkey", "Verify the wallet on testnet", "Read the balance"],
  fundSteps: ["Get test XLM from Friendbot", `Transfer ${FUND_AMOUNT_XLM} test XLM to your wallet`, "Read the balance"],
  checkSteps: ["Look for the payment on the network"],
  sendSteps: ["Prepare the payment", "Sign with your passkey and submit to testnet", "Read the new balance"],
  restoreSteps: ["Read the wallet saved in this browser", "Verify the wallet on testnet", "Read the balance"],
  defaultUser: "mongli-test",
  noSecure: "Passkeys only work on secure pages (HTTPS or localhost).",
  noApi: "This browser doesn't expose WebAuthn (the passkey API).",
  nameRule: "Use 3 to 32 letters, numbers, dots, hyphens or underscores. No spaces or email addresses.",
  readyTitle: "Passkey wallet ready",
  readyBody: `Deployed on testnet with ${FUND_AMOUNT_XLM} test XLM.`,
  badAddress: "Paste a Stellar address: it starts with G (account) or C (contract) and is 56 characters long.",
  ownWallet: "That's your own wallet. Send to a different address.",
  badAmount: "Enter an amount greater than zero, with up to 7 decimals.",
  commaAmount: "Use a period for decimals: 50.50",
  maybeSent: "The payment may have gone out: we lost the response.",
  maybeSentFix: "Don't send it again yet. Check on the network whether it went through.",
  stillWaiting: "The payment isn't on the network yet.",
  stillWaitingFix: (s: number) => `It can still go through. Check again in about ${s} s; after that it will be safe to send it again.`,
  notSentTitle: "The payment didn't go out",
  notSentBody: "Your balance didn't change and the operation has expired. You can send it again.",
  otherMove: "Your balance changed, but not by this payment's amount.",
  otherMoveFix: "Open your wallet on stellar.expert and confirm whether the payment is there before sending another one.",
  checkSent: "Check whether it went out",
  reviewed: "I've checked",
  openWallet: "View my wallet on stellar.expert",
  halfTitle: "A wallet was left half-created",
  halfBody: "Your passkey exists, but the wallet didn't finish deploying. Continue and we'll finish it without creating another passkey.",
  finish: "Finish creating your wallet",
  overBalance: (b: string) => `Your balance is ${b} XLM. Send less or fund the wallet.`,
  sentTitle: "Payment signed with your passkey",
  sentBody: (a: string) => `${a} XLM sent on testnet.`,
  checksum: "The address has a typo (its checksum doesn't match). Please check it.",
  balanceErr: "We couldn't read the balance",
  annStep: (n: number, total: number, label: string) => `Step ${n} of ${total}: ${label}.`,
  annReady: (b: string) => `Wallet ready. Balance: ${b} XLM.`,
  annSent: (a: string) => `Payment sent: ${a} XLM.`,
  annFunded: (a: string) => `Wallet funded with ${a} XLM.`,
  title: "Your passkey wallet",
  intro:
    "You create a passkey on your device, we deploy a smart account on Stellar testnet that only that passkey can move, fund it with test XLM, and you sign a payment with your fingerprint, face or PIN.",
  keyA: "The passkey's private key ",
  keyB: "never reaches us",
  keyC: ": it lives on your device or in your passkey manager. This browser only stores public data: the credential id, the C address and the public key.",
  unsupportedTitle: "Your browser can't create passkeys here",
  unsupportedBody:
    "Try a recent Chrome, Safari, Edge or Firefox on a phone or computer with fingerprint, face or PIN. Meanwhile, you can see the demo with regular keys on",
  estado: "Status",
  userLabel: "Test username",
  userHint: "This is how it will show up in your passkey manager. Use a test name, not your email.",
  sendTitle: "Send test XLM signed with your passkey",
  toLabel: "Destination address (G… or C…)",
  toPlaceholder: "G… or C…",
  useFeePayer: "Use the account that pays the fees as the destination",
  amountLabel: "Amount (XLM)",
  signing: "Signing and sending…",
  signSend: "Sign with passkey and send",
  progress: "Progress",
  paid: (a: string) => `Payment confirmed: ${a} XLM signed with your passkey`,
  funded: (a: string) => `Wallet funded with ${a} test XLM`,
  deployed: "Smart account deployed on testnet",
  to: "To",
  copyHash: "Copy hash",
  viewExpert: "View on stellar.expert",
  idle: "Your browser will ask you to create a passkey. Then we deploy the wallet; it takes about 20 seconds.",
  waiting: "Waiting for your passkey…",
  deploying: "Deploying on testnet…",
  connecting: "Connecting…",
  restoring: "Reconnecting…",
  retry: "Retry",
  tryAgain: "Try again",
  create: "Create passkey wallet",
  haveOne: "I already have a passkey",
  forgetSaved: "Forget the saved wallet",
  fundBtn: `Fund with ${FUND_AMOUNT_XLM} test XLM`,
  funding: "Funding…",
  refresh: "Refresh balance",
  forget: "Forget in this browser",
  signer: "Signer: your passkey",
  viewAccount: (corta: string) => `View smart account ${corta} on stellar.expert (opens in a new tab)`,
  copyAddress: "Copy wallet address",
  balanceLabel: "Testnet balance",
  feeTitle: "Who pays the fees",
  feeBody:
    "Temporary testnet G account, created in this browser with Friendbot. It pays the network fee; it can't move your wallet. Its key lives in memory and is lost on reload.",
  feeBodySponsor:
    "The Mongli.mou sponsor: a testnet G account on our server that pays the fee for deploying your wallet and for your payments. It can't move your wallet. The test XLM comes from Friendbot.",
  viewFee: "View the account that pays the fees on stellar.expert (opens in a new tab)",
  feeLater: "Known once the wallet is created",
  stepState: { done: "done", active: "in progress", error: "failed", pending: "pending" },
  newTab: "(opens in a new tab)",
  copyFail: "Couldn't copy",
  copyFailBody: "Your browser blocked the clipboard.",
};

const TEXTOS: Record<Lang, typeof ES> = { es: ES, en: EN };

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/i;
const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;
const AMOUNT_RE = /^\d{1,9}(\.\d{1,7})?$/;
const FMT: Record<Lang, Intl.NumberFormat> = {
  es: new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 7 }),
  en: new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 7 }),
};

async function loadSdk() {
  const [kitMod, payerMod] = await Promise.all([import("@/lib/passkey/kit"), import("@/lib/passkey/fee-payer")]);
  return { ...kitMod, ...payerMod };
}

export function PasskeyWallet() {
  const lang = useLang();
  const x = TEXTOS[lang];
  const fmt = FMT[lang];
  const r = useRuta();
  const toast = useToast();
  const kitRef = useRef<SmartAccountKit | null>(null);
  const payerRef = useRef<TestnetFeePayer | null>(null);
  // Cuenta G del patrocinador del servidor; null = no respondió y pagan comisiones desde el navegador.
  const sponsorRef = useRef<string | null>(null);
  const running = useRef(false);
  const primaryRef = useRef<HTMLButtonElement>(null);
  // Progreso de la creación: permite reintentar desde el paso que falló sin crear otra passkey.
  const progress = useRef<{ credentialId?: string; contractId?: string; deployed: boolean; funded: boolean }>({
    deployed: false,
    funded: false,
  });

  const [phase, setPhase] = useState<Phase>("checking");
  const [unsupportedWhy, setUnsupportedWhy] = useState("");
  const [userName, setUserName] = useState(x.defaultUser);
  const [nameError, setNameError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<{ contractId: string; credentialId: string } | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [feePayer, setFeePayer] = useState<string | null>(null);
  const [sponsored, setSponsored] = useState(false);
  const [steps, setSteps] = useState<StepState[]>([]);
  const [stepLabels, setStepLabels] = useState<readonly string[]>(x.createSteps);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [lastTx, setLastTx] = useState<Tx | null>(null);
  const [destination, setDestination] = useState("");
  const [amount, setAmount] = useState(String(DEFAULT_PAYMENT_XLM));
  /** Un pago del que se perdió la respuesta: mientras exista, no se puede mandar otro. */
  const pendiente = useRef<PagoPendiente | null>(null);
  /** Passkey creada cuya wallet no terminó de desplegarse (por ejemplo, se recargó la página). */
  const [aMedias, setAMedias] = useState(false);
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
    if (!kitRef.current) {
      sponsorRef.current = await fetch(SPONSOR_PATH, { signal: AbortSignal.timeout(8000) })
        .then((res) => (res.ok ? res.json() : null))
        .then((d: { available?: boolean; sponsor?: string } | null) => (d?.available && d.sponsor ? d.sponsor : null))
        .catch(() => null);
      kitRef.current = sdk.createPasskeyKit({ payer: payerRef.current, sponsorUrl: sponsorRef.current ? SPONSOR_PATH : undefined });
    }
    return { sdk, kit: kitRef.current, payer: payerRef.current };
  }, []);

  /** Deja lista la cuenta que fondea (Friendbot) y muestra quién paga las comisiones. */
  const preparePayer = useCallback(async (payer: TestnetFeePayer) => {
    const pub = await payer.ensureFunded();
    setFeePayer(sponsorRef.current ?? pub);
    setSponsored(Boolean(sponsorRef.current));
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

  const fail = useCallback(
    (err: unknown, during: Op) => {
      const ex = explainPasskeyError(err, lang);
      setFailure({ ...ex, during });
      setPhase(ex.kind === "cancelled" ? "cancelled" : "error");
    },
    [lang],
  );

  // Reconexión silenciosa con los datos públicos guardados (no pide la passkey).
  const restore = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setFailure(null);
    setPhase("restoring");
    startSteps(x.restoreSteps);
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
        else {
          const media = creds.at(-1);
          if (media?.contractId) {
            progress.current = { credentialId: media.credentialId, contractId: media.contractId, deployed: false, funded: false };
            setAMedias(true);
          }
        }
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
  }, [diagnose, fail, getSdk, refreshBalance, x]);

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
          !window.isSecureContext ? x.noSecure : x.noApi,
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
  }, [restore, x]);

  const create = useCallback(async () => {
    if (running.current) return;
    const name = userName.trim();
    if (!progress.current.credentialId && !USERNAME_RE.test(name)) {
      setNameError(x.nameRule);
      return;
    }
    setNameError(null);
    running.current = true;
    setFailure(null);
    setLastTx(null);
    setPhase("creating");
    startSteps(x.createSteps);
    let i = 0;
    try {
      const { kit, payer } = await getSdk();
      const p = progress.current;

      // 1. XLM de prueba (antes de la passkey: si Friendbot falla, no dejamos una passkey huérfana).
      mark((i = 0), "active");
      await preparePayer(payer);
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

      // 4. Fondeo desde la cuenta de Friendbot del navegador (Friendbot no fondea contratos C).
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
      setAMedias(false);
      setPhase("ready");
      toast({ tone: "success", title: x.readyTitle, body: x.readyBody });
    } catch (err) {
      mark(i, "error");
      fail(err, "create");
    } finally {
      running.current = false;
    }
  }, [fail, getSdk, preparePayer, refreshBalance, toast, userName, x]);

  const connect = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setNameError(null); // conectar no usa el nombre: su error ya no aplica
    setFailure(null);
    setLastTx(null);
    setPhase("connecting");
    startSteps(x.connectSteps);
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
  }, [diagnose, fail, getSdk, refreshBalance, x]);

  /** El movimiento ya entró: si solo falla leer el saldo, se avisa, pero no se ofrece repetir el movimiento. */
  const leerSaldoTras = useCallback(
    async (contractId: string) => {
      try {
        await refreshBalance(contractId);
      } catch {
        setBalance(null);
        toast({ tone: "error", title: x.balanceErr });
      }
    },
    [refreshBalance, toast, x],
  );

  /** Lee la red para saber si el pago del que se perdió la respuesta salió. Nunca firma ni envía nada. */
  const check = useCallback(async () => {
    const p = pendiente.current;
    if (!p || running.current || !wallet) return;
    running.current = true;
    setFailure(null);
    setPhase("sending");
    startSteps(x.checkSteps);
    mark(0, "active");
    try {
      const { sdk } = await getSdk();
      const ahora = await sdk.readXlmBalance(wallet.contractId);
      setBalance(sdk.stroopsToXlm(ahora));
      const t = Date.now();
      const r = revisarPago(p, ahora, t);
      mark(0, "done");
      if (r === "pagado") {
        pendiente.current = null;
        setLastTx({ hash: "", kind: "payment", amount: p.amount, to: p.to });
        setPhase("sent");
        toast({ tone: "success", title: x.sentTitle, body: x.sentBody(fmt.format(Number(p.amount))) });
      } else if (r === "no_salio") {
        pendiente.current = null;
        setSteps([]);
        setPhase("ready");
        toast({ tone: "info", title: x.notSentTitle, body: x.notSentBody });
      } else if (r === "espera") {
        setFailure({ kind: "error", cause: x.stillWaiting, fix: x.stillWaitingFix(segundosQueFaltan(p, t)), during: "check" });
        setPhase("error");
      } else {
        setFailure({ kind: "error", cause: x.otherMove, fix: x.otherMoveFix, during: "review", link: `${EXPERT}/contract/${wallet.contractId}` });
        setPhase("error");
      }
    } catch (err) {
      mark(0, "error");
      fail(err, "check");
    } finally {
      running.current = false;
    }
  }, [fail, fmt, getSdk, toast, wallet, x]);

  const fund = useCallback(async () => {
    if (running.current || !wallet) return;
    running.current = true;
    setFailure(null);
    setPhase("funding");
    startSteps(x.fundSteps);
    let i = 0;
    try {
      const { payer } = await getSdk();
      mark((i = 0), "active");
      await preparePayer(payer);
      mark((i = 1), "active");
      const r = await payer.fundContract(wallet.contractId);
      if (!r.success || !r.hash) throw new Error(r.error ?? "Funding failed");
      setLastTx({ hash: r.hash, kind: "fund", amount: String(FUND_AMOUNT_XLM) });
      mark((i = 2), "active");
      await leerSaldoTras(wallet.contractId);
      mark(i, "done");
      setPhase("sent");
    } catch (err) {
      mark(i, "error");
      fail(err, "fund");
    } finally {
      running.current = false;
    }
  }, [fail, getSdk, leerSaldoTras, preparePayer, wallet, x]);

  const send = useCallback(async () => {
    if (running.current || !wallet) return;
    // Hay un pago sin aclarar: primero se revisa. Firmar otro podría pagar dos veces.
    if (pendiente.current) return void check();
    const to = destination.trim().toUpperCase();
    const leido = leerMonto(amount);
    const amt = leido.ok ? leido.valor : "";
    if (!ADDRESS_RE.test(to)) {
      setFormError({ field: "destination", msg: x.badAddress });
      return;
    }
    if (to === wallet.contractId) {
      setFormError({ field: "destination", msg: x.ownWallet });
      return;
    }
    if (!AMOUNT_RE.test(amt) || Number(amt) <= 0) {
      setFormError({ field: "amount", msg: !leido.ok && leido.motivo === "coma" ? x.commaAmount : x.badAmount });
      return;
    }
    if (balance !== null && Number(amt) > Number(balance)) {
      setFormError({ field: "amount", msg: x.overBalance(fmt.format(Number(balance))) });
      return;
    }
    setFormError(null);
    running.current = true;
    setFailure(null);
    setPhase("sending");
    startSteps(x.sendSteps);
    let i = 0;
    let antes: bigint | null = null;
    try {
      const { kit, sdk, payer } = await getSdk();
      sdk.reiniciarEnvio(kit);
      if (!sdk.isValidStellarAddress(to)) {
        throw new Error("Invalid destination checksum");
      }
      mark((i = 0), "active");
      // Con patrocinador no hace falta la cuenta del navegador para pagar: él pone la comisión.
      if (sponsorRef.current) setFeePayer(sponsorRef.current);
      else await preparePayer(payer);
      // Saldo de partida: si se pierde la respuesta, sirve para saber si el pago salió.
      antes = await sdk.readXlmBalance(wallet.contractId);
      mark((i = 1), "active");
      // El kit simula, te pide la passkey para firmar la autorización, re-simula y el patrocinador (o la cuenta del navegador) la envía.
      const r = await kit.transfer(PASSKEY_TESTNET.nativeTokenContract, to, Number(amt));
      if (!r.success) throw r.error;
      setLastTx({ hash: r.hash, kind: "payment", amount: amt, to });
      mark((i = 2), "active");
      await leerSaldoTras(wallet.contractId);
      mark(i, "done");
      setPhase("sent");
      toast({ tone: "success", title: x.sentTitle, body: x.sentBody(fmt.format(Number(amt))) });
    } catch (err) {
      mark(i, "error");
      if (err instanceof Error && err.message === "Invalid destination checksum") {
        setFailure(null);
        setSteps([]);
        setPhase("ready");
        setFormError({ field: "destination", msg: x.checksum });
      } else if (antes !== null && kitRef.current && (await loadSdk()).pudoSalir(kitRef.current)) {
        // La transacción pudo entrar aunque aquí se vea como falla: nada de «Reintentar».
        pendiente.current = { to, amount: amt, montoStroops: aStroops(amt), antes, desde: Date.now() };
        setFailure({ kind: "error", cause: x.maybeSent, fix: x.maybeSentFix, during: "check" });
        setPhase("error");
      } else {
        fail(err, "send");
      }
    } finally {
      running.current = false;
    }
  }, [amount, balance, check, destination, fail, fmt, getSdk, leerSaldoTras, preparePayer, toast, wallet, x]);

  const refresh = useCallback(async () => {
    if (!wallet || running.current) return;
    try {
      await refreshBalance(wallet.contractId);
    } catch (err) {
      toast({ tone: "error", title: x.balanceErr, body: explainPasskeyError(err, lang).cause });
    }
  }, [lang, refreshBalance, toast, wallet, x]);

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
    pendiente.current = null;
    setAMedias(false);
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
    if (during === "check") void check();
    else if (during === "review") {
      pendiente.current = null;
      setFailure(null);
      setSteps([]);
      setPhase("ready");
    } else if (during === "send") void send();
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
      ? x.annStep(activeStep + 1, stepLabels.length, stepLabels[activeStep])
      : ""
    : phase === "ready" && balance !== null
      ? x.annReady(fmt.format(Number(balance)))
      : phase === "sent" && lastTx
        ? lastTx.kind === "payment"
          ? x.annSent(lastTx.amount ?? "")
          : x.annFunded(lastTx.amount ?? "")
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
          <h3 className="text-h3 text-ink">{x.title}</h3>
          <p className="mt-1.5 max-w-xl text-sm text-muted">{x.intro}</p>
        </div>
        <div className="flex shrink-0 items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted sm:max-w-[17rem]">
          <IconShield className="mt-0.5 size-5 shrink-0 text-banana-fg" />
          <p>
            {x.keyA}
            <strong className="text-ink">{x.keyB}</strong>
            {x.keyC}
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
              <p className="font-semibold text-ink">{x.unsupportedTitle}</p>
              <p className="mt-1 text-muted">
                {unsupportedWhy} {x.unsupportedBody}{" "}
                <Link href={r("/estado#testnet")} className="font-semibold text-ink underline underline-offset-4">
                  {x.estado}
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
            sponsored={sponsored}
            loadingBalance={phase === "funding" || phase === "sending"}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <label htmlFor="pk-user" className="mb-1.5 block text-sm font-medium text-ink">
                {x.userLabel}
              </label>
              <input
                id="pk-user"
                value={userName}
                onChange={(e) => {
                  setUserName(e.target.value);
                  // El aviso se va en cuanto el nombre ya es válido (no hay que volver a pulsar «Crear»).
                  if (nameError && USERNAME_RE.test(e.target.value.trim())) setNameError(null);
                }}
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
                  {x.userHint}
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
            <p className="text-sm font-semibold text-ink sm:col-span-2">{x.sendTitle}</p>
            <div className="min-w-0">
              <label htmlFor="pk-to" className="mb-1.5 block text-sm font-medium text-ink">
                {x.toLabel}
              </label>
              <input
                id="pk-to"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                disabled={busy}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={x.toPlaceholder}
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
                  {x.useFeePayer}
                </button>
              )}
            </div>
            <div>
              <label htmlFor="pk-amount" className="mb-1.5 block text-sm font-medium text-ink">
                {x.amountLabel}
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
                {phase === "sending" ? x.signing : x.signSend}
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
            aria-label={x.progress}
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
                {failure.link && (
                  <p className="mt-2 text-sm">
                    <ExternalA href={failure.link}>{x.openWallet}</ExternalA>
                  </p>
                )}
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
                  ? x.paid(fmt.format(Number(lastTx.amount)))
                  : lastTx.kind === "fund"
                    ? x.funded(lastTx.amount ?? "")
                    : x.deployed}
              </p>
              {lastTx.to && (
                <p className="mt-1 text-sm text-muted">
                  {x.to} <Mono value={lastTx.to} keep={6} className="text-ink" />
                </p>
              )}
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {lastTx.hash ? (
                  <>
                    <span className="text-muted">Hash</span>
                    <Mono value={lastTx.hash} keep={8} className="min-w-0 text-ink" />
                    <CopyButton value={lastTx.hash} label={x.copyHash} />
                    <ExternalA href={`${EXPERT}/tx/${lastTx.hash}`}>{x.viewExpert}</ExternalA>
                  </>
                ) : wallet ? (
                  /* Se confirmó por el saldo: la respuesta con el hash se perdió. */
                  <ExternalA href={`${EXPERT}/contract/${wallet.contractId}`}>{x.openWallet}</ExternalA>
                ) : null}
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
              {aMedias ? (
                <span>
                  <strong className="text-ink">{x.halfTitle}.</strong> {x.halfBody}
                </span>
              ) : (
                x.idle
              )}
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
                    ? x.waiting
                    : phase === "deploying"
                      ? x.deploying
                      : phase === "connecting"
                        ? x.connecting
                        : phase === "restoring"
                          ? x.restoring
                          : phase === "error"
                            ? x.retry
                            : phase === "cancelled"
                              ? x.tryAgain
                              : aMedias
                                ? x.finish
                                : x.create}
                </Button>
                {(phase === "idle" || phase === "cancelled" || (phase === "error" && failure?.during !== "create")) && (
                  <Button variant="secondary" onClick={() => void connect()}>
                    <IconPaw className="size-5" /> {x.haveOne}
                  </Button>
                )}
                {phase === "error" && failure?.during === "restore" && (
                  <Button variant="ghost" onClick={() => void forget()}>
                    <LogOut className="size-4" aria-hidden /> {x.forgetSaved}
                  </Button>
                )}
              </>
            ) : (
              <>
                {(phase === "error" || phase === "cancelled") && (
                  <Button ref={primaryRef} onClick={retry}>
                    <RotateCcw className="size-4" aria-hidden />{" "}
                    {phase === "cancelled" ? x.tryAgain : failure?.during === "check" ? x.checkSent : failure?.during === "review" ? x.reviewed : x.retry}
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
                  {phase === "funding" ? x.funding : x.fundBtn}
                </Button>
                <Button variant="ghost" onClick={() => void refresh()} aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
                  <RefreshCw className="size-4" aria-hidden /> {x.refresh}
                </Button>
                <Button variant="ghost" onClick={() => void forget()} aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
                  <LogOut className="size-4" aria-hidden /> {x.forget}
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
  sponsored,
  loadingBalance,
}: {
  contractId: string;
  balance: string | null;
  feePayer: string | null;
  sponsored: boolean;
  loadingBalance: boolean;
}) {
  const lang = useLang();
  const x = TEXTOS[lang];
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
          <span className="text-xs text-subtle">{x.signer}</span>
        </div>
        <div className="flex min-h-11 min-w-0 items-center gap-1">
          <a
            href={`${EXPERT}/contract/${contractId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 min-w-0 items-center truncate rounded text-sm text-ink underline-offset-4 hover:underline"
            aria-label={x.viewAccount(`${contractId.slice(0, 6)}…${contractId.slice(-6)}`)}
          >
            <Mono value={contractId} keep={6} />
          </a>
          <CopyButton value={contractId} label={x.copyAddress} />
        </div>
        <p className="mt-2 text-xs text-subtle">{x.balanceLabel}</p>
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
                {FMT[lang].format(Number(balance))}
              </motion.span>
            </AnimatePresence>
          ) : (
            <span className="mt-2 h-6 w-28 animate-pulse rounded bg-surface-3" aria-hidden />
          )}
          <span className="font-mono text-sm text-muted">XLM</span>
        </div>
      </div>
      <div className="min-w-0 rounded-xl border border-line p-4 text-sm">
        <p className="font-semibold text-ink">{x.feeTitle}</p>
        <p className="mt-1 text-xs text-muted">{sponsored ? x.feeBodySponsor : x.feeBody}</p>
        <div className="mt-1 flex min-h-11 min-w-0 items-center gap-1">
          {feePayer ? (
            <a
              href={`${EXPERT}/account/${feePayer}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 min-w-0 items-center truncate rounded text-ink underline-offset-4 hover:underline"
              aria-label={x.viewFee}
            >
              <Mono value={feePayer} keep={6} />
            </a>
          ) : (
            <span className="text-subtle">{x.feeLater}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function StepRow({ label, state }: { label: string; state: StepState }) {
  const x = TEXTOS[useLang()];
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
        {x.stepState[state]}
      </span>
    </li>
  );
}

function ExternalA({ href, children }: { href: string; children: React.ReactNode }) {
  const x = TEXTOS[useLang()];
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 font-semibold text-leaf-fg underline-offset-4 hover:underline"
    >
      {children} <ExternalLink className="size-4" aria-hidden />
      <span className="sr-only">{x.newTab}</span>
    </a>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const x = TEXTOS[useLang()];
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
          toast({ tone: "error", title: x.copyFail, body: x.copyFailBody });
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
