# Guía del 4 de enero: encender la base de datos y las sondas

> La sigue **Edgar**, en orden. Cada paso dice qué hacer, **qué debes ver** y qué hacer si sale otra cosa. Si algo no se parece a lo que dice aquí, detente ahí: nada de esto tiene que terminarse ese mismo día.
>
> **Escrita el 31-dic-2026.** Las migraciones, las contraseñas y las sondas se ensayaron en dos bases locales con la imagen de Supabase (Postgres 17.12). **Sin ensayar:** el panel, el token, el CLI contra la nube y la conexión por el pooler. Sus pasos salen de la documentación y del código público de Supabase, así que algún botón puede llamarse distinto.
>
> Tareas: D3-01, D3-02 y D3-03b de [PLAN-SPRINT.md](PLAN-SPRINT.md).

## Qué va a quedar

| Proyecto de Supabase | Para qué | Qué lleva |
|---|---|---|
| **mongli-api** | Guardar las órdenes, llaves y asientos | Migraciones 0001, 0002 y 0003. **Sin `pg_net`** |
| **mongli-sondas** | Medir cada 5 minutos si el sitio responde | La 0002 recortada y `cron.sql`. Ningún dato de la API |

**Por qué son dos.** Las sondas usan `pg_net`, y en Supabase cualquier rol que entre a esa base puede leer y escribir en sus tablas. [Supabase confirma](https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16) que ese permiso no se puede quitar. Con todo junto, quien lograra correr SQL como la API podría falsificar las mediciones. Es el «plan B» de [D3-uptime.md](D3-uptime.md), que pasa a ser el plan.

**Lo único con prisa son las sondas (parte B).** Si el día se complica, haz la parte B y deja la A para el martes. Las sondas tienen que estar corriendo a más tardar el **18 de enero**.

## Reglas del día

- **Todo con cuentas personales.** Antes de crear algo, revisa arriba en el panel que la organización sea la tuya y no la de la empresa.
- **Ninguna contraseña, token ni cadena de conexión va en un chat** (tampoco con Claude), en el repo ni en una captura. Van en tu gestor de contraseñas.
- **No copies la llave `service_role` a ningún lado.** No la usamos.
- **Copiar deja rastro.** Hoy pasarán por el portapapeles un token y contraseñas. Si tu Mac guarda un historial del portapapeles (Ajustes del Sistema → Spotlight), apágalo antes de empezar.
- Los comandos los corres tú en la app **Terminal**, no Claude: el CLI de Supabase pide que una persona confirme.

## Antes de empezar

1. **¿Cuántos proyectos activos tienes?** El plan gratuito permite **2 por persona**, sumando todas las organizaciones donde eres dueño o administrador. Los pausados no cuentan. Entra a [supabase.com/dashboard](https://supabase.com/dashboard) y cuéntalos.

   | Proyectos activos que ya tienes | Qué hacer |
   |---|---|
   | 0 | Creas los dos |
   | 1 | Tú creas `mongli-api` y **Diego crea `mongli-sondas`** en su cuenta personal |
   | 2 | Hoy no puedes crear ninguno. **Diego hace la parte B** en su cuenta, y la parte A espera a que decidas qué pausar o si pagas un plan. No pauses un proyecto que alguien esté usando |

   - **Para que Diego lo cree,** él también debe tener menos de 2 activos. Que lo haga en su propia organización y no te agregue como administrador: ese proyecto contaría en tu límite.
   - **Si tienes 1 y Diego no puede ese día,** usa tu lugar para `mongli-sondas`: es lo que tiene prisa. Con eso llegas a 2, así que `mongli-api` tendrá que esperar a que se libere un lugar o a que paguen un plan. Decídanlo pronto: Diego la necesita en la primera semana.
   - **Si ninguno de los dos tiene lugar,** no enciendas las sondas en otra parte: avísale a Claude. El límite es el 18 de enero.
2. Abre la Terminal y entra al proyecto con la última versión de `main`:

   ```bash
   cd ~/Documents/personal/mongli-mou && git switch main && git pull && git status -sb && ls scripts/clave-rol.mjs
   ```

   Git escribe varias líneas; es normal. **Las dos últimas deben ser** `## main...origin/main` y `scripts/clave-rol.mjs`. Si entre esas dos hay otras, o dice que ese archivo no existe, detente y pregúntale a Claude. No borres nada.
3. Revisa el CLI:

   ```bash
   supabase --version
   ```

   **Debes ver** un número que empiece con `3.`. Con la versión 2 los comandos de esta guía son distintos.

---

## Parte A. La base de la API

### A1. Crear el proyecto

En el panel: **New project**.

| Campo | Valor |
|---|---|
| Organization | La tuya, personal |
| Name | `mongli-api` |
| Database password | Usa el generador y guárdala en tu gestor como «mongli-api · postgres» |
| Region | **East US (North Virginia)**, `us-east-1`. No elijas solo «Americas»: puede caer en otra región |
| Enable Data API | **Apagado** |
| Enable RLS on new tables automatically | **Apagado** |
| Postgres Type | Postgres (el normal, no OrioleDB) |

**Ojo con el RLS automático.** Suena más seguro, pero aquí rompe la base: también lo enciende en dos tablas de consulta que la API necesita leer (`status_transitions` y `kyc_level_limits`), y se quedaría viéndolas vacías. Nuestras migraciones ya encienden el RLS donde va y cierran lo demás.

**Debes ver** el proyecto activo después de unos minutos. En **Project Settings → General** copia el **Project ID** (el «ref»: 20 letras) y guárdalo en tu gestor junto a la contraseña. No lo publiques.

**Si la región quedó mal,** borra el proyecto y créalo otra vez ahora, que está vacío. Después ya no se puede cambiar.

### A2. Darle permiso al CLI solo por hoy

1. Abre [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens). **Mira que la cuenta sea la tuya, personal.** Crea un token nuevo, con acceso limitado:

   | Dato | Valor |
   |---|---|
   | Nombre | `4-enero` |
   | Vencimiento | El más corto que ofrezca |
   | Recursos | Solo el proyecto `mongli-api` |
   | Database | Read and write |
   | Projects (account-wide) | Read only |
   | Connection pooling | Read only |
   | Production branches | Read only |

   No uses «Create legacy token»: da acceso a toda tu cuenta. El token se ve **una sola vez** y sus permisos no se pueden cambiar. Si te equivocas, bórralo y crea otro.
2. En la Terminal, corre esto, pega el token y presiona Enter. No se verá nada al pegar:

   ```bash
   read -s "SUPABASE_ACCESS_TOKEN?Token: "; export SUPABASE_ACCESS_TOKEN
   ```

3. Guarda también el Project ID. Corre esto, pégalo y presiona Enter:

   ```bash
   read "REF?Project ID de mongli-api: "
   ```

4. Comprueba que el token sirve:

   ```bash
   supabase projects list
   ```

   **Debes ver** `mongli-api`, con el mismo Project ID. **Si aparece uno de la empresa, detente** y borra el token: lo creaste con otra cuenta.

**Si sale un error de permisos** (aquí o en A3), borra el token y crea otro con el permiso que nombre el error.

**Si cierras la ventana,** se pierden los dos datos. En la nueva, primero `cd ~/Documents/personal/mongli-mou` y luego repite los pasos 2 y 3. Después de terminar A3 ya solo hace falta el 3.

### A3. Aplicar las migraciones

1. Ver qué haría, sin tocar nada:

   ```bash
   supabase db push --remote="$REF" --dry-run
   ```

   **Debes ver** exactamente estas tres: `0001_mongli_core.sql`, `0002_uptime.sql` y `0003_operacion.sql`. **Si sale una 0004 o mayor, detente:** o no estás en `main`, o ya se integró el PR 22. **Si dice `Remote database is up to date`** y no lista nada, estás en otra carpeta.
2. Aplicarlas. Va a preguntar; la respuesta por omisión es «no», así que escribe `y`:

   ```bash
   supabase db push --remote="$REF"
   ```

3. Comprobar:

   ```bash
   supabase migration list --remote="$REF"
   ```

   **Debes ver** 0001, 0002 y 0003 en las dos columnas, la local y la remota.

**Si pide la contraseña de la base,** es la de «mongli-api · postgres».
**Si una falla,** esa migración se deshace sola y las anteriores se quedan. No la edites ni la corras por pedazos: copia el mensaje de error (no trae secretos, pero revísalo) y pásaselo a Claude.

Cuando las tres estén aplicadas, el token ya no hace falta. **Bórralo en el panel** y quítalo de la ventana:

```bash
unset SUPABASE_ACCESS_TOKEN
```

### A4. Revisar que quedó cerrada

En el SQL Editor **de `mongli-api`** (revisa el nombre del proyecto arriba), con el rol `postgres`, pega y corre:

```sql
select
  (select count(*) from pg_roles
    where rolname in ('mongli_api', 'mongli_api_login', 'mongli_worker')
      and not rolsuper and not rolbypassrls) as roles,
  (select count(*) from pg_proc
    where pronamespace = 'public'::regnamespace
      and has_function_privilege('anon', oid, 'execute')) as funciones_anon,
  (select count(*) from pg_class
    where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'p')
      and (has_table_privilege('anon', oid, 'select, insert, update, delete')
        or has_table_privilege('authenticated', oid, 'select, insert, update, delete'))) as tablas_abiertas,
  (select count(*) from pg_extension where extname = 'pg_net') as pg_net,
  (select count(*) from pg_class
    where oid in ('public.status_transitions'::regclass, 'public.kyc_level_limits'::regclass)
      and relrowsecurity) as rls_de_mas;
```

| Columna | Debes ver | Si sale otra cosa |
|---|---|---|
| `roles` | 3 | Falta la 0003: regresa a A3 |
| `funciones_anon` | 0 | Detente y avisa. Puede ser el RLS automático, que agrega una función propia |
| `tablas_abiertas` | 0 | Detente y avisa. No pongas contraseñas todavía |
| `pg_net` | 0 | Si corriste `cron.sql` aquí, ve a la última sección. Si no, alguien encendió la extensión: avisa antes de seguir |
| `rls_de_mas` | 0 | Se quedó encendido el RLS automático. Avisa antes de seguir |

Después abre el **Security Advisor** (menú **Advisors**; puede llamarse **Issues**). Los avisos «RLS enabled, no policy» de nivel INFO son esperados: son tablas a las que solo entra el dueño. **Cualquiera de nivel ERROR es para detenerse.**

### A5. Contraseña de la conexión de la API

```bash
node scripts/clave-rol.mjs mongli_api_login
```

El script va paso a paso: primero deja la contraseña en el portapapeles, para que la guardes como «mongli-api · mongli_api_login», y después deja el SQL, para pegarlo en el SQL Editor **de `mongli-api`**. **Debes ver** `Success. No rows returned`.

**Si dice `role "mongli_api_login" does not exist`,** estás en `mongli-sondas`. Cambia de proyecto y pega el mismo SQL, sin presionar Enter en el script hasta que salga bien.

**Si te equivocas** (presionaste Enter antes de guardarla, o cerraste la ventana), corre el script otra vez desde el principio. Saldrá otra contraseña: guarda la nueva y corre el SQL nuevo.

No escribas tú un `alter role … with password '…'` con la contraseña a la vista: Supabase guarda ese texto en sus estadísticas. El script manda solo el verificador.

`mongli_worker` se queda **sin contraseña** por ahora. Sin ella nadie puede entrar con ese rol, y todavía no hay código que lo use.

### A6. Probar esa conexión

**Si abriste otra ventana después de A3,** entra a la carpeta y repite solo el paso 3 de A2 (Project ID). El token ya no hace falta.

1. En el panel, botón **Connect** → **Transaction pooler** (puerto `6543`). Copia solo el **host**; se parece a `aws-0-us-east-1.pooler.supabase.com`. Corre esto, pégalo y presiona Enter:

   ```bash
   read "ANFITRION?Host del pooler: "
   ```

2. En el panel, **Database → Settings → SSL Configuration → Download certificate**. No es secreto: sirve para comprobar que de verdad hablas con Supabase. Mira que haya quedado en Descargas:

   ```bash
   ls ~/Downloads/prod-ca-2021.crt
   ```

   Si se llama distinto, cambia el nombre en el siguiente comando.
3. Enciende Docker. En esta Mac no hay una app que abrir; se enciende así (si ya estaba encendido, no pasa nada):

   ```bash
   colima start
   ```

4. En la misma ventana:

   ```bash
   docker run --rm -it --mount type=bind,source="$HOME/Downloads/prod-ca-2021.crt",target=/ca.crt,readonly public.ecr.aws/supabase/postgres:17.12.0.000 psql "host=${ANFITRION:?falta el host} port=6543 user=mongli_api_login.${REF:?falta el Project ID} dbname=postgres sslmode=verify-full sslrootcert=/ca.crt" -c "select current_user, (select count(*) from public.apps) as apps, has_schema_privilege('auth','usage') as ve_auth"
   ```

   Pide la contraseña de `mongli_api_login`; no se ve al pegarla.

   **Debes ver** `mongli_api_login`, `0` y `f`.

| Si sale | Qué es |
|---|---|
| `password authentication failed` | Usuario o contraseña. El usuario lleva punto y el ref: `mongli_api_login.<ref>`. Espera un minuto y prueba **una** vez más. Si vuelve a fallar, repite A5 y espera 2 minutos antes de probar |
| `falta el host` o `falta el Project ID` | Se perdió ese dato: repite el paso 1, o el paso 3 de A2 |
| `Cannot connect to the Docker daemon` o `failed to connect to the docker API` | Docker está apagado: `colima start` y repite |
| `certificate verify failed` | El certificado no es el de este proyecto. Descárgalo otra vez. **No lo resuelvas quitando `verify-full`** |
| `Circuit breaker open` | Demasiados intentos. Espera 2 minutos sin tocar nada |
| `t` en `ve_auth` | Ese rol tiene permisos de más. Detente y avisa |

---

## Parte B. Las sondas

La hace quien vaya a ser dueño del proyecto.

**Si es Diego:**

- Hace de B1 a B6 en su cuenta, incluido el recordatorio de B6, y le manda a Edgar las tablas de B4 y B5.
- En los comandos cambia `~/Documents/personal/mongli-mou` por la carpeta de su copia, con `main` al día.
- Si no usa Mac, `pbcopy` no existe. Edgar corre el comando de B2 en la suya y le manda el SQL, que no lleva secretos. `cron.sql` se copia desde GitHub.

### B1. Crear el proyecto

Igual que en A1, con el nombre `mongli-sondas`, **Data API apagada** y **RLS automático apagado**. Guarda su contraseña aparte.

### B2. Crear la tabla del historial

En este proyecto no existe `mongli_api`, así que se usa la 0002 sin las tres órdenes que la mencionan. Este comando la recorta y la deja en el portapapeles:

```bash
cd ~/Documents/personal/mongli-mou && { echo "begin;"; sed '/^create policy uptime_probes_read/,/^grant select on uptime_daily/d' supabase/migrations/0002_uptime.sql; echo "commit;"; } | pbcopy; pbpaste | grep -c "create table uptime_probes"; pbpaste | grep -c mongli_api
```

**Debes ver** `1` y debajo `0`. Si sale otra cosa, no lo pegues: revisa la carpeta.

En el SQL Editor **de `mongli-sondas`** (revisa el nombre del proyecto arriba), pega y corre. **Debes ver** `Success. No rows returned`.

**Si dice `relation "uptime_probes" already exists`,** estás en `mongli-api` o ya lo habías corrido. No cambió nada.

### B3. Encender las sondas

```bash
cd ~/Documents/personal/mongli-mou && pbcopy < supabase/jobs/cron.sql; pbpaste | grep -c "^select cron.schedule("
```

**Debes ver** `3`. Pega y corre en el mismo SQL Editor. Si avisa que la consulta tiene operaciones destructivas, es normal: el archivo trae las órdenes para limpiar lo que pase de 60 días.

**Debes ver** `Success. No rows returned`. **Si sale una tabla con filas que dicen «HUECO»,** estás en `mongli-api`: ve a «Si encendiste las sondas en el proyecto equivocado», abajo.

El archivo se puede repetir sin duplicar nada.

### B4. Comprobar a los 10 minutos

En el SQL Editor **de `mongli-sondas`**:

```sql
select target, checked_at at time zone 'America/Mexico_City' as hora, http_status, ok, detail
from public.uptime_probes order by checked_at desc, target limit 9;
```

**Debes ver** tres filas por turno (`/api/v1/status`, `/api/v1/sponsor` y `/es`), con `200` y `true`.

| Si sale | Qué hacer |
|---|---|
| `does not exist` | La tabla no se creó: repite B2 y B3 |
| Nada | Revisa que no estés en `mongli-api`: ahí esta tabla existe y siempre está vacía. Si estás en el correcto, espera otros 5 minutos. Si sigue vacío: `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 10;` y pásale el resultado a Claude |
| `ok` en `false` | La sonda funciona y encontró una falla. Mira `detail` y abre [mongli-mou.vercel.app/es/estado](https://mongli-mou.vercel.app/es/estado). **No borres esa fila** |

### B5. Comprobar a la hora

En el mismo SQL Editor:

```sql
select target, count(*) as mediciones, min(checked_at) as primera
from public.uptime_probes group by target order by target;
```

**Debes ver** 11 o 12 mediciones por destino. Mándale a Claude esa tabla: con la columna `primera` se llena el arranque en [D3-uptime.md](D3-uptime.md). El día 1 completo es el siguiente al arranque: el **5 de enero**, si las enciendes el 4.

### B6. Que Supabase no lo pause

Un proyecto gratuito se puede pausar tras 7 días con poca actividad, y **Supabase no dice que las sondas cuenten como actividad**. Una pausa deja un hueco en los 14 días.

- Pon un recordatorio cada **lunes y jueves** hasta el checkpoint 2: entrar a `mongli-sondas` y correr la consulta de B4.
- Vigila el correo de esa cuenta, también el spam: Supabase avisa más o menos una semana antes.
- La única garantía es un plan de pago. Es decisión de ustedes; no hace falta para empezar.

`mongli-api` tiene el mismo riesgo mientras el sitio no lo use. Una pausa ahí no borra nada: se reactiva desde el panel.

---

## Al terminar

1. Confirma que borraste el token `4-enero` y cierra esa ventana de la Terminal. Si tu Mac guarda historial del portapapeles, bórralo.
2. En `mongli-api`, revisa la lista de consultas del SQL Editor y borra la del `alter role`, si se guardó.
3. Comprueba que el sitio sigue igual: [mongli-mou.vercel.app](https://mongli-mou.vercel.app). Nada de lo de hoy lo toca.
4. Mándale a Claude, **sin secretos**: la tabla de A4, el resultado de A6, si el Security Advisor marcó algún ERROR, y las tablas de B4 y B5.

Con eso Claude anota las fechas en [D3-uptime.md](D3-uptime.md) y en [BASE-DE-DATOS.md](../BASE-DE-DATOS.md), y prepara la entrada de la bitácora.

## Lo que NO se hace hoy

- **No se pone `DATABASE_URL` en Vercel.** El sitio de hoy no la lee. Va con el PR 22 de Diego, y en este orden: aplicar sus migraciones (0004 en adelante) → guardar en Vercel `DATABASE_URL` y `DATABASE_CA_CERT` → desplegar.
- **No se enciende el reloj de los reintentos** (`/api/v1/webhooks/deliver`). El trabajo todavía no está escrito. Lleva `CRON_SECRET`, y con `pg_net` cualquier rol que entre a esa base podría leerlo. Por eso iría en `mongli-sondas`, donde no se crean roles de login, y nunca en `mongli-api`. Si el dueño de ese proyecto es Diego, el secreto quedaría en su cuenta.
- **`/estado` todavía no muestra el historial.** Falta diseñar cómo lo lee desde `mongli-sondas` (D3-04). Las mediciones se guardan desde hoy de todos modos.

## Si encendiste las sondas en el proyecto equivocado

Si corriste `cron.sql` en `mongli-api`, córrele esto ahí mismo. Apaga las sondas y quita `pg_net`; no toca las tablas de la API. El editor avisará que hay operaciones destructivas: aquí es normal, confirma.

```sql
select cron.unschedule(jobname) from cron.job where jobname like 'mongli-uptime-%';
drop schema if exists mongli_jobs cascade;
drop extension if exists pg_net;
```

Después repite A4: `pg_net` debe salir en `0`. Luego abre `mongli-sondas` (no crees otro) y sigue con B3. Si ahí todavía no corriste B2, empieza por B2.
