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

/**
 * Shared Open Graph image (src/app/opengraph-image.tsx). A page that sets its own `openGraph`
 * replaces the parent's whole object (shallow merge), so it must list `images` again.
 */
export const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Mongli.mou — La infraestructura de pesos para tu app. Verificación, wallets y rampas MXN ↔ USDC sobre Stellar.",
};
