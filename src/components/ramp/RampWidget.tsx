"use client";

import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Pildora } from "@/components/micro/Pildora";
import { ArrowDownUp, ArrowLeft, ArrowUpRight, Check, CircleAlert, Copy, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { BananaDots, BananaSpinner } from "@/components/brand/BananaLoader";
import { useToast } from "@/components/ui/Toast";
import { useLang, useRuta } from "@/components/i18n/Idioma";
import type { Lang } from "@/lib/i18n";
import { fundTestWallet, newTestWallet, prepareForEtherfuse, TestWalletError, type TestWallet, type TestWalletStep } from "@/lib/test-wallet";
import { leerMonto } from "@/lib/montos";
import { esperarTrasSimular, TRANSIENT_CODES } from "./confirmacion";
import { borrarOrden, comoRetomar, guardarOrden, leerOrden } from "./orden-guardada";

/* Widget de rampa MXN ↔ USDC/XLM.
   Depósito (MXN → USDC/XLM)
     Real: cotización (/api/v1/quote, tipo de cambio público + SDEX) y validación de la wallet en testnet (/api/v1/verify/stellar).
     Simulado y marcado así: la CLABE de pago, la referencia y el SPEI.
     Real en TESTNET: la orden (/api/v1/ramp/orders, token firmado) y la liquidación: al «Simular SPEI recibido» el servidor
     manda un pago real en la testnet de Stellar (USDC de prueba si hay trustline y liquidez; si no, XLM de prueba) con hash verificable.
     Con el sandbox de Etherfuse (prop `etherfuse`), el depósito a USDC lo cotiza, procesa y entrega Etherfuse: hasta 500 MXN,
     a una wallet registrada allá (se crea aquí mismo) y con el hash unos 2 minutos después. XLM sigue saliendo de nuestra cuenta.
     Sin esa llave, un depósito a USDC se pide con provider "self_test": lo paga nuestra cuenta y /rampas avisa que es una simulación.
   Retiro (USDC/XLM → MXN por SPEI)
     Real: cotización inversa (/api/v1/quote?from=USDC|XLM&to=MXN) y validación de la CLABE (/api/v1/verify/clabe).
     Simulado y marcado así: dirección de depósito, memo, recepción de la cripto, SPEI y clave de rastreo. */

type Asset = "USDC" | "XLM";
type Quote = {
  direction?: "onramp";
  amountMxn: number;
  to: Asset;
  fx: { usdMxn: number; source: string; at: string };
  dex?: { xlmPerUsdc: number; source: string };
  fees: Fees;
  amountOut: number;
  expiresAt: string;
};
type OwnFees = { mongliBps: number; fxBps: number; totalMxn: number };
type Fees = OwnFees | { etherfuseBps: number; totalMxn: number };
type OffQuote = {
  direction: "offramp";
  amountIn: number;
  assetIn: Asset;
  fx: { usdMxn: number; source: string; at: string };
  dex: { xlmPerUsdc: number | null; usdcOut: number | null; source: string };
  grossMxn: number;
  fees: { mongliBps: number; fxBps: number; totalMxn: number };
  amountOutMxn: number;
  amountOut: number;
  limits: { minMxn: number; maxMxn: number; minIn: number; maxIn: number };
  expiresAt: string;
};
type Step = "monto" | "destino" | "pagar" | "seguimiento";
/* Los estados usan los mismos nombres que ramp_orders.status en la base (supabase/migrations/0001_mongli_core.sql),
   tanto en depósito como en retiro. «awaiting_deposit» es esperar el SPEI (depósito) o la cripto (retiro), y «sending» es
   mandar la cripto a la wallet (depósito) o el SPEI a la CLABE (retiro). */
type Status = "awaiting_deposit" | "deposit_received" | "converting" | "sending" | "completed";

const MIN = 50;
const MAX = 20000;
const CHIPS = [200, 500, 1000, 5000];
/** Tope del sandbox de Etherfuse por orden (ETHERFUSE_SANDBOX_MAX_MXN en el servidor). */
const EF_MAX = 500;
const EF_CHIPS = [100, 200, 300, 500];
const STEP_IDS: Step[] = ["monto", "destino", "pagar", "seguimiento"];

/* Números con el formato del idioma: es-MX en español y en-US en inglés. Los montos siguen siendo MXN; en inglés el
   símbolo es «$» (narrowSymbol) para que se vea igual que en español, y los textos sueltos dicen «MXN». */
const LOCALE: Record<Lang, string> = { en: "en-US", es: "es-MX" };
function formatos(lang: Lang) {
  const loc = LOCALE[lang];
  return {
    loc,
    mxn: (n: number) =>
      n.toLocaleString(loc, { style: "currency", currency: "MXN", currencyDisplay: lang === "en" ? "narrowSymbol" : "symbol", minimumFractionDigits: 2 }),
    num: (n: number, d = 2) => n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d }),
    fmtIn: (n: number, a: Asset) =>
      n.toLocaleString(loc, { minimumFractionDigits: a === "USDC" ? 2 : 0, maximumFractionDigits: a === "USDC" ? 2 : 7 }),
    fmtStellar: (amount: string, asset: Asset) =>
      Number(amount).toLocaleString(loc, { minimumFractionDigits: asset === "USDC" ? 2 : 0, maximumFractionDigits: 7 }),
  };
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, "0")}`;

/** Fuente del tipo de cambio tal como la manda la API (nombre propio); en inglés solo cambia «BCE» por «ECB». */
const fuente = (src: string, lang: Lang) => (lang === "en" ? src.replace("(BCE)", "(ECB)") : src);

/** Monto escrito como número; 0 si no se entiende (amountError y offAmountError dicen por qué). */
const montoNum = (raw: string) => {
  const m = leerMonto(raw);
  return m.ok ? Number(m.valor) : 0;
};
const comaError = (lang: Lang) => (lang === "en" ? "Use a period for decimals: 50.50" : "Usa punto para los decimales: 50.50");

function amountError(raw: string, lang: Lang, viaEf: boolean) {
  const { mxn } = formatos(lang);
  const m = leerMonto(raw);
  const v = montoNum(raw);
  const en = lang === "en";
  if (!m.ok && m.motivo === "coma") return comaError(lang);
  if (!m.ok && m.motivo === "vacio") return en ? "Enter how many pesos you want to deposit." : "Escribe cuántos pesos quieres depositar.";
  if (!m.ok || !/^\d+(\.\d{1,2})?$/.test(m.valor))
    return en ? "Numbers only, with up to two decimals, for example 500 or 1250.50." : "Solo números y hasta dos decimales, por ejemplo 500 o 1250.50.";
  if (v < MIN) return en ? `The minimum is ${mxn(MIN)} MXN. Raise the amount to get a quote.` : `El mínimo es ${mxn(MIN)} MXN. Sube el monto para cotizar.`;
  if (viaEf && v > EF_MAX)
    return en
      ? `The Etherfuse sandbox takes up to ${mxn(EF_MAX)} MXN per order. For more, choose XLM.`
      : `El sandbox de Etherfuse acepta hasta ${mxn(EF_MAX)} MXN por orden. Para más, elige XLM.`;
  if (v > MAX) return en ? `In the beta the maximum per order is ${mxn(MAX)} MXN (there's no KYC yet).` : `En la beta el máximo por orden es ${mxn(MAX)} MXN (aún no hay KYC).`;
  return "";
}

/* La API (/api/v1) responde en español y no se traduce. En inglés mostramos un texto propio según el código de error
   (los códigos son estables); si el código no está aquí, el texto genérico de cada llamada. */
function apiEn(code: string, apiMessage?: string): string | undefined {
  const { mxn } = formatos("en");
  /* En el retiro la API agrega cuánto es el límite en el activo al precio de ahora («…son unos 2.54 USDC»): se conserva. */
  const enActivo = apiMessage?.match(/son unos ([\d.,]+) (USDC|XLM)/);
  const alPrecio = enActivo ? ` At the current price that's about ${enActivo[1]} ${enActivo[2]}.` : "";
  const textos: Record<string, string> = {
    amount_too_low: enActivo
      ? `The minimum per withdrawal is equal to ${mxn(MIN)} MXN.${alPrecio}`
      : `The amount is below the minimum of ${mxn(MIN)} MXN.`,
    amount_too_high: enActivo
      ? `The maximum per withdrawal is equal to ${mxn(MAX)} MXN.${alPrecio}`
      : `The amount is above the beta maximum of ${mxn(MAX)} MXN.`,
    invalid_amount: "The amount must be a number with the allowed decimals.",
    fx_unavailable: "We couldn't get the exchange rate right now.",
    dex_unavailable: "We couldn't get the XLM/USDC price from Horizon right now.",
    rate_limited: "Too many requests. Wait a few seconds and try again.",
    invalid_clabe_format: "A CLABE must have exactly 18 digits (numbers only).",
    invalid_network: "The network must be “testnet” or “mainnet”.",
    invalid_address: "That is not a valid Stellar address.",
    cross_site_forbidden: "Create orders from Mongli.mou or with curl from your server, not from another website.",
    order_creation_limited: "Too many test orders from your connection. Try again in a little while.",
    pending_orders_limit: "Too many orders are waiting for their deposit: up to 3 per connection and 20 in total. Cancel one, simulate its deposit or wait until it expires (25 minutes at most).",
    idempotency_in_progress: "We're still creating your order. Try again in a few seconds.",
    database_unavailable: "We couldn't save your order right now. Try again in a few seconds: it won't be created twice.",
    settlement_limited: "Too many test settlements right now. Try again in a little while.",
    global_limit_unavailable: "We couldn't count the last hour's test settlements on Horizon, so nothing was sent. Try again in a minute.",
    invalid_destination: "The destination can't be the Mongli.mou settlement account.",
    destination_not_found: "That account doesn't exist on testnet. Fund it with Friendbot on the Status page (testnet section).",
    invalid_webhook_url: "The webhook URL is not valid.",
    order_expired: "The order expired (25 minutes) without a simulated deposit. Create a new one.",
    order_not_found: "There is no order with that ID.",
    invalid_order_token: "The token doesn't match this order.",
    not_configured: "Testnet settlement isn't configured on this server right now.",
    horizon_unavailable: "Testnet Horizon didn't respond. Try again in a few seconds.",
    horizon_lagging: "Testnet Horizon is behind and we can't confirm the settlement account yet. Try again in a minute.",
    settlement_pending: "The payment may already be on its way; we're waiting for the network to confirm it.",
    settlement_lookup_incomplete: "We found this order's transaction on Horizon but couldn't read its payment. Try again later.",
    settlement_failed: "The testnet network didn't complete the transfer. You can retry: it will never be paid twice.",
    treasury_low: "Mongli.mou's testnet account is below its minimum test XLM balance and Friendbot didn't top it up. Nothing was sent; try again in a few minutes.",
    hot_account_empty: "Mongli.mou's testnet account doesn't exist yet and Friendbot didn't respond. Try again in a minute.",
    mainnet_account_rejected: "The configured account exists on mainnet. For safety, the test settlement only uses testnet-only keys.",
    secret_key_detected: "That's a secret key (it starts with S), not an address. Don't share it with anyone; use your public G address.",
    invalid_asset: "The asset must be USDC or XLM.",
    amount_in_use: "Someone else has an order waiting for a deposit of that exact amount. Use a different amount.",
    amount_out_of_range: "Etherfuse doesn't accept that amount. Try a different one.",
    destination_not_registered: "That wallet isn't registered in our Etherfuse sandbox account, so Etherfuse can't deliver to it. Create a test wallet here.",
    destination_not_ready: "Etherfuse is still reviewing that wallet. Try again in a few seconds.",
    no_trustline: "That account has no trustline to Circle's test USDC. Create a test wallet here, or add the trustline and try again.",
    trustline_full: "That account's USDC trustline has no room for this amount.",
    provider_unavailable: "The Etherfuse sandbox didn't respond correctly. Try again in a few seconds.",
    provider_asset_unavailable: "The Etherfuse sandbox no longer offers Circle's test USDC. Choose XLM for now.",
    provider_rejected: "The Etherfuse sandbox rejected the operation.",
    provider_unexpected_response: "The Etherfuse sandbox answered something we didn't expect.",
    wallet_limit_reached: "Our Etherfuse sandbox account can't hold more test wallets right now.",
    wallet_registration_limited: "Too many wallets registered from your connection. Try again in a little while.",
    wallet_unavailable: "Etherfuse doesn't allow registering that wallet. Reload the page and create a new one.",
  };
  return textos[code];
}

/** Mensaje para mostrar: en español el de la API (como siempre); en inglés, el nuestro según el código. */
function apiTexto(lang: Lang, code: string, apiMessage: string | undefined, fallback: string): string {
  if (lang === "es") return apiMessage || fallback;
  return apiEn(code, apiMessage) ?? fallback;
}

/* La nota de la liquidación llega de la API en español; en inglés se traduce por frases (son textos fijos del servidor). */
function notaLiquidacion(note: string, lang: Lang): string {
  if (lang === "es") return note;
  return note
    .replace(
      /Liquidación real en testnet: ([\d.]+) USDC de prueba de Circle, comprados en el DEX de testnet con XLM de prueba\. Sin valor real\./,
      "Real testnet settlement: $1 test USDC from Circle, bought on the testnet DEX with test XLM. No real value.",
    )
    .replace(
      "Liquidación en testnet con XLM de prueba (equivalencia simbólica, sin valor real).",
      "Testnet settlement with test XLM (symbolic equivalence, no real value).",
    )
    .replace("Pediste XLM.", "You asked for XLM.")
    .replace(
      "Tu cuenta no tiene trustline al USDC de prueba de Circle, así que enviamos XLM de prueba.",
      "Your account has no trustline to Circle's test USDC, so we sent test XLM.",
    )
    .replace(
      "El DEX de testnet no tenía liquidez suficiente de USDC de prueba, así que enviamos XLM de prueba.",
      "The testnet DEX didn't have enough test USDC liquidity, so we sent test XLM.",
    )
    .replace("La red rechazó el envío de USDC de prueba, así que enviamos XLM de prueba.", "The network rejected the test USDC payment, so we sent test XLM.")
    .replace("Enviamos XLM de prueba en lugar de USDC.", "We sent test XLM instead of USDC.")
    .replace(
      "Entrega real en testnet del sandbox de Etherfuse: su cuenta de fondeo firmó la transacción. Sin valor real.",
      "Real testnet delivery from the Etherfuse sandbox: its funding account signed the transaction. No real value.",
    )
    .replace("Etherfuse reporta esta entrega; todavía no la confirmamos en Horizon.", "Etherfuse reports this delivery; we haven't confirmed it on Horizon yet.")
    .replace(
      "Esta transacción no lleva la firma de la cuenta de fondeo de Etherfuse: lo normal es que sea el reclamo que firmó la wallet, no la entrega.",
      "This transaction isn't signed by Etherfuse's funding account: it is most likely the claim signed by the wallet, not the delivery.",
    )
    .replace(/Tope de la beta: (\d+) USDC o (\d+) XLM de prueba por orden\./, "Beta cap: $1 test USDC or $2 test XLM per order.");
}

/** Cotización viva con renovación al vencer. `query` es la cadena de consulta de /api/v1/quote. */
function useQuote<Q extends { amountOut: number; expiresAt: string }>(query: string, enabled: boolean, lang: Lang) {
  const [quote, setQuote] = useState<Q | null>(null);
  const [prevOut, setPrevOut] = useState<number | null>(null);
  const [rawState, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [err, setErr] = useState("");
  const [errCode, setErrCode] = useState("");
  const [left, setLeft] = useState(0);
  const reqId = useRef(0);
  const current = useRef<{ query: string; out: number } | null>(null);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    setState("loading");
    let code = "";
    try {
      const r = await fetch(`/api/v1/quote?${query}`);
      const d = await r.json();
      if (id !== reqId.current) return;
      if (!r.ok) {
        code = typeof d?.error?.code === "string" ? d.error.code : "";
        throw new Error(
          lang === "es" ? (d?.error?.message ?? "No se pudo cotizar.") : (apiEn(code, d?.error?.message) ?? "Couldn't get a quote."),
        );
      }
      const c = current.current;
      setPrevOut(c && c.query === query ? c.out : null);
      current.current = { query, out: d.amountOut };
      setQuote(d);
      setErrCode("");
      setState("ok");
    } catch (e) {
      if (id !== reqId.current) return;
      setErr(e instanceof Error && code ? e.message : lang === "en" ? "Couldn't get a quote. Check your connection." : "No se pudo cotizar. Revisa tu conexión.");
      setErrCode(code);
      setState("error");
    }
  }, [query, lang]);

  useEffect(() => {
    if (!enabled) {
      reqId.current++;
      return;
    }
    const t = setTimeout(load, 350);
    return () => clearTimeout(t);
  }, [enabled, load]);

  useEffect(() => {
    if (!quote) return;
    const tick = () => {
      const s = Math.round((new Date(quote.expiresAt).getTime() - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && enabled && document.visibilityState === "visible") load();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [quote, load, enabled]);

  const state = enabled ? rawState : "idle";
  return { quote, prevOut, state, err, errCode, left, reload: load };
}

/*
 * Fila con un dato para pagar y su botón de copiar. Con `demo`, el dato es de demostración (la CLABE, la
 * referencia o la dirección de una orden simulada): se muestra con la etiqueta «Simulado» y SIN botón de copiar,
 * para no invitar a pegarlo en la app del banco o de la wallet.
 */
function CopyRow({ label, value, display, hint, demo = false }: { label: string; value: string; display?: string; hint?: string; demo?: boolean }) {
  const toast = useToast();
  const en = useLang() === "en";
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-xs text-subtle">{label}</p>
        <p className="tabular truncate font-mono text-[15px] text-ink">{display ?? value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {demo ? (
        <span className="shrink-0 rounded-full border border-banana/50 bg-banana-soft px-2.5 py-1 text-xs font-medium text-banana-fg">
          {en ? "Simulated" : "Simulado"}
        </span>
      ) : (
        <button
          type="button"
          aria-label={en ? `Copy ${label}` : `Copiar ${label}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setOk(true);
              setTimeout(() => setOk(false), 1400);
            } catch {
              toast(en ? { tone: "error", title: "Couldn't copy", body: "Select it by hand." } : { tone: "error", title: "No se pudo copiar", body: "Selecciónalo a mano." });
            }
          }}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg border border-line text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          {ok ? <Check className="size-4 text-leaf-fg" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}

/** Desglose de comisiones sobre `base` (pesos que se depositan o valor en pesos de la cripto que se retira). */
function FeeRows({
  base,
  fees,
  extra = [],
  network,
}: {
  base: number;
  fees: Fees;
  extra?: [string, string, string?][];
  network?: [string, string];
}) {
  const lang = useLang();
  const en = lang === "en";
  const { mxn } = formatos(lang);
  const red = network ?? [mxn(0), en ? "we cover it" : "la pagamos"];
  const pct = ((fees.totalMxn / base) * 100).toFixed(2);
  const etherfuse = "etherfuseBps" in fees;
  const rows: [string, string, string?][] = [
    ...(etherfuse
      ? ([
          [en ? "Etherfuse fee" : "Comisión de Etherfuse", mxn(fees.totalMxn), `${fees.etherfuseBps} bps`],
          [en ? "Mongli service" : "Servicio Mongli", mxn(0), en ? "free in the sandbox" : "gratis en el sandbox"],
        ] as [string, string, string][])
      : ([
          [en ? "Exchange fee" : "Comisión de cambio", mxn((base * fees.fxBps) / 10000), `${fees.fxBps} bps`],
          [en ? "Mongli service" : "Servicio Mongli", mxn((base * fees.mongliBps) / 10000), `${fees.mongliBps} bps`],
        ] as [string, string, string][])),
    [en ? "App fee" : "Comisión de la app", mxn(0)],
    [en ? "Stellar network" : "Red Stellar", red[0], etherfuse ? (en ? "Etherfuse covers it" : "la paga Etherfuse") : red[1]],
    ...extra,
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {rows.map(([k, v, n]) => (
        <div key={k} className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">
            {k} {n && <span className="font-mono text-xs text-subtle">· {n}</span>}
          </dt>
          <dd className="tabular shrink-0 whitespace-nowrap font-mono text-ink">{v}</dd>
        </div>
      ))}
      <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-line pt-2">
        <dt className="font-medium text-ink">{en ? "Total fees" : "Total de comisiones"}</dt>
        <dd className="tabular font-mono font-medium text-ink">
          {mxn(fees.totalMxn)} <span className="text-xs text-subtle">({en ? `${pct}%` : `${pct} %`})</span>
        </dd>
      </div>
    </dl>
  );
}

/* ───────────────────────── Retiro: USDC/XLM → MXN por SPEI ───────────────────────── */

type OffStep = "monto" | "destino" | "enviar" | "seguimiento";
type OffStatus = Status;
type OffOrder = {
  id: string;
  memo: string;
  deadline: number;
  quote: OffQuote;
  clabe: string;
  bank: string;
  holder: string;
  ready: boolean;
  tracking: string | null;
};

const OFF_STEPS: OffStep[] = ["monto", "destino", "enviar", "seguimiento"];
const OFF_CHIPS: Record<Asset, number[]> = { USDC: [10, 25, 100, 500], XLM: [100, 250, 1000, 5000] };
const OFF_DECIMALS: Record<Asset, number> = { USDC: 2, XLM: 7 };
const OFF_WINDOW_MIN = 25;
/* Dirección de ejemplo derivada de sha256("mongli-mou/offramp-demo"): es una llave pública sin llave privada conocida.
   Nadie la controla; solo sirve para mostrar el formato. */
const DEMO_DEPOSIT = "GB7AVFUROHQSNAJZLYD3Z7LBPMZ7KA7FETSJVXLFFHYF6GFX4K6PDJB2";
/* CLABE de ejemplo de Banamex (dígito verificador correcto, publicada en la documentación de Banxico). */
const EXAMPLE_CLABE = "002010077777777771";

/* Pasos del retiro simulado: estado → [siguiente, ms de espera] (mismos tiempos que antes: 1.4 s, 2.9 s, 4.6 s). */
const OFF_SIM: Partial<Record<OffStatus, [OffStatus, number]>> = {
  deposit_received: ["converting", 1400],
  converting: ["sending", 1500],
  sending: ["completed", 1700],
};

const OFF_TIMELINE_IDS: OffStatus[] = ["awaiting_deposit", "deposit_received", "converting", "sending", "completed"];
const clabeGroups = (c: string) => `${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6, 17)} ${c.slice(17)}`;
const clabeMasked = (c: string) => `${c.slice(0, 3)} ••• ••••••• ${c.slice(-4)}`;
const randId = (n: number, alphabet = "abcdefghijkmnpqrstuvwxyz23456789") =>
  Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");

/** Pesos por unidad del activo, con el precio sin redondear (grossMxn ya viene truncado a centavos). */
const offRate = (q: OffQuote) => ((q.dex.usdcOut ?? q.amountIn) * q.fx.usdMxn) / q.amountIn;

function offAmountError(raw: string, asset: Asset, lang: Lang) {
  const en = lang === "en";
  const m = leerMonto(raw);
  if (!m.ok && m.motivo === "coma") return comaError(lang);
  if (!m.ok && m.motivo === "vacio") return en ? `Enter how many ${asset} you want to withdraw.` : `Escribe cuántos ${asset} quieres retirar.`;
  const d = OFF_DECIMALS[asset];
  if (!m.ok || !new RegExp(`^\\d+(\\.\\d{1,${d}})?$`).test(m.valor)) {
    const ej = asset === "USDC" ? "25.50" : "250";
    return en ? `Numbers only, with up to ${d} decimals, for example ${ej}.` : `Solo números y hasta ${d} decimales, por ejemplo ${ej}.`;
  }
  if (Number(m.valor) <= 0) return en ? "The amount must be greater than zero." : "El monto debe ser mayor que cero.";
  return "";
}

function holderError(name: string, lang: Lang) {
  const en = lang === "en";
  const n = name.trim().replace(/\s+/g, " ");
  if (!n) return en ? "Enter the account holder's name." : "Escribe el nombre del titular de la cuenta.";
  if (!/^[\p{L}][\p{L} .'-]*$/u.test(n)) return en ? "Letters, spaces, periods, apostrophes and hyphens only." : "Solo letras, espacios, puntos, apóstrofos y guiones.";
  if (n.replace(/[^\p{L}]/gu, "").length < 3 || n.length < 5)
    return en ? "Enter the full name, as it appears at your bank." : "Escribe el nombre completo, como aparece en tu banco.";
  return "";
}

function StepBar({ steps, current }: { steps: { id: string; label: string }[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 px-5 pt-4" aria-label={useLang() === "en" ? "Steps" : "Pasos"}>
      {steps.map((s, i) => (
        <li key={s.id} className="flex flex-1 flex-col gap-1.5" aria-current={i === current ? "step" : undefined}>
          <span className={`h-1 rounded-full transition-colors duration-500 ${i < current ? "bg-leaf" : i === current ? "bg-banana" : "bg-surface-3"}`} />
          <span className={`text-[12px] ${i === current ? "text-ink" : "text-subtle"}`}>{s.label}</span>
        </li>
      ))}
    </ol>
  );
}

function SimBadge({ children }: { children?: React.ReactNode }) {
  const en = useLang() === "en";
  return <span className="inline-flex shrink-0 items-center rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[12px] text-subtle">{children ?? (en ? "Simulated" : "Simulado")}</span>;
}

/* Textos del retiro. El español es el de siempre; el inglés dice lo mismo. */
const TXT_OFF = {
  en: {
    steps: { monto: "Amount", destino: "Destination", enviar: "Send", seguimiento: "Tracking" } as Record<OffStep, string>,
    timeline: {
      awaiting_deposit: "Waiting for your crypto",
      deposit_received: "Crypto received",
      converting: "Converting to pesos",
      sending: "Sending the SPEI",
      completed: "Completed",
    } as Record<OffStatus, string>,
    paso: (i: number, n: number, l: string) => `Step ${i} of ${n}: ${l}`,
    clabeSoloNumeros: "A CLABE contains numbers only.",
    clabeDigitos: (n: number) => `A CLABE has 18 digits; you have ${n}.`,
    clabeNoValidada: "We couldn't validate the CLABE.",
    clabeValida: (b: string) => `Valid CLABE · ${b}`,
    clabeSinBanco: (p: string) => `The first 3 digits (${p}) don't match any SPEI bank.`,
    clabeDigito: (b: string) => `The check digit doesn't match for ${b}. Make sure you copied the whole CLABE.`,
    clabeRed: "We couldn't validate the CLABE. Check your connection and try again.",
    descEsperando: `Simulated: don't send funds. Press “Simulate crypto received” before the deadline.`,
    descRecibida: "Simulated: we mark the crypto as received when you press “Simulate crypto received”. We don't check Stellar and nothing moves.",
    descConvXlm: "Simulated: XLM → USDC through the DEX and USDC → MXN at the quoted price.",
    descConvUsdc: "Simulated: USDC → MXN at the quoted price.",
    descEnviando: (m: string, b: string) => `Simulated SPEI for ${m} to your CLABE at ${b}: no pesos are sent.`,
    descCompletado: "Simulation finished: no money reaches your account. The receipt's tracking key is demo data.",
    retiras: "You withdraw",
    activo: "Asset to withdraw",
    limites: (min: string, max: string, a: string, mxnMin: string, mxnMax: string) => `Min ≈ ${min} · max ≈ ${max} ${a} (equal to ${mxnMin} – ${mxnMax} MXN)`,
    limitesBeta: (mxnMin: string, mxnMax: string) => `Equal to ${mxnMin} – ${mxnMax} MXN per withdrawal in the beta`,
    recibesBanco: "You receive at your bank",
    cotizando: "Getting a quote",
    cambio: (antes: string, ahora: string) => `The price changed: was ${antes}, now ${ahora}.`,
    errorCausa: "It may be the exchange-rate source or the Stellar DEX. Try again in a few seconds.",
    reintentar: "Retry",
    tipoCambioAria: (r: string) => `Exchange rate: ${r}. Invert`,
    precioValido: "Price valid for",
    valorDe: (a: string) => `Value of your ${a}`,
    redPaga: "your wallet pays it",
    envioSpei: "SPEI transfer",
    incluido: "included",
    recibes: "You receive",
    tipoCambio: "Exchange rate",
    precioReal: "Real price; the withdrawal is simulated in the beta.",
    continuar: "Continue",
    resumenRetiras: "You withdraw",
    resumenRecibes: "you receive",
    precioValidoMin: (t: string) => `price valid for ${t}`,
    actualizando: "updating price",
    clabeLabel: "Your account's CLABE",
    clabeAyuda: "18 digits. We really validate it (bank and check digit).",
    validandoClabe: "Validating CLABE",
    reintentarValidacion: "Retry validation",
    clabeEjemplo: "Use a sample CLABE (Banamex)",
    titular: "Account holder's name",
    titularPlaceholder: "As it appears at your bank",
    titularAyuda: "It goes on the SPEI order. In the beta we don't check it against the bank.",
    regresar: "Back to amount",
    crearRetiro: "Create test withdrawal",
    faltan: (clabe: boolean, nombre: boolean) =>
      clabe && nombre ? "A valid CLABE and the account holder's name are missing." : clabe ? "A valid CLABE is missing." : "The account holder's name is missing.",
    simuladosTitulo: "Simulated data: do not send funds.",
    simuladosTexto: "The address, memo and deadline are a testnet demo. Nobody controls that address: anything you send cannot be recovered.",
    enviaExactos: (m: string) => `Send exactly ${m} on Stellar`,
    plazoVencido: "deadline passed",
    quedan: (t: string) => `${t} left`,
    generando: "Generating the transfer instructions",
    direccion: "Deposit address · testnet (simulated)",
    direccionAyuda: "Demo address on Stellar testnet. Don't send anything to it.",
    memo: "Memo (text) · required",
    memoAyuda: "Without the memo we can't tell the transfer is yours.",
    montoExacto: "Exact amount",
    montoUsdc: "Circle USDC. Demo only: don't send funds, they can't be recovered.",
    montoXlm: "Native XLM. Demo only: don't send funds, they can't be recovered.",
    plazo: "Deadline",
    hastaLas: "until",
    plazoAyuda: "After that, the price is no longer valid and the order cancels itself.",
    recibiras: "You'll receive",
    en: "at",
    folio: "ID",
    vencido: (m: number) => `The ${m}-minute deadline passed. Create a new withdrawal to get a fresh price.`,
    irSeguimiento: "Go to tracking",
    cancelar: "Cancel withdrawal",
    completado: "Withdrawal completed",
    completadoTexto: "Simulation finished: this is what the receipt will look like. No money moved.",
    folioMay: "ID",
    simulacionTexto: "Simulation: the order only moves on this screen; with the real integration every change will arrive by webhook.",
    estado: "Status:",
    rastreo: "Tracking key:",
    simulada: "Simulated",
    simularCripto: "Simulate crypto received",
    simularAyuda: "Moves the order forward as if your transfer had arrived. Nothing moves on the network.",
    recibo: "Receipt",
    reciboBadge: "Simulated · testnet",
    filas: {
      folio: "Order ID",
      enviaste: "You sent",
      precio: "Price",
      valor: "Value in pesos",
      comisiones: "Fees",
      recibiste: "You received",
      banco: "Bank",
      clabe: "CLABE",
      titular: "Account holder",
      rastreo: "Tracking key",
      hash: "Stellar hash",
    },
    simuladaMin: "simulated",
    simuladoMin: "simulated",
    toastTitulo: "New withdrawal",
    toastTexto: "We requested a fresh quote.",
    otro: "Make another withdrawal",
  },
  es: {
    steps: { monto: "Monto", destino: "Destino", enviar: "Envío", seguimiento: "Seguimiento" } as Record<OffStep, string>,
    timeline: {
      awaiting_deposit: "Esperando tu cripto",
      deposit_received: "Cripto recibida",
      converting: "Convirtiendo a pesos",
      sending: "Enviando el SPEI",
      completed: "Completado",
    } as Record<OffStatus, string>,
    paso: (i: number, n: number, l: string) => `Paso ${i} de ${n}: ${l}`,
    clabeSoloNumeros: "La CLABE solo lleva números.",
    clabeDigitos: (n: number) => `La CLABE tiene 18 dígitos; llevas ${n}.`,
    clabeNoValidada: "No pudimos validar la CLABE.",
    clabeValida: (b: string) => `CLABE válida · ${b}`,
    clabeSinBanco: (p: string) => `Los primeros 3 dígitos (${p}) no corresponden a ningún banco de SPEI.`,
    clabeDigito: (b: string) => `El dígito verificador no cuadra para ${b}. Revisa que la hayas copiado completa.`,
    clabeRed: "No pudimos validar la CLABE. Revisa tu conexión e intenta de nuevo.",
    descEsperando: `Simulado: no envíes fondos. Toca «Simular cripto recibida» antes de que venza el plazo.`,
    descRecibida: "Simulado: marcamos la cripto como recibida al tocar «Simular cripto recibida». No revisamos Stellar ni se mueve nada.",
    descConvXlm: "Simulado: XLM → USDC por el DEX y USDC → MXN al precio de la cotización.",
    descConvUsdc: "Simulado: USDC → MXN al precio de la cotización.",
    descEnviando: (m: string, b: string) => `SPEI simulado por ${m} a tu CLABE en ${b}: no se envían pesos.`,
    descCompletado: "Simulación terminada: no llega dinero a tu cuenta. La clave de rastreo del recibo es de demostración.",
    retiras: "Retiras",
    activo: "Activo a retirar",
    limites: (min: string, max: string, a: string, mxnMin: string, mxnMax: string) => `Mínimo ≈ ${min} · máximo ≈ ${max} ${a} (equivale a ${mxnMin} – ${mxnMax} MXN)`,
    limitesBeta: (mxnMin: string, mxnMax: string) => `Equivale a ${mxnMin} – ${mxnMax} MXN por retiro en la beta`,
    recibesBanco: "Recibes en tu banco",
    cotizando: "Cotizando",
    cambio: (antes: string, ahora: string) => `El precio cambió: antes ${antes}, ahora ${ahora}.`,
    errorCausa: "Puede ser la fuente de tipo de cambio o el DEX de Stellar. Reintenta en unos segundos.",
    reintentar: "Reintentar",
    tipoCambioAria: (r: string) => `Tipo de cambio: ${r}. Invertir`,
    precioValido: "Precio válido",
    valorDe: (a: string) => `Valor de tus ${a}`,
    redPaga: "la paga tu wallet",
    envioSpei: "Envío SPEI",
    incluido: "incluido",
    recibes: "Recibes",
    tipoCambio: "Tipo de cambio",
    precioReal: "Precio real; el retiro es simulado en la beta.",
    continuar: "Continuar",
    resumenRetiras: "Retiras",
    resumenRecibes: "recibes",
    precioValidoMin: (t: string) => `precio válido ${t}`,
    actualizando: "actualizando precio",
    clabeLabel: "CLABE de tu cuenta",
    clabeAyuda: "18 dígitos. La validamos de verdad (banco y dígito verificador).",
    validandoClabe: "Validando CLABE",
    reintentarValidacion: "Reintentar validación",
    clabeEjemplo: "Usar CLABE de ejemplo (Banamex)",
    titular: "Nombre del titular",
    titularPlaceholder: "Como aparece en tu banco",
    titularAyuda: "Va en la orden SPEI. En la beta no lo comparamos contra el banco.",
    regresar: "Regresar al monto",
    crearRetiro: "Crear retiro de prueba",
    faltan: (clabe: boolean, nombre: boolean) =>
      `${clabe ? "Falta una CLABE válida" : ""}${clabe && nombre ? " y " : ""}${nombre ? (clabe ? "el nombre del titular" : "Falta el nombre del titular") : ""}.`,
    simuladosTitulo: "Datos simulados: no envíes fondos.",
    simuladosTexto: "La dirección, el memo y el plazo son de demostración en testnet. Nadie controla esa dirección: lo que mandes no se recupera.",
    enviaExactos: (m: string) => `Envía ${m} exactos en Stellar`,
    plazoVencido: "plazo vencido",
    quedan: (t: string) => `quedan ${t}`,
    generando: "Generando las instrucciones de envío",
    direccion: "Dirección de depósito · testnet (simulada)",
    direccionAyuda: "Dirección de demostración en Stellar testnet. No le envíes nada.",
    memo: "Memo (texto) · obligatorio",
    memoAyuda: "Sin memo no sabemos que el envío es tuyo.",
    montoExacto: "Monto exacto",
    montoUsdc: "USDC de Circle. Solo demo: no envíes fondos, no se pueden recuperar.",
    montoXlm: "XLM nativo. Solo demo: no envíes fondos, no se pueden recuperar.",
    plazo: "Plazo",
    hastaLas: "hasta las",
    plazoAyuda: "Después, el precio deja de valer y la orden se cancela sola.",
    recibiras: "Recibirás",
    en: "en",
    folio: "folio",
    vencido: (m: number) => `Se venció el plazo de ${m} minutos. Crea un retiro nuevo para tener precio fresco.`,
    irSeguimiento: "Ir al seguimiento",
    cancelar: "Cancelar retiro",
    completado: "Retiro completado",
    completadoTexto: "Simulación terminada: así se verá el recibo. No se movió dinero.",
    folioMay: "Folio",
    simulacionTexto: "Simulación: la orden solo avanza en esta pantalla; con la integración real cada cambio llegará por webhook.",
    estado: "Estado:",
    rastreo: "Clave de rastreo:",
    simulada: "Simulada",
    simularCripto: "Simular cripto recibida",
    simularAyuda: "Avanza la orden como si hubiera llegado tu envío. No se mueve nada en la red.",
    recibo: "Recibo",
    reciboBadge: "Simulado · testnet",
    filas: {
      folio: "Folio",
      enviaste: "Enviaste",
      precio: "Precio",
      valor: "Valor en pesos",
      comisiones: "Comisiones",
      recibiste: "Recibiste",
      banco: "Banco",
      clabe: "CLABE",
      titular: "Titular",
      rastreo: "Clave de rastreo",
      hash: "Hash de Stellar",
    },
    simuladaMin: "simulada",
    simuladoMin: "simulado",
    toastTitulo: "Nuevo retiro",
    toastTexto: "Pedimos una cotización nueva.",
    otro: "Hacer otro retiro",
  },
};

function OfframpFlow({ active }: { active: boolean }) {
  const toast = useToast();
  const lang = useLang();
  const tx = TXT_OFF[lang];
  const { loc, mxn, num, fmtIn } = formatos(lang);
  const [step, setStep] = useState<OffStep>("monto");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [raw, setRaw] = useState("25");
  const [inverted, setInverted] = useState(false);
  const aErr = offAmountError(raw, asset, lang);
  const amount = aErr ? 0 : montoNum(raw);
  const { quote, prevOut, state, err, errCode, left, reload } = useQuote<OffQuote>(
    `from=${asset}&to=MXN&amount=${amount}`,
    active && !aErr && (step === "monto" || step === "destino"),
    lang,
  );
  const limitErr = state === "error" && (errCode === "amount_too_low" || errCode === "amount_too_high");
  const fresh = !!quote && quote.assetIn === asset && quote.amountIn === amount && !aErr && state !== "error";
  const changed = fresh && prevOut !== null && Math.abs(quote.amountOutMxn - prevOut) / prevOut > 0.005;

  // Destino
  const [clabe, setClabe] = useState("");
  const [clabeState, setClabeState] = useState<"idle" | "checking" | "ok" | "bad" | "neterr">("idle");
  const [clabeMsg, setClabeMsg] = useState("");
  const [bank, setBank] = useState("");
  const clabeReq = useRef(0);
  const [holder, setHolder] = useState("");
  const [holderTouched, setHolderTouched] = useState(false);
  const hErr = holderError(holder, lang);

  // Orden y seguimiento
  const [order, setOrder] = useState<OffOrder | null>(null);
  const [status, setStatus] = useState<OffStatus>("awaiting_deposit");
  const [now, setNow] = useState(0);
  /* La simulación avanza con efectos que dependen del estado (no con setTimeout encadenados en un clic):
     con cacheComponents, Next oculta la página en <Activity> al salir y corre las limpiezas; al volver,
     los efectos se vuelven a montar y la simulación sigue donde iba en vez de quedarse congelada. */
  useEffect(() => {
    if (!order || order.ready) return;
    const id = setTimeout(() => setOrder((o) => (o ? { ...o, ready: true } : o)), 1100);
    return () => clearTimeout(id);
  }, [order]);
  useEffect(() => {
    const sig = OFF_SIM[status];
    if (!sig) return;
    const [siguiente, ms] = sig;
    const id = setTimeout(() => {
      if (siguiente === "sending") {
        const d = new Date();
        const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
        const tracking = `MGLDEMO${ymd}${randId(8, "0123456789")}`;
        setOrder((o) => (o ? { ...o, tracking } : o));
      }
      setStatus(siguiente);
    }, ms);
    return () => clearTimeout(id);
  }, [status]);
  useEffect(() => {
    if (!order) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [order]);

  // Al cambiar de paso, el foco pasa al contenido nuevo (teclado y lector de pantalla).
  const moved = useRef(false);
  const go = (s: OffStep) => {
    moved.current = true;
    setStep(s);
  };
  const focusOnMount = useCallback((el: HTMLDivElement | null) => {
    if (el && moved.current) {
      moved.current = false;
      el.focus({ preventScroll: true });
      if (el.getBoundingClientRect().top < 96) el.scrollIntoView({ block: "start" });
    }
  }, []);

  const rateText = useMemo(() => {
    if (!quote) return "";
    const perUnit = offRate(quote);
    return inverted ? `1 MXN = ${(1 / perUnit).toFixed(4)} ${quote.assetIn}` : `1 ${quote.assetIn} = ${formatos(lang).num(perUnit, 4)} MXN`;
  }, [quote, inverted, lang]);

  const checkClabe = async (value: string) => {
    const digits = value.replace(/[\s-]/g, "");
    const id = ++clabeReq.current;
    if (!/^\d{18}$/.test(digits)) {
      setClabeState("bad");
      setClabeMsg(/\D/.test(digits) ? tx.clabeSoloNumeros : tx.clabeDigitos(digits.length));
      return;
    }
    setClabeState("checking");
    try {
      const r = await fetch("/api/v1/verify/clabe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clabe: digits }),
      });
      const d = await r.json();
      if (id !== clabeReq.current) return;
      if (!r.ok) {
        setClabeState(r.status >= 500 || r.status === 429 ? "neterr" : "bad");
        setClabeMsg(apiTexto(lang, d?.error?.code ?? "", d?.error?.message, tx.clabeNoValidada));
        return;
      }
      if (d.ok && d.bank?.name) {
        setBank(d.bank.name);
        setClabeState("ok");
        setClabeMsg(tx.clabeValida(d.bank.name));
      } else if (!d.bank) {
        setClabeState("bad");
        setClabeMsg(tx.clabeSinBanco(digits.slice(0, 3)));
      } else {
        setClabeState("bad");
        setClabeMsg(tx.clabeDigito(d.bank.name));
      }
    } catch {
      if (id !== clabeReq.current) return;
      setClabeState("neterr");
      setClabeMsg(tx.clabeRed);
    }
  };

  const createOrder = () => {
    if (!quote || !fresh) return;
    setOrder({
      id: `ofr_test_${randId(8)}`,
      memo: `MGL-${randId(8, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789")}`,
      deadline: Date.now() + OFF_WINDOW_MIN * 60 * 1000,
      quote,
      clabe: clabe.replace(/[\s-]/g, ""),
      bank,
      holder: holder.trim().replace(/\s+/g, " "),
      ready: false,
      tracking: null,
    });
    setStatus("awaiting_deposit");
    go("enviar");
  };

  const simulate = () => setStatus("deposit_received");

  const reset = () => {
    setOrder(null);
    setStatus("awaiting_deposit");
    go("monto");
  };

  const stepIdx = OFF_STEPS.indexOf(step);
  const offSteps = OFF_STEPS.map((id) => ({ id, label: tx.steps[id] }));
  const deadlineLeft = order && now ? Math.max(0, Math.round((order.deadline - now) / 1000)) : OFF_WINDOW_MIN * 60;
  const expired = !!order && now > 0 && deadlineLeft === 0 && status === "awaiting_deposit";
  const statusIdx = OFF_TIMELINE_IDS.indexOf(status);
  const oq = order?.quote;

  const timelineDesc = (id: OffStatus): string => {
    if (!oq) return "";
    switch (id) {
      case "awaiting_deposit":
        return tx.descEsperando;
      case "deposit_received":
        return tx.descRecibida;
      case "converting":
        return oq.assetIn === "XLM" ? tx.descConvXlm : tx.descConvUsdc;
      case "sending":
        return tx.descEnviando(mxn(oq.amountOutMxn), order?.bank ?? "");
      case "completed":
        return tx.descCompletado;
    }
  };

  const primaryBtn =
    "inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0";

  return (
    <>
      <StepBar steps={offSteps} current={stepIdx} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step}
          ref={focusOnMount}
          tabIndex={-1}
          aria-label={tx.paso(stepIdx + 1, OFF_STEPS.length, offSteps[stepIdx].label)}
          initial={{ opacity: 0, x: 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -14 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="scroll-mt-28 p-5"
          // Contenedor que recibe el foco al cambiar de paso: sin anillo (el anillo global es para controles).
          style={{ outline: "none" }}
        >
          {step === "monto" && (
            <div>
              <label htmlFor="off-amount" className="text-sm font-medium text-ink">
                {tx.retiras}
              </label>
              <div
                className={`mt-2 flex items-center gap-2 rounded-xl border bg-surface-2 py-1 pl-4 pr-1.5 transition-colors focus-within:border-banana ${aErr || limitErr ? "border-danger" : "border-line"}`}
              >
                <input
                  id="off-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                  aria-invalid={!!aErr || limitErr}
                  aria-describedby="off-amount-msg"
                  className="tabular min-h-12 w-full min-w-0 bg-transparent font-mono text-2xl text-ink outline-none"
                />
                <div className="relative flex shrink-0 gap-1 rounded-lg bg-surface-3 p-1 [--pildora-radio:0.375rem]" role="radiogroup" aria-label={tx.activo}>
                  <Pildora indice={asset === "USDC" ? 0 : 1} className="bg-surface" />
                  {(["USDC", "XLM"] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      role="radio"
                      aria-checked={asset === a}
                      onClick={() => {
                        if (a !== asset) setRaw(String(OFF_CHIPS[a][1]));
                        setAsset(a);
                      }}
                      className={`relative min-h-11 cursor-pointer rounded-md px-3 font-mono text-[13px] transition-colors ${asset === a ? "bg-surface text-ink in-data-pildora:bg-transparent" : "text-muted hover:text-ink"}`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
              <p id="off-amount-msg" className={`mt-1.5 min-h-5 text-xs ${aErr || limitErr ? "text-danger" : "text-subtle"}`} aria-live="polite">
                {aErr || (limitErr ? err : null) || (raw.includes(",") ? `${fmtIn(amount, asset)} ${asset} · ` : "")}
                {!aErr &&
                  !limitErr &&
                  (quote && quote.assetIn === asset
                    ? tx.limites(fmtIn(quote.limits.minIn, asset), fmtIn(quote.limits.maxIn, asset), asset, mxn(MIN), mxn(MAX))
                    : tx.limitesBeta(mxn(MIN), mxn(MAX)))}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {OFF_CHIPS[asset].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRaw(String(c))}
                    aria-label={`${c} ${asset}`}
                    className={`min-h-11 cursor-pointer rounded-full border px-3.5 font-mono text-[13px] transition-colors ${
                      amount === c ? "border-banana bg-banana-soft text-banana-fg" : "border-line text-muted hover:text-ink"
                    }`}
                  >
                    {c.toLocaleString(loc)}
                  </button>
                ))}
              </div>

              <p className="mt-5 text-sm font-medium text-ink">{tx.recibesBanco}</p>
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
                <div className="min-w-0" aria-live="polite">
                  {fresh ? (
                    <motion.p
                      key={quote.amountOutMxn}
                      initial={{ opacity: 0.4 }}
                      animate={{ opacity: 1 }}
                      className={`tabular truncate font-mono text-2xl ${changed ? "text-banana-fg" : "text-ink"}`}
                    >
                      {num(quote.amountOutMxn)}
                    </motion.p>
                  ) : state === "loading" && !aErr ? (
                    <BananaDots label={tx.cotizando} />
                  ) : (
                    <p className="font-mono text-2xl text-subtle">—</p>
                  )}
                </div>
                <span className="shrink-0 font-mono text-sm text-muted">MXN · SPEI</span>
              </div>
              {changed && prevOut !== null && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-banana-fg">
                  <Info className="size-3.5 shrink-0" aria-hidden /> {tx.cambio(mxn(prevOut), mxn(quote!.amountOutMxn))}
                </p>
              )}

              {state === "error" && !aErr && !limitErr && (
                <div role="alert" className="mt-4 flex flex-wrap items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-ink">{err}</p>
                    <p className="text-muted">{tx.errorCausa}</p>
                  </div>
                  <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                    {tx.reintentar}
                  </button>
                </div>
              )}

              {fresh && (
                <div className="mt-4 rounded-xl border border-line p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setInverted((v) => !v)}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-mono text-muted hover:text-ink"
                      aria-label={tx.tipoCambioAria(rateText)}
                    >
                      {rateText} <ArrowDownUp className="size-3.5" aria-hidden />
                    </button>
                    <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                      {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                      {tx.precioValido} {mmss(Math.max(0, left))}
                    </span>
                  </div>
                  <dl className="mb-2 grid gap-1.5 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-muted">
                        {tx.valorDe(quote.assetIn)} <span className="font-mono text-xs text-subtle">· {fmtIn(quote.amountIn, quote.assetIn)}</span>
                      </dt>
                      <dd className="tabular font-mono text-ink">{mxn(quote.grossMxn)}</dd>
                    </div>
                  </dl>
                  <FeeRows
                    base={quote.grossMxn}
                    fees={quote.fees}
                    network={["<$0.01", tx.redPaga]}
                    extra={[[tx.envioSpei, mxn(0), tx.incluido]]}
                  />
                  <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-line pt-2 text-sm">
                    <span className="font-medium text-ink">{tx.recibes}</span>
                    <span className="tabular font-mono font-medium text-ink">{mxn(quote.amountOutMxn)}</span>
                  </div>
                  <p className="mt-3 text-xs text-subtle">
                    {tx.tipoCambio}: {fuente(quote.fx.source, lang)}
                    {quote.assetIn === "XLM" ? ` · XLM → USDC: ${quote.dex.source}` : ""}. {tx.precioReal}
                  </p>
                </div>
              )}

              <button type="button" disabled={!fresh || state === "loading"} onClick={() => go("destino")} className={`mt-5 ${primaryBtn}`}>
                {tx.continuar}
              </button>
            </div>
          )}

          {step === "destino" && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-4 py-3 text-xs">
                <span className="text-muted">
                  {tx.resumenRetiras} <span className="tabular font-mono text-ink">{fmtIn(amount, asset)} {asset}</span> → {tx.resumenRecibes}{" "}
                  <span className="tabular font-mono text-ink">{fresh ? mxn(quote.amountOutMxn) : "…"}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                  {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                  {fresh ? tx.precioValidoMin(mmss(Math.max(0, left))) : tx.actualizando}
                </span>
              </div>
              {state === "error" && (
                <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                  <TriangleAlert className="size-4 shrink-0 text-danger" aria-hidden />
                  <p className="min-w-0 flex-1 text-ink">{err}</p>
                  <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                    {tx.reintentar}
                  </button>
                </div>
              )}

              <label htmlFor="off-clabe" className="mt-5 block text-sm font-medium text-ink">
                {tx.clabeLabel}
              </label>
              <p className="mt-1 text-xs text-muted">{tx.clabeAyuda}</p>
              <input
                id="off-clabe"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                value={clabe}
                placeholder="002 010 07777777777 1"
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d\s-]/g, "");
                  setClabe(v);
                  const digits = v.replace(/[\s-]/g, "");
                  if (digits.length === 18) checkClabe(v);
                  else {
                    clabeReq.current++;
                    setClabeState("idle");
                  }
                }}
                onBlur={() => clabe.trim() && clabeState === "idle" && checkClabe(clabe)}
                aria-invalid={clabeState === "bad"}
                aria-describedby="off-clabe-msg"
                className={`tabular mt-2 min-h-12 w-full rounded-xl border bg-surface-2 px-4 font-mono text-[16px] text-ink outline-none transition-colors focus:border-banana ${
                  clabeState === "bad" ? "border-danger" : clabeState === "ok" ? "border-leaf" : "border-line"
                }`}
              />
              <div id="off-clabe-msg" className="mt-1.5 min-h-5 text-xs" aria-live="polite">
                {clabeState === "checking" && <BananaDots label={tx.validandoClabe} />}
                {clabeState === "ok" && (
                  <span className="inline-flex items-center gap-1.5 text-leaf-fg">
                    <Check className="size-3.5" aria-hidden /> {clabeMsg}
                  </span>
                )}
                {(clabeState === "bad" || clabeState === "neterr") && (
                  <span className="inline-flex items-start gap-1.5 text-danger">
                    <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {clabeMsg}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4">
                {clabeState === "neterr" && (
                  <button type="button" onClick={() => checkClabe(clabe)} className="min-h-11 cursor-pointer text-xs text-ink underline underline-offset-4">
                    {tx.reintentarValidacion}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setClabe(clabeGroups(EXAMPLE_CLABE));
                    checkClabe(EXAMPLE_CLABE);
                  }}
                  className="min-h-11 cursor-pointer text-xs text-muted underline-offset-4 hover:text-ink hover:underline"
                >
                  {tx.clabeEjemplo}
                </button>
              </div>

              <label htmlFor="off-holder" className="mt-3 block text-sm font-medium text-ink">
                {tx.titular}
              </label>
              <input
                id="off-holder"
                autoComplete="name"
                maxLength={80}
                value={holder}
                onChange={(e) => setHolder(e.target.value)}
                onBlur={() => setHolderTouched(true)}
                aria-invalid={holderTouched && !!hErr}
                aria-describedby="off-holder-msg"
                placeholder={tx.titularPlaceholder}
                className={`mt-2 min-h-12 w-full rounded-xl border bg-surface-2 px-4 text-[16px] text-ink outline-none transition-colors focus:border-banana ${
                  holderTouched && hErr ? "border-danger" : "border-line"
                }`}
              />
              <p id="off-holder-msg" className={`mt-1.5 min-h-5 text-xs ${holderTouched && hErr ? "text-danger" : "text-subtle"}`}>
                {holderTouched && hErr ? hErr : tx.titularAyuda}
              </p>

              <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
                <button
                  type="button"
                  onClick={() => go("monto")}
                  className="min-h-12 min-w-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink"
                  aria-label={tx.regresar}
                >
                  <ArrowLeft className="mx-auto size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={clabeState !== "ok" || !!hErr || !fresh || left <= 0}
                  onClick={() => {
                    setHolderTouched(true);
                    createOrder();
                  }}
                  className={primaryBtn}
                >
                  {tx.crearRetiro}
                </button>
              </div>
              {(clabeState !== "ok" || hErr) && (
                <p className="mt-2 text-xs text-subtle">{tx.faltan(clabeState !== "ok", !!hErr)}</p>
              )}
            </div>
          )}

          {step === "enviar" && order && oq && (
            <div>
              <div role="note" className="flex items-start gap-2.5 rounded-xl border border-banana/50 bg-banana-soft p-3 text-xs text-ink">
                <TriangleAlert className="mt-px size-4 shrink-0 text-banana-fg" aria-hidden />
                <p>
                  <strong className="block text-sm">{tx.simuladosTitulo}</strong>
                  {tx.simuladosTexto}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                <span className="text-muted">
                  {tx.enviaExactos(`${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn}`)}
                </span>
                <span className={`tabular font-mono ${expired ? "text-danger" : "text-subtle"}`}>
                  {expired ? tx.plazoVencido : tx.quedan(mmss(deadlineLeft))}
                </span>
              </div>
              <div className="mt-2 rounded-xl border border-line px-4">
                {!order.ready ? (
                  <div className="py-6">
                    <BananaDots label={tx.generando} />
                    <p className="mt-2 text-xs text-subtle">{tx.generando}…</p>
                  </div>
                ) : (
                  <>
                    <CopyRow
                      label={tx.direccion}
                      value={DEMO_DEPOSIT}
                      display={`${DEMO_DEPOSIT.slice(0, 6)}…${DEMO_DEPOSIT.slice(-6)}`}
                      hint={tx.direccionAyuda}
                      demo
                    />
                    <CopyRow label={tx.memo} value={order.memo} hint={tx.memoAyuda} demo />
                    <CopyRow
                      label={tx.montoExacto}
                      value={String(oq.amountIn)}
                      display={`${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn}`}
                      hint={oq.assetIn === "USDC" ? tx.montoUsdc : tx.montoXlm}
                      demo
                    />
                    <div className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-xs text-subtle">{tx.plazo}</p>
                        <p className="text-[15px] text-ink">
                          {OFF_WINDOW_MIN} min · {tx.hastaLas}{" "}
                          {new Date(order.deadline).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">{tx.plazoAyuda}</p>
                      </div>
                    </div>
                  </>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">
                {tx.recibiras} <span className="tabular font-mono text-ink">{mxn(oq.amountOutMxn)}</span> {tx.en} {order.bank} · CLABE{" "}
                <span className="font-mono">{clabeMasked(order.clabe)}</span> · {tx.folio} <span className="font-mono">{order.id}</span>
              </p>
              {expired && (
                <p role="alert" className="mt-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm text-ink">
                  {tx.vencido(OFF_WINDOW_MIN)}
                </p>
              )}
              <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
                <button type="button" disabled={!order.ready || expired} onClick={() => go("seguimiento")} className={primaryBtn}>
                  {tx.irSeguimiento}
                </button>
                <button type="button" onClick={reset} className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink">
                  {tx.cancelar}
                </button>
              </div>
            </div>
          )}

          {step === "seguimiento" && order && oq && (
            <div>
              {status === "completed" ? (
                <div className="flex items-start gap-3">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 18 }}
                    className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-fg"
                  >
                    <Check className="size-5" aria-hidden />
                  </motion.span>
                  <div>
                    <p className="text-h3 text-ink">{tx.completado}</p>
                    <p className="mt-0.5 text-sm text-muted">{tx.completadoTexto}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted">
                  {tx.folioMay} <span className="font-mono text-ink">{order.id}</span> · memo <span className="font-mono text-ink">{order.memo}</span>. {tx.simulacionTexto}
                </p>
              )}
              <p className="sr-only" aria-live="polite">
                {tx.estado} {tx.timeline[status]}
              </p>

              <ol className="relative mt-5 grid gap-4">
                <div aria-hidden className="absolute bottom-3 left-[11px] top-3 w-px bg-line" />
                {OFF_TIMELINE_IDS.map((id) => ({ id, t: tx.timeline[id] })).map((t, i) => {
                  const done = i < statusIdx || status === "completed";
                  const current = i === statusIdx && status !== "completed";
                  return (
                    <li key={t.id} className="relative flex gap-3" aria-current={current ? "step" : undefined}>
                      <span
                        className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface transition-colors ${
                          done ? "bg-leaf text-[#06210f]" : current ? "bg-banana text-banana-ink" : "bg-surface-3 text-subtle"
                        }`}
                      >
                        {done ? <Check className="size-3.5" aria-hidden /> : current ? <BananaSpinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                      </span>
                      <span className="min-w-0">
                        <span className={`block text-sm font-medium ${done || current ? "text-ink" : "text-subtle"}`}>
                          {t.t} <span className="font-mono text-[12px] font-normal text-subtle">{t.id}</span>
                        </span>
                        <span className="block text-xs text-muted">{timelineDesc(t.id)}</span>
                        {t.id === "sending" && order.tracking && (
                          <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-subtle">{tx.rastreo}</span>
                            <span className="break-all font-mono text-ink">{order.tracking}</span>
                            <SimBadge>{tx.simulada}</SimBadge>
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {status === "awaiting_deposit" && (
                <div className="mt-5">
                  <button type="button" onClick={simulate} className={primaryBtn}>
                    {tx.simularCripto}
                  </button>
                  <p className="mt-2 text-center text-xs text-subtle">{tx.simularAyuda}</p>
                </div>
              )}

              {status === "completed" && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-xl border border-line p-4">
                  <p className="mb-2 flex items-center justify-between gap-2 text-xs text-subtle">
                    <span>{tx.recibo}</span>
                    <SimBadge>{tx.reciboBadge}</SimBadge>
                  </p>
                  <dl className="grid grid-cols-[minmax(0,1fr)] gap-1.5 text-sm">
                    {(
                      [
                        [tx.filas.folio, order.id],
                        [tx.filas.enviaste, `${fmtIn(oq.amountIn, oq.assetIn)} ${oq.assetIn}`],
                        [tx.filas.precio, `1 ${oq.assetIn} = ${num(offRate(oq), 4)} MXN`],
                        [tx.filas.valor, mxn(oq.grossMxn)],
                        [tx.filas.comisiones, mxn(oq.fees.totalMxn)],
                        [tx.filas.recibiste, mxn(oq.amountOutMxn)],
                        [tx.filas.banco, order.bank],
                        [tx.filas.clabe, clabeMasked(order.clabe)],
                        [tx.filas.titular, order.holder],
                        [tx.filas.rastreo, `${order.tracking ?? "—"} (${tx.simuladaMin})`],
                        [tx.filas.hash, tx.simuladoMin],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3">
                        <dt className="shrink-0 text-muted">{k}</dt>
                        <dd className={`tabular min-w-0 text-right font-mono text-ink ${k === tx.filas.rastreo || k === tx.filas.folio ? "break-all" : "break-words"}`}>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </motion.div>
              )}

              {(status === "completed" || status === "awaiting_deposit") && (
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    if (status === "completed") toast({ tone: "info", title: tx.toastTitulo, body: tx.toastTexto });
                  }}
                  className="mt-3 min-h-12 w-full cursor-pointer rounded-xl border border-line px-5 text-sm font-medium text-ink hover:border-line-strong"
                >
                  {status === "completed" ? tx.otro : tx.cancelar}
                </button>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

/* ───────────────────────── Depósito: MXN → USDC/XLM ───────────────────────── */

const TIMELINE: Record<Lang, { id: Status; t: string; d: string }[]> = {
  en: [
    { id: "awaiting_deposit", t: "Waiting for your transfer", d: "Simulated SPEI: no pesos are transferred in the beta." },
    { id: "deposit_received", t: "Payment received (simulated)", d: "We mark the SPEI as received against the order's reference." },
    { id: "converting", t: "Converting", d: "If you receive USDC, it is really bought on the testnet DEX with test XLM; if you receive XLM, there is no conversion." },
    { id: "sending", t: "Sending to your wallet", d: "A real payment on the Stellar testnet; it confirms in one ledger (≈5 s)." },
    { id: "completed", t: "Done", d: "Confirmed on testnet, with a hash you can check in the explorer." },
  ],
  es: [
    { id: "awaiting_deposit", t: "Esperando tu transferencia", d: "SPEI simulado: en la beta no se transfieren pesos." },
    { id: "deposit_received", t: "Pago recibido (simulado)", d: "Marcamos el SPEI como recibido contra la referencia de la orden." },
    { id: "converting", t: "Convirtiendo", d: "Si recibes USDC, se compra de verdad en el DEX de testnet con XLM de prueba; si recibes XLM, no hay conversión." },
    { id: "sending", t: "Enviando a tu wallet", d: "Pago real en la testnet de Stellar; se confirma en un ledger (≈5 s)." },
    { id: "completed", t: "Listo", d: "Confirmado en testnet, con hash que puedes revisar en el explorador." },
  ],
};

/* Textos del depósito. El español es el de siempre; el inglés dice lo mismo. */
/** Pasos de una orden que procesa Etherfuse: no avisa cuándo convierte, así que no hay paso «Convirtiendo». */
const TIMELINE_EF: Record<Lang, { id: Status; t: string; d: string }[]> = {
  en: [
    { id: "awaiting_deposit", t: "Waiting for your transfer", d: "Simulated SPEI: no pesos are transferred in the sandbox." },
    { id: "deposit_received", t: "Payment received (simulated)", d: "The Etherfuse sandbox records the SPEI against this order." },
    { id: "sending", t: "Etherfuse is sending your USDC", d: "It converts the pesos and pays on the Stellar testnet. It usually takes about 2 minutes." },
    { id: "completed", t: "Done", d: "Delivered on testnet by Etherfuse, with a hash you can check in the explorer." },
  ],
  es: [
    { id: "awaiting_deposit", t: "Esperando tu transferencia", d: "SPEI simulado: en el sandbox no se transfieren pesos." },
    { id: "deposit_received", t: "Pago recibido (simulado)", d: "El sandbox de Etherfuse registra el SPEI contra esta orden." },
    { id: "sending", t: "Etherfuse está enviando tu USDC", d: "Convierte los pesos y paga en la testnet de Stellar. Suele tardar unos 2 minutos." },
    { id: "completed", t: "Listo", d: "Etherfuse lo entregó en testnet, con hash que puedes revisar en el explorador." },
  ],
};

/** Textos del depósito que cambian cuando la orden la procesa el sandbox de Etherfuse. */
const TXT_EF = {
  en: {
    limites: (min: string, max: string) => `Delivered by the Etherfuse sandbox · minimum ${min} · maximum ${max} MXN`,
    walletAyuda: "Testnet only. Etherfuse delivers to test wallets registered in its sandbox: create one here with one click, or paste one you already registered.",
    crearWallet: "Create my test wallet",
    pasos: {
      fund: "Creating and funding with Friendbot…",
      trustline: "Adding test USDC to the wallet…",
      register: "Registering it with Etherfuse…",
    } as Record<TestWalletStep, string>,
    fallas: {
      fund: "Friendbot didn't answer. Try again in a minute: we'll pick up where it stopped.",
      trustline: "We couldn't add USDC to the wallet on testnet. Try again: we'll pick up where it stopped.",
      register: "We couldn't register the wallet with Etherfuse. Try again: we'll pick up where it stopped.",
    } as Record<TestWalletStep, string>,
    cuentaLista: "Test wallet created, ready to receive test USDC and registered in the Etherfuse sandbox.",
    usarMonto: (m: string) => `Use ${m}`,
    speiTexto1: "This order lives in the Etherfuse sandbox: do not transfer. When you simulate the SPEI, Etherfuse's delivery",
    clabe: "CLABE · Etherfuse sandbox",
    clabeAyuda: "Sandbox data. Don't transfer.",
    referencia: "Numeric reference · Etherfuse sandbox",
    referenciaAyuda: "Etherfuse uses it to match the deposit to this order.",
    montoAyuda: "Etherfuse matches the deposit to your order by its reference and exact amount.",
    topes: "Etherfuse sends the test USDC to your wallet, usually about 2 minutes after the deposit.",
    listo: "Done: Etherfuse delivered your test USDC.",
    enviando: "SPEI simulated. We're letting the Etherfuse sandbox know.",
    esperaTitulo: "Etherfuse is sending your USDC",
    esperaTexto: "It usually takes about 2 minutes. You can keep this page open: it updates on its own.",
    transcurrido: (t: string) => `${t} since the deposit`,
    atorada: "Etherfuse hasn't finished yet.",
    atoradaTexto: "It's taking longer than usual. Checking again is safe: the deposit is never repeated.",
    cerrada: {
      expired: "The order expired or was canceled before the deposit. Create a new one.",
      failed: "Etherfuse couldn't complete the order. Create a new one.",
      refunded: "The order ended without a delivery and Etherfuse returned the simulated deposit. Create a new one.",
    } as Record<string, string>,
    reciboBadge: "Simulated SPEI · delivered by Etherfuse on testnet",
    ordenEf: "Etherfuse order",
    pie: "Test mode · testnet. The quote, the order and the USDC delivery come from the Etherfuse sandbox (test assets, no value). SPEI: simulated. No real money moves.",
  },
  es: {
    limites: (min: string, max: string) => `Lo entrega el sandbox de Etherfuse · mínimo ${min} · máximo ${max} MXN`,
    walletAyuda: "Solo testnet. Etherfuse entrega a wallets de prueba registradas en su sandbox: crea una aquí con un clic, o pega una que ya registraste.",
    crearWallet: "Crear mi wallet de prueba",
    pasos: {
      fund: "Creando y fondeando con Friendbot…",
      trustline: "Agregando USDC de prueba a la wallet…",
      register: "Registrándola en Etherfuse…",
    } as Record<TestWalletStep, string>,
    fallas: {
      fund: "Friendbot no respondió. Intenta en un minuto: seguimos donde se quedó.",
      trustline: "No pudimos agregarle USDC a la wallet en testnet. Intenta de nuevo: seguimos donde se quedó.",
      register: "No pudimos registrar la wallet en Etherfuse. Intenta de nuevo: seguimos donde se quedó.",
    } as Record<TestWalletStep, string>,
    cuentaLista: "Wallet de prueba creada, lista para recibir USDC de prueba y registrada en el sandbox de Etherfuse.",
    usarMonto: (m: string) => `Usar ${m}`,
    speiTexto1: "Esta orden vive en el sandbox de Etherfuse: no transfieras. Al simular el SPEI, la entrega de Etherfuse",
    clabe: "CLABE · sandbox de Etherfuse",
    clabeAyuda: "Datos de prueba. No transfieras.",
    referencia: "Referencia numérica · sandbox de Etherfuse",
    referenciaAyuda: "Con ella Etherfuse asocia el depósito a esta orden.",
    montoAyuda: "Etherfuse reconoce el depósito por la referencia y el monto exacto.",
    topes: "Etherfuse manda el USDC de prueba a tu wallet, por lo común unos 2 minutos después del depósito.",
    listo: "Listo: Etherfuse entregó tu USDC de prueba.",
    enviando: "SPEI simulado. Le estamos avisando al sandbox de Etherfuse.",
    esperaTitulo: "Etherfuse está enviando tu USDC",
    esperaTexto: "Suele tardar unos 2 minutos. Puedes dejar esta página abierta: se actualiza sola.",
    transcurrido: (t: string) => `${t} desde el depósito`,
    atorada: "Etherfuse todavía no termina.",
    atoradaTexto: "Está tardando más de lo normal. Volver a consultar es seguro: el depósito nunca se repite.",
    cerrada: {
      expired: "La orden venció o se canceló antes del depósito. Crea una nueva.",
      failed: "Etherfuse no pudo completar la orden. Crea una nueva.",
      refunded: "La orden terminó sin entrega y Etherfuse devolvió el depósito simulado. Crea una nueva.",
    } as Record<string, string>,
    reciboBadge: "SPEI simulado · entrega de Etherfuse en testnet",
    ordenEf: "Orden en Etherfuse",
    pie: "Modo prueba · testnet. La cotización, la orden y la entrega del USDC son del sandbox de Etherfuse (activos de prueba, sin valor). SPEI: simulado. No se mueve dinero real.",
  },
};

const TXT_ON = {
  en: {
    steps: { monto: "Amount", destino: "Destination", pagar: "Pay", seguimiento: "Tracking" } as Record<Step, string>,
    pasos: "Steps",
    paso: (i: number, n: number, l: string) => `Step ${i} of ${n}: ${l}`,
    servidor: (n: number) => `The server responded ${n}.`,
    addrFormato: "A Stellar account starts with G and has 56 characters.",
    addrChecksum: "The address checksum doesn't match. Make sure it's complete.",
    addrContrato: "It's a valid contract, but the test settlement on testnet only reaches G… accounts for now.",
    addrNoExiste: "The address is valid, but that account doesn't exist on testnet. Fund it with Friendbot on the Status page (testnet section).",
    addrOk: "Active account on testnet.",
    addrRed: "We couldn't reach the network. Check your connection and try again.",
    crearError: "We couldn't create the order.",
    crearRed: "We couldn't create the order. Check your connection and try again.",
    estadoError: "We couldn't check the order status.",
    envioError: "We couldn't complete the transfer on testnet.",
    direccion: "Ramp direction",
    depositar: "Deposit pesos",
    retirar: "Withdraw to your bank",
    depositas: "You deposit",
    limites: (min: string, max: string) => `Minimum ${min} · maximum ${max} MXN per order in the beta`,
    recibes: "You receive",
    cotizando: "Getting a quote",
    activo: "Asset to receive",
    cambio: (antes: string, ahora: string, a: string) => `The price changed: was ${antes}, now ${ahora} ${a}.`,
    errorCausa: "It may be the exchange-rate source. Try again in a few seconds.",
    reintentar: "Retry",
    invertir: (r: string) => `${r}. Invert`,
    precioValido: "Price valid for",
    tipoCambio: "Exchange rate",
    informativo: "Informational in the beta.",
    continuar: "Continue",
    wallet: "Receiving Stellar wallet",
    walletAyuda: "Testnet. Paste a G… account and we check it against the network: the real test payment lands there.",
    revisando: "Checking on testnet",
    noTienes: "Don't have one?",
    crearWallet: "Create a testnet account here",
    creandoCuenta: "Creating and funding with Friendbot…",
    cuentaLista: "Testnet account created and funded with test XLM by Friendbot. It has no USDC trustline, so this order settles in test XLM.",
    cuentaSecreta: "Its secret key exists only in this browser and is never sent to us. It is lost if you reload the page: save it if you want to use the account later (testnet only, no value):",
    secretaLabel: "Secret key (testnet)",
    cuentaError: "Friendbot didn't answer. Try again in a minute or paste a G… account of yours.",
    regresar: "Back to amount",
    creando: "Creating order…",
    crearOrden: "Create test order",
    revisarDireccion: "Check address",
    speiSimulado: "Simulated SPEI.",
    speiTexto1: "The CLABE and the reference are for demo only: do not transfer. When you simulate the SPEI, the settlement",
    speiReal: "is real",
    speiTexto2: "on the Stellar testnet, with test assets that have no value.",
    paga: (m: string) => `Pay exactly ${m} via SPEI`,
    quedan: (t: string) => `${t} left`,
    clabe: "CLABE · simulated",
    clabeAyuda: "Demo CLABE: bank 999 doesn't exist and the check digit is wrong on purpose, so no bank accepts it. Don't transfer.",
    referencia: "Numeric reference · simulated",
    referenciaAyuda: "Demo reference. In production it would go in your bank's “Referencia numérica” (numeric reference) field.",
    montoExacto: "Exact amount",
    montoAyuda: "SPEI is simulated in this beta. In production, if a different amount arrives, we'll send it back.",
    cotizado: "Quoted",
    folio: "ID",
    topes: "On testnet we send up to 25 test USDC or 50 test XLM per order: test USDC only if your account has a trustline to Circle's USDC; otherwise, test XLM.",
    simular: "Simulate SPEI received",
    cancelar: "Cancel order",
    vencida: "The order expired. Cancel it and create a new one.",
    retomando: "Resuming your order",
    estado: "Status:",
    listo: "Done: the payment reached your testnet wallet.",
    listoTexto: "The SPEI was simulated; the payment on the Stellar testnet is real and you can verify it.",
    reintentarSeguro: "Retrying is safe: if the payment already went out, we show you the same hash.",
    sinConfirmar: "The testnet network hasn't confirmed the payment yet.",
    sinConfirmarTexto: (n: number) =>
      `We checked ${n} times without seeing the confirmation. Retrying is safe: if the payment already went out, we show you the same hash and it is never paid twice.`,
    confirmando: "Confirming on the network…",
    intento: (a: number, n: number) => `(attempt ${a} of ${n})`,
    horizon: "Testnet Horizon doesn't show the payment yet. You don't need to do anything: it won't be paid twice.",
    nuevaConsulta: (sg: number) => `Checking again in ${sg} s.`,
    consultando: "Checking…",
    enviando: "SPEI simulated. The server is now sending a real payment on the Stellar testnet; the timeline moves with what the network confirms.",
    recibo: "Receipt",
    reciboBadge: "Simulated SPEI · real testnet settlement",
    filas: {
      folio: "Order ID",
      pagaste: "You paid (simulated)",
      comisiones: "Fees",
      cotizado: "Quoted",
      recibiste: "You received (test)",
    },
    hash: "Stellar hash",
    verTx: "View the transaction on stellar.expert (opens in a new tab)",
    todas: "All test settlements are at",
    toastTitulo: "New order",
    toastTexto: "We requested a fresh quote.",
    otra: "Make another order",
    pieOn: "Test mode · testnet. Etherfuse doesn't take part in this order: SPEI is simulated and our own testnet account pays, with test assets that have no value. No real money moves.",
    pieOff: "Test mode · testnet. Quote and CLABE: real. Crypto transfer, SPEI and settlement: simulated. No real money moves.",
  },
  es: {
    steps: { monto: "Monto", destino: "Destino", pagar: "Pagar", seguimiento: "Seguimiento" } as Record<Step, string>,
    pasos: "Pasos",
    paso: (i: number, n: number, l: string) => `Paso ${i} de ${n}: ${l}`,
    servidor: (n: number) => `El servidor respondió ${n}.`,
    addrFormato: "Una cuenta de Stellar empieza con G y tiene 56 caracteres.",
    addrChecksum: "La suma de verificación de la dirección no coincide. Revisa que esté completa.",
    addrContrato: "Es un contrato válido, pero la liquidación de prueba en testnet por ahora solo llega a cuentas G….",
    addrNoExiste: "La dirección es válida, pero esa cuenta no existe en testnet. Fondéala con Friendbot en la página Estado (sección de testnet).",
    addrOk: "Cuenta activa en testnet.",
    addrRed: "No pudimos consultar la red. Revisa tu conexión e intenta de nuevo.",
    crearError: "No pudimos crear la orden.",
    crearRed: "No pudimos crear la orden. Revisa tu conexión e intenta de nuevo.",
    estadoError: "No pudimos consultar el estado de la orden.",
    envioError: "No pudimos completar el envío en testnet.",
    direccion: "Dirección de la rampa",
    depositar: "Depositar pesos",
    retirar: "Retirar a tu banco",
    depositas: "Depositas",
    limites: (min: string, max: string) => `Mínimo ${min} · máximo ${max} MXN por orden en la beta`,
    recibes: "Recibes",
    cotizando: "Cotizando",
    activo: "Activo a recibir",
    cambio: (antes: string, ahora: string, a: string) => `El precio cambió: antes ${antes}, ahora ${ahora} ${a}.`,
    errorCausa: "Puede ser la fuente de tipo de cambio. Reintenta en unos segundos.",
    reintentar: "Reintentar",
    invertir: (r: string) => `${r}. Invertir`,
    precioValido: "Precio válido",
    tipoCambio: "Tipo de cambio",
    informativo: "Informativo en la beta.",
    continuar: "Continuar",
    wallet: "Wallet de Stellar que recibe",
    walletAyuda: "Testnet. Pega una cuenta G… y la revisamos contra la red: ahí llega el pago real de prueba.",
    revisando: "Revisando en testnet",
    noTienes: "¿No tienes una?",
    crearWallet: "Crea una cuenta de testnet aquí",
    creandoCuenta: "Creando y fondeando con Friendbot…",
    cuentaLista: "Cuenta de testnet creada y fondeada con XLM de prueba por Friendbot. No tiene trustline a USDC, así que esta orden se liquida en XLM de prueba.",
    cuentaSecreta: "Su llave secreta solo existe en este navegador y nunca nos llega. Se pierde si recargas la página: guárdala si quieres usar la cuenta después (solo testnet, sin valor):",
    secretaLabel: "Llave secreta (testnet)",
    cuentaError: "Friendbot no respondió. Intenta en un minuto o pega una cuenta G… tuya.",
    regresar: "Regresar al monto",
    creando: "Creando orden…",
    crearOrden: "Crear orden de prueba",
    revisarDireccion: "Revisar dirección",
    speiSimulado: "SPEI simulado.",
    speiTexto1: "La CLABE y la referencia son de demostración: no transfieras. Al simular el SPEI, la liquidación",
    speiReal: "sí es real",
    speiTexto2: "en la testnet de Stellar, con activos de prueba sin valor.",
    paga: (m: string) => `Paga ${m} exactos por SPEI`,
    quedan: (t: string) => `quedan ${t}`,
    clabe: "CLABE · simulada",
    clabeAyuda: "CLABE de demostración: el banco 999 no existe y el dígito verificador está mal a propósito, así que ningún banco la acepta. No transfieras.",
    referencia: "Referencia numérica · simulada",
    referenciaAyuda: "Referencia de demostración. En producción iría en el campo «Referencia numérica» de tu banco.",
    montoExacto: "Monto exacto",
    montoAyuda: "En esta beta el SPEI es simulado. En producción, si llega otra cantidad, te la regresaremos.",
    cotizado: "Cotizado",
    folio: "folio",
    topes: "En testnet enviamos hasta 25 USDC o 50 XLM de prueba por orden: USDC de prueba solo si tu cuenta tiene trustline al USDC de Circle; si no, XLM de prueba.",
    simular: "Simular SPEI recibido",
    cancelar: "Cancelar orden",
    vencida: "La orden venció. Cancélala y crea una nueva.",
    retomando: "Retomando tu orden",
    estado: "Estado:",
    listo: "Listo: el pago llegó a tu wallet de testnet.",
    listoTexto: "El SPEI fue simulado; el pago en Stellar testnet es real y lo puedes verificar.",
    reintentarSeguro: "Reintentar es seguro: si el pago ya salió, te mostramos el mismo hash.",
    sinConfirmar: "La red de testnet todavía no confirma el pago.",
    sinConfirmarTexto: (n: number) =>
      `Consultamos ${n} veces sin ver la confirmación. Reintentar es seguro: si el pago ya salió, te mostramos el mismo hash y nunca se paga dos veces.`,
    confirmando: "Confirmando en la red…",
    intento: (a: number, n: number) => `(intento ${a} de ${n})`,
    horizon: "Horizon de testnet aún no muestra el pago. No hace falta que hagas nada: no se pagará dos veces.",
    nuevaConsulta: (sg: number) => `Nueva consulta en ${sg} s.`,
    consultando: "Consultando…",
    enviando: "SPEI simulado. Ahora el servidor envía un pago real en la testnet de Stellar; la línea avanza con lo que confirma la red.",
    recibo: "Recibo",
    reciboBadge: "SPEI simulado · liquidación real en testnet",
    filas: {
      folio: "Folio",
      pagaste: "Pagaste (simulado)",
      comisiones: "Comisiones",
      cotizado: "Cotizado",
      recibiste: "Recibiste (prueba)",
    },
    hash: "Hash de Stellar",
    verTx: "Ver la transacción en stellar.expert (se abre en otra pestaña)",
    todas: "Todas las liquidaciones de prueba están en",
    toastTitulo: "Nueva orden",
    toastTexto: "Pedimos una cotización nueva.",
    otra: "Hacer otra orden",
    pieOn: "Modo prueba · testnet. Etherfuse no participa en esta orden: el SPEI es simulado y paga nuestra cuenta de testnet, con activos de prueba sin valor. No se mueve dinero real.",
    pieOff: "Modo prueba · testnet. Cotización y CLABE: reales. Envío de cripto, SPEI y liquidación: simulados. No se mueve dinero real.",
  },
};

/** Orden creada en /api/v1/ramp/orders. */
type RampOrder = {
  id: string;
  token: string;
  /** Id de la orden en Etherfuse; null si la liquida nuestra cuenta de testnet. */
  etherfuseId: string | null;
  /** Etherfuse puede no dar CLABE ni referencia: en ese caso no se muestran. */
  clabe: string | null;
  ref: string | null;
  memo: string;
  deadline: number;
  amountMxn: number;
  feesMxn: number;
  asset: Asset;
  amountOut: number;
  dest: string;
};
type VistaOrden = Pick<RampOrder, "id" | "memo" | "amountMxn" | "feesMxn" | "asset" | "amountOut"> & {
  payment: Record<"clabe" | "reference", string | null>;
  expiresAt: string;
  destination: string;
  /** Solo en una orden de Etherfuse. */
  providerOrderId?: string;
};
/** La respuesta de la API (al crear o al consultar) como la usa el widget. */
const ordenDe = (d: VistaOrden, token: string): RampOrder => ({
  id: d.id,
  token,
  etherfuseId: d.providerOrderId ?? null,
  clabe: d.payment.clabe,
  ref: d.payment.reference,
  memo: d.memo,
  deadline: new Date(d.expiresAt).getTime(),
  amountMxn: d.amountMxn,
  feesMxn: d.feesMxn,
  asset: d.asset,
  amountOut: d.amountOut,
  dest: d.destination,
});
/** Con el depósito hecho, Etherfuse tarda unos segundos en dejar de mostrar la orden como recién creada. */
const pasoEtherfuse = (d: { providerStatus?: string }): Status => (d.providerStatus === "created" ? "deposit_received" : "sending");
/** Liquidación real en testnet que devuelve la API. */
type Settled = { asset: Asset; amount: string; hash: string; ledger: number | null; memo?: string; explorerUrl: string; note: string };

/* «Confirmando en la red…»: si el servidor responde 503 settlement_pending u horizon_lagging, el pago pudo salir (o Horizon
   va atrasado y no podemos descartarlo). No es un error: consultamos GET /ramp/orders/{id} con espera creciente, nunca
   antes de lo que pide Retry-After, hasta ver completed. Si sigue en awaiting_deposit y el GET dice que todavía se acepta
   el depósito (depositAccepted !== false), volvemos a simular (idempotente con la cuenta marcador: nunca paga dos
   veces). Pasado el plazo (depositAccepted: false) solo seguimos consultando: otra instancia respondería 410 aunque el
   pago todavía pueda aparecer. Con «expired» (definitivo) paramos. Con un límite de intentos y, al final, Reintentar. */
const CONFIRM_MAX_ATTEMPTS = 6;
const CONFIRM_RESIMULATE_MAX = 2;
const CONFIRM_BASE_MS = 2_000;
const CONFIRM_CAP_MS = 60_000;
/* Orden de Etherfuse: entrega por su cuenta (unos 2 min), así que se consulta a ritmo fijo hasta que termina. */
const EF_POLL_MS = 6_000;
const EF_FOLLOW_MS = 6 * 60_000;
/** Consultas seguidas sin ver el depósito antes de volver a avisarlo (es idempotente en el servidor). */
const EF_LOST_DEPOSIT_POLLS = 5;
/** Otro monto que probar cuando alguien ya ocupa este: un peso menos, sin salirse de los límites. */
const otroMonto = (m: number) => (m - 1 >= MIN ? Math.round((m - 1) * 100) / 100 : m + 10);
/** Un Retry-After absurdo no deja la pantalla esperando más de 2 min. */
const RETRY_AFTER_CAP_MS = 120_000;

/** Retry-After en ms (segundos o fecha HTTP); null si no viene o no se entiende. */
function retryAfterMs(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  const ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now;
  return Number.isFinite(ms) ? Math.min(Math.max(0, ms), RETRY_AFTER_CAP_MS) : null;
}

/** Espera antes del intento n (0, 1, 2…): 2 s, 4 s, 8 s… hasta 60 s, y nunca menos que Retry-After. */
function confirmDelay(attempt: number, retryAfter: number | null): number {
  return Math.max(Math.min(CONFIRM_CAP_MS, CONFIRM_BASE_MS * 2 ** attempt), retryAfter ?? 0);
}

/** Código, mensaje y Retry-After de una respuesta de error de la API: en español su mensaje; en inglés el nuestro según el código. */
async function apiFailure(r: Response, fallback: string, lang: Lang): Promise<{ code: string; message: string; retryAfter: number | null }> {
  let code = "";
  let message = "";
  try {
    const d = await r.json();
    if (typeof d?.error?.code === "string") code = d.error.code;
    if (typeof d?.error?.message === "string") message = d.error.message;
  } catch {
    /* sin cuerpo */
  }
  return {
    code,
    message: apiTexto(lang, code, message, r.status >= 500 ? `${fallback} ${TXT_ON[lang].servidor(r.status)}` : fallback),
    retryAfter: retryAfterMs(r.headers.get("Retry-After")),
  };
}

/** `etherfuse`: este servidor tiene la llave de su sandbox, y los depósitos a USDC se procesan allá. */
export function RampWidget({ etherfuse = false }: { etherfuse?: boolean }) {
  const toast = useToast();
  const lang = useLang();
  const aRuta = useRuta();
  const tx = TXT_ON[lang];
  const te = TXT_EF[lang];
  const { loc, mxn, num, fmtStellar } = formatos(lang);
  const [mode, setModeState] = useState<"on" | "off">("on");
  // Al cambiar de pestaña a mano, la URL refleja el modo (sin agregar historial), así un enlace a #retirar siempre dispara hashchange.
  const setMode = (m: "on" | "off") => {
    setModeState(m);
    const url = m === "off" ? "#retirar" : `${window.location.pathname}${window.location.search}`;
    if ((m === "off") !== (window.location.hash === "#retirar")) window.history.replaceState(window.history.state, "", url);
  };
  // /rampas#retirar abre directo la pestaña de retiro.
  useEffect(() => {
    const sync = () => {
      if (window.location.hash === "#retirar") setModeState("off");
      else if (window.location.hash === "#depositar") setModeState("on");
    };
    const first = setTimeout(sync, 0);
    window.addEventListener("hashchange", sync);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  const [step, setStepState] = useState<Step>("monto");
  // Igual que en el retiro: al cambiar de paso el foco pasa al contenido nuevo (el botón pulsado desaparece).
  const stepMoved = useRef(false);
  const setStep = (s: Step) => {
    stepMoved.current = true;
    setStepState(s);
  };
  const focusStep = useCallback((el: HTMLDivElement | null) => {
    if (el && stepMoved.current) {
      stepMoved.current = false;
      el.focus({ preventScroll: true });
      if (el.getBoundingClientRect().top < 96) el.scrollIntoView({ block: "start" });
    }
  }, []);
  const [raw, setRaw] = useState(etherfuse ? "200" : "500");
  const [asset, setAsset] = useState<Asset>("USDC");
  const [inverted, setInverted] = useState(false);
  /** Lo que se está armando lo procesará Etherfuse. Una orden ya creada lo dice en `order.etherfuseId`. */
  const viaEf = etherfuse && asset === "USDC";
  const aErr = amountError(raw, lang, viaEf);
  const amount = montoNum(raw);
  const { quote, prevOut, state, err, left, reload } = useQuote<Quote>(
    `amount=${amount}&to=${asset}${viaEf ? "&provider=etherfuse_sandbox" : ""}`,
    !aErr && mode === "on" && step === "monto",
    lang,
  );
  // La cotización corresponde al monto y activo que se ven (no a una anterior que sigue en pantalla mientras llega la nueva).
  const quoteFresh = !!quote && quote.to === asset && Math.abs(quote.amountMxn - amount) < 0.005;

  const [addr, setAddr] = useState("");
  const [addrState, setAddrState] = useState<"idle" | "checking" | "ok" | "bad">("idle");
  /* Cuenta de testnet creada aquí mismo (antes el enlace mandaba a /estado y se perdía la orden). La llave secreta
     vive solo en este estado del navegador: no se manda a nuestro servidor, solo la pública va a Friendbot. */
  const [nueva, setNueva] = useState<{ fase: "idle" | "creando" | "lista" | "error"; paso?: TestWalletStep; error?: string; publica?: string; secreta?: string; usdc?: boolean }>({ fase: "idle" });
  /** La misma wallet en los reintentos y al cambiar de activo: no deja cuentas a medias. */
  const testWallet = useRef<TestWallet | null>(null);
  /** Cada revisión lleva su número: una respuesta vieja no pisa la de la dirección actual. */
  const addrReq = useRef(0);
  const [addrMsg, setAddrMsg] = useState("");

  const [order, setOrder] = useState<RampOrder | null>(null);
  const [creating, setCreating] = useState(false);
  /** Consultando la orden que quedó guardada antes de recargar. */
  const [retomando, setRetomando] = useState(false);
  const [createErr, setCreateErr] = useState("");
  /** Monto que proponemos si el elegido ya está ocupado en Etherfuse. */
  const [montoLibre, setMontoLibre] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>("awaiting_deposit");
  const [settled, setSettled] = useState<Settled | null>(null);
  const [settleErr, setSettleErr] = useState("");
  /** Idempotency-Key de la orden que se está pidiendo: si la respuesta se pierde, reintentar lo mismo no crea otra. */
  const intento = useRef<{ body: string; key: string } | null>(null);
  const settling = useRef(false);
  /** Mientras confirmamos en la red: intento actual y cuándo sale la siguiente consulta (para la cuenta regresiva). */
  const [confirming, setConfirming] = useState<{ attempt: number; nextAt: number } | null>(null);
  /** Se acabaron los intentos sin ver completed: mostramos Reintentar. */
  const [confirmStuck, setConfirmStuck] = useState(false);
  /** La orden de Etherfuse terminó sin entrega: reintentar no sirve, hay que crear otra. */
  const [cerrada, setCerrada] = useState(false);
  /** Cuándo se simuló el depósito (para mostrar cuánto lleva la espera de Etherfuse). */
  const [depositoEn, setDepositoEn] = useState(0);
  /** Cada confirmación lleva su número; al cancelar (nueva orden, desmontar) las anteriores se detienen solas. */
  const confirmRun = useRef(0);
  const [now, setNow] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** Orden cuya confirmación está corriendo; si la página se oculta a media confirmación, se reanuda al volver. */
  const enConfirmacion = useRef<RampOrder | null>(null);
  const reanudar = useRef<RampOrder | null>(null);
  useEffect(() => {
    if (!order) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [order]);

  const changed = quote && prevOut !== null && Math.abs(quote.amountOut - prevOut) / prevOut > 0.005;
  const rateText = useMemo(() => {
    if (!quote) return "";
    const perUsdc = quote.fx.usdMxn;
    const { num: n } = formatos(lang);
    if (asset === "USDC") return inverted ? `1 MXN = ${(1 / perUsdc).toFixed(4)} USDC` : `1 USDC = ${n(perUsdc, 4)} MXN`;
    const perXlm = perUsdc / (quote.dex?.xlmPerUsdc ?? 1);
    return inverted ? `1 MXN = ${(1 / perXlm).toFixed(4)} XLM` : `1 XLM = ${n(perXlm, 4)} MXN`;
  }, [quote, asset, inverted, lang]);

  const crearCuenta = async () => {
    const usdc = viaEf;
    setNueva({ fase: "creando", paso: "fund" });
    try {
      const w = (testWallet.current ??= await newTestWallet());
      if (usdc) await prepareForEtherfuse(w, (paso) => setNueva({ fase: "creando", paso }));
      else await fundTestWallet(w);
      setAddr(w.publicKey);
      setNueva({ fase: "lista", publica: w.publicKey, secreta: w.secret, usdc: w.registered });
      setCreateErr("");
      void checkAddr(w.publicKey);
    } catch (e) {
      const paso = e instanceof TestWalletError ? e.step : "fund";
      const falla = usdc ? te.fallas[paso] : tx.cuentaError;
      const r = e instanceof TestWalletError ? e.response : undefined;
      setNueva({ fase: "error", error: r ? (await apiFailure(r, falla, lang)).message : falla });
    }
  };

  const checkAddr = async (value: string = addr) => {
    const a = value.trim().toUpperCase();
    const id = ++addrReq.current;
    if (!/^[GC][A-Z2-7]{55}$/.test(a)) {
      setAddrState("bad");
      setAddrMsg(tx.addrFormato);
      return;
    }
    setAddrState("checking");
    try {
      const r = await fetch("/api/v1/verify/stellar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: a, network: "testnet" }),
      });
      const d = await r.json();
      if (id !== addrReq.current) return;
      if (!r.ok || !d.valid) {
        setAddrState("bad");
        setAddrMsg(apiTexto(lang, d?.error?.code ?? "", d?.error?.message, tx.addrChecksum));
      } else if (d.kind === "C") {
        setAddrState("bad");
        setAddrMsg(tx.addrContrato);
      } else if (d.kind === "G" && d.exists === false) {
        setAddrState("bad");
        setAddrMsg(tx.addrNoExiste);
      } else {
        setAddrState("ok");
        setAddrMsg(tx.addrOk);
      }
    } catch {
      if (id !== addrReq.current) return;
      setAddrState("bad");
      setAddrMsg(tx.addrRed);
    }
  };

  const createOrder = async (amountMxn = quote?.amountMxn) => {
    if (!quote || !amountMxn || creating) return;
    setCreating(true);
    setCreateErr("");
    setMontoLibre(null);
    try {
      const body = JSON.stringify({
        amountMxn,
        asset: quote.to,
        destination: addr.trim().toUpperCase(),
        // Explícito: sin provider, un USDC siempre va a Etherfuse, y un servidor sin su llave lo rechaza.
        provider: viaEf ? "etherfuse_sandbox" : "self_test",
      });
      // getRandomValues y no randomUUID, que solo existe en https o localhost.
      if (intento.current?.body !== body) {
        intento.current = { body, key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("") };
      }
      const r = await fetch("/api/v1/ramp/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": intento.current.key },
        body,
      });
      if (!r.ok) {
        const f = await apiFailure(r, tx.crearError, lang);
        setCreateErr(f.message);
        if (f.code === "amount_in_use") setMontoLibre(otroMonto(amountMxn));
        return;
      }
      const d = await r.json();
      intento.current = null;
      const o = ordenDe(d, d.token);
      setOrder(o);
      guardarOrden(o);
      setSettled(null);
      setSettleErr("");
      setCerrada(false);
      setStatus("awaiting_deposit");
      setStep("pagar");
    } catch {
      setCreateErr(tx.crearRed);
    } finally {
      setCreating(false);
    }
  };

  const finish = (d: { settlement: Settled }) => {
    setSettled({
      asset: d.settlement.asset,
      amount: d.settlement.amount,
      hash: d.settlement.hash,
      ledger: d.settlement.ledger,
      memo: d.settlement.memo,
      explorerUrl: d.settlement.explorerUrl,
      note: d.settlement.note,
    });
    setStatus("completed");
    borrarOrden();
  };

  const statusUrl = (o: RampOrder) => `/api/v1/ramp/orders/${o.id}?token=${encodeURIComponent(o.token)}`;
  const postSimulate = (o: RampOrder) =>
    fetch(`/api/v1/ramp/orders/${o.id}/simulate-deposit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: o.token }),
    });

  /** Espera cancelable: resuelve false si mientras tanto empezó otra confirmación o se canceló la orden. */
  const waitFor = (ms: number, run: number) =>
    new Promise<boolean>((resolve) => {
      timers.current.push(setTimeout(() => resolve(confirmRun.current === run), ms));
    });

  /** «Confirmando en la red…»: GET del estado con espera creciente (respetando Retry-After) hasta completed. */
  const confirm = async (o: RampOrder, firstRetryAfter: number | null) => {
    const run = ++confirmRun.current;
    enConfirmacion.current = o;
    try {
      await (o.etherfuseId ? seguirEtherfuse(o, run) : confirmar(o, firstRetryAfter, run));
    } finally {
      // Si la cortó una navegación (run viejo), se queda marcada para reanudarse al volver.
      if (confirmRun.current === run) enConfirmacion.current = null;
    }
  };
  /** Orden de Etherfuse con el depósito avisado: consulta a ritmo fijo hasta el hash o hasta que termine sin entrega. */
  const seguirEtherfuse = async (o: RampOrder, run: number) => {
    const live = () => confirmRun.current === run;
    const until = Date.now() + EF_FOLLOW_MS;
    let delay = EF_POLL_MS;
    let sinDeposito = 0;
    setSettleErr("");
    setConfirmStuck(false);
    for (let attempt = 1; Date.now() < until; attempt++) {
      setConfirming({ attempt, nextAt: Date.now() + delay });
      if (!(await waitFor(delay, run))) return;
      delay = EF_POLL_MS;
      let r: Response;
      try {
        r = await fetch(statusUrl(o), { cache: "no-store" });
      } catch {
        if (!live()) return;
        continue; // sin red: probamos en la siguiente vuelta
      }
      if (!live()) return;
      if (!r.ok) {
        const f = await apiFailure(r, tx.estadoError, lang);
        if (!live()) return;
        if (r.status !== 429 && r.status < 500) {
          setConfirming(null);
          setSettleErr(f.message);
          return;
        }
        delay = Math.max(EF_POLL_MS, f.retryAfter ?? 0);
        continue;
      }
      const d = await r.json().catch(() => null);
      if (!live()) return;
      if (d?.status === "completed" && d.settlement?.hash) {
        setConfirming(null);
        finish(d);
        return;
      }
      if (te.cerrada[d?.status]) {
        borrarOrden();
        setConfirming(null);
        setCerrada(true);
        setSettleErr(te.cerrada[d.status]);
        return;
      }
      if (d?.status === "sending") setStatus(pasoEtherfuse(d));
      // El aviso del depósito se perdió: se repite. Si sí había llegado, el servidor no lo manda otra vez.
      if (d?.status === "awaiting_deposit" && ++sinDeposito >= EF_LOST_DEPOSIT_POLLS) {
        sinDeposito = 0;
        await postSimulate(o).catch(() => null);
        if (!live()) return;
      }
    }
    setConfirming(null);
    setConfirmStuck(true);
  };
  const confirmar = async (o: RampOrder, firstRetryAfter: number | null, run: number) => {
    const live = () => confirmRun.current === run;
    const stop = (message: string) => {
      setConfirming(null);
      setSettleErr(message);
    };
    setSettleErr("");
    setConfirmStuck(false);
    setStatus((s) => (s === "completed" ? s : "sending"));
    let retryAfter = firstRetryAfter;
    let resimulated = 0;
    for (let attempt = 0; attempt < CONFIRM_MAX_ATTEMPTS; attempt++) {
      const delay = confirmDelay(attempt, retryAfter);
      setConfirming({ attempt: attempt + 1, nextAt: Date.now() + delay });
      if (!(await waitFor(delay, run))) return;
      retryAfter = null;
      let r: Response;
      try {
        r = await fetch(statusUrl(o), { cache: "no-store" });
      } catch {
        if (!live()) return;
        continue; // sin red: probamos en la siguiente vuelta
      }
      if (!live()) return;
      if (!r.ok) {
        const f = await apiFailure(r, tx.estadoError, lang);
        if (!live()) return;
        if (TRANSIENT_CODES.has(f.code) || r.status >= 500) {
          retryAfter = f.retryAfter;
          continue;
        }
        stop(f.message);
        return;
      }
      const d = await r.json().catch(() => null);
      if (!live()) return;
      if (d?.status === "completed" && d.settlement?.hash) {
        setConfirming(null);
        finish(d);
        return;
      }
      // «expired» es definitivo (Horizon ya pasó el vencimiento y no hay pago): no hay nada más que esperar.
      if (d?.status === "expired") {
        borrarOrden();
        stop(tx.vencida);
        return;
      }
      // Horizon ya está al día y el pago no aparece: nada salió. Volver a simular es seguro (idempotente con la cuenta
      // marcador), pero solo mientras el servidor todavía acepte el depósito; si no, seguimos consultando el GET.
      if (d?.status === "awaiting_deposit" && d.depositAccepted !== false && resimulated < CONFIRM_RESIMULATE_MAX) {
        resimulated++;
        let p: Response | null = null;
        try {
          p = await postSimulate(o);
        } catch {
          /* sin red: seguimos consultando */
        }
        if (!live()) return;
        if (p?.ok) {
          const pd = await p.json().catch(() => null);
          if (!live()) return;
          if (pd?.settlement?.hash) {
            setConfirming(null);
            finish(pd);
            return;
          }
        } else if (p) {
          const f = await apiFailure(p, tx.envioError, lang);
          if (!live()) return;
          if (!TRANSIENT_CODES.has(f.code) && p.status < 500) {
            stop(f.message);
            return;
          }
          retryAfter = f.retryAfter;
        }
      }
      // «sending» u otra respuesta sin hash: seguimos esperando.
    }
    if (!live()) return;
    setConfirming(null);
    setConfirmStuck(true);
  };

  const reanudarConfirmacion = useEffectEvent((o: RampOrder) => void confirm(o, null));
  /* Con cacheComponents, salir de /rampas oculta la página en <Activity> y corre esta limpieza (como al desmontar);
     al volver, el efecto se monta otra vez. Así la confirmación sigue en vez de quedarse en «Consultando…». */
  useEffect(() => {
    if (reanudar.current) {
      const o = reanudar.current;
      reanudar.current = null;
      timers.current.push(setTimeout(() => reanudarConfirmacion(o), 0));
    }
    return () => {
      confirmRun.current += 1;
      timers.current.forEach(clearTimeout);
      timers.current = [];
      reanudar.current = enConfirmacion.current;
    };
  }, []);

  /* Al recargar, la orden guardada se retoma con lo que diga el servidor. Se lee en un efecto (no en el render) para que
     la hidratación coincida, y sin setStep: nadie pulsó nada, así que el foco no se mueve. */
  const retomar = useEffectEvent(async (vivo: () => boolean) => {
    const g = order || creating ? null : leerOrden();
    setRetomando(!!g);
    if (!g) return;
    let que: ReturnType<typeof comoRetomar> = "despues";
    try {
      const r = await fetch(`/api/v1/ramp/orders/${g.id}`, {
        headers: { "X-Order-Token": g.token },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      const d = await r.json().catch(() => null);
      if (!vivo()) return;
      que = comoRetomar(r.status, d);
      if (que === "pagar" || que === "confirmar" || que === "recibo") {
        const o = ordenDe(d, g.token);
        setOrder(o);
        setStepState(que === "pagar" ? "pagar" : "seguimiento");
        if (que === "recibo") finish(d);
        if (que === "confirmar") {
          if (o.etherfuseId) setStatus(pasoEtherfuse(d));
          void confirm(o, null);
        }
      }
    } catch {
      /* sin red o sin respuesta: empieza de cero y la orden queda guardada para la próxima carga */
    }
    if (!vivo()) return;
    if (que === "olvidar") borrarOrden();
    setRetomando(false);
  });
  useEffect(() => {
    let vivo = true;
    const id = setTimeout(() => void retomar(() => vivo), 0);
    return () => {
      vivo = false;
      clearTimeout(id);
    };
  }, []);

  /** SPEI simulado → liquidación REAL en testnet. Idempotente en el servidor: reintentar nunca paga dos veces. */
  const simulate = async () => {
    if (!order || settling.current) return;
    settling.current = true;
    confirmRun.current += 1; // detiene una confirmación anterior
    enConfirmacion.current = null;
    setConfirming(null);
    setConfirmStuck(false);
    setStep("seguimiento");
    setSettleErr("");
    setStatus("deposit_received");
    const o = order;
    if (o.etherfuseId) {
      await simularEtherfuse(o);
      settling.current = false;
      return;
    }
    timers.current.push(
      setTimeout(() => setStatus((s) => (s === "deposit_received" ? (o.asset === "USDC" ? "converting" : "sending") : s)), 700),
    );
    // Mientras el servidor envía, consultamos el estado real (sending → completed).
    const poll = setInterval(async () => {
      try {
        const r = await fetch(statusUrl(o));
        if (!r.ok) return;
        const d = await r.json();
        if (d.status === "sending") setStatus((s) => (s === "completed" ? s : "sending"));
      } catch {
        /* el POST decide */
      }
    }, 2000);
    let wait: { retryAfter: number | null } | null = null;
    try {
      const r = await postSimulate(o);
      if (r.ok) finish(await r.json());
      else {
        const f = await apiFailure(r, tx.envioError, lang);
        // También 429 lookups_limited (esperar su Retry-After y confirmar): ver esperarTrasSimular.
        if (esperarTrasSimular(f.code)) wait = { retryAfter: f.retryAfter };
        else setSettleErr(f.message);
      }
    } catch {
      // Sin respuesta: el pago pudo salir. Confirmamos con el estado en vez de mostrar un error.
      wait = { retryAfter: null };
    } finally {
      clearInterval(poll);
      settling.current = false;
    }
    if (wait) void confirm(o, wait.retryAfter);
  };

  /** Avisa el depósito al sandbox de Etherfuse. Responde enseguida; la entrega se sigue en seguirEtherfuse(). */
  const simularEtherfuse = async (o: RampOrder) => {
    const run = confirmRun.current;
    enConfirmacion.current = o; // si la página se oculta a media petición, al volver se consulta el estado
    const cerrar = (message: string, final: boolean) => {
      enConfirmacion.current = null;
      if (final) borrarOrden();
      setCerrada(final);
      setSettleErr(message);
    };
    setDepositoEn((t) => t || Date.now());
    try {
      const r = await postSimulate(o);
      if (confirmRun.current !== run) return;
      if (!r.ok) {
        const f = await apiFailure(r, tx.envioError, lang);
        if (confirmRun.current !== run) return;
        return cerrar(f.message, f.code === "order_expired");
      }
      const d = await r.json();
      if (confirmRun.current !== run) return;
      // Un reintento sobre una orden que ya terminó trae el resultado de una vez.
      if (d.status === "completed" && d.settlement?.hash) {
        enConfirmacion.current = null;
        return finish(d);
      }
      if (te.cerrada[d.status]) return cerrar(te.cerrada[d.status], true);
    } catch {
      if (confirmRun.current !== run) return;
      // Sin respuesta: el depósito pudo entrar. Lo dice el estado de la orden.
    }
    void confirm(o, null);
  };

  /** Cancelar antes de pagar. En Etherfuse además libera el monto; si el aviso no llega, la orden vence sola. */
  const cancelar = () => {
    if (order?.etherfuseId) {
      void fetch(`/api/v1/ramp/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: order.token }),
        keepalive: true,
      }).catch(() => {});
    }
    reset();
  };

  const reset = () => {
    borrarOrden();
    confirmRun.current += 1;
    enConfirmacion.current = null;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setConfirming(null);
    setConfirmStuck(false);
    setOrder(null);
    setSettled(null);
    setSettleErr("");
    setCreateErr("");
    setMontoLibre(null);
    setCerrada(false);
    setDepositoEn(0);
    setStep("monto");
    setStatus("awaiting_deposit");
  };

  const stepIdx = STEP_IDS.indexOf(step);
  const deadlineLeft = order && now ? Math.max(0, Math.round((order.deadline - now) / 1000)) : 25 * 60;
  const ef = !!order?.etherfuseId;
  const timeline = ef ? TIMELINE_EF[lang] : TIMELINE[lang];
  const statusIdx = timeline.findIndex((t) => t.id === status);
  /* Venció sin simular el SPEI: ya no hay nada que retomar. */
  const vencida = step === "pagar" && !!now && deadlineLeft <= 0;
  useEffect(() => {
    if (vencida) borrarOrden();
  }, [vencida]);

  return (
    <div className="w-full overflow-hidden rounded-[1.4rem] border border-line-strong bg-surface shadow-2">
      {/* Dirección */}
      <div className="relative grid grid-cols-2 gap-1 border-b border-line p-1.5 [--pildora-radio:0.75rem]" role="tablist" aria-label={tx.direccion}>
        <Pildora indice={mode === "on" ? 0 : 1} className="bg-surface-3" />
        {(["on", "off"] as const).map((m) => (
          <button
            key={m}
            id={`ramp-tab-${m}`}
            role="tab"
            type="button"
            aria-selected={mode === m}
            aria-controls={`ramp-panel-${m}`}
            tabIndex={mode === m ? 0 : -1}
            onClick={() => setMode(m)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const next = e.key === "Home" ? "on" : e.key === "End" ? "off" : m === "on" ? "off" : "on";
              setMode(next);
              document.getElementById(`ramp-tab-${next}`)?.focus();
            }}
            className={`relative min-h-11 cursor-pointer rounded-xl text-sm font-medium transition-colors ${mode === m ? "bg-surface-3 text-ink in-data-pildora:bg-transparent" : "text-muted hover:text-ink"}`}
          >
            {m === "on" ? tx.depositar : tx.retirar}
          </button>
        ))}
      </div>

      {/* Los dos flujos quedan montados: cambiar de pestaña no borra lo que llevabas. */}
      <div id="ramp-panel-off" role="tabpanel" aria-labelledby="ramp-tab-off" hidden={mode !== "off"}>
        <OfframpFlow active={mode === "off"} />
      </div>

      <div id="ramp-panel-on" role="tabpanel" aria-labelledby="ramp-tab-on" hidden={mode !== "on"}>
          {/* Progreso */}
          <ol className="flex items-center gap-2 px-5 pt-4" aria-label={tx.pasos}>
            {STEP_IDS.map((id, i) => (
              <li key={id} className="flex flex-1 flex-col gap-1.5" aria-current={i === stepIdx ? "step" : undefined}>
                <span className={`h-1 rounded-full transition-colors duration-500 ${i < stepIdx ? "bg-leaf" : i === stepIdx ? "bg-banana" : "bg-surface-3"}`} />
                <span className={`text-[12px] ${i === stepIdx ? "text-ink" : "text-subtle"}`}>{tx.steps[id]}</span>
              </li>
            ))}
          </ol>
          {/* Siempre montada: así el lector de pantalla anuncia cada cambio, también el final. Los errores ya son role="alert". */}
          <p className="sr-only" aria-live="polite">
            {step !== "seguimiento" || settleErr || confirmStuck ? "" : status === "completed" ? (ef ? te.listo : tx.listo) : `${tx.estado} ${timeline[statusIdx].t}`}
          </p>

          {retomando ? (
            <div className="grid min-h-96 place-items-center p-5" role="status">
              <BananaDots label={tx.retomando} />
            </div>
          ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              ref={focusStep}
              tabIndex={-1}
              aria-label={tx.paso(stepIdx + 1, STEP_IDS.length, tx.steps[step])}
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="scroll-mt-28 p-5"
              style={{ outline: "none" }}
            >
              {step === "monto" && (
                <div>
                  <label htmlFor="ramp-amount" className="text-sm font-medium text-ink">
                    {tx.depositas}
                  </label>
                  <div
                    className={`mt-2 flex items-center gap-2 rounded-xl border bg-surface-2 px-4 transition-colors focus-within:border-banana ${aErr ? "border-danger" : "border-line"}`}
                  >
                    <span className="font-mono text-lg text-subtle">$</span>
                    <input
                      id="ramp-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      value={raw}
                      onChange={(e) => setRaw(e.target.value)}
                      aria-invalid={!!aErr}
                      aria-describedby="ramp-amount-msg"
                      className="tabular min-h-14 w-full min-w-0 bg-transparent font-mono text-2xl text-ink outline-none"
                    />
                    <span className="font-mono text-sm text-muted">MXN</span>
                  </div>
                  <p id="ramp-amount-msg" className={`mt-1.5 min-h-5 text-xs ${aErr ? "text-danger" : "text-subtle"}`}>
                    {aErr ||
                      `${raw.includes(",") ? `${mxn(amount)} MXN · ` : ""}${viaEf ? te.limites(mxn(MIN), mxn(EF_MAX)) : tx.limites(mxn(MIN), mxn(MAX))}`}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(viaEf ? EF_CHIPS : CHIPS).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setRaw(String(c))}
                        className={`min-h-11 cursor-pointer rounded-full border px-3 font-mono text-[13px] transition-colors ${
                          amount === c ? "border-banana bg-banana-soft text-banana-fg" : "border-line text-muted hover:text-ink"
                        }`}
                      >
                        ${c.toLocaleString(loc)}
                      </button>
                    ))}
                  </div>

                  <p className="mt-5 text-sm font-medium text-ink">{tx.recibes}</p>
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
                    <div className="min-w-0" aria-live="polite">
                      {state === "loading" && !quote ? (
                        <BananaDots label={tx.cotizando} />
                      ) : quote && !aErr ? (
                        <motion.p
                          key={quote.amountOut}
                          initial={{ opacity: 0.4 }}
                          animate={{ opacity: 1 }}
                          className={`tabular truncate font-mono text-2xl ${changed ? "text-banana-fg" : "text-ink"}`}
                        >
                          {num(quote.amountOut, asset === "XLM" ? 4 : 2)}
                        </motion.p>
                      ) : (
                        <p className="font-mono text-2xl text-subtle">—</p>
                      )}
                    </div>
                    <div className="relative flex shrink-0 gap-1 rounded-lg bg-surface-3 p-1 [--pildora-radio:0.375rem]" role="radiogroup" aria-label={tx.activo}>
                      <Pildora indice={asset === "USDC" ? 0 : 1} className="bg-surface" />
                      {(["USDC", "XLM"] as const).map((a) => (
                        <button
                          key={a}
                          type="button"
                          role="radio"
                          aria-checked={asset === a}
                          onClick={() => setAsset(a)}
                          className={`relative min-h-11 cursor-pointer rounded-md px-3 font-mono text-[13px] transition-colors ${asset === a ? "bg-surface text-ink in-data-pildora:bg-transparent" : "text-muted hover:text-ink"}`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                  {changed && prevOut !== null && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-banana-fg">
                      <Info className="size-3.5" aria-hidden />{" "}
                      {tx.cambio(num(prevOut, asset === "XLM" ? 4 : 2), num(quote!.amountOut, asset === "XLM" ? 4 : 2), asset)}
                    </p>
                  )}

                  {state === "error" && !aErr && (
                    <div role="alert" className="mt-4 flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <div className="flex-1">
                        <p className="text-ink">{err}</p>
                        <p className="text-muted">{tx.errorCausa}</p>
                      </div>
                      <button type="button" onClick={reload} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                        {tx.reintentar}
                      </button>
                    </div>
                  )}

                  {/* Mientras llega la primera cotización se aparta el alto de la caja (medido: 295 px en
                      celular, 255 de sm a lg y 271 desde lg); si no, «Continuar» y la nota de abajo
                      brincaban al llegar (CLS de /rampas). */}
                  {!quote && !aErr && state !== "error" && (
                    <div aria-hidden className="mt-4 h-[295px] rounded-xl border border-line sm:h-[255px] lg:h-[271px]" />
                  )}
                  {quote && !aErr && (
                    <div className="mt-4 rounded-xl border border-line p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setInverted((v) => !v)}
                          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 font-mono text-muted hover:text-ink"
                          aria-label={tx.invertir(rateText)}
                        >
                          {rateText} <ArrowDownUp className="size-3.5" aria-hidden />
                        </button>
                        <span className="inline-flex items-center gap-1.5 font-mono text-subtle">
                          {state === "loading" ? <RefreshCw className="size-3 motion-safe:animate-spin" aria-hidden /> : null}
                          {tx.precioValido} {mmss(Math.max(0, left))}
                        </span>
                      </div>
                      <FeeRows base={quote.amountMxn} fees={quote.fees} />
                      <p className="mt-3 text-xs text-subtle">
                        {tx.tipoCambio}: {fuente(quote.fx.source, lang)}
                        {asset === "XLM" && quote.dex ? ` · XLM: ${quote.dex.source}` : ""}. {tx.informativo}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!!aErr || !quoteFresh || state === "error"}
                    onClick={() => setStep("destino")}
                    className="mt-5 inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                  >
                    {tx.continuar}
                  </button>
                </div>
              )}

              {step === "destino" && (
                <div>
                  <label htmlFor="ramp-addr" className="text-sm font-medium text-ink">
                    {tx.wallet}
                  </label>
                  <p className="mt-1 text-xs text-muted">{viaEf ? te.walletAyuda : tx.walletAyuda}</p>
                  <textarea
                    id="ramp-addr"
                    rows={2}
                    spellCheck={false}
                    value={addr}
                    onChange={(e) => {
                      const v = e.target.value;
                      setAddr(v);
                      setAddrState("idle");
                      addrReq.current++;
                      // Al pegar una dirección completa la revisamos ya: si no, el primer clic en «Crear orden»
                      // (desactivado) solo disparaba la revisión al perder el foco y había que dar otro clic.
                      if (/^[GC][A-Z2-7]{55}$/i.test(v.trim())) void checkAddr(v);
                    }}
                    onBlur={() => addr.trim() && addrState === "idle" && checkAddr()}
                    aria-invalid={addrState === "bad"}
                    aria-describedby="ramp-addr-msg"
                    placeholder="GABC…XYZ"
                    className={`mt-2 w-full resize-none rounded-xl border bg-surface-2 px-4 py-3 font-mono text-[13px] text-ink outline-none transition-colors focus:border-banana ${
                      addrState === "bad" ? "border-danger" : addrState === "ok" ? "border-leaf" : "border-line"
                    }`}
                  />
                  <div id="ramp-addr-msg" className="mt-1.5 min-h-5 text-xs" aria-live="polite">
                    {addrState === "checking" && <BananaDots label={tx.revisando} />}
                    {addrState === "ok" && (
                      <span className="inline-flex items-center gap-1.5 text-leaf-fg">
                        <Check className="size-3.5" aria-hidden /> {addrMsg}
                      </span>
                    )}
                    {addrState === "bad" && (
                      <span className="inline-flex items-start gap-1.5 text-danger">
                        <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden /> {addrMsg}
                      </span>
                    )}
                  </div>
                  {nueva.fase === "lista" && nueva.secreta && nueva.publica === addr.trim() && (nueva.usdc || !viaEf) ? (
                    <div className="mt-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted" aria-live="polite">
                      <p>{nueva.usdc ? te.cuentaLista : tx.cuentaLista}</p>
                      <p className="mt-2">{tx.cuentaSecreta}</p>
                      <CopyRow label={tx.secretaLabel} value={nueva.secreta} />
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-subtle" aria-live="polite">
                      {tx.noTienes}{" "}
                      {nueva.fase === "creando" ? (
                        <BananaDots label={viaEf && nueva.paso ? te.pasos[nueva.paso] : tx.creandoCuenta} />
                      ) : (
                        <button
                          type="button"
                          onClick={() => void crearCuenta()}
                          className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-banana-fg underline-offset-4 hover:underline"
                        >
                          {viaEf ? te.crearWallet : tx.crearWallet}
                        </button>
                      )}
                      {nueva.fase === "error" && (
                        <span role="alert" className="mt-1 block text-danger">
                          {nueva.error}
                        </span>
                      )}
                    </p>
                  )}
                  <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        // El monto puede cambiar: ni el error ni el monto propuesto valen para el siguiente.
                        setCreateErr("");
                        setMontoLibre(null);
                        setStep("monto");
                      }}
                      className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink"
                      aria-label={tx.regresar}
                    >
                      <ArrowLeft className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      disabled={addrState !== "ok" || creating || nueva.fase === "creando"}
                      aria-busy={creating || undefined}
                      onClick={() => void createOrder()}
                      className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0"
                    >
                      {creating ? <BananaSpinner className="size-4" /> : null}
                      {creating ? tx.creando : tx.crearOrden}
                    </button>
                  </div>
                  {createErr && (
                    <div role="alert" className="mt-3 flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <p className="flex-1 text-ink">{createErr}</p>
                      <button
                        type="button"
                        onClick={() => void createOrder(montoLibre ?? undefined)}
                        className="min-h-11 shrink-0 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink"
                      >
                        {montoLibre ? te.usarMonto(mxn(montoLibre)) : tx.reintentar}
                      </button>
                    </div>
                  )}
                  {addrState !== "ok" && addr.trim() && addrState !== "checking" && (
                    <button type="button" onClick={() => checkAddr()} className="mt-2 min-h-11 cursor-pointer text-xs text-muted underline-offset-4 hover:underline">
                      {tx.revisarDireccion}
                    </button>
                  )}
                </div>
              )}

              {step === "pagar" && order && (
                <div>
                  <div className="flex items-start gap-2.5 rounded-xl border border-banana/40 bg-banana-soft p-3 text-xs text-ink">
                    <Info className="mt-px size-4 shrink-0 text-banana-fg" aria-hidden />
                    <p>
                      <strong>{tx.speiSimulado}</strong> {ef ? te.speiTexto1 : tx.speiTexto1} <strong>{tx.speiReal}</strong> {tx.speiTexto2}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs">
                    <span className="text-muted">{tx.paga(mxn(order.amountMxn))}</span>
                    <span className="tabular font-mono text-subtle">{tx.quedan(mmss(deadlineLeft))}</span>
                  </div>
                  <div className="mt-2 rounded-xl border border-line px-4">
                    {order.clabe && (
                      <CopyRow
                        label={ef ? te.clabe : tx.clabe}
                        value={order.clabe}
                        display={`${order.clabe.slice(0, 3)} ${order.clabe.slice(3, 6)} ${order.clabe.slice(6, 17)} ${order.clabe.slice(17)}`}
                        hint={ef ? te.clabeAyuda : tx.clabeAyuda}
                        demo
                      />
                    )}
                    {order.ref && (
                      <CopyRow label={ef ? te.referencia : tx.referencia} value={order.ref} hint={ef ? te.referenciaAyuda : tx.referenciaAyuda} demo />
                    )}
                    <CopyRow
                      label={tx.montoExacto}
                      value={order.amountMxn.toFixed(2)}
                      display={mxn(order.amountMxn)}
                      hint={ef ? te.montoAyuda : tx.montoAyuda}
                      demo
                    />
                  </div>
                  <p className="mt-3 text-xs text-muted">
                    {tx.cotizado}:{" "}
                    <span className="tabular font-mono text-ink">
                      {num(order.amountOut, order.asset === "XLM" ? 4 : 2)} {order.asset}
                    </span>{" "}
                    · {tx.folio} <span className="break-all font-mono">{order.id}</span>
                  </p>
                  <p className="mt-1 text-xs text-subtle">
                    {ef ? te.topes : tx.topes}
                  </p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-[1fr_auto]">
                    <button
                      type="button"
                      disabled={vencida}
                      onClick={simulate}
                      className="min-h-12 cursor-pointer rounded-xl bg-banana px-5 font-semibold text-banana-ink transition-[background-color,transform] hover:-translate-y-px hover:bg-banana-strong disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {tx.simular}
                    </button>
                    <button type="button" onClick={cancelar} className="min-h-12 cursor-pointer rounded-xl border border-line px-4 text-sm text-muted hover:text-ink">
                      {tx.cancelar}
                    </button>
                  </div>
                  {vencida && <p className="mt-2 text-xs text-danger">{tx.vencida}</p>}
                </div>
              )}

              {step === "seguimiento" && order && (
                <div>
                  {status === "completed" ? (
                    <div className="text-center">
                      <motion.div
                        initial={{ scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 220, damping: 14 }}
                        className="mx-auto grid size-14 place-items-center rounded-full bg-leaf text-[#06210f]"
                      >
                        <Check className="size-7" aria-hidden />
                      </motion.div>
                      <p className="text-h3 mt-3 text-ink">{ef ? te.listo : tx.listo}</p>
                      <p className="mt-1 text-sm text-muted">{tx.listoTexto}</p>
                    </div>
                  ) : settleErr ? (
                    <div role="alert" className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft p-3 text-sm">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <div className="flex-1">
                        <p className="text-ink">{settleErr}</p>
                        {!cerrada && <p className="text-muted">{tx.reintentarSeguro}</p>}
                      </div>
                      {!cerrada && (
                        <button type="button" onClick={simulate} className="min-h-11 cursor-pointer rounded-lg border border-line px-3 text-xs text-ink">
                          {tx.reintentar}
                        </button>
                      )}
                    </div>
                  ) : confirmStuck ? (
                    <div role="alert" className="flex items-start gap-3 rounded-xl border border-line-strong bg-surface-2 p-3 text-sm">
                      <CircleAlert className="mt-0.5 size-4 shrink-0 text-banana-fg" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink">{ef ? te.atorada : tx.sinConfirmar}</p>
                        <p className="text-muted">{ef ? te.atoradaTexto : tx.sinConfirmarTexto(CONFIRM_MAX_ATTEMPTS)}</p>
                        <button
                          type="button"
                          onClick={() => void confirm(order, null)}
                          className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-medium text-ink hover:border-line-strong"
                        >
                          <RefreshCw className="size-3.5" aria-hidden />
                          {tx.reintentar}
                        </button>
                      </div>
                    </div>
                  ) : confirming && ef ? (
                    <div className="flex items-start gap-3 rounded-xl border border-banana/40 bg-banana-soft p-3 text-sm">
                      <BananaSpinner className="mt-0.5 size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p role="status" className="font-semibold text-ink">
                          {te.esperaTitulo}
                        </p>
                        <p className="text-muted">
                          {te.esperaTexto}{" "}
                          {depositoEn > 0 && now > depositoEn && (
                            <span aria-hidden className="tabular font-mono text-[12px] text-subtle">
                              {te.transcurrido(mmss(Math.round((now - depositoEn) / 1000)))}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  ) : confirming ? (
                    <div className="flex items-start gap-3 rounded-xl border border-banana/40 bg-banana-soft p-3 text-sm">
                      <BananaSpinner className="mt-0.5 size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p role="status" className="font-semibold text-ink">
                          {tx.confirmando}{" "}
                          <span className="font-normal text-muted">{tx.intento(confirming.attempt, CONFIRM_MAX_ATTEMPTS)}</span>
                        </p>
                        <p className="text-muted">
                          {tx.horizon}{" "}
                          <span aria-hidden className="tabular font-mono text-[12px] text-subtle">
                            {now && confirming.nextAt > now ? tx.nuevaConsulta(Math.ceil((confirming.nextAt - now) / 1000)) : tx.consultando}
                          </span>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted" aria-live="polite">
                      {ef ? te.enviando : tx.enviando}
                    </p>
                  )}

                  <ol className="relative mt-5 grid gap-4">
                    <div aria-hidden className="absolute bottom-3 left-[11px] top-3 w-px bg-line" />
                    {timeline.map((t, i) => {
                      const done = i < statusIdx || status === "completed";
                      const active = i === statusIdx && status !== "completed" && !settleErr && !confirmStuck;
                      return (
                        <li key={t.id} className="relative flex gap-3">
                          <span
                            className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full ring-4 ring-surface transition-colors ${
                              done ? "bg-leaf text-[#06210f]" : active ? "bg-banana text-banana-ink" : "bg-surface-3 text-subtle"
                            }`}
                          >
                            {done ? <Check className="size-3.5" aria-hidden /> : active ? <BananaSpinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-current" />}
                          </span>
                          <span>
                            <span className={`block text-sm font-medium ${done || active ? "text-ink" : "text-subtle"}`}>
                              {t.t} <span className="font-mono text-[12px] font-normal text-subtle">{t.id}</span>
                            </span>
                            <span className="block text-xs text-muted">{t.d}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ol>

                  {status === "completed" && settled && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-xl border border-line p-4 text-sm">
                      <p className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-subtle">
                        {tx.recibo}
                        <span className="rounded-full bg-surface-3 px-2 py-0.5 font-mono text-[12px] text-subtle">{ef ? te.reciboBadge : tx.reciboBadge}</span>
                      </p>
                      <dl className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                        {[
                          [tx.filas.folio, order.id],
                          ...(order.etherfuseId ? [[te.ordenEf, order.etherfuseId]] : []),
                          [tx.filas.pagaste, mxn(order.amountMxn)],
                          [tx.filas.comisiones, mxn(order.feesMxn)],
                          [tx.filas.cotizado, `${num(order.amountOut, order.asset === "XLM" ? 4 : 2)} ${order.asset}`],
                          [tx.filas.recibiste, `${fmtStellar(settled.amount, settled.asset)} ${settled.asset}`],
                          ["Wallet", `${order.dest.slice(0, 4)}…${order.dest.slice(-4)}`],
                          ...(settled.memo ? [["Memo", settled.memo]] : []),
                          ...(settled.ledger ? [["Ledger", settled.ledger.toLocaleString(loc)]] : []),
                        ].map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3">
                            <dt className="shrink-0 text-muted">{k}</dt>
                            <dd className={`tabular min-w-0 text-right font-mono text-ink ${k === tx.filas.folio || k === te.ordenEf || k === "Memo" ? "break-all" : "break-words"}`} title={v}>
                              {v}
                            </dd>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-3">
                          <dt className="shrink-0 text-muted">{tx.hash}</dt>
                          <dd className="min-w-0">
                            <a
                              href={settled.explorerUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 max-w-full items-center gap-1 font-mono text-banana-fg underline-offset-4 hover:underline"
                              title={settled.hash}
                            >
                              <span className="truncate">{`${settled.hash.slice(0, 8)}…${settled.hash.slice(-8)}`}</span>
                              <ArrowUpRight className="size-3.5 shrink-0" aria-hidden />
                              <span className="sr-only">{tx.verTx}</span>
                            </a>
                          </dd>
                        </div>
                      </dl>
                      <p className="mt-3 border-t border-line pt-3 text-xs text-muted">{notaLiquidacion(settled.note, lang)}</p>
                      <p className="mt-2 text-xs text-subtle">
                        {tx.todas}{" "}
                        <Link href={aRuta("/evidencia")} className="text-banana-fg underline underline-offset-4">
                          /evidencia
                        </Link>
                        .
                      </p>
                    </motion.div>
                  )}

                  {/* A media liquidación no se puede empezar otra: se perdería el comprobante de esta. */}
                  <button
                    type="button"
                    disabled={status !== "completed" && !settleErr && !confirmStuck}
                    onClick={() => {
                      // El depósito no entró: la orden sigue esperando y ocupa su monto. Si entró, no se cancela.
                      if (settleErr && !cerrada && status !== "completed") cancelar();
                      else reset();
                      toast({ tone: "info", title: tx.toastTitulo, body: tx.toastTexto });
                    }}
                    className="mt-5 min-h-12 w-full cursor-pointer rounded-xl border border-line px-5 text-sm font-medium text-ink hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-line"
                  >
                    {tx.otra}
                  </button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          )}
      </div>

      <p className="border-t border-line bg-surface-2/60 px-5 py-3 text-xs text-subtle">
        {mode === "off" ? tx.pieOff : (order ? ef : viaEf) ? te.pie : tx.pieOn}
      </p>
    </div>
  );
}
