import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { MARK_DATA_URI } from "@/lib/brand-mark";

/*
 * English social card for /en. The page sets its own `openGraph` metadata, which drops the
 * image inherited from src/app/opengraph-image.tsx; a colocated file restores it (and in English).
 */
export const alt = "Mongli.mou — Peso infrastructure for apps on Stellar. Verification, passkey wallets and MXN ↔ USDC ramps. Testnet beta.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const mono = await readFile(join(process.cwd(), "public/brand/og-mono.png"));
  const monoUri = `data:image/png;base64,${mono.toString("base64")}`;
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
            <img src={MARK_DATA_URI} width={68} height={68} alt="" />
            <div style={{ display: "flex", fontSize: 42, fontWeight: 700, letterSpacing: -1 }}>
              mongli<span style={{ color: "#ffd23f" }}>.mou</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
            <div style={{ display: "flex", fontSize: 74, fontWeight: 700, lineHeight: 1.02, letterSpacing: -3 }}>
              Peso infrastructure for apps, on Stellar.
            </div>
            <div style={{ display: "flex", fontSize: 28, color: "#b4b8a7" }}>Verification · passkey wallets · MXN ↔ USDC ramps</div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            {["Testnet beta", "Public API", "For Instawards reviewers"].map((t) => (
              <div key={t} style={{ display: "flex", border: "1px solid #3a3d33", borderRadius: 999, padding: "8px 18px", fontSize: 22, color: "#b4b8a7" }}>
                {t}
              </div>
            ))}
          </div>
        </div>
        <img src={monoUri} width={370} height={470} alt="" style={{ position: "absolute", right: 56, bottom: 40 }} />
      </div>
    ),
    size,
  );
}
