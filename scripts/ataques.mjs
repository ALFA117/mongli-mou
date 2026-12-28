// Ataques repetibles contra Mongli.mou. SOLO acepta un servidor de tu computadora: nunca lo apuntes a producción.
// Uso: pnpm build && TRUST_PROXY=1 pnpm start -p 3017   y en otra terminal:   node scripts/ataques.mjs
//      BASE=http://localhost:3000 node scripts/ataques.mjs
// Gasta fondos de PRUEBA (testnet): un pago de 1 XLM y una orden de rampa de 50 MXN. Tarda menos de un minuto.
// Qué cubre y qué no: docs/sprint/PLAN-PRUEBAS-Y-ENTREGA.md. Sale con código 1 si algún ataque pasa.
import { randomUUID } from "node:crypto";
import http from "node:http";
import { Keypair } from "@stellar/stellar-sdk";
import { resolveBaseUrl } from "./base-url.mjs";

let destino;
try {
  destino = resolveBaseUrl(process.env, ["BASE"]);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
if (!destino.local) {
  console.error("Los ataques solo se lanzan contra tu computadora (localhost). Levanta el sitio con pnpm start.");
  process.exit(2);
}
const BASE = destino.base;
const api = (p) => `${BASE}/api/v1${p}`;
let fallas = 0;
let total = 0;
/* Cada bloque de ataques usa su propia IP para no agotar el límite de los demás. */
const ip = (n) => `198.51.100.${n}`;

async function pide(url, { n = 1, metodo = "GET", cuerpo, crudo, llave, headers = {} } = {}) {
  const t0 = performance.now();
  const r = await fetch(url, {
    method: metodo,
    redirect: "manual",
    headers: {
      "X-Forwarded-For": ip(n),
      ...(cuerpo !== undefined || crudo !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(llave ? { Authorization: `Bearer ${llave}` } : {}),
      ...headers,
    },
    body: crudo ?? (cuerpo === undefined ? undefined : JSON.stringify(cuerpo)),
  });
  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {}
  return { s: r.status, texto, json, h: r.headers, ms: performance.now() - t0, codigo: json?.error?.code };
}
/* fetch normaliza las rutas (quita ../ y corrige %): estas van tal cual por el socket. */
const ruta = (path, headers = {}) =>
  new Promise((si, no) => {
    const u = new URL(BASE);
    const q = http.request({ host: u.hostname, port: u.port || 80, path, headers: { "X-Forwarded-For": ip(2), ...headers } }, (r) => {
      let t = "";
      r.on("data", (d) => (t += d));
      r.on("end", () => si({ s: r.statusCode, texto: t, h: r.headers }));
    });
    q.on("error", no);
    q.end();
  });

async function ataque(id, nombre, fn) {
  total += 1;
  let mal;
  try {
    mal = await fn();
  } catch (e) {
    mal = `excepción: ${e.message}`;
  }
  if (mal) fallas += 1;
  console.log(`${mal ? "XX PASÓ   " : "OK detenido"} ${id} ${nombre}${mal ? ` — ${mal}` : ""}`);
}
/** Lista de [etiqueta, respuesta] → las que no cumplen, o "" si todas cumplen. */
const malos = (l, cumple) =>
  l
    .filter(([, r]) => !cumple(r))
    .map(([k, r]) => `${k}: ${r.s} ${r.codigo ?? ""}`)
    .slice(0, 5)
    .join(" | ");
const todos = (xs, fn) => Promise.all(xs.map(async (x) => [String(typeof x === "string" ? x : JSON.stringify(x)).slice(0, 60), await fn(x)]));

console.log(`Atacando ${BASE} (testnet)\n`);
const A = (await pide(api("/keys"), { n: 1, metodo: "POST" })).json;
const B = (await pide(api("/keys"), { n: 1, metodo: "POST" })).json;
if (!A?.secretKey || !B?.secretKey) {
  console.error("No se pudieron crear llaves de prueba: ¿está el servidor arriba y con MONGLI_KEY_SECRET?");
  process.exit(2);
}
const cuenta = Keypair.random();
await fetch(`https://friendbot.stellar.org?addr=${cuenta.publicKey()}`);
const pago = (extra = {}) => ({ destination: cuenta.publicKey(), asset: "XLM", amount: "1", ...extra });

await Promise.all([
  ataque("H1", "Rutas con % mal formado", async () =>
    malos(await todos(["/%", "/%zz", "/%ff.txt", "/es/%E0%A4", "/api/v1/claims/%E0%A4", "/opengraph-image%ff"], (p) => ruta(p)), (r) => r.s === 400)),
  ataque("H2", "Leer archivos del servidor", async () =>
    malos(
      await todos(["/../.env.local", "/.env.local", "/%2e%2e/%2e%2e/etc/passwd", "/..%2f..%2f.env.local", "/.git/config", "/_next/static/..%2f..%2f.env.local"], (p) => ruta(p)),
      (r) => r.s >= 300 && r.s < 500 && !/SECRET|root:|\[core\]/.test(r.texto),
    )),
  ataque("H3", "Cuerpos rotos, anidados y con __proto__", async () =>
    malos(
      await todos(["", "{", "null", "[]", '"x"', "[".repeat(4000) + "]".repeat(4000), '{"__proto__":{"ok":true},"clabe":5}', '{"clabe":{"a":1}}'], (c) =>
        pide(api("/verify/clabe"), { n: 3, metodo: "POST", crudo: c })),
      (r) => r.s === 400 && !!r.codigo,
    )),
  ataque("H4", "Cuerpo de 2 MB", async () => malos([["2 MB", await pide(api("/verify/email"), { n: 3, metodo: "POST", crudo: `{"email":"${"a".repeat(2e6)}"}` })]], (r) => r.s === 413)),
  ataque("H5", "Redirección a otro sitio", async () =>
    malos(await todos(["//evil.example", "/\\evil.example", "/es//evil.example", "/%2f%2fevil.example"], (p) => ruta(p)), (r) => !/^(https?:)?[/\\]{2}evil|^https?:\/\/evil/.test(r.h.location ?? ""))),
  ataque("H6", "Host falso reflejado y XSS en la URL", async () => {
    const l = await todos(["/es", "/es/evidencia", "/api/v1/status"], (p) => ruta(`${p}?q=%3Cimg%20src=x%20onerror=alert(1)%3E`, { "X-Forwarded-Host": "evil.example" }));
    return malos(l, (r) => r.s < 500 && !r.texto.includes("evil.example") && !r.texto.includes("<img src=x onerror"));
  }),
  ataque("H7", "Expresiones regulares lentas (ReDoS)", async () => {
    const l = await todos([["email", `${"a.".repeat(150)}@${"b-".repeat(150)}`], ["rfc", "Ñ".repeat(3000)], ["curp", "A".repeat(3000)], ["clabe", "0 ".repeat(1500)]], ([k, x]) =>
      pide(api(`/verify/${k}`), { n: 4, metodo: "POST", cuerpo: { [k]: x } }));
    return malos(l, (r) => r.s < 500 && r.ms < 1500);
  }),
  ataque("L1", "Llaves alteradas, ajenas o públicas usadas como secretas", async () => {
    const s = A.secretKey;
    const m = s.length - 6;
    const cambia = s.slice(0, m) + (s[m] === "A" ? "B" : "A") + s.slice(m + 1);
    return malos(await todos([cambia, `${s}x`, s.slice(0, -4), A.publishableKey ?? "pk_test_x", s.replace("sk_test", "sk_live"), "sk_test_", "null"], (k) => pide(api("/me"), { n: 5, llave: k })), (r) => r.s === 401 || r.s === 403);
  }),
  ataque("L2", "Entrar sin llave a rutas privadas", async () =>
    malos(
      [["/me", await pide(api("/me"), { n: 5 })], ["/webhooks/secret", await pide(api("/webhooks/secret"), { n: 5 })], ["POST /payments", await pide(api("/payments"), { n: 5, metodo: "POST", cuerpo: pago() })]],
      (r) => r.s === 401,
    )),
  ataque("L3", "Webhook hacia la red interna (SSRF)", async () =>
    malos(
      await todos(
        ["http://127.0.0.1/", "https://127.0.0.1/", "https://localhost/", "https://169.254.169.254/latest/meta-data", "https://10.0.0.1/", "https://[::1]/", "https://[::ffff:127.0.0.1]/", "https://2130706433/", "https://0x7f.1/", "https://user:x@1.1.1.1/", "file:///etc/passwd", "https://1.1.1.1:22/"],
        (url) => pide(api("/webhooks/test"), { n: 6, metodo: "POST", llave: A.secretKey, cuerpo: { url } }),
      ),
      (r) => r.s === 400,
    )),
  ataque("D1", "Montos imposibles", async () =>
    malos(
      await todos(["-1", "0", "NaN", "Infinity", "1e3", "0.00000001", "99999999", "1,5", null, {}, 1e309], (amount) =>
        pide(api("/payments"), { n: 7, metodo: "POST", llave: A.secretKey, headers: { "Idempotency-Key": randomUUID() }, cuerpo: pago({ amount }) })),
      (r) => r.s === 400,
    )),
  ataque("D2", "Llave secreta de Stellar pegada como destino", async () => {
    const r = await pide(api("/verify/stellar"), { n: 7, metodo: "POST", cuerpo: { address: cuenta.secret() } });
    return r.codigo === "secret_key_detected" && !r.texto.includes(cuenta.secret()) ? "" : `${r.s} ${r.codigo}`;
  }),
  ataque("P1", "Patrocinador con transacciones basura", async () =>
    malos(await todos([{}, { xdr: "AAAA" }, { func: "x", auth: [] }, { func: "AAAA", auth: ["AAAA"] }], (cuerpo) => pide(api("/sponsor"), { n: 8, metodo: "POST", cuerpo })), (r) => r.s === 400)),
  ataque("D3", "El mismo pago 5 veces a la vez", async () => {
    const k = randomUUID();
    const envia = (cuerpo, llave = A.secretKey) => pide(api("/payments"), { n: 9, metodo: "POST", llave, headers: { "Idempotency-Key": k }, cuerpo });
    const l = await Promise.all(Array.from({ length: 5 }, () => envia(pago())));
    const ids = new Set(l.map((r) => r.json?.id).filter(Boolean));
    const hashes = new Set(l.map((r) => r.json?.hash).filter(Boolean));
    if (ids.size !== 1 || hashes.size > 1) return `ids ${ids.size}, hashes ${hashes.size}, estados ${l.map((r) => r.s)}`;
    if (l.some((r) => r.s >= 500)) return `estados ${l.map((r) => r.s)}`;
    const otro = await envia(pago({ amount: "2" }));
    if (otro.s !== 409 && otro.s !== 422) return `misma llave con otro monto: ${otro.s}`;
    const ajeno = await pide(api(`/payments/${[...ids][0]}`), { n: 9, llave: B.secretKey });
    if (ajeno.s !== 404) return `otra app leyó el pago: ${ajeno.s}`;
    const red = await (await fetch(`https://horizon-testnet.stellar.org/accounts/${cuenta.publicKey()}/payments?limit=50`)).json();
    const n = red._embedded.records.filter((p) => p.type === "payment").length;
    return n === 1 ? "" : `en la red hay ${n} pagos y debía haber 1`;
  }),
  ataque("D4", "Orden de rampa: token ajeno y depósito repetido", async () => {
    const otra = Keypair.random().publicKey();
    await fetch(`https://friendbot.stellar.org?addr=${otra}`);
    const crea = () => pide(api("/ramp/orders"), { n: 10, metodo: "POST", headers: { "Idempotency-Key": randomUUID() }, cuerpo: { amountMxn: 50, asset: "XLM", destination: otra } });
    const [a, b] = await Promise.all([crea(), crea()]);
    if (!a.json?.id || !b.json?.token) return `no se creó la orden: ${a.s} ${a.codigo}`;
    const sim = (token) => pide(api(`/ramp/orders/${a.json.id}/simulate-deposit`), { n: 10, metodo: "POST", headers: { "X-Order-Token": token } });
    const ajeno = await sim(b.json.token);
    if (ajeno.s < 400 || ajeno.s >= 500) return `token ajeno: ${ajeno.s}`;
    const l = await Promise.all([1, 2, 3].map(() => sim(a.json.token)));
    const hashes = new Set(l.map((r) => r.json?.settlement?.hash).filter(Boolean));
    return hashes.size === 1 ? "" : `hashes ${hashes.size}, estados ${l.map((r) => `${r.s} ${r.codigo ?? ""}`)}`;
  }),
]);
await ataque("T1", "Saltarse el límite por minuto con X-Forwarded-For falso", async () => {
  /* El proxy agrega la IP real a la derecha: lo que el atacante escriba a la izquierda no debe contar. */
  const l = [];
  for (let k = 0; k < 160; k += 20) {
    l.push(...(await Promise.all(Array.from({ length: 20 }, (_, i) => pide(api("/verify/clabe"), { metodo: "POST", cuerpo: { clabe: "002010077777777771" }, headers: { "X-Forwarded-For": `203.0.113.${k + i}, ${ip(11)}` } })))));
  }
  const n = l.filter((r) => r.s === 429).length;
  return n > 0 ? "" : "160 peticiones y ningún 429";
});
console.log(`\n${total - fallas} de ${total} ataques detenidos${fallas ? `; ${fallas} PASARON` : ""}.`);
process.exit(fallas ? 1 : 0);
