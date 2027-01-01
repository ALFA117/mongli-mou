/* La documentación de la API existe en los dos idiomas: ningún grupo, endpoint, nota o código de error se queda sin
   su versión en inglés (si falta, la página en inglés muestra español y generate-openapi.ts truena). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { missingEnglish } from "../src/components/devdocs/spec";

it("el ejemplo que espera la entrega aguanta más de 6 minutos: Etherfuse a veces tarda 5", () => {
  const docs = readFileSync(new URL("../src/components/devdocs/DocsBody.tsx", import.meta.url), "utf8");
  const example = docs.slice(docs.indexOf("const RAMP_CONFIRM"), docs.indexOf("\n};", docs.indexOf("const RAMP_CONFIRM")));
  const attempts = [...example.matchAll(/for \(let (?:intento|attempt) = 0; \w+ < (\d+);/g)].map((m) => Number(m[1]));
  assert.equal(attempts.length, 2, "uno en español y uno en inglés");
  for (const n of attempts) {
    let total = 0;
    for (let i = 0, pause = 2_000; i < n; i++, pause = Math.min(pause * 2, 20_000)) total += pause;
    assert.ok(total > 6 * 60_000, `${n} intentos esperan ${total / 1000} s`);
  }
});

describe("Documentación de la API en inglés", () => {
  it("no falta ninguna traducción", () => {
    assert.deepEqual(missingEnglish(), []);
  });
});
