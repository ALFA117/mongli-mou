# Base de datos de Mongli.mou

> Migraciones: `supabase/migrations/0001_mongli_core.sql`, `0002_uptime.sql`, `0003_operacion.sql`, `0004_ramp_test_orders.sql`, `0005_etherfuse_events.sql` y `0006_order_notifications.sql` · Jobs que se aplican a mano: `supabase/jobs/cron.sql` · Pruebas: `scripts/test-db.mjs` · Postgres 15+ (Supabase) y PGlite (pruebas en memoria).
> Base de diseño: `docs/investigacion/08-arquitectura-datos-seguridad.md` (§6 a §10).

La idea central es que **la base de datos se defiende sola**. Aunque la API tenga un bug, los `CHECK`, triggers, llaves foráneas compuestas y RLS no dejan guardar un estado imposible: un asiento que no cuadra, un salto de estado ilegal, una CLABE con dígito verificador malo, un cliente nivel 0 moviendo dinero o una bitácora editada.

---

## 1. Cómo correr las pruebas

```bash
cd mongli-mou   # raíz del repo
node scripts/test-db.mjs
```

- Usa `@electric-sql/pglite` (Postgres real compilado a WebAssembly, **en memoria**). No necesita Docker, Supabase ni red.
- Antes de migrar crea los roles `anon` y `authenticated` con los privilegios por defecto que les da Supabase, para probar que la migración se los quita.
- Aplica todos los `supabase/migrations/*.sql` en orden y corre 71 pruebas con `node:assert` (más de 300 comprobaciones). 16 de ellas son adversariales y 8 son regresiones de la auditoría de datos, `DAT-*` (sección 12). 12 cubren la 0003 (sección 12 bis); 5, la 0002 y `supabase/jobs/cron.sql`, este último con `pg_cron` y `pg_net` simulados, incluidos los permisos que da pg_net (sección 13), y las últimas 6, de la 0004 a la 0006 (secciones 14 a 16).
- Tarda pocos segundos. Sale con código 1 si algo falla, así que sirve tal cual en CI.

Resultado actual:

```
71/71 pruebas pasaron en 8.9 s.
```

La API contra la base se prueba en `tests/ramp-orders-db.test.ts` y `tests/etherfuse-webhook.test.ts`: usan PGlite, o un Postgres de verdad (con transacciones simultáneas) si pones `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgres://… pnpm exec tsx --test tests/ramp-orders-db.test.ts tests/etherfuse-webhook.test.ts
```

### Base local para desarrollar

```bash
node scripts/db-local.mjs next dev
```

Abre PGlite con los datos en `.data/pg` (fuera de git), aplica las migraciones que falten y corre `next dev` con `DATABASE_URL` puesta. Sin comando, solo deja la base abierta. No necesita Docker ni instalar Postgres. Si una migración que ya estaba aplicada cambió o ya no existe, aparta la base anterior en `.data/pg-anterior-…` (no la borra) y abre una nueva.

## 2. Cómo aplicarla en Supabase

```bash
supabase link --project-ref <ref>
supabase db push            # aplica supabase/migrations/*.sql, en orden (0001 a 0006)
```

o pegar cada archivo, en orden, en el SQL Editor. Las migraciones no usan extensiones (`gen_random_uuid()` y `sha256()` son nativas).

En el servidor van dos variables: `DATABASE_URL` (la del pooler en modo transacción, puerto 6543) y `DATABASE_CA_CERT`, el certificado raíz de Supabase (Database → Settings → SSL Configuration). La API siempre verifica el certificado y Supabase firma con su propia autoridad, así que sin él la conexión se rechaza.

Después, la API del servidor debe conectarse **directo** con un rol de login propio, `mongli_api_login`, que solo hereda de **`mongli_api`** (sin `BYPASSRLS`). Nunca con `service_role` ni con el dueño de las tablas. La 0001 crea `mongli_api`; la 0003, el rol de login, sin contraseña. La pone una persona con `alter role mongli_api_login with password '…'` y la consulta se borra después del SQL Editor, que guarda lo que se corre.

```sql
-- Conexión abierta como mongli_api_login: no lleva SET ROLE.
begin;
select set_config('app.current_app_id', '<uuid de la app>', true),
       set_config('app.current_mode',   'test',              true),   -- o 'live'
       set_config('app.actor',          'api_key:mm_test_Ab12Cd34', true);
-- ... consultas de la petición ...
commit;
```

Con esa conexión también vale bajar a `set local role mongli_api` en cada transacción: un `RESET ROLE` regresa a `mongli_api_login`, que no puede nada más.

El tercer argumento `true` hace que el valor dure solo la transacción (obligatorio con el pooler de Supabase en modo transacción). Los roles `anon` y `authenticated` quedan sin permisos sobre estas tablas: nada de esto se expone por PostgREST al navegador.

⚠️ **No uses `set local role mongli_api` sobre una conexión del dueño (`postgres`).** Un `RESET ROLE` inyectado en cualquier consulta devuelve la sesión al dueño, que se salta el RLS y ve todas las apps. Con el rol de login propio, `RESET ROLE` regresa a `mongli_api_login`, que no tiene más permisos que la API.

**Migraciones siguientes:** la 0001 cambia los permisos por omisión del rol que la corre. Lo que ese rol cree después en `public` nace cerrado para `anon` y `authenticated`, y sus funciones nacen sin `EXECUTE` para PUBLIC (esto último en cualquier esquema). Cada migración debe dar a `mongli_api` los `GRANT` que necesite, también el `EXECUTE` de sus funciones, y prender el RLS de sus tablas. No cubre lo que cree otro rol (por ejemplo `supabase_admin`). Falta confirmarlo en el Supabase real.

---

## 3. Diagrama de tablas

```
                               ┌──────────────────────┐
                               │ apps (tenant)        │  live_enabled, status
                               └──────────┬───────────┘
        ┌───────────────┬─────────────────┼──────────────────┬───────────────────┬─────────────────┐
        ▼               ▼                 ▼                  ▼                   ▼                 ▼
 ┌─────────────┐ ┌──────────────┐ ┌────────────────┐ ┌─────────────────┐ ┌───────────────┐ ┌──────────────┐
 │ api_keys    │ │ customers    │ │ ledger_accounts│ │ idempotency_keys│ │ webhook_      │ │ audit_log    │
 │ prefix,hash │ │ kyc_level ───┼─┼─► kyc_level_   │ │ (app,modo,key)! │ │ endpoints     │ │ seq, hash,   │
 │ scopes,mode │ │ límites      │ │   limits       │ │ request_hash    │ │ url segura    │ │ prev_hash    │
 └─────────────┘ └──────┬───────┘ └───────┬────────┘ │ response frozen │ └──────┬────────┘ │ append-only  │
                        │                 │          └─────────────────┘        │          └──────────────┘
          ┌─────────────┼──────────┐      │                                     ▼
          ▼             ▼          ▼      ▼                            ┌─────────────────┐
 ┌──────────────┐ ┌────────────┐  (FK) ┌──────────────────┐            │ webhook_        │
 │ ramp_orders  │ │verifications│      │ ledger_entries   │            │ deliveries      │
 │ máquina de   │ │ hash+máscara│      │ debit|credit,    │◄─┐         │ intentos, next, │
 │ estados      │ │ pass/fail   │      │ amount>0, asset  │  │         │ (endpoint,event)!│
 └──────┬───────┘ └────────────┘       └──────────────────┘  │         └─────────────────┘
        ▼                                                    │
 ┌──────────────────┐                  ┌──────────────────┐  │
 │ ramp_order_events│                  │ ledger_          │──┘
 │ (historial)      │                  │ transactions     │  pending → posted | archived
 └──────────────────┘                  └──────────────────┘

 Catálogos globales (sin RLS, solo lectura para la API): status_transitions, kyc_level_limits
 Vista: ledger_account_balances (security_invoker: respeta RLS)
 Plataforma (0002, sin app_id): uptime_probes ──► vista uptime_daily (security_invoker)
```

Todas las tablas de negocio llevan `app_id` y `mode` (`test` | `live`). Las relaciones entre tablas de negocio usan **llaves foráneas compuestas** `(id, app_id, mode)`, así que es imposible ligar una orden, cuenta o entrega a un cliente/endpoint de otra app o de otro modo.

### Resumen por tabla

| Tabla | Para qué | Lo que la base garantiza |
|---|---|---|
| `apps` | Tenant ("tu propio Mongli") | slug con formato; sin `live_enabled` no hay llaves, rampas ni transacciones live; una app no activa no abre rampas |
| `api_keys` | Llaves `mm_test_…` / `mm_live_…` | Solo prefijo + sha256 (32 bytes); prefijo coincide con el modo; scopes de una lista cerrada; live exige `apps.live_enabled`; hash/prefijo/modo inmutables; revocación definitiva; `expires_at` solo se puede acortar; no se borran ni truncan; alta, cambio de scopes, cambio de vigencia y revocación van a `audit_log` |
| `kyc_level_limits` | Topes por nivel 0–3 (centavos MXN) | por operación ≤ diario ≤ mensual; los topes no bajan al subir de nivel |
| `customers` | Usuarios finales de la app | `kyc_level` entre 0 y 3 (CHECK + FK); correo en minúsculas; teléfono E.164; límites propios nunca mayores al tope del nivel; nivel 2 o más exige `kyc_verified_at`; el alta y los cambios de nivel, estado y límites van a `audit_log` (sin PII) |
| `ledger_accounts` | Plan de cuentas por app y modo | `normal_balance` coherente con el tipo; escala 2 para MXN y 7 para XLM/USDC; código, activo y tipo inmutables; una cuenta de cliente siempre es `liability` sin `allow_negative`; la API no puede fijar `allow_negative` al crear la cuenta ni cambiarlo después |
| `ledger_transactions` | Encabezado de cada movimiento | Nace en `pending`; solo `pending → posted|archived`; `posted_at` lo pone la base; idempotente por `(app, modo, llave)`; no se borra; una reversa (`reverses_id`) es espejo exacto de una `posted` y solo hay una por transacción |
| `ledger_entries` | Asientos | `amount > 0` con `direction` (check de signo); `signed_amount` derivado; activo = activo de la cuenta; solo se agregan a transacciones `pending`; inmutables |
| `idempotency_keys` | `Idempotency-Key` de la API | Única por `(app_id, mode, key)`; `api_key_id` de la misma app y modo; hash sha256 del cuerpo; solo guarda respuestas 2xx/4xx; la respuesta guardada no cambia; llave, ruta y hash inmutables; caduca a los 7 días |
| `ramp_orders` | Rampas MXN ↔ USDC/XLM | Máquina de estados por catálogo; montos > 0; comisión < monto; destino Stellar válido (on) o CLABE válida (off); montos/destino/proveedor/cotización inmutables; depósito, `provider_ref`, hash y `completed_at` se fijan una vez; `created_at` lo pone la base; cotización de 1 h como máximo; cotización vencida no avanza; on-ramp no se completa sin hash Stellar; `failed` exige `failure_code`; `sandbox` y `etherfuse_sandbox` solo en test; topes KYC al crear y otra vez al convertir si la cotización ya venció, aunque nadie haya marcado `expired`; no se borran ni truncan |
| `ramp_order_events` | Historial de estados | Append-only y sin TRUNCATE; solo lo llena el trigger (la API solo lo lee) |
| `etherfuse_events` | Avisos de Etherfuse sobre una orden | Uno por `eventId`; ligado a una orden de la misma app y modo; lo que dijo el aviso no se edita ni se borra; no se confirma sin el estado que dio Etherfuse al consultarle |
| `verifications` | Resultados de Mongli Verify | Nunca el dato en claro (hash + máscara); `pass` no puede traer un check en `false`; no se editan (sí se pueden borrar por derecho ARCO) |
| `webhook_endpoints` | Destinos de webhooks | HTTPS con nombre público (`mongli_is_safe_webhook_url`: sin IP privada o reservada, ni disfrazada en entero/hex/octal, sin localhost, `.local`, `.internal`, IPv6 literal ni `user@`); `http://localhost` solo en test; el secreto vive en Vault (`vault_secret_id`) |
| `webhook_deliveries` | Cada evento que hay que entregar | Cuelga de un endpoint o de una orden, nunca de los dos; un evento por endpoint, y uno de cada tipo por orden; cada intento cuenta exactamente +1; intentos agotados → `dead`; replay manual `dead → pending` |
| `webhook_attempts` | Cada intento de entrega | Append-only y sin TRUNCATE; solo lo llena el trigger (la API solo lo lee): no hay intento sin renglón |
| `audit_log` | Bitácora | Append-only (UPDATE, DELETE y TRUNCATE bloqueados); cadena de hashes sha256 por app con `seq` sin huecos; `mongli_audit_verify()` detecta alteraciones; el `actor` siempre es el de `app.actor`, no el que mande quien inserta |
| `status_transitions` | Catálogo de transiciones | Fuente única de verdad de las tres máquinas de estado |
| `uptime_probes` (0002) | Una fila por medición de disponibilidad | Solo tres destinos; `ok` exige una respuesta 2xx; una medición por destino y hora; sin medición no hay fila |

---

## 4. Máquinas de estado

### Rampa (`ramp_orders.status`)

```
quote_created ──► awaiting_deposit ──► deposit_received ──► converting ──► sending ──► completed
     │                  │                ▲      │                │            │
     ├──► expired ◄─────┘                │      ├──► refund_pending ◄──┤            │
     │       └──────── (pago tardío) ────┘      │         │                       │
     └──► failed ◄──────────────────────────────┴─────────┼───────────────────────┘
             └──────────────────────────────► refund_pending ──► refunded
```

Transiciones permitidas exactas (tabla `status_transitions`, `entity = 'ramp_order'`):

| Desde | Hacia |
|---|---|
| (inicio) | `quote_created` |
| `quote_created` | `awaiting_deposit`, `expired`, `failed` |
| `awaiting_deposit` | `deposit_received`, `expired`, `failed` |
| `expired` | `deposit_received` (pago tardío) |
| `deposit_received` | `converting`, `refund_pending`, `failed` |
| `converting` | `sending`, `refund_pending`, `failed` |
| `sending` | `completed`, `failed` |
| `failed` | `refund_pending` |
| `refund_pending` | `refunded` |

`completed` y `refunded` son terminales. Cualquier otro salto responde `illegal_transition`.

### Ledger: `pending → posted | archived`. Webhooks: `pending → delivering → succeeded | pending (reintento) | dead`, `pending → dead`, `dead → pending` (replay).

---

## 5. Invariantes y la prueba que las cubre

| # | Invariante | Cómo se impone | Prueba |
|---|---|---|---|
| 1 | Cada transacción suma cero **por activo** | `CONSTRAINT TRIGGER … DEFERRABLE INITIALLY DEFERRED` en `ledger_entries` y `ledger_transactions` → `mongli_ledger_assert_transaction()` al COMMIT | desbalanceada falla; MXN y USDC no se compensan |
| 2 | Transacción balanceada pasa y el saldo derivado cuadra | vista `ledger_account_balances` | balanceada pasa |
| 3 | Montos > 0 (el signo lo da `direction`) | `CHECK (amount > 0)` en asientos; `> 0` en rampas | monto 0 y negativo fallan |
| 4 | Al menos 2 asientos por transacción | mismo trigger diferido | una sola línea o vacía fallan |
| 5 | El activo del asiento es el de su cuenta | trigger `BEFORE INSERT` | `ledger_asset_mismatch` |
| 6 | Saldo disponible no negativo (salvo `clearing` o `allow_negative`) | trigger diferido: registrado + salidas pendientes ≥ 0 | `insufficient_funds` |
| 7 | Ledger inmutable | triggers en UPDATE/DELETE/TRUNCATE, sin permiso UPDATE para la API, asientos solo en `pending` | editar, borrar, truncar o agregar a una registrada fallan |
| 8 | Registro idempotente | `UNIQUE (app_id, mode, idempotency_key)` + `request_hash` en `mongli_post_ledger_transaction()` | misma llave = mismo id; otro cuerpo = `idempotency_key_reused` |
| 9 | CLABE válida | dominio `clabe`: `^[0-9]{18}$` + dígito verificador (3,7,1 mód 10) | formato y dígito malos fallan |
| 10 | Dirección Stellar válida | dominio `stellar_address` (G/C de 56, M de 69; subconjunto de `^[GCM][A-Z2-7]{55,68}$`) | G/C/M válidas pasan; 5 inválidas fallan |
| 11 | Transiciones de rampa válidas | catálogo + `mongli_enforce_transition()` | inválidas fallan; camino feliz y rama de devolución pasan |
| 12 | Montos, destino y cotización inmutables; cotización vencida no avanza; on-ramp completada exige hash | trigger de guarda + CHECKs | `ramp_order_immutable`, `quote_expired`, `…needs_hash` |
| 13 | `kyc_level` entre 0 y 3 | CHECK + FK a `kyc_level_limits` | 4 y −1 fallan |
| 14 | Topes por nivel (operación, 24 h, 30 días) y límites propios | trigger `BEFORE INSERT` en `ramp_orders` con `FOR UPDATE` del cliente | nivel 0 no opera; tope por operación y diario; límite propio > nivel falla |
| 15 | Llave de idempotencia única por app y modo; la respuesta guardada no cambia; no se guardan 5xx | `UNIQUE (app_id, mode, key)`, CHECK 200–499, trigger | duplicada = 23505; la misma llave en test y en live son dos filas; 503 falla; respuesta congelada |
| 16 | `audit_log` no se edita ni se borra; la cadena verifica | triggers + hash encadenado | UPDATE/DELETE/TRUNCATE fallan; alteración con triggers apagados se detecta en `seq = 2` |
| 17 | Aislamiento por app (RLS) | políticas por `app_id` con `current_setting('app.current_app_id', true)` | la app A no ve ni escribe datos de B; sin modo no escribe; sin app no ve nada |
| 18 | El RLS no puede engañar a la partida doble | funciones de validación `SECURITY DEFINER` | cambiar de app antes del COMMIT no evita el rechazo |
| 19 | Llaves de API seguras | CHECKs + trigger | live sin habilitar, prefijo de otro modo, scope inventado, cambio de hash y reactivación fallan |
| 20 | Webhooks seguros y contados | CHECK de URL, UNIQUE, trigger de intentos | http/IP privada/localhost/`user@` en live fallan; evento duplicado falla; intentos exactos; agotados → dead |
| 21 | Verificación coherente e inmutable | CHECK con `jsonb_path_exists` + trigger | `pass` con un check en false falla; no se edita |
| 22 | Sin referencias cruzadas entre apps | FK compuestas `(id, app_id, mode)` | cuenta de A con cliente de B falla; `api_key_id` de B en una llave de idempotencia de A falla |
| 23 | Asientos en varios pasos dentro de una transacción | revisión diferida al COMMIT | dos INSERT que cuadran pasan; si no cuadran por 1 centavo, o si se registra con una pata, falla; `SET CONSTRAINTS ALL IMMEDIATE` no lo evita |
| 24 | Una `pending` guardada no se desbalancea después | el trigger diferido revisa la transacción completa en cada COMMIT | agregar una pata en otra transacción falla; editar cualquier columna de un asiento falla |
| 25 | Sin saltos de estado en el ledger | catálogo | `posted → archived`, `archived → posted/pending` y nacer en `posted/archived` fallan |
| 26 | Las salidas pendientes apartan saldo | `available = posted + salidas pending` | una segunda salida que no cabe falla; archivar libera |
| 27 | Saldo no negativo con concurrencia | `FOR UPDATE` de las cuentas tocadas (en orden de id) dentro de la revisión diferida | (no se puede simular en PGlite, que tiene una sola conexión) |
| 28 | Reversas correctas | trigger diferido + índice único parcial `ledger_transactions_reverses_once` | mismo sentido, otro monto, segunda reversa, reversa de una `pending` y auto-reversa fallan |
| 29 | Una cuenta de cliente no se salta `insufficient_funds` | CHECK `ledger_accounts_customer_is_liability` + permiso de columna | cuenta de cliente `clearing` o con `allow_negative` falla; la API no puede cambiar `allow_negative` |
| 30 | Matriz completa de la rampa | catálogo | las 17 transiciones permitidas pasan y las 73 restantes fallan; el catálogo coincide con la especificación escrita en la prueba |
| 31 | Los topes KYC no se esquivan | `created_at := now()` en el trigger; vigencia máxima de 1 h; nueva revisión al convertir si `now() > quote_expires_at` o si hubo evento `expired` | `created_at` de hace 31 días se ignora; cotización de 2 h falla; pago tardío que rebasa el tope diario no se convierte (va a `refund_pending`), lo haya marcado `expired` el sondeo o no |
| 32 | Lo que ya vio el cliente no cambia | trigger de guarda | cambiar o borrar `deposit_clabe`, `deposit_memo`, `provider_ref`, `provider`, hash o `completed_at` falla |
| 33 | El historial no se falsifica | sin INSERT para `mongli_api`; trigger `SECURITY DEFINER` que la API no puede ejecutar ni colgar de otra tabla; TRUNCATE bloqueado | insertar un evento falso, colgar el trigger de una tabla temporal o truncar `ramp_orders`, `ramp_order_events` o `api_keys` falla |
| 34 | Sin dinero en live sin habilitar | trigger `mongli_app_can_operate_guard` | rampa o transacción live de una app sin live falla; `sandbox` o `etherfuse_sandbox` en live falla; app suspendida no abre rampas |
| 35 | La API verifica su bitácora aunque mezcle test y live | `mongli_audit_verify` `SECURITY DEFINER` limitada a la app del contexto | antes daba falso "alterado" en `seq 2`; verificar otra app da `forbidden_app` |
| 36 | Webhooks sin SSRF disfrazado | `mongli_is_safe_webhook_url()` | 20 URLs (entero, hex, octal, `127.1`, `.localhost`, `.internal`, `[::1]`, 100.64/10, 198.18/15, multicast, puerto > 65535…) fallan |
| 37 | Nada sensible abierto en Supabase | revocaciones para `anon`/`authenticated` y PUBLIC | `anon` y `authenticated` no leen tablas ni llaman funciones; ninguna función `mongli_*`, ni las de trigger, es ejecutable por PUBLIC |
| 38 | La API funciona con permisos mínimos | grants exactos | flujo completo de rampa, cliente, CLABE, webhook, verificación, llave y ledger con `mongli_api`; el historial guarda `app.actor` |
| 39 | Lo que creen las migraciones futuras nace cerrado | `ALTER DEFAULT PRIVILEGES` | tabla, secuencia y función nuevas dan `permission denied` a `anon` y `authenticated` |
| 40 | La API no elige `allow_negative` ni los `id` de identidad | INSERT por columna en `ledger_accounts`, `ledger_entries`, `audit_log` e `idempotency_keys` | cuenta con `allow_negative` e `id` con `OVERRIDING SYSTEM VALUE` dan `permission denied`; los INSERT normales pasan |
| 41 | Una llave vencida no revive | trigger de guarda: `expires_at` solo se acorta | alargarla o quitarle el vencimiento da `api_key_expiry_locked`; acortarla deja `api_key.expiry_changed` |
| 42 | Subir el nivel KYC deja rastro y exige verificación | CHECK `customers_kyc_verified_required` + trigger de auditoría | nivel 2 o 3 sin `kyc_verified_at` falla; quedan `customer.created`, `customer.kyc_changed`, `customer.status_changed` y `customer.limits_changed` |
| 43 | La API no firma la bitácora como otro actor desde el INSERT | el trigger pone siempre `mongli_current_actor()` | insertar con `user:admin` guarda el de `app.actor` |
| 44 | No entran asientos a una transacción que otra conexión está registrando | `FOR SHARE` sobre la transacción en `mongli_ledger_entries_guard()` | **sin comprobar**: PGlite tiene una sola conexión. Se prueba en **D3-06** con Postgres real (ver sección 11, punto 9) |
| 45 | El historial de sondas no se ve ni se edita desde fuera. **Para `mongli_api` solo vale si las tablas de `net` están cerradas** | RLS, revocaciones y SELECT por columna para `mongli_api` (sin `detail`). `cron.sql` intenta cerrar `net` y `mongli_jobs.net_access()` dice si se pudo | `anon` y `authenticated` dan `permission denied`. La API no inserta, edita ni borra **directamente en `uptime_probes`**, pero con los permisos de fábrica de pg_net sí puede falsificar respuestas que `uptime_collect()` guarda como «arriba»: la prueba lo reproduce. **Sin comprobar** en un Supabase real (sección 13) |
| 46 | Nada cuenta como «arriba» sin respuesta | CHECK `uptime_probes_ok_needs_response` | `ok` con estado nulo, 304 o 500 falla |
| 47 | Una corrida que no ocurrió es «sin dato» | vista `uptime_daily`: `missing = expected - runs`, y el porcentaje va sobre `expected` | huecos, un día entero sin filas y un destino sin filas salen en `missing` |

---

## 6. Contexto de sesión y RLS

| Variable | Uso |
|---|---|
| `app.current_app_id` | Obligatoria. Todas las políticas filtran `app_id = mongli_current_app_id()` |
| `app.current_mode` | Si está fijada, filtra también por modo. **Para escribir es obligatoria** (`WITH CHECK` exige `mode = current_mode`) |
| `app.actor` | Quién hizo el cambio (`api_key:<prefijo>`, `user:<uuid>`, `worker:recon`). Va a `audit_log.actor` y `ramp_order_events.actor`. La fija la API: quien pueda ejecutar SQL como `mongli_api` también puede cambiarla |

Notas:
- El dueño de las tablas (el que corre migraciones) y `service_role` se saltan el RLS por diseño de Postgres/Supabase. Por eso la API usa `mongli_api`.
- Las funciones que suman o validan datos de varias filas (`mongli_ledger_assert_transaction`, límites KYC, cadena de auditoría) son `SECURITY DEFINER` con `search_path` fijo: así el RLS de quien llama no puede esconder filas para pasar una validación.
- Ninguna función `mongli_*` queda ejecutable por PUBLIC, tampoco las de trigger: PostgREST las publicaría como RPC y, con `EXECUTE`, se podrían colgar de una tabla temporal. `mongli_api` ejecuta solo una lista cerrada de 13. Las 9 de la 0001: `mongli_post_ledger_transaction`, `mongli_audit_verify`, `mongli_audit_write`, `mongli_is_safe_webhook_url`, `mongli_is_valid_clabe`, `mongli_fmt_mxn` y las tres `mongli_current_*`. Las 4 de la 0003 están en su sección. La prueba compara la lista exacta.
- `mongli_api` tiene SELECT en `ramp_order_events` (no INSERT) y solo puede cambiar `name` en `ledger_accounts`. En `ledger_accounts`, `ledger_entries`, `audit_log` e `idempotency_keys` su INSERT es por columna: un `INSERT` que nombre `allow_negative`, el `id` de identidad o `created_at` da `42501`.
- La revisión de saldo bloquea las cuentas con `FOR UPDATE` y vuelve a leer los asientos; eso es correcto con **READ COMMITTED** (el nivel por defecto). No abras transacciones de dinero en `REPEATABLE READ` o `SERIALIZABLE`: la segunda transacción no vería los asientos de la primera.

## 7. Funciones públicas

| Función | Qué hace |
|---|---|
| `mongli_post_ledger_transaction(idempotency_key, source_type, entries jsonb, description?, source_id?, external_ref?, post? = true)` | Única puerta de entrada recomendada al ledger. `entries = [{"account":"provider:etherfuse:mxn","direction":"debit","amount":50000}, …]`. Bloquea cuentas en orden de id, inserta, registra y audita. Devuelve el id |
| `mongli_is_valid_clabe(text)` | Dígito verificador de CLABE |
| `mongli_audit_verify(app_id)` | `(ok, checked, first_bad_seq)` recorriendo la cadena de hashes (test y live juntos). Solo verifica la app fijada en `app.current_app_id` (`null` = sistema); si no coincide, `forbidden_app` |
| `mongli_is_safe_webhook_url(url, mode)` | La regla de URL segura de webhooks (la usa el CHECK; la API puede llamarla para validar antes de insertar) |
| `mongli_current_app_id()`, `mongli_current_mode()`, `mongli_current_actor()` | Leen el contexto de la sesión |

## 8. Códigos de error

Los errores de negocio salen con SQLSTATE `P0001` y mensaje `codigo_snake: texto en español`. La API toma lo que va antes de `:` como `error.code` y el resto como `error.message`. Los CHECK salen con SQLSTATE `23514` y el nombre de la restricción (por ejemplo `ramp_orders_fiat_amount_positive`); las duplicadas con `23505`.

| Código | HTTP sugerido |
|---|---|
| `ledger_unbalanced`, `ledger_too_few_entries`, `ledger_asset_mismatch`, `ledger_account_not_found`, `ledger_reversal_invalid`, `ledger_reversal_mismatch` | 422 |
| `insufficient_funds` | 422 |
| `ledger_immutable`, `ledger_tx_not_pending`, `ledger_account_immutable` | 409 |
| `idempotency_key_reused` | 422 |
| `idempotency_response_frozen`, `idempotency_key_immutable` | 409 |
| `illegal_transition`, `invalid_initial_status`, `ramp_order_immutable`, `quote_expired` | 409 |
| `kyc_limit_exceeded`, `kyc_daily_limit_exceeded`, `kyc_monthly_limit_exceeded`, `kyc_limit_above_level` | 422 |
| `customer_not_found` | 404 · `customer_not_active` 403 |
| `live_mode_disabled`, `app_not_active`, `forbidden_app` | 403 · `api_key_revoked`, `api_key_immutable`, `api_key_expiry_locked`, `api_key_no_delete` 409 |
| `webhook_attempt_not_counted`, `webhook_attempts_exhausted`, `webhook_delivery_immutable`, `webhook_attempts_append_only` | 409 |
| `audit_log_append_only`, `ramp_history_append_only`, `verification_immutable` | 409 |
| `app_context_missing` | 500 (bug de la API) |

## 9. Topes KYC iniciales (hipótesis)

| Nivel | Qué pide | Por operación | 24 h | 30 días |
|---|---|---|---|---|
| 0 | Correo | 0 (no mueve dinero) | 0 | 0 |
| 1 | Nombre, CURP, teléfono | 2,000 MXN | 5,000 MXN | 15,000 MXN |
| 2 | INE + selfie | 15,000 MXN | 30,000 MXN | 100,000 MXN |
| 3 | Expediente completo | 150,000 MXN | 300,000 MXN | 1,500,000 MXN |

⚠️ Son valores de producto para la beta, **no** una lectura de la regulación. Hay que validarlos con cumplimiento (niveles de cuenta de la CNBV en UDIs y lo que exija Etherfuse como contraparte). Se cambian con un `UPDATE kyc_level_limits` (la base impide que queden desordenados).

## 10. Adaptaciones para PGlite y diferencias con el reporte 08

- **Sin extensiones**: se usa `sha256()` nativo en lugar de `pgcrypto`, y `gen_random_uuid()` del núcleo. No hay `pg_cron`, `pgmq` ni Vault en PGlite; por eso la purga de llaves vencidas y la cola de webhooks quedan pendientes (solo Supabase), y las sondas de disponibilidad viven en `supabase/jobs/cron.sql`, fuera de las migraciones.
- **Saldos derivados, no guardados**: el reporte 08 propone `posted_balance` en la cuenta. Aquí el saldo se calcula desde los asientos (vista + validación diferida), que no se puede desincronizar. Cuando el volumen lo pida, se agrega un saldo materializado con `lock_version` sin cambiar las garantías.
- **Llave de idempotencia por `(app_id, mode, key)`**, igual que `ledger_transactions`. La llave la elige el integrador (`pedido-00123` es válida), así que puede repetirse entre test y live; sin el modo, la de test bloqueaba la de live y el RLS escondía la fila que chocaba. La restricción conserva el nombre `idempotency_keys_app_key_unique`.
- **Dirección Stellar**: el dominio acepta exactamente G/C de 56 y M de 69 caracteres, que es más estricto que `^[GCM][A-Z2-7]{55,68}$` y lo cumple. El checksum CRC16 se valida en la API con `StrKey`.
- **`verifications.checks`** usa la convención "true = pasó". La API de `/api/v1/verify/email` devuelve `disposable` y `role` con el sentido contrario; al guardar hay que normalizarlos como `not_disposable` y `not_role`.

## 11. Pendientes

1. La API solo usa la base para las órdenes de prueba de la rampa y sus avisos (secciones 14 a 16); `verify/*`, `keys`, `payments` y `claims` todavía no escriben en ella. Falta crear la base en Supabase y conectarla con `mongli_api_login`.
2. Trabajos solo para Supabase, fuera de `migrations` como `supabase/jobs/cron.sql`: `pg_cron` (purga de `idempotency_keys` vencidas por lotes y expiración de cotizaciones), `pgmq` como outbox de webhooks, Vault para secretos de firma.
3. Tablas que faltan del reporte 08: `assets`, `bank_accounts`, `wallets`, `fiat_movements` (clave de rastreo SPEI única), `chain_transactions`/`chain_events` (hash y event id únicos), avisos entrantes de otros proveedores (los de Etherfuse ya están en `etherfuse_events`), `tenant_members` para el dashboard con Supabase Auth.
4. Pasar estas pruebas también a pgTAP dentro de `supabase test db` para correrlas contra el Postgres real de Supabase en CI.
5. Validar los topes KYC con cumplimiento (y la vigencia máxima de cotización de 1 h).
6. La cadena de `audit_log` detecta filas editadas, faltantes en medio o fuera de orden, pero **no** que alguien con privilegios de dueño borre las últimas filas ni que reescriba la cadena entera: si apaga el trigger, cambia una fila y recalcula todos los hashes, `mongli_audit_verify()` responde `ok = true`. El remedio es el mismo para los dos casos: guardar cada día el último `hash` fuera de la base (memo de Stellar o archivo de evidencia) y compararlo.
7. Con muchos asientos por cuenta, la revisión de saldo recorre todo el historial de la cuenta en cada COMMIT. Cuando haya volumen, agregar saldo materializado con `lock_version`.
8. **D3-06 (Postgres real):** probar la carrera de la invariante 44, que PGlite no puede reproducir. La conexión 1 pasa una transacción a `posted` sin hacer COMMIT; la conexión 2 le inserta dos asientos balanceados. La 2 debe esperar y, tras el COMMIT de la 1, fallar con `ledger_tx_not_pending`. Comprobar primero que la prueba falla sin el `for share`.
9. Los topes de 24 h y 30 días suman por `created_at`, no por la fecha de conversión. Queda un caso abierto: si primero se convierten órdenes viejas pagadas tarde y **después** se crean órdenes nuevas, las viejas no cuentan en la ventana y el cliente puede convertir más que su tope en un mismo día (comprobado: 10,000 MXN con tope de 5,000). Decidirlo en P-02, junto con el precio que se usa en un pago tardío.

## 12. Revisión QA adversarial

Se intentó romper cada invariante. Estos huecos estaban abiertos y quedaron cerrados en la misma migración 0001, cada uno con su prueba:

| Hueco | Qué pasaba | Arreglo |
|---|---|---|
| `created_at` lo ponía quien insertaba | Una orden con `created_at` de hace 31 días no contaba en las ventanas de 24 h y 30 días, así que se podía rebasar el tope KYC sin límite | El trigger fija `created_at`, `updated_at` y `completed_at` |
| Vigencia de cotización sin tope | `quote_expires_at` a 10 años: la cotización nunca vencía | CHECK de 1 h como máximo |
| Pago tardío fuera de los topes | Una orden vencida deja de contar; si después llegaba el depósito tardío, se convertía aunque el cliente ya hubiera llenado su tope con otras órdenes | Al pasar de `deposit_received` a `converting`, si la orden estuvo vencida se vuelven a revisar los topes; si no cabe, solo puede ir a `refund_pending` |
| Datos de depósito editables | Se podía cambiar la CLABE de depósito, el memo o la referencia del proveedor después de mostrárselos al cliente, y también el proveedor o `completed_at` | Se fijan una sola vez |
| Live sin habilitar | Una app sin `live_enabled` podía crear rampas y transacciones de ledger en live (solo las llaves estaban protegidas) | Trigger `mongli_app_can_operate_guard`; además, `sandbox` y `etherfuse_sandbox` solo en test y una app suspendida no abre rampas |
| Historial falsificable | `mongli_api` tenía INSERT en `ramp_order_events` y podía inventar un `sending → completed` | Sin INSERT; el trigger que lo escribe es `SECURITY DEFINER`; TRUNCATE bloqueado en `ramp_orders`, `ramp_order_events` y `api_keys` |
| Cuentas de cliente sin control de saldo | Una cuenta de cliente tipo `clearing` o con `allow_negative` se saltaba `insufficient_funds`, y la API podía prender `allow_negative` | CHECK `ledger_accounts_customer_is_liability`; la API ya no tiene UPDATE en `allow_negative` |
| Reversas sin reglas | `reverses_id` aceptaba cualquier asiento, una `pending`, a sí misma o una segunda reversa (doble devolución) | Espejo exacto, solo de una `posted`, una sola vez |
| Carrera de saldo | Dos COMMIT concurrentes que sacaban de la misma cuenta podían pasar los dos con saldo negativo (la revisión diferida no bloqueaba) | `FOR UPDATE` de las cuentas en la revisión |
| `mongli_audit_verify` con la API | Con RLS por modo, una app con eventos en test y live salía "alterada" | `SECURITY DEFINER` limitada a la app del contexto |
| Funciones expuestas en Supabase | `mongli_ledger_assert_transaction` (`SECURITY DEFINER`) quedaba ejecutable por PUBLIC y por `anon` vía RPC; las funciones y secuencias conservaban los grants por defecto de Supabase | Revocaciones a PUBLIC, `anon` y `authenticated` |
| SSRF disfrazado | `https://2130706433/`, `https://0x7f000001/`, `https://0177.0.0.1/`, `https://127.1/`, `*.localhost`, `*.internal`, 100.64/10 y otros pasaban el CHECK | `mongli_is_safe_webhook_url()` |
| `api_key_id` de otra app | Una llave de idempotencia de A podía apuntar a una llave de API de B | FK compuesta `(api_key_id, app_id, mode)` |
| Cambio de scopes sin rastro | Subir una llave a `*` no dejaba registro | Evento `api_key.scopes_changed` en `audit_log` |

### Auditoría de datos (DAT-01 a DAT-09)

También se corrigió directo en la 0001, que todavía no está aplicada en ningún lado. Cada fila tiene su prueba `DAT-*`, salvo DAT-07 y DAT-09.

| Hallazgo | Qué pasaba | Arreglo |
|---|---|---|
| DAT-01 · Trigger prestado | `mongli_api` colgaba `mongli_ramp_orders_history()` de una tabla temporal y escribía historial y bitácora falsos en otra app | Sin `EXECUTE` para PUBLIC en ninguna `mongli_*`; lista cerrada para la API |
| DAT-02 · Vencida sin marcar | Una orden vencida hace días que nadie pasó a `expired` se convertía sin volver a revisar los topes | La revisión mira `quote_expires_at`, no solo el evento `expired` |
| DAT-04 · Objetos futuros abiertos | Tablas y funciones de migraciones posteriores nacían abiertas a `anon` | `ALTER DEFAULT PRIVILEGES` |
| DAT-05 · INSERT de tabla completa | La API creaba cuentas con `allow_negative` y ocupaba los `id` que seguían en la secuencia, con lo que fallaban asientos de otras apps | INSERT por columna |
| DAT-06 · Cambios sin rastro | Se podía revivir una llave vencida, subir el nivel KYC y firmar la bitácora con otro actor | `expires_at` solo se acorta, `kyc_verified_at` obligatorio desde el nivel 2, eventos `customer.*` y `api_key.expiry_changed`, actor del contexto |
| DAT-07 · Carrera al registrar | Por lectura: otra conexión podía agregar asientos balanceados a una transacción a medio registrar | `FOR SHARE`; **falta probarlo en D3-06** |
| DAT-08 · Llave entre modos | Una llave de idempotencia usada en test bloqueaba la misma en live sin que la API viera por qué | `UNIQUE (app_id, mode, key)` |
| DAT-09 · Documentación | El ejemplo de conexión permitía salir del rol con `RESET ROLE`, y no se decía que la cadena se puede reescribir entera | Secciones 2 y 11.6 |

## 12 bis. Operación (0003)

**Escrita y probada; no está aplicada en ningún lado.** Además de PGlite, se aplicó completa en una base local desechable con la imagen de Supabase (Postgres 17.12), donde el rol `postgres` no es superusuario.

| Rol | Quién lo usa | Qué puede |
|---|---|---|
| `mongli_api_login` | La API, desde Vercel | Lo mismo que `mongli_api`: solo la app de su contexto |
| `mongli_worker` | Conciliación, evidencia y reintentos de webhooks, con otra cadena de conexión | Lee órdenes, asientos y entregas de **todas las apps, solo en modo test** y sin CLABE ni cliente. Escribe corridas, conciliaciones y el resultado de cada reintento |

| Función (solo `mongli_api`) | Devuelve |
|---|---|
| `mongli_auth_key(hash)` | App, modo, scopes y estado de una llave: `active`, `revoked`, `expired`, `app_suspended`, `app_closed` o `live_disabled`. Sin filas: no existe |
| `mongli_issue_key(nombre, prefijo, hash, scopes, días)` | Crea la app y su llave de prueba (30 días; 90 como máximo). No limita cuántas se piden: eso lo hace la ruta |
| `mongli_order_by_provider_ref(proveedor, ref)` | Orden, app y modo. Lo demás se lee ya con el contexto de esa app |
| `mongli_pending_orders_count([proveedor])` | Órdenes de prueba que esperan depósito sin vencer, de todas las apps |

| Tabla | Lo que la base garantiza |
|---|---|
| `cron_runs` | Se abre y se cierra en dos pasos; las horas las pone la base; una corrida cerrada no cambia; cada conexión cierra solo las suyas. Una que sigue en `running` se cortó |
| `recon_runs`, `recon_items` | Nada cuadra sin hash, copia de Horizon y orden completada; una completada no se puede marcar fuera de alcance; no se edita ni se borra. **No garantiza que estén todas:** el SQL de D3-08 debe partir de `ramp_orders` con `left join`, para que una completada sin renglón cuente como sin pareja |
| `sponsor_policy` | Una sola fila con los límites de hoy en `sponsor.ts` (una prueba los compara). El tope de despliegues, 200 al día, es una propuesta para D2-02 |
| `sponsor_usage` | Cerrada para todos hasta que D2-02 agregue la función que consume cupo. No acepta una IP en claro |

- Si una migración posterior agrega columnas que el worker necesite leer, tiene que darle el `grant` por columna.
- Las políticas por app de `ramp_orders`, `ledger_entries`, `webhook_endpoints` y `webhook_deliveries` ahora son solo para `mongli_api`. Antes valían para cualquier rol y llaman funciones que el worker no puede ejecutar, así que sus consultas habrían fallado.
- Un rol siempre puede cambiar su propia contraseña y sus propios ajustes; Postgres no deja quitarlo. `check-db-privileges.mjs` (D3-05) debe revisar que `rolconfig` siga vacío en los roles `mongli_*`.
- Antes de habilitar live hay que revisar el acceso del worker: el RLS le esconde esas órdenes, pero con `EXPLAIN ANALYZE` podría saber si existe un hash o una referencia.

## 13. Sondas de disponibilidad (0002 y `supabase/jobs/cron.sql`)

**Escrito y probado en memoria; no está aplicado en ningún lado.** Se enciende el 4 de enero de 2027 (D3-03b). El procedimiento y las consultas están en [sprint/D3-uptime.md](sprint/D3-uptime.md).

| Pieza | Dónde | Qué hace |
|---|---|---|
| `uptime_probes` | `0002_uptime.sql` | Una fila por medición: destino, hora en que se pidió, estado HTTP, `ok`, `latency_ms` y `detail` |
| `uptime_daily` | `0002_uptime.sql` | Por día de CDMX y destino: `expected`, `runs`, `up`, `down`, `missing` y `uptime_pct` |
| Esquema `mongli_jobs` | `cron.sql` | Privado: la lista de peticiones en espera y las funciones de los jobs. Solo entra el dueño |
| `mongli_jobs.net_access()` | `cron.sql` | Dice si `mongli_api`, `mongli_api_login` o `mongli_worker` pueden leer o escribir en las tablas de pg_net |
| Tres jobs `mongli-uptime-*` | `cron.sql` | Enviar cada 5 minutos, recoger 2 minutos después y limpiar lo de más de 60 días |

- `cron.sql` va fuera de `migrations` porque PGlite no tiene `pg_cron` ni `pg_net` y la CI fallaría. `supabase db push` **no** lo aplica.
- La tabla no lleva `app_id`: es un dato de la plataforma. Por eso su política de lectura no filtra por app.
- La API lee la vista y las columnas de la tabla, menos `detail`. Ninguna ruta lo hace todavía: el historial en `/estado` es la tarea D3-04.
- `latency_ms` queda en `null`: la columna `created` de pg_net marca cuándo arrancó el lote de peticiones, no cuándo llegó cada respuesta. Para medir el tiempo haría falta otra herramienta.
- **Sin comprobar:** los jobs con las extensiones reales. La prueba usa sustitutos con las mismas firmas y los mismos permisos, así que confirma la lógica, no la red ni quién es el dueño de las tablas en Supabase.

### Permisos de pg_net: decisión del 4 de enero

Desde la 0.12.0, pg_net da a `PUBLIC` todos los permisos sobre las tablas de `net`. Quien pueda correr SQL como `mongli_api` podría entonces:

- escribir en `net._http_response` y falsificar mediciones «arriba»;
- escribir en `net.http_request_queue` y hacer que la base mande peticiones a cualquier dirección;
- leer la cola con sus encabezados. Las sondas no llevan secretos, pero un job que mande `CRON_SECRET` por pg_net lo dejaría a la vista.

PostgREST no publica `net`, así que no se puede explotar desde fuera por sí solo.

`cron.sql` intenta el `revoke`, pero en Supabase esas tablas son de `supabase_admin` y no surte efecto. **Comprobado el 30-dic-2026** en la imagen local de Supabase (Postgres 17.12, pg_net 0.20.4): `net_access()` dice «HUECO» para los tres roles, y entrando como `mongli_api_login` se pudo escribir una respuesta falsa. Falta repetirlo en el proyecto en la nube. Por eso termina con `select * from mongli_jobs.net_access();`, que dice «Cerrado» o «HUECO» por tabla. Si sale «HUECO», el plan B es correr las sondas en un proyecto de Supabase aparte, sin `mongli_api`: los pasos están en [sprint/D3-uptime.md](sprint/D3-uptime.md).

## 14. Órdenes de prueba de la rampa (0004)

`POST /api/v1/ramp/orders` guarda cada orden en `ramp_orders` y su `Idempotency-Key` en `idempotency_keys` (`src/lib/server/order-store.ts`).

- **Una sola app.** Las llaves `sk_test_` de hoy no tienen estado, así que todas las órdenes de prueba cuelgan de la app fija `rampa-testnet`; `client_app` guarda quién la pidió: la app de su `sk_test_` o, si salió de nuestra página, `app_web…`.
- **La IP no se guarda.** `app_web…` es un HMAC de la conexión con un secreto del servidor: sirve para contar, no para saber de quién es.
- **Quién paga.** `provider` es `etherfuse_sandbox` (entrega el sandbox de Etherfuse) o `sandbox` (nuestra cuenta de testnet, `self_test` en la API). Los dos existen solo en `test`; `etherfuse` queda para una rampa real.
- **Tope de órdenes sin depósito.** Hasta 3 por `client_app` y 20 entre todas las de Etherfuse; una más recibe `429 pending_orders_limit`. Se cuentan dentro de la transacción que guarda la orden, con un candado (`pg_advisory_xact_lock`) para que dos peticiones a la vez no usen el mismo lugar. Dejan de contar con el depósito hecho, cuando Etherfuse las cancela (unos segundos después de pedirlo) o al vencer.
- **Sin cliente, solo en test.** `customer_id` puede ir vacío en modo `test`; en `live` sigue siendo obligatorio (`ramp_orders_live_needs_customer`).
- **Lo que no se guarda.** El token `ord_…` es la credencial de la orden: se vuelve a firmar con sus datos. De la `Idempotency-Key` solo queda su sha256, junto con el sha256 del cuerpo.
- **Orden de los pasos.** Se aparta la llave, se guarda la orden con el id que tendrá en Etherfuse, se crea allá y se confirma. Si el proceso se cae a la mitad, el reintento encuentra la orden guardada y sigue con esa. El apartado vence a los 2 minutos, y quien lo pierde ya no puede escribir.
- **Estados.** Cada lectura (`GET`, simular, cancelar, repetir la llave) anota el estado que dio Etherfuse o Horizon, paso por paso según `status_transitions`. Si la base no responde, la lectura funciona igual.
- **Una llave que no creó nada queda libre.** Si Etherfuse dijo que no (por ejemplo, `amount_in_use`), la misma llave acepta el cuerpo corregido. Con una orden guardada, otro cuerpo da `422`.
- **Si la base no responde al apartar la llave**, la API contesta `503 database_unavailable` antes de llamar a Etherfuse. Si se cae después, también contesta `503`, y el reintento con la misma llave retoma esa orden.
- **Sin `DATABASE_URL`** la rampa funciona, pero no guarda nada, no reconoce una llave repetida ni cuenta las órdenes sin depósito: solo sirve para desarrollar.

## 15. Avisos de Etherfuse (0005)

Cuando cambia una orden, Etherfuse llama a `POST /api/v1/webhooks/etherfuse`. La API verifica la firma, guarda el aviso en `etherfuse_events` y responde 200. Después consulta la orden en Etherfuse y anota ese estado (`receiveEvent` y `recordChecked` en `src/lib/server/order-store.ts`).

- **Una fila por `eventId`.** Si el mismo aviso llega otra vez, solo sube `deliveries`; ya confirmado, no se vuelve a consultar ni a aplicar.
- **El aviso no decide el estado.** `reported_status` es lo que decía y `confirmed_status` lo que contestó Etherfuse, que es lo que se aplicó. Por eso un aviso viejo que llega tarde no regresa la orden.
- **El estado y la confirmación entran juntos**, en la misma transacción. Una fila con `confirmed_at` vacío es un aviso que falta aplicar: Etherfuse no contestó la consulta, todavía no muestra lo que decía el aviso o el proceso se cayó después de responder. Como ya recibió su 200, Etherfuse no lo repite; lo retoma el reloj, durante 24 horas.
- **El sondeo.** El reloj (`POST /api/v1/webhooks/deliver`) también consulta las órdenes abiertas de Etherfuse, por si un aviso nunca llegó: cada minuto las que se están entregando o vencieron sin depósito, cada 5 las que esperan su depósito y cada 10 las que nadie ha reclamado, las que Etherfuse dio por fallidas y las que aquí vencieron y allá siguen abiertas. Primero van las que tienen un aviso sin confirmar y después las que se están entregando, con un máximo de 30 por vuelta. Deja de hacerlo 24 horas después de que venció la orden (`takeUnwatched`).
- **El cuerpo no se guarda**, porque trae datos bancarios.
- **Quién movió la orden.** En `ramp_order_events`, `actor` dice `aviso_etherfuse` si fue un aviso, `reloj` si fue el sondeo y `lectura` si alguien consultó la orden.

Para verlo en tu máquina, con `node scripts/db-local.mjs next dev` corriendo en otra terminal:

```bash
node scripts/avisos-etherfuse.mjs G…
```

## 16. Avisos a la app del desarrollador (0006)

Si la orden se creó con `webhookUrl`, la app recibe `ramp.order.funded`, `completed`, `failed`, `expired` o `refunded` (`src/lib/server/order-events.ts`).

- **El aviso entra con el estado.** Se guarda en `webhook_deliveries` en la misma transacción que mueve la orden: si el proceso se cae, quedan los dos o ninguno. Una orden avisa una sola vez de cada tipo.
- **Enviar es otro paso.** Sale después de responder la petición. Lo que no se entregue lo retoma el reloj, `POST /api/v1/webhooks/deliver`, que en desarrollo corre cada 10 segundos ([PROVEEDORES.md](PROVEEDORES.md) dice qué falta para tenerlo publicado).
- **10 intentos en unos 3 días**, con el mismo id y el mismo cuerpo: a los 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 14 h, 20 h y 24 h del anterior. Con `410`, o si la URL apunta a una red interna, no hay más.
- **Un intento cortado se retoma.** Si lleva 60 segundos en `delivering`, el proceso se cayó: cuenta como fallido y se manda otra vez. Por eso un aviso puede llegar repetido, y la app lo reconoce por su `webhook-id`.
- **Cada intento queda en `webhook_attempts`**, con lo que contestó la app. Se consulta con `GET /api/v1/webhooks/deliveries`.
- **El reloj también lee órdenes.** Las de Etherfuse, con o sin `webhookUrl` (sección 15), y las que paga nuestra cuenta si tienen `webhookUrl`: así la app se entera de que su orden terminó o venció aunque nadie la consulte.

Para verlo en tu máquina, con `node scripts/db-local.mjs next dev` corriendo en otra terminal:

```bash
node scripts/app-ejemplo.mjs G… 100 --fallar 1
```
