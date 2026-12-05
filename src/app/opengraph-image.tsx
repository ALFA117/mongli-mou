import { ImageResponse } from "next/og";

export const alt = "Mongli.mou — Ten tu propio Mongli. Infraestructura de dinero sobre Stellar.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(circle at 80% 20%, #0f3b2c 0%, #04060d 55%)",
          color: "#f3f6fb",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: "#3df5a6", display: "flex", alignItems: "center", justifyContent: "center", color: "#03140c", fontSize: 40, fontWeight: 800 }}>M</div>
          <div style={{ fontSize: 40, fontWeight: 700, display: "flex" }}>
            Mongli<span style={{ color: "#3df5a6" }}>.mou</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: -3, lineHeight: 1 }}>Ten tu propio Mongli.</div>
          <div style={{ fontSize: 34, color: "#a3afc4", marginTop: 24 }}>
            Wallets con passkeys, pagos, rampas MXN ↔ USDC y webhooks en una API sobre Stellar.
          </div>
        </div>
        <div style={{ display: "flex", gap: 14, fontSize: 24, color: "#3df5a6" }}>
          <span>Soroban</span><span>·</span><span>SEP-24</span><span>·</span><span>SPEI / CoDi</span><span>·</span><span>Beta en testnet</span>
        </div>
      </div>
    ),
    size,
  );
}
