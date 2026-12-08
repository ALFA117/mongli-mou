import { ENDPOINTS } from "@/components/devdocs/spec";
import { ApiError, handle } from "@/lib/server/http";

/**
 * Comodín de /api/v1: cualquier ruta que no exista responde JSON (no la página 404 del sitio).
 * - Endpoints «beta» del OpenAPI (planeados, todavía sin implementar): 501 not_implemented.
 * - Todo lo demás: 404 not_found.
 * Comodín opcional ([[...slug]]): también atiende la raíz /api/v1.
 * Las rutas reales (estáticas o dinámicas) siempre ganan sobre este comodín.
 */

const BETA = ENDPOINTS.filter((e) => e.status === "beta").map((e) => ({ method: e.method, path: e.path }));

type Ctx = { params: Promise<{ slug?: string[] }> };

function respond(request: Request, ctx: Ctx) {
  return handle(async () => {
    const { slug } = await ctx.params;
    const path = `/${(slug ?? []).join("/")}`.replace(/[^\x21-\x7e]/g, "").replace(/\/+$/, "") || "/";
    const beta = BETA.filter((e) => e.path === path);
    if (beta.length) {
      const methods = beta.map((e) => e.method).join(", ");
      throw new ApiError(
        501,
        "not_implemented",
        `/api/v1${path} es un endpoint planeado (${methods}, beta en /openapi.json) y todavía no está implementado; recibimos ${request.method}. Lo que ya funciona en testnet está en /desarrolladores.`,
      );
    }
    throw new ApiError(404, "not_found", `No existe /api/v1${path.length > 80 ? `${path.slice(0, 80)}…` : path}. Revisa la referencia en /desarrolladores o /openapi.json.`);
  })(request);
}

export const GET = respond;
export const POST = respond;
export const PUT = respond;
export const PATCH = respond;
export const DELETE = respond;
