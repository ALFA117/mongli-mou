import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Salida compilada del SDK (packages/mongli-js): se genera con tsc y no se versiona.
    "packages/*/dist/**",
    // Tablero estático del equipo (equipo/): JS de navegador sin compilar, se publica aparte.
    "equipo/**",
  ]),
]);

export default eslintConfig;
