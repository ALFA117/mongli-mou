# Plan maestro: integraciones, pruebas, ataques y entrega

> 25-dic-2026. Todo en la testnet de Stellar, con fondos de prueba. Este documento junta lo que ya se probó, cómo repetirlo y qué falta para entregar. El detalle por tarea, horas y responsable está en [PLAN-SPRINT.md](PLAN-SPRINT.md); el tablero vivo, en [mongli-equipo.vercel.app](https://mongli-equipo.vercel.app).

## En una página

| Pregunta | Respuesta al 25-dic |
|---|---|
| ¿Se pudo robar, duplicar o crear dinero? | No. En carreras de hasta 40 peticiones a la vez sobre dos servidores, la red mostró siempre un solo movimiento y el saldo de la tesorería cuadró al stroop |
| ¿Qué se encontró? | 45 hallazgos: 1 alto, 17 medios, 22 bajos y 5 informativos, según quien los encontró. Una revisión aparte repitió 40 de ellos: confirmó 39, bajó de gravedad varios y no pudo comprobar uno (`DAT-07`) |
| ¿El más grave? | En `/wallets`, si se perdía la respuesta de un pago, «Reintentar» lo pagaba otra vez. Corregido y repetido en testnet: un solo pago |
| ¿Qué queda abierto? | Lo que necesita la base de datos (límites compartidos, llaves revocables) y lo que necesita personas. Está en [Lo que queda abierto](#lo-que-queda-abierto) |
| ¿Ya se puede entregar? | No: los entregables del SOW empiezan el 4 de enero. Está lista la preparación: plan, plantillas, pruebas y herramientas |

## 1. Integraciones

| Integración | Hoy | Falta | Si se cae | Tarea |
|---|---|---|---|---|
| Stellar Horizon (testnet) | Pagos, saldos reclamables, evidencia | Copia propia de la evidencia | 503 con `Retry-After`; nunca se paga a ciegas | D3-08 |
| Soroban RPC + smart-account-kit 0.11.1 | Wallets con passkey y patrocinador | Probar Face ID y huella reales en dos dispositivos | La pantalla dice qué falló y, si el pago pudo salir, revisa la red antes de permitir otro | D2-01 |
| Friendbot | Fondos de prueba | Nada | 503 `treasury_low` o aviso en pantalla | — |
| Tipo de cambio (dos fuentes) | Cotización con el valor del día | Nada | Usa el último valor conocido y dice su edad | — |
| Etherfuse v2 (sandbox) | Cliente, órdenes de MXN a USDC guardadas en la base y webhook entrante, con sus pruebas; solo corre en local | Publicarlo: base, llaves en Vercel y suscripción de webhooks | Se reporta tal cual; no se simulan órdenes de Etherfuse | P-01, D1-01 a D1-16 |
| Supabase (Postgres) | Esquema probado en memoria, **sin conectar** | Crear el proyecto, permisos y conexión | La API debe fallar cerrada (503) | D3-01 a D3-07 |
| npm (`@mongli-mou/sdk`) | Paquete que se arma e importa en la CI, **sin publicar** | Organización con 2FA y etiqueta de versión | Se instala desde el repo | t-npm, D2-07 |
| Vercel y GitHub | Sitio, tablero, CI y vigilancia | Encender las sondas cada 5 minutos: ya están escritas, falta aprobarlas y aplicarlas en Supabase | Se puede regresar a la versión anterior | D3-03b |

**Orden recomendado:** Supabase → llaves persistentes → límites compartidos → Etherfuse → conciliación → pilotos. D1 depende de que D3 tenga la base lista.

## 2. Infraestructura del código

| Pieza | Dónde | Estado |
|---|---|---|
| Rutas de la API (28 archivos) | `src/app/api/v1` | Validan entrada, límite de tasa y origen; un error 5xx deja una línea JSON con su `X-Request-Id` |
| Dinero | `src/lib/server/payments.ts`, `settlement.ts` | Cola por proceso + cuenta marcador en la red: la red misma impide el pago doble |
| Patrocinador | `src/lib/server/sponsor.ts` | Solo firma la operación permitida; tope por wallet, IP y día |
| SDK | `packages/mongli-js` | Tipos, reintentos seguros y verificación de webhooks |
| Base de datos | `supabase/migrations/` (0001, 0002 y 0004 a 0006) y `supabase/jobs/cron.sql` | 59 pruebas en memoria; nada está aplicado en ningún lado |
| CI | `.github/workflows/ci.yml` | Auditoría de dependencias, tipos, lint, pruebas, base, paquete del SDK y compilación |

**Reglas para cada cambio:** rama propia, prueba que falle sin el arreglo, CI en verde, aprobación de la otra persona y despliegue desde `main`. Nada de secretos en el repo ni en capturas.

## 3. Matriz de pruebas

| Tipo | Qué cubre | Comando | Resultado del 25-dic |
|---|---|---|---|
| Unidad y API | Lógica, rutas, SDK, mensajes en dos idiomas | `pnpm exec tsx --test tests/*.test.ts` | 764 pruebas el 25-dic-2026: 760 pasan, 0 fallan y 4 se saltan (comparan con el OpenAPI de Etherfuse; pasan con `ETHERFUSE_OPENAPI=descargar`) |
| Base de datos | Permisos, saldo cero, estados, idempotencia, historial de sondas y sus jobs | `node scripts/test-db.mjs` | 53 de 53 |
| Tipos, lint, compilación | Todo el repo y el SDK | `pnpm exec tsc --noEmit`, `pnpm exec eslint .`, `pnpm build` | Limpio |
| Dependencias | Vulnerabilidades altas o críticas | `pnpm audit --prod --audit-level=high` | 0 |
| Casos de uso | Los [20 casos](../CASOS-DE-USO.md) con red real | `node scripts/casos-de-uso.mjs` | 20 de 20 |
| Ataques | 16 familias, solo contra tu computadora | `node scripts/ataques.mjs` | 16 de 16 detenidos |
| Passkey de punta a punta | Crear, fondear y pagar | `pnpm exec tsx scripts/passkey-sponsor-e2e.mts 1` | Pasa, con hashes en testnet |
| Reclamar con la extensión | Fondear, trustline, firmar y cobrar en `/reclamar`, con red o cuenta equivocada y respuesta perdida | `pnpm exec tsx tests/reclamar-freighter.e2e.ts` (servidor local y navegador; ver el encabezado del archivo) | Reclamo de XLM comprobado en testnet con la extensión **simulada**. Falta la extensión real |
| Producción | 28 revisiones de solo lectura | `bash docs/instawards/build/verify_live.sh` | Se corre después de cada despliegue |

**Cuándo correr cada una:** unidad, base, tipos, lint, dependencias y compilación en cada PR (las corre la CI). Casos de uso, ataques, passkey y reclamar antes de cada despliegue que toque dinero, llaves o wallets. Producción después de cada despliegue.

## 4. Pruebas de usuario

Se recorrió el sitio con un navegador automático, en celular (320, 360 y 390 px) y escritorio, haciendo el papel de seis personas. **No sustituye a personas reales:** esas sesiones son D3-11, con [guion](../pilotos/GUION.md), [ficha](../pilotos/FICHA.md) y [consentimiento](../pilotos/CONSENTIMIENTO.md) listos.

| Persona | Qué intenta | Qué se rompió | Hoy |
|---|---|---|---|
| Quien deposita desde el celular | Cotizar, crear orden y recibir | Recargar perdía la orden; el recibo se cortaba en pantallas chicas | La orden se retoma; el recibo cabe a 320 px |
| Quien escribe «50,50» | Pagar cincuenta pesos con cincuenta | Se leía como 5,050 en la rampa | Pide usar punto; con miles muestra el monto entendido |
| Quien paga con mala señal | Mandar XLM con su passkey | Se perdía la respuesta y «Reintentar» pagaba doble | Revisa la red y solo deja pagar otra vez cuando es seguro |
| Quien recarga a media creación | Terminar su wallet | Quedaba una passkey huérfana | «Terminar de crear tu wallet» |
| Quien usa lector de pantalla | Seguir el avance del pago | No se anunciaba el resultado | Cada estado se anuncia; axe sin violaciones en 5 rutas |
| Quien recibe un enlace en español | Reclamar un saldo | El enlace abría en inglés | La API da también `claimPageEs` |

### Guion para personas reales (30 a 45 min)

1. Sin ayuda: «deposita 200 pesos de prueba y dime cuánto recibiste».
2. «Crea una wallet y manda 5 XLM a esta dirección».
3. «Pon el celular en modo avión justo después de firmar. ¿Qué entiendes? ¿Pagarías otra vez?»
4. «Abre este enlace y dime cuánto dinero es y hasta cuándo lo puedes cobrar».
5. Desarrolladores: del inicio rápido a un pago propio, con reloj. Meta: menos de 15 minutos.

Se anota dónde se detuvo, qué dijo y si terminó sin ayuda. Un caso pasa si 4 de 5 personas lo terminan solas.

## 5. Ataques

### Escenarios y resultado

| Objetivo del atacante | Qué se intentó | Resultado |
|---|---|---|
| Cobrar dos veces | La misma llave de idempotencia 40 veces a la vez en dos servidores; reinicio a la mitad; cortar y reintentar en el otro | Un solo movimiento en la red, siempre |
| Vaciar la tesorería | Montos negativos, `NaN`, `1e999`, 5,000 dígitos, activo falso, destino = nuestra cuenta, inyectar el monto a recibir | Todo rechazado |
| Vaciar al patrocinador | 35 intentos: transacciones ajenas, firmas alteradas, operaciones extra, saltar topes | Ninguno pasó |
| Entrar como otra app | Llaves con la app cambiada, firma de otra llave, `pk_test` usada como secreta, leer pagos ajenos | 401, 403 o 404 |
| Usar nuestro servidor contra otros (SSRF) | 96 URL internas, disfrazadas o con redirección | Todas bloqueadas |
| Repetir un webhook viejo | Tolerancia `NaN` o infinita en el SDK | **Pasó.** Corregido |
| Tirar el servidor | 390 cuerpos rotos, encabezados gigantes, expresiones lentas, rutas con `%` roto | Solo las rutas con `%` roto daban 500. Corregido |
| Confundir a la persona | Perder la respuesta de un pago | **Pagaba doble al reintentar.** Corregido |
| Alterar la base | 92 intentos con el rol de la API | 9 defectos del esquema; ninguno afecta a producción, porque la base no está conectada. 8 se cambiaron en la migración y `DAT-03` (funciones que faltan) va en D3-02. El arreglo de `DAT-07` está escrito, pero su carrera solo se puede probar en D3-06 |

### Cómo atacar tu propia copia

```bash
pnpm build && TRUST_PROXY=1 pnpm start -p 3017     # tu computadora, con tus llaves de testnet
node scripts/ataques.mjs                           # 16 ataques, menos de un minuto
```

El guion **se niega a correr contra un servidor remoto**. Reglas: nunca atacar producción ni servicios de terceros (Horizon, Friendbot, Etherfuse, Vercel); no agotar los topes de la red pública; borrar las llaves de prueba al terminar.

### Ataques que faltan y cuándo

| Ataque | Por qué no se hizo | Cuándo |
|---|---|---|
| Firma falsa y repetida del webhook de Etherfuse | No existe todavía | D1-09 |
| Una sola CLABE con órdenes pendientes en cada monto | Necesita el sandbox | D1-19 |
| Carreras con dos conexiones reales a Postgres | Las pruebas usan una base en memoria de una conexión | D3-06 |
| Límites entre instancias de Vercel | Viven en la memoria de cada una | D2-02 |
| Agotar los topes globales por hora | Cargaría Horizon público | D3-10, con servidor simulado |
| Revisión por alguien externo | Hace falta una persona | Antes de cualquier uso con dinero real |

## 6. Hallazgos de esta ronda

| Grupo | Hallazgos | Corregidos | Qué cambió |
|---|---|---|---|
| Pagos (`DIN`) | 3 | 3 | Dos servidores que firman a la vez: antes 35 s y error 502; ahora 16 s y los dos pagos salen. El `webhook-id` ya no cambia si se avisa dos veces |
| Pantallas (`USU`) | 10 | 10 | Pago perdido, comas, recarga, recibos, menú a 320 px, accesibilidad |
| Integración (`INT`) y API (`HTT`, `LLA`) | 15 | 14 | `X-Request-Id`, errores claros, paquete del SDK probado en la CI. `HTT-03` solo pasa en local: Vercel responde 405 |
| Base y plan (`DAT`) | 17 | 13 | Permisos por columna, auditoría, plantillas, fechas y regla de conciliación. En parte: `DAT-02`, `DAT-07` y `DAT-15`. Pendiente: `DAT-03`, con su tarea (D3-02) |

`DAT-02` se corrigió a medias: una orden vencida ya no se convierte, pero convertir órdenes viejas antes de crear nuevas todavía puede rebasar el tope diario de la base. Es una decisión de producto para P-02 y no afecta a nadie hoy, porque la base no está conectada.

## 7. Preparativos de la entrega

| Entregable | Meta del SOW | Evidencia | Preparado |
|---|---|---|---|
| **D1** · USD 2,200 | 20 órdenes del sandbox con hash y 2 desarrolladores externos | [D1-evidencia.md](D1-evidencia.md) | Tipos y ejemplos de la v2, plantilla y borrador de decisiones por aprobar. Falta la llave del sandbox |
| **D2** · USD 1,400 | 30 wallets, 30 transacciones patrocinadas, app de ejemplo y versión publicada | [D2-evidencia.md](D2-evidencia.md) | Módulo y patrocinador en producción. Falta publicar y la app de ejemplo |
| **D3** · USD 1,400 | Base conectada, 100 % de conciliación, 14 días de uptime y 5 pilotos | [D3-uptime.md](D3-uptime.md), [RESUMEN.md](../pilotos/RESUMEN.md) | Esquema y sondas probados en memoria, sin aplicar; guion, fichas e invitación |
| **Cierre** | Reporte y formulario | [CIERRE.md](CIERRE.md) | Plantilla con fechas, agendas de los [checkpoints](CHECKPOINTS.md) y script que cuenta wallets y transacciones patrocinadas |

### Lista antes del 4 de enero

- [ ] Llave del sandbox de Etherfuse (P-01, Diego)
- [ ] Organización `mongli-mou` en npm con 2FA (t-npm, Diego)
- [ ] 2FA en todas las cuentas del proyecto y variables de Vercel revisadas por entorno (P-03). El escaneo de secretos ya está: 0 en el historial
- [ ] Nombres de 2 desarrolladores externos y 5 pilotos, con 2 de reserva (P-07)
- [ ] Aprobar entre los dos el borrador de [D1-decisiones.md](D1-decisiones.md) (P-02)
- [ ] Aprobar entre los dos la migración 0002 y los jobs de las sondas, antes del 3 de enero (D3-03a)
- [ ] Preguntas a BAF por escrito: regla del 100 %, saldos reclamables, días de los checkpoints y apertura del formulario. **Mandadas el 28-dic; falta la respuesta** (BAF regresa el 4 de enero)

### Lista para cada despliegue

1. CI en verde y aprobación.
2. Casos de uso y ataques en local si el cambio toca dinero, llaves o wallets.
3. Desplegar desde `main`.
4. `verify_live.sh` contra producción.
5. Si algo falla, regresar a la versión anterior en Vercel y anotar qué pasó.

### Se puede entregar cuando

- Las cifras del SOW se cumplen y cada una tiene un enlace que cualquiera puede abrir.
- Los 16 ataques, los 20 casos de uso y la suite pasan sobre la versión publicada.
- No queda ningún hallazgo alto o medio sin dueño ni fecha.
- El reporte dice también lo que no se logró.

## Lo que queda abierto

| Pendiente | Riesgo hoy | Quién | Tarea |
|---|---|---|---|
| Los límites viven en la memoria de cada instancia | Se pueden rebasar cambiando de instancia; son fondos de prueba | Edgar | D2-02 |
| Las llaves `sk_test` no se pueden revocar | Duran 30 días y solo mueven fondos de prueba | Edgar | D3-09 |
| Secreto propio para el patrocinador | Rotar el secreto del servidor cambia su cuenta | Edgar | D2-03 |
| Face ID, huella y lector de pantalla reales; Safari en un iPhone | Solo se probó con un autenticador virtual en Chromium | Edgar | D2-01 |
| Reclamar con la extensión Freighter (Varial) real | Solo se probó con la extensión simulada; están los pasos a mano como respaldo | Por asignar | Sin tarea todavía |
| Permisos que pg_net da sobre sus tablas | Quien pudiera correr SQL como la API podría falsear mediciones. Hoy no aplica: la base no está conectada | Edgar | D3-03b |
| Texto de consentimiento y aviso de privacidad | No los ha revisado un abogado | Los dos | D3-11 |
