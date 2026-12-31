-- =====================================================================
-- Mongli.mou · 0003_operacion.sql
-- Lo que hace falta para operar con la base conectada: con qué roles se
-- entra, qué puede cruzar de una app a otra y dónde queda registrado lo
-- que corre solo (relojes, conciliación y límites del patrocinador).
--
--   mongli_api_login   conexión de la API. Hereda de mongli_api y nada más.
--   mongli_worker      conexión de los trabajos que miran varias apps:
--                      conciliación, evidencia y reintentos de webhooks.
--
-- Ninguno tiene contraseña aquí, y sin contraseña no se puede entrar. La
-- pone una persona, una vez, y no se guarda en el repositorio:
--   alter role mongli_api_login with password '…';
--   alter role mongli_worker    with password '…';
-- El SQL Editor de Supabase guarda lo que se corre: borra esa consulta
-- después. Con psql, \password manda solo el hash.
--
-- No toca el activo de las órdenes (va en la 0004) ni crea extensiones
-- (van en supabase/jobs/cron.sql). Compatible con Supabase (Postgres 15+)
-- y con PGlite.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------

do $$
declare
  r record;
begin
  if not exists (select 1 from pg_roles where rolname = 'mongli_api_login') then
    create role mongli_api_login login inherit in role mongli_api;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'mongli_worker') then
    create role mongli_worker login;
  end if;

  -- Si alguien ya los había creado a mano, con más permisos de la cuenta, la migración se detiene.
  for r in
    select rolname from pg_roles
    where rolname in ('mongli_api', 'mongli_api_login', 'mongli_worker')
      and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)
  loop
    raise exception 'role_too_powerful: % tiene atributos de administrador; quítaselos antes de seguir.', r.rolname
      using errcode = 'P0001';
  end loop;
  for r in
    select m.member::regrole as miembro, m.roleid::regrole as grupo from pg_auth_members m
    where m.member in ('mongli_api'::regrole, 'mongli_api_login'::regrole, 'mongli_worker'::regrole)
      and not (m.member = 'mongli_api_login'::regrole and m.roleid = 'mongli_api'::regrole and not m.admin_option)
  loop
    raise exception 'role_too_powerful: % hereda de % o lo administra; quítaselo antes de seguir.', r.miembro, r.grupo
      using errcode = 'P0001';
  end loop;
  if not pg_has_role('mongli_api_login', 'mongli_api', 'usage') then
    raise exception 'role_missing_membership: mongli_api_login existe pero no hereda de mongli_api.' using errcode = 'P0001';
  end if;
end
$$;

comment on role mongli_api_login is 'Conexión de la API. Solo hereda de mongli_api, así que un RESET ROLE no le da nada más.';
comment on role mongli_worker is 'Conexión de conciliación, evidencia y reintentos: ve las órdenes de prueba de todas las apps.';

-- ---------------------------------------------------------------------
-- 2. Lo que la API necesita y cruza de una app a otra
-- ---------------------------------------------------------------------
-- Con el RLS de la 0001 la API solo ve la app de su contexto. Estas cuatro
-- funciones corren con los permisos del dueño, y por eso cada una hace una
-- sola cosa y devuelve lo mínimo.

-- ¿De quién es esta llave? Sin filas: no existe. Se busca por el hash, así
-- que solo encuentra algo quien ya tiene la llave.
create function public.mongli_auth_key(p_key_hash bytea)
returns table (key_id uuid, app_id uuid, mode app_mode, prefix text, scopes text[], state text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select k.id, k.app_id, k.mode, k.prefix, k.scopes,
         case
           when k.revoked_at is not null then 'revoked'
           when k.expires_at <= clock_timestamp() then 'expired'
           when a.status <> 'active' then 'app_' || a.status            -- app_suspended, app_closed
           when k.mode = 'live' and not a.live_enabled then 'live_disabled'
           else 'active'
         end
  from public.api_keys k
  join public.apps a on a.id = k.app_id
  where k.key_hash = p_key_hash
$$;

comment on function public.mongli_auth_key(bytea) is
  'App, modo, scopes y estado de una llave por su sha256. Solo state = active puede operar.';

-- App nueva con su primera llave, siempre de prueba y con vencimiento. Recibe
-- el hash: la llave completa nunca entra a la base. El modo live no se da por aquí.
create function public.mongli_issue_key(
  p_app_name text, p_prefix text, p_key_hash bytea, p_scopes text[], p_ttl_days int default 30
)
returns table (app_id uuid, key_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_app     uuid := gen_random_uuid();
  v_key     uuid := gen_random_uuid();
  v_expires timestamptz;
begin
  if p_ttl_days is null or p_ttl_days not between 1 and 90 then
    raise exception 'api_key_ttl_invalid: una llave de prueba dura de 1 a 90 días.' using errcode = 'P0001';
  end if;
  v_expires := now() + make_interval(days => p_ttl_days);

  insert into public.apps (id, slug, name)
  values (v_app, 'app-' || replace(v_app::text, '-', ''), p_app_name);
  perform public.mongli_audit_write(v_app, 'test', 'app.created', 'app', v_app::text);

  insert into public.api_keys (id, app_id, mode, prefix, key_hash, scopes, expires_at)
  values (v_key, v_app, 'test', p_prefix, p_key_hash, p_scopes, v_expires);

  return query select v_app, v_key, v_expires;
end
$$;

comment on function public.mongli_issue_key(text, text, bytea, text[], int) is
  'Crea una app y su primera llave de prueba. Quien la llame debe limitar cuántas se piden por conexión.';

-- El proveedor avisa con su propio id y no sabe de qué app es la orden.
create function public.mongli_order_by_provider_ref(p_provider text, p_provider_ref text)
returns table (order_id uuid, app_id uuid, mode app_mode)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.id, o.app_id, o.mode
  from public.ramp_orders o
  where o.provider = p_provider and o.provider_ref = p_provider_ref
$$;

comment on function public.mongli_order_by_provider_ref(text, text) is
  'Orden y app de un id del proveedor. El resto de la orden se lee después, ya con el contexto de su app.';

-- Cuántas órdenes de prueba esperan depósito entre todas las apps, para el tope global.
create function public.mongli_pending_orders_count(p_provider text default null)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)
  from public.ramp_orders
  where mode = 'test'
    and status in ('quote_created', 'awaiting_deposit')
    and quote_expires_at > clock_timestamp()
    and (p_provider is null or provider = p_provider)
$$;

comment on function public.mongli_pending_orders_count(text) is
  'Órdenes de prueba que esperan depósito y no han vencido, de todas las apps (o de un proveedor).';

-- ---------------------------------------------------------------------
-- 3. Corridas de los relojes
-- ---------------------------------------------------------------------
-- Dos pasos: se abre al empezar y se cierra al terminar. Una corrida que se
-- cortó a la mitad se queda en "running", y así se nota.

create function public.mongli_run_close()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.status <> 'running' then
    raise exception 'run_closed: la corrida % ya terminó y no se puede cambiar.', old.id using errcode = 'P0001';
  end if;
  -- La hora la pone la base, no quien corre el trabajo.
  new.finished_at := case when new.status <> 'running' then clock_timestamp() end;
  return new;
end
$$;

create table cron_runs (
  id          bigint generated always as identity primary key,
  job         text not null constraint cron_runs_job_format check (job ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(job) <= 60),
  -- Quién la abrió. No se puede elegir: sale del rol de la conexión.
  runner      text not null default case
                when current_user = 'mongli_worker' then 'worker'
                when current_user in ('mongli_api', 'mongli_api_login') then 'api'
                else 'admin'
              end
              constraint cron_runs_runner_known check (runner in ('api', 'worker', 'admin')),
  status      text not null default 'running' constraint cron_runs_status_known check (status in ('running', 'ok', 'failed')),
  started_at  timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  processed   int not null default 0 constraint cron_runs_processed_positive check (processed >= 0),
  error_code  text constraint cron_runs_error_code_format check (error_code ~ '^[a-z0-9_]+$' and length(error_code) <= 80),
  -- Conteos y códigos. Nada de una app en particular: todas las conexiones lo leen.
  detail      jsonb not null default '{}'::jsonb constraint cron_runs_detail_small
                check (jsonb_typeof(detail) = 'object' and length(detail::text) <= 2000),
  constraint cron_runs_finished_at check ((status = 'running') = (finished_at is null)),
  constraint cron_runs_failed_needs_code check ((status = 'failed') = (error_code is not null))
);
create index cron_runs_job_idx on cron_runs (job, started_at desc);
comment on table cron_runs is
  'Una fila por corrida de un trabajo programado. Una que sigue en running mucho después se cortó a la mitad.';

create trigger trg_cron_runs_close before update on cron_runs
  for each row execute function public.mongli_run_close();

-- ---------------------------------------------------------------------
-- 4. Conciliación contra Stellar
-- ---------------------------------------------------------------------
-- Los totales no se guardan, para que no puedan contradecirse. Se cuentan
-- partiendo de ramp_orders con left join a recon_items: así, una orden
-- completada a la que le falte su renglón sale como sin pareja.

create table recon_runs (
  id           bigint generated always as identity primary key,
  orders_since timestamptz not null,   -- se revisan las órdenes creadas desde aquí
  status       text not null default 'running' constraint recon_runs_status_known check (status in ('running', 'ok', 'failed')),
  started_at   timestamptz not null default clock_timestamp(),
  finished_at  timestamptz,
  error_code   text constraint recon_runs_error_code_format check (error_code ~ '^[a-z0-9_]+$' and length(error_code) <= 80),
  constraint recon_runs_finished_at check ((status = 'running') = (finished_at is null)),
  constraint recon_runs_failed_needs_code check ((status = 'failed') = (error_code is not null))
);
comment on table recon_runs is
  'Una fila por conciliación. "ok" quiere decir que terminó de revisar, no que todo cuadró: eso lo dicen sus recon_items.';

create trigger trg_recon_runs_close before update on recon_runs
  for each row execute function public.mongli_run_close();
create trigger trg_recon_runs_no_delete before delete on recon_runs
  for each row execute function public.mongli_forbid_mutation('recon_append_only');
create trigger trg_recon_runs_no_truncate before truncate on recon_runs
  for each statement execute function public.mongli_forbid_mutation('recon_append_only');

create table recon_items (
  run_id       bigint not null references recon_runs (id),
  order_id     uuid not null references ramp_orders (id),
  order_status text not null constraint recon_items_order_status_format check (order_status ~ '^[a-z_]+$'),   -- el que tenía al revisarla
  result       text not null constraint recon_items_result_known
                 check (result in ('matched', 'mismatch', 'missing_hash', 'not_found', 'out_of_scope')),
  mismatches   text[] not null default '{}' constraint recon_items_mismatches_known check (
                 mismatches <@ array['tx_failed', 'destination', 'asset', 'issuer', 'amount', 'fee_account', 'before_order']::text[]
                 and array_position(mismatches, null) is null
               ),
  tx_hash      tx_hash,
  -- Copia de lo que contestó Horizon: la testnet se reinicia y borra su historia.
  horizon      jsonb constraint recon_items_horizon_object
                 check (jsonb_typeof(horizon) = 'object' and horizon <> '{}'::jsonb and length(horizon::text) <= 200000),
  checked_at   timestamptz not null default clock_timestamp(),
  primary key (run_id, order_id),
  constraint recon_items_matched_is_proven check (
    result <> 'matched' or (order_status = 'completed' and tx_hash is not null and horizon is not null)
  ),
  constraint recon_items_mismatch_says_why check ((result = 'mismatch') = (cardinality(mismatches) > 0)),
  constraint recon_items_mismatch_is_proven check (result <> 'mismatch' or (tx_hash is not null and horizon is not null)),
  constraint recon_items_missing_hash check (result <> 'missing_hash' or tx_hash is null),
  constraint recon_items_not_found check (result <> 'not_found' or (tx_hash is not null and horizon is null)),
  -- Una orden completada no se puede marcar fuera de alcance para subir el porcentaje.
  constraint recon_items_completed_counts check (result <> 'out_of_scope' or order_status <> 'completed')
);
create index recon_items_order_idx on recon_items (order_id);
comment on table recon_items is
  'Resultado de cada orden en cada conciliación. No se edita ni se borra: si algo cambia, se corre otra.';

create function public.mongli_recon_items_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_order record;
begin
  -- "for share" espera a quien esté cerrando la corrida, para que no entre nada después.
  perform 1 from public.recon_runs where id = new.run_id and status = 'running' for share;
  if not found then
    raise exception 'run_closed: la conciliación % no existe o ya terminó.', new.run_id using errcode = 'P0001';
  end if;

  select status, stellar_tx_hash into v_order from public.ramp_orders where id = new.order_id;
  if not found then
    raise exception 'recon_order_not_found: la orden % no existe o no es de prueba.', new.order_id using errcode = 'P0001';
  end if;
  -- "completed" es un estado final y el hash se fija una vez: esto no compite con la orden.
  if (v_order.status = 'completed') is distinct from (new.order_status = 'completed')
     or (v_order.status = 'completed' and v_order.stellar_tx_hash is distinct from new.tx_hash) then
    raise exception 'recon_item_stale: el estado o el hash no son los de la orden %; vuelve a leerla.', new.order_id
      using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger trg_recon_items_guard before insert on recon_items
  for each row execute function public.mongli_recon_items_guard();
create trigger trg_recon_items_append_only before update or delete on recon_items
  for each row execute function public.mongli_forbid_mutation('recon_append_only');
create trigger trg_recon_items_no_truncate before truncate on recon_items
  for each statement execute function public.mongli_forbid_mutation('recon_append_only');

-- ---------------------------------------------------------------------
-- 5. Límites del patrocinador de comisiones
-- ---------------------------------------------------------------------
-- Los límites de hoy viven en la memoria del servidor (src/lib/server/sponsor.ts)
-- y todavía nada lee estas tablas. La función que consume cupo llega con D2-02;
-- mientras tanto sponsor_usage está cerrada para todos.

create table sponsor_usage (
  -- El formato no deja guardar una IP: no caben sus puntos ni sus dos puntos. Va su hash.
  bucket       text not null constraint sponsor_usage_bucket_format check (bucket ~ '^[a-z_]{1,30}(:[A-Za-z0-9]{1,80})?$'),
  window_start timestamptz not null,
  count        int not null default 0 constraint sponsor_usage_count_positive check (count >= 0),
  primary key (bucket, window_start)
);
create index sponsor_usage_window_idx on sponsor_usage (window_start);   -- para limpiar lo viejo
comment on table sponsor_usage is 'Cupo usado por cubeta (global, despliegues, wallet, IP con hash) y ventana.';

create table sponsor_policy (
  id                   boolean primary key default true constraint sponsor_policy_single_row check (id),
  max_fee_stroops      bigint not null check (max_fee_stroops > 0),
  floor_stroops        bigint not null check (floor_stroops > 0),
  refill_below_stroops bigint not null,
  per_wallet_per_day   int not null check (per_wallet_per_day > 0),
  per_ip_per_hour      int not null check (per_ip_per_hour > 0),
  global_per_day       int not null check (global_per_day > 0),
  deploys_per_day      int not null check (deploys_per_day > 0),
  updated_at           timestamptz not null default now(),
  constraint sponsor_policy_refill_above_floor check (refill_below_stroops > floor_stroops),
  constraint sponsor_policy_deploys_within_global check (deploys_per_day <= global_per_day)
);
comment on table sponsor_policy is 'Límites del patrocinador, en una sola fila. Los cambia una persona desde el SQL Editor.';

create trigger trg_sponsor_policy_updated_at before update on sponsor_policy
  for each row execute function public.mongli_touch_updated_at();

-- Los mismos valores de defaultSponsorPolicy(): 1, 20 y 1,000 XLM. El tope de despliegues es
-- nuevo y su número, una propuesta: se confirma en D2-02.
insert into sponsor_policy (max_fee_stroops, floor_stroops, refill_below_stroops,
                            per_wallet_per_day, per_ip_per_hour, global_per_day, deploys_per_day)
values (10000000, 200000000, 10000000000, 20, 30, 1000, 200);

-- ---------------------------------------------------------------------
-- 6. Seguridad: RLS y permisos
-- ---------------------------------------------------------------------

alter table cron_runs      enable row level security;
alter table recon_runs     enable row level security;
alter table recon_items    enable row level security;
alter table sponsor_usage  enable row level security;
alter table sponsor_policy enable row level security;

-- Las políticas por app de la 0001 valían para cualquier rol y llaman funciones que
-- mongli_worker no puede ejecutar: sin esto, sus consultas a estas tablas fallarían. Tampoco
-- se arregla dándole ese permiso: con fijar app.current_app_id vería las órdenes live.
alter policy ramp_orders_app_isolation        on ramp_orders        to mongli_api;
alter policy ledger_entries_app_isolation     on ledger_entries     to mongli_api;
alter policy webhook_endpoints_app_isolation  on webhook_endpoints  to mongli_api;
alter policy webhook_deliveries_app_isolation on webhook_deliveries to mongli_api;

-- mongli_worker: todas las apps, pero solo en modo test.
create policy ramp_orders_worker_read on ramp_orders
  for select to mongli_worker using (mode = 'test');
create policy ledger_entries_worker_read on ledger_entries
  for select to mongli_worker using (mode = 'test');
create policy webhook_endpoints_worker_read on webhook_endpoints
  for select to mongli_worker using (mode = 'test');
create policy webhook_deliveries_worker_read on webhook_deliveries
  for select to mongli_worker using (mode = 'test');
create policy webhook_deliveries_worker_retry on webhook_deliveries
  for update to mongli_worker using (mode = 'test') with check (mode = 'test');

create policy recon_runs_worker on recon_runs
  for all to mongli_worker using (true) with check (true);
create policy recon_items_worker on recon_items
  for all to mongli_worker using (true) with check (true);

-- Las corridas las ven las dos conexiones; cada una abre y cierra solo las suyas.
create policy cron_runs_read on cron_runs
  for select to mongli_api, mongli_worker using (true);
create policy cron_runs_api_open on cron_runs
  for insert to mongli_api with check (runner = 'api');
create policy cron_runs_api_close on cron_runs
  for update to mongli_api using (runner = 'api') with check (runner = 'api');
create policy cron_runs_worker_open on cron_runs
  for insert to mongli_worker with check (runner = 'worker');
create policy cron_runs_worker_close on cron_runs
  for update to mongli_worker using (runner = 'worker') with check (runner = 'worker');

create policy sponsor_policy_read on sponsor_policy
  for select to mongli_api using (true);

-- Por columna: sin las CLABE, sin el cliente y sin el mensaje de error de cada orden. Antes se
-- quita lo que alguien les haya dado a mano.
revoke all on all tables in schema public from mongli_worker, mongli_api_login;
grant usage on schema public to mongli_worker;
grant select (id, app_id, mode, direction, status, fiat_amount_minor, crypto_asset, crypto_amount_minor,
              destination_address, provider, provider_ref, provider_status, stellar_tx_hash,
              quote_expires_at, failure_code, created_at, completed_at) on ramp_orders to mongli_worker;
grant select (transaction_id, app_id, mode, asset_code, signed_amount) on ledger_entries to mongli_worker;
grant select (id, app_id, mode, url, vault_secret_id, status) on webhook_endpoints to mongli_worker;
grant select on webhook_deliveries, status_transitions to mongli_worker;
grant update (status, attempts, next_attempt_at, last_attempt_at, last_response_code, last_error, delivered_at)
  on webhook_deliveries to mongli_worker;

grant select on recon_runs, recon_items to mongli_worker;
grant insert (orders_since), update (status, error_code) on recon_runs to mongli_worker;
grant insert (run_id, order_id, order_status, result, mismatches, tx_hash, horizon) on recon_items to mongli_worker;

grant select on cron_runs to mongli_api, mongli_worker;
grant insert (job), update (status, processed, error_code, detail) on cron_runs to mongli_api, mongli_worker;
grant select on sponsor_policy to mongli_api;

-- mongli_worker no ejecuta ninguna función nuestra.
revoke execute on function
  public.mongli_auth_key(bytea), public.mongli_issue_key(text, text, bytea, text[], int),
  public.mongli_order_by_provider_ref(text, text), public.mongli_pending_orders_count(text),
  public.mongli_run_close(), public.mongli_recon_items_guard()
  from public;
grant execute on function
  public.mongli_auth_key(bytea), public.mongli_issue_key(text, text, bytea, text[], int),
  public.mongli_order_by_provider_ref(text, text), public.mongli_pending_orders_count(text)
  to mongli_api;

-- La 0001 ya cierra lo que cree su mismo rol; se repite por si esta migración la corre otro.
revoke all on cron_runs, recon_runs, recon_items, sponsor_usage, sponsor_policy from public;
do $$
declare
  r text;
  f regprocedure;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.cron_runs, public.recon_runs, public.recon_items, public.sponsor_usage, public.sponsor_policy from %I', r);
      execute format('revoke all on sequence public.cron_runs_id_seq, public.recon_runs_id_seq from %I', r);
      for f in
        select p.oid::regprocedure from pg_proc p
        where p.pronamespace = 'public'::regnamespace and p.proname like 'mongli\_%'
      loop
        execute format('revoke all on function %s from %I', f, r);
      end loop;
    end if;
  end loop;
end
$$;
