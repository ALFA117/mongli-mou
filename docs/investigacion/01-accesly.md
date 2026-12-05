# 01 · Accesly: infraestructura de wallets no custodiales sobre Stellar

> Investigación para Mongli.mou. Fecha de corte: 4 de diciembre de 2026.
> Fuentes: repos públicos de GitHub (código leído directamente), npm, sitio accesly.xyz, Stellar Community Fund y blog de Stellar. Lista de URLs al final.

---

## 0. Nombre correcto y evidencia

- El usuario dictó "Access li". **El nombre correcto es Accesly** (una sola "s" en "Acces" y terminación "ly").
- Evidencia: sitio oficial `accesly.xyz`, cuenta de GitHub `github.com/Accesly`, paquetes npm `@accesly/core`, `@accesly/react` y `accesly`, cuenta de X `@accesly`, y su tarjeta en la ronda SCF #40 ("Frictionless Onboarding for Stellar, by Accesly").
- Dentro de su propio código el cliente aparece a veces como `AccesslyApiClient` (con doble "s"). Es una errata interna, no otro producto.

---

## 1. Qué es, en una frase

Accesly es un **SDK + backend (en AWS) + contratos Soroban** que le da a cualquier app web una **wallet Stellar no custodial** creada con correo, Google o passkey, sin frase semilla. Las comisiones de red las paga el desarrollador. Incluye **KYC y rampas MXN↔USDC vía Etherfuse**, swaps (Soroswap/SDEX), **rendimiento en CETES/Blend**, límites de gasto on-chain, session keys y, desde octubre de 2026, **pagos x402** (pago por uso de APIs y agentes).

El equipo es mexicano (todo el código y los comentarios están en español). El código y el sitio apuntan a Morelos/CDMX: el piloto de transporte se hizo en Temixco, Morelos.

---

## 2. Historia y estado (línea de tiempo verificada)

| Fecha | Hito | Fuente |
|---|---|---|
| ene–feb 2026 | Primeros repos (`daniellagart4-sys/Stellar-Landing`, `Accesly`). Sale el paquete npm `accesly` 0.1.0 (11-feb-2026, mantenedor `hackbalam`), un SDK sencillo de "componentes React drop-in". | GitHub y npm |
| mar 2026 | App de ejemplo `AppExampleSDKAccesly`. | GitHub |
| abr 2026 | Repo de contratos `Accesly-SmartContracts`. | GitHub |
| 18-may-2026 | Se crea la cuenta `github.com/Accesly`. Es una cuenta de **usuario** con 4 repos, no una organización. | API de GitHub |
| jun 2026 | SDK nuevo `@accesly/core` + `@accesly/react` (monorepo, Changesets). Llegan Recovery v2 por OTP (15-jun), upgrade de Smart Account (24-jun), contactos y @handles globales (29-jun) y el kit de UI. | CHANGELOG y git log |
| 05-jul-2026 | **Despliegue en mainnet** de 5 contratos compartidos y del WASM del Smart Account. Su propio archivo lo describe como una "beta solo-tester", **sin contrato de governance (timelock) en mainnet por falta de fondos**. | `scripts/deployed_addresses_mainnet.env` |
| jul 2026 | SDK multi-red (1.23.0), session keys (1.26.0) y cambio del límite de gasto (1.27.0). Última versión publicada en npm: `@accesly/core@1.28.0` / `@accesly/react@2.18.0` (16-jul). | npm |
| ago 2026 | **Piloto "Ruta 9"** (Temixco, Morelos), 30-ago-2026: 4 pasajes de 13 MXN liquidados en mainnet con un token de circuito cerrado `MXNT` (unidad U-42). | `docs/transit-nfc-terminal/README.md` |
| oct 2026 | **x402**: módulo `@accesly/core/payments` (1.29.0, en git, no confirmado en npm) y contrato `x402-spending-policy`. Los PRs dicen "**Instaward #2**". | PR #15 (SDK) y PR #26 (contratos) |
| nov 2026 | Documentación de la **terminal NFC para cobro de pasaje**. El PR dice "**Instaward #3, nov 2026**". Sprint de 30 días: una combi en la ruta Texcoco–La Paz (Edomex) con liquidación en USDC en mainnet. | PR #16 (SDK) |

### Financiamiento del Stellar Community Fund (SCF)

- **SCF #40 (Build Award, oct–dic 2025):** pidieron **US$100K** con "Frictionless Onboarding for Stellar" y quedaron **"Not Awarded"**. Verificado en la página oficial de la ronda.
- **Instawards:** sus propios PRs mencionan "Instaward #2" (x402, octubre 2026) y "Instaward #3" (terminal NFC, noviembre 2026). Eso sugiere que también existió un Instaward #1, pero **no lo encontré**. **Tampoco pude confirmar estos Instawards en una fuente oficial de Stellar.** El resumen de embajadores de noviembre de 2026 solo nombra, para el capítulo México, a Seyf, PaperPay, Cumple&Cobra y Mañana Seguro.
- **Contexto útil:** según el SCF Handbook, los Instawards son premios chicos (**hasta US$15K por proyecto**) que recomiendan los **capítulos locales de Embajadores** y que aprueba la SDF. Se usan en sprints cortos con un SOW y entregables numerados, que es justo el patrón que se ve en Accesly ("entregables 1, 2 y 3"). **Accesly usó Instawards encadenados, uno por sprint de ~30 días, para financiarse después de no ganar el Build Award.** Ese modelo nos sirve como referencia.

### Tracción medible

| Métrica | Valor | Fuente |
|---|---|---|
| Descargas npm `@accesly/core` en 2026 | ~14,100 (532 en los últimos 30 días) | api.npmjs.org |
| Descargas npm `@accesly/react` en 2026 | ~15,500 (509 en los últimos 30 días) | api.npmjs.org |
| Descargas del paquete viejo `accesly` | ~2,100 en el año (101 en los últimos 30 días) | api.npmjs.org |
| Estrellas en GitHub | 0 en todos los repos | GitHub |
| Contador de wallets en su sitio | Aparece como "--" (sin dato) | accesly.xyz |
| Caso de uso que presume | "Reparto": 400+ repartidores, integración en 2 días, retiros SPEI en menos de 5 min | accesly.xyz (no verificable) |
| Integradores encontrados en código público | Kivo (repo de ALFA117, hackathon), Opportuni (propio), Thalos (backend/frontend), Tanda-Front, Pollar (adaptador) | gh search code |
| Partners que muestra el sitio | Buen Día Builders, GrantFox, Opportuni, Wavy Node | accesly.xyz |

Hay una señal competitiva importante: **Seyf (ganador de un Instaward en México) migró de Accesly a Pollar.** Su README todavía acepta `NEXT_PUBLIC_ACCESLY_NETWORK` como variable "legacy". **Thalos** también agregó columnas de Pollar después de las de Accesly. Además, **Pollar publica `@pollar/accesly-adapter`**: trata a Accesly como un proveedor más de wallet dentro de su agregador, y ese adaptador quedó congelado en la versión 0.11.x.

---

## 3. Arquitectura

### 3.1 Vista por capas (según su propio documento interno, junio 2026)

1. **Canales:** WhatsApp Cloud API, Telegram Bot API e Instagram Messaging. Sirven para cobrar dentro del chat.
2. **WebView de Accesly:** pantalla de pago propia con passkey.
3. **Núcleo (Accesly Core):** API Gateway, motor de cobros, máquina de estados, idempotencia, "partner fee" y un ledger espejo.
4. **Identidad:** WebAuthn/passkey, MPC 2-de-3, KMS/HSM, recuperación por OTP y gas patrocinado.
5. **Agentes de IA:** orquestador, medición de un "saldo de IA" y herramientas por MCP + OAuth (Composio: Calendar, Gmail, Sheets, Drive).
6. **Rampa regulada:** Etherfuse (onramp por CLABE SPEI, offramp, swap, KYC/KYB y claimable balances). Así **Accesly se queda fuera del perímetro regulatorio**: el sujeto obligado es Etherfuse.
7. **Liquidación:** Stellar + USDC de Circle, con trustlines, sponsored reserves, fee-bump y split atómico del partner fee.

### 3.2 Stack técnico real (leído del código)

| Pieza | Tecnología |
|---|---|
| Autenticación | **AWS Cognito** (USER_SRP_AUTH, Google y Apple OAuth, JWT RS256) |
| Backend | **AWS Lambda + API Gateway**. URL de desarrollo: `https://3fki7eiio5.execute-api.us-east-1.amazonaws.com/dev` (un host crudo de AWS, sin dominio propio). En el README, staging y prod aparecen como "TBD". |
| Base de datos | **DynamoDB**: `app_configs`, `user_fragments` (F2 cifrado con KMS), `email_fragments` (F3), `user_kyc_status`, `yield_positions`, `contract-versions`. El relayer usa `relayer_transactions`, `usage_tracking` (conteo mensual de x402 por appId), `fund_account_swaps` y `channel_accounts`. |
| Relayer | Node.js en EC2 con un pool de **channel accounts** para envío en paralelo. La cuenta "channels-fund" firma con KMS y paga los fees ("developer-pays"). Dejaron de usar la imagen del OZ Relayer porque no soportaba protocol 26. |
| Criptografía cliente | `@noble/curves`, `@noble/hashes` y `@noble/ciphers`, más un Shamir GF(256) propio (~230 líneas) |
| Stellar | `@stellar/stellar-sdk` v16.4 (lazy-load) y Soroban RPC |
| Contratos | Rust/Soroban sobre **OpenZeppelin Stellar Contracts v0.7.1** (`CustomAccountInterface`, `Policy`) |
| Build y CI | pnpm, tsup (ESM + CJS + d.ts), vitest, Changesets y un script `audit:no-custody` que bloquea el CI. Un commit de octubre dice que **el CI estuvo roto desde julio**. |

### 3.3 Modelo de llaves (lo más diferenciador)

- El keypair ed25519 se genera **en el dispositivo** y se divide con **Shamir 2-de-3**:
  - **F1:** en IndexedDB del dispositivo, cifrado con una llave derivada de **WebAuthn PRF** (passkey biométrico).
  - **F2:** en DynamoDB, cifrado por el SDK y además con KMS en reposo. Se entrega re-cifrado con una llave de sesión (ECDH X25519 + HKDF).
  - **F3:** en DynamoDB, cifrado con PBKDF2(contraseña de recuperación, salt, 600k iteraciones). Sirve para recuperar la cuenta.
- La llave solo se reconstruye para firmar y se pone en ceros con `withZeroizeAsync`. Para cumplirlo tienen **8 pruebas "no-custody" que bloquean el CI**:
  - keypair-stays-local
  - shamir-needs-two-shares
  - zeroize-after-sign
  - no-plaintext-storage
  - no-console-leak
  - recovery-key-bound-to-password
  - full-loop
  - sign-loop-react
- Compatibilidad: Chrome y Edge 116+, Safari 18+. **Firefox no tiene PRF**: usa una llave aleatoria de respaldo, que es más débil. **React Native está en el roadmap y no existe.**
- El sitio promete además **"enclaves TEE"**, pero el código muestra Cognito + KMS + Shamir en el cliente. **No encontré ningún TEE en el código.** Es una inconsistencia del marketing.

### 3.4 Contratos Soroban (12 + x402)

Hay un **Smart Account por usuario** y verificadores y políticas **compartidos**. Las políticas guardan su estado por `(smart_account, context_rule_id)`.

| # | Contrato | Función | Tipo de despliegue |
|---|---|---|---|
| 1 | `smart-account` (v3.x) | Wallet programable. `__check_auth` vía OZ, context rules, upgradeable | Uno por usuario |
| 2 | `ed25519-verifier` | Verifica la firma de la llave reconstruida | Compartido |
| 3 | `secp256r1-verifier` | Verifica firmas de passkey/WebAuthn (para SEP-10) | Compartido |
| 4 | `zk-email-verifier` | Registro DKIM + prueba ZK del correo (recuperación SEP-30) | Compartido, **sin terminar** |
| 5 | `spending-limit` | Tope por transacción y tope acumulado en ventana rodante | Compartido |
| 6 | `session-key` | Sesiones temporales con duración y monto máximo | Compartido |
| 7 | `yield-distribution` | Rendimiento de CETES repartido 50/50 (Etherfuse) | Compartido |
| 8 | `governance` | Timelock de 48 h para upgrades. **No está desplegado en mainnet.** | Compartido |
| 9 | `blend-vault` | Bóveda SEP-56 sobre Blend (USDC → bToken) | Compartido |
| 10 | `blend-yield-policy` | Rendimiento de Blend repartido 60/30/10 | Compartido |
| 11 | `blend-rule` | Limita operaciones a un pool de Blend | Compartido |
| 12 | `upgrade-rule` | Session key que solo puede llamar `upgrade()`, máximo 5 por cuenta | Compartido |
| + | `x402-spending-policy` | Topes on-chain para cobros x402 | Testnet |

Detalles de los contratos:

- **x402-spending-policy** rechaza dentro de `__check_auth` con errores 10003 a 10009: función que no es `transfer`, token incorrecto, `from` inválido, monto ≤ 0, tope por pago, allowlist del destinatario y tope mensual. Su ventana mensual es **fija, no rodante**.
- **Context rules que instala el constructor:** una `biometric-tx` por token, `admin-cfg`, `zk-recovery` y `sep10-auth`. `yield-auto` se movió a `setup_yield()` porque **protocol 26** bajó los límites de footprint y el constructor original fallaba (~29 entradas / ~295 KB).
- **Reglas dinámicas:** `session-key`, `allowlist-tx`, `blend-rule` y `upgrade-rule`.
- **Seguridad:** dicen tener 139 tests y **6 rondas de auditoría con Almanax** (herramienta de auditoría con IA) sin hallazgos críticos ni altos abiertos. No es una auditoría humana de una firma tradicional.
- **Mainnet (05-jul-2026):** solo verificadores ed25519/secp256r1, políticas spending-limit/session-key/upgrade-rule y el WASM del Smart Account v3. Faltan en mainnet zk-email, yield, Blend y governance.

### 3.5 Patrón de "doble cuenta" (G-address puente)

Como un Smart Account (C-address) no puede tener trustlines clásicas ni recibir de exchanges y anclas como una G-address, Accesly deriva una **G-address puente** por usuario y la maneja así:

1. `bootstrap-g`: crea la cuenta y la trustline de USDC con 4 operaciones patrocinadas.
2. `trustlines/g/add`: agrega trustlines, solo de la allowlist **USDC y EURC**.
3. `sweep-g`: barre el USDC de G → Smart Account.

Los swaps por SDEX usan una G "helper" y 3 transacciones encadenadas. **Es complejo y añade puntos de falla: el SDK tiene errores específicos como `GMissingTrustlineError`.**

---

## 4. Catálogo de funciones (para compararnos línea por línea)

### 4.1 SDK cliente (`@accesly/core` + `@accesly/react`)

**Provider:** `<AcceslyProvider appId env apiUrl cognitoConfig overrides telemetry authCallbackPath>`

**Hook `useAccesly()`, por namespace:**

| Namespace | Métodos |
|---|---|
| `auth` | `signUp`, `confirmSignUp`, `resendConfirmation`, `signIn` (SRP), `signInWithGoogle`, `signOut`, `status`, `username`, `recover` (la versión ZK es un stub; el OTP sí funciona) |
| `wallet` | `createWallet`, `getStoredCredential`, `upgrade`, `addTrustlineG`, `updateSpendingLimit`, `activateAsset` |
| `tx` | `signPayment`, `signRawXdr`, `sendWithSessionKey` |
| `kyc` | `start` (devuelve un `hostedUrl` de Etherfuse), `status` |
| `session.*`, `settings.*`, `yieldOps.*` | Lanzan `NotImplementedYetError` |

**Hooks extra:** `useAppConfig`, `useBalance`, `useBranding` (escribe CSS vars), `useContacts`, `useHandle`, `useNetwork`, `usePolicies`, `useSessionKey` (persiste en IndexedDB), `useStatus`, `useUpgradeRecommendation`, `useWalletActivity`, `useWalletBootstrap`, `useWalletHistory`, `useWalletStatus`, `useAuthProviders`, `useKycPolicy`, `useSpendingPolicy`, `checkTransferPolicy`.

**Kit de UI (`@accesly/react/kit`):** `AuthForm`, `AuthCallback`, `CreateWalletFlow`, `WalletHome`, `BalanceCard`, `SendFlow` (escanea QR y parsea SEP-7), `ReceiveFlow`, `SwapFlow` (con preview de cotización), `AddFundsFlow` (selector SPEI/tarjeta/OXXO), `RecoveryFlow`, `ContactPicker`, `HandleShareCard`, `MovementsList`, `NetworkBadge`, `QrScanModal`.

**Subpaths de bajo nivel en `@accesly/core`:** `/crypto`, `/mpc`, `/auth`, `/api`, `/webauthn`, `/stellar` y `/payments` (x402).

**Tamaño:** el core pesa ~9 KB gz y el adaptador de React ~3 KB, más dependencias: noble ~50 KB, Cognito ~30 KB y stellar-sdk ~200 KB (lazy).

### 4.2 API REST (backend; la OpenAPI vive en un repo privado `CloudServices-accesly`)

**Públicos o anónimos:**
- `GET /health`
- `GET /app-config/{appId}` (caché de 60 s en el edge)
- `GET /wallets/{addr}/balance`
- `GET /wallets/{addr}/activity`
- `GET /wallets/{addr}/history` (decodificado desde Stellar Expert)
- `GET /resolve/{handle}`
- `GET /handles/by-wallet/{addr}`
- `GET /status`

**Recuperación (OTP):**
- `POST /recovery/otp/request`: rate limit de 60 s y 3 por hora, y responde 200 aunque el correo no exista, para evitar enumeración.
- `POST /recovery/otp/verify`: devuelve un `recoveryJwt` válido por 5 min.
- `GET /fragments/3`
- `POST /recovery/simulate-rotate-signer`
- `POST /recovery/finalize`
- Para recuperación en varias transacciones: `simulate-rotate-partial`, `rotate-partial`, `simulate-finalize-rotation` y `finalize-rotation`.

**Autenticados con Cognito:**
- Wallets y fragmentos: `POST /wallets`, `GET /wallets`, `POST /fragments/2`
- Transacciones: `POST /tx/simulate`, `POST /tx/submit`, `/tx/activate-asset/{simulate,submit}`
- G-address puente: `/wallets/bootstrap-g/{simulate,submit}`, `/wallets/sweep-g/{simulate,submit}`, `/trustlines/g/add/{simulate,submit}`
- Upgrades: `/wallets/upgrade/{simulate,submit}` (Idempotency-Key, dedup de 24 h), `GET /wallets/upgrade-recommendation`
- Swaps: `/tx/swap` (quote/simulate/submit con Soroswap Aggregator) y `/tx/swap-sdex` (simulate/submit/finalize)
- Reglas y llaves: `/session-keys` (simulate/submit; requiere `sessionKeyEnabled`), `/wallets/rules` (update-spending-limit)
- KYC y rampas: `POST|GET /kyc`, `POST /kyc/bank-accounts` (registra una CLABE en el customer de Etherfuse), `POST /onramp` (quote/submit MXN→USDC), `POST /offramp` (USDC→MXN con `bankAccountId`)
- Contactos y handles: `GET|POST|DELETE /contacts`, `POST /handles` (reserva global, el primero que llega se lo queda)

**Servidor a servidor (API key, header `X-Accesly-Api-Key`, `AcceslyRestClient`):**
- `GET /v1/wallets/{addr}`
- `GET /v1/wallets/{addr}/transactions`
- `POST /v1/webhooks/test`

Es una API de servidor mínima: solo 3 endpoints.

**Patrón técnico:** todo es **simulate → el cliente firma la `SorobanAuthorizationEntry` → submit**. El backend vuelve a simular, firma el envelope con la cuenta `channels-fund` (KMS) y lo envía.

### 4.3 Configuración por app (`appConfig`, editable desde un dashboard)

- **branding:** nombre, logo, colores, tipografía, modo oscuro y textos de la landing, con límites validados en el servidor (40, 30, 160 y 30 caracteres).
- **auth:** proveedores email, Google y teléfono; MFA, webauthn, timeout y reautenticación en operaciones sensibles.
- **networks:** testnet o mainnet (rechaza ambas a la vez).
- **trustlines:** XLM, USDC, EURC.
- **wallet:** targetVersion, rollout (opt-in, auto-propose o force), cohorte stable/canary y si la recuperación está activa.
- **policies:** tope por transacción, número de transacciones al día, lista negra de direcciones, KYC (niveles KYC1–3, umbral en USD, requerido para onramp/offramp) y estrategia de comisiones (`developer-pays`, `user-pays`, `hybrid` o `user-pays-token`, más `userMarginBps`).
- **webhooks:** `wallet.created`, `wallet.upgraded`, `tx.completed`, `tx.failed`, `kyc.approved`, `recovery.completed`.
- **features:** fiatOnramp (spei, card, oxxo), addressBook y handles.
- **planes declarados en el tipo:** free, pro, enterprise, growth y scale, con estado sandbox o production.

### 4.4 x402 (octubre 2026)

- `AcceslyExactStellarScheme`: cuando una API responde 402, el Smart Account paga firmando la auth entry.
- Firmantes: `mpcX402Signer` y `sessionKeyX402Signer`.
- Lado cliente: `createAcceslyX402Fetch`, un fetch que resuelve el 402 por su cuenta.
- Lado de quien vende la API: `priceEndpoint`, `createAcceslyResourceServer` y `withX402Payment`. Solo cobra si la respuesta tiene status menor a 400.
- Facilitador propio y una "bóveda F2" en testnet (detrás de Caddy, con Docker).
- Costos medidos en testnet: el **primer pago de una regla cuesta entre 2.6 y 6 XLM** porque crea storage y restaura entradas archivadas. **Los siguientes cuestan ~0.002 XLM.** Tuvieron que subir el tope de fee del `@x402/stellar`.
- Piloto con Opportuni: un agente cobra US$0.01 en USDC por consulta, en testnet.

### 4.5 Terminal NFC de transporte (noviembre 2026)

- Una PWA en el Android del chofer lee tarjetas NFC (Web NFC/NDEF) o muestra un QR. Las tarjetas son cuentas con saldo USDC patrocinado y llaves en KMS: **en ese flujo el modelo es custodial**.
- Tiene una cola offline en IndexedDB.
- El facilitador deduplica por `tap_id`, firma con KMS, aplica fee-bump con una cuenta sponsor y paga al dueño de la unidad con el memo `U42:RUTA:<ts>`.
- El dashboard del dueño lee de Horizon.
- En el piloto Ruta 9, 6 de 10 taps fueron rechazados por falta de saldo o tarjeta desconocida.

### 4.6 Rendimiento (yield)

- CETES de Etherfuse repartidos 50/50 entre usuario y desarrollador, y Blend repartido 60/30/10.
- **En mainnet no está desplegado ninguno de los dos.** El sitio promete un APY de "~10%".

---

## 5. Modelo de negocio y precios (según accesly.xyz)

| Plan | Precio | Qué incluye |
|---|---|---|
| Sandbox | Gratis siempre | 100 wallets activas, login social y passkeys, solo testnet, docs y Discord |
| Builder | **Pago por uso vía x402**, sin suscripción | Wallets ilimitadas, mainnet, yield CETES (50% al desarrollador), rampas SPEI, recuperación ZK email, SLA de 99.9% y soporte prioritario. Hay que contactarlos; **no publican precios por operación.** |
| Enterprise | A la medida | SLA garantizado, auditoría, KYC/AML, instancia dedicada |

Fuentes de ingreso visibles en el código:

1. Cobro por uso con x402 (tabla `usage_tracking`).
2. Margen en comisiones (`userMarginBps`, estrategias user-pays e hybrid).
3. **Parte del rendimiento** (CETES 50/50, Blend 60/30/10).
4. "Partner fee" en cobros.
5. Probablemente un spread en rampas a través de Etherfuse (no confirmado).

---

## 6. Fortalezas

1. **No custodia demostrable en el código:** Shamir 2-de-3, F1 protegido con passkey PRF, puesta en ceros tras firmar y pruebas que bloquean el CI. Es el diferenciador más fuerte y "vende" bien ante reguladores.
2. **Smart Accounts con políticas on-chain** (OZ v0.7.1): spending limits, session keys, allowlists y topes x402. Están entre los primeros en Stellar con x402 + políticas.
3. **Producto completo para LATAM:** KYC, CLABE, onramp/offramp MXN↔USDC vía Etherfuse, CETES y swaps. Un desarrollador mexicano obtiene "banco + wallet" con un solo SDK.
4. **Experiencia de desarrollador:** provider + hook, kit de UI ya armado, branding desde el dashboard, `appConfig` remoto, handles `@usuario`, contactos, QR SEP-7 y un historial decodificado.
5. **Ritmo de entrega muy alto:** ~30 versiones de core y ~40 de react entre junio y julio, y entregas mensuales con Instawards.
6. **Casos reales en la calle:** el piloto de transporte en mainnet y la idea de cobros dentro de WhatsApp o Telegram.

---

## 7. Debilidades y huecos (donde Mongli.mou puede ganar)

1. **Madurez y confianza baja:**
   - No tiene organización formal en GitHub: es una cuenta de usuario con 0 estrellas.
   - El backend es un host crudo `execute-api` de AWS; prod y staging aparecen como "TBD".
   - **`dashboard.accesly.xyz` no resuelve DNS** (verificado el 4-dic-2026) y `/developers` da 404.
   - Las docs públicas están "en construcción" y todavía muestran el paquete viejo `npm install accesly` con otra API (`useAcceslyAuth`, `login({provider})`).
2. **Inconsistencias entre marketing y código:**
   - Prometen TEE y no aparece en el código.
   - La recuperación por ZK email es un stub ("6–10 semanas").
   - Prometen ~10% de APY en CETES, pero yield no está en mainnet.
   - Hay contadores del sitio que muestran "--".
3. **Mainnet a medias:** "beta solo-tester", **sin timelock de governance**, sin zk-email, sin yield y sin Blend. Los upgrades de contratos dependen del equipo.
4. **Dependencia fuerte de AWS (Cognito, Lambda, DynamoDB y KMS) y de Etherfuse como única rampa.** No hay redundancia de rampas (no hay SEP-24/31 con otras anclas) ni soporte multi-país.
5. **API de servidor casi inexistente:** solo 3 endpoints `/v1`. No hay pagos/cobros de servidor a servidor, links de pago, payouts masivos, conciliación, reportes ni SDKs de backend (Python, Go, PHP).
6. **Validación de datos débil:** DynamoDB sin esquema relacional, validaciones dispersas en Lambdas y tipos generados de una OpenAPI privada. **No hay ledger de doble entrada auditable** (solo mencionan un "ledger espejo" en un diagrama).
7. **Complejidad de la G-address puente** (bootstrap, sweep, helper SDEX y 3 transacciones): más fees, más latencia y más estados intermedios con fallas.
8. **El primer pago x402 de cada regla cuesta entre 2.6 y 6 XLM:** caro para micropagos de onboarding.
9. **Compatibilidad limitada:** Firefox sin PRF, sin React Native, sin SDK móvil nativo y sin soporte para Vue o Svelte. La integración con Vite pide configuración manual.
10. **Allowlist de activos corta (XLM, USDC y EURC).** No hay soporte para cualquier activo ni para MXNe en G-address.
11. **Fuga de clientes:** Seyf y Thalos se movieron a Pollar, y Pollar trata a Accesly como un adaptador más. Sin publicar precios es difícil adoptarlo.
12. **CI roto de julio a octubre**, auditoría solo con herramienta de IA (Almanax) y **sin bug bounty**.
13. **La terminal NFC es custodial** (llaves de tarjetas en KMS), lo que contradice su discurso de "nunca custodia".

---

## 8. Implicaciones para Mongli.mou (ideas accionables)

### Copiar y mejorar
1. **Adoptar Smart Accounts de OpenZeppelin Stellar (v0.7.x o la más reciente)** con verificadores y políticas compartidas, igual que Accesly, pero **desplegar desde el día 1 un timelock de governance en mainnet** y publicar los hashes WASM verificables.
2. **Passkeys nativos sobre secp256r1 como firmante principal** (Stellar soporta secp256r1 desde Protocol 21), para no reconstruir una llave ed25519 con Shamir en cada firma: menos superficie de ataque y más velocidad. Shamir quedaría solo como respaldo para recuperación. Hay que medir la latencia contra la de Accesly.
3. **Pruebas de no custodia en el CI, como ellas, y además documentadas públicamente** con un modelo de amenazas y una **auditoría humana** (no solo con IA). Es parte del SOW para el Instaward y luego para el Build Award.
4. **Políticas on-chain como producto:** límites, session keys, allowlists y topes x402, con **ventanas rodantes** (la de x402 en Accesly es fija) y configurables desde el dashboard con vista previa.

### Donde superarlos claramente
5. **API de servidor completa (estilo Stripe):**
   - `POST /v1/payments`, `/v1/payment-links`, `/v1/payouts` (incluidos payouts masivos), `/v1/customers`, `/v1/ramps/quotes`, `/v1/ramps/orders`, `/v1/webhooks` con firma HMAC y reintentos, `Idempotency-Key` en todo, paginación por cursor.
   - SDKs de backend en TypeScript, Python y Go, y **OpenAPI pública**.
6. **Validaciones fuertes en base de datos** (lo que pidió el usuario): Postgres/Supabase con un **ledger de doble entrada**, `CHECK` constraints (montos > 0, CLABE de 18 dígitos con dígito verificador, direcciones G/C válidas), máquinas de estado con transiciones validadas por triggers, RLS por `app_id`, idempotencia con índice único y conciliación automática contra Horizon y RPC.
7. **Rampas multi-proveedor:** **KioPay/CoDi** (nuestro propio cobro en pesos) + **Etherfuse** (CETES/MXNe y SPEI) + anclas SEP-24/SEP-31, con un ruteo que elija el mejor precio. Accesly depende solo de Etherfuse.
8. **Evitar la G-address puente cuando se pueda**: depositar directo a C-address si la rampa lo soporta (Etherfuse/MXNe, SAC), o abstraerlo totalmente en una sola llamada `deposit()` con estados claros.
9. **Precios públicos y simples:** tabla por operación (wallet activa al mes, transacción patrocinada, cotización de rampa, verificación de correo/KYC) más un plan gratis generoso en testnet. Accesly no publica precios.
10. **Infra de confianza visible:** dominio propio para la API (`api.mongli.mou`), página de estado, docs completas (Mintlify o Fumadocs), un dashboard que **sí funcione**, un explorador de transacciones por app y SLA medido.
11. **Más canales:** React, React Native, Vue y Svelte, web components (`<moni-pay>`), un plugin de WordPress/Shopify, un servidor **MCP** para agentes de IA y bots de WhatsApp y Telegram (su capa 01 existe solo en diagrama).
12. **x402 más barato:** pre-crear el storage de la política al crear la wallet (patrocinado) para que el primer pago no cueste entre 2.6 y 6 XLM, y precalentar o extender el TTL de las entradas compartidas.
13. **Verificación de correo/teléfono y KYC como API independiente** (no atada a una wallet). El usuario lo pidió y Accesly no lo ofrece así.

### Estrategia de financiamiento (aprendida de Accesly)
14. Accesly **no ganó el Build Award de SCF #40 (pidió US$100K)**, pero se financió con **Instawards encadenados** (sprints de 30 días con SOW y entregables numerados y verificables on-chain).
    - Mongli.mou debería entrar por el **capítulo de Embajadores de México** con un primer Instaward muy concreto, por ejemplo "rampa MXN→USDC con CoDi de KioPay en testnet + API pública + dashboard", con evidencia en Stellar Expert.
    - Luego vendrían más Instawards y después el Build Award con tracción medible (descargas, wallets, volumen).
15. **Diferenciarnos en el pitch**: "Accesly = wallet embebida; Mongli.mou = **infraestructura completa de dinero** (cobros, pagos, rampas, verificación, ledger y API de servidor) con wallets incluidas". También conviene **ofrecer un adaptador para Pollar** y para Stellar Wallets Kit en lugar de competir en agregación.

---

## 9. Lo que no pude confirmar

- Que Accesly haya recibido Instawards #1, #2 o #3 **en fuentes oficiales de Stellar**. Solo aparecen en sus propios PRs; el resumen oficial de noviembre de 2026 para México no los menciona.
- Montos de los Instawards de Accesly, equipo fundador completo (en npm y GitHub aparecen `hackbalam` y `daniellagart4-sys`) y la página de DoraHacks (bloqueada por captcha).
- La publicación en npm de `@accesly/core@1.29.0` (x402): npm muestra 1.28.0 como la última, así que lo de x402 solo está en git.
- Métricas reales de uso del caso "Reparto" y número de wallets en mainnet.
- Precios concretos del plan Builder.

---

## 10. Fuentes

- Sitio oficial: https://accesly.xyz y https://accesly.xyz/docs
- SDK (código, README, CHANGELOG, endpoints, tipos): https://github.com/Accesly/SDKAccesly
- PR x402 (Instaward #2): https://github.com/Accesly/SDKAccesly/pull/15
- PR terminal NFC (Instaward #3): https://github.com/Accesly/SDKAccesly/pull/16
- Contratos: https://github.com/Accesly/SmartContracts
- Política x402 on-chain: https://github.com/Accesly/SmartContracts/pull/26
- Repos de origen: https://github.com/daniellagart4-sys/Accesly y https://github.com/daniellagart4-sys/AppExampleSDKAccesly
- Opportuni (piloto x402): https://github.com/Accesly/opportuni/pull/1
- npm: https://www.npmjs.com/package/@accesly/core, https://www.npmjs.com/package/@accesly/react y https://www.npmjs.com/package/accesly
- Estadísticas npm: https://api.npmjs.org/downloads/point/2026-01-01:2026-12-03/@accesly/core
- SCF #40 Build Award (Accesly "Not Awarded", US$100K): https://communityfund.stellar.org/awards/rec9zh7vNhlW5M1Hc
- Instawards (SCF Handbook): https://stellar.gitbook.io/scf-handbook/scf-awards/instawards
- Programa de Embajadores, noviembre 2026: https://stellar.org/blog/developers/stellar-ambassador-program-november-2026
- Pollar, adaptador de Accesly: https://github.com/pollar-xyz/pollar (packages/accesly-adapter)
- Seyf (migró a Pollar): https://github.com/Seyfert-Labs/seyf-app-main
- Kivo (integra Accesly): https://github.com/ALFA117/Kivo
- X: https://x.com/accesly
- DoraHacks (no accesible por captcha): https://dorahacks.io/buidl/33970
- OpenZeppelin Stellar Contracts: https://github.com/OpenZeppelin/stellar-contracts
