/* Textos de código de la consola (sin secretos reales: todo usa variables de entorno). Cada idioma lleva sus
   comentarios y mensajes; el código es el mismo. */

import type { Lang } from "@/lib/i18n";

const VERIFY_NODE_ES = `// Node 18+ · sin dependencias · Standard Webhooks (v1, HMAC-SHA256)
// Usa el cuerpo CRUDO tal como llegó: si re-serializas el JSON, la firma no coincide.
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.MONGLI_WEBHOOK_SECRET; // whsec_…

export function verifyMongliWebhook(rawBody, headers) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  const sigs = headers["webhook-signature"] ?? "";
  if (!id || !ts) throw new Error("Faltan encabezados webhook-*");

  // Tolerancia de 5 minutos: rechaza repeticiones viejas.
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Webhook viejo");

  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = createHmac("sha256", key).update(\`\${id}.\${ts}.\${rawBody}\`).digest();
  const ok = sigs.split(" ").some((s) => {
    const [version, b64] = s.split(",");
    const got = Buffer.from(b64 ?? "", "base64");
    return version === "v1" && got.length === expected.length && timingSafeEqual(got, expected);
  });
  if (!ok) throw new Error("Firma inválida");
  return JSON.parse(rawBody); // { type, timestamp, data }
}

// Express:
// app.post("/webhooks/mongli", express.raw({ type: "application/json" }), (req, res) => {
//   const event = verifyMongliWebhook(req.body.toString("utf8"), req.headers);
//   // Usa event.type y guarda webhook-id para no procesar dos veces el mismo evento.
//   res.sendStatus(200);
// });`;

const VERIFY_NODE_EN = `// Node 18+ · no dependencies · Standard Webhooks (v1, HMAC-SHA256)
// Use the RAW body exactly as it arrived: if you re-serialize the JSON, the signature won't match.
import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env.MONGLI_WEBHOOK_SECRET; // whsec_…

export function verifyMongliWebhook(rawBody, headers) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  const sigs = headers["webhook-signature"] ?? "";
  if (!id || !ts) throw new Error("Missing webhook-* headers");

  // 5-minute tolerance: rejects old replays.
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) throw new Error("Stale webhook");

  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = createHmac("sha256", key).update(\`\${id}.\${ts}.\${rawBody}\`).digest();
  const ok = sigs.split(" ").some((s) => {
    const [version, b64] = s.split(",");
    const got = Buffer.from(b64 ?? "", "base64");
    return version === "v1" && got.length === expected.length && timingSafeEqual(got, expected);
  });
  if (!ok) throw new Error("Invalid signature");
  return JSON.parse(rawBody); // { type, timestamp, data }
}

// Express:
// app.post("/webhooks/mongli", express.raw({ type: "application/json" }), (req, res) => {
//   const event = verifyMongliWebhook(req.body.toString("utf8"), req.headers);
//   // Use event.type and store webhook-id so you never process the same event twice.
//   res.sendStatus(200);
// });`;

export const VERIFY_NODE: Record<Lang, string> = { es: VERIFY_NODE_ES, en: VERIFY_NODE_EN };

const CURL = {
  es: {
    guarda: "# Guarda tu llave en una variable (nunca en el código)",
    quien: "# Quién soy",
    secreto: "# Secreto para verificar webhooks",
    mandar: "# Mandar un webhook de prueba (evento simulado)",
    dominio: "https://tu-dominio.com/webhooks/mongli",
    limite: "# Con llave, verify y quote suben a 300 por minuto",
  },
  en: {
    guarda: "# Keep your key in a variable (never in your code)",
    quien: "# Who am I",
    secreto: "# Secret to verify webhooks",
    mandar: "# Send a test webhook (simulated event)",
    dominio: "https://your-domain.com/webhooks/mongli",
    limite: "# With a key, verify and quote go up to 300 per minute",
  },
} satisfies Record<Lang, Record<string, string>>;

export function curlSnippet(origin: string, lang: Lang = "es") {
  const c = CURL[lang];
  return `${c.guarda}
export MONGLI_SK="sk_test_…"

${c.quien}
curl ${origin}/api/v1/me \\
  -H "Authorization: Bearer $MONGLI_SK"

${c.secreto}
curl ${origin}/api/v1/webhooks/secret \\
  -H "Authorization: Bearer $MONGLI_SK"

${c.mandar}
curl -X POST ${origin}/api/v1/webhooks/test \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Content-Type: application/json" \\
  -d '{"url":"${c.dominio}","type":"ramp.order.created"}'

${c.limite}
curl "${origin}/api/v1/quote?amount=500&to=USDC" \\
  -H "Authorization: Bearer $MONGLI_SK"`;
}
