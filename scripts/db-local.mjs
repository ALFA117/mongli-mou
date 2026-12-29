#!/usr/bin/env node
// Base de datos local para desarrollar, sin instalar Postgres ni Docker.
// Abre PGlite (Postgres en WebAssembly) con los datos en .data/pg (fuera de git), aplica las migraciones que falten
// de supabase/migrations y la sirve solo en esta máquina.
//   node scripts/db-local.mjs                    la deja abierta e imprime su DATABASE_URL
//   node scripts/db-local.mjs next dev -p 3000   además corre ese comando con DATABASE_URL puesta
// También le pone un ETHERFUSE_WEBHOOK_SECRET inventado, que solo sirve en esta máquina, para probar los avisos de
// Etherfuse con scripts/avisos-etherfuse.mjs.
// Con «next» hace además de reloj: cada 10 s pide que se revisen las órdenes abiertas y que salgan los avisos a las apps
// que ya tocan (publicado lo hará un programa: docs/PROVEEDORES.md). Se prueba con scripts/app-ejemplo.mjs.
// Si una migración que ya estaba aplicada cambió o ya no existe, aparta la base (la renombra, no la borra) y abre otra.
// Para empezar de cero, borra la carpeta .data/pg con la base cerrada.

import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const HOST = '127.0.0.1';
const PORT = 54330;
const url = `postgres://postgres@${HOST}:${PORT}/postgres`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, '.data', 'pg');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const CLOCK_MS = 10_000;
const secretFile = path.join(root, '.data', 'etherfuse-webhook-secret');

/** Dos procesos sobre la misma carpeta la dañan: el puerto sirve de candado, así que se revisa antes de abrirla. */
async function assertPortIsFree() {
  await new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(PORT, HOST, () => probe.close(resolve));
  }).catch((err) => {
    throw err.code === 'EADDRINUSE' ? new Error(`El puerto ${PORT} está ocupado: seguramente la base ya está abierta en otra terminal.`) : err;
  });
}

const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((name) => {
    const sql = readFileSync(path.join(migrationsDir, name), 'utf8');
    return { name, sql, sha256: createHash('sha256').update(sql).digest('hex') };
  });

/** Abre la base de .data/pg. Si se armó con otras migraciones, no se puede poner al día: la aparta y empieza una nueva. */
async function openDatabase() {
  mkdirSync(dataDir, { recursive: true });
  const db = await PGlite.create(dataDir);
  await db.exec(`create schema if not exists local_dev;
    create table if not exists local_dev.migrations (name text primary key);
    alter table local_dev.migrations add column if not exists sha256 text`);
  const { rows } = await db.query('select name, sha256 from local_dev.migrations order by name');
  const changed = rows.find((r) => migrations.find((m) => m.name === r.name)?.sha256 !== r.sha256);
  if (!changed) return { db, done: new Set(rows.map((r) => r.name)) };
  await db.close();
  const aside = `${dataDir}-anterior-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`;
  renameSync(dataDir, aside);
  console.log(`[db] ${changed.name} cambió o ya no existe desde que se armó tu base local. Guardé la anterior en ${path.relative(root, aside)} y abro una nueva.`);
  return openDatabase();
}

async function migrate(db, done) {
  for (const { name, sql, sha256 } of migrations.filter((m) => !done.has(m.name))) {
    await db.transaction(async (t) => {
      await t.exec(sql);
      await t.query('insert into local_dev.migrations values ($1, $2)', [name, sha256]);
    });
    console.log(`[db] Migración aplicada: ${name}`);
  }
}

/** Con la misma forma que el que da Etherfuse: 32 bytes en base64 URL-safe. Se guarda para que el script de avisos firme con él. */
function localWebhookSecret() {
  if (!existsSync(secretFile)) writeFileSync(secretFile, `${randomBytes(32).toString('base64url')}=`, { mode: 0o600 });
  return readFileSync(secretFile, 'utf8').trim();
}

await assertPortIsFree();
const { db, done } = await openDatabase();
await migrate(db, done);
const server = new PGLiteSocketServer({ db, host: HOST, port: PORT, maxConnections: 20 });
await server.start();
console.log(`[db] Base local lista: DATABASE_URL=${url}`);

const [command, ...args] = process.argv.slice(2);
const clockSecret = randomBytes(32).toString('base64url');
const child = command
  ? spawn(command, args, {
      stdio: 'inherit',
      env: {
        ...process.env,
        DATABASE_URL: url,
        ETHERFUSE_WEBHOOK_SECRET: localWebhookSecret(),
        CRON_SECRET: clockSecret,
        PATH: `${path.join(root, 'node_modules', '.bin')}${path.delimiter}${process.env.PATH}`,
      },
    })
  : null;

/** Llama a la misma ruta que llamará el reloj publicado. Mientras el servidor arranca no contesta, y eso no es un error. */
async function runClock() {
  const flag = args.findIndex((a) => a === '-p' || a === '--port');
  const port = flag >= 0 ? args[flag + 1] : (process.env.PORT ?? '3000');
  let last = 200;
  while (!closing) {
    await new Promise((resolve) => setTimeout(resolve, CLOCK_MS));
    const r = await fetch(`http://localhost:${port}/api/v1/webhooks/deliver`, { method: 'POST', headers: { Authorization: `Bearer ${clockSecret}` } }).catch(() => null);
    if (r && r.status !== 200 && r.status !== last) console.error(`[db] El reloj recibió HTTP ${r.status}`);
    last = r?.status ?? last;
  }
}

let closing = false;
async function close(code) {
  if (closing) return;
  closing = true;
  await server.stop();
  await db.close();
  process.exit(code);
}
// Primero termina el comando y después se cierra la base.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => (child ? child.kill(signal) : close(0)));
}
child?.on('error', (err) => {
  console.error(`[db] No se pudo correr «${command}»: ${err.message}`);
  close(1);
});
child?.on('exit', (code) => close(code ?? 0));
if (command === 'next') runClock();
