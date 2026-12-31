# D1 · Decisiones para la rampa con el sandbox de Etherfuse (SOW de 20 órdenes)

> Nota de preparación del sprint (**no cobrable**: lectura de documentación y diseño). Reescrita el 25-dic-2026 para el alcance aprobado, [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md). Sustituye a la versión del 17-dic, pensada para 10 órdenes.
>
> **Aprobación (tarea P-02).** Edgar aprobó las 21 el 31-dic-2026 y ese mismo día ajustó la 10, 11, 12 y 14 después de compararlas con el código del PR 22 (la 12 agrega una excepción a la 3). La de Diego es su aprobación en el PR que trae este cambio, que no se fusiona sin ella. Las que además dependen de BAF llevan la marca **BAF** y siguen abiertas de ese lado. Para cambiar una decisión: otro PR con la aprobación de los dos.
>
> **Cambio del 28-dic-2026:** el activo pasa de CETES a **USDC** (decisión 5, y con ella la 4, 9, 20 y 21). El SOW aprobado no nombra ningún activo para D1, y Diego avisa que ya tiene órdenes del sandbox entregadas en USDC. El mismo día confirmó USDC y mandó 15 hashes, revisados en Horizon ([D1-evidencia.md](D1-evidencia.md)). Falta que apruebe esta redacción.
>
> **Nada de esto existe todavía:** hoy la rampa no llama a Etherfuse, no usa base de datos y simula el depósito. Los archivos marcados «por crear» son el lugar propuesto, no código del repo. Lo único ya escrito son los tipos y fixtures de la tarea P-06 (`src/lib/etherfuse/tipos.ts` y `tests/fixtures/etherfuse-v2/`), sin cliente ni conexión.
>
> Complementa a [D1-diseno.md](D1-diseno.md) (7-dic) y [etherfuse-v1-v2.md](etherfuse-v1-v2.md). Tareas: [PLAN-SPRINT.md](PLAN-SPRINT.md).

## 1. Resumen

| # | Decisión | Contra la versión del 17-dic | ¿Depende de BAF? |
|---|---|---|---|
| 1 | Ruta: seguir con `POST /api/v1/ramp/orders` | Igual | No |
| 2 | Órdenes bajo nuestra organización de Etherfuse | Igual; el KYC pasa a la 19 | No |
| 3 | El estado vive en Supabase; Etherfuse confirma | **Cambia** (antes, sin base); la 0004 debe ajustar una guarda de la 0001 | No |
| 4 | Entrega directa con trustline previa | Igual | No |
| 5 | Activo `USDC` entregado por Etherfuse, emisor leído del proveedor | **Cambia** (antes, `CETES`) | No |
| 6 | Mismo monto en espera | **Cambia**: Etherfuse cancela sola y cancelar no es inmediato | No |
| 7 | Mapa de estados | **Cambia**: `cancelReason`, saltos y vencimiento | No |
| 8 | Webhook `orderUpdated` obligatorio desde la semana 2 | **Cambia** (antes, «si hay tiempo») | No |
| 9 | Meta de 20 órdenes | **Cambia** (antes, 10) | No |
| 10 | Secretos solo en Vercel y `.env.local` | Igual, y ahora incluye el del webhook | No |
| 11 | `Idempotency-Key` obligatorio | Nueva | No |
| 12 | Las órdenes de Etherfuse piden `sk_test` | Nueva | No |
| 13 | `provider: "etherfuse_sandbox"`, solo en modo test | Nueva | No |
| 14 | App y cliente de prueba en la base, nivel KYC 1 | Nueva | No |
| 15 | Scheduler: pg_cron + pg_net | Nueva | No |
| 16 | Secreto del webhook saliente: derivado | Nueva | No |
| 17 | `claimable` = `sending` + `delivery_kind` | Nueva | **BAF**, junto con la 20 |
| 18 | Topes: 3 pendientes por app y 20 globales | Nueva | No |
| 19 | Persona de prueba de KYC, creada una vez | Nueva | **BAF**, solo si no se crea |
| 20 | Regla de conciliación | Nueva | **BAF** |
| 21 | Orden completada sin hash | Nueva (sale de la documentación) | No |

## 2. Qué dice la documentación hoy (25-dic-2026)

Leído el 25-dic-2026 sin llave, solo con peticiones GET. «Copia del 17-dic» son los archivos descargados ese día, comparados uno por uno con los de hoy. Lo que necesita llave sigue sin comprobarse (sección 5).

### 2.1 Lo que cambió desde el 17-dic

| Tema | Cambio | Qué implica |
|---|---|---|
| Especificación `openapi-v2.json` | Sigue en la versión 2.0.0, pero **el archivo cambió**: `needsWork` y `userMessage` en el estado del KYB, y el filtro `includeEndOfLife` en `GET /supported_assets`. Las rutas son las mismas. La del sandbox y la de producción son idénticas | El número de versión no avisa de los cambios. Nada de lo nuevo toca la orden |
| Depósitos que no cuadran | La guía de México ahora los explica: un SPEI que llega con la orden ya `canceled` **se regresa**; mientras no llegue a `canceled`, un depósito tardío todavía puede fondearla | Responde la pregunta 9 de D1-diseno §4. No se marca `expired` con nuestro reloj (decisión 7) |
| Plazo de depósito | La misma guía pide leer `fundingDeadline` de cada orden y no fijar la duración. La especificación dice 25 minutos, igual que el 17-dic | Se guarda la fecha que venga |

No cambiaron: sandbox, Stellar, webhooks, verificación de firmas, idempotencia, comisiones ni la guía de migración. La v1 se apaga el **17-ene-2027**.

### 2.2 Correcciones a la versión del 17-dic

No son cambios de Etherfuse: ya estaba así y la nota lo decía mal o lo omitía.

| Decía | Lo correcto | Dónde |
|---|---|---|
| «57 operaciones» | 57 **rutas** y 64 operaciones (método + ruta) | OpenAPI |
| La cuenta que firma el fee bump «se anota con la primera orden» | **Está publicada.** Sandbox, Stellar: `GAVBH3HAEZDPYJLN3SFTOTXQFF7WTV2SLDQSBNY6DH4PBQVB7D66SFKK`. Existe en Horizon testnet y hoy aparece como `fee_account` en pagos de CETES. Los cambios se avisan en su changelog. La wallet que entrega sí cambia en cada orden | Guía de onramps |
| «No hay USDC directo en Stellar» | La documentación **no es consistente**: la guía de Stellar dice que el USDC del sandbox se consigue con CETES y un swap; la de onramps trae un ejemplo MXN → USDC en Stellar. Lo decide `GET /supported_assets`, con llave. **28-dic:** en Horizon testnet sí hay pagos de USDC cuyo `fee_account` es la cuenta publicada de Etherfuse | Guías de Stellar y de onramps; Horizon testnet |
| Activos: CETES, USTRY, TESOURO, GILTS «y KTB» | KTB llegó a su fin de vida el 16-nov-2026: ya no se compra | `GET /lookup/stablebonds` del sandbox |
| Falta | `deliveryTransactionId` **puede quedar null en una orden completada**; piden no leerlo como «no entregada» | OpenAPI y changelog (decisión 21) |
| Falta | El `201` de crear la orden **no trae la CLABE de depósito**: llega segundos después, por webhook o con GET. Crear la orden no manda webhook | Guía de onramps |
| Falta | Cancelar responde `202` y se aplica segundos después; si el depósito llega antes, la orden pasa a `funded`. Una orden fondeada ya no se cancela (`409 order-not-cancelable`) | OpenAPI |
| Falta | La llave va en `Authorization` **sin** `Bearer` | OpenAPI y guía de errores |
| Falta | Las cuentas de pago no se borran, pero **se pueden deshabilitar** | Guía de cuentas de pago |

### 2.3 Datos que siguen vigentes, verificados hoy

- KYB del sandbox: el botón «Approve my business» manda una solicitud y el equipo de Etherfuse la aprueba. Sin aprobación no hay cotización (`409 organization-not-approved`).
- Cotización: 2 minutos. Tope del sandbox: 500 MXN (`400 sandbox-limit-exceeded`).
- MXN → CETES: comisión de 0 puntos base en v2 (`GET /lookup/fees`). A una wallet sin trustline se le descuenta aparte `walletSponsor`, en CETES.
- Las órdenes son idempotentes por `quoteId`, que es el `id` de la orden. `Idempotency-Key` solo se lee al registrar cuentas de pago.
- `409 pending-order-same-amount` si ya hay una orden esperando ese monto en la misma cuenta de origen.
- Webhooks: `eventId` único que se repite en el reintento; firma HMAC-SHA256 sobre el JSON canonizado (RFC 8785); hasta 3 intentos separados 5 s; sin reintento tras un 401; lo abandonado no se reenvía; pueden llegar desordenados.
- CLABE de prueba: 18 dígitos con dígito verificador válido. RFC genérico del titular: `XAXX010101000`.
- Emisor de CETES en el sandbox hoy: `GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4`, igual que el 17-dic. **No se escribe en el código**, solo aquí como referencia.
- USDC en testnet, visto en Horizon el 28-dic-2026 en pagos cuya comisión cubre Etherfuse: hay **dos emisores**. Casi todos usan `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, el mismo USDC de prueba que ya usa nuestra ruta `self_test`; unos pocos usan la cuenta emisora de CETES de arriba. `GET /supported_assets` devuelve los dos (dato de Diego): «USD Coin», de Circle, y «Etherfuse Test USDC». Se usa el de Circle (decisión 5).
- Límites de peticiones: no están publicados. Existe el error `429 rate-limit-exceeded` con `Retry-After`.

**Trampa para las pruebas:** el campo `type` de los errores v2 es `https://docs.etherfuse.com/ramp/v2/errors/…`. Una prueba que prohíba la cadena `/ramp/` a secas rechaza código correcto. La de P-06 perdona solo ese prefijo exacto, que vive en `tipos.ts`; D1-01 debe importarlo de ahí.

## 3. Decisiones

Cada una dice qué archivo y qué prueba la implementarían. Las pruebas citadas están **por escribir**, salvo que se diga otra cosa.

### 1 · Ruta · APROBADA

Seguir con `POST /api/v1/ramp/orders`. Las órdenes nuevas van al sandbox de Etherfuse; la liquidación propia queda solo con `provider: "self_test"` explícito y se cuenta aparte. `/ramps/orders` sigue como `beta` (501).

- **Por qué:** es la ruta que nombra el SOW. El depósito lo seguirá simulando el sandbox de Etherfuse (`fiat_received`): los textos no deben decir que ya no hay simulación.
- **Archivo:** `src/app/api/v1/ramp/orders/route.ts`, `src/components/devdocs/spec.ts` (D1-06).
- **Prueba:** `tests/etherfuse-ordenes.test.ts` (por crear): sin `provider` llama a Etherfuse; con `self_test`, no.

### 2 · De quién es la orden · APROBADA

Todo bajo **nuestra organización** de Etherfuse: una CLABE nuestra de prueba como origen y cada wallet de destino registrada a nuestro nombre.

- **Por qué:** no pide KYC por cliente y evita choques entre clientes por una misma G. Si otra organización ya registró esa G, Etherfuse responde `409 payment-account-unavailable`.
- **Archivo:** `scripts/etherfuse-setup.mjs` (por crear, D1-02) y `src/lib/server/etherfuse.ts` (por crear, D1-01).
- **Prueba:** `tests/etherfuse-cliente.test.ts` (por crear) con los fixtures `cuentas.*` y `errores.cuentaDeOtraOrganizacion`.

### 3 · Dónde vive el estado · APROBADA (cambia)

`ramp_orders` en Supabase es la fuente de nuestra orden. Etherfuse confirma: un cambio solo se guarda después de leer la orden con `GET .../order/{id}`. El estado del proveedor va en `provider_status` y nunca se usa como el nuestro. Los tokens `ord_` firmados siguen solo para `self_test` y para las órdenes creadas desde nuestra página (decisión 12).

El `quoteId` se guarda en `provider_ref` **antes** de llamar a `createOrder`. Así un corte de red se reintenta con el mismo `quoteId` y Etherfuse devuelve la misma orden. La CLABE de depósito se guarda después, cuando llega: el esquema 0001 ya permite fijarla una sola vez.

**Lo que hoy lo impide.** La guarda `mongli_ramp_orders_guard` de la 0001 no deja pasar de `quote_created` a `awaiting_deposit` después de `quote_expires_at`, y la cotización de Etherfuse dura 2 minutos. Si el corte se resuelve más tarde, la orden sigue viva en Etherfuse y nuestra fila solo podría terminar en `expired` o `failed`, contra la decisión 7. La 0004 tiene que cambiar esa guarda.

**Regla para la 0004.** Con la cotización vencida, `quote_created → awaiting_deposit` se permite **solo si** se cumple todo esto; si falta algo, sigue el error `quote_expired`:

1. `provider = 'etherfuse_sandbox'`. Las otras rampas quedan como están.
2. `provider_ref` ya estaba guardado **antes** de este cambio: es el `quoteId` con el que se llamó a `createOrder`.
3. El mismo `UPDATE` trae `provider_status` y `funding_deadline`, que solo existen si Etherfuse devolvió la orden.

```sql
-- En mongli_ramp_orders_guard, en lugar de la condición actual
if new.status = 'awaiting_deposit' and old.status = 'quote_created' and now() > old.quote_expires_at
   and not (new.provider = 'etherfuse_sandbox' and old.provider_ref is not null
            and new.provider_status is not null and new.funding_deadline is not null) then
```

La base no puede preguntarle a Etherfuse: comprueba que vengan los datos de la orden, y la API responde por haberlos leído de ahí. `funding_deadline` se agrega a los campos que se fijan una sola vez. `status_transitions` no cambia.

**Cómo se resuelve un corte.** Se repite `createOrder` con el mismo `quoteId`. Según la guía de idempotencia, aun con la cotización vencida hay dos respuestas: `200` con la orden que ya existía (se aplica la regla de arriba) o `400 quote-expired`, que significa que la orden nunca se creó (la fila pasa a `expired`). El sondeo de D1-10 hace lo mismo con las filas que se queden en `quote_created`. Falta un tercer caso: si el reintento del cliente y el sondeo llegan a la vez con el mismo `quoteId`, uno recibe `201` y el otro `409 conflict`. Ante ese `409` se lee la orden con GET y la fila no se marca `failed` ni `expired`.

- **Por qué:** el SOW pide órdenes guardadas, conciliadas y con asientos contables.
- **Archivo:** `supabase/migrations/0004_etherfuse.sql` (por crear, D1-05), `src/lib/server/db.ts` (por crear, D3-05) y la ruta de órdenes (D1-06).
- **Prueba:** `tests/etherfuse-ordenes.test.ts`: si `createOrder` se corta después de crear la orden, el reintento usa el mismo `quoteId`; y ante un `409 conflict` por dos peticiones a la vez, lee la orden y no la marca `failed`. Y en `scripts/test-db.mjs` (existe; se le agrega el caso), con el nombre «0004: un reintento con la cotización vencida recupera la orden que ya existe en Etherfuse»:
  - una orden `etherfuse_sandbox` con `provider_ref`, `provider_status = 'created'` y `funding_deadline` pasa a `awaiting_deposit` con la cotización vencida, y de ahí a `deposit_received`;
  - sin `provider_status`, sin `funding_deadline`, sin `provider_ref` o con un `provider_ref` puesto en el mismo cambio: `quote_expired`;
  - las demás rampas (`etherfuse`, `pey`, `sandbox`, `manual`), aun con esos datos: `quote_expired`;
  - cambiar `funding_deadline` después: `ramp_order_immutable`;
  - la prueba actual «cotización vencida no avanza» sigue pasando sin tocarla.

  La vigencia se acorta a menos de un segundo, como en esa prueba; no hace falta esperar los 2 minutos. El 25-dic se ensayó esta regla en PGlite con una copia temporal y se cumplieron estos casos. **No está en ninguna migración.**

### 4 · Entrega directa · APROBADA

La wallet que crea el widget agrega la trustline del USDC del catálogo antes de cotizar. A una wallet sin trustline no se le niega la orden: se avisa que recibirá un saldo reclamable y que se descuenta `walletSponsor`.

- **Por qué:** con trustline, `deliveryTransactionId` es el hash de la entrega de Etherfuse.
- **Archivo:** `src/components/ramp/RampWidget.tsx` (D1-14) y la ruta de órdenes (D1-06).
- **Prueba:** `tests/etherfuse-ordenes.test.ts` con `cotizaciones.cotizacionDirecta` y `cotizaciones.cotizacionSinTrustline`.

### 5 · Activo y cotización · APROBADA

El activo de las órdenes del sandbox es el `"USDC"` **de Circle**. Como el catálogo trae dos USDC, no basta con buscar el código ni con tomar el primero: se compara con `TESTNET_USDC_ISSUER`, que ya existe en `src/lib/server/settlement.ts`, y se confirma que ese emisor siga en `GET /supported_assets?chain=stellar` (guardado en memoria una hora). Si no está, `503` y no se cae al otro USDC. Se muestra la cotización de Etherfuse, no la nuestra, con las comisiones que traiga en `fees`: pasar de MXN a USDC cruza monedas, así que puede haberlas.

**Las dos rutas entregan USDC, así que el activo ya no las distingue.** Lo hace `provider`, siempre explícito en la cotización, la orden y la base: `etherfuse_sandbox` (entrega Etherfuse) o `self_test` (depósito simulado, liquida nuestra cuenta de testnet). `XLM` sigue solo en `self_test`. Nunca se cambia de una ruta a otra en silencio: si Etherfuse falla, la orden falla.

- **Por qué:** el SOW pide órdenes del sandbox de Etherfuse con hash, no un activo concreto; un solo activo basta para la meta, y USDC ya cabe en el esquema 0001. Etherfuse pide no fijar los identificadores en el código; aquí la constante solo elige entre los dos y el catálogo tiene la última palabra. Con el de Circle, la misma trustline sirve en las dos rutas.
- **Antes (25-dic):** se proponía `CETES` porque no sabíamos si el sandbox entregaba USDC en Stellar.
- **Archivo:** `src/lib/server/etherfuse-activos.ts` (por crear, D1-03) y `src/lib/server/quote.ts` (D1-04).
- **Prueba:** `tests/etherfuse-activos.test.ts` (por crear) con los dos USDC en cualquier orden (elige el de Circle) y con el de Circle ausente (`503`). Los fixtures de P-06 se escribieron con CETES: hay que agregarles el caso USDC (catálogo, cotización con `fees` y orden). La prueba de P-06, `tests/etherfuse-fixtures.test.ts` (**ya existe**), falla si el emisor real aparece en los tipos o fixtures.

### 6 · Mismo monto en espera · APROBADA (cambia)

Ante `409 pending-order-same-amount`: responder `409 amount_in_use` con un mensaje claro y la opción de usar otro monto. Solo si la orden que estorba es **de la misma app** y ya no se quiere, se cancela, se espera a verla `canceled` con `GET` y se cotiza de nuevo, una vez.

- **Por qué:** cancelar no es inmediato y puede perder contra un depósito, así que «cancelar y reintentar enseguida» no es seguro. Además Etherfuse cancela sola las órdenes que pasan su `fundingDeadline`, así que un monto se libera sin nuestra ayuda en unos 25 minutos. Cancelar órdenes de otra app para hacer lugar sería un abuso.
- **Alternativa por discutir:** registrar varias CLABE de prueba y repartir las órdenes entre ellas. Reduce los choques; no se propone de entrada porque agrega estado.
- **Archivo:** ruta de órdenes (D1-06).
- **Prueba:** `tests/etherfuse-ordenes.test.ts` con `errores.montoEnEspera`, `ordenes.cancelacionPedida` y `errores.yaNoSeCancela`.

### 7 · Mapa de estados · APROBADA (cambia)

| Etherfuse | Nuestra base (`ramp_orders.status`) |
|---|---|
| `created` | `awaiting_deposit`, también con la cotización ya vencida (regla de la decisión 3) |
| `funded` | `deposit_received` |
| `sourcingLiquidity` | `converting` |
| `claimable` | `sending` con `delivery_kind = 'claimable_balance'` (decisión 17) |
| `completed` | `completed`, con `stellar_tx_hash = deliveryTransactionId`; si viene null, decisión 21 |
| `failed` | `failed`, `failure_code = 'provider_failed'` |
| `canceled` con `cancelReason: fundingDeadlinePassed` | `expired` |
| `canceled` con otro motivo o sin motivo | `failed`, `failure_code = 'canceled'` |
| `refunded` | `refund_pending` → `refunded` |

Tres reglas:

1. **Saltos.** Un sondeo puede ver `created` y luego `completed`. La base no permite ese salto, así que se recorren los pasos intermedios en la misma transacción. Desde `sending`, el camino a `refunded` pasa por `failed`, porque la base no permite `sending → refund_pending`.
2. **Vencimiento.** Una orden que existe en Etherfuse solo pasa a `expired` cuando Etherfuse dice `canceled`, nunca porque pasó la hora en nuestro reloj: hasta entonces un depósito tardío todavía puede fondearla. La única otra vía es `quote_created → expired` cuando `createOrder` responde `400 quote-expired`: ahí la orden no existe y nadie puede depositarle.
3. **Orden de los eventos.** Un evento viejo nunca hace retroceder el estado.

La API pública conserva `awaiting_deposit`, `sending`, `completed` y `expired`, y suma `failed` y `refunded`. `deposit_received`, `converting` y `refund_pending` se muestran como `sending`; el detalle va en `providerStatus`.

- **Necesita:** la regla de la decisión 3 en la 0004. Con la guarda de la 0001 tal cual, una orden creada en Etherfuse cuya respuesta se perdió no puede llegar a `awaiting_deposit`.
- **Archivo:** `src/lib/server/etherfuse-estados.ts` (por crear, D1-07) y `packages/mongli-js/src/types.ts` (versión menor del SDK).
- **Prueba:** `tests/etherfuse-estados.test.ts` (por crear): tabla con los ocho estados de `ordenes.*` contra los diez nuestros; todo resultado es una transición permitida por `status_transitions`. Incluye `created` y `funded` leídos después de `quote_expires_at`.

### 8 · Webhooks de Etherfuse · APROBADA (cambia)

La suscripción a `orderUpdated` es **obligatoria desde la semana 2**. Pasos: tope de tamaño, firma (JCS + HMAC, con los 32 bytes del secreto ya decodificado), guardar por `eventId`, responder 200 y después confirmar con `GET`. Firma inválida: 401 sin escribir en la base. Si la base no responde: 503, para que Etherfuse reintente. Un sondeo de respaldo cubre lo que se pierda, porque Etherfuse no reenvía lo abandonado.

- **Por qué:** el SOW lo pide y promete el 401. Etherfuse recomienda responder pronto; confirmar antes de responder arriesga un timeout. Un `eventId` nuevo se procesa aunque el estado sea el mismo: puede traer la CLABE o el reclamo preparado.
- **El error que cambia la firma** es usar el secreto como texto, sin decodificarlo: `createHmac('sha256', secreto)`. En Node, `Buffer.from(s, 'base64')` y `Buffer.from(s, 'base64url')` aceptan los dos alfabetos y dan la misma llave, así que confundirlos no cambia nada. En otros lenguajes un decodificador estricto sí puede fallar.
- **Archivo:** `src/app/api/v1/webhooks/etherfuse/route.ts` y `src/lib/server/jcs.ts` (por crear, D1-09); sondeo en D1-10.
- **Prueba:** `tests/etherfuse-webhook.test.ts` (por crear) con `webhooks.*`: vectores de RFC 8785, 401, `eventoRepetido` procesado una vez y una firma hecha con `SECRETO_FALSO` como texto, que debe dar 401.

### 9 · Evidencia · APROBADA (cambia)

La meta es **20 órdenes completadas** de 100 a 500 MXN, creadas del 4-ene al 2-feb. Sección propia en `/evidencia`, separada de las liquidaciones `self_test`: ID de Etherfuse, monto, `USDC:G…`, hash en stellar.expert, tipo de entrega y si el fee bump lo pagó la cuenta publicada de Etherfuse. Las órdenes de prueba anteriores al sprint no cuentan. Si no se llega a 20, el reporte dice cuántas hubo.

- **Archivo:** `src/lib/server/evidence.ts` y la página `/evidencia` (D1-15); plantilla en [D1-evidencia.md](D1-evidencia.md).
- **Prueba:** `tests/etherfuse-evidencia.test.ts` (por crear): el conteo excluye `self_test`, lo no completado y lo anterior al sprint.

### 10 · Secretos · APROBADA

`ETHERFUSE_API_KEY` (`api_sand:<llave>:<organización>`, con dos puntos) y `ETHERFUSE_WEBHOOK_SECRET` solo en Vercel y `.env.local`. El secreto del webhook se muestra una sola vez; si se pierde, se borra la suscripción y se crea otra. Los IDs de organización y de cuentas de pago no son secretos.

- **Archivo:** `.env.example`, con los nombres y sin valores (P-01), y `src/lib/server/etherfuse.ts` (D1-01).
- **Prueba:** `tests/etherfuse-cliente.test.ts`: rechaza una llave que no empiece con `api_sand:`, rechaza otro host y nunca la muestra en un error.

### 11 · `Idempotency-Key` obligatorio · APROBADA (nueva)

Crear una orden `etherfuse_sandbox` sin el encabezado responde `400 missing_idempotency_key`. Se guarda en `idempotency_keys` con el sha256 del cuerpo: misma llave y mismo cuerpo, la misma orden; otro cuerpo, `422 idempotency_mismatch`; petición en curso, `409 idempotency_in_progress`. Un 5xx no se guarda. Son los nombres que ya publican `/payments`, el SDK y la documentación; `idempotency_key_reused` es solo el error interno de la base.

**Excepción:** si con esa llave no se llegó a crear ninguna orden y no hay otra petición en curso, se acepta otro cuerpo. Sirve para corregir el monto después de un `amount_in_use`, y no duplica nada.

- **Por qué:** lo pide el SOW. Es **nuestra** idempotencia; la de Etherfuse va por `quoteId` (decisión 3).
- **Una sola regla para la llave:** la de `/payments`, de 1 a 255 caracteres ASCII visibles. La tabla acepta menos (de 8 a 255 caracteres de `A-Z a-z 0-9 _ . : -`), así que se guarda `ramp:` más el sha256 de la app y la llave, nunca la llave tal cual.
- **Por corregir en el código:** las peticiones sin `sk_test_` (las de nuestra página) comparten un mismo espacio de llaves. Hay que separarlo por conexión para que dos personas no choquen.
- **Sin base no hay órdenes:** en producción, si falta la base, una orden `etherfuse_sandbox` responde `503 not_configured`, porque sin ella no hay idempotencia ni topes.
- **Archivo:** ruta de órdenes (D1-06), con `idempotency_keys` de `0001_mongli_core.sql` (**ya existe**).
- **Prueba:** `tests/etherfuse-ordenes.test.ts` (D1-06) y la de carrera en Postgres real (D1-11).

### 12 · Quién puede crear órdenes · APROBADA (nueva)

Por la API, crear una orden `etherfuse_sandbox` o registrar una wallet de destino en Etherfuse pide `Authorization: Bearer sk_test_…`. Una orden creada con una `sk_test_` solo se consulta, se cancela o se simula con una llave de esa misma app; con otra, 404.

**Nuestra página es la excepción:** no lleva llave ni usa una app interna. Cada visitante queda identificado por un código que sale de su conexión, con sus propios topes (decisión 18), y su orden se consulta con su token `ord_`. Registrar una wallet pide además la firma de esa wallet.

**Esto no es un control de seguridad.** La página se reconoce por encabezados que un programa puede imitar. Lo que limita el abuso son los topes por conexión y el global. Una app interna no lo resolvía: también habría tenido una entrada pública. Si hace falta cerrarlo, se decide aparte (un captcha o una sesión).

- **Por qué:** todas comparten nuestra CLABE. Sin topes, cualquiera podría ocupar montos o registrar wallets a nuestro nombre.
- **Por resolver en D3-09:** las llaves de hoy empiezan con `sk_test_`, pero `api_keys` en la base exige el prefijo `mm_test_`.
- **Archivo:** ruta de órdenes (D1-06) y `src/lib/server/http.ts` (D3-09).
- **Prueba:** `tests/etherfuse-ordenes.test.ts`: sin llave y fuera de nuestra página, 401; con la de otra app, 404 al leer la orden; el HTML del widget no trae ninguna llave.

### 13 · Nombre del proveedor · APROBADA (nueva)

`provider: "etherfuse_sandbox"`, permitido solo en modo `test` por una restricción de la base, no solo por el código. En pantalla: «Etherfuse sandbox · testnet».

- **Por qué:** `etherfuse` a secas sugiere producción y dinero real, que están fuera del alcance.
- **Archivo:** `supabase/migrations/0004_etherfuse.sql` (D1-05).
- **Prueba:** `scripts/test-db.mjs`: `etherfuse_sandbox` en modo `live` falla.

### 14 · App y cliente de prueba · APROBADA (nueva)

Va en dos etapas:

1. **Al empezar, una sola app de prueba** (`rampa-testnet`) para todas las órdenes; `client_app` guarda quién la pidió. No hay cliente en `customers`: nadie se identificó, y con una sola app un cliente de nivel 1 pondría un único cupo de 5,000 MXN en 24 h para todos.
2. **Antes de que entre el primer desarrollador externo** (con las llaves persistentes de D3-09), cada quien tiene su fila en `apps` y su cliente de prueba en `customers`, con **nivel KYC 1** y `metadata` que diga que es de prueba.

- **Límite de la etapa 1:** la base no separa a un desarrollador de otro; lo hace cada consulta al filtrar por `client_app`. Tampoco hay tope de monto acumulado: quedan 500 MXN por orden y los topes de la decisión 18. No se mueve dinero real.
- **Por qué no dejar la etapa 2 para después:** `app_id` no se puede cambiar en órdenes ya guardadas.
- **Por qué nivel 1:** la base lo limita a 2,000 MXN por operación, 5,000 en 24 h y 15,000 en 30 días, y a cada desarrollador le alcanza. Nuestras 20 órdenes suman 10,000 como mucho: caben si se reparten en dos días o más. El nivel 2 exige `kyc_verified_at`, y no verificamos a nadie. El nivel 1 tampoco significa que hayamos verificado una identidad: es solo el tope que se aplica.
- **Archivo:** etapa 1, la migración de órdenes de D1-05; etapa 2, `mongli_issue_key` en `supabase/migrations/0003_operacion.sql` (D3-02; crea la app y la llave, no el cliente) y la ruta de órdenes.
- **Prueba:** `scripts/test-db.mjs`: sin cliente solo se acepta en modo `test`; con el cliente de prueba acepta 500 MXN y rechaza pasar de 5,000 en 24 h.

### 15 · Scheduler · APROBADA (nueva)

**pg_cron + pg_net en Supabase** para reintentos, sondeo de respaldo y sondas. **Un solo reloj:** no se usa además el cron de Vercel (respuesta de Edgar a Diego, 31-dic-2026, issue 23; antes se proponía dejarlo de respaldo).

| Opción | Verificado el 25-dic-2026 |
|---|---|
| Vercel Hobby | Una vez al día como máximo; una expresión más frecuente hace fallar el despliegue |
| GitHub Actions | Puede atrasarse con carga alta, y algunas corridas pueden descartarse |
| Supabase (pg_cron) | Desde cada segundo. pg_net guarda las respuestas 6 h y su timeout por omisión es de 2 s: hay que subirlo |

- **Riesgo:** Supabase pausa los proyectos gratuitos con poca actividad en 7 días. No está comprobado que los jobs cuenten como actividad: hay que vigilar el correo de aviso.
- **Riesgo, por decidir el 4 de enero:** pg_net da a todos los roles acceso a sus tablas. Si `mongli_jobs.net_access()` dice «HUECO», `mongli_api` podría falsificar sondas y leer los encabezados de la cola, donde iría `CRON_SECRET`. En ese caso las sondas van en un proyecto aparte (plan B en [D3-uptime.md](D3-uptime.md)) y los jobs con secreto no se encienden en la base de la API hasta resolverlo.
- **Archivo:** `supabase/jobs/cron.sql` (D3-03a), con `CRON_SECRET` en Vault.
- **Prueba:** `tests/etherfuse-sondeo.test.ts` (por crear, D1-10): una orden sin webhook se completa con el sondeo; sin el Bearer correcto, 401.

### 16 · Secreto de los webhooks salientes · APROBADA (nueva)

Seguir con el `whsec_` **derivado** del secreto del servidor durante el sprint y agregar `secret_kind` a la tabla (`derived` o `vault`) para pasar a Supabase Vault después.

- **Por qué:** ya funciona con el SDK y no guarda secretos. **Límite que hay que decir:** no se rota por separado; cambiarlo cambia los de todas las apps.
- **Archivo:** `src/lib/server/webhooks.ts` (**ya existe**) y `0004_etherfuse.sql` (D1-05).
- **Prueba:** `tests/keys-webhooks.test.ts` (**ya existe**, cubre los webhooks actuales) y `scripts/test-db.mjs`: `vault_secret_id` solo es obligatorio con `vault`.

### 17 · Saldo reclamable · APROBADA (nueva) · BAF

`claimable` se guarda como `sending` + `delivery_kind = 'claimable_balance'` + `claimable_balance_id`, sin crear un estado nuevo. La orden trae `balanceId`. Pasa a `completed` cuando el cliente reclama. `/reclamar` pide la transacción con `POST .../claim` justo antes de firmar, porque se vence.

- **Por qué:** nuestra máquina de estados no cambia y el SDK no se rompe. El hash final es **el del reclamo del cliente**, no el de Etherfuse; se publican los dos (el de la creación del saldo se busca en Horizon por `balanceId`).
- **Con BAF:** confirmar que una entrega reclamada cuenta como orden completada con hash. Mientras no contesten, las 20 de la meta se hacen con entrega directa y las reclamables se suman aparte.
- **Archivo:** `0004_etherfuse.sql` (D1-05) y `src/app/[lang]/reclamar/[id]/page.tsx` (D1-13).
- **Prueba:** `tests/etherfuse-estados.test.ts` con `ordenes.ordenReclamable`, `ordenReclamablePreparada` y `ordenReclamada`.

### 18 · Topes y órdenes vencidas · APROBADA (nueva)

Tres órdenes pendientes por app y 20 globales, contadas en la base; al pasarse, `429`. Tope también de cuentas de pago por app. Las vencidas las cancela Etherfuse al pasar `fundingDeadline`; nosotros solo leemos el resultado, y se cancela a mano la que ya no se quiere.

- **Cambio frente a P-02:** la tarea decía «cancelar en Etherfuse las vencidas». La documentación dice que lo hace ella sola; hacerlo nosotros sobra y abre una carrera con un depósito tardío. El sondeo de D1-10 detecta la que se quede abierta de más.
- **Se necesita:** una columna `funding_deadline` en `0004_etherfuse.sql`, que se fija una sola vez y que también usa la regla de la decisión 3. `quote_expires_at` es otra cosa: los 2 minutos de la cotización.
- **Archivo:** `mongli_pending_orders_count()` en `0003_operacion.sql` (D3-02) y la ruta de órdenes (D1-06).
- **Prueba:** `tests/etherfuse-ordenes.test.ts`: la cuarta pendiente de una app da 429; la 21 global, también.

### 19 · Persona de prueba de KYC · APROBADA (nueva) · BAF solo si no se crea

**Crearla una vez** en D1-02, porque el SOW la nombra dentro de D1. Es una organización cliente personal con los datos ficticios que publica Etherfuse: se crea con un UUID propio, se mandan los datos, se espera a que `GET kyc` muestre los requisitos, se manda la ocupación y se llama a `kyc/simulate`. Las órdenes siguen bajo nuestra organización. No se sube ningún documento ni dato real de identidad.

**Correo.** Al crear la organización se manda `userInfo` con `email` y `displayName`. El OpenAPI lo marca como opcional, pero la guía de KYC por API dice que el correo es obligatorio para el registro de verificación y los avisos. Debe ser un buzón de prueba que el equipo pueda abrir: Etherfuse puede escribirle. El script lo lee de una variable de entorno, `ETHERFUSE_KYC_EMAIL` (nombre propuesto), que vive solo en `.env.local`; si falta, se detiene antes de llamar a Etherfuse. El correo no va en el repo, en la salida del script ni en la evidencia. El fixture usa uno de dominio reservado (`.invalid`).

- **Si no se crea:** hay que pedir a BAF que lo acepte **por escrito**, antes del checkpoint 1.
- **Archivo:** `scripts/etherfuse-setup.mjs` (por crear, D1-02) y `.env.example` con el nombre de la variable, sin valor; resultado en [D1-evidencia.md](D1-evidencia.md).
- **Prueba:** `tests/etherfuse-cliente.test.ts` con `kyc.*` y `errores.kycSinDatos` (simular antes de tiempo da 409); sin la variable del correo, el script no hace ninguna petición y no la imprime cuando sí está. `tests/etherfuse-fixtures.test.ts` (**ya existe**) solo acepta correos `.invalid`.

### 20 · Conciliación · APROBADA (nueva) · BAF

El 100 % se mide sobre las órdenes **completadas**. Vencidas, fallidas, devueltas y abiertas se publican aparte, con su número y sus IDs. Una orden concilia si la transacción fue exitosa y coinciden destino, `USDC:EMISOR` y monto, su fecha es posterior a la orden y el `fee_account` es la cuenta publicada de Etherfuse. Como `self_test` también paga USDC, revisar el `fee_account` es lo que prueba quién entregó. En una reclamable, eso se revisa en la transacción que creó el saldo; el reclamo lo paga el cliente.

- **Con BAF:** el SOW dice «100 % of sprint orders matched», y una orden abandonada nunca tendrá hash. Confirmar la regla **por escrito**, a más tardar en el checkpoint 1. Si no la aceptan, se publica también el porcentaje sobre todas las órdenes.
- **Archivo:** `scripts/conciliar-orden.mjs` (D3-08a) y `supabase/sql/conciliacion.sql` (D3-08), los dos por crear.
- **Prueba:** `tests/conciliacion.test.ts` (por crear) con Horizon simulado: otro monto, otro emisor, `fee_account` ajeno, hash inexistente, reclamable y una vencida que no baja el porcentaje.

### 21 · Orden completada sin hash · APROBADA (nueva)

Si Etherfuse dice `completed` y `deliveryTransactionId` viene null, la orden **se queda en `sending`** con `provider_status = 'completed'` y se busca la entrega en Horizon: pago de USDC del emisor correcto y con la comisión pagada por Etherfuse, a la wallet de la orden, por el monto exacto y después de `fundedAt`. Con una sola coincidencia se guarda su hash y pasa a `completed`. Con cero o más de una, no se adivina: queda como sin pareja y se le pregunta a Etherfuse.

- **Por qué:** la base prohíbe completar una compra sin hash, así que aplicar el mapa a ciegas fallaría. La documentación dice que el caso existe.
- **Archivo:** `src/lib/server/etherfuse-estados.ts` (D1-07) y el sondeo (D1-10).
- **Prueba:** `tests/etherfuse-estados.test.ts` con `ordenes.ordenCompletadaSinHash`.

## 4. Para preguntar a BAF, por escrito

BAF está de vacaciones hasta el 4 de enero de 2027. Ninguna respuesta bloquea empezar. **Las preguntas 1 y 2 se mandaron al grupo el 28-dic-2026; sin respuesta todavía.**

1. **Decisión 20:** ¿el 100 % de conciliación se mide sobre las órdenes completadas, con las demás publicadas aparte?
2. **Decisión 17:** ¿una entrega por saldo reclamable, ya reclamada por el cliente, cuenta como orden completada con hash?
3. **Decisión 19:** solo si el equipo decide **no** crear la persona de prueba.

## 5. Lo que falta comprobar con la llave (P-01)

| Dato | Valor | Fecha |
|---|---|---|
| ID de nuestra organización (`GET /me`) | pendiente | |
| Identificador y emisor de USDC (`GET /supported_assets?chain=stellar`) | «USD Coin», emisor de Circle `GBBD47IF…` | 28-dic-2026 |
| Hashes de las órdenes de prueba en USDC, con `fee_account` de Etherfuse | 15 de 15 revisados, en [D1-evidencia.md](D1-evidencia.md) | 28-dic-2026 |

Con las primeras órdenes: cuánto tarda en llegar la CLABE de depósito, cuánto tarda la entrega, si `deliveryTransactionId` es el hash del fee bump o el de la transacción interna, qué límite de peticiones aplica y si el webhook llega a Vercel.

## 6. Fuentes

Leídas el 25-dic-2026: [OpenAPI v2](https://api.etherfuse.com/openapi-v2.json), [sandbox](https://docs.etherfuse.com/test-environment), [México](https://docs.etherfuse.com/guides/countries/mexico), [Stellar](https://docs.etherfuse.com/guides/chains/stellar), [onramps](https://docs.etherfuse.com/guides/testing-onramps), [cuentas de pago](https://docs.etherfuse.com/guides/payment-accounts), [webhooks](https://docs.etherfuse.com/webhooks), [firmas](https://docs.etherfuse.com/guides/verifying-webhooks), [idempotencia](https://docs.etherfuse.com/idempotency), [errores](https://docs.etherfuse.com/errors), [comisiones](https://docs.etherfuse.com/fees), [KYC por API](https://docs.etherfuse.com/guides/kyc-api), [changelog](https://docs.etherfuse.com/changelog), [migración](https://docs.etherfuse.com/migration-guide); [cron de Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing), [eventos de GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [cron](https://supabase.com/docs/guides/cron), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) y [pausas](https://supabase.com/docs/guides/platform/free-project-pausing) de Supabase; Horizon testnet.

La especificación de Etherfuse se declara «Proprietary»: no se copia en este repo. Para comparar los tipos y fixtures con la versión del día: `ETHERFUSE_OPENAPI=descargar pnpm exec tsx --test tests/etherfuse-fixtures.test.ts`.
