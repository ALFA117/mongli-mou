# 07 · Infraestructura de pagos y wallets como servicio: el estándar a superar

> Investigación para **Mongli.mou** · 4 de diciembre de 2026
> Alcance: proveedores de "wallet / pagos / rampas como servicio" en cripto y fintech (globales y del ecosistema Stellar), su catálogo de funciones, precios, límites y huecos, y qué debe tener Mongli.mou para competir y ganar un SCF Instawards.
>
> **Nota de método.** Las páginas de precios cambian seguido y varias no se pudieron leer completas (Coinbase devolvió 403; Magic, MetaMask y Alchemy solo por terceros). Cada cifra trae su origen: **[oficial]** = página del proveedor leída hoy; **[terceros]** = blogs/comparadores (markaicode, costbench, sacra, etc.), que a veces se contradicen. Lo que no se pudo confirmar se marca como tal.

---

## 1. Resumen ejecutivo

1. **El mercado se consolidó en 2025-2026.** Los grandes de "wallet como servicio" ya tienen dueño: Stripe compró **Bridge** (feb-2025, ~US$1.1 mil millones) y **Privy** (anunciado 11-jun-2025); Fireblocks compró **Dynamic** (oct-2025, ~US$90 M); Consensys convirtió **Web3Auth** en *MetaMask Embedded Wallets* (el nombre Web3Auth se retira en 2026); Payward (Kraken) compró el negocio de wallets de **Magic** (acuerdo del 27-jul-2026; Magic pasa a llamarse Newton Labs). Lo que queda independiente y fuerte: Turnkey, Crossmint, thirdweb, Circle, Coinbase CDP, Alchemy.
2. **Casi ninguno trata a Stellar como ciudadano de primera clase.** Privy firma Stellar solo con "raw sign" (Tier 2); Circle Wallets no lista Stellar; Dynamic no lo menciona; Turnkey firma ed25519 pero no tiene página de Stellar. **Crossmint** es la excepción global: wallets inteligentes sobre Soroban con SDK `StellarWallet`. **Bridge** acepta el riel `stellar` (con memo o dirección M "muxed"). **Stripe Onramp** vende XLM y USDC-Stellar, pero solo en EE. UU. y la UE.
3. **En Stellar, las piezas existen pero están sueltas:** Anchor Platform (SEP-1/6/10/12/24/31/38/45), Stellar Disbursement Platform (pagos masivos con wallets de passkey), OpenZeppelin Relayer/Channels (patrocinio de comisiones; reemplazó a Launchtube, ya descontinuado), Smart Account Kit (sucesor de passkey-kit), Stellar Wallets Kit, MoneyGram Ramps (efectivo), Etherfuse (MXN y CETES), facilitador x402. **Nadie las empaqueta en una sola API con dashboard, KYC, ledger y webhooks firmados** salvo, en parte, **Pollar** (el mejor competidor directo) y **Accesly** (todavía en 0.1.0).
4. **El hueco más claro para Mongli.mou:** rampas **MXN ↔ USDC/XLM sobre Stellar** con SPEI/CoDi, reconciliación automática y validaciones fuertes en base de datos. Bridge ya tiene MXN/SPEI con CLABE virtual, pero detrás de ventas, en dólares-OUSD/Tempo y sin enfoque en Stellar ni en desarrolladores pequeños mexicanos. Etherfuse ofrece rampa MXN en Stellar, pero es un proveedor, no una plataforma para que otros "tengan su propio Mongli".

---

## 2. Catálogo de funciones típico (lo que el mercado ya da por hecho)

Esta lista se armó a partir de lo que repiten Privy, Turnkey, Crossmint, Circle, Coinbase CDP, thirdweb, Dynamic, Bridge y Pollar.

| Bloque | Funciones que aparecen en casi todos |
|---|---|
| **Identidad y acceso** | Correo con OTP, SMS, login social (Google, Apple, X), passkeys (WebAuthn), "trae tu propio auth" (JWT de Auth0/Firebase/Cognito), SSO empresarial (add-on), sesiones con vencimiento configurable |
| **Wallets** | Embebidas no custodiales (MPC/TSS, Shamir, TEE/enclave), wallets de servidor/agente, wallets de tesorería (KMS/HSM), smart accounts con firmantes y recuperación en cadena, multi-wallet por usuario, exportar llave |
| **Políticas** | Motor de políticas (límites por monto, listas permitidas de contratos, quórum de aprobaciones), acceso delegado/llaves de sesión, roles para cuentas de empresa |
| **Comisiones de red** | Patrocinio de gas ("gas station", paymaster), pago de comisión en USDC, presupuesto mensual por app |
| **Dinero entrante/saliente** | Onramp/offramp (tarjeta, ACH, SEPA, PIX, SPEI), cuentas virtuales (número de cuenta o CLABE por cliente que convierten a stablecoin), "direcciones de liquidación" (cripto que se convierte sola a fiat), transferencias cripto↔cripto, swaps, bridging (CCTP) |
| **Cumplimiento** | KYC/KYB (hosted link o API), KYT (Chainalysis, TRM), listas de sanciones, motor de reglas AML con allowlist/blocklist, "endorsements" por riel (Bridge pide uno para SPEI) |
| **Desarrollador** | API REST + OpenAPI, SDK web/React/React Native/iOS/Android/Flutter/Unity, llaves publicables y secretas, modos Test y Live, sandbox con simuladores (aprobar KYC, simular depósito), webhooks con firma, **idempotencia** en todos los POST, límites de tasa por plan, logs de auditoría, MCP/agentes |
| **Operación** | Dashboard de usuarios, wallets, transacciones, KYC, monitoreo; analítica de MAU; reportes; estado del servicio; SLA (99%-99.9%+) solo en planes caros |
| **Producto financiero** | Rendimiento sobre saldos (USDC rewards de Coinbase hasta 3.85%; yield de Blend/DeFindex en Pollar), tarjetas respaldadas por stablecoin, pagos masivos, cobros con QR/link, x402 para agentes |
| **Precio** | Por usuario activo mensual (MAU/MAW), por firma, por operación de wallet, por transacción (bps) o comisión de conversión; plan gratis generoso para atraer desarrolladores |

---

## 3. Proveedores globales

### 3.1 Privy (Stripe)
- **Qué es:** auth + wallets embebidas; Stripe lo anunció como adquisición el 11-jun-2025. Reportaba +75 M de cuentas.
- **Cómo funciona:** el usuario entra con correo, SMS, social o passkey; Privy crea una wallet embebida (EVM, Solana y "todas las cadenas" vía firma cruda). Tiene motor de políticas, quórum de llaves, wallets custodiales opcionales, KYT antifraude, onramps y patrocinio de gas.
- **Stellar:** solo "Tier 2": firma de hash ed25519 con su endpoint de *raw sign*; tú armas y envías la transacción.
- **Precio [oficial]:** Developer gratis 0–499 MAU, 50 K firmas y US$1 M de volumen al mes; Core US$299 (500–2,499 MAU); Scale US$499 (2,500–9,999 MAU); excedente US$2,000 base + US$0.05/MAU sobre 10 K + US$0.01/firma sobre 50 K; Enterprise desde US$0.001/firma.
- **Fortalezas:** la mejor experiencia de login del mercado, UI lista, integración nativa con Bridge (receta oficial "Privy + Bridge + Stripe" que usa direcciones de liquidación y webhooks `liquidation_address.drain`).
- **Huecos:** Stellar de segunda; es caro por MAU a escala; no ofrece rampas MXN propias; el SLA no tiene cifra pública.

### 3.2 Turnkey
- **Qué es:** infraestructura de llaves en enclaves seguros (TEE) a nivel de curva (secp256k1, ed25519), sin depender de soporte por cadena.
- **Precio [oficial]:** Pay as you go: 1 K wallets y 25 firmas gratis, luego **US$0.10/firma**, US$0.20 por transacción difundida, gas patrocinado hasta US$10/mes, 5 políticas. Pro: mínimo US$99/mes, US$0.05/firma, 2 K wallets. Enterprise: desde US$0.0015/firma, 250 políticas, SLA, "Verifiable Cloud" desde US$0.45/vCPU-hora, SMS y plantillas de correo propias.
- **Auth:** passkey, OAuth, correo, API keys.
- **Fortalezas:** seguridad verificable, flexible (cualquier curva), base de otros productos (Pollar usa Turnkey para sus wallets co-firmadas).
- **Huecos:** caro por firma en planes bajos; no trae rampas, KYC ni ledger; Stellar no documentado explícitamente.

### 3.3 Dynamic (Fireblocks)
- **Qué es:** auth multi-cadena + wallets embebidas TSS-MPC; comprado por Fireblocks en oct-2025 (50 M de cuentas; clientes como Kraken, Magic Eden, Ondo).
- **Precio [oficial, ahora en fireblocks.com/dynamic-pricing]:** Growth US$249/mes hasta 5,000 MAU, +US$0.05 por MAU extra; sandbox gratis; Enterprise a medida con SSO, webhooks avanzados, gasless, "Business Accounts" con quórums y Fireblocks Flow para aceptar stablecoins.
- **Fortalezas:** puente directo a custodia institucional (Fireblocks), cumplimiento (TRM, Chainalysis, llaves de cumplimiento propias).
- **Huecos:** Stellar no aparece en su página; gas sin costo solo en EVM y Solana; webhooks solo en Enterprise.

### 3.4 Crossmint
- **Qué es:** "todo en uno": wallets (usuario, servidor/agente, tesorería), onramp/offramp, checkout, cuentas virtuales, orquestación de stablecoins, tarjetas y checkout para agentes de IA.
- **Arquitectura [oficial]:** la wallet es un contrato (ERC-4337 en EVM, PDA en Solana, **Soroban en Stellar**). Capa de control con **firmantes operativos** (passkey, llave de dispositivo en Secure Enclave/Keystore, firmante de servidor, KMS, wallet externa como Freighter) y **métodos de recuperación** (correo, teléfono, servidor, KMS), todos guardados en el conjunto de firmantes en cadena: la wallet sigue funcionando aunque Crossmint desaparezca. En Stellar dicen mejorar costo y experiencia con trustlines.
- **Precio [oficial]:** wallets embebidas y de agente 5,000 MAW gratis y luego **US$0.01/MAW**; rampas y cuentas virtuales por transacción (varía por método y país); checkout para agentes 1,000 gratis y luego US$0.05; tarjetas para agentes 1,000 gratis.
- **Fortalezas:** el único gran proveedor global con SDK Stellar serio (TS `StellarWallet`, Flutter); es la infraestructura detrás de la app de MoneyGram en Colombia.
- **Huecos:** precio de rampas opaco; Stellar parece fuerte en wallets pero no en todos los productos (la página de precios solo nombra Stellar en Tesorería); no tiene rieles mexicanos propios.

### 3.5 thirdweb
- **Precio [oficial]:** Growth US$99, Scale US$499, Pro US$1,499+. Primeras 1,000 MAU gratis y luego US$0.015 → US$0.005 por MAU; 1,000 solicitudes de wallet de servidor y 1,000 tx con gas patrocinado gratis, luego US$1 por mil (más 2.5% sobre el gas en mainnet); **0.3%** por swap del Bridge y por pago x402; webhooks 1,000 gratis y luego US$0.10 por mil; SLA 99% / 99.9% / negociado; límites de 250 / 1,000 / ilimitado solicitudes por segundo; logs de auditoría desde Scale.
- **Fortalezas:** precios públicos y muy detallados (es el mejor ejemplo de "pricing transparente"); SDK amplio (web, móvil, gaming); Engine para servidores.
- **Huecos:** EVM primero; sin Stellar; sin KYC ni rampas fiat locales.

### 3.6 Magic (ahora Payward / Kraken)
- **Qué es:** login sin contraseña + wallets en TEE ("TKMS"); las wallets de servidor usan AWS Nitro con Shamir 2-de-3 y validan un JWT dentro del enclave.
- **Corporativo:** Payward firmó la compra del negocio de wallets el 27-jul-2026; desde el 1-ago-2026 los clientes los atiende Payward Services. Magic Labs pasa a Newton Labs (protocolo de autorización en cadena).
- **Precio [terceros, no confirmado]:** 1,000 wallets gratis, Startup US$99/mes.
- **Lección:** +60 M de wallets y US$10 mil millones en volumen de stablecoins, y aun así terminó vendido: el negocio "solo wallet" se comoditizó; el valor está en la capa de pagos y cumplimiento.

### 3.7 Web3Auth → MetaMask Embedded Wallets
- **Qué es:** MPC con login social; recuperación flexible; ahora marca de MetaMask (Consensys).
- **Precio [terceros]:** gratis hasta 1,000 MAW; Growth ~US$69; Scale ~US$399 por 10,000; excedente ~US$0.05/MAW. Sin confirmar en página oficial.
- **Huecos:** sin rampas ni KYC; Stellar no es foco.

### 3.8 Circle (Wallets, CCTP, Mint, Gateway, CPN)
- **Wallets [oficial]:** tres modelos: controladas por el desarrollador (pagos, tesorería), controladas por el usuario (PIN, correo, social) y modulares (smart wallets con passkey). Gas Station (sponsor de comisiones con tarjeta) y Paymaster (pagar gas en USDC). **Compliance Engine** para filtrar AML/CTF con reglas, allowlists y alertas. Webhooks para operaciones asíncronas.
- **Precio [terceros, nov-2026]:** 1,000 wallets activas gratis; luego US$0.050 → US$0.020 por wallet (todo incluido) o US$0.038 → US$0.012 (solo firma); Gas Station = gas + 5%; reembolso de US$0.01 por wallet con 10+ USDC.
- **Stellar:** Circle Wallets **no lista Stellar**. Pero **CCTP V2 llegó a Stellar en mayo de 2026** (USDC nativo, quema y acuña contra 23 cadenas; transferencia estándar sin comisión de Circle; "Fast Transfer" con comisión en bps; Hooks para ejecución programable). USDC nativo y Circle Mint ya existen en Stellar desde antes.
- **Implicación:** Mongli.mou puede ofrecer "trae USDC de cualquier cadena a Stellar" vía CCTP como función diferenciadora.

### 3.9 Bridge (Stripe)
- **Qué es:** API de orquestación de stablecoins: clientes + KYC/KYB (links hospedados y "endorsements" por riel), cuentas virtuales (fiat → stablecoin), direcciones de liquidación (cripto → fiat o a otra dirección, permanentes), transferencias, wallets custodiadas, tarjetas y emisión de stablecoins propias (con ella MoneyGram lanzó **MGUSD** en Stellar en junio de 2026).
- **Stellar [oficial]:** `payment_rail: "stellar"`; los depósitos requieren memo, y Bridge también devuelve una `memoless_address` (cuenta muxed M…) que mete el memo en la dirección. Muy buena práctica para copiar.
- **MXN / SPEI [oficial]:** cuenta virtual MXN con **CLABE única** por cliente; transferencias con `source.payment_rail = spei` (estado `awaiting_funds`); offramp a cuenta externa MXN, con **validación de que la CLABE existe** (si no, la desactiva); `spei_reference` de hasta 40 caracteres; requiere "SPEI Endorsement"; acceso solo por ventas.
- **Idempotencia [oficial]:** encabezado `Idempotency-Key` obligatorio en todo POST; se respeta 24 h; si el cuerpo cambia → error; reusar la llave después → 422.
- **Otros:** verificación de firma en webhooks, sandbox con "simular aprobación de KYC", comisión del desarrollador (`developer_fee_percent`) con recibo desglosado (developer_fee, exchange_fee, gas_fee).
- **Huecos:** MXN detrás de ventas; enfocado en USD/OUSD/Tempo; restricciones en países de riesgo (reportes de 2026 sobre Venezuela, Afganistán, Bielorrusia); no hay CoDi.

### 3.10 Stripe Crypto Onramp
- **Qué es [oficial]:** widget/componentes embebidos; Stripe es *merchant of record*, absorbe fraude y disputas, hace KYC y sanciones; reusa Link para compras rápidas; un webhook por cada cambio de estado de sesión; API de cotizaciones.
- **Stellar:** vende **XLM y USDC (Stellar)** (no en Nueva York).
- **Huecos:** solo EE. UU. y UE; tarjetas (Apple Pay a pedido); el onramp API sigue en "public preview" con solicitud. **No sirve a México.**

### 3.11 MoonPay
- **Qué es:** rampas por widget y, desde 2026, API headless (solo onramp) y "MoonPay Enterprise" de APIs de stablecoins y cuentas virtuales.
- **Precio [terceros, contradictorio]:** tarjeta ~3.99%–4.5%; banco ~1%–1.99%; el socio puede sumar su comisión (5% o 10% según la fuente).
- **Stellar:** no se pudo confirmar soporte de XLM/USDC-Stellar en fuente primaria.

### 3.12 Sphere (SpherePay)
- **Qué es [oficial]:** API de on/off-ramp: `POST /v2/customer` (KYC/KYB), `/v2/bank-account`, `/v2/wallet`, `/v2/transfer`; "Onramper Accounts" (cuenta virtual fiat → stablecoin) y "Offloader Wallets" (stablecoin → fiat automático). Fiat: USD, EUR, BRL; rieles ACH, wire, SEPA, PIX; cadenas Solana, Ethereum, Polygon, Base, Avalanche, Arbitrum, Tron.
- **México:** su blog anuncia operaciones reguladas MXN/USD en 2026 (fechas contradictorias, ago-sep 2026). **Stellar no aparece.** Precio no publicado (cotizado).

### 3.13 Coinbase Developer Platform (CDP)
- **Qué es:** wallets embebidas y de servidor, onramp/offramp, paymaster, Trade API, facilitador x402.
- **Precio [oficial vía buscador; la página dio 403]:** wallets por operación, **US$0.005** cada una tras 5,000 gratis al mes (creación, firma, difusión y evaluación de políticas cuentan); onramp de USDC sin comisión; recompensas de hasta 3.85% en USDC para desarrolladores de EE. UU.; Trade API 0.15% entre stablecoins.
- **Stellar:** su facilitador x402 soporta Stellar solo en testnet. Las wallets son EVM/Solana.
- **Lección:** cobrar **por operación** es más justo que por MAU para apps con muchos usuarios inactivos.

### 3.14 Alchemy Smart Wallets (Account Kit)
- **Qué es:** SDK de smart accounts (ERC-4337) + Gas Manager + bundler.
- **Precio [terceros/doc]:** cómputo ~US$0.52 por millón de CU; Gas Manager con **8% de cargo administrativo** en pay-as-you-go; sponsor en mainnet requiere fondos precargados.
- **Huecos:** solo EVM; sin fiat ni KYC.

### 3.15 Fireblocks
- **Qué es:** custodia institucional MPC + red de pagos (Fireblocks Network for Payments, sep-2025; reportan >US$100 mil millones mensuales) + Flow + Dynamic.
- **Stellar:** sí (USDC y USDP en Stellar); cobra cada memo de Stellar como una dirección.
- **Precio:** no público; terceros estiman US$10 K–50 K/mes para instituciones medianas.
- **Lección:** el segmento institucional paga mucho; Mongli.mou no debe competir ahí al inicio, pero sí ofrecer "cuentas de empresa con quórum".

---

## 4. Ecosistema Stellar: wallets, apps y piezas de infraestructura

### 4.1 Wallets y apps de consumo (referencias de experiencia, no competidores directos de API)

| App | Qué hace | Qué aprender |
|---|---|---|
| **Freighter** (SDF) | Extensión de navegador; `@stellar/freighter-api` (firmar, agregar tokens Soroban). Un doc de Stellar ya la nombra "Varial (antes Freighter)"; no se pudo confirmar el cambio de marca en otras fuentes. | Mongli.mou debe aceptar wallets externas vía **Stellar Wallets Kit** (`@creit.tech/stellar-wallets-kit`). |
| **LOBSTR** | Wallet no custodial de Stellar y XRPL (v16.1.0, oct-2026), compra de XLM/XRP, swaps, multisig, 2FA, WalletConnect; app aparte "LOBSTR Vault"; desde nov-2025 paga en comercios de Brasil/Colombia con USDC gracias a Abroad. | +1 M de usuarios: la integración con LOBSTR es un canal de distribución. |
| **Beans** | Wallet no custodial, saldos multimoneda con *path payments* (el usuario no ve trustlines), efectivo con MoneyGram, tarjeta, rendimiento; está en el Stellar Disbursement Platform. | Ocultar trustlines y conversiones es lo que el usuario espera. |
| **Decaf** | Wallet no custodial; retiro en efectivo vía MoneyGram (hasta 2,500 USDC diarios, con número de referencia), retiros bancarios a MXN, COP, BRL, ARS. | La experiencia "cash out" con referencia y ID es replicable vía MoneyGram Ramps. |
| **Vibrant (Vesseo)** | USDC en Stellar con fuerte uso en Argentina (93% de usuarios), efectivo en MoneyGram. | La demanda en países con inflación es real; México tiene caso de remesas. |
| **Meru** | Wallet USDC/EURC para freelancers de LatAm; cuenta en EE. UU. (ACH/wire) e IBAN (SEPA); rendimiento vía yUSDC; 13+ países (cifras de la propia empresa). | "Cuentas virtuales en dólares" es una función estrella para LatAm. |
| **Abroad** | Capa de pago que conecta wallets Stellar con PIX (Brasil) y Bre-B/Nequi (Colombia) por QR; "una API" de conversión USDC → moneda local; AML/KYC; próximo: Vietnam, Argentina, Filipinas. | **México no está cubierto**: es nuestro hueco natural (SPEI/CoDi). |

### 4.2 Piezas de infraestructura de Stellar que Mongli.mou debe reutilizar (no reinventar)

| Pieza | Estado y uso |
|---|---|
| **Anchor Platform** | Servidor de referencia para SEP-1, 6, 10, 12, 24, 31 (solo lado receptor), 38 (cotizaciones) y **SEP-45** (autenticación web para cuentas contrato). SEP-24 = flujo hospedado con KYC del ancla; SEP-6 = API programática con KYC por SEP-12. |
| **Smart Account Kit + contratos OpenZeppelin Smart Accounts** | Sucesor de passkey-kit (este último es "demo, sin auditar"). Passkeys posibles desde Protocolo 21 (curva secp256r1). |
| **OpenZeppelin Relayer / Stellar Channels** | Reemplazo oficial de **Launchtube (descontinuado, repo archivado)**: envío de transacciones, fee-bump, cuentas canal y números de secuencia. Licencia AGPL-3.0 para el relayer autoalojado; Channels es servicio gestionado. No reemplaza el indexado (rol que tenía Mercury). |
| **Stellar Disbursement Platform (SDP)** | Pagos masivos de código abierto; crea wallets de passkey por receptor ("Embedded Wallets"), usa SEP-45 dentro de SEP-24, SMS por Twilio/SNS y correo por SES. |
| **Meridian Pay (referencia)** | Wallet con passkeys + multicall + distribuidor Merkle + wallet-backend que hace fee-bump con cuentas canal + indexado con GraphQL y WebSocket. Direcciones deterministas usando el correo como *salt* para prefondear. Todo abierto. |
| **MoneyGram Ramps** | Efectivo ↔ USDC en Stellar; SEP-10 + allowlist de llaves; 5–950 USDC por depósito, 5–2,500 USDC por retiro; retiros en 174 países. Ahora también en Solana. |
| **Etherfuse** | API de onramp/offramp/swap; en Stellar crea trustlines automáticamente si pasas `walletAddress` en la cotización; MXN y CETES (stablebonds); sandbox `api.sand.etherfuse.com`; recomienda **no fijar emisores** en código porque cambian entre sandbox y producción. Custodia de Anchorage desde jun-2026. |
| **x402 en Stellar** | Facilitador "Built on Stellar" sobre OpenZeppelin Relayer: `/verify`, `/settle`, `/supported`; cualquier token SEP-41, USDC por defecto; absorbe comisiones. El receptor G… necesita trustline de USDC. |
| **CCTP V2** | USDC nativo entre Stellar y 23 cadenas (mayo 2026). |

### 4.3 Competidores directos en Stellar (infra para desarrolladores)

| | **Pollar** | **Accesly** |
|---|---|---|
| Qué es | Capa "del onboarding al pago" para apps de consumo; Stellar, Solana y Polygon | Wallets no custodiales con login social/correo para Stellar |
| Auth | Social, OAuth, correo OTP, wallets externas (Wallets Kit), Privy, Accesly | Correo+contraseña (Cognito SRP), Google, passkeys |
| Custodia | Gestionada (G-address custodiada), co-firmada (Turnkey) y autocustodia; recuperación con passkey | Llave ed25519 generada en el dispositivo, Shamir 2-de-3 (un fragmento cifrado con PRF de WebAuthn), smart account en Stellar |
| Comisiones | Patrocinio por cadena; créditos prepagados | "Fee abstraction" sin detalle |
| Rampas / KYC | Órdenes de rampa (proveedor + swap + bridge), KYC con Didit | KYC vía Etherfuse (`kyc.start()`), sin rampas propias |
| Dev | `@pollar/core`, `/react`, `/react-native`, Server API v3, webhooks firmados, llaves publicables/secretas Test/Live, MCP Gateway, dashboard completo, tarjetas, swaps, rendimiento (Blend, DeFindex) | `@accesly/core`, `/react`; x402 en ejemplo; dashboard no documentado |
| Madurez | Release 0.12.0, Apache-2.0; docs con versiones desfasadas | v0.1.0; recuperación por correo es un *stub* (circuito ZK pendiente); solo entorno `dev` |
| Huecos | Sin México/SPEI/CoDi documentado; precios no publicados; mezcla 3 cadenas (menos foco) | Sin rampas, sin ledger, sin pricing; producción pendiente |

---

## 5. Tabla comparativa general

Leyenda: ✅ sí, documentado · ◐ parcial / solo en plan alto / solo por terceros · ❌ no · ? no confirmado

| Proveedor | Correo/OTP | Passkeys | Social | Wallet embebida | Stellar | KYC/KYB | Rampas fiat | MXN/SPEI | Webhooks | Idempotencia doc. | Sandbox | Políticas | Gas sponsor | Precio base |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Privy (Stripe) | ✅ | ✅ | ✅ | ✅ MPC | ◐ raw sign | ◐ vía Bridge | ◐ onramps | ◐ vía Bridge | ✅ | ? | ✅ | ✅ | ✅ | 0–499 MAU gratis; US$299/US$499 |
| Turnkey | ✅ | ✅ | ✅ | ✅ TEE | ◐ ed25519 | ❌ | ❌ | ❌ | ? | ? | ✅ | ✅ (5–250) | ✅ (tope) | 25 firmas gratis; US$0.10/firma |
| Dynamic (Fireblocks) | ✅ | ? | ✅ | ✅ TSS | ❌ | ◐ | ◐ Flow | ❌ | ◐ Enterprise | ? | ✅ | ✅ | ◐ EVM/Sol | US$249/mes ≤5 K MAU |
| Crossmint | ✅ | ✅ | ✅ | ✅ smart | ✅ Soroban | ✅ progresivo | ✅ | ? | ✅ | ? | ✅ | ✅ | ✅ | 5 K MAW gratis; US$0.01/MAW |
| thirdweb | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ◐ | ❌ | ✅ | ? | ✅ | ✅ | ✅ | US$99–1,499 + uso |
| Magic (Payward) | ✅ | ? | ✅ | ✅ TEE | ? | ❌ | ❌ | ❌ | ? | ? | ✅ | ◐ Newton | ? | terceros: 1 K gratis, US$99 |
| MetaMask EW (Web3Auth) | ✅ | ✅ | ✅ | ✅ MPC | ? | ❌ | ❌ | ❌ | ? | ? | ✅ | ❌ | ◐ | terceros: 1 K gratis, ~US$69 |
| Circle | ✅ | ✅ modular | ✅ | ✅ | ❌ wallets / ✅ USDC+CCTP | ❌ | ◐ Mint (empresas) | ❌ | ✅ | ✅ (idempotencyKey) | ✅ | ✅ Compliance Engine | ✅ +5% | 1 K gratis; US$0.05→0.02 |
| Bridge (Stripe) | — | — | — | ✅ custodial | ✅ memo + M-address | ✅ links + endorsements | ✅ | ✅ CLABE virtual (ventas) | ✅ firmados | ✅ 24 h | ✅ | ◐ | — | por transacción (no público) |
| Stripe Onramp | ◐ Link | — | — | ❌ | ✅ XLM/USDC | ✅ (MoR) | ✅ tarjeta | ❌ (US/UE) | ✅ | ✅ (Stripe) | ✅ | — | — | comisión por compra |
| MoonPay | — | — | — | ❌ | ? | ✅ | ✅ | ? | ✅ | ? | ✅ | — | — | ~1%–4.5% (terceros) |
| Sphere | — | — | — | ◐ | ❌ | ✅ | ✅ | ◐ anunciado 2026 | ? | ? | ? | — | — | cotizado |
| Coinbase CDP | ✅ | ✅ | ✅ | ✅ | ◐ x402 testnet | ◐ | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | 5 K ops gratis; US$0.005/op |
| Alchemy | ✅ | ✅ | ✅ | ✅ smart | ❌ | ❌ | ❌ | ❌ | ✅ | ? | ✅ | ✅ | ✅ +8% | ~US$0.52/M CU |
| Fireblocks | — | — | — | ✅ custodial MPC | ✅ | ◐ | ◐ red | ? | ✅ | ✅ | ✅ | ✅ quórum | ✅ | ~US$10–50 K/mes (terceros) |
| Pollar | ✅ | ✅ recup. | ✅ | ✅ 3 modelos | ✅ | ✅ Didit | ◐ órdenes | ? | ✅ firmados | ? | ✅ Test/Live | ◐ reglas Soroban | ✅ | no público |
| Accesly | ✅ | ✅ | ✅ Google | ✅ Shamir | ✅ | ◐ Etherfuse | ❌ | ◐ vía Etherfuse | ? | ? | ◐ dev | ◐ límites | ◐ | no público |
| **Mongli.mou (meta)** | ✅ | ✅ | ✅ | ✅ smart + custodia opcional | ✅ nativo | ✅ progresivo | ✅ | ✅ **SPEI + CoDi** | ✅ firmados + reintentos + replay | ✅ 24 h + constraint en BD | ✅ simuladores | ✅ | ✅ | gratis generoso + por operación |

---

## 6. Precios y límites: patrones que conviene copiar o evitar

- **Modelos vistos:** por MAU (Privy, Dynamic, MetaMask), por wallet activa (Crossmint US$0.01, Circle US$0.05→0.02), por firma (Turnkey US$0.10 → US$0.0015), por operación (Coinbase US$0.005), por suscripción + uso (thirdweb), por bps en rampas/swaps (thirdweb 0.3%, Bridge `developer_fee_percent`, MoonPay 1%–4.5%), recargo sobre gas patrocinado (Circle +5%, thirdweb +2.5%, Alchemy +8%).
- **Planes gratis de referencia:** Crossmint 5,000 MAW; Coinbase 5,000 operaciones; Privy 499 MAU + 50 K firmas + US$1 M de volumen; thirdweb y Circle 1,000.
- **SLA público:** solo thirdweb da cifra (99% Growth, 99.9% Scale). Los demás dicen "premium" sin número. **Publicar SLA y página de estado desde la beta es un diferenciador barato.**
- **Límites de tasa:** thirdweb 250 / 1,000 / ilimitado RPS. Bridge no publica página de rate limits. Recomendación: publicar límites por llave y por endpoint, con encabezados `RateLimit-*`.
- **Idempotencia:** el estándar es Bridge/Stripe: encabezado `Idempotency-Key`, 24 h, error si cambia el cuerpo.

---

## 7. Lo que falta en el mercado (huecos para Mongli.mou)

1. **México sobre Stellar.** Bridge (MXN detrás de ventas, enfocado en Tempo/OUSD), Sphere (MXN anunciado, sin Stellar), Abroad (Brasil/Colombia), Etherfuse (proveedor, no plataforma). Nadie ofrece **CLABE virtual + CoDi + USDC/XLM en Stellar + API abierta para desarrolladores pequeños**.
2. **Un "Stripe de Stellar" que empaquete las piezas oficiales.** Anchor Platform, SDP, Relayer/Channels, Smart Account Kit, Wallets Kit, MoneyGram Ramps, x402 y CCTP están en repos separados; cada equipo reimplementa SEP-10/24, fee-bump, trustlines e indexado.
3. **Ledger interno y conciliación como producto.** Ningún proveedor de wallets vende un libro mayor de doble partida con conciliación banco ↔ cadena ↔ base de datos. Es lo que más duele cuando se mezclan SPEI y Stellar.
4. **Validaciones en base de datos visibles.** Todos prometen idempotencia, pero nadie la expone como garantía auditable (restricciones únicas, máquina de estados, bitácora inmutable).
5. **Precio y SLA transparentes para LatAm,** en pesos y en español, con sandbox sin llamar a ventas.
6. **Verificación de correo/teléfono como API independiente** (OTP para cualquier flujo, no solo login), algo que hoy se compra aparte (Twilio, Resend, etc.).

---

## 8. Funciones IMPRESCINDIBLES para Mongli.mou (beta en testnet → requisito para un Instaward)

**Identidad y wallets**
1. Login con correo + OTP y passkey (WebAuthn); Google como social mínimo; "trae tu propio JWT".
2. Smart account Soroban por usuario con **Smart Account Kit + contratos OpenZeppelin**, firmante passkey y recuperación (correo/servidor); dirección determinista para prefondear (patrón Meridian Pay).
3. Soporte de wallets externas con Stellar Wallets Kit (Freighter, LOBSTR, xBull, Albedo).
4. Patrocinio de comisiones con **OpenZeppelin Relayer/Channels** (fee-bump + cuentas canal) y presupuesto por app; creación automática de trustlines (USDC, MXN-token, CETES) sin que el usuario las vea.

**Dinero**
5. Onramp MXN → USDC/XLM y offramp USDC → MXN: CoDi (cobro con QR/push, ya probado en KioPay con la API de pey) y SPEI; proveedor de liquidez y KYC vía **Etherfuse** al inicio (MXN, CETES, trustlines automáticas).
6. Cotizaciones con vencimiento (estilo SEP-38) y desglose de comisiones (red, cambio, desarrollador), como el recibo de Bridge.
7. Envíos USDC/XLM entre usuarios, cobros por link/QR, historial con indexado propio (no hacer *polling* a Horizon).
8. Efectivo vía **MoneyGram Ramps** (SEP-10 + allowlist) como segunda rampa.

**Cumplimiento**
9. KYC progresivo (nivel 0: correo; nivel 1: identidad; nivel 2: comprobante) con proveedor enchufable (Etherfuse, Didit u otro) y límites por nivel.
10. Listas de sanciones y reglas AML básicas (montos, velocidad, allowlist/blocklist) registradas en bitácora.

**Desarrollador**
11. API REST con OpenAPI 3.1, llaves publicables/secretas, modos **Test (testnet) y Live (mainnet)** con el mismo código.
12. **Idempotencia obligatoria** en todo POST (`Idempotency-Key`, 24 h, hash del cuerpo, 409/422 en conflicto), respaldada por restricción única en la base de datos.
13. **Webhooks firmados** (HMAC con marca de tiempo), reintentos con backoff, cola de eventos fallidos y botón "reenviar"; manejo de eventos duplicados, tardíos y dobles pagos (lógica ya resuelta en `kiopay/lib/cobros/core.js`).
14. Sandbox con simuladores: "aprobar KYC", "simular depósito SPEI/CoDi", "simular pago doble", "simular webhook tardío".
15. SDK TypeScript (`@moni/core`, `@moni/react`) y componentes de UI listos (login, depósito, retiro, pagar).
16. Dashboard: usuarios, wallets, transacciones, rampas, KYC, webhooks (entregas y reintentos), llaves y bitácora de auditoría.
17. Límites de tasa publicados y página de estado.

**Datos y validaciones (nuestra promesa central)**
18. **Ledger interno de doble partida** (cada movimiento = débitos = créditos; saldos derivados, nunca editados a mano).
19. Máquina de estados por operación (`created → awaiting_funds → funds_received → submitted → confirmed | failed | refunded`) con transiciones validadas en la base (CHECK/triggers), montos en centavos enteros y moneda explícita.
20. Conciliación automática diaria: banco/SPEI ↔ ledger ↔ cadena Stellar, con reporte de diferencias.

## 9. Funciones DIFERENCIADORAS (lo que nos hace "el mejor")

1. **"Ten tu propio Mongli" (multi-tenant / marca blanca):** cada cliente crea su app en el dashboard, elige nombre, colores, dominio, activos y límites, y obtiene su propia wallet, rampas y KYC sin escribir backend. Equivalente a "Ecosystem Wallets" de thirdweb, pero con dinero fiat incluido.
2. **CLABE virtual por usuario sobre Stellar** (como Bridge, pero abierta en sandbox): depósito SPEI → acuña/entrega USDC o token MXN a la smart account automáticamente.
3. **Dirección muxed (M…) por cliente** para depósitos sin memo, copiando la `memoless_address` de Bridge: resuelve el error número uno en Stellar (olvidar el memo).
4. **API de verificación independiente:** `POST /verify/email` y `/verify/phone` (OTP), `/verify/clabe` (existe y a nombre de quién, como hace Bridge), `/verify/rfc|curp` (formato y dígito verificador), `/verify/stellar-address` (existe, tiene trustline, es contrato o cuenta), usable fuera del login.
5. **Ledger y conciliación como producto vendible** (`/ledger/accounts`, `/ledger/entries`, `/reconciliation/reports`) con exportación CSV/CFDI-friendly para contadores mexicanos.
6. **Garantías auditables:** una página pública "Cómo garantizamos que nunca se cobra dos veces" que muestre las restricciones de la base, la máquina de estados y pruebas automatizadas (KioPay ya tiene 13 pruebas de casos duplicado/tardío/doble pago).
7. **Ahorro en CETES** vía Etherfuse (rendimiento en pesos) y en USDC vía Blend/DeFindex, expuesto como `/earn` con una sola llamada.
8. **Pagos para agentes de IA (x402)** con el facilitador de Stellar + servidor MCP para que un agente cree wallets, cotice y pague con llaves de alcance limitado.
9. **CCTP V2 de entrada:** "trae tu USDC de Base, Solana o Ethereum a Stellar" en una llamada.
10. **Pagos masivos** (nómina, remesas, incentivos) apoyados en el Stellar Disbursement Platform, con distribución Merkle para drops grandes.
11. **Precios en pesos y transparentes:** plan gratis de 5,000 wallets activas (igualar a Crossmint) y cobro por operación (modelo Coinbase), más bps en rampas; SLA publicado desde la beta.
12. **Español primero:** docs, errores de API (`code` + `mensaje`), dashboard y soporte en español de México, con inglés como segundo idioma.
13. **Recuperación sin semilla y sin custodio único:** passkey + correo + servidor de recuperación como firmantes en cadena (modelo Crossmint), para que el usuario siga controlando su dinero aunque Mongli.mou desaparezca, argumento fuerte ante el SCF.

---

## 10. Implicaciones para Mongli.mou (acciones concretas)

1. **No construir criptografía de llaves propia.** Usar Smart Account Kit + contratos de OpenZeppelin (auditados) para la wallet y, si se necesita custodia de servidor, KMS de AWS/GCP. Esto acorta la beta y suma credibilidad ante el SCF.
2. **Reutilizar las piezas oficiales de Stellar y decirlo en la propuesta:** Relayer/Channels (comisiones), Anchor Platform (SEP-10/24/38/45), SDP (pagos masivos), Wallets Kit (wallets externas). El SCF valora construir sobre el stack del ecosistema; nuestro valor es empaquetarlo con DX, ledger, validaciones y México.
3. **Llevar el núcleo de cobros de KioPay a Mongli.mou** como módulo `payments-core`: ingesta idempotente de webhooks, pagos tardíos, dobles pagos a devolución, montos en centavos. Ya está probado (60/60 pruebas en KioPay); hay que generalizarlo de "pey/CoDi" a "cualquier proveedor" (pey, Etherfuse, MoneyGram).
4. **Diseñar la base de datos primero** (Postgres/Supabase): tablas `tenants`, `api_keys` (hash, nunca texto plano), `users`, `wallets`, `ledger_accounts`, `ledger_entries` (CHECK de suma cero por transacción), `operations` (máquina de estados con CHECK de transiciones), `idempotency_keys` (UNIQUE por tenant+llave, hash del cuerpo, expira 24 h), `webhook_endpoints`, `webhook_deliveries`, `kyc_profiles`, `audit_log` (solo inserción). Row Level Security por tenant.
5. **Beta en testnet con tres flujos de demostración** para el Instaward: (a) login con correo/passkey → smart account con comisiones patrocinadas; (b) depósito CoDi simulado → USDC en Stellar testnet con ledger cuadrado; (c) retiro USDC → MXN (simulado) con webhook firmado y conciliación. Mostrar el dashboard y los webhooks en vivo.
6. **Plan de mainnet después del award:** contratos con Etherfuse (MXN/CETES) y MoneyGram (efectivo), revisión legal (en México, operar fondos de terceros puede requerir figura regulada, p. ej. IFPE o alianza con una entidad regulada; validar con abogado antes de producción), auditoría de contratos y prueba de carga del relayer.
7. **Medir lo que miden los grandes:** wallets activas, operaciones, volumen de rampas, tasa de éxito de webhooks, tiempo de conciliación. Publicarlo en el dashboard y en la propuesta del SCF.
8. **Mensaje de posicionamiento:** "Privy + Bridge para Stellar, hecho en México": login, wallet, pesos, USDC, KYC, ledger y webhooks en una sola API, con garantías de que el dinero cuadra.
9. **Vigilar a Pollar** (el competidor más completo en Stellar): diferenciarse por México (SPEI/CoDi/CETES), ledger y conciliación, validaciones en base de datos y marca blanca; considerar compatibilidad (un adaptador Mongli.mou para Pollar o Wallets Kit) en vez de competir en todo.

---

## 11. Fuentes

**Proveedores globales**
- Privy, precios: https://www.privy.io/pricing
- Privy, adquisición por Stripe: https://blog.privy.io/blog/announcing-our-acquisition-by-stripe · https://www.theblock.co/news/deals/2025-06-11-payment-giant-stripe-to-buy-crypto-wallet-firm-privy-report-357803
- Privy, Tier 2 (firma cruda, ejemplo Stellar): https://docs.privy.io/recipes/use-tier-2.md
- Privy + Bridge + Stripe: https://docs.privy.io/recipes/stablecoin-payments-bridge-stripe
- Turnkey, precios: https://www.turnkey.com/pricing
- Dynamic, precios (Fireblocks): https://www.fireblocks.com/dynamic-pricing
- Fireblocks compra Dynamic: https://www.theblock.co/news/deals/2025-10-23-fireblocks-crypto-authentication-dynamic-web3-375939
- Crossmint, precios: https://www.crossmint.com/pricing
- Crossmint, arquitectura: https://docs.crossmint.com/wallets/architecture
- Crossmint, StellarWallet: https://docs.crossmint.com/sdk-reference/wallets/typescript/classes/StellarWallet.md
- thirdweb, precios: https://thirdweb.com/pricing
- Magic, venta a Payward: https://www.theblock.co/news/business/2026-07-27-kraken-parent-payward-acquires-magic-labs-embedded-wallet-business-409705 · https://www.payward.com/press-release/payward-to-acquire-magic-labs-wallet-infrastructure
- Magic, arquitectura de wallets de servidor: https://docs.magic.link/server-wallets/core-api/architecture
- Magic, precios (terceros): https://markaicode.com/pricing/magic-link-pricing/
- MetaMask Embedded Wallets: https://docs.metamask.io/embedded-wallets · precios (terceros): https://markaicode.com/pricing/metamask-embedded-wallets-pricing/
- Circle Wallets: https://developers.circle.com/wallets · precios (terceros): https://markaicode.com/pricing/circle-wallets-pricing/
- Circle 2025 en revisión: https://www.circle.com/executiveinsights/circle-2025-year-in-review
- CCTP en Stellar: https://ethnews.com/circles-cctp-goes-live-on-stellar-linking-23-chains/ · https://www.banklesstimes.com/articles/2026/05/20/circle-deploys-cctp-on-stellar-to-power-seamless-native-usdc-transfers/ · https://www.crossmint.com/announcement/cctp-stellar
- Bridge, docs: https://apidocs.bridge.xyz/ · índice: https://apidocs.bridge.xyz/llms.txt
- Bridge, cadenas y memos de Stellar: https://apidocs.bridge.xyz/get-started/guides/move-money/supported-blockchains.md
- Bridge, MXN/SPEI: https://apidocs.bridge.xyz/get-started/guides/move-money/mxn-spei-integration-guide.md
- Bridge, idempotencia: https://apidocs.bridge.xyz/api-reference/introduction/idempotence.md
- Bridge, direcciones de liquidación: https://apidocs.bridge.xyz/docs/liquidation-address
- Bridge, restricciones 2026: https://www.pymnts.com/cryptocurrency/2026/stripes-stablecoin-expansion-faces-sanctions-scrutiny/
- Stripe Onramp embebido: https://docs.stripe.com/crypto/onramp/embedded-overview · Quotes API: https://docs.stripe.com/crypto/quotes-api
- Stripe Stablecoin Financial Accounts: https://stripe.com/au/blog/introducing-stablecoin-financial-accounts
- MoonPay: https://www.moonpay.com/business/onramp · comparativas (terceros): https://apidog.com/blog/best-fiat-on-ramp-off-ramp-api/
- Sphere: https://docs.spherepay.co/ · https://spherepay.co/blog/sphere-launches-regulated-operations-in-mexico-for-us-mexico-cross-border-payments
- Coinbase CDP: https://www.coinbase.com/developer-platform/pricing · https://www.coinbase.com/developer-platform/discover/launches/embedded-wallets-ga
- Alchemy: https://www.alchemy.com/docs/reference/pricing-plans.md · https://alchemy.com/docs/reference/gas-manager-coverage-api-pricing
- Fireblocks Network for Payments: https://fireblocks.com/blog/the-fireblocks-network-for-payments-is-here · https://support.fireblocks.io/hc/en-us/articles/27232014108572-Plans-Billing-and-Payments

**Stellar**
- Freighter / wallets: https://developers.stellar.org/docs/build/guides/freighter · https://developers.stellar.org/docs/tools/developer-tools/wallets
- Smart wallets (guía, Relayer, Smart Account Kit): https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- OpenZeppelin Relayer: https://developers.stellar.org/docs/tools/openzeppelin-relayer
- Launchtube (archivado): https://github.com/stellar/launchtube
- Passkey Kit (legado): https://github.com/kalepail/passkey-kit
- Anchor Platform: https://developers.stellar.org/docs/platforms/anchor-platform · SEP guide: https://developers.stellar.org/docs/platforms/anchor-platform/sep-guide
- Stellar Disbursement Platform: https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/admin-guide/embedded-wallets · https://github.com/stellar/stellar-disbursement-platform-backend
- Meridian Pay: https://stellar.org/blog/ecosystem/building-meridian-pay-smart-wallet-on-stellar
- x402 en Stellar: https://stellar.org/blog/foundation-news/x402-on-stellar · https://developers.stellar.org/docs/build/agentic-payments/x402/built-on-stellar · https://docs.openzeppelin.com/relayer/guides/stellar-x402-facilitator-guide
- MoneyGram Ramps: https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps · https://developers.stellar.org/docs/tools/ramps/moneygram · https://stellar.org/press/moneygram-and-stellar-extend-partnership-to-scale-real-world-stablecoin-utility-globally
- Etherfuse: https://docs.etherfuse.com/overview · https://docs.etherfuse.com/price-feeds · https://etherfuse.com/articles/tokenized-by-etherfuse-moved-on-stellar-held-by-anchorage
- Beans: https://stellar.org/blog/ecosystem/bulk-disbursements-with-beans-app-and-boss-money · https://communityfund.stellar.org/project/beans-app
- Decaf: https://stellar.org/case-studies/decaf · https://intercom.help/decaf/en/articles/9950081-withdraw-to-cash · https://partners.circle.com/partner/decaf
- Vibrant: https://stellar.org/case-studies/vibrant · https://stellar.org/press/stellar-based-vibrant-wallet-surges-driven-by-adoption-in-high-inflation-countries
- Meru: https://communityfund.stellar.org/project/meru-xma · https://www.alchemy.com/dapps/meru
- Abroad: https://abroad-website.pages.dev/ · https://partners.circle.com/partner/abroad
- LOBSTR: https://apps.apple.com/app/id1404357892 · https://www.alchemy.com/dapps/lobstr-wallet
- Pollar: https://docs.pollar.xyz/docs · https://github.com/pollar-xyz/pollar · https://github.com/pollar-xyz/pollar/pull/84
- Accesly: https://github.com/Accesly/SDKAccesly · https://github.com/Accesly/SmartContracts · https://accesly-landing.vercel.app/

**Interno**
- KioPay, integración de cobros (idempotencia, pagos tardíos y dobles): /Users/alfa/Documents/personal/kiopay/docs/INTEGRACION-COBROS.md
