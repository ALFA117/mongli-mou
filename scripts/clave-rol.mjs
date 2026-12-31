// Pone la contraseña de un rol de la base sin que la contraseña salga de esta Mac.
//
//   node scripts/clave-rol.mjs mongli_api_login
//
// La genera, la copia al portapapeles para el gestor de contraseñas y después copia el SQL para el SQL Editor. Ese SQL
// lleva solo el verificador SCRAM (lo que Postgres guarda): así no queda en claro en los registros ni en el editor.
// No la imprime, no la escribe en ningún archivo y no se conecta a nada. Solo macOS (usa pbcopy).

import { spawnSync } from "node:child_process";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";

const ROLES = ["mongli_api_login", "mongli_worker"];
const rol = process.argv[2];
if (!ROLES.includes(rol)) {
  console.error(`Uso: node scripts/clave-rol.mjs <${ROLES.join(" | ")}>`);
  process.exit(1);
}

/** Verificador SCRAM-SHA-256 como lo guarda Postgres (RFC 5802 y 7677). */
function verificador(clave) {
  const sal = randomBytes(16);
  const vueltas = 4096;
  const hmac = (llave, texto) => createHmac("sha256", llave).update(texto).digest();
  const base = pbkdf2Sync(clave, sal, vueltas, 32, "sha256");
  const guardada = createHash("sha256").update(hmac(base, "Client Key")).digest("base64");
  return `SCRAM-SHA-256$${vueltas}:${sal.toString("base64")}$${guardada}:${hmac(base, "Server Key").toString("base64")}`;
}

function copiar(texto) {
  const r = spawnSync("pbcopy", { input: texto });
  if (r.error || r.status !== 0) throw new Error("No se pudo copiar al portapapeles (pbcopy).");
}

// Solo letras y números: en una URL de conexión no hay que codificar nada.
const clave = randomBytes(24).toString("hex");
const consola = createInterface({ input: process.stdin, output: process.stdout });

/** Vacía el portapapeles si esto se interrumpe: la contraseña no debe quedarse ahí. */
function cancelar() {
  try {
    copiar("");
    console.error("\nCancelado. El portapapeles quedó vacío. Para seguir, empieza de nuevo: saldrá otra contraseña.");
  } catch {
    console.error("\nCancelado. Copia cualquier otra cosa para que la contraseña no se quede en el portapapeles.");
  }
  process.exit(1);
}
for (const s of ["SIGHUP", "SIGTERM"]) process.on(s, cancelar);
consola.on("SIGINT", cancelar);
let terminado = false;
consola.on("close", () => terminado || cancelar()); // Ctrl+D

try {
  copiar(clave);
  await consola.question(`1) La contraseña de ${rol} está en el portapapeles.\n   Guárdala en tu gestor de contraseñas y después presiona Enter. `);
  copiar(`alter role ${rol} with password '${verificador(clave)}';\n`);
  await consola.question("2) Ahora el portapapeles tiene el SQL. Pégalo en el SQL Editor y córrelo. Después presiona Enter. ");
  terminado = true; // el SQL ya se corrió: desde aquí la contraseña guardada sirve
  try {
    copiar("");
    console.log("Listo. El portapapeles quedó vacío. Si tu Mac guarda un historial del portapapeles, bórralo también.");
  } catch {
    console.log("Listo, pero no se pudo vaciar el portapapeles: copia cualquier otra cosa.");
  }
} catch (e) {
  console.error(`\n${e.message}`);
  cancelar();
} finally {
  consola.close();
}
