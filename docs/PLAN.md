# Mongli.mou: plan maestro

> Versión 1 · 4 de diciembre de 2026 · Nombre de trabajo: **Mongli.mou** ("ya tienes tu propio Mongli").
> Base: los 8 reportes de `docs/investigacion/` (01 a 08). Cada dato importante trae su reporte de origen entre corchetes, por ejemplo **[05]**.
> Convenciones: **✅ confirmado** en fuente primaria o consulta en vivo · **⚠️ sin confirmar** · **(hipótesis)** = propuesta nuestra que falta validar.
> Este documento es un plan. **Nada de Mongli.mou existe todavía en producción.** Todo lo que se dice de Mongli.mou en presente es la meta de diseño.

---

## 0. Nombres dictados, corregidos

| Lo que se dictó | Nombre real | Qué es | Fuente |
|---|---|---|---|
| "Access li" | **Accesly** (accesly.xyz, `@accesly/core`) | SDK de wallets no custodiales en Stellar, equipo mexicano | [01] ✅ |
| "Polar con 2 L" | **Pollar** (pollar.xyz, `@pollar/*`) | Onboarding, wallets y rampas LATAM en Stellar, Solana y Polygon. Equipo boliviano. **No tiene relación con Avalanche** | [02] ✅ |
| "Herfus / éter Fuse" | **Etherfuse** | Bonos soberanos tokenizados (CETES) y rampa MXN por SPEI en Stellar | [05] ✅ |
| "Instaword Ti" | **Instawards** del Stellar Community Fund (SCF) | Becas de US$1K–5K (tope US$15K) por sprints de 30 días, solo vía un capítulo de Embajadores | [04] ✅ |
| "Minnette" | **Mainnet** | La red pública de Stellar | — |
| "Stellar reinbet" | **No existe con ese nombre.** Lo más probable: **Rabet** (wallet, ~55 %) o **Stellar Wave** (programa de Drips, ~25 %) | Ver §4 | [03] ⚠️ |
| "Mongli.mou" | Nombre de trabajo | **Ojo:** `.mou` no es un dominio de nivel superior que exista; hay que elegir un dominio real (por ejemplo `.mx`, `.xyz` o `.dev`) y revisar que la marca y el scope de npm estén libres ⚠️ | — |

---

## 1. Resumen ejecutivo

**Mongli.mou es la infraestructura de dinero en pesos mexicanos sobre Stellar, como API.**

1. Una sola API (estilo Stripe) con la que cualquier app o empresa obtiene su propio "Mongli": cobros en pesos (CoDi/SPEI), rampas MXN ↔ USDC/XLM, wallets con passkey sin frase semilla, pagos y dispersiones, verificación (correo, teléfono, CLABE, RFC, CURP) y KYC por niveles.
2. Debajo usamos piezas oficiales y probadas: la red Stellar, Etherfuse (rampa MXN regulada), OpenZeppelin (smart accounts y relayer), Anchor Platform (estándares SEP) y el núcleo de cobros de **KioPay** (CoDi vía Pey, 60/60 pruebas pasando).
3. Lo que nos distingue es que **el dinero siempre cuadra y se puede comprobar**: ledger de doble partida en Postgres, idempotencia obligatoria, máquinas de estado y validaciones dentro de la base de datos, conciliación diaria banco ↔ ledger ↔ cadena y webhooks estándar con reintentos.
4. Somos el **anchor SEP de pesos** que hoy no existe: cualquier wallet de Stellar (Varial/Freighter, LOBSTR, incluso Pollar) podría usar nuestras rampas MXN sin código a la medida.
5. Ruta: demo y landing ya → beta en testnet → Instawards por el capítulo Stellar México → Build Award del SCF (Integration Track) → mainnet con Etherfuse como contraparte regulada.

**Propuesta de valor "tu propio Mongli":** "Conecta una API y tu app ya cobra en pesos, guarda dólares digitales y paga en segundos. Sin bancos que integrar, sin frase semilla, sin XLM y con la garantía de que nunca se cobra dos veces."

---

## 2. Qué existe hoy

### 2.1 Accesly [01]

| Tema | Qué tiene | Estado real |
|---|---|---|
| Producto | SDK (`@accesly/core` 1.28 y `@accesly/react` 2.18) + backend AWS (Cognito, Lambda, DynamoDB, KMS) + 12 contratos Soroban sobre OpenZeppelin v0.7.1 | ✅ código público |
| Llaves | Ed25519 generada en el dispositivo y partida con Shamir 2-de-3 (dispositivo con passkey PRF, base de datos y recuperación). 8 pruebas "no custodia" bloquean el CI | ✅ es su mayor fortaleza |
| Contratos | Smart account por usuario, límites de gasto, session keys, yield CETES/Blend, recuperación ZK por correo y timelock de 48 h | Mainnet desde 5-jul-2026 como **"beta solo-tester"**, **sin timelock, sin ZK, sin yield** ✅ |
| API | ~50 endpoints REST (simular → firmar en cliente → enviar). **Servidor a servidor: solo 3 endpoints** | ✅ |
| Rampas y KYC | MXN ↔ USDC solo con Etherfuse; alta de CLABE | ✅ (un solo proveedor) |
| Extras | x402 con topes on-chain (oct-2026; primer pago 2.6–6 XLM en testnet). Terminal NFC de transporte "Ruta 9" (4 pasajes en mainnet; **custodial** en ese flujo) | ✅ código; ⚠️ x402 no publicado en npm |
| Negocio | Sandbox gratis (100 wallets), Builder por uso **sin precios publicados**, Enterprise | ✅ |
| Financiamiento | SCF #40: pidió US$100K, **no otorgado** ✅. Sus PRs mencionan "Instaward #2 y #3" | ⚠️ no confirmado en fuentes de Stellar |
| Tracción | ~14–15K descargas npm en 2026 (~500 al mes ahora), 0 estrellas. **Seyf y Thalos migraron a Pollar** | ✅ |
| Huecos | `dashboard.accesly.xyz` no resuelve DNS, docs "en construcción", API en URL cruda de AWS, CI roto jul–oct, auditoría solo con IA (Almanax), sin ledger, una sola rampa, cuenta G "puente" por usuario (más transacciones y fallas) | ✅ |

> Nota de consistencia: el reporte [07] describe a Accesly como "v0.1.0, sin rampas". Eso corresponde al paquete viejo `accesly`. El reporte [01] leyó el código actual y es el que usamos.

### 2.2 Pollar [02]

| Tema | Qué tiene | Estado real |
|---|---|---|
| Producto | SDK (`@pollar/core`, react, react-native; v0.12), dashboard, **Server API v3 de ~70 endpoints**, Apache-2.0 | ✅ en producción desde jul-2026 |
| Wallets | Login Google/GitHub/correo; en Live todas son de **Turnkey** (co-firmadas 2-de-2 o autocustodia 1-de-1); smart wallet C con passkey; adaptadores (Privy, Stellar Wallets Kit, **Accesly**) | ✅ |
| Activación diferida | La cuenta Stellar se crea cuando el backend la activa (por ejemplo, tras KYC). Su ejemplo: ahorra ~14,000 XLM por 10,000 registros | ✅ |
| Rampas (su pieza más fuerte) | Órdenes con pasos (proveedor → swap → bridge CCTP), planificador de rutas, fallas con `resolutionOwner`. Proveedores: Abroad, Anclap, Stereum, Etherfuse | ✅ |
| México | El modelo acepta MXN/SPEI (sale en un ejemplo de su documentación), pero el pitch cubre Bolivia, Brasil y Argentina. **Sin CoDi, sin efectivo. No es anchor SEP** | ⚠️ MXN en Live sin confirmar |
| Seguridad | DPoP, reglas del servidor antes de firmar, servicios de llaves aislados, transacciones 5 años, logs 12 meses | ✅ |
| Dev y agentes | Standard Webhooks (solo `ramp.order.updated`); **webhooks on-chain "próximamente"**; gateway MCP con permisos; `llms.txt` | ✅ |
| Negocio | Créditos (100 = 1 USD) recargables en USDC/USDT; **precios no públicos**; paso a Live **aprobado a mano** | ✅ |
| Financiamiento | SCF #42 (wallets, US$72K): no otorgado. **SCF #45 (orquestador de rampas y KYC): US$89,500** ✅ | ✅ |
| Tracción | `@pollar/core` ~20K descargas en el último mes (incluye CI y bots), ~12 estrellas | ✅ |

### 2.3 Etherfuse [05]

| Tema | Qué tiene | Estado real |
|---|---|---|
| Producto | Stablebonds (CETES, USTRY, TESOURO, GILTS, EUROB), rampas fiat ↔ token, FX USD↔MXN 24/7, wallets embebidas (solo Stellar), servidor MCP de documentación | ✅ |
| Relación con Stellar | La SDF invirtió en su semilla (jul-2024); ganó *Innovation* en los i³ Awards 2025; es la rampa MXN de referencia del DevRel de la SDF en CDMX 2026; Anchorage custodia sus CETES | ✅ |
| Datos en vivo (5-dic-2026 UTC) | CETES = 1.195149 MXN/token, ~57 M MXN de valor neto, ~34.7 M tokens en Stellar | ✅ consulta a su API |
| Peso on-chain | **MXNe casi no existe en Stellar** (146 unidades en 7 cuentas). MEX cerró el 16-nov-2026. Lo viable hoy: **MEXe** (principal de CETES, MXN↔MEXe a 0 bps) o CETES | ✅ Horizon |
| API v2 | Clientes → cuentas de pago (CLABE o wallet) → cotización de 2 min → orden idempotente (`created → funded → claimable → completed`). Webhooks HMAC sobre JSON canónico, **solo 3 intentos y sin ID de evento**. v1 se apaga el 17-ene-2027 | ✅ |
| Sandbox | **Real en testnet** (`api.sand.etherfuse.com`), autoservicio, tope de 500 MXN por cotización, `fiat_received` simula el SPEI, persona fija de KYC | ✅ |
| Comisiones | Entrar a Stablebond 0 bps, salir 5 bps; FX MXN↔USD 20 bps (< 5 MDD/mes); **partner fee de 0 a 500 bps** que Etherfuse paga cada mes al socio | ✅ (tramos > 5 MDD solo por la SDF) |
| Huecos | **No es anchor SEP** (sin SEP-6/24/31/38); sin efectivo ("coming soon"); sin rampa directa a XLM; licencia en México sin verificar | ⚠️ licencia |

### 2.4 La red Stellar hoy (verificado en vivo el 4-dic-2026) [06]

| Tema | Estado |
|---|---|
| Versión | **Protocol 30 "Bell"** en mainnet y testnet (Core 30.0.0, Horizon/RPC 30.0.1) ✅ |
| Rendimiento y costo | Ledger cada **~5 s**; comisión mínima **100 stroops (0.00001 XLM)**; reserva base **0.5 XLM** (cuenta mínima 1 XLM); hasta **2,000 tx Soroban por ledger** ✅ |
| Lo nuevo 2025-2026 | P23 ejecución paralela + eventos unificados (CAP-67); P25–P26 criptografía ZK; P26 el SAC crea trustlines y una transferencia de XLM puede crear la cuenta; P27 delegación de firmas; P28 upgrades atómicos; P30 direcciones muxed de contrato `W…`, firmas poscuánticas ML-DSA ✅ |
| Datos | **Horizon "cerca del fin de vida"** (sin fecha). RPC guarda ~7 días. **El SDF no hospeda RPC de mainnet**: hace falta proveedor o nodo propio ✅ |
| Patrocinio de comisiones | **Launchtube retirado (mar-2026)**. Reemplazos: OpenZeppelin Relayer v1.10 (autohospedable) y Stellar Channels (administrado por OZ) ✅. Mainnet y precios de Channels ⚠️ |
| Smart wallets | Smart Account Kit v0.11 + OZ `stellar-accounts` v0.8 + passkeys. **Sin auditoría de punta a punta** (v0.7 de OZ sí auditada) ✅ |
| Wallets externas | Freighter ahora es **Varial** (oct-2026). Stellar Wallets Kit v2.8 integra Varial, Rabet, xBull, LOBSTR, Albedo, Ledger, etc. ✅ |
| SEPs clave | 1, 10/45, 12, 6, 24, 31, 38; nuevos: **SEP-59** (dar una CLABE/SPEI a una wallet: nuestro caso exacto), SEP-61 (trustlines con 0–1 firmas), SEP-60, SEP-53 (final) ✅ |
| Plataformas del SDF | **Anchor Platform 5.0.1** (SEP-1/6/10/12/24/31/38/45). **Stellar Disbursement Platform 7.1.0** (pagos masivos, wallets con passkey, auditoría append-only) ✅ |
| Stablecoins | USDC (7 decimales en Stellar; **CCTP V2 desde 19-may-2026, 23 cadenas**), EURC, USDT0, MGUSD; CETES/MEXe de Etherfuse ✅ |
| Oráculos | Reflector (gratis, 5 min), RedStone (incluye CETES), Chainlink Data Feeds (desde oct-2026). **MXN en Reflector** ⚠️ |
| Agentes de IA | x402 y MPP funcionan en Stellar (facilitador sobre OZ Relayer) ✅ |

### 2.5 Avalanche y el resto del mercado (lecciones) [02][07]

- **AvaCloud:** límites por "compute units" con peso por endpoint y webhooks con reintentos documentados (~45 h). **Builder Console:** onboarding sin código. **Rain:** módulos sueltos ("money-in, store, spend, money-out"). **Kite:** wallets de agente con límites de gasto. Todos premian el **uso real medible** (Retro9000).
- **Consolidación global:** Stripe compró Bridge y Privy; Fireblocks compró Dynamic; Payward compró Magic. **El negocio de "solo wallet" se comoditizó; el valor está en pagos y cumplimiento.**
- **Stellar es ciudadano de segunda** en casi todos (Privy solo firma cruda; Circle Wallets no lo lista). Crossmint es la excepción.
- **Bridge ya tiene MXN por SPEI** con CLABE virtual, pero solo por ventas, enfocado en USD y sin CoDi. **Nadie ofrece CLABE + CoDi + USDC/XLM en Stellar en una API abierta con sandbox.**

---

## 3. Análisis de brechas

### 3.1 Qué falta y cómo lo cubrimos

| # | Hueco | ¿Quién lo tiene hoy? | Cómo lo cubre Mongli.mou |
|---|---|---|---|
| 1 | **Rampa MXN estándar (anchor SEP)** que cualquier wallet pueda usar | Nadie: Etherfuse, Pollar y Accesly no exponen SEP-6/24/38 [05][02] | Anchor Platform del SDF delante de Etherfuse + nuestro business server. SEP-1/10/45/12/6/24/38 y **SEP-59 (CLABE por wallet)** |
| 2 | **CoDi** (cobro QR/push de Banxico) liquidado hacia Stellar | Nadie | Núcleo de cobros de KioPay (Pey) como producto "Mongli Cobros" |
| 3 | **Ledger de doble partida expuesto al desarrollador** | Nadie: Accesly usa DynamoDB; Pollar no lo documenta [01][02][08] | Ledger en Postgres que rechaza asientos descuadrados, ediciones y saldos negativos; `GET /v1/ledger/*` |
| 4 | **Conciliación** fiat ↔ ledger ↔ cadena | Nadie la vende como producto [07] | Conciliación de tres vías diaria y por hora; las cuentas puente deben quedar en cero |
| 5 | **Webhooks on-chain** firmados con reintentos | Pollar: "próximamente"; Etherfuse: 3 intentos y sin ID [02][05] | Indexador propio sobre eventos CAP-67 + Standard Webhooks, ~3 días de reintentos, replay y `moni listen` |
| 6 | **Verificación como API suelta** (correo, teléfono, CLABE, RFC, CURP, dirección Stellar) | Nadie: Pollar solo bloquea correos desechables; Accesly usa OTP solo para recuperar [01][02] | "Mongli Verify", usable sin wallet |
| 7 | **API de servidor completa** | Accesly: 3 endpoints; Pollar: ~70 pero sin cobros (Pollar Pay "próximamente") [01][02] | Pagos, links de pago, cobros, payouts, rampas, ledger y eventos, con OpenAPI pública |
| 8 | **Precios públicos y SLA** | Ni Accesly ni Pollar publican precios; en el mercado solo thirdweb publica SLA [07] | Tabla de precios en pesos, SLA y página de estado desde la beta |
| 9 | **Paso a producción sin esperar** | Pollar lo aprueba a mano; Accesly sigue en "beta solo-tester" [01][02] | Mismo código, cambias `mm_test_` por `mm_live_` al cumplir un checklist automático (en mainnet, con revisión de cumplimiento) |
| 10 | **Timelock y auditoría humana** | Accesly no desplegó su timelock y solo auditó con IA [01] | Timelock en mainnet desde el día 1 y auditoría por Audit Bank del SCF |
| 11 | **RPC de mainnet + historia larga** | El SDF no lo hospeda; RPC guarda 7 días [06] | 2 proveedores RPC con failover + backfill desde Galexie, incluido en la API |
| 12 | **Oráculo MXN** | No confirmado en feeds públicos [06] | Feed propio (Banxico FIX + cotización del proveedor) firmado, SEP-40 (fase de crecimiento) |
| 13 | **Efectivo en México** | Etherfuse "coming soon"; MoneyGram sin cobertura MX confirmada [05] | Honestidad: "próximamente". Se explora MoneyGram Ramps cuando haya confirmación |

### 3.2 "Más rápido, más conciso y con validaciones en la base", en concreto

| Promesa | Cómo se mide | Meta (hipótesis) |
|---|---|---|
| **Más rápido de integrar** | Tiempo de un desarrollador nuevo hasta su primer on-ramp en testnet | < 15 minutos con el quickstart |
| **Más rápido en operación** | p95 de la API · webhook entregado · retraso del observador de la cadena | < 300 ms · < 10 s · < 1 min [08] |
| **Más conciso** | Una sola llamada `POST /v1/onramps` crea la orden, patrocina la cuenta y entrega fondos. Accesly necesita simular, firmar y enviar más 3 transacciones de cuenta puente [01] | 1 llamada + 1 webhook |
| **Más conciso en superficie** | Endpoints de la beta | ~15 endpoints con un mismo modelo de recursos |
| **Validaciones en la base** | Invariantes probadas con pgTAP en CI | 0 asientos descuadrados, 0 transiciones ilegales, 0 fugas entre tenants |

### 3.3 Posicionamiento frente a la competencia

- **No competimos en "otro SDK de wallets".** El SCF #42 rechazó justo eso a Pollar y el mercado global ya se consolidó [02][04][07]. Integramos wallets (Smart Account Kit, Stellar Wallets Kit) en lugar de inventarlas.
- **Somos la capa de pesos y de comercios sobre Stellar.** Pollar puede ser **canal**, no rival: le ofrecemos ser su proveedor MXN vía nuestro anchor SEP [02].
- **Mensaje:** "Accesly es una wallet embebida; Pollar es onboarding y rampas para LATAM; Mongli.mou es la infraestructura completa de dinero en pesos, con wallets incluidas y con garantías de que todo cuadra."

---

## 4. "Stellar reinbet": qué es y cómo lo usamos [03][04]

**No existe ningún programa, producto ni herramienta de Stellar llamado "reinbet"** (ni "Reinvent", "Rainbow", "Rebate", "Rewards", "Rainmaker" o "Raise"). Se buscó en stellar.org, developers.stellar.org, el SCF, los reportes trimestrales del SDF y prensa. Todo lo de abajo es inferencia por sonido y contexto.

| Candidato | Qué es | Confianza | Cómo lo usamos |
|---|---|---|---|
| **Rabet** | Wallet de Stellar open source (extensión + móvil) que inyecta `window.rabet` (`connect`, `sign`, `signMessage`…). Última versión 1.8.0 (dic-2025), GPL-3.0 | **~55 %** | Vía **Stellar Wallets Kit** (no a mano), como opción "trae tu wallet" para usuarios cripto. **No sirve para Soroban moderno** (no tiene `signAuthEntry`). No copiar su código (GPL) |
| **Stellar Wave** (Drips) | Programa mensual pagado por el SDF: los mantenedores etiquetan issues y contribuidores externos los resuelven y cobran en USDC. >US$400K repartidos, Wave 11 en nov-2026 | **~25 %** | Abrir repos públicos (SDKs, CLI, ejemplos, docs, plugins) y meterlos a Wave desde la beta. El núcleo (rampas, KYC, conciliación, antifraude) se queda privado. Sus métricas sirven de evidencia para el SCF |
| Rain | Tarjetas Visa respaldadas por stablecoins, con Stellar desde may-2025 | ~10 % | Fase de crecimiento (tarjetas), comparando con Reap. México no confirmado ⚠️ |
| Rise In | Hackatones y bootcamps de Stellar | ~5 % | Canal de difusión |
| "Stellar Ramps" | Marca oficial de los estándares SEP para rampas | Menor (sonido lejano) | Ya está en el plan: somos un anchor SEP |

**Acción inmediata:** preguntarle a la persona del equipo una sola frase: *"¿La wallet Rabet o el programa Stellar Wave de Drips?"*. Mientras tanto hacemos las dos cosas, porque cuestan poco.

---

## 5. Catálogo de productos y APIs

Convenciones de la API (hipótesis de diseño, basadas en Stripe, Bridge y Standard Webhooks) [07][08]:
- Base: `https://api.<dominio>/v1` (dominio por definir). JSON, montos como **string decimal** (`"125.50"`), nunca `number`.
- Llaves: `mm_test_sk_…` (testnet) y `mm_live_sk_…` (mainnet); restringidas `mm_*_rk_…` con permisos; publicables `mm_*_pk_…` solo para el widget.
- `Idempotency-Key` **obligatoria** en todo POST que mueva dinero (24 h; 422 si se reusa con otro cuerpo; 409 si está en curso).
- Errores RFC 9457 con `code` estable y `mensaje` en español.
- IDs con prefijo legible: `cus_`, `wal_`, `pay_`, `onr_`, `ofr_`, `chg_`, `evt_`.

**Estado en el código (5-dic-2026, beta en testnet, sin base de datos):**
- ✅ Montos como string decimal en `POST /api/v1/payments` y `POST /api/v1/claims` (`"12.50"`, hasta 7 decimales; un `number` responde 400 `invalid_amount`). La rampa de prueba todavía recibe `amountMxn` como número.
- ✅ `Idempotency-Key` obligatoria en los POST que mueven dinero de prueba (`/payments`, `/claims`): 400 si falta, 200 + `Idempotent-Replayed: true` en un reintento, 422 `idempotency_mismatch` con otro cuerpo y 409 `idempotency_in_progress` si sigue en curso. Sin base: la llave se convierte con HMAC (secreto del servidor + app) en una marca de 32 bytes que va en el memo hash de la transacción de testnet, y la misma transacción crea una cuenta marcador de 1 XLM (llave derivada con HMAC del secreto y la marca). Antes de enviar basta con `GET /accounts/{marcador}`: O(1), sin ventana y sin que el spam entrante a la cuenta caliente lo bloquee; si dos envíos compiten, la red rechaza el segundo (`op_already_exists`). Límites de envíos que se revisan sin gastar antes de validar y se gastan al firmar, intentos por app e IP (`429 attempts_limited`) y tope de 16 movimientos en curso (`503 movements_busy`); los límites viven en la memoria de cada instancia. La rampa (`simulate-deposit`) sigue con su idempotencia por memo de la orden.
- ✅ IDs con prefijo: `pay_<hash>` y `clm_<hash>` (el hash de la transacción; `GET` los reconstruye desde Horizon), `onr_test_…`, `app_…`, `msg_…`.
- ⏳ Errores: el cuerpo real es `{ error: { code, message } }` con `code` estable y mensaje en español; todavía no es RFC 9457 (`application/problem+json`).
- ⏳ Llaves: hoy son `sk_test_…`/`pk_test_…` sin estado (HMAC, 30 días); los prefijos `mm_*` y las llaves restringidas llegan con la base.
- ⏳ Destinos `C…` (wallets con passkey) y `M…` en pagos, `memo` propio, registro de URLs de webhooks y reintentos de ~3 días para `payment.completed` y `claim.created`: siguiente fase. Hoy `webhookUrl` va en el cuerpo y esos dos eventos se intentan 3 veces después de responder; los `ramp.order.*` ya se guardan y se reintentan por ~3 días.

| # | Producto | Para qué | Endpoints de ejemplo | Fase |
|---|---|---|---|---|
| 1 | **Mongli Verify** | Verificar correo y teléfono con OTP; validar CLABE (dígito verificador), RFC, CURP y direcciones Stellar (existe, es G/C/M, tiene trustline) | `POST /v1/verifications/email` · `POST /v1/verifications/{id}/confirm` · `POST /v1/lookups/clabe` · `POST /v1/lookups/stellar_address` | Beta |
| 2 | **Mongli Customers + Auth** | Alta de usuarios finales; login con correo OTP, passkey o Google; SEP-10/SEP-45 para wallets externas | `POST /v1/customers` · `GET /v1/customers/{id}` · `POST /v1/auth/sep10/challenge` | Beta |
| 3 | **Mongli Wallets** | Smart account Soroban (OZ) por usuario con firmante passkey; activación diferida; políticas (límite diario, lista de contratos permitidos); dirección muxed `M…`/`W…` para depósitos sin memo | `POST /v1/wallets` · `POST /v1/wallets/{id}/activate` · `GET /v1/wallets/{id}/balances` · `PUT /v1/wallets/{id}/policies` | Beta |
| 4 | **Mongli Gas** | Patrocinio de comisiones y reservas con presupuesto por cliente, alertas y cobro a costo + margen | `GET /v1/gas/budget` · `PUT /v1/gas/budget` | Beta |
| 5 | **Mongli Pagos** | Envíos USDC/XLM entre wallets; pago a un correo con *claimable balance* ("te mandé dinero, reclámalo"); links de pago | `POST /v1/payments` · `GET /v1/payments/{id}` · `POST /v1/claims` · `POST /v1/payment_links` | **En testnet (5-dic-2026):** `POST/GET /api/v1/payments` y `/claims` desde la cuenta caliente a cuentas G…, topes de 100 XLM/USDC. Falta: origen = wallet del cliente, destino C…/M…/correo, links (Beta+) |
| 6 | **Mongli Cobros (CoDi)** | Cobro en pesos con QR o push CoDi (KioPay/Pey); confirmado solo por webhook firmado o consulta al proveedor | `POST /v1/charges` (`method: "codi_qr"`) · `GET /v1/charges/{id}` | Beta (demo controlada); real en mainnet solo para comercio |
| 7 | **Mongli Ramp** | On/off-ramp MXN ↔ USDC/CETES/MEXe vía Etherfuse; MXN → XLM con *path payment* y tope de slippage; cotización firme con vencimiento y recibo desglosado (red, cambio, desarrollador) | `POST /v1/ramp_quotes` · `POST /v1/onramps` · `POST /v1/offramps` · `GET /v1/onramps/{id}` | Beta (sandbox Etherfuse) |
| 8 | **Mongli Anchor (SEP)** | Nuestras rampas expuestas con estándares para cualquier wallet de Stellar | `/.well-known/stellar.toml` · `POST /sep24/transactions/deposit/interactive` · `POST /sep38/quote` · SEP-59 (CLABE por wallet) | Beta+ |
| 9 | **Mongli Payouts** | Pagos masivos (nómina, incentivos, remesas) desde CSV o API, inspirado en la Stellar Disbursement Platform | `POST /v1/payouts` · `POST /v1/payout_batches` | Build Award |
| 10 | **Mongli Ledger + Conciliación** | Ledger de doble partida y reportes de conciliación consultables; exportación CSV para contadores | `GET /v1/ledger/accounts` · `GET /v1/ledger/transactions` · `GET /v1/reconciliation/reports` | Beta (lectura) |
| 11 | **Mongli Webhooks + Data** | Eventos firmados (Standard Webhooks), reintentos ~3 días, replay, vigilancia de direcciones on-chain | `POST /v1/webhook_endpoints` · `GET /v1/events` · `POST /v1/events/{id}/resend` · `POST /v1/watches` | Beta |
| 12 | **Mongli KYC** | KYC por niveles (0 correo · 1 identidad · 2 comprobante) con límites por nivel; reutiliza el KYC del proveedor (Etherfuse/Sumsub) | `POST /v1/kyc_sessions` · `GET /v1/customers/{id}/kyc` | Beta (sandbox) |
| 13 | **Mongli Agents** | Llaves de agente con aprobación humana para montos altos; servidor MCP; facilitador x402 para cobrar APIs por llamada | `POST /v1/api_keys` (`is_agent: true`) · `POST /v1/approvals/{id}/approve` · MCP `/mcp` | Beta+ |
| 14 | **Mongli Earn** | Saldos ociosos en CETES/MEXe (Etherfuse) | `POST /v1/earn/positions` | Mainnet |
| 15 | **Dashboard** | Usuarios, wallets, rampas, KYC, entregas de webhooks, llaves, bitácora de auditoría, marca blanca ("tu propio Mongli") | — | Beta |
| 16 | **SDKs, CLI y Sandbox** | SDK TS (`@moni/core`, `@moni/react` con widget de rampa; nombre de scope por confirmar), luego Python y Go; CLI `moni listen`; botones "Simular SPEI", "Aprobar KYC", "Simular pago doble"; montos mágicos | `POST /v1/test_helpers/onramps/{id}/simulate_spei` | Beta |

### 5.1 Ejemplo de flujo (on-ramp en testnet)

```http
POST /v1/ramp_quotes
Authorization: Bearer mm_test_sk_...
Idempotency-Key: 7f3c...
{ "direction": "on", "source": { "currency": "MXN", "amount": "500.00" },
  "destination": { "asset": "USDC", "wallet": "wal_01J..." } }
→ 201 { "id": "rq_...", "rate": "...", "fees": { "network": "0", "fx": "...", "developer": "..." }, "expires_at": "..." }

POST /v1/onramps   { "quote": "rq_...", "customer": "cus_..." }
→ 201 { "id": "onr_...", "status": "awaiting_funds",
        "funding": { "rail": "spei", "clabe": "...", "reference": "..." } }

webhook  onramp.funds_received  →  onramp.completed  (con tx hash de Stellar)
```

---

## 6. Arquitectura técnica

### 6.1 Vista general [08]

```
 Apps de desarrolladores ── SDK / widget / llaves mm_test_ | mm_live_
          │ HTTPS + Idempotency-Key                    ▲ webhooks firmados
          ▼                                            │
 Vercel: Next.js (landing + dashboard)        Fly.io workers:
         Hono API /v1 (una función catch-all)   chain-observer (RPC getEvents + cursor)
         /v1/inbound/pey · /v1/inbound/etherfuse tx-submitter → OpenZeppelin Relayer
          │ rol api_service (RLS)                webhook-dispatcher (pgmq, reintentos)
          ▼                                      recon (fiat ↔ ledger ↔ cadena)
 Supabase Postgres: ledger, órdenes, eventos,    signer-service (único con kms:Sign)
   idempotencia, auditoría, pgmq, pg_cron, Vault
          ▲                    ▲                          │
   Pey (CoDi, KioPay)   Etherfuse (SPEI ↔ USDC/CETES)   Stellar RPC ×2 · AWS KMS Ed25519
                        Anchor Platform (SEP) ─────────── wallets del ecosistema
```

**Stack:** monorepo pnpm + Turborepo (`apps/web`, `apps/api`, `apps/workers`, `packages/db`, `packages/core`, `packages/sdk`). Next.js en Vercel (leer `node_modules/next/dist/docs/` antes de programar). Hono + zod-openapi. Supabase Postgres (pgmq, pg_cron, Vault, RLS). Upstash Redis para límites. OpenZeppelin Relayer. OpenTelemetry + Sentry. Pruebas: Vitest, fast-check, **pgTAP**, Stellar Quickstart local, testnet y sandbox de Etherfuse.

**Construir vs reutilizar [06]:**

| Reutilizamos | Construimos |
|---|---|
| Red Stellar, SAC (USDC/XLM/CETES), OZ `stellar-accounts` + Smart Account Kit, OZ Relayer/Channels, Anchor Platform, Stellar Wallets Kit, Etherfuse, x402, Reflector/RedStone | API multi-tenant, ledger y conciliación, indexador + webhooks, business server MXN (CoDi + Etherfuse + SEP-38/59), Mongli Verify, KYC por niveles, dashboard, SDKs, presupuesto de gas por cliente |
| **De otro proyecto propio (privado):** validaciones (CLABE 3-7-1, montos, metadata), núcleo de ingesta de avisos de pago (duplicados, tardíos, dobles pagos), `CHECK` en Supabase, huella WebAuthn amarrada al pago exacto, modo demo sin llaves | Generalizar el núcleo de ingesta a `ingestProviderEvent(provider, event)` |

### 6.2 Modelo de datos [08]

Todas las tablas de negocio llevan `tenant_id`, `mode ('test'|'live')`, `created_at`, `updated_at`.

| Dominio | Tablas |
|---|---|
| Acceso | `tenants`, `tenant_members`, `api_keys` (solo hash), `api_key_access_policies` |
| Clientes y KYC | `customers`, `email_verifications`, `kyc_profiles` (referencias y estado; la PII va al proveedor o cifrada), `kyc_checks`, `limits` |
| Cuentas | `bank_accounts` (CLABE), `wallets` (G/C/M, `custody_mode`), `assets` (**lista blanca** de `CODE:ISSUER` por red, llenada desde `stellar.toml` y la API de Etherfuse) |
| Ledger | `ledger_accounts`, `ledger_transactions`, `ledger_entries`, `ledger_account_balances_daily` |
| Dinero en movimiento | `payments`, `charges`, `ramp_quotes`, `ramp_orders`, `fiat_movements` (clave de rastreo), `refunds`, `payouts` |
| Cadena | `chain_transactions`, `chain_events`, `chain_cursors`, `channel_accounts` |
| Integración | `idempotency_keys`, `events` (outbox), `webhook_endpoints`, `webhook_deliveries`, `inbound_webhooks` |
| Control | `status_transitions`, `status_history`, `audit_log` (cadena de hashes), `recon_runs`, `recon_exceptions`, `risk_decisions`, `screening_results` |

**Reglas que impone la base (no solo el código):**

| Riesgo | Defensa en Postgres |
|---|---|
| Monto cero o negativo; decimales de más | `bigint` en unidad mínima (centavos para MXN, stroops de 7 decimales para Stellar) con `CHECK (amount > 0)` |
| Asiento que no cuadra | *Constraint trigger* diferido: por transacción y por activo, débitos = créditos |
| Editar historia | Triggers que impiden `UPDATE/DELETE` en asientos + `REVOKE`; correcciones solo con reversa |
| Saldo negativo | `UPDATE … WHERE posted_balance + delta >= 0` y `CHECK` (salvo cuentas puente) |
| Interbloqueos | Bloqueo de cuentas en orden determinista (`ORDER BY id FOR UPDATE`) |
| Salto ilegal de estado | Tabla `status_transitions` + trigger `enforce_transition()` + `status_history` append-only |
| Cobro doble | `UNIQUE(tenant_id, mode, idempotency_key)`; `UNIQUE(provider, external_event_id)`; `UNIQUE(clave_rastreo, fecha, banco)`; `UNIQUE(hash)`; `UPDATE` condicional por estado |
| CLABE o dirección inválida | Dominios `clabe` (dígito verificador 3-7-1, el mismo de KioPay) y `stellar_*_address`; checksum con StrKey en la API |
| Activo falso (hay muchos `MXN` dudosos en Horizon [05]) | FK obligatoria a `assets` (lista blanca por red) |
| Fuga entre clientes o mezcla test/live | RLS restrictiva por `tenant_id` y `mode` con rol `api_service` **sin** `BYPASSRLS` (nunca `service_role`); FKs compuestas `(id, mode)` |
| Cotización vencida o límite excedido | `CHECK (expires_at > created_at)`; `check_limits()` dentro de la misma transacción |

```sql
-- Extracto (detalle completo en investigacion/08 §6–§10)
create domain clabe as text check (is_valid_clabe(value));          -- pesos 3,7,1
create domain stellar_any_address as text
  check (value ~ '^(G[A-Z2-7]{55}|C[A-Z2-7]{55}|M[A-Z2-7]{68})$');
create table ledger_entries (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references ledger_transactions(id),
  account_id uuid not null references ledger_accounts(id),
  direction text not null check (direction in ('debit','credit')),
  amount bigint not null check (amount > 0),
  asset_id uuid not null references assets(id)
);
```

**Plan de cuentas mínimo:** `provider:pey:bank`, `provider:etherfuse:mxn`, `treasury:stellar:<activo>`, `customer:<id>:available|reserved`, `clearing:onramp|offramp|chain_inflight` (**deben volver a cero**), `revenue:fees`, `expense:network_fees`, `suspense:unmatched`. En modo no custodial el saldo del usuario vive en su smart account; el ledger solo registra lo que pasa por nosotros.

### 6.3 Máquinas de estado

```
On-ramp:  created → awaiting_funds → funds_received → (risk_review) → converting → sending_onchain → completed
          ramas: expired · rejected · refund_pending → refunded · failed_onchain → reintento
Off-ramp: created → awaiting_deposit → deposit_received → payout_pending → paid_out → completed
          ramas: expired · refund_pending → refunded · payout_failed → refund_pending
```

- El estado del proveedor (Etherfuse `created/funded/claimable/completed`, SEP-24 `pending_*`) se guarda en `provider_status` y **nunca** se usa como nuestro estado.
- Casos de KioPay que ya están resueltos: **pago tardío** (`expired → funds_received`), **pago menor** (a `suspense` y devolución), **doble pago** (a devolución).
- En la cadena: toda transacción lleva `timeBounds.maxTime`; solo se reconstruye si ya venció **y** `getTransaction(hash)` dice `NOT_FOUND`. Stellar no tiene reorganizaciones: una confirmación basta.

### 6.4 Seguridad y custodia

| Modo de custodia | Para quién | Cómo |
|---|---|---|
| **No custodial** (por omisión) | Apps de consumo | Smart account OZ por usuario, firmante passkey (secp256r1) + recuperación, políticas en el contrato. Mongli.mou nunca tiene la llave |
| **Co-firmado** (opcional) | Fintechs que quieren recuperación asistida | Turnkey 2-de-2 o 2-de-3; nuestro firmante solo firma si pasan las políticas |
| **Custodial** | Tesorería propia y B2B | Cuentas G con **AWS KMS Ed25519** (desde nov-2025) en un `signer-service` aislado que vuelve a decodificar el XDR y valida destino, monto, activo y `maxTime` antes de firmar |

- Llaves de API guardadas como `HMAC(pepper, llave)`, mostradas una sola vez, con rotación de 7 días de gracia y prefijos detectables por escáneres de secretos.
- Sesiones del SDK con DPoP (patrón de Pollar). Huella WebAuthn amarrada al pago exacto para off-ramps (patrón de KioPay).
- Webhooks salientes por un proxy de egreso anti-SSRF. Entrantes: firma verificada sobre el body crudo (Pey) o JSON canónico (Etherfuse), guardar, responder rápido y **confirmar con GET antes de mover dinero**.
- `audit_log` en cadena de hashes, con la raíz **anclada a diario en Stellar** (prueba pública de que no se reescribió la historia).
- Pruebas de "no custodia" en el CI (la buena idea de Accesly). Timelock de upgrades desde el primer despliegue en mainnet. Modelo de amenazas **STRIDE** y plan de monitoreo (los exige el tranche 2 del SCF desde ago-2026).
- Límites de uso: 100 rps en live y 25 en test por llave (hipótesis); *fail-closed* en escrituras de dinero si Redis falla.
- Upgrades de protocolo cada ~2 meses: CI contra futurenet/testnet y checklist por versión. **Script de re-siembra** de testnet (los reinicios borran todo).

---

## 7. Hoja de ruta

Semana 1 = 7 de diciembre de 2026. Las fechas del SCF son estimaciones: **la ronda #47 no tiene fecha publicada** [04].

| Fase | Semanas (fechas aprox.) | Qué se entrega | Hitos medibles |
|---|---|---|---|
| **0 · Demo y landing** | S1–S2 (7–20 dic 2026) | Landing con animaciones y demo navegable **con datos simulados**; repo con este plan; contacto con el capítulo | Landing publicada · Interest Form del SCF enviado (Integration Track) · inscripción al capítulo Stellar México · pregunta "Rabet o Wave" contestada · lista de abogados fintech |
| **1 · Beta en testnet** | S3–S10 (21 dic 2026 – 14 feb 2027) | `packages/db` (ledger, idempotencia, estados, RLS, auditoría) con pgTAP; API v1 (~15 endpoints); wallets con passkey (Smart Account Kit); Relayer en testnet; adaptador Etherfuse v2 sandbox (**no v1, que muere el 17-ene-2027**); webhooks salientes; SDK TS; dashboard; sandbox con simuladores | 100 % de invariantes pgTAP en verde · on-ramp MXN→USDC punta a punta en testnet < 2 min · quickstart < 15 min · p95 API < 300 ms · página de estado viva |
| **2 · Instawards** | Instaward 1: ~S7–S11 (ene–feb 2027). Instaward 2: ~S12–S16 (mar 2027) | Ver §7.1 | Ver §7.1 |
| **3 · Build Award (SCF, Integration Track)** | Envío en la primera ronda de 2027 que nos inviten (#47 o #48); 5–7 semanas hasta el primer pago | Solicitud completa (§7.2); tranches MVP → testnet → mainnet, máximo 90 días entre cada uno | Award aceptado (10 %) · tranche 1 (20 %) · tranche 2 con STRIDE (30 %) · tranche 3 con métrica on-chain (40 %) |
| **4 · Mainnet** | ~S20–S32 (abr–jul 2027), después del tranche 2 | Opinión legal; KYB real con Etherfuse producción y partner fee; 2 proveedores RPC; KMS; auditoría (Audit Bank); Mongli Anchor SEP-24/38 en mainnet; límites bajos al inicio | Primer on-ramp real en mainnet · métrica comprometida (ejemplo: US$50K de volumen acumulado en 60 días, modesto y sin volumen inflado) · 0 descuadres en conciliación |
| **5 · Crecimiento** | H2 2027 | Payouts masivos, Mongli Earn (CETES/MEXe), Koywe/Bitso como segunda fuente de liquidez, efectivo (MoneyGram si México califica), tarjetas (Rain o Reap), oráculo MXN, SDK Python/Go, integración como proveedor MXN de Pollar | Growth Hack del SCF · clientes de pago · volumen mensual creciente |

### 7.1 Instawards: cómo pedirlos y qué entregar [04]

**Cómo se piden:** solo a través del capítulo **Stellar México** (Chapter Lead: Fernanda Tello). Requisito: **participación activa** (meetups, office hours, demos), no basta con estar en el Discord. Se define con el Chapter Lead un sprint de 30 días; el SDF responde en 3–5 días hábiles; KYC en stellar.org/bd-kyc antes de cobrar; pago en XLM (convertir a USDC al recibir).

| | Instaward 1 (US$3–5K) | Instaward 2 (US$5K) |
|---|---|---|
| Nombre | "Mongli Ramp API en testnet" | "Validaciones, KYC por niveles y conciliación" |
| Entregables | `POST /v1/ramp_quotes` + `/v1/onramps` (MXN → USDC/CETES vía Etherfuse sandbox) · webhook firmado · SDK TS en npm · ledger con pgTAP · demo pública | Mongli Verify (correo, CLABE, RFC, CURP) · KYC niveles 0–2 con límites en la base · conciliación tres vías · **STRIDE + plan de monitoreo** · fachada SEP-24/38 inicial |
| Criterio de éxito verificable | **3 apps externas** con on-ramp punta a punta en testnet; transacciones visibles en Stellar Expert; 0 asientos descuadrados | Reporte de conciliación diario en cero; una wallet externa deposita vía SEP-24 en testnet |
| Evidencia | Repo público (SDK, ejemplos), video de 2 min, hashes de testnet | Documento STRIDE, dashboard de conciliación, métricas públicas |

**Cómo presentarla:** una frase de valor arriba ("Rampas MXN ↔ USDC en Stellar con CoDi/SPEI y garantías en la base de datos"), alcance cerrado de 30 días, entregables numerados con su criterio, monto proporcional, nombre del Chapter Lead. Mostrar que reutilizamos piezas del ecosistema (Etherfuse, OZ, Anchor Platform).

### 7.2 Build Award: puntos clave de la solicitud [04]

- **Track:** Integration (se lleva la mayor parte del dinero: US$2.76M de US$4.04M en #45). Piezas de la lista oficial: Etherfuse, Anchor Platform, Stellar Wallets Kit, SDP; opcional Koywe.
- **Monto (hipótesis):** US$90–120K (el promedio de 2025 fue ~US$93K; inflar es motivo de rechazo).
- **Tracción:** se vale fuera de la cadena: métricas de cobros de KioPay y de la beta, contribuidores de Stellar Wave.
- **Obligatorio:** arquitectura completa con diagrama, por qué Stellar es central (SEPs, CAP-33, fee-bump, Soroban), plan para abrir contratos y SDK (Apache-2.0 o MIT), presupuesto por entregable solo de desarrollo, **declaración de uso de IA**, video del equipo, experiencia verificable en Rust/Soroban.
- **Evitar:** documentación que parezca generada sin revisión (causa frecuente de votos "No"); usar el logo del SDF o decir "Backed by SDF" (solo "Built on Stellar" con el aviso oficial).
- **Preguntar al SCF** si México tiene condición de jurisdicción (limitar a testnet) ⚠️.

---

## 8. Riesgos y mitigaciones

| Tipo | Riesgo | Mitigación |
|---|---|---|
| Regulatorio | Recibir pesos de terceros y entregar cripto es **actividad vulnerable** (LFPIORPI art. 17 fr. XVI): avisos desde 210 UMA (~24,635 MXN) y datos tipo *travel rule* desde 30-nov-2026, guardados 10 años [05] | Etherfuse como contraparte regulada; Mongli.mou como capa de software. Registrar originador/beneficiario por orden desde la beta. **Opinión de abogado fintech antes de mainnet** |
| Regulatorio | Ley Fintech / Circular 4/2019: no guardar pesos de terceros sin ser IFPE o banco [05][07] | No custodial por omisión; nunca saldo MXN propio de clientes; socio regulado |
| Regulatorio | Banxico puede retener 24 h los SPEI a clientes de proveedores de activos virtuales ⚠️ vigencia [05] | Confirmar con abogado y Etherfuse; mostrar tiempos reales en el recibo |
| Regulatorio | Licencia de Etherfuse en México no verificada ⚠️; términos de Pey para compras de cripto ⚠️ [05] | Preguntar por escrito a ambos antes de mainnet |
| Regulatorio | **Modo B** (cobro CoDi real + liquidación en testnet) cobra pesos reales por tokens sin valor [05] | Solo demo controlada: montos de $0.01–$10, etiqueta "Prueba", devolución manual, jamás en mainnet |
| Regulatorio | SCF: juego prohibido; condición por jurisdicción ⚠️ [04] | Excluir casinos y apuestas en los términos de la API; preguntar al SCF |
| Técnico | Smart accounts sin auditoría de punta a punta; deployer público de Smart Account Kit [06] | Límites y políticas bajas; deployer propio decidido desde el día 1; Audit Bank |
| Técnico | Horizon cerca del fin de vida; RPC con 7 días; el SDF no da RPC de mainnet [06] | No depender de Horizon; 2 proveedores RPC; backfill con Galexie; alarma de huecos |
| Técnico | Etherfuse reintenta 3 veces y no trae ID de evento [05] | Deduplicación propia (`orderId + status + updatedAt`) y sondeo periódico de órdenes abiertas |
| Técnico | Pey sin sandbox ni devoluciones [05][08] | Modo mock con el mismo pipeline; socio SPEI de salida para devoluciones; `refund_pending` manual visible |
| Técnico | Upgrades de protocolo cada ~2 meses; reinicios de testnet [06] | CI contra futurenet/testnet; script de re-siembra idempotente |
| Técnico | Activos falsos `MXN`/`MEX` en la red [05] | Lista blanca en la base; nunca codificar emisores |
| Negocio | Pollar ganó US$89.5K con un pitch parecido [04] | Diferenciarnos por CoDi, anchor SEP, ledger y verificación; ofrecernos como su proveedor MXN |
| Negocio | Mercado de wallets comoditizado [07] | No vender "wallets"; vender dinero en pesos que cuadra |
| Negocio | Pago del SCF en XLM (volatilidad); entrega por tranches con plazo de 90 días [04] | Convertir a USDC al recibir; planear con margen y avisar antes de cualquier retraso |
| Negocio | Instawards requieren participación activa en el capítulo | Empezar a ir a las sesiones desde la Fase 0 |
| Reputación | Prometer cosas que no existen (el error de Accesly con TEE y APY) [01] | Landing y docs honestas: todo lo que no está listo dice "beta" o "próximamente" |

---

## 9. Modelo de negocio y precios

**Fuentes de ingreso:**
1. **Partner fee en rampas:** Etherfuse permite al socio cobrar de 0 a 500 bps por cotización y lo paga mensualmente [05].
2. **Uso de la plataforma:** wallets activas y operaciones (modelo por operación de Coinbase, más justo que por usuario).
3. **Gas patrocinado:** costo más un margen pequeño, como Circle (+5 %) [07].
4. **Verificación y KYC por llamada.**
5. **Planes** con SLA y soporte.

**Precios propuestos (hipótesis, en pesos, por validar con costos reales):**

| Plan | Precio | Incluye |
|---|---|---|
| **Sandbox** | $0 | Todo en testnet, simuladores, 25 rps |
| **Inicio** (live) | $0 al mes | 1,000 wallets activas y 5,000 operaciones al mes gratis; después $0.20 MXN por wallet activa/mes y $0.10 MXN por operación |
| **Rampas** | 0.50 % (50 bps) por operación + costo del proveedor desglosado | El recibo separa comisión de red, de cambio (Etherfuse: 20 bps FX) y la nuestra |
| **Verify** | Correo $0.10 MXN; teléfono a costo del SMS + 20 %; CLABE, RFC, CURP y dirección Stellar (formato) gratis | Usable sin wallet |
| **KYC** | Costo del proveedor + $5 MXN | Niveles con límites |
| **Gas** | Costo de red + 5 % | Presupuesto y alertas por cliente |
| **Cobros CoDi** | Por definir: depende de la comisión de Pey ⚠️ | — |
| **Pro** | $1,999 MXN al mes (hipótesis) | SLA 99.9 %, 100 rps, soporte prioritario, logs de 90 días |
| **Enterprise** | A medida | Instancia dedicada, custodia con quórum, revisión de cumplimiento |

Referencias del mercado: Crossmint US$0.01 por wallet activa tras 5,000 gratis; Coinbase US$0.005 por operación tras 5,000; Turnkey US$0.10 por firma; Privy US$299–499 al mes [07]. **Publicar estos precios y el SLA desde la beta** es un diferenciador barato frente a Accesly y Pollar.

**Unidad económica de ejemplo:** on-ramp de 1,000 MXN → USDC: Etherfuse cobra 2 MXN de FX; con 50 bps de partner fee, Mongli.mou gana 5 MXN [05].

---

## 10. Pendientes por confirmar (todo lo marcado ⚠️)

1. Qué quiso decir la persona del equipo con "Stellar reinbet" (Rabet o Stellar Wave).
2. Si Etherfuse permite exponer sus rampas como **anchor SEP** con nuestra marca, y su figura regulatoria en México.
3. Si los términos de Pey permiten usar CoDi para comprar activos virtuales, y cuándo tendrá sandbox.
4. Opinión legal: actividad vulnerable, IFPE, partner fee, custodia de llaves de wallets embebidas.
5. Si el SCF limita a testnet los awards para México; fecha de la ronda #47.
6. Mainnet y precios de Stellar Channels; si Reflector publica MXN; cobertura de efectivo de MoneyGram en México; vigencia de la regla de 24 h de SPEI.
7. Instawards #1–#3 de Accesly en fuentes oficiales; MXN en Live de Pollar.
8. Dominio real para Mongli.mou y disponibilidad del scope `@moni` en npm.
9. Cómo vienen el memo y el id muxed en los eventos CAP-67.

---

## 11. Fuentes

**Reportes internos (leer completos para el detalle):**
- [01] Accesly: `docs/investigacion/01-accesly.md`
- [02] Pollar y Avalanche: `docs/investigacion/02-pollar.md`
- [03] "Stellar reinbet": `docs/investigacion/03-stellar-reinbet.md`
- [04] SCF e Instawards: `docs/investigacion/04-scf-instawards.md`
- [05] Etherfuse, rampas MXN, KioPay y regulación: `docs/investigacion/05-etherfuse-rampas-mxn.md`
- [06] Infraestructura de Stellar (consultas en vivo): `docs/investigacion/06-stellar-core-infra.md`
- [07] Infraestructura como servicio (competencia global): `docs/investigacion/07-infra-como-servicio.md`
- [08] Arquitectura de datos y seguridad: `docs/investigacion/08-arquitectura-datos-seguridad.md`

**Enlaces principales:**
- Accesly: https://accesly.xyz · https://github.com/Accesly/SDKAccesly · SCF #40: https://communityfund.stellar.org/awards/rec9zh7vNhlW5M1Hc
- Pollar: https://docs.pollar.xyz/docs · https://github.com/pollar-xyz/pollar · https://communityfund.stellar.org/project/pollar-nqe
- Etherfuse: https://docs.etherfuse.com/llms.txt · https://api.etherfuse.com/lookup/stablebonds · https://etherfuse.com/.well-known/stellar.toml
- SCF Handbook: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards · https://stellar.gitbook.io/scf-handbook/scf-awards/build-award · Integration List: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track/integration-list
- Capítulo México: https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter
- Red y protocolos: https://stellar.org/protocol-upgrades · https://developers.stellar.org/docs/networks/resource-limits-fees · https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- Datos: https://developers.stellar.org/docs/data/apis/migrate-from-horizon-to-rpc · https://developers.stellar.org/docs/data/apis/rpc/providers
- Smart wallets y comisiones: https://github.com/stellar/smart-account-kit · https://github.com/OpenZeppelin/stellar-contracts · https://developers.stellar.org/docs/tools/openzeppelin-relayer
- Anchors: https://developers.stellar.org/docs/platforms/anchor-platform · https://developers.stellar.org/docs/platforms/stellar-disbursement-platform · SEPs: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/README.md
- x402: https://developers.stellar.org/docs/build/agentic-payments/x402
- USDC/CCTP: https://developers.circle.com/stablecoins/usdc-contract-addresses · https://developers.circle.com/release-notes/cctp-2026
- Rabet y Wallets Kit: https://github.com/rabetofficial/rabet-extension · https://github.com/Creit-Tech/Stellar-Wallets-Kit
- Stellar Wave: https://docs.drips.network/wave/ · https://www.drips.network/wave/stellar
- Bridge (estándar de API): https://apidocs.bridge.xyz/api-reference/introduction/idempotence.md · https://apidocs.bridge.xyz/get-started/guides/move-money/mxn-spei-integration-guide.md
- Stripe e ingeniería de ledger: https://brandur.org/idempotency-keys · https://stripe.dev/blog/ledger-stripe-system-for-tracking-and-validating-money-movement · https://docs.moderntreasury.com/ledgers/docs
- Standard Webhooks: https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md
- Regulación México (resumen, no es asesoría legal): https://achivx.org/regulation/mexico/ · https://www.banxico.org.mx/cep/
- KioPay: proyecto propio del equipo (repositorio privado; sus notas de pagos y de integración de cobros no se publican).
