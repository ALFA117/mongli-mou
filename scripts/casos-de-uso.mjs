// Prueba de humo: los 20 casos de uso de docs/CASOS-DE-USO.md contra el sitio (solo testnet).
// Uso: node scripts/casos-de-uso.mjs                                            (servidor local, http://localhost:3017)
//      BASE=http://localhost:3000 node scripts/casos-de-uso.mjs                 (otro puerto local)
//      MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/casos-de-uso.mjs   (producción: solo explícito)
// Mueve fondos de PRUEBA: una orden de rampa (hasta 50 XLM de testnet), un pago de 1 XLM y un claim de 1 XLM.
import { randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { resolveBaseUrl } from "./base-url.mjs";

let target;
try {
  target = resolveBaseUrl(process.env, ["BASE"]);
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
const BASE = target.base;
if (target.strippedApi) console.log("MONGLI_BASE_URL es la raíz del sitio: se quitó el /api/v1 final.");
console.log(`Servidor: ${BASE}${target.local ? "" : " (REMOTO: mueve fondos de prueba de su tesorería)"}`);
const out = [];
const ok = (id, name, pass, detail) => { out.push({ id, name, pass, detail }); console.log(`${pass ? "OK " : "XX "} ${id} ${name} — ${detail}`); };
const j = async (path, opts = {}) => {
  const t0 = Date.now();
  const r = await fetch(path.startsWith("http") ? path : BASE + path, opts);
  const txt = await r.text();
  let body; try { body = JSON.parse(txt); } catch { body = txt; }
  return { status: r.status, body, ms: Date.now() - t0, headers: r.headers };
};
const safe = async (id, name, fn) => { try { await fn(); } catch (e) { ok(id, name, false, "excepción: " + e.message); } };

let SK, DEST, KP;

await safe("UC01", "Llaves de prueba y /me", async () => {
  const k = await j("/api/v1/keys", { method: "POST" });
  SK = k.body?.secretKey;
  const me = await j("/api/v1/me", { headers: { Authorization: `Bearer ${SK}` } });
  ok("UC01", "Llaves de prueba y /me", k.status === 201 || k.status === 200 ? !!SK && me.status === 200 : false, `keys ${k.status}, me ${me.status} ${JSON.stringify(me.body).slice(0, 120)}`);
});

await safe("UC02", "Validar CLABE", async () => {
  const good = await j("/api/v1/verify/clabe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clabe: "002010077777777771" }) });
  const bad = await j("/api/v1/verify/clabe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clabe: "002010077777777772" }) });
  ok("UC02", "Validar CLABE", good.status === 200 && good.body.ok === true && bad.body.ok === false && bad.body.checkDigit?.expected === 1, `buena ok=${good.body.ok} banco=${good.body.bank?.name}; mala ok=${bad.body.ok} dígito esperado=${bad.body.checkDigit?.expected}`);
});

await safe("UC03", "Validar RFC y CURP", async () => {
  const rfc = await j("/api/v1/verify/rfc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rfc: "HEGL900101AB6" }) });
  const curp = await j("/api/v1/verify/curp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ curp: "HEGL900101MDFRNT00" }) });
  ok("UC03", "Validar RFC y CURP", rfc.status === 200 && curp.status === 200, `rfc ${rfc.status} ${JSON.stringify(rfc.body).slice(0, 140)} | curp ${curp.status} ${JSON.stringify(curp.body).slice(0, 140)}`);
});

await safe("UC04", "Validar correo con error de dedo", async () => {
  const e = await j("/api/v1/verify/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@gmial.com" }) });
  ok("UC04", "Validar correo con error de dedo", e.status === 200 && JSON.stringify(e.body).includes("gmail.com"), `${e.status} ${JSON.stringify(e.body).slice(0, 200)}`);
});

await safe("UC05", "Validar dirección Stellar y rechazar llave secreta", async () => {
  const kp = Keypair.random();
  const s = await j("/api/v1/verify/stellar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: kp.secret() }) });
  const g = await j("/api/v1/verify/stellar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: "GDPGQ" }) });
  ok("UC05", "Validar dirección Stellar y rechazar llave secreta", s.status === 400 && s.body?.error?.code === "secret_key_detected" && g.body?.valid === false, `secreta: ${s.status} ${JSON.stringify(s.body).slice(0, 160)} | corta: ${g.status} valid=${g.body?.valid}`);
});

await safe("UC06", "Cotizar MXN→USDC", async () => {
  const q = await j("/api/v1/quote?amount=200&to=USDC");
  ok("UC06", "Cotizar MXN→USDC", q.status === 200 && !!q.body.expiresAt, `${q.status} ${q.ms}ms ${JSON.stringify(q.body).slice(0, 180)}`);
});

await safe("UC07", "Cotizar retiro USDC→MXN", async () => {
  const q = await j("/api/v1/quote?from=USDC&amount=25&to=MXN");
  ok("UC07", "Cotizar retiro USDC→MXN", q.status === 200, `${q.status} ${JSON.stringify(q.body).slice(0, 180)}`);
});

await safe("UC08", "Rampa: orden + depósito simulado + liquidación real", async () => {
  // XLM: lo paga nuestra cuenta. El USDC lo entrega Etherfuse a una wallet registrada (scripts/orden-etherfuse.mjs).
  KP = Keypair.random(); DEST = KP.publicKey();
  const fb = await fetch(`https://friendbot.stellar.org?addr=${DEST}`);
  const o = await j("/api/v1/ramp/orders", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID() }, body: JSON.stringify({ amountMxn: 200, asset: "XLM", destination: DEST }) });
  const id = o.body.id, tok = o.body.token;
  const d = await j(`/api/v1/ramp/orders/${id}/simulate-deposit`, { method: "POST", headers: { "X-Order-Token": tok } });
  const d2 = await j(`/api/v1/ramp/orders/${id}/simulate-deposit`, { method: "POST", headers: { "X-Order-Token": tok } });
  const g = await j(`/api/v1/ramp/orders/${id}`, { headers: { "X-Order-Token": tok } });
  globalThis.ORDER = { id, tok, hash: d.body?.settlement?.hash };
  ok("UC08", "Rampa: orden + depósito simulado + liquidación real", o.status === 201 && d.body?.status === "completed" && !!d.body?.settlement?.hash && d2.body?.settlement?.hash === d.body?.settlement?.hash && g.body?.status === "completed",
    `friendbot ${fb.status}; orden ${o.status}; depósito ${d.status} ${d.ms}ms ${d.body?.status} asset=${d.body?.settlement?.asset} hash=${(d.body?.settlement?.hash || "").slice(0, 10)}; repetir=${d2.body?.settlement?.hash === d.body?.settlement?.hash}; get ${g.body?.status}`);
});

await safe("UC09", "Errores claros de la orden", async () => {
  const noTok = await j(`/api/v1/ramp/orders/${globalThis.ORDER?.id ?? "onr_test_x"}`);
  const badDest = await j("/api/v1/ramp/orders", { method: "POST", headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() }, body: JSON.stringify({ amountMxn: 200, asset: "USDC", destination: "GABC" }) });
  const tooBig = await j("/api/v1/ramp/orders", { method: "POST", headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json", "Idempotency-Key": randomUUID() }, body: JSON.stringify({ amountMxn: 99999999, asset: "USDC", destination: DEST }) });
  ok("UC09", "Errores claros de la orden", noTok.status === 401 && badDest.status === 400 && tooBig.status === 400, `sin token ${noTok.status} ${noTok.body?.error?.code ?? JSON.stringify(noTok.body).slice(0, 80)} | destino malo ${badDest.status} ${badDest.body?.error?.code ?? ""} | monto enorme ${tooBig.status} ${tooBig.body?.error?.code ?? JSON.stringify(tooBig.body).slice(0, 80)}`);
});

await safe("UC10", "Pago testnet idempotente", async () => {
  const key = randomUUID();
  const h = { Authorization: `Bearer ${SK}`, "Idempotency-Key": key, "Content-Type": "application/json" };
  const body = JSON.stringify({ destination: DEST, asset: "XLM", amount: "1" });
  const p1 = await j("/api/v1/payments", { method: "POST", headers: h, body });
  const p2 = await j("/api/v1/payments", { method: "POST", headers: h, body });
  const g = p1.body?.id ? await j(`/api/v1/payments/${p1.body.id}`, { headers: { Authorization: `Bearer ${SK}` } }) : { status: 0 };
  ok("UC10", "Pago testnet idempotente", (p1.status === 201 || p1.status === 200) && p2.body?.id === p1.body?.id && g.status === 200, `p1 ${p1.status} ${p1.ms}ms id=${(p1.body?.id || JSON.stringify(p1.body)).slice(0, 60)} | p2 ${p2.status} mismo=${p2.body?.id === p1.body?.id} | get ${g.status}`);
});

await safe("UC11", "Claimable balance y página de reclamo", async () => {
  const h = { Authorization: `Bearer ${SK}`, "Idempotency-Key": randomUUID(), "Content-Type": "application/json" };
  const c = await j("/api/v1/claims", { method: "POST", headers: h, body: JSON.stringify({ destination: DEST, asset: "XLM", amount: "1", expiresInDays: 7 }) });
  const page = c.body?.claimPage ? await fetch(BASE + c.body.claimPage) : { status: 0 };
  const g = c.body?.id ? await j(`/api/v1/claims/${c.body.id}`, { headers: { Authorization: `Bearer ${SK}` } }) : { status: 0 };
  ok("UC11", "Claimable balance y página de reclamo", (c.status === 201 || c.status === 200) && page.status === 200 && g.status === 200, `claim ${c.status} ${c.ms}ms ${c.body?.id?.slice(0, 20) ?? JSON.stringify(c.body).slice(0, 80)} | página ${page.status} | get ${g.status} ${g.body?.status ?? ""}`);
});

await safe("UC12", "Webhook de prueba firmado", async () => {
  const sec = await j("/api/v1/webhooks/secret", { headers: { Authorization: `Bearer ${SK}` } });
  const t = await j("/api/v1/webhooks/test", { method: "POST", headers: { Authorization: `Bearer ${SK}`, "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://httpbin.org/post" }) });
  ok("UC12", "Webhook de prueba firmado", sec.status === 200 && t.status === 200, `secreto ${sec.status} | test ${t.status} ${t.ms}ms ${JSON.stringify(t.body).slice(0, 200)}`);
});

await safe("UC13", "Errores de la API: sin llave, 404 y 501", async () => {
  const a = await j("/api/v1/payments", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  const b = await j("/api/v1/no-existe");
  const c = await j("/api/v1/wallets", { method: "POST" });
  ok("UC13", "Errores de la API: sin llave, 404 y 501", a.status === 401 && b.status === 404 && c.status === 501 && typeof a.body === "object", `sin llave ${a.status} ${JSON.stringify(a.body).slice(0, 100)} | 404 ${b.status} | wallets ${c.status}`);
});

await safe("UC14", "OpenAPI descargable", async () => {
  const o = await j("/openapi.json");
  const n = o.body?.paths ? Object.keys(o.body.paths).length : 0;
  ok("UC14", "OpenAPI descargable", o.status === 200 && o.body.openapi?.startsWith("3.1") && n > 10, `${o.status} openapi=${o.body.openapi} rutas=${n} cors=${o.headers.get("access-control-allow-origin")}`);
});

await safe("UC15", "CORS para llamar desde el navegador", async () => {
  const r = await fetch(BASE + "/api/v1/quote?amount=200&to=USDC", { method: "OPTIONS", headers: { Origin: "https://example.com", "Access-Control-Request-Method": "GET" } });
  ok("UC15", "CORS para llamar desde el navegador", r.status < 300 && !!r.headers.get("access-control-allow-origin"), `${r.status} allow-origin=${r.headers.get("access-control-allow-origin")} methods=${r.headers.get("access-control-allow-methods")}`);
});

await safe("UC16", "Usuario de la rampa abre /rampas y /es/rampas", async () => {
  const a = await fetch(BASE + "/rampas"); const b = await fetch(BASE + "/es/rampas");
  const ta = await a.text();
  ok("UC16", "Usuario de la rampa abre /rampas y /es/rampas", a.status === 200 && b.status === 200, `en ${a.status} (${ta.length} bytes) · es ${b.status}`);
});

await safe("UC17", "Hash de la rampa existe en Horizon testnet", async () => {
  const h = globalThis.ORDER?.hash;
  const hz = h ? await j(`https://horizon-testnet.stellar.org/transactions/${h}`) : { status: 0 };
  ok("UC17", "Hash de la rampa existe en Horizon testnet", hz.status === 200 && hz.body.successful === true, `horizon ${hz.status} successful=${hz.body?.successful} memo=${hz.body?.memo}`);
});

await safe("UC18", "Revisor: /evidencia y su JSON", async () => {
  const e = await j("/api/v1/ramp/evidence"); const p = await fetch(BASE + "/evidencia");
  const items = e.body?.items ?? e.body?.settlements ?? e.body?.data ?? [];
  const has = JSON.stringify(e.body).includes(globalThis.ORDER?.hash ?? "zzz");
  ok("UC18", "Revisor: /evidencia y su JSON", e.status === 200 && p.status === 200, `json ${e.status} ${e.ms}ms elementos=${Array.isArray(items) ? items.length : "?"} incluyeNueva=${has} · página ${p.status}`);
});

await safe("UC19", "Estado y red", async () => {
  const s = await j("/api/v1/status"); const n = await j("/api/v1/network");
  ok("UC19", "Estado y red", s.status === 200 && n.status === 200, `status ${s.status} ${s.ms}ms ${JSON.stringify(s.body).slice(0, 160)} | network ${n.status}`);
});

await safe("UC20", "SEP-1 stellar.toml", async () => {
  const r = await fetch(BASE + "/.well-known/stellar.toml"); const t = await r.text();
  ok("UC20", "SEP-1 stellar.toml", r.status === 200 && t.includes("NETWORK_PASSPHRASE") && r.headers.get("access-control-allow-origin") === "*", `${r.status} type=${r.headers.get("content-type")} cors=${r.headers.get("access-control-allow-origin")} lineas=${t.split("\n").length}`);
});

const pass = out.filter(o => o.pass).length;
console.log(`\n${pass}/${out.length} pasan`);
process.exit(pass === out.length ? 0 : 1);
