/**
 * Casos de la revisión QA: dígitos verificadores calculados a mano,
 * entradas con tipo equivocado, cuerpos gigantes y montos raros.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, handle, readStringField } from "../src/lib/server/http";
import { parseQuoteParams } from "../src/lib/server/quote";
import { clabeCheckDigit, validateClabe } from "../src/lib/server/validators/clabe";
import { curpCheckDigit, validateCurp } from "../src/lib/server/validators/curp";
import { rfcCheckDigit, validateRfc } from "../src/lib/server/validators/rfc";

const NOW = new Date("2026-12-04T18:00:00Z");

async function expectApiErrorAsync(p: Promise<unknown>, status: number, code: string) {
  await assert.rejects(p, (err: unknown) => err instanceof ApiError && err.status === status && err.code === code);
}

const post = (body: string, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request("http://x/api", { method: "POST", body, headers });

describe("Dígitos verificadores calculados a mano", () => {
  it("CLABE: 002010077777777771 (suma 69 -> 1) y 012180012345678909 (suma 81 -> 9)", () => {
    assert.equal(clabeCheckDigit("00201007777777777"), 1);
    assert.equal(clabeCheckDigit("01218001234567890"), 9);
    assert.equal(validateClabe("012180012345678909").ok, true);
  });

  it("RFC: SAT970701NN3 (1537 mod 11 = 8 -> 3) y GODE561231GR8 (1026 mod 11 = 3 -> 8)", () => {
    assert.equal(rfcCheckDigit("SAT970701NN"), "3");
    assert.equal(rfcCheckDigit("GODE561231GR"), "8");
  });

  it("CURP: HEGG560427MVZRRL04 (2246 -> 4) y GOMC000101HDFRRLA3 (1917 -> 3)", () => {
    assert.equal(curpCheckDigit("HEGG560427MVZRRL0"), 4);
    assert.equal(curpCheckDigit("GOMC000101HDFRRLA"), 3);
    const r = validateCurp("GOMC000101HDFRRLA3", NOW);
    assert.equal(r.ok, true);
    assert.deepEqual(r.data, { birthdate: "2000-01-01", sex: "H", state: "Ciudad de México" });
  });
});

describe("RFC: siglo de la fecha", () => {
  it("una fecha posterior a hoy dentro del año en curso es del siglo pasado", () => {
    const base = "GODE261220GR";
    const rfc = base + rfcCheckDigit(base);
    const r = validateRfc(rfc, NOW);
    assert.equal(r.birthOrIncorporation, "1926-12-20");
    assert.equal(r.ok, true);
  });

  it("una fecha pasada del año en curso sigue siendo 20xx", () => {
    const base = "ABC260115AB";
    const r = validateRfc(base + rfcCheckDigit(base), NOW);
    assert.equal(r.birthOrIncorporation, "2026-01-15");
  });
});

describe("Lectura del cuerpo", () => {
  it("rechaza tipos equivocados con invalid_<campo>", async () => {
    await expectApiErrorAsync(readStringField(post('{"clabe":12345}'), "clabe", "CLABE"), 400, "invalid_clabe");
    await expectApiErrorAsync(readStringField(post('{"curp":["x"]}'), "curp", "CURP"), 400, "invalid_curp");
  });

  it("trata null, vacío y ausente como missing_<campo>", async () => {
    await expectApiErrorAsync(readStringField(post('{"rfc":null}'), "rfc", "RFC"), 400, "missing_rfc");
    await expectApiErrorAsync(readStringField(post('{"rfc":"   "}'), "rfc", "RFC"), 400, "missing_rfc");
    await expectApiErrorAsync(readStringField(post("{}"), "rfc", "RFC"), 400, "missing_rfc");
  });

  it("corta cuerpos gigantes con 413 sin leerlos completos", async () => {
    const huge = JSON.stringify({ email: `${"a".repeat(200_000)}@x.com` });
    await expectApiErrorAsync(readStringField(post(huge), "email", "correo"), 413, "payload_too_large");
  });

  it("413 sale con el formato de error", async () => {
    const route = handle(async (req) => readStringField(req, "email", "correo"));
    const res = await route(
      new Request("http://x/api", {
        method: "POST",
        body: JSON.stringify({ email: "a".repeat(20_000) }),
        headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` },
      }),
    );
    assert.equal(res.status, 413);
    const body = (await res.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, "payload_too_large");
  });
});

describe("Cotización: montos raros", () => {
  const q = (s: string) => parseQuoteParams(new URLSearchParams(s));
  it("rechaza hexadecimal, exponentes y separadores de miles", () => {
    for (const bad of ["0x1F4", "5e2", "1,000", "500.", "Infinity", "NaN"]) {
      assert.throws(() => q(`amount=${encodeURIComponent(bad)}`), (e: unknown) => e instanceof ApiError && e.code === "invalid_amount", bad);
    }
  });
  it("acepta espacios alrededor y negativos dan amount_too_low", () => {
    assert.deepEqual(q("amount=%20500%20"), { amountMxn: 500, to: "USDC" });
    assert.throws(() => q("amount=-500"), (e: unknown) => e instanceof ApiError && e.code === "amount_too_low");
  });
});
