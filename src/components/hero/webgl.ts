/* ¿El navegador puede crear un contexto WebGL? Se prueba una sola vez por carga (y se suelta el contexto de
   inmediato) ANTES de pedir el chunk de three.js: sin WebGL (desactivado, lista negra de GPU, algunos modos de
   ahorro) ese chunk no se baja y el isotipo se queda como respaldo, sin los errores que three.js escribe en la
   consola al fallar. Vive aparte de MonkeyScene para no arrastrar three.js al importarlo. */
let cache: boolean | null = null;

export function hayWebGL(): boolean {
  if (cache !== null) return cache;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    cache = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    cache = false;
  }
  return cache;
}
