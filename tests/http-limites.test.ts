/* Límites y encabezados de src/lib/server/http.ts: purga del mapa de cubetas sin borrar los topes globales,
   Retry-After en los 503, X-RateLimit-* fuera de lo que guarda la CDN y CORS para lo que manda el SDK. */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { Mongli } from "../packages/mongli-js/src/index";
import {
  ApiError,
  errorResponse,
  handle,
  MAX_BUCKETS,
  MAX_BUCKETS_DURO,
  peekRateLimit,
  rateLimitBucketCount,
  releaseRateLimit,
  resetRateLimitsForTests,
  takeRateLimit,
} from "../src/lib/server/http";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

describe("Purga del mapa de límites (más de 20,000 cubetas)", () => {
  beforeEach(() => resetRateLimitsForTests());

  it("el tope global del patrocinador sobrevive a 20,001 IPs distintas", () => {
    for (let i = 0; i < 1_000; i++) takeRateLimit("sponsor:global", 1_000, DAY);
    assert.equal(takeRateLimit("sponsor:global", 1_000, DAY).allowed, false, "agotado");
    // Cubetas largas de víctimas (llaves por IP, pagos por app) creadas antes del relleno.
    takeRateLimit("keys:203.0.113.9", 5, HOUR);
    takeRateLimit("movements:app:app_victima", 30, HOUR);
    for (let i = 0; i <= MAX_BUCKETS; i++) takeRateLimit(`ip:10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`);
    assert.equal(peekRateLimit("sponsor:global", 1_000).allowed, false, "el tope diario no se reinicia");
    assert.equal(takeRateLimit("sponsor:global", 1_000, DAY).allowed, false);
    assert.equal(takeRateLimit("keys:203.0.113.9", 5, HOUR).remaining, 3, "la cubeta de llaves no se perdió");
    assert.equal(takeRateLimit("movements:app:app_victima", 30, HOUR).remaining, 28);
    assert.ok(rateLimitBucketCount() <= MAX_BUCKETS, `quedan ${rateLimitBucketCount()} cubetas`);
  });

  it("primero salen las vencidas y las vacías; luego las cortas más viejas", () => {
    const t0 = Date.now();
    takeRateLimit("ip:192.0.2.1", 60, 60_000, t0 - 120_000); // ya vencida
    const w = takeRateLimit("sponsor:wallet:CVACIA", 20, DAY, t0);
    releaseRateLimit("sponsor:wallet:CVACIA", w.resetAt, t0); // devuelta: count 0
    takeRateLimit("ip:192.0.2.2", 60, 60_000, t0); // la corta más vieja viva
    for (let i = 0; i < MAX_BUCKETS; i++) takeRateLimit(`ip:10.1.${(i >> 8) & 255}.${i & 255}x${i}`, 60, 60_000, t0);
    assert.ok(rateLimitBucketCount() <= MAX_BUCKETS);
    assert.equal(peekRateLimit("ip:192.0.2.2", 1, t0).allowed, true, "la corta más vieja salió");
    // La más nueva sigue (count 1 de límite 1 → sin cupo).
    assert.equal(peekRateLimit(`ip:10.1.${((MAX_BUCKETS - 1) >> 8) & 255}.${(MAX_BUCKETS - 1) & 255}x${MAX_BUCKETS - 1}`, 1, t0).allowed, false);
  });

  it("muchas cubetas largas por cliente: memoria acotada y el tope global nunca sale", () => {
    for (let i = 0; i < 1_000; i++) takeRateLimit("sponsor:global", 1_000, DAY);
    for (let i = 0; i < MAX_BUCKETS_DURO + 5_000; i++) takeRateLimit(`sponsor:wallet:C${i}`, 20, DAY);
    assert.ok(rateLimitBucketCount() <= MAX_BUCKETS_DURO + 1_000, `quedan ${rateLimitBucketCount()} cubetas`);
    assert.equal(peekRateLimit("sponsor:global", 1_000).allowed, false);
    // Por debajo del tope duro, las largas no se tocan aunque pasen de MAX_BUCKETS.
    assert.equal(peekRateLimit(`sponsor:wallet:C${MAX_BUCKETS_DURO + 4_999}`, 1).allowed, false);
  });

  it("purgar no recorre el mapa en cada petición cuando está lleno de cubetas largas", () => {
    for (let i = 0; i < MAX_BUCKETS + 500; i++) takeRateLimit(`keys:198.18.${(i >> 8) & 255}.${i & 255}x${i}`, 5, HOUR);
    const started = performance.now();
    for (let i = 0; i < 2_000; i++) takeRateLimit(`keys:198.19.${(i >> 8) & 255}.${i & 255}x${i}`, 5, HOUR);
    assert.ok(performance.now() - started < 2_000, "2,000 tomas con el mapa lleno no deben tardar segundos");
    assert.ok(rateLimitBucketCount() > MAX_BUCKETS, "las largas siguen ahí (no se vació el mapa)");
  });
});

describe("Retry-After en los 503 por servicio externo", () => {
  const ip = () => ({ "x-real-ip": `192.0.2.${Math.floor(Math.random() * 250)}` });
  const fail = (err: ApiError, opts: Parameters<typeof handle>[1] = {}) =>
    handle(async () => {
      throw err;
    }, opts)(new Request("http://localhost/api/v1/status", { headers: ip() }));

  for (const [code, retry] of [
    ["horizon_unavailable", "30"],
    ["fx_unavailable", "10"],
    ["dex_unavailable", "10"],
    ["sponsor_unavailable", "30"],
    ["friendbot_unavailable", "60"],
    ["hot_account_empty", "60"],
    ["rpc_busy", "5"],
    ["treasury_low", "300"],
    ["global_limit_unavailable", "30"],
  ] as const) {
    it(`${code} → Retry-After: ${retry}`, async () => {
      const res = await fail(new ApiError(503, code, "x"));
      assert.equal(res.status, 503);
      assert.equal(res.headers.get("retry-after"), retry);
    });
  }

  it("si el error ya trae Retry-After, se respeta", async () => {
    const res = await fail(new ApiError(503, "rpc_busy", "x", { "Retry-After": "7" }));
    assert.equal(res.headers.get("retry-after"), "7");
  });

  it("not_configured (no se arregla esperando) y los 4xx no llevan Retry-After", async () => {
    assert.equal((await fail(new ApiError(503, "not_configured", "x"))).headers.get("retry-after"), null);
    assert.equal((await fail(new ApiError(400, "invalid_body", "x"))).headers.get("retry-after"), null);
  });

  it("también en las respuestas con forma de relayer (/sponsor) y en errorResponse", async () => {
    const res = await fail(new ApiError(503, "sponsor_unavailable", "x"), { relayer: true, cors: true });
    assert.equal(res.headers.get("retry-after"), "30");
    assert.equal(((await res.json()) as { success: boolean }).success, false);
    assert.equal(errorResponse(503, "horizon_unavailable", "x").headers.get("retry-after"), "30");
    assert.equal(errorResponse(404, "not_found", "x").headers.get("retry-after"), null);
  });
});

describe("X-RateLimit-* y la caché de la CDN", () => {
  const ip = () => ({ "x-real-ip": `198.51.100.${Math.floor(Math.random() * 250)}` });

  it("una respuesta pública cacheable (cacheSeconds) no lleva X-RateLimit-*", async () => {
    const res = await handle(async () => ({ ok: true }), { cacheSeconds: 20 })(new Request("http://localhost/api/v1/status", { headers: ip() }));
    assert.match(res.headers.get("cache-control") ?? "", /public, .*s-maxage=20/);
    for (const h of ["x-ratelimit-limit", "x-ratelimit-remaining", "x-ratelimit-reset"]) assert.equal(res.headers.get(h), null, h);
  });

  it("tampoco si la ruta devuelve su propia Response cacheable", async () => {
    const res = await handle(async () => Response.json({ ok: true }), { cacheSeconds: 10 })(new Request("http://localhost/api/v1/network", { headers: ip() }));
    assert.match(res.headers.get("cache-control") ?? "", /s-maxage=10/);
    assert.equal(res.headers.get("x-ratelimit-limit"), null);
  });

  it("las no-store y los errores de una ruta cacheable sí los llevan", async () => {
    const plain = await handle(async () => ({ ok: true }))(new Request("http://localhost/api/v1/me", { headers: ip() }));
    assert.equal(plain.headers.get("cache-control"), "no-store");
    assert.equal(plain.headers.get("x-ratelimit-limit"), "60");
    const err = await handle(
      async () => {
        throw new ApiError(400, "invalid_amount", "x");
      },
      { cacheSeconds: 15 },
    )(new Request("http://localhost/api/v1/quote", { headers: ip() }));
    assert.equal(err.headers.get("cache-control"), "no-store");
    assert.equal(err.headers.get("x-ratelimit-limit"), "60");
  });
});

describe("CORS: los preflight dejan pasar lo que manda el SDK desde el navegador", () => {
  const PK = "pk_test_eyJ2IjoxLCJhcHAiOiJhcHBfcHJ1ZWJhIn0.firmaFalsa";
  /* Encabezados que el navegador manda sin preflight (CORS-safelisted). Content-Type: application/json no lo es. */
  const SAFELISTED = new Set(["accept", "accept-language", "content-language"]);

  type Seen = { url: string; method: string; headers: string[] };
  async function sdkCalls(): Promise<Seen[]> {
    const seen: Seen[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const headers: string[] = [];
      new Headers(init?.headers).forEach((_v, k) => headers.push(k));
      seen.push({ url: String(input), method: init?.method ?? "GET", headers });
      return Response.json({ ok: true });
    }) as typeof fetch;
    const g = globalThis as { window?: unknown };
    g.window = { document: {} }; // el SDK se cree en el navegador (solo acepta pk_test)
    try {
      const m = new Mongli({ apiKey: PK, baseUrl: "https://mongli-mou.vercel.app", fetch: fetchImpl, maxRetries: 0 });
      await m.quote({ amount: "500" });
      await m.quote({ amount: "25", from: "USDC" });
      await m.verify.email("ana@ejemplo.mx");
      await m.verify.clabe("002010077777777771");
      await m.verify.rfc("GODE561231GR8");
      await m.verify.curp("GODE561231HDFRRN09");
      await m.verify.stellar("GBBNNVQLRESEUSGNVBRAPGNNJ47A4427Y2UOE5GC5PLT6URMIBXQRYXQ");
      await m.sponsor.info();
      await m.sponsor.submit({ func: "AAAA", auth: [] });
    } finally {
      delete g.window;
    }
    return seen;
  }

  const routes: Record<string, () => Promise<{ OPTIONS: (r?: Request) => Response }>> = {
    "/api/v1/quote": () => import("../src/app/api/v1/quote/route"),
    "/api/v1/verify/email": () => import("../src/app/api/v1/verify/email/route"),
    "/api/v1/verify/clabe": () => import("../src/app/api/v1/verify/clabe/route"),
    "/api/v1/verify/rfc": () => import("../src/app/api/v1/verify/rfc/route"),
    "/api/v1/verify/curp": () => import("../src/app/api/v1/verify/curp/route"),
    "/api/v1/verify/stellar": () => import("../src/app/api/v1/verify/stellar/route"),
    "/api/v1/sponsor": () => import("../src/app/api/v1/sponsor/route"),
  };

  it("cada encabezado no simple que manda el SDK está en Access-Control-Allow-Headers", async () => {
    const seen = await sdkCalls();
    assert.equal(seen.length, 9);
    for (const call of seen) {
      const url = new URL(call.url);
      const load = routes[url.pathname];
      assert.ok(load, `ruta sin preflight: ${url.pathname}`);
      const { OPTIONS } = await load();
      const pre = OPTIONS(new Request(url, { method: "OPTIONS" }));
      assert.equal(pre.headers.get("access-control-allow-origin"), "*");
      assert.equal(pre.headers.get("access-control-allow-credentials"), null, "nunca con credenciales");
      assert.match(pre.headers.get("access-control-allow-methods") ?? "", new RegExp(call.method));
      const allowed = new Set((pre.headers.get("access-control-allow-headers") ?? "").split(",").map((h) => h.trim().toLowerCase()));
      for (const h of call.headers) if (!SAFELISTED.has(h)) assert.ok(allowed.has(h), `${call.method} ${url.pathname}: falta ${h}`);
    }
    assert.ok(seen.some((c) => c.headers.includes("authorization")), "el SDK sí manda la pk_test en /quote y /verify/*");
  });

  it("Authorization solo donde la llave es opcional; /sponsor no la permite", async () => {
    const quote = (await routes["/api/v1/quote"]()).OPTIONS(new Request("https://x/api/v1/quote", { method: "OPTIONS" }));
    assert.match(quote.headers.get("access-control-allow-headers") ?? "", /Authorization/);
    const sponsor = (await routes["/api/v1/sponsor"]()).OPTIONS(new Request("https://x/api/v1/sponsor", { method: "OPTIONS" }));
    const h = sponsor.headers.get("access-control-allow-headers") ?? "";
    assert.match(h, /X-Mongli-Client/);
    assert.match(h, /X-Client-Name/);
    assert.doesNotMatch(h, /Authorization/);
  });
});

describe("Tarjetas Open Graph estáticas", () => {
  it("el PNG se lee al cargar el módulo, no en cada petición (si no, la ruta sale dinámica)", () => {
    const src = readFileSync(new URL("../src/lib/og-imagen.tsx", import.meta.url), "utf8");
    const fn = src.slice(src.indexOf("export function tarjetaOg"));
    assert.doesNotMatch(fn, /readFile|await /, "tarjetaOg no debe leer archivos ni esperar nada");
    assert.match(src.slice(0, src.indexOf("export function tarjetaOg")), /await readFile\(/);
    assert.match(src, /s-maxage=31536000/, "respaldo de caché de CDN");
  });
});
