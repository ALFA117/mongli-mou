# 08 — Arquitectura de backend, datos y seguridad de Mongli.mou

> Investigación del 4 de diciembre de 2026 para **Mongli.mou**: infraestructura de pagos y rampas MXN ↔ Stellar para desarrolladores. La idea es "ya tienes tu propio Mongli".
> Tomé como referencia a Stripe, Modern Treasury, Circle, el Anchor Platform, la Stellar Disbursement Platform, el wallet-backend del SDF, OpenZeppelin Relayer, Etherfuse, Pollar, Accesly y nuestro propio KioPay (Pey/CoDi).
> Las fuentes están al final. Cuando algo no se pudo confirmar, lo digo.

---

## 0. Resumen ejecutivo

1. **El ledger es la fuente de verdad, no la cadena ni el banco.** Usamos un libro de doble partida en Postgres, inmutable y con montos en enteros (centavos para MXN y stroops para activos de Stellar). Lo concilian tres partes: el proveedor fiat (Pey o Etherfuse), el ledger y la red Stellar. Así lo hacen Stripe Ledger y Modern Treasury.
2. **Todo POST lleva `Idempotency-Key`.** Guardamos la respuesta, los parámetros y un *recovery point*. Las fases son atómicas, como Stripe (brandur.org). En la cadena, la idempotencia sale del *hash* de la transacción y de sus `timeBounds`.
3. **Las máquinas de estado viven en la base de datos.** Una tabla de transiciones permitidas y un trigger rechazan cualquier salto ilegal (por ejemplo, pasar de `failed` a `completed`). El historial es *append-only*.
4. **Validamos en la base, no solo en el código:** `CHECK`, dominios para direcciones G/C/M y CLABE con su dígito verificador, `UNIQUE` para claves de rastreo y hashes, triggers de inmutabilidad, RLS por tenant, saldos no negativos garantizados por SQL y bloqueo de cuentas en orden determinista.
5. **El modo `test` usa testnet y el modo `live` usa mainnet.** Es la misma API con llaves distintas (`mm_test_…` y `mm_live_…`), al estilo Stripe. Las llaves restringidas tienen *scopes*.
6. **Los webhooks siguen Standard Webhooks.** Firmamos con HMAC (v1) y Ed25519 (v2a), reintentamos durante unos 3 días con backoff y *jitter*, deshabilitamos el endpoint si falla de forma persistente, protegemos contra SSRF y permitimos *replay* manual.
7. **La custodia tiene tres niveles.** (a) No custodial por omisión: *smart accounts* de OpenZeppelin con passkeys y nuestro relayer paga las comisiones. (b) Co-firmado o MPC opcional (Turnkey, como Pollar). (c) La tesorería propia se firma con **AWS KMS Ed25519**, que existe desde noviembre de 2025, desde un *signer service* aislado y con motor de políticas.
8. **Monitoreo de la red con Stellar RPC `getEvents`.** Leemos los eventos unificados de CAP-67, guardamos un cursor persistente, detectamos huecos y hacemos *backfill* desde Galexie o un data lake cuando nos salimos de la ventana de unos 7 días. Horizon está "cerca del fin de vida", así que no dependemos de él.
9. **Stack:** Next.js (dashboard y landing) + **Hono** (API pública con OpenAPI) en Vercel, *workers* Node en **Fly.io** (observer, submitter, dispatcher y conciliación), **Supabase Postgres** (pgmq, pg_cron, Vault, RLS), Upstash Redis para *rate limiting*, OpenZeppelin Relayer para las comisiones, OpenTelemetry y Sentry.

---

## 1. Notas sobre nombres dictados

| Dictado | Nombre correcto | Evidencia |
|---|---|---|
| "Access li" | **Accesly** | GitHub `Accesly/SDKAccesly` (`@accesly/core`, `@accesly/react`) y DoraHacks *buidl* 33970. Es autenticación no custodial con passkeys y MPC, con *smart wallet* C-address. La versión 1.29.0 agrega pagos x402 en USDC. |
| "Polar con 2 L" | **Pollar** | `github.com/pollar-xyz/pollar`, `docs.pollar.xyz` y la página del SCF `communityfund.stellar.org/project/pollar-nqe`. Es un SDK de onboarding y wallets. La versión 0.12.0 movió las rampas a "órdenes ejecutadas en servidor" y agregó wallets co-firmadas con Turnkey. |
| "Herfus / éter Fuse" | **Etherfuse** | `docs.etherfuse.com`: rampas MXN (SPEI) y swaps, con los tokens CETES y USDC en Stellar. |
| "Instaword Ti" | **Instawards** del SCF | Blog del Stellar Ambassador Program (sept-oct 2026): Instawards de hasta 15,000 USD para prototipos tempranos y Build Award de hasta 150,000 USD en XLM. |
| "Stellar reinbet" | **No confirmado** | Lo analiza `03-stellar-reinbet.md`. Las candidatas más probables son la wallet Rabet y el programa Stellar Wave. En mi búsqueda solo salió "Stellar Ramps", una suite de SEPs de 2022, que fonéticamente se parece menos. |

---

## 2. Cómo lo hacen los mejores (lo que copiamos y lo que no)

### 2.1 Stripe: idempotencia, webhooks y llaves
- **Idempotencia.** Se aplica en todo POST con el encabezado `Idempotency-Key`. Stripe guarda el código de estado y el cuerpo de la **primera** respuesta, sea de éxito o de error. Recomienda UUID v4, acepta hasta 255 caracteres y permite purgar las llaves después de 24 horas.
- **Implementación de referencia (brandur.org, ex Stripe).** La tabla `idempotency_keys` tiene `(user_id, idempotency_key)` único, `locked_at`, `request_method`, `request_path`, `request_params` (jsonb, para rechazar la misma llave con otros parámetros), `response_code`, `response_body` y `recovery_point`. La petición avanza en **fases atómicas** separadas por cada llamada externa (`started → ride_created → charge_created → finished`). Corre en `SERIALIZABLE` y responde 409 si otra petición tiene la llave tomada. Los trabajos en segundo plano se guardan en `staged_jobs` dentro de la misma transacción (*transactionally-staged job drain*, que es un *outbox*).
- **Webhooks.** El encabezado `Stripe-Signature` lleva `t=` (timestamp) y `v1=` (HMAC-SHA256). Las librerías toleran 5 minutos y prohíben la tolerancia 0. Stripe reintenta **hasta 3 días** con backoff exponencial en modo *live* y solo 3 veces en *sandbox*. **No garantiza el orden.** Pueden llegar duplicados, que se deduplican por `event.id`. Hay *replay* manual.
- **Llaves.** `pk_` es publicable, `sk_` es secreta y `rk_` es restringida con permisos por recurso. Cada una tiene variantes `_test_` y `_live_`. La rotación tiene un periodo de gracia de **7 días**. Las **políticas de acceso** filtran por IP, CIDR, ASN, país, VPN o Tor. Stripe ya etiqueta llaves "de agente" con reglas de aprobación para acciones sensibles. **Esta idea la copiamos para agentes de IA que usen Mongli.mou.**
- **Stripe Ledger** (stripe.dev). Es un log inmutable de eventos con transacciones balanceadas, y cada cuenta es un **estado** de un flujo. Las **cuentas puente (*clearing*) deben quedar en cero**: un saldo distinto de cero significa un evento faltante, tardío o erróneo. Se mide cada flujo por *clearing*, oportunidad (*timeliness*) y completitud. Las correcciones masivas pasan por revisión en dos fases.

### 2.2 Modern Treasury: el ledger como producto
- Una transacción solo se crea si la suma de débitos es igual a la de créditos. Los estados son `pending` (se puede reemplazar), `posted` (inmutable) y `archived`. Los errores se corrigen con **asientos de reversa o de diferencia**, nunca editando.
- **Candados de saldo.** Cada asiento puede llevar `available_balance_amount: { gte: 0 }` (o `gt`, `lt`, `lte`, `eq`) sobre el saldo pendiente, registrado o disponible. Si se viola, responde 422. También hay candados por **categoría** de cuentas, útiles para límites compartidos.
- **Candado de versión.** `lock_version` sube cada vez que cambia el saldo. El cliente manda la versión que leyó y la escritura falla si la cuenta ya cambió (concurrencia optimista).

### 2.3 Circle: separar "autenticar" de "autorizar"
- Las wallets controladas por el desarrollador usan **MPC 2-de-2**. Circle puede alojar los dos nodos, uno cada quien o ninguno.
- **Entity secret.** Son 32 bytes que **Circle nunca guarda**. En cada petición sensible viaja cifrado con la llave RSA-OAEP-SHA256 de Circle (`entitySecretCiphertext`) y **cada cifrado sirve una sola vez** (anti-replay). La API key autentica y el entity secret autoriza. El archivo de recuperación se descarga una sola vez.
- Las wallets de Circle **no listan Stellar** en lo que encontré (agregaron Monad, Aptos y Avalanche en 2025). CCTP V2 **sí** soporta Stellar (dominio 27) con un `CctpForwarder` obligatorio. Ojo: **USDC en Stellar tiene 7 decimales y CCTP usa 6.** Si `destinationCaller` está mal, los fondos se pierden.

### 2.4 Ecosistema Stellar
- **Anchor Platform (SDF).** Tiene un *SEP server* público, un *Platform server* privado, PostgreSQL, Kafka, un *Event Service* opcional (webhooks) y un *Payment Observer* opcional (RPC o Horizon). Tú construyes el *Business Server* que responde a sus *callbacks* (autenticados con un JWT firmado). No guarda PII. Los estados SEP-6/24/31 son `incomplete`, `pending_anchor`, `pending_user_transfer_start`, `pending_user_transfer_complete`, `pending_stellar`, `pending_trust`, `completed`, `refunded`, `expired` y `error`. Ofrece métodos como `do_stellar_refund` y `notify_refund_pending`. **SEP-45** (autenticación de *contract accounts* C…) se suma a SEP-10 y no lo reemplaza: hay que implementar ambos.
- **Stellar Disbursement Platform.** Su **Transaction Submission Service** es independiente: lee una cola de transacciones y maneja un *pool* de **channel accounts** para evitar el cuello de botella del número de secuencia. Es multi-tenant con migraciones por tenant.
- **stellar/wallet-backend** (base de Meridian Pay). Usa un `ChannelAccountService` y un `FeeBumpService`: envuelve la transacción del usuario en un *fee-bump* para que el usuario final no necesite XLM. La fuente es un resumen automático de DeepWiki; hay que revisar el código.
- **OpenZeppelin Relayer y el plugin Channels.** Reemplazan a **Launchtube, que fue retirado**. El plugin hace envío en paralelo con channel accounts y *fee-bump* automático, con `max_fee` por omisión de 0.1 XLM. Existe la versión administrada "Stellar Channels", anunciada en marzo de 2026.
- **Smart wallets.** `stellar/smart-account-kit` (sobre las *Smart Accounts* de OpenZeppelin, con *context rules*, *signers* y *policies*) admite passkeys secp256r1, Ed25519 y firmantes delegados G…, además de transacciones patrocinadas. `passkey-kit` usa su propio contrato y **no está auditado**. Los dos kits no son compatibles entre sí.

### 2.5 Proveedores fiat que vamos a integrar
- **Etherfuse** (rampas MXN):
  - Las órdenes pasan por `created → funded → sourcingLiquidity → claimable → completed`, con `failed`, `canceled` y `refunded` como salidas.
  - Los eventos son `orderUpdated`, `paymentAccountUpdated`, `kycUpdated` y `kybUpdated`.
  - La firma llega en `X-Signature: sha256=<hex>`: es HMAC-SHA256 sobre el JSON **canonicalizado con RFC 8785 (JCS)**. El secreto viene en base64 *URL-safe* y un decodificador estándar da una llave equivocada.
  - **Solo hace 3 intentos con 5 segundos entre cada uno y no reenvía lo abandonado.** Por eso es obligatorio consultar el GET para conciliar.
  - La autorización va sin `Bearer`. El sandbox está en `api.sand.etherfuse.com` y permite simular la llegada de fiat. En Stellar crea las *trustlines* solas si mandas `walletAddress` en la cotización.
- **Pey / CoDi** (de KioPay):
  - Usa Standard Webhooks y admite **un solo webhook por API key**.
  - Los estados son solo `PENDING` y `PAID`. **No hay endpoint de devoluciones ni evento de vencimiento.**
  - **No hay sandbox: todo es producción.**
  - KioPay ya tiene validaciones reutilizables en `lib/peyValidate.js`: montos con 2 decimales, CLABE con dígito verificador de pesos 3-7-1, vencimiento ≥ 360 s, metadata ≤ 50 pares y `numRef` de 1 a 7 dígitos.
  - KioPay ya tiene el patrón correcto: confirmar el pago solo con webhook firmado o con un GET al proveedor, y aplicar el cambio con un `UPDATE` condicional `status IN ('pending','expired')`.
- **SPEI / CEP (Banxico).** **No encontré una API pública oficial** para validar CEP. Banxico tiene un portal web (CEP desde el 16 de marzo de 2018) y una consulta por lotes de 2 a 500 transferencias, con respuesta por correo en PDF o XML. La clave de rastreo tiene hasta 30 caracteres alfanuméricos. Para automatizar dependemos del proveedor SPEI.

### 2.6 Pollar y Accesly (competencia directa)
- **Pollar:** API de servidor (`server.api.pollar.xyz`), login social, wallets custodiales y co-firmadas con Turnkey, rotación de firmantes para recuperación y rampas como órdenes de servidor (API v3). En el SCF aparece como **"Not Awarded"** en su entrada Build de 72k.
- **Accesly:** SDK con submódulos `crypto`, `mpc`, `auth`, `webauthn` y `stellar`, OpenZeppelin Stellar v0.7.1 y pagos x402.
- **Hueco que ninguno resuelve públicamente:** ninguno documenta un **ledger auditable** para el desarrollador, **idempotencia formal**, **webhooks estándar firmados con reintentos y replay**, **conciliación fiat ↔ cadena** ni **modo test/live** al estilo Stripe. **Ahí competimos.**

---

## 3. Principios de diseño de Mongli.mou

1. **Los montos se guardan en enteros**, siempre en `bigint` y en la unidad mínima del activo. MXN usa escala 2 (centavos). XLM, USDC y CETES en Stellar usan escala 7 (stroops): en Stellar los montos son `int64` con 7 decimales y un máximo de 922,337,203,685.4775807. En la API los montos viajan como **string decimal** (`"125.50"`), nunca como `number` de JS. La conversión vive en una sola función probada. Si se usa CCTP, se convierte de 7 a 6 decimales sin perder el residuo.
2. **El dinero nunca cambia de lugar sin asiento.** Todo efecto financiero, sea fiat, cadena o comisión, pasa por `post_ledger_transaction()` dentro de la misma transacción SQL que cambia el estado del objeto de negocio.
3. **Lo registrado es inmutable.** Los asientos `posted` no se editan ni se borran: se revierten.
4. **Confirmamos desde el servidor.** Un pago está pagado solo si hay un webhook con firma válida y la consulta GET al proveedor lo confirma, o si un evento en la cadena observado por nosotros lo confirma. El cliente nunca marca pagos.
5. **Ningún efecto se aplica dos veces:** se usan llaves de idempotencia en la entrada, `UNIQUE` en identificadores externos (`webhook-id`, `eventId`, clave de rastreo, hash de la transacción, id de evento RPC) y `UPDATE` condicionales en las transiciones.
6. **La base de datos se defiende sola.** Aunque la API tenga un bug, los `CHECK`, triggers y RLS impiden estados imposibles.
7. **Modo prueba y modo real están separados físicamente** (columna `mode` más llaves distintas). El modo test usa testnet y el modo live usa mainnet. Ningún objeto cruza de modo.
8. **El "efecto externo" es una fase.** Cada llamada a Pey, a Etherfuse o a la red tiene un *recovery point* propio, como en Stripe y brandur.

---

## 4. Stack concreto propuesto

| Capa | Elección | Por qué |
|---|---|---|
| Monorepo | pnpm + Turborepo: `apps/web`, `apps/api`, `apps/workers`, `packages/sdk`, `packages/db` y `packages/core` (dinero, estados y validaciones compartidas) | Un solo lugar para tipos y validaciones, que se comparten entre la API, los workers y el SDK. |
| Dashboard y landing | **Next.js** en Vercel (leer `node_modules/next/dist/docs/` antes de programar, porque hay cambios importantes de versión) | Ya lo usamos y es buena vitrina para el SCF. |
| API pública | **Hono** + `@hono/zod-openapi` en **Vercel Functions** (Node, fluid compute). Usar **una sola función *catch-all*** | Genera OpenAPI automático para los SDKs. KioPay chocó con el límite de 12 funciones del plan Hobby, y una *catch-all* lo evita. Vercel da 300 s máximos en Hobby y 800 s en Pro. |
| Workers de larga duración | **Fly.io Machines** con Node: `chain-observer`, `tx-submitter`, `webhook-dispatcher`, `recon` y `scheduler` | Necesitan un proceso vivo (sondeo de RPC cada ledger, unos 5 s) y no caben bien en serverless. Alternativa: Vercel Workflows para flujos largos. |
| Base de datos | **Supabase Postgres** (Pro con PITR), RLS, **pgmq (Supabase Queues)**, **pg_cron** y **Vault** para secretos de webhooks | pgmq da entrega garantizada y "exactamente una vez dentro de la ventana de visibilidad", y vive en la misma transacción que el ledger, lo que funciona como *outbox*. |
| ORM y migraciones | SQL puro con la CLI de Supabase (migraciones versionadas) + **Drizzle** solo para tipos y consultas | Los constraints y triggers se escriben en SQL, no en un ORM. |
| Validación | **zod** en `packages/core`, compartido con el SDK | Los mensajes de error en español se reutilizan, como en KioPay. |
| Rate limiting | **Upstash Redis** (`@upstash/ratelimit`, *sliding window*) por llave y por IP | Es serverless y tiene baja latencia desde Vercel. |
| Firma y custodia | **AWS KMS** (`ECC_NIST_EDWARDS25519`, `ED25519_SHA_512` con `MessageType: RAW`) para las cuentas propias. **OpenZeppelin Smart Accounts** + `smart-account-kit` para usuarios no custodiales. **Turnkey** opcional para la modalidad co-firmada | Ver §11. |
| Envío a la red | **OpenZeppelin Relayer** autoalojado en Fly, con el plugin Channels (o el servicio administrado Stellar Channels en la beta) | Resuelve channel accounts, secuencias y *fee-bump*. Launchtube está retirado. |
| Proveedores de RPC | Dos proveedores pagados (por ejemplo Validation Cloud, QuickNode, Alchemy o Blockdaemon) más el público de testnet | Redundancia, y cada uno puede tener otra ventana de retención (se consulta con `getHealth`). |
| Observabilidad | **OpenTelemetry**, logs JSON (pino) en Axiom o Grafana Cloud, y **Sentry** | Trazas de punta a punta con `request_id`. |
| Pruebas | Vitest, **pgTAP** (invariantes de la base), testcontainers con Postgres, Stellar **Quickstart** local (`stellar/quickstart`) y testnet | Ver §15. |
| SDKs | Se generan desde OpenAPI (TS primero, luego Python y Go) más `@moni/react` para el *widget* de rampa | Experiencia tipo Stripe. |

---

## 5. Arquitectura (vista general)

```
                ┌─────────────── Desarrolladores / sus apps ───────────────┐
                │  SDK TS/Python · widget React · llaves mm_test_/mm_live_ │
                └───────────────┬───────────────────────────────▲──────────┘
                                │ HTTPS + Idempotency-Key       │ webhooks firmados
                                ▼                               │ (Standard Webhooks)
 ┌──────────────────── Vercel ─────────────────────┐   ┌────────┴─────────── Fly.io ───────────────────┐
 │ Next.js dashboard (Supabase Auth, RLS)          │   │ webhook-dispatcher  (pgmq → HTTP, reintentos) │
 │ Hono API /v1 (zod-openapi, auth por llave,      │   │ chain-observer      (RPC getEvents + cursor)  │
 │   rate limit Upstash, idempotencia)             │   │ tx-submitter        (→ OZ Relayer / KMS)      │
 │ /v1/inbound/pey · /v1/inbound/etherfuse         │   │ recon               (fiat ↔ ledger ↔ chain)   │
 └───────────┬─────────────────────────────────────┘   │ signer-service      (único con kms:Sign)      │
             │ SQL (rol api_service, RLS por tenant)    └───────┬──────────────────────┬──────────────┘
             ▼                                                  │                      │
 ┌──────────────────────── Supabase Postgres ───────────────────┴──────┐        ┌──────┴─────────┐
 │ ledger_* · payments · ramp_orders · chain_* · events (outbox/pgmq)  │        │ Stellar RPC x2 │
 │ idempotency_keys · api_keys · webhook_* · audit_log · recon_*       │        │ OZ Relayer     │
 │ pg_cron (vencimientos, conciliación) · Vault (secretos)             │        │ AWS KMS Ed25519│
 └─────────────────────────────────────────────────────────────────────┘        └────────────────┘
              ▲                                         ▲
              │ webhooks + GET de verificación          │
     ┌────────┴────────┐                       ┌────────┴────────┐
     │ Pey (CoDi/SPEI) │                       │ Etherfuse (SPEI │
     │ cobros MXN      │                       │ ↔ USDC/CETES)   │
     └─────────────────┘                       └─────────────────┘
```

**Flujo de una rampa de entrada (MXN → USDC en la wallet del usuario):**
1. `POST /v1/ramp_quotes` congela tipo de cambio y comisión con `expires_at`.
2. `POST /v1/onramps` (con idempotencia) crea la orden en `created` y pide instrucciones de pago: un QR CoDi de Pey o una CLABE o referencia SPEI de Etherfuse.
3. Llega el webhook del proveedor. Se verifica la firma, se guarda en `inbound_webhooks` con `UNIQUE(provider, external_event_id)` y se confirma con un GET.
4. En una sola transacción SQL, la orden pasa a `funds_received`, se registra el asiento `banco_pey (D) / clearing_onramp (C)` y se encola `onramp.funds_received` en el *outbox*.
5. El `tx-submitter` construye el pago o la invocación del contrato SAC con `timeBounds` y lo manda por el Relayer. Guarda `chain_transactions(hash UNIQUE, envelope_xdr, max_time)`.
6. El `chain-observer` ve el evento `transfer` o la transacción `SUCCESS` y, en una transacción SQL, pasa a `completed`, liquida `clearing_onramp → cliente` y encola el webhook `onramp.completed`.
7. La conciliación nocturna exige que `clearing_onramp` quede en **cero**.

---

## 6. Modelo de datos (tablas principales)

Convenciones:
- Los IDs se guardan como `uuid` (de preferencia v7, ordenables por tiempo) y se exponen con prefijo legible: `pay_…`, `onr_…`, `ofr_…`, `cus_…`, `evt_…`, `whe_…`.
- Todas las tablas de negocio llevan `tenant_id`, `mode ('test'|'live')`, `created_at` y `updated_at`.

| Dominio | Tablas |
|---|---|
| Tenants y acceso | `tenants`, `tenant_members` (usuarios del dashboard con su rol), `api_keys`, `api_key_access_policies` |
| Clientes y KYC | `customers` (usuarios finales del desarrollador), `email_verifications`, `kyc_profiles` (solo referencias y estado; la PII va al proveedor o cifrada), `kyc_checks` |
| Cuentas y wallets | `bank_accounts` (CLABE), `wallets` (dirección G/C/M, `custody_mode`), `assets` (código, emisor, `contract_id`, escala, red) |
| Ledger | `ledger_accounts`, `ledger_transactions`, `ledger_entries`, `ledger_account_balances_daily` (instantáneas) |
| Dinero en movimiento | `payments`, `ramp_quotes`, `ramp_orders` (`direction` on/off), `fiat_movements` (SPEI, CoDi, clave de rastreo), `refunds` |
| Cadena | `chain_transactions`, `chain_events` (ingeridos), `chain_cursors`, `channel_accounts` |
| Integración | `idempotency_keys`, `events` (outbox público), `webhook_endpoints`, `webhook_deliveries`, `inbound_webhooks` (de Pey y Etherfuse) |
| Riesgo y cumplimiento | `limits`, `risk_rules`, `risk_decisions`, `screening_results`, `travel_rule_records` (futuro) |
| Control | `status_transitions` (catálogo), `status_history`, `audit_log` (con cadena de hashes), `recon_runs`, `recon_exceptions` |

### 6.1 Tipos y dominios con validación

```sql
create type app_mode as enum ('test','live');

-- Direcciones Stellar (validación de forma; el checksum CRC16 se valida en la API con stellar-sdk StrKey)
create domain stellar_g_address as text check (value ~ '^G[A-Z2-7]{55}$');
create domain stellar_c_address as text check (value ~ '^C[A-Z2-7]{55}$');
create domain stellar_m_address as text check (value ~ '^M[A-Z2-7]{68}$');
create domain stellar_any_address as text check (value ~ '^(G[A-Z2-7]{55}|C[A-Z2-7]{55}|M[A-Z2-7]{68})$');
create domain tx_hash as text check (value ~ '^[0-9a-f]{64}$');

-- CLABE con dígito verificador (pesos 3,7,1) — el mismo algoritmo que kiopay/lib/peyValidate.js
create or replace function is_valid_clabe(c text) returns boolean
language plpgsql immutable as $$
declare s int := 0; w int[] := array[3,7,1];
begin
  if c !~ '^[0-9]{18}$' then return false; end if;
  for i in 1..17 loop
    s := s + ((substr(c,i,1)::int * w[((i-1)%3)+1]) % 10);
  end loop;
  return ((10 - (s % 10)) % 10) = substr(c,18,1)::int;
end $$;
create domain clabe as text check (is_valid_clabe(value));

create domain clave_rastreo as text check (value ~ '^[A-Za-z0-9]{1,30}$');
create domain money_minor as bigint check (value >= 0);
```

### 6.2 Activos

```sql
create table assets (
  id            uuid primary key default gen_random_uuid(),
  mode          app_mode not null,             -- test=testnet, live=mainnet
  code          text not null check (code ~ '^[A-Za-z0-9]{1,12}$'),
  issuer        stellar_g_address,             -- null para XLM nativo y para MXN fiat
  contract_id   stellar_c_address,             -- SAC del activo (para eventos Soroban)
  kind          text not null check (kind in ('fiat','stellar_native','stellar_classic','soroban_token')),
  scale         smallint not null check (scale between 0 and 18),  -- MXN=2, Stellar=7
  unique (mode, code, issuer)
);
```

---

## 7. Ledger de doble partida (núcleo)

### 7.1 Esquema

```sql
create table ledger_accounts (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references tenants(id),
  mode            app_mode not null,
  code            text not null,  -- p.ej. 'customer:cus_123:available', 'clearing:onramp', 'provider:pey:bank'
  asset_id        uuid not null references assets(id),
  kind            text not null check (kind in ('asset','liability','equity','revenue','expense','clearing')),
  normal_balance  text not null check (normal_balance in ('debit','credit')),
  allow_negative  boolean not null default false,
  posted_balance  bigint not null default 0,   -- en sentido "normal": positivo = saldo a favor de la naturaleza de la cuenta
  pending_balance bigint not null default 0,   -- incluye pendientes (reservas)
  lock_version    bigint not null default 0,
  is_hot          boolean not null default false, -- cuentas de altísimo tráfico: saldo calculado asíncrono
  unique (tenant_id, mode, code),
  check (allow_negative or kind = 'clearing' or posted_balance >= 0),
  check (allow_negative or kind = 'clearing' or pending_balance >= 0)
);

create table ledger_transactions (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  mode            app_mode not null,
  status          text not null check (status in ('pending','posted','archived')),
  effective_at    timestamptz not null default now(),
  description     text check (length(description) <= 280),
  source_type     text not null,               -- 'onramp','offramp','payment','fee','refund','adjustment'
  source_id       uuid not null,
  external_ref    text,                        -- clave de rastreo, tx hash, etc.
  reverses_id     uuid references ledger_transactions(id),
  idempotency_key text not null,
  posted_at       timestamptz,
  created_at      timestamptz not null default now(),
  unique (tenant_id, mode, idempotency_key),
  check ((status = 'posted') = (posted_at is not null))
);

create table ledger_entries (
  id              bigint generated always as identity primary key,
  transaction_id  uuid not null references ledger_transactions(id),
  account_id      uuid not null references ledger_accounts(id),
  direction       text not null check (direction in ('debit','credit')),
  amount          bigint not null check (amount > 0),
  asset_id        uuid not null references assets(id),
  created_at      timestamptz not null default now()
);
create index on ledger_entries (account_id, id);
create index on ledger_entries (transaction_id);
```

### 7.2 Invariantes que impone la base

1. **Partida doble.** Un *constraint trigger* `DEFERRABLE INITIALLY DEFERRED` valida al hacer COMMIT que, por transacción y por activo, la suma de débitos sea igual a la de créditos. Además, el asiento y su cuenta deben tener el mismo activo.

```sql
create or replace function ledger_check_balanced() returns trigger
language plpgsql as $$
begin
  if exists (
    select 1 from ledger_entries e
    where e.transaction_id = new.transaction_id
    group by e.asset_id
    having sum(case when e.direction='debit' then e.amount else -e.amount end) <> 0
  ) then
    raise exception 'LEDGER_UNBALANCED: tx % no cuadra', new.transaction_id using errcode = 'P0001';
  end if;
  if exists (select 1 from ledger_entries e join ledger_accounts a on a.id=e.account_id
             where e.transaction_id=new.transaction_id and a.asset_id<>e.asset_id) then
    raise exception 'LEDGER_ASSET_MISMATCH' using errcode = 'P0001';
  end if;
  return null;
end $$;

create constraint trigger trg_ledger_balanced
after insert on ledger_entries deferrable initially deferred
for each row execute function ledger_check_balanced();
```

2. **Inmutabilidad.** Un trigger `BEFORE UPDATE OR DELETE` en `ledger_entries` siempre lanza excepción. En `ledger_transactions` solo se permite `pending → posted` o `pending → archived`. Además se ejecuta `REVOKE UPDATE, DELETE ON ledger_entries FROM api_service, authenticated`.
3. **Saldos no negativos.** La función de registro actualiza saldos con un `UPDATE … WHERE (allow_negative OR posted_balance + delta >= 0)` y verifica `ROW_COUNT`. Si falla, lanza `INSUFFICIENT_FUNDS`, que la API traduce a un 422 al estilo Modern Treasury.
4. **Sin interbloqueos.** Antes de escribir se bloquean las cuentas con `SELECT … FROM ledger_accounts WHERE id = ANY($1) ORDER BY id FOR UPDATE`, siempre en el mismo orden.
5. **Concurrencia optimista opcional.** La API acepta `lock_version` por asiento, como Modern Treasury, para clientes que necesitan "leer, decidir y escribir".
6. **Cuentas calientes.** La tesorería y las cuentas de comisiones se marcan como `is_hot`. No se les actualiza el saldo en línea: se calcula por agregación incremental con un job, o se reparten en N subcuentas. Así se evita contención.

### 7.3 Función de registro (única puerta de entrada)

`post_ledger_transaction(p jsonb)` es `SECURITY DEFINER`, con `search_path=''` y nombres calificados por esquema. Hace lo siguiente:
- valida el tenant y el modo;
- inserta la transacción (si choca con `UNIQUE(idempotency_key)` devuelve la existente, lo que la hace idempotente);
- bloquea las cuentas en orden;
- inserta los asientos;
- aplica los deltas con el signo según `normal_balance`;
- sube `lock_version`;
- escribe en `audit_log`;
- y devuelve el id.

Solo el rol `api_service` y los workers pueden ejecutarla. **Nadie inserta asientos directamente.**

### 7.4 Plan de cuentas mínimo por tenant

| Cuenta | Tipo | Significado |
|---|---|---|
| `provider:pey:bank` / `provider:etherfuse:mxn` | asset | MXN que está en el proveedor fiat |
| `treasury:stellar:<asset>` | asset | Activos en nuestras cuentas Stellar (distribución) |
| `customer:<cus>:available` | liability | Lo que le debemos al cliente (modo custodial) |
| `customer:<cus>:reserved` | liability | Fondos apartados para una orden en curso |
| `clearing:onramp` / `clearing:offramp` / `clearing:chain_inflight` | clearing | **Deben volver a 0.** Es el detector de errores de Stripe Ledger |
| `revenue:fees:<tenant>` | revenue | Comisión de Mongli.mou |
| `expense:network_fees` | expense | Comisiones XLM que paga el relayer |
| `suspense:unmatched` | clearing | Depósitos sin dueño (memo equivocado o monto distinto). Requiere revisión humana |

En **modo no custodial**, el saldo del usuario vive en su propia *smart account*, no en el ledger. El ledger registra solo lo que **pasa por nosotros**: fiat recibido, cripto enviada, comisiones y devoluciones. Eso reduce el riesgo regulatorio y el tamaño del ledger.

---

## 8. Idempotencia (API y cadena)

```sql
create table idempotency_keys (
  id              bigint generated always as identity primary key,
  tenant_id       uuid not null,
  mode            app_mode not null,
  api_key_id      uuid not null,
  key             text not null check (length(key) between 8 and 255),
  request_method  text not null,
  request_path    text not null,
  request_hash    bytea not null,            -- sha256 del cuerpo canónico (JCS)
  recovery_point  text not null default 'started',
  locked_at       timestamptz,
  response_code   int,
  response_body   jsonb,
  created_at      timestamptz not null default now(),
  last_run_at     timestamptz not null default now(),
  unique (tenant_id, mode, key)
);
```

**Reglas:**
- `Idempotency-Key` es obligatoria en todo POST que mueva dinero. Si falta, se responde 400 (Stripe la hace opcional, pero en dinero conviene obligarla).
- Si se reutiliza la llave con otro `request_hash`, se responde **422 `IDEMPOTENCY_KEY_REUSED`**.
- Si la llave está tomada (`locked_at` de hace menos de 60 s), se responde **409** y el cliente reintenta con backoff. Si el candado ya venció, otra ejecución lo toma, lo que cubre las caídas.
- Se guardan las respuestas 2xx y 4xx deterministas. Las 5xx **no se guardan**: se libera el candado y el reintento continúa desde el `recovery_point`.
- Las llaves se purgan después de 7 días con pg_cron, borrando por lotes. Brandur cuenta que en Stripe borrarlas una por una no alcanzaba.
- Encabezado `Idempotent-Replayed: true` en las respuestas repetidas.

**En la cadena:**
- Toda transacción se firma **con `timeBounds.maxTime`** (por ejemplo, +120 s).
- Se guarda `hash UNIQUE` y el `envelope_xdr` firmado. Reenviar **el mismo sobre** es seguro: mismo hash y misma secuencia, así que no hay doble gasto.
- **Solo se construye una transacción nueva** cuando (a) ya pasó `maxTime` según el `closeTime` del último ledger y (b) `getTransaction(hash)` responde `NOT_FOUND`. Así se evita el error clásico de "reintentar = pagar dos veces".
- Stellar tiene **finalidad determinista** (SCP): un ledger cerrado no se revierte. Basta una confirmación y no hay que esperar bloques ni manejar *reorgs*.

---

## 9. Máquinas de estado en la base de datos

### 9.1 Catálogo de transiciones

```sql
create table status_transitions (
  entity    text not null,     -- 'onramp','offramp','payment','chain_tx','webhook_delivery'
  from_st   text not null,
  to_st     text not null,
  primary key (entity, from_st, to_st)
);

create or replace function enforce_transition() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if not exists (select 1 from status_transitions
                   where entity = tg_argv[0] and from_st = old.status and to_st = new.status) then
      raise exception 'ILLEGAL_TRANSITION % → % (%)', old.status, new.status, tg_argv[0]
        using errcode = 'P0002';
    end if;
    insert into status_history(entity, entity_id, from_st, to_st, at, actor)
    values (tg_argv[0], new.id, old.status, new.status, now(), current_setting('app.actor', true));
    new.updated_at := now();
  end if;
  return new;
end $$;

create trigger trg_onramp_status before update of status on ramp_orders
for each row when (new.direction = 'on') execute function enforce_transition('onramp');
```

### 9.2 Rampa de entrada (MXN → cripto)

```
created ──► awaiting_funds ──► funds_received ──► (risk_review) ──► converting ──► sending_onchain ──► completed
   │              │                  │                  │                              │
   │              ▼                  ▼                  ▼                              ▼
   └──────► expired          refund_pending ◄──── rejected                         failed_onchain ──► (reintento) sending_onchain
                                    │                                                   │
                                    ▼                                                   ▼
                                 refunded                                         refund_pending
```

- **Pago tardío** (llega después de `expired`): se acepta y pasa `expired → funds_received`, como en KioPay. Se vuelve a cotizar o se devuelve según la política del tenant.
- **Pago menor al esperado:** no se aplica. Pasa a `suspense:unmatched` y luego a `refund_pending`.
- **Doble pago** (el mismo QR pagado dos veces): el segundo pago genera un `fiat_movement` sin orden y pasa a `refund_pending`.
- Como **Pey no tiene endpoint de devoluciones**, las devoluciones MXN salen por un SPEI saliente con otro proveedor (Etherfuse o un socio SPEI). Mientras no exista ese camino, el estado `refund_pending` exige operación manual y lo dice en el dashboard.

### 9.3 Rampa de salida (cripto → MXN)

```
created ──► awaiting_deposit ──► deposit_received ──► payout_pending ──► paid_out ──► completed
                 │                      │                   │
                 ▼                      ▼                   ▼
              expired            refund_pending ──► refunded (on-chain de regreso)
                                                     payout_failed ──► refund_pending
```

La mayoría de los estados se mapea 1:1 con los de Etherfuse (`created`, `funded`, `completed`, `failed`, `canceled` y `refunded`) y con los estados SEP-24 cuando actuemos como *anchor* (`pending_user_transfer_start` corresponde a `awaiting_deposit`, y `pending_anchor` a `deposit_received` o `payout_pending`). **Guardamos el estado del proveedor en una columna separada** (`provider_status`) y **nunca** lo usamos directamente como nuestro estado.

---

## 10. Validaciones fuertes, RLS y multi-tenant

### 10.1 Patrón de tenancy

- **Dashboard** (usuarios humanos): Supabase Auth guarda los tenants del usuario en `app_metadata`, que el usuario no puede editar (`user_metadata` sí, y por eso no se usa). Las políticas son `to authenticated` y usan `(select auth.jwt())` envuelto en `select` para que se evalúe una vez por consulta. Las columnas `tenant_id` llevan índice.
- **API pública** (llaves de desarrollador): **no** usa `service_role`, que se salta el RLS. Usa un rol Postgres propio, `api_service`, **sin `BYPASSRLS`**. En cada transacción ejecuta:

```sql
select set_config('app.tenant_id', $1, true), set_config('app.mode', $2, true), set_config('app.actor', $3, true);
```

La política queda así:

```sql
create policy tenant_isolation on payments
  as restrictive for all to api_service
  using (tenant_id = (select current_setting('app.tenant_id', true))::uuid
         and mode = (select current_setting('app.mode', true))::app_mode)
  with check (tenant_id = (select current_setting('app.tenant_id', true))::uuid
              and mode = (select current_setting('app.mode', true))::app_mode);
```

El tercer argumento `true` de `set_config` (equivalente a `SET LOCAL`) hace que el valor dure solo la transacción. Eso es obligatorio con el *pooler* en modo transacción (Supavisor).
- **Workers:** usan el rol `worker_service`, con permisos mínimos por tabla y con el tenant fijado por mensaje. Solo `recon` y las migraciones usan un rol con `BYPASSRLS`.
- **Funciones `SECURITY DEFINER`:** viven en un esquema `private` que no se expone en PostgREST, con `search_path=''`.

### 10.2 Lista de verificaciones en la base

| Riesgo | Defensa en SQL |
|---|---|
| Monto negativo o cero | `CHECK (amount > 0)` en asientos, órdenes y pagos |
| Decimales de más | Montos `bigint` en unidad mínima. En la API, zod rechaza más de `scale` decimales |
| Dirección inválida | Dominios `stellar_*_address` más StrKey en la API |
| CLABE inválida | Dominio `clabe` con dígito verificador |
| Evento externo duplicado | `UNIQUE(provider, external_event_id)` en `inbound_webhooks`, `UNIQUE(clave_rastreo, fecha_operacion, banco_emisor)` en `fiat_movements` y `UNIQUE(hash)` en `chain_transactions` |
| Evento de cadena duplicado | `UNIQUE(network, event_id)` en `chain_events` (el `id` de `getEvents` es único y ordenado) |
| Doble aplicación | `UPDATE … WHERE status IN (…) RETURNING`: si no devuelve filas, alguien más ya lo aplicó |
| Salto ilegal de estado | `enforce_transition()` |
| Edición de historial | Triggers de inmutabilidad más `REVOKE` |
| Fuga entre tenants | RLS restrictiva por `tenant_id` y `mode` |
| Mezcla de test y live | `mode` en toda FK compuesta, por ejemplo `foreign key (wallet_id, mode) references wallets(id, mode)` |
| Cotización vencida | `CHECK (expires_at > created_at)` y la función de ejecución valida `now() < expires_at` |
| Límite excedido | Función `check_limits(customer, amount)` dentro de la misma transacción, con ventanas de 24 h y 30 días sobre `ramp_orders` |

---

## 11. API keys, autenticación y scopes

- **Formato:** `mm_test_sk_<32 bytes base62>`, `mm_live_sk_…`, restringidas `mm_live_rk_…` y publicables `mm_live_pk_…` (solo para el *widget*). El prefijo permite que GitHub y otros escáneres de secretos las detecten (conviene registrarse en el programa de *secret scanning* de GitHub).
- **Almacenamiento:** solo se guarda `HMAC-SHA256(pepper, key)`, con el *pepper* en el KMS o en Vault, más los últimos 4 caracteres y el prefijo para mostrarlos. La llave **se muestra una sola vez**.
- **Tabla:**

```sql
create table api_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null, mode app_mode not null,
  kind text not null check (kind in ('secret','restricted','publishable')),
  key_hash bytea not null unique, last4 text not null, name text not null,
  scopes text[] not null default '{}',
  check (kind <> 'restricted' or cardinality(scopes) > 0),
  check (scopes <@ array['payments:read','payments:write','ramps:read','ramps:write',
                         'customers:read','customers:write','kyc:write','wallets:write',
                         'webhooks:manage','ledger:read','balances:read']::text[]),
  is_agent boolean not null default false,     -- llave de agente de IA: acciones sensibles piden aprobación
  allowed_cidrs cidr[], expires_at timestamptz, revoked_at timestamptz,
  last_used_at timestamptz, created_by uuid, created_at timestamptz not null default now()
);
```

- **Rotación:** periodo de gracia configurable (7 días por omisión, como Stripe) y alerta si la llave vieja se sigue usando.
- **Llaves de agente** (como Stripe): si `is_agent`, las operaciones `ramps:write` o los montos arriba de un umbral quedan en `requires_approval` hasta que un humano las apruebe en el dashboard. **Es diferenciador para la ola de pagos con agentes y x402.**
- **Usuarios finales con wallet propia:** se autentican con **SEP-10** (cuentas G) y **SEP-45** (cuentas C, *smart accounts*). Así nuestras APIs de rampa también son compatibles con wallets del ecosistema.

---

## 12. Webhooks

### 12.1 Salientes (Mongli.mou → desarrollador)

- **Estándar:** Standard Webhooks, con los encabezados `webhook-id`, `webhook-timestamp` y `webhook-signature`.
  - Firma `v1,` (HMAC-SHA256 con un secreto `whsec_` de 24 a 64 bytes) **y** `v2a,` (Ed25519; la llave pública se publica en `/.well-known/moni-webhook-keys`). v1a está deprecada.
  - La rotación manda las dos firmas a la vez durante la transición.
- **Payload:** `{type, timestamp, data}` con tipos jerárquicos (`onramp.completed`, `payment.failed`, `kyc.updated`, `wallet.created`, `ledger.transaction.posted`). Opción de **eventos delgados** (solo IDs) para tenants sensibles a la PII. Cada payload pesa menos de 20 KB.
- **Outbox:** el evento se inserta en `events` **en la misma transacción** que el cambio de estado, y un trigger lo empuja a pgmq. El `webhook-dispatcher` lee con un *visibility timeout* de 30 s y entrega con un timeout de 15 s.
- **Reintentos:** inmediato, 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 14 h, 20 h y 24 h (unos 3 días), con *jitter*. Reglas por código:
  - `2xx`: éxito.
  - `410`: deshabilita el endpoint.
  - `429`, `502` y `504`: se baja el ritmo y se respeta `Retry-After`.
  - Después de 3 días de fallas, el endpoint pasa a `disabled` y se avisa por correo.
- **No prometemos orden** (Stripe tampoco). Cada evento lleva `data.object.version` para que el consumidor descarte versiones viejas.
- **SSRF:** los envíos salen por un proxy de egreso que bloquea IP privadas y la *metadata* de la nube (estilo Smokescreen). La URL se valida al registrarla y otra vez al resolver el DNS en cada envío. Producción exige HTTPS.
- **Herramientas:**
  - `POST /v1/webhook_endpoints/{id}/test` para enviar un evento de prueba.
  - `POST /v1/events/{id}/resend` para reenviar un evento.
  - En el dashboard, la lista de entregas con la petición y la respuesta.
  - Un CLI `moni listen` para reenviar a `localhost`, como `stripe listen`.
- **Tablas:** `webhook_endpoints (url, secret_ref → Vault, enabled_events text[], status)` y `webhook_deliveries (event_id, endpoint_id, attempt, status_code, latency_ms, next_attempt_at, UNIQUE(event_id, endpoint_id, attempt))`.

### 12.2 Entrantes (Pey y Etherfuse → Mongli.mou)

| Proveedor | Verificación | Deduplicación | Nota |
|---|---|---|---|
| Pey | Standard Webhooks (`standardwebhooks` SDK) con el **body crudo** | `webhook-id` | Un solo webhook por API key: un *router* interno reparte por tenant según `metadata.moniRef`. |
| Etherfuse | `X-Signature: sha256=<hex>`: HMAC-SHA256 sobre el **JSON canonicalizado con RFC 8785**. El secreto se decodifica como **base64 URL-safe** | `eventId` | Solo 3 reintentos: **hay que sondear los GET** cada N minutos para las órdenes abiertas. |

Regla de oro (ya probada en KioPay):
1. Verificar la firma.
2. Guardar en `inbound_webhooks`.
3. Responder 200 rápido.
4. Procesar de forma asíncrona y **confirmar con el GET del proveedor** antes de mover dinero.
5. Si falla la base, responder 500 para que el proveedor reintente.

---

## 13. Custodia de llaves y envío de transacciones

### 13.1 Tres modos por tenant (`custody_mode`)

| Modo | Para quién | Cómo |
|---|---|---|
| **non_custodial** (por omisión) | Apps de consumo | *Smart account* de OpenZeppelin por usuario (dirección C…), firmante **passkey** (secp256r1, WebAuthn) más firmante de recuperación. Políticas en el contrato: límite diario, lista blanca y *timelock*. Se usa `smart-account-kit` (no `passkey-kit`, que no está auditado). **Nosotros nunca tenemos la llave.** |
| **co_signed** (MPC/TEE) | Fintechs que quieren recuperación asistida | **Turnkey** (como Pollar) o un esquema 2-de-3 (usuario, Mongli.mou y respaldo). El firmante de Mongli.mou solo firma si pasan las políticas. |
| **custodial** | B2B, tesorerías y nuestras propias cuentas | Cuentas G con firmantes en **AWS KMS Ed25519**. Se firma el *hash* de 32 bytes del *signature payload* de Stellar con `ED25519_SHA_512` y `MessageType=RAW`. Multifirma con umbrales: 2 llaves KMS en cuentas AWS distintas más 1 llave fría para recuperación. |

### 13.2 Servicio de firma aislado (`signer-service`)

- Es **el único** proceso con permiso IAM `kms:Sign`. Vive en una red privada en Fly (WireGuard 6PN) y sin acceso público.
- Recibe `{tx_xdr, purpose, order_id}` y **vuelve a decodificar el XDR**. Valida contra un motor de políticas: destino en lista blanca o igual al de la orden, monto igual al del ledger, activo correcto, `maxTime` ≤ 5 min y sin operaciones extra (`setOptions`, `accountMerge`).
- Solo entonces firma. Cada firma queda en `audit_log`.
- **La idea viene de Circle:** autenticar (API key) es distinto de autorizar (el *entity secret* o, aquí, la política del firmante). Una API key robada no basta para mover fondos de la tesorería.

### 13.3 Comisiones y rendimiento

- Las comisiones de red las paga Mongli.mou con **fee-bump** (OpenZeppelin Relayer o el `FeeBumpService` del wallet-backend). Se registran en `expense:network_fees` y se cobran al tenant en la factura mensual.
- **Channel accounts:** un *pool* con su propia tabla (`channel_accounts(address, in_use_until, sequence)`) para enviar en paralelo, como la SDP y OpenZeppelin Channels. Los channel accounts **no guardan fondos**, solo pagan la secuencia.
- **Comisiones dinámicas:** `getFeeStats` antes de pujar. Soroban cobra *inclusion fee* más *resource fee*, que se estima con `simulateTransaction`. El precio por congestión (*surge pricing*) cobra la mínima del conjunto aceptado, así que poner un tope alto no cuesta de más.
- **Reservas y *trustlines*:** se patrocinan con *sponsored reserves* al crear cuentas clásicas. Etherfuse crea la *trustline* si se le da `walletAddress`.

---

## 14. Monitoreo de la red (chain-observer)

- **Fuente:** Stellar RPC `getEvents` con hasta 5 filtros (cada uno con hasta 5 `contractIds` y patrones de tópicos `*` y `**`), `limit` de hasta 10,000 y paginación por `cursor`. Los eventos llegan en orden ascendente por `id`.
- **Qué filtramos:** los contratos SAC de USDC, XLM y CETES, más nuestros propios contratos. Con los **eventos unificados de CAP-67** (protocolo 23, "Whisk"), los movimientos de activos clásicos también emiten eventos `transfer`, `mint`, `burn` y `clawback`, así que un solo indexador ve pagos clásicos y Soroban. **Por verificar:** cómo vienen el memo y el id *muxed* en el evento; revisar CAP-67 antes de programar.
- **Cursor persistente:** `chain_cursors(network, stream, last_ledger, last_cursor, updated_at)`. Se actualiza **en la misma transacción** que inserta en `chain_events` (`UNIQUE(network, event_id)`), lo que da entrega "al menos una vez" e idempotente.
- **Retención:** RPC guarda por omisión 120,960 ledgers (unos 7 días) y es configurable. Al arrancar se consulta `getHealth` (`oldestLedger`, `latestLedger` y `ledgerRetentionWindow`). Si `last_ledger < oldestLedger`, se activa una **alarma de hueco** y un *backfill* desde **Galexie** o un data lake de *ledger meta* (o Hubble en BigQuery para auditoría).
- **Lección de 2025:** un problema de *state archival* hizo que faltaran algunos eventos entre los protocolos 23 y 24 (ledgers 58,762,517 a 59,501,299). Se corrigió con Stellar Core v24.1.0 (noviembre de 2025). **No confiamos solo en eventos:** para nuestros propios envíos confirmamos con `getTransaction(hash)` y, para depósitos grandes, verificamos el saldo con `getLedgerEntries`.
- **Horizon:** "cerca del fin de vida" a favor de RPC y Portfolio APIs. Ya hubo proveedores (Allium) que migraron. **No construimos sobre Horizon.**
- **Métricas:**
  - `observer_lag_ledgers = latestLedger - last_ledger`, con alerta si pasa de 12 (alrededor de 1 minuto).
  - Eventos por minuto.
  - Desacuerdo entre los dos proveedores de RPC.
- **Asociar depósitos a clientes:**
  - Cuentas C (*smart accounts*): el `to` del evento es la cuenta del cliente.
  - Cuentas G compartidas: **direcciones *muxed* M…**, una por cliente, en lugar de memos de texto, para reducir errores.
  - Lo que no coincide va a `suspense:unmatched`.

---

## 15. Conciliación SPEI/CoDi ↔ ledger ↔ cadena

**Tres fuentes, tres comparaciones, todos los días** (pg_cron a las 02:00 hora de Ciudad de México, más una corrida cada hora para lo abierto):

| Comparación | Cómo |
|---|---|
| Proveedor fiat ↔ `fiat_movements` | Pey: GET de cada transacción CoDi por IDC. Etherfuse: listado de órdenes. Socio SPEI: estado de cuenta. Se empata por `clave_rastreo` (única), monto y fecha |
| `fiat_movements` ↔ ledger | Cada movimiento debe tener exactamente un `ledger_transaction` con `external_ref = clave_rastreo` |
| Ledger ↔ cadena | Cada `chain_transactions.status='success'` tiene su asiento. `treasury:stellar:<asset>` debe ser igual al saldo real en la cadena (`getLedgerEntries`) |
| Cuentas puente | `select * from ledger_accounts where kind='clearing' and posted_balance <> 0 and updated_at < now() - interval '1 hour'` debe regresar vacío |

- Cada discrepancia crea un registro en `recon_exceptions (type, severity, amount, refs, status, owner)`, con alerta y un tablero.
- **Puntaje de calidad** por flujo (*clearing*, oportunidad y completitud), como Stripe Ledger.
- **CEP:** hoy Banxico no tiene una API pública documentada. El CEP se descarga del portal o en lote para disputas, y la evidencia se guarda (PDF y XML) en almacenamiento cifrado.
- **Instantáneas diarias** de saldos (`ledger_account_balances_daily`) para reportes y auditoría.

---

## 16. Antifraude y cumplimiento (base técnica)

- **Niveles de KYC con límites** en la tabla `limits (tier, window, max_amount, max_count)`. Se aplican **dentro de la transacción SQL** que crea la orden.
- **Reglas de velocidad**, que heredan las ideas de KioPay: ráfagas, montos redondos, días atípicos, primer beneficiario nuevo con retención de N horas y cambio de CLABE seguido de un retiro inmediato.
- **Listas:** OFAC SDN y la Lista de Personas Bloqueadas de la UIF (México). Se revisan al dar de alta al cliente, al agregar una CLABE y una vez al día. El resultado va a `screening_results`.
- **Riesgo en la cadena:** análisis de la dirección de origen en depósitos grandes (proveedores tipo Chainalysis o TRM; sin evaluar aquí).
- **Decisión explicable:** `risk_decisions (order_id, score, rules_hit jsonb, decision allow|review|block)`. Se muestra en el dashboard del tenant.
- **Correo verificado:** `email_verifications` con código de 6 dígitos hasheado, vencimiento de 10 min, máximo 5 intentos y bloqueo por IP. Es parte del "infra de verificación de correos" que pidió el usuario.
- **Regulación (México):** operar saldos de terceros y activos virtuales tiene implicaciones con la Ley Fintech, la LFPIORPI (actividades vulnerables) y Banxico. **No lo investigué a fondo aquí y requiere asesoría legal.** Por eso el diseño **no custodial por omisión** y apoyado en socios regulados (Etherfuse y Pey) es la opción prudente para la beta.

---

## 17. Rate limiting, observabilidad y auditoría

- **Rate limiting:**
  - Por llave: 100 peticiones por segundo en live y 25 en test por omisión (son cifras nuestras, no copiadas de Stripe).
  - Por IP en los *endpoints* públicos.
  - Por cliente en endpoints sensibles: 5 cotizaciones por minuto y 3 intentos de correo por hora.
  - Se responde 429 con `Retry-After` y con los encabezados `RateLimit-Limit`, `RateLimit-Remaining` y `RateLimit-Reset`.
  - Si Redis falla, se aplica *fail-closed* en las escrituras de dinero y *fail-open* en las lecturas.
- **Observabilidad:**
  - Cada respuesta lleva `Request-Id: req_…`, que se propaga a los logs, a las trazas (OpenTelemetry), a los mensajes de pgmq y a los webhooks.
  - Los logs **no llevan PII ni secretos**. KioPay ya registra `requestId` sin la llave; aquí se agrega un redactor de CLABE, correo y teléfono.
  - **SLOs:** p95 de la API menor a 300 ms, webhook entregado en menos de 10 s (p95) y observer con menos de 1 minuto de retraso.
  - **Página de estado pública:** es una buena señal para el SCF.
- **Auditoría:**
  - `audit_log (id, at, actor_type, actor_id, tenant_id, action, object, before jsonb, after jsonb, ip, request_id, prev_hash, hash)`.
  - Los registros forman una **cadena de hashes** (`hash = sha256(prev_hash || row)`).
  - **Diferenciador:** cada día se ancla la raíz en Stellar (con `manageData` o un evento de un contrato propio). Así cualquiera puede verificar que el historial no se reescribió. Es barato y se ve muy bien en la propuesta del SCF.
- **Registro de peticiones de la API:** se guardan 30 días, visibles para el desarrollador en el dashboard (como el Workbench de Stripe), con los cuerpos redactados.

---

## 18. Pruebas: testnet, sandbox y simulación

| Nivel | Qué | Herramienta |
|---|---|---|
| Unitarias | Conversión de dinero, validaciones y máquinas de estado | Vitest y *property-based testing* (fast-check): por ejemplo, "∑débitos = ∑créditos para cualquier secuencia de operaciones" |
| Base de datos | Triggers, RLS (un tenant no ve a otro), inmutabilidad, transiciones ilegales y saldo negativo | **pgTAP** en CI contra `supabase start` |
| Integración en la cadena | Envíos, *fee-bump*, channel accounts, *smart accounts* y passkeys | Contenedor local `stellar/quickstart`, luego testnet con Friendbot. **Testnet se reinicia periódicamente**, así que hace falta un *script* de *bootstrap* idempotente que recree cuentas, *trustlines* y contratos |
| Proveedores fiat | Etherfuse | `api.sand.etherfuse.com` con simulación de fiat recibido |
| | Pey | **No tiene sandbox**: modo `PEY_MOCK` (como KioPay) que pasa por **el mismo** `ingestPaymentEvent` que el webhook real, más una prueba real de 0.01 MXN controlada |
| Webhooks | Firma, duplicados, desorden y reintentos | Pruebas de contrato contra los SDK de Standard Webhooks |
| Caos | Muerte del worker a mitad de una fase, RPC caído, webhook duplicado o tardío y respuesta 500 del proveedor | Inyección de fallas en staging |
| Carga | 50 órdenes por segundo sostenidas en testnet | k6 |

En el **modo test de la API**, los tenants obtienen todo en testnet: USDC de prueba, MXN simulado y un botón "Simular depósito SPEI".

---

## 19. Fortalezas, debilidades y huecos del diseño

**Fortalezas**
- Correctitud demostrable: invariantes en SQL, ledger auditable y conciliación de tres vías.
- Experiencia "Stripe para Stellar": modo test/live, idempotencia, webhooks estándar, OpenAPI y SDKs.
- No custodial por omisión: menos riesgo regulatorio y de *hackeo*.
- Reutiliza piezas que ya funcionan en KioPay (validaciones Pey, núcleo de cobros e idempotencia de webhooks).

**Debilidades y riesgos**
- **Pey no tiene sandbox ni devoluciones**, lo que complica las pruebas y los *refunds*. Hace falta un socio SPEI saliente.
- Etherfuse reintenta poco: el *polling* es obligatorio.
- La ventana de unos 7 días de RPC obliga a tener una vía de *backfill*, lo que suma costo y complejidad.
- Supabase y Vercel concentran el riesgo de un solo proveedor. Para mainnet conviene tener réplicas y pruebas de restauración (PITR).
- Las cuentas calientes del ledger generan contención a gran volumen. La mitigación está en §7.2.
- El cumplimiento en México no está resuelto en este documento.

**Lo que no se pudo confirmar**
- Que Circle Programmable Wallets soporte Stellar (no lo encontré).
- Una API oficial de CEP de Banxico (no existe públicamente, según lo encontrado).
- El detalle exacto de memo y *muxed* en los eventos CAP-67.
- Qué es "Stellar reinbet" (ver `03-stellar-reinbet.md`).

---

## 20. Implicaciones para Mongli.mou (accionables)

1. **Construir primero `packages/db`** con el ledger, la idempotencia, las máquinas de estado, el RLS y la auditoría, con pruebas pgTAP. Es lo que nos distingue de Pollar y Accesly, y lo que el jurado del SCF puede verificar en el repo.
2. **Hacer de "test = testnet, live = mainnet"** el centro del mensaje: la beta del Instaward corre en `mm_test_` y pasar a mainnet es solo cambiar de llave.
3. **API v1 mínima para la beta** (unos 15 endpoints):
   - `POST/GET /v1/customers`, `POST /v1/customers/{id}/verify_email` y `POST /v1/kyc_sessions`.
   - `POST /v1/wallets`, que crea una *smart account* con passkey y comisiones patrocinadas.
   - `POST /v1/ramp_quotes`, `POST/GET /v1/onramps` y `POST/GET /v1/offramps`.
   - `POST/GET /v1/payments` (envíos en la cadena) y `GET /v1/balances`.
   - `GET /v1/ledger/transactions`, `POST/GET /v1/webhook_endpoints` y `GET /v1/events`.
4. **Integrar Etherfuse como rampa principal** (sandbox real, SPEI y USDC/CETES en Stellar) y **Pey/CoDi como cobro de entrada** (ya lo dominamos). Todo cambio de estado en un proveedor pasa por un webhook verificado y un GET de confirmación.
5. **Usar OpenZeppelin Smart Accounts, `smart-account-kit` y OpenZeppelin Relayer** desde el día 1, en lugar de construir una wallet propia. Agregar SEP-10 y SEP-45 para ser compatibles con el ecosistema.
6. **Usar AWS KMS Ed25519 y el signer-service con políticas** para la tesorería. Nunca guardar semillas en variables de entorno, a diferencia de muchos proyectos de hackatón.
7. **Exponer el ledger al desarrollador** (`GET /v1/ledger/*`) y la conciliación en el dashboard. Es "Modern Treasury para Stellar", algo que no existe hoy en el ecosistema.
8. **Anclar diariamente el hash del `audit_log` en Stellar**: es transparencia verificable, cuesta muy poco y le da una historia fuerte a la propuesta del SCF.
9. **Llaves de agente con aprobaciones** (como Stripe), más los pagos x402 que Accesly ya empuja. Esto posiciona a Mongli.mou para pagos con agentes de IA, un tema del SCF y del Builder Summit 2026.
10. **Antes de mainnet:**
    - Auditoría de contratos propios (si hay).
    - *Pentest* de la API.
    - Simulacro de restauración de la base.
    - Prueba de rotación de llaves KMS.
    - Asesoría legal en México sobre custodia, activos virtuales y PLD.
    - Socio SPEI saliente para devoluciones.

---

## Fuentes

**Stripe**
- https://stripe.com/blog/idempotency
- https://docs.stripe.com/api/idempotent_requests
- https://brandur.org/idempotency-keys
- https://docs.stripe.com/webhooks
- https://docs.stripe.com/keys
- https://stripe.dev/blog/ledger-stripe-system-for-tracking-and-validating-money-movement

**Modern Treasury**
- https://www.moderntreasury.com/journal/enforcing-immutability-in-your-double-entry-ledger
- https://docs.moderntreasury.com/ledgers/docs/lock-on-account-balance-or-version
- https://docs.moderntreasury.com/ledgers/docs/handle-concurrency
- https://docs.moderntreasury.com/ledgers/docs

**Circle**
- https://developers.circle.com/wallets/dev-controlled/entity-secret-management
- https://developers.circle.com/wallets/key-management
- https://developers.circle.com/release-notes/w3s-2025
- https://developers.circle.com/cctp/references/stellar
- https://developers.circle.com/circle-mint/howtos/receive-stablecoin-payin

**Standard Webhooks**
- https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md

**Stellar (SDF y ecosistema)**
- https://developers.stellar.org/docs/platforms/anchor-platform/admin-guide/architecture
- https://developers.stellar.org/docs/platforms/anchor-platform/sep-guide/sep45
- https://developers.stellar.org/docs/platforms/anchor-platform/sep-guide/sep6/configuration
- https://developers.stellar.org/docs/platforms/anchor-platform/api-reference/platform/rpc/methods/do_stellar_refund
- https://stellar.org/protocol/sep-24
- https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/admin-guide/design-and-architecture
- https://deepwiki.com/stellar/wallet-backend
- https://stellar.org/blog/ecosystem/building-meridian-pay-smart-wallet-on-stellar
- https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- https://github.com/stellar/smart-account-kit
- https://github.com/stellar/passkey-kit
- https://docs.openzeppelin.com/relayer/stellar
- https://docs.openzeppelin.com/relayer/plugins/channels
- https://www.openzeppelin.com/news/expanding-stellar-support-with-relayer-service
- https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getEvents
- https://developers.stellar.org/docs/build/guides/events/ingest
- https://stellar.org/blog/developers/reconciling-stellar-events
- https://github.com/stellar/stellar-docs/issues/3007
- https://docs.allium.so/changelog/deprecated-stellar-v1
- https://developers.stellar.org/docs/learn/fundamentals/stellar-data-structures/assets
- https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering
- https://stellar.org/blog/ecosystem/stellar-ambassador-program-september-october-2026
- https://stellar.org/blog/developers/introducing-stellar-ramps-access-stellars-on-off-ramps-with-a-single-integration

**Etherfuse y rampas**
- https://docs.etherfuse.com/overview
- https://docs.etherfuse.com/webhooks
- https://docs.etherfuse.com/quickstart
- https://etherfuse.com/products/fx
- https://github.com/ElliotFriend/regional-starter-pack

**Competencia**
- https://github.com/pollar-xyz/pollar
- https://github.com/pollar-xyz/pollar/pull/84
- https://docs.pollar.xyz/docs/sdk-reference/server-api
- https://communityfund.stellar.org/project/pollar-nqe
- https://github.com/Accesly/SDKAccesly
- https://github.com/Accesly/SDKAccesly/pull/15
- https://dorahacks.io/buidl/33970

**Infraestructura**
- https://supabase.com/docs/guides/queues
- https://supabase.com/docs/guides/queues/api
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://vercel.com/docs/functions/limitations
- https://aws.amazon.com/about-aws/whats-new/2025/11/aws-kms-edwards-curve-digital-signature-algorithm
- https://docs.aws.amazon.com/kms/latest/developerguide/symm-asymm-choose-key-spec.html

**México**
- https://www.banxico.org.mx/cep/
- https://www.banxico.org.mx/cep-scl/

**Internas (KioPay)**
- `/Users/alfa/Documents/personal/kiopay/docs/PAGOS.md`
- `/Users/alfa/Documents/personal/kiopay/docs/INTEGRACION-COBROS.md`
- `/Users/alfa/Documents/personal/kiopay/lib/peyValidate.js`
