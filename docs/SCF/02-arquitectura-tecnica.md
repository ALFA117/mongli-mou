# 02 · Arquitectura técnica

> 4 de diciembre de 2026 (rampa de prueba con liquidación en testnet agregada el 5-dic-2026). Cada componente dice si **existe** (código en este repo, desplegado o probado) o si está **planeado**. Las rutas de archivo son relativas a la raíz del repo.

## 1. Componentes

| Componente | Estado | Dónde | Notas |
|---|---|---|---|
| Sitio y documentación (Next.js 16.5, App Router, Cache Components) | Existe, desplegado en Vercel | `src/app/*` | Landing, `/rampas`, `/desarrolladores`, `/estado`, `/seguridad`, `/precios`, `/comparativa`, `/hoja-de-ruta`, `/marca`. En código, sin desplegar al 5-dic-2026: `/wallets`, `/consola`, `/evidencia` y `/en` |
| API pública `/api/v1` (route handlers de Next.js) | Existe, desplegada | `src/app/api/v1/**` | 8 rutas desplegadas: `verify/{email,clabe,rfc,curp,stellar}`, `network`, `quote`, `status`. En código, sin desplegar: `keys`, `me`, `webhooks/{secret,test}`, `ramp/orders`, `ramp/orders/{id}`, `ramp/orders/{id}/simulate-deposit`, `ramp/evidence` y el retiro en `quote?from=USDC|XLM&to=MXN` |
| Utilidades HTTP | Existe | `src/lib/server/http.ts` | Envoltorio `handle()`: formato de error único, límite por IP, 413/415/405, `fetch` con timeout |
| Validadores | Existe, con pruebas (61 el 4-dic-2026 en toda la suite) | `src/lib/server/validators/*` | CLABE (pesos 3-7-1 y catálogo de bancos), RFC y CURP (formato, fecha real y dígito verificador), correo (sintaxis, MX por DNS, desechables, buzón de rol, typos), Stellar (StrKey con CRC16; G/M/C; existencia en Horizon o RPC) |
| Tipo de cambio y DEX | Existe | `src/lib/server/fx.ts`, `quote.ts`, `stellar.ts` | USD/MXN de ExchangeRate-API con respaldo Frankfurter (BCE); `paths/strict-send` en Horizon mainnet; caché de 15 s |
| Esquema de base de datos | Existe, **no desplegado** | `supabase/migrations/0001_mongli_core.sql` | 40/40 pruebas en PGlite (`node scripts/test-db.mjs`). Detalle en `docs/BASE-DE-DATOS.md` |
| Wallet de testnet en el navegador (en `/estado`) | Existe | `src/components/live/TestnetWallet.tsx` | Demostración: llaves en memoria del navegador, Friendbot, pago firmado en cliente |
| Adaptador Etherfuse v2 (sandbox) | Planeado (Instaward 1) | — | La v1 de su API se apaga el 17-ene-2027; solo se integra v2 |
| Llaves de prueba `sk_test_…` / `pk_test_…` sin estado | En código, sin desplegar | `src/lib/server/apikeys.ts`, `src/app/api/v1/{keys,me}` | Firmadas con HMAC (`MONGLI_KEY_SECRET`), vencen a los 30 días, no se revocan antes porque no hay base de datos; `sk_test` sube verificación y cotización a 300/min por app. 32 pruebas junto con los webhooks |
| Llaves persistentes y llaves live | Planeado | Tabla `api_keys` ya existe en el esquema | Solo prefijo + sha256, con revocación |
| Webhooks de prueba firmados | En código, sin desplegar | `src/lib/server/webhooks.ts`, `ssrf.ts`, `src/app/api/v1/webhooks/{secret,test}` | Standard Webhooks, hasta 3 intentos en ~15 s, protección SSRF; eventos de ejemplo (`simulated: true`). Ver §5.3 |
| Webhooks con eventos reales, historial y reenvío | Planeado | Tablas `webhook_endpoints` y `webhook_deliveries` ya existen | Ver §5.3 |
| Smart accounts con passkey en testnet | En código, sin desplegar | `src/lib/passkey/*`, `src/components/live/PasskeyWallet.tsx`, `/wallets` | smart-account-kit 0.11 + OpenZeppelin `stellar-accounts`; la comisión la paga una cuenta G de prueba del navegador; sin relayer propio ni contratos propios |
| Retiro USDC/XLM → MXN | En código, sin desplegar | `src/lib/server/quote.ts`, `src/components/ramp/RampWidget.tsx` | Cotización inversa real (DEX + tipo de cambio) y CLABE validada; envío, SPEI y rastreo simulados. 13 pruebas |
| Rampa de prueba: órdenes firmadas y liquidación real en testnet | En código, sin desplegar | `src/lib/server/orders.ts`, `settlement.ts`, `src/app/api/v1/ramp/**` | Orden desde una cotización real en un token HMAC (sin base). La CLABE, la referencia y el SPEI son **simulados**; al simular el SPEI el servidor manda un **pago real en testnet** desde su cuenta (`MONGLI_TESTNET_SECRET`, solo testnet): USDC de prueba con `pathPaymentStrictReceive` si hay trustline y liquidez, si no XLM de prueba; memo `mongli:<id>`, idempotente por memo, topes de 25 USDC / 50 XLM |
| Evidencia pública y `stellar.toml` (SEP-1) | En código, sin desplegar | `src/app/(es)/evidencia`, `src/app/.well-known/stellar.toml/route.ts` | `/evidencia` lee de Horizon testnet los pagos de la cuenta que liquida (hash, monto, memo, enlace a stellar.expert); `stellar.toml` declara la red de testnet y esa cuenta |
| Anchor SEP (SEP-10/12/24/38; el SEP-1 ya existe, arriba) | Planeado (Build Award) | — | Anchor Platform del SDF delante del adaptador Etherfuse |
| Patrocinio de comisiones | Planeado | — | OpenZeppelin Relayer / Channels (Launchtube se retiró en mar-2026) |

## 2. Diagrama general

Las líneas punteadas son lo planeado; las sólidas existen hoy.

```mermaid
flowchart LR
  subgraph Cliente
    APP[App del desarrollador]
    WEB[mongli-mou.vercel.app<br/>widget de rampa y docs]
  end

  subgraph Vercel["Vercel · Next.js 16.5"]
    API["/api/v1<br/>verify · quote · network · status<br/>ramp (prueba, sin desplegar)"]
    VAL[Validadores<br/>CLABE · RFC · CURP · correo · Stellar]
  end

  subgraph Externos["Servicios públicos sin llave"]
    HZM[Horizon mainnet<br/>ledgers · paths/strict-send]
    HZT[Horizon testnet]
    RPC[Stellar RPC testnet<br/>getHealth · getLedgerEntries]
    FB[Friendbot]
    FX[ExchangeRate-API<br/>respaldo Frankfurter]
  end

  subgraph Planeado
    DB[(Supabase Postgres<br/>ledger · órdenes · idempotencia<br/>rol mongli_api con RLS)]
    EF[Etherfuse API v2<br/>sandbox en testnet]
    WH[Despachador de webhooks<br/>Standard Webhooks]
    AP[Anchor Platform<br/>SEP-10/12/24/38]
  end

  APP --> API
  WEB --> API
  API --> VAL
  API --> HZM
  API --> HZT
  API -- pago de liquidación de prueba --> HZT
  API --> RPC
  API --> FB
  API --> FX
  WEB -. llaves solo en el navegador .-> FB
  WEB -. pago firmado en cliente .-> HZT

  API -.-> DB
  API -.-> EF
  DB -.-> WH
  WH -.-> APP
  AP -.-> EF
```

## 3. Flujo de la rampa MXN → USDC (on-ramp)

**Hoy, en producción,** el widget de `/rampas` hace de verdad los pasos 1 y 2 (cotización y verificación de la wallet en testnet) y simula el resto en el navegador. **En el código (sin desplegar al 5-dic-2026)** ya existe una rampa de prueba: `POST /api/v1/ramp/orders` crea la orden, `POST /api/v1/ramp/orders/{id}/simulate-deposit` simula el SPEI y el servidor liquida con un **pago real en testnet** desde su propia cuenta (memo `mongli:<id>`), visible en `/evidencia`. Solo el SPEI y los pesos siguen simulados. **El diagrama describe el flujo meta del Instaward 1** con el sandbox de Etherfuse (SPEI simulado por Etherfuse, tokens reales de testnet).

```mermaid
sequenceDiagram
  autonumber
  participant U as Usuario final
  participant A as App del desarrollador
  participant M as API Mongli.mou
  participant DB as Postgres (ledger)
  participant E as Etherfuse v2 (sandbox)
  participant S as Stellar testnet

  A->>M: GET /api/v1/quote?amount=500&to=USDC
  M-->>A: cotización (tipo de cambio, comisiones, expiresAt +2 min)
  A->>M: POST /api/v1/verify/stellar {address, network: testnet}
  M->>S: Horizon /accounts/{G...}
  M-->>A: válida y existe
  Note over A,M: Desde aquí: planeado (Instaward 1); hoy lo cubre la rampa de prueba con SPEI simulado y liquidación propia
  A->>M: POST /api/v1/ramp/orders + Idempotency-Key
  M->>DB: insertar ramp_order (quote_created) y validar topes KYC
  M->>E: crear cotización y orden (idempotente)
  E-->>M: CLABE y referencia de depósito
  M->>DB: awaiting_deposit (CLABE fijada una sola vez)
  M-->>A: 201 {id, status: awaiting_deposit, funding: {clabe, reference}}
  U->>E: SPEI (en sandbox: fiat_received simulado)
  E-->>M: webhook HMAC (firma verificada sobre JSON canónico)
  M->>E: GET orden (confirmar antes de mover nada)
  M->>DB: deposit_received → converting → sending
  E->>S: entrega USDC/CETES a la wallet
  M->>S: confirmar hash de la transacción
  M->>DB: completed (exige hash) + asientos que suman cero
  M-->>A: webhook firmado ramp_order.completed
```

Máquina de estados de `ramp_orders` (ya impuesta por la base, tabla `status_transitions`): `quote_created → awaiting_deposit → deposit_received → converting → sending → completed`, con ramas `expired` (y pago tardío `expired → deposit_received`), `failed`, `refund_pending → refunded`. 17 transiciones permitidas; las 73 restantes se rechazan con `illegal_transition` (invariante 30 de `docs/BASE-DE-DATOS.md` §5).

## 4. Piezas de Stellar que usamos

### 4.1 Hoy (en el código)

| Pieza | Uso | Archivo |
|---|---|---|
| `@stellar/stellar-sdk` 17 · `StrKey`, `MuxedAccount` | Validar direcciones G/M/C con checksum, obtener la cuenta base de una M, detectar si alguien pegó su llave secreta S… (la API responde `secret_key_detected` y no la devuelve) | `src/lib/server/validators/stellar.ts`, `src/app/api/v1/verify/stellar/route.ts` |
| `@stellar/stellar-sdk` · `Address`, `xdr.LedgerKey` | Saber si existe un contrato C en testnet con `getLedgerEntries` | `src/lib/server/stellar.ts` |
| Horizon REST (mainnet y testnet) | `/ledgers` (estado de red), `/accounts/{id}` (existencia), `/paths/strict-send` (precio USDC → XLM en el DEX) | `src/lib/server/stellar.ts` |
| Stellar RPC testnet (`soroban-testnet.stellar.org`) | `getHealth`, `getLedgerEntries` | `src/lib/server/stellar.ts` |
| Friendbot | Fondear cuentas de testnet (solo desde el navegador, con la llave pública) y sondeo de salud sin fondear | `src/components/live/TestnetWallet.tsx`, `src/lib/server/stellar.ts` |
| `Keypair`, `TransactionBuilder`, `Operation.payment`, `Memo` | Pago de 25 XLM firmado en el navegador en la demo de testnet | `src/components/live/TestnetWallet.tsx` |
| `Operation.payment`, `Operation.pathPaymentStrictReceive`, `Memo.text`, envío a Horizon testnet | Liquidación real de la rampa de prueba desde la cuenta del servidor (XLM de prueba o USDC de prueba de Circle comprado en el DEX de testnet), recargada con Friendbot | `src/lib/server/settlement.ts` (en código, sin desplegar) |
| USDC de Circle en mainnet (`GA5ZSEJY…KZVN`) | Activo origen de la consulta al DEX | `src/lib/server/stellar.ts` |

No hay contratos Soroban propios ni transacciones en mainnet. La API solo **lee** mainnet.

### 4.2 Planeado (por entregable)

| Pieza | Para qué | Entregable |
|---|---|---|
| Etherfuse API v2 (Integration List: 1–2 semanas) | Rampa MXN ↔ USDC/CETES/MEXe con SPEI | Instaward 1 |
| Standard Webhooks | Firma de webhooks salientes (ya firmamos eventos de prueba; falta con eventos reales) | Instaward 1 |
| Stellar Wallets Kit (Integration List: < 1 día) | Conectar wallets externas (Varial/Freighter, LOBSTR, xBull, Rabet) en el widget | Instaward 2 |
| Anchor Platform (Integration List: 1+ mes) | Exponer la rampa como anchor SEP-24/38 para cualquier wallet | Build Award, tramo 2 |
| Cuentas patrocinadas (CAP-33), fee-bump, OZ Relayer/Channels | Wallets con passkey sin XLM para el usuario (la smart account con passkey ya corre en testnet; falta el patrocinio) | Build Award, tramos 1–2 |
| Stellar Disbursement Platform (Integration List: 1–2 semanas) | Pagos masivos | Fuera de este alcance (después de mainnet) |

## 5. Seguridad

### 5.1 Ledger de doble partida (en la base, probado; no desplegado)

- Montos en `bigint` de unidad mínima con `CHECK (amount > 0)`; el sentido lo da `direction` (`debit`/`credit`).
- Un *constraint trigger* diferido revisa al COMMIT que **cada transacción sume cero por activo** y tenga al menos dos asientos. `SET CONSTRAINTS ALL IMMEDIATE` no lo evita (invariante 23).
- Asientos inmutables: UPDATE, DELETE y TRUNCATE bloqueados; las correcciones son reversas espejo, una sola vez y solo de una transacción `posted` (invariante 28).
- Saldo disponible no negativo, incluidas las salidas pendientes, con `FOR UPDATE` de las cuentas en orden de id contra carreras (invariantes 6 y 26; la carrera entre dos conexiones, invariante 27, no se puede simular en PGlite y queda para pgTAP en Supabase).
- Las funciones que validan son `SECURITY DEFINER` con `search_path` fijo, para que el RLS de quien llama no pueda esconder filas (invariante 18).

### 5.2 Idempotencia

- **En la base (existe):** `unique (app_id, mode, key)` en `idempotency_keys`, hash sha256 del cuerpo, respuesta congelada, solo se guardan respuestas 2xx/4xx, caducidad de 7 días. `mongli_post_ledger_transaction()` devuelve el mismo id con la misma llave y rechaza otra llave con otro cuerpo (`idempotency_key_reused`).
- **En la API (planeado):** encabezado `Idempotency-Key` obligatorio en todo POST que mueva dinero. Hoy ningún endpoint mueve dinero.

### 5.3 Webhooks firmados

- **En producción no se envía ningún webhook.** En el código (sin desplegar al 5-dic-2026) ya se mandan eventos **de ejemplo** desde `/consola` con `POST /api/v1/webhooks/test`: firma HMAC-SHA256 de `id.timestamp.cuerpo` con encabezados `webhook-id`, `webhook-timestamp` y `webhook-signature` (Standard Webhooks), secreto `whsec_` derivado del secreto del servidor (no se rota por separado), hasta 3 intentos con espera creciente en ~15 s y protección SSRF. No hay historial ni reenvío.
- En la base existe el esquema: URL de destino solo HTTPS con nombre público (sin IP privada, ni disfrazada en entero/hex/octal, sin `localhost`, `.internal` ni `user@`; prueba 36), un evento por endpoint, cada intento suma exactamente +1, *backoff* 30 s·2ⁿ con tope de 12 h, `dead` al agotar intentos y reenvío manual.
- **Planeado:** eventos reales de las órdenes, secreto por endpoint en Supabase Vault con rotación, historial y reenvío, y ejemplo de verificación en el SDK.
- **Entrantes (planeado):** Etherfuse firma con HMAC sobre JSON canónico, reintenta solo 3 veces y no manda ID de evento (`docs/investigacion/05-etherfuse-rampas-mxn.md` §3.9). Guardamos el aviso, deduplicamos por `orderId + status + updatedAt` y **confirmamos con un GET a Etherfuse antes de cambiar el estado**.

### 5.4 Validaciones en la base

Dominios y CHECK: CLABE con dígito verificador (`mongli_is_valid_clabe`), direcciones Stellar G/C de 56 y M de 69 caracteres, `kyc_level` 0–3 con topes por operación, 24 h y 30 días, cotización de 1 h como máximo, on-ramp que no se completa sin hash, CLABE de depósito y referencia que no cambian después de mostrarse, `sandbox` solo en modo test, y una app sin `live_enabled` no puede crear nada en live (invariante 34). Aislamiento por app con RLS y llaves foráneas compuestas `(id, app_id, mode)` (invariantes 17 y 22). Bitácora `audit_log` append-only con cadena de hashes sha256 verificable (invariantes 16 y 35).

### 5.5 API pública (existe)

- Límite de 60 peticiones por minuto por IP (en memoria de cada instancia; no es global) y mapa acotado a 20,000 IPs contra `x-forwarded-for` falsos. En código, sin desplegar: con `sk_test`, verificación y cotización suben a 300/min por app.
- Cuerpo JSON de máximo 8 KB leído en *streaming* (413 aunque no venga `Content-Length`), 415 si no es JSON, campos de texto de máximo 320 caracteres.
- Errores internos sin detalles (`internal_error`); los de proveedores dicen cuál falló.
- Las wallets de la demo nunca envían llaves al servidor.
- `/.well-known/security.txt` (RFC 9116) y política de divulgación en https://mongli-mou.vercel.app/seguridad#divulgacion.

### 5.6 Pendientes de seguridad (comprometidos en los tramos)

- Modelo de amenazas STRIDE y plan de monitoreo on-chain (obligatorios en el tramo 2 del Build Award; los adelantamos al Instaward 2).
- Límite por llave de API con almacenamiento compartido (hoy por IP o por llave, pero en memoria de cada instancia).
- Anclar el último hash de `audit_log` fuera de la base (por ejemplo, en un memo de Stellar), porque la cadena no detecta que alguien con privilegios de dueño borre las últimas filas (`docs/BASE-DE-DATOS.md` §11).
- Auditoría externa antes de mainnet si hay contratos propios (Audit Bank del SCF).

## 6. Cómo verificarlo

```bash
pnpm install
pnpm exec tsx --test tests/*.test.ts   # 174 pruebas (5-dic-2026): validadores y API, llaves y webhooks, retiro, rampa de prueba y liquidación (Horizon simulado en las pruebas)
node scripts/test-db.mjs                # 40 pruebas de la migración en Postgres en memoria
curl -s https://mongli-mou.vercel.app/api/v1/status
curl -s "https://mongli-mou.vercel.app/api/v1/quote?amount=500&to=USDC"
curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/clabe \
  -H 'content-type: application/json' -d '{"clabe":"032180000118359719"}'
```
