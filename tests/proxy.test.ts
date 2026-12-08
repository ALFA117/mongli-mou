/* Rutas por idioma de src/proxy.ts: inglés sin prefijo (→ /en/...), español en /es, /en = revisores, /reclamar malo → 404. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { config, proxy } from "../src/proxy";

const reescribe = (path: string): string | null => {
  const res = proxy(new NextRequest(new URL(path, "https://mongli-mou.vercel.app")));
  const h = res.headers.get("x-middleware-rewrite");
  return h ? new URL(h).pathname : null;
};
const re = new RegExp(`^/(?:${config.matcher[0].slice(2, -1)})$`);

describe("Proxy de idiomas", () => {
  it("inglés sin prefijo se sirve desde /en", () => {
    assert.equal(reescribe("/"), "/en");
    assert.equal(reescribe("/rampas"), "/en/rampas");
    assert.equal(reescribe("/desarrolladores/sdk"), "/en/desarrolladores/sdk");
    assert.equal(reescribe("/en"), "/en/en");
  });
  it("español y las URL internas /en/... pasan tal cual", () => {
    assert.equal(reescribe("/es"), null);
    assert.equal(reescribe("/es/rampas"), null);
    assert.equal(reescribe("/en/rampas"), null);
  });
  it("/reclamar con un id mal formado va a la página 404 del idioma", () => {
    assert.equal(reescribe("/reclamar/abc"), "/en/reclamar/no-encontrado");
    assert.equal(reescribe("/es/reclamar/abc"), "/es/reclamar/no-encontrado");
    const bueno = "clm_" + "a".repeat(64);
    assert.equal(reescribe(`/reclamar/${bueno}`), `/en/reclamar/${bueno}`);
    assert.equal(reescribe(`/es/reclamar/${bueno}`), null);
  });
  it("el matcher deja fuera la API, lo interno, los metadatos y los archivos", () => {
    for (const p of ["/", "/rampas", "/es", "/es/rampas", "/en", "/reclamar/abc", "/estado"]) assert.ok(re.test(p), p);
    for (const p of ["/api/v1/status", "/api", "/_next/static/x.js", "/.well-known/stellar.toml", "/opengraph-image", "/opengraph-image-es", "/icon.svg", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/openapi.json", "/brand/mono-saluda.webp", "/apple-icon"])
      assert.ok(!re.test(p), p);
  });
});
