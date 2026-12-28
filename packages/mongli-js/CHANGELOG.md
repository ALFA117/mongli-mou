# Cambios de @mongli-mou/sdk

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones con
[SemVer](https://semver.org/lang/es/). Mientras la versión sea 0.x, un cambio menor puede romper
compatibilidad; lo anotamos siempre aquí.

## [0.2.0] - sin publicar

### Agregado

- Órdenes de rampa con el sandbox de Etherfuse: `provider` en `ramp.orders.create` y en `quote`,
  `ramp.wallets.register` (`POST /ramp/wallets`), `ramp.orders.cancel` (`POST /ramp/orders/{id}/cancel`)
  y `walletProofText`, el texto que firma la wallet para registrarse.
- `etherfuse` en la respuesta de `evidence()`: las órdenes que entregó Etherfuse. Cuenta las del rango de fechas y montos
  de `window`; las demás completadas van en `outside`.
- `replayed` en la respuesta de `ramp.orders.create`: la `Idempotency-Key` ya había creado esa orden.
- Eventos `ramp.order.funded`, `failed`, `expired` y `refunded`, además de `completed`, en las órdenes con
  `webhookUrl`, y `webhooks.deliveries()` (`GET /webhooks/deliveries`) con cada intento de entrega.
- `claimPageEs` (opcional) en los saldos reclamables: la página para reclamar en español (`/es/reclamar/…`).
- `MongliError.requestId`: el `X-Request-Id` de la respuesta, para reportar una falla.
- Los campos opcionales de entrada aceptan `undefined` explícito (`exactOptionalPropertyTypes`).
- `@mongli-mou/sdk/passkey`: wallets con passkey en la testnet sobre `smart-account-kit` 0.11.x, con el patrocinador de
  Mongli.mou como relayer. Incluye `createMongliPasskeyKit`, `createPasskeyWallet`, `connectPasskeyWallet` (reconexión
  desde otro dispositivo con el indexador), `fundTestnetWallet`, `payXlm`, `payToken` y `MONGLI_PASSKEY_TESTNET`.
  `smart-account-kit` y `@stellar/stellar-sdk` son dependencias opcionales: la raíz del SDK sigue sin dependencias.
- `mongli.sponsor.info()` y `mongli.sponsor.submit({ func, auth })` para `GET` y `POST /api/v1/sponsor`. El envío no se
  reintenta solo.
- `PasskeyWalletError.code`: `failed` (no salió, o entró y la red la rechazó: no se movieron fondos), `cancelled` (la
  persona canceló o dejó vencer el aviso de la passkey: no se firmó ni se envió nada), `unconfirmed` (se envió con
  `hash` pero no se confirmó a tiempo: consulta el hash antes de reintentar), `timeout` (no se sabe si salió: el
  relayer no respondió, se cayó la conexión o dio un 5xx ambiguo) o `invalid_amount`. El código se decide con lo que
  anota el relayer del kit (envió con hash, rechazó, o no se sabe) y con el tipo y `cause` del error del kit, no
  buscando «timeout» en el texto: cancelar el aviso de WebAuthn («The operation either timed out or was not
  allowed») ya no sale como `timeout`, y un `Failed to fetch` o un `504` del patrocinador ya no salen como `failed`.
  El error original queda en `err.cause`, y `createPasskeyWallet` también convierte en `PasskeyWalletError` los errores
  que el kit lanza (por ejemplo, cancelar la passkey al crearla).
- `createMongliPasskeyKit({ relayer })`: un relayer propio (objeto con `send(func, auth)`) para cuando el patrocinador
  de Mongli.mou no está disponible o la wallet agotó su cupo del día, sin cambiar las direcciones de las wallets.

### Cambiado

- **Puede romper:** el paquete se llama ahora `@mongli-mou/sdk` (antes `@mongli/sdk`, que nunca se publicó en npm: ese
  scope tiene otro dueño). Cambia los imports a `@mongli-mou/sdk` y `@mongli-mou/sdk/passkey`; la API es la misma.
- `ramp.orders.create` lleva `Idempotency-Key` automática (la API ya la exige) y se reintenta igual que un pago:
  repetir la misma llave devuelve la misma orden. Si el cliente tiene llave de API, ahora la envía.
- **Puede romper:** sin `provider`, la API manda los depósitos a USDC al sandbox de Etherfuse: de 50 a 500 MXN y solo a
  wallets registradas. Esas órdenes y el registro de wallets necesitan tu `sk_test_`, y cada app puede tener 3 órdenes
  sin depósito (20 entre todas): una más responde `429 pending_orders_limit`. Las órdenes en XLM las sigue pagando la
  cuenta de Mongli.mou; para pedirlo también en USDC, usa `provider: "self_test"`.
- En `RampOrderEventData`, `status` puede ser cualquier estado de la orden, y `settlement.from` puede ser `null`.
- **Puede romper** en TypeScript: `RampOrder` es una unión que se distingue por `provider`. En las de Etherfuse, `payment.clabe` y
  `payment.reference` pueden ser `null`, y `status` también puede ser `failed` o `refunded`.
- Reintentos: con la misma `Idempotency-Key`, el SDK también reintenta ante una red caída (`network_error`), un tiempo
  agotado (`timeout`, una sola vez) y `409 idempotency_in_progress` (respeta su `Retry-After`), siempre dentro de
  `maxRetries`. Antes un timeout llegaba al integrador, y si volvía a llamar sin llave propia pagaba dos veces. Los
  `POST` que no crean una orden ni mueven dinero siguen sin reintentarse.
- `secret_key_in_browser` también se lanza en React Native y Expo (`navigator.product === "ReactNative"`) y en la
  ventana de Electron (`process.type === "renderer"`); ahí tampoco se lee `MONGLI_SECRET_KEY` del entorno.
- `smart-account-kit` como dependencia opcional: `>=0.11.1 <0.12.0` en vez de exactamente `0.11.0`. 0.11.1 siempre
  verifica la prueba WebAuthn que recibe al reconectar (también en `connectWallet({ prompt: true })` y `{ fresh: true }`),
  aplica `acceptedWasmHashes` antes de firmar y ya no necesita el polyfill de `Buffer` en el navegador. El sitio y las
  pruebas del repositorio ya usan 0.11.1 y las pruebas automáticas de passkeys (`tests/sdk-passkey.test.ts`) pasan con
  esa versión; el punta a punta en testnet (`scripts/passkey-sponsor-e2e.mts`) todavía no se ha corrido con 0.11.1.
  **Puede romper:** quien tenga instalado `smart-account-kit` 0.11.0 tendrá un conflicto de `peerDependencies` y debe
  subir a 0.11.1.
- El relayer del kit es ahora uno del SDK (habla el mismo protocolo `{ func, auth }` con `sponsorUrl`) que conserva el
  estado HTTP y el código de error del patrocinador; los mensajes de `503 sponsor_unavailable`, `503 not_configured` (servidor sin
  `MONGLI_KEY_SECRET`) o `429
  sponsor_wallet_limit` llegan con su motivo. Lee el código y el mensaje en las mismas ubicaciones que el
  `RelayerClient` del kit (`code`, `errorCode`, `data.code`, `data.errorCode`, `data.message`, `error` con forma de
  código como `POOL_CAPACITY`) y manda `X-Client-Name: @mongli-mou/sdk` y `X-Client-Version` (el kit manda las suyas).
- **Puede romper:** `kit.relayer` ya no se puede reasignar. `createMongliPasskeyKit` lo instala como propiedad de solo
  lectura (asignarle otro valor lanza `TypeError` en modo estricto), porque la clasificación de errores depende de él.
  Para otro relayer usa las opciones `sponsorUrl` o `relayer`.
- Contrato del relayer propio (`sponsorUrl` u objeto `relayer`) para la clasificación: si ya envió la transacción,
  responde con su `hash` aunque sea un error; un 4xx o un `200` con `success: false` sin hash significa «no se envió»
  (`failed`); un 5xx sin hash, un `408`, una respuesta sin `success` booleano o un `send` que lanza cuentan como «no
  se sabe» (`timeout`).
- Operaciones cruzadas sobre un mismo kit: el relayer guarda cada envío con su número y cuenta las operaciones en
  curso. Si dos operaciones se cruzan, o hubo más de un envío desde que empezó una, ninguna usa la anotación del
  relayer: con el hash del kit da `unconfirmed` (o `failed` si entró y falló) y sin hash da `timeout`. Antes una podía
  quedarse con el envío de la otra (un pago que sí salió daba `failed`, o `unconfirmed` con el hash de otro pago).
  Cuando hay hash del kit, se prefiere al del relayer.
- Relayer por URL (`sponsorUrl`): el hash también se lee en `details.hash` y `data.details.hash` (acepta `0x`), y un
  código `WAIT_TIMEOUT` o `TIMEOUT` (el `WAIT_TIMEOUT` del plugin Channels de OpenZeppelin dice «It may still
  submit») cuenta como «puede haber salido» con cualquier estado HTTP: con hash da `unconfirmed` y sin hash `timeout`.
  Antes un `WAIT_TIMEOUT` en un 200 o un 4xx daba `failed` («puedes reintentar»). Un campo `hash` que no se puede
  validar (en la URL o en el relayer propio) da `timeout` en vez de `failed`.
- **Puede cambiar el código:** `sponsor_unavailable`, `not_configured`, `sponsor_low`, `rpc_busy` y `sponsored_tx_rejected` en un 5xx solo dan
  `failed` con el patrocinador de Mongli.mou (el de omisión o `${baseUrl}/sponsor`); con otra `sponsorUrl`, un 5xx
  sin hash da `timeout`.
- Sin hash del kit, si su error prueba que la operación no llegó a enviar (cancelación de la passkey o un código de
  antes de enviar), sale `cancelled` o `failed` sin mirar lo que anotó el relayer: una llamada directa al kit
  (`kit.transfer`, `kit.sendAndPoll`) cruzada con un `payXlm` que fallaba antes de enviar ya no le pasa su hash como
  `unconfirmed`. Y un hash del kit gana sobre una cancelación en la cadena de causas: nunca sale `cancelled` con una
  transacción enviada.
- Con un kit que no creó `createMongliPasskeyKit`, solo da `failed` sin hash una lista explícita de códigos del kit de
  antes de enviar (configuración, estado de la wallet, credencial, WebAuthn, simulación, firmantes y validación). El
  `3004 CREDENTIAL_DEPLOYMENT_FAILED`, con el que el kit envuelve un relayer caído al desplegar, ahora da `timeout`.
- `fundTestnetWallet` va por RPC sin el relayer: un fallo sin hash que no sea de antes de enviar da `timeout` (antes
  `failed`), porque el kit reporta igual un fallo de Friendbot que uno del RPC después de enviar.
- Tipos al día con la API: `RampOrder.depositAccepted` (si `simulateDeposit()` todavía liquida la orden),
  `EmailVerification.emailAscii` (dominio en punycode), `stale` y `ageSeconds` en `fx` y `dex` de las cotizaciones
  (`StaleMark`, `QuoteFx`), `dex.xlmPerUsdc` puede ser `null` en el depósito y `dex.usdcOut` en el retiro con USDC, y en
  `SponsorInfo` los `verifiers` del despliegue y los topes `maxInstructions`, `maxWriteBytes` y `maxFootprintEntries`.
  **Puede romper** en TypeScript estricto: `dex.xlmPerUsdc` del depósito ya no es siempre `number`.

### Quitado

- `createMongliPasskeyKit({ sponsorUrl: null })`: nunca funcionó (una cuenta inteligente no puede pagar su comisión y
  el kit quedaba sin quien pagara). Ahora `null` o una URL vacía lanzan un error claro; usa el patrocinador de
  Mongli.mou o tu propio relayer.

### Documentado

- `no_trustline` y `trustline_full` en `POST /payments`: `400` antes de enviar y `409` si la red rechaza el envío.
  Compara `err.code`, no el `status`.

## [0.1.0] - 2026-12-05

Primera versión. Sin publicar en npm: se instala desde el repositorio.

### Agregado

- Cliente `new Mongli({ apiKey, baseUrl })` con recursos para todo `/api/v1`:
  `verify.email/clabe/rfc/curp/stellar`, `quote`, `ramp.orders.create/get/simulateDeposit`,
  `ramp.evidence`, `status`, `network`, `keys.create`, `me`, `webhooks.secret/test`.
- Recursos para pagos y saldos reclamables en testnet: `payments.create/get` y `claims.create/get`
  (`POST /api/v1/payments`, `GET /api/v1/payments/{id}`, `POST /api/v1/claims`, `GET /api/v1/claims/{id}`).
- Montos siempre como texto decimal; un número se rechaza antes de salir a la red.
- `Idempotency-Key` automática (`crypto.randomUUID`) en los POST que mueven dinero
  (`ramp.orders.simulateDeposit`, `payments.create`, `claims.create`), sobreescribible por llamada.
- Reintentos con espera exponencial y `Retry-After` solo en 429 y 5xx, y solo cuando repetir es
  seguro (GET, o POST que mueve dinero con `Idempotency-Key`; en `/keys`, `/ramp/orders`,
  `/webhooks/test` y `/verify/*` el servidor ignora la llave y no se reintenta).
- Tiempo máximo por intento con `AbortSignal` (130 s en los métodos que mueven dinero, 60 s en los
  demás; `timeoutMs` de hasta 2,147,483,647 ms) y cancelación con `signal`.
- `MongliError` con `status`, `code`, `message`, `toProblem()` (RFC 9457), `retryAfter`, `rateLimit`
  e `idempotencyKey`; entiende el formato actual `{ error: { code, message } }` y `application/problem+json`.
- `webhooks.verify` / `verifyWebhook` compatible con Standard Webhooks v1, con WebCrypto (sin
  `node:crypto`), tolerancia de 5 min y comparación en tiempo constante.
- Bloqueo de `sk_test_` en el navegador (páginas y Web Workers) y rechazo de llaves `*_live_`: todo
  es testnet. `verify.stellar`, `ramp.orders.create` y los pagos rechazan una semilla `S…` antes de
  enviarla.
- `422 idempotency_mismatch` documentado: reusar una llave con otro cuerpo lanza `MongliError`.
