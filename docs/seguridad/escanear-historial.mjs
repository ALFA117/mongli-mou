// Busca secretos en TODA la historia de git (todas las ramas, etiquetas y PR que tenga el clon), sin mostrar nunca un
// valor: solo dice el tipo, el archivo, el blob, la línea, el largo y su huella (el inicio de su SHA-256). Solo lee; no
// usa la red.
//
// Uso: node docs/seguridad/escanear-historial.mjs [ruta-del-repo] [--json]
// Para incluir también las ramas de los PR cerrados, que siguen siendo públicas:
//      git clone --mirror https://github.com/ALFA117/mongli-mou.git /tmp/mongli-espejo.git
//      node docs/seguridad/escanear-historial.mjs /tmp/mongli-espejo.git
//
// Revisa cada versión de cada archivo (los blobs, no los diffs: así no se escapa lo que entró en un merge) y los
// mensajes de los commits y de las etiquetas. Termina con código 1 si hay algo que revisar.
// NO ve dentro de archivos comprimidos (.docx, .pdf, .png): esos se cuentan aparte.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { StrKey } from "@stellar/stellar-sdk";

/** Cada patrón captura el valor en el grupo 1. `valido` descarta lo que solo se parece. */
const PATRONES = [
  { tipo: "semilla de Stellar (S…)", re: /(?<![A-Z0-9])(S[A-Z2-7]{55})(?![A-Z0-9])/g, valido: (v) => StrKey.isValidEd25519SecretSeed(v) },
  // Las llaves reales llevan dos puntos: api_sand:<llave>:<organización>.
  { tipo: "Etherfuse api_sand:", re: /(api_(?:sand|prod|live)[_:][A-Za-z0-9_-]{8,})/g },
  { tipo: "webhook whsec_", re: /(whsec_[A-Za-z0-9+/=_-]{16,})/g },
  { tipo: "llave sk_test_ / sk_live_", re: /(sk_(?:test|live)_[A-Za-z0-9._-]{16,})/g },
  { tipo: "JWT (eyJ…)", re: /(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g },
  { tipo: "Supabase sb_secret_ / sbp_", re: /((?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,})/g },
  { tipo: "npm_", re: /(?<![A-Za-z0-9_])(npm_[A-Za-z0-9]{36})(?![A-Za-z0-9])/g },
  { tipo: "GitHub", re: /((?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}))/g },
  { tipo: "AWS", re: /(?<![A-Z0-9])((?:AKIA|ASIA)[A-Z0-9]{16})(?![A-Z0-9])/g },
  { tipo: "proveedor de IA (sk-…)", re: /(?<![A-Za-z0-9_-])(sk-(?:ant-|proj-)[A-Za-z0-9_-]{20,})/g },
  { tipo: "llave privada PEM", re: /(-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----)/g },
  { tipo: "URL de Postgres con contraseña", re: /postgres(?:ql)?:\/\/[^\s:/@"'`]+:([^\s@"'`]{6,})@/g },
  // Solo un valor literal en la misma línea; `process.env…`, `$(openssl…)` y los marcadores no son un secreto.
  { tipo: "MONGLI_*_SECRET=valor", re: /MONGLI_[A-Z_]*SECRET[ \t]*[=:][ \t]*["'`]?([A-Za-z0-9+/=_-]{16,})/g },
];

/**
 * Ejemplos que una persona ya revisó: huella → por qué no es un secreto. Se compara el valor completo, así que un
 * valor nuevo, aunque esté en el mismo archivo, sale como «por revisar». Se agrega uno solo después de verlo.
 */
const EJEMPLOS = new Map([
  ["96ad2ccd8146", "vector de prueba público de Standard Webhooks"],
  ["272dd0a8a572", "sk_test_ de ejemplo en el OpenAPI y la documentación: cortada, sin firma, no puede servir"],
  ["9134b78455bc", "sk_test_ de ejemplo en la documentación: termina en «...»"],
  ["1f910fd46fe7", "sk_test_ inventada para las pruebas del SDK: la firma mide 10 caracteres y una real mide 22"],
  ["0ce66151cebf", "sk_test_ falsa de una prueba: letras repetidas"],
  ["a7944f199c3c", "sk_test_ de muestra de /demo: texto legible, sin firma"],
  ["db949e03c9b7", "nombre de una constante en una prueba (MONGLI_KEY_SECRET: CONSTANTE), no un valor"],
  ["a6c8079dd57e", "llave de Etherfuse inventada para las pruebas: dice «llave-de-mentira»"],
  ["3b192cac5600", "secreto de servidor inventado para las pruebas: dice «secreto-de-prueba»"],
  ["303d6cd0c322", "secreto de servidor inventado para las pruebas: dice «prueba-estado-patrocinador»"],
]);

/** Archivos comprimidos o binarios: el texto de adentro no se ve con estos patrones. */
const OPACO = /\.(docx|xlsx|pptx|pdf|zip|gz|tgz|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mp[34]|webm|glb|wasm)$/i;

const args = process.argv.slice(2);
const json = args.includes("--json");
const repo = args.find((a) => !a.startsWith("--")) ?? ".";
const git = (a, input) => execFileSync("git", ["-C", repo, ...a], { input, maxBuffer: 2 ** 31 - 1 });

const commits = git(["rev-list", "--all"]).toString().split("\n").filter(Boolean);
const refs = git(["for-each-ref", "--format=%(refname)"]).toString().split("\n").filter(Boolean);

// sha → una de las rutas con las que aparece en la historia
const rutas = new Map();
for (const l of git(["rev-list", "--objects", "--all"]).toString().split("\n")) {
  const i = l.indexOf(" ");
  if (i > 0 && !rutas.has(l.slice(0, i))) rutas.set(l.slice(0, i), l.slice(i + 1));
}
const tipos = git(["cat-file", "--batch-check=%(objectname) %(objecttype)"], [...rutas.keys()].join("\n")).toString().split("\n");
const blobs = tipos.filter((l) => l.endsWith(" blob")).map((l) => l.split(" ")[0]);

const hallazgos = [];
const ejemplos = [];
function buscar(texto, donde) {
  for (const { tipo, re, valido } of PATRONES) {
    for (const m of texto.matchAll(re)) {
      if (valido && !valido(m[1])) continue;
      // Nunca se guarda ni se imprime m[1].
      const huella = createHash("sha256").update(m[1]).digest("hex").slice(0, 12);
      const h = { tipo, ...donde, linea: texto.slice(0, m.index).split("\n").length, largo: m[1].length, huella };
      if (EJEMPLOS.has(huella)) ejemplos.push(h);
      else hallazgos.push(h);
    }
  }
}

let opacos = 0;
const lote = git(["cat-file", "--batch"], blobs.join("\n"));
for (let pos = 0; pos < lote.length; ) {
  const fin = lote.indexOf(10, pos);
  const [sha, , largo] = lote.subarray(pos, fin).toString().split(" ");
  const inicio = fin + 1;
  if (OPACO.test(rutas.get(sha) ?? "")) opacos++;
  else buscar(lote.subarray(inicio, inicio + Number(largo)).toString("latin1"), { archivo: rutas.get(sha), blob: sha.slice(0, 10) });
  pos = inicio + Number(largo) + 1;
}
buscar(git(["log", "--all", "--format=%B"]).toString(), { archivo: "(mensajes de commits)", blob: "-" });
buscar(git(["for-each-ref", "refs/tags", "--format=%(contents)"]).toString(), { archivo: "(mensajes de etiquetas)", blob: "-" });

// Un .env con valores no debería haber existido nunca, aunque su contenido no coincida con ningún patrón.
const env = [...new Set([...rutas.values()].filter((r) => /(^|\/)\.env/.test(r) && !r.endsWith(".env.example")))];

const resumen = { fecha: new Date().toISOString(), refs: refs.length, commits: commits.length, blobs: blobs.length, opacos, archivosEnv: env, ejemplos: ejemplos.length, hallazgos };
if (json) console.log(JSON.stringify(resumen, null, 2));
else {
  console.log(`${refs.length} referencias, ${commits.length} commits, ${blobs.length} versiones de archivos (${opacos} binarios o comprimidos, sin revisar por dentro).`);
  console.log(`Archivos .env en la historia (sin contar .env.example): ${env.length ? env.join(", ") : "ninguno"}`);
  console.log(`Ejemplos ya revisados: ${ejemplos.length} apariciones de ${new Set(ejemplos.map((h) => h.huella)).size} valores`);
  for (const [huella, motivo] of EJEMPLOS) {
    const n = ejemplos.filter((h) => h.huella === huella).length;
    if (n) console.log(`  ${huella} · ${n} · ${motivo}`);
  }
  const grupos = new Map();
  for (const h of hallazgos) {
    const k = `${h.tipo} · ${h.archivo} · huella ${h.huella} · largo ${h.largo}`;
    const g = grupos.get(k) ?? { veces: 0, ejemplo: `${h.blob}:${h.linea}` };
    g.veces++;
    grupos.set(k, g);
  }
  console.log(`Coincidencias por revisar: ${hallazgos.length}`);
  for (const [k, g] of [...grupos].sort()) console.log(`  ${k} · ${g.veces} vez/veces, primera en ${g.ejemplo}`);
  if (hallazgos.length) console.log("Para ver una sin copiarla a ningún lado: git cat-file -p <blob> | sed -n '<línea>p'");
}
process.exitCode = hallazgos.length || env.length ? 1 : 0;
