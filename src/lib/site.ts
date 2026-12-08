export const SITE = {
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://mongli-mou.vercel.app",
  description:
    "Infraestructura de dinero sobre Stellar: una API para wallets con passkeys, pagos, rampas de pesos (MXN) a USDC/XLM, verificación de correo, KYC y webhooks. Beta en testnet.",
};

/**
 * Public repository URL (personal GitHub account ALFA117, public since December 7, 2026).
 * Set it to null to hide every link to the repository.
 */
export const REPO_URL: string | null = "https://github.com/ALFA117/mongli-mou";

/**
 * Test counts shown on /en and in the docs. Keep the verifiable floor while work is in progress;
 * replace it with the exact numbers printed by `pnpm exec tsx --test tests/*.test.ts` and
 * `node scripts/test-db.mjs` right before the submission.
 */
export const TEST_COUNTS = { unit: "330+", db: "40" } as const;

/** Versiones de la tarjeta para redes (src/lib/og-imagen.tsx). */
export type VarianteOg = "en" | "es" | "revisores";

export const OG_TAMANO = { width: 1200, height: 630 };

/** Texto de cada tarjeta y su alt, en el mismo idioma que lo que dibuja. */
export const OG_TEXTOS: Record<VarianteOg, { url: string; alt: string; titulo: string; tamTitulo: number; sub: string; chips: string[] }> = {
  en: {
    url: "/opengraph-image",
    alt: "Mongli.mou — Peso infrastructure for your app. Verification, passkey wallets and MXN ↔ USDC ramps on Stellar.",
    titulo: "Peso infrastructure for your app.",
    tamTitulo: 74,
    sub: "Verification · passkey wallets · MXN ↔ USDC ramps on Stellar",
    chips: ["Testnet beta", "Public API", "Made in Mexico"],
  },
  es: {
    url: "/opengraph-image-es",
    alt: "Mongli.mou — La infraestructura de pesos para tu app. Verificación, wallets con passkeys y rampas MXN ↔ USDC sobre Stellar.",
    titulo: "La infraestructura de pesos para tu app.",
    tamTitulo: 66,
    sub: "Verificación · wallets · rampas MXN ↔ USDC sobre Stellar",
    chips: ["Beta en testnet", "API pública", "Hecho en México"],
  },
  revisores: {
    url: "/opengraph-image-revisores",
    alt: "Mongli.mou — Peso infrastructure for apps on Stellar. Verification, passkey wallets and MXN ↔ USDC ramps. Testnet beta.",
    titulo: "Peso infrastructure for apps, on Stellar.",
    tamTitulo: 74,
    sub: "Verification · passkey wallets · MXN ↔ USDC ramps",
    chips: ["Testnet beta", "Public API", "For Instawards reviewers"],
  },
};

/**
 * Open Graph image of a page, in its language (or the /en reviewers card). A page that sets its own
 * `openGraph` replaces the parent's whole object (shallow merge), so it must list `images` again.
 */
export function ogImage(variante: VarianteOg) {
  const x = OG_TEXTOS[variante];
  return { url: x.url, ...OG_TAMANO, type: "image/png", alt: x.alt };
}
