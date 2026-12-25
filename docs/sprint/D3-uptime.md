# D3: historial de uptime

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Plantilla vacía: hoy no existe la tabla de sondas ni hay ninguna corrida registrada.
> Tareas: D3-03a, D3-03b y D3-04 en [PLAN-SPRINT.md](PLAN-SPRINT.md). La llena Edgar.

Meta del SOW: sondas cada 5 minutos y **14 días o más** de historial en `/estado`.

## 1. Arranque

| Dato | Valor |
|---|---|
| Primera corrida registrada (hora de CDMX y UTC) | |
| Migración `0002_uptime.sql` aplicada (fecha) | |
| `supabase/jobs/cron.sql` aplicado (fecha y commit) | |
| Destinos: `/api/v1/status`, `/api/v1/sponsor` y `/es` | |
| Huecos en la primera hora (meta: 0) | |
| Primer día completo (el siguiente al arranque) | |

**Fecha límite:** el día del arranque queda a medias, así que los 14 días completos se cuentan desde el siguiente. Para tenerlos al 1 de febrero, las sondas deben estar corriendo a más tardar el **18 de enero**. Se quedan encendidas hasta el checkpoint 2, aunque caiga después del 2 de febrero.

## 2. Cómo se cuenta

- Cada destino debe tener 288 corridas por día completo.
- Una petición que falla cuenta como **caída**. Una corrida que no ocurrió es **sin dato**, nunca «arriba».
- El porcentaje se publica sobre las corridas esperadas, con las corridas sin dato a la vista.
- `GET /api/v1/sponsor` puede venir de la CDN con unos minutos de atraso, y su `available` no mide el saldo.
- Los días van en hora de CDMX.

El SQL usa las columnas previstas en D3-03a. Hay que revisarlo cuando la tabla exista.

```sql
-- Por día y destino
select (checked_at at time zone 'America/Mexico_City')::date as dia,
       target,
       count(*)                                          as corridas,
       288 - count(*)                                    as sin_dato,
       count(*) filter (where not ok)                    as caidas,
       round(100.0 * count(*) filter (where ok) / 288, 2) as uptime_pct
from uptime_probes
group by 1, 2
order by 1, 2;

-- Días completos con al menos el 95 % de las corridas en los 3 destinos
select count(*) as dias_completos
from (
  select dia
  from (
    select (checked_at at time zone 'America/Mexico_City')::date as dia, target, count(*) as n
    from uptime_probes
    group by 1, 2
  ) por_destino
  where n >= 274   -- 95 % de 288
  group by dia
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
