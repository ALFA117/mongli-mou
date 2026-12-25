# D2: evidencia del patrocinador de comisiones y las wallets con passkey

Todo en la **testnet de Stellar** (XLM de prueba, sin valor). Cuenta patrocinadora de producción:
[`GBBZGAOT3P4FJCSGQ45N4YC556I46TYG7ZYGJOF2B3DHJQFRHPZ2XMQF`](https://stellar.expert/explorer/testnet/account/GBBZGAOT3P4FJCSGQ45N4YC556I46TYG7ZYGJOF2B3DHJQFRHPZ2XMQF)
(se ve en `GET https://mongli-mou.vercel.app/api/v1/sponsor`). En cada transacción de abajo, `fee_account` en Horizon
es esa cuenta: la comisión la pagó el patrocinador, no la wallet.

Código: PR [ALFA117/mongli-mou#10](https://github.com/ALFA117/mongli-mou/pull/10), fusionado y desplegado el 24 de diciembre de 2026.

## Cómo se firmó

La passkey de estas pruebas es un **autenticador WebAuthn de software**: una llave P-256 que responde como el
navegador (authenticatorData con UP y UV, clientDataJSON con el reto, firma ECDSA P-256/SHA-256). La firma la
verifica en cadena el contrato verificador WebAuthn de testnet, igual que con Face ID o una huella; lo único distinto
es dónde vive la llave privada. Falta repetirlo con una passkey biométrica real.

## Producción (24-dic-2026)

### SDK `@mongli-mou/sdk/passkey` (`scripts/passkey-sponsor-e2e.mts`)

| Paso | Transacción | Paga la comisión |
|---|---|---|
| Wallet desplegada `CB2Q…2BA6` | [84f2…99a3](https://stellar.expert/explorer/testnet/tx/84f26f39ce62aa2ea17572b511f4a6690c1313a674e8bfa2e9651ed1cdc999a3) | patrocinador |
| Fondeo con Friendbot | [5518…e4fe](https://stellar.expert/explorer/testnet/tx/5518738d39f467a9c6e6a8f61f34f5559772fba07a91d42533c7660d9344e4fe) | cuenta temporal (el kit lo manda por RPC) |
| Pago de 1 XLM firmado con passkey | [e4b5…a86a](https://stellar.expert/explorer/testnet/tx/e4b5cd3ede39e0e0c7c3256acda2e9a472bf1088f3a048f77060efd91efac86a) | patrocinador |
| Pago de 1 XLM firmado con passkey | [49dd…6407](https://stellar.expert/explorer/testnet/tx/49dd36b88b267a633f6e951a94d07719e191ec12bba4b242e30a0f87fe176407) | patrocinador |
| Pago de 1 XLM firmado con passkey | [6d66…b397](https://stellar.expert/explorer/testnet/tx/6d6638a7fa245efd5396f968c464935a19023a8c5baa9c5a1786042b06a1b397) | patrocinador |

### Demo [/wallets](https://mongli-mou.vercel.app/es/wallets) en el navegador

| Paso | Transacción | Paga la comisión |
|---|---|---|
| Wallet desplegada `CBRP…FHTO` | [8fe4…bfca](https://stellar.expert/explorer/testnet/tx/8fe48dbe8eb27d329bf5f452d4c872508f6fbe16920e25273fa199e8b074bfca) | patrocinador |
| Pago de 10 XLM firmado con passkey | [d756…9a90](https://stellar.expert/explorer/testnet/tx/d756f52fff2f2a4bb74d1ca5bd46b4dd08475602e633882a4e3c454993e09a90) | patrocinador |

### API `POST /api/v1/sponsor` (`scripts/sponsor-smoke.ts`)

| Paso | Transacción | Paga la comisión |
|---|---|---|
| `transfer` de 1 XLM firmado por una cuenta G | [2873…8801](https://stellar.expert/explorer/testnet/tx/2873dc3360a35789770403a2dcffe59faea0f740b968dbf578252bf980168801) | patrocinador |

## Cómo repetirlo

Los scripts mueven XLM de prueba y gastan el cupo del patrocinador. `passkey-sponsor-e2e.mts` usa por omisión el
servidor local (`http://localhost:3017`); para producción hay que pedirlo de forma explícita con `MONGLI_BASE_URL`:

```bash
MONGLI_BASE_URL=https://mongli-mou.vercel.app pnpm exec tsx scripts/passkey-sponsor-e2e.mts 3
SPONSOR_URL=https://mongli-mou.vercel.app/api/v1/sponsor pnpm exec tsx scripts/sponsor-smoke.ts 3
```

Política actual del patrocinador (`GET /api/v1/sponsor`): comisión máxima de 1 XLM de prueba por transacción, topes de
recursos en la simulación, 20 transacciones por wallet al día, 30 por conexión a la hora y 1000 en total al día. Las
transacciones de arriba se hicieron el 24-dic con la política de ese día (tope de 5 XLM); la más cara cobró 0.0298 XLM
(`fee_charged` en Horizon), muy debajo del tope de 1 XLM.

## Pendiente de D2

- Repetir con Face ID o huella reales y con personas fuera del equipo.
- Publicar `@mongli-mou/sdk` 0.2.0 en npm (organización `mongli-mou` con 2FA).
- Si el SOW aprobado es el de 20 órdenes: app de ejemplo en Next.js, 30 wallets y 30 transacciones patrocinadas
  (5 de pilotos), y límites guardados en base de datos.
