# D1 · Diseño previo: rampa con el sandbox de Etherfuse v2

> Nota de preparación del sprint (**no cobrable**: diseño y preguntas, sin código). 7-dic-2026.
> Entregable 1 de la solicitud de Instawards: «conectar la API de rampa existente a un proveedor real: el sandbox de Etherfuse API v2 en la testnet de Stellar».
> **Actualización 17-dic-2026:** lo que cambió en la documentación de Etherfuse, las respuestas a §4 y las decisiones propuestas están en [D1-decisiones.md](D1-decisiones.md).
> Basado en el código actual (`src/lib/server/orders.ts`, `quote.ts`, `settlement.ts`, `src/app/api/v1/ramp/**`, `packages/mongli-js/src/{types,client}.ts`, `supabase/migrations/0001_mongli_core.sql`, `src/components/devdocs/spec.ts`) y en [etherfuse-v1-v2.md](etherfuse-v1-v2.md) e [investigacion/05-etherfuse-rampas-mxn.md](../investigacion/05-etherfuse-rampas-mxn.md).

## 1. Del par fijo USDC/XLM al activo del sandbox, sin fijar código ni emisor

Hoy el activo está cerrado a `"USDC" | "XLM"` en cuatro capas:

| Capa | Dónde | Hoy |
|---|---|---|
| Base de datos | `ramp_orders.crypto_asset` | `check (crypto_asset in ('USDC', 'XLM'))`; el ledger exige escala 7 solo para `XLM` y `USDC` |
| Cotización | `quote.ts` (`QuoteAsset`, `ASSET_DECIMALS`) | `to`/`from` solo USDC o XLM; error `invalid_asset` |
| Órdenes | `orders.ts` (`OrderAsset`, validación de `asset`) | `asset` solo USDC o XLM; el token compacto guarda `a: "USDC" \| "XLM"` |
| SDK | `packages/mongli-js/src/types.ts` (`Asset`), `client.ts` | `Asset = "USDC" \| "XLM"`; el cliente rechaza cualquier otro antes de llamar |

**Regla de Etherfuse:** no codificar identificadores de activos; leerlos de `GET /supported_assets` (autenticado), porque el emisor cambia entre sandbox y producción. En sandbox los Stablebonds (CETES, USTRY…) están en testnet con un emisor distinto al de producción, y **no hay faucet de USDC**.

Propuesta (para discutir, no decidida):

1. **Catálogo de activos permitido, cargado del proveedor.** Una tabla `assets` (o caché en memoria mientras no haya base) con `code`, `issuer`, `network`, `provider`, `decimals = 7` y `enabled`, llenada desde `GET /supported_assets?chain=stellar` del sandbox. El código nunca escribe `CETES` ni un `G…` de Etherfuse; los toma del catálogo. Sirve también como **lista blanca contra activos falsos** con el mismo código (hay muchos `MXN`/`MEX` dudosos en Horizon, ver investigacion/05 §2.4).
2. **Base de datos:** migración que cambia `crypto_asset` por `crypto_asset_code` + `crypto_asset_issuer` (nulo solo para XLM nativo), o por una referencia a `assets(id)`. El ledger ya acepta `asset_code ~ '^[A-Z0-9]{1,12}$'`, pero su clave de activo **no incluye el emisor**: dos activos con el mismo código y distinto emisor se mezclarían. Propuesta: clave `CODE:ISSUER` (o `assets.id`) y escala 7 para todo activo de Stellar.
3. **API:** `asset` acepta los alias de hoy (`"USDC"`, `"XLM"`, sin romper a nadie) o `"CODE:ISSUER"`, siempre validado contra el catálogo (`400 unsupported_asset` si no está). Las respuestas devuelven `asset: { code, issuer, network }` además del alias, para que nadie tenga que adivinar el emisor.
4. **SDK:** `Asset` pasa a `"USDC" | "XLM" | \`${string}:${string}\`` (o un objeto `{ code, issuer }`) y la validación local deja de cerrar la lista; el servidor decide. Subir versión menor con nota de compatibilidad.
5. **Lo que se informa al final:** qué activo entregó de verdad el sandbox (CETES, o USDC solo si el sandbox lo ofrece en Stellar), como promete la solicitud.

## 2. `/ramp/orders` (vivo) vs `/ramps/orders` (planeado)

| | `/api/v1/ramp/orders` | `/api/v1/ramps/orders` |
|---|---|---|
| Estado | **Vivo** (rampa de prueba) | **Planeado**: en `/openapi.json` como `beta`; hoy responde `501 not_implemented` |
| Estado de la orden | Token firmado (sin base de datos) | Necesita base de datos (clientes, wallets, cotización `rq_…`) |
| Entrada | `amountMxn`, `asset`, `destination` (G…), `webhookUrl` opcional | `direction`, `quote`, `customer` (`cus_…`), `wallet` (`wal_…`), `Idempotency-Key` |
| Depósito | SPEI **simulado** (`/simulate-deposit`) | CLABE y referencia SPEI del proveedor |
| Liquidación | Desde nuestra cuenta de testnet `GDPGQ…NAW2K` | Desde la cuenta del proveedor (Etherfuse sandbox) |

La solicitud dice que «la misma API» (`POST /api/v1/ramp/orders`) pasará a crear órdenes reales del sandbox. Opciones:

- **A (más fiel a la solicitud):** mantener `/ramp/orders` y agregar `provider: "etherfuse_sandbox" | "self_test"` en la respuesta; la entrada crece con `Idempotency-Key` obligatoria y, opcionalmente, `customer`. `/simulate-deposit` llama a `fiat_received` de Etherfuse cuando la orden es del sandbox. `/ramps/orders` se quita del OpenAPI o queda como alias futuro.
- **B:** construir `/ramps/orders` como está en el OpenAPI y dejar `/ramp/orders` solo para la rampa simulada. Más limpio, pero hay que explicar en el informe por qué la ruta cambió respecto a lo escrito.

**Decisión del equipo pendiente.** En cualquier caso: las órdenes del sandbox se cuentan aparte de las auto-liquidadas en `/evidencia`, y cada fila muestra el ID de orden de Etherfuse.

## 3. Estados: Etherfuse v2 → nuestros

Nuestros estados (los valida `status_transitions` en la base): `quote_created → awaiting_deposit → deposit_received → converting → sending → completed`, más `expired`, `failed`, `refund_pending`, `refunded`. El estado del proveedor se guarda aparte en `ramp_orders.provider_status` y **nunca** se usa como el nuestro.

| Etherfuse v2 | Nuestro estado | Notas |
|---|---|---|
| (cotización creada) | `quote_created` | La cotización de Etherfuse dura 2 min |
| `created` | `awaiting_deposit` | Trae `fundingInstructions` (CLABE, banco, referencia) |
| `funded` | `deposit_received` | En sandbox se provoca con `POST .../order/{id}/fiat_received` |
| `sourcingLiquidity` | `converting` | Nuevo en v2 |
| `claimable` | `sending` + marca `delivery: "claimable_balance"` | No tenemos estado `claimable`. Alternativa: agregarlo con una migración (`sending → claimable → completed`). **Por decidir.** Se muestra en `/reclamar/{id}` |
| `completed` | `completed` | La base exige `stellar_tx_hash` para un on-ramp completado: tomarlo de `deliveryTransactionId` |
| `failed` | `failed` | La base exige `failure_code` (p. ej. `provider_failed`) |
| `refunded` | `refund_pending` → `refunded` | Nuestras transiciones no permiten `failed → refunded` directo: registrar los dos pasos |
| `canceled` | `expired` si venció el `fundingDeadline` o si la cancelamos nosotros; con otro motivo, `failed` | No tenemos estado `canceled`. **Por decidir** si se agrega |
| `finalized` (solo v1) | — | No existe en v2; ignorarlo |

Regla: un aviso solo mueve la orden después de verificar su firma (JCS + HMAC, base64 URL-safe), revisar que no sea repetido (por `eventId`, que en v2 sí viene) y **confirmar con `GET .../order/{id}`**. Se responde 200 al guardar el aviso y se confirma después; lo que falle lo retoma el sondeo. Hecho en `api/v1/webhooks/etherfuse` y `api/v1/webhooks/deliver`.

**Avisos a la app del desarrollador** (`src/lib/server/order-events.ts`). Salen cuando la orden se queda en uno de estos estados. Los que solo cruza de camino no avisan, salvo `deposit_received`, que siempre avisa:

| Nuestro estado | Evento | `data.status` |
|---|---|---|
| `deposit_received` | `ramp.order.funded` | `sending` |
| `completed` | `ramp.order.completed` | `completed` |
| `failed` | `ramp.order.failed` | `failed` |
| `expired` | `ramp.order.expired` | `expired` |
| `refunded` | `ramp.order.refunded` | `refunded` |

## 4. Qué falta saber del sandbox

1. **Qué activos hay en Stellar testnet** según `GET /supported_assets` hoy, y si alguno es USDC (la solicitud dice «CETES, o USDC solo si el sandbox lo ofrece»).
2. **Desde qué cuenta llega la entrega** y si es siempre la misma (para separarla de `GDPGQ…` en `/evidencia`).
3. **Si `fiat_received` completa la orden solo** o hay que esperar más pasos, y cuánto tarda (las órdenes tardan 3–10 s en indexarse según la SDF).
4. **Si una orden `claimable` trae un hash** (`deliveryTransactionId`) antes del reclamo, para cumplir la regla «completado = con hash».
5. **Tope por cotización** en sandbox (investigacion/05 dice 500 MXN, `400 sandbox-limit-exceeded`); la meta es 100–500 MXN por orden.
6. **Una G por cliente:** la SDF reportó que cada `G…` solo se registra a un cliente. Cómo afecta a las 20+ órdenes y a los desarrolladores externos (¿una organización cliente por desarrollador, con la persona de prueba de KYC?).
7. **Persona de prueba de KYC** y si los contratos por API siguen dando 406 (usar la URL de onboarding si sí).
8. **Límites de tasa** del sandbox y si los webhooks aceptan `http` en sandbox (útil en local).
9. **Pagos tardíos:** si un SPEI llega a una orden `canceled`, ¿Etherfuse la reabre? Nuestra base permite `expired → deposit_received`.
10. **Comisiones** que devuelve la cotización del sandbox y si coinciden con nuestra cotización (DEX de mainnet + tipo de cambio). Decidir cuál se muestra.
