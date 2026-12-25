/*
 * Ronda 3 de la auditoría (sin red: fetch y relojes simulados):
 *  - disponibilidad-1: GET /quote con to=USDC no consulta Horizon mainnet; caché del DEX por tramo de monto; tope por
 *    instancia de consultas a Horizon mainnet (token bucket) con último precio conocido stale o 503 con Retry-After;
 *    caché corta de accountExists/contractExists en /verify/stellar.
 *  - grifos-6: límite por IP de consultas de estado (takeStatusLookup).
 *  - disponibilidad-9: maxDuration en las rutas que envían.
 *  - superficie-3: connect-src en la CSP.
 *  - observaciones menores: fx con recarga en curso, punycode en correos, tope duro de cubetas, envío del patrocinador.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import nextConfig from "../next.config";
import { clearCache } from "../src/lib/server/cache";
import { FX_RELOADING_FRESH_MS, FX_TTL_MS, getUsdMxn, resetFxState, type FxRate } from "../src/lib/server/fx";
import {
  ApiError,
  MAX_BUCKETS_DURO,
  rateLimitBucketCount,
  resetRateLimitsForTests,
  STATUS_LOOKUPS_PER_MINUTE,
  takeRateLimit,
  takeStatusLookup,
} from "../src/lib/server/http";
import { buildOfframpQuote, buildQuote, quickQuoteDeps } from "../src/lib/server/quote";
import { sendClearlyRejected } from "../src/lib/server/sponsor";
import {
  accountExists,
  DEX_STALE_MAX_MS,
  DEX_TTL_MS,
  dexTranche,
  getDexUsdcToXlm,
  getDexXlmToUsdc,
  DEX_SMALLER_TRANCHE_MARGIN_MAX,
  DEX_SMALLER_TRANCHE_MARGIN_PER_DECADE,
  MAINNET_BUDGET_BURST,
  MAINNET_BUDGET_PER_MINUTE,
  MAINNET_VERIFY_BURST,
  MAINNET_VERIFY_PER_MINUTE,
  peekDexUsdcToXlm,
  resetDexStateForTests,
  USDC_ISSUER,
} from "../src/lib/server/stellar";
import { isValidSyntax } from "../src/lib/server/validators/email";
import { cachedExistence, EXISTS_TTL_MS, MISSING_TTL_MS, verifyStellarAddress } from "../src/lib/server/validators/stellar";

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const MAINNET = "https://horizon.stellar.org";

/** fetch falso de Horizon mainnet: strict-send a 10 XLM por USDC (y 0.1 USDC por XLM); cuentas G según `exists`. */
function fakeMainnet(exists = new Set<string>()) {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (!url.startsWith(MAINNET)) throw new Error(`URL inesperada: ${url}`);
    if (url.includes("/paths/strict-send?")) {
      const q = new URL(url).searchParams;
      const amount = Number(q.get("source_amount"));
      const usdcIn = q.get("source_asset_type") === "credit_alphanum4";
      const out = usdcIn ? amount * 10 : amount / 10;
      return Response.json({ _embedded: { records: [{ source_amount: String(amount), destination_amount: out.toFixed(7), path: [] }] } });
    }
    const m = /\/accounts\/([A-Z0-9]{56})$/.exec(url);
    if (m) return exists.has(m[1]) ? Response.json({ id: m[1] }) : new Response("{}", { status: 404 });
    throw new Error(`Ruta no simulada: ${url}`);
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = realFetch) };
}

const fx = async () => ({ usdMxn: 18, source: "fx", at: "2026-12-24T11:59:00.000Z" });

describe("disponibilidad-1 · Horizon mainnet: tramos, tope por instancia y último precio conocido", () => {
  let net: ReturnType<typeof fakeMainnet>;
  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    clearCache();
    resetDexStateForTests();
    net = fakeMainnet();
  });
  afterEach(() => {
    net.restore();
    mock.timers.reset();
  });

  it("(a) GET /quote con to=USDC no hace ninguna consulta a Horizon mainnet", async () => {
    const q = await buildQuote(1000, "USDC", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    assert.equal(net.calls.length, 0, `consultas: ${net.calls.join(", ")}`);
    assert.equal(q.dex.xlmPerUsdc, null, "sin precio conocido en esta instancia");
    assert.equal(q.amountOut, 55.16);
  });

  it("(a) con un precio conocido (de una cotización XLM), GET /quote con USDC lo informa sin consultar", async () => {
    await buildQuote(1000, "XLM", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    const before = net.calls.length;
    const q = await buildQuote(1000, "USDC", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    assert.equal(net.calls.length, before);
    assert.equal(q.dex.xlmPerUsdc, 10);
    assert.equal(q.dex.stale, undefined, "reciente: sin marca");
    mock.timers.tick(DEX_TTL_MS + 5_000);
    const later = await buildQuote(1000, "USDC", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    assert.equal(later.dex.stale, true, "más viejo que la caché: con stale");
    assert.equal(later.dex.ageSeconds, 20);
    mock.timers.tick(DEX_STALE_MAX_MS);
    assert.equal(peekDexUsdcToXlm(55), null, "más de 10 min: ya no se informa");
  });

  it("(b) tramos 1-2-5: el tramo es el primero que no es menor que el monto", () => {
    assert.deepEqual(
      [0.5, 1, 1.01, 2, 2.5, 50, 50.01, 99.99, 100, 101, 999, 1000, 1000.5].map(dexTranche),
      [1, 1, 2, 2, 5, 50, 100, 100, 100, 200, 1000, 1000, 2000],
    );
  });

  it("(b) cambiar el monto un centavo no genera otra consulta: una sola por tramo y el precio se escala", async () => {
    const amounts = [50.01, 50.02, 50.03, 61.5, 77.77, 99.99];
    const prices = [];
    for (const a of amounts) prices.push(await getDexUsdcToXlm(a));
    assert.equal(net.calls.length, 1, "todas caen en el tramo de 100 USDC");
    assert.match(net.calls[0], /source_amount=100\.00/);
    assert.ok(net.calls[0].includes(USDC_ISSUER));
    for (let i = 0; i < amounts.length; i++) {
      assert.equal(prices[i].xlmPerUsdc, 10);
      assert.ok(Math.abs(prices[i].xlmOut - amounts[i] * 10) < 1e-9, "xlmOut escalado al monto pedido");
      assert.equal(prices[i].usdcIn, amounts[i]);
    }
    const xlm = [];
    for (const a of [101, 150.1234567, 199]) xlm.push(await getDexXlmToUsdc(a));
    assert.equal(net.calls.length, 2, "XLM→USDC: un tramo (200 XLM)");
    assert.ok(Math.abs(xlm[1].usdcOut - 15.01234567) < 1e-9);
  });

  it("(c) sin cupo hacia Horizon mainnet sirve el último precio conocido con stale y ageSeconds, sin consultar", async () => {
    await getDexUsdcToXlm(80); // tramo 100: precio conocido
    // Agota el tope: cada consulta nueva (caché vacía) gasta una.
    for (let i = 1; i < MAINNET_BUDGET_BURST; i++) {
      clearCache();
      await getDexUsdcToXlm(80);
    }
    const spent = net.calls.length;
    assert.equal(spent, MAINNET_BUDGET_BURST);
    mock.timers.tick(1_000); // medio cupo: todavía no alcanza para otra consulta
    clearCache();
    const p = await getDexUsdcToXlm(80);
    assert.equal(net.calls.length, spent, "sin cupo no consulta");
    assert.equal(p.stale, true);
    assert.equal(p.xlmPerUsdc, 10);
    assert.equal(p.ageSeconds, 1);
    // Otro monto del mismo lado sin precio propio: el del tramo más cercano, también stale.
    clearCache();
    const near = await getDexUsdcToXlm(300);
    assert.equal(near.stale, true);
    assert.equal(net.calls.length, spent);
    // Y en la cotización XLM sale dex.stale.
    clearCache();
    const q = await buildQuote(1000, "XLM", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    assert.equal(q.dex.stale, true);
    assert.equal(typeof q.dex.ageSeconds, "number");
  });

  it("(c) sin cupo y sin precio conocido: 503 dex_unavailable con Retry-After (no se consulta)", async () => {
    for (let i = 0; i < MAINNET_BUDGET_BURST; i++) {
      clearCache();
      await getDexUsdcToXlm(80);
    }
    const spent = net.calls.length;
    assert.equal(spent, MAINNET_BUDGET_BURST);
    await assert.rejects(buildOfframpQuote(250, "XLM", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx }), (e: unknown) => {
      assert.ok(e instanceof ApiError);
      assert.equal(e.status, 503);
      assert.equal(e.code, "dex_unavailable");
      assert.equal(e.headers?.["Retry-After"], String(Math.ceil(60 / MAINNET_BUDGET_PER_MINUTE)));
      return true;
    });
    assert.equal(net.calls.length, spent, "la dirección XLM→USDC no tenía precio: no se consultó nada");
    // El cupo se repone con el tiempo.
    mock.timers.tick(60_000);
    clearCache();
    const q = await buildOfframpQuote(250, "XLM", new Date(T0), { ...quickQuoteDeps, getUsdMxn: fx });
    assert.equal(q.dex.stale, undefined);
    assert.equal(net.calls.length, spent + 1);
  });

  it("(c) /verify/stellar en mainnet también pasa por el tope: sin cupo, exists null sin consultar", async () => {
    for (let i = 0; i < MAINNET_BUDGET_BURST; i++) {
      clearCache();
      await getDexUsdcToXlm(80);
    }
    const spent = net.calls.length;
    assert.equal(await accountExists(Keypair.random().publicKey(), "mainnet"), null);
    assert.equal(net.calls.length, spent);
  });

  it("(c) /verify/stellar tiene su propio sub-tope: muchas direcciones distintas no dejan sin precio al DEX", async () => {
    for (let i = 0; i < MAINNET_BUDGET_BURST; i++) await accountExists(Keypair.random().publicKey(), "mainnet");
    assert.equal(net.calls.length, MAINNET_VERIFY_BURST, "verify se corta en su sub-tope");
    assert.ok(MAINNET_BUDGET_PER_MINUTE - MAINNET_VERIFY_PER_MINUTE >= 20);
    // Al DEX le queda el resto del tope general: precio fresco, no stale.
    const p = await getDexUsdcToXlm(80);
    assert.equal(p.stale, undefined);
    assert.equal(net.calls.length, MAINNET_VERIFY_BURST + 1);
  });

  it("(c) sin cupo y solo con el precio de un tramo menor: se usa con margen (del lado conservador), nunca mejor que el conocido", async () => {
    await getDexUsdcToXlm(1); // tramo 1: 10 XLM por USDC
    for (let i = 1; i < MAINNET_BUDGET_BURST; i++) {
      clearCache();
      await getDexUsdcToXlm(1);
    }
    clearCache();
    const big = await getDexUsdcToXlm(1000);
    assert.equal(big.stale, true);
    const margin = Math.min(DEX_SMALLER_TRANCHE_MARGIN_MAX, DEX_SMALLER_TRANCHE_MARGIN_PER_DECADE * 3);
    assert.ok(Math.abs(big.xlmPerUsdc - 10 * (1 - margin)) < 1e-9, `precio ${big.xlmPerUsdc}`);
    assert.ok(big.xlmPerUsdc < 10, "más monto que el tramo conocido: precio peor, no mejor");
  });

  it("(c) sin cupo: prefiere un tramo MAYOR o igual al pedido sobre uno menor más cercano", async () => {
    // Precio distinto por tramo: el de 1000 es peor (más impacto en el libro).
    net.restore();
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls++;
      const q = new URL(String(input)).searchParams;
      const amount = Number(q.get("source_amount"));
      const rate = amount >= 1000 ? 9 : 10;
      return Response.json({ _embedded: { records: [{ source_amount: String(amount), destination_amount: (amount * rate).toFixed(7), path: [] }] } });
    }) as typeof fetch;
    net = { calls: [], restore: () => (globalThis.fetch = realFetch) };
    await getDexUsdcToXlm(100); // tramo 100 → 10
    await getDexUsdcToXlm(1000); // tramo 1000 → 9
    for (let i = 2; i < MAINNET_BUDGET_BURST; i++) {
      clearCache();
      await getDexUsdcToXlm(100);
    }
    assert.equal(calls, MAINNET_BUDGET_BURST);
    clearCache();
    const p = await getDexUsdcToXlm(150); // tramo 200: el 100 está más cerca, pero es menor
    assert.equal(p.stale, true);
    assert.equal(p.xlmPerUsdc, 9, "el del tramo mayor (1000), del lado conservador");
  });
});

describe("disponibilidad-1d · caché corta de existencia en /verify/stellar", () => {
  it("positiva larga, negativa corta, «no se pudo saber» sin guardar, y consulta en curso compartida", async () => {
    let now = T0;
    const calls: string[] = [];
    let answer: boolean | null = true;
    const deps = cachedExistence(
      {
        account: async (id, network) => {
          calls.push(`${network}:${id}`);
          return answer;
        },
        contract: async () => null,
      },
      () => now,
    );
    const g = Keypair.random().publicKey();
    assert.equal(await deps.account(g, "testnet"), true);
    assert.equal(await deps.account(g, "testnet"), true);
    assert.equal(calls.length, 1, "la segunda sale de la caché");
    assert.equal(await deps.account(g, "mainnet"), true);
    assert.equal(calls.length, 2, "la red es parte de la llave");
    now += EXISTS_TTL_MS + 1;
    answer = false;
    assert.equal(await deps.account(g, "testnet"), false);
    assert.equal(calls.length, 3);
    now += MISSING_TTL_MS - 1;
    assert.equal(await deps.account(g, "testnet"), false, "negativa todavía vigente");
    assert.equal(calls.length, 3);
    now += 2;
    answer = null;
    assert.equal(await deps.account(g, "testnet"), null);
    assert.equal(await deps.account(g, "testnet"), null);
    assert.equal(calls.length, 5, "null no se guarda");
    const [a, b] = await Promise.all([deps.account(`${g}`, "futurenet" as never), deps.account(`${g}`, "futurenet" as never)]);
    assert.equal(a, b);
    assert.equal(calls.length, 6, "dos peticiones simultáneas, una consulta");
  });

  it("verifyStellarAddress por omisión no vuelve a consultar Horizon con la misma dirección", async () => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    resetDexStateForTests();
    const g = Keypair.random().publicKey();
    const net = fakeMainnet(new Set([g]));
    try {
      assert.equal((await verifyStellarAddress(g, "mainnet")).exists, true);
      assert.equal((await verifyStellarAddress(g, "mainnet")).exists, true);
      assert.equal((await verifyStellarAddress(g.toLowerCase(), "mainnet")).exists, true);
      assert.equal(net.calls.length, 1);
    } finally {
      net.restore();
      mock.timers.reset();
    }
  });
});

describe("grifos-6 · límite por IP de consultas de estado", () => {
  beforeEach(() => resetRateLimitsForTests());

  it("al pasar STATUS_LOOKUPS_PER_MINUTE responde 429 lookups_limited con Retry-After; otra IP sigue", () => {
    for (let i = 0; i < STATUS_LOOKUPS_PER_MINUTE; i++) takeStatusLookup("203.0.113.50", T0, false);
    assert.throws(
      () => takeStatusLookup("203.0.113.50", T0 + 15_000, false),
      (e: unknown) => e instanceof ApiError && e.status === 429 && e.code === "lookups_limited" && e.headers?.["Retry-After"] === "45",
    );
    takeStatusLookup("203.0.113.51", T0, false);
    takeStatusLookup("203.0.113.50", T0 + 60_001, false); // venció la ventana
  });

  it("en desarrollo local el límite es ×5 (todas las pruebas salen de la misma IP)", () => {
    for (let i = 0; i < STATUS_LOOKUPS_PER_MINUTE * 5; i++) takeStatusLookup("127.0.0.1", T0, true);
    assert.throws(() => takeStatusLookup("127.0.0.1", T0, true), (e: unknown) => e instanceof ApiError && e.code === "lookups_limited");
  });
});

describe("http.ts · MAX_BUCKETS_DURO es un máximo exacto", () => {
  it("con el mapa lleno de cubetas largas nunca pasa de MAX_BUCKETS_DURO", () => {
    resetRateLimitsForTests();
    let max = 0;
    for (let i = 0; i < MAX_BUCKETS_DURO + 3_000; i++) {
      takeRateLimit(`keys:198.18.${(i >> 8) & 255}.${i & 255}x${i}`, 5, 60 * 60_000, T0);
      max = Math.max(max, rateLimitBucketCount());
    }
    assert.ok(max <= MAX_BUCKETS_DURO, `llegó a ${max}`);
    resetRateLimitsForTests();
  });
});

describe("observación fx · recarga en curso con un valor viejo", () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    resetFxState();
  });
  afterEach(() => mock.timers.reset());
  const GOOD: FxRate = { usdMxn: 18.5, source: "fuente", at: "2026-12-24T11:59:00.000Z", latencyMs: 1 };
  const within = <T>(p: Promise<T>, ms = 200) => Promise.race([p, new Promise<"colgada">((r) => setTimeout(() => r("colgada"), ms))]);

  it("un valor de 9 min con la recarga colgada sale con stale y ageSeconds, no como fresco", async () => {
    await getUsdMxn(async () => GOOD);
    mock.timers.tick(9 * 60_000);
    let finish: (v: FxRate) => void = () => {};
    const first = getUsdMxn(() => new Promise<FxRate>((r) => (finish = r)));
    const other = await within(getUsdMxn(async () => GOOD));
    assert.notEqual(other, "colgada");
    assert.equal((other as FxRate).usdMxn, 18.5);
    assert.equal((other as FxRate).stale, true);
    assert.equal((other as FxRate).ageSeconds, 540);
    finish({ ...GOOD, usdMxn: 18.6 });
    assert.equal((await first).usdMxn, 18.6);
  });

  it("hasta FX_RELOADING_FRESH_MS (60 s) el valor de la caché que se renueva sale sin marca", async () => {
    await getUsdMxn(async () => GOOD);
    mock.timers.tick(FX_RELOADING_FRESH_MS);
    assert.ok(FX_RELOADING_FRESH_MS > FX_TTL_MS);
    let finish: (v: FxRate) => void = () => {};
    const first = getUsdMxn(() => new Promise<FxRate>((r) => (finish = r)));
    const other = (await within(getUsdMxn(async () => GOOD))) as FxRate;
    assert.equal(other.stale, undefined);
    finish(GOOD);
    await first;
  });
});

describe("observación email · punycode inválido", () => {
  it("una etiqueta xn-- que no se decodifica no pasa la sintaxis", () => {
    for (const bad of ["a@xn--a.com", "a@xn--zz.mx", "a@xn--bcher-kva.xn--a.com", "a@xn--www-.com"]) assert.equal(isValidSyntax(bad), false, bad);
  });
  it("los IDN válidos, en Unicode o en punycode, siguen pasando", () => {
    for (const ok of ["a@bücher.de", "a@xn--bcher-kva.de", "a@XN--BCHER-KVA.DE", "ventas@compañía.mx", "a@пример.рф", "a@xn--e1afmkfd.xn--p1ai", "a@gmail.com"]) {
      assert.equal(isValidSyntax(ok), true, ok);
    }
  });
});

describe("observación patrocinador · qué excepción de sendTransaction es un rechazo claro", () => {
  it("JSON-RPC, HTTP 4xx/503 y sin conexión: claro; tope de tiempo, 502/504, conexión cortada o desconocido: ambiguo", () => {
    assert.equal(sendClearlyRejected({ code: -32600, message: "invalid request" }), true);
    assert.equal(sendClearlyRejected(Object.assign(new Error("Request failed with status code 400"), { response: { status: 400 } })), true);
    assert.equal(sendClearlyRejected(Object.assign(new Error("429"), { response: { status: 429 } })), true);
    assert.equal(sendClearlyRejected(Object.assign(new Error("503"), { response: { status: 503 } })), true);
    assert.equal(sendClearlyRejected(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })), true);
    assert.equal(sendClearlyRejected(Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } })), true);

    assert.equal(sendClearlyRejected(Object.assign(new Error("504"), { response: { status: 504 } })), false);
    assert.equal(sendClearlyRejected(Object.assign(new Error("502"), { response: { status: 502 } })), false);
    assert.equal(sendClearlyRejected(new Error("timeout of 15000ms exceeded")), false);
    assert.equal(sendClearlyRejected(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })), false);
    assert.equal(sendClearlyRejected(new Error("algo raro")), false);
    assert.equal(sendClearlyRejected(undefined), false);
  });
});

describe("disponibilidad-9 · maxDuration en las rutas que envían", () => {
  for (const file of [
    "src/app/api/v1/ramp/orders/[id]/simulate-deposit/route.ts",
    "src/app/api/v1/payments/route.ts",
    "src/app/api/v1/claims/route.ts",
    "src/app/api/v1/sponsor/route.ts",
  ]) {
    it(file, () => {
      const m = /^export const maxDuration = (\d+);$/m.exec(readFileSync(file, "utf8"));
      assert.ok(m, "exporta maxDuration");
      const seconds = Number(m[1]);
      // Vercel con Fluid compute: 300 s es el valor por omisión y el máximo de Hobby (Pro llega a 800).
      assert.ok(seconds >= 200 && seconds <= 300, `${seconds} s`);
    });
  }
});

describe("superficie-3 · connect-src en la CSP", () => {
  it("solo 'self' y los hosts de testnet que usa el navegador", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find((r) => r.source === "/:path*")!;
    const csp = all.headers.find((h) => h.key === "Content-Security-Policy")!.value;
    const connect = csp
      .split(";")
      .map((d) => d.trim())
      .find((d) => d.startsWith("connect-src "));
    assert.ok(connect, csp);
    assert.deepEqual(connect.split(/\s+/).slice(1).sort(), [
      "'self'",
      "https://friendbot.stellar.org",
      "https://horizon-testnet.stellar.org",
      "https://soroban-testnet.stellar.org",
      "https://testnet.mercurydata.app",
    ]);
    assert.ok(!/script-src/.test(csp), "sin script-src (a propósito)");
    for (const d of ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", "form-action 'self'"]) assert.ok(csp.includes(d), d);
  });
});
