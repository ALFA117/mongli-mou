import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, handle, releaseRateLimit, takeRateLimit } from "../src/lib/server/http";
import { computeFees, parseQuoteParams } from "../src/lib/server/quote";

const q = (s: string) => parseQuoteParams(new URLSearchParams(s));

function expectApiError(fn: () => unknown, status: number, code: string) {
  assert.throws(fn, (err: unknown) => err instanceof ApiError && err.status === status && err.code === code);
}

describe("Cotización", () => {
  it("lee monto y destino", () => {
    assert.deepEqual(q("amount=500&to=usdc"), { amountMxn: 500, to: "USDC" });
    assert.deepEqual(q("amount=1234.567&to=XLM"), { amountMxn: 1234.57, to: "XLM" });
    assert.deepEqual(q("amount=50"), { amountMxn: 50, to: "USDC" });
  });

  it("aplica límites de 50 a 20000 MXN", () => {
    expectApiError(() => q("amount=49.99"), 400, "amount_too_low");
    expectApiError(() => q("amount=20000.01"), 400, "amount_too_high");
    expectApiError(() => q("amount=abc"), 400, "invalid_amount");
    expectApiError(() => q("to=USDC"), 400, "missing_amount");
    expectApiError(() => q("amount=500&to=BTC"), 400, "invalid_asset");
    expectApiError(() => q("amount=500&from=USD"), 400, "invalid_source_asset");
  });

  it("cobra 50 + 20 bps sobre MXN", () => {
    assert.deepEqual(computeFees(1000), { totalMxn: 7, netMxn: 993 });
    assert.deepEqual(computeFees(500), { totalMxn: 3.5, netMxn: 496.5 });
  });
});

describe("HTTP", () => {
  it("limita a 60 por minuto por IP", () => {
    const key = `test-${Math.random()}`;
    const t = 1_000_000;
    for (let i = 0; i < 60; i++) assert.equal(takeRateLimit(key, 60, 60_000, t).allowed, true);
    assert.equal(takeRateLimit(key, 60, 60_000, t).allowed, false);
    assert.equal(takeRateLimit(key, 60, 60_000, t + 60_001).allowed, true);
  });

  it("releaseRateLimit devuelve un cupo gastado, y no toca una cubeta vencida ni otra más nueva", () => {
    const key = `test-${Math.random()}`;
    const t = 5_000_000;
    const H = 3_600_000;
    let last = takeRateLimit(key, 6, H, t);
    for (let i = 1; i < 6; i++) last = takeRateLimit(key, 6, H, t);
    assert.equal(takeRateLimit(key, 6, H, t).allowed, false);
    releaseRateLimit(key, last.resetAt, t);
    releaseRateLimit(key, last.resetAt, t);
    assert.equal(takeRateLimit(key, 6, H, t).allowed, true, "devolver el rechazado y uno más deja un cupo libre");
    assert.equal(takeRateLimit(key, 6, H, t).allowed, false);
    // La cubeta vence y la IP abre otra: devolver con el recibo viejo no descuenta en la nueva.
    const nueva = takeRateLimit(key, 1, H, t + H + 1);
    releaseRateLimit(key, last.resetAt, t + H + 1);
    assert.equal(takeRateLimit(key, 1, H, t + H + 1).allowed, false, "la cubeta nueva sigue con su intento contado");
    // Y una cubeta vencida no se toca aunque el recibo coincida.
    releaseRateLimit(key, nueva.resetAt, nueva.resetAt + 1);
    releaseRateLimit(`otra-${Math.random()}`, t, t); // sin cubeta: no truena
  });

  it("devuelve errores con el formato { error: { code, message } }", async () => {
    const route = handle(async () => {
      throw new ApiError(400, "algo_mal", "Algo salió mal.");
    });
    const res = await route(new Request("http://x/api", { headers: { "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200)}` } }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: { code: "algo_mal", message: "Algo salió mal." } });
  });

  it("responde 429 al pasar el límite", async () => {
    const route = handle(async () => ({ ok: true }));
    const ip = `192.0.2.${Math.floor(Math.random() * 250)}`;
    let last: Response | null = null;
    for (let i = 0; i < 61; i++) last = await route(new Request("http://x/api", { headers: { "x-forwarded-for": ip } }));
    assert.equal(last?.status, 429);
    const body = (await last!.json()) as { error: { code: string } };
    assert.equal(body.error.code, "rate_limited");
    assert.ok(last!.headers.get("retry-after"));
  });
});
