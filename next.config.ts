import type { NextConfig } from "next";

/* Caché de /public (los encabezados se evalúan antes que /public; si dos reglas ponen la misma llave,
   gana la última). Los archivos del recorrido con revisión en el nombre (-r3-, -r4-…) nunca se
   sobrescriben: llevan caché inmutable. Los demás, un día y revalidación en segundo plano.
   /_next/static ya es inmutable y Next no deja cambiarlo. */
const DIA = "public, max-age=86400, stale-while-revalidate=604800";

/* connect-src: SOLO los hosts a los que el navegador hace fetch de verdad (revisado con grep en src/ del cliente y en
   node_modules/smart-account-kit/dist):
   - 'self': la API propia (/api/v1/*: cotizaciones, órdenes, /verify, /status, /network, /keys, consola, /sponsor que
     usa el kit como relayer) y el HMR de `next dev`.
   - horizon-testnet.stellar.org: TestnetWallet (/wallets: saldo y envío con Horizon.Server) y el historial del kit
     de passkeys (smart-account-kit usa Horizon de testnet por omisión con la passphrase de testnet).
   - soroban-testnet.stellar.org: RPC de las passkeys (src/lib/passkey/config.ts: kit y fee-payer).
   - friendbot.stellar.org: fondear cuentas nuevas en TestnetWallet, RampWidget (/rampas, «crear cuenta») y fee-payer
     de las passkeys (y fund-ops del kit).
   - testnet.mercurydata.app: indexador de smart accounts del kit (src/lib/passkey/config.ts).
   horizon.stellar.org (mainnet) NO: solo lo consulta el servidor. Si se agrega un fetch del navegador a otro host,
   hay que sumarlo aquí o el navegador lo bloquea. */
const CONNECT_SRC = [
  "'self'",
  "https://horizon-testnet.stellar.org",
  "https://soroban-testnet.stellar.org",
  "https://friendbot.stellar.org",
  "https://testnet.mercurydata.app",
].join(" ");

/* Encabezados de seguridad para todo el sitio. CSP mínima, sin script-src a propósito (el fondo 3D, el recorrido
   y las passkeys cargan recursos que una CSP estricta rompería): cierra marcos, <base>, plugins y formularios, y
   limita a qué hosts puede hablar un script con fetch/XHR/WebSocket/sendBeacon (connect-src): un script inyectado ya
   no puede mandar por esas vías datos (por ejemplo una sk_test recordada en localStorage) a un host ajeno. Es defensa
   en profundidad, no una CSP estricta: sin script-src ni img-src, otras vías (una imagen, una navegación) siguen
   abiertas. Permissions-Policy apaga lo que no usamos y NO toca
   publickey-credentials-get/create: las passkeys de /wallets siguen con su valor por omisión ('self'). */
const SEGURIDAD = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: `frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; connect-src ${CONNECT_SRC}`,
  },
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
  /* En desarrollo, scripts/db-local.mjs llama a esta ruta cada 10 s: sin esto llenaría la terminal. */
  logging: { incomingRequests: { ignore: [/^\/api\/v1\/webhooks\/deliver$/] } },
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
  /* Las rutas por idioma están en src/proxy.ts: /rampas → /en/rampas, /es/… tal cual, /en → /en/en (revisores) y
     /reclamar/{id} → 404 real ANTES de renderizar si el id está mal formado o si Horizon confirma que el saldo no
     existe. Con Cache Components la página manda el esqueleto con 200 antes de leer params, así que un notFound()
     adentro ya no cambia el estado (node_modules/next/dist/docs/app/guides/streaming.md, «Status codes»). Aquí solo
     queda el 404 de lo que no es ninguna página, dentro del layout de su idioma (ver app/[lang]/no-encontrada/page.tsx). */
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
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
