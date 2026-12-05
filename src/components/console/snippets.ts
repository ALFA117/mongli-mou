/* Textos de código de la consola (sin secretos reales: todo usa variables de entorno). */

export const VERIFY_NODE = `// Node 18+ · sin dependencias · Standard Webhooks (v1, HMAC-SHA256)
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

export function curlSnippet(origin: string) {
  return `# Guarda tu llave en una variable (nunca en el código)
export MONGLI_SK="sk_test_…"

# Quién soy
curl ${origin}/api/v1/me \\
  -H "Authorization: Bearer $MONGLI_SK"

# Secreto para verificar webhooks
curl ${origin}/api/v1/webhooks/secret \\
  -H "Authorization: Bearer $MONGLI_SK"

# Mandar un webhook de prueba (evento simulado)
curl -X POST ${origin}/api/v1/webhooks/test \\
  -H "Authorization: Bearer $MONGLI_SK" \\
  -H "Content-Type: application/json" \\
  -d '{"url":"https://tu-dominio.com/webhooks/mongli","type":"ramp.order.created"}'

# Con llave, verify y quote suben a 300 por minuto
curl "${origin}/api/v1/quote?amount=500&to=USDC" \\
  -H "Authorization: Bearer $MONGLI_SK"`;
}
