import { NextResponse, type NextRequest } from "next/server";

/*
 * Rutas por idioma. Inglés es el idioma por omisión y va sin prefijo (/rampas); español va en /es/rampas. Las páginas
 * viven en app/[lang]/..., así que aquí se reescribe /rampas → /en/rampas (la URL del navegador no cambia).
 *
 * Esto antes estaba en las reescrituras de next.config.ts, pero en Vercel las peticiones RSC de la navegación del
 * cliente (/rampas.segments/…segment.rsc) no pasaban por ellas: [lang] tomaba «rampas» como idioma y al navegar entre
 * páginas en inglés salía el 404 genérico de Next. NextResponse.rewrite() en el proxy sí lleva las peticiones RSC
 * (ver node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md, «RSC requests and rewrites»).
 */

/** /reclamar/{id} con un id que no tiene la forma clm_ + 64 hex: va a una página estática que responde 404 de verdad. */
const RECLAMAR = /^\/reclamar\/([^/]+)$/;
const ID_BUENO = /^clm_[0-9a-f]{64}$/;

function destino(lang: "en" | "es", path: string): string {
  const m = RECLAMAR.exec(path);
  if (m && !ID_BUENO.test(m[1])) return `/${lang}/reclamar/no-encontrado`;
  // /en es la página para revisores (solo en inglés): vive en /en/en.
  if (lang === "en" && path === "/en") return "/en/en";
  return path === "/" ? `/${lang}` : `/${lang}${path}`;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let nuevo: string;
  if (pathname === "/es" || pathname.startsWith("/es/")) {
    const path = pathname.slice(3) || "/";
    nuevo = destino("es", path);
    if (nuevo === pathname) return NextResponse.next();
  } else if (pathname.startsWith("/en/")) {
    // URL interna escrita a mano (/en/rampas): se sirve tal cual; lo que no existe cae en el 404 (fallback).
    return NextResponse.next();
  } else {
    nuevo = destino("en", pathname);
  }
  const url = request.nextUrl.clone();
  url.pathname = nuevo;
  return NextResponse.rewrite(url);
}

export const config = {
  // Fuera: la API, lo interno de Next, /.well-known, las imágenes y archivos de metadatos, y cualquier archivo (punto).
  matcher: [
    "/((?!api(?:/|$)|_next/|\\.well-known/|opengraph-image|twitter-image|icon|apple-icon|manifest|robots|sitemap|.*\\.).*)",
  ],
};
