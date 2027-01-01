/*
 * El escáner de secretos de la historia (docs/seguridad/escanear-historial.mjs), en un repo temporal. Los valores se arman
 * aquí, sin escribirlos juntos: si no, el propio escáner los encontraría en este archivo.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../docs/seguridad/escanear-historial.mjs", import.meta.url));
const repo = mkdtempSync(path.join(tmpdir(), "mongli-escaner-"));
after(() => rmSync(repo, { recursive: true, force: true }));

const git = (...args: string[]) =>
  execFileSync("git", ["-C", repo, "-c", "user.name=prueba", "-c", "user.email=prueba@ejemplo.invalid", "-c", "commit.gpgsign=false", ...args], { stdio: "pipe" });
const commit = (text: string) => {
  writeFileSync(path.join(repo, "notas.txt"), text);
  git("add", "notas.txt");
  git("commit", "-q", "-m", "cambio");
};
const scan = () => {
  const r = spawnSync(process.execPath, [SCRIPT, repo, "--json"], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr, types: (JSON.parse(r.stdout) as { hallazgos: { tipo: string }[] }).hallazgos.map((h) => h.tipo) };
};

describe("Escáner de secretos", () => {
  it("encuentra una llave de Etherfuse aunque ya se haya borrado, y nunca la muestra", () => {
    git("init", "-q");
    commit("nada");
    assert.deepEqual([scan().code, scan().types], [0, []]);
    const value = randomBytes(24).toString("hex");
    for (const prefix of ["api_sand", "api_prod"]) commit(`${prefix}:${value}:${randomUUID()}`);
    commit("api_sand:… y api_sand:<llave>:<organización> son ejemplos, no llaves");
    const r = scan();
    assert.deepEqual([r.code, r.types], [1, ["Etherfuse api_sand:", "Etherfuse api_sand:"]]);
    assert.ok(!r.out.includes(value));
  });
});
