import type { NextConfig } from "next";

/* Caché de /public (los encabezados se evalúan antes que /public; si dos reglas ponen la misma llave,
   gana la última). Los archivos del recorrido con revisión en el nombre (-r3-, -r4-…) nunca se
   sobrescriben: llevan caché inmutable. Los demás, un día y revalidación en segundo plano.
   /_next/static ya es inmutable y Next no deja cambiarlo. */
const DIA = "public, max-age=86400, stale-while-revalidate=604800";

/* Encabezados de seguridad para todo el sitio. CSP mínima, sin script-src a propósito (el fondo 3D, el recorrido
   y las passkeys cargan recursos que una CSP estricta rompería): solo cierra marcos, <base>, plugins y formularios. Permissions-Policy apaga lo que no usamos y NO toca
   publickey-credentials-get/create: las passkeys de /wallets siguen con su valor por omisión ('self'). */
const SEGURIDAD = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  /* config options here */
  poweredByHeader: false,
  /* El 404 de lo que no cae en app/[lang] (p. ej. /api/… sin ruta) vive en app/global-not-found.tsx. */
  experimental: { globalNotFound: true },
  cacheComponents: true,
  partialPrefetching: true,
  images: { minimumCacheTTL: 2678400 },
  async headers() {
    return [
      { source: "/:path*", headers: SEGURIDAD },
      // Marca de agua de la API: el contacto del equipo viaja en cada respuesta de /api.
      { source: "/api/:path*", headers: [{ key: "X-Mongli-Contact", value: "Telegram @alfa_edg, @Onii_Diego (https://t.me/alfa_edg)" }] },
      { source: "/cine/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
      { source: "/cine/v3/:archivo(.*-s\\d+-.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
    ];
  },
  /* Idiomas: inglés es el idioma por omisión y va SIN prefijo; español va bajo /es. Las dos versiones viven en
     app/[lang], así que toda ruta pública que no empieza con /es se sirve por dentro desde /en/… (afterFiles:
     después de /public y de los archivos de app/, antes de las rutas dinámicas). La página para revisores /en
     queda por dentro en /en/en. Quedan fuera /api, /_next, /.well-known, los archivos de metadatos de la raíz
     (opengraph-image, icon, apple-icon, manifest, robots, sitemap) y cualquier ruta con extensión.

     /reclamar/{id} con un id que no tiene la forma clm_ + 64 hex: 404 real ANTES de renderizar. Con Cache Components
     la página manda el esqueleto con 200 antes de leer params, así que un notFound() adentro ya no cambia el estado
     (node_modules/next/dist/docs/app/guides/streaming.md, «Status codes»). La ruta destino llama a notFound() sin
     leer nada en tiempo de petición y muestra el mismo aviso sin mascota. Un id con la forma correcta que no existe
     en testnet sigue en 200 + noindex (saberlo exige leer Horizon). */
  async rewrites() {
    const ID_MALO = "((?!clm_[0-9a-f]{64}$)[^/]+)";
    return {
      beforeFiles: [
        // /en es la página para revisores (vive en /en/en). Va antes del sistema de archivos: en Vercel la portada
        // prerenderizada /en ganaba a la reescritura afterFiles y /en mostraba la portada en inglés. Por eso la regla
        // afterFiles de abajo no toca nada que empiece con en/ (si no, /en/en se volvía /en/en/en).
        { source: "/en", destination: "/en/en" },
        { source: `/es/reclamar/:id${ID_MALO}`, destination: "/es/reclamar/no-encontrado" },
        // Sin /en: la regla afterFiles de abajo se lo pone (las reescrituras se encadenan).
        { source: `/reclamar/:id${ID_MALO}`, destination: "/reclamar/no-encontrado" },
      ],
      afterFiles: [
        { source: "/", destination: "/en" },
        {
          source:
            "/:ruta((?!es(?:/|$)|en(?:/|$)|api(?:/|$)|_next(?:/|$)|\\.well-known(?:/|$)|(?:opengraph-image|twitter-image|icon|apple-icon|manifest|robots|sitemap)(?:[.?/-]|$))(?!.*\\.[A-Za-z0-9]+$).+)",
          destination: "/en/:ruta",
        },
      ],
      // Lo que no es ninguna página: 404 dentro del layout de su idioma (ver app/[lang]/no-encontrada/page.tsx).
      fallback: [
        { source: "/es/:ruta+", destination: "/es/no-encontrada" },
        { source: "/en/:ruta+", destination: "/en/no-encontrada" },
      ],
    };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
