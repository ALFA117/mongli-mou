// Antes de empaquetar o publicar: borra dist/ y compila de cero, para que nunca salga un paquete con código viejo.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
let tsc;
try {
  tsc = createRequire(join(raiz, "../../package.json")).resolve("typescript/bin/tsc");
} catch {
  console.error("Falta TypeScript: corre pnpm install en la raíz del repositorio.");
  process.exit(1);
}
rmSync(join(raiz, "dist"), { recursive: true, force: true });
execFileSync(process.execPath, [tsc, "-p", join(raiz, "tsconfig.json")], { stdio: ["ignore", 2, 2] });
if (!existsSync(join(raiz, "dist/index.js")) || !existsSync(join(raiz, "dist/passkey.js"))) {
  console.error("La compilación no generó dist/index.js y dist/passkey.js.");
  process.exit(1);
}
