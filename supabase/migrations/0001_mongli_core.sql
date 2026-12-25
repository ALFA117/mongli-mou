-- =====================================================================
-- Mongli.mou · 0001_mongli_core.sql
-- Núcleo de datos: apps (multi-tenant), llaves de API, clientes con KYC
-- por niveles, ledger de doble partida, idempotencia, órdenes de rampa
-- con máquina de estados, verificaciones, webhooks y bitácora de
-- auditoría encadenada (append-only).
--
-- Compatible con Supabase (Postgres 15+) y con PGlite (pruebas en
-- memoria: scripts/test-db.mjs). No usa extensiones: gen_random_uuid()
-- y sha256() son nativas desde Postgres 13 y 11.
--
-- Contexto por transacción (lo fija la API antes de cada consulta):
--   select set_config('app.current_app_id', '<uuid>', true),
--          set_config('app.current_mode',   'test'|'live', true),
--          set_config('app.actor',          'api_key:<prefijo>', true);
--
-- Errores de negocio: SQLSTATE P0001 y mensaje "codigo_snake: texto en
-- español". La API toma lo que va antes de ":" como error.code.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Tipos, dominios y funciones de apoyo
-- ---------------------------------------------------------------------

create type app_mode as enum ('test', 'live');

-- Dirección Stellar: G (cuenta), C (contrato) de 56 caracteres y
-- M (muxed) de 69. Es un subconjunto estricto de ^[GCM][A-Z2-7]{55,68}$.
-- El checksum CRC16 se valida en la API con StrKey de @stellar/stellar-sdk.
create domain stellar_address as text
  constraint stellar_address_format
  check (value ~ '^[GCM][A-Z2-7]{55,68}$' and value ~ '^([GC][A-Z2-7]{55}|M[A-Z2-7]{68})$');

create domain tx_hash as text
  constraint tx_hash_format check (value ~ '^[0-9a-f]{64}$');

-- CLABE: 18 dígitos y dígito verificador (pesos 3,7,1 módulo 10).
create function public.mongli_is_valid_clabe(c text)
returns boolean
language plpgsql
immutable
strict
set search_path = public, pg_temp
as $$
declare
  s int := 0;
  w int[] := array[3, 7, 1];
begin
  if c !~ '^[0-9]{18}$' then
    return false;
  end if;
  for i in 1..17 loop
    s := s + ((substr(c, i, 1)::int * w[((i - 1) % 3) + 1]) % 10);
  end loop;
  return ((10 - (s % 10)) % 10) = substr(c, 18, 1)::int;
end
$$;

create domain clabe as text
  constraint clabe_format check (value ~ '^[0-9]{18}$')
  constraint clabe_check_digit check (value !~ '^[0-9]{18}$' or public.mongli_is_valid_clabe(value));

-- URL de webhook segura (SSRF básico). HTTPS con nombre público; en test
-- también http://localhost y http://127.0.0.1. Rechaza userinfo, IPv6
-- literal, IPs privadas/reservadas y sus disfraces (entero, hex, octal,
-- menos de 4 octetos), nombres de una sola etiqueta y sufijos internos.
-- El despachador debe volver a validar la IP que resuelva el DNS.
create function public.mongli_is_safe_webhook_url(p_url text, p_mode app_mode)
returns boolean
language plpgsql
immutable
strict
set search_path = public, pg_temp
as $$
declare
  v_auth text;
  v_host text;
  v_port text;
  o      int[];
begin
  if length(p_url) > 2048 or p_url ~ '[[:space:][:cntrl:]]' then
    return false;
  end if;
  if p_mode = 'test' and p_url ~* '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?(/[^[:space:]]*)?$' then
    return true;
  end if;
  if p_url !~ '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$' then
    return false;
  end if;
  v_auth := substring(p_url from '^https://([^/?#]+)');
  if v_auth ~ '[][@\\]' then
    return false;                                   -- userinfo o IPv6 literal
  end if;
  v_port := substring(v_auth from ':([0-9]{1,5})$');
  if v_port is not null and v_port::int not between 1 and 65535 then
    return false;
  end if;
  v_host := lower(rtrim(regexp_replace(v_auth, ':[0-9]{1,5}$', ''), '.'));
  if v_host !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
    return false;                                   -- caracteres raros, puerto inválido o una sola etiqueta
  end if;
  if v_host ~ '(^|\.)(localhost|local|localdomain|internal|intranet|lan|home\.arpa|corp)$' then
    return false;
  end if;
  if v_host ~ '(^|\.)0x[0-9a-f]*(\.|$)' then
    return false;                                   -- octeto hexadecimal (0x7f.0.0.1)
  end if;
  if v_host ~ '\.[0-9]+$' then
    -- La última etiqueta es numérica: solo vale una IPv4 pública escrita con 4 octetos decimales.
    if v_host !~ '^([0-9]{1,3}\.){3}[0-9]{1,3}$' or v_host ~ '(^|\.)0[0-9]' then
      return false;
    end if;
    o := string_to_array(v_host, '.')::int[];
    if o[1] > 255 or o[2] > 255 or o[3] > 255 or o[4] > 255
       or o[1] in (0, 10, 127)
       or o[1] >= 224
       or (o[1] = 100 and o[2] between 64 and 127)
       or (o[1] = 169 and o[2] = 254)
       or (o[1] = 172 and o[2] between 16 and 31)
       or (o[1] = 192 and o[2] = 168)
       or (o[1] = 192 and o[2] = 0 and o[3] in (0, 2))
       or (o[1] = 198 and o[2] in (18, 19))
       or (o[1] = 198 and o[2] = 51 and o[3] = 100)
       or (o[1] = 203 and o[2] = 0 and o[3] = 113) then
      return false;
    end if;
  end if;
  return true;
end
$$;

-- Contexto de la petición (null si no está fijado).
create function public.mongli_current_app_id()
returns uuid
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(current_setting('app.current_app_id', true), '')::uuid
$$;

create function public.mongli_current_mode()
returns app_mode
language sql
stable
set search_path = public, pg_temp
as $$
  select nullif(current_setting('app.current_mode', true), '')::app_mode
$$;

create function public.mongli_current_actor()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(nullif(current_setting('app.actor', true), ''), session_user::text)
$$;

-- Formato de pesos para mensajes: 123456 -> "1,234.56 MXN".
create function public.mongli_fmt_mxn(minor bigint)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select to_char(minor / 100.0, 'FM999,999,999,999,990.00') || ' MXN'
$$;

-- Trigger genérico: tabla append-only o inmutable. tg_argv[0] = código.
create function public.mongli_forbid_mutation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  raise exception '%: la tabla % no permite % (es de solo agregar).',
    coalesce(tg_argv[0], 'immutable_row'), tg_table_name, tg_op
    using errcode = 'P0001';
end
$$;

-- Trigger genérico: updated_at.
create function public.mongli_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- 1. Catálogo de transiciones de estado (máquinas de estado en la base)
-- ---------------------------------------------------------------------

create table status_transitions (
  entity      text not null check (entity ~ '^[a-z_]+$'),
  from_status text not null,           -- '_start' = estado inicial permitido
  to_status   text not null,
  primary key (entity, from_status, to_status)
);
comment on table status_transitions is
  'Transiciones permitidas por entidad. from_status = _start marca los estados iniciales válidos.';

insert into status_transitions (entity, from_status, to_status) values
  -- Órdenes de rampa
  ('ramp_order', '_start',           'quote_created'),
  ('ramp_order', 'quote_created',    'awaiting_deposit'),
  ('ramp_order', 'quote_created',    'expired'),
  ('ramp_order', 'quote_created',    'failed'),
  ('ramp_order', 'awaiting_deposit', 'deposit_received'),
  ('ramp_order', 'awaiting_deposit', 'expired'),
  ('ramp_order', 'awaiting_deposit', 'failed'),
  ('ramp_order', 'expired',          'deposit_received'),   -- pago tardío: se acepta y luego se convierte o se devuelve
  ('ramp_order', 'deposit_received', 'converting'),
  ('ramp_order', 'deposit_received', 'refund_pending'),
  ('ramp_order', 'deposit_received', 'failed'),
  ('ramp_order', 'converting',       'sending'),
  ('ramp_order', 'converting',       'refund_pending'),
  ('ramp_order', 'converting',       'failed'),
  ('ramp_order', 'sending',          'completed'),
  ('ramp_order', 'sending',          'failed'),
  ('ramp_order', 'failed',           'refund_pending'),
  ('ramp_order', 'refund_pending',   'refunded'),
  -- Transacciones del ledger
  ('ledger_transaction', '_start',  'pending'),
  ('ledger_transaction', 'pending', 'posted'),
  ('ledger_transaction', 'pending', 'archived'),
  -- Entregas de webhooks
  ('webhook_delivery', '_start',     'pending'),
  ('webhook_delivery', 'pending',    'delivering'),
  ('webhook_delivery', 'pending',    'dead'),        -- endpoint deshabilitado
  ('webhook_delivery', 'delivering', 'succeeded'),
  ('webhook_delivery', 'delivering', 'pending'),     -- reintento con backoff
  ('webhook_delivery', 'delivering', 'dead'),        -- intentos agotados
  ('webhook_delivery', 'dead',       'pending');     -- replay manual

create function public.mongli_enforce_transition()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_entity text := tg_argv[0];
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.status_transitions
      where entity = v_entity and from_status = '_start' and to_status = new.status
    ) then
      raise exception 'invalid_initial_status: % no puede nacer en el estado "%".', v_entity, new.status
        using errcode = 'P0001';
    end if;
  elsif new.status is distinct from old.status then
    if not exists (
      select 1 from public.status_transitions
      where entity = v_entity and from_status = old.status and to_status = new.status
    ) then
      raise exception 'illegal_transition: % no puede pasar de "%" a "%".', v_entity, old.status, new.status
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- 2. Apps (tenants) y llaves de API
-- ---------------------------------------------------------------------

create table apps (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique
               constraint apps_slug_format check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name         text not null check (length(btrim(name)) between 1 and 120),
  status       text not null default 'active' check (status in ('active', 'suspended', 'closed')),
  live_enabled boolean not null default false,   -- se enciende al cumplir el checklist de producción
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table apps is 'Cada app es un tenant ("tu propio Mongli"). Todo dato de negocio cuelga de app_id.';

create trigger trg_apps_updated_at before update on apps
  for each row execute function public.mongli_touch_updated_at();

-- Compuerta de operaciones nuevas: en live exige apps.live_enabled y, con
-- tg_argv[0] = 'strict', además que la app esté activa (una app suspendida
-- no abre rampas, pero sí puede registrar devoluciones en el ledger).
create function public.mongli_app_can_operate_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_live   boolean;
begin
  select status, live_enabled into v_status, v_live from public.apps where id = new.app_id;
  if not found then
    return new;   -- la llave foránea lo rechaza
  end if;
  if coalesce(tg_argv[0], '') = 'strict' and v_status <> 'active' then
    raise exception 'app_not_active: la app está "%" y no puede crear operaciones nuevas.', v_status
      using errcode = 'P0001';
  end if;
  if new.mode = 'live' and not v_live then
    raise exception 'live_mode_disabled: la app aún no tiene habilitado el modo live.'
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create table api_keys (
  id           uuid primary key default gen_random_uuid(),
  app_id       uuid not null references apps(id) on delete restrict,
  mode         app_mode not null,
  name         text not null default 'Llave principal' check (length(btrim(name)) between 1 and 80),
  prefix       text not null unique,           -- se muestra en el dashboard: mm_test_AbCd1234
  key_hash     bytea not null unique,          -- sha256 de la llave completa; la llave nunca se guarda
  scopes       text[] not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  constraint api_keys_prefix_matches_mode check (
    (mode = 'test' and prefix ~ '^mm_test_[A-Za-z0-9]{8,16}$')
    or (mode = 'live' and prefix ~ '^mm_live_[A-Za-z0-9]{8,16}$')
  ),
  constraint api_keys_hash_sha256 check (octet_length(key_hash) = 32),
  constraint api_keys_scopes_valid check (
    cardinality(scopes) >= 1
    and scopes <@ array[
      '*', 'verify:read', 'verify:write', 'quotes:read',
      'ramps:read', 'ramps:write', 'customers:read', 'customers:write',
      'ledger:read', 'ledger:write', 'webhooks:read', 'webhooks:write'
    ]::text[]
  ),
  constraint api_keys_expiry_after_creation check (expires_at is null or expires_at > created_at),
  constraint api_keys_revoked_after_creation check (revoked_at is null or revoked_at >= created_at),
  unique (id, app_id, mode)
);
create index api_keys_app_idx on api_keys (app_id, mode);
comment on table api_keys is 'Llaves de API: solo prefijo y hash. Una llave live exige apps.live_enabled.';

create function public.mongli_api_keys_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.mode = 'live' and not exists (
      select 1 from public.apps where id = new.app_id and live_enabled and status = 'active'
    ) then
      raise exception 'live_mode_disabled: la app aún no tiene habilitado el modo live.'
        using errcode = 'P0001';
    end if;
    if new.revoked_at is not null then
      raise exception 'api_key_invalid: una llave no puede crearse revocada.' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if (new.app_id, new.mode, new.prefix, new.key_hash, new.created_at)
     is distinct from (old.app_id, old.mode, old.prefix, old.key_hash, old.created_at) then
    raise exception 'api_key_immutable: app, modo, prefijo, hash y fecha de creación no se pueden cambiar.'
      using errcode = 'P0001';
  end if;
  if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
    raise exception 'api_key_revoked: una llave revocada no se puede reactivar ni modificar su revocación.'
      using errcode = 'P0001';
  end if;
  if old.revoked_at is not null and new.scopes is distinct from old.scopes then
    raise exception 'api_key_revoked: una llave revocada no se puede modificar.' using errcode = 'P0001';
  end if;
  -- La vigencia solo se acorta (null = sin vencimiento). Para seguir usando una llave vencida se crea otra.
  if old.expires_at is not null and (new.expires_at is null or new.expires_at > old.expires_at) then
    raise exception 'api_key_expiry_locked: la vigencia de una llave solo se puede acortar; crea una llave nueva.'
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger trg_api_keys_10_guard before insert or update on api_keys
  for each row execute function public.mongli_api_keys_guard();
create trigger trg_api_keys_no_delete before delete on api_keys
  for each row execute function public.mongli_forbid_mutation('api_key_no_delete');
create trigger trg_api_keys_no_truncate before truncate on api_keys
  for each statement execute function public.mongli_forbid_mutation('api_key_no_delete');

-- ---------------------------------------------------------------------
-- 3. KYC por niveles y clientes
-- ---------------------------------------------------------------------

create table kyc_level_limits (
  level                 smallint primary key check (level between 0 and 3),
  label                 text not null,
  max_single_mxn_minor  bigint not null check (max_single_mxn_minor >= 0),
  max_daily_mxn_minor   bigint not null check (max_daily_mxn_minor >= 0),
  max_monthly_mxn_minor bigint not null check (max_monthly_mxn_minor >= 0),
  constraint kyc_level_limits_ordered check (
    max_single_mxn_minor <= max_daily_mxn_minor and max_daily_mxn_minor <= max_monthly_mxn_minor
  )
);
comment on table kyc_level_limits is
  'Topes por nivel KYC en centavos de MXN. Valores iniciales = hipótesis de producto, no regulación confirmada.';

-- Hipótesis (ajustar con cumplimiento): 0 = solo correo, sin dinero.
insert into kyc_level_limits values
  (0, 'Correo verificado (sin operaciones de dinero)',            0,           0,           0),
  (1, 'Identidad básica (nombre, CURP, teléfono)',           200000,      500000,     1500000),
  (2, 'Identidad verificada (INE + selfie)',                1500000,     3000000,    10000000),
  (3, 'Expediente completo (comprobante de domicilio y origen de fondos)', 15000000, 30000000, 150000000);

-- Los topes deben crecer (o quedarse igual) al subir de nivel.
create function public.mongli_kyc_limits_monotonic()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.kyc_level_limits a
    join public.kyc_level_limits b on b.level = a.level + 1
    where b.max_single_mxn_minor < a.max_single_mxn_minor
       or b.max_daily_mxn_minor < a.max_daily_mxn_minor
       or b.max_monthly_mxn_minor < a.max_monthly_mxn_minor
  ) then
    raise exception 'kyc_limits_not_monotonic: los topes de un nivel no pueden ser menores que los del nivel anterior.'
      using errcode = 'P0001';
  end if;
  return null;
end
$$;

create trigger trg_kyc_level_limits_monotonic after insert or update on kyc_level_limits
  for each statement execute function public.mongli_kyc_limits_monotonic();

create table customers (
  id                      uuid primary key default gen_random_uuid(),
  app_id                  uuid not null references apps(id) on delete restrict,
  mode                    app_mode not null,
  external_id             text check (length(external_id) between 1 and 128),
  email                   text constraint customers_email_format
                          check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  phone                   text constraint customers_phone_e164 check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  stellar_address         stellar_address,
  kyc_level               smallint not null default 0
                          constraint customers_kyc_level_range check (kyc_level between 0 and 3)
                          references kyc_level_limits(level),
  kyc_verified_at         timestamptz,
  status                  text not null default 'active' check (status in ('active', 'blocked', 'closed')),
  -- Límites propios (opcionales) que el tenant puede fijar por debajo del tope de su nivel.
  daily_limit_mxn_minor   bigint check (daily_limit_mxn_minor >= 0),
  monthly_limit_mxn_minor bigint check (monthly_limit_mxn_minor >= 0),
  metadata                jsonb not null default '{}'::jsonb
                          check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 8192),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  constraint customers_kyc_verified_needs_level check (kyc_verified_at is null or kyc_level > 0),
  constraint customers_kyc_verified_required check (kyc_level < 2 or kyc_verified_at is not null),
  unique (app_id, mode, external_id),
  unique (id, app_id, mode)
);
create index customers_app_idx on customers (app_id, mode, created_at desc);
comment on table customers is 'Usuarios finales de cada app. La PII sensible (INE, CURP completo) vive en el proveedor KYC, no aquí.';

create function public.mongli_customers_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  lim public.kyc_level_limits%rowtype;
begin
  if tg_op = 'UPDATE' and (new.app_id, new.mode, new.created_at) is distinct from (old.app_id, old.mode, old.created_at) then
    raise exception 'customer_immutable: app, modo y fecha de creación del cliente no se pueden cambiar.'
      using errcode = 'P0001';
  end if;
  select * into lim from public.kyc_level_limits where level = new.kyc_level;
  if found then
    if new.daily_limit_mxn_minor is not null and new.daily_limit_mxn_minor > lim.max_daily_mxn_minor then
      raise exception 'kyc_limit_above_level: el límite diario (%) supera el tope del nivel % (%).',
        public.mongli_fmt_mxn(new.daily_limit_mxn_minor), new.kyc_level, public.mongli_fmt_mxn(lim.max_daily_mxn_minor)
        using errcode = 'P0001';
    end if;
    if new.monthly_limit_mxn_minor is not null and new.monthly_limit_mxn_minor > lim.max_monthly_mxn_minor then
      raise exception 'kyc_limit_above_level: el límite mensual (%) supera el tope del nivel % (%).',
        public.mongli_fmt_mxn(new.monthly_limit_mxn_minor), new.kyc_level, public.mongli_fmt_mxn(lim.max_monthly_mxn_minor)
        using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end
$$;

create trigger trg_customers_10_guard before insert or update on customers
  for each row execute function public.mongli_customers_guard();

-- ---------------------------------------------------------------------
-- 4. Ledger de doble partida
-- ---------------------------------------------------------------------

create table ledger_accounts (
  id             uuid primary key default gen_random_uuid(),
  app_id         uuid not null references apps(id) on delete restrict,
  mode           app_mode not null,
  code           text not null
                 constraint ledger_accounts_code_format
                 check (code ~ '^[a-z][a-z0-9_]*(:[A-Za-z0-9_.-]+)*$' and length(code) <= 128),
  name           text check (length(name) <= 120),
  asset_code     text not null constraint ledger_accounts_asset_format check (asset_code ~ '^[A-Z0-9]{1,12}$'),
  asset_scale    smallint not null check (asset_scale between 0 and 18),
  kind           text not null check (kind in ('asset', 'liability', 'equity', 'revenue', 'expense', 'clearing')),
  normal_balance text not null check (normal_balance in ('debit', 'credit')),
  allow_negative boolean not null default false,
  customer_id    uuid,
  created_at     timestamptz not null default now(),
  constraint ledger_accounts_normal_balance_matches_kind check (
    kind = 'clearing'
    or (kind in ('asset', 'expense') and normal_balance = 'debit')
    or (kind in ('liability', 'equity', 'revenue') and normal_balance = 'credit')
  ),
  -- Lo que se le debe a un cliente es pasivo y nunca queda negativo: una cuenta de cliente no puede
  -- ser clearing ni permitir negativos (si no, sería una forma de saltarse insufficient_funds).
  constraint ledger_accounts_customer_is_liability check (
    customer_id is null or (kind = 'liability' and not allow_negative)
  ),
  constraint ledger_accounts_known_scales check (
    (asset_code <> 'MXN' or asset_scale = 2)
    and (asset_code not in ('XLM', 'USDC') or asset_scale = 7)
  ),
  unique (app_id, mode, code),
  unique (id, app_id, mode),
  foreign key (customer_id, app_id, mode) references customers (id, app_id, mode)
);
comment on table ledger_accounts is
  'Plan de cuentas por app y modo. Las cuentas clearing deben volver a cero; las demás no pueden quedar negativas salvo allow_negative.';

create function public.mongli_ledger_accounts_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.app_id, new.mode, new.code, new.asset_code, new.asset_scale, new.kind, new.normal_balance, new.customer_id, new.created_at)
     is distinct from
     (old.app_id, old.mode, old.code, old.asset_code, old.asset_scale, old.kind, old.normal_balance, old.customer_id, old.created_at) then
    raise exception 'ledger_account_immutable: solo se pueden cambiar el nombre y allow_negative de una cuenta.'
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger trg_ledger_accounts_10_guard before update on ledger_accounts
  for each row execute function public.mongli_ledger_accounts_guard();

create table ledger_transactions (
  id              uuid primary key default gen_random_uuid(),
  app_id          uuid not null references apps(id) on delete restrict,
  mode            app_mode not null,
  status          text not null default 'pending' check (status in ('pending', 'posted', 'archived')),
  source_type     text not null check (source_type in ('onramp', 'offramp', 'payment', 'fee', 'refund', 'adjustment', 'transfer')),
  source_id       uuid,
  description     text check (length(description) <= 280),
  external_ref    text check (length(external_ref) <= 128),   -- clave de rastreo SPEI, hash Stellar, etc.
  reverses_id     uuid,
  idempotency_key text not null check (length(idempotency_key) between 8 and 255),
  request_hash    bytea check (request_hash is null or octet_length(request_hash) = 32),
  effective_at    timestamptz not null default now(),
  posted_at       timestamptz,
  created_at      timestamptz not null default now(),
  constraint ledger_transactions_posted_at check ((status = 'posted') = (posted_at is not null)),
  unique (app_id, mode, idempotency_key),
  unique (id, app_id, mode),
  foreign key (reverses_id, app_id, mode) references ledger_transactions (id, app_id, mode)
);
create index ledger_transactions_source_idx on ledger_transactions (app_id, mode, source_type, source_id);
-- Una transacción se revierte una sola vez (las reversas archivadas no cuentan).
create unique index ledger_transactions_reverses_once on ledger_transactions (reverses_id)
  where reverses_id is not null and status <> 'archived';

create table ledger_entries (
  id             bigint generated always as identity primary key,
  transaction_id uuid not null,
  account_id     uuid not null,
  app_id         uuid not null,
  mode           app_mode not null,
  direction      text not null constraint ledger_entries_direction check (direction in ('debit', 'credit')),
  amount         bigint not null constraint ledger_entries_amount_positive check (amount > 0),
  asset_code     text not null check (asset_code ~ '^[A-Z0-9]{1,12}$'),
  -- Signo derivado: débito +, crédito -. La suma por transacción y activo debe ser 0.
  signed_amount  bigint generated always as (case when direction = 'debit' then amount else -amount end) stored,
  created_at     timestamptz not null default now(),
  foreign key (transaction_id, app_id, mode) references ledger_transactions (id, app_id, mode),
  foreign key (account_id, app_id, mode) references ledger_accounts (id, app_id, mode)
);
create index ledger_entries_tx_idx on ledger_entries (transaction_id);
create index ledger_entries_account_idx on ledger_entries (account_id, id);
comment on table ledger_entries is
  'Asientos inmutables. Montos BIGINT en unidad mínima (centavos MXN, stroops para activos Stellar).';

-- Valida una transacción completa. SECURITY DEFINER para que el RLS no
-- pueda esconder asientos (por ejemplo, cambiando app.current_app_id
-- antes del COMMIT) y así engañar la revisión.
create function public.mongli_ledger_assert_transaction(p_tx uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status   text;
  v_reverses uuid;
  v_rev_st   text;
  v_count    int;
  r          record;
begin
  select status, reverses_id into v_status, v_reverses from public.ledger_transactions where id = p_tx;
  if not found then
    return;
  end if;

  select count(*) into v_count from public.ledger_entries where transaction_id = p_tx;
  if v_count < 2 then
    raise exception 'ledger_too_few_entries: la transacción % necesita al menos 2 asientos (tiene %).', p_tx, v_count
      using errcode = 'P0001';
  end if;

  for r in
    select asset_code, sum(signed_amount) as diff
    from public.ledger_entries
    where transaction_id = p_tx
    group by asset_code
    having sum(signed_amount) <> 0
  loop
    raise exception 'ledger_unbalanced: la transacción % no suma cero en % (diferencia de % unidades mínimas).',
      p_tx, r.asset_code, r.diff
      using errcode = 'P0001';
  end loop;

  if v_status = 'archived' then
    return;
  end if;

  -- Reversa: solo de una transacción posted, nunca de sí misma, y como espejo
  -- exacto (mismas cuentas y montos, dirección contraria). Una sola reversa
  -- viva por transacción (índice ledger_transactions_reverses_once).
  if v_reverses is not null then
    select status into v_rev_st from public.ledger_transactions where id = v_reverses;
    if v_reverses = p_tx or v_rev_st is distinct from 'posted' then
      raise exception 'ledger_reversal_invalid: solo se revierte una transacción registrada (posted) distinta de la reversa.'
        using errcode = 'P0001';
    end if;
    if exists (
      (select account_id, direction, sum(amount) from public.ledger_entries where transaction_id = v_reverses group by 1, 2
       except
       select account_id, case direction when 'debit' then 'credit' else 'debit' end, sum(amount)
       from public.ledger_entries where transaction_id = p_tx group by 1, 2)
      union all
      (select account_id, case direction when 'debit' then 'credit' else 'debit' end, sum(amount)
       from public.ledger_entries where transaction_id = p_tx group by 1, 2
       except
       select account_id, direction, sum(amount) from public.ledger_entries where transaction_id = v_reverses group by 1, 2)
    ) then
      raise exception 'ledger_reversal_mismatch: la reversa debe tener las mismas cuentas y montos que la original, en dirección contraria.'
        using errcode = 'P0001';
    end if;
  end if;

  -- Candado por cuenta (en orden de id para no interbloquear): dos transacciones
  -- concurrentes que sacan de la misma cuenta se revisan una después de la otra.
  -- Con READ COMMITTED (el modo por defecto) la segunda ya ve los asientos de la primera.
  perform 1
  from public.ledger_accounts
  where id in (select account_id from public.ledger_entries where transaction_id = p_tx)
    and not allow_negative
    and kind <> 'clearing'
  order by id
  for update;

  -- Saldo disponible (registrado + salidas pendientes) no negativo.
  for r in
    select a.code, a.asset_code, sum(x.norm) filter (
             where t.status = 'posted' or (t.status = 'pending' and x.norm < 0)
           ) as available
    from public.ledger_accounts a
    join public.ledger_entries e on e.account_id = a.id
    join public.ledger_transactions t on t.id = e.transaction_id and t.status <> 'archived'
    cross join lateral (
      select case when a.normal_balance = 'debit' then e.signed_amount else -e.signed_amount end as norm
    ) x
    where a.id in (select account_id from public.ledger_entries where transaction_id = p_tx)
      and not a.allow_negative
      and a.kind <> 'clearing'
    group by a.id, a.code, a.asset_code
    having coalesce(sum(x.norm) filter (
             where t.status = 'posted' or (t.status = 'pending' and x.norm < 0)
           ), 0) < 0
  loop
    raise exception 'insufficient_funds: la cuenta % quedaría con saldo % % (negativo).', r.code, r.available, r.asset_code
      using errcode = 'P0001';
  end loop;
end
$$;

create function public.mongli_ledger_entries_check_deferred()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.mongli_ledger_assert_transaction(new.transaction_id);
  return null;
end
$$;

create function public.mongli_ledger_transactions_check_deferred()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.mongli_ledger_assert_transaction(new.id);
  return null;
end
$$;

-- Partida doble: se revisa al hacer COMMIT, cuando ya están todos los asientos.
create constraint trigger trg_ledger_entries_balanced
  after insert on ledger_entries
  deferrable initially deferred
  for each row execute function public.mongli_ledger_entries_check_deferred();

create constraint trigger trg_ledger_transactions_balanced
  after insert or update on ledger_transactions
  deferrable initially deferred
  for each row execute function public.mongli_ledger_transactions_check_deferred();

create function public.mongli_ledger_transactions_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.app_id, new.mode, new.source_type, new.source_id, new.description, new.external_ref,
        new.reverses_id, new.idempotency_key, new.request_hash, new.effective_at, new.created_at)
       is distinct from
       (old.app_id, old.mode, old.source_type, old.source_id, old.description, old.external_ref,
        old.reverses_id, old.idempotency_key, old.request_hash, old.effective_at, old.created_at) then
      raise exception 'ledger_immutable: una transacción del ledger solo puede cambiar de estado (pending -> posted|archived).'
        using errcode = 'P0001';
    end if;
    if new.status = 'posted' and old.status <> 'posted' then
      new.posted_at := now();
    elsif new.posted_at is distinct from old.posted_at then
      raise exception 'ledger_immutable: posted_at no se puede editar.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end
$$;

create trigger trg_ledger_transactions_05_app before insert on ledger_transactions
  for each row execute function public.mongli_app_can_operate_guard('live_only');
create trigger trg_ledger_transactions_10_transition before insert or update on ledger_transactions
  for each row execute function public.mongli_enforce_transition('ledger_transaction');
create trigger trg_ledger_transactions_20_guard before insert or update on ledger_transactions
  for each row execute function public.mongli_ledger_transactions_guard();
create trigger trg_ledger_transactions_no_delete before delete on ledger_transactions
  for each row execute function public.mongli_forbid_mutation('ledger_immutable');
create trigger trg_ledger_transactions_no_truncate before truncate on ledger_transactions
  for each statement execute function public.mongli_forbid_mutation('ledger_immutable');

create function public.mongli_ledger_entries_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tx_status text;
  v_acc_asset text;
begin
  -- FOR SHARE: si otra conexión está registrando esta transacción, espera a su COMMIT y lee
  -- el estado final (sin candado leería "pending" y el asiento entraría a una ya registrada).
  select status into v_tx_status from public.ledger_transactions where id = new.transaction_id for share;
  if v_tx_status is distinct from 'pending' then
    raise exception 'ledger_tx_not_pending: solo se agregan asientos a transacciones en pending (la transacción está en %).',
      coalesce(v_tx_status, 'desconocido')
      using errcode = 'P0001';
  end if;
  select asset_code into v_acc_asset from public.ledger_accounts where id = new.account_id;
  if v_acc_asset is distinct from new.asset_code then
    raise exception 'ledger_asset_mismatch: el asiento es en % pero la cuenta es en %.', new.asset_code, coalesce(v_acc_asset, '?')
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger trg_ledger_entries_10_guard before insert on ledger_entries
  for each row execute function public.mongli_ledger_entries_guard();
create trigger trg_ledger_entries_immutable before update or delete on ledger_entries
  for each row execute function public.mongli_forbid_mutation('ledger_immutable');
create trigger trg_ledger_entries_no_truncate before truncate on ledger_entries
  for each statement execute function public.mongli_forbid_mutation('ledger_immutable');

-- Saldos derivados (con RLS del que consulta).
create view ledger_account_balances
with (security_invoker = true) as
select
  a.id   as account_id,
  a.app_id,
  a.mode,
  a.code,
  a.asset_code,
  a.asset_scale,
  a.kind,
  a.normal_balance,
  coalesce(sum(x.norm) filter (where t.status = 'posted'), 0)  as posted_balance,
  coalesce(sum(x.norm) filter (where t.status = 'pending'), 0) as pending_delta,
  coalesce(sum(x.norm) filter (where t.status = 'posted' or (t.status = 'pending' and x.norm < 0)), 0) as available_balance
from ledger_accounts a
left join ledger_entries e on e.account_id = a.id
left join ledger_transactions t on t.id = e.transaction_id and t.status <> 'archived'
left join lateral (
  select case
           when t.id is null then 0
           when a.normal_balance = 'debit' then e.signed_amount
           else -e.signed_amount
         end as norm
) x on true
group by a.id;

-- ---------------------------------------------------------------------
-- 5. Bitácora de auditoría (append-only, con cadena de hashes por app)
-- ---------------------------------------------------------------------

create table audit_log (
  id         bigint generated always as identity primary key,
  app_id     uuid references apps(id) on delete restrict,   -- null = evento del sistema
  seq        bigint not null check (seq > 0),
  mode       app_mode,
  actor      text not null check (length(actor) between 1 and 200),
  action     text not null constraint audit_log_action_format check (action ~ '^[a-z_]+(\.[a-z_]+)+$'),
  entity     text not null check (entity ~ '^[a-z_]+$'),
  entity_id  text check (length(entity_id) <= 128),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  prev_hash  bytea check (prev_hash is null or octet_length(prev_hash) = 32),
  hash       bytea not null check (octet_length(hash) = 32),
  created_at timestamptz not null default clock_timestamp(),
  constraint audit_log_seq_unique unique nulls not distinct (app_id, seq),
  constraint audit_log_chain_start check ((seq = 1) = (prev_hash is null))
);
create index audit_log_app_idx on audit_log (app_id, created_at desc);
comment on table audit_log is
  'Bitácora append-only. Cada fila encadena el hash de la anterior de su app; mongli_audit_verify() detecta alteraciones.';

create function public.mongli_audit_hash(
  p_prev bytea, p_seq bigint, p_app_id uuid, p_mode app_mode, p_actor text, p_action text,
  p_entity text, p_entity_id text, p_data jsonb, p_created_at timestamptz
)
returns bytea
language sql
stable
set search_path = public, pg_temp
as $$
  select sha256(
    coalesce(p_prev, ''::bytea) ||
    convert_to(concat_ws('|',
      p_seq::text,
      coalesce(p_app_id::text, '-'),
      coalesce(p_mode::text, '-'),
      p_actor, p_action, p_entity,
      coalesce(p_entity_id, '-'),
      p_data::text,
      to_char(p_created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US')
    ), 'UTF8')
  )
$$;

create function public.mongli_audit_log_chain()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_last record;
begin
  -- Serializa a los escritores de la misma app para que la cadena no se bifurque.
  perform pg_advisory_xact_lock(hashtextextended('mongli_audit:' || coalesce(new.app_id::text, 'system'), 0));

  select seq, hash into v_last
  from public.audit_log
  where app_id is not distinct from new.app_id
  order by seq desc
  limit 1;

  new.seq        := coalesce(v_last.seq, 0) + 1;
  new.prev_hash  := v_last.hash;
  new.created_at := clock_timestamp();
  new.actor      := public.mongli_current_actor();   -- siempre el del contexto: lo que mande quien inserta se ignora
  new.hash       := public.mongli_audit_hash(new.prev_hash, new.seq, new.app_id, new.mode, new.actor,
                                             new.action, new.entity, new.entity_id, new.data, new.created_at);
  return new;
end
$$;

create trigger trg_audit_log_10_chain before insert on audit_log
  for each row execute function public.mongli_audit_log_chain();
create trigger trg_audit_log_append_only before update or delete on audit_log
  for each row execute function public.mongli_forbid_mutation('audit_log_append_only');
create trigger trg_audit_log_no_truncate before truncate on audit_log
  for each statement execute function public.mongli_forbid_mutation('audit_log_append_only');

-- Recorre la cadena de una app (null = sistema). ok=false indica la
-- primera fila alterada, faltante o fuera de orden.
-- SECURITY DEFINER: la cadena de una app mezcla eventos de test y live, y
-- el RLS por modo escondería la mitad (falso "alterado"). Por eso solo se
-- verifica la app fijada en app.current_app_id (null = cadena del sistema).
create function public.mongli_audit_verify(p_app_id uuid)
returns table (ok boolean, checked bigint, first_bad_seq bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  r      record;
  v_prev bytea := null;
  v_n    bigint := 0;
begin
  if p_app_id is distinct from public.mongli_current_app_id() then
    raise exception 'forbidden_app: solo se puede verificar la bitácora de la app fijada en app.current_app_id.'
      using errcode = 'P0001';
  end if;
  for r in
    select * from public.audit_log where app_id is not distinct from p_app_id order by seq
  loop
    v_n := v_n + 1;
    if r.seq <> v_n
       or r.prev_hash is distinct from v_prev
       or r.hash <> public.mongli_audit_hash(v_prev, r.seq, r.app_id, r.mode, r.actor, r.action,
                                             r.entity, r.entity_id, r.data, r.created_at) then
      return query select false, v_n, r.seq;
      return;
    end if;
    v_prev := r.hash;
  end loop;
  return query select true, v_n, null::bigint;
end
$$;

create function public.mongli_audit_write(
  p_app_id uuid, p_mode app_mode, p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = public, pg_temp
as $$
  insert into public.audit_log (app_id, mode, actor, action, entity, entity_id, data)
  values (p_app_id, p_mode, public.mongli_current_actor(), p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb))
$$;

create function public.mongli_api_keys_audit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    perform public.mongli_audit_write(new.app_id, new.mode, 'api_key.created', 'api_key', new.id::text,
      jsonb_build_object('prefix', new.prefix, 'scopes', to_jsonb(new.scopes)));
  elsif new.revoked_at is not null and old.revoked_at is null then
    perform public.mongli_audit_write(new.app_id, new.mode, 'api_key.revoked', 'api_key', new.id::text,
      jsonb_build_object('prefix', new.prefix));
  elsif new.scopes is distinct from old.scopes then
    perform public.mongli_audit_write(new.app_id, new.mode, 'api_key.scopes_changed', 'api_key', new.id::text,
      jsonb_build_object('prefix', new.prefix, 'from', to_jsonb(old.scopes), 'to', to_jsonb(new.scopes)));
  end if;
  if tg_op = 'UPDATE' and new.expires_at is distinct from old.expires_at then
    perform public.mongli_audit_write(new.app_id, new.mode, 'api_key.expiry_changed', 'api_key', new.id::text,
      jsonb_build_object('prefix', new.prefix, 'from', old.expires_at, 'to', new.expires_at));
  end if;
  return null;
end
$$;

create trigger trg_api_keys_90_audit after insert or update on api_keys
  for each row execute function public.mongli_api_keys_audit();

-- Alta y cambios sensibles de un cliente (nivel KYC, estado y límites). Sin PII: solo el id.
create function public.mongli_customers_audit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    perform public.mongli_audit_write(new.app_id, new.mode, 'customer.created', 'customer', new.id::text,
      jsonb_build_object('kyc_level', new.kyc_level, 'kyc_verified_at', new.kyc_verified_at, 'status', new.status,
                         'daily_limit_mxn_minor', new.daily_limit_mxn_minor,
                         'monthly_limit_mxn_minor', new.monthly_limit_mxn_minor));
    return null;
  end if;
  if (new.kyc_level, new.kyc_verified_at) is distinct from (old.kyc_level, old.kyc_verified_at) then
    perform public.mongli_audit_write(new.app_id, new.mode, 'customer.kyc_changed', 'customer', new.id::text,
      jsonb_build_object('from', jsonb_build_object('kyc_level', old.kyc_level, 'kyc_verified_at', old.kyc_verified_at),
                         'to',   jsonb_build_object('kyc_level', new.kyc_level, 'kyc_verified_at', new.kyc_verified_at)));
  end if;
  if new.status is distinct from old.status then
    perform public.mongli_audit_write(new.app_id, new.mode, 'customer.status_changed', 'customer', new.id::text,
      jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if (new.daily_limit_mxn_minor, new.monthly_limit_mxn_minor)
     is distinct from (old.daily_limit_mxn_minor, old.monthly_limit_mxn_minor) then
    perform public.mongli_audit_write(new.app_id, new.mode, 'customer.limits_changed', 'customer', new.id::text,
      jsonb_build_object('from', jsonb_build_object('daily', old.daily_limit_mxn_minor, 'monthly', old.monthly_limit_mxn_minor),
                         'to',   jsonb_build_object('daily', new.daily_limit_mxn_minor, 'monthly', new.monthly_limit_mxn_minor)));
  end if;
  return null;
end
$$;

create trigger trg_customers_90_audit after insert or update on customers
  for each row execute function public.mongli_customers_audit();

-- Única puerta de entrada recomendada al ledger. Idempotente por
-- (app, modo, llave): repetir con el mismo cuerpo devuelve la misma
-- transacción; con otro cuerpo falla con idempotency_key_reused.
-- p_entries: [{"account": "<code>", "direction": "debit"|"credit", "amount": 12345}, ...]
create function public.mongli_post_ledger_transaction(
  p_idempotency_key text,
  p_source_type     text,
  p_entries         jsonb,
  p_description     text default null,
  p_source_id       uuid default null,
  p_external_ref    text default null,
  p_post            boolean default true
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_app   uuid := public.mongli_current_app_id();
  v_mode  app_mode := public.mongli_current_mode();
  v_hash  bytea;
  v_tx    uuid;
  v_prev  bytea;
  v_acc   record;
  e       jsonb;
begin
  if v_app is null or v_mode is null then
    raise exception 'app_context_missing: falta fijar app.current_app_id y app.current_mode.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) < 2 then
    raise exception 'ledger_too_few_entries: se necesitan al menos 2 asientos.' using errcode = 'P0001';
  end if;

  v_hash := sha256(convert_to(jsonb_build_object(
    'source_type', p_source_type, 'entries', p_entries, 'description', p_description,
    'source_id', p_source_id, 'external_ref', p_external_ref, 'post', p_post)::text, 'UTF8'));

  insert into public.ledger_transactions
    (app_id, mode, status, source_type, source_id, description, external_ref, idempotency_key, request_hash)
  values
    (v_app, v_mode, 'pending', p_source_type, p_source_id, p_description, p_external_ref, p_idempotency_key, v_hash)
  on conflict (app_id, mode, idempotency_key) do nothing
  returning id into v_tx;

  if v_tx is null then
    select id, request_hash into v_tx, v_prev
    from public.ledger_transactions
    where app_id = v_app and mode = v_mode and idempotency_key = p_idempotency_key;
    if v_prev is distinct from v_hash then
      raise exception 'idempotency_key_reused: la llave % ya se usó con otro contenido.', p_idempotency_key
        using errcode = 'P0001';
    end if;
    return v_tx;
  end if;

  -- Bloqueo en orden determinista para evitar interbloqueos.
  perform 1
  from public.ledger_accounts
  where app_id = v_app and mode = v_mode
    and code in (select x->>'account' from jsonb_array_elements(p_entries) x)
  order by id
  for update;

  for e in select * from jsonb_array_elements(p_entries)
  loop
    select id, asset_code into v_acc
    from public.ledger_accounts
    where app_id = v_app and mode = v_mode and code = e->>'account';
    if not found then
      raise exception 'ledger_account_not_found: no existe la cuenta "%".', e->>'account' using errcode = 'P0001';
    end if;
    insert into public.ledger_entries (transaction_id, account_id, app_id, mode, direction, amount, asset_code)
    values (v_tx, v_acc.id, v_app, v_mode, e->>'direction', (e->>'amount')::bigint, coalesce(e->>'asset_code', v_acc.asset_code));
  end loop;

  if p_post then
    update public.ledger_transactions set status = 'posted' where id = v_tx;
  end if;

  perform public.mongli_audit_write(v_app, v_mode, 'ledger.transaction_created', 'ledger_transaction', v_tx::text,
    jsonb_build_object('source_type', p_source_type, 'entries', jsonb_array_length(p_entries), 'posted', p_post));
  return v_tx;
end
$$;

-- ---------------------------------------------------------------------
-- 6. Idempotencia de la API
-- ---------------------------------------------------------------------

create table idempotency_keys (
  id             bigint generated always as identity primary key,
  app_id         uuid not null references apps(id) on delete restrict,
  mode           app_mode not null,
  api_key_id     uuid,
  key            text not null constraint idempotency_keys_key_format
                 check (length(key) between 8 and 255 and key ~ '^[A-Za-z0-9_.:-]+$'),
  request_method text not null check (request_method in ('POST', 'PUT', 'PATCH', 'DELETE')),
  request_path   text not null check (request_path ~ '^/' and length(request_path) <= 512),
  request_hash   bytea not null constraint idempotency_keys_hash_sha256 check (octet_length(request_hash) = 32),
  recovery_point text not null default 'started' check (recovery_point ~ '^[a-z_]+$'),
  locked_at      timestamptz,
  -- Solo se guardan respuestas deterministas (2xx y 4xx). Los 5xx liberan el candado y se reintenta.
  response_code  int constraint idempotency_keys_response_code check (response_code between 200 and 499),
  response_body  jsonb,
  created_at     timestamptz not null default now(),
  last_run_at    timestamptz not null default now(),
  expires_at     timestamptz not null default (now() + interval '7 days'),
  constraint idempotency_keys_app_key_unique unique (app_id, mode, key),
  constraint idempotency_keys_body_needs_code check (response_body is null or response_code is not null),
  constraint idempotency_keys_expiry check (expires_at > created_at),
  -- La llave de API debe ser de la misma app y modo (MATCH SIMPLE: null se permite).
  foreign key (api_key_id, app_id, mode) references api_keys (id, app_id, mode)
);
create index idempotency_keys_expiry_idx on idempotency_keys (expires_at);
comment on table idempotency_keys is
  'Una llave por app y modo. Guarda el hash del cuerpo (para detectar reuso con otro cuerpo) y la primera respuesta determinista.';

create function public.mongli_idempotency_keys_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.app_id, new.mode, new.api_key_id, new.key, new.request_method, new.request_path, new.request_hash, new.created_at)
     is distinct from
     (old.app_id, old.mode, old.api_key_id, old.key, old.request_method, old.request_path, old.request_hash, old.created_at) then
    raise exception 'idempotency_key_immutable: la llave, la ruta y el hash del cuerpo no se pueden cambiar.'
      using errcode = 'P0001';
  end if;
  if old.response_code is not null
     and (new.response_code, new.response_body) is distinct from (old.response_code, old.response_body) then
    raise exception 'idempotency_response_frozen: la respuesta guardada de una llave de idempotencia no se puede cambiar.'
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger trg_idempotency_keys_10_guard before update on idempotency_keys
  for each row execute function public.mongli_idempotency_keys_guard();

-- ---------------------------------------------------------------------
-- 7. Órdenes de rampa (MXN <-> USDC/XLM)
-- ---------------------------------------------------------------------

create table ramp_orders (
  id                  uuid primary key default gen_random_uuid(),
  app_id              uuid not null references apps(id) on delete restrict,
  mode                app_mode not null,
  customer_id         uuid not null,
  direction           text not null check (direction in ('on', 'off')),   -- on: MXN -> cripto; off: cripto -> MXN
  status              text not null default 'quote_created' constraint ramp_orders_status_valid check (status in (
                        'quote_created', 'awaiting_deposit', 'deposit_received', 'converting', 'sending', 'completed',
                        'expired', 'failed', 'refund_pending', 'refunded')),
  fiat_currency       text not null default 'MXN' check (fiat_currency = 'MXN'),
  fiat_amount_minor   bigint not null constraint ramp_orders_fiat_amount_positive check (fiat_amount_minor > 0),
  crypto_asset        text not null check (crypto_asset in ('USDC', 'XLM')),
  crypto_amount_minor bigint not null constraint ramp_orders_crypto_amount_positive check (crypto_amount_minor > 0),
  fee_mxn_minor       bigint not null default 0
                      constraint ramp_orders_fee_range check (fee_mxn_minor >= 0 and (fiat_amount_minor <= 0 or fee_mxn_minor < fiat_amount_minor)),
  fx_usd_mxn          numeric(18, 8) check (fx_usd_mxn > 0),
  destination_address stellar_address,   -- on: wallet que recibe la cripto
  deposit_address     stellar_address,   -- off: wallet a la que el cliente manda la cripto
  deposit_memo        text check (length(deposit_memo) <= 28),
  deposit_clabe       clabe,             -- on: CLABE (virtual) donde el cliente deposita por SPEI
  payout_clabe        clabe,             -- off: CLABE que recibe los pesos
  provider            text not null default 'etherfuse' check (provider in ('etherfuse', 'pey', 'sandbox', 'manual')),
  provider_ref        text check (length(provider_ref) <= 128),
  provider_status     text check (length(provider_status) <= 64),   -- estado del proveedor; nunca se usa como el nuestro
  stellar_tx_hash     tx_hash unique,
  quote_expires_at    timestamptz not null,
  failure_code        text check (failure_code ~ '^[a-z_]+$'),
  failure_message     text check (length(failure_message) <= 500),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  completed_at        timestamptz,
  constraint ramp_orders_on_needs_destination check (direction <> 'on' or destination_address is not null),
  constraint ramp_orders_off_needs_payout_clabe check (direction <> 'off' or payout_clabe is not null),
  constraint ramp_orders_completed_at check ((status = 'completed') = (completed_at is not null)),
  constraint ramp_orders_onramp_completed_needs_hash check (
    not (direction = 'on' and status = 'completed' and stellar_tx_hash is null)
  ),
  constraint ramp_orders_failed_needs_code check (status <> 'failed' or failure_code is not null),
  constraint ramp_orders_quote_window check (quote_expires_at > created_at),
  -- Una cotización firme dura minutos (Etherfuse: 2 min); 1 h es el tope duro.
  constraint ramp_orders_quote_max_window check (quote_expires_at <= created_at + interval '1 hour'),
  constraint ramp_orders_sandbox_only_test check (mode = 'test' or provider <> 'sandbox'),
  unique (provider, provider_ref),
  unique (id, app_id, mode),
  foreign key (customer_id, app_id, mode) references customers (id, app_id, mode)
);
create index ramp_orders_app_idx on ramp_orders (app_id, mode, created_at desc);
create index ramp_orders_customer_idx on ramp_orders (customer_id, created_at desc);
comment on table ramp_orders is
  'Rampa MXN <-> cripto. Estados validados por status_transitions; montos y destino inmutables tras la cotización.';

create table ramp_order_events (
  id            bigint generated always as identity primary key,
  ramp_order_id uuid not null,
  app_id        uuid not null,
  mode          app_mode not null,
  from_status   text,
  to_status     text not null,
  actor         text not null,
  created_at    timestamptz not null default clock_timestamp(),
  foreign key (ramp_order_id, app_id, mode) references ramp_orders (id, app_id, mode)
);
create index ramp_order_events_order_idx on ramp_order_events (ramp_order_id, id);

create trigger trg_ramp_order_events_append_only before update or delete on ramp_order_events
  for each row execute function public.mongli_forbid_mutation('ramp_history_append_only');
create trigger trg_ramp_order_events_no_truncate before truncate on ramp_order_events
  for each statement execute function public.mongli_forbid_mutation('ramp_history_append_only');

create function public.mongli_ramp_orders_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    -- Las fechas las pone la base: un created_at viejo sacaría la orden de las
    -- ventanas de 24 h / 30 días de los topes KYC.
    new.created_at   := now();
    new.updated_at   := now();
    new.completed_at := null;
  else
    if (new.app_id, new.mode, new.customer_id, new.direction, new.fiat_currency, new.fiat_amount_minor,
        new.crypto_asset, new.crypto_amount_minor, new.fee_mxn_minor, new.fx_usd_mxn,
        new.destination_address, new.payout_clabe, new.provider, new.quote_expires_at, new.created_at)
       is distinct from
       (old.app_id, old.mode, old.customer_id, old.direction, old.fiat_currency, old.fiat_amount_minor,
        old.crypto_asset, old.crypto_amount_minor, old.fee_mxn_minor, old.fx_usd_mxn,
        old.destination_address, old.payout_clabe, old.provider, old.quote_expires_at, old.created_at) then
      raise exception 'ramp_order_immutable: montos, activo, destino, proveedor y cotización no cambian después de crear la orden.'
        using errcode = 'P0001';
    end if;
    -- Se fijan una sola vez: instrucciones de depósito que ya vio el cliente,
    -- referencia del proveedor, hash en Stellar y fecha de cierre.
    if (old.deposit_address is not null and new.deposit_address is distinct from old.deposit_address)
       or (old.deposit_memo is not null and new.deposit_memo is distinct from old.deposit_memo)
       or (old.deposit_clabe is not null and new.deposit_clabe is distinct from old.deposit_clabe)
       or (old.provider_ref is not null and new.provider_ref is distinct from old.provider_ref)
       or (old.stellar_tx_hash is not null and new.stellar_tx_hash is distinct from old.stellar_tx_hash)
       or (old.completed_at is not null and new.completed_at is distinct from old.completed_at) then
      raise exception 'ramp_order_immutable: datos de depósito, referencia del proveedor, hash de Stellar y fecha de cierre se fijan una sola vez.'
        using errcode = 'P0001';
    end if;
    if new.status = 'awaiting_deposit' and old.status = 'quote_created' and now() > old.quote_expires_at then
      raise exception 'quote_expired: la cotización venció; crea una nueva.' using errcode = 'P0001';
    end if;
    new.updated_at := now();
  end if;
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at := now();
  end if;
  return new;
end
$$;

-- Topes por nivel KYC. SECURITY DEFINER: suma todas las órdenes del
-- cliente aunque el RLS de quien inserta estuviera mal configurado.
-- p_exclude: la orden que se está revisando (para no contarla dos veces).
create function public.mongli_ramp_assert_limits(
  p_customer uuid, p_app uuid, p_mode app_mode, p_amount bigint, p_exclude uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c         public.customers%rowtype;
  lim       public.kyc_level_limits%rowtype;
  v_daily   bigint;
  v_monthly bigint;
  v_cap_d   bigint;
  v_cap_m   bigint;
begin
  -- FOR UPDATE serializa órdenes concurrentes del mismo cliente.
  select * into c from public.customers
  where id = p_customer and app_id = p_app and mode = p_mode
  for update;
  if not found then
    raise exception 'customer_not_found: el cliente no existe en esta app y modo.' using errcode = 'P0001';
  end if;
  if c.status <> 'active' then
    raise exception 'customer_not_active: el cliente está "%" y no puede operar.', c.status using errcode = 'P0001';
  end if;

  select * into lim from public.kyc_level_limits where level = c.kyc_level;
  if p_amount > lim.max_single_mxn_minor then
    raise exception 'kyc_limit_exceeded: % excede el tope por operación del nivel KYC % (%).',
      public.mongli_fmt_mxn(p_amount), c.kyc_level, public.mongli_fmt_mxn(lim.max_single_mxn_minor)
      using errcode = 'P0001';
  end if;

  v_cap_d := least(lim.max_daily_mxn_minor, coalesce(c.daily_limit_mxn_minor, lim.max_daily_mxn_minor));
  v_cap_m := least(lim.max_monthly_mxn_minor, coalesce(c.monthly_limit_mxn_minor, lim.max_monthly_mxn_minor));

  select coalesce(sum(fiat_amount_minor) filter (where created_at > now() - interval '24 hours'), 0),
         coalesce(sum(fiat_amount_minor), 0)
    into v_daily, v_monthly
  from public.ramp_orders
  where customer_id = c.id
    and id is distinct from p_exclude
    and status not in ('expired', 'failed', 'refunded')
    and created_at > now() - interval '30 days';

  if v_daily + p_amount > v_cap_d then
    raise exception 'kyc_daily_limit_exceeded: con esta orden el cliente llegaría a % en 24 h (tope %).',
      public.mongli_fmt_mxn(v_daily + p_amount), public.mongli_fmt_mxn(v_cap_d)
      using errcode = 'P0001';
  end if;
  if v_monthly + p_amount > v_cap_m then
    raise exception 'kyc_monthly_limit_exceeded: con esta orden el cliente llegaría a % en 30 días (tope %).',
      public.mongli_fmt_mxn(v_monthly + p_amount), public.mongli_fmt_mxn(v_cap_m)
      using errcode = 'P0001';
  end if;
end
$$;

create function public.mongli_ramp_orders_check_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.mongli_ramp_assert_limits(new.customer_id, new.app_id, new.mode, new.fiat_amount_minor, new.id);
  return new;
end
$$;

-- Conversión de una orden con la cotización vencida: se vuelven a revisar los
-- topes contándola hoy, porque pudo no contar mientras estuvo en expired o
-- haber salido de la ventana de 24 h. Se mira la fecha y no solo el evento
-- 'expired', que depende de que el sondeo haya corrido a tiempo. Si ya no
-- cabe, el camino es refund_pending.
create function public.mongli_ramp_orders_check_late_limits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if now() > new.quote_expires_at
     or exists (select 1 from public.ramp_order_events where ramp_order_id = new.id and to_status = 'expired') then
    perform public.mongli_ramp_assert_limits(new.customer_id, new.app_id, new.mode, new.fiat_amount_minor, new.id);
  end if;
  return new;
end
$$;

create function public.mongli_ramp_orders_history()
returns trigger
language plpgsql
security definer   -- solo este trigger escribe el historial (la API no tiene INSERT en ramp_order_events)
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.ramp_order_events (ramp_order_id, app_id, mode, from_status, to_status, actor)
    values (new.id, new.app_id, new.mode, case when tg_op = 'UPDATE' then old.status end, new.status,
            public.mongli_current_actor());
    perform public.mongli_audit_write(new.app_id, new.mode,
      case when tg_op = 'INSERT' then 'ramp_order.created' else 'ramp_order.status_changed' end,
      'ramp_order', new.id::text,
      jsonb_build_object('from', case when tg_op = 'UPDATE' then old.status end, 'to', new.status,
                         'direction', new.direction, 'fiat_amount_minor', new.fiat_amount_minor));
  end if;
  return null;
end
$$;

create trigger trg_ramp_orders_05_app before insert on ramp_orders
  for each row execute function public.mongli_app_can_operate_guard('strict');
create trigger trg_ramp_orders_10_transition before insert or update on ramp_orders
  for each row execute function public.mongli_enforce_transition('ramp_order');
create trigger trg_ramp_orders_20_guard before insert or update on ramp_orders
  for each row execute function public.mongli_ramp_orders_guard();
create trigger trg_ramp_orders_30_limits before insert on ramp_orders
  for each row execute function public.mongli_ramp_orders_check_limits();
create trigger trg_ramp_orders_35_late_limits before update on ramp_orders
  for each row
  when (old.status = 'deposit_received' and new.status = 'converting')
  execute function public.mongli_ramp_orders_check_late_limits();
create trigger trg_ramp_orders_90_history after insert or update on ramp_orders
  for each row execute function public.mongli_ramp_orders_history();
create trigger trg_ramp_orders_no_delete before delete on ramp_orders
  for each row execute function public.mongli_forbid_mutation('ramp_order_no_delete');
create trigger trg_ramp_orders_no_truncate before truncate on ramp_orders
  for each statement execute function public.mongli_forbid_mutation('ramp_order_no_delete');

-- ---------------------------------------------------------------------
-- 8. Verificaciones (correo, teléfono, CLABE, RFC, CURP, dirección Stellar)
-- ---------------------------------------------------------------------

create table verifications (
  id             uuid primary key default gen_random_uuid(),
  app_id         uuid not null references apps(id) on delete restrict,
  mode           app_mode not null,
  customer_id    uuid,
  kind           text not null constraint verifications_kind_valid
                 check (kind in ('email', 'phone', 'clabe', 'rfc', 'curp', 'stellar_address')),
  -- Nunca el dato en claro: hash (la API usa HMAC con un secreto propio) y versión enmascarada.
  subject_hash   bytea not null check (octet_length(subject_hash) = 32),
  subject_masked text not null check (length(subject_masked) between 1 and 80),
  result         text not null check (result in ('pass', 'fail', 'error')),
  -- Convención: cada check es true si PASÓ (ej. {"syntax":true,"mx":true,"not_disposable":true}).
  checks         jsonb not null default '{}'::jsonb check (jsonb_typeof(checks) = 'object'),
  details        jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  provider       text not null default 'local' check (length(provider) between 1 and 40),
  latency_ms     int check (latency_ms >= 0),
  created_at     timestamptz not null default now(),
  constraint verifications_pass_is_consistent check (
    result <> 'pass' or not jsonb_path_exists(checks, '$.* ? (@ == false)')
  ),
  foreign key (customer_id, app_id, mode) references customers (id, app_id, mode)
);
create index verifications_app_idx on verifications (app_id, mode, kind, created_at desc);
create index verifications_subject_idx on verifications (app_id, kind, subject_hash);
comment on table verifications is
  'Resultados de Mongli Verify. Inmutables (se pueden borrar por derecho ARCO de cancelación, nunca editar).';

create trigger trg_verifications_immutable before update on verifications
  for each row execute function public.mongli_forbid_mutation('verification_immutable');

-- ---------------------------------------------------------------------
-- 9. Webhooks salientes (Standard Webhooks)
-- ---------------------------------------------------------------------

create table webhook_endpoints (
  id                   uuid primary key default gen_random_uuid(),
  app_id               uuid not null references apps(id) on delete restrict,
  mode                 app_mode not null,
  url                  text not null,
  description          text check (length(description) <= 200),
  enabled_events       text[] not null constraint webhook_endpoints_events_valid check (
                         cardinality(enabled_events) between 1 and 64
                         and array_to_string(enabled_events, ',') ~ '^(\*|[a-z_]+(\.[a-z_]+)+)(,(\*|[a-z_]+(\.[a-z_]+)+))*$'
                       ),
  vault_secret_id      uuid not null,   -- secreto de firma en Supabase Vault; nunca en claro en esta tabla
  status               text not null default 'enabled' check (status in ('enabled', 'disabled', 'disabled_failing')),
  consecutive_failures int not null default 0 check (consecutive_failures >= 0),
  disabled_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- HTTPS público obligatorio; en test se permite http://localhost. Ver mongli_is_safe_webhook_url().
  constraint webhook_endpoints_url_safe check (public.mongli_is_safe_webhook_url(url, mode)),
  constraint webhook_endpoints_disabled_at check ((status = 'enabled') = (disabled_at is null)),
  unique (id, app_id, mode)
);
create index webhook_endpoints_app_idx on webhook_endpoints (app_id, mode);

create trigger trg_webhook_endpoints_updated_at before update on webhook_endpoints
  for each row execute function public.mongli_touch_updated_at();

create table webhook_deliveries (
  id                 uuid primary key default gen_random_uuid(),
  app_id             uuid not null,
  mode               app_mode not null,
  endpoint_id        uuid not null,
  event_id           text not null constraint webhook_deliveries_event_id_format check (event_id ~ '^evt_[A-Za-z0-9]{8,64}$'),
  event_type         text not null check (event_type ~ '^[a-z_]+(\.[a-z_]+)+$'),
  payload            jsonb not null check (jsonb_typeof(payload) = 'object'),
  status             text not null default 'pending' check (status in ('pending', 'delivering', 'succeeded', 'dead')),
  attempts           int not null default 0 check (attempts >= 0),
  max_attempts       int not null default 20 check (max_attempts between 1 and 30),
  next_attempt_at    timestamptz,
  last_attempt_at    timestamptz,
  last_response_code int check (last_response_code between 100 and 599),
  last_error         text check (length(last_error) <= 1000),
  delivered_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint webhook_deliveries_attempts_cap check (attempts <= max_attempts),
  constraint webhook_deliveries_pending_needs_schedule check (status <> 'pending' or next_attempt_at is not null),
  constraint webhook_deliveries_delivered_at check ((status = 'succeeded') = (delivered_at is not null)),
  constraint webhook_deliveries_once_per_endpoint unique (endpoint_id, event_id),
  foreign key (endpoint_id, app_id, mode) references webhook_endpoints (id, app_id, mode)
);
create index webhook_deliveries_due_idx on webhook_deliveries (next_attempt_at) where status = 'pending';

create function public.mongli_webhook_deliveries_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.attempts <> 0 then
      raise exception 'webhook_attempts_invalid: una entrega nueva empieza con 0 intentos.' using errcode = 'P0001';
    end if;
    new.next_attempt_at := coalesce(new.next_attempt_at, now());
    return new;
  end if;

  if (new.app_id, new.mode, new.endpoint_id, new.event_id, new.event_type, new.payload, new.created_at)
     is distinct from (old.app_id, old.mode, old.endpoint_id, old.event_id, old.event_type, old.payload, old.created_at) then
    raise exception 'webhook_delivery_immutable: el evento y su contenido no cambian; crea un evento nuevo.'
      using errcode = 'P0001';
  end if;

  -- Cada salida de "delivering" cuenta exactamente un intento; nada más mueve el contador.
  if old.status = 'delivering' and new.status <> 'delivering' then
    if new.attempts <> old.attempts + 1 then
      raise exception 'webhook_attempt_not_counted: al terminar un intento, attempts debe subir exactamente 1 (% -> %).',
        old.attempts, new.attempts
        using errcode = 'P0001';
    end if;
    new.last_attempt_at := coalesce(new.last_attempt_at, now());
  elsif new.attempts <> old.attempts then
    raise exception 'webhook_attempt_not_counted: attempts solo cambia al cerrar un intento.' using errcode = 'P0001';
  end if;

  if new.status = 'pending' and old.status <> 'pending' then
    if new.attempts >= new.max_attempts then
      raise exception 'webhook_attempts_exhausted: se agotaron los % intentos; marca la entrega como dead o sube max_attempts para un replay.',
        new.max_attempts
        using errcode = 'P0001';
    end if;
    -- Backoff exponencial por defecto: 30 s * 2^intentos, tope 12 h.
    if new.next_attempt_at is null or new.next_attempt_at is not distinct from old.next_attempt_at then
      new.next_attempt_at := now() + least(interval '30 seconds' * power(2, new.attempts), interval '12 hours');
    end if;
  elsif new.status <> 'pending' then
    new.next_attempt_at := null;
  end if;

  if new.status = 'succeeded' then
    new.delivered_at := coalesce(new.delivered_at, now());
  end if;
  new.updated_at := now();
  return new;
end
$$;

create trigger trg_webhook_deliveries_10_transition before insert or update on webhook_deliveries
  for each row execute function public.mongli_enforce_transition('webhook_delivery');
create trigger trg_webhook_deliveries_20_guard before insert or update on webhook_deliveries
  for each row execute function public.mongli_webhook_deliveries_guard();

-- ---------------------------------------------------------------------
-- 10. Seguridad: RLS por app_id, rol de la API y permisos
-- ---------------------------------------------------------------------
-- La API se conecta con un rol de login propio que hereda de mongli_api
-- (sin BYPASSRLS). No sirve SET LOCAL ROLE sobre una conexión del dueño:
-- un RESET ROLE inyectado devolvería los permisos del dueño. Las
-- políticas leen app.current_app_id y, si está fijado, app.current_mode.
-- Para escribir se exigen ambos.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'mongli_api') then
    create role mongli_api nologin nobypassrls;
  end if;
  begin
    execute format('grant mongli_api to %I', current_user);
  exception when others then
    null;   -- en algunos entornos el dueño ya lo tiene o no puede autoconcederse
  end;
end
$$;

alter table apps               enable row level security;
alter table api_keys           enable row level security;
alter table customers          enable row level security;
alter table ledger_accounts    enable row level security;
alter table ledger_transactions enable row level security;
alter table ledger_entries     enable row level security;
alter table idempotency_keys   enable row level security;
alter table ramp_orders        enable row level security;
alter table ramp_order_events  enable row level security;
alter table verifications      enable row level security;
alter table webhook_endpoints  enable row level security;
alter table webhook_deliveries enable row level security;
alter table audit_log          enable row level security;

create policy apps_isolation on apps
  for all
  using (id = (select public.mongli_current_app_id()))
  with check (id = (select public.mongli_current_app_id()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'api_keys', 'customers', 'ledger_accounts', 'ledger_transactions', 'ledger_entries',
    'idempotency_keys', 'ramp_orders', 'ramp_order_events', 'verifications',
    'webhook_endpoints', 'webhook_deliveries', 'audit_log'
  ]
  loop
    execute format($p$
      create policy %1$s_app_isolation on %1$I
        for all
        using (
          app_id = (select public.mongli_current_app_id())
          and ((select public.mongli_current_mode()) is null or mode = (select public.mongli_current_mode()))
        )
        with check (
          app_id = (select public.mongli_current_app_id())
          and mode = (select public.mongli_current_mode())
        )
    $p$, t);
  end loop;
end
$$;

grant usage on schema public to mongli_api;
grant select on status_transitions, kyc_level_limits to mongli_api;
grant select on apps to mongli_api;
grant select, insert, update on api_keys, customers, ramp_orders,
                                webhook_endpoints, webhook_deliveries to mongli_api;
grant select, insert on ledger_transactions to mongli_api;
-- INSERT por columna: sin allow_negative (solo lo fija un administrador) y sin los id de
-- identidad, que con OVERRIDING SYSTEM VALUE podrían ocupar los que siguen en la secuencia
-- y tumbar los INSERT de otras apps.
grant select on ledger_accounts, ledger_entries, audit_log to mongli_api;
grant insert (id, app_id, mode, code, name, asset_code, asset_scale, kind, normal_balance, customer_id)
  on ledger_accounts to mongli_api;
grant insert (transaction_id, account_id, app_id, mode, direction, amount, asset_code) on ledger_entries to mongli_api;
grant insert (app_id, mode, actor, action, entity, entity_id, data) on audit_log to mongli_api;
grant select, update on idempotency_keys to mongli_api;
grant insert (app_id, mode, api_key_id, key, request_method, request_path, request_hash, recovery_point,
              locked_at, response_code, response_body, last_run_at, expires_at) on idempotency_keys to mongli_api;
grant select on ramp_order_events to mongli_api;              -- solo el trigger de ramp_orders escribe el historial
grant update (status) on ledger_transactions to mongli_api;
grant update (name) on ledger_accounts to mongli_api;          -- allow_negative solo lo cambia un administrador
grant select, insert, delete on verifications to mongli_api;
grant select on ledger_account_balances to mongli_api;

-- Ninguna función mongli_* queda abierta a PUBLIC, tampoco las de trigger: al
-- dispararse no revisan EXECUTE, pero crear un trigger con ellas sí, y con una
-- SECURITY DEFINER "prestada" a una tabla temporal se falsificaría el historial
-- de otra app. (En Supabase, PostgREST además las expondría como RPC.)
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'mongli\_%'
  loop
    execute format('revoke execute on function %s from public', f);
  end loop;
end
$$;

-- Lo único que ejecuta la API. mongli_audit_write la llaman los triggers que corren
-- con el rol de quien escribe; mongli_is_safe_webhook_url y mongli_is_valid_clabe, los CHECK.
grant execute on function
  public.mongli_current_app_id(), public.mongli_current_mode(), public.mongli_current_actor(),
  public.mongli_is_valid_clabe(text), public.mongli_fmt_mxn(bigint),
  public.mongli_is_safe_webhook_url(text, app_mode),
  public.mongli_audit_write(uuid, app_mode, text, text, text, jsonb),
  public.mongli_post_ledger_transaction(text, text, jsonb, text, uuid, text, boolean),
  public.mongli_audit_verify(uuid)
  to mongli_api;

-- Las funciones que cree este rol en migraciones futuras nacen cerradas a PUBLIC; cada una debe
-- dar su propio GRANT. Va sin IN SCHEMA: por esquema, Postgres no puede quitar el permiso global.
alter default privileges revoke execute on functions from public;

-- En Supabase: anon y authenticated no tocan estas tablas, secuencias ni
-- funciones (Supabase se las concede por defecto a todo objeto nuevo de
-- public); todo pasa por la API del servidor con el rol mongli_api.
do $$
declare
  r text;
  t text;
  f regprocedure;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      foreach t in array array[
        'status_transitions', 'kyc_level_limits', 'apps', 'api_keys', 'customers', 'ledger_accounts',
        'ledger_transactions', 'ledger_entries', 'ledger_account_balances', 'idempotency_keys', 'ramp_orders',
        'ramp_order_events', 'verifications', 'webhook_endpoints', 'webhook_deliveries', 'audit_log'
      ] loop
        execute format('revoke all on public.%I from %I', t, r);
      end loop;
      for t in
        select c.relname from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
          and c.relname in ('ledger_entries_id_seq', 'audit_log_id_seq', 'idempotency_keys_id_seq', 'ramp_order_events_id_seq')
      loop
        execute format('revoke all on sequence public.%I from %I', t, r);
      end loop;
      for f in
        select p.oid::regprocedure from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname like 'mongli\_%'
      loop
        execute format('revoke all on function %s from %I', f, r);
      end loop;
      -- Y lo que cree este mismo rol en migraciones futuras nace cerrado para ellos.
      execute format('alter default privileges in schema public revoke all on tables from %I', r);
      execute format('alter default privileges in schema public revoke all on sequences from %I', r);
      execute format('alter default privileges in schema public revoke all on functions from %I', r);
    end if;
  end loop;
end
$$;
