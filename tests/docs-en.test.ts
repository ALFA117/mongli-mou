/* La documentación de la API existe en los dos idiomas: ningún grupo, endpoint, nota o código de error se queda sin
   su versión en inglés (si falta, la página en inglés muestra español y generate-openapi.ts truena). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { missingEnglish } from "../src/components/devdocs/spec";

describe("Documentación de la API en inglés", () => {
  it("no falta ninguna traducción", () => {
    assert.deepEqual(missingEnglish(), []);
  });
});
