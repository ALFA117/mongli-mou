-- =====================================================================
-- Mongli.mou · supabase/jobs/cron.sql
-- Sondas de disponibilidad cada 5 minutos, con pg_cron y pg_net.
--
-- NO es una migración: se aplica A MANO en el proyecto de Supabase (SQL
-- Editor, con el rol postgres), después de la 0001 y la 0002. Está fuera de
-- supabase/migrations porque PGlite no tiene estas extensiones y la CI
-- fallaría. No lleva secretos: solo hace GET a páginas públicas.
--
-- Fecha prevista: 4 de enero de 2027 (tarea D3-03b). Hasta que alguien lo
-- aplique, no corre nada.
--
-- Cómo se aplica
--   1. Confirma que estás en el proyecto correcto y que la 0002 ya está.
--   2. Pega este archivo completo y córrelo. Se puede repetir: no duplica
--      jobs ni borra historial.
--      Al final sale una tabla con lo que mongli_api puede hacer en "net".
--      Si dice HUECO, decide en ese momento (ver "Permisos de pg_net").
--   3. Espera 10 minutos y corre las consultas de la sección 6.
--   4. Anota la primera corrida en docs/sprint/D3-uptime.md.
-- Para apagarlo: sección 7.
--
-- Cómo funciona
--   Enviar   (minutos 0, 5, 10…)  pide los tres destinos y guarda el id de
--                                 cada petición.
--   Recoger  (minutos 2, 7, 12…)  lee las respuestas de pg_net y escribe
--                                 uptime_probes.
--   Limpiar  (diario, 09:10 UTC)  borra lo que tiene más de 60 días.
--
-- Qué cuenta como qué
--   Respondió bien                          → ok = true
--   Error HTTP, sin conexión o más de 20 s  → ok = false (caída)
--   El job no corrió, o pg_net no dejó
--   registro de la petición                 → sin fila: sin dato
--
-- Límite conocido: pg_net no guarda cuánto tardó cada respuesta (su columna
-- "created" es la hora en que arrancó el lote), así que latency_ms queda en
-- null. No se inventa un número.
--
-- Permisos de pg_net (decisión del 4 de enero de 2027)
--   Desde la 0.12.0, pg_net da a PUBLIC todos los permisos sobre las tablas de
--   "net". Entonces mongli_api, que en la 0002 solo puede leer el historial,
--   aquí podría:
--     - escribir en net._http_response y falsificar mediciones "arriba";
--     - escribir en net.http_request_queue y hacer que la base mande
--       peticiones a cualquier dirección;
--     - leer la cola, con los encabezados de cualquier job que use pg_net.
--   Hace falta poder correr SQL como mongli_api: PostgREST no publica "net".
--   La sección 1 intenta quitar esos permisos, pero en Supabase las tablas son
--   de supabase_admin y lo más probable es que el revoke de postgres no surta
--   efecto. La tabla del final dice qué pasó de verdad.
--   Plan B, si sale HUECO: apagar los jobs (sección 7) y correr las sondas en
--   un proyecto de Supabase aparte, sin mongli_api ni datos de la API. Los
--   pasos están en docs/sprint/D3-uptime.md.
-- =====================================================================

begin;

do $$
begin
  if to_regclass('public.uptime_probes') is null then
    raise exception 'Falta la migración 0002_uptime.sql: aplícala antes de encender las sondas.';
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 1. Extensiones (los permisos son los que pide la guía de Supabase Cron)
-- ---------------------------------------------------------------------
-- pg_cron, solo si falta. En Supabase, «create extension if not exists» vuelve a
-- correr un script de permisos aunque ya exista, y choca con los grant de abajo
-- («dependent privileges exist»): el archivo no se podría repetir.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
end
$$;
-- Las funciones y tablas de pg_net quedan en "net" de todos modos; con el esquema
-- la extensión no se registra en public (lo marca el Security Advisor).
create extension if not exists pg_net with schema extensions;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

-- Intento de cerrar las tablas de pg_net (ver "Permisos de pg_net" arriba). Si
-- quien corre esto no es dueño de las tablas, Postgres solo avisa y no cambia
-- nada: lo que vale es la comprobación del final, no que esto no falle.
do $$
begin
  revoke all on all tables in schema net from public;
  -- También las secuencias: con setval se reutilizan ids viejos y sus respuestas.
  revoke all on all sequences in schema net from public;
exception when insufficient_privilege then
  raise warning 'No se pudieron quitar los permisos de PUBLIC en net: revisa la tabla del final.';
end
$$;

-- ---------------------------------------------------------------------
-- 2. Esquema privado: PostgREST no lo publica y nadie más entra
-- ---------------------------------------------------------------------
create schema if not exists mongli_jobs;
revoke all on schema mongli_jobs from public;

-- Peticiones enviadas que todavía esperan respuesta.
create table if not exists mongli_jobs.uptime_requests (
  request_id   bigint primary key,   -- id que devuelve net.http_get
  target       text not null,
  requested_at timestamptz not null
);
alter table mongli_jobs.uptime_requests enable row level security;
revoke all on mongli_jobs.uptime_requests from public;

-- Un cuerpo que no es JSON no debe tirar el job ni atorar las demás filas.
create or replace function mongli_jobs.try_jsonb(t text)
returns jsonb
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  return t::jsonb;
exception when others then
  return null;
end
$$;

-- ---------------------------------------------------------------------
-- 3. Enviar
-- ---------------------------------------------------------------------
-- El parámetro "sonda" cambia en cada corrida para que la CDN no conteste
-- con una copia guardada: GET /api/v1/sponsor se guarda 5 minutos y, sin
-- esto, la sonda mediría la caché y no el servicio.
create or replace function mongli_jobs.uptime_send()
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  insert into mongli_jobs.uptime_requests (request_id, target, requested_at)
  select net.http_get(
           url := 'https://mongli-mou.vercel.app' || t.target,
           params := jsonb_build_object('sonda', extract(epoch from now())::bigint::text),
           headers := '{"User-Agent": "mongli-uptime/1"}'::jsonb,
           timeout_milliseconds := 20000
         ),
         t.target,
         now()
  from (values ('/api/v1/status'), ('/api/v1/sponsor'), ('/es')) as t (target)
$$;

-- ---------------------------------------------------------------------
-- 4. Recoger
-- ---------------------------------------------------------------------
-- Cada petición sale de la lista de espera y entra al historial en la misma
-- transacción: ni se pierde ni se cuenta dos veces. La que aún no tiene
-- respuesta se queda esperando a la siguiente vuelta.
create or replace function mongli_jobs.uptime_collect()
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  with listas as (
    delete from mongli_jobs.uptime_requests q
    using net._http_response r
    where r.id = q.request_id
    returning q.target, q.requested_at, r.status_code, r.timed_out, r.error_msg, r.headers,
              case when q.target like '/api/%' then mongli_jobs.try_jsonb(r.content) end as body
  )
  insert into public.uptime_probes (target, checked_at, http_status, ok, detail)
  select target,
         requested_at,
         case when status_code between 100 and 599 then status_code end,
         coalesce(status_code between 200 and 299, false)
           and case target
                 when '/api/v1/status'  then coalesce(body -> 'ok' = 'true'::jsonb, false)
                 when '/api/v1/sponsor' then coalesce(body -> 'available' = 'true'::jsonb, false)
                 else true
               end,
         -- Solo lo que explica una falla: el error de red, qué componentes fallaron y si contestó la caché.
         jsonb_strip_nulls(jsonb_build_object(
           'timed_out', case when timed_out then true end,
           'error', left(error_msg, 300),
           'code', left(body #>> '{error,code}', 60),
           'failing', case when target = '/api/v1/status' then left(nullif(
             jsonb_path_query_array(body, '$.components[*] ? (@.ok == false).id')::text, '[]'), 400) end,
           'cache', left(headers ->> 'x-vercel-cache', 20)
         ))
  from listas
  on conflict (target, checked_at) do nothing
$$;

-- ---------------------------------------------------------------------
-- 5. Limpiar y programar
-- ---------------------------------------------------------------------
-- 60 días completos de CDMX. Una petición con más de un día en espera ya no
-- va a tener respuesta (pg_net las guarda unas 6 horas): se quita de la
-- lista y su turno queda sin dato.
create or replace function mongli_jobs.uptime_purge()
returns void
language sql
set search_path = pg_catalog, pg_temp
as $$
  delete from public.uptime_probes
  where checked_at < (date_trunc('day', now() at time zone 'America/Mexico_City') - interval '60 days')
                     at time zone 'America/Mexico_City';
  delete from mongli_jobs.uptime_requests where requested_at < now() - interval '1 day';
  delete from cron.job_run_details d
  using cron.job j
  where j.jobid = d.jobid
    and j.jobname like 'mongli-uptime-%'
    and d.end_time < now() - interval '60 days';
$$;

-- ¿Qué puede hacer la API en las tablas de pg_net? Permisos efectivos: cuentan
-- los que llegan por PUBLIC. Sin filas = en esta base no existe mongli_api.
create or replace function mongli_jobs.net_access()
returns table (rol text, tabla text, lee boolean, escribe boolean, resultado text)
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select r.rolname::text, c.oid::regclass::text, p.lee, p.escribe,
         case
           when p.lee and p.escribe then 'HUECO: todavía puede leer y escribir'
           when p.escribe then 'HUECO: todavía puede escribir'
           when p.lee then 'HUECO: todavía puede leer'
           else 'Cerrado: no puede leer ni escribir'
         end
  from pg_roles r
  cross join pg_class c
  cross join lateral (
    select has_schema_privilege(r.oid, c.relnamespace, 'usage')
             and case when c.relkind = 'S' then has_sequence_privilege(r.oid, c.oid, 'select')
                      else has_table_privilege(r.oid, c.oid, 'select') end as lee,
           has_schema_privilege(r.oid, c.relnamespace, 'usage')
             and case when c.relkind = 'S' then has_sequence_privilege(r.oid, c.oid, 'update, usage')
                      else has_table_privilege(r.oid, c.oid, 'insert, update, delete, truncate') end as escribe
  ) p
  where r.rolname in ('mongli_api', 'mongli_api_login', 'mongli_worker')
    and c.relnamespace = to_regnamespace('net')
    and c.relkind in ('r', 'p', 'S')
  order by 1, 2
$$;

revoke all on all functions in schema mongli_jobs from public;

-- cron.schedule con nombre actualiza el job si ya existe. Los horarios van en UTC.
select cron.schedule('mongli-uptime-enviar',  '*/5 * * * *',    'select mongli_jobs.uptime_send()');
select cron.schedule('mongli-uptime-recoger', '2-59/5 * * * *', 'select mongli_jobs.uptime_collect()');
select cron.schedule('mongli-uptime-limpiar', '10 9 * * *',     'select mongli_jobs.uptime_purge()');

commit;

-- Última orden del archivo a propósito: el SQL Editor enseña este resultado.
select * from mongli_jobs.net_access();

-- ---------------------------------------------------------------------
-- 6. Comprobar (córrelas aparte, unos 10 minutos después)
-- ---------------------------------------------------------------------
-- Permisos de la API sobre pg_net. Todo debe decir "Cerrado"; si dice "HUECO",
-- aplica el plan B. Repítela después de actualizar pg_net, que puede volver a
-- dar los permisos:
--   select * from mongli_jobs.net_access();
--
-- Dónde quedó registrada la extensión (debe decir "extensions"). Si pg_net ya
-- existía en otro esquema, este archivo no la mueve:
--   select extname, extversion, extnamespace::regnamespace from pg_extension where extname = 'pg_net';
--
-- Los tres jobs, activos:
--   select jobname, schedule, active from cron.job where jobname like 'mongli-uptime-%';
--
-- Últimas corridas de los jobs (status debe ser "succeeded"):
--   select j.jobname, d.status, d.return_message, d.start_time
--   from cron.job_run_details d join cron.job j using (jobid)
--   where j.jobname like 'mongli-uptime-%' order by d.start_time desc limit 10;
--
-- Primeras mediciones (tres destinos por turno):
--   select target, checked_at, http_status, ok, detail
--   from public.uptime_probes order by checked_at desc, target limit 9;
--
-- Peticiones sin respuesta (si crecen, pg_net no está trabajando:
-- select net.worker_restart();):
--   select * from mongli_jobs.uptime_requests order by requested_at;

-- ---------------------------------------------------------------------
-- 7. Apagar
-- ---------------------------------------------------------------------
-- No borra el historial. Desde ese momento cada turno queda sin dato.
--   select cron.unschedule(jobname) from cron.job where jobname like 'mongli-uptime-%';
--
-- Para encenderlo otra vez, vuelve a correr el archivo. Para quitar también
-- las funciones y la lista de espera:
--   drop schema mongli_jobs cascade;
