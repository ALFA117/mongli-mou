import { NextResponse, type NextRequest } from "next/server";

/** Pregunta si un saldo clm_… con forma válida NO existe en testnet (true = mandarlo a 404). Inyectable para pruebas. */
export type SaldoFaltante = (id: string) => Promise<boolean>;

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
const saldoFaltante: SaldoFaltante = async (id) => (await import("@/lib/server/reclamar-proxy")).claimMissing(id);

/** Si la ruta es /reclamar/clm_… y Horizon confirma que el saldo no existe, la página de 404 del idioma. */
async function saldoInexistente(lang: "en" | "es", path: string, faltante: SaldoFaltante): Promise<string | null> {
  const m = RECLAMAR.exec(path);
  if (!m || !ID_BUENO.test(m[1])) return null;
  try {
    return (await faltante(m[1])) ? `/${lang}/reclamar/no-encontrado` : null;
  } catch {
    return null; // ante cualquier falla (import, red), dejar pasar: la página muestra su propio aviso
  }
}

/** Arma el proxy con un verificador de saldos (las pruebas pasan uno falso; Next usa `proxy`, abajo). */
export function crearProxy(faltante: SaldoFaltante) {
  return async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl;
    // URL interna escrita a mano (/en/rampas): se sirve tal cual; lo que no existe cae en el 404 (fallback).
    if (pathname.startsWith("/en/")) return NextResponse.next();
    const lang = pathname === "/es" || pathname.startsWith("/es/") ? "es" : "en";
    const path = lang === "es" ? pathname.slice(3) || "/" : pathname;
    const nuevo = (await saldoInexistente(lang, path, faltante)) ?? destino(lang, path);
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
  ],
};
