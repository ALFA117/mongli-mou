/* Tarjeta para redes en el idioma de la página: inglés sin /es, español bajo /es y la de revisores en /en.
   Sus URL no deben pasar por la reescritura /x → /en/x de src/proxy.ts (si pasan, dan 404). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { OG_TEXTOS, ogImage, TEST_COUNTS } from "../src/lib/site";
import { config as proxyConfig } from "../src/proxy";

/* El matcher del proxy tiene la forma "/(patrón)": se convierte a RegExp. */
function aRegExp(source: string): RegExp {
  const m = source.match(/^\/\((.*)\)$/);
  assert.ok(m, `forma inesperada: ${source}`);
  return new RegExp(`^/(?:${m[1]})$`);
}

it("el sitio dice cuántas pruebas de base de datos hay de verdad", () => {
  const source = readFileSync(new URL("../scripts/test-db.mjs", import.meta.url), "utf8");
  assert.equal(TEST_COUNTS.db, String(source.match(/^test\(/gm)?.length));
});

describe("Imagen para redes por idioma", () => {
  it("cada idioma tiene su imagen y su alt en ese idioma", () => {
    assert.equal(ogImage("en").url, "/opengraph-image");
    assert.equal(ogImage("es").url, "/opengraph-image-es");
    assert.equal(ogImage("revisores").url, "/opengraph-image-revisores");
    assert.match(ogImage("en").alt, /Peso infrastructure/);
    assert.match(ogImage("es").alt, /infraestructura de pesos/);
    assert.doesNotMatch(ogImage("en").alt, /Verificación|rampas/);
    assert.doesNotMatch(ogImage("es").alt, /Verification|ramps/);
    for (const v of ["en", "es", "revisores"] as const) {
      assert.deepEqual([ogImage(v).width, ogImage(v).height, ogImage(v).type], [1200, 630, "image/png"]);
      assert.ok(OG_TEXTOS[v].chips.length > 0);
    }
  });

  it("las URL de las imágenes no se reescriben a /en/…", async () => {
    const re = aRegExp(proxyConfig.matcher[0]);
    for (const v of ["en", "es", "revisores"] as const) assert.ok(!re.test(ogImage(v).url), `${ogImage(v).url} se reescribiría`);
    // Control: una página normal sí se reescribe.
    assert.ok(re.test("/rampas"));
  });
});
