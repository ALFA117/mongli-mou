-- =====================================================================
-- Mongli.mou · 0005_etherfuse_events.sql
-- Avisos que manda Etherfuse cuando cambia una orden (evento
-- «orderUpdated», POST /api/v1/webhooks/etherfuse).
--
-- Una fila por evento: Etherfuse repite el mismo eventId en sus
-- reintentos. La fila se guarda antes de responderle 200 y se confirma
-- después, al consultar la orden. Etherfuse no repite lo que ya recibió
-- 200: una fila sin confirmar es un aviso que falta aplicar, y el reloj
-- vuelve a consultar esa orden.
--
-- No se guarda el cuerpo del aviso: trae datos bancarios que aquí no
-- hacen falta, y la orden completa siempre se puede volver a consultar.
-- =====================================================================

create table etherfuse_events (
  event_id         uuid primary key,
  app_id           uuid not null,
  mode             app_mode not null,
  ramp_order_id    uuid not null,
  reported_status  text not null check (length(reported_status) <= 64),
  confirmed_status text check (length(confirmed_status) <= 64),
  occurred_at      timestamptz not null,
  received_at      timestamptz not null default clock_timestamp(),
  confirmed_at     timestamptz,
  deliveries       integer not null default 1 check (deliveries > 0),
  constraint etherfuse_events_confirmed check ((confirmed_at is null) = (confirmed_status is null)),
  foreign key (ramp_order_id, app_id, mode) references ramp_orders (id, app_id, mode)
);
create index etherfuse_events_order_idx on etherfuse_events (ramp_order_id, occurred_at);
create index etherfuse_events_unconfirmed_idx on etherfuse_events (received_at) where confirmed_at is null;

comment on table etherfuse_events is 'Avisos orderUpdated de Etherfuse, ya con su firma verificada. Uno por eventId.';
comment on column etherfuse_events.reported_status is 'Estado que traía el aviso.';
comment on column etherfuse_events.confirmed_status is 'Estado que dio Etherfuse al consultarle la orden; es el que se aplicó.';
comment on column etherfuse_events.deliveries is 'Veces que llegó el mismo aviso.';

alter table etherfuse_events enable row level security;

create policy etherfuse_events_app_isolation on etherfuse_events
  for all
  using (
    app_id = (select public.mongli_current_app_id())
    and ((select public.mongli_current_mode()) is null or mode = (select public.mongli_current_mode()))
  )
  with check (
    app_id = (select public.mongli_current_app_id())
    and mode = (select public.mongli_current_mode())
  );

-- Lo que dijo el aviso no se edita ni se borra: la API solo cuenta entregas y anota la confirmación.
grant select, insert on etherfuse_events to mongli_api;
grant update (deliveries, confirmed_status, confirmed_at) on etherfuse_events to mongli_api;

-- Supabase concede a anon y authenticated toda tabla nueva de public (igual que en 0001).
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.etherfuse_events from %I', r);
    end if;
  end loop;
end
$$;
