# Cambios de @mongli/sdk

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y versiones con
[SemVer](https://semver.org/lang/es/). Mientras la versión sea 0.x, un cambio menor puede romper
compatibilidad; lo anotamos siempre aquí.

## [0.2.0] - sin publicar

### Agregado

- `@mongli/sdk/passkey`: wallets con passkey en la testnet sobre `smart-account-kit` 0.11.x, con el patrocinador de
  Mongli.mou como relayer. Incluye `createMongliPasskeyKit`, `createPasskeyWallet`, `connectPasskeyWallet` (reconexión
  desde otro dispositivo con el indexador), `fundTestnetWallet`, `payXlm`, `payToken` y `MONGLI_PASSKEY_TESTNET`.
  `smart-account-kit` y `@stellar/stellar-sdk` son dependencias opcionales: la raíz del SDK sigue sin dependencias.
- `mongli.sponsor.info()` y `mongli.sponsor.submit({ func, auth })` para `GET` y `POST /api/v1/sponsor`. El envío no se
  reintenta solo.
- `PasskeyWalletError.code`: `failed`, `unconfirmed` (se envió con `hash` pero no se confirmó a tiempo: consulta el hash
  antes de reintentar), `timeout` (el patrocinador no respondió y no hay hash) o `invalid_amount`.

### Cambiado

- Reintentos: con la misma `Idempotency-Key`, el SDK también reintenta ante una red caída (`network_error`), un tiempo
  agotado (`timeout`, una sola vez) y `409 idempotency_in_progress` (respeta su `Retry-After`), siempre dentro de
  `maxRetries`. Antes un timeout llegaba al integrador, y si volvía a llamar sin llave propia pagaba dos veces. Los
  `POST` que no mueven dinero siguen sin reintentarse.
- `secret_key_in_browser` también se lanza en React Native y Expo (`navigator.product === "ReactNative"`) y en la
  ventana de Electron (`process.type === "renderer"`); ahí tampoco se lee `MONGLI_SECRET_KEY` del entorno.
- `smart-account-kit` como dependencia opcional: `^0.11.0` en vez de exactamente `0.11.0`, para aceptar 0.11.1 (que
  siempre verifica la prueba WebAuthn al reconectar) sin conflictos de `peerDependencies`.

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
