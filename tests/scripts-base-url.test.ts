/* suministro-8: los scripts de humo que hacen POST apuntan al servidor local por omisión; producción solo con
   MONGLI_BASE_URL explícita. Sin red. */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { isLocalHost, LOCAL_BASE_URL, resolveBaseUrl } from "../scripts/base-url.mjs";

const PROD = "https://mongli-mou.vercel.app";

describe("suministro-8 · scripts de humo", () => {
  it("sin variables: servidor local en el puerto 3017", () => {
    assert.equal(LOCAL_BASE_URL, "http://localhost:3017");
    assert.deepEqual(resolveBaseUrl({}, ["BASE"]), { base: LOCAL_BASE_URL, from: "default", local: true });
  });

  it("producción solo con MONGLI_BASE_URL explícita", () => {
    assert.deepEqual(resolveBaseUrl({ MONGLI_BASE_URL: `${PROD}/` }, ["BASE"]), { base: PROD, from: "MONGLI_BASE_URL", local: false });
  });

  it("las variables anteriores solo valen con un host local", () => {
    assert.equal(resolveBaseUrl({ BASE: "http://localhost:3000" }, ["BASE"]).base, "http://localhost:3000");
    assert.equal(resolveBaseUrl({ SPONSOR_BASE: "http://127.0.0.1:3017/api/v1" }, ["SPONSOR_BASE"]).base, "http://127.0.0.1:3017/api/v1");
    assert.throws(() => resolveBaseUrl({ BASE: PROD }, ["BASE"]), /MONGLI_BASE_URL/);
    assert.throws(() => resolveBaseUrl({ SPONSOR_BASE: `${PROD}/api/v1` }, ["SPONSOR_BASE"]), /MONGLI_BASE_URL/);
    // Una variable que el script no declara no cuenta.
    assert.equal(resolveBaseUrl({ BASE: PROD }, ["SPONSOR_BASE"]).base, LOCAL_BASE_URL);
  });

  it("MONGLI_BASE_URL es la raíz del sitio: se quita un /api/v1 final", () => {
    assert.deepEqual(resolveBaseUrl({ MONGLI_BASE_URL: `${PROD}/api/v1` }), { base: PROD, from: "MONGLI_BASE_URL", local: false, strippedApi: true });
    assert.equal(resolveBaseUrl({ MONGLI_BASE_URL: "http://localhost:3017/api/v1/" }).base, "http://localhost:3017");
    assert.equal(resolveBaseUrl({ MONGLI_BASE_URL: `${PROD}/sub/api/v1` }).base, `${PROD}/sub`);
    assert.equal(resolveBaseUrl({ MONGLI_BASE_URL: `${PROD}/api/v1x` }).base, `${PROD}/api/v1x`, "solo un /api/v1 completo al final");
  });

  it("rechaza URLs inválidas o de otro esquema", () => {
    assert.throws(() => resolveBaseUrl({ MONGLI_BASE_URL: "mongli-mou.vercel.app" }), /URL válida/);
    assert.throws(() => resolveBaseUrl({ MONGLI_BASE_URL: "ftp://localhost" }), /http/);
  });

  it("hosts locales", () => {
    for (const h of ["localhost", "127.0.0.1", "[::1]", "app.localhost", "mongli.test"]) assert.equal(isLocalHost(h), true, h);
    for (const h of ["mongli-mou.vercel.app", "localhost.evil.com", "10.0.0.1", "test.com"]) assert.equal(isLocalHost(h), false, h);
  });

  for (const script of ["casos-de-uso.mjs", "orden-etherfuse.mjs", "app-ejemplo.mjs"]) it(`${script} se niega a correr contra producción con BASE (sale antes de cualquier petición)`, () => {
    const env = { ...process.env, BASE: PROD, MONGLI_BASE_URL: "" };
    let code = 0;
    let stderr = "";
    try {
      execFileSync(process.execPath, [`scripts/${script}`], { env, stdio: "pipe", timeout: 20_000 });
    } catch (e) {
      const err = e as { status: number; stderr: Buffer };
      code = err.status;
      stderr = String(err.stderr);
    }
    assert.equal(code, 2);
    assert.match(stderr, /MONGLI_BASE_URL/);
  });

  it("passkey-sponsor-e2e.mts sale con código 2 (antes de cualquier petición) con SPONSOR_BASE de producción", () => {
    const env = { ...process.env, SPONSOR_BASE: `${PROD}/api/v1`, MONGLI_BASE_URL: "" };
    let code = 0;
    let stderr = "";
    try {
      execFileSync(process.execPath, ["--import", "tsx", "scripts/passkey-sponsor-e2e.mts"], { env, stdio: "pipe", timeout: 60_000 });
    } catch (e) {
      const err = e as { status: number; stderr: Buffer };
      code = err.status;
      stderr = String(err.stderr);
    }
    assert.equal(code, 2);
    assert.match(stderr, /MONGLI_BASE_URL/);
    assert.doesNotMatch(stderr, /Falló:/, "no llegó a main()");
  });

  it("ningún script de humo trae producción como valor por omisión", async () => {
    for (const f of ["scripts/casos-de-uso.mjs", "scripts/passkey-sponsor-e2e.mts"]) {
      const src = await readFile(f, "utf8");
      assert.doesNotMatch(src, /(\|\||\?\?)\s*["']https:\/\/mongli-mou\.vercel\.app/, f);
      assert.match(src, /resolveBaseUrl\(process\.env/, f);
    }
  });
});

describe("scripts/ataques.mjs solo ataca tu computadora", () => {
  it("con un servidor remoto (producción incluida) se detiene antes de mandar nada", async () => {
    const { spawnSync } = await import("node:child_process");
    for (const url of ["https://mongli-mou.vercel.app", "https://mongli-mou.vercel.app/api/v1", "http://192.168.1.20:3017", "https://localhost.evil.example"]) {
      const r = spawnSync(process.execPath, ["scripts/ataques.mjs"], { env: { ...process.env, MONGLI_BASE_URL: url }, encoding: "utf8", timeout: 20_000 });
      assert.equal(r.status, 2, url);
      assert.match(r.stderr, /solo se lanzan contra tu computadora/);
    }
  });
});
