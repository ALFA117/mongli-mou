/**
 * Conexión a Postgres (supabase/migrations). Solo para el servidor.
 *
 * - Todo pasa por tx(): cada transacción baja al rol mongli_api (sin BYPASSRLS) y fija app, modo y actor, que es lo que
 *   leen las políticas RLS y el historial de la base.
 * - DATABASE_URL es opcional: sin ella database() devuelve null y quien llama decide qué hacer.
 * - Fuera de esta máquina, siempre cifrado y con el certificado verificado. Supabase firma con su propia autoridad: su
 *   certificado raíz va en DATABASE_CA_CERT.
 * - Si la base no responde, tx() lanza 503 database_unavailable. Los errores de la base se registran sin parámetros:
 *   ahí van datos de quien hizo la petición.
 */

import { Pool } from "pg";
import { ApiError } from "./http";

export type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;
/** Una conexión prestada. Las pruebas pasan la suya (PGlite). */
export type Connection = { query: Query; release: (broken?: boolean) => void };
export type Database = { connect: () => Promise<Connection> };

/** App de la que cuelgan todas las órdenes de prueba (0004_ramp_test_orders.sql). */
export const TEST_RAMP_APP_ID = "00000000-0000-4000-8000-000000000001";

const CONNECT_TIMEOUT_MS = 4_000;
/** Lo corta la base; el del cliente (QUERY_TIMEOUT_MS) es por si la base ya no contesta. */
const STATEMENT_TIMEOUT_MS = 5_000;
const QUERY_TIMEOUT_MS = 8_000;

/* En globalThis: en desarrollo Next vuelve a cargar los módulos y cada recarga abriría otro grupo de conexiones. */
const shared = globalThis as { __mongliDb?: { url: string; db: Database } };
let override: Database | null | undefined;

/** Solo para pruebas: usa esta base (o ninguna, con null). `undefined` vuelve a DATABASE_URL. */
export function setDatabase(db: Database | null | undefined): void {
  override = db;
}

export function database(): Database | null {
  if (override !== undefined) return override;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (shared.__mongliDb?.url !== url) shared.__mongliDb = { url, db: pgDatabase(url) };
  return shared.__mongliDb.db;
}

/** Base de Postgres con el cliente `pg`. */
export function pgDatabase(connectionString: string, max = 5): Database & { end: () => Promise<void> } {
  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(connectionString);
  // En una variable de entorno, los saltos de línea del certificado pueden venir escritos como \n.
  const ca = process.env.DATABASE_CA_CERT?.trim().replaceAll("\\n", "\n");
  const pool = new Pool({
    // Un sslmode en la URL (Vercel lo agrega) reemplazaría la opción `ssl` de abajo, con todo y certificado.
    connectionString: connectionString.replace(/([?&])ssl[a-z]*=[^&]*/g, "$1"),
    max,
    ssl: local ? false : ca ? { ca } : true,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  // Una conexión ociosa que se cae emite «error» en el grupo; sin quien lo escuche, tira el proceso.
  pool.on("error", (err) => logDbError("conexión ociosa", err));
  return {
    async connect() {
      const client = await pool.connect();
      return {
        query: async (text, params) => (await client.query(text, params)).rows as Row[],
        release: (broken) => client.release(broken),
      };
    },
    end: () => pool.end(),
  };
}

/** Corre `fn` en una transacción, como mongli_api y dentro de la app de las órdenes de prueba. */
export async function tx<T>(db: Database, actor: string, fn: (q: Query) => Promise<T>): Promise<T> {
  let connection: Connection;
  try {
    connection = await db.connect();
  } catch (err) {
    logDbError("conectar", err);
    throw unavailable();
  }
  let broken = false;
  try {
    await connection.query("begin");
    await connection.query("set local role mongli_api");
    await connection.query(
      "select set_config('app.current_app_id', $1, true), set_config('app.current_mode', 'test', true), set_config('app.actor', $2, true), set_config('statement_timeout', $3, true)",
      [TEST_RAMP_APP_ID, actor, String(STATEMENT_TIMEOUT_MS)],
    );
    const result = await fn(connection.query);
    await connection.query("commit");
    return result;
  } catch (err) {
    await connection.query("rollback").catch(() => {
      broken = true;
    });
    if (err instanceof ApiError) throw err;
    logDbError("transacción", err);
    if (broken || isOutage(err)) throw unavailable();
    throw err;
  } finally {
    connection.release(broken);
  }
}

const unavailable = () =>
  new ApiError(503, "database_unavailable", "No pudimos guardar ni leer la orden en este momento. Reintenta en unos segundos con la misma Idempotency-Key.", {
    "Retry-After": "5",
  });

const errorCode = (err: unknown) => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "";
};

/** Sin SQLSTATE (red, tiempo agotado) o de las clases 08, 40, 53, 55 y 57: la base no pudo, y reintentar puede servir. */
const isOutage = (err: unknown) => !/^(?=.*\d)[0-9A-Z]{5}$/.test(errorCode(err)) || /^(08|40|53|55|57)/.test(errorCode(err));

export function logDbError(what: string, err: unknown): void {
  console.error(`[db] ${what}: ${errorCode(err) || "-"} ${err instanceof Error ? err.message.slice(0, 200) : "error desconocido"}`);
}
