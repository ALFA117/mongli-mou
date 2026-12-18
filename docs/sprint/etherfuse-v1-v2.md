# Etherfuse: llamadas `/ramp/...` (v1) y su equivalente en v2

> Nota de preparación del sprint (**no cobrable**: es lectura de documentación pública, no entregable). 7-dic-2026.
> Fuente: documentación pública de Etherfuse, leída el 7-dic-2026:
> - Guía de migración: https://docs.etherfuse.com/migration-guide
> - Simular fiat recibido: https://docs.etherfuse.com/api-reference/sandbox/simulate-fiat-received.md
> - Simular resultado de KYB: https://docs.etherfuse.com/api-reference/sandbox/simulate-a-kyb-result.md
> - Verificar webhooks: https://docs.etherfuse.com/guides/verifying-webhooks.md
> - Crear orden: https://docs.etherfuse.com/api-reference/orders/create-order.md
> - Preparar reclamo: https://docs.etherfuse.com/api-reference/orders/prepare-claim.md
> - Índice: https://docs.etherfuse.com/llms.txt
>
> **La v1 deja de funcionar el 17-ene-2027** (guía de migración). El sprint (4-ene a 2-feb-2027) cruza esa fecha: todo lo que se construya va directo a v2.
> No se descargó ni se copió código de terceros. Lo que no se pudo confirmar en la documentación dice **por confirmar**.

## Para qué sirve esta tabla

Mongli.mou **todavía no llama a Etherfuse** (la rampa de hoy simula el SPEI y liquida desde nuestra cuenta de testnet). La tabla sirve para portar el patrón del cliente de Etherfuse del Regional Starter Pack (Apache-2.0), que está escrito contra rutas `/ramp/...` de v1, y para leer ejemplos de la comunidad sin copiar rutas que dejarán de existir.

En v2, `...` significa `/organization/{organizationId}`. El `customerId` de v1 es el `organizationId` de v2. Base del sandbox: `https://api.sand.etherfuse.com`; producción: `https://api.etherfuse.com`.

## Identidad y socio

| v1 | v2 | Estado |
|---|---|---|
| `GET /ramp`, `GET /ramp/me` | `GET /me` | Confirmado |
| `PUT /ramp/partner-fee` | `PATCH /me` | Confirmado |

## Clientes (organizaciones) y miembros

| v1 | v2 | Estado |
|---|---|---|
| `GET`/`POST /ramp/customers` | `GET /organizations` | Confirmado |
| `GET /ramp/customer/{customer_id}` | `GET /organization/{organizationId}` | Confirmado |
| `POST /ramp/organization` | `POST /organization` (ya no acepta `wallets`) | Confirmado |
| `PUT /ramp/organization/{org_id}/name` | `PATCH /organization/{organizationId}` (campo `displayName`) | Confirmado |
| `POST /ramp/organization/{id}/member` | `POST .../member` | Confirmado |
| `GET /ramp/organization/{id}/member` | `GET .../members` | Confirmado |
| `DELETE /ramp/organization/{id}/member/{customer_id}` | `DELETE .../member/{memberId}` | Confirmado |
| `DELETE /ramp/organization/{id}/member/invite/{email}` | `DELETE .../member_invite/{email}` | Confirmado |
| `GET /ramp/customer/{customer_id}/organization` | `GET /member/{memberId}/organizations` | Confirmado |

## KYC / KYB

| v1 | v2 | Estado |
|---|---|---|
| `GET /ramp/customer/{customer_id}/kyc` | `GET .../kyc` | Confirmado |
| `POST /ramp/customer/{customer_id}/verification` (y `/documents`, `/questionnaire`, `/import`) | `POST .../verification` (mismas subrutas) | Confirmado |
| `GET /ramp/verification/occupations` | `GET /verification/occupations` | Confirmado |
| `GET /ramp/organization/{id}/kyb/status` | `GET .../kyb` | Confirmado |
| (equivalente v1 no documentado) | `POST .../kyb/simulate` (solo sandbox; `result: approved \| denied`; responde 202 y luego llega `kybUpdated`) | v2 confirmado; equivalente v1 **por confirmar** |

## Cuentas de pago (CLABE y wallets)

| v1 | v2 | Estado |
|---|---|---|
| `POST /ramp/customer/{customer_id}/bank-account` | `POST .../payment_account` con `kind: "bank"` | Confirmado |
| `POST /ramp/wallet` | `POST .../payment_account` con `kind: "wallet"` | Confirmado |
| `POST /ramp/customer/{customer_id}/wallet` | `POST .../payment_account` con `kind: "wallet"` | Confirmado |
| `GET /ramp/bank-account/{id}` | `GET .../payment_account/{id}` | Confirmado |
| `GET /ramp/wallet/{id}` | `GET .../payment_account/{id}` | Confirmado |
| `GET`/`POST /ramp/bank-accounts`, `GET`/`POST /ramp/wallets` y variantes por cliente | `GET .../payment_accounts` | Confirmado |
| `DELETE /ramp/wallet/{wallet_id}` | Sin equivalente | Confirmado |

## Activos y saldos

| v1 | v2 | Estado |
|---|---|---|
| `GET /ramp/assets` | `GET /supported_assets` (ya no trae saldos) | Confirmado |
| `GET /ramp/balances` | `GET .../payment_account/{id}/balances` | Confirmado |

## Cotizaciones, órdenes y swaps

| v1 | v2 | Estado |
|---|---|---|
| `POST /ramp/quote` | `POST /organization/{organizationId}/quote` | Confirmado |
| `POST /ramp/swap` | Una cotización entre dos wallets de la misma cadena y luego una orden | Confirmado |
| `GET /ramp/order/{id}` | `GET .../order/{id}` | Confirmado |
| `GET`/`POST /ramp/orders`, `GET`/`POST /ramp/customer/{customer_id}/orders` | `GET /orders` (para listar). Crear: `POST /organization/{organizationId}/order` con `{ quoteId, memo? }` (el `id` de la orden es el `quoteId`; `memo` ≤ 255 caracteres) | Confirmado |
| `POST /ramp/order/{id}/cancel` | `POST .../order/{id}/cancel` | Confirmado |
| `POST /ramp/order/{id}/regenerate_tx` | `POST .../order/{id}/funding_instructions/refresh` | Confirmado |
| `POST /ramp/swap/{id}/regenerate_tx` | `POST .../order/{id}/funding_instructions/refresh` | Confirmado |
| `GET`/`POST /ramp/order/{id}/approvals` | Campo `authorization` de la orden y `POST .../order/{id}/authorization` | Confirmado |
| `POST /ramp/evm/approve` | Sin equivalente | Confirmado |
| (equivalente v1 no documentado) | `POST .../order/{id}/claim`: prepara el reclamo de una orden `claimable` (sin cuerpo; responde 202) | v2 confirmado; equivalente v1 **por confirmar** |
| (equivalente v1 no documentado) | `POST .../order/{id}/fiat_received` con `{ "amount": "1000" }` (solo sandbox; 403 en producción). Simula el SPEI | v2 confirmado; equivalente v1 **por confirmar** |

## Estados de cuentas del socio

| v1 | v2 | Estado |
|---|---|---|
| `GET /ramp/partner-statements` (y `/{year}-{month}/csv`, `/pdf`) | Sin equivalente en la API: se ven en la app de Etherfuse (Statements > Earnings) | Confirmado |

## Estados de la orden

| v1 | v2 |
|---|---|
| `finalized` | **`completed`** (en v2 no existe `finalized`) |
| — | `sourcingLiquidity` (nuevo) |
| — | `claimable` (nuevo) |
| `created`, `funded`, `completed`, `failed`, `canceled`, `refunded` | Igual |

## Webhooks

| v1 | v2 |
|---|---|
| `order_updated`, `swap_updated` | `orderUpdated` |
| `bank_account_updated` | `paymentAccountUpdated` |
| `kyc_updated` | `kycUpdated` |
| `kyb_updated` | `kybUpdated` |
| `customer_updated` | Sin equivalente |

- Las suscripciones de v2 se crean aparte, **una por tipo de evento**, con `POST /webhook_subscription`. Las de v1 siguen mandando cargas de v1.
- El secreto de v2 es de 32 bytes en **base64 URL-safe** (con `=`); un decodificador base64 estándar da una llave equivocada. Se entrega una sola vez.
- Firma: header `X-Signature: sha256=<hex>`, HMAC-SHA256 sobre el **JSON canonizado RFC 8785 (JCS)**, no sobre el cuerpo crudo. `json.dumps(sort_keys=True)` no basta.
- Hasta 3 intentos separados 5 s; sin reintento tras 400/401/403/404/405/410/422; lo abandonado no se reenvía (leer con `GET`).
- Los listeners de WebSocket de v1 se cambian por webhooks.

## Otros cambios que rompen

- Cotización: `blockchain` y `walletAddress` pasan a ser `source` y `destination` (referencias a cuentas de pago); `quoteAssets.sourceAsset` → `sourceAsset`; `quoteAssets.targetAsset` → `destinationAsset`; `partnerFeeBps` → `partnerFeeBpsOverride`.
- Orden: se quitan `orderId`, `bankAccountId`, `cryptoWalletId`, `publicKey`, `direction`, `feePayer` y `useAnchor`; ahora recibe `quoteId` y `memo` opcional. La respuesta usa `fundingInstructions` en lugar de los campos de depósito de v1 y de `burnTransaction`.
- Enums y llaves en camelCase; listas con `pageSize` y `pageNumber`.
- Errores en `application/problem+json` con `type` (salvo `/auth` y `/lookup`, que conservan su formato).
- Autenticación: la guía no describe cambios; la misma API key sirve en las dos versiones, y `POST /auth/token` y `/auth/launch` no cambian.

## Por confirmar antes de escribir el cliente

> **17-dic-2026:** el punto 2 ya está resuelto (la transacción llega en `claimInstructions.preparedTransaction`, por `orderUpdated` o `GET`), y los webhooks v2 ahora traen `eventId`. Ver [D1-decisiones.md](D1-decisiones.md).

1. Equivalentes v1 de `kyb/simulate`, `fiat_received` y `claim` (no aparecen en la guía de migración; no hacen falta si vamos directo a v2).
2. Cómo se obtiene la transacción preparada del reclamo después del 202 de `POST .../claim` (¿llega en la orden o en `orderUpdated`?).
3. Si el Regional Starter Pack ya publicó una versión v2 de su cliente de Etherfuse (si existe, portarla en lugar de traducir la de v1).
