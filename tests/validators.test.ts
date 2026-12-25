import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildClabe, clabeCheckDigit, validateClabe } from "../src/lib/server/validators/clabe";
import { curpCheckDigit, validateCurp } from "../src/lib/server/validators/curp";
import { rfcCheckDigit, validateRfc } from "../src/lib/server/validators/rfc";

/** Cambia el último carácter por otro distinto (dígito verificador alterado). */
function alterLast(value: string, alphabet = "0123456789"): string {
  const last = value.slice(-1);
  const next = alphabet[(alphabet.indexOf(last) + 1) % alphabet.length];
  return value.slice(0, -1) + next;
}

const NOW = new Date("2026-12-04T12:00:00Z");

describe("CLABE", () => {
  it("acepta la CLABE de ejemplo de Banamex (002010077777777771)", () => {
    const r = validateClabe("002010077777777771");
    assert.equal(r.ok, true);
    assert.deepEqual(r.bank, { code: "002", name: "Banamex" });
    assert.equal(r.plaza, "010");
    assert.equal(r.account, "07777777777");
    assert.deepEqual(r.checkDigit, { expected: 1, got: 1 });
  });

  it("acepta CLABE con espacios y guiones", () => {
    assert.equal(validateClabe("032 180 00011835971 9").ok, true);
  });

  it("calcula el dígito con pesos 3,7,1", () => {
    assert.equal(clabeCheckDigit("00201007777777777"), 1);
    assert.equal(clabeCheckDigit("64618015700000000"), 4);
  });

  it("construye CLABE válidas para BBVA, STP y Nu", () => {
    for (const [bank, name] of [["012", "BBVA México"], ["646", "STP"], ["638", "Nu México"]] as const) {
      const c = buildClabe(bank, "180", "12345678901");
      const r = validateClabe(c);
      assert.equal(r.ok, true, c);
      assert.equal(r.bank?.name, name);
    }
  });

  it("rechaza un dígito verificador alterado", () => {
    const r = validateClabe(alterLast("002010077777777771"));
    assert.equal(r.ok, false);
    assert.deepEqual(r.checkDigit, { expected: 1, got: 2 });
  });

  it("rechaza un banco que no existe en el catálogo aunque el dígito cuadre", () => {
    const c = buildClabe("999", "010", "1");
    const r = validateClabe(c);
    assert.equal(r.bank, null);
    assert.equal(r.ok, false);
  });

  it("lanza si no son 18 dígitos", () => {
    assert.throws(() => validateClabe("12345"));
    assert.throws(() => validateClabe("00201007777777777X"));
  });
});

describe("RFC", () => {
  it("acepta persona física de ejemplo (GODE561231GR8)", () => {
    const r = validateRfc("GODE561231GR8", NOW);
    assert.equal(r.ok, true);
    assert.equal(r.type, "fisica");
    assert.equal(r.birthOrIncorporation, "1956-12-31");
  });

  it("acepta persona moral real del SAT (SAT970701NN3)", () => {
    const r = validateRfc("sat970701nn3", NOW);
    assert.equal(r.ok, true);
    assert.equal(r.type, "moral");
    assert.equal(r.birthOrIncorporation, "1997-07-01");
  });

  it("acepta los RFC genéricos del SAT", () => {
    assert.equal(validateRfc("XAXX010101000", NOW).ok, true);
    assert.equal(validateRfc("XEXX010101000", NOW).ok, true);
  });

  it("calcula dígito 'A' cuando 11 − r = 10 y '0' cuando r = 0", () => {
    const chars = "123456789ABCDEFGHIJKLMNPQRSTUVWXYZ";
    const found = new Map<string, string>();
    for (const a of chars) {
      for (const b of chars) {
        const d = rfcCheckDigit(`GODE561231${a}${b}`);
        if ((d === "A" || d === "0") && !found.has(d)) found.set(d, `GODE561231${a}${b}${d}`);
      }
    }
    assert.ok(found.has("A") && found.has("0"));
    for (const rfc of found.values()) assert.equal(validateRfc(rfc, NOW).ok, true, rfc);
  });

  it("rechaza dígito alterado (física y moral)", () => {
    const f = validateRfc(alterLast("GODE561231GR8"), NOW);
    assert.equal(f.ok, false);
    assert.equal(f.checks.checkDigit, false);
    assert.equal(f.checks.format, true);
    const m = validateRfc(alterLast("SAT970701NN3"), NOW);
    assert.equal(m.ok, false);
    assert.equal(m.checks.checkDigit, false);
  });

  it("rechaza fecha imposible", () => {
    const base = "GODE561331GR"; // mes 13
    const r = validateRfc(base + (rfcCheckDigit(base) ?? "0"), NOW);
    assert.equal(r.checks.format, true);
    assert.equal(r.checks.date, false);
    assert.equal(r.ok, false);
  });

  it("rechaza formato inválido", () => {
    const r = validateRfc("1234", NOW);
    assert.equal(r.type, null);
    assert.equal(r.checks.format, false);
    assert.equal(validateRfc("GOD3561231GR8", NOW).checks.format, false);
  });
});

describe("CURP", () => {
  it("acepta CURP de ejemplo de documentación (HEGG560427MVZRRL04)", () => {
    const r = validateCurp("HEGG560427MVZRRL04", NOW);
    assert.equal(r.ok, true);
    assert.deepEqual(r.data, { birthdate: "1956-04-27", sex: "M", state: "Veracruz" });
  });

  it("usa el diferenciador para el siglo (letra = 2000+)", () => {
    const base = "LOMA050815HDFPRNA"; // A en la posición 17 -> 2005
    const curp = base + String(curpCheckDigit(base));
    const r = validateCurp(curp, NOW);
    assert.equal(r.ok, true, curp);
    assert.equal(r.data.birthdate, "2005-08-15");
    assert.equal(r.data.state, "Ciudad de México");
    assert.equal(r.data.sex, "H");
  });

  it("acepta sexo X y nacidos en el extranjero (NE)", () => {
    const base = "PEXA900101XNERRR0";
    const r = validateCurp(base + String(curpCheckDigit(base)), NOW);
    assert.equal(r.ok, true);
    assert.equal(r.data.sex, "X");
    assert.equal(r.data.state, "Nacido en el extranjero");
  });

  it("rechaza dígito alterado", () => {
    const r = validateCurp(alterLast("HEGG560427MVZRRL04"), NOW);
    assert.equal(r.ok, false);
    assert.equal(r.checks.checkDigit, false);
    assert.equal(r.checks.format, true);
  });

  it("rechaza estado inexistente", () => {
    const base = "HEGG560427MZZRRL0";
    const r = validateCurp(base + String(curpCheckDigit(base)), NOW);
    assert.equal(r.checks.state, false);
    assert.equal(r.ok, false);
  });

  it("rechaza fecha imposible (30 de febrero)", () => {
    const base = "HEGG560230MVZRRL0";
    const r = validateCurp(base + String(curpCheckDigit(base)), NOW);
    assert.equal(r.checks.date, false);
    assert.equal(r.ok, false);
  });

  it("rechaza formato inválido", () => {
    const r = validateCurp("ABC", NOW);
    assert.equal(r.checks.format, false);
    assert.deepEqual(r.data, { birthdate: null, sex: null, state: null });
  });
});

describe("entradas-2 · CURP y RFC copiados de PDF o macOS (Unicode)", () => {
  const RFC = "MUÑO800101AB3";
  const CURP = "MUPA800101HDFÑRN01";
  const nfd = (s: string) => s.normalize("NFD");

  it("los casos de referencia son válidos en NFC", () => {
    assert.equal(validateRfc(RFC, NOW).ok, true);
    assert.equal(validateCurp(CURP, NOW).ok, true);
  });

  it("acepta la Ñ descompuesta (NFD) y responde la forma NFC", () => {
    assert.notEqual(nfd(RFC).length, RFC.length, "en NFD mide un carácter más");
    const r = validateRfc(nfd(RFC), NOW);
    assert.equal(r.ok, true);
    assert.equal(r.rfc, RFC);
    const c = validateCurp(nfd(CURP), NOW);
    assert.equal(c.ok, true);
    assert.equal(c.curp, CURP);
    assert.equal(validateRfc(nfd(RFC.toLowerCase()), NOW).ok, true, "también en minúsculas");
  });

  it("quita caracteres de ancho cero, BOM, espacios raros y guiones tipográficos", () => {
    for (const junk of ["\u200B", "\u200C", "\u200D", "\u2060", "\uFEFF", "\u00AD", "\u00A0", "\u2007", "\u3000", "\u2011", "\u2013"]) {
      const code = junk.codePointAt(0)?.toString(16);
      assert.equal(validateRfc(`${RFC}${junk}`, NOW).ok, true, `RFC + U+${code}`);
      assert.equal(validateRfc(`MUÑO${junk}800101${junk}AB3`, NOW).ok, true, `RFC con U+${code} en medio`);
      assert.equal(validateCurp(`${junk}${CURP}`, NOW).ok, true, `CURP + U+${code}`);
    }
  });

  it("no convierte letras que no son ASCII en letras válidas (ı, ß, ﬁ, acentos)", () => {
    // Antes, toUpperCase convertía «ı» en «I» y el formato pasaba.
    const r = validateRfc("ıııı800101hdfrrn09", NOW);
    assert.equal(r.checks.format, false);
    assert.equal(r.rfc.includes("ı"), true, "se responde tal cual, sin convertir");
    assert.equal(validateRfc("GOßE561231AB3", NOW).checks.format, false);
    assert.equal(validateCurp("ﬁPA800101HDFRRN01", NOW).checks.format, false);
    assert.equal(validateCurp("MÚPA800101HDFRRN01", NOW).checks.format, false);
    assert.equal(validateRfc("MUÑO800101AB3\u0301", NOW).ok, false, "un acento suelto no se borra");
  });
});
