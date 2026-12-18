/*
 * El inicio rápido de /en se copia con «Copy code» y se pega entero en la terminal. Ningún bloque puede
 * dejar una variable con un marcador («sk_test_…», «G…») ni depender de comandos que no vienen instalados.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QUICKSTART } from "../src/app/[lang]/en/quickstart";

const activeLines = (code: string) =>
  code
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

describe("Inicio rápido de /en: cada bloque corre tal cual", () => {
  it("ninguna línea activa asigna un marcador con «…»", () => {
    for (const step of QUICKSTART) {
      for (const line of activeLines(step.code)) {
        const code = line.split(" # ")[0];
        assert.doesNotMatch(code, /^(export\s+)?[A-Z_]+=["']?[^"'\s]*…/, `${step.id}: ${line}`);
      }
    }
  });

  it("no usa uuidgen ni jq (no vienen en todas las máquinas)", () => {
    for (const step of QUICKSTART) {
      assert.doesNotMatch(step.code, /\buuidgen\b|\bjq\b/, step.id);
    }
  });

  it("las variables que se usan se definen en un paso anterior", () => {
    const defined = new Set<string>();
    for (const step of QUICKSTART) {
      for (const line of activeLines(step.code)) {
        for (const m of line.matchAll(/\$([A-Z_]{3,})\b/g)) {
          assert.ok(defined.has(m[1]), `${step.id} usa $${m[1]} antes de definirla`);
        }
        for (const m of line.matchAll(/(?:^|\s)([A-Z_]{3,})=/g)) defined.add(m[1]);
      }
    }
  });
});
