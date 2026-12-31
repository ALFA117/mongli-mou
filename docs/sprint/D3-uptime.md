# D3: historial de uptime

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** El SQL ya está escrito y probado en memoria, pero **no está aplicado en ningún lado**: hoy no corre ninguna sonda ni hay historial.
> Tareas: D3-03a, D3-03b y D3-04 en [PLAN-SPRINT.md](PLAN-SPRINT.md). La llena Edgar.

Meta del SOW: sondas cada 5 minutos y **14 días o más** de historial en `/estado`.

## 1. Arranque

| Dato | Valor |
|---|---|
| Primera corrida registrada (hora de CDMX y UTC) | |
| Migración `0002_uptime.sql` aplicada (fecha) | |
| `supabase/jobs/cron.sql` aplicado (fecha y commit) | |
| Permisos de pg_net: «Cerrado» o «HUECO» (`mongli_jobs.net_access()`) | |
| Dónde corren las sondas: proyecto de la API o proyecto aparte (plan B) | |
| Destinos: `/api/v1/status`, `/api/v1/sponsor` y `/es` | |
| Huecos en la primera hora (meta: 0) | |
| Primer día completo (el siguiente al arranque) | |

**Fecha límite:** el día del arranque queda a medias, así que los 14 días completos se cuentan desde el siguiente. Para tenerlos al 1 de febrero, las sondas deben estar corriendo a más tardar el **18 de enero**. Se quedan encendidas hasta el checkpoint 2, aunque caiga después del 2 de febrero.

### Cómo se enciende (D3-03b)

> **El 4 de enero se sigue [GUIA-4-ENERO.md](GUIA-4-ENERO.md),** que va directo al plan B: [Supabase confirma](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16) que `postgres` no puede quitar los permisos de `pg_net`, así que «HUECO» es seguro. Lo de abajo explica el porqué.

1. Aplicar [`0002_uptime.sql`](../../supabase/migrations/0002_uptime.sql) después de la 0001: crea la tabla `uptime_probes` y la vista `uptime_daily`.
2. Pegar [`supabase/jobs/cron.sql`](../../supabase/jobs/cron.sql) en el SQL Editor con el rol `postgres`. No es una migración y no lleva secretos. Se puede repetir sin duplicar jobs.
3. Leer la tabla que sale al final y **decidir ahí mismo** (abajo, «Decisión del 4 de enero»).
4. Esperar 10 minutos, correr las consultas de su sección 6 y llenar la tabla de arriba.

| Job | Horario (UTC) | Qué hace |
|---|---|---|
| `mongli-uptime-enviar` | `*/5 * * * *` | Pide los tres destinos con un máximo de 20 s |
| `mongli-uptime-recoger` | `2-59/5 * * * *` | Lee las respuestas y escribe `uptime_probes` |
| `mongli-uptime-limpiar` | `10 9 * * *` | Borra lo que tiene más de 60 días |

### Decisión del 4 de enero: ¿las sondas se quedan en la base de la API?

pg_net da a todos los roles permiso de leer y escribir en sus tablas. Si se queda así, quien pueda correr SQL como `mongli_api` podría falsificar mediciones «arriba» o hacer que la base mande peticiones a otras direcciones. `cron.sql` intenta quitar esos permisos, pero en Supabase no puede, porque las tablas no son del rol `postgres`: el 30-dic-2026 salió «HUECO» en la imagen local de Supabase. Falta repetirlo en el proyecto en la nube, pero conviene llegar al 4 de enero con el plan B listo. El detalle está en [BASE-DE-DATOS.md](../BASE-DE-DATOS.md), sección 13.

| `select * from mongli_jobs.net_access();` dice | Qué se hace |
|---|---|
| «Cerrado» en todas las filas | Las sondas se quedan en el proyecto de D3-01. Repetir la consulta después de cada actualización de pg_net |
| «HUECO» en alguna | **Plan B** |
| Ninguna fila | No existe `mongli_api` en esa base: revisar que sea el proyecto correcto y que la 0001 esté aplicada. En el proyecto del plan B es lo esperado |

**Plan B: un proyecto de Supabase solo para las sondas, sin `mongli_api`.**

1. Apagar los jobs en el proyecto de la API (la orden está abajo).
2. Crear el proyecto aparte y confirmar antes que el plan de la cuenta lo permite. No se le aplica la 0001 y la API nunca se conecta a él.
3. Aplicar la 0002 **sin sus tres órdenes para `mongli_api`** (la política `uptime_probes_read` y los dos `grant select`): ese rol no existe ahí y fallarían.
4. Correr `cron.sql` completo. `net_access()` no debe dar filas.
5. Si ya había mediciones, anotar en la sección 4 el cambio de proyecto. No se copian ni se mezclan sin decirlo.

Lo que cuesta: `/estado` (D3-04) ya no puede leer el historial con la conexión de la API. Tampoco sirve crear un rol de login en ese proyecto, porque heredaría los mismos permisos de pg_net. Habría que leer `uptime_daily` por PostgREST, que no publica `net`, y darle permiso de lectura solo a esa vista. **Está por diseñar y probar.**

Para apagarlo (no borra el historial): `select cron.unschedule(jobname) from cron.job where jobname like 'mongli-uptime-%';`

## 2. Cómo se cuenta

- El día se divide en turnos de 5 minutos: 288 por destino en un día completo. Dos mediciones en el mismo turno cuentan una vez, y si alguna falló, el turno es caída.
- **Arriba:** respuesta 2xx y, en la API, además `ok: true` (`/api/v1/status`) o `available: true` (`/api/v1/sponsor`).
- **Caída:** error HTTP, sin conexión, más de 20 s o un cuerpo que no dice lo esperado. La tabla no deja guardar un «arriba» sin respuesta 2xx.
- **Sin dato:** el turno no tiene medición, porque el job no corrió o porque pg_net no dejó registro de la petición. Nunca cuenta como «arriba». Los días sin ninguna fila también salen en la vista.
- El porcentaje va sobre los turnos esperados, con los que quedaron sin dato a la vista.
- La sonda agrega `?sonda=<hora>` a cada dirección para que la CDN no responda con una copia guardada de la API. `/es` es una página estática, así que mide que el sitio se entrega, no que el servidor calcule algo.
- `available` en `/api/v1/sponsor` no mide el saldo. El saldo está en el componente `sponsor` de `/api/v1/status`: sale en `ok: false` con menos de 1,000 XLM, pero solo baja el `ok` general cuando ya no puede pagar (menos de 21 XLM).
- `/api/v1/status` también depende de terceros (Horizon, RPC, Friendbot y tipo de cambio): una caída suya cuenta como caída. `detail.failing` dice qué componente falló.
- **`latency_ms` queda vacío.** pg_net no guarda cuánto tardó cada respuesta, así que no se publica un tiempo de respuesta.
- Los días van en hora de CDMX.

```sql
-- Por día y destino: turnos esperados, medidos, arriba, caídas, sin dato y porcentaje
select * from uptime_daily order by day, target;

-- Días completos con al menos el 95 % de los turnos medidos en los 3 destinos
select count(*) as dias_completos
from (
  select day
  from uptime_daily
  where day < (now() at time zone 'America/Mexico_City')::date
    and runs >= 274   -- 95 % de 288
  group by day
  having count(*) = 3
) dias;

-- Huecos de más de 7.5 minutos entre dos corridas del mismo destino
select target, anterior, checked_at as siguiente, checked_at - anterior as hueco
from (
  select target, checked_at,
         lag(checked_at) over (partition by target order by checked_at) as anterior
  from uptime_probes
) t
where checked_at - anterior > interval '7 minutes 30 seconds'
order by checked_at;

-- Caídas, con su causa
select checked_at at time zone 'America/Mexico_City' as hora_cdmx, target, http_status, detail
from uptime_probes
where not ok
order by checked_at;
```

## 3. Cortes

| Fecha | Días completos | Uptime `/api/v1/status` | Uptime `/api/v1/sponsor` | Uptime `/es` | Corridas sin dato |
|---|---|---|---|---|---|
| 10 ene | | | | | |
| 17 ene | | | | | |
| 24 ene | | | | | |
| 31 ene | | | | | |
| 2 feb (cierre) | | | | | |
| Checkpoint 2 (fecha por confirmar con BAF) | | | | | |

## 4. Caídas y huecos

Procedimiento: [RUNBOOK-TESTNET.md](../RUNBOOK-TESTNET.md), sección 6. No se borra nada del historial.

| Inicio | Fin | Destino | Caída o sin dato | Causa | Qué se hizo |
|---|---|---|---|---|---|
| | | | | | |
