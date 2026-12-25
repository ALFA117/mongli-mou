-- =====================================================================
-- Mongli.mou · 0002_uptime.sql
-- Historial de las sondas de disponibilidad: una fila por medición y una
-- vista con el resumen por día (hora de CDMX) y destino.
--
-- Esta migración no mide nada: quien pregunta cada 5 minutos es
-- supabase/jobs/cron.sql, que se aplica a mano en Supabase porque usa
-- pg_cron y pg_net (PGlite no los tiene).
--
-- Regla del historial: una fila existe solo si hubo medición. Una petición
-- que falló es una fila con ok = false (caída). Una corrida que no ocurrió
-- no deja fila y la vista la cuenta en "missing" (sin dato), nunca como
-- arriba.
--
-- Sin app_id ni mode: es un dato de la plataforma, no de una app.
-- Compatible con Supabase (Postgres 15+) y con PGlite. Sin extensiones.
-- =====================================================================

create table uptime_probes (
  id          bigint generated always as identity primary key,
  -- Los mismos tres destinos están en la vista de abajo y en supabase/jobs/cron.sql.
  target      text not null constraint uptime_probes_target_known
                check (target in ('/api/v1/status', '/api/v1/sponsor', '/es')),
  checked_at  timestamptz not null,   -- cuándo se pidió, no cuándo se guardó
  http_status int constraint uptime_probes_http_status_range check (http_status between 100 and 599),   -- null = no hubo respuesta
  ok          boolean not null,
  latency_ms  int constraint uptime_probes_latency_positive check (latency_ms >= 0),                    -- null = no se midió
  detail      jsonb not null default '{}'::jsonb constraint uptime_probes_detail_small
                check (jsonb_typeof(detail) = 'object' and length(detail::text) <= 2000),
  -- Nada cuenta como "arriba" sin una respuesta 2xx de verdad (con http_status null, el CHECK directo pasaría).
  constraint uptime_probes_ok_needs_response check (not ok or coalesce(http_status between 200 and 299, false)),
  constraint uptime_probes_once unique (target, checked_at)
);

comment on table uptime_probes is
  'Una fila por medición de disponibilidad. Una corrida que no ocurrió no tiene fila: es "sin dato", nunca "arriba".';

-- ---------------------------------------------------------------------
-- Resumen por día y destino
-- ---------------------------------------------------------------------
-- Cada día se divide en turnos de 5 minutos. Solo cuentan los turnos ya
-- cerrados, y dos mediciones en el mismo turno cuentan una vez (si alguna
-- falló, el turno es caída).
--   expected   turnos cerrados del día: 288 en un día completo
--   runs       turnos con medición (up + down)
--   missing    turnos sin medición: sin dato
--   uptime_pct up / expected, así que lo que falta nunca suma como arriba
-- Los días y destinos sin ninguna fila también salen, con todo en missing.
-- El día del arranque también espera 288: sus turnos previos son sin dato.
create view uptime_daily with (security_invoker = true) as
with turnos as (
  select target,
         date_bin('5 minutes', checked_at, timestamptz '2000-01-01 00:00:00+00') as slot,
         bool_and(ok) as ok
  from uptime_probes
  group by 1, 2
),
dias as (
  select d::date as day,
         (d at time zone 'America/Mexico_City') as starts_at,
         ((d + interval '1 day') at time zone 'America/Mexico_City') as ends_at
  from generate_series(
    (select min(checked_at) at time zone 'America/Mexico_City' from uptime_probes)::date::timestamp,
    (now() at time zone 'America/Mexico_City')::date::timestamp,
    interval '1 day'
  ) as d
),
conteo as (
  select dias.day,
         destinos.target,
         floor(extract(epoch from least(dias.ends_at, now()) - dias.starts_at) / 300)::int as expected,
         count(turnos.slot)::int                          as runs,
         (count(*) filter (where turnos.ok))::int         as up,
         (count(*) filter (where not turnos.ok))::int     as down
  from dias
  cross join (values ('/api/v1/status'), ('/api/v1/sponsor'), ('/es')) as destinos (target)
  left join turnos
    on turnos.target = destinos.target
   and turnos.slot >= dias.starts_at
   and turnos.slot < dias.ends_at
   and turnos.slot + interval '5 minutes' <= now()
  group by dias.day, dias.starts_at, dias.ends_at, destinos.target
)
select day, target, expected, runs, up, down,
       expected - runs                                 as missing,
       trunc(100.0 * up / nullif(expected, 0), 2)      as uptime_pct   -- trunc: 99.999 no se publica como 100
from conteo;

comment on view uptime_daily is
  'Por día de CDMX y destino. missing = turnos de 5 minutos sin medición (sin dato); uptime_pct va sobre expected, no sobre runs.';

-- ---------------------------------------------------------------------
-- Seguridad: igual que en la 0001
-- ---------------------------------------------------------------------
-- La API solo lee, y sin la columna detail (texto técnico de cada falla).
-- Escribe el dueño, desde el job de cron.sql. anon y authenticated no
-- entran: el historial se publicará por la API, no por PostgREST.

alter table uptime_probes enable row level security;

create policy uptime_probes_read on uptime_probes
  for select to mongli_api
  using (true);

grant select (target, checked_at, http_status, ok, latency_ms) on uptime_probes to mongli_api;
grant select on uptime_daily to mongli_api;

-- La 0001 ya cierra lo que cree su mismo rol; se repite por si esta migración la corre otro.
revoke all on uptime_probes, uptime_daily from public;
do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on public.uptime_probes, public.uptime_daily from %I', r);
      execute format('revoke all on sequence public.uptime_probes_id_seq from %I', r);
    end if;
  end loop;
end
$$;
