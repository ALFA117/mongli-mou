# 02 · Pollar ("Polar con 2 L") y referencias de infraestructura en Avalanche

> Investigación para Mongli.mou · 4 de diciembre de 2026
> Fuentes: docs oficiales de Pollar (docs.pollar.xyz, incluido su `llms-full.txt`), repos de GitHub `pollar-xyz`, el registro de npm, la página del Stellar Community Fund, Trustless Work, y docs y blogs oficiales de Avalanche, AvaCloud, Rain y Kite. Lista de URLs al final.

---

## 0. Cómo se escribe y qué se confirmó

| Dictado | Nombre correcto | Evidencia |
|---|---|---|
| "Polar, que se escribe con 2 L" | **Pollar** (pollar.xyz) | Org de GitHub `pollar-xyz`, docs en `docs.pollar.xyz`, paquetes npm `@pollar/*`, perfil en el SCF (`communityfund.stellar.org/project/pollar-nqe`). Su logo es un oso polar y su lema es "Let users pay, not learn crypto". |

- **Confirmado:** es un proyecto de **Stellar** (y también de Solana y Polygon). **No encontré nada que lo relacione con Avalanche.** Seguramente el usuario mencionó a Avalanche como otra referencia aparte (ver la sección 9).
- **Origen:** el directorio de Trustless Work lo ubica en **Bolivia**, fundado en **2026**, con modelo SaaS. Su org de GitHub se creó el 10-feb-2026. Según el README de su proyecto en HackMeridian, está **en producción desde julio de 2026**.
- **Equipo:** el SCF reporta **3 personas**. En GitHub contribuyen OscarGauss, LuaXD, aleregex, samuelloza, MijaelTola y otros.

---

## 1. Qué es Pollar, en una frase

Pollar es una **capa de "onboarding a pago" para apps de consumo**. Con un SDK y un dashboard, una app consigue login social, una wallet sin frase semilla, comisiones patrocinadas, trustlines automáticas, rampas fiat (cash in/out) en LATAM, KYC, tarjetas, swaps, rendimiento (Earn) y pagos x402. El usuario final nunca ve XLM, reservas ni trustlines.

En la práctica es un **"Privy/Crossmint para Stellar y LATAM" con rampas integradas**. Su propia tabla comparativa se pone frente a Crossmint, Privy, Dynamic y Stellar Wallets Kit.

---

## 2. Arquitectura

```
Tu app ──> SDK (@pollar/core | react | react-native)
            │ HTTP (DPoP)
            ▼
     Pollar Server ── sdk.api.pollar.xyz      (SDK API, llave publicable)
                  └── server.api.pollar.xyz   (Server API, llave secreta)
            │
            ├── Wallet services (una instancia por cadena y red, llaves AES-256-GCM, sin endpoint público, HMAC)
            ├── Turnkey (enclaves; llaves co-firmadas 2-de-2 o de autocustodia 1-de-1)
            ├── PostgreSQL (apps, usuarios, historial tx_records)
            └── Stellar / Solana / Polygon (Test mode: testnet/devnet/Amoy · Live: mainnet)
     Dashboard (dashboard.pollar.xyz) ── configura todo
     MCP Gateway (mcp.api.pollar.xyz/mcp) ── agentes de IA administran la app
```

Puntos clave:
- **Dos entornos por app:** *Test mode* y *Live*. Una app nueva empieza en Test mode. **Para pasar a Live hay que pedirlo y Pollar lo aprueba manualmente**, y eso crea un "gemelo" Live de la app.
- **Ciclo de una petición:** `login()` → `POST /v3/auth/login` → se crea la wallet → la sesión regresa al instante con `provisioning: 'CREATING'` → el servidor crea la cuenta y las trustlines on-chain con patrocinio (CAP-33) → el SDK limpia el estado. Mientras tanto, cualquier envío responde `SDK_WALLET_NOT_READY`.
- **Historial:** Pollar no indexa toda la cadena. Solo guarda lo que construye, firma, patrocina o envía. Los registros se conservan **al menos 5 años** (requisito AML) y los logs **12 meses** (PCI DSS).

---

## 3. Funciones concretas

### 3.1 Login y wallets
- Login con Google, GitHub o código por email, o con una wallet propia: en Stellar vía SEP-10 (Freighter, Albedo, Stellar Wallets Kit) y en Solana vía SIWS (Phantom, Solflare, Backpack).
- **Una wallet por cadena habilitada** con el mismo login.
- **Momento de creación** configurable: al hacer login, bajo demanda (`createWallet()`, `POST /v3/wallet/provision`) o nunca (sesiones sin wallet, solo autenticación).
- **Modelos de custodia:**
  - *Pollar-managed*: solo en Test mode o en wallets viejas. Las llaves se cifran con AES-256-GCM, con una master key por instancia.
  - *Co-signed Turnkey 2-de-2*: cada firma necesita el voto del dispositivo y el de Pollar.
  - *Self-custody Turnkey 1-de-1*: Pollar no puede mover, congelar ni recuperar fondos.
  - *Wallet externa*: Pollar nunca ve la llave.
  - *Smart wallet con passkey*: una cuenta C-address de Soroban.
- **En Live, todas las wallets que crea Pollar son de Turnkey.** Pollar no custodia fondos de usuarios finales en producción.
- **Recuperación** en Turnkey: passkey de recuperación, email confirmado, segundo dispositivo o exportar la frase.
- **Adaptadores:** `stellar-wallets-kit-adapter`, `solana-wallet-standard-adapter`, `privy-adapter`, `privy-server-adapter` y **`accesly-adapter`** (permite firmar con la Smart Account de Accesly; es relevante para el doc 01). También ofrecen una interfaz para construir tu propio adaptador. Trustless Work se integra mediante `PollarAdapter`.

### 3.2 Activación de cuentas Stellar ("Funding Modes")
- **Immediate:** la cuenta se crea al hacer login. Bloquea entre 1 y 2 XLM por cada registro, incluso de usuarios que abandonan.
- **Deferred:** el usuario recibe su dirección, pero la cuenta solo se activa cuando el backend llama `POST /v3/wallets/fund`, por ejemplo tras aprobar el KYC o recibir el primer depósito. Pollar lo vende con este ejemplo: con 10 000 registros y 30 % de activación, **se ahorran unos 14 000 XLM**.
- **Manual:** activación desde el dashboard.
- Fórmula de reserva: `1 XLM + 0.5 XLM × activos configurados`, patrocinada con CAP-33. Se le puede sumar un "starting balance".

### 3.3 Patrocinio de comisiones y políticas
- **Fee-bump** con una "GAS wallet" en Stellar. En Solana, la GAS wallet paga como fee payer y además la renta de las ATAs. En Polygon el usuario paga el POL.
- **Política por transacción, del lado del servidor:** tope de comisión y de número de operaciones, timebounds obligatorios, `accountMerge` bloqueado salvo destino permitido, y bloqueo de cambios de firmantes o umbrales.
- **Signing rules de Soroban:** una allowlist de contrato + función, por ejemplo `transfer` del contrato USDC. Incluye una ventana de validez de la firma de 120 ledgers por default y máximo 300.
- **Reglas de patrocinio de contract calls** y políticas de programas de Solana.
- **Confirmación de firma:** siempre preguntar, preguntar una vez por ventana, o nunca. **Las patas de una rampa siempre piden confirmación.**

### 3.4 Rampas (Cash in / Cash out): su pieza más fuerte
- Una rampa es una **orden compuesta de "legs"**: `PROVIDER_ONRAMP/OFFRAMP`, `SWAP` (SDEX/Soroswap/Aquarius en Stellar, Uniswap V3 en Polygon) y `BRIDGE` (Circle CCTP entre Stellar, Polygon y Solana).
- Un **planificador de rutas** elige el mejor camino por precio, luego por menos legs y luego por rapidez. Si una pata corre en una cadena que la app no usa, crea una **"rail wallet"** para el usuario en esa cadena.
- **Proveedores registrados:** Abroad (Stellar), Anclap (anchor SEP-24, rutas `HOSTED`), Stereum (Polygon) y **Etherfuse (Stellar)**. Bridge y PagFinance están en integración.
- **Rails del modelo de datos:** `SPEI`, `PIX`, `PSE`, `ACH`, `BREB`, `QR`, `BANK_TRANSFER`, `CASH`, `CARD`, `HOSTED`. **El ejemplo de la documentación cotiza MXN por SPEI hacia USDC en Stellar**, así que México está contemplado en el modelo. **No pude confirmar que MXN esté activo en Live.** Su README y su pitch público solo mencionan Bolivia (QR, BOB), Brasil (Pix) y Argentina (transferencia), con Perú "próximamente". La recapitulación del SCF #45 habla de "7 anchors en 6 países de LATAM".
- **API del SDK:** `getRampRoutes(direction)`, `quoteRamp({direction, fiat:{currency, rail, country}, asset, amount:{value, denomination}})`, `createRampOrder({quoteId, payee})`, `getRampOrder`, `pollRampOrder(id,{onUpdate})` (respeta `nextPollAfter`), `signRampLeg(orderId, actionId)`, `listRampOrders({open})`, `registerRampSigningHandler(chain, encoding, handler)` y el widget `openRampModal()` / `<RampWidget>`.
- **Acciones pendientes** (`pendingAction.kind`): `FIAT_PAYMENT` (QR ya renderizado, datos bancarios o página del proveedor), `SIGNATURE`, `COSIGN_APPROVAL` y `KYC`.
- **Fallas explicables:** cada falla trae `resolutionOwner` (usuario, app, Pollar o proveedor) y `resolutionAction`. Las cotizaciones rechazadas dicen qué requisito falta (`KYC`, `FORM`, `REGISTRY_CHECK`, `PROVIDER_REGISTRATION`). Desde el dashboard se puede reintentar una orden "desde esta leg".
- **Modos de firma de las legs:** Co-signed, External wallet, Self-custody y App custody. Los términos de App custody siguen en **DRAFT** y no se pueden aceptar todavía.
- **Rampas desde el servidor:** `/v3/ramps` con el header `x-pollar-external-user-id`, sin sesión del SDK.
- **Sandbox Anchor público** (`sandbox-anchor.pollar.xyz`, Apache-2.0): soporta SEP-1, SEP-10 y SEP-24 para ARS, PEN y COP. No soporta SEP-6, SEP-12 como API, SEP-31 ni SEP-38. Incluye **"montos mágicos"** para forzar estados: `.13` error, `.66` reembolsado, `.77` expirado, entre otros. Límite de 20 USDC al día por wallet.

### 3.5 KYC, tarjetas y extras
- **Orquestador de KYC:** pasos ordenados y todos obligatorios. Usa **Didit** y formularios propios, y algunas rutas piden un chequeo **SEGIP** (cédula boliviana). Pollar habla con los proveedores para que la app no tenga que hacerlo.
- **Tarjetas:** proveedores configurables, emisión, revelado del número cifrado en el dispositivo y fondeo desde Stellar (vía CCTP) o Solana.
- **Swaps:** SDEX, Soroswap, Aquarius y, en Solana, Jupiter y Titan.
- **Earn:** DeFindex y Blend.
- **Distribución de tokens** con reglas tipo "claimable" y una "distribution vault".
- **Bridge USDC** entre las wallets del usuario (CCTP, solo en Live).
- **x402:** `client.stellar.authEntrySigner()` es un firmante SEP-43 que funciona con `@x402/fetch` y `@x402/stellar`. La wallet firma un `SorobanAuthorizationEntry` del `transfer` de USDC y el facilitador lo envía. Las smart wallets con passkey (C-address) **no** son compatibles con x402.
- **Pruebas de propiedad:** SEP-53 (`signMessage`) y SEP-10.
- **Idiomas:** español, inglés y portugués en todos los modales.
- **Pollar Pay** (cobros hacia la app) está marcado como **"upcoming"**.

### 3.6 Seguridad del SDK
- **Tokens DPoP (RFC 9449):** un token robado no sirve sin el keypair de la sesión, que en web es no extraíble y en React Native vive en Keychain o EncryptedSharedPreferences.
- Refresh a prueba de condiciones de carrera, rotación de `DPoP-Nonce`, administración de sesiones (`listSessions`, `revokeSession`, `logoutEverywhere`) y opción de bloquear emails desechables (`block_disposable_emails`).
- **Llaves de API:** `pub_testnet_`, `pub_mainnet_`, `sec_testnet_`, `sec_mainnet_`. Las llaves publicables se limitan por origen y requieren "Allow native clients" para apps móviles.
- **Rate limits:** SDK API de 200 req/min por llave e IP; rutas `/auth/*` de 20 req/min por IP; **Server API sin límite**.

### 3.7 Server API v3 (unos 70 endpoints)
Grupos principales:
- `/v3/wallets` (`fund`, `balance`, `signer-rotation`)
- `/v3/ramps` (`routes`, `quotes`, `orders`, `cancel`, `retry`, `legs/{i}/signature`, `kyc/start`, `kyc/status`, `requirements/forms|registry|registration`, `customers/wallets/{chain}`)
- `/v3/bridge` (`quote`, `transfers`)
- `/v3/billing` (`credits`, `usage`, `statements`, `deposit-addresses`, `distribution-vault`)
- `/v3/treasury` (`tx-policy`, `sponsorship`, `contract-rules`, `soroban-auth`, `solana-program-policies`)
- `/v3/distribution` (`rules`, `claims`), `/v3/assets` (`enable`, `disable`), `/v3/tokens/verify`
- `/v3/users` (incluye `export.csv`), `/v3/api-keys`, `/v3/health`, `/v3/metrics`

La API v1 se retiró el **30-nov-2026**. Existe `npx @pollar/migrate` para migrar de versión.

### 3.8 Webhooks y MCP
- **Webhooks entrantes** con el estándar **Standard Webhooks**: HMAC-SHA256 sobre `id.timestamp.body`, headers `webhook-id`, `webhook-timestamp` y `webhook-signature`, y secreto con prefijo `whsec_`. El evento principal es `ramp.order.updated`, además de `webhook.test`. **Los webhooks de eventos on-chain siguen "upcoming".**
- **MCP Gateway** (`https://mcp.api.pollar.xyz/mcp`, Streamable HTTP) autenticado con Personal Access Tokens `pat_...` y scopes `recurso:acción` (applications, api_keys, wallets, assets, transactions, users, distribution, branches, members). Con él un agente puede crear la app, las llaves, habilitar cadenas y tokens, fondear wallets de testnet, revisar créditos e incluso enviar la solicitud a mainnet (`submit_mainnet_request`). Las herramientas destructivas están marcadas "Asks first".
- Documentación pensada para IA: `llms.txt` y `llms-full.txt` (unos 900 KB).

---

## 4. Modelo de negocio y precios

- **Créditos:** 100 créditos = 1 USD. Hay saldos *Paid* (transferibles), *Promo* (se gastan primero), *Margin* (crédito negativo permitido) y *Available*. Se recargan con **USDC o USDT** en direcciones de depósito propias de cada app en Stellar, Polygon y Solana.
- **Todo evento facturable tiene precio:** wallet creada, reserva patrocinada, fee, firma co-firmada, chequeo KYC, leg de rampa, bridge, etc. Si los créditos no alcanzan, la respuesta es `402 SDK_CREDITS_INSUFFICIENT`. También existen apps **postpagadas** con estado de cuenta mensual (`402 SDK_BILLING_OVERDUE` si hay adeudo).
- Modelo alterno "**Own wallets**" (`LEGACY_WALLETS`): la app fondea sus propias wallets operativas (funding, gas y distribution) con XLM, SOL o POL. Para Live recomiendan al menos 50 XLM en funding y 10 XLM en gas.
- **Los precios no son públicos:** solo se ven dentro del dashboard. Su pitch es "**0 % de tus ventas, solo pagas créditos**", con el embudo BUILD (gratis) → LAUNCH (pagos) → GROW (cash out, KYC) → SCALE (tarjetas, rendimiento).
- Test mode cobra los mismos precios que Live, pero con USDC de testnet.

---

## 5. Tracción, premios y financiamiento

| Hito | Dato |
|---|---|
| **SCF #42** | "Embedded Wallet & Onboarding SDK", pidió $72K: **NO otorgado** |
| **SCF #45** | "Ramp & KYC Orchestrator": **otorgado, $89.5K (pagado en XLM)**. Según la recapitulación de la ronda, entró en el Open Track, subió del 6.º al 4.º lugar tras la revisión, y su alcance era un SDK de wallets embebidas más una API unificada de rampas sobre **7 anchors en 6 países de LATAM**, con webhooks, conciliación y niveles de KYC |
| **HackMeridian 2026** (Lisboa, 25 y 26 de octubre) | Presentó **Pollar Studio**: describes una app en lenguaje natural y obtienes una app de Stellar en vivo con login, wallet, pagos en USDC y cash out. Corre en `app.pollar.studio`, en testnet. **No encontré evidencia de que ganara.** |
| Ecosistema | Listado en Trustless Work como "Built with Trustless Work". Mentor en el tour universitario y hackathon nacional de Stellar en Bolivia |
| npm (4-nov al 3-dic-2026) | `@pollar/core` con unas 20.4K descargas al mes, `@pollar/react` con 18.3K y `@pollar/react-native` con 3.4K. Hay 86 versiones publicadas desde el 27-feb-2026; la latest es 0.12.0 y la next 0.12.1-rc.34. Ojo: las descargas incluyen CI y bots |
| GitHub | 18 repos públicos. El monorepo `pollar` (Apache-2.0) tiene unas 12 estrellas y 6 forks, con push activo hasta el 2-dic-2026. Ofrecen plantillas (neobank, commerce, crowdfunding, tienda de Telegram), `soroban-factory`, `pollar-sandbox-anchor` y `pollar-api-e2e` |

Inferencia (no confirmada por el SCF): el SCF rechazó la propuesta de "otro SDK de wallets" y premió el **orquestador de rampas y KYC para LATAM**. Eso apunta a que el SCF valora más la infraestructura fiat y de cumplimiento regional que las wallets embebidas, donde ya hay mucha competencia.

---

## 6. Fortalezas

1. **Producto muy completo y documentado:** docs de nivel empresarial, con matriz de funciones por cadena, códigos de error, checklist de go-live y diagramas.
2. **Rampas como órdenes multi-leg** con fallas explicables (`resolutionOwner`) y reintento desde la leg que falló: es un diseño excelente.
3. **Activación diferida** (Deferred funding): resuelve un problema real de costos propio de Stellar.
4. **Seguridad bien pensada:** DPoP, política por transacción del lado del servidor, Turnkey en Live, sin custodia en producción, wallet services aislados con HMAC.
5. **Listo para IA:** MCP Gateway con scopes, `llms.txt`, x402 y Pollar Studio.
6. **Comprensión de LATAM:** español y portugués en todos los modales, y rails locales (QR boliviano, Pix, PSE, BRE-B, SPEI).
7. **Modelo de créditos simple** y pagable en stablecoins.
8. **Interoperable:** adaptadores para Privy, Accesly, Stellar Wallets Kit y Trustless Work.

## 7. Debilidades y huecos (oportunidades para Mongli.mou)

1. **México está débil o sin confirmar:** el modelo soporta MXN y SPEI (probablemente vía Etherfuse), pero su pitch no incluye México. **No hay CoDi, DiMo ni efectivo en tiendas (OXXO) confirmados.** Ese es justo el terreno de KioPay.
2. **Pollar no es un anchor:** consume anchors (Abroad, Anclap, Etherfuse) en vez de serlo. **No expone SEP-6, SEP-12, SEP-31 ni SEP-38** como servidor, así que wallets de terceros como Lobstr, Vibrant o Beans no pueden usarlo como anchor.
3. **Faltan webhooks de eventos on-chain** (siguen "upcoming"). Hoy solo hay webhooks de órdenes de rampa.
4. **No hay producto de cobros:** Pollar Pay está "upcoming", y no hay links de pago, QR de cobro para comercios, conciliación ni facturación (CFDI).
5. **No hay verificación como servicio aparte del KYC:** no ofrece verificación de email o teléfono con API propia (solo bloquea emails desechables), ni validación de CLABE, RFC o CURP, ni listas de la UIF/OFAC expuestas como API.
6. **Precios opacos** y **paso a Live controlado por Pollar**, con aprobación manual.
7. **Dependencia de terceros:** Turnkey para custodia, Circle CCTP para bridges y Didit para KYC.
8. **Foco disperso** entre Stellar, Solana, Polygon y "Cardano pronto", con un equipo de 3 personas. Las funciones exclusivas de Stellar (Earn, distribución, passkeys) compiten por atención con Solana.
9. **App custody en borrador legal**, y x402 no funciona con smart wallets de passkey.
10. **Sin SLA ni status page públicos** (no encontré ninguno).

---

## 8. Avalanche: referencias de "infraestructura como servicio"

No encontré proyectos llamados Pollar ni Accesly en Avalanche. Estas son las referencias de infraestructura más útiles en ese ecosistema:

### 8.1 AvaCloud (Ava Labs): blockchain y datos como servicio
- **Qué ofrece:** L1s administradas ("Dedicated Networks") con explorador, Data API (Glacier), Metrics API, Webhooks API, RPC y mensajería entre cadenas (ICM/Teleporter). Los SDKs `@avalanche-sdk/client`, `chainkit` e `interchain` siguen en **beta**.
- **Rate limits por "Compute Units":** cada endpoint pesa entre 1 y 200 CU. Los niveles van de Free (8 000 CU/min) a Pro (20 000 CU/min y 25 M CU/día), y el límite se comparte entre la Data API y los Webhooks.
- **Webhooks:** actividad de direcciones, transferencias ERC-20/721 y eventos de validadores, con firma por secreto compartido y **reintentos por mensaje durante unas 44.8 h** (1 min, 5 min, 10 min, 30 min, 2 h, 6 h, 12 h, 24 h). En el plan Free el webhook se desactiva tras 5 mensajes en la cola de reintentos.
- **Dato reciente:** la autenticación por API key está **deprecada**: las llaves dejan de funcionar el **15-ene-2027** y ya no se pueden crear nuevas. Todo migra a cuentas del Builder Console.
- **Precios** (contradictorios entre fuentes): Starter desde unos $999 al mes con prueba de 5 días. Un PR de oct-2026 cita Testnet Pro en $1 299 y Mainnet Starter en $1 999 al mes, con Data API y Webhooks solo en Pro.
- **Lección para Mongli.mou:** usar CU con pesos por endpoint es una forma justa de cobrar y limitar uso. La política de reintentos documentada en tabla es buen modelo, y la desactivación automática protege la plataforma.

### 8.2 Avalanche Builder Hub / Builder Console: herramientas self-service
- **Qué ofrece:** una consola web gratuita para crear L1s, faucet de testnet, configurar ICM e ICTT (bridges de tokens entre L1s), dashboards de validadores, multisig Safe pre-desplegado en el génesis, un directorio de integraciones (por ejemplo Rain, Tesseract, Zeeve, Ash), y la Academy con cursos.
- **Lección para Mongli.mou:** el onboarding se hace "en la consola, sin código". Conviene tener un faucet propio (MXN de prueba y USDC de testnet), un directorio de integraciones y una academia en español.

### 8.3 Rain: tarjetas y stablecoins como servicio (Payments Collective)
- **Qué ofrece:** emisión de tarjetas Visa (Rain es miembro principal y no necesita banco patrocinador), cuentas, entrada y salida de dinero, KYC/AML integrado, Apple Pay y Google Pay, y tarjetas programáticas para agentes de IA. Todo **modular**: tarjetas, cuentas, money-in y money-out.
- **En Avalanche:** es el socio tecnológico exclusivo de la Avalanche Card (gasto no custodial desde wallets propias) y emite la tarjeta de **FRNT**, la stablecoin del estado de Wyoming. Es miembro del **Avalanche Payments Collective**, formado en el Q2-2026 por 28 organizaciones que alcanzan 150+ países y 96 monedas (según Nansen).
- **Lección para Mongli.mou:** vender módulos sueltos que se combinan entre sí ("money-in, store, spend, money-out") es más claro que un solo producto monolítico.

### 8.4 Kite: L1 de pagos para agentes de IA
- **Qué ofrece:** una L1 soberana de Avalanche con mainnet desde el **28-abr-2026**. Su pieza central es **Kite Passport**: identidad del agente más una wallet programable con permisos, delegación y límites de gasto aplicados de forma criptográfica. Liquida en stablecoins y es compatible con x402 según su documentación técnica.
- **Tracción:** 1.9 mil millones de interacciones en testnet, $33M levantados (PayPal Ventures, General Catalyst, Coinbase Ventures, Avalanche Foundation), piloto con PayPal e integración con Shopify en curso.
- **Lección para Mongli.mou:** las "wallets de agente con políticas de gasto" combinadas con x402 en Stellar son un producto diferenciador que Pollar solo cubre parcialmente.

### 8.5 Tesseract: enrutamiento de liquidez entre L1s (Retro9000)
- **Qué hace:** trading on-chain no custodial que conecta liquidez entre la C-Chain y las L1s mediante ICM e ICTT. Sus acciones son Hop, HopAndCall, SwapAndHop y SwapAndTransfer, y está auditado por OpenZeppelin. Es grantee del Retro9000 (cohorte 3, dic-2025).
- **Lección para Mongli.mou:** el patrón "swap + hop" es el mismo que el de las legs SWAP y BRIDGE de Pollar.

### 8.6 Programas de financiamiento de Avalanche (contexto)
- **Retro9000:** bolsa de $40M en premios **retroactivos** por uso real en mainnet. Ya van 4 cohortes: más de $1M en la primera; más de $140K en la tercera (Tesseract, Blaze Stream, Hashfire, Transparency Protocol); más de $160K en la cuarta (feb-2026: ChainArq, Orange, Paradise Tycoon, The Grotto, FanHub, TURF Network). La nueva ronda de C-Chain **otorga puntos según el AVAX quemado**, y el pago exige KYB y KYC.
- **infraBUIDL(AI):** hasta $15M para infraestructura e IA (Bitte, Vexom, AeraTech, Panorama Block, entre otros).
- **Codebase:** incubadora con estipendio de $50K por empresa y bolsa de $500K. Ya pasó la temporada 4 (ganadores de la temporada 2: Chiss Protocol, AutoPen, Disgo).
- **Lección para Mongli.mou:** tanto Avalanche como el SCF premian el **uso real medible**. Hay que instrumentar métricas públicas desde el día 1 (wallets activadas, volumen en MXN, órdenes de rampa, latencia).

---

## 9. Implicaciones para Mongli.mou (ideas accionables)

### 9.1 Posicionamiento
1. **No competir de frente con Pollar en wallets embebidas.** Es un terreno con mucha competencia (Pollar, Accesly, Privy, Crossmint) y el SCF #42 rechazó justo esa propuesta. Mongli.mou debe ser **la infraestructura de dinero mexicana sobre Stellar**: anchor de MXN, cobros con CoDi y SPEI (sobre KioPay), APIs de verificación y webhooks. Las wallets se pueden **integrar** en lugar de construirse: soportar Stellar Wallets Kit, passkeys y, opcionalmente, un adaptador para Pollar o Accesly.
2. **Ser un anchor SEP completo** (SEP-1, 10, 12, 24, 6, 31 y 38) para MXN ↔ USDC/XLM. Pollar no lo es, y así **cualquier wallet de Stellar** (incluido Pollar, que ya suma proveedores como Etherfuse, Abroad y Anclap) podría usar a Mongli.mou como **proveedor de rutas MXN**. Eso convierte a Pollar en un **canal de distribución** y no en un rival: hay que proponerles integrar a Mongli.mou como provider de MX.
3. **Cerrar los huecos de Pollar:** cobros para comercios (QR CoDi, links de pago, conciliación y webhooks), **webhooks de eventos on-chain** (los de Pollar siguen "upcoming"), **verificación como servicio** (email OTP, teléfono, CLABE, RFC y CURP, listas de riesgo) y **precios públicos**.

### 9.2 Patrones que conviene copiar (están probados)
- **Llaves por entorno** con prefijo (`pk_test_`, `pk_live_`, `sk_test_`, `sk_live_`), llaves publicables restringidas por origen y una bandera explícita para clientes nativos.
- **Apps con gemelo Test/Live** y checklist de go-live. Para la beta, el paso a Live puede ser automático si se cumple el checklist (más rápido que Pollar).
- **Activación diferida** de cuentas Stellar disparada por un evento de negocio (KYC aprobado o primer depósito CoDi) con `POST /v1/wallets/activate`.
- **Rampas como órdenes de legs** con `pendingAction`, `resolutionOwner`, `resolutionAction`, `nextPollAfter` y reintento desde la leg que falló.
- **Sandbox anchor con "montos mágicos"** para MXN: por ejemplo, `.13` para forzar un error o `.77` para forzar expiración en CoDi.
- **Standard Webhooks** (HMAC con `webhook-id` y `webhook-timestamp`), deduplicación por `eventId`, reintentos documentados tipo AvaCloud (unas 45 h) y botón "Send test".
- **DPoP** para las sesiones del SDK, y **política por transacción en el servidor** (topes, timebounds, sin cambios de firmantes, `accountMerge` bloqueado).
- **Créditos** (100 = 1 USD) recargables con USDC, más una alerta de saldo bajo y respuestas `402` tipadas.
- **MCP Gateway** con tokens personales y scopes, más `llms.txt`: es la diferencia frente a infraestructura vieja y un buen argumento para el SCF.
- **x402 en Stellar:** ofrecer un facilitador x402 propio y "wallets de agente" con límites de gasto, inspiradas en Kite Passport.

### 9.3 Validaciones en base de datos (lo que el usuario pidió explícitamente)
Pollar valida casi todo en la capa de servidor. Mongli.mou puede diferenciarse llevando las reglas **hasta Postgres**:
- **Ledger de doble entrada** con `CHECK (debit = credit)` por asiento y saldos que nunca bajan de cero (`CHECK (balance >= 0)`).
- **Montos** en `numeric(20,7)` con escala de 7 decimales para Stellar.
- **Llaves de idempotencia únicas** (`UNIQUE (app_id, idempotency_key)`).
- **Máquina de estados de órdenes** aplicada con trigger: solo transiciones válidas.
- **Validadores de formato** en la base: CLABE de 18 dígitos con dígito verificador, RFC, CURP y direcciones G/C de Stellar mediante `CHECK` o dominios.
- **Retención:** mínimo 5 años para transacciones (alineado con AML) y 12 meses para logs.
- **RLS por app y por entorno**, de modo que una llave de test jamás lea datos de live.

### 9.4 Para el SCF e Instawards
- Evidencia: Pollar ganó con un **orquestador de rampas y KYC para LATAM** ($89.5K) y no con un SDK de wallets. La propuesta de Mongli.mou debería centrarse en **"rampas MXN y cobros CoDi y SPEI con validación de nivel bancario, como API y anchor SEP"**, con entregables medibles en testnet.
- Llevar desde la beta una **página pública de métricas**: es la lección de Retro9000 y del SCF.
- Mencionar la interoperabilidad: un anchor SEP consumible por Pollar, Accesly, Beans y Lobstr, y el uso de Etherfuse o un anchor propio para MXN (ver los demás docs de investigación).

---

## 10. Fuentes

**Pollar**
- https://www.pollar.xyz/
- https://docs.pollar.xyz/docs · https://docs.pollar.xyz/llms.txt · https://docs.pollar.xyz/llms-full.txt
- https://docs.pollar.xyz/docs/getting-started/overview
- https://docs.pollar.xyz/docs/core-concepts/architecture
- https://docs.pollar.xyz/docs/core-concepts/chain-support
- https://docs.pollar.xyz/docs/core-concepts/funding-modes
- https://docs.pollar.xyz/docs/core-concepts/ramps
- https://docs.pollar.xyz/docs/core-concepts/security-model
- https://docs.pollar.xyz/docs/core-concepts/credits
- https://docs.pollar.xyz/docs/sdk-reference/server-api
- https://docs.pollar.xyz/docs/sdk-reference/webhooks
- https://docs.pollar.xyz/docs/sdk-reference/mcp-gateway
- https://docs.pollar.xyz/docs/guides/x402-payments
- https://docs.pollar.xyz/docs/guides/sandbox-anchor
- https://docs.pollar.xyz/docs/guides/mainnet-checklist
- https://docs.pollar.xyz/docs/operator-guide/ramps/methods
- https://github.com/pollar-xyz/pollar (README y `packages/accesly-adapter`)
- https://github.com/pollar-xyz/HackMeridian-2026-Pollar-Studio
- https://github.com/pollar-xyz/pollar-sandbox-anchor
- https://github.com/pollar-xyz (perfil de la org)
- https://www.npmjs.com/package/@pollar/core (descargas vía api.npmjs.org)
- https://communityfund.stellar.org/project/pollar-nqe
- https://medium.com/stellar-community/scf-45-round-recap-1ecf281821ab (no se pudo abrir: error 403; los datos vienen del extracto de búsqueda)
- https://www.trustlesswork.com/ecosystem/pollar
- https://stellarlight.xyz/skills/pollar-wallet-auth
- https://lumenloop.com/news/bolivia-growing-stellar-ecosystem-university-tour-national

**Avalanche**
- https://developers.avacloud.io/llms.txt
- https://developers.avacloud.io/avalanche-sdk/overview
- https://developers.avacloud.io/data-api/rate-limits.md
- https://developers.avacloud.io/webhooks-api/overview.md · https://developers.avacloud.io/webhooks-api/retries.md
- https://developers.avacloud.io/avalanche-sdk/chainkit-sdk/authentication.md
- https://www.avacloud.io/en/dedicated-networks · https://github.com/Chain-Love/chain-love/pull/4373 (precios)
- https://build.avax.network/console · https://www.avax.network/resource-hub/guides/avalanche-l1-builder-console/
- https://build.avax.network/integrations/rain · https://www.rain.xyz/
- https://www.avalanche.com/about/blog/1-9-billion-interactions-later-it-goes-live (Kite)
- https://nansen.ai/post/avalanche-q2-2026-report (Payments Collective)
- https://www.avalanche.com/about/blog/the-avalanche-foundation-announces-fourth-cohort-for-retro9000-l1-and
- https://www.avax.network/about/blog/the-avalanche-foundation-announces-third-cohort-for-retro9000-l1-and
- https://build.avax.network/integrations/tesseract · https://www.openzeppelin.com/news/tesseract-protocol-audit
- https://www.avalanche.com/about/blog/the-avalanche-foundation-announces-the-infrabuidl-ai-program-committee
- https://codebase.avax.network/ · https://www.avax.network/about/blog/startup-incubator-codebase-by-avalanche-announces-season-2-winners
