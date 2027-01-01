# Plan del sprint: Instaward Mongli.mou (SOW de 20 órdenes)

> Sprint del **4 de enero al 2 de febrero de 2027**. Alcance aprobado: [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md).
> Tablero vivo con estas mismas tareas: https://mongli-equipo.vercel.app (datos en [`equipo/tareas.json`](../../equipo/tareas.json)).
> Plan armado el 24 de diciembre de 2026 leyendo el código real del repo; corregido el 25 de diciembre (migraciones, conciliación, orden de semanas, cuotas y fechas de cierre). Las secciones de «Dónde estamos» son la foto del 24; lo hecho después está en [Estado de la preparación](#estado-de-la-preparación-al-25-de-diciembre). Lo marcado «se puede adelantar» se puede escribir antes del 4 de enero contra fixtures o PGlite; según el SOW, ese trabajo previo **no se cobra** y la evidencia (órdenes, wallets) solo cuenta dentro del sprint.

> Pruebas, ataques y lista de entrega: [PLAN-PRUEBAS-Y-ENTREGA.md](PLAN-PRUEBAS-Y-ENTREGA.md).

## Dónde estamos

### D1 y cierre

> **28-dic-2026:** el activo de D1 pasa a USDC ([decisión 5](D1-decisiones.md)). Donde esta foto del 24-dic dice CETES, ya no aplica.

Plan del Entregable 1 (rampa MXN→CETES con el sandbox de Etherfuse v2 por la API de Mongli.mou) y del cierre. Lo armé leyendo el código real; no edité nada, no usé git para escribir y no mandé peticiones POST.

DÓNDE ESTAMOS HOY (24-dic-2026)
- El repo todavía no tiene código de Etherfuse. Las únicas menciones están en textos de la interfaz (RampWidget, páginas) y en scripts/test-db.mjs. En tareas.json dice que Diego trabaja en el cliente, pero ninguna rama lo tiene.
- La rampa de hoy no usa base de datos. Cada orden es un token firmado (src/lib/server/orders.ts) que solo acepta USDC o XLM. El depósito SPEI es simulado y la liquidación sale de nuestra cuenta de testnet (settlement.ts). La idempotencia sin base de datos solo existe en /payments y /claims (idempotency.ts, con cuentas marcador). La rampa no pide Idempotency-Key.
- Los webhooks salientes siguen Standard Webhooks (webhooks.ts). Los reintentos viven en memoria: 3 intentos en unos 15 s, y nada se guarda.
- El esquema 0001 ya tiene ramp_orders con su máquina de estados, idempotency_keys, webhook_endpoints, webhook_deliveries, el ledger, el rol mongli_api y RLS, con 40 pruebas en PGlite. Pero tiene cuatro huecos para D1:
  - crypto_asset solo acepta 'USDC' y 'XLM', así que CETES no entra.
  - No existe la tabla inbound_webhooks.
  - webhook_endpoints exige vault_secret_id.
  - El ledger no fija la escala 7 para CETES.
- No hay un driver de Postgres instalado y la app no se conecta a Supabase.
- Ninguna ruta tiene cron. En el plan gratuito de Vercel (Hobby) el cron corre una vez al día como máximo, y eso no alcanza para reintentos persistentes ni para sondas cada 5 minutos.

CÓMO VA EL PLAN
- El presupuesto de D1 son 55 h (20 tareas, D1-01 a D1-20, en las semanas 1 a 4), todas a cargo de Diego.
- Las tareas de la semana 0 son preparación no cobrable. Sirven para que el 4 de enero solo falte conectar la llave: decisiones, fixtures, auditoría de seguridad, Dependabot y búsqueda de desarrolladores.
- can_start_now marca el código que se puede escribir ya contra fixtures y PGlite. Correrlo de verdad necesita la llave api_sand_ y Supabase.
- D1 depende de D3 para guardar datos. Propongo que Edgar lleve D3: escribió el esquema y D2 quedó adelantado (PR #10). Las que bloquean a D1 (D3-01, D3-02, D3-05, D3-06 y D3-09) van en la semana 1; D3-07 va en la semana 2, junto con las órdenes.
- El reporte de cierre (C-01, 3 h) no cabe ya en D2 ni en D3: con las 5 h de pilotos, los dos planean sus 35 h completas. El plan suma 128 h contra 125 del SOW; el Instaward es de monto fijo, así que las 3 h de más no suben el pago.

DECISIONES QUE CAMBIAN CON EL SOW DE 20 ÓRDENES
- Decisión 3: el estado de la orden vive en Supabase.
- Decisión 8: el webhook entrante es obligatorio. Lleva JCS y HMAC, deduplica por eventId y confirma con GET.
- Decisión 9: la meta sube a 20 órdenes.
- Propongo agregar estas:
  - Idempotency-Key obligatorio, guardado en idempotency_keys.
  - Las órdenes de Etherfuse piden sk_test, para evitar abuso. Con una sola CLABE, alguien podría bloquear montos con órdenes pendientes, y las cuentas de pago de v2 no se pueden borrar.
  - provider 'etherfuse_sandbox'.
  - Un cron externo con pg_cron + pg_net o GitHub Actions.
  - Un tope de órdenes pendientes por app y otro global.

REVISIÓN DE «FUGAS Y GRIFOS»
Ya encontré tres puntos:
- Los límites del patrocinador de D2 (`takeRateLimit` en `sponsorSubmit`, sponsor.ts) y los límites por IP de la rampa viven en la memoria de cada instancia de Vercel. Una instancia nueva arranca con el cupo lleno, así que el tope diario global se puede rebasar.
- Hay 8 ramas de Dependabot sin revisar.
- No encontré secretos en el historial de git con una búsqueda rápida. Falta una revisión formal y encender el escaneo de secretos.
Las tareas P-03, P-04, P-05 y D1-19 cubren el resto con criterios que se pueden comprobar.

ARCHIVOS CLAVE
- src/lib/server/orders.ts
- src/lib/server/idempotency.ts
- src/lib/server/webhooks.ts
- src/lib/server/sponsor.ts
- src/app/api/v1/ramp/orders/route.ts
- supabase/migrations/0001_mongli_core.sql (líneas 1142-1192 y 1426-1470)
- docs/sprint/D1-decisiones.md

### D2 y D3

Plan de D2 y D3 (sprint del 4 de enero al 2 de febrero de 2027; presupuesto D2 35 h y D3 35 h). Lo armé leyendo el código, sin editar nada.

QUÉ YA EXISTE (leído en el repo):
- supabase/migrations/0001_mongli_core.sql (1,664 líneas): 16 tablas (apps, api_keys con prefijo y sha256, ledger_accounts/transactions/entries con la suma cero por activo revisada al COMMIT, idempotency_keys, ramp_orders con su máquina de estados, webhook_*, audit_log encadenado), RLS por app_id y modo, y el rol mongli_api NOLOGIN NOBYPASSRLS con permisos exactos. A anon y authenticated se les quitan los permisos.
- scripts/test-db.mjs: 40 pruebas en PGlite (en memoria, una sola conexión) dentro de la CI (.github/workflows/ci.yml). Falta la invariante 27 (saldo no negativo con concurrencia): BASE-DE-DATOS.md reconoce que no se puede simular en PGlite. No hay prueba de carrera ni Postgres real.
- src/lib/server/status.ts: sondas en vivo (Horizon, RPC, Friendbot, tipo de cambio y tesorería) con caché de 20 s. No guarda historial, no revisa el saldo de la cuenta patrocinadora y /estado no muestra pasado. Hoy la única vigilancia es .github/workflows/vigilancia.yml, sin guardar resultados: pide correr cada hora, pero GitHub la corrió en promedio cada 5.8 h entre el 18 y el 25 de diciembre, con un hueco de 9.7 h.
- src/lib/server/apikeys.ts: llaves sk_test_ sin estado (HMAC), vencen a los 30 días y no se pueden revocar.
- src/lib/server/sponsor.ts: patrocinador en producción (GBBZ…XMQF). Sus límites viven en la memoria de cada instancia (takeRateLimit en http.ts). Su llave sale de MONGLI_KEY_SECRET, y el límite por wallet no frena los despliegues, porque cada despliegue es una wallet nueva.
- packages/mongli-js 0.2.0: tiene passkey.ts (con connectPasskeyWallet a través del indexador de Mercury) y no está publicado. No hay carpeta examples/. /evidencia no cuenta las wallets ni las transacciones patrocinadas. Ningún código de src usa Supabase todavía.

CAMINO CRÍTICO:
1) Sondas de uptime. El 4 de enero: proyecto de Supabase, migraciones 0001 y 0002_uptime, y pg_cron cada 5 min encendido (D3-03a, antes del sprint → D3-01 → D3-03b). Para juntar 14 días completos al 1 de febrero tienen que estar corriendo a más tardar el 18 de enero. No hay que confiar en el cron de GitHub (se atrasa o se salta) ni en el de Vercel Hobby (una vez al día).
2) Supabase con la conexión de mínimo privilegio (semana 1) → órdenes guardadas de D1 (semana 2) → asientos por orden y primera orden conciliada (D3-08a, semana 2) → 20 órdenes al 29 de enero → corrida final de la conciliación (2 de febrero).
3) Pilotos. Dependen de otras personas, así que hay que buscarlos ya. Sus sesiones dan las 5 wallets de pilotos de D2, las 5 sesiones de D3 y la prueba de los 15 minutos.

DUEÑO DE D3 (propuesta): Edgar para la infraestructura, la conciliación y las llaves. Diego conecta los asientos dentro del flujo de órdenes de D1. Los pilotos, los dos. Las horas por persona están en la tabla de abajo.

Todo lo marcado can_start_now se puede escribir y probar antes del 4 de enero, contra PGlite o un Postgres local y con Horizon simulado. Pero lo que se haga antes del sprint no se cobra según el SOW: las horas estimadas quedan como colchón. Los conteos de D2 empiezan el 4 de enero.

REVISIÓN DE FUGAS PEDIDA POR EL USUARIO (resultado de la lectura):
- Agotamiento del patrocinador: los límites están en memoria por instancia y no hay tope global de despliegues.
- Rotar MONGLI_KEY_SECRET cambia la dirección del patrocinador y rompe la evidencia.
- Sin una conexión al pooler en modo transacción, las funciones serverless pueden agotar las conexiones de Postgres.
- Si una tabla nueva queda abierta a anon, sale publicada por PostgREST.
- Un reinicio de la testnet borra los hashes de la evidencia.
- La reconexión desde otro dispositivo depende de un indexador de terceros.
Cada punto tiene su tarea o su mitigación abajo.

## Camino crítico

1. **Sondas de uptime desde el día 1.** El SOW pide 14 días de historial en `/estado`; para tenerlos completos al 1 de febrero deben estar corriendo a más tardar el 18 de enero. Se encienden el 4 de enero con pg_cron en Supabase (el cron de Vercel Hobby corre una vez al día y el de GitHub se atrasa). La tabla y los jobs (D3-03a) se escriben y aprueban antes del 3 de enero, sin esperar a D3-02.
2. **Supabase en la semana 1** (esquema 0001 + migraciones 0002 a 0005, conexión de mínimo privilegio y llaves persistentes). Sin eso no hay órdenes guardadas, ni `Idempotency-Key`, ni conciliación.
3. **Llave del sandbox de Etherfuse.** El KYB sigue pendiente; todo el código de D1 se escribe contra fixtures para que el día que llegue la llave solo falte conectarla. Etherfuse apaga la API v1 el 17 de enero: todo va en v2.
4. **Personas de fuera.** 5 pilotos y 2 desarrolladores externos dependen de terceros: buscarlos desde ya y agendarlos a más tardar el 29 de enero.

## Horas por persona

| Persona | Horas planeadas en el sprint |
|---|---|
| Edgar | 58 h |
| Diego | 54 h |
| Los dos | 16 h |

El plan suma 128 h: D1 55 h, D2 35 h, D3 35 h y 3 h del cierre (C-01). El presupuesto del SOW es de 125 h (55, 35 y 35) y su monto es fijo: las 3 h de más no suben el pago. Los pilotos (D3-11) subieron de 3 a 5 h, porque cinco sesiones de 30 a 45 min ya son de 2.5 a 3.75 h sin documentarlas. Si el plan se pasa, se recorta primero lo opcional y se anota en el reporte de cierre.

## Cuotas y fechas de cierre

Son metas internas del equipo, acumuladas y contadas desde el 4 de enero. Evitan dejar todo el volumen para la última semana.

| Corte | Órdenes completadas | Wallets con passkey | Transacciones patrocinadas | Sesiones de piloto | Otros |
|---|---|---|---|---|---|
| 10 ene | 0 | 8 | 8 | 0 | Primera cotización del sandbox |
| 17 ene | 1 | 16 | 16 | 0 | Primera orden conciliada (D3-08a) |
| 24 ene | 10 | 24 | 24 | 2 | |
| 29 ene | 20 | 30 | 30 | 5 | 2 desarrolladores externos; última orden y último piloto |

Las wallets se pueden empezar el 4 de enero, porque `/wallets` ya está en producción. Las órdenes dependen de la llave del sandbox (P-01).

| Fecha | Cierre |
|---|---|
| 31 ene | Corte de cifras y borrador del reporte en [CIERRE.md](CIERRE.md) |
| 1 feb | Revisión de los dos |
| 2 feb | Conciliación final, cierre de cifras y reporte publicado |
| Por confirmar con BAF | Checkpoint 1: fecha de pago + 14 días. Checkpoint 2: fecha de pago + 28 días. Formulario de cierre: cuando BAF lo abra, después de las cuatro semanas |

Los checkpoints dependen del día del pago, que BAF programó para enero sin fecha fija. Si llega después del 5 de enero, el checkpoint 2 cae después del 2 de febrero (con un pago el 20 de enero sería el 17 de febrero). Producción, sondas y `/evidencia` siguen encendidas hasta entonces.

## Semana por semana

### Antes del 4-ene (no cobrable)

- **P-01** · KYB del sandbox de Etherfuse aprobado y llave api_sand_ guardada — Diego, 1 h
- **P-02** · Reescribir D1-decisiones.md para el SOW de 20 órdenes — Los dos, 3 h
- **P-03** · Auditoría de secretos y cuentas (fugas) — Edgar, 2 h
- **P-04** · Inventario de «grifos»: endpoints que gastan recursos — Edgar, 3 h
- **P-05** · Dependencias: revisar Dependabot y meter pnpm audit en la CI — Edgar, 2 h
- **P-06** · Fixtures y tipos de Etherfuse v2 sacados de la documentación pública — Diego, 3 h
- **P-07** · Conseguir 2 desarrolladores externos y 5 pilotos — Los dos, 2 h
- **D3-03a** · Escribir las sondas de 5 minutos, su tabla (0002) y la sonda del saldo del patrocinador — Edgar, 2 h

#### Estado de la preparación al 25 de diciembre

El estado que vale es el del [tablero](https://mongli-equipo.vercel.app); esta tabla explica qué falta.

| ID | Estado | Qué hay y qué falta |
|---|---|---|
| P-01 | Por hacer | Sigue pendiente la aprobación de Etherfuse |
| P-02 | En espera | [Borrador con 21 decisiones](D1-decisiones.md). Falta que lo aprueben los dos |
| P-03 | En curso | Escaneo hecho: 0 secretos en el historial y ajustes de GitHub revisados ([documento](../seguridad/secretos-2026-12-25.md)). Falta el 2FA de cada cuenta y las variables por entorno en Vercel |
| P-04, P-05 | Hecho | |
| P-06 | Hecho | Tipos y fixtures de Etherfuse v2 con su prueba. No hay cliente ni conexión |
| P-07 | Por hacer | Los [mensajes para invitar](../pilotos/INVITACION.md) ya están; faltan las personas |
| D3-03a | En espera | 0002, `supabase/jobs/cron.sql` y la sonda del patrocinador, escritos y probados en memoria. Falta que los aprueben los dos antes del 3 de enero. No están aplicados en ningún lado, y los permisos de pg_net solo se pueden comprobar en Supabase |

Adelantado de otras tareas, que siguen abiertas: el script de cifras (C-01), las agendas de los [checkpoints](CHECKPOINTS.md), el [guion del video](GUION-VIDEO-D1.md) (D1-20) y la [hoja de los 15 minutos](../pilotos/HOJA-15-MIN.md) (D2-05).

### S1 · 4–10 ene

- **D1-01** · Cliente de Etherfuse v2 bloqueado al sandbox — Diego, 5 h
- **D1-02** · Script de configuración del sandbox (CLABE y wallet de prueba) — Diego, 2 h
- **D1-03** · Catálogo de activos: USDC leído del proveedor — Diego, 1 h
- **D1-04** · Primera cotización del sandbox por la API de Mongli.mou — Diego, 2 h
- **D1-05** · Migración 0004 para Etherfuse — Diego, 3 h
- **D3-01** · Proyecto de Supabase con el esquema 0001 aplicado (día 1) — Edgar, 1.5 h
- **D3-02** · Migración 0003: rol de login, rol del worker, funciones entre apps, conciliación y uso del patrocinador — Edgar, 3 h
- **D3-03b** · CAMINO CRÍTICO: encender las sondas el 4 de enero — Edgar, 1 h
- **D3-05** · Conexión de mínimo privilegio desde Vercel y revisión de permisos — Edgar, 3 h
- **D3-09** · Llaves de API de prueba persistentes y revocables — Edgar, 4 h
- **D3-06** · Pruebas de base de datos en la CI contra Postgres real, con prueba de carrera — Edgar, 4.5 h
- **D2-01** · Face ID o huella reales y reconexión desde un segundo dispositivo sincronizado — Edgar, 3.5 h
- **D2-03** · Secreto propio para la cuenta patrocinadora — Edgar, 1.5 h

### S2 · 11–17 ene

- **D1-06** · POST /api/v1/ramp/orders guardado en la base con Idempotency-Key obligatorio — Diego, 7 h
- **D1-07** · Máquina de estados Etherfuse → Mongli.mou — Diego, 2 h
- **D1-08** · Consultar la orden y simular el depósito con fiat_received — Diego, 2 h
- **D1-09** · Webhook entrante de Etherfuse (JCS + HMAC-SHA256) — Diego, 6 h
- **D1-10** · Sondeo de respaldo de órdenes abiertas — Diego, 1 h
- **D1-11** · Prueba de carrera de Idempotency-Key en Postgres real — Diego, 1 h
- **D3-04** · Historial de 14 días en /estado — Edgar, 2.5 h
- **D3-07** · Asientos contables por orden con suma cero por activo — Los dos, 4 h
- **D3-08a** · Conciliar una orden por su hash (versión mínima) — Edgar, 1.5 h
- **D3-10** · Revisión de fugas en la infraestructura (base, secretos, conexiones) — Edgar, 1.5 h
- **D2-02** · Límites del patrocinador en la base de datos, con tope global de despliegues — Edgar, 6 h
- **D2-06** · Conteo de wallets y transacciones patrocinadas en /evidencia — Edgar, 4.5 h

### S3 · 18–24 ene

- **D1-12** · Eventos ramp.order.* con reintentos guardados — Diego, 6 h
- **D1-13** · Entregas como claimable balance en /reclamar — Diego, 3 h
- **D1-14** · Widget «Etherfuse sandbox · testnet» y trustline de USDC — Diego, 2 h
- **D1-15** · /evidencia: sección «Órdenes del sandbox de Etherfuse» — Diego, 2 h
- **D3-08** · Conciliación de cada orden del sprint contra Horizon, con el SQL publicado — Edgar, 3.5 h
- **D3-11** · 5 sesiones de piloto documentadas — Los dos, 5 h
- **D2-04** · App de ejemplo en Next.js — Edgar, 8 h
- **D2-07** · Release con etiqueta de @mongli-mou/sdk y publicación en npm — Edgar, 3 h
- **D2-10** · CI del SDK: paquete empacado y app de ejemplo — Edgar, 1.5 h

### S4 · 25 ene – 2 feb

- **D1-16** · Corrida de las 20 o más órdenes del sandbox — Diego, 2 h
- **D1-17** · Quickstart y ejemplo de webhook — Diego, 3 h
- **D1-18** · Sesiones con 2 desarrolladores externos — Los dos, 1 h
- **D1-19** · Endurecimiento y revisión de seguridad de D1 — Diego, 2 h
- **D1-20** · Video de demo de 2 minutos — Diego, 2 h
- **C-01** · Reporte de cierre, /evidencia completa y formulario de BAF — Los dos, 3 h
- **D2-05** · Prueba de los 15 minutos con una persona de fuera — Edgar, 2 h
- **D2-08** · 30 wallets y 30 transacciones patrocinadas en el sprint (5 o más de pilotos) — Los dos, 3 h
- **D2-09** · Docs del módulo de passkey y del patrocinador — Edgar, 2 h

## Preparación (antes del sprint)

| ID | Tarea | Quién | Semana | Horas | Cómo se comprueba | Depende de |
|---|---|---|---|---|---|---|
| P-01 | KYB del sandbox de Etherfuse aprobado y llave api_sand_ guardada | Diego | antes | 1 | GET /me responde 200 desde local; D1-decisiones.md tiene el organizationId y USDC:G…; `git log --all -p \| grep -E 'api_sand_[A-Za-z0-9]{8,}'` no da nada; ETHERFUSE_API_KEY está documentada en .env.example sin valor. |  |
| P-02 | Reescribir D1-decisiones.md para el SOW de 20 órdenes | Los dos | antes | 3 | PR fusionado con la aprobación de los dos; p-p-02 en estado done en tareas.json; cada decisión dice qué archivo y qué prueba la implementa. |  |
| P-03 | Auditoría de secretos y cuentas (fugas) | Edgar | antes | 2 | El documento tiene fecha, comandos y resultado (0 hallazgos o lista de rotaciones hechas); la configuración de seguridad de GitHub se ve encendida; el checklist de 2FA está completo. |  |
| P-04 | Inventario de «grifos»: endpoints que gastan recursos | Edgar | antes | 3 | Cada ruta tiene un límite por app o IP y uno global en un almacén compartido (Horizon o Postgres), o un issue abierto con dueño y semana; las pruebas existentes se citan por nombre. |  |
| P-05 | Dependencias: revisar Dependabot y meter pnpm audit en la CI | Edgar | antes | 2 | 0 vulnerabilidades altas o críticas en producción; la CI en verde con el paso nuevo; 0 ramas de Dependabot de más de 14 días. |  |
| P-06 | Fixtures y tipos de Etherfuse v2 sacados de la documentación pública | Diego | antes | 3 | tsc --noEmit pasa; cada fixture cita la operación del OpenAPI; ningún fixture usa rutas /ramp/ de v1. |  |
| P-07 | Conseguir 2 desarrolladores externos y 5 pilotos | Los dos | antes | 2 | Al menos 2 desarrolladores y 5 pilotos con fecha a más tardar el 29-ene; consentimiento guardado fuera del repo. |  |

## D1 · Rampa con el sandbox de Etherfuse v2 (55 h)

| ID | Tarea | Quién | Semana | Horas | Cómo se comprueba | Depende de |
|---|---|---|---|---|---|---|
| D1-01 | Cliente de Etherfuse v2 bloqueado al sandbox · se puede adelantar | Diego | 1 | 5 | Pruebas con fixtures para cada método y error, para el rechazo de api.etherfuse.com (producción) y para la llave redactada en los mensajes; una prueba revisa que el archivo no contenga '/ramp/'; la CI en verde. | P-06 |
| D1-02 | Script de configuración del sandbox (CLABE y wallet de prueba) · se puede adelantar | Diego | 1 | 2 | Dos corridas seguidas dan los mismos IDs de cuentas de pago; los IDs quedan anotados en D1-decisiones.md; ningún secreto ni correo en la salida; el correo de la persona de prueba sale de una variable de entorno y, sin ella, no se hace ninguna petición; docs/sprint/D1-evidencia.md tiene el ID de la persona de prueba, la fecha y el resultado de GET kyc, o la respuesta escrita de BAF si se decide no usarla. | D1-01, P-01 |
| D1-03 | Catálogo de activos: USDC leído del proveedor · se puede adelantar | Diego | 1 | 1 | Prueba: un USDC con emisor falso se rechaza y el alias resuelve al emisor del fixture. | D1-01 |
| D1-04 | Primera cotización del sandbox por la API de Mongli.mou · se puede adelantar | Diego | 1 | 2 | Una petición contra producción responde 200 con provider etherfuse_sandbox; queda registrada con fecha en docs/sprint/D1-evidencia.md (resultado de la semana 1); pruebas de los límites. | D1-02, D1-03 |
| D1-05 | Migración 0004 para Etherfuse · se puede adelantar | Diego | 1 | 3 | `node scripts/test-db.mjs` pasa con al menos 9 pruebas nuevas: USDC de etherfuse_sandbox sin emisor falla y con emisor pasa; mongli_open_orders devuelve órdenes de dos apps y anon no la ejecuta; etherfuse_sandbox en live falla; un eventId duplicado da 23505; anon no lee inbound_webhooks; una orden completada sin hash falla; las 17 transiciones siguen iguales; con la cotización vencida, una orden que ya existe en Etherfuse pasa a `awaiting_deposit`, y sin sus datos o en otra rampa da `quote_expired` (decisión 3); `funding_deadline` no se puede cambiar una vez puesto. | D3-02 (se aplica después de 0003) |
| D1-06 | POST /api/v1/ramp/orders guardado en la base con Idempotency-Key obligatorio · se puede adelantar | Diego | 2 | 7 | Pruebas con Etherfuse simulado y PGlite: la misma llave dos veces da el mismo id y una sola llamada a createOrder; otro cuerpo da 422; sin llave da 400 missing_idempotency_key; con 4 pendientes da 429. En producción, el mismo curl repetido devuelve el mismo id (queda en D1-evidencia.md). | D1-01, D1-05, D3-02, D3-05, D3-09 |
| D1-07 | Máquina de estados Etherfuse → Mongli.mou · se puede adelantar | Diego | 2 | 2 | Prueba en tabla con cada estado de Etherfuse contra cada estado nuestro: ningún illegal_transition llega al cliente y todo resultado es una transición permitida por la base. | D1-05 |
| D1-08 | Consultar la orden y simular el depósito con fiat_received · se puede adelantar | Diego | 2 | 2 | Primera orden completada con hash en stellar.expert testnet, anotada en D1-evidencia.md (resultado de la semana 2); prueba de que otra app recibe 404. | D1-06, D1-07 |
| D1-09 | Webhook entrante de Etherfuse (JCS + HMAC-SHA256) · se puede adelantar | Diego | 2 | 6 | Pruebas: vectores de RFC 8785; firma inválida da 401; una firma hecha con el secreto como texto, sin decodificar, da 401; el mismo eventId se procesa una sola vez; un payload que dice completed cuando GET dice funded no completa la orden. En producción, un curl con firma inválida responde 401 (evidencia). | D1-05, D1-07, D3-02, P-06 |
| D1-10 | Sondeo de respaldo de órdenes abiertas · se puede adelantar | Diego | 2 | 1 | Prueba: una orden sin webhook pasa a completed con el sondeo; la tabla cron_runs (D3-02) registra cada corrida. | D1-05, D1-07, D3-02, D3-03a |
| D1-11 | Prueba de carrera de Idempotency-Key en Postgres real | Diego | 2 | 1 | El job «Database (Postgres real)» en verde con esta prueba; sin el UNIQUE(app_id, mode, key) la prueba falla. | D1-06, D3-06 |
| D1-12 | Eventos ramp.order.* con reintentos guardados · se puede adelantar | Diego | 3 | 6 | Pruebas: un receptor que falla dos veces con 500 y luego da 200 termina en succeeded con attempts=3; un receptor caído termina en dead; otra instancia retoma desde la base; @mongli-mou/sdk verifyWebhook valida un evento real. La bitácora de entregas de una orden queda en la evidencia. | D1-07, D3-02, D3-03a |
| D1-13 | Entregas como claimable balance en /reclamar · se puede adelantar | Diego | 3 | 3 | Una orden a una wallet sin trustline del USDC del catálogo termina en completed por el reclamo y se ve en /reclamar; las pruebas del proxy pasan. | D1-08 |
| D1-14 | Widget «Etherfuse sandbox · testnet» y trustline de USDC · se puede adelantar | Diego | 3 | 2 | verify_live.sh comprueba la etiqueta en /es/rampas y /en; capturas en es y en; las pruebas de i18n pasan. | D1-03, D1-06 |
| D1-15 | /evidencia: sección «Órdenes del sandbox de Etherfuse» · se puede adelantar | Diego | 3 | 2 | La página lista al menos 1 orden en la semana 3; el conteo coincide con el SQL publicado; verify_live.sh comprueba la sección. | D1-08, D3-02 |
| D1-16 | Corrida de las 20 o más órdenes del sandbox · se puede adelantar | Diego | 4 | 2 | Al menos 20 filas completadas en /evidencia, cada hash abre en stellar.expert testnet; conciliación 100 % de las completadas y 0 sin pareja (D3-08); el CSV coincide con la página. | D1-08, D1-09 para empezar; D1-15, D3-08 para cerrar |
| D1-17 | Quickstart y ejemplo de webhook · se puede adelantar | Diego | 4 | 3 | quickstart.test.ts corre los snippets contra mocks; alguien del equipo lo completa desde cero en una máquina limpia en 15 min o menos (tiempo anotado). | D1-06, D1-09, D1-12 |
| D1-18 | Sesiones con 2 desarrolladores externos | Los dos | 4 | 1 | 2 IDs de orden completadas en /evidencia y en el reporte (con consentimiento); issues de feedback abiertos. | D1-17, P-07 |
| D1-19 | Endurecimiento y revisión de seguridad de D1 · se puede adelantar | Diego | 4 | 2 | Pruebas de seguridad en verde; revisión aprobada por Edgar; 0 hallazgos altos abiertos. | D1-06, D1-09, D1-12, P-04 |
| D1-20 | Video de demo de 2 minutos · se puede adelantar | Diego | 4 | 2 | Duración de 2:15 o menos; revisado cuadro por cuadro sin secretos; enlace en el README y en el reporte. | D1-16, D1-17 |

## D2 · Passkey y patrocinador en @mongli-mou/sdk (35 h)

| ID | Tarea | Quién | Semana | Horas | Cómo se comprueba | Depende de |
|---|---|---|---|---|---|---|
| D2-01 | Face ID o huella reales y reconexión desde un segundo dispositivo sincronizado · se puede adelantar | Edgar | 1 | 3.5 | D2-evidencia.md muestra la misma dirección C en los dos dispositivos y el hash de un pago firmado desde el segundo, con fee_account igual a la cuenta patrocinadora en Horizon; las pruebas nuevas pasan en la CI. |  |
| D2-02 | Límites del patrocinador en la base de datos, con tope global de despliegues · se puede adelantar | Edgar | 2 | 6 | Prueba de carrera en Postgres: 50 llamadas simultáneas con límite 20 dan exactamente 20 permitidas en dos instancias simuladas; con la base caída, POST responde 503 sponsor_unavailable; GET /api/v1/sponsor muestra los límites que hay en sponsor_policy. | D3-02, D3-05 |
| D2-03 | Secreto propio para la cuenta patrocinadora · se puede adelantar | Edgar | 1 | 1.5 | Prueba: con la variable puesta, la dirección no depende de MONGLI_KEY_SECRET; con una semilla de mainnet responde 503; en producción GET /api/v1/sponsor sigue mostrando GBBZGAOT3P4FJCSGQ45N4YC556I46TYG7ZYGJOF2B3DHJQFRHPZ2XMQF. |  |
| D2-04 | App de ejemplo en Next.js · se puede adelantar | Edgar | 3 | 8 | `pnpm --dir examples/next-passkey install && pnpm --dir examples/next-passkey build` en verde en la CI; en local, crear una wallet y pagar 1 XLM deja dos transacciones con fee_account igual a la cuenta patrocinadora. | D2-07 |
| D2-05 | Prueba de los 15 minutos con una persona de fuera | Edgar | 4 | 2 | D2-evidencia.md registra 15 min o menos con la fecha y el hash del pago; si no se logró, lo dice con el tiempo real. | D2-04, D2-07 |
| D2-06 | Conteo de wallets y transacciones patrocinadas en /evidencia · se puede adelantar | Edgar | 2 | 4.5 | Pruebas con Horizon simulado (despliegue, transfer, transacción ajena, otro WASM, antes del sprint); /evidencia muestra «Wallets del sprint: N (equipo X · pilotos Y)» y «Transacciones patrocinadas: M», y cada número coincide con un conteo manual en stellar.expert de la cuenta patrocinadora. |  |
| D2-07 | Release con etiqueta de @mongli-mou/sdk y publicación en npm · se puede adelantar | Edgar | 3 | 3 | `npm view @mongli-mou/sdk version` da 0.2.0 (o mayor) con la marca de provenance en npmjs.com; el release existe en GitHub con sus notas; `npm i @mongli-mou/sdk smart-account-kit@0.11.1` en una carpeta vacía importa `@mongli-mou/sdk/passkey` sin errores. | t-npm (crear la organización `mongli-mou` en npm con 2FA) |
| D2-08 | 30 wallets y 30 transacciones patrocinadas en el sprint (5 o más de pilotos) | Los dos | 4 | 3 | Al 2 de febrero /evidencia muestra 30 wallets o más y 30 transacciones patrocinadas o más con fecha dentro del sprint, de ellas 5 wallets o más de pilotos, y cada una se puede abrir en stellar.expert. | D2-06 para el conteo en /evidencia; D2-04 solo para las hechas con la app de ejemplo |
| D2-09 | Docs del módulo de passkey y del patrocinador · se puede adelantar | Edgar | 4 | 2 | La página en vivo en /es y /en; tests/docs-en.test.ts en verde; cada error documentado existe en sponsor.ts. | D2-02, D2-07 |
| D2-10 | CI del SDK: paquete empacado y app de ejemplo · se puede adelantar | Edgar | 3 | 1.5 | Corrida en verde de la CI que muestra los pasos pack, install y build del ejemplo; si se rompe un export de passkey, la CI falla. | D2-04, D3-06 |

## D3 · Base de datos, conciliación, uptime y pilotos (35 h)

| ID | Tarea | Quién | Semana | Horas | Cómo se comprueba | Depende de |
|---|---|---|---|---|---|---|
| D3-01 | Proyecto de Supabase con el esquema 0001 aplicado (día 1) | Edgar | 1 | 1.5 | `supabase migration list` muestra 0001 aplicada en remoto (y 0002 cuando se encienden las sondas, D3-03b); captura del Security Advisor sin errores; `select rolname, rolbypassrls, rolcanlogin from pg_roles where rolname='mongli_api'` da (f, f). |  |
| D3-02 | Migración 0003: rol de login, rol del worker, funciones entre apps, conciliación y uso del patrocinador · se puede adelantar | Edgar | 1 | 3 | `node scripts/test-db.mjs` en verde con una prueba por función y por rol: mongli_api_login hereda mongli_api y no tiene BYPASSRLS; mongli_worker no puede escribir fuera de sus tablas; anon no ejecuta ninguna función; la API sigue sin leer órdenes de otra app. `supabase db push` aplica 0003 sin errores. | D3-03a (0002 va antes) |
| D3-03a | Escribir las sondas de 5 minutos, su tabla (0002) y la sonda del saldo del patrocinador | Edgar | antes | 2 | Prueba unitaria de probeSponsor con Horizon simulado (ok, bajo el piso y error); `node scripts/test-db.mjs` en verde con 0002; el SQL de los jobs y 0002 en un PR aprobado por los dos a más tardar el 3 de enero; GET /api/v1/status incluye el componente `sponsor`. |  |
| D3-03b | CAMINO CRÍTICO: encender las sondas el 4 de enero | Edgar | 1 | 1 | El 4 de enero queda registrada la primera corrida de los 3 destinos y no hay huecos en la primera hora (12 corridas por destino). Con 14 días completos, contados desde el día siguiente al arranque, cada día tiene al menos el 95 % de las 288 corridas esperadas por destino. | D3-01, D3-03a |
| D3-04 | Historial de 14 días en /estado · se puede adelantar | Edgar | 2 | 2.5 | `curl https://mongli-mou.vercel.app/api/v1/status/history?days=14` devuelve 14 días con sus porcentajes; /estado muestra 14 barras o más al 2 de febrero; prueba con datos fijos que una corrida faltante cuenta como «sin dato» y no como arriba. | D3-03b, D3-05 |
| D3-05 | Conexión de mínimo privilegio desde Vercel y revisión de permisos · se puede adelantar | Edgar | 1 | 3 | `node scripts/check-db-privileges.mjs` con DATABASE_URL de mongli_api_login imprime todas las comprobaciones en OK; `grep -r service_role src/` no da nada; prueba de que withAppContext usa set_config local (el valor no sobrevive a la transacción). | D3-02 |
| D3-06 | Pruebas de base de datos en la CI contra Postgres real, con prueba de carrera · se puede adelantar | Edgar | 1 | 4.5 | Enlace a una corrida en verde de la CI en GitHub con «40+ pruebas en Postgres 17» y «carrera: 50/50» en cada escenario; si se quita el FOR UPDATE de la revisión de saldo en una rama, la prueba de carrera falla. | D3-02 |
| D3-07 | Asientos contables por orden con suma cero por activo · se puede adelantar | Los dos | 2 | 4 | Prueba: una orden completa deja 2 transacciones del ledger en `posted`, y suma-cero.sql da 0 filas; repetir el evento devuelve el mismo id; /evidencia muestra «Asientos sin cuadrar: 0» con enlace al SQL en GitHub. | D3-02, D3-05 |
| D3-08a | Conciliar una orden por su hash (versión mínima) · se puede adelantar | Edgar | 2 | 1.5 | Pruebas con Horizon simulado para una orden que coincide y otra con distinto monto; la salida con la primera orden completada queda en docs/sprint/D1-evidencia.md. | D1-08, D3-02, D3-05 |
| D3-08 | Conciliación de cada orden del sprint contra Horizon, con el SQL publicado · se puede adelantar | Edgar | 3 | 3.5 | Pruebas con Horizon simulado para cada tipo de error (otro monto, otro emisor, hash inexistente, sin hash, fee bump ajeno), para una entrega por claimable balance ya reclamada y para una orden vencida, que no baja el porcentaje pero sí aparece en su lista; la ruta sin el Bearer correcto responde 401; la última corrida, del 2 de febrero, da 100 % de las completadas conciliadas y 0 sin pareja, visible en /evidencia y por `psql -f supabase/sql/conciliacion.sql`. | D3-02, D3-05, D3-07, D3-08a |
| D3-09 | Llaves de API de prueba persistentes y revocables · se puede adelantar | Edgar | 1 | 4 | Prueba: crear la llave, usarla (200), revocarla y volver a usarla da 401 api_key_revoked en 30 s o menos; en api_keys no aparece la llave en claro (solo su hash de 32 bytes); revocar dos veces da 409; la llave sobrevive a un nuevo despliegue de Vercel. | D3-02, D3-05 |
| D3-10 | Revisión de fugas en la infraestructura (base, secretos, conexiones) · se puede adelantar | Edgar | 2 | 1.5 | Documento con cada punto en OK o con su arreglo enlazado; paso de gitleaks en verde en la CI; las conexiones activas durante la carga quedan bajo el límite del pooler gratuito. | D3-04, D3-05, D3-06 |
| D3-11 | 5 sesiones de piloto documentadas · se puede adelantar | Los dos | 3 | 5 | RESUMEN.md con 5 sesiones fechadas entre el 4 de enero y el 2 de febrero; cada wallet de wallets.json existe en stellar.expert y fue desplegada por el patrocinador. | P-07, D3-09; D2-04 solo para las sesiones con la app de ejemplo |

## Cierre

| ID | Tarea | Quién | Semana | Horas | Cómo se comprueba | Depende de |
|---|---|---|---|---|---|---|
| C-01 | Reporte de cierre, /evidencia completa y formulario de BAF · se puede adelantar | Los dos | 4 | 3 | Cada cifra del reporte se reproduce con el script o con el SQL o enlace que cita; verify_live.sh pasa en producción; reporte publicado el 2-feb; formulario enviado por una persona del equipo cuando BAF lo abra. | D1-16, D1-18, D1-20, D2-05, D2-08, D3-04, D3-08, D3-11 |

## Coordinación entre D1 y D3

- **Orden de las migraciones**, un archivo por tarea porque una migración aplicada no se edita (CONTRIBUTING.md):
  1. `0002_uptime.sql` (D3-03a, antes del sprint): solo `uptime_probes` y su vista `uptime_daily`.
  2. `0003_operacion.sql` (D3-02, semana 1): rol de login, rol `mongli_worker`, funciones entre apps, `cron_runs`, conciliación y uso del patrocinador.
  3. `0004_etherfuse.sql` (D1-05, semana 1): webhooks entrantes, lo propio del proveedor y el emisor del activo (`crypto_asset_issuer`). Es la única que toca las columnas del activo.
  4. `0005_…sql` (D1-05, Diego): reservada el 28-dic. Diego separa las órdenes (0004) de los avisos entrantes de Etherfuse, `inbound_webhooks` (0005).

  **Actualización del 28-dic-2026:** los números 0004 a 0006 ya están tomados: `0004_ramp_test_orders.sql`, `0005_etherfuse_events.sql` y `0006_order_notifications.sql` guardan las órdenes de MXN a USDC, los avisos de Etherfuse y los avisos a las apps. Ninguna está aplicada en Supabase. Lo que falte de D1-05 va en la 0007, y la 0003, que ya está en `main`, se aplica antes que la 0004.
- **Los jobs no son una migración.** `pg_cron` y `pg_net` no existen en PGlite, y `scripts/test-db.mjs` aplica todos los `.sql` de `supabase/migrations/`, así que romperían la CI. Van en `supabase/jobs/cron.sql`, aplicado a mano en Supabase.
- **Permisos entre apps.** Con el RLS de 0001, `mongli_api` solo ve la app del contexto y no puede insertar en `apps`. Lo que cruza apps va por funciones `SECURITY DEFINER` estrechas (`mongli_auth_key`, `mongli_issue_key`, `mongli_order_by_provider_ref`, `mongli_pending_orders_count`, `mongli_open_orders`) o por el rol `mongli_worker`. Nunca con `service_role`.
- `src/lib/server/db.ts` (D3-05) es la base de las órdenes guardadas de D1 (D1-06): va primero, el día 1 o 2. Las llaves persistentes (D3-09) van en la misma semana, como pide el SOW.
- El scheduler (pg_cron en Supabase, D3-03a) lo usan las sondas de uptime, los reintentos de webhooks (D1-12) y el sondeo de respaldo de Etherfuse (D1-10).

## Riesgos

| Riesgo | Cómo lo bajamos |
|---|---|
| El KYB del sandbox sigue pendiente (Etherfuse lo revisa a mano y está de fiestas): sin llave no hay cotización en la semana 1. | Todo el código (D1-01 a D1-15) se escribe contra fixtures y mocks; seguimiento con soporte el 4-ene y escalar el 8-ene. Si no llega, el checkpoint 1 se reporta tal cual, sin simular órdenes de Etherfuse. |
| Etherfuse apaga la v1 el 17-ene-2027, a mitad del sprint; el código y los ejemplos de la comunidad (Regional Starter Pack) usan rutas /ramp/ de v1. | Solo v2 desde el primer commit; una prueba revisa que etherfuse.ts no tenga '/ramp/'; contrato fijado a openapi-v2 2.0.0 con fixtures que citan cada operación. |
| D1 depende de que D3 tenga la base lista. Si Supabase, db.ts o las llaves persistentes llegan tarde, no se pueden guardar órdenes ni cumplir Idempotency-Key ni webhooks. | D3-01, D3-02, D3-05 y D3-09 son lo primero de la semana 1; db.ts y las migraciones 0002 y 0003 se pueden probar antes en PGlite; el dueño de D3 se decide antes del 4-ene (propuesta: Edgar). |
| El esquema 0001 acepta USDC, pero no guarda su emisor ni conoce etherfuse_sandbox, no tiene inbound_webhooks y webhook_endpoints exige Vault. | La migración 0004 (D1-05) en la semana 1 con al menos 9 pruebas nuevas en test-db.mjs, antes de la primera orden guardada. |
| Una orden creada en Etherfuse cuya respuesta se pierde no se puede recuperar: la guarda de la 0001 no deja avanzar una fila con la cotización vencida (2 minutos). | La 0004 cambia esa guarda solo para `etherfuse_sandbox` y con los datos de la orden ya creada; se reintenta con el mismo `quoteId`. Regla y prueba en la decisión 3 de [D1-decisiones.md](D1-decisiones.md). |
| Abuso y bloqueo («grifos»): con una sola CLABE nuestra, cualquiera puede dejar órdenes pendientes en cada monto (409 pending-order-same-amount) o hacernos registrar wallets que v2 no deja borrar. | Órdenes etherfuse_sandbox solo con sk_test; topes en la base (3 pendientes por app, 20 globales, cuentas de pago por app); las vencidas las cancela Etherfuse al pasar su plazo de unos 25 minutos; pruebas en D1-19. |
| Los límites del patrocinador (`takeRateLimit` en sponsor.ts) y los de la rampa por IP viven en la memoria de cada instancia de Vercel; una instancia nueva reinicia el cupo y el XLM del patrocinador se puede vaciar. | Pasar los contadores a Postgres (D2-02). Mientras tanto, el patrocinador no envía si quedaría bajo su piso de 20 XLM y se recarga con Friendbot bajo 1,000. vigilancia.yml revisa ese saldo, pero GitHub la corre cada varias horas (promedio de 5.8 h, hueco de hasta 9.7 h en una semana): no sirve como alarma. El aviso frecuente llega con las sondas de 5 min (D3-03b). |
| El cron de Vercel Hobby corre una vez al día: los reintentos guardados, el sondeo de respaldo y las sondas de 5 min no funcionarían. | Scheduler externo (pg_cron + pg_net de Supabase, en `supabase/jobs/cron.sql`) con CRON_SECRET; `cron_runs` (D3-02) comprueba la frecuencia. GitHub Actions no sirve para esto: se salta corridas. |
| Los topes KYC hipotéticos de la base (nivel 1: 5,000 MXN al día) frenan la corrida de 20 órdenes de hasta 500 MXN. | Repartir la corrida en 2 días o más o usar un cliente de prueba de nivel 2; documentar que los topes son hipótesis de producto. |
| Si una wallet no tiene trustline del USDC del catálogo, Etherfuse entrega un claimable balance y el hash final es el del reclamo, no el de su entrega. | La wallet del widget crea la trustline (D1-14); las órdenes de evidencia van a wallets con trustline; /reclamar lo explica tal cual. D3-08 concilia estas entregas por el claimable balance y sus dos transacciones. |
| Una orden abandonada o vencida haría imposible el 100 % de conciliación si contara como sin pareja. | Regla propuesta en D3-08: el 100 % se mide sobre las órdenes completadas y las demás se publican aparte con su número. **Por confirmar con BAF** por escrito, a más tardar en el checkpoint 1. |
| El SOW nombra una persona de prueba de KYC y D1-decisiones.md decía que no se usaría. | Crearla una vez en D1-02 (propuesta; se decide en P-02) o pedir a BAF por escrito que acepte trabajar solo con la organización propia. |
| Error típico al verificar la firma: usar el secreto como texto, sin decodificarlo, o firmar el cuerpo crudo en lugar del JSON canonizado (JCS). En Node, `base64` y `base64url` dan la misma llave. | Prueba explícita de los dos errores en D1-09 y vectores de RFC 8785. |
| Supabase gratis pausa el proyecto tras 7 días sin actividad y no tiene PITR. | Las sondas de uptime tocan la base cada 5 min; respaldo con pg_dump antes del cierre. |
| El trabajo antes del 4-ene no se cobra y la evidencia (órdenes, wallets) solo cuenta dentro del sprint. | Marcar la preparación como «no cobrable», igual que se hizo con D2; las métricas se miden desde el 4-ene; las horas cobradas se reparten en las semanas 1 a 4. |
| Fugas de secretos al grabar el video, al compartir pantalla o en logs. | Revisar el video cuadro por cuadro, llaves redactadas en logs (prueba en D1-19), push protection de GitHub (P-03) y rotar en el proveedor si algo se filtra. |
| Los desarrolladores externos y los pilotos dependen de otras personas y pueden fallar en la semana 4. | Conseguirlos desde ya (P-07), agendar a más tardar el 29-ene y tener 2 de reserva. |
| Las sondas arrancan tarde o el programador se salta corridas, y no se juntan 14 días en /estado | pg_cron dentro de Supabase desde el 4 de enero (D3-03b), no la Action de GitHub (se atrasa o se salta) ni el cron de Vercel Hobby (una vez al día). Lo más tarde posible es el 18 de enero, para tener 14 días completos al 1 de febrero. Las corridas faltantes se muestran como «sin dato». Conviene crear el proyecto de Supabase antes del 4 de enero para tener margen, aunque esas horas no se cobran. |
| Si Supabase se atrasa en la semana 1, se atrasan las órdenes guardadas de D1, los asientos, las 20 órdenes y la conciliación (camino crítico compartido) | D3-01, D3-02 y D3-05 el día 1 o 2; adelantar 0002, 0003, db.ts y la CI con Postgres antes del 4 de enero (can_start_now). El emisor del activo va solo en 0004 (D1-05, Diego), en la semana 1. |
| Agotar los fondos del patrocinador: los límites están en memoria de cada instancia de Vercel y el límite por wallet no frena los despliegues (cada despliegue es una wallet nueva) | D2-02: límites atómicos en Postgres, tope global de despliegues por día y 503 si la base no responde. D3-03a: sonda del saldo del patrocinador en /api/v1/status. vigilancia.yml ya falla si baja de 1,000 XLM, con los retrasos de GitHub. |
| Bloquear a todas las apps gastando los topes globales: sponsor:global (1000/día) vive en la memoria de cada instancia y a 30/h por IP dos IPv4 lo agotan en un día; los topes globales de pagos y saldos (150/h) y de la rampa (80/h) se cuentan en Horizon, pero las llaves son anónimas (5/h por IP) y cada IP puede hacer 40 movimientos por hora, así que unas 4 IPs bastan | D2-02 para el patrocinador (límites atómicos en Postgres). En D3, cupos por app o por cuenta verificada para pagos, saldos y rampa, guardados en la base. Mientras tanto, /seguridad dice que estos topes se pueden agotar. |
| Rotar MONGLI_KEY_SECRET (por ejemplo, tras una fuga) cambia la dirección del patrocinador y rompe la evidencia de D2, además de invalidar las llaves sk_test_ y los tokens de órdenes | D2-03: MONGLI_SPONSOR_SECRET propio con la semilla actual; procedimiento de rotación en docs/seguridad/rotacion-secretos.md; llaves persistentes en la base (D3-09). |
| Agotar las conexiones de Postgres por las funciones serverless de Vercel | Pooler de Supavisor en modo transacción (6543), max:1, prepare:false, set_config local por transacción; prueba de carga en D3-10 vigilando pg_stat_activity. |
| Tabla nueva expuesta por PostgREST, o llave service_role usada en la API | Prueba automática que recorre todos los permisos de anon y authenticated (D3-02); la API solo usa mongli_api_login; revisar que service_role no exista en Vercel; Security Advisor (D3-01, D3-10). |
| Un reinicio de la testnet de Stellar borra la historia y los enlaces de stellar.expert de la evidencia | Copia del JSON de Horizon en recon_items (D3-08) y copia diaria del conteo de D2 (D2-06); el reporte de cierre lista todos los hashes con su fecha. |
| La reconexión desde otro dispositivo depende del indexador de terceros (Mercury) y del rpId del dominio | Probar en producción (rpId mongli-mou.vercel.app) en dos días distintos (D2-01); documentar la dependencia; plan B: guardar en la base la relación credentialId → dirección C. |
| Inflar los conteos con wallets creadas por script, o publicar datos de pilotos sin permiso | Las wallets de script se reportan aparte (D2-06, D2-08); wallets.json solo con alias y consentimiento; si una meta no se alcanza, el reporte lo dice. |
| Los pilotos y las personas de fuera no llegan a tiempo | Buscarlos desde ya (P-07); agendar las 5 sesiones en las semanas 3 y 4 con reserva; la misma sesión sirve para las wallets de pilotos (D2), la sesión documentada (D3) y la prueba de los 15 minutos. |
| Pasarse de las 35 h de D3 y de D2 (Edgar tiene 58 h, Diego 54 h y los dos 16 h en común; la semana 1 de Edgar es la más cargada, con 22 h) | Adelantar lo marcado can_start_now (no se cobra, pero quita riesgo); recortar primero lo opcional (Action de respaldo de las sondas, cron diario de Vercel). |

## Decisiones que faltan (Edgar y Diego)

Varias ya tienen propuesta en [D1-decisiones.md](D1-decisiones.md). Se marcan cuando los dos la aprueben (P-02).

- [ ] **Por confirmar con BAF, por escrito:** (a) que el 100 % de conciliación se mida sobre las órdenes completadas, con las demás publicadas aparte; (b) el día de los dos checkpoints cuando llegue el pago; (c) cuándo se abre el formulario de cierre; (d) solo si se decide no crear la persona de prueba de KYC, que lo acepten.
- [ ] ¿Se crea la persona de prueba de KYC del SOW en D1-02 (propuesta) o se pide a BAF trabajar sin ella? Se decide en P-02.
- [ ] ¿Quién lleva D3? Propuesta: Edgar (escribió el esquema y D2 quedó adelantado), con Diego en la conciliación.
- [ ] ¿Se confirma la opción A (seguir con POST /api/v1/ramp/orders, provider "etherfuse_sandbox" y self_test explícito) y que las órdenes de Etherfuse pidan sk_test? ¿Cómo crea órdenes el widget del sitio sin la llave del usuario (app interna en el servidor)?
- [ ] Secreto de los webhooks salientes: ¿seguir con el whsec derivado del secreto del servidor (no se rota por separado) o usar Supabase Vault como pide el esquema 0001?
- [ ] Scheduler: propuesta, pg_cron + pg_net de Supabase (GitHub Actions se salta corridas). Afecta los reintentos, el sondeo de respaldo y las sondas de uptime.
- [ ] ¿Con qué nivel KYC de prueba se crean los clientes del sandbox (1 o 2) y a qué app quedan ligados los desarrolladores externos?
- [ ] Por confirmar con la llave: los límites de peticiones del sandbox y lo que lista la sección 5 de [D1-decisiones.md](D1-decisiones.md). El encabezado de autenticación (la llave, sin `Bearer`) y la cuenta que firma el fee bump ya salieron de la documentación.
- [ ] ¿Las llaves sk_test_ firmadas de hoy siguen sirviendo junto a las persistentes (mm_test_ en la base) o se migran todas?
- [ ] ¿En qué cuenta personal del equipo se publica el video (YouTube sin listar, Loom…)?
- [ ] ¿Cómo se lleva la cuenta de horas de lo que se adelante antes del 4-ene, que no se cobra?
- [ ] ¿Se crea el proyecto de Supabase (cuenta personal del equipo) antes del 4 de enero para encender las sondas con margen, sabiendo que esas horas no se cobran?
- [ ] Llaves persistentes: ¿se conserva el formato sk_test_ público o se pasa al prefijo mm_test_ que exige api_keys en 0001? ¿Las llaves sin estado se aceptan hasta que venzan o se cortan en una fecha?
- [ ] ¿El uptime se mide sobre nuestra API (status, sponsor y portada), como se propone, o también sobre Horizon y el resto de las dependencias que ya muestra /estado?
- [ ] ¿Desde qué hora se cuenta el inicio del sprint para D2: 2027-01-04 00:00 de CDMX (06:00 UTC) o en UTC?
- [ ] ¿A BAF le basta identificar las wallets de pilotos con una lista con consentimiento (docs/pilotos/wallets.json)?
- [ ] ¿El patrocinador debe fallar cerrado (503) si la base no responde, como se propone?
- [ ] ¿La conciliación se dispara con pg_cron y pg_net (secreto en Vault) o basta el cron diario de Vercel más una corrida manual al cierre?
- [ ] ¿Qué imagen de Postgres usa la CI: postgres:17 o supabase/postgres con la versión exacta del proyecto?

