#!/usr/bin/env node
// Pruebas del núcleo de datos de Mongli.mou.
// Aplica supabase/migrations/*.sql en un Postgres en memoria (PGlite) y
// comprueba las invariantes con node:assert. Uso:
//   node scripts/test-db.mjs
// Sale con código 1 si alguna prueba falla.

import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------

const db = new PGlite();

const q = (sql, params = []) => db.query(sql, params);
const one = async (sql, params = []) => (await q(sql, params)).rows[0];

async function inTx(fn) {
  await db.exec('begin');
  try {
    await fn();
    await db.exec('commit');
  } catch (e) {
    await db.exec('rollback').catch(() => {});
    throw e;
  }
}

/** Espera que `fn` falle y que el error mencione `expected` (código de negocio, constraint o SQLSTATE). */
async function expectError(fn, expected, label = '') {
  let err = null;
  try {
    await fn();
  } catch (e) {
    err = e;
  }
  await db.exec('rollback').catch(() => {});
  assert.ok(err, `Se esperaba un error "${expected}" ${label}pero la operación pasó.`);
  const haystack = `${err.message} | constraint=${err.constraint ?? ''} | code=${err.code ?? ''}`;
  assert.ok(
    haystack.includes(expected),
    `Se esperaba "${expected}" ${label}y llegó: ${haystack}`,
  );
  return err;
}

async function ctx(appId, mode) {
  await q(`select set_config('app.current_app_id', $1, false), set_config('app.current_mode', $2, false)`, [
    appId ?? '',
    mode ?? '',
  ]);
}

const sha = (s) => createHash('sha256').update(s).digest();
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const randB32 = (n) => Array.from(randomBytes(n), (b) => B32[b % 32]).join('');
const gAddress = () => 'G' + randB32(55);
const mAddress = () => 'M' + randB32(68);
const txHash = () => randomBytes(32).toString('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let extSeq = 0;
/** Cliente nuevo (para que cada prueba tenga sus propios topes KYC). */
async function newCustomer(level, app = S.appA, mode = 'test') {
  return (
    await one(
      `insert into customers (app_id, mode, external_id, kyc_level, kyc_verified_at)
       values ($1, $2, $3, $4::int, case when $4::int >= 2 then now() end) returning id`,
      [app, mode, `qa-${++extSeq}`, level],
    )
  ).id;
}

function clabeWithCheckDigit(first17) {
  const w = [3, 7, 1];
  let s = 0;
  for (let i = 0; i < 17; i++) s += (Number(first17[i]) * w[i % 3]) % 10;
  return first17 + String((10 - (s % 10)) % 10);
}
const VALID_CLABE = clabeWithCheckDigit('00218000011835971'); // Banamex, plaza 180
const BAD_DIGIT_CLABE = VALID_CLABE.slice(0, 17) + String((Number(VALID_CLABE[17]) + 1) % 10);

// ---------------------------------------------------------------------
// Corredor de pruebas
// ---------------------------------------------------------------------

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// Estado compartido que llena la preparación.
const S = {};

async function setup() {
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  assert.ok(files.length > 0, 'No hay migraciones en supabase/migrations');
  // Emula Supabase: roles anon/authenticated con los privilegios por defecto
  // que Supabase les da a toda tabla y función nueva del esquema public.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  for (const f of files) {
    await db.exec(readFileSync(path.join(migrationsDir, f), 'utf8'));
  }
  S.migrations = files;

  S.appA = (await one(`insert into apps (slug, name) values ('kiopay', 'KioPay') returning id`)).id;
  S.appB = (await one(`insert into apps (slug, name) values ('otra-app', 'Otra app') returning id`)).id;

  await ctx(S.appA, 'test');
  S.cus1 = (
    await one(
      `insert into customers (app_id, mode, external_id, email, kyc_level) values ($1, 'test', 'u-1', 'ana@ejemplo.mx', 1) returning id`,
      [S.appA],
    )
  ).id;
  S.cus2 = (
    await one(
      `insert into customers (app_id, mode, external_id, email, kyc_level, kyc_verified_at) values ($1, 'test', 'u-2', 'beto@ejemplo.mx', 2, now()) returning id`,
      [S.appA],
    )
  ).id;
  S.cus0 = (
    await one(`insert into customers (app_id, mode, external_id, kyc_level) values ($1, 'test', 'u-0', 0) returning id`, [
      S.appA,
    ])
  ).id;
  S.cusB = (
    await one(`insert into customers (app_id, mode, external_id, kyc_level) values ($1, 'test', 'b-1', 1) returning id`, [
      S.appB,
    ])
  ).id;

  const accounts = [
    ['provider:etherfuse:mxn', 'MXN', 2, 'asset', 'debit', null],
    ['customer:u-1:available', 'MXN', 2, 'liability', 'credit', S.cus1],
    ['revenue:fees', 'MXN', 2, 'revenue', 'credit', null],
    ['clearing:onramp', 'MXN', 2, 'clearing', 'debit', null],
    ['treasury:stellar:usdc', 'USDC', 7, 'asset', 'debit', null],
    ['equity:capital:usdc', 'USDC', 7, 'equity', 'credit', null],
  ];
  for (const [code, asset, scale, kind, normal, customer] of accounts) {
    await q(
      `insert into ledger_accounts (app_id, mode, code, asset_code, asset_scale, kind, normal_balance, customer_id)
       values ($1, 'test', $2, $3, $4, $5, $6, $7)`,
      [S.appA, code, asset, scale, kind, normal, customer],
    );
  }
  S.acc = Object.fromEntries(
    (await q(`select code, id from ledger_accounts where app_id = $1`, [S.appA])).rows.map((r) => [r.code, r.id]),
  );
}

async function insertRamp({
  customer = S.cus1,
  app = S.appA,
  amount = 50000,
  direction = 'on',
  status,
  createdAt,
  quoteExpiresAt,
  mode = 'test',
  provider,
} = {}) {
  const cols = ['app_id', 'mode', 'customer_id', 'direction', 'fiat_amount_minor', 'crypto_asset', 'crypto_amount_minor',
    'fee_mxn_minor', 'destination_address', 'payout_clabe', 'quote_expires_at'];
  const vals = [app, mode, customer, direction, amount, 'USDC', 27_000_000, Math.max(0, Math.min(250, amount - 1)),
    direction === 'on' ? gAddress() : null, direction === 'off' ? VALID_CLABE : null,
    quoteExpiresAt ?? new Date(Date.now() + 15 * 60_000).toISOString()];
  if (status) { cols.push('status'); vals.push(status); }
  if (createdAt) { cols.push('created_at'); vals.push(createdAt); }
  if (provider) { cols.push('provider'); vals.push(provider); }
  const ph = vals.map((_, i) => `$${i + 1}`).join(', ');
  return (await one(`insert into ramp_orders (${cols.join(', ')}) values (${ph}) returning id`, vals)).id;
}

// ---------------------------------------------------------------------
// Pruebas
// ---------------------------------------------------------------------

test('La migración crea las tablas del núcleo', async () => {
  const { rows } = await q(
    `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
  );
  const names = new Set(rows.map((r) => r.table_name));
  for (const t of [
    'apps', 'api_keys', 'customers', 'kyc_level_limits', 'ledger_accounts', 'ledger_transactions', 'ledger_entries',
    'idempotency_keys', 'ramp_orders', 'ramp_order_events', 'verifications', 'webhook_endpoints',
    'webhook_deliveries', 'audit_log', 'status_transitions', 'uptime_probes',
  ]) {
    assert.ok(names.has(t), `falta la tabla ${t}`);
  }
  const rls = await q(
    `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relrowsecurity`,
  );
  assert.ok(rls.rows.length >= 13, `RLS activo en ${rls.rows.length} tablas`);
});

test('Ledger: una transacción balanceada pasa y los saldos cuadran', async () => {
  await ctx(S.appA, 'test');
  const { id } = await one(
    `select mongli_post_ledger_transaction('dep-0001-abc', 'onramp', $1::jsonb, 'Depósito SPEI') as id`,
    [JSON.stringify([
      { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 50000 },
      { account: 'customer:u-1:available', direction: 'credit', amount: 49750 },
      { account: 'revenue:fees', direction: 'credit', amount: 250 },
    ])],
  );
  const tx = await one(`select status, posted_at from ledger_transactions where id = $1`, [id]);
  assert.equal(tx.status, 'posted');
  assert.ok(tx.posted_at);
  const bal = await one(`select posted_balance from ledger_account_balances where code = 'customer:u-1:available'`);
  assert.equal(Number(bal.posted_balance), 49750);
  const prov = await one(`select posted_balance from ledger_account_balances where code = 'provider:etherfuse:mxn'`);
  assert.equal(Number(prov.posted_balance), 50000);
  const sum = await one(`select sum(signed_amount)::bigint as s from ledger_entries where transaction_id = $1`, [id]);
  assert.equal(Number(sum.s), 0);
});

test('Ledger: una transacción desbalanceada falla al hacer COMMIT', async () => {
  await expectError(
    () =>
      inTx(async () => {
        const { id } = await one(
          `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', 'desbalance-1') returning id`,
          [S.appA],
        );
        await q(
          `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
           values ($1, $2, $3, 'test', 'debit', 10000, 'MXN'), ($1, $4, $3, 'test', 'credit', 9000, 'MXN')`,
          [id, S.acc['provider:etherfuse:mxn'], S.appA, S.acc['customer:u-1:available']],
        );
      }),
    'ledger_unbalanced',
  );
  const n = await one(`select count(*)::int as n from ledger_transactions where idempotency_key = 'desbalance-1'`);
  assert.equal(n.n, 0, 'la transacción desbalanceada no debe quedar guardada');
});

test('Ledger: la suma se valida por activo (MXN y USDC no se compensan entre sí)', async () => {
  await expectError(
    () =>
      inTx(async () => {
        const { id } = await one(
          `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', 'multiactivo-1') returning id`,
          [S.appA],
        );
        await q(
          `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
           values ($1, $2, $3, 'test', 'debit', 100, 'MXN'), ($1, $4, $3, 'test', 'credit', 100, 'USDC')`,
          [id, S.acc['provider:etherfuse:mxn'], S.appA, S.acc['equity:capital:usdc']],
        );
      }),
    'ledger_unbalanced',
  );
});

test('Ledger: monto cero o negativo falla (check de signo)', async () => {
  for (const amount of [0, -500]) {
    await expectError(
      () =>
        inTx(async () => {
          const { id } = await one(
            `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', $2) returning id`,
            [S.appA, `signo-${amount}-x`],
          );
          await q(
            `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
             values ($1, $2, $3, 'test', 'debit', $4, 'MXN')`,
            [id, S.acc['provider:etherfuse:mxn'], S.appA, amount],
          );
        }),
      'ledger_entries_amount_positive',
      `(monto ${amount}) `,
    );
  }
});

test('Ledger: transacción con un solo asiento o vacía falla', async () => {
  await expectError(
    () =>
      inTx(async () => {
        await q(
          `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', 'vacia-0001')`,
          [S.appA],
        );
      }),
    'ledger_too_few_entries',
  );
  await ctx(S.appA, 'test');
  await expectError(
    () =>
      q(`select mongli_post_ledger_transaction('solo-uno-1', 'adjustment', $1::jsonb)`, [
        JSON.stringify([{ account: 'provider:etherfuse:mxn', direction: 'debit', amount: 1 }]),
      ]),
    'ledger_too_few_entries',
  );
});

test('Ledger: el activo del asiento debe coincidir con el de la cuenta', async () => {
  await expectError(
    () =>
      inTx(async () => {
        const { id } = await one(
          `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', 'activo-mal-1') returning id`,
          [S.appA],
        );
        await q(
          `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
           values ($1, $2, $3, 'test', 'debit', 100, 'USDC')`,
          [id, S.acc['provider:etherfuse:mxn'], S.appA],
        );
      }),
    'ledger_asset_mismatch',
  );
});

test('Ledger: ninguna cuenta (salvo clearing) puede quedar en negativo', async () => {
  await ctx(S.appA, 'test');
  // El cliente tiene 497.50 MXN; intentar sacar 600 MXN.
  await expectError(
    () =>
      inTx(async () => {
        await q(`select mongli_post_ledger_transaction('retiro-grande-1', 'offramp', $1::jsonb)`, [
          JSON.stringify([
            { account: 'customer:u-1:available', direction: 'debit', amount: 60000 },
            { account: 'provider:etherfuse:mxn', direction: 'credit', amount: 60000 },
          ]),
        ]);
      }),
    'insufficient_funds',
  );
  // Las cuentas clearing sí pueden estar temporalmente en negativo.
  await inTx(async () => {
    await q(`select mongli_post_ledger_transaction('clearing-ok-1', 'transfer', $1::jsonb)`, [
      JSON.stringify([
        { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 1000 },
        { account: 'clearing:onramp', direction: 'credit', amount: 1000 },
      ]),
    ]);
  });
  const c = await one(`select posted_balance from ledger_account_balances where code = 'clearing:onramp'`);
  assert.equal(Number(c.posted_balance), -1000);
});

test('Ledger: asientos y transacciones registradas son inmutables', async () => {
  const entry = await one(`select id, transaction_id from ledger_entries order by id limit 1`);
  await expectError(() => q(`update ledger_entries set amount = amount + 1 where id = $1`, [entry.id]), 'ledger_immutable');
  await expectError(() => q(`delete from ledger_entries where id = $1`, [entry.id]), 'ledger_immutable');
  await expectError(() => q(`truncate ledger_entries cascade`), 'ledger_immutable');
  await expectError(() => q(`delete from ledger_transactions where id = $1`, [entry.transaction_id]), 'ledger_immutable');
  await expectError(
    () => q(`update ledger_transactions set status = 'pending', posted_at = null where id = $1`, [entry.transaction_id]),
    'illegal_transition',
  );
  await expectError(
    () => q(`update ledger_transactions set description = 'otra cosa' where id = $1`, [entry.transaction_id]),
    'ledger_immutable',
  );
  // No se agregan asientos a una transacción ya registrada.
  await expectError(
    () =>
      inTx(async () => {
        await q(
          `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
           values ($1, $2, $3, 'test', 'debit', 5, 'MXN'), ($1, $4, $3, 'test', 'credit', 5, 'MXN')`,
          [entry.transaction_id, S.acc['provider:etherfuse:mxn'], S.appA, S.acc['revenue:fees']],
        );
      }),
    'ledger_tx_not_pending',
  );
});

test('Ledger: mongli_post_ledger_transaction es idempotente por llave', async () => {
  await ctx(S.appA, 'test');
  const body = JSON.stringify([
    { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 700 },
    { account: 'customer:u-1:available', direction: 'credit', amount: 700 },
  ]);
  const a = await one(`select mongli_post_ledger_transaction('idem-ledger-1', 'onramp', $1::jsonb) as id`, [body]);
  const b = await one(`select mongli_post_ledger_transaction('idem-ledger-1', 'onramp', $1::jsonb) as id`, [body]);
  assert.equal(a.id, b.id);
  const n = await one(`select count(*)::int as n from ledger_entries where transaction_id = $1`, [a.id]);
  assert.equal(n.n, 2, 'repetir la llamada no duplica asientos');
  await expectError(
    () =>
      q(`select mongli_post_ledger_transaction('idem-ledger-1', 'onramp', $1::jsonb)`, [
        JSON.stringify([
          { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 999 },
          { account: 'customer:u-1:available', direction: 'credit', amount: 999 },
        ]),
      ]),
    'idempotency_key_reused',
  );
});

test('CLABE: formato y dígito verificador se validan en la base', async () => {
  const ok = await one(`select mongli_is_valid_clabe($1) as v`, [VALID_CLABE]);
  assert.equal(ok.v, true);
  await expectError(() => q(`select $1::clabe`, ['12345']), 'clabe_format');
  await expectError(() => q(`select $1::clabe`, ['0021800001183597AB']), 'clabe_format');
  await expectError(() => q(`select $1::clabe`, [BAD_DIGIT_CLABE]), 'clabe_check_digit');
  await expectError(
    () =>
      q(
        `insert into ramp_orders (app_id, mode, customer_id, direction, fiat_amount_minor, crypto_asset, crypto_amount_minor, payout_clabe, quote_expires_at)
         values ($1, 'test', $2, 'off', 1000, 'USDC', 100, $3, now() + interval '10 minutes')`,
        [S.appA, S.cus2, BAD_DIGIT_CLABE],
      ),
    'clabe_check_digit',
  );
});

test('Stellar: direcciones G/C/M válidas pasan y las inválidas fallan', async () => {
  for (const good of [gAddress(), 'C' + randB32(55), mAddress()]) {
    const r = await one(`select $1::stellar_address as a`, [good]);
    assert.equal(r.a, good);
  }
  for (const bad of ['G' + randB32(54), 'X' + randB32(55), 'g' + randB32(55), 'G' + randB32(54) + '1', 'M' + randB32(55)]) {
    await expectError(() => q(`select $1::stellar_address`, [bad]), 'stellar_address_format', `(${bad.slice(0, 6)}…) `);
  }
});

test('Rampa: estado inicial y transiciones inválidas fallan', async () => {
  await expectError(() => insertRamp({ customer: S.cus2, amount: 1000, status: 'completed' }), 'invalid_initial_status');
  const id = await insertRamp({ customer: S.cus2, amount: 1000 });
  await expectError(() => q(`update ramp_orders set status = 'completed' where id = $1`, [id]), 'illegal_transition');
  await expectError(() => q(`update ramp_orders set status = 'converting' where id = $1`, [id]), 'illegal_transition');
  await expectError(() => q(`update ramp_orders set status = 'refunded' where id = $1`, [id]), 'illegal_transition');
  // Un estado que no existe tampoco pasa (lo frena el catálogo y, de respaldo, el CHECK).
  await expectError(() => q(`update ramp_orders set status = 'bogus' where id = $1`, [id]), 'illegal_transition');
});

test('Rampa: el camino feliz pasa y deja historial y auditoría', async () => {
  await ctx(S.appA, 'test');
  const id = await insertRamp({ customer: S.cus2, amount: 100000 });
  for (const st of ['awaiting_deposit', 'deposit_received', 'converting', 'sending']) {
    await q(`update ramp_orders set status = $2 where id = $1`, [id, st]);
  }
  // Una rampa de entrada no se completa sin hash de la transacción Stellar.
  await expectError(
    () => q(`update ramp_orders set status = 'completed' where id = $1`, [id]),
    'ramp_orders_onramp_completed_needs_hash',
  );
  await q(`update ramp_orders set status = 'completed', stellar_tx_hash = $2 where id = $1`, [id, txHash()]);
  const r = await one(`select status, completed_at from ramp_orders where id = $1`, [id]);
  assert.equal(r.status, 'completed');
  assert.ok(r.completed_at, 'completed_at se llena solo');
  const ev = await q(`select from_status, to_status from ramp_order_events where ramp_order_id = $1 order by id`, [id]);
  assert.deepEqual(
    ev.rows.map((e) => e.to_status),
    ['quote_created', 'awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed'],
  );
  await expectError(() => q(`update ramp_order_events set to_status = 'x' where ramp_order_id = $1`, [id]), 'ramp_history_append_only');
  await expectError(() => q(`update ramp_orders set status = 'refund_pending' where id = $1`, [id]), 'illegal_transition');
  await expectError(() => q(`delete from ramp_orders where id = $1`, [id]), 'ramp_order_no_delete');
  const audits = await one(
    `select count(*)::int as n from audit_log where entity = 'ramp_order' and entity_id = $1`,
    [id],
  );
  assert.equal(audits.n, 6);
  // Rama de devolución: falla con código, luego refund_pending -> refunded.
  const id2 = await insertRamp({ customer: S.cus2, amount: 1000 });
  await q(`update ramp_orders set status = 'awaiting_deposit' where id = $1`, [id2]);
  await q(`update ramp_orders set status = 'deposit_received' where id = $1`, [id2]);
  await expectError(() => q(`update ramp_orders set status = 'failed' where id = $1`, [id2]), 'ramp_orders_failed_needs_code');
  await q(`update ramp_orders set status = 'failed', failure_code = 'provider_rejected' where id = $1`, [id2]);
  await q(`update ramp_orders set status = 'refund_pending' where id = $1`, [id2]);
  await q(`update ramp_orders set status = 'refunded' where id = $1`, [id2]);
});

test('Rampa: montos, destino y cotización son inmutables; cotización vencida no avanza', async () => {
  const id = await insertRamp({ customer: S.cus2, amount: 1000 });
  await expectError(() => q(`update ramp_orders set fiat_amount_minor = 1 where id = $1`, [id]), 'ramp_order_immutable');
  await expectError(
    () => q(`update ramp_orders set destination_address = $2 where id = $1`, [id, gAddress()]),
    'ramp_order_immutable',
  );
  await expectError(() => insertRamp({ customer: S.cus2, amount: 0 }), 'ramp_orders_fiat_amount_positive');
  await expectError(() => insertRamp({ customer: S.cus2, amount: -100 }), 'ramp_orders_fiat_amount_positive');
  // created_at lo fija la base (no se puede falsear), así que la cotización
  // vencida se logra con una vigencia corta y una espera.
  const old = await insertRamp({ customer: S.cus2, amount: 1000, quoteExpiresAt: new Date(Date.now() + 400).toISOString() });
  await sleep(600);
  await expectError(() => q(`update ramp_orders set status = 'awaiting_deposit' where id = $1`, [old]), 'quote_expired');
  await q(`update ramp_orders set status = 'expired' where id = $1`, [old]);
  // Pago tardío: expired -> deposit_received está permitido.
  await q(`update ramp_orders set status = 'deposit_received' where id = $1`, [old]);
});

test('KYC: kyc_level fuera de 0..3 falla', async () => {
  for (const lvl of [4, -1]) {
    await expectError(
      () => q(`insert into customers (app_id, mode, kyc_level) values ($1, 'test', $2)`, [S.appA, lvl]),
      'customers_kyc_level_range',
      `(nivel ${lvl}) `,
    );
  }
  await expectError(() => q(`update customers set kyc_level = 9 where id = $1`, [S.cus1]), 'customers_kyc_level_range');
});

test('KYC: los topes por nivel se aplican al crear órdenes', async () => {
  // Nivel 0: no puede mover dinero.
  await expectError(() => insertRamp({ customer: S.cus0, amount: 100 }), 'kyc_limit_exceeded');
  // Nivel 1: tope por operación 2,000 MXN.
  await expectError(() => insertRamp({ customer: S.cus1, amount: 200001 }), 'kyc_limit_exceeded');
  // Nivel 1: tope diario 5,000 MXN (dos de 2,000 pasan, la tercera no).
  await insertRamp({ customer: S.cus1, amount: 200000 });
  await insertRamp({ customer: S.cus1, amount: 200000 });
  await expectError(() => insertRamp({ customer: S.cus1, amount: 200000 }), 'kyc_daily_limit_exceeded');
  // Límite propio mayor al tope del nivel: falla.
  await expectError(
    () => q(`update customers set daily_limit_mxn_minor = 99999999 where id = $1`, [S.cus1]),
    'kyc_limit_above_level',
  );
  // Límite propio menor: se respeta.
  await q(`update customers set daily_limit_mxn_minor = 50000 where id = $1`, [S.cus2]);
  const used = await one(
    `select coalesce(sum(fiat_amount_minor), 0)::bigint as s from ramp_orders
     where customer_id = $1 and status not in ('expired','failed','refunded') and created_at > now() - interval '24 hours'`,
    [S.cus2],
  );
  assert.ok(Number(used.s) > 50000, 'el cliente 2 ya superó su límite propio');
  await expectError(() => insertRamp({ customer: S.cus2, amount: 100 }), 'kyc_daily_limit_exceeded');
  await q(`update customers set daily_limit_mxn_minor = null where id = $1`, [S.cus2]);
  // Cliente bloqueado no opera.
  await q(`update customers set status = 'blocked' where id = $1`, [S.cus2]);
  await expectError(() => insertRamp({ customer: S.cus2, amount: 100 }), 'customer_not_active');
  await q(`update customers set status = 'active' where id = $1`, [S.cus2]);
  // Los topes deben crecer con el nivel.
  await expectError(
    () => q(`update kyc_level_limits set max_single_mxn_minor = 100 where level = 2`),
    'kyc_limits_not_monotonic',
  );
});

test('Idempotencia: llave duplicada por app falla; respuesta guardada no cambia', async () => {
  const hash = sha('{"amount":500}');
  await q(
    `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
     values ($1, 'test', 'llave-unica-123', 'POST', '/v1/onramps', $2)`,
    [S.appA, hash],
  );
  const err = await expectError(
    () =>
      q(
        `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
         values ($1, 'test', 'llave-unica-123', 'POST', '/v1/onramps', $2)`,
        [S.appA, sha('{"amount":900}')],
      ),
    'idempotency_keys_app_key_unique',
  );
  assert.equal(err.code, '23505');
  // La misma llave en otra app es válida.
  await q(
    `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
     values ($1, 'test', 'llave-unica-123', 'POST', '/v1/onramps', $2)`,
    [S.appB, hash],
  );
  // Un 5xx no se guarda como respuesta.
  await expectError(
    () => q(`update idempotency_keys set response_code = 503, response_body = '{}' where app_id = $1 and key = 'llave-unica-123'`, [S.appA]),
    'idempotency_keys_response_code',
  );
  await q(
    `update idempotency_keys set response_code = 201, response_body = '{"id":"onr_1"}', recovery_point = 'finished'
     where app_id = $1 and key = 'llave-unica-123'`,
    [S.appA],
  );
  await expectError(
    () => q(`update idempotency_keys set response_body = '{"id":"onr_2"}' where app_id = $1 and key = 'llave-unica-123'`, [S.appA]),
    'idempotency_response_frozen',
  );
  await expectError(
    () => q(`update idempotency_keys set request_hash = $2 where app_id = $1 and key = 'llave-unica-123'`, [S.appA, sha('x')]),
    'idempotency_key_immutable',
  );
  await expectError(
    () =>
      q(
        `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
         values ($1, 'test', 'corta', 'POST', '/v1/x', $2)`,
        [S.appA, hash],
      ),
    'idempotency_keys_key_format',
  );
});

test('audit_log: no se puede editar, borrar ni truncar; la cadena de hashes verifica', async () => {
  const row = await one(`select id from audit_log where app_id = $1 order by seq limit 1`, [S.appA]);
  assert.ok(row, 'hay eventos de auditoría de la app');
  await expectError(() => q(`update audit_log set action = 'x.y' where id = $1`, [row.id]), 'audit_log_append_only');
  await expectError(() => q(`delete from audit_log where id = $1`, [row.id]), 'audit_log_append_only');
  await expectError(() => q(`truncate audit_log`), 'audit_log_append_only');
  await ctx(S.appA, 'test');
  const v = await one(`select * from mongli_audit_verify($1)`, [S.appA]);
  assert.equal(v.ok, true);
  assert.ok(Number(v.checked) >= 5);
  // Aunque un superusuario apague los triggers, la alteración se detecta.
  await db.exec(`set session_replication_role = replica`);
  await q(`update audit_log set data = '{"alterado":true}' where app_id = $1 and seq = 2`, [S.appA]);
  await db.exec(`set session_replication_role = origin`);
  const v2 = await one(`select * from mongli_audit_verify($1)`, [S.appA]);
  assert.equal(v2.ok, false);
  assert.equal(Number(v2.first_bad_seq), 2);
});

test('RLS: cada app solo ve y escribe lo suyo (rol mongli_api)', async () => {
  try {
    await db.exec(`set role mongli_api`);
    await ctx(S.appA, 'test');
    const mine = await q(`select app_id from customers`);
    assert.ok(mine.rows.length >= 3);
    assert.ok(mine.rows.every((r) => r.app_id === S.appA), 'solo clientes de la app A');
    const apps = await q(`select id from apps`);
    assert.deepEqual(apps.rows.map((r) => r.id), [S.appA]);
    const other = await q(`select * from customers where id = $1`, [S.cusB]);
    assert.equal(other.rows.length, 0, 'no ve al cliente de la app B');
    await expectError(
      () => q(`insert into customers (app_id, mode, external_id) values ($1, 'test', 'intruso')`, [S.appB]),
      'row-level security',
    );
    // Sin modo fijado no se puede escribir.
    await ctx(S.appA, null);
    await expectError(
      () => q(`insert into customers (app_id, mode, external_id) values ($1, 'test', 'sin-modo')`, [S.appA]),
      'row-level security',
    );
    // Sin app fijada no se ve nada.
    await ctx(null, null);
    const none = await q(`select * from customers`);
    assert.equal(none.rows.length, 0);
    // El rol de la API no puede editar asientos (permiso + trigger).
    await ctx(S.appA, 'test');
    await expectError(() => q(`update ledger_entries set amount = 1`), 'permission denied');
    // Cambiar de app a mitad de la transacción no engaña la revisión de partida doble.
    await expectError(
      () =>
        inTx(async () => {
          await ctx(S.appA, 'test');
          const { id } = await one(
            `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', 'truco-rls-1') returning id`,
            [S.appA],
          );
          await q(
            `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
             values ($1, $2, $3, 'test', 'debit', 777, 'MXN')`,
            [id, S.acc['provider:etherfuse:mxn'], S.appA],
          );
          await ctx(S.appB, 'test');
        }),
      'ledger_too_few_entries',
    );
    // La API sí puede registrar en el ledger por la función.
    await ctx(S.appA, 'test');
    await inTx(async () => {
      await q(`select mongli_post_ledger_transaction('api-rls-ok-1', 'onramp', $1::jsonb)`, [
        JSON.stringify([
          { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 100 },
          { account: 'customer:u-1:available', direction: 'credit', amount: 100 },
        ]),
      ]);
    });
  } finally {
    await db.exec(`reset role`);
    await ctx(S.appA, 'test');
  }
});

test('API keys: modo live bloqueado, prefijo por modo, hash inmutable y revocación definitiva', async () => {
  await expectError(
    () =>
      q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'live', 'mm_live_Ab12Cd34', $2, '{*}')`, [
        S.appA,
        sha('live-1'),
      ]),
    'live_mode_disabled',
  );
  await expectError(
    () =>
      q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_live_Ab12Cd34', $2, '{*}')`, [
        S.appA,
        sha('test-1'),
      ]),
    'api_keys_prefix_matches_mode',
  );
  await expectError(
    () =>
      q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_test_Ab12Cd34', $2, '{root}')`, [
        S.appA,
        sha('test-2'),
      ]),
    'api_keys_scopes_valid',
  );
  const { id } = await one(
    `insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_test_Ab12Cd34', $2, '{ramps:write,verify:read}') returning id`,
    [S.appA, sha('mm_test_Ab12Cd34_secreto')],
  );
  await expectError(() => q(`update api_keys set key_hash = $2 where id = $1`, [id, sha('otra')]), 'api_key_immutable');
  await q(`update api_keys set revoked_at = now() where id = $1`, [id]);
  await expectError(() => q(`update api_keys set revoked_at = null where id = $1`, [id]), 'api_key_revoked');
  await expectError(() => q(`delete from api_keys where id = $1`, [id]), 'api_key_no_delete');
  const a = await q(`select action from audit_log where entity = 'api_key' and entity_id = $1 order by seq`, [id]);
  assert.deepEqual(a.rows.map((r) => r.action), ['api_key.created', 'api_key.revoked']);
  // Con live habilitado sí se puede crear una llave live.
  await q(`update apps set live_enabled = true where id = $1`, [S.appB]);
  await q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'live', 'mm_live_Zz98Yy76', $2, '{*}')`, [
    S.appB,
    sha('live-ok'),
  ]);
});

test('Webhooks: URL segura, un evento por endpoint e intentos contados', async () => {
  const insertEp = (mode, url) =>
    q(
      `insert into webhook_endpoints (app_id, mode, url, enabled_events, vault_secret_id) values ($1, $2, $3, '{ramp_order.updated}', gen_random_uuid()) returning id`,
      [mode === 'live' ? S.appB : S.appA, mode, url],
    );
  await expectError(() => insertEp('live', 'http://ejemplo.mx/hook'), 'webhook_endpoints_url_safe');
  await expectError(() => insertEp('live', 'https://192.168.1.10/hook'), 'webhook_endpoints_url_safe');
  await expectError(() => insertEp('live', 'https://localhost/hook'), 'webhook_endpoints_url_safe');
  await expectError(() => insertEp('live', 'https://user@ejemplo.mx/hook'), 'webhook_endpoints_url_safe');
  await expectError(() => insertEp('live', 'http://localhost:3000/hook'), 'webhook_endpoints_url_safe');
  await insertEp('live', 'https://api.ejemplo.mx/webhooks/mongli');
  const ep = (await insertEp('test', 'http://localhost:3017/api/webhooks')).rows[0].id;

  const ins = (eventId) =>
    q(
      `insert into webhook_deliveries (app_id, mode, endpoint_id, event_id, event_type, payload)
       values ($1, 'test', $2, $3, 'ramp_order.updated', '{"id":"onr_1"}') returning id, next_attempt_at`,
      [S.appA, ep, eventId],
    );
  const d = (await ins('evt_abc12345')).rows[0];
  assert.ok(d.next_attempt_at, 'una entrega nueva queda programada');
  await expectError(() => ins('evt_abc12345'), 'webhook_deliveries_once_per_endpoint');

  await q(`update webhook_deliveries set status = 'delivering' where id = $1`, [d.id]);
  await expectError(
    () => q(`update webhook_deliveries set status = 'pending' where id = $1`, [d.id]),
    'webhook_attempt_not_counted',
  );
  await q(`update webhook_deliveries set status = 'pending', attempts = 1, last_response_code = 500 where id = $1`, [d.id]);
  const r = await one(`select next_attempt_at > now() as later from webhook_deliveries where id = $1`, [d.id]);
  assert.equal(r.later, true, 'el reintento queda en el futuro (backoff)');
  await expectError(() => q(`update webhook_deliveries set attempts = 0 where id = $1`, [d.id]), 'webhook_attempt_not_counted');
  await q(`update webhook_deliveries set status = 'delivering' where id = $1`, [d.id]);
  await q(`update webhook_deliveries set status = 'succeeded', attempts = 2, last_response_code = 200 where id = $1`, [d.id]);
  const ok = await one(`select delivered_at, next_attempt_at from webhook_deliveries where id = $1`, [d.id]);
  assert.ok(ok.delivered_at);
  assert.equal(ok.next_attempt_at, null);
  await expectError(() => q(`update webhook_deliveries set status = 'pending' where id = $1`, [d.id]), 'illegal_transition');
  await expectError(
    () => q(`update webhook_deliveries set payload = '{"id":"otro"}' where id = $1`, [d.id]),
    'webhook_delivery_immutable',
  );

  // Intentos agotados: no vuelve a pending; pasa a dead.
  const d2 = (await ins('evt_def67890')).rows[0];
  await q(`update webhook_deliveries set max_attempts = 1 where id = $1`, [d2.id]);
  await q(`update webhook_deliveries set status = 'delivering' where id = $1`, [d2.id]);
  await expectError(
    () => q(`update webhook_deliveries set status = 'pending', attempts = 1 where id = $1`, [d2.id]),
    'webhook_attempts_exhausted',
  );
  await q(`update webhook_deliveries set status = 'dead', attempts = 1 where id = $1`, [d2.id]);
  // Replay manual: dead -> pending subiendo max_attempts.
  await q(`update webhook_deliveries set status = 'pending', max_attempts = 3 where id = $1`, [d2.id]);
});

test('Verificaciones: un "pass" no puede traer un check en false y no se editan', async () => {
  const ins = (result, checks) =>
    q(
      `insert into verifications (app_id, mode, kind, subject_hash, subject_masked, result, checks)
       values ($1, 'test', 'clabe', $2, '002•••••••••••5971', $3, $4::jsonb) returning id`,
      [S.appA, sha(VALID_CLABE), result, JSON.stringify(checks)],
    );
  await expectError(() => ins('pass', { format: true, checkDigit: false }), 'verifications_pass_is_consistent');
  const { id } = (await ins('pass', { format: true, checkDigit: true })).rows[0];
  await ins('fail', { format: true, checkDigit: false });
  await expectError(() => q(`update verifications set result = 'fail' where id = $1`, [id]), 'verification_immutable');
  await expectError(
    () =>
      q(
        `insert into verifications (app_id, mode, kind, subject_hash, subject_masked, result) values ($1, 'test', 'ine', $2, 'x', 'pass')`,
        [S.appA, sha('x')],
      ),
    'verifications_kind_valid',
  );
});

test('Multi-tenant: no se pueden cruzar referencias entre apps', async () => {
  // Orden de la app A con cliente de la app B: la frena el trigger de límites (y, de respaldo, la FK compuesta).
  await expectError(() => insertRamp({ app: S.appA, customer: S.cusB, amount: 100 }), 'customer_not_found');
  // Cuenta del ledger de la app A ligada a un cliente de la app B: la frena la FK (id, app_id, mode).
  await expectError(
    () =>
      q(
        `insert into ledger_accounts (app_id, mode, code, asset_code, asset_scale, kind, normal_balance, customer_id)
         values ($1, 'test', 'customer:b-1:available', 'MXN', 2, 'liability', 'credit', $2)`,
        [S.appA, S.cusB],
      ),
    'foreign key',
  );
});

// ---------------------------------------------------------------------
// Pruebas adversariales (QA): intentos deliberados de romper invariantes
// ---------------------------------------------------------------------

const ledgerTx = async (key) =>
  (
    await one(
      `insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'test', 'adjustment', $2) returning id`,
      [S.appA, key],
    )
  ).id;
const entry = (tx, account, direction, amount, asset = 'MXN') =>
  q(
    `insert into ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
     values ($1, $2, $3, 'test', $4, $5, $6)`,
    [tx, S.acc[account], S.appA, direction, amount, asset],
  );
const available = async (code) =>
  Number(
    (await one(`select available_balance from ledger_account_balances where app_id = $1 and mode = 'test' and code = $2`, [
      S.appA,
      code,
    ])).available_balance,
  );
const post = (key, entries, doPost = true) =>
  one(`select mongli_post_ledger_transaction($1, 'transfer', $2::jsonb, null, null, null, $3) as id`, [
    key,
    JSON.stringify(entries),
    doPost,
  ]);
async function asRole(role, fn) {
  try {
    await db.exec(`set role ${role}`);
    await fn();
  } finally {
    await db.exec('rollback').catch(() => {});
    await db.exec('reset role');
    await q(`select set_config('app.actor', '', false)`);
    await ctx(S.appA, 'test');
  }
}

test('QA ledger: asientos en dos pasos dentro de una transacción', async () => {
  await ctx(S.appA, 'test');
  let ok;
  await inTx(async () => {
    ok = await ledgerTx('dos-pasos-ok-1');
    await entry(ok, 'provider:etherfuse:mxn', 'debit', 300);
    await entry(ok, 'revenue:fees', 'credit', 300);
    await q(`update ledger_transactions set status = 'posted' where id = $1`, [ok]);
  });
  assert.equal((await one(`select status from ledger_transactions where id = $1`, [ok])).status, 'posted');
  // Segundo paso que no cuadra por 1 centavo.
  await expectError(
    () =>
      inTx(async () => {
        const id = await ledgerTx('dos-pasos-mal-1');
        await entry(id, 'provider:etherfuse:mxn', 'debit', 300);
        await entry(id, 'revenue:fees', 'credit', 299);
      }),
    'ledger_unbalanced',
  );
  // Registrar con una sola pata y agregar la otra después.
  await expectError(
    () =>
      inTx(async () => {
        const id = await ledgerTx('dos-pasos-mal-2');
        await entry(id, 'provider:etherfuse:mxn', 'debit', 300);
        await q(`update ledger_transactions set status = 'posted' where id = $1`, [id]);
        await entry(id, 'revenue:fees', 'credit', 300);
      }),
    'ledger_tx_not_pending',
  );
  // Forzar la revisión antes de tiempo no la evita.
  await expectError(
    () =>
      inTx(async () => {
        const id = await ledgerTx('dos-pasos-mal-3');
        await entry(id, 'provider:etherfuse:mxn', 'debit', 300);
        await q(`set constraints all immediate`);
      }),
    'ledger_too_few_entries',
  );
  const n = await one(`select count(*)::int as n from ledger_transactions where idempotency_key like 'dos-pasos-mal-%'`);
  assert.equal(n.n, 0, 'ningún intento fallido deja rastro');
});

test('QA ledger: una pending guardada no se desbalancea ni se edita después; sin saltos de estado', async () => {
  await ctx(S.appA, 'test');
  const legs = [
    { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 400 },
    { account: 'revenue:fees', direction: 'credit', amount: 400 },
  ];
  const { id } = await post('pend-qa-0001', legs, false);
  await expectError(() => inTx(() => entry(id, 'provider:etherfuse:mxn', 'debit', 50)), 'ledger_unbalanced');
  const e = await one(`select id from ledger_entries where transaction_id = $1 order by id limit 1`, [id]);
  for (const set of [`amount = 1`, `direction = 'credit'`, `account_id = account_id`, `asset_code = 'MXN'`]) {
    await expectError(() => q(`update ledger_entries set ${set} where id = $1`, [e.id]), 'ledger_immutable', `(${set}) `);
  }
  await expectError(() => q(`delete from ledger_entries where id = $1`, [e.id]), 'ledger_immutable');
  await q(`update ledger_transactions set status = 'posted' where id = $1`, [id]);
  await expectError(() => q(`update ledger_transactions set status = 'archived' where id = $1`, [id]), 'illegal_transition');
  await expectError(() => q(`update ledger_transactions set posted_at = now() - interval '1 day' where id = $1`, [id]), 'ledger_immutable');
  const { id: id2 } = await post('pend-qa-0002', legs, false);
  await q(`update ledger_transactions set status = 'archived' where id = $1`, [id2]);
  for (const st of ['posted', 'pending']) {
    await expectError(() => q(`update ledger_transactions set status = $2 where id = $1`, [id2, st]), 'illegal_transition');
  }
  for (const st of ['posted', 'archived']) {
    await expectError(
      () =>
        q(
          `insert into ledger_transactions (app_id, mode, status, source_type, idempotency_key, posted_at)
           values ($1, 'test', $2, 'adjustment', $3, case when $2 = 'posted' then now() end)`,
          [S.appA, st, `nace-${st}-qa`],
        ),
      'invalid_initial_status',
    );
  }
});

test('QA ledger: las salidas pendientes apartan saldo y archivar lo libera', async () => {
  await ctx(S.appA, 'test');
  const cust = 'customer:u-1:available';
  const before = await available(cust);
  assert.ok(before > 1000, `saldo de prueba ${before}`);
  const out = (amount) => [
    { account: cust, direction: 'debit', amount },
    { account: 'clearing:onramp', direction: 'credit', amount },
  ];
  const { id } = await post('apartado-qa-1', out(before - 100), false);
  assert.equal(await available(cust), 100, 'la salida pendiente ya aparta el saldo');
  await expectError(() => post('apartado-qa-2', out(101), false), 'insufficient_funds');
  await expectError(() => post('apartado-qa-3', out(101), true), 'insufficient_funds');
  await q(`update ledger_transactions set status = 'archived' where id = $1`, [id]);
  assert.equal(await available(cust), before, 'archivar libera lo apartado');
});

test('QA ledger: una reversa debe ser espejo exacto, de una posted y una sola vez', async () => {
  await ctx(S.appA, 'test');
  const legs = [
    { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 1234 },
    { account: 'revenue:fees', direction: 'credit', amount: 1234 },
  ];
  const orig = (await post('rev-orig-001', legs)).id;
  const rev = (key, debitAcc, creditAcc, amount, reverses = orig) =>
    inTx(async () => {
      const { id } = await one(
        `insert into ledger_transactions (app_id, mode, source_type, idempotency_key, reverses_id)
         values ($1, 'test', 'refund', $2, $3) returning id`,
        [S.appA, key, reverses],
      );
      await entry(id, debitAcc, 'debit', amount);
      await entry(id, creditAcc, 'credit', amount);
      await q(`update ledger_transactions set status = 'posted' where id = $1`, [id]);
    });
  await expectError(() => rev('rev-mal-0001', 'provider:etherfuse:mxn', 'revenue:fees', 1234), 'ledger_reversal_mismatch');
  await expectError(() => rev('rev-mal-0002', 'revenue:fees', 'provider:etherfuse:mxn', 1000), 'ledger_reversal_mismatch');
  await rev('rev-ok-00001', 'revenue:fees', 'provider:etherfuse:mxn', 1234);
  await expectError(() => rev('rev-dup-0001', 'revenue:fees', 'provider:etherfuse:mxn', 1234), 'ledger_transactions_reverses_once');
  const pend = (await post('rev-pend-001', legs, false)).id;
  await expectError(() => rev('rev-mal-0003', 'revenue:fees', 'provider:etherfuse:mxn', 1234, pend), 'ledger_reversal_invalid');
  await q(`update ledger_transactions set status = 'archived' where id = $1`, [pend]);
  // Una transacción no se revierte a sí misma.
  await expectError(
    () =>
      inTx(async () => {
        const id = (await one(`select gen_random_uuid() as id`)).id;
        await q(
          `insert into ledger_transactions (id, app_id, mode, source_type, idempotency_key, reverses_id)
           values ($1, $2, 'test', 'refund', 'rev-self-0001', $1)`,
          [id, S.appA],
        );
        await entry(id, 'revenue:fees', 'debit', 1);
        await entry(id, 'provider:etherfuse:mxn', 'credit', 1);
      }),
    'ledger_reversal_invalid',
  );
});

test('QA ledger: nadie habilita saldo negativo en cuentas de cliente; la API no toca allow_negative', async () => {
  const insAcc = (code, kind, normal, allowNeg) =>
    q(
      `insert into ledger_accounts (app_id, mode, code, asset_code, asset_scale, kind, normal_balance, allow_negative, customer_id)
       values ($1, 'test', $2, 'MXN', 2, $3, $4, $5, $6)`,
      [S.appA, code, kind, normal, allowNeg, S.cus1],
    );
  await expectError(() => insAcc('customer:u-1:trampa1', 'clearing', 'debit', false), 'ledger_accounts_customer_is_liability');
  await expectError(() => insAcc('customer:u-1:trampa2', 'liability', 'credit', true), 'ledger_accounts_customer_is_liability');
  await expectError(
    () => q(`update ledger_accounts set allow_negative = true where id = $1`, [S.acc['customer:u-1:available']]),
    'ledger_accounts_customer_is_liability',
  );
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await expectError(() => q(`update ledger_accounts set allow_negative = true where code = 'revenue:fees'`), 'permission denied');
    await q(`update ledger_accounts set name = 'Comisiones' where code = 'revenue:fees'`);
  });
});

const RAMP_STATES = [
  'quote_created', 'awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed',
  'expired', 'failed', 'refund_pending', 'refunded',
];
// Especificación escrita a mano (no se lee del catálogo, para que la prueba lo audite).
const RAMP_ALLOWED = new Set([
  'quote_created>awaiting_deposit', 'quote_created>expired', 'quote_created>failed',
  'awaiting_deposit>deposit_received', 'awaiting_deposit>expired', 'awaiting_deposit>failed',
  'expired>deposit_received',
  'deposit_received>converting', 'deposit_received>refund_pending', 'deposit_received>failed',
  'converting>sending', 'converting>refund_pending', 'converting>failed',
  'sending>completed', 'sending>failed',
  'failed>refund_pending',
  'refund_pending>refunded',
]);
const RAMP_PATH = {
  quote_created: [],
  awaiting_deposit: ['awaiting_deposit'],
  deposit_received: ['awaiting_deposit', 'deposit_received'],
  converting: ['awaiting_deposit', 'deposit_received', 'converting'],
  sending: ['awaiting_deposit', 'deposit_received', 'converting', 'sending'],
  completed: ['awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed'],
  expired: ['expired'],
  failed: ['failed'],
  refund_pending: ['awaiting_deposit', 'deposit_received', 'refund_pending'],
  refunded: ['awaiting_deposit', 'deposit_received', 'refund_pending', 'refunded'],
};
const setRampStatus = (id, st) =>
  q(
    `update ramp_orders set status = $2,
       stellar_tx_hash = case when $2 = 'completed' then coalesce(stellar_tx_hash, $3) else stellar_tx_hash end,
       failure_code    = case when $2 = 'failed' then 'qa_forced' else failure_code end
     where id = $1`,
    [id, st, txHash()],
  );

test('QA rampa: matriz completa de transiciones (ningún salto de estado pasa)', async () => {
  await ctx(S.appA, 'test');
  const cat = await q(`select from_status || '>' || to_status as t from status_transitions where entity = 'ramp_order' and from_status <> '_start'`);
  assert.deepEqual(new Set(cat.rows.map((r) => r.t)), RAMP_ALLOWED, 'el catálogo coincide con la especificación');
  const c = await newCustomer(3);
  let illegal = 0;
  let legal = 0;
  for (const from of RAMP_STATES) {
    const id = await insertRamp({ customer: c, amount: 100 });
    for (const st of RAMP_PATH[from]) await setRampStatus(id, st);
    for (const to of RAMP_STATES) {
      if (to === from) continue;
      if (RAMP_ALLOWED.has(`${from}>${to}`)) {
        // Cada transición permitida, en su propia orden, sí pasa.
        const ok = await insertRamp({ customer: c, amount: 100 });
        for (const st of RAMP_PATH[from]) await setRampStatus(ok, st);
        await setRampStatus(ok, to);
        legal++;
      } else {
        await expectError(() => setRampStatus(id, to), 'illegal_transition', `(${from} -> ${to}) `);
        illegal++;
      }
    }
    assert.equal((await one(`select status from ramp_orders where id = $1`, [id])).status, from);
  }
  assert.equal(legal, RAMP_ALLOWED.size);
  assert.equal(illegal, RAMP_STATES.length * (RAMP_STATES.length - 1) - RAMP_ALLOWED.size);
});

test('QA rampa: created_at no se puede falsear para esquivar los topes KYC', async () => {
  await ctx(S.appA, 'test');
  const c = await newCustomer(1);
  const past = new Date(Date.now() - 31 * 24 * 3600_000).toISOString();
  const id = await insertRamp({ customer: c, amount: 200000, createdAt: past });
  const r = await one(`select created_at > now() - interval '1 minute' as fresh from ramp_orders where id = $1`, [id]);
  assert.equal(r.fresh, true, 'created_at lo fija la base, no quien inserta');
  await insertRamp({ customer: c, amount: 200000, createdAt: past });
  await expectError(() => insertRamp({ customer: c, amount: 200000, createdAt: past }), 'kyc_daily_limit_exceeded');
  // La vigencia de la cotización también tiene tope (1 h).
  await expectError(
    () => insertRamp({ customer: c, amount: 100, quoteExpiresAt: new Date(Date.now() + 2 * 3600_000).toISOString() }),
    'ramp_orders_quote_max_window',
  );
});

test('QA rampa: depósito, proveedor, hash y fecha de cierre se fijan una sola vez', async () => {
  await ctx(S.appA, 'test');
  const c = await newCustomer(3);
  const id = await insertRamp({ customer: c, amount: 1000 });
  await q(
    `update ramp_orders set status = 'awaiting_deposit', deposit_clabe = $2, deposit_memo = 'MM123', provider_ref = 'etf_qa_1' where id = $1`,
    [id, VALID_CLABE],
  );
  const otherClabe = clabeWithCheckDigit('01218000011835971');
  for (const [set, params] of [
    [`deposit_clabe = $2`, [otherClabe]],
    [`deposit_clabe = null`, []],
    [`deposit_memo = 'OTRO'`, []],
    [`provider_ref = 'etf_qa_2'`, []],
    [`provider = 'pey'`, []],
  ]) {
    await expectError(() => q(`update ramp_orders set ${set} where id = $1`, [id, ...params]), 'ramp_order_immutable', `(${set}) `);
  }
  await q(`update ramp_orders set provider_status = 'funded' where id = $1`, [id]); // el estado del proveedor sí cambia
  for (const st of ['deposit_received', 'converting', 'sending', 'completed']) await setRampStatus(id, st);
  await expectError(
    () => q(`update ramp_orders set completed_at = now() - interval '1 day' where id = $1`, [id]),
    'ramp_order_immutable',
  );
  await expectError(() => q(`update ramp_orders set stellar_tx_hash = $2 where id = $1`, [id, txHash()]), 'ramp_order_immutable');
});

test('QA rampa: un pago tardío no rebasa los topes KYC al convertirse', async () => {
  await ctx(S.appA, 'test');
  const c = await newCustomer(1); // tope diario 5,000 MXN
  const late = await insertRamp({ customer: c, amount: 200000 });
  await setRampStatus(late, 'expired'); // vencida: deja de contar para el tope
  await insertRamp({ customer: c, amount: 200000 });
  await insertRamp({ customer: c, amount: 150000 }); // 3,500 activos; con la tardía serían 5,500
  await setRampStatus(late, 'deposit_received'); // el dinero llegó: se acepta
  await expectError(() => setRampStatus(late, 'converting'), 'kyc_daily_limit_exceeded');
  await setRampStatus(late, 'refund_pending'); // y se devuelve
  // Si cabe en el tope, el pago tardío sí se convierte.
  const c2 = await newCustomer(1);
  const late2 = await insertRamp({ customer: c2, amount: 100000 });
  await setRampStatus(late2, 'expired');
  await insertRamp({ customer: c2, amount: 200000 });
  await setRampStatus(late2, 'deposit_received');
  await setRampStatus(late2, 'converting');
});

test('QA rampa: el historial no se falsifica y nada se trunca', async () => {
  const id = await insertRamp({ customer: await newCustomer(3), amount: 1000 });
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await expectError(
      () =>
        q(`insert into ramp_order_events (ramp_order_id, app_id, mode, from_status, to_status, actor) values ($1, $2, 'test', 'sending', 'completed', 'x')`, [
          id,
          S.appA,
        ]),
      'permission denied',
    );
  });
  await expectError(() => q(`truncate ramp_order_events`), 'ramp_history_append_only');
  await expectError(() => q(`truncate ramp_orders cascade`), 'ramp_order_no_delete');
  await expectError(() => q(`truncate api_keys cascade`), 'api_key_no_delete');
  assert.ok(Number((await one(`select count(*) as n from ramp_orders`)).n) > 0);
});

test('QA apps: live sin habilitar, app suspendida o sandbox en live no mueven dinero', async () => {
  await ctx(S.appA, 'test');
  const liveA = await newCustomer(3, S.appA, 'live'); // la app A no tiene live
  await expectError(() => insertRamp({ customer: liveA, amount: 100, mode: 'live' }), 'live_mode_disabled');
  await expectError(
    () => q(`insert into ledger_transactions (app_id, mode, source_type, idempotency_key) values ($1, 'live', 'adjustment', 'live-qa-0001')`, [S.appA]),
    'live_mode_disabled',
  );
  const liveB = await newCustomer(3, S.appB, 'live'); // la app B sí tiene live
  for (const provider of ['sandbox', 'etherfuse_sandbox']) {
    await expectError(() => insertRamp({ app: S.appB, customer: liveB, amount: 100, mode: 'live', provider }), 'ramp_orders_sandbox_only_test');
  }
  await expectError(() => insertRamp({ app: S.appB, customer: liveB, amount: 100, mode: 'live', provider: 'inventado' }), 'ramp_orders_provider_check');
  await insertRamp({ app: S.appB, customer: liveB, amount: 100, mode: 'live' });
  const c = await newCustomer(3);
  await q(`update apps set status = 'suspended' where id = $1`, [S.appA]);
  try {
    await expectError(() => insertRamp({ customer: c, amount: 100 }), 'app_not_active');
  } finally {
    await q(`update apps set status = 'active' where id = $1`, [S.appA]);
  }
  await insertRamp({ customer: c, amount: 100 });
});

test('QA audit_log: la API verifica su cadena aunque tenga eventos en test y live, y solo la suya', async () => {
  await q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_test_QaAudit1', $2, '{verify:read}')`, [
    S.appB,
    sha('qa-audit-b'),
  ]);
  const modes = await q(`select distinct mode from audit_log where app_id = $1`, [S.appB]);
  assert.equal(modes.rows.length, 2, 'la app B tiene eventos en test y en live');
  await asRole('mongli_api', async () => {
    await ctx(S.appB, 'test');
    const v = await one(`select * from mongli_audit_verify($1)`, [S.appB]);
    assert.equal(v.ok, true, `cadena de B íntegra (falló en seq ${v.first_bad_seq})`);
    await expectError(() => q(`select * from mongli_audit_verify($1)`, [S.appA]), 'forbidden_app');
  });
  await ctx(S.appB, null);
  assert.equal((await one(`select * from mongli_audit_verify($1)`, [S.appB])).ok, true);
  await ctx(S.appA, 'test');
});

test('QA idempotencia: api_key_id de otra app no se acepta', async () => {
  const kB = (
    await one(
      `insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_test_QaIdem01', $2, '{*}') returning id`,
      [S.appB, sha('qa-idem-b')],
    )
  ).id;
  await expectError(
    () =>
      q(
        `insert into idempotency_keys (app_id, mode, api_key_id, key, request_method, request_path, request_hash)
         values ($1, 'test', $2, 'cruce-app-001', 'POST', '/v1/onramps', $3)`,
        [S.appA, kB, sha('x')],
      ),
    'foreign key',
  );
});

test('QA webhooks: SSRF con IPs disfrazadas y nombres internos', async () => {
  const insertEp = (url) =>
    q(
      `insert into webhook_endpoints (app_id, mode, url, enabled_events, vault_secret_id) values ($1, 'live', $2, '{ramp_order.updated}', gen_random_uuid())`,
      [S.appB, url],
    );
  for (const bad of [
    'https://2130706433/hook', 'https://0x7f000001/hook', 'https://0x7f.0.0.1/hook', 'https://0177.0.0.1/hook',
    'https://127.1/hook', 'https://foo.localhost/hook', 'https://localhost./hook', 'https://100.64.0.1/hook',
    'https://intranet/hook', 'https://metadata.google.internal/x', 'https://[::1]/hook', 'https://10.0.0.1:8443/x',
    'https://servicio.local/x', 'https://0.0.0.0/x', 'https://1.2.3/x', 'https://ejemplo.123/x',
    'https://ejemplo.mx:99999/x', 'https://224.0.0.1/x', 'https://198.18.0.1/x', 'https://ejemplo.mx/a b',
  ]) {
    await expectError(() => insertEp(bad), 'webhook_endpoints_url_safe', `(${bad}) `);
  }
  for (const good of ['https://hooks.ejemplo.mx:8443/mongli', 'https://8.8.8.8/hook', 'https://xn--mongl-0ta.mx/h?x=1']) {
    await insertEp(good);
  }
});

test('QA Supabase: anon y authenticated no leen tablas ni llaman funciones sensibles', async () => {
  for (const role of ['anon', 'authenticated']) {
    await asRole(role, async () => {
      for (const t of ['customers', 'ledger_account_balances', 'audit_log', 'ramp_orders', 'api_keys', 'etherfuse_events']) {
        await expectError(() => q(`select * from ${t} limit 1`), 'permission denied', `(${role} ${t}) `);
      }
      await expectError(() => q(`select mongli_ledger_assert_transaction(gen_random_uuid())`), 'permission denied');
      await expectError(() => q(`select * from mongli_audit_verify(null)`), 'permission denied');
      await expectError(() => q(`select mongli_audit_write(null, null, 'x.y', 'x', null)`), 'permission denied');
      await expectError(() => q(`select mongli_post_ledger_transaction('anon-0001', 'fee', '[]')`), 'permission denied');
    });
  }
  const exposed = await q(
    `select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype <> 'trigger'::regtype
       and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee = 0 and a.privilege_type = 'EXECUTE')`,
  );
  assert.deepEqual(exposed.rows.map((r) => r.proname), [], 'ninguna función SECURITY DEFINER queda abierta a PUBLIC');
});

test('QA rol mongli_api: flujo completo con permisos mínimos y actor en el historial', async () => {
  const c = await newCustomer(2);
  let orderId;
  let keyId;
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await q(`select set_config('app.actor', 'api_key:mm_test_QaFlow01', false)`);
    orderId = await insertRamp({ customer: c, amount: 5000 });
    for (const st of ['awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed']) {
      await setRampStatus(orderId, st);
    }
    await expectError(() => insertRamp({ customer: c, amount: 1600000 }), 'kyc_limit_exceeded');
    await expectError(
      () => q(`update customers set daily_limit_mxn_minor = 999999999 where id = $1`, [c]),
      'kyc_limit_above_level',
    );
    keyId = (
      await one(
        `insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'test', 'mm_test_QaFlow01', $2, '{verify:read}') returning id`,
        [S.appA, sha('qa-flow')],
      )
    ).id;
    await q(`update api_keys set scopes = '{*}' where id = $1`, [keyId]);
    await post('api-flow-qa-1', [
      { account: 'provider:etherfuse:mxn', direction: 'debit', amount: 10 },
      { account: 'revenue:fees', direction: 'credit', amount: 10 },
    ]);
    // Cliente, rampa de salida (dominio clabe), webhook (URL segura) y verificación con el rol de la API.
    const cApi = (
      await one(`insert into customers (app_id, mode, external_id, email, kyc_level, kyc_verified_at) values ($1, 'test', 'qa-api-1', 'qa@ejemplo.mx', 2, now()) returning id`, [
        S.appA,
      ])
    ).id;
    await insertRamp({ customer: cApi, amount: 3000, direction: 'off' });
    const ep = (
      await one(
        `insert into webhook_endpoints (app_id, mode, url, enabled_events, vault_secret_id) values ($1, 'test', 'https://hooks.ejemplo.mx/m', '{*}', gen_random_uuid()) returning id`,
        [S.appA],
      )
    ).id;
    await q(
      `insert into webhook_deliveries (app_id, mode, endpoint_id, event_id, event_type, payload) values ($1, 'test', $2, 'evt_qaapi0001', 'ramp_order.completed', '{}')`,
      [S.appA, ep],
    );
    await expectError(
      () =>
        q(`insert into webhook_endpoints (app_id, mode, url, enabled_events, vault_secret_id) values ($1, 'test', 'https://169.254.169.254/x', '{*}', gen_random_uuid())`, [
          S.appA,
        ]),
      'webhook_endpoints_url_safe',
    );
    await q(
      `insert into verifications (app_id, mode, kind, subject_hash, subject_masked, result, checks) values ($1, 'test', 'email', $2, 'q•@ejemplo.mx', 'pass', '{"syntax":true,"mx":true,"not_disposable":true,"not_role":true}')`,
      [S.appA, sha('qa@ejemplo.mx')],
    );
    const ev = await q(`select actor from ramp_order_events where ramp_order_id = $1`, [orderId]);
    assert.equal(ev.rows.length, 6);
    assert.ok(ev.rows.every((r) => r.actor === 'api_key:mm_test_QaFlow01'), 'el historial guarda quién hizo cada cambio');
    // La cadena de A se alteró a propósito en la prueba de audit_log (seq 2): la API la ve igual que el dueño.
    const v = await one(`select * from mongli_audit_verify($1)`, [S.appA]);
    assert.equal(v.ok, false);
    assert.equal(Number(v.first_bad_seq), 2);
  });
  const a = await q(`select action from audit_log where entity = 'api_key' and entity_id = $1 order by seq`, [keyId]);
  assert.deepEqual(a.rows.map((r) => r.action), ['api_key.created', 'api_key.scopes_changed']);
});

// ---------------------------------------------------------------------
// Regresiones de la auditoría de datos (hallazgos DAT-*)
// ---------------------------------------------------------------------

test('DAT-01: ninguna función mongli_* queda abierta a PUBLIC y un trigger prestado no falsifica el historial', async () => {
  await ctx(S.appB, 'test');
  const orderB = await insertRamp({ app: S.appB, customer: await newCustomer(1, S.appB), amount: 1000 });
  const events = () => one(`select count(*)::int as n from ramp_order_events where ramp_order_id = $1`, [orderB]);
  const before = (await events()).n;
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await expectError(
      () =>
        inTx(async () => {
          await db.exec(`
            create temp table prestada (id uuid, app_id uuid, mode public.app_mode, status text, direction text, fiat_amount_minor bigint);
            create trigger prestado after insert or update on prestada
              for each row execute function public.mongli_ramp_orders_history();
          `);
          await q(`insert into prestada values ($1, $2, 'test', 'sending', 'on', 1)`, [orderB, S.appB]);
          await q(`update prestada set status = 'completed'`);
        }),
      'permission denied for function',
    );
  });
  assert.equal((await events()).n, before, 'la orden de B no recibe eventos falsos');
  const open = await q(
    `select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'mongli\\_%'
       and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where a.grantee = 0 and a.privilege_type = 'EXECUTE')`,
  );
  assert.deepEqual(open.rows.map((r) => r.proname), [], 'PUBLIC no ejecuta ninguna mongli_*');
  // Lista cerrada de lo que sí ejecuta la API: ampliarla debe ser una decisión consciente.
  const api = await q(
    `select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and has_function_privilege('mongli_api', p.oid, 'execute') order by 1`,
  );
  assert.deepEqual(api.rows.map((r) => r.proname), [
    'mongli_audit_verify', 'mongli_audit_write', 'mongli_auth_key', 'mongli_current_actor', 'mongli_current_app_id',
    'mongli_current_mode', 'mongli_fmt_mxn', 'mongli_is_safe_webhook_url', 'mongli_is_valid_clabe', 'mongli_issue_key',
    'mongli_order_by_provider_ref', 'mongli_pending_orders_count', 'mongli_post_ledger_transaction',
  ]);
});

test('DAT-02: una orden vencida que nadie marcó expired no rebasa el tope KYC al convertirse', async () => {
  await ctx(S.appA, 'test');
  /** Orden en awaiting_deposit con la cotización vencida hace 2 días y sin evento 'expired' (el sondeo no corrió). */
  const stale = async (customer, amount) => {
    const id = await insertRamp({ customer, amount });
    await setRampStatus(id, 'awaiting_deposit');
    await db.exec(`set session_replication_role = replica`);
    await q(
      `update ramp_orders set created_at = created_at - interval '2 days', quote_expires_at = quote_expires_at - interval '2 days' where id = $1`,
      [id],
    );
    await db.exec(`set session_replication_role = origin`);
    return id;
  };
  const c = await newCustomer(1); // tope diario 5,000 MXN
  const late = await stale(c, 200000);
  await insertRamp({ customer: c, amount: 200000 });
  await insertRamp({ customer: c, amount: 200000 }); // 4,000 de hoy; con la tardía serían 6,000
  await setRampStatus(late, 'deposit_received');
  await expectError(() => setRampStatus(late, 'converting'), 'kyc_daily_limit_exceeded');
  await setRampStatus(late, 'refund_pending');
  // Si cabe en el tope de hoy, sí se convierte.
  const c2 = await newCustomer(1);
  const late2 = await stale(c2, 100000);
  await setRampStatus(late2, 'deposit_received');
  await setRampStatus(late2, 'converting');
});

test('DAT-04: tablas, secuencias y funciones de migraciones futuras nacen cerradas', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const sql of [
      `select * from futura_qa`,
      `insert into futura_qa values (2, 'falso')`,
      `select nextval('futura_qa_seq')`,
      `select futura_qa_fn()`,
    ]) {
      await expectError(
        () =>
          inTx(async () => {
            await db.exec(`
              create table public.futura_qa (id int, secreto text);
              create sequence public.futura_qa_seq;
              create function public.futura_qa_fn() returns bigint language sql security definer
                set search_path = public, pg_temp as 'select count(*) from public.customers';
              set local role ${role};
            `);
            await q(sql);
          }),
        'permission denied',
        `(${role}: ${sql}) `,
      );
    }
  }
});

test('DAT-05: la API no crea cuentas con saldo negativo permitido ni elige el id de los asientos', async () => {
  const idem = (cols, vals) =>
    q(
      `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash${cols})
       overriding system value values ($1, 'test', 'dat05-idem-1', 'POST', '/v1/onramps', $2${vals})`,
      [S.appA, sha('x')],
    );
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await expectError(
      () =>
        q(
          `insert into ledger_accounts (app_id, mode, code, asset_code, asset_scale, kind, normal_balance, allow_negative)
           values ($1, 'test', 'dat05:trampa', 'MXN', 2, 'liability', 'credit', true)`,
          [S.appA],
        ),
      'permission denied',
    );
    await expectError(
      () =>
        inTx(async () => {
          const id = await ledgerTx('dat05-id-0001');
          await q(
            `insert into ledger_entries (id, transaction_id, account_id, app_id, mode, direction, amount, asset_code)
             overriding system value
             values (900001, $1, $2, $4, 'test', 'debit', 5, 'MXN'), (900002, $1, $3, $4, 'test', 'credit', 5, 'MXN')`,
            [id, S.acc['provider:etherfuse:mxn'], S.acc['revenue:fees'], S.appA],
          );
        }),
      'permission denied',
    );
    await expectError(
      () =>
        q(
          `insert into audit_log (id, app_id, mode, actor, action, entity) overriding system value
           values (900001, $1, 'test', 'x', 'qa.id', 'qa')`,
          [S.appA],
        ),
      'permission denied',
    );
    await expectError(() => idem(', id', ', 900001'), 'permission denied');
    // Lo legítimo sigue pasando: cuenta nueva (nace sin allow_negative), asientos directos y llave de idempotencia.
    const acc = await one(
      `insert into ledger_accounts (app_id, mode, code, name, asset_code, asset_scale, kind, normal_balance, customer_id)
       values ($1, 'test', 'customer:u-1:dat05', 'Apartado', 'MXN', 2, 'liability', 'credit', $2) returning allow_negative`,
      [S.appA, S.cus1],
    );
    assert.equal(acc.allow_negative, false);
    await inTx(async () => {
      const id = await ledgerTx('dat05-ok-0001');
      await entry(id, 'provider:etherfuse:mxn', 'debit', 5);
      await entry(id, 'revenue:fees', 'credit', 5);
    });
    await idem('', '');
  });
});

test('DAT-06: la vigencia de una llave de API solo se acorta y queda en la bitácora', async () => {
  await ctx(S.appA, 'test');
  const newKey = async (prefix, expires) =>
    (
      await one(
        `insert into api_keys (app_id, mode, prefix, key_hash, scopes, created_at, expires_at)
         values ($1, 'test', $2, $3, '{verify:read}', now() - interval '2 days', now() + $4::interval) returning id`,
        [S.appA, prefix, sha(prefix), expires],
      )
    ).id;
  const expired = await newKey('mm_test_Dat06Venc', '-1 day');
  const alive = await newKey('mm_test_Dat06Viva', '10 days');
  const forever = await newKey('mm_test_Dat06Sin1', null);
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    for (const id of [expired, alive]) {
      await expectError(() => q(`update api_keys set expires_at = now() + interval '10 years' where id = $1`, [id]), 'api_key_expiry_locked');
      await expectError(() => q(`update api_keys set expires_at = null where id = $1`, [id]), 'api_key_expiry_locked');
    }
    await q(`update api_keys set expires_at = now() + interval '1 day', scopes = '{*}' where id = $1`, [alive]);
    await q(`update api_keys set expires_at = now() + interval '1 day' where id = $1`, [forever]);
  });
  const actions = async (id) =>
    (await q(`select action from audit_log where entity = 'api_key' and entity_id = $1 order by seq`, [id])).rows.map((r) => r.action);
  assert.deepEqual(await actions(expired), ['api_key.created']);
  assert.deepEqual(await actions(alive), ['api_key.created', 'api_key.scopes_changed', 'api_key.expiry_changed']);
  assert.deepEqual(await actions(forever), ['api_key.created', 'api_key.expiry_changed']);
});

test('DAT-06: nivel KYC, estado y límites del cliente dejan rastro; nivel 2 o más exige kyc_verified_at', async () => {
  let id;
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await q(`select set_config('app.actor', 'api_key:mm_test_Dat06Kyc1', false)`);
    id = await newCustomer(1);
    await expectError(() => q(`update customers set kyc_level = 3 where id = $1`, [id]), 'customers_kyc_verified_required');
    await expectError(
      () => q(`insert into customers (app_id, mode, kyc_level) values ($1, 'test', 2)`, [S.appA]),
      'customers_kyc_verified_required',
    );
    await q(`update customers set kyc_level = 3, kyc_verified_at = now() where id = $1`, [id]);
    await q(`update customers set status = 'blocked', daily_limit_mxn_minor = 1000 where id = $1`, [id]);
    await q(`update customers set phone = '+525512345678' where id = $1`, [id]); // un dato común no genera evento
  });
  const { rows } = await q(`select action, actor, data from audit_log where entity = 'customer' and entity_id = $1 order by seq`, [id]);
  assert.deepEqual(
    rows.map((r) => r.action),
    ['customer.created', 'customer.kyc_changed', 'customer.status_changed', 'customer.limits_changed'],
  );
  assert.ok(rows.every((r) => r.actor === 'api_key:mm_test_Dat06Kyc1'));
  assert.equal(rows[1].data.from.kyc_level, 1);
  assert.equal(rows[1].data.to.kyc_level, 3);
});

test('DAT-06: la bitácora firma con app.actor aunque quien inserta diga ser otro', async () => {
  await asRole('mongli_api', async () => {
    await ctx(S.appA, 'test');
    await q(`select set_config('app.actor', 'api_key:mm_test_Dat06Act1', false)`);
    const r = await one(
      `insert into audit_log (app_id, mode, actor, action, entity) values ($1, 'test', 'user:admin', 'qa.actor', 'qa') returning actor`,
      [S.appA],
    );
    assert.equal(r.actor, 'api_key:mm_test_Dat06Act1');
  });
});

test('DAT-08: la misma llave de idempotencia sirve en test y en live, y se sigue detectando dentro de cada modo', async () => {
  const claim = (mode) =>
    q(
      `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
       values ($1, $2, 'pedido-00123', 'POST', '/v1/onramps', $3) on conflict do nothing returning id`,
      [S.appB, mode, sha(mode)],
    );
  await asRole('mongli_api', async () => {
    for (const mode of ['test', 'live']) {
      await ctx(S.appB, mode);
      assert.equal((await claim(mode)).rows.length, 1, `la llave queda guardada en ${mode}`);
      assert.equal((await claim(mode)).rows.length, 0, `repetirla en ${mode} no crea otra`);
      const seen = await q(`select request_hash from idempotency_keys where key = 'pedido-00123'`);
      assert.equal(seen.rows.length, 1, `en ${mode} la API ve su propia llave`);
      assert.deepEqual(Buffer.from(seen.rows[0].request_hash), sha(mode));
    }
  });
});

// ---------------------------------------------------------------------
// 0002: historial de sondas (D3-03a)
// ---------------------------------------------------------------------

const DESTINOS = ['/api/v1/status', '/api/v1/sponsor', '/es'];

// Los permisos que pg_net da de verdad desde la 0.12.0 (sql/pg_net--0.11.0--0.12.0.sql en su repositorio).
const PG_NET_GRANTS = `
    grant usage on schema net to PUBLIC;
    grant all on all sequences in schema net to PUBLIC;
    grant all on all tables in schema net to PUBLIC;`;

test('0002: anon y authenticated no tocan el historial; la API solo lee y no ve el detalle técnico', async () => {
  await q(`insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now() - interval '1 hour', 200, true)`);
  for (const role of ['anon', 'authenticated']) {
    await asRole(role, async () => {
      for (const sql of [
        `select * from uptime_probes`,
        `select * from uptime_daily`,
        `insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now(), 200, true)`,
        `delete from uptime_probes`,
        `select nextval('uptime_probes_id_seq')`,
      ]) {
        await expectError(() => q(sql), 'permission denied', `(${role}: ${sql}) `);
      }
    });
  }
  await asRole('mongli_api', async () => {
    await ctx(null, null); // no depende de ninguna app
    assert.equal((await q(`select target, checked_at, http_status, ok, latency_ms from uptime_probes`)).rows.length, 1);
    assert.ok((await q(`select * from uptime_daily`)).rows.length >= 3);
    for (const sql of [
      `select detail from uptime_probes`,
      `insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now(), 200, true)`,
      `update uptime_probes set ok = true`,
      `delete from uptime_probes`,
      `truncate uptime_probes`,
    ]) {
      await expectError(() => q(sql), 'permission denied', `(mongli_api: ${sql}) `);
    }
  });
  const rls = await one(`select relrowsecurity from pg_class where oid = 'public.uptime_probes'::regclass`);
  assert.equal(rls.relrowsecurity, true);
  await q(`delete from uptime_probes`);
});

test('0002: nada cuenta como arriba sin una respuesta 2xx, y un turno no se guarda dos veces', async () => {
  const add = (target, status, ok, at = 'now()') =>
    q(`insert into uptime_probes (target, checked_at, http_status, ok) values ($1, ${at}, $2, $3)`, [target, status, ok]);
  for (const status of [null, 500, 304]) await expectError(() => add('/es', status, true), 'uptime_probes_ok_needs_response');
  await expectError(() => add('/otra', 200, true), 'uptime_probes_target_known');
  await expectError(() => add('/es', 42, false), 'uptime_probes_http_status_range');
  await add('/es', null, false, `timestamptz '2027-01-05 12:00:00+00'`); // caída sin respuesta: sí se guarda
  await expectError(() => add('/es', 200, true, `timestamptz '2027-01-05 12:00:00+00'`), 'uptime_probes_once');
  await q(`delete from uptime_probes`);
});

test('0002: uptime_daily cuenta lo que falta como sin dato, también días y destinos sin ninguna fila', async () => {
  assert.deepEqual((await q(`select * from uptime_daily`)).rows, [], 'sin mediciones no hay días');

  // Hace 3 días (hora de CDMX): /status completo con una caída; /sponsor con un hueco de 10 turnos; /es sin nada.
  const inicio = `(date_trunc('day', now() at time zone 'America/Mexico_City') - interval '3 days') at time zone 'America/Mexico_City'`;
  const serie = (target, desde) =>
    q(
      `insert into uptime_probes (target, checked_at, http_status, ok)
       select $1, ${inicio} + n * interval '5 minutes' + interval '3 seconds', case when n = 100 then 503 else 200 end, n <> 100
       from generate_series($2::int, 287) n`,
      [target, desde],
    );
  await serie('/api/v1/status', 0);
  await serie('/api/v1/sponsor', 10);
  // Segunda medición en el turno 5, fallida: el turno pasa a caída y no suma otra corrida.
  await q(
    `insert into uptime_probes (target, checked_at, http_status, ok) values ('/api/v1/status', ${inicio} + interval '25 minutes 40 seconds', null, false)`,
  );

  const dia = async (hace, target) => {
    const r = await one(
      `select expected, runs, up, down, missing, uptime_pct::float8 as pct from uptime_daily
       where target = $1 and day = (now() at time zone 'America/Mexico_City')::date - $2::int`,
      [target, hace],
    );
    return r;
  };
  assert.deepEqual(await dia(3, '/api/v1/status'), { expected: 288, runs: 288, up: 286, down: 2, missing: 0, pct: 99.3 });
  assert.deepEqual(await dia(3, '/api/v1/sponsor'), { expected: 288, runs: 278, up: 277, down: 1, missing: 10, pct: 96.18 });
  const vacio = { expected: 288, runs: 0, up: 0, down: 0, missing: 288, pct: 0 };
  assert.deepEqual(await dia(3, '/es'), vacio);
  for (const t of DESTINOS) assert.deepEqual(await dia(2, t), vacio, 'un día sin corridas sale como sin dato');

  // Hoy: solo se esperan los turnos cerrados, y el que sigue abierto no cuenta todavía.
  await q(`insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now(), 200, true)`);
  const { rows } = await q(`select * from uptime_daily`);
  assert.equal(rows.length, 4 * 3, 'cuatro días por tres destinos, sin saltos');
  assert.ok(rows.every((r) => r.missing >= 0 && r.runs === r.up + r.down && r.runs + r.missing === r.expected && r.expected <= 288));
  assert.equal((await dia(0, '/es')).up, 0);
  await q(`delete from uptime_probes`);
});

// ---------------------------------------------------------------------
// 0003: roles de conexión, funciones entre apps, corridas, conciliación y límites
// ---------------------------------------------------------------------

/** Corre `fn` como si la conexión se hubiera abierto con ese rol (también cambia session_user, al revés que SET ROLE). */
async function asLogin(role, fn) {
  try {
    await db.exec(`set session authorization ${role}`);
    await fn();
  } finally {
    await db.exec('rollback').catch(() => {});
    await db.exec('set session authorization postgres'); // en PGlite, RESET SESSION AUTHORIZATION no regresa
    await q(`select set_config('app.actor', '', false)`);
    await ctx(S.appA, 'test');
  }
}
const names = async (sql, params) => (await q(sql, params)).rows.map((r) => Object.values(r).join(' '));
const issueKey = (over = {}) => {
  const k = { name: 'App de prueba', prefix: `mm_test_${randB32(10)}`, hash: randomBytes(32), scopes: ['ramps:read'], ttl: 30, ...over };
  return one(`select * from mongli_issue_key($1, $2, $3, $4, $5)`, [k.name, k.prefix, k.hash, k.scopes, k.ttl]);
};
/** Orden on-ramp llevada hasta `status`, con su hash si llega a completed. */
async function rampAt(status, over = {}) {
  const id = await insertRamp({ customer: await newCustomer(2), amount: 10000, ...over });
  for (const st of ['awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed']) {
    if (status === 'quote_created') break;
    await setRampStatus(id, st);
    if (st === status) break;
  }
  return one(`select id, app_id, status, stellar_tx_hash from ramp_orders where id = $1`, [id]);
}

test('0003 roles: mongli_api_login solo hereda de mongli_api, y mongli_worker no hereda de nadie', async () => {
  const { rows } = await q(
    `select rolname, rolcanlogin, rolinherit, rolpassword is null as sin_clave,
            rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication as poder
     from pg_authid where rolname in ('mongli_api_login', 'mongli_worker') order by 1`,
  );
  const esperado = { rolcanlogin: true, rolinherit: true, sin_clave: true, poder: false };
  assert.deepEqual(rows, [
    { rolname: 'mongli_api_login', ...esperado },
    { rolname: 'mongli_worker', ...esperado },
  ]);
  assert.deepEqual(
    await names(`select member::regrole::text, roleid::regrole::text, admin_option from pg_auth_members
                 where member in (select oid from pg_roles where rolname like 'mongli%')`),
    ['mongli_api_login mongli_api false'],
  );

  // La migración se detiene si alguien los creó antes con más permisos de la cuenta.
  const sql = readFileSync(path.join(migrationsDir, '0003_operacion.sql'), 'utf8');
  const roles = sql.match(/^do \$\$[^]*?^\$\$;$/m)[0];
  await db.exec(roles);
  for (const [dar, quitar, code] of [
    ['alter role mongli_worker bypassrls', 'alter role mongli_worker nobypassrls', 'role_too_powerful'],
    ['alter role mongli_api_login createrole', 'alter role mongli_api_login nocreaterole', 'role_too_powerful'],
    ['alter role mongli_worker superuser', 'alter role mongli_worker nosuperuser', 'role_too_powerful'],
    ['alter role mongli_worker createdb', 'alter role mongli_worker nocreatedb', 'role_too_powerful'],
    ['alter role mongli_worker replication', 'alter role mongli_worker noreplication', 'role_too_powerful'],
    ['alter role mongli_api bypassrls', 'alter role mongli_api nobypassrls', 'role_too_powerful'],
    ['grant mongli_api to mongli_worker', 'revoke mongli_api from mongli_worker', 'role_too_powerful'],
    ['grant pg_read_all_data to mongli_api', 'revoke pg_read_all_data from mongli_api', 'role_too_powerful'],
    ['grant pg_read_all_data to mongli_api_login', 'revoke pg_read_all_data from mongli_api_login', 'role_too_powerful'],
    ['grant mongli_api to mongli_api_login with admin option', 'revoke admin option for mongli_api from mongli_api_login', 'role_too_powerful'],
    ['revoke mongli_api from mongli_api_login', 'grant mongli_api to mongli_api_login', 'role_missing_membership'],
  ]) {
    await db.exec(dar);
    try {
      await expectError(() => db.exec(roles), code, `(${dar}) `);
    } finally {
      await db.exec(quitar);
    }
  }
  await db.exec(roles);
});

test('0003 mongli_api_login: `set local role mongli_api` por transacción funciona y no abre ninguna otra puerta', async () => {
  const quien = () => one(`select session_user::text as entro, current_user::text as actua`);
  await asLogin('mongli_api_login', async () => {
    for (const bajar of [true, false]) {
      await db.exec('begin');
      if (bajar) await db.exec('set local role mongli_api');
      await q(`select set_config('app.current_app_id', $1, true), set_config('app.current_mode', 'test', true)`, [S.appA]);
      const vistas = await q(`select distinct app_id from customers`);
      assert.deepEqual(vistas.rows, [{ app_id: S.appA }]);
      assert.deepEqual(await quien(), { entro: 'mongli_api_login', actua: bajar ? 'mongli_api' : 'mongli_api_login' });
      // Un RESET ROLE inyectado no da nada más que la propia conexión.
      await db.exec('reset role');
      assert.deepEqual((await q(`select distinct app_id from customers`)).rows, [{ app_id: S.appA }]);
      await db.exec('commit');
      assert.deepEqual(await quien(), { entro: 'mongli_api_login', actua: 'mongli_api_login' });
    }
    // Lo que se fijó con `true` no sobrevive a la transacción: la siguiente petición no hereda la app.
    await ctx(null, null);
    assert.equal((await q(`select id from customers`)).rows.length, 0);
    for (const rol of ['postgres', 'mongli_worker', 'anon', 'authenticated']) {
      await expectError(() => db.exec(`set role ${rol}`), 'permission denied to set role', `(${rol}) `);
    }
    await expectError(() => db.exec(`alter role mongli_api_login bypassrls`), 'permission denied');
    await expectError(() => db.exec(`alter table customers disable row level security`), 'must be owner');
  });
});

test('0003 mongli_auth_key: devuelve app, modo, scopes y estado, y nada si el hash no existe', async () => {
  const hash = randomBytes(32);
  const key = await issueKey({ hash, scopes: ['ramps:read', 'ramps:write'], prefix: 'mm_test_AuthKey001' });
  const auth = async (h = hash) => (await q(`select * from mongli_auth_key($1)`, [h])).rows;
  const state = async (h) => (await auth(h))[0].state;

  await asLogin('mongli_api_login', async () => {
    await ctx(null, null); // al autenticar todavía no se sabe de qué app es
    assert.deepEqual(await auth(), [
      { key_id: key.key_id, app_id: key.app_id, mode: 'test', prefix: 'mm_test_AuthKey001', scopes: ['ramps:read', 'ramps:write'], state: 'active' },
    ]);
    assert.deepEqual(await auth(randomBytes(32)), []);
    assert.deepEqual(await auth(null), []);
    assert.equal((await q(`select id from api_keys`)).rows.length, 0, 'la tabla sigue cerrada sin contexto');
  });

  for (const status of ['suspended', 'closed']) {
    await q(`update apps set status = $2 where id = $1`, [key.app_id, status]);
    assert.equal(await state(), `app_${status}`);
  }
  await q(`update apps set status = 'active' where id = $1`, [key.app_id]);

  // Vencida, y vencida y además revocada: revoked manda.
  const corta = randomBytes(32);
  const { key_id: cortaId } = await issueKey({ hash: corta });
  await q(`update api_keys set expires_at = created_at + interval '1 microsecond' where id = $1`, [cortaId]);
  await sleep(5); // el reloj de PGlite avanza de milisegundo en milisegundo
  assert.equal(await state(corta), 'expired');
  await q(`update api_keys set revoked_at = now() where id = $1`, [cortaId]);
  assert.equal(await state(corta), 'revoked');

  // Una llave live deja de servir si a la app se le quita el modo live.
  const live = randomBytes(32);
  await q(`update apps set live_enabled = true where id = $1`, [key.app_id]);
  await q(`insert into api_keys (app_id, mode, prefix, key_hash, scopes) values ($1, 'live', $2, $3, '{*}')`, [
    key.app_id, `mm_live_${randB32(10)}`, live,
  ]);
  assert.equal(await state(live), 'active');
  await q(`update apps set live_enabled = false where id = $1`, [key.app_id]);
  assert.equal(await state(live), 'live_disabled');
  assert.equal(await state(), 'active');
});

test('0003 mongli_issue_key: crea app y llave de prueba en un solo paso, con vencimiento y bitácora', async () => {
  const apps = async () => (await one(`select count(*)::int as n from apps`)).n;
  let key;
  await asLogin('mongli_api_login', async () => {
    await expectError(() => q(`insert into apps (slug, name) values ('directa', 'Directa')`), 'permission denied', '(directo) ');
    await ctx(null, null);
    await q(`select set_config('app.actor', 'keys:create', false)`);
    key = await issueKey({ name: 'Tienda de Ana', prefix: 'mm_test_Tienda0001' });
    // Con el contexto de la app nueva la API trabaja en ella como en cualquier otra.
    await ctx(key.app_id, 'test');
    await q(`insert into customers (app_id, mode, external_id) values ($1, 'test', 'primero')`, [key.app_id]);
    assert.deepEqual(await names(`select name from apps`), ['Tienda de Ana']);
  });
  const app = await one(`select slug, status, live_enabled from apps where id = $1`, [key.app_id]);
  assert.deepEqual(app, { slug: `app-${key.app_id.replaceAll('-', '')}`, status: 'active', live_enabled: false });
  const row = await one(
    `select mode, round(extract(epoch from expires_at - created_at) / 86400)::int as dias, octet_length(key_hash) as bytes from api_keys where id = $1`,
    [key.key_id],
  );
  assert.deepEqual(row, { mode: 'test', dias: 30, bytes: 32 });
  assert.deepEqual(await names(`select action, actor from audit_log where app_id = $1 order by seq`, [key.app_id]), [
    'app.created keys:create', 'api_key.created keys:create', 'customer.created keys:create',
  ]);

  // Si la llave no pasa, tampoco queda una app sin llave.
  const antes = await apps();
  const casos = [
    [{ ttl: 0 }, 'api_key_ttl_invalid'],
    [{ ttl: 91 }, 'api_key_ttl_invalid'],
    [{ ttl: null }, 'api_key_ttl_invalid'],
    [{ prefix: 'mm_live_Ab12Cd34' }, 'api_keys_prefix_matches_mode'],
    [{ prefix: 'mm_test_Tienda0001' }, 'api_keys_prefix_key'],
    [{ prefix: null }, 'prefix'],
    [{ hash: Buffer.from('sk_test_en_claro') }, 'api_keys_hash_sha256'],
    [{ scopes: ['admin'] }, 'api_keys_scopes_valid'],
    [{ scopes: [] }, 'api_keys_scopes_valid'],
    [{ name: '  ' }, 'apps_name_check'],
  ];
  for (const [over, code] of casos) await expectError(() => issueKey(over), code, `(${JSON.stringify(over)}) `);
  assert.equal(await apps(), antes);
});

test('0003 mongli_order_by_provider_ref: encuentra la orden de cualquier app, y la API sigue sin poder leerla', async () => {
  await ctx(S.appB, 'test');
  const id = await insertRamp({ app: S.appB, customer: S.cusB, amount: 10000, provider: 'sandbox' });
  await q(`update ramp_orders set provider_ref = 'ref-de-b' where id = $1`, [id]);
  await asLogin('mongli_api_login', async () => {
    await ctx(S.appA, 'test');
    const buscar = async (p, r) => (await q(`select * from mongli_order_by_provider_ref($1, $2)`, [p, r])).rows;
    assert.deepEqual(await buscar('sandbox', 'ref-de-b'), [{ order_id: id, app_id: S.appB, mode: 'test' }]);
    assert.deepEqual(await buscar('etherfuse', 'ref-de-b'), [], 'el mismo id en otro proveedor es otra orden');
    assert.deepEqual(await buscar('sandbox', null), []);
    assert.equal((await q(`select id from ramp_orders where id = $1`, [id])).rows.length, 0);
    assert.equal((await q(`update ramp_orders set provider_status = 'x' where id = $1 returning id`, [id])).rows.length, 0);
    await ctx(S.appB, 'test');
    assert.equal((await q(`select id from ramp_orders where id = $1`, [id])).rows.length, 1);
  });
});

test('0003 mongli_pending_orders_count: cuenta las que esperan depósito en todas las apps, sin vencidas ni live', async () => {
  const contar = async (p) => Number((await one(p ? `select mongli_pending_orders_count($1) as n` : `select mongli_pending_orders_count() as n`, p ? [p] : [])).n);
  const [total, sandbox] = [await contar(), await contar('sandbox')];
  await rampAt('quote_created');
  await rampAt('awaiting_deposit', { provider: 'sandbox' });
  await insertRamp({ app: S.appB, customer: await newCustomer(1, S.appB), amount: 10000 });
  assert.equal(await contar(), total + 3);
  assert.equal(await contar('sandbox'), sandbox + 1);

  await rampAt('deposit_received');
  const vencida = await rampAt('awaiting_deposit');
  await db.exec(`set session_replication_role = replica`);
  await q(`update ramp_orders set created_at = created_at - interval '2 hours', quote_expires_at = quote_expires_at - interval '2 hours' where id = $1`, [vencida.id]);
  await db.exec(`set session_replication_role = origin`);
  await insertRamp({ app: S.appB, customer: await newCustomer(3, S.appB, 'live'), amount: 10000, mode: 'live' });
  assert.equal(await contar(), total + 3);

  await asLogin('mongli_api_login', async () => {
    await ctx(S.appA, 'test');
    assert.equal(await contar(), total + 3, 'la API recibe el número de todas las apps');
    assert.ok((await q(`select distinct app_id from ramp_orders`)).rows.every((r) => r.app_id === S.appA));
  });
});

test('0003 anon y authenticated: ningún permiso sobre ninguna tabla, vista, secuencia o función de public', async () => {
  const abiertos = () =>
    names(`
      with roles as (select unnest(array['anon', 'authenticated']) as r)
      select r, c.relname::text as objeto from roles, pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and (has_table_privilege(r, c.oid, 'select, insert, update, delete, truncate, references, trigger')
             or has_any_column_privilege(r, c.oid, 'select, insert, update, references'))
      union all
      select r, c.relname::text from roles, pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'S' and has_sequence_privilege(r, c.oid, 'usage, select, update')
      union all
      select r, p.proname::text from roles, pg_proc p
      where p.pronamespace = 'public'::regnamespace and has_function_privilege(r, p.oid, 'execute')
      order by 1, 2`);
  assert.deepEqual(await abiertos(), []);
  // La prueba sí ve un permiso olvidado, también si es de una sola columna o de PUBLIC.
  try {
    await db.exec(`grant select (job) on cron_runs to anon; grant usage on sequence recon_runs_id_seq to authenticated;
                   grant execute on function mongli_pending_orders_count(text) to public`);
    assert.deepEqual(await abiertos(), [
      'anon cron_runs', 'anon mongli_pending_orders_count', 'authenticated mongli_pending_orders_count', 'authenticated recon_runs_id_seq',
    ]);
  } finally {
    await db.exec(`revoke select (job) on cron_runs from anon; revoke usage on sequence recon_runs_id_seq from authenticated;
                   revoke execute on function mongli_pending_orders_count(text) from public`);
  }
  assert.deepEqual(await abiertos(), []);
  assert.deepEqual(
    await names(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
                 and not coalesce(proconfig, '{}') @> array['search_path=public, pg_temp']`),
    [],
    'toda SECURITY DEFINER lleva search_path fijo',
  );
  // Una tabla sin RLS solo puede ser un catálogo de solo lectura.
  assert.deepEqual(
    await names(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity order by 1`),
    ['kyc_level_limits', 'status_transitions'],
  );
});

test('0003 mongli_worker: ve las órdenes de prueba de todas las apps y no puede escribir fuera de sus tablas', async () => {
  // Listas cerradas de lo que puede leer y escribir, columna por columna (* = la tabla entera).
  const lee = await names(`
    select c.relname::text, case when has_table_privilege('mongli_worker', c.oid, 'select') then '*' else (
             select string_agg(t.attname::text, ',' order by t.attnum) from pg_attribute t
             where t.attrelid = c.oid and t.attnum > 0 and not t.attisdropped and has_column_privilege('mongli_worker', c.oid, t.attnum, 'select')) end
    from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v') and has_any_column_privilege('mongli_worker', c.oid, 'select')
    order by 1`);
  assert.deepEqual(lee, [
    'cron_runs *',
    'ledger_entries transaction_id,app_id,mode,asset_code,signed_amount',
    'ramp_orders id,app_id,mode,direction,status,fiat_amount_minor,crypto_asset,crypto_amount_minor,destination_address,provider,provider_ref,provider_status,stellar_tx_hash,quote_expires_at,failure_code,created_at,completed_at',
    'recon_items *',
    'recon_runs *',
    'status_transitions *',
    'webhook_deliveries *',
    'webhook_endpoints id,app_id,mode,url,vault_secret_id,status',
  ]);
  // Y solo en modo test: aquí se revisa la política misma, haya o no filas live en cada tabla.
  const soloTest = "(mode = 'test'::app_mode)";
  assert.deepEqual(
    (
      await q(`select tablename::text as t, cmd, qual, with_check from pg_policies
               where schemaname = 'public' and roles && '{mongli_worker,public}'::name[]
                 and tablename in ('ramp_orders', 'ledger_entries', 'webhook_endpoints', 'webhook_deliveries') order by 1, 2`)
    ).rows,
    [
      { t: 'ledger_entries', cmd: 'SELECT', qual: soloTest, with_check: null },
      { t: 'ramp_orders', cmd: 'SELECT', qual: soloTest, with_check: null },
      { t: 'webhook_deliveries', cmd: 'SELECT', qual: soloTest, with_check: null },
      { t: 'webhook_deliveries', cmd: 'UPDATE', qual: soloTest, with_check: soloTest },
      { t: 'webhook_endpoints', cmd: 'SELECT', qual: soloTest, with_check: null },
    ],
  );
  const escribe = await names(`
    select a.privilege_type, c.relname::text, string_agg(t.attname::text, ',' order by t.attnum)
    from pg_class c join pg_attribute t on t.attrelid = c.oid and t.attnum > 0 and not t.attisdropped
    cross join (values ('INSERT'), ('UPDATE')) a (privilege_type)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v')
      and has_column_privilege('mongli_worker', c.oid, t.attnum, a.privilege_type)
    group by 1, 2 order by 1, 2`);
  assert.deepEqual(escribe, [
    'INSERT cron_runs job',
    'INSERT recon_items run_id,order_id,order_status,result,mismatches,tx_hash,horizon',
    'INSERT recon_runs orders_since',
    'UPDATE cron_runs status,processed,error_code,detail',
    'UPDATE recon_runs status,error_code',
    'UPDATE webhook_deliveries status,attempts,next_attempt_at,last_attempt_at,last_response_code,last_error,delivered_at',
  ]);
  assert.deepEqual(
    await names(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v')
                 and has_table_privilege('mongli_worker', oid, 'delete, truncate, trigger')`),
    [],
  );
  assert.deepEqual(
    await names(`select proname from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('mongli_worker', oid, 'execute')`),
    [],
  );

  const a = await rampAt('quote_created');
  const b = await one(`select id from ramp_orders where app_id = $1 and mode = 'test' limit 1`, [S.appB]);
  const live = await one(`select id from ramp_orders where app_id = $1 and mode = 'live' limit 1`, [S.appB]);
  assert.ok(b && live, 'hay órdenes de B en test y en live');
  await asLogin('mongli_worker', async () => {
    const ve = async (id) => (await q(`select id from ramp_orders where id = $1`, [id])).rows.length;
    // Ni fijando el contexto de la app aparecen las live: las políticas de la API no le aplican.
    for (const [app, mode] of [[null, null], [S.appB, 'live'], [S.appB, null]]) {
      await ctx(app, mode);
      assert.deepEqual([await ve(a.id), await ve(b.id), await ve(live.id)], [1, 1, 0]);
    }
    assert.equal((await q(`select id from webhook_deliveries where mode = 'live'`)).rows.length, 0);
    assert.ok((await q(`select transaction_id from ledger_entries`)).rows.length > 0);
    assert.equal((await q(`select transaction_id from ledger_entries where mode = 'live'`)).rows.length, 0);
    for (const sql of [
      `select payout_clabe from ramp_orders`,
      `select customer_id from ramp_orders`,
      `select * from customers`,
      `select * from api_keys`,
      `select * from apps`,
      `select * from audit_log`,
      `select * from idempotency_keys`,
      `select * from sponsor_usage`,
      `update ramp_orders set status = 'completed'`,
      `insert into ledger_entries default values`,
      `insert into uptime_probes (target, checked_at, ok) values ('/es', now(), false)`,
      `update webhook_deliveries set payload = '{}'`,
      `update webhook_endpoints set url = 'https://otro.example.com/x'`,
      `delete from recon_items`,
      `select * from mongli_issue_key('x', 'x', 'x', '{}')`,
      `create table public.mia (x int)`,
    ]) {
      await expectError(() => q(sql), 'permission denied', `(${sql}) `);
    }
    for (const rol of ['postgres', 'mongli_api']) {
      await expectError(() => db.exec(`set role ${rol}`), 'permission denied to set role', `(${rol}) `);
    }
  });
});

test('0003 mongli_worker: reintenta entregas de webhook de cualquier app, con las reglas de siempre', async () => {
  await ctx(S.appB, 'test');
  const endpoint = await one(
    `insert into webhook_endpoints (app_id, mode, url, enabled_events, vault_secret_id) values ($1, 'test', 'https://hooks.example.com/b', '{*}', gen_random_uuid()) returning id`,
    [S.appB],
  );
  const { id } = await one(
    `insert into webhook_deliveries (app_id, mode, endpoint_id, event_id, event_type, payload)
     values ($1, 'test', $2, 'evt_worker0001', 'ramp.order.completed', '{}') returning id`,
    [S.appB, endpoint.id],
  );
  await asLogin('mongli_worker', async () => {
    await db.exec('begin');
    const tomada = await one(
      `select d.id, e.url from webhook_deliveries d join webhook_endpoints e on e.id = d.endpoint_id
       where d.status = 'pending' and d.id = $1 for update of d skip locked`,
      [id],
    );
    assert.equal(tomada.url, 'https://hooks.example.com/b');
    await q(`update webhook_deliveries set status = 'delivering' where id = $1`, [id]);
    await db.exec('commit');
    await expectError(() => q(`update webhook_deliveries set status = 'succeeded' where id = $1`, [id]), 'webhook_attempt_not_counted');
    await q(`update webhook_deliveries set status = 'pending', attempts = 1, last_response_code = 500 where id = $1`, [id]);
    const r = await one(`select status, attempts, next_attempt_at > now() as espera from webhook_deliveries where id = $1`, [id]);
    assert.deepEqual(r, { status: 'pending', attempts: 1, espera: true });
  });
});

test('0003 cron_runs: cada conexión abre y cierra solo sus corridas, y una cerrada ya no cambia', async () => {
  const abrir = async (job) => (await one(`insert into cron_runs (job) values ($1) returning id`, [job])).id;
  const cerrar = (id, status = 'ok', code = null) =>
    q(`update cron_runs set status = $2, error_code = $3, processed = 4 where id = $1 returning runner, status, finished_at >= started_at as orden`, [id, status, code]);
  let api;
  await asLogin('mongli_api_login', async () => {
    api = await abrir('avisos-reintentar');
    await expectError(() => q(`insert into cron_runs (job, runner) values ('conciliar', 'worker')`), 'permission denied', '(runner) ');
    await expectError(() => q(`update cron_runs set started_at = now() where id = $1`, [api]), 'permission denied', '(hora) ');
    await expectError(() => abrir('Nombre Libre'), 'cron_runs_job_format');
    await expectError(() => q(`delete from cron_runs`), 'permission denied');
    // Con SET LOCAL ROLE o sin él es la misma conexión: puede cerrar lo que abrió.
    await inTx(async () => {
      await db.exec('set local role mongli_api');
      await abrir('avisos-reintentar');
      await q(`update cron_runs set detail = '{"tomadas": 4}' where id = $1`, [api]);
    });
  });
  let ajena;
  await asLogin('mongli_worker', async () => {
    const mia = await abrir('conciliar');
    ajena = await abrir('conciliar');
    assert.equal((await cerrar(api)).rows.length, 0, 'no cierra la de la API');
    assert.equal((await q(`select status from cron_runs where id = $1`, [api])).rows[0].status, 'running', 'pero la ve');
    await expectError(() => cerrar(mia, 'failed'), 'cron_runs_failed_needs_code');
    await expectError(() => cerrar(mia, 'ok', 'horizon_timeout'), 'cron_runs_failed_needs_code');
    assert.deepEqual((await cerrar(mia, 'failed', 'horizon_timeout')).rows, [{ runner: 'worker', status: 'failed', orden: true }]);
    await expectError(() => cerrar(mia), 'run_closed');
  });
  await asLogin('mongli_api_login', async () => {
    assert.equal((await cerrar(ajena)).rows.length, 0, 'ni la API la del worker');
    assert.deepEqual((await cerrar(api)).rows, [{ runner: 'api', status: 'ok', orden: true }]);
    await expectError(() => q(`update cron_runs set status = 'running' where id = $1`, [api]), 'run_closed');
  });
});

test('0003 conciliación: solo cuadra lo que está probado, una completada siempre cuenta y nada se edita después', async () => {
  const pagada = await rampAt('completed');
  const enviando = await rampAt('sending');
  const abierta = await rampAt('awaiting_deposit');
  const live = await one(`select id from ramp_orders where mode = 'live' limit 1`);
  const HORIZON = { transaction: { successful: true }, operations: [] };

  await asLogin('mongli_worker', async () => {
    const run = (await one(`insert into recon_runs (orders_since) values (now() - interval '1 day') returning id`)).id;
    const item = (orden, over = {}) => {
      const i = { run, estado: orden.status, result: 'matched', faltas: [], hash: orden.stellar_tx_hash, horizon: HORIZON, ...over };
      return q(`insert into recon_items (run_id, order_id, order_status, result, mismatches, tx_hash, horizon) values ($1, $2, $3, $4, $5, $6, $7)`, [
        i.run, orden.id, i.estado, i.result, i.faltas, i.hash, i.horizon && JSON.stringify(i.horizon),
      ]);
    };
    const malos = [
      [pagada, { horizon: null }, 'recon_items_matched_is_proven'],
      [pagada, { horizon: {} }, 'recon_items_horizon_object'],
      [pagada, { faltas: ['amount'] }, 'recon_items_mismatch_says_why'],
      [pagada, { result: 'mismatch' }, 'recon_items_mismatch_says_why'],
      [pagada, { result: 'mismatch', faltas: ['otra'] }, 'recon_items_mismatches_known'],
      [pagada, { result: 'mismatch', faltas: [null] }, 'recon_items_mismatches_known'],
      [pagada, { result: 'out_of_scope' }, 'recon_items_completed_counts'],
      [pagada, { result: 'out_of_scope', estado: 'sending' }, 'recon_item_stale'],
      [pagada, { hash: txHash() }, 'recon_item_stale'],
      [pagada, { result: 'missing_hash', hash: null }, 'recon_item_stale'],
      [pagada, { result: 'not_found' }, 'recon_items_not_found'],
      [pagada, { result: 'mismatch', faltas: ['amount'], horizon: null }, 'recon_items_mismatch_is_proven'],
      [pagada, { result: 'missing_hash' }, 'recon_items_missing_hash'],
      [pagada, { result: 'todo_bien' }, 'recon_items_result_known'],
      [enviando, { result: 'not_found', hash: null, horizon: null }, 'recon_items_not_found'],
      [enviando, { estado: 'completed', hash: txHash() }, 'recon_item_stale'],
      [enviando, { hash: txHash() }, 'recon_items_matched_is_proven'],
      [live, { estado: 'quote_created', result: 'out_of_scope', hash: null, horizon: null }, 'recon_order_not_found'],
      [pagada, { run: 999999 }, 'run_closed'],
    ];
    for (const [orden, over, code] of malos) await expectError(() => item(orden, over), code, `(${JSON.stringify(over)}) `);

    await item(pagada);
    await item(enviando, { result: 'missing_hash', hash: null, horizon: null });
    await item(abierta, { result: 'out_of_scope', hash: null, horizon: null });
    await expectError(() => item(pagada), 'recon_items_pkey');
    await expectError(() => q(`update recon_runs set status = 'failed' where id = $1`, [run]), 'recon_runs_failed_needs_code');
    await q(`update recon_runs set status = 'ok' where id = $1`, [run]);
    await expectError(() => item(abierta), 'run_closed');
    await expectError(() => q(`update recon_runs set status = 'running' where id = $1`, [run]), 'run_closed');
    await expectError(() => q(`update recon_items set result = 'matched'`), 'permission denied');
  });
  // Ni el dueño edita o borra el resultado.
  await expectError(() => q(`update recon_items set checked_at = now()`), 'recon_append_only');
  await expectError(() => q(`delete from recon_items`), 'recon_append_only');
  await expectError(() => q(`truncate recon_items`), 'recon_append_only');
  await expectError(() => q(`truncate recon_runs cascade`), 'recon_append_only');
  const vacia = await one(`insert into recon_runs (orders_since) values (now()) returning id`);
  await expectError(() => q(`delete from recon_runs where id = $1`, [vacia.id]), 'recon_append_only');
  await asLogin('mongli_api_login', async () => {
    for (const t of ['recon_runs', 'recon_items']) await expectError(() => q(`select * from ${t}`), 'permission denied', `(${t}) `);
  });
});

test('0003 patrocinador: una sola política con los valores de sponsor.ts, y el uso cerrado hasta D2-02', async () => {
  const p = await one(`select * from sponsor_policy`);
  const ts = readFileSync(path.join(root, 'src', 'lib', 'server', 'sponsor.ts'), 'utf8');
  const enCodigo = (campo) => {
    const m = ts.match(new RegExp(`^ {4}${campo}: (?:BigInt\\(([\\d_]+)\\) \\* STROOPS_PER_XLM|([\\d_]+)),$`, 'm'));
    assert.ok(m, `sponsor.ts tiene ${campo}`);
    return m[1] ? Number(m[1].replaceAll('_', '')) * 1e7 : Number(m[2].replaceAll('_', ''));
  };
  for (const [columna, campo] of [
    ['max_fee_stroops', 'maxFeeStroops'],
    ['floor_stroops', 'floorStroops'],
    ['refill_below_stroops', 'refillBelowStroops'],
    ['per_wallet_per_day', 'perWalletPerDay'],
    ['per_ip_per_hour', 'perIpPerHour'],
    ['global_per_day', 'globalPerDay'],
  ]) {
    assert.equal(Number(p[columna]), enCodigo(campo), columna);
  }
  const copia = `insert into sponsor_policy (id, max_fee_stroops, floor_stroops, refill_below_stroops, per_wallet_per_day, per_ip_per_hour, global_per_day, deploys_per_day)
                 select $1, max_fee_stroops, floor_stroops, refill_below_stroops, per_wallet_per_day, per_ip_per_hour, global_per_day, deploys_per_day from sponsor_policy`;
  await expectError(() => q(copia, [true]), 'sponsor_policy_pkey');
  await expectError(() => q(copia, [false]), 'sponsor_policy_single_row');
  await expectError(() => q(`update sponsor_policy set floor_stroops = refill_below_stroops`), 'sponsor_policy_refill_above_floor');
  await expectError(() => q(`update sponsor_policy set deploys_per_day = global_per_day + 1`), 'sponsor_policy_deploys_within_global');

  await inTx(async () => {
    const usar = (bucket) => q(`insert into sponsor_usage (bucket, window_start) values ($1, now())`, [bucket]);
    for (const b of ['global', 'deploys', `wallet:${gAddress()}`, `ip:${sha('203.0.113.7').toString('hex')}`]) await usar(b);
  });
  for (const ip of ['ip:203.0.113.7', 'ip:2001:db8::1', 'ip:']) {
    await expectError(() => q(`insert into sponsor_usage (bucket, window_start) values ($1, now())`, [ip]), 'sponsor_usage_bucket_format', `(${ip}) `);
  }
  await asLogin('mongli_api_login', async () => {
    assert.equal((await q(`select global_per_day from sponsor_policy`)).rows.length, 1);
    await expectError(() => q(`update sponsor_policy set global_per_day = 1000000`), 'permission denied');
    await expectError(() => q(`select * from sponsor_usage`), 'permission denied');
  });
  await q(`delete from sponsor_usage`);
});

test('jobs/cron.sql: con pg_cron y pg_net simulados, mide, no inventa resultados y se puede repetir', async () => {
  const sql = readFileSync(path.join(root, 'supabase', 'jobs', 'cron.sql'), 'utf8');
  const extension = /^create extension .*;$/gim;
  assert.equal(sql.match(extension)?.length, 2, 'pg_cron y pg_net se crean aquí');
  assert.match(sql, /^create extension if not exists pg_net with schema extensions;$/m, 'pg_net no se registra en public');
  for (const f of S.migrations) {
    assert.doesNotMatch(readFileSync(path.join(migrationsDir, f), 'utf8'), extension, `${f} no debe crear extensiones`);
  }
  // Sustitutos con las mismas firmas y columnas que las extensiones reales. No salen a la red ni corren por reloj.
  await db.exec(`
    create schema cron;
    create table cron.job (jobid bigint generated always as identity, jobname text unique, schedule text, command text, active boolean default true);
    create table cron.job_run_details (jobid bigint, status text, end_time timestamptz);
    create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
      'insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
       on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid';
    create schema net;
    create table net.http_request_queue (id bigint generated always as identity, url text, params jsonb, headers jsonb, timeout_milliseconds int);
    create table net._http_response (id bigint, status_code int, content_type text, headers jsonb, content text, timed_out bool, error_msg text, created timestamptz not null default now());
    create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint
      language sql as 'insert into net.http_request_queue (url, params, headers, timeout_milliseconds) values ($1, $2, $3, $4) returning id';
    ${PG_NET_GRANTS}
  `);
  const aplicable = sql.replace(extension, '');
  await db.exec(aplicable);
  await db.exec(aplicable);
  const jobs = (await q(`select jobname, schedule, command from cron.job order by jobid`)).rows;
  assert.deepEqual(jobs.map((j) => [j.jobname, j.schedule]), [
    ['mongli-uptime-enviar', '*/5 * * * *'],
    ['mongli-uptime-recoger', '2-59/5 * * * *'],
    ['mongli-uptime-limpiar', '10 9 * * *'],
  ]);
  const [enviar, recoger, limpiar] = jobs.map((j) => () => q(j.command));

  // Una vuelta: envía y contesta cada destino con la respuesta que se indique (undefined = pg_net no dejó registro).
  const vuelta = async (respuestas) => {
    await q(`truncate net.http_request_queue`);
    await q(`delete from uptime_probes`);
    await enviar();
    const cola = (await q(`select * from net.http_request_queue order by id`)).rows;
    assert.deepEqual(cola.map((c) => c.url), DESTINOS.map((d) => `https://mongli-mou.vercel.app${d}`));
    assert.ok(cola.every((c) => c.timeout_milliseconds === 20_000 && /^\d+$/.test(c.params.sonda)));
    for (const [i, r] of respuestas.entries()) {
      if (!r) continue;
      await q(
        `insert into net._http_response (id, status_code, content, headers, timed_out, error_msg) values ($1, $2, $3, $4, $5, $6)`,
        [cola[i].id, r.status ?? null, r.body ?? null, JSON.stringify(r.headers ?? {}), r.timedOut ?? false, r.error ?? null],
      );
    }
    await recoger();
    const { rows } = await q(`select target, http_status, ok, latency_ms, detail from uptime_probes`);
    return Object.fromEntries(rows.map((r) => [r.target, r]));
  };

  const sano = await vuelta([
    { status: 200, body: '{"ok":true,"components":[{"id":"sponsor","ok":true}]}', headers: { 'x-vercel-cache': 'MISS' } },
    { status: 200, body: '{"available":true}' },
    { status: 200, body: '<!doctype html>' },
  ]);
  for (const d of DESTINOS) assert.equal(sano[d].ok, true, d);
  assert.deepEqual(sano['/api/v1/status'].detail, { cache: 'MISS' });
  assert.equal(sano['/es'].latency_ms, null, 'pg_net no mide el tiempo: no se inventa');
  await recoger();
  assert.equal((await one(`select count(*)::int n from uptime_probes`)).n, 3, 'recoger dos veces no duplica');

  const mal = await vuelta([
    { status: 200, body: '{"ok":false,"components":[{"id":"horizon_testnet","ok":false},{"id":"treasury","ok":true}]}' },
    { status: 503, body: '{"error":{"code":"not_configured"}}' },
    { timedOut: true, error: 'Timeout of 20000 ms reached' },
  ]);
  for (const d of DESTINOS) assert.equal(mal[d].ok, false, d);
  assert.deepEqual(mal['/api/v1/status'].detail, { failing: '["horizon_testnet"]' });
  assert.deepEqual(mal['/api/v1/sponsor'].detail, { code: 'not_configured' });
  assert.equal(mal['/es'].http_status, null);
  assert.equal(mal['/es'].detail.timed_out, true);

  // Cuerpo que no es JSON (caída, sin atorar a los demás) y una petición de la que pg_net no dejó registro (sin dato).
  const raro = await vuelta([{ status: 200, body: '<html>error' }, undefined, { status: 200, body: 'x' }]);
  assert.equal(raro['/api/v1/status'].ok, false);
  assert.equal(raro['/api/v1/sponsor'], undefined, 'sin registro no hay fila');
  assert.equal(raro['/es'].ok, true);
  assert.equal((await one(`select count(*)::int n from mongli_jobs.uptime_requests`)).n, 1);

  // Limpieza: fuera lo de más de 60 días y la espera de más de un día.
  await q(`update mongli_jobs.uptime_requests set requested_at = now() - interval '2 days'`);
  await q(`insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now() - interval '62 days', 200, true), ('/es', now() - interval '59 days', 200, true)`);
  await limpiar();
  assert.equal((await one(`select count(*)::int n from mongli_jobs.uptime_requests`)).n, 0);
  assert.equal((await one(`select count(*)::int n from uptime_probes where checked_at < now() - interval '1 day'`)).n, 1);

  for (const role of ['anon', 'authenticated', 'mongli_api']) {
    await asRole(role, async () => {
      await expectError(() => q(`select mongli_jobs.uptime_send()`), 'permission denied', `(${role}) `);
      await expectError(() => q(`select * from mongli_jobs.uptime_requests`), 'permission denied', `(${role}) `);
      await expectError(() => q(`select * from mongli_jobs.net_access()`), 'permission denied', `(${role}) `);
    });
  }
});

test('jobs/cron.sql: el hueco de permisos de pg_net existe, el revoke solo lo cierra el dueño y la comprobación lo dice', async () => {
  // Usa la base como la dejó la prueba anterior: cron.sql aplicado por el dueño de las tablas de net.
  const todo = async () => (await q(`select rol, tabla, lee, escribe, resultado from mongli_jobs.net_access()`)).rows;
  const acceso = async () => (await todo()).filter((f) => !f.tabla.endsWith('_seq'));
  const secuencias = async () => (await todo()).filter((f) => f.tabla.endsWith('_seq'));
  const TABLAS = ['net._http_response', 'net.http_request_queue'];
  const ROLES = ['mongli_api', 'mongli_api_login', 'mongli_worker'];
  const filas = (lee, escribe, resultado) =>
    ROLES.flatMap((rol) => TABLAS.map((tabla) => ({ rol, tabla, lee, escribe, resultado })));
  const CERRADO = filas(false, false, 'Cerrado: no puede leer ni escribir');
  const HUECO = filas(true, true, 'HUECO: todavía puede leer y escribir');
  assert.deepEqual(await acceso(), CERRADO, 'corrido por el dueño, el revoke sí cierra las tablas');
  await asRole('mongli_api', async () => {
    for (const t of TABLAS) await expectError(() => q(`select * from ${t}`), 'permission denied', `(${t}) `);
  });

  // En Supabase las tablas son de supabase_admin y el archivo lo corre postgres, que no es su dueño.
  const sql = readFileSync(path.join(root, 'supabase', 'jobs', 'cron.sql'), 'utf8');
  const intento = sql.match(/^do \$\$\nbegin\n {2}revoke all on all tables in schema net [^]*?^\$\$;$/m)?.[0];
  assert.ok(intento, 'cron.sql intenta quitar los permisos de PUBLIC');
  await db.exec(PG_NET_GRANTS);
  await db.exec(`create role postgres_sin_ser_dueno nologin`);
  await asRole('postgres_sin_ser_dueno', () => db.exec(intento)); // no falla…
  assert.deepEqual(await acceso(), HUECO, '…pero tampoco cierra nada, y la comprobación lo dice');

  // Lo que se puede hacer con el hueco: falsificar «arriba» y mandar peticiones a otra dirección.
  await q(`truncate net.http_request_queue, net._http_response, mongli_jobs.uptime_requests`);
  await q(`delete from uptime_probes`);
  await q(`select mongli_jobs.uptime_send()`);
  await asRole('mongli_api', async () => {
    await expectError(
      () => q(`insert into uptime_probes (target, checked_at, http_status, ok) values ('/es', now(), 200, true)`),
      'permission denied',
      '(directo) ',
    );
    await q(`insert into net._http_response (id, status_code, content) select id, 200, '{"ok":true,"available":true}' from net.http_request_queue`);
    await q(`insert into net.http_request_queue (url) values ('https://example.com/')`);
  });
  await q(`select mongli_jobs.uptime_collect()`);
  assert.equal((await one(`select count(*)::int n from uptime_probes where ok`)).n, 3, 'tres «arriba» sin ninguna respuesta real');

  // La comprobación distingue solo leer y solo escribir.
  await db.exec(`revoke insert, update, delete, truncate on all tables in schema net from public`);
  assert.deepEqual(await acceso(), filas(true, false, 'HUECO: todavía puede leer'));
  await db.exec(`revoke all on all tables in schema net from public; grant insert on all tables in schema net to public`);
  assert.deepEqual(await acceso(), filas(false, true, 'HUECO: todavía puede escribir'));
  await db.exec(`revoke all on all tables in schema net from public`);
  assert.deepEqual(await acceso(), CERRADO);

  // Con las tablas cerradas todavía quedan las secuencias: con setval la siguiente ronda reutiliza ids viejos.
  assert.ok((await secuencias()).length > 0, 'la comprobación incluye las secuencias de net');
  assert.ok((await secuencias()).every((f) => f.lee && f.escribe && f.resultado.startsWith('HUECO')), 'y dice que siguen abiertas');
  const SETVAL = `select setval('net.http_request_queue_id_seq', 1, false)`;
  await asRole('mongli_api', () => q(SETVAL)); // el hueco es real
  await db.exec(intento); // corrido por el dueño, el mismo bloque también las cierra
  assert.ok((await secuencias()).every((f) => f.resultado.startsWith('Cerrado')));
  await asRole('mongli_api', () => expectError(() => q(SETVAL), 'permission denied', '(setval) '));
  await q(`delete from uptime_probes`);
});

// ---------------------------------------------------------------------
// 0004: órdenes de prueba de la rampa e Idempotency-Key
// ---------------------------------------------------------------------

const TEST_RAMP = '00000000-0000-4000-8000-000000000001';
const publicId = () =>
  'onr_test_' + Array.from(randomBytes(12), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const insertTestRamp = async (over = {}) => {
  const row = {
    app_id: TEST_RAMP,
    mode: 'test',
    direction: 'on',
    fiat_amount_minor: 10000,
    crypto_asset: 'USDC',
    crypto_amount_minor: 50029225,
    destination_address: gAddress(),
    provider: 'etherfuse_sandbox',
    quote_expires_at: new Date(Date.now() + 25 * 60_000).toISOString(),
    public_id: publicId(),
    client_app: 'app_prueba01',
    quote: '{"amountOut": 5.0029225}',
    ...over,
  };
  const cols = Object.keys(row);
  const values = cols.map((_, i) => `$${i + 1}`).join(', ');
  return (await one(`insert into ramp_orders (${cols.join(', ')}) values (${values}) returning id`, Object.values(row))).id;
};

test('0004: una orden sin cliente solo cabe en test, y los topes KYC siguen para las que sí tienen', async () => {
  await ctx(TEST_RAMP, 'test');
  const id = await insertTestRamp({ fiat_amount_minor: 2000000 });
  for (const st of ['awaiting_deposit', 'expired', 'deposit_received', 'converting', 'sending']) {
    await q(`update ramp_orders set status = $2 where id = $1`, [id, st]);
  }
  await q(`update apps set live_enabled = true where id = $1`, [TEST_RAMP]);
  await expectError(() => insertTestRamp({ mode: 'live' }), 'ramp_orders_live_needs_customer');
  await q(`update apps set live_enabled = false where id = $1`, [TEST_RAMP]);
  await ctx(S.appA, 'test');
  await expectError(() => insertRamp({ customer: S.cus0 }), 'kyc_');
});

test('0004: el id público es único, y lo que vio el cliente no se cambia después', async () => {
  const same = publicId();
  const id = await insertTestRamp({ public_id: same });
  await expectError(() => insertTestRamp({ public_id: same }), 'ramp_orders_public_id_key');
  await expectError(() => insertTestRamp({ public_id: 'onr_live_abcdefghijkm' }), 'ramp_orders_public_id_format');
  await expectError(() => insertTestRamp({ quote: '[]' }), 'ramp_orders_quote_object');
  const changes = {
    public_id: publicId(),
    client_app: 'app_otra0001',
    webhook_url: 'https://hooks.ejemplo.mx/x',
    quote: '{"amountOut": 9}',
  };
  for (const [col, value] of Object.entries(changes)) {
    await expectError(() => q(`update ramp_orders set ${col} = $2 where id = $1`, [id, value]), 'ramp_order_immutable', `en ${col} `);
  }
});

test('0004: una Idempotency-Key terminada queda atada a su orden, con el rol de la API', async () => {
  await ctx(TEST_RAMP, 'test');
  await db.exec('set role mongli_api');
  const a = await insertTestRamp();
  const b = await insertTestRamp();
  const key = (
    await one(
      `insert into idempotency_keys (app_id, mode, key, request_method, request_path, request_hash)
       values ($1, 'test', 'ramp:llave-0004', 'POST', '/api/v1/ramp/orders', $2) returning id`,
      [TEST_RAMP, sha('cuerpo')],
    )
  ).id;
  const setOrder = (order) => q(`update idempotency_keys set ramp_order_id = $2 where id = $1`, [key, order]);
  const setBody = (body) => q(`update idempotency_keys set request_hash = $2 where id = $1`, [key, sha(body)]);
  await setOrder(a);
  await expectError(() => setBody('otro cuerpo'), 'idempotency_key_immutable', 'con una orden guardada ');
  await setOrder(null);
  await setBody('cuerpo corregido'); // sin orden ni respuesta todavía no pasó nada
  await setOrder(b);
  await q(`update idempotency_keys set response_code = 201 where id = $1`, [key]);
  await expectError(() => setOrder(a), 'idempotency_response_frozen');
  await expectError(() => setOrder(null), 'idempotency_response_frozen');
  await expectError(() => setBody('cuerpo'), 'idempotency_key_immutable', 'con respuesta ');
  await db.exec('reset role');
  await ctx(S.appA, 'test');
});

test('0005: un aviso de Etherfuse no se edita ni se borra, y solo su app lo ve', async () => {
  await ctx(TEST_RAMP, 'test');
  await db.exec('set role mongli_api');
  const order = await insertTestRamp();
  const event = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
  const insert = (over = {}) => {
    const row = {
      event_id: event,
      app_id: TEST_RAMP,
      mode: 'test',
      ramp_order_id: order,
      reported_status: 'funded',
      occurred_at: '2026-12-28T17:09:41Z',
      ...over,
    };
    const cols = Object.keys(row);
    const values = cols.map((_, i) => `$${i + 1}`).join(', ');
    return q(`insert into etherfuse_events (${cols.join(', ')}) values (${values})`, Object.values(row));
  };
  const set = (change) => q(`update etherfuse_events set ${change} where event_id = $1`, [event]);
  await insert();
  await expectError(() => insert(), 'etherfuse_events_pkey', 'con el mismo eventId ');
  await expectError(() => insert({ event_id: randomUUID(), ramp_order_id: randomUUID() }), 'code=23503', 'de una orden que no existe ');
  for (const change of [`reported_status = 'completed'`, 'occurred_at = now()', 'received_at = now()', 'event_id = gen_random_uuid()']) {
    await expectError(() => set(change), 'permission denied', `(${change}) `);
  }
  await expectError(() => q(`delete from etherfuse_events where event_id = $1`, [event]), 'permission denied');
  await expectError(() => set('confirmed_at = now()'), 'etherfuse_events_confirmed', 'sin el estado que se confirmó ');
  await set(`deliveries = deliveries + 1, confirmed_at = now(), confirmed_status = 'funded'`);
  await ctx(S.appA, 'test');
  assert.equal(Number((await one('select count(*) as n from etherfuse_events')).n), 0, 'otra app no lo ve');
  await db.exec('reset role');
  await expectError(() => insert({ event_id: randomUUID(), app_id: S.appA }), 'code=23503', 'con la orden de otra app ');
});

const eventId = () => `evt_${randomBytes(12).toString('hex')}`;
const insertOrderDelivery = async (order, over = {}) => {
  const row = { app_id: TEST_RAMP, mode: 'test', ramp_order_id: order, event_id: eventId(), event_type: 'ramp.order.completed', payload: '{}', ...over };
  const cols = Object.keys(row);
  const values = cols.map((_, i) => `$${i + 1}`).join(', ');
  return (await one(`insert into webhook_deliveries (${cols.join(', ')}) values (${values}) returning id`, Object.values(row))).id;
};

test('0006: cada aviso de una orden existe una vez, y no cambia de orden', async () => {
  await ctx(TEST_RAMP, 'test');
  await db.exec('set role mongli_api');
  const order = await insertTestRamp({ webhook_url: 'https://hooks.ejemplo.mx/m' });
  const other = await insertTestRamp();
  const id = await insertOrderDelivery(order);
  await expectError(() => insertOrderDelivery(order), 'webhook_deliveries_once_per_order');
  await insertOrderDelivery(order, { event_type: 'ramp.order.funded' });
  await expectError(() => insertOrderDelivery(null), 'webhook_deliveries_one_destination', 'sin destino ');
  await expectError(() => insertOrderDelivery(randomUUID()), 'code=23503', 'de una orden que no existe ');
  await expectError(() => q(`update webhook_deliveries set ramp_order_id = $2 where id = $1`, [id, other]), 'webhook_delivery_immutable');
  await db.exec('reset role');
  await ctx(S.appA, 'test');
  await expectError(() => insertOrderDelivery(other, { app_id: S.appA }), 'code=23503', 'con la orden de otra app ');
  const { id: endpoint } = await one(`select id from webhook_endpoints where app_id = $1 and mode = 'test' limit 1`, [S.appA]);
  await expectError(() => insertOrderDelivery(other, { endpoint_id: endpoint }), 'webhook_deliveries_one_destination', 'con dos destinos ');
});

test('0006: cada intento deja su renglón, que solo escribe el trigger y solo ve su app', async () => {
  await ctx(TEST_RAMP, 'test');
  await db.exec('set role mongli_api');
  const id = await insertOrderDelivery(await insertTestRamp({ webhook_url: 'https://hooks.ejemplo.mx/m' }));
  const set = (change) => q(`update webhook_deliveries set ${change} where id = $1`, [id]);
  await set(`status = 'delivering'`);
  await set(`status = 'pending', attempts = 1, last_response_code = 500, last_error = 'HTTP 500'`);
  await set('next_attempt_at = now()'); // reprogramar no es un intento
  await set(`status = 'delivering'`);
  await set(`status = 'succeeded', attempts = 2, last_response_code = 200, last_error = null`);
  const log = await q(`select attempt, response_code, error, finished_at >= started_at as ordered from webhook_attempts where delivery_id = $1 order by attempt`, [id]);
  assert.deepEqual(log.rows, [
    { attempt: 1, response_code: 500, error: 'HTTP 500', ordered: true },
    { attempt: 2, response_code: 200, error: null, ordered: true },
  ]);
  const forge = () => q(`insert into webhook_attempts (delivery_id, attempt, app_id, mode, started_at) values ($1, 3, $2, 'test', now())`, [id, TEST_RAMP]);
  const edit = () => q(`update webhook_attempts set response_code = 200 where delivery_id = $1`, [id]);
  await expectError(forge, 'permission denied');
  await expectError(edit, 'permission denied');
  await ctx(S.appA, 'test');
  assert.equal(Number((await one(`select count(*) as n from webhook_attempts where delivery_id = $1`, [id])).n), 0, 'otra app no lo ve');
  await db.exec('reset role');
  await ctx(TEST_RAMP, 'test');
  await expectError(edit, 'webhook_attempts_append_only', 'ni el dueño ');
  await ctx(S.appA, 'test');
});

// ---------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------

const started = Date.now();
let failed = 0;
try {
  await setup();
  console.log(`Migraciones aplicadas en PGlite (en memoria): ${S.migrations.join(', ')}\n`);
} catch (e) {
  console.error('No se pudo preparar la base:', e.message);
  process.exit(1);
}

for (const t of tests) {
  try {
    await t.fn();
    console.log(`  ok    ${t.name}`);
  } catch (e) {
    failed++;
    console.log(`  FALLA ${t.name}\n        ${e.message.split('\n').join('\n        ')}`);
    await db.exec('rollback').catch(() => {});
    await db.exec('reset role').catch(() => {});
  }
}

console.log(
  `\n${tests.length - failed}/${tests.length} pruebas pasaron en ${((Date.now() - started) / 1000).toFixed(1)} s.`,
);
await db.close();
process.exit(failed ? 1 : 0);
