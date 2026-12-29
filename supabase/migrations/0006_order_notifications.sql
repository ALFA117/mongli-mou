-- =====================================================================
-- Mongli.mou · 0006_order_notifications.sql
-- Avisos ramp.order.* a la app del desarrollador, con sus reintentos.
--
-- Usa webhook_deliveries (0001), que ya lleva la cuenta de intentos y las
-- esperas. Aquella tabla se pensó para URLs registradas por cuenta
-- (webhook_endpoints); hoy cada orden trae la suya (ramp_orders.webhook_url),
-- así que una entrega puede colgar de la orden en lugar de un endpoint.
--
-- El aviso se guarda en la misma transacción que cambia el estado de la
-- orden: o quedan los dos o ninguno. Enviarlo es un paso aparte, que se
-- puede repetir (src/lib/server/order-events.ts).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Entregas que cuelgan de una orden
-- ---------------------------------------------------------------------

alter table webhook_deliveries
  alter column endpoint_id drop not null,
  add column ramp_order_id      uuid,
  add column attempt_started_at timestamptz,
  add constraint webhook_deliveries_order_fk
    foreign key (ramp_order_id, app_id, mode) references ramp_orders (id, app_id, mode),
  add constraint webhook_deliveries_one_destination check (num_nonnulls(endpoint_id, ramp_order_id) = 1),
  -- Una orden pasa una sola vez por cada estado: cada aviso existe una vez aunque dos lecturas lo descubran juntas.
  add constraint webhook_deliveries_once_per_order unique (ramp_order_id, event_type);

comment on column webhook_deliveries.ramp_order_id is 'Orden que avisa a su propia webhook_url. Vacío si la entrega va a un endpoint registrado.';
comment on column webhook_deliveries.attempt_started_at is
  'Cuándo empezó el último intento. Uno que sigue en «delivering» mucho después se cortó a la mitad y hay que retomarlo.';

create trigger trg_webhook_deliveries_30_order_fixed before update on webhook_deliveries
  for each row when (new.ramp_order_id is distinct from old.ramp_order_id)
  execute function public.mongli_forbid_mutation('webhook_delivery_immutable');

create function public.mongli_webhook_attempt_started()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.attempt_started_at := clock_timestamp();
  return new;
end
$$;
create trigger trg_webhook_deliveries_40_attempt_started before update on webhook_deliveries
  for each row when (new.status = 'delivering' and old.status <> 'delivering')
  execute function public.mongli_webhook_attempt_started();

-- ---------------------------------------------------------------------
-- 2. Un renglón por intento
-- ---------------------------------------------------------------------

create table webhook_attempts (
  delivery_id   uuid not null references webhook_deliveries (id),
  attempt       int not null check (attempt > 0),
  app_id        uuid not null,
  mode          app_mode not null,
  response_code int,
  error         text,
  started_at    timestamptz not null,
  finished_at   timestamptz not null default clock_timestamp(),
  primary key (delivery_id, attempt)
);
comment on table webhook_attempts is 'Historial de intentos de cada aviso. Lo escribe un trigger: no hay intento sin renglón.';

create trigger trg_webhook_attempts_append_only before update or delete on webhook_attempts
  for each row execute function public.mongli_forbid_mutation('webhook_attempts_append_only');
create trigger trg_webhook_attempts_no_truncate before truncate on webhook_attempts
  for each statement execute function public.mongli_forbid_mutation('webhook_attempts_append_only');

create function public.mongli_webhook_attempts_history()
returns trigger
language plpgsql
security definer   -- solo este trigger escribe el historial (la API no tiene INSERT en webhook_attempts)
set search_path = public, pg_temp
as $$
begin
  insert into public.webhook_attempts (delivery_id, attempt, app_id, mode, response_code, error, started_at)
  values (new.id, new.attempts, new.app_id, new.mode, new.last_response_code, new.last_error, new.attempt_started_at);
  return null;
end
$$;
create trigger trg_webhook_deliveries_90_history after update on webhook_deliveries
  for each row when (old.status = 'delivering' and new.status <> 'delivering')
  execute function public.mongli_webhook_attempts_history();

alter table webhook_attempts enable row level security;

create policy webhook_attempts_app_isolation on webhook_attempts
  for all
  using (
    app_id = (select public.mongli_current_app_id())
    and ((select public.mongli_current_mode()) is null or mode = (select public.mongli_current_mode()))
  )
  with check (
    app_id = (select public.mongli_current_app_id())
    and mode = (select public.mongli_current_mode())
  );

grant select on webhook_attempts to mongli_api;

-- ---------------------------------------------------------------------
-- 3. Órdenes que hay que volver a mirar
-- ---------------------------------------------------------------------
-- Si nadie consulta una orden y Etherfuse no avisa, nadie se entera de que
-- terminó o venció. El reloj del servidor las busca por aquí: todas las de
-- Etherfuse y, de las que paga nuestra cuenta, las que avisan a una app.
-- También dos que parecen terminadas y todavía pueden cambiar: una fallida
-- (Etherfuse puede devolver el depósito) y una vencida que allá sigue abierta.

create index ramp_orders_open_idx on ramp_orders (quote_expires_at)
  where (provider = 'etherfuse_sandbox' or webhook_url is not null)
    and (status in ('awaiting_deposit', 'deposit_received', 'converting', 'sending')
      or (status, provider_status) in (('failed', 'failed'), ('expired', 'created')));

-- Supabase concede a anon y authenticated toda tabla y función nueva de public (igual que en 0001).
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.webhook_attempts from %I', r);
      execute format('revoke all on function public.mongli_webhook_attempt_started() from %I', r);
      execute format('revoke all on function public.mongli_webhook_attempts_history() from %I', r);
    end if;
  end loop;
end
$$;
