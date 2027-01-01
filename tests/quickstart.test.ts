/*
 * El inicio rápido de /en se copia con «Copy code» y se pega entero en la terminal. Ningún bloque puede
 * dejar una variable con un marcador («sk_test_…», «G…») ni depender de comandos que no vienen instalados.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { QUICKSTART, quickstart } from "../src/app/[lang]/en/quickstart";

const activeLines = (code: string) =>
  code
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

describe("Inicio rápido de /en: cada bloque corre tal cual", () => {
  it("ninguna línea activa asigna un marcador con «…»", () => {
    for (const step of [...QUICKSTART, ...quickstart("es")]) {
      for (const line of activeLines(step.code)) {
        const code = line.split(" # ")[0];
        assert.doesNotMatch(code, /^(export\s+)?[A-Z_]+=["']?[^"'\s]*…/, `${step.id}: ${line}`);
      }
    }
  });

  it("los comentarios no rompen un zsh interactivo de fábrica (macOS), que no los acepta al pegar", () => {
    for (const step of [...QUICKSTART, ...quickstart("es")]) {
      for (const line of step.code.split("\n")) {
        const comment = line.trim().startsWith("#");
        // Al final de una línea, zsh pasaría el comentario como argumentos (o borraría la variable de esa línea).
        if (!comment) {
          assert.doesNotMatch(line, /\s#\s/, `${step.id}: ${line}`);
          continue;
        }
        const outside = line.replace(/"[^"]*"/g, "");
        assert.doesNotMatch(outside, /["'`(){}[\]*!|;<]/, `${step.id}: ${line}`);
      }
    }
  });

  it("no usa uuidgen ni jq (no vienen en todas las máquinas)", () => {
    for (const step of [...QUICKSTART, ...quickstart("es")]) {
      assert.doesNotMatch(step.code, /\buuidgen\b|\bjq\b/, step.id);
    }
  });

  it("las variables que se usan se definen en un paso anterior", () => {
    const defined = new Set<string>(["ZSH_VERSION"]); // la pone zsh; en bash queda vacía
    for (const step of [...QUICKSTART, ...quickstart("es")]) {
      for (const line of activeLines(step.code)) {
        for (const m of line.matchAll(/\$([A-Z_]{3,})\b/g)) {
          assert.ok(defined.has(m[1]), `${step.id} usa $${m[1]} antes de definirla`);
        }
        for (const m of line.matchAll(/(?:^|\s)([A-Z_]{3,})=/g)) defined.add(m[1]);
      }
    }
  });
});

describe("Inicio rápido en español", () => {
  it("corre los mismos comandos que el de inglés (solo cambian comentarios y nombres de prueba)", () => {
    const sinComentarios = (c: string) =>
      c
        .split("\n")
        .map((l) => l.split(/\s#\s|^#/)[0].trimEnd())
        .filter(Boolean)
        .join("\n")
        .replace(/review-pay-1|prueba-pago-1/g, "K1")
        .replace(/review-claim-1|prueba-reclamo-1/g, "K2")
        .replace(/\b(reviewer|prueba)\b/g, "NAME");
    const es = quickstart("es");
    assert.equal(es.length, QUICKSTART.length);
    QUICKSTART.forEach((paso, i) => {
      assert.equal(es[i].id, paso.id);
      assert.equal(sinComentarios(es[i].code), sinComentarios(paso.code), paso.id);
    });
  });

  it("los enlaces internos en español llevan /es", () => {
    for (const p of quickstart("es")) if (p.link && !p.link.href.startsWith("http")) assert.match(p.link.href, /^\/es\//, p.id);
  });
});
