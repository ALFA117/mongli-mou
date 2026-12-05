# 01 · Resumen del proyecto

> Borrador para la solicitud al Stellar Community Fund (Instawards vía el capítulo Stellar México y, después, Build Award en el Integration Track).
> Fecha: 4 de diciembre de 2026 (hora de México). Todo lo marcado **En vivo** se comprobó ese día contra https://mongli-mou.vercel.app. Lo marcado **Simulado** o **Planeado** no existe todavía como servicio real.
> Alcance: las tablas «En vivo» describen lo **desplegado en producción y en la rama `main`** el 4-dic-2026. El trabajo nuevo del 5-dic-2026 (wallets con passkey, llaves de prueba, webhooks firmados de prueba, retiro y la rampa de prueba con liquidación real en testnet) está en el código y probado en local, pero **todavía no está desplegado**: se describe aparte, en «Trabajo nuevo sin desplegar», y pasa a «En vivo» solo cuando esté publicado y comprobado en producción.

## Una frase

**Mongli.mou es una API para que una app mexicana verifique usuarios y mueva pesos a USDC o XLM sobre Stellar, con un ledger cuyas reglas viven en la base de datos.** Hoy es una beta en testnet: la verificación, la cotización y el estado de la red funcionan de verdad. En producción la rampa todavía es simulada; en el código (sin desplegar) el depósito ya se liquida con un pago real en la testnet de Stellar, y solo el SPEI y los pesos siguen simulados.

## Problema

1. **No hay una rampa de pesos estándar en Stellar.** Etherfuse ofrece MXN ↔ CETES/MEXe/USDC por SPEI, pero no expone SEP-6/24/38; cada wallet tiene que integrarla a la medida (ver `docs/investigacion/05-etherfuse-rampas-mxn.md` §3.12).
2. **Una app que quiere cobrar o pagar en pesos sobre Stellar tiene que armar sola** la validación de CLABE, RFC y CURP, el control de montos y estados, la idempotencia y la conciliación. Un error ahí cuesta dinero de alguien.
3. **Las alternativas cercanas no cubren México a fondo:** Pollar (premiado en SCF #45) se enfoca en Bolivia, Brasil y Argentina, y Accesly no tiene ledger (ver `docs/investigacion/01-accesly.md` y `02-pollar.md`).

## Solución

Una API REST en pesos, en español y con precios públicos, que se apoya en piezas del ecosistema en lugar de reinventarlas:

| Pieza | Qué hace | Estado |
|---|---|---|
| **Verificación** | CLABE (dígito verificador y banco), RFC, CURP, correo (MX y dominios desechables) y direcciones Stellar G/M/C | **En vivo** |
| **Cotización MXN → USDC/XLM** | Tipo de cambio público con respaldo, precio del DEX de Stellar (mainnet, solo lectura), comisiones desglosadas y vigencia de 2 min | **En vivo** (la cotización es informativa; no se ejecuta ninguna operación) |
| **Estado de red y servicio** | Último ledger de mainnet y testnet, salud de Horizon, RPC, Friendbot y tipo de cambio | **En vivo** |
| **Rampa MXN → USDC/XLM** | Orden con CLABE de depósito, seguimiento y recibo | **En producción, simulado** (CLABE, referencia, SPEI y hash de demostración). **En código, sin desplegar:** orden firmada desde una cotización real, SPEI simulado y **liquidación real en testnet** con USDC o XLM de prueba, memo `mongli:<id>` y lista pública en `/evidencia`. Falta el sandbox de Etherfuse |
| **Base de datos con validaciones** | Ledger de doble partida, idempotencia, máquina de estados de la rampa, topes KYC, webhooks con URL segura, bitácora encadenada | **Escrito y probado** en Postgres en memoria (PGlite, 40/40 pruebas). **No desplegado**: la API todavía no escribe en la base |
| **Retiro USDC/XLM → MXN** | Cotización inversa con el DEX y tipo de cambio público, CLABE validada, envío y SPEI | **En código, sin desplegar**: cotización y CLABE reales; envío de cripto, SPEI y clave de rastreo simulados |
| **Wallets con passkey** | Smart account de OpenZeppelin en testnet firmada con la passkey del dispositivo | **En código, sin desplegar** (`/wallets`, solo testnet; la comisión la paga una cuenta de prueba del navegador, sin relayer propio) |
| **Llaves de prueba y webhooks firmados** | `sk_test`/`pk_test` sin estado y eventos de ejemplo firmados con Standard Webhooks | **En código, sin desplegar** (`/consola`, solo modo prueba; los eventos son de ejemplo) |
| **Pagos, payouts, links de pago, eventos reales de webhooks** | Lo que describe el OpenAPI con estado `beta` | **Planeado**: no hay rutas que respondan |

## Por qué Stellar

- **Costo y tiempo que aguantan montos chicos en pesos:** comisión base de 100 stroops (0.00001 XLM) y ledgers de ~5 s. Lo leemos en vivo: `GET /api/v1/network` devolvió `protocol: 30`, `baseFeeStroops: 100`, `baseReserveXlm: 0.5` en mainnet y testnet (4-dic-2026).
- **Rieles de pesos ya existentes en la red:** Etherfuse (CETES y MEXe en Stellar) está en la Integration List del SCF con integración estimada de 1–2 semanas, junto con Anchor Platform, Stellar Wallets Kit, BlindPay, Koywe, Bridge y la Stellar Disbursement Platform (Integration List, consultada el 4-dic-2026).
- **Estándares de anchor (SEP-1/10/12/24/38) y SEP-59** (asignar una CLABE/SPEI a una wallet, según `docs/investigacion/06-stellar-core-infra.md` §8.1) permiten que cualquier wallet compatible use una rampa de pesos sin código a la medida. Es la razón principal para construir aquí y no en otra cadena.
- **El DEX nativo** resuelve USDC → XLM con *path payments* sin un contrato propio. La cotización actual ya consulta `paths/strict-send` de Horizon mainnet.
- **Sin XLM para el usuario final** (planeado): cuentas patrocinadas (CAP-33) y fee-bump, más smart accounts con passkey.

## Qué ya funciona (comprobable hoy)

Sitio: https://mongli-mou.vercel.app

| Qué | Dónde | Evidencia del 4-dic-2026 |
|---|---|---|
| Estado del servicio | `GET https://mongli-mou.vercel.app/api/v1/status` | HTTP 200 en 1.7 s; Horizon mainnet y testnet, RPC testnet, Friendbot y tipo de cambio en `ok: true` |
| Red Stellar en vivo | `GET https://mongli-mou.vercel.app/api/v1/network` | HTTP 200; ledger 65,832,632 en mainnet y 6,085,130 en testnet, protocolo 30 |
| Cotización | `GET https://mongli-mou.vercel.app/api/v1/quote?amount=500&to=USDC` | HTTP 200; 500 MXN → 25.12 USDC con USD/MXN 19.7626 (ExchangeRate-API), 3.50 MXN de comisiones (50 + 20 bps), vence en 2 min |
| Validar CLABE | `POST https://mongli-mou.vercel.app/api/v1/verify/clabe` con `{"clabe":"032180000118359719"}` | HTTP 200; banco 032 (IXE), dígito verificador esperado 9 = recibido 9 |
| Otros validadores | `POST /api/v1/verify/{email,rfc,curp,stellar}` | Cubiertos por pruebas automáticas (`pnpm exec tsx --test tests/*.test.ts`: 61 el 4-dic-2026; 127 el 5-dic-2026 con llaves, webhooks y retiro; 174 con la rampa de prueba) |
| Documentación y OpenAPI 3.1 | https://mongli-mou.vercel.app/desarrolladores · https://mongli-mou.vercel.app/openapi.json | 8 operaciones `live` y 8 `beta` (marcadas así en el propio OpenAPI) |
| Wallet de testnet en el navegador | https://mongli-mou.vercel.app/estado (botón «Crear wallets de prueba») | Crea dos cuentas con `Keypair.random()`, las fondea con Friendbot y firma en el navegador un pago de 25 XLM. Prueba local del 4-dic-2026: transacción `5cb99fc6…43aeba` exitosa en el ledger 6,085,194 de testnet, memo «Mongli.mou demo» (confirmada en Horizon testnet). Las llaves viven solo en memoria y nunca llegan a nuestro servidor |
| Página de estado | https://mongli-mou.vercel.app/estado | Latencia real de cada componente (misma página que la wallet de testnet) |
| Rampa (interfaz) | https://mongli-mou.vercel.app/rampas | Cotización y verificación de la wallet en testnet son reales; el resto dice «Datos simulados: no transfieras» |
| Base de datos | `supabase/migrations/0001_mongli_core.sql` · `node scripts/test-db.mjs` | 40/40 pruebas (38 invariantes, 16 adversariales) en 1.4 s |

## Trabajo nuevo sin desplegar (5-dic-2026)

Está en el código y se probó en local (`pnpm exec tsx --test tests/*.test.ts`: 127/127 sin la rampa de prueba y 174/174 con ella; `node scripts/test-db.mjs`: 40/40). Al 5-dic-2026, `https://mongli-mou.vercel.app/wallets`, `/consola`, `/api/v1/keys`, `/evidencia`, `/api/v1/ramp/evidence` y `/.well-known/stellar.toml` responden 404 en producción.

| Qué | Dónde | Qué es real y qué no |
|---|---|---|
| Wallets con passkey en testnet | `/wallets` · `src/lib/passkey/*` · `src/components/live/PasskeyWallet.tsx` | Real en testnet: WebAuthn crea la passkey (secp256r1), smart-account-kit 0.11 despliega una smart account de OpenZeppelin y cada pago lo verifica el contrato. La comisión la paga una cuenta G de prueba creada en el navegador con Friendbot; todavía no hay relayer propio ni políticas por app. Necesita un dispositivo con passkeys para probarse |
| Llaves de prueba `sk_test`/`pk_test` | `POST /api/v1/keys`, `GET /api/v1/me` · `src/lib/server/apikeys.ts` | Firmadas con HMAC y **sin estado**: no hay base de datos, vencen a los 30 días y no se pueden revocar antes. Con `sk_test`, verificación y cotización suben de 60 a 300 peticiones por minuto por app. En producción necesitan `MONGLI_KEY_SECRET`; sin ella responden 503 |
| Webhooks firmados de prueba | `POST /api/v1/webhooks/test`, `GET /api/v1/webhooks/secret` · `src/lib/server/webhooks.ts`, `ssrf.ts` | Firma HMAC-SHA256 con `webhook-id`, `webhook-timestamp` y `webhook-signature` (Standard Webhooks), hasta 3 intentos con espera creciente y protección SSRF. Los eventos (`ramp.order.created`, `ramp.order.completed`, `verification.completed`) son **de ejemplo** y dicen `simulated: true`; no hay historial ni reenvío |
| Rampa de prueba con liquidación real en testnet | `/rampas` · `POST /api/v1/ramp/orders` · `POST /api/v1/ramp/orders/{id}/simulate-deposit` · `src/lib/server/orders.ts`, `settlement.ts` | La orden sale de una cotización real y viaja en un token firmado con HMAC (sin base de datos). La CLABE, la referencia y el SPEI son **simulados**: un botón marca el SPEI como recibido. Después el servidor manda un **pago real en la testnet de Stellar** desde su propia cuenta: USDC de prueba si la wallet tiene trustline y hay liquidez en el DEX de testnet, si no XLM de prueba; memo `mongli:<id>`, idempotente por memo y con topes de 25 USDC o 50 XLM por orden. Los activos de prueba no tienen valor |
| Evidencia pública y `stellar.toml` | `/evidencia` · `GET /api/v1/ramp/evidence` · `/.well-known/stellar.toml` | `/evidencia` lista en vivo desde Horizon los pagos de la cuenta que liquida, con hash, monto, memo y enlace a stellar.expert. `stellar.toml` (SEP-1) declara la red de testnet y esa cuenta |
| Retiro USDC/XLM → MXN | `/rampas#retirar` · `GET /api/v1/quote?from=USDC&to=MXN&amount=25` | Cotización real (XLM pasa por el DEX) con vigencia de 2 min y CLABE validada con la API. La dirección de depósito, el memo, la recepción de la cripto, el SPEI y la clave de rastreo son simulados |

Reglas comunes de la API real (`src/lib/server/http.ts`): errores con forma `{ "error": { "code", "message" } }` en español, límite de 60 peticiones por minuto por IP con encabezados `X-RateLimit-*` y `Retry-After`, cuerpos JSON de máximo 8 KB (413 si se pasan), 405 con `Allow` en métodos no soportados y 6 s de tiempo máximo hacia servicios externos.

## Qué es simulado o falta (dicho sin rodeos)

- **No se mueven pesos.** En producción la rampa entera es de demostración (CLABE, referencia, «SPEI recibido» y hash). En el código sin desplegar, la CLABE, la referencia y el SPEI siguen simulados, pero el depósito ya se liquida con un pago real **en testnet** con activos de prueba sin valor, desde nuestra propia cuenta y no desde un proveedor. El retiro sigue simulado completo.
- **La base de datos no está conectada a la API.** Existe la migración y sus pruebas en PGlite; falta desplegarla en Supabase y que las rutas escriban con el rol `mongli_api`.
- **En producción todavía no hay llaves de prueba, webhooks de prueba ni wallets con passkey** (están en el código, sin desplegar; ver la sección anterior). Ninguno de los tres tiene base de datos: las llaves no se guardan ni se revocan, y los webhooks solo mandan eventos de ejemplo.
- **No hay clientes, eventos reales de webhooks, relayer propio ni contratos Soroban propios.** Están en el OpenAPI como `beta` y en el plan.
- **La consola `/demo` de producción usa datos de ejemplo.** En el código ya redirige a `/consola`.
- **No hay empresa constituida, aviso de privacidad publicado ni opinión legal.** El borrador del aviso está en `docs/AVISO-PRIVACIDAD-BORRADOR.md`.
- **El repositorio todavía no es público.** La licencia Apache-2.0 y el flujo de CI ya están preparados en el código (sin commit al 5-dic-2026); falta publicarlo antes de enviar la solicitud.
- **El límite de 60/min vive en memoria de cada instancia** de Vercel; no es un límite global.

## Qué pedimos y para qué

Ver `03-entregables-y-tramos.md` y `docs/instawards/BUDGET.md`. En corto: un primer Instaward de **US$5,000** (125 h) para pasar la rampa de prueba de nuestra liquidación propia al **sandbox de Etherfuse en testnet**, sacar las wallets con passkey como SDK con comisiones patrocinadas, desplegar la base y ampliar `/evidencia`; un segundo para KYC por niveles, conciliación y el modelo de amenazas; y luego un Build Award del Integration Track en rango mediano.
