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
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  /* config options here */
  poweredByHeader: false,
  /* Dos layouts raíz ((es) y en/, para que /en lleve <html lang="en">): el 404 global vive en app/global-not-found.tsx. */
  experimental: { globalNotFound: true },
  cacheComponents: true,
  partialPrefetching: true,
  images: { minimumCacheTTL: 2678400 },
  async headers() {
    return [
      { source: "/:path*", headers: SEGURIDAD },
      { source: "/cine/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
      { source: "/cine/v3/:archivo(.*-s\\d+-.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
    ];
  },
  /* /reclamar/{id} con un id que no tiene la forma clm_ + 64 hex: 404 real ANTES de renderizar. Con Cache Components
     la página manda el esqueleto con 200 antes de leer params, así que un notFound() adentro ya no cambia el estado
     (node_modules/next/dist/docs/app/guides/streaming.md, «Status codes»). La ruta destino llama a notFound() sin
     leer nada en tiempo de petición y muestra el mismo aviso sin mascota. Un id con la forma correcta que no existe
     en testnet sigue en 200 + noindex (saberlo exige leer Horizon). */
  async rewrites() {
    return {
      beforeFiles: [{ source: "/reclamar/:id((?!clm_[0-9a-f]{64}$)[^/]+)", destination: "/reclamar/no-encontrado" }],
      afterFiles: [],
      fallback: [],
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
