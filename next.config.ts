import type { NextConfig } from "next";

/* Caché de /public (los encabezados se evalúan antes que /public; si dos reglas ponen la misma llave,
   gana la última). Los archivos del recorrido con revisión en el nombre (-r3-, -r4-…) nunca se
   sobrescriben: llevan caché inmutable. Los demás, un día y revalidación en segundo plano.
   /_next/static ya es inmutable y Next no deja cambiarlo. */
const DIA = "public, max-age=86400, stale-while-revalidate=604800";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: { minimumCacheTTL: 2678400 },
  async headers() {
    return [
      { source: "/cine/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
      { source: "/cine/v2/:archivo(.*-r\\d+-.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: DIA }] },
    ];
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
