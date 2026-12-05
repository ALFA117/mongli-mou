import { connection } from "next/server";
import { SITE } from "@/lib/site";
import { getHotAccount, TESTNET_PASSPHRASE } from "@/lib/server/settlement";

/**
 * GET /.well-known/stellar.toml — SEP-1 (v2.7.0).
 * Declara la red (testnet), la cuenta pública que liquida la rampa de prueba y los datos de la organización.
 * text/plain + Access-Control-Allow-Origin: * como pide la especificación. Sin correo oficial: todavía no hay
 * un buzón en el dominio de ORG_URL, y SEP-1 pide que ORG_OFFICIAL_EMAIL esté en ese dominio.
 */
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export async function GET() {
  await connection();
  let accounts: string[] = [];
  try {
    accounts = [(await getHotAccount()).publicKey];
  } catch {
    accounts = []; // sin cuenta configurada: el archivo sigue siendo válido, solo sin ACCOUNTS.
  }
  const orgUrl = SITE.url.replace(/\/+$/, "");
  const body = [
    "# Mongli.mou · stellar.toml (SEP-1)",
    "# Beta en la TESTNET de Stellar: la cuenta de ACCOUNTS solo liquida órdenes de prueba con XLM y USDC de prueba.",
    "# Evidencia en vivo de sus pagos: " + `${orgUrl}/evidencia`,
    "",
    `VERSION = ${q("2.7.0")}`,
    `NETWORK_PASSPHRASE = ${q(TESTNET_PASSPHRASE)}`,
    `HORIZON_URL = ${q("https://horizon-testnet.stellar.org")}`,
    `ACCOUNTS = [${accounts.map(q).join(", ")}]`,
    "",
    "[DOCUMENTATION]",
    `ORG_NAME = ${q("Mongli.mou")}`,
    `ORG_URL = ${q(orgUrl)}`,
    `ORG_DESCRIPTION = ${q(
      "Infraestructura de dinero sobre Stellar para México: API de wallets con passkey, rampas MXN a USDC/XLM, verificación y webhooks. Beta en testnet; los pagos SPEI son simulados y la liquidación en testnet es real.",
    )}`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=300",
    },
  });
}
