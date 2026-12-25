/**
 * Disponibilidad de la cotización (disponibilidad-6 y disponibilidad-8):
 *  - tipo de cambio: último valor bueno con stale cuando caen las dos fuentes, y caché corta de la falla;
 *  - en GET /quote, USDC no espera a Horizon mainnet más que un plazo corto; POST /ramp/orders sí espera.
 * Sin red: las fuentes se inyectan y el reloj se simula.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { clearCache } from "../src/lib/server/cache";
import { FX_ERROR_TTL_MS, FX_STALE_MAX_MS, FX_TTL_MS, getUsdMxn, resetFxState, type FxRate } from "../src/lib/server/fx";
import { ApiError, UpstreamError } from "../src/lib/server/http";
import { buildOfframpQuote, buildQuote, quickQuoteDeps, USDC_DEX_BUDGET_MS, type QuoteDeps } from "../src/lib/server/quote";

const T0 = Date.UTC(2026, 11, 24, 12, 0, 0);
const GOOD: FxRate = { usdMxn: 18.5, source: "fuente de prueba", at: "2026-12-24T11:59:00.000Z", latencyMs: 120 };

/** Fuente que responde según `mode` y cuenta sus llamadas. */
function source() {
  const s = {
    mode: "ok" as "ok" | "fail",
    calls: 0,
    load: async (): Promise<FxRate> => {
      s.calls++;
      if (s.mode === "fail") throw new UpstreamError("Tipo de cambio no disponible (principal: timeout; respaldo: timeout)", null, 0);
      return GOOD;
    },
  };
  return s;
}

describe("disponibilidad-6 · tipo de cambio cuando caen las fuentes", () => {
  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    clearCache();
    resetFxState();
  });
  afterEach(() => mock.timers.reset());

  it("valor fresco: sin stale ni ageSeconds", async () => {
    const src = source();
    const r = await getUsdMxn(src.load);
    assert.equal(r.usdMxn, 18.5);
    assert.equal(r.stale, undefined);
    assert.equal(r.ageSeconds, undefined);
  });

  it("si fallan las dos, sirve el último valor bueno con stale y su antigüedad", async () => {
    const src = source();
    await getUsdMxn(src.load);
    mock.timers.tick(FX_TTL_MS + 5_000); // venció la caché de 15 s
    src.mode = "fail";
    const r = await getUsdMxn(src.load);
    assert.equal(r.usdMxn, 18.5);
    assert.equal(r.stale, true);
    assert.equal(r.ageSeconds, 20);
    assert.equal(r.at, GOOD.at, "at sigue siendo el de la fuente");
  });

  it("recuerda la falla 20 s: no vuelve a esperar a la red en cada cotización", async () => {
    const src = source();
    src.mode = "fail";
    await assert.rejects(getUsdMxn(src.load), UpstreamError);
    await assert.rejects(getUsdMxn(src.load), UpstreamError);
    await assert.rejects(getUsdMxn(src.load), UpstreamError);
    assert.equal(src.calls, 1, "una sola consulta durante la ventana de error");
    mock.timers.tick(FX_ERROR_TTL_MS + 1);
    src.mode = "ok";
    const r = await getUsdMxn(src.load);
    assert.equal(r.stale, undefined);
    assert.equal(src.calls, 2, "pasada la ventana vuelve a intentar");
  });

  it("durante la ventana de error responde stale sin consultar", async () => {
    const src = source();
    await getUsdMxn(src.load);
    mock.timers.tick(FX_TTL_MS + 1);
    src.mode = "fail";
    await getUsdMxn(src.load);
    const calls = src.calls;
    const again = await getUsdMxn(src.load);
    assert.equal(again.stale, true);
    assert.equal(src.calls, calls);
  });

  it("un valor bueno de más de 10 min ya no se sirve: lanza", async () => {
    const src = source();
    await getUsdMxn(src.load);
    mock.timers.tick(FX_STALE_MAX_MS + 1);
    src.mode = "fail";
    await assert.rejects(getUsdMxn(src.load), UpstreamError);
  });

  /** Resuelve con "colgada" si `p` no termina en `ms` (reloj real: mock.timers solo simula Date). */
  const within = <T>(p: Promise<T>, ms = 200) =>
    Promise.race([p, new Promise<"colgada">((r) => setTimeout(() => r("colgada"), ms))]);

  it("stale-while-revalidate: con la fuente colgada después de la ventana de error, solo espera quien recarga", async () => {
    const src = source();
    await getUsdMxn(src.load);
    mock.timers.tick(FX_TTL_MS + 1);
    src.mode = "fail";
    assert.equal((await getUsdMxn(src.load)).stale, true); // falla registrada
    mock.timers.tick(FX_ERROR_TTL_MS + 1); // vence la ventana de error: toca reintentar

    let finish: (e: Error) => void = () => {};
    let hungCalls = 0;
    const hung = () => {
      hungCalls++;
      return new Promise<FxRate>((_, reject) => {
        finish = reject;
      });
    };
    const first = getUsdMxn(hung); // empieza la recarga y la espera
    const others = await Promise.all([within(getUsdMxn(hung)), within(getUsdMxn(hung))]);
    for (const r of others) {
      assert.notEqual(r, "colgada", "con un valor bueno y una recarga en curso responde de inmediato");
      assert.equal((r as FxRate).usdMxn, 18.5);
      assert.equal((r as FxRate).stale, true);
      assert.equal((r as FxRate).ageSeconds, Math.floor((FX_TTL_MS + 1 + FX_ERROR_TTL_MS + 1) / 1000));
    }
    assert.equal(hungCalls, 1, "una sola recarga");
    assert.equal(await within(first), "colgada", "quien empezó la recarga sí la espera");
    finish(new UpstreamError("timeout", null, 0));
    const r = await first;
    assert.equal(r.stale, true);
  });

  it("stale-while-revalidate: la primera recarga que se cuelga tampoco retiene a las demás (valor de caché sin stale)", async () => {
    const src = source();
    await getUsdMxn(src.load);
    mock.timers.tick(FX_TTL_MS + 1);
    let finish: (v: FxRate) => void = () => {};
    const first = getUsdMxn(() => new Promise<FxRate>((resolve) => (finish = resolve)));
    const other = await within(getUsdMxn(src.load));
    assert.notEqual(other, "colgada");
    assert.equal((other as FxRate).usdMxn, 18.5);
    assert.equal((other as FxRate).stale, undefined, "sin falla registrada no se marca stale");
    finish({ ...GOOD, usdMxn: 18.7 });
    assert.equal((await first).usdMxn, 18.7);
    assert.equal((await getUsdMxn(src.load)).usdMxn, 18.7, "el valor nuevo queda en caché");
  });

  it("sin valor bueno, las peticiones concurrentes esperan la misma recarga (una sola consulta)", async () => {
    const src = source();
    const [a, b] = await Promise.all([getUsdMxn(src.load), getUsdMxn(src.load)]);
    assert.equal(a.usdMxn, 18.5);
    assert.equal(b.usdMxn, 18.5);
    assert.equal(src.calls, 1);
  });

  it("la cotización lleva fx.stale y fx.ageSeconds; con fx_unavailable responde Retry-After", async () => {
    const base: QuoteDeps = {
      getUsdMxn: async () => ({ usdMxn: 18, source: "fx", at: "2026-12-24T11:50:00.000Z", stale: true, ageSeconds: 600 }),
      getDexUsdcToXlm: async () => ({ xlmPerUsdc: 10, at: "2026-12-24T11:59:30.000Z" }),
      getDexXlmToUsdc: async (xlm) => ({ usdcOut: xlm / 10, xlmIn: xlm, at: "2026-12-24T11:59:30.000Z" }),
    };
    const q = await buildQuote(1000, "USDC", new Date(T0), base);
    assert.deepEqual(q.fx, { usdMxn: 18, source: "fx", at: "2026-12-24T11:50:00.000Z", stale: true, ageSeconds: 600 });
    const off = await buildOfframpQuote(100, "USDC", new Date(T0), base);
    assert.equal(off.fx.stale, true);

    const fresh = await buildQuote(1000, "USDC", new Date(T0), { ...base, getUsdMxn: async () => ({ usdMxn: 18, source: "fx", at: "2026-12-24T11:59:00.000Z" }) });
    assert.deepEqual(Object.keys(fresh.fx), ["usdMxn", "source", "at"], "sin campos nuevos cuando el valor es fresco");

    await assert.rejects(
      buildQuote(1000, "USDC", new Date(T0), { ...base, getUsdMxn: async () => Promise.reject(new Error("caído")) }),
      (e: unknown) => e instanceof ApiError && e.status === 503 && e.code === "fx_unavailable" && e.headers?.["Retry-After"] === "30",
    );
  });
});

describe("disponibilidad-8 · USDC no espera a Horizon mainnet", () => {
  const fx = async () => ({ usdMxn: 18, source: "fx", at: "2026-12-24T11:59:00.000Z" });
  const never = () => new Promise<never>(() => {});

  it("el plazo de GET /quote es corto", () => {
    assert.ok(USDC_DEX_BUDGET_MS <= 2_000);
    assert.equal(quickQuoteDeps.usdcDexBudgetMs, USDC_DEX_BUDGET_MS);
  });

  it("sin plazo (POST /ramp/orders) espera al DEX completo aunque tarde más que el plazo de GET /quote", async () => {
    const q = await buildQuote(1000, "USDC", new Date(T0), {
      getUsdMxn: fx,
      getDexUsdcToXlm: () => new Promise((r) => setTimeout(() => r({ xlmPerUsdc: 10, at: "2026-12-24T11:59:30.000Z" }), USDC_DEX_BUDGET_MS + 200)),
      getDexXlmToUsdc: never,
    });
    assert.equal(q.dex.xlmPerUsdc, 10, "xlmPerUsdc entra al token: el respaldo en XLM paga el equivalente, no el tope de 50 XLM");
    assert.equal(q.amountOut, 55.16);
  });

  it("sin plazo, un DEX que falla con to=USDC sigue dando xlmPerUsdc: null (no 503)", async () => {
    const q = await buildQuote(1000, "USDC", new Date(T0), { getUsdMxn: fx, getDexUsdcToXlm: async () => Promise.reject(new Error("x")), getDexXlmToUsdc: never });
    assert.equal(q.dex.xlmPerUsdc, null);
  });

  it("con el DEX colgado, to=USDC responde a tiempo con xlmPerUsdc: null y el mismo monto", async () => {
    const t = Date.now();
    const q = await buildQuote(1000, "USDC", new Date(T0), {
      getUsdMxn: fx,
      getDexUsdcToXlm: never,
      getDexXlmToUsdc: never,
      usdcDexBudgetMs: 30,
    });
    assert.ok(Date.now() - t < 1_000, `tardó ${Date.now() - t} ms`);
    assert.equal(q.dex.xlmPerUsdc, null);
    assert.equal(q.amountOut, 55.16);
  });

  it("si el DEX responde dentro del plazo, se usa su precio", async () => {
    const q = await buildQuote(1000, "USDC", new Date(T0), {
      getUsdMxn: fx,
      getDexUsdcToXlm: async () => ({ xlmPerUsdc: 10, at: "2026-12-24T11:59:30.000Z" }),
      getDexXlmToUsdc: never,
      usdcDexBudgetMs: 1_000,
    });
    assert.equal(q.dex.xlmPerUsdc, 10);
  });

  it("si el DEX falla después del plazo no queda un rechazo sin atender", async () => {
    let fail: (e: Error) => void = () => {};
    const late = new Promise<never>((_, reject) => {
      fail = reject;
    });
    const q = await buildQuote(1000, "USDC", new Date(T0), { getUsdMxn: fx, getDexUsdcToXlm: () => late, getDexXlmToUsdc: never, usdcDexBudgetMs: 10 });
    assert.equal(q.dex.xlmPerUsdc, null);
    fail(new Error("Horizon tardío"));
    await new Promise((r) => setTimeout(r, 10)); // si quedara sin atender, node:test lo reportaría
  });

  it("con to=XLM sí espera al DEX (sin plazo) y su falla sigue siendo 503 dex_unavailable", async () => {
    const q = await buildQuote(1000, "XLM", new Date(T0), {
      getUsdMxn: fx,
      getDexUsdcToXlm: () => new Promise((r) => setTimeout(() => r({ xlmPerUsdc: 10, at: "2026-12-24T11:59:30.000Z" }), 60)),
      getDexXlmToUsdc: never,
      usdcDexBudgetMs: 10,
    });
    assert.equal(q.amountOut, 551.6666);
    await assert.rejects(
      buildQuote(1000, "XLM", new Date(T0), { getUsdMxn: fx, getDexUsdcToXlm: async () => Promise.reject(new Error("x")), getDexXlmToUsdc: never }),
      (e: unknown) => e instanceof ApiError && e.code === "dex_unavailable",
    );
  });
});
