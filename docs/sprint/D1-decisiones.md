# D1 · Qué cambió en Etherfuse v2 y decisiones propuestas

> Nota de preparación del sprint (**no cobrable**: lectura de documentación y diseño, sin código). 17-dic-2026.
> Complementa a [D1-diseno.md](D1-diseno.md) (7-dic) y [etherfuse-v1-v2.md](etherfuse-v1-v2.md). Alcance aprobado: [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md).
> Fuentes leídas el 17-dic-2026: `docs.etherfuse.com` (test-environment, guides/countries/mexico, guides/chains/stellar, guides/testing-onramps, idempotency, webhooks, guides/verifying-webhooks, migration-guide) y la especificación `https://api.etherfuse.com/openapi-v2.json` (versión 2.0.0, 57 operaciones). La del sandbox es idéntica.
> Las decisiones están **propuestas**: Edgar y Diego las aprueban o las cambian antes del día 1 del sprint.
>
> **Aviso del 24-dic-2026:** el SOW aprobado resultó ser la versión de 20 órdenes ([APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md)), no la de 10. Cambian al menos cuatro decisiones: la **3** (ahora las órdenes **sí** se guardan en Supabase), la **8** (los webhooks entrantes verificados son **obligatorios**, no «si hay tiempo») la **9** (la meta es **20** órdenes, no 10) y la **2** en lo que toca al KYC: el SOW nombra la **persona de prueba de KYC del sandbox** dentro de D1. Propuesta: crearla una vez en D1-02 y dejar la evidencia en [D1-evidencia.md](D1-evidencia.md); las órdenes siguen bajo nuestra organización. Si no se va a crear, hay que pedir a BAF que lo acepte por escrito. Se decide en P-02. Además nuestra API exige `Idempotency-Key` aunque Etherfuse use el `quoteId`.

## 1. Lo que cambió desde el 7 de diciembre

| Tema | Antes (nuestras notas) | Ahora (docs del 17-dic) | Qué implica |
|---|---|---|---|
| **KYB del sandbox** | Botón «Approve KYB», al instante | El botón **«Approve my business» manda una solicitud** y el equipo de Etherfuse la aprueba «en poco tiempo». Sin KYB aprobado no hay llave de API ni cotizaciones | **Abrir la cuenta ya.** Puede tardar días y en fiestas más |
| Origen de la cotización | Implícito | La cotización va **de una cuenta de pago a otra**: hay que **registrar una CLABE** (origen) y la **wallet G** (destino) con `POST .../payment_account` | Dos registros antes de la primera orden |
| Organización | Una organización cliente por usuario (con KYC) | Se puede cotizar y ordenar **bajo nuestra propia organización** (`GET /me`), con cuentas de pago nuestras. Sin comisión de socio | Para el sprint **no hace falta KYC de clientes** |
| CLABE de prueba | — | Cualquier CLABE de 18 dígitos con dígito verificador válido (la doc trae el algoritmo). RFC de prueba del titular: `XAXX010101000`. Si otra organización ya tiene esa CLABE: `409 payment-account-unavailable`, se genera otra | Generar una CLABE al configurar |
| Persona de prueba (solo si hubiera clientes) | Sin datos | `CARLOS` / `RAMIREZ LOPEZ`, RFC `HEGL900101AB6`; hay `POST .../kyc/simulate`, que antes pide mandar los datos y el cuestionario del cliente | El SOW la incluye en D1. Propuesta: crearla una vez en D1-02 (se decide en P-02) |
| **Una orden en espera por monto** | No lo sabíamos | Si en la misma CLABE ya hay una orden esperando **el mismo monto**: `409 pending-order-same-amount` | Hay que manejarlo (decisión 6) |
| Idempotencia | Pensábamos usar `Idempotency-Key` | Las órdenes son idempotentes **por `quoteId`** (el `id` de la orden **es** el `quoteId`). `Idempotency-Key` solo aplica al registrar cuentas de pago | Guardar el `quoteId` en el token de la orden |
| Cotización | Dura 2 min | Igual: 2 min | Cotizar y ordenar en la misma petición |
| Tope del sandbox | 500 MXN | Confirmado: 500 MXN por cotización con origen en MXN; arriba de eso `400 sandbox-limit-exceeded` | Montos de 100 a 500 MXN |
| Activo | «CETES, o USDC si el sandbox lo ofrece» | En Stellar testnet: CETES, USTRY, TESOURO, GILTS (y KTB). Emisor de CETES en sandbox: `GC3CW7ED…XV7UPS4`. **No hay USDC directo**: solo con un swap CETES→USDC después | **Entregamos CETES**; USDC queda fuera |
| `claimable` | Dudas sobre el hash | Si la wallet **ya tiene trustline de CETES**, Etherfuse entrega directo: `funded → completed` y `deliveryTransactionId` es el **hash de su entrega**. Si no, entrega un claimable balance y el hash final es el del **reclamo del cliente**, no el de Etherfuse | Crear la trustline antes (decisión 4) |
| Reclamo | No sabíamos de dónde sale la transacción | `POST .../claim` responde 202; segundos después la transacción llega en `claimInstructions.preparedTransaction` (por webhook o `GET`). Se vence si la wallet manda otra transacción antes | Resuelto |
| Cómo probar que entregó Etherfuse | — | En Stellar, **la cuenta de fondeo de Etherfuse firma el fee bump** de la transacción de entrega | Lo usa la conciliación (D3) |
| **Webhooks** | Sin ID de evento: deduplicar por `orderId + status + updatedAt` | Ahora traen **`eventId`** (el reintento repite el mismo). Firma igual: JCS (RFC 8785) + HMAC-SHA256, secreto en base64 URL-safe, `X-Signature: sha256=<hex>`. El sandbox acepta `http` | Deduplicar por `eventId` |
| Depósito simulado | `fiat_received` | Igual; responde 200 vacío. Después, `fundingTransactionId` = `simulated-fiat-received:<orderId>` | Sin cambios |
| Apagado de v1 | 17-ene-2027 | Confirmado: 17-ene-2027 | Todo en v2 |

## 2. Respuestas a las preguntas abiertas de D1-diseno §4

1. **Activos en Stellar testnet:** CETES, USTRY, TESOURO y GILTS (el `lookup` público también lista KTB). No hay USDC directo. Los identificadores se leen siempre de `GET /supported_assets?chain=stellar` (necesita llave).
2. **Desde qué cuenta llega la entrega:** no está fija en la doc. Lo que sí está: la cuenta de fondeo de Etherfuse **firma el fee bump**. Se anota la cuenta real con la primera orden.
3. **Si `fiat_received` completa la orden sola:** sí, sigue como un depósito real (`funded` → `completed`, o `claimable` si no hay trustline). El tiempo exacto se mide en la primera orden.
4. **Hash en una orden `claimable`:** el `deliveryTransactionId` final es el del **reclamo**. Para tener el hash de Etherfuse hay que crear la trustline antes, o buscar la transacción que creó el balance.
5. **Tope:** 500 MXN por cotización. Confirmado.
6. **Una G por cliente:** si registramos todas las wallets bajo **nuestra** organización, no hay choque entre clientes. Solo falla si otra organización de Etherfuse ya registró esa G (`409`).
7. **KYC:** no hace falta para crear las órdenes (decisión 2). La persona de prueba que pide el SOW se crea aparte, una vez (propuesta, D1-02).
8. **Límites de tasa:** la doc no los publica. Se miden con cuidado: pocas órdenes por minuto.
9. **Pagos tardíos sobre una orden cancelada:** no está documentado. Un depósito por el monto equivocado se devuelve (`returnedDeposits`) y la orden sigue esperando.
10. **Comisiones:** la cotización trae `feeBps`, `feeAmount`, `fees[]` y las tasas antes y después de comisión. **Se muestra la de Etherfuse** en las órdenes del sandbox (decisión 5).

## 3. Decisiones propuestas

| # | Decisión | Propuesta | Por qué |
|---|---|---|---|
| 1 | **Ruta** | **Opción A:** seguir con `POST /api/v1/ramp/orders`. Las órdenes nuevas van al sandbox de Etherfuse y la respuesta dice `provider: "etherfuse_sandbox"`. La liquidación propia queda solo con `provider: "self_test"` explícito, para comparar. `/ramps/orders` sigue en el OpenAPI como `beta` (501) para cuando haya base de datos | Es la ruta que dice el alcance aprobado («replacing our self-settlement path») y no rompe a nadie |
| 2 | **De quién es la orden** | Todo bajo **nuestra organización** de Etherfuse: una CLABE nuestra de prueba como origen y cada wallet de destino registrada a nuestro nombre | Sin KYC de clientes (fuera de alcance) y sin choques de «una G por cliente» |
| 3 | **Dónde vive el estado** | **Sin base de datos** (fuera de alcance). El token firmado de la orden guarda el `quoteId` de Etherfuse y el estado se lee de `GET .../order/{id}`, que manda siempre | Etherfuse ya guarda la orden; no duplicamos estado |
| 4 | **Entrega directa** | Antes de cotizar, la wallet de destino tiene que tener **trustline de CETES**. El botón «Crea una wallet de testnet» la agrega al crearla. Si aun así queda `claimable`, se ofrece el reclamo en `/reclamar/{id}` | Así `deliveryTransactionId` es el hash de Etherfuse, que es lo que pide el entregable |
| 5 | **Activo y cotización** | El alias público es `"CETES"`, resuelto contra `GET /supported_assets?chain=stellar` (lista blanca en memoria, renovada cada hora). Para las órdenes del sandbox se muestra la cotización de Etherfuse, no la nuestra. `USDC` y `XLM` siguen solo en `self_test` | No codificar el emisor; una sola fuente de precio por orden |
| 6 | **Mismo monto en espera** | Si Etherfuse devuelve `409 pending-order-same-amount`, primero se cancelan nuestras órdenes vencidas con ese monto y se reintenta una vez. Si sigue, `409 amount_in_use` con el mensaje «Ya hay una orden esperando ese monto; usa otro monto». En las órdenes de evidencia se varían los montos | Evita órdenes bloqueadas sin base de datos |
| 7 | **Estados** | Hoy la API pública tiene cuatro: `awaiting_deposit`, `sending`, `completed` y `expired`. Se agregan solo **dos**, `failed` y `refunded` (ya existen en el esquema `ramp_orders.status`). Correspondencia: `created` → `awaiting_deposit`; `funded`, `sourcingLiquidity` y `claimable` → `sending` (en `claimable` con un objeto `claim`); `completed` → `completed`, con `settlement.hash` = `deliveryTransactionId`; `canceled` → `expired` si venció el plazo, si no `failed` con `failureCode: "canceled"`; `failed` → `failed`; `refunded` → `refunded`. El estado de Etherfuse va aparte en `providerStatus` | El SDK solo suma dos valores (versión menor); el detalle del proveedor queda visible |
| 8 | **Webhooks de Etherfuse** | En el sprint: **consulta primero** (`GET` al pedir el estado y unas consultas cortas después de `fiat_received`). La suscripción `orderUpdated` (firma JCS + HMAC, deduplicar por `eventId`, confirmar con `GET`) se agrega en la semana 2 si hay tiempo | Menos piezas para la reunión de los 15 días; el `GET` basta para el estado |
| 9 | **Evidencia** | Sección nueva en `/evidencia`, «Órdenes del sandbox de Etherfuse», separada de las liquidaciones propias. Cada fila lleva el ID de orden de Etherfuse, el monto MXN, el activo `CETES:G…`, el hash en stellar.expert y si la firma del fee bump es de Etherfuse | Pide 10+ órdenes verificables; el fee bump lo revisa D3 |
| 10 | **Secretos** | `ETHERFUSE_API_KEY` (`api_sand_…`) y el ID de nuestra organización solo en Vercel y `.env.local`. El secreto del webhook, si se usa, igual | Regla del proyecto: ningún secreto en el repo ni en chats |

## 4. Lo que hay que hacer antes del día 1

1. **Abrir la cuenta del sandbox y pedir la aprobación del KYB.** Ahora la revisa una persona de Etherfuse.
2. Con la llave: `GET /me` (ID de la organización), `GET /supported_assets?chain=stellar` (identificador real de CETES) y anotar los dos aquí. El ID de la organización no es secreto; la llave sí.
3. Que Edgar y Diego aprueben o cambien las decisiones 1 a 10.
