"use client";

/* Consola de desarrollador en MODO PRUEBA.
   - Crea un par sk_test / pk_test firmado por el servidor (no se guarda).
   - La sk_test se muestra completa una sola vez. Solo se guarda en localStorage si el usuario lo elige.
   - Lee /me y el whsec, y manda webhooks de prueba (eventos simulados) a la URL que el usuario escriba.
   Nada de esto mueve dinero: son llaves y eventos de prueba. */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { InterruptorElastico } from "@/components/micro/InterruptorElastico";
import { OlvidarLlave } from "./OlvidarLlave";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
 
  RotateCcw,
  Send,
  TriangleAlert,
  Webhook,
} from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/Toast";
import { BananaSpinner } from "@/components/brand/BananaLoader";
import { CodeBlock, CodeTabs, CopyButton } from "@/components/devdocs/CodeBlock";
import { useLang } from "@/components/i18n/Idioma";
import { SITE } from "@/lib/site";
import type { Lang } from "@/lib/i18n";
import { curlSnippet, VERIFY_NODE } from "./snippets";

const STORAGE_KEY = "mongli.consola.sk_test";
const EVENT_TYPES = [
  { value: "ramp.order.created", label: { es: "ramp.order.created · orden creada", en: "ramp.order.created · order created" } },
  { value: "ramp.order.funded", label: { es: "ramp.order.funded · entró el depósito", en: "ramp.order.funded · deposit received" } },
  { value: "ramp.order.completed", label: { es: "ramp.order.completed · orden completada", en: "ramp.order.completed · order completed" } },
  { value: "ramp.order.failed", label: { es: "ramp.order.failed · la orden falló", en: "ramp.order.failed · order failed" } },
  { value: "ramp.order.expired", label: { es: "ramp.order.expired · venció sin depósito", en: "ramp.order.expired · expired without a deposit" } },
  { value: "ramp.order.refunded", label: { es: "ramp.order.refunded · depósito devuelto", en: "ramp.order.refunded · deposit returned" } },
  { value: "verification.completed", label: { es: "verification.completed · verificación lista", en: "verification.completed · verification done" } },
  { value: "payment.completed", label: { es: "payment.completed · pago en testnet", en: "payment.completed · testnet payment" } },
  { value: "claim.created", label: { es: "claim.created · saldo reclamable", en: "claim.created · claimable balance" } },
] as const;

/* Textos de la consola. El español es el original; el inglés dice lo mismo. Los mensajes que vienen de la API
   (/api/v1) llegan en español: en inglés se traducen solo en pantalla (mensajeApi, más abajo). */
const TX = {
  es: {
    timeout: "El servidor tardó demasiado en responder.",
    network: "No pudimos conectar con el servidor. Revisa tu conexión.",
    http: (n: number) => `El servidor respondió HTTP ${n}.`,
    unknown: "Algo falló. Intenta de nuevo.",
    createdTitle: "Llave de prueba creada",
    createdBody: "Cópiala ahora: no la volveremos a mostrar.",
    pastePk: "Esa es la llave pública. Aquí va la secreta (sk_test_…).",
    pasteBad: "Pega una llave que empiece con sk_test_.",
    pasteIncompleta: "Esa llave está incompleta. Cópiala completa: empieza con sk_test_ y lleva un punto en medio.",
    modoPrueba: "Modo prueba",
    sinBd: "Sin base de datos",
    h1: "1. Tu llave de prueba",
    keyIntro: [
      "Un par ",
      " (secreta, para tu servidor) y ",
      " (pública). Vencen a los 30 días y ",
      "todavía no se pueden revocar",
      ": van firmadas y no las anotamos. Si se filtra una, deja de usarla y crea otra.",
    ],
    creando: "Creando…",
    crear: "Crear llave de prueba",
    reintentar: "Reintentar",
    pegaLabel: "¿Ya tienes una? Pega tu sk_test",
    usar: "Usar llave",
    recienCreada: "Llave secreta recién creada",
    copiaAhora: "Copia tu llave secreta ahora. Es la única vez que la mostramos completa.",
    copiarSecreta: "Copiar llave secreta",
    soloServidor: "Úsala solo desde tu servidor (variable de entorno). Nunca la pongas en el navegador ni en un repositorio.",
    yaGuarde: "Ya la guardé, ocultarla",
    llaveSecreta: "Llave secreta",
    llavePublica: "Llave pública",
    publicaHint: "Esta sí puede ir en el navegador.",
    devSecret: "Este servidor está en desarrollo y firma con un secreto de desarrollo público: estas llaves solo sirven aquí.",
    recordar: "Recordar la llave en este navegador",
    recordarHint: "Se guarda en localStorage de este equipo. Apágalo en equipos compartidos.",
    olvidada: "Llave olvidada",
    verificaH: "Verifica la firma en tu servidor",
    verifica: [
      "Firmamos con ",
      ": encabezados ",
      " y ",
      ". También funciona cualquier librería compatible con ese estándar.",
    ],
    copiar: (label: string) => `Copiar ${label.toLowerCase()}`,
    meH: "2. Quién soy",
    leyendo: "Leyendo tu llave…",
    olvidarCrear: "Olvidar esta llave y crear otra",
    modo: "Modo",
    prueba: "Prueba",
    creada: "Creada",
    vence: "Vence",
    limite: "Límite",
    limiteV: (n: number) => `${n} peticiones por minuto en verify y quote`,
    webhooksV: (n: number) => `${n} de prueba por minuto`,
    revocable: "Revocable",
    si: "Sí",
    noVence: "No (vence sola)",
    secretH: "3. Secreto de webhooks",
    pidiendo: "Pidiendo el secreto…",
    necesitas: "Necesitas una llave válida para ver el secreto de webhooks.",
    ocultar: "Ocultar secreto",
    mostrar: "Mostrar secreto",
    copiarWh: "Copiar secreto de webhooks",
    guardalo: [
      "Guárdalo en tu servidor como ",
      ". Es el mismo para todas las llaves de esta app y por ahora no se puede rotar. Tolerancia de reloj: ",
      " min.",
    ],
    urlVacia: "Escribe la URL de tu receptor.",
    urlHttps: "La URL debe empezar con https://",
    simulado: "Evento simulado",
    intentos3: "Hasta 3 intentos · ~15 s",
    whH: "4. Manda un webhook de prueba",
    whIntro: ["Mandamos un evento de ejemplo firmado a la URL que escribas. Los datos son inventados (dicen ", "): no hay órdenes ni dinero reales detrás."],
    urlLabel: "URL de tu receptor",
    urlPlaceholder: "https://tu-dominio.com/webhooks/mongli",
    urlHint:
      "Solo https:// en el puerto 443. Para probar puedes usar un servicio de inspección como webhook.site. En desarrollo local también se acepta http://localhost.",
    tipo: "Tipo de evento",
    enviando: "Enviando… (hasta 15 s)",
    mandar: "Mandar webhook de prueba",
    entregado: "Entregado en el intento",
    noEntregado: (n: number) => `No se entregó después de ${n} ${n === 1 ? "intento" : "intentos"}`,
    registro: "Registro de intentos",
    intento: "Intento",
    sinRespuesta: "sin respuesta",
    ultimo: "Último envío · encabezados y cuerpo",
    sangria: "El cuerpo se muestra con sangría para leerlo; la firma se calcula sobre el JSON compacto que viaja.",
    aquiVeras: "Aquí verás cada intento: código HTTP, latencia y los primeros 300 bytes de lo que respondió tu receptor.",
  },
  en: {
    timeout: "The server took too long to respond.",
    network: "We couldn't reach the server. Check your connection.",
    http: (n: number) => `The server responded HTTP ${n}.`,
    unknown: "Something went wrong. Try again.",
    createdTitle: "Test key created",
    createdBody: "Copy it now: we won't show it again.",
    pastePk: "That's the publishable key. The secret one goes here (sk_test_…).",
    pasteBad: "Paste a key that starts with sk_test_.",
    pasteIncompleta: "That key is incomplete. Copy all of it: it starts with sk_test_ and has a dot in the middle.",
    modoPrueba: "Test mode",
    sinBd: "No database",
    h1: "1. Your test key",
    keyIntro: [
      "A ",
      " (secret, for your server) and ",
      " (publishable) pair. They expire after 30 days and ",
      "can't be revoked yet",
      ": they are signed and we don't record them. If one leaks, stop using it and create another.",
    ],
    creando: "Creating…",
    crear: "Create test key",
    reintentar: "Retry",
    pegaLabel: "Already have one? Paste your sk_test",
    usar: "Use key",
    recienCreada: "Newly created secret key",
    copiaAhora: "Copy your secret key now. This is the only time we show it in full.",
    copiarSecreta: "Copy secret key",
    soloServidor: "Use it only from your server (environment variable). Never put it in the browser or in a repository.",
    yaGuarde: "I saved it, hide it",
    llaveSecreta: "Secret key",
    llavePublica: "Publishable key",
    publicaHint: "This one is safe to use in the browser.",
    devSecret: "This server is in development and signs with a public development secret: these keys only work here.",
    recordar: "Remember the key in this browser",
    recordarHint: "Stored in this device's localStorage. Turn it off on shared devices.",
    olvidada: "Key forgotten",
    verificaH: "Verify the signature on your server",
    verifica: [
      "We sign with ",
      ": headers ",
      " and ",
      ". Any library compatible with that standard works too.",
    ],
    copiar: (label: string) => `Copy ${label.toLowerCase()}`,
    meH: "2. Who am I",
    leyendo: "Reading your key…",
    olvidarCrear: "Forget this key and create another",
    modo: "Mode",
    prueba: "Test",
    creada: "Created",
    vence: "Expires",
    limite: "Limit",
    limiteV: (n: number) => `${n} requests per minute on verify and quote`,
    webhooksV: (n: number) => `${n} test webhooks per minute`,
    revocable: "Revocable",
    si: "Yes",
    noVence: "No (expires on its own)",
    secretH: "3. Webhook secret",
    pidiendo: "Fetching the secret…",
    necesitas: "You need a valid key to see the webhook secret.",
    ocultar: "Hide secret",
    mostrar: "Show secret",
    copiarWh: "Copy webhook secret",
    guardalo: [
      "Store it on your server as ",
      ". It's the same for every key in this app and can't be rotated for now. Clock tolerance: ",
      " min.",
    ],
    urlVacia: "Enter your receiver URL.",
    urlHttps: "The URL must start with https://",
    simulado: "Simulated event",
    intentos3: "Up to 3 attempts · ~15 s",
    whH: "4. Send a test webhook",
    whIntro: ["We send a signed sample event to the URL you enter. The data is made up (it says ", "): there are no real orders or money behind it."],
    urlLabel: "Your receiver URL",
    urlPlaceholder: "https://your-domain.com/webhooks/mongli",
    urlHint:
      "Only https:// on port 443. To test, you can use an inspection service like webhook.site. In local development http://localhost is also accepted.",
    tipo: "Event type",
    enviando: "Sending… (up to 15 s)",
    mandar: "Send test webhook",
    entregado: "Delivered on attempt",
    noEntregado: (n: number) => `Not delivered after ${n} ${n === 1 ? "attempt" : "attempts"}`,
    registro: "Attempt log",
    intento: "Attempt",
    sinRespuesta: "no response",
    ultimo: "Last delivery · headers and body",
    sangria: "The body is indented for readability; the signature is computed over the compact JSON that is sent.",
    aquiVeras: "Here you'll see each attempt: HTTP status, latency and the first 300 bytes of your receiver's response.",
  },
} satisfies Record<Lang, unknown>;

type Tx = (typeof TX)[Lang];

/* El error de cada intento llega de la API en español (la API no se traduce). En inglés se muestran
   traducidos los mensajes conocidos, solo en pantalla; lo demás se deja igual. */
function errorIntento(lang: Lang, e: string): string {
  if (lang === "es") return e;
  let m = /^Tu receptor respondió HTTP (\d+)\.$/.exec(e);
  if (m) return `Your receiver responded HTTP ${m[1]}.`;
  m = /^Respondió con una redirección \((.+)\)\. No seguimos redirecciones: usa la URL final\.$/.exec(e);
  if (m) return `Responded with a redirect (${m[1]}). We don't follow redirects: use the final URL.`;
  if (e === "No se pudo enviar.") return "Couldn't send.";
  m = /^Sin respuesta en (\d+) s$/.exec(e);
  if (m) return `No response in ${m[1]} s`;
  m = /^No se pudo conectar \((.+)\)$/.exec(e);
  if (m) return `Couldn't connect (${m[1]})`;
  return e;
}

/* Motivos por los que la API no manda a una IP (src/lib/server/ssrf.ts), en inglés solo para la pantalla. */
const MOTIVO_IP_EN: [RegExp, string][] = [
  [/^dirección no especificada/, "unspecified address"],
  [/^red privada IPv6/, "IPv6 private network"],
  [/^red privada/, "private network"],
  [/^servicio de metadatos de la nube/, "cloud metadata service"],
  [/^reservada IETF/, "IETF reserved"],
  [/^red de documentación IPv6/, "IPv6 documentation network"],
  [/^red de documentación/, "documentation network"],
  [/^red de pruebas/, "benchmarking network"],
  [/^reservada \(240\.0\.0\.0\/4 y broadcast\)/, "reserved (240.0.0.0/4 and broadcast)"],
  [/^reservada/, "reserved"],
  [/^IPv4 con formato no canónico/, "IPv4 in a non-canonical format"],
  [/^IPv6 no válida o con zona/, "invalid or zoned IPv6"],
  [/^IPv4 mapeada en IPv6/, "IPv4-mapped IPv6"],
  [/^IPv4 compatible en IPv6/, "IPv4-compatible IPv6"],
  [/^descarte/, "discard"],
  [/^bloque de protocolos IETF \(2001::\/23, incluye Teredo\)/, "IETF protocol block (2001::/23, includes Teredo)"],
  [/^fuera del unicast global/, "outside global unicast"],
  [/^no es una IP/, "not an IP"],
];

function motivoIp(r: string): string {
  for (const [re, en] of MOTIVO_IP_EN) {
    if (re.test(r)) {
      // Conserva el rango entre paréntesis (p. ej. «(10.0.0.0/8)») si el reemplazo no lo trae.
      const rango = /\([^)]*\)$/.exec(r)?.[0];
      return en.includes("(") || !rango ? en : `${en} ${rango}`;
    }
  }
  return r;
}

/* Los mensajes de error de la API (/api/v1) llegan en español y la API no se traduce. En la página en inglés
   se muestran traducidos los conocidos, solo en pantalla (el código del error se muestra igual). Lo que no
   reconocemos se deja tal como llegó. */
const API_EN: [RegExp, (...m: string[]) => string][] = [
  [/^Demasiadas solicitudes\. El límite es de (\d+) por minuto; intenta de nuevo en (\d+) s\.$/, (_, n, s) => `Too many requests. The limit is ${n} per minute; try again in ${s} s.`],
  [/^Ya creaste (\d+) llaves en la última hora desde esta conexión\. Intenta de nuevo en (\d+) min\.$/, (_, n, m) => `You already created ${n} keys in the last hour from this connection. Try again in ${m} min.`],
  [/^Puedes mandar (\d+) webhooks de prueba por minuto con esta llave\. Intenta de nuevo en (\d+) s\.$/, (_, n, s) => `You can send ${n} test webhooks per minute with this key. Try again in ${s} s.`],
  [/^Crea tus llaves desde la consola de Mongli\.mou/, () => "Create your keys from the Mongli.mou console or with curl from your server, not from another website."],
  [/^Las llaves de prueba no están configuradas en este servidor/, () => "Test keys aren't configured on this server (MONGLI_KEY_SECRET is missing). Try again later."],
  [/^La llave de API no es válida\./, () => "The API key isn't valid. Check that you copied all of it (it starts with sk_test_)."],
  [/^El encabezado Authorization debe tener la forma/, () => "The Authorization header must look like “Bearer sk_test_…”."],
  [/^La llave venció el (\S+)\. Las llaves de prueba duran (\d+) días/, (_, f, d) => `The key expired on ${f}. Test keys last ${d} days: create a new one in /consola.`],
  [/^Falta la llave de API\./, () => "The API key is missing. Send the header Authorization: Bearer sk_test_…"],
  [/^Una llave pública \(pk_test_\) no puede usar este endpoint privado/, () => "A publishable key (pk_test_) can't use this private endpoint. Use your secret sk_test_ key from your server."],
  [/^Ocurrió un error inesperado\./, () => "An unexpected error occurred. Try again."],
  [/^Escribe la URL de tu receptor/, () => "Enter your receiver URL (https://…)."],
  [/^La URL es demasiado larga\.$/, () => "The URL is too long."],
  [/^La URL no puede tener espacios ni caracteres de control\.$/, () => "The URL can't contain spaces or control characters."],
  [/^La URL no es válida\./, () => "The URL isn't valid. Use the form https://your-domain.com/webhooks."],
  [/^La URL no puede llevar usuario ni contraseña/, () => "The URL can't include a username or password (user:pass@host)."],
  [/^El host de la URL no puede ir %-codificado\.$/, () => "The URL host can't be %-encoded."],
  [/^Usa http:\/\/ o https:\/\/\.$/, () => "Use http:// or https://."],
  [/^Solo enviamos webhooks a URLs https:\/\/\.$/, () => "We only send webhooks to https:// URLs."],
  [/^Solo enviamos al puerto 443/, () => "We only send to port 443 (remove the “:port” from the URL)."],
  [/^Escribe la IP en formato normal/, () => "Write the IP in the normal format (a.b.c.d) or, better, use a domain."],
  [/^No enviamos a esa dirección: (.+)\.$/, (_, r) => `We don't send to that address: ${motivoIp(r)}.`],
  [/^(\S+) resuelve a una dirección no permitida: (.+)\.$/, (_, h, r) => `${h} resolves to an address that isn't allowed: ${motivoIp(r)}.`],
  [/^El dominio de la URL no es válido\.$/, () => "The URL's domain isn't valid."],
  [/^Usa un dominio público completo/, () => "Use a full public domain (for example, your-domain.com)."],
  [/^Ese nombre apunta a una red interna/, () => "That name points to an internal network; use a public domain."],
  [/^No encontramos el dominio (\S+) \(DNS\)\.$/, (_, h) => `We couldn't find the domain ${h} (DNS).`],
  [/^No encontramos el dominio (\S+)\.$/, (_, h) => `We couldn't find the domain ${h}.`],
  [/^El DNS de (\S+) no respondió en (\d+) s\.$/, (_, h, s) => `The DNS for ${h} didn't respond in ${s} s.`],
  [/^El campo «type» debe ser uno de: (.+)\.$/, (_, l) => `The “type” field must be one of: ${l}.`],
  [/^Falta el campo «(\w+)»/, (_, f) => `The “${f}” field is missing.`],
  [/^El campo «(\w+)» debe ser texto entre comillas/, (_, f) => `The “${f}” field must be a quoted string.`],
  [/^El campo «(\w+)» es demasiado largo\.$/, (_, f) => `The “${f}” field is too long.`],
  [/^Método no permitido\. Usa (.+)\.$/, (_, m) => `Method not allowed. Use ${m}.`],
];

function mensajeApi(lang: Lang, msg: string): string {
  if (lang === "es") return msg;
  for (const [re, f] of API_EN) {
    const m = re.exec(msg);
    if (m) return f(...m);
  }
  return msg;
}

type ApiErr = { status: number; code: string; message: string };
type Limits = { requestsPerMinute: number; webhookTestsPerMinute: number; keysPerHourPerIp: number; keyLifetimeDays: number };
type Created = {
  app: string;
  secretKey: string;
  publishableKey: string;
  createdAt: string;
  expiresAt: string;
  devSecret: boolean;
};
type Me = { app: string; mode: string; createdAt: string; expiresAt: string; revocable: boolean; limits: Limits };
type Secret = { secret: string; toleranceSeconds: number };
type Attempt = { attempt: number; sentAt: string; status: number | null; ok: boolean; latencyMs: number; excerpt: string; error?: string };
type TestResult = {
  delivered: boolean;
  url: string;
  event: { id: string; type: string };
  payload: string;
  headers: Record<string, string>;
  attempts: Attempt[];
};
type Load<T> = { state: "idle" | "loading" | "ok" | "error"; data?: T; error?: ApiErr };

async function api<T>(path: string, init: RequestInit & { key?: string; lang?: Lang } = {}): Promise<T> {
  const { key, lang = "es", ...rest } = init;
  const tx = TX[lang];
  let res: Response;
  try {
    res = await fetch(path, {
      ...rest,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw {
      status: 0,
      code: timeout ? "timeout" : "network",
      message: timeout ? tx.timeout : tx.network,
    } satisfies ApiErr;
  }
  const json = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
  if (!res.ok) {
    throw {
      status: res.status,
      code: json?.error?.code ?? "http_error",
      message: json?.error?.message ? mensajeApi(lang, json.error.message) : tx.http(res.status),
    } satisfies ApiErr;
  }
  return json as T;
}

const asErr = (e: unknown, lang: Lang): ApiErr =>
  e && typeof e === "object" && "code" in e ? (e as ApiErr) : { status: 0, code: "unknown", message: TX[lang].unknown };

const fmtDate = (iso: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-MX", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const mask = (v: string, keep = 10) => (v.length > keep + 6 ? `${v.slice(0, keep)}••••••${v.slice(-4)}` : v);

/* ------------------------------------------------------------------ */

export function ConsoleApp() {
  const toast = useToast();
  const lang = useLang();
  const tx = TX[lang];
  const [origin, setOrigin] = useState(SITE.url);
  const [key, setKey] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [showOnce, setShowOnce] = useState(false);
  const [remember, setRemember] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<ApiErr | null>(null);
  const [me, setMe] = useState<Load<Me>>({ state: "idle" });
  const [secret, setSecret] = useState<Load<Secret>>({ state: "idle" });
  const [pasted, setPasted] = useState("");
  const [pasteErr, setPasteErr] = useState<string | undefined>();
  const keyPanelRef = useRef<HTMLDivElement>(null);
  const crearRef = useRef<HTMLButtonElement>(null);

  const loadMe = useCallback(async (k: string) => {
    setMe({ state: "loading" });
    try {
      setMe({ state: "ok", data: await api<Me>("/api/v1/me", { key: k, lang }) });
    } catch (e) {
      setMe({ state: "error", error: asErr(e, lang) });
    }
  }, [lang]);

  const loadSecret = useCallback(async (k: string) => {
    setSecret({ state: "loading" });
    try {
      setSecret({ state: "ok", data: await api<Secret>("/api/v1/webhooks/secret", { key: k, lang }) });
    } catch (e) {
      setSecret({ state: "error", error: asErr(e, lang) });
    }
  }, [lang]);

  const activateKey = useCallback(
    (k: string) => {
      setKey(k);
      void loadMe(k);
      void loadSecret(k);
    },
    [loadMe, loadSecret],
  );

  // Origen real y llave recordada (solo en el navegador, después de montar).
  useEffect(() => {
    const t = setTimeout(() => {
      setOrigin(window.location.origin);
      let stored: string | null = null;
      try {
        stored = window.localStorage.getItem(STORAGE_KEY);
      } catch {
        /* almacenamiento bloqueado: seguimos sin llave recordada */
      }
      if (stored && /^sk_test_/.test(stored)) {
        setRemember(true);
        activateKey(stored);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [activateKey]);

  const persist = (k: string | null, on: boolean) => {
    try {
      if (on && k) window.localStorage.setItem(STORAGE_KEY, k);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* sin almacenamiento: la llave solo vive en esta pestaña */
    }
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setCreateErr(null);
    try {
      const data = await api<Created>("/api/v1/keys", { method: "POST", lang });
      setCreated(data);
      setShowOnce(true);
      persist(data.secretKey, remember);
      activateKey(data.secretKey);
      toast({ tone: "success", title: tx.createdTitle, body: tx.createdBody });
      requestAnimationFrame(() => keyPanelRef.current?.focus());
    } catch (e) {
      setCreateErr(asErr(e, lang));
    } finally {
      setCreating(false);
    }
  };

  /* Al mantener el botón, la llave se borra del navegador en ese momento; el panel se quita un poco después, cuando ya se vio
     «Llave olvidada» y se soltó la tecla. Mientras tanto, nada debe volver a guardarla. */
  const olvidando = useRef(false);
  const olvidarAlMantener = () => {
    olvidando.current = true;
    persist(null, false);
  };

  const forget = () => {
    persist(null, false);
    olvidando.current = false;
    setKey(null);
    setCreated(null);
    setShowOnce(false);
    setRemember(false);
    setMe({ state: "idle" });
    setSecret({ state: "idle" });
    toast({ tone: "info", title: tx.olvidada });
    /* El panel desaparece con el foco adentro: se lo pasamos al botón que toma su lugar. */
    requestAnimationFrame(() => crearRef.current?.focus());
  };

  const onPaste = (e: React.FormEvent) => {
    e.preventDefault();
    const v = pasted.trim();
    if (!/^sk_test_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(v)) {
      setPasteErr(v.startsWith("pk_test_") ? tx.pastePk : v.startsWith("sk_test_") ? tx.pasteIncompleta : tx.pasteBad);
      return;
    }
    setPasteErr(undefined);
    setPasted("");
    setCreated(null);
    setShowOnce(false);
    persist(v, remember);
    activateKey(v);
  };

  const toggleRemember = (on: boolean) => {
    if (olvidando.current) return; // ya se olvidó: no volver a guardarla
    setRemember(on);
    persist(key, on);
  };

  return (
    <div className="grid min-w-0 gap-6">
      {/* 1. Llave */}
      <Card className="min-w-0 overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="accent">{tx.modoPrueba}</Badge>
              <Badge tone="neutral">{tx.sinBd}</Badge>
            </div>
            <h2 className="text-h3 flex items-center gap-2 text-ink">
              <KeyRound className="size-5 shrink-0 text-banana-fg" aria-hidden /> {tx.h1}
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-muted">
              {tx.keyIntro[0]}
              <code className="font-mono text-ink">sk_test_</code>
              {tx.keyIntro[1]}
              <code className="font-mono text-ink">pk_test_</code>
              {tx.keyIntro[2]}
              <strong className="text-ink">{tx.keyIntro[3]}</strong>
              {tx.keyIntro[4]}
            </p>
          </div>
          {!key && (
            <Button ref={crearRef} onClick={create} disabled={creating} className="w-full shrink-0 sm:w-auto">
              {creating ? <BananaSpinner className="size-5" /> : <KeyRound className="size-4" aria-hidden />}
              {creating ? tx.creando : tx.crear}
            </Button>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {createErr && (
            <ErrorBox err={createErr} onRetry={create} retryLabel={tx.reintentar} className="mb-5" />
          )}

          {!key && !createErr && (
            <form onSubmit={onPaste} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label={tx.pegaLabel}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="sk_test_…"
                autoComplete="off"
                spellCheck={false}
                error={pasteErr}
                className="min-w-0"
              />
              <Button type="submit" variant="secondary" className="w-full sm:w-auto">
                {tx.usar}
              </Button>
            </form>
          )}

          {key && (
            <div ref={keyPanelRef} tabIndex={-1} className="grid min-w-0 gap-4 outline-none">
              {showOnce && created ? (
                <div className="min-w-0 rounded-xl border border-banana/50 bg-banana-soft p-4" role="region" aria-label={tx.recienCreada}>
                  <p className="flex items-start gap-2 text-sm font-semibold text-ink">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-banana-fg" aria-hidden />
                    {tx.copiaAhora}
                  </p>
                  <div className="mt-3 flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
                    <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">
                      {created.secretKey}
                    </code>
                    <CopyButton value={created.secretKey} label={tx.copiarSecreta} />
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    {tx.soloServidor}
                  </p>
                  <Button variant="secondary" className="mt-3" onClick={() => setShowOnce(false)}>
                    <Check className="size-4" aria-hidden /> {tx.yaGuarde}
                  </Button>
                </div>
              ) : (
                <KeyRow label={tx.llaveSecreta} value={mask(key, 14)} tx={tx} />
              )}

              {created && <KeyRow label={tx.llavePublica} value={created.publishableKey} copy hint={tx.publicaHint} tx={tx} />}
              {created?.devSecret && (
                <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {tx.devSecret}
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-h-11 items-center gap-3 text-sm text-ink">
                  <InterruptorElastico id="recordar-llave" checked={remember} onCheckedChange={toggleRemember} describedBy="recordar-llave-nota" />
                  <div>
                    <label htmlFor="recordar-llave" className="cursor-pointer">
                      {tx.recordar}
                    </label>
                    <p id="recordar-llave-nota" className="text-xs text-subtle">
                      {tx.recordarHint}
                    </p>
                  </div>
                </div>
                <OlvidarLlave
                  alMantener={olvidarAlMantener}
                  alTerminar={() => {
                    if (olvidando.current) forget(); // si ya se confirmó en el diálogo, no repetir
                  }}
                  alConfirmar={forget}
                />
              </div>
            </div>
          )}
        </div>
      </Card>

      {key && (
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <MeCard load={me} onRetry={() => loadMe(key)} onForget={forget} />
          <SecretCard load={secret} onRetry={() => loadSecret(key)} />
        </div>
      )}

      {key && <WebhookTester sk={key} />}

      {/* Snippets */}
      <Card className="min-w-0 p-5 sm:p-6">
        <h2 className="text-h3 text-ink">{tx.verificaH}</h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          {tx.verifica[0]}
          <strong className="text-ink">Standard Webhooks</strong>
          {tx.verifica[1]}
          <code className="font-mono text-ink">webhook-id</code>, <code className="font-mono text-ink">webhook-timestamp</code>
          {tx.verifica[2]}
          <code className="font-mono text-ink">webhook-signature</code>
          {tx.verifica[3]}
        </p>
        <CodeTabs
          className="mt-4"
          tabs={[
            { label: "Node", lang: "ts", code: VERIFY_NODE[lang] },
            { label: "cURL", lang: "bash", code: curlSnippet(origin, lang) },
          ]}
        />
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function KeyRow({ label, value, copy, hint, tx }: { label: string; value: string; copy?: boolean; hint?: string; tx: Tx }) {
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-sm font-medium text-ink">{label}</p>
      <div className="flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
        <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">{value}</code>
        {copy && <CopyButton value={value} label={tx.copiar(label)} />}
      </div>
      {hint && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
    </div>
  );
}

function ErrorBox({
  err,
  onRetry,
  retryLabel,
  className = "",
}: {
  err: ApiErr;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  const lang = useLang();
  return (
    <div role="alert" className={`flex min-w-0 gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 ${className}`}>
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
      <div className="min-w-0">
        <p className="break-words font-semibold text-ink">{err.message}</p>
        <p className="mt-1 font-mono text-xs text-muted">
          {err.status ? `HTTP ${err.status} · ` : ""}
          {err.code}
        </p>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry} className="mt-3">
            <RotateCcw className="size-4" aria-hidden /> {retryLabel ?? TX[lang].reintentar}
          </Button>
        )}
      </div>
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="flex min-h-24 items-center justify-center text-sm text-muted">
      <BananaSpinner className="size-5 text-banana" label={label} />
    </div>
  );
}

const KEY_DEAD = new Set(["invalid_api_key", "expired_api_key"]);

function MeCard({ load, onRetry, onForget }: { load: Load<Me>; onRetry: () => void; onForget: () => void }) {
  const lang = useLang();
  const tx = TX[lang];
  const d = load.data;
  return (
    <Card className="min-w-0 p-5 sm:p-6">
      <h2 className="text-h3 text-ink">{tx.meH}</h2>
      <p className="mt-1 font-mono text-xs text-subtle">GET /api/v1/me</p>
      <div className="mt-4">
        {load.state === "loading" && <Loading label={tx.leyendo} />}
        {load.state === "error" && load.error && (
          <ErrorBox
            err={load.error}
            onRetry={KEY_DEAD.has(load.error.code) ? onForget : onRetry}
            retryLabel={KEY_DEAD.has(load.error.code) ? tx.olvidarCrear : tx.reintentar}
          />
        )}
        {load.state === "ok" && d && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
            <dt className="text-muted">App</dt>
            <dd className="min-w-0 break-all font-mono text-ink">{d.app}</dd>
            <dt className="text-muted">{tx.modo}</dt>
            <dd>
              <Badge tone="accent">{tx.prueba}</Badge>
            </dd>
            <dt className="text-muted">{tx.creada}</dt>
            <dd className="tabular text-ink">{fmtDate(d.createdAt, lang)}</dd>
            <dt className="text-muted">{tx.vence}</dt>
            <dd className="tabular text-ink">{fmtDate(d.expiresAt, lang)}</dd>
            <dt className="text-muted">{tx.limite}</dt>
            <dd className="text-ink">{tx.limiteV(d.limits.requestsPerMinute)}</dd>
            <dt className="text-muted">Webhooks</dt>
            <dd className="text-ink">{tx.webhooksV(d.limits.webhookTestsPerMinute)}</dd>
            <dt className="text-muted">{tx.revocable}</dt>
            <dd className="text-ink">{d.revocable ? tx.si : tx.noVence}</dd>
          </dl>
        )}
      </div>
    </Card>
  );
}

function SecretCard({ load, onRetry }: { load: Load<Secret>; onRetry: () => void }) {
  const tx = TX[useLang()];
  const [reveal, setReveal] = useState(false);
  const d = load.data;
  return (
    <Card className="min-w-0 p-5 sm:p-6">
      <h2 className="text-h3 text-ink">{tx.secretH}</h2>
      <p className="mt-1 font-mono text-xs text-subtle">GET /api/v1/webhooks/secret</p>
      <div className="mt-4">
        {load.state === "loading" && <Loading label={tx.pidiendo} />}
        {load.state === "error" && load.error && KEY_DEAD.has(load.error.code) && (
          <p className="text-sm text-muted">{tx.necesitas}</p>
        )}
        {load.state === "error" && load.error && !KEY_DEAD.has(load.error.code) && (
          <ErrorBox err={load.error} onRetry={onRetry} />
        )}
        {load.state === "ok" && d && (
          <div className="grid min-w-0 gap-3">
            <div className="flex min-w-0 items-start gap-1 rounded-lg bg-code py-1 pl-3 pr-1">
              <code className="min-w-0 flex-1 break-all py-2.5 font-mono text-[13px] leading-relaxed text-[#e9e6d6]">
                {reveal ? d.secret : mask(d.secret, 10)}
              </code>
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                aria-label={reveal ? tx.ocultar : tx.mostrar}
                aria-pressed={reveal}
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#b4b8a7] transition-colors hover:bg-white/5 hover:text-[#ffd23f]"
              >
                {reveal ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
              <CopyButton value={d.secret} label={tx.copiarWh} />
            </div>
            <p className="text-sm text-muted">
              {tx.guardalo[0]}
              <code className="font-mono text-ink">MONGLI_WEBHOOK_SECRET</code>
              {tx.guardalo[1]}
              {Math.round(d.toleranceSeconds / 60)}
              {tx.guardalo[2]}
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */

function WebhookTester({ sk }: { sk: string }) {
  const lang = useLang();
  const tx = TX[lang];
  const typeId = useId();
  const [url, setUrl] = useState("");
  const [type, setType] = useState<string>(EVENT_TYPES[0].value);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [fieldErr, setFieldErr] = useState<string | undefined>();

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending) return;
    const u = url.trim();
    if (!u) {
      setFieldErr(tx.urlVacia);
      return;
    }
    if (!/^https?:\/\//i.test(u)) {
      setFieldErr(tx.urlHttps);
      return;
    }
    setFieldErr(undefined);
    setErr(null);
    setResult(null);
    setSending(true);
    try {
      setResult(await api<TestResult>("/api/v1/webhooks/test", { method: "POST", key: sk, lang, body: JSON.stringify({ url: u, type }) }));
    } catch (x) {
      const a = asErr(x, lang);
      if (a.status === 400 && a.code.startsWith("url_")) setFieldErr(a.message);
      else if (a.status === 400 && (a.code === "invalid_url" || a.code === "dns_failed")) setFieldErr(a.message);
      else setErr(a);
    } finally {
      setSending(false);
    }
  };

  const lastOk = result?.attempts.find((a) => a.ok);

  return (
    <Card className="min-w-0 overflow-hidden">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge tone="accent">{tx.simulado}</Badge>
          <Badge tone="neutral">{tx.intentos3}</Badge>
        </div>
        <h2 className="text-h3 flex items-center gap-2 text-ink">
          <Webhook className="size-5 shrink-0 text-banana-fg" aria-hidden /> {tx.whH}
        </h2>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          {tx.whIntro[0]}
          <code className="font-mono text-ink">&quot;simulated&quot;: true</code>
          {tx.whIntro[1]}
        </p>
      </div>

      <form onSubmit={send} className="grid gap-4 p-5 sm:p-6 md:grid-cols-[1fr_16rem]" noValidate>
        <Input
          label={tx.urlLabel}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={tx.urlPlaceholder}
          autoComplete="off"
          spellCheck={false}
          error={fieldErr}
          hint={tx.urlHint}
          className="min-w-0"
        />
        <div className="min-w-0">
          <label htmlFor={typeId} className="mb-1.5 block text-sm font-medium text-ink">
            {tx.tipo}
          </label>
          <select
            id={typeId}
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="min-h-11 w-full min-w-0 cursor-pointer rounded-xl border border-line-strong bg-surface-2 px-4 py-2.5 text-base text-ink outline-none transition-colors focus:border-accent"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label[lang]}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <Button type="submit" disabled={sending} className="w-full sm:w-auto">
            {sending ? <BananaSpinner className="size-5" /> : <Send className="size-4" aria-hidden />}
            {sending ? tx.enviando : tx.mandar}
          </Button>
        </div>
      </form>

      <div className="border-t border-line p-5 sm:p-6" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {err ? (
            <motion.div key="err" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <ErrorBox err={err} onRetry={err.status === 429 ? undefined : () => void send()} />
            </motion.div>
          ) : result ? (
            <motion.div
              key={result.event.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="grid min-w-0 gap-4"
            >
              {result.delivered ? (
                <p className="flex items-start gap-2 rounded-xl border border-leaf/40 bg-leaf-soft p-4 font-semibold text-ink">
                  <Check className="mt-0.5 size-5 shrink-0 text-leaf-fg" aria-hidden />
                  <span className="min-w-0">
                    {tx.entregado} {lastOk?.attempt}{" "}
                    <span className="whitespace-nowrap font-mono text-sm font-semibold text-muted">
                      HTTP {lastOk?.status} · {lastOk?.latencyMs} ms
                    </span>
                  </span>
                </p>
              ) : (
                <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger-soft p-4 font-semibold text-ink">
                  <TriangleAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
                  <span className="min-w-0">
                    {tx.noEntregado(result.attempts.length)}
                  </span>
                </p>
              )}

              <ol className="grid gap-2" aria-label={tx.registro}>
                {result.attempts.map((a) => (
                  <li key={a.attempt} className="min-w-0 rounded-xl border border-line bg-surface-2 p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-ink">
                        {tx.intento} {a.attempt}
                      </span>
                      <span className={`font-mono text-xs font-semibold ${a.ok ? "text-leaf-fg" : "text-danger"}`}>
                        {a.status === null ? tx.sinRespuesta : `HTTP ${a.status}`}
                      </span>
                      <span className="tabular font-mono text-xs text-muted">{a.latencyMs} ms</span>
                      <span className="tabular font-mono text-xs text-subtle">{a.sentAt.slice(11, 19)} UTC</span>
                    </div>
                    {a.error && <p className="mt-1.5 break-words text-muted">{errorIntento(lang, a.error)}</p>}
                    {a.excerpt && (
                      <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-code p-2.5 font-mono text-xs text-[#e9e6d6]">
                        {a.excerpt}
                      </pre>
                    )}
                  </li>
                ))}
              </ol>

              <CodeBlock
                lang="http"
                title={tx.ultimo}
                maxHeight="20rem"
                code={`POST ${result.url}\n${Object.entries(result.headers)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join("\n")}\n\n${JSON.stringify(JSON.parse(result.payload), null, 2)}`}
              />
              <p className="text-xs text-subtle">
                {tx.sangria}
              </p>
            </motion.div>
          ) : (
            <motion.p key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-sm text-muted">
              {tx.aquiVeras}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}
