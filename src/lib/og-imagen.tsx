import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { MARK_DATA_URI } from "@/lib/brand-mark";
import { OG_TEXTOS, OG_TAMANO, type VarianteOg } from "@/lib/site";

/* Tarjeta para redes (1200×630) en sus tres versiones: inglés (/opengraph-image), español (/opengraph-image-es)
   y la de revisores de /en (/opengraph-image-revisores). Los textos y el alt están en OG_TEXTOS (src/lib/site.ts).

   Estática: el PNG del mono se lee UNA vez al cargar el módulo (no depende de la petición). Leerlo dentro de la
   función era «datos sin caché» para Cache Components: las rutas salían dinámicas (ƒ) y cada GET volvía a generar
   ~318 KB. Así se prerenderizan en el build y las sirve la CDN, como apple-icon (ver «Using Node.js runtime with
   local assets» en node_modules/next/dist/docs/app/api-reference/file-conventions/metadata/opengraph-image.md). */
const MONO_URI = `data:image/png;base64,${await readFile(join(process.cwd(), "public/brand/og-mono.png"), "base64")}`;

/* Respaldo si alguna se sirviera dinámica: la CDN la guarda (por defecto ImageResponse manda max-age=0). */
const CACHE_OG = process.env.NODE_ENV === "production" ? { "Cache-Control": "public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400" } : undefined;

export function tarjetaOg(variante: VarianteOg) {
  const x = OG_TEXTOS[variante];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          padding: 72,
          background: "radial-gradient(circle at 82% 30%, #3a3210 0%, #0b0e0a 58%)",
          color: "#f6f3e7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 700 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (satori) solo entiende <img> */}
            <img src={MARK_DATA_URI} width={68} height={68} alt="" />
            <div style={{ display: "flex", fontSize: 42, fontWeight: 700, letterSpacing: -1 }}>
              mongli<span style={{ color: "#ffd23f" }}>.mou</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ display: "flex", fontSize: x.tamTitulo, fontWeight: 700, lineHeight: 1.02, letterSpacing: -3 }}>{x.titulo}</div>
            <div style={{ display: "flex", fontSize: 28, color: "#b4b8a7" }}>{x.sub}</div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            {x.chips.map((t) => (
              <div key={t} style={{ display: "flex", border: "1px solid #3a3d33", borderRadius: 999, padding: "8px 18px", fontSize: 22, color: "#b4b8a7" }}>
                {t}
              </div>
            ))}
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (satori) solo entiende <img> */}
        <img src={MONO_URI} width={370} height={470} alt="" style={{ position: "absolute", right: 56, bottom: 40 }} />
        {/* Marca de agua: contacto del equipo. */}
        <div style={{ display: "flex", position: "absolute", left: 72, bottom: 22, fontSize: 18, color: "#8e9483" }}>
          mongli-mou.vercel.app · Telegram @alfa_edg · @Onii_Diego
        </div>
      </div>
    ),
    { ...OG_TAMANO, headers: CACHE_OG },
  );
}
