/**
 * Protección SSRF para los envíos salientes (webhooks de prueba).
 *
 * Capas:
 * 1. URL: solo https y puerto 443; sin usuario/contraseña; sin hosts numéricos raros
 *    (decimal, octal, hex, abreviados), sin %-codificación en el host; nombres con punto
 *    y sin sufijos internos (.local, .internal, localhost…).
 *    En desarrollo (NODE_ENV !== "production") se permite http(s)://localhost|127.0.0.1|[::1]
 *    en cualquier puerto, para probar con un receptor local.
 * 2. DNS: resolvemos el nombre y TODAS las IP deben ser públicas (bloqueamos privadas, loopback,
 *    link-local, CGNAT, multicast, 0.0.0.0, metadatos, IPv4 mapeado/compatible en IPv6, NAT64, 6to4…).
 *    Se resuelve con c-ares (dns.Resolver: A + AAAA), no con getaddrinfo: un DNS lento a propósito
 *    no ocupa los 4 hilos del threadpool de libuv (que también usan fs y crypto). Tope de 3 s.
 * 3. Conexión: la verificación vive en el `lookup` del socket, así que la IP comprobada es
 *    exactamente la IP a la que nos conectamos (sin ventana para DNS rebinding).
 * 4. Envío: sin seguir redirecciones (un 3xx cuenta como fallo), timeout de 5 s, respuesta
 *    leída con tope de bytes.
 * La excepción de localhost depende de isProduction() (NODE_ENV o despliegue de Vercel).
 */

import { lookup as dnsLookup, promises as dnsPromises, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { isProduction } from "./apikeys";

export const OUTBOUND_TIMEOUT_MS = 5_000;
/** Tope para resolver un nombre (revisión previa y lookup del socket). */
export const DNS_TIMEOUT_MS = 3_000;
export const OUTBOUND_MAX_RESPONSE_BYTES = 4 * 1024;

export class SsrfError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "SsrfError";
  }
}

export type SafeTarget = {
  url: URL;
  /** Host sin corchetes, listo para el socket. */
  host: string;
  port: number;
  /** Solo true en desarrollo con un destino localhost explícito. */
  allowLoopback: boolean;
};

/* ------------------------------------------------------------------ */
/* IPs                                                                 */
/* ------------------------------------------------------------------ */

type Cidr4 = [number, number, string];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function cidr4(base: string, bits: number, reason: string): Cidr4 {
  const n = ipv4ToInt(base)!;
  return [n, bits, reason];
}

const BLOCKED_V4: Cidr4[] = [
  cidr4("0.0.0.0", 8, "dirección no especificada (0.0.0.0/8)"),
  cidr4("10.0.0.0", 8, "red privada (10.0.0.0/8)"),
  cidr4("100.64.0.0", 10, "CGNAT (100.64.0.0/10)"),
  cidr4("127.0.0.0", 8, "loopback (127.0.0.0/8)"),
  cidr4("169.254.169.254", 32, "servicio de metadatos de la nube (169.254.169.254)"),
  cidr4("169.254.0.0", 16, "link-local (169.254.0.0/16)"),
  cidr4("172.16.0.0", 12, "red privada (172.16.0.0/12)"),
  cidr4("192.0.0.0", 24, "reservada IETF (192.0.0.0/24)"),
  cidr4("192.0.2.0", 24, "red de documentación (192.0.2.0/24)"),
  cidr4("192.88.99.0", 24, "relay 6to4 (192.88.99.0/24)"),
  cidr4("192.168.0.0", 16, "red privada (192.168.0.0/16)"),
  cidr4("198.18.0.0", 15, "red de pruebas (198.18.0.0/15)"),
  cidr4("198.51.100.0", 24, "red de documentación (198.51.100.0/24)"),
  cidr4("203.0.113.0", 24, "red de documentación (203.0.113.0/24)"),
  cidr4("224.0.0.0", 4, "multicast (224.0.0.0/4)"),
  cidr4("240.0.0.0", 4, "reservada (240.0.0.0/4 y broadcast)"),
];

function inCidr4(n: number, [base, bits]: Cidr4): boolean {
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~((1 << (32 - bits)) - 1)) >>> 0;
  return ((n & mask) >>> 0) === ((base & mask) >>> 0);
}

/** Expande una IPv6 a 8 grupos de 16 bits. Devuelve null si no es válida. */
export function expandIPv6(input: string): number[] | null {
  let ip = input.toLowerCase();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  if (ip.includes("%")) return null; // zona (fe80::1%eth0): no la aceptamos
  if (isIP(ip) !== 6) return null;
  // IPv4 incrustada al final (::ffff:1.2.3.4)
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    if (n === null) return null;
    ip = ip.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  const groups = [...head, ...Array(fill).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  const out = groups.map((g) => parseInt(g, 16));
  return out.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff) ? null : out;
}

/**
 * Motivo por el que una IP no se puede usar como destino, o null si es pública.
 * Con allowLoopback (solo desarrollo) se aceptan 127.0.0.0/8 y ::1.
 */
export function blockedIpReason(ip: string, allowLoopback = false): string | null {
  const v = isIP(ip.replace(/^\[|\]$/g, ""));
  if (v === 4) {
    const n = ipv4ToInt(ip);
    if (n === null) return "IPv4 con formato no canónico";
    if (allowLoopback && inCidr4(n, cidr4("127.0.0.0", 8, ""))) return null;
    for (const c of BLOCKED_V4) if (inCidr4(n, c)) return c[2];
    return null;
  }
  if (v === 6) {
    const g = expandIPv6(ip);
    if (!g) return "IPv6 no válida o con zona";
    const zeros = (k: number) => g.slice(0, k).every((x) => x === 0);
    if (zeros(8)) return "dirección no especificada (::)";
    if (zeros(7) && g[7] === 1) return allowLoopback ? null : "loopback (::1)";
    if (zeros(5) && g[5] === 0xffff) return "IPv4 mapeada en IPv6 (::ffff:0:0/96)";
    if (zeros(6)) return "IPv4 compatible en IPv6 (::/96)";
    if (g[0] === 0x64 && g[1] === 0xff9b) return "NAT64 (64:ff9b::/96)";
    if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return "descarte (100::/64)";
    if (g[0] === 0xfd00 && g[1] === 0x0ec2 && g.slice(2, 7).every((x) => x === 0) && g[7] === 0x254) {
      return "servicio de metadatos de la nube (fd00:ec2::254)";
    }
    if ((g[0] & 0xfe00) === 0xfc00) return "red privada IPv6 (fc00::/7)";
    if ((g[0] & 0xffc0) === 0xfe80) return "link-local IPv6 (fe80::/10)";
    if ((g[0] & 0xffc0) === 0xfec0) return "site-local IPv6 (fec0::/10)";
    if ((g[0] & 0xff00) === 0xff00) return "multicast IPv6 (ff00::/8)";
    if (g[0] === 0x2001 && g[1] === 0x0db8) return "red de documentación IPv6 (2001:db8::/32)";
    if (g[0] === 0x2001 && g[1] < 0x0200) return "bloque de protocolos IETF (2001::/23, incluye Teredo)";
    if (g[0] === 0x2002) return "6to4 (2002::/16)";
    if ((g[0] & 0xe000) !== 0x2000) return "fuera del unicast global (2000::/3)";
    return null;
  }
  return "no es una IP";
}

/* ------------------------------------------------------------------ */
/* URL                                                                 */
/* ------------------------------------------------------------------ */

const LOCAL_DEV_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const BLOCKED_SUFFIXES = [".localhost", ".local", ".localdomain", ".internal", ".intranet", ".lan", ".home.arpa", ".corp", ".arpa"];
const NUMERIC_LABEL = /^(0x[0-9a-f]*|\d+)$/i;

/** Host tal como lo escribió el usuario (antes de que URL lo normalice). */
function rawAuthority(raw: string): { userinfo: boolean; host: string } | null {
  const m = /^[a-z][a-z0-9+.-]*:[/\\]{2}([^/?#\\]*)/i.exec(raw.trim());
  if (!m) return null;
  const authority = m[1];
  const at = authority.lastIndexOf("@");
  const hostPort = at >= 0 ? authority.slice(at + 1) : authority;
  let host = hostPort;
  if (hostPort.startsWith("[")) host = hostPort.slice(0, hostPort.indexOf("]") + 1);
  else if (hostPort.includes(":")) host = hostPort.slice(0, hostPort.lastIndexOf(":"));
  return { userinfo: at >= 0, host: host.toLowerCase() };
}

/**
 * Revisa una URL de destino (sin red). Lanza SsrfError con un mensaje en español.
 * `devLocalhost` permite http(s)://localhost en desarrollo; por defecto, solo fuera de producción.
 */
export function checkWebhookUrl(raw: string, devLocalhost = !isProduction()): SafeTarget {
  const fail = (code: string, message: string): never => {
    throw new SsrfError(code, message);
  };
  if (typeof raw !== "string" || raw.trim() === "") fail("invalid_url", "Escribe la URL de tu receptor (https://…).");
  if (raw.length > 2048) fail("invalid_url", "La URL es demasiado larga.");
  if (/[\s\u0000-\u001f\u007f]/.test(raw.trim())) fail("invalid_url", "La URL no puede tener espacios ni caracteres de control.");

  const auth = rawAuthority(raw);
  if (!auth) fail("invalid_url", "La URL no es válida. Usa la forma https://tu-dominio.com/webhooks.");
  if (auth!.userinfo) fail("url_credentials", "La URL no puede llevar usuario ni contraseña (user:pass@host).");
  if (auth!.host.includes("%")) fail("url_host_encoded", "El host de la URL no puede ir %-codificado.");

  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return fail("invalid_url", "La URL no es válida. Usa la forma https://tu-dominio.com/webhooks.");
  }
  if (url.username || url.password) fail("url_credentials", "La URL no puede llevar usuario ni contraseña (user:pass@host).");

  const hostname = url.hostname.toLowerCase();
  const bare = hostname.replace(/^\[|\]$/g, "");

  // Excepción de desarrollo: receptor local para pruebas.
  if (devLocalhost && LOCAL_DEV_HOSTS.has(hostname) && LOCAL_DEV_HOSTS.has(auth!.host)) {
    if (url.protocol !== "http:" && url.protocol !== "https:") fail("url_scheme", "Usa http:// o https://.");
    const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
    return { url, host: bare, port, allowLoopback: true };
  }

  if (url.protocol !== "https:") fail("url_scheme", "Solo enviamos webhooks a URLs https://.");
  if (url.port && url.port !== "443") fail("url_port", "Solo enviamos al puerto 443 (quita el «:puerto» de la URL).");

  // Hosts numéricos raros: 2130706433, 0x7f.1, 0177.0.0.1, 127.1…
  const rawHost = auth!.host.replace(/\.$/, "");
  const labels = rawHost.split(".");
  if (!rawHost.startsWith("[") && NUMERIC_LABEL.test(labels[labels.length - 1] ?? "")) {
    if (ipv4ToInt(rawHost) === null) {
      fail("url_numeric_host", "Escribe la IP en formato normal (a.b.c.d) o, mejor, usa un dominio.");
    }
  }

  const ipVersion = isIP(bare);
  if (ipVersion) {
    const reason = blockedIpReason(bare);
    if (reason) fail("url_blocked_ip", `No enviamos a esa dirección: ${reason}.`);
    return { url, host: bare, port: 443, allowLoopback: false };
  }

  if (hostname.length > 253 || !/^[a-z0-9.-]+$/.test(hostname)) fail("invalid_url", "El dominio de la URL no es válido.");
  const name = hostname.replace(/\.$/, "");
  if (!name.includes(".")) fail("url_internal_host", "Usa un dominio público completo (por ejemplo, tu-dominio.com).");
  if (name === "localhost" || BLOCKED_SUFFIXES.some((s) => name.endsWith(s))) {
    fail("url_internal_host", "Ese nombre apunta a una red interna; usa un dominio público.");
  }
  return { url, host: name, port: 443, allowLoopback: false };
}

/* ------------------------------------------------------------------ */
/* DNS                                                                 */
/* ------------------------------------------------------------------ */

export type Resolver = (hostname: string) => Promise<LookupAddress[]>;

/** c-ares con timeout propio; no bloquea hilos del threadpool como getaddrinfo. */
const cares = new dnsPromises.Resolver({ timeout: 1_500, tries: 2 });

const systemResolver: Resolver = async (hostname) => {
  // "localhost" solo llega aquí con la excepción de desarrollo: va por getaddrinfo (archivo hosts).
  if (hostname === "localhost") {
    return new Promise((resolve, reject) => {
      dnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => (err ? reject(err) : resolve(addresses)));
    });
  }
  // Una IP literal no pasa por DNS (c-ares la rechaza): se entrega tal cual y assertPublicAddresses la revisa igual.
  const literal = hostname.replace(/^\[|\]$/g, "");
  if (isIP(literal)) return [{ address: literal, family: isIP(literal) }];
  const [v4, v6] = await Promise.allSettled([cares.resolve4(hostname), cares.resolve6(hostname)]);
  const out: LookupAddress[] = [];
  if (v4.status === "fulfilled") out.push(...v4.value.map((address) => ({ address, family: 4 })));
  if (v6.status === "fulfilled") out.push(...v6.value.map((address) => ({ address, family: 6 })));
  if (out.length === 0) throw v4.status === "rejected" ? v4.reason : new Error("ENOTFOUND");
  return out;
};

/** Todas las IP deben ser públicas; si una sola no lo es, se rechaza el nombre completo. */
export function assertPublicAddresses(hostname: string, addresses: LookupAddress[], allowLoopback = false): void {
  if (addresses.length === 0) throw new SsrfError("dns_failed", `No encontramos el dominio ${hostname}.`);
  for (const a of addresses) {
    const reason = blockedIpReason(a.address, allowLoopback);
    if (reason) {
      throw new SsrfError("url_blocked_ip", `${hostname} resuelve a una dirección no permitida: ${reason}.`);
    }
  }
}

export async function resolvePublic(
  hostname: string,
  allowLoopback = false,
  resolver: Resolver = systemResolver,
  timeoutMs = DNS_TIMEOUT_MS,
) {
  let addresses: LookupAddress[];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const TIMEOUT = Symbol("timeout");
  try {
    const result = await Promise.race([
      resolver(hostname),
      new Promise<typeof TIMEOUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMEOUT), timeoutMs);
      }),
    ]);
    if (result === TIMEOUT) {
      throw new SsrfError("dns_timeout", `El DNS de ${hostname} no respondió en ${Math.round(timeoutMs / 1000) || 1} s.`);
    }
    addresses = result;
  } catch (err) {
    if (err instanceof SsrfError) throw err;
    throw new SsrfError("dns_failed", `No encontramos el dominio ${hostname} (DNS).`);
  } finally {
    clearTimeout(timer);
  }
  assertPublicAddresses(hostname, addresses, allowLoopback);
  return addresses;
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/** `lookup` para el socket: resuelve, valida y entrega solo IPs verificadas. */
export function safeLookup(allowLoopback: boolean, resolver: Resolver = systemResolver) {
  return (hostname: string, options: { all?: boolean } | number, callback: LookupCallback) => {
    resolvePublic(hostname, allowLoopback, resolver).then(
      (addresses) => {
        if (typeof options === "object" && options?.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
      (err: Error) => callback(Object.assign(err, { code: (err as SsrfError).code ?? "ENOTFOUND" }), ""),
    );
  };
}

/* ------------------------------------------------------------------ */
/* Envío                                                               */
/* ------------------------------------------------------------------ */

export type OutboundResult = {
  status: number;
  latencyMs: number;
  /** Primeros bytes de la respuesta (como texto). */
  body: string;
  location: string | null;
};

/**
 * POST a un destino ya revisado con checkWebhookUrl. No sigue redirecciones.
 * Lanza SsrfError (bloqueado / DNS) o Error con name "TimeoutError" / "ConnectError".
 */
export function safePost(
  target: SafeTarget,
  body: string,
  headers: Record<string, string>,
  opts: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<OutboundResult> {
  const timeoutMs = Math.max(1, Math.min(opts.timeoutMs ?? OUTBOUND_TIMEOUT_MS, OUTBOUND_TIMEOUT_MS));
  const maxBytes = opts.maxBytes ?? OUTBOUND_MAX_RESPONSE_BYTES;
  const mod = target.url.protocol === "https:" ? https : http;
  const started = performance.now();

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const req = mod.request(
      {
        method: "POST",
        host: target.host,
        port: target.port,
        path: `${target.url.pathname}${target.url.search}`,
        headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) },
        agent: false, // sin conexiones reutilizadas: cada envío pasa por safeLookup
        lookup: safeLookup(target.allowLoopback) as unknown as typeof dnsLookup,
        servername: isIP(target.host) ? undefined : target.host,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        const done = () =>
          finish(() =>
            resolve({
              status: res.statusCode ?? 0,
              latencyMs: Math.round(performance.now() - started),
              body: Buffer.concat(chunks).subarray(0, maxBytes).toString("utf8"),
              location: typeof res.headers.location === "string" ? res.headers.location : null,
            }),
          );
        res.on("data", (c: Buffer) => {
          if (total < maxBytes) chunks.push(c);
          total += c.length;
          if (total >= maxBytes) {
            done();
            res.destroy();
          }
        });
        res.on("end", done);
        res.on("error", done);
        res.on("close", done);
      },
    );

    const timer = setTimeout(() => {
      const e = new Error(`Sin respuesta en ${Math.round(timeoutMs / 1000)} s`);
      e.name = "TimeoutError";
      finish(() => reject(e));
      req.destroy(e);
    }, timeoutMs);

    req.on("error", (err: Error) => {
      finish(() => {
        if (err instanceof SsrfError) return reject(err);
        const e = new Error(`No se pudo conectar (${(err as NodeJS.ErrnoException).code ?? err.message})`);
        e.name = "ConnectError";
        reject(e);
      });
    });
    req.end(body);
  });
}
