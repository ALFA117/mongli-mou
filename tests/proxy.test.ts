/* Rutas por idioma de src/proxy.ts: inglés sin prefijo (→ /en/...), español en /es, /en = revisores, /reclamar malo → 404. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { config, crearProxy } from "../src/proxy";

const consultados: string[] = [];
/* Horizon falso: solo existe el saldo clm_aaaa…; cualquier otro con forma válida «no existe». */
const EXISTE = "clm_" + "a".repeat(64);
const proxy = crearProxy(async (id) => {
  consultados.push(id);
  return id.toLowerCase() !== EXISTE;
});
const reescribe = async (path: string): Promise<string | null> => {
  const res = await proxy(new NextRequest(new URL(path, "https://mongli-mou.vercel.app")));
  const h = res.headers.get("x-middleware-rewrite");
  return h ? new URL(h).pathname : null;
};
const re = new RegExp(`^/(?:${config.matcher[0].slice(2, -1)})$`);

describe("Proxy de idiomas", () => {
  it("inglés sin prefijo se sirve desde /en", async () => {
    assert.equal(await reescribe("/"), "/en");
    assert.equal(await reescribe("/rampas"), "/en/rampas");
    assert.equal(await reescribe("/desarrolladores/sdk"), "/en/desarrolladores/sdk");
    assert.equal(await reescribe("/en"), "/en/en");
  });
  it("español y las URL internas /en/... pasan tal cual", async () => {
    assert.equal(await reescribe("/es"), null);
    assert.equal(await reescribe("/es/rampas"), null);
    assert.equal(await reescribe("/en/rampas"), null);
  });
  it("/reclamar con un id mal formado va a la página 404 del idioma", async () => {
    assert.equal(await reescribe("/reclamar/abc"), "/en/reclamar/no-encontrado");
    assert.equal(await reescribe("/es/reclamar/abc"), "/es/reclamar/no-encontrado");
    const bueno = "clm_" + "a".repeat(64);
    assert.equal(await reescribe(`/reclamar/${bueno}`), `/en/reclamar/${bueno}`);
    assert.equal(await reescribe(`/es/reclamar/${bueno}`), null);
  });
  it("/reclamar con forma válida pero sin saldo en testnet también va al 404 del idioma", async () => {
    consultados.length = 0;
    const falso = "clm_" + "b".repeat(64);
    assert.equal(await reescribe(`/reclamar/${falso}`), "/en/reclamar/no-encontrado");
    assert.equal(await reescribe(`/es/reclamar/${falso}`), "/es/reclamar/no-encontrado");
    assert.deepEqual(consultados, [falso, falso]);
  });
  it("/reclamar/CLM_… en mayúsculas es el mismo saldo: no va al 404 por la forma", async () => {
    const mayus = EXISTE.toUpperCase();
    assert.equal(await reescribe(`/reclamar/${mayus}`), `/en/reclamar/${mayus}`);
  });
  it("si el verificador falla, deja pasar a la página (no responde 500)", async () => {
    const roto = crearProxy(async () => {
      throw new Error("Horizon explotó");
    });
    const id = "clm_" + "c".repeat(64);
    const res = await roto(new NextRequest(new URL(`/reclamar/${id}`, "https://mongli-mou.vercel.app")));
    assert.equal(new URL(res.headers.get("x-middleware-rewrite")!).pathname, `/en/reclamar/${id}`);
  });
  it("si la IP pasó su cupo de consultas, 429 con Retry-After sin reescribir", async () => {
    const vistos: string[] = [];
    const limitado = crearProxy(async (_id, request) => {
      vistos.push(request.url);
      return "limitado";
    });
    const id = "clm_" + "d".repeat(64);
    for (const [path, texto] of [[`/reclamar/${id}`, /Too many/], [`/es/reclamar/${id}`, /Demasiadas/]] as const) {
      const res = await limitado(new NextRequest(new URL(path, "https://mongli-mou.vercel.app")));
      assert.equal(res.status, 429);
      assert.equal(res.headers.get("retry-after"), "60");
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("x-middleware-rewrite"), null);
      assert.match(await res.text(), texto);
    }
    assert.equal(vistos.length, 2, "el verificador recibe la petición (para leer la IP)");
  });
  it("el Retry-After del 429 sale de cuándo vence la cubeta de la IP (resetAt), no un 60 fijo", async () => {
    const pronto = crearProxy(async () => ({ limitado: true, retryAfterSeconds: 12 }));
    const res = await pronto(new NextRequest(new URL(`/reclamar/clm_${"e".repeat(64)}`, "https://mongli-mou.vercel.app")));
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("retry-after"), "12");
  });
  it("solo /reclamar/clm_… con forma válida consulta Horizon", async () => {
    consultados.length = 0;
    for (const p of ["/", "/rampas", "/es/rampas", "/en/rampas", "/reclamar/abc", "/es/reclamar/clm_123", "/en/reclamar/abc", "/reclamar/no-encontrado", "/en/reclamar/no-encontrado"])
      await reescribe(p);
    assert.deepEqual(consultados, []);
  });
  it("/en/reclamar/clm_… (URL interna) no se salta el 404 ni el límite por IP", async () => {
    consultados.length = 0;
    const falso = "clm_" + "b".repeat(64);
    assert.equal(await reescribe(`/en/reclamar/${falso}`), "/en/reclamar/no-encontrado");
    assert.equal(await reescribe(`/en/reclamar/${EXISTE}`), null, "el saldo que existe se sirve tal cual");
    assert.equal(await reescribe("/en/reclamar/abc"), "/en/reclamar/no-encontrado");
    assert.deepEqual(consultados, [falso, EXISTE]);

    let llamadas = 0;
    const agotado = crearProxy(async () => (llamadas++, "limitado"));
    for (const path of [`/reclamar/${falso}`, `/en/reclamar/${falso}`]) {
      const res = await agotado(new NextRequest(new URL(path, "https://mongli-mou.vercel.app")));
      assert.equal(res.status, 429, path);
      assert.equal(res.headers.get("x-middleware-next"), null, `${path}: no deja pasar a la página`);
      assert.match(await res.text(), /Too many/);
    }
    assert.equal(llamadas, 2, "el verificador (con el límite por IP) se consulta también bajo /en/");
  });
  it("el matcher deja fuera la API, lo interno, los metadatos y los archivos", async () => {
    for (const p of ["/", "/rampas", "/es", "/es/rampas", "/en", "/reclamar/abc", "/estado"]) assert.ok(re.test(p), p);
    for (const p of ["/api/v1/status", "/api", "/_next/static/x.js", "/.well-known/stellar.toml", "/opengraph-image", "/opengraph-image-es", "/icon.svg", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/openapi.json", "/brand/mono-saluda.webp", "/apple-icon"])
      assert.ok(!re.test(p), p);
  });
});
