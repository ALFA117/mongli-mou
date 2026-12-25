// A qué servidor le pegan los scripts de humo que hacen POST (mueven fondos de prueba y gastan cupos).
// Por omisión, el servidor local (pnpm dev -p 3017). Para un servidor remoto (producción incluida) hay que
// pedirlo de forma explícita con MONGLI_BASE_URL=https://…; las variables anteriores (BASE, SPONSOR_BASE) solo
// se aceptan si apuntan a un host local, para que una variable olvidada en la terminal no toque producción.

export const LOCAL_BASE_URL = "http://localhost:3017";

/** localhost, 127.0.0.1, [::1], *.localhost o *.test. */
export function isLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".localhost") || h.endsWith(".test");
}

function parse(name, raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} no es una URL válida.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(`${name} debe ser http:// o https://.`);
  return url;
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string[]} legacy nombres anteriores que se aceptan solo con un host local
 * @returns {{ base: string; from: string; local: boolean; strippedApi?: true }} base sin «/» final; from = la variable
 *   usada o "default"; strippedApi = MONGLI_BASE_URL traía un /api/v1 final y se quitó (es la raíz del sitio).
 */
export function resolveBaseUrl(env, legacy = []) {
  const explicit = env.MONGLI_BASE_URL?.trim();
  if (explicit) {
    const url = parse("MONGLI_BASE_URL", explicit);
    const raw = url.toString().replace(/\/+$/, "");
    // MONGLI_BASE_URL es la raíz del sitio: con un /api/v1 final, los scripts armarían /api/v1/api/v1 (404).
    const base = raw.replace(/\/api\/v1$/i, "");
    return { base, from: "MONGLI_BASE_URL", local: isLocalHost(url.hostname), ...(base !== raw ? { strippedApi: true } : {}) };
  }
  for (const name of legacy) {
    const raw = env[name]?.trim();
    if (!raw) continue;
    const url = parse(name, raw);
    if (!isLocalHost(url.hostname)) {
      throw new Error(
        `${name}=${url.origin} no es un servidor local. Para correr contra un servidor remoto (producción incluida) usa MONGLI_BASE_URL=${url.origin} de forma explícita.`,
      );
    }
    return { base: url.toString().replace(/\/+$/, ""), from: name, local: true };
  }
  return { base: LOCAL_BASE_URL, from: "default", local: true };
}
