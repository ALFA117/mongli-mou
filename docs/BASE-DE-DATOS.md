# Base de datos de Mongli.mou

> Migración: `supabase/migrations/0001_mongli_core.sql` · Pruebas: `scripts/test-db.mjs` · Postgres 15+ (Supabase) y PGlite (pruebas en memoria).
> Base de diseño: `docs/investigacion/08-arquitectura-datos-seguridad.md` (§6 a §10).

La idea central es que **la base de datos se defiende sola**. Aunque la API tenga un bug, los `CHECK`, triggers, llaves foráneas compuestas y RLS no dejan guardar un estado imposible: un asiento que no cuadra, un salto de estado ilegal, una CLABE con dígito verificador malo, un cliente nivel 0 moviendo dinero o una bitácora editada.

---

## 1. Cómo correr las pruebas

```bash
cd /Users/alfa/Documents/personal/mongli-mou
node scripts/test-db.mjs
```

- Usa `@electric-sql/pglite` (Postgres real compilado a WebAssembly, **en memoria**). No necesita Docker, Supabase ni red.
- Antes de migrar crea los roles `anon` y `authenticated` con los privilegios por defecto que les da Supabase, para probar que la migración se los quita.
- Aplica todos los `supabase/migrations/*.sql` en orden y corre 40 pruebas con `node:assert` (más de 300 comprobaciones). 16 de ellas son adversariales (sección 12).
- Tarda alrededor de 1.5 s. Sale con código 1 si algo falla, así que sirve tal cual en CI.

Resultado actual:

```
40/40 pruebas pasaron en 1.4 s.
```

## 2. Cómo aplicarla en Supabase

```bash
supabase link --project-ref <ref>
supabase db push            # aplica supabase/migrations/0001_mongli_core.sql
```

o pegar el archivo en el SQL Editor. La migración no usa extensiones (`gen_random_uuid()` y `sha256()` son nativas).

Después, la API del servidor debe usar el rol **`mongli_api`** (sin `BYPASSRLS`), nunca `service_role`:

```sql
begin;
set local role mongli_api;
select set_config('app.current_app_id', '<uuid de la app>', true),
       set_config('app.current_mode',   'test',              true),   -- o 'live'
       set_config('app.actor',          'api_key:mm_test_Ab12Cd34', true);
-- ... consultas de la petición ...
commit;
```

El tercer argumento `true` hace que el valor dure solo la transacción (obligatorio con el pooler de Supabase en modo transacción). Los roles `anon` y `authenticated` quedan sin permisos sobre estas tablas: nada de esto se expone por PostgREST al navegador.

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
 │ prefix,hash │ │ kyc_level ───┼─┼─► kyc_level_   │ │ (app_id, key) ! │ │ endpoints     │ │ seq, hash,   │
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
```

Todas las tablas de negocio llevan `app_id` y `mode` (`test` | `live`). Las relaciones entre tablas de negocio usan **llaves foráneas compuestas** `(id, app_id, mode)`, así que es imposible ligar una orden, cuenta o entrega a un cliente/endpoint de otra app o de otro modo.

### Resumen por tabla

| Tabla | Para qué | Lo que la base garantiza |
|---|---|---|
| `apps` | Tenant ("tu propio Mongli") | slug con formato; sin `live_enabled` no hay llaves, rampas ni transacciones live; una app no activa no abre rampas |
| `api_keys` | Llaves `mm_test_…` / `mm_live_…` | Solo prefijo + sha256 (32 bytes); prefijo coincide con el modo; scopes de una lista cerrada; live exige `apps.live_enabled`; hash/prefijo/modo inmutables; revocación definitiva; no se borran ni truncan; alta, cambio de scopes y revocación van a `audit_log` |
| `kyc_level_limits` | Topes por nivel 0–3 (centavos MXN) | por operación ≤ diario ≤ mensual; los topes no bajan al subir de nivel |
| `customers` | Usuarios finales de la app | `kyc_level` entre 0 y 3 (CHECK + FK); correo en minúsculas; teléfono E.164; límites propios nunca mayores al tope del nivel |
| `ledger_accounts` | Plan de cuentas por app y modo | `normal_balance` coherente con el tipo; escala 2 para MXN y 7 para XLM/USDC; código, activo y tipo inmutables; una cuenta de cliente siempre es `liability` sin `allow_negative`; la API no puede cambiar `allow_negative` |
| `ledger_transactions` | Encabezado de cada movimiento | Nace en `pending`; solo `pending → posted|archived`; `posted_at` lo pone la base; idempotente por `(app, modo, llave)`; no se borra; una reversa (`reverses_id`) es espejo exacto de una `posted` y solo hay una por transacción |
| `ledger_entries` | Asientos | `amount > 0` con `direction` (check de signo); `signed_amount` derivado; activo = activo de la cuenta; solo se agregan a transacciones `pending`; inmutables |
| `idempotency_keys` | `Idempotency-Key` de la API | Única por `(app_id, key)`; `api_key_id` de la misma app y modo; hash sha256 del cuerpo; solo guarda respuestas 2xx/4xx; la respuesta guardada no cambia; llave, ruta y hash inmutables; caduca a los 7 días |
| `ramp_orders` | Rampas MXN ↔ USDC/XLM | Máquina de estados por catálogo; montos > 0; comisión < monto; destino Stellar válido (on) o CLABE válida (off); montos/destino/proveedor/cotización inmutables; depósito, `provider_ref`, hash y `completed_at` se fijan una vez; `created_at` lo pone la base; cotización de 1 h como máximo; cotización vencida no avanza; on-ramp no se completa sin hash Stellar; `failed` exige `failure_code`; `sandbox` solo en test; topes KYC al crear y otra vez al convertir un pago tardío; no se borran ni truncan |
| `ramp_order_events` | Historial de estados | Append-only y sin TRUNCATE; solo lo llena el trigger (la API solo lo lee) |
| `verifications` | Resultados de Mongli Verify | Nunca el dato en claro (hash + máscara); `pass` no puede traer un check en `false`; no se editan (sí se pueden borrar por derecho ARCO) |
| `webhook_endpoints` | Destinos de webhooks | HTTPS con nombre público (`mongli_is_safe_webhook_url`: sin IP privada o reservada, ni disfrazada en entero/hex/octal, sin localhost, `.local`, `.internal`, IPv6 literal ni `user@`); `http://localhost` solo en test; el secreto vive en Vault (`vault_secret_id`) |
| `webhook_deliveries` | Cada intento de entrega | Un evento por endpoint; cada intento cuenta exactamente +1; backoff exponencial por defecto (30 s·2ⁿ, tope 12 h); intentos agotados → `dead`; replay manual `dead → pending` |
| `audit_log` | Bitácora | Append-only (UPDATE, DELETE y TRUNCATE bloqueados); cadena de hashes sha256 por app con `seq` sin huecos; `mongli_audit_verify()` detecta alteraciones |
| `status_transitions` | Catálogo de transiciones | Fuente única de verdad de las tres máquinas de estado |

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
| 15 | Llave de idempotencia única por app; la respuesta guardada no cambia; no se guardan 5xx | `UNIQUE (app_id, key)`, CHECK 200–499, trigger | duplicada = 23505; 503 falla; respuesta congelada |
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
| 31 | Los topes KYC no se esquivan | `created_at := now()` en el trigger; vigencia máxima de 1 h; nueva revisión al convertir un pago tardío | `created_at` de hace 31 días se ignora; cotización de 2 h falla; pago tardío que rebasa el tope diario no se convierte (va a `refund_pending`) |
| 32 | Lo que ya vio el cliente no cambia | trigger de guarda | cambiar o borrar `deposit_clabe`, `deposit_memo`, `provider_ref`, `provider`, hash o `completed_at` falla |
| 33 | El historial no se falsifica | sin INSERT para `mongli_api`; trigger `SECURITY DEFINER`; TRUNCATE bloqueado | insertar un evento falso o truncar `ramp_orders`, `ramp_order_events` o `api_keys` falla |
| 34 | Sin dinero en live sin habilitar | trigger `mongli_app_can_operate_guard` | rampa o transacción live de una app sin live falla; `sandbox` en live falla; app suspendida no abre rampas |
| 35 | La API verifica su bitácora aunque mezcle test y live | `mongli_audit_verify` `SECURITY DEFINER` limitada a la app del contexto | antes daba falso "alterado" en `seq 2`; verificar otra app da `forbidden_app` |
| 36 | Webhooks sin SSRF disfrazado | `mongli_is_safe_webhook_url()` | 20 URLs (entero, hex, octal, `127.1`, `.localhost`, `.internal`, `[::1]`, 100.64/10, 198.18/15, multicast, puerto > 65535…) fallan |
| 37 | Nada sensible abierto en Supabase | revocaciones para `anon`/`authenticated` y PUBLIC | `anon` y `authenticated` no leen tablas ni llaman funciones; ninguna función `SECURITY DEFINER` (no trigger) es ejecutable por PUBLIC |
| 38 | La API funciona con permisos mínimos | grants exactos | flujo completo de rampa, cliente, CLABE, webhook, verificación, llave y ledger con `mongli_api`; el historial guarda `app.actor` |

---

## 6. Contexto de sesión y RLS

| Variable | Uso |
|---|---|
| `app.current_app_id` | Obligatoria. Todas las políticas filtran `app_id = mongli_current_app_id()` |
| `app.current_mode` | Si está fijada, filtra también por modo. **Para escribir es obligatoria** (`WITH CHECK` exige `mode = current_mode`) |
| `app.actor` | Quién hizo el cambio (`api_key:<prefijo>`, `user:<uuid>`, `worker:recon`). Va a `audit_log.actor` y `ramp_order_events.actor` |

Notas:
- El dueño de las tablas (el que corre migraciones) y `service_role` se saltan el RLS por diseño de Postgres/Supabase. Por eso la API usa `mongli_api`.
- Las funciones que suman o validan datos de varias filas (`mongli_ledger_assert_transaction`, límites KYC, cadena de auditoría) son `SECURITY DEFINER` con `search_path` fijo: así el RLS de quien llama no puede esconder filas para pasar una validación.
- Ninguna función `SECURITY DEFINER` que no sea trigger queda ejecutable por PUBLIC (PostgREST las publicaría como RPC). `mongli_api` solo puede ejecutar `mongli_post_ledger_transaction` y `mongli_audit_verify`.
- `mongli_api` tiene SELECT en `ramp_order_events` (no INSERT) y solo puede cambiar `name` en `ledger_accounts`.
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
| `live_mode_disabled`, `app_not_active`, `forbidden_app` | 403 · `api_key_revoked`, `api_key_immutable`, `api_key_no_delete` 409 |
| `webhook_attempt_not_counted`, `webhook_attempts_exhausted`, `webhook_delivery_immutable` | 409 |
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

- **Sin extensiones**: se usa `sha256()` nativo en lugar de `pgcrypto`, y `gen_random_uuid()` del núcleo. No hay `pg_cron`, `pgmq` ni Vault en PGlite; por eso la purga de llaves vencidas y la cola de webhooks se quedan para la siguiente migración (solo Supabase).
- **Saldos derivados, no guardados**: el reporte 08 propone `posted_balance` en la cuenta. Aquí el saldo se calcula desde los asientos (vista + validación diferida), que no se puede desincronizar. Cuando el volumen lo pida, se agrega un saldo materializado con `lock_version` sin cambiar las garantías.
- **Llave de idempotencia por `(app_id, key)`** (sin modo), tal como pide el contrato: una UUID v4 no se repite entre test y live.
- **Dirección Stellar**: el dominio acepta exactamente G/C de 56 y M de 69 caracteres, que es más estricto que `^[GCM][A-Z2-7]{55,68}$` y lo cumple. El checksum CRC16 se valida en la API con `StrKey`.
- **`verifications.checks`** usa la convención "true = pasó". La API de `/api/v1/verify/email` devuelve `disposable` y `role` con el sentido contrario; al guardar hay que normalizarlos como `not_disposable` y `not_role`.

## 11. Pendientes

1. Conectar la API (`src/app/api/v1/**`) a Supabase con el rol `mongli_api`; hoy los endpoints `verify/*`, `quote`, `network` y `status` no escriben en la base.
2. Migración 0002 solo para Supabase: `pg_cron` (purga de `idempotency_keys` vencidas por lotes y expiración de cotizaciones), `pgmq` como outbox de webhooks, Vault para secretos de firma, rol de login `mongli_api_login` heredando de `mongli_api`.
3. Tablas que faltan del reporte 08: `assets`, `bank_accounts`, `wallets`, `fiat_movements` (clave de rastreo SPEI única), `chain_transactions`/`chain_events` (hash y event id únicos), `inbound_webhooks` (`UNIQUE(provider, external_event_id)`), `recon_runs`/`recon_exceptions`, `tenant_members` para el dashboard con Supabase Auth.
4. Pasar estas pruebas también a pgTAP dentro de `supabase test db` para correrlas contra el Postgres real de Supabase en CI.
5. Validar los topes KYC con cumplimiento (y la vigencia máxima de cotización de 1 h).
6. La cadena de `audit_log` detecta filas editadas, faltantes en medio o fuera de orden, pero **no** que alguien con privilegios de dueño borre las últimas filas. Para eso hay que anclar periódicamente el último `hash` fuera de la base (por ejemplo, en un memo de Stellar o en un log externo).
7. Una entrega de webhook que se queda en `delivering` (el worker murió) no vuelve sola a `pending`; el worker de la 0002 necesita un lease con vencimiento.
8. Con muchos asientos por cuenta, la revisión de saldo recorre todo el historial de la cuenta en cada COMMIT. Cuando haya volumen, agregar saldo materializado con `lock_version`.

## 12. Revisión QA adversarial

Se intentó romper cada invariante. Estos huecos estaban abiertos y quedaron cerrados en la misma migración 0001, cada uno con su prueba:

| Hueco | Qué pasaba | Arreglo |
|---|---|---|
| `created_at` lo ponía quien insertaba | Una orden con `created_at` de hace 31 días no contaba en las ventanas de 24 h y 30 días, así que se podía rebasar el tope KYC sin límite | El trigger fija `created_at`, `updated_at` y `completed_at` |
| Vigencia de cotización sin tope | `quote_expires_at` a 10 años: la cotización nunca vencía | CHECK de 1 h como máximo |
| Pago tardío fuera de los topes | Una orden vencida deja de contar; si después llegaba el depósito tardío, se convertía aunque el cliente ya hubiera llenado su tope con otras órdenes | Al pasar de `deposit_received` a `converting`, si la orden estuvo vencida se vuelven a revisar los topes; si no cabe, solo puede ir a `refund_pending` |
| Datos de depósito editables | Se podía cambiar la CLABE de depósito, el memo o la referencia del proveedor después de mostrárselos al cliente, y también el proveedor o `completed_at` | Se fijan una sola vez |
| Live sin habilitar | Una app sin `live_enabled` podía crear rampas y transacciones de ledger en live (solo las llaves estaban protegidas) | Trigger `mongli_app_can_operate_guard`; además, `sandbox` solo en test y una app suspendida no abre rampas |
| Historial falsificable | `mongli_api` tenía INSERT en `ramp_order_events` y podía inventar un `sending → completed` | Sin INSERT; el trigger que lo escribe es `SECURITY DEFINER`; TRUNCATE bloqueado en `ramp_orders`, `ramp_order_events` y `api_keys` |
| Cuentas de cliente sin control de saldo | Una cuenta de cliente tipo `clearing` o con `allow_negative` se saltaba `insufficient_funds`, y la API podía prender `allow_negative` | CHECK `ledger_accounts_customer_is_liability`; la API ya no tiene UPDATE en `allow_negative` |
| Reversas sin reglas | `reverses_id` aceptaba cualquier asiento, una `pending`, a sí misma o una segunda reversa (doble devolución) | Espejo exacto, solo de una `posted`, una sola vez |
| Carrera de saldo | Dos COMMIT concurrentes que sacaban de la misma cuenta podían pasar los dos con saldo negativo (la revisión diferida no bloqueaba) | `FOR UPDATE` de las cuentas en la revisión |
| `mongli_audit_verify` con la API | Con RLS por modo, una app con eventos en test y live salía "alterada" | `SECURITY DEFINER` limitada a la app del contexto |
| Funciones expuestas en Supabase | `mongli_ledger_assert_transaction` (`SECURITY DEFINER`) quedaba ejecutable por PUBLIC y por `anon` vía RPC; las funciones y secuencias conservaban los grants por defecto de Supabase | Revocaciones a PUBLIC, `anon` y `authenticated` |
| SSRF disfrazado | `https://2130706433/`, `https://0x7f000001/`, `https://0177.0.0.1/`, `https://127.1/`, `*.localhost`, `*.internal`, 100.64/10 y otros pasaban el CHECK | `mongli_is_safe_webhook_url()` |
| `api_key_id` de otra app | Una llave de idempotencia de A podía apuntar a una llave de API de B | FK compuesta `(api_key_id, app_id, mode)` |
| Cambio de scopes sin rastro | Subir una llave a `*` no dejaba registro | Evento `api_key.scopes_changed` en `audit_log` |
