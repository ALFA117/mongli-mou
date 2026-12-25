import { NextResponse, type NextRequest } from "next/server";

/** La IP pasó su cupo de consultas a Horizon: 429 con Retry-After (segundos hasta que vence su cubeta). */
export type Limitado = { limitado: true; retryAfterSeconds: number };

/**
 * Pregunta si un saldo clm_… con forma válida NO existe en testnet (true = mandarlo a 404; Limitado = la IP pasó su
 * cupo de consultas a Horizon y se responde 429; "limitado" a secas = lo mismo con Retry-After de 60 s). Inyectable
 * para pruebas.
 */
export type SaldoFaltante = (id: string, request: Request) => Promise<boolean | "limitado" | Limitado>;

/*
 * Rutas por idioma. Inglés es el idioma por omisión y va sin prefijo (/rampas); español va en /es/rampas. Las páginas
 * viven en app/[lang]/..., así que aquí se reescribe /rampas → /en/rampas (la URL del navegador no cambia).
 *
 * Esto antes estaba en las reescrituras de next.config.ts, pero en Vercel las peticiones RSC de la navegación del
 * cliente (/rampas.segments/…segment.rsc) no pasaban por ellas: [lang] tomaba «rampas» como idioma y al navegar entre
 * páginas en inglés salía el 404 genérico de Next. NextResponse.rewrite() en el proxy sí lleva las peticiones RSC
 * (ver node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md, «RSC requests and rewrites»).
 */

/** /reclamar/{id} con un id que no tiene la forma clm_ + 64 hex: va a una página estática que responde 404 de verdad.
 *  Con la forma correcta pero sin saldo en testnet, también (lo confirma Horizon: src/lib/server/reclamar-proxy.ts). */
const RECLAMAR = /^\/reclamar\/([^/]+)$/;
/* Sin distinguir mayúsculas: «CLM_<HEX>» es el mismo hash; la página lo pasa a minúsculas y muestra el mismo saldo. */
const ID_BUENO = /^clm_[0-9a-f]{64}$/i;

function destino(lang: "en" | "es", path: string): string {
  const m = RECLAMAR.exec(path);
  if (m && !ID_BUENO.test(m[1])) return `/${lang}/reclamar/no-encontrado`;
  // /en es la página para revisores (solo en inglés): vive en /en/en.
  if (lang === "en" && path === "/en") return "/en/en";
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

/* El SDK de Stellar solo se carga para /reclamar/clm_…: el resto de las páginas no paga ese costo. */
const saldoFaltante: SaldoFaltante = async (id, request) => (await import("@/lib/server/reclamar-proxy")).claimMissingFor(id, request);

/** 429 del Proxy: demasiadas consultas de saldos desde esta conexión (no se consultó Horizon). */
function demasiadas(lang: "en" | "es", retryAfterSeconds: number): NextResponse {
  const texto =
    lang === "es"
      ? "Demasiadas consultas de saldos desde esta conexión. Intenta de nuevo en un minuto."
      : "Too many balance lookups from this connection. Try again in a minute.";
  return new NextResponse(texto, {
    status: 429,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": String(retryAfterSeconds), "Cache-Control": "no-store" },
  });
}

/** Si la ruta es /reclamar/clm_… y Horizon confirma que el saldo no existe, la página de 404 del idioma. */
async function saldoInexistente(
  lang: "en" | "es",
  path: string,
  request: Request,
  faltante: SaldoFaltante,
): Promise<string | Limitado | null> {
  const m = RECLAMAR.exec(path);
  if (!m || !ID_BUENO.test(m[1])) return null;
  try {
    const r = await faltante(m[1], request);
    if (r === "limitado") return { limitado: true, retryAfterSeconds: 60 };
    if (typeof r === "object") return { limitado: true, retryAfterSeconds: Math.min(60, Math.max(1, Math.ceil(r.retryAfterSeconds))) };
    return r ? `/${lang}/reclamar/no-encontrado` : null;
  } catch {
    return null; // ante cualquier falla (import, red), dejar pasar: la página muestra su propio aviso
  }
}

/** Las rutas de página: el mismo patrón que el primer `matcher` (Next exige que ese sea un texto literal). */
const PAGINA = /^\/((?!api(?:\/|$)|_next\/|\.well-known\/|opengraph-image|twitter-image|icon|apple-icon|manifest|robots|sitemap|.*\.).*)$/;

/** true si la ruta trae un %XX que no se puede decodificar (%zz, %E0%A4, %ff). Next lanza DecodeError y responde 500. */
function malCodificada(pathname: string): boolean {
  if (!pathname.includes("%")) return false;
  try {
    decodeURIComponent(pathname);
    return false;
  } catch {
    return true;
  }
}

/** 400 en vez del 500 de Next. En la API, con la misma forma de error (RFC 9457 + error.code) que el resto. */
function rutaInvalida(pathname: string, acceptLanguage: string | null): NextResponse {
  const ingles = /^\s*en\b/i.test(acceptLanguage ?? "");
  const message = ingles
    ? "The URL has an invalid percent-encoding (%XX)."
    : "La URL trae una codificación inválida (%XX).";
  const headers = { "Cache-Control": "no-store", "Content-Language": ingles ? "en" : "es" };
  if (!pathname.startsWith("/api")) return new NextResponse(message, { status: 400, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  return NextResponse.json({ error: { code: "invalid_path", message } }, { status: 400, headers });
}

/** Arma el proxy con un verificador de saldos (las pruebas pasan uno falso; Next usa `proxy`, abajo). */
export function crearProxy(faltante: SaldoFaltante) {
  return async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    if (malCodificada(pathname)) return rutaInvalida(pathname, request.headers.get("accept-language"));
    if (!PAGINA.test(pathname)) return NextResponse.next(); // API, archivos y metadatos: solo se revisa la codificación
    // URL interna escrita a mano (/en/rampas): se sirve tal cual; lo que no existe cae en el 404 (fallback).
    // Salvo /en/reclamar/…: también lleva el 404 de saldos inexistentes y el límite por IP (si no, /en/ sería la puerta
    // para consultar Horizon sin límite con ids al azar).
    const interna = pathname.startsWith("/en/");
    if (interna && !RECLAMAR.test(pathname.slice(3))) return NextResponse.next();
    const lang = pathname === "/es" || pathname.startsWith("/es/") ? "es" : "en";
    const path = lang === "es" || interna ? pathname.slice(3) || "/" : pathname;
    const saldo = await saldoInexistente(lang, path, request, faltante);
    if (saldo !== null && typeof saldo === "object") return demasiadas(lang, saldo.retryAfterSeconds);
    const nuevo = saldo ?? destino(lang, path);
    if (nuevo === pathname) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = nuevo;
    return NextResponse.rewrite(url);
  };
}

export const proxy = crearProxy(saldoFaltante);

export const config = {
  // Fuera: la API, lo interno de Next, /.well-known, las imágenes y archivos de metadatos, y cualquier archivo (punto).
  matcher: [
    "/((?!api(?:/|$)|_next/|\\.well-known/|opengraph-image|twitter-image|icon|apple-icon|manifest|robots|sitemap|.*\\.).*)",
    // Además, cualquier ruta con «%» (también API y archivos): puede venir mal codificada (400 en vez de 500).
    "/(.*%.*)",
  ],
};
