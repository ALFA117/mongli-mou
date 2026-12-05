/**
 * Retiro (USDC/XLM -> MXN): parámetros, matemática, límites y errores.
 * Sin red: el tipo de cambio y el DEX se inyectan con valores fijos.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../src/lib/server/http";
import { buildOfframpQuote, buildQuote, parseQuoteRequest, type QuoteDeps } from "../src/lib/server/quote";

const NOW = new Date("2026-12-04T18:00:00Z");
const r = (s: string) => parseQuoteRequest(new URLSearchParams(s));

function expectApiError(fn: () => unknown, status: number, code: string) {
  assert.throws(fn, (err: unknown) => err instanceof ApiError && err.status === status && err.code === code, code);
}
async function expectApiErrorAsync(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (err: unknown) => err instanceof ApiError && err.status === status && err.code === code, code);
}

/** USD/MXN = 18 y el DEX paga 0.1 USDC por XLM (10 XLM por USDC). */
function deps(overrides: Partial<QuoteDeps> = {}): QuoteDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    getUsdMxn: async () => {
      calls.push("fx");
      return { usdMxn: 18, source: "fx de prueba", at: "2026-12-04T17:59:00.000Z" };
    },
    getDexUsdcToXlm: async (usdc) => {
      calls.push(`usdc->xlm:${usdc}`);
      return { xlmPerUsdc: 10, at: "2026-12-04T17:59:30.000Z" };
    },
    getDexXlmToUsdc: async (xlm) => {
      calls.push(`xlm->usdc:${xlm}`);
      return { usdcOut: xlm / 10, xlmIn: xlm, at: "2026-12-04T17:59:30.000Z" };
    },
    ...overrides,
  };
}

const fail = async () => {
  throw new Error("Sin respuesta en 6 s");
};

describe("Retiro: parámetros", () => {
  it("from=USDC|XLM activa el retiro; to=MXN es opcional", () => {
    assert.deepEqual(r("from=usdc&to=mxn&amount=25"), { direction: "offramp", amountIn: 25, assetIn: "USDC" });
    assert.deepEqual(r("from=XLM&amount=250.1234567"), { direction: "offramp", amountIn: 250.1234567, assetIn: "XLM" });
    assert.deepEqual(r("amount=%2010.5%20&from=USDC"), { direction: "offramp", amountIn: 10.5, assetIn: "USDC" });
  });

  it("el depósito sigue igual (compatible)", () => {
    assert.deepEqual(r("amount=500&to=usdc"), { direction: "onramp", amountMxn: 500, to: "USDC" });
    assert.deepEqual(r("amount=500"), { direction: "onramp", amountMxn: 500, to: "USDC" });
    assert.deepEqual(r("amount=500&from=MXN&to=XLM"), { direction: "onramp", amountMxn: 500, to: "XLM" });
  });

  it("rechaza pares y activos que no existen", () => {
    expectApiError(() => r("from=USDC&to=XLM&amount=25"), 400, "invalid_pair");
    expectApiError(() => r("from=XLM&to=USDC&amount=25"), 400, "invalid_pair");
    expectApiError(() => r("from=BTC&to=MXN&amount=25"), 400, "invalid_source_asset");
    expectApiError(() => r("from=USD&amount=500"), 400, "invalid_source_asset");
    expectApiError(() => r("to=MXN&amount=500"), 400, "invalid_asset");
  });

  it("revisa el par antes que el monto (el error dice el problema real)", () => {
    expectApiError(() => r("to=MXN&amount=25"), 400, "invalid_asset");
    expectApiError(() => r("to=BTC&amount=1"), 400, "invalid_asset");
    expectApiError(() => r("from=MXN&to=MXN&amount=500"), 400, "invalid_pair");
    expectApiError(() => r("from=mxn&to=mxn&amount=1"), 400, "invalid_pair");
    expectApiError(() => r("from=XLM&to=XLM&amount=25"), 400, "invalid_pair");
  });

  it("valida el monto en el activo", () => {
    expectApiError(() => r("from=USDC"), 400, "missing_amount");
    expectApiError(() => r("from=USDC&amount=%20"), 400, "missing_amount");
    for (const bad of ["abc", "0x1F", "5e2", "1,000", "25.", "25.123", "Infinity"]) {
      expectApiError(() => r(`from=USDC&amount=${encodeURIComponent(bad)}`), 400, "invalid_amount");
    }
    expectApiError(() => r("from=XLM&amount=1.12345678"), 400, "invalid_amount");
    expectApiError(() => r("from=USDC&amount=0"), 400, "amount_too_low");
    expectApiError(() => r("from=XLM&amount=-5"), 400, "amount_too_low");
    expectApiError(() => r("from=USDC&amount=4000.01"), 400, "amount_too_high");
    expectApiError(() => r("from=XLM&amount=1000001"), 400, "amount_too_high");
  });

  it("los mensajes de error están en español", () => {
    try {
      r("from=USDC&to=XLM&amount=1");
      assert.fail("debió lanzar");
    } catch (err) {
      assert.ok(err instanceof ApiError);
      assert.match(err.message, /destino debe ser MXN/);
    }
  });
});

describe("Retiro: cotización", () => {
  it("USDC -> MXN: valor bruto, 70 bps y neto en pesos", async () => {
    const d = deps();
    const q = await buildOfframpQuote(100, "USDC", NOW, d);
    assert.equal(q.direction, "offramp");
    assert.equal(q.from, "USDC");
    assert.equal(q.to, "MXN");
    assert.equal(q.amountIn, 100);
    assert.equal(q.assetIn, "USDC");
    assert.equal(q.grossMxn, 1800);
    assert.deepEqual(q.fees, { mongliBps: 50, fxBps: 20, totalMxn: 12.6 });
    assert.equal(q.amountOutMxn, 1787.4);
    assert.equal(q.amountOut, q.amountOutMxn);
    assert.equal(q.dex.xlmPerUsdc, null);
    assert.equal(q.live, true);
    assert.equal(q.expiresAt, "2026-12-04T18:02:00.000Z");
    assert.deepEqual(q.limits, { minMxn: 50, maxMxn: 20000, minIn: 2.78, maxIn: 1111.11 });
    assert.deepEqual(d.calls, ["fx"], "con USDC no consulta el DEX");
  });

  it("XLM -> MXN pasa por el DEX (XLM -> USDC) y luego por el tipo de cambio", async () => {
    const d = deps();
    const q = await buildOfframpQuote(1000, "XLM", NOW, d);
    assert.deepEqual(d.calls, ["fx", "xlm->usdc:1000"]);
    assert.equal(q.dex.xlmPerUsdc, 10);
    assert.equal(q.dex.usdcOut, 100);
    assert.equal(q.grossMxn, 1800);
    assert.equal(q.fees.totalMxn, 12.6);
    assert.equal(q.amountOutMxn, 1787.4);
    assert.deepEqual(q.limits, { minMxn: 50, maxMxn: 20000, minIn: 27.7778, maxIn: 11111.1111 });
  });

  it("redondea el bruto hacia abajo al centavo (nunca de más)", async () => {
    const q = await buildOfframpQuote(3.33, "USDC", NOW, deps({ getUsdMxn: async () => ({ usdMxn: 17.4567, source: "x", at: "x" }) }));
    // 3.33 × 17.4567 = 58.130811 -> 58.13; comisión 0.70 % = 0.41; neto 57.72
    assert.equal(q.grossMxn, 58.13);
    assert.equal(q.fees.totalMxn, 0.41);
    assert.equal(q.amountOutMxn, 57.72);
    assert.equal(Math.round((q.fees.totalMxn + q.amountOutMxn) * 100) / 100, q.grossMxn, "el desglose suma el bruto");
  });

  it("aplica el equivalente a 50–20,000 MXN según el precio", async () => {
    await expectApiErrorAsync(buildOfframpQuote(2.77, "USDC", NOW, deps()), 400, "amount_too_low"); // 49.86 MXN
    await buildOfframpQuote(2.78, "USDC", NOW, deps()); // 50.04 MXN
    await buildOfframpQuote(1111.11, "USDC", NOW, deps()); // 19,999.98 MXN
    await expectApiErrorAsync(buildOfframpQuote(1111.12, "USDC", NOW, deps()), 400, "amount_too_high");
    await expectApiErrorAsync(buildOfframpQuote(27, "XLM", NOW, deps()), 400, "amount_too_low"); // 48.6 MXN
    await expectApiErrorAsync(buildOfframpQuote(11200, "XLM", NOW, deps()), 400, "amount_too_high");
  });

  it("el error de límite dice el equivalente en el activo", async () => {
    await assert.rejects(buildOfframpQuote(1, "USDC", NOW, deps()), (err: unknown) => {
      assert.ok(err instanceof ApiError);
      assert.match(err.message, /equivale a 50 MXN/);
      assert.match(err.message, /2[.,]78 USDC/);
      return true;
    });
  });

  it("503 si falla el tipo de cambio o el DEX (solo XLM)", async () => {
    await expectApiErrorAsync(buildOfframpQuote(100, "USDC", NOW, deps({ getUsdMxn: fail })), 503, "fx_unavailable");
    await expectApiErrorAsync(buildOfframpQuote(1000, "XLM", NOW, deps({ getDexXlmToUsdc: fail })), 503, "dex_unavailable");
    const q = await buildOfframpQuote(100, "USDC", NOW, deps({ getDexXlmToUsdc: fail, getDexUsdcToXlm: fail }));
    assert.equal(q.amountOutMxn, 1787.4);
  });
});

describe("Depósito con fuentes inyectadas", () => {
  it("conserva la forma de siempre y agrega direction: onramp", async () => {
    const q = await buildQuote(1000, "USDC", NOW, deps());
    assert.equal(q.direction, "onramp");
    assert.equal(q.amountMxn, 1000);
    assert.equal(q.to, "USDC");
    assert.equal(q.fees.totalMxn, 7);
    assert.equal(q.amountOut, 55.16); // 993 / 18 = 55.1666 -> 55.16
    assert.equal(q.dex.xlmPerUsdc, 10);
    const x = await buildQuote(1000, "XLM", NOW, deps());
    assert.equal(x.amountOut, 551.6666);
    await expectApiErrorAsync(buildQuote(1000, "XLM", NOW, deps({ getDexUsdcToXlm: fail })), 503, "dex_unavailable");
  });
});
