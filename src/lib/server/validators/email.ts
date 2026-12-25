import { resolveMx as dnsResolveMx } from "node:dns/promises";
import { domainToASCII, domainToUnicode } from "node:url";
import disposableData from "../data/disposable-domains.json";
import { EXTERNAL_TIMEOUT_MS } from "../http";

/**
 * Verificación de correo sin enviar nada:
 * - sintaxis (subconjunto práctico de RFC 5321/5322, sin comillas ni IP literales); los dominios
 *   internacionalizados (compañía.mx) se validan y se consultan en su forma punycode (xn--compaa-7va5a.mx),
 * - registros MX por DNS (con timeout),
 * - dominio desechable (lista pública disposable-email-domains),
 * - buzón de rol (admin@, info@, ventas@...),
 * - sugerencia de typo en dominios populares.
 */

const DISPOSABLE = new Set<string>((disposableData as { domains: string[] }).domains);

export const ROLE_LOCAL_PARTS = new Set([
  "abuse", "admin", "administracion", "administrator", "billing", "careers", "cobranza", "compras",
  "contact", "contacto", "contabilidad", "facturacion", "facturas", "finanzas", "hello", "help",
  "hola", "hostmaster", "hr", "info", "informacion", "jobs", "legal", "mail", "marketing",
  "newsletter", "no-reply", "noreply", "no_reply", "office", "pagos", "postmaster", "prensa",
  "press", "privacy", "privacidad", "rh", "recursoshumanos", "root", "sales", "security",
  "soporte", "support", "team", "equipo", "ventas", "webmaster",
]);

const TYPOS: Readonly<Record<string, string>> = {
  "gmial.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmaill.com": "gmail.com",
  "hotmal.com": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmil.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "homail.com": "hotmail.com",
  "hotamil.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outllok.com": "outlook.com",
  "outloo.com": "outlook.com",
  "otlook.com": "outlook.com",
  "outlook.con": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "yaho.com.mx": "yahoo.com.mx",
  "iclod.com": "icloud.com",
  "icloud.co": "icloud.com",
  "icoud.com": "icloud.com",
};

const POPULAR = [
  "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "icloud.com", "live.com",
  "hotmail.es", "outlook.es", "yahoo.com.mx", "live.com.mx", "prodigy.net.mx", "protonmail.com", "proton.me",
];

const LOCAL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function splitEmail(input: string): { local: string; domain: string } | null {
  const email = input.trim();
  const at = email.lastIndexOf("@");
  if (at <= 0 || at === email.length - 1) return null;
  return { local: email.slice(0, at), domain: email.slice(at + 1).normalize("NFC").toLowerCase() };
}

/**
 * Dominio en ASCII para validar y consultar el DNS: los IDN pasan a punycode (UTS #46, igual que el navegador).
 * "" si no se puede convertir. Un dominio que ya es ASCII se deja igual (las reglas de etiqueta lo revisan después).
 */
export function asciiDomain(domain: string): string {
  const d = domain.normalize("NFC").toLowerCase();
  const ascii = /^[\x00-\x7f]*$/.test(d) ? d : domainToASCII(d);
  if (!ascii || !ascii.includes("xn--")) return ascii;
  // domainToASCII no revisa guiones (CheckHyphens=false): «-compañía.mx» saldría como «xn---compaa-….mx». Se revisan
  // DESPUÉS del mapeo UTS #46, que convierte otros guiones (U+FF0D de ancho completo, U+FE63 pequeño…) en «-»,
  // decodificando las etiquetas xn-- (también las que ya llegaron en punycode).
  const unicode = domainToUnicode(ascii);
  if (!unicode || unicode.split(".").some((l) => l.startsWith("-") || l.endsWith("-"))) return "";
  // Punycode inválido: "". domainToUnicode deja tal cual la etiqueta xn-- que no sabe decodificar («xn--a», «xn--zz»),
  // así que se exige que cada etiqueta xn-- se decodifique (deje de empezar con «xn--») y que el viaje de ida y vuelta
  // dé el mismo dominio.
  const asciiLabels = ascii.split(".");
  const unicodeLabels = unicode.split(".");
  if (asciiLabels.length !== unicodeLabels.length) return "";
  if (asciiLabels.some((l, i) => l.startsWith("xn--") && unicodeLabels[i].startsWith("xn--"))) return "";
  if (domainToASCII(unicode) !== ascii) return "";
  return ascii;
}

export function normalizeEmail(input: string): string {
  const parts = splitEmail(input);
  return parts ? `${parts.local}@${parts.domain}` : input.trim();
}

export function isValidSyntax(input: string): boolean {
  const email = input.trim();
  if (email.length > 254) return false;
  const parts = splitEmail(email);
  if (!parts) return false;
  const { local } = parts;
  if (local.length > 64 || !LOCAL_RE.test(local)) return false;
  const domain = asciiDomain(parts.domain);
  if (!domain) return false;
  if (domain.length > 253 || local.length + 1 + domain.length > 254) return false;
  const labels = domain.split(".");
  if (labels.length < 2) return false;
  if (!labels.every((l) => LABEL_RE.test(l))) return false;
  const tld = labels[labels.length - 1];
  return /^[a-z]{2,63}$/.test(tld) || /^xn--[a-z0-9-]{2,59}$/.test(tld);
}

/** El dominio o cualquiera de sus dominios padre está en la lista. */
export function isDisposableDomain(domain: string): boolean {
  const labels = domain.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (DISPOSABLE.has(labels.slice(i).join("."))) return true;
  }
  return false;
}

export function isRoleLocal(local: string): boolean {
  const base = local.toLowerCase().split("+")[0];
  return ROLE_LOCAL_PARTS.has(base);
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Sugerencia de corrección. Los typos conocidos siempre se sugieren; la
 * distancia de edición solo se usa si el dominio no tiene MX (para no
 * «corregir» dominios reales como mail.com).
 */
export function suggestDomain(domain: string, hasMx: boolean | null): string | null {
  const d = domain.toLowerCase();
  if (TYPOS[d]) return TYPOS[d];
  if (POPULAR.includes(d) || hasMx) return null;
  let best: string | null = null;
  let bestDist = 3;
  for (const p of POPULAR) {
    const dist = levenshtein(d, p);
    if (dist > 0 && dist < bestDist) {
      best = p;
      bestDist = dist;
    }
  }
  return best;
}

export type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

/** Hosts MX ordenados por prioridad. [] si no hay, null si el DNS no respondió a tiempo. */
export async function lookupMx(
  domain: string,
  resolver: MxResolver = dnsResolveMx,
  timeoutMs = EXTERNAL_TIMEOUT_MS,
): Promise<string[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    const result = await Promise.race([resolver(domain), timeout]);
    if (result === "timeout") return null;
    return result
      .filter((r) => r.exchange && r.exchange !== ".") // MX nulo (RFC 7505) = no recibe correo
      .sort((a, b) => a.priority - b.priority)
      .map((r) => r.exchange.toLowerCase());
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "NXDOMAIN") return [];
    if (code === "ETIMEOUT" || code === "ECONNREFUSED" || code === "ESERVFAIL") return null;
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type EmailResult = {
  ok: boolean;
  email: string;
  /** El mismo correo con el dominio en punycode (igual a email si ya era ASCII). null si la sintaxis no es válida. */
  emailAscii: string | null;
  checks: { syntax: boolean; mx: boolean; disposable: boolean; role: boolean };
  mx: string[];
  suggestion: string | null;
};

export async function verifyEmail(input: string, resolver?: MxResolver): Promise<EmailResult> {
  const email = normalizeEmail(input);
  const syntax = isValidSyntax(email);
  const parts = splitEmail(email);

  if (!syntax || !parts) {
    const typo = parts ? suggestDomain(parts.domain, null) : null;
    return {
      ok: false,
      email,
      emailAscii: null,
      checks: { syntax: false, mx: false, disposable: false, role: false },
      mx: [],
      suggestion: typo && parts ? `${parts.local}@${typo}` : null,
    };
  }

  // La sintaxis ya garantizó que el dominio se puede convertir: todo lo demás usa la forma ASCII.
  const domain = asciiDomain(parts.domain);
  const disposable = isDisposableDomain(domain);
  const role = isRoleLocal(parts.local);
  const mxHosts = await lookupMx(domain, resolver);
  const hasMx = mxHosts !== null && mxHosts.length > 0;
  const typo = suggestDomain(domain, hasMx);

  return {
    ok: syntax && hasMx && !disposable,
    email,
    emailAscii: `${parts.local}@${domain}`,
    checks: { syntax, mx: hasMx, disposable, role },
    mx: mxHosts ?? [],
    suggestion: typo ? `${parts.local}@${typo}` : null,
  };
}
