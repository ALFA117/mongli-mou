/*
 * Base de datos para las pruebas, con las migraciones de supabase/migrations (no es un archivo de pruebas).
 * Por omisión, PGlite en memoria. Con TEST_DATABASE_URL, un Postgres de verdad: cada llamada crea su propia base, así que
 * el usuario de esa URL debe poder crear bases. Solo ahí hay transacciones simultáneas de verdad.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "pg";
import { pgDatabase, type Database, type Row } from "../src/lib/server/db";

export type TestDatabase = Database & {
  /** Consulta como dueño de la base, sin pasar por el rol de la API. */
  sql: (text: string, params?: unknown[]) => Promise<Row[]>;
  close: () => Promise<void>;
};

const DIR = new URL("../supabase/migrations/", import.meta.url);
const migrations = () =>
  readdirSync(DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(new URL(f, DIR), "utf8"));

export const REAL_POSTGRES = process.env.TEST_DATABASE_URL;

export async function testDatabase(): Promise<TestDatabase> {
  return REAL_POSTGRES ? postgres(REAL_POSTGRES) : pglite();
}

async function pglite(): Promise<TestDatabase> {
  const db = new PGlite();
  for (const sql of migrations()) await db.exec(sql);
  // PGlite tiene una sola conexión: quien la pide espera a que la suelten.
  let turn: Promise<void> = Promise.resolve();
  const query = async (text: string, params?: unknown[]) => (await db.query<Row>(text, params)).rows;
  return {
    async connect() {
      const before = turn;
      let release = () => {};
      turn = new Promise((resolve) => (release = resolve));
      await before;
      return { query, release };
    },
    sql: query,
    close: () => db.close(),
  };
}

async function postgres(url: string): Promise<TestDatabase> {
  const name = `mongli_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database ${name}`);
  const own = new URL(url);
  own.pathname = `/${name}`;
  const owner = new Client({ connectionString: own.toString() });
  await owner.connect();
  for (const sql of migrations()) await owner.query(sql);
  const db = pgDatabase(own.toString(), 10);
  return {
    connect: db.connect,
    sql: async (text, params) => (await owner.query(text, params)).rows as Row[],
    async close() {
      await db.end();
      await owner.end();
      await admin.query(`drop database ${name} with (force)`);
      await admin.end();
    },
  };
}
