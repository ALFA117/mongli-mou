# @mongli-mou/sdk

SDK oficial de TypeScript para la API de [Mongli.mou](https://mongli-mou.vercel.app/desarrolladores).
Verifica datos mexicanos (correo, CLABE, RFC, CURP), cotiza pesos contra USDC y XLM, crea órdenes de
rampa, paga en la testnet de Stellar y verifica webhooks firmados.

> **Todo es testnet.** Los datos SPEI de la rampa son **de prueba** (no transfieras dinero) y el
> depósito se simula. Las liquidaciones y los pagos son **reales en la testnet de Stellar**: se ven
> en el explorador, pero no tienen valor. Las llaves `*_live_` no existen y el SDK las rechaza.

- Sin dependencias: usa `fetch` y WebCrypto nativos. Node 20 o más reciente, Deno, Bun, Vercel Edge y
  Cloudflare Workers.
- Tipado completo de cada respuesta.
- Montos siempre como texto decimal (`"25.00"`), nunca como número.
- `Idempotency-Key` automática en los POST que crean una orden o mueven dinero.
- Reintentos con espera exponencial (también ante red caída o tiempo agotado) solo cuando repetir es seguro.
- Errores con `status`, `code` estable y mensaje en español (RFC 9457).
- Licencia Apache-2.0.

## Inicio rápido (menos de 15 minutos)

### 1. Instala el SDK desde el repositorio (3 min)

El paquete todavía no está en npm. Compílalo y empaquétalo desde el repositorio público de Mongli.mou
([github.com/ALFA117/mongli-mou](https://github.com/ALFA117/mongli-mou)):

```bash
git clone https://github.com/ALFA117/mongli-mou mongli-mou && cd mongli-mou
pnpm install
cd packages/mongli-js && pnpm pack   # compila dist/ desde cero y genera mongli-mou-sdk-0.2.0.tgz

# En tu proyecto
npm pkg set type=module   # los ejemplos usan import y await de nivel superior
pnpm add /ruta/a/mongli-mou/packages/mongli-js/mongli-mou-sdk-0.2.0.tgz
# o con npm: npm install /ruta/a/…/mongli-mou-sdk-0.2.0.tgz
# Solo para firmar el registro de tu wallet en el paso 3; la raíz del SDK no lo necesita
pnpm add @stellar/stellar-sdk
```

¿Sin el repositorio a mano? Todo lo que hace el SDK es la API REST: el quickstart con curl de
[/en#quickstart](https://mongli-mou.vercel.app/en#quickstart) (en inglés) no necesita instalar nada.

### 2. Crea tus llaves de prueba (2 min)

Entra a [/consola](https://mongli-mou.vercel.app/consola) y crea un par de llaves:

- `sk_test_…` es **secreta**: va solo en tu servidor, en una variable de entorno.
- `pk_test_…` es pública: puede ir en el navegador y solo identifica tu app.

```bash
# .env.local de tu servidor (nunca en el repositorio ni en el navegador)
MONGLI_SECRET_KEY=sk_test_...
```

También puedes crearlas desde código (5 pares por hora por IP). La `sk_test` no se vuelve a mostrar:

```ts
import { Mongli } from "@mongli-mou/sdk";

const { secretKey, publishableKey, expiresAt } = await new Mongli().keys.create();
```

Las llaves de prueba vencen a los 30 días y todavía no se pueden revocar. Si se filtra una, deja de
usarla y crea otra.

### 3. Una wallet de la testnet de Stellar (3 min)

El USDC de la rampa lo entrega el **sandbox de Etherfuse**, y solo a wallets de prueba registradas. La
tuya tiene que existir en testnet, no existir en la red principal y tener trustline al USDC de prueba de
Circle. Con la [CLI de Stellar](https://developers.stellar.org/docs/tools/cli):

```bash
stellar keys generate prueba --network testnet --fund
stellar tx new change-trust --source-account prueba --network testnet \
  --line "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
# Solo en tu máquina, nunca en el repositorio
export TEST_WALLET_SECRET="$(stellar keys secret prueba)"
```

Regístrala una sola vez, con tu `sk_test_`. La llave de la wallet no se manda: firma un texto (SEP-53) que prueba que
la wallet es tuya.

```ts
import { Keypair } from "@stellar/stellar-sdk";
import { Mongli, MongliError, walletProofText } from "@mongli-mou/sdk";

// Sin apiKey, el SDK lee MONGLI_SECRET_KEY del entorno.
const mongli = new Mongli();
const wallet = Keypair.fromSecret(process.env.TEST_WALLET_SECRET!);
const address = wallet.publicKey();

const { ready } = await mongli.ramp.wallets.register({
  address,
  signature: Buffer.from(wallet.signMessage(walletProofText(address))).toString("base64"),
});
```

### 4. Tu primera orden de rampa (5 min)

Sigue en el mismo archivo del paso 3:

```ts
// 1. Orden de PRUEBA en USDC: Etherfuse la cotiza y la procesa. Montos como texto, de 50 a 500 MXN.
const orden = await mongli.ramp.orders.create({
  amountMxn: "200.00",
  destination: address, // la wallet que registraste
});
console.log(orden.id, orden.provider, orden.status); // onr_test_…  etherfuse_sandbox  awaiting_deposit
console.log(orden.payment.note); // «Datos del sandbox de Etherfuse: no transfieras dinero…»

// Guarda orden.token: es la única forma de consultar o liquidar la orden.
// ¿Reintentas tú, por ejemplo desde una cola? Pasa siempre la misma llave y recibes la misma orden, no otra:
//   mongli.ramp.orders.create({ … }, { idempotencyKey: `pedido-${pedido.id}` })

// 2. Simula el SPEI. Etherfuse entrega USDC de prueba en la testnet de Stellar unos 2 minutos después.
//    Repetirlo no paga dos veces: cada orden acepta un solo depósito.
let estado = await mongli.ramp.orders.simulateDeposit(orden.id, orden.token);
while (estado.status === "sending" || estado.status === "awaiting_deposit") {
  await new Promise((listo) => setTimeout(listo, 5_000));
  estado = await mongli.ramp.orders.get(orden.id, orden.token);
}

if (estado.settlement.hash) {
  console.log(estado.settlement.amount, estado.settlement.asset); // 10.0057647 USDC
  console.log(estado.settlement.explorerUrl); // stellar.expert, testnet
}
```

Errores que conviene manejar al crear la orden:

| `code` | Qué hacer |
|---|---|
| `destination_not_registered` | Registra la wallet con `ramp.wallets.register()` |
| `destination_not_ready` | Etherfuse todavía la está revisando: espera unos segundos |
| `no_trustline` | Agrega la trustline al USDC de prueba de Circle |
| `amount_in_use` | Hay otra orden en espera por ese mismo monto y Etherfuse no aceptó la tuya: cambia los centavos (`"200.01"`) o cancela la otra con `ramp.orders.cancel()` |
| `amount_too_high` | El sandbox acepta hasta 500 MXN por orden |
| `missing_api_key` | Las órdenes de Etherfuse necesitan tu `sk_test_` |
| `pending_orders_limit` | Ya hay 3 órdenes sin depósito de tu app, o 20 entre todas: simula el depósito de una, cancélala o espera lo que diga `err.retryAfter` |

#### Sin Etherfuse: XLM o `provider: "self_test"`

Las órdenes en XLM y las que piden `provider: "self_test"` las paga la cuenta de testnet de
Mongli.mou, hasta 20,000 MXN por orden (llegan como máximo 25 USDC o 50 XLM de prueba). La wallet solo
necesita existir en testnet, y `simulateDeposit` ya responde con el hash:

```ts
const xlm = await mongli.ramp.orders.create({ amountMxn: "200.00", asset: "XLM", destination: address });
try {
  const pagada = await mongli.ramp.orders.simulateDeposit(xlm.id, xlm.token);
  console.log(pagada.status, pagada.settlement.hash); // completed  …
} catch (err) {
  if (!(err instanceof MongliError && err.code === "settlement_pending")) throw err;
  // Horizon de testnet todavía no confirma. Consulta en un momento: no se pagará dos veces.
  const consulta = await mongli.ramp.orders.get(xlm.id, xlm.token);
  // awaiting_deposit con depositAccepted: true → puedes volver a simular (no paga dos veces).
  // depositAccepted: false → la orden ya venció: consulta hasta ver completed o expired (definitivo).
  console.log(consulta.status, consulta.depositAccepted);
}
```

### 5. Verifica un webhook (3 min)

Pide tu secreto `whsec_…` una vez y guárdalo como variable de entorno:

```ts
const { secret } = await mongli.webhooks.secret();
// MONGLI_WEBHOOK_SECRET=whsec_...
```

Recibe y verifica los eventos. Ejemplo con un route handler de Next.js (`app/webhooks/mongli/route.ts`):

```ts
import { verifyWebhook, WebhookVerificationError } from "@mongli-mou/sdk";

export async function POST(request: Request) {
  const cuerpo = await request.text(); // CRUDO: re-serializar el JSON rompe la firma
  try {
    const evento = await verifyWebhook(cuerpo, request.headers, process.env.MONGLI_WEBHOOK_SECRET!);
    // Deduplica con request.headers.get("webhook-id"): es el mismo en cada reintento.
    console.log(evento.type, evento.data);
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof WebhookVerificationError) return new Response(err.code, { status: 400 });
    throw err;
  }
}
```

Con tu receptor publicado en una URL `https`, pide un evento de ejemplo (simulado y firmado):

```ts
const prueba = await mongli.webhooks.test({ url: "https://tuapp.mx/webhooks/mongli", type: "ramp.order.completed" });
console.log(prueba.delivered, prueba.attempts);
```

Para recibir los de tus órdenes, créalas con `webhookUrl`: así no tienes que consultar el estado. Llegan
`ramp.order.funded` (entró el depósito), `ramp.order.completed` (con el hash), `ramp.order.failed`,
`ramp.order.expired` y `ramp.order.refunded`:

```ts
const orden = await mongli.ramp.orders.create({ amountMxn: "200.00", destination: address, webhookUrl: "https://tuapp.mx/webhooks/mongli" });
```

Si tu receptor no contesta `2xx` en 5 segundos, se reintenta 10 veces en unos 3 días: a los 5 s, 5 min, 30 min, 2 h,
5 h, 10 h, 14 h, 20 h y 24 h del intento anterior, siempre con el mismo `webhook-id`. Con `410` dejamos de intentar.
Los reintentos pueden llegar después de un evento más nuevo: guíate por `data.status`. Para ver qué contestó:

```ts
const { deliveries } = await mongli.webhooks.deliveries({ order: orden.id });
console.log(deliveries[0]?.status, deliveries[0]?.attempts); // delivered  [{ attempt: 1, status: 204, … }]
```

Para probar tu receptor sin red, firma tú mismo un evento con el mismo algoritmo:

```ts
import { signWebhook } from "@mongli-mou/sdk";

const cuerpo = JSON.stringify({ type: "ramp.order.created", timestamp: new Date().toISOString(), data: {} });
const ts = Math.floor(Date.now() / 1000);
const firma = await signWebhook(process.env.MONGLI_WEBHOOK_SECRET!, "msg_prueba", ts, cuerpo);
// Manda cuerpo con webhook-id: msg_prueba, webhook-timestamp: ts y webhook-signature: firma.
```

La verificación sigue [Standard Webhooks v1](https://www.standardwebhooks.com/): exige
`webhook-id`, `webhook-timestamp` y `webhook-signature`, rechaza envíos de hace más de 5 minutos (o
del futuro) y compara las firmas en tiempo constante.

## Referencia

| Método | Endpoint | Llave |
|---|---|---|
| `verify.email(email)` | `POST /verify/email` | opcional |
| `verify.clabe(clabe)` | `POST /verify/clabe` | opcional |
| `verify.rfc(rfc)` | `POST /verify/rfc` | opcional |
| `verify.curp(curp)` | `POST /verify/curp` | opcional |
| `verify.stellar(address, { network })` | `POST /verify/stellar` | opcional |
| `quote({ amount, to, provider? })` · `quote({ amount, from })` | `GET /quote` | opcional |
| `status()` | `GET /status` | no |
| `network()` | `GET /network` | no |
| `keys.create()` | `POST /keys` | no |
| `me()` | `GET /me` | `sk_test` |
| `webhooks.secret()` | `GET /webhooks/secret` | `sk_test` |
| `webhooks.test({ url, type })` | `POST /webhooks/test` | `sk_test` |
| `webhooks.deliveries({ order? })` | `GET /webhooks/deliveries` | `sk_test` |
| `webhooks.verify(payload, headers, whsec)` | local | no |
| `ramp.wallets.register({ address, signature })` | `POST /ramp/wallets` | `sk_test` |
| `ramp.orders.create({ amountMxn, asset?, destination, provider?, webhookUrl? })` | `POST /ramp/orders` | `sk_test` con Etherfuse o con `webhookUrl`; si no, opcional |
| `ramp.orders.get(id, token)` | `GET /ramp/orders/{id}` | no (token `ord_`) |
| `ramp.orders.simulateDeposit(id, token)` | `POST /ramp/orders/{id}/simulate-deposit` | no (token `ord_`) |
| `ramp.orders.cancel(id, token)` | `POST /ramp/orders/{id}/cancel` (solo Etherfuse, sin depósito) | no (token `ord_`) |
| `ramp.evidence()` | `GET /ramp/evidence` (órdenes que pagó nuestra cuenta) | no |
| `evidence({ limit? })` | `GET /evidence` (rampa, pagos, saldos reclamables y, en `etherfuse`, las entregas de Etherfuse) | no |
| `payments.create({ destination, asset, amount, webhookUrl })` | `POST /payments` | `sk_test` |
| `payments.get(id)` | `GET /payments/{id}` | `sk_test` |
| `claims.create({ destination, asset, amount, expiresInDays, webhookUrl })` | `POST /claims` | `sk_test` |
| `claims.get(id)` | `GET /claims/{id}` | `sk_test` |

«Opcional»: con `sk_test` el límite sube de 60 a 300 peticiones por minuto. Una `pk_test` solo
identifica tu app. El token de la orden viaja en el encabezado `X-Order-Token`, no en la URL.

### Pagos y saldos reclamables (reales en testnet)

Salen de la cuenta de Mongli.mou en testnet: XLM o USDC de prueba, sin valor. Tope de la beta: 10 XLM
o 10 USDC por movimiento. Si la cuenta de testnet queda debajo de su piso y Friendbot no la recarga, la
API responde `503 treasury_low` y no envía nada.

```ts
const pago = await mongli.payments.create({ destination: "G…", asset: "XLM", amount: "5.00" });
console.log(pago.id, pago.status, pago.explorerUrl); // pay_…  completed  stellar.expert (testnet)

const saldo = await mongli.claims.create({ destination: "G…", asset: "XLM", amount: "5.00", expiresInDays: 7 });
console.log(saldo.balanceId, saldo.status); // pending hasta que el destino lo reclame

// Más tarde: estado leído de Horizon de testnet (solo ves los de tu app)
await mongli.payments.get(pago.id);
await mongli.claims.get(saldo.id); // pending · claimed · expired · reclaimed
```

- Si la cuenta `G…` no existe y el activo es XLM, el pago la crea (mínimo 1 XLM).
- En USDC, el destino necesita trustline al USDC de prueba de Circle. Si no la tiene, la API responde `no_trustline`
  (o `trustline_full` si no le cabe el monto): `400` cuando lo detecta antes de enviar y `409` cuando la red rechaza
  el envío (por ejemplo, si quitaron la trustline en ese momento). Compara solo `err.code`, no el `status`.
- Con `webhookUrl` recibes `payment.completed` o `claim.created`, firmado con tu `whsec_`. Estos dos se intentan 3 veces en unos 15 segundos y no quedan registrados; los de la rampa sí (ver «Verifica un webhook»).
- Por ahora solo cuentas `G…`: los contratos `C…` y las cuentas `M…` responden `400 unsupported_destination`.

### Wallets con passkey y comisiones patrocinadas (`@mongli-mou/sdk/passkey`)

Wallets de cuenta inteligente en la testnet de Stellar que se controlan con una passkey (Face ID, huella o
la llave del sistema), sin frase de recuperación. La comisión de red la paga el patrocinador de Mongli.mou
(`/api/v1/sponsor`), así que la persona no necesita XLM para empezar. Corre en el navegador.

Necesita dos dependencias opcionales, solo si usas este módulo (y Node 22.12 o más reciente si lo corres fuera del
navegador, como piden esas dos librerías):

```bash
pnpm add smart-account-kit@^0.11.1 @stellar/stellar-sdk@^17.5.0
```

`npm audit` marca 5 avisos altos: vienen de una versión vieja de `axios` que pide `@stellar/stellar-sdk`, no de este
paquete (sin el módulo de passkey no aparece ninguno). Para quitarlos, fija `axios` en tu `package.json` con
`"overrides": { "axios": ">=1.22.0" }` (en pnpm 12, en `overrides:` de `pnpm-workspace.yaml`). Es lo que usamos aquí.

El SDK pide `smart-account-kit` 0.11.1 o más reciente dentro de 0.11.x (`>=0.11.1 <0.12.0`; lo probamos con 0.11.1): al
reconectar (`connectPasskeyWallet`) siempre verifica la prueba WebAuthn que recibe.

```ts
import {
  createMongliPasskeyKit,
  createPasskeyWallet,
  connectPasskeyWallet,
  fundTestnetWallet,
  payXlm,
} from "@mongli-mou/sdk/passkey";

const kit = createMongliPasskeyKit({ appName: "Mi app (testnet)" });

// Primera vez: crea la passkey y despliega la wallet (comisión patrocinada).
const wallet = await createPasskeyWallet(kit, "ana@example.com");
console.log(wallet.contractId); // C…

await fundTestnetWallet(kit); // XLM de prueba con Friendbot, solo testnet

// La passkey firma; el patrocinador pone la comisión.
const { hash } = await payXlm(kit, "GDESTINO…", "2.5");

// Otro día u otro dispositivo con la misma passkey sincronizada:
await connectPasskeyWallet(kit); // sesión guardada o, si no hay, pide la passkey y busca la wallet
```

- `kit` es un `SmartAccountKit` normal: todo lo demás del kit (firmantes, políticas, `kit.transfer`) sigue disponible.
  Esas llamadas directas no pasan por la clasificación de errores del SDK (ver «Operaciones en paralelo» abajo).
- **Qué patrocina y qué no:** solo desplegar la wallet (con el WASM de cuenta aceptado, firmantes WebAuthn del
  verificador aceptado y sin políticas) y `transfer` de XLM o USDC de testnet desde una cuenta `G…` o desde una wallet
  con ese WASM. La simulación solo puede correr el código de la wallet y del verificador aceptados (nada de políticas
  ni verificadores ajenos) y tiene topes de instrucciones, bytes escritos y entradas del ledger. Nunca firma nada a
  nombre de la cuenta patrocinadora. Comisión máxima de 1 XLM de prueba por transacción, 20 transacciones
  patrocinadas por wallet al día, 30 por conexión a la hora y 1000 en total al día.
  `await mongli.sponsor.info()` (o `GET /api/v1/sponsor`) devuelve la política, los topes y la cuenta que paga.
  Si la wallet todavía no aparece en la testnet, el patrocinador responde `409 wallet_not_found` (`Retry-After: 5`);
  si se está recargando, `503 sponsor_low` (`Retry-After: 60`); si el RPC de Soroban está ocupado, `503 rpc_busy`.
- **Tu propio patrocinador:** `createMongliPasskeyKit({ appName, sponsorUrl: "https://tu-relayer…" })` usa cualquier
  servidor que hable el protocolo `{ func, auth }` del relayer de OpenZeppelin. El SDK lee el código y el motivo del
  error en las mismas ubicaciones que el kit (`code`, `errorCode`, `data.code`, `data.message`…) y, para dar el `code`
  correcto, supone este contrato: si tu relayer ya envió la transacción, responde con su `hash` aunque sea un error
  (se busca en `hash`, `details.hash`, `data.hash` y `data.details.hash`; se acepta el prefijo `0x`); un 4xx (o un
  `200` con `success: false`) **sin** hash significa «no se envió nada». Un 5xx sin hash, un `408`, una respuesta que
  no se entiende o un campo `hash` que no es un hash de 64 hexadecimales cuentan como «no se sabe» (`timeout`). Un
  código `WAIT_TIMEOUT` o `TIMEOUT` (como el `WAIT_TIMEOUT` del plugin Channels de OpenZeppelin, «It may still
  submit»), con el estado HTTP que sea, también: con hash da `unconfirmed` y sin hash `timeout`, nunca `failed`. Los
  códigos `sponsor_unavailable`, `not_configured`, `sponsor_low`, `rpc_busy` y `sponsored_tx_rejected` en un 5xx solo significan «no se envió»
  (`failed`) con el patrocinador de Mongli.mou (el de omisión o `${baseUrl}/sponsor`); con otra URL, un 5xx sin hash
  es `timeout`. No respondas un 4xx sin hash si ya la enviaste.
- **Tu propio relayer, sin servidor:** `createMongliPasskeyKit({ appName, relayer })` acepta un objeto con
  `send(func, auth)` que arma la transacción, paga la comisión y la envía (no se combina con `sponsorUrl`). No cambia
  las direcciones de las wallets. Devuelve `{ success: true, hash }`; si la enviaste pero no se confirmó o falló,
  devuelve el `hash` de todos modos, y si no sabes si salió, lanza un error o devuelve `errorCode: "TIMEOUT"`: así
  el SDK da el `code` correcto (ver la tabla de abajo). Un `{ success: false }` sin hash significa «no se envió nada»;
  algo que no sea un objeto con `success` booleano (por ejemplo, un `send` que olvidó el `return`) cuenta como «no se
  sabe» (`timeout`).
- **Siempre hace falta quien pague la comisión.** Una cuenta inteligente `C…` no puede pagar la suya, así que este
  módulo no tiene modo «sin patrocinio»: `sponsorUrl: null` (o vacío) lanza un error al crear el kit. Si el
  patrocinador de Mongli.mou no está disponible (`503 sponsor_unavailable`, o `503 not_configured` si el servidor no lo tiene configurado) o la wallet llegó a su límite del día
  (`429 sponsor_wallet_limit`, con `Retry-After`), los fondos siguen seguros con la passkey: espera, usa otro relayer
  con `sponsorUrl`, o pasa un `relayer` propio. En testnet basta una cuenta `G…` desechable fondeada con Friendbot
  que firme y pague cada transacción desde el navegador (así lo hace la demo `/wallets`); su llave queda en el
  navegador, así que úsala solo con XLM de prueba y nunca pongas ahí tu `sk_test_` ni una llave de mainnet. Armar a
  mano un `SmartAccountKit` con `deployerSecret` no es lo mismo: esa llave `S…` también firma el despliegue y cambia
  las direcciones de las wallets nuevas.
- Desde tu servidor también puedes mandar `{ func, auth }` ya firmados con `mongli.sponsor.submit({ func, auth })`.
- La passkey vive en el dispositivo de la persona; el kit solo guarda datos públicos (id de la credencial y dirección C).

#### Errores de la wallet: no pagues dos veces

`createPasskeyWallet`, `fundTestnetWallet`, `payXlm` y `payToken` lanzan `PasskeyWalletError` con un `code`:

| `code` | Qué pasó | Qué hacer |
|---|---|---|
| `failed` | No salió: el relayer la rechazó antes de enviarla (4xx, `503 sponsor_unavailable` o `503 not_configured` del patrocinador de Mongli.mou, `429` de límite…), falló la simulación o, si trae `hash`, entró y la red la rechazó. No se movieron fondos. | Puedes reintentar. |
| `cancelled` | La persona canceló el aviso de la passkey (o venció). No se firmó ni se envió nada. | Deja que lo intente otra vez; no muestres «revisa la wallet». |
| `unconfirmed` | Se envió (trae `hash`) pero no se confirmó a tiempo. **Todavía puede entrar.** | Consulta el hash antes de reintentar. |
| `timeout` | No se sabe si salió y no hay hash: el relayer no respondió, se cayó la conexión o dio un 5xx ambiguo (por ejemplo, un `504`). | Revisa el saldo o el historial de la wallet antes de reintentar. |
| `invalid_amount` | El monto no es válido. No se pidió la passkey. | Corrige el monto. |

El código sale de lo que pasó, no del texto del error: el relayer que instala `createMongliPasskeyKit` anota si
envió la transacción (con su hash), si la rechazó o si no se sabe, y el SDK lo junta con el tipo de error del kit
(una cancelación de WebAuthn llega como fallo de firma con `NotAllowedError` o `AbortError` en `cause`). El error
original del kit queda en `err.cause`. Con un `SmartAccountKit` que no creaste con `createMongliPasskeyKit`, el SDK no
sabe qué hizo el relayer y, ante la duda, da `timeout`: solo da `failed` sin hash si el error del kit es de los que
pasan antes de enviar (configuración, estado de la wallet, credencial, WebAuthn, simulación, firmantes o validación).

- **Operaciones en paralelo sobre un mismo kit:** si dos operaciones del mismo kit se cruzan (dos clics en «Pagar», o
  un `payXlm` sin `await` mientras otro sigue esperando la confirmación), el SDK no puede saber de cuál es cada envío
  del relayer y no usa lo que anotó: con el hash del propio kit da `unconfirmed` (o `failed` si entró y falló), y sin
  hash da `timeout` aunque alguna no haya salido. La clasificación es conservadora; si quieres el código exacto, no
  lances la siguiente operación hasta que termine la anterior. Lo mismo vale para las llamadas directas al kit
  (`kit.transfer`, `kit.sendAndPoll`, `kit.signers`…) o a `kit.relayer` mientras corre una operación del SDK: el SDK
  no las ve como operaciones y su envío puede quedar anotado como si fuera de la operación del SDK. Si el error del
  kit prueba que la operación del SDK no llegó a enviar (cancelación de la passkey, validación, simulación…), da
  `cancelled` o `failed` sin mirar lo anotado; en los demás casos podría tomar el hash de la llamada directa. No
  mezcles llamadas directas con `payXlm`, `payToken` o `createPasskeyWallet` en curso sobre el mismo kit.
- **`fundTestnetWallet`:** el kit lo manda por RPC desde una cuenta temporal, sin el relayer, y reporta igual un fallo
  de Friendbot que uno del RPC después de enviar. Por eso ahí un fallo sin hash da `timeout`: vuelve a leer el saldo
  antes de pedir más (son XLM de prueba).
- `kit.relayer` es el relayer del SDK y es de solo lectura: para otro relayer usa las opciones `sponsorUrl` o
  `relayer`, no lo reasignes.

Cada reintento firma una autorización nueva con la passkey, así que la red aceptaría los dos pagos. Ante
`unconfirmed`, consulta el hash y reintenta solo si la transacción no existe:

```ts
import { PasskeyWalletError, payXlm } from "@mongli-mou/sdk/passkey";

try {
  await payXlm(kit, "GDESTINO…", "2.5");
} catch (err) {
  if (err instanceof PasskeyWalletError && err.code === "unconfirmed" && err.hash) {
    const tx = await kit.rpc.getTransaction(err.hash); // SUCCESS · FAILED · NOT_FOUND
    // NOT_FOUND: espera ~1 min (la transacción vence a los 60 s) y vuelve a consultar antes de reintentar.
  }
}
```

### Opciones

```ts
const mongli = new Mongli({
  apiKey: process.env.MONGLI_SECRET_KEY, // sk_test_… o pk_test_…
  baseUrl: "http://localhost:3000",      // por omisión https://mongli-mou.vercel.app/api/v1
  timeoutMs: 90_000,                      // por intento; sin él: 130 s con Idempotency-Key, 60 s lo demás
  maxRetries: 2,                          // 0 los apaga
  webhookSecret: process.env.MONGLI_WEBHOOK_SECRET,
  fetch: miFetch,                         // opcional: pruebas o proxies
});
```

`baseUrl` exige `https` (o `http` solo en `localhost`). Cada método acepta un último argumento
`{ idempotencyKey, timeoutMs, maxRetries, signal }`.

### Idempotencia

`ramp.orders.create`, `ramp.orders.simulateDeposit`, `payments.create` y `claims.create` mandan una `Idempotency-Key`
nueva (`crypto.randomUUID()`) en cada llamada y la reutilizan en sus reintentos. Si quieres poder
reintentar más tarde (por ejemplo, después de que se cayó tu proceso), pasa la tuya:

```ts
const pago = await mongli.payments.create(
  { destination: "G…", asset: "USDC", amount: "5.00" },
  { idempotencyKey: `pedido-${pedido.id}` },
);
pago.replayed; // true si esa llave ya había pagado: no se volvió a pagar
```

Reusar una llave con el **mismo** cuerpo devuelve la orden o el movimiento original (`replayed: true`). Con otro
destino, activo, monto o días (en saldos reclamables), la API responde `422 idempotency_mismatch` y el
SDK lanza un `MongliError` con ese `code`: usa una llave nueva por cada orden o pago distinto. Mientras la
primera petición sigue en curso, la API responde `409 idempotency_in_progress` (con `Retry-After: 2`); el SDK lo
reintenta solo con la misma llave y, si sigue en curso, lanza el error para que repitas más tarde con esa llave.

> **Si reintentas por tu cuenta** (una cola de trabajos, un `catch` que vuelve a llamar), pasa **tu propia llave
> estable** (`` idempotencyKey: `pedido-${id}` ``) o reusa `err.idempotencyKey`. Volver a llamar sin llave genera
> una nueva y **paga dos veces** (o crea otra orden).

En `ramp.orders.create`, una orden en XLM o con `self_test` creada sin tu `sk_test_` comparte espacio de llaves
con las de cualquiera: usa un UUID, o crea el cliente con tu llave de API para que las tuyas sean solo de tu app.

En los demás `POST` (`keys.create`, `ramp.orders.cancel`, `ramp.wallets.register`, `webhooks.test`,
`verify.*`) la `idempotencyKey` se envía, pero el servidor la ignora, así que el SDK no los reintenta.

### Errores

Todo error es un `MongliError`:

```ts
try {
  await mongli.verify.clabe("123");
} catch (err) {
  if (err instanceof MongliError) {
    err.status;         // 400 (0 si no hubo respuesta: validación local, red, tiempo agotado)
    err.code;           // "invalid_clabe_format": estable, compáralo en tu código
    err.message;        // "La CLABE debe tener exactamente 18 dígitos (solo números)."
    err.retryAfter;     // segundos de Retry-After, o null
    err.idempotencyKey; // la llave que se usó, para reintentar sin duplicar
    err.toProblem();    // { type, title, status, detail, code } (RFC 9457)
  }
}
```

El SDK entiende el formato actual de la API (`{ "error": { "code", "message" } }`) y el de RFC 9457
(`application/problem+json`).

Errores del cliente (`status: 0`): `missing_api_key`, `publishable_key_not_allowed`,
`secret_key_in_browser`, `live_key_rejected`, `invalid_api_key`, `invalid_amount`, `invalid_asset`,
`invalid_pair`, `invalid_provider`, `provider_asset_not_supported`, `invalid_network`, `invalid_order_token`, `invalid_expires_in_days`,
`secret_key_detected`, `invalid_idempotency_key`, `invalid_option`, `invalid_base_url`,
`insecure_base_url`, `fetch_unavailable`, `webcrypto_unavailable`, `invalid_response`, `timeout`,
`aborted`, `network_error` y `missing_<campo>` (por ejemplo `missing_destination`, `missing_amount`,
`missing_token`).

Errores del servidor que conviene manejar en pagos: `422 idempotency_mismatch`,
`409 idempotency_in_progress`, `409 no_liquidity`, `destination_not_found` y `no_trustline` /
`trustline_full` (`400` antes de enviar, `409` si la red rechaza el envío), `429 payment_limited` y
`429 attempts_limited` (límites por hora), `429 lookups_limited` (30 consultas de estado por minuto por IP que
llegan a Horizon), y `503 payment_pending`, `503 movements_busy` o `503 horizon_unavailable` (reintenta con la
misma llave). Todo `503` trae `Retry-After`, salvo `not_configured` y `mainnet_account_rejected`. Un mismo `code`
puede llegar con distinto `status`: decide con `err.code`.

### Reintentos

Solo se reintenta si repetir es seguro: un `GET`, o un `POST` que crea una orden o mueve dinero con su
`Idempotency-Key` (siempre la misma en todos los intentos). En esos casos se reintenta ante `429`, `5xx`,
`409 idempotency_in_progress`, una red caída y un tiempo agotado (este último una sola vez, porque cada intento
puede durar hasta 130 s), hasta `maxRetries` veces (2 por omisión). La espera es exponencial (0.5 s, 1 s, 2 s…
con variación aleatoria) y respeta `Retry-After`. Si el servidor pide esperar más de 30 s (por ejemplo, un límite
por hora), el SDK no espera: lanza el error con `retryAfter` para que decidas. Si se agotan los intentos, el error
trae la `idempotencyKey` para que repitas más tarde sin riesgo.

Cada intento tiene un tiempo máximo: 130 s en los métodos con `Idempotency-Key` (el servidor puede tardar
hasta ~2 min en confirmar un envío ambiguo) y 60 s en los demás. `timeoutMs` lo cambia para todos
(de 1 ms a 2,147,483,647 ms).

**Tiempo total de una llamada.** `timeoutMs` es por intento, no por llamada. Con los reintentos, un pago cuyo primer
intento se agota tarda unos **2 × `timeoutMs` más las esperas** antes de fallar (≈ 260 s con los valores por omisión:
130 s, la espera, y un segundo intento de 130 s; si choca con el primero, un `409 idempotency_in_progress` puede
sumar su `Retry-After`). En el peor caso, con intentos que responden `5xx` justo antes de agotarse, son
`(maxRetries + 1) × timeoutMs` más las esperas (cada espera es de 30 s como máximo, `maxRetryDelayMs`). Si tu código
tiene un plazo propio (por ejemplo, una función serverless de 60 s), pásalo como `signal` para que el SDK corte todo a
tiempo, esperas incluidas, o apaga los reintentos con `maxRetries: 0`:

```ts
await mongli.payments.create(body, { idempotencyKey, signal: AbortSignal.timeout(50_000) });
// o: new Mongli({ maxRetries: 0, timeoutMs: 50_000 }) y reintenta tú con la misma idempotencyKey
```

### Navegador

Tu `sk_test_` nunca debe llegar al navegador ni a una app que se instala en el dispositivo de otra persona: ahí
cualquiera puede copiarla (de la página o descompilando la app). Si el SDK detecta una página (`window` con
`document`), un Web Worker, React Native o Expo (`navigator.product === "ReactNative"`) o la ventana de Electron
(`process.type === "renderer"`) y la llave empieza con `sk_`, lanza `secret_key_in_browser`; en esos entornos
tampoco lee `MONGLI_SECRET_KEY` del entorno. Ahí usa la `pk_test_`, que sirve para verificar y cotizar. Solo
`/verify/*`, `/quote` y `/sponsor` tienen CORS abierto para otros sitios (sin credenciales); el resto de la API no
tiene CORS: lo normal es llamarla desde tu servidor.

El candado es una ayuda, no una garantía: no reconoce todos los entornos (por ejemplo, otros frameworks
híbridos). No pongas la `sk_test_` en variables que se incrustan en el paquete de la app, como `EXPO_PUBLIC_*`,
`NEXT_PUBLIC_*` o `VITE_*`. El proceso principal de Electron sí cuenta como servidor.

## Desarrollo

```bash
pnpm exec tsc -p packages/mongli-js/tsconfig.json --noEmit  # tipos
pnpm exec tsx --test tests/sdk.test.ts                      # pruebas con fetch simulado
```

## Contacto

Hola, somos Mongli.mou. Escríbenos por Telegram: [@alfa_edg](https://t.me/alfa_edg) · [@Onii_Diego](https://t.me/Onii_Diego).
Hi, we're Mongli.mou. Message us on Telegram: [@alfa_edg](https://t.me/alfa_edg) · [@Onii_Diego](https://t.me/Onii_Diego).
Los problemas de seguridad van por [SECURITY.md](../../SECURITY.md), no por Telegram.

## Licencia

Apache-2.0. Consulta [LICENSE](./LICENSE).
