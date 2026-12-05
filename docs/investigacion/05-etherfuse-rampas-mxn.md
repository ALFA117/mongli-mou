# 05 · Etherfuse, rampas MXN/LATAM en Stellar y reutilización de KioPay

> Investigación para **Mongli.mou** · 4 de diciembre de 2026
> Alcance: Etherfuse (Stablebonds, CETES, MXNe/MEXe, API de rampas), otros anchors y rampas de MXN y LATAM en Stellar, cómo reutilizar los cobros CoDi/SPEI de KioPay (vía Pey) y el marco regulatorio mexicano a alto nivel.
> Método: documentación oficial (docs.etherfuse.com, developers.stellar.org, developer.moneygram.com, apidocs.bridge.xyz, docs.pey.mx), consultas en vivo a la API pública de Etherfuse y a Horizon (red pública de Stellar), repos de GitHub del equipo DevRel de la SDF y lectura del código local de KioPay. Todo lo que no se pudo confirmar se marca como **[sin confirmar]**.

---

## 0. Resumen ejecutivo

1. **"Herfus / éter Fuse" es Etherfuse** (etherfuse.com). Tokeniza deuda soberana ("Stablebonds"): CETES (México), USTRY (EE. UU.), TESOURO (Brasil), GILTS (Reino Unido), EUROB (UE). Su emisor en Stellar es `GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC` y su `stellar.toml` está en etherfuse.com.
2. **Relación con Stellar:** la SDF participó en su ronda semilla de 3 MDD (julio de 2024); su primer Stablebond en Stellar salió en diciembre de 2024. Ganó la categoría *Innovation* de los Stellar i³ Awards 2025. En 2026, Anchorage Digital custodia CETES en Stellar y Templar acepta CETES y USTRY como colateral (desde abril). El equipo DevRel de la SDF lo pone como **la rampa MXN de referencia** en el hackathon Hack+ Alebrije CDMX 2026.
3. **Datos en vivo (API pública de Etherfuse, 5-dic-2026 00:25 UTC):** CETES vale 1.195149 MXN por token, con unos 57 M MXN de valor neto en todas las cadenas y unos 34.7 M tokens en Stellar. USTRY suma unos 12.1 M USD.
4. **Stablecoins del peso:** **MXNe** (emitido por Brale con Etherfuse, mayo de 2024) **casi no existe en Stellar**: Horizon muestra 146 unidades en 7 cuentas. Etherfuse lanzó **MEXe**, el *Principal Token* de CETES: separa el principal del rendimiento y funciona como "peso on-chain". El token anterior, **MEX**, dejó de operar (fin de vida el 16-nov-2026). Para un saldo en pesos en Stellar hoy, la opción viable es **MEXe o CETES**, no MXNe.
5. **API de Etherfuse v2:** REST con API key (sin `Bearer`). Recursos: organizaciones (clientes), cuentas de pago (CLABE o wallet), cotizaciones de 2 minutos, órdenes idempotentes por `quoteId`, webhooks firmados con HMAC-SHA256 sobre JSON canónico (RFC 8785), wallets embebidas firmadas con llaves **P-256** (las mismas de las passkeys) y *claimable balances* para wallets nuevas. **No implementa SEP-6/24/31/38**: solo tiene un endpoint SEP-10 en su toml. La v1 (`/ramp/...`) se apaga el **17-ene-2027**.
6. **Sandbox real en testnet:** `api.sand.etherfuse.com`, autoservicio (KYB simulado con un botón), entrega tokens reales en Stellar Testnet. Tope de 500 MXN por cotización, depósito SPEI simulado con `fiat_received` y una persona de prueba fija para el KYC de México (CURP/RFC).
7. **Comisiones:** entrar a un Stablebond cuesta 0 bps y salir 5 bps. FX MXN↔USD cuesta 20 bps por debajo de 5 MDD al mes y baja hasta 5 bps arriba de 100 MDD. Un socio como Mongli.mou puede cobrar **hasta 500 bps de partner fee** por cotización, y Etherfuse se lo paga cada mes.
8. **Otras rampas MXN con Stellar:** Koywe (SPEI→USDC, sandbox verificado en on-ramp), Alfred Pay (SPEI, sandbox que simula el lado Stellar), BlindPay (SPEI, USDB), Bitso Business (USDC en Stellar en producción, SPEI con permiso por mercado), Bridge/Stripe (CLABE virtual, MXN solo con aprobación de ventas), MoneyGram Ramps (efectivo vía SEP-24, con allowlist y certificación; no encontré cobertura de efectivo en México). Kado fue adquirida en 2025 y su rampa parece inactiva; Vibrant ahora es Vesseo.
9. **KioPay/Pey:** sirve para **cobrar** pesos con CoDi, pero no tiene sandbox, payouts, devoluciones ni evento de vencimiento. No sirve como rampa completa. Su valor para Mongli.mou está en los **patrones**: validaciones, idempotencia, webhooks firmados, centavos enteros, máquina de estados, restricciones en Postgres y huella WebAuthn amarrada al pago.
10. **Regulación:** si Mongli.mou recibe pesos y entrega cripto, entra en la actividad vulnerable de la LFPIORPI art. 17 fr. XVI (reforma de 16-jul-2025). Eso implica avisos desde 210 UMA (unos 24,635 MXN en 2026) y datos tipo *travel rule* desde el 30-nov-2026. Además, Banxico puede retener 24 h los SPEI a clientes de proveedores de activos virtuales. **Recomendación:** que Etherfuse sea la contraparte regulada y Mongli.mou la capa de software.

---

## 1. Nombres corregidos (dictado → nombre real)

| Dictado | Nombre correcto | Evidencia |
|---|---|---|
| "Herfus", "éter Fuse" | **Etherfuse** | docs.etherfuse.com, etherfuse.com/.well-known/stellar.toml, blog de stellar.org (i³ Awards 2025) |
| "MXNe" | **MXNe (Real MXN)**, emitido por **Brale** con Etherfuse | Comunicado de PR Newswire y blog de Brale del 22-may-2024 |
| (no dictado, pero relevante) | **MEXe**: *Principal Token* de Etherfuse CETES | stellar.toml de Etherfuse (asset `MEXe`, `anchor_asset = "Etherfuse CETES"`) |
| "CETES en Stellar" | **CETES**, emisor `GCRYUGD5…MYWC` | `GET https://api.etherfuse.com/lookup/stablebonds` |

---

## 2. Etherfuse: qué es y su relación con Stellar

### 2.1 Empresa y producto
- Plataforma de **tokenización de bonos soberanos** de corto plazo ("Stablebonds"). Cada token representa una parte de un fondo de bonos del gobierno y su precio sube con el rendimiento acumulado: el rendimiento se compone dentro del precio, no se paga como cupón.
- Según su ficha pública, los CETES se custodian en INDEVAL a través de casas de bolsa mexicanas (BBVA, Casa de Bolsa BASE, Kuspit y Actinver, según rwa.xyz y CoinDesk). El toml publica una prueba de reservas en `etherfuse.com/resources/proof-of-reserves`.
- Productos actuales:
  - **Stablebonds** (CETES, USTRY, TESOURO, GILTS, EUROB; KTB llegó a fin de vida el 16-nov-2026).
  - **Rampas y FX**: API de on/off-ramp fiat↔token, swaps y transferencias entre cadenas.
  - **Etherfuse FX**: conversión USD↔MXN 24/7. Liquida en segundos en ~95 % de los casos y cobra 0.05–0.20 % según el sitio.
  - **Wallets embebidas** (solo Stellar).
  - **Servidor MCP de documentación** (`https://docs.etherfuse.com/mcp`).
- Cadenas: Stellar, Solana, Base, Polygon, Monad y Avalanche. Las wallets embebidas solo funcionan en Stellar.

### 2.2 Línea de tiempo con Stellar
| Fecha | Hito | Fuente |
|---|---|---|
| 22-may-2024 | Brale y Etherfuse lanzan **MXNe** en Solana y Stellar (después llegó a Base) | PR Newswire, blog de Brale |
| jul-2024 | Ronda semilla de 3 MDD (White Star Capital y North Island Ventures); **la SDF participa** | Decrypt, The Block |
| dic-2024 | Primer Stablebond nativo en Stellar | Messari, *Stellar Ecosystem Overview* |
| 2025 | **Stellar i³ Awards 2025: ganador de *Innovation*** (Stablebonds + MXNe) | stellar.org/blog/ecosystem/stellar-i-awards-2025 |
| mar/abr-2026 | El DevRel de la SDF lo pone como rampa MXN de referencia en **Hack+ Alebrije CDMX 2026** (starter pack) | github.com/kaankacar/stellar-ai-guide-mx |
| 1-abr-2026 | Templar habilita préstamos con colateral en CETES y USTRY en Stellar | Blockworks, *State of Stellar Q1 2026* |
| 2026 | **Anchorage Digital** custodia CETES tokenizados en Stellar | Comunicado de Anchorage y Business Wire (las fechas varían entre fuentes, ~jun-2026) |
| ago-2026 | Stellar lidera la deuda soberana no estadounidense tokenizada (~490 MDD según RWA.xyz); Etherfuse aparece como pieza central | stellar.org/blog/ecosystem/the-worlds-government-debt-is-coming-onchain-its-choosing-stellar |
| 16-nov-2026 | Fin de vida de **MEX** (0 % APY) y de **KTB** en producción. Aparece **MEXe** | API `lookup/stablebonds`, stellar.toml |
| 17-ene-2027 | Se apaga la **API v1** (`/ramp/...`) | docs.etherfuse.com/migration-guide |

### 2.3 Activos de Etherfuse en Stellar (consulta en vivo, 5-dic-2026)

**Producción** (`api.etherfuse.com`), emisor `GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC`:

| Token | Moneda del bono | Precio/token | Valor neto (todas las cadenas) | Supply en Stellar | Estado |
|---|---|---|---|---|---|
| CETES | MXN | 1.195149 | ~57.0 M MXN | ~34.74 M | vivo |
| USTRY | USD | 1.082569 | ~12.1 M USD | ~11.17 M | vivo |
| TESOURO | BRL | 1.287756 | ~2.72 M BRL | ~0.92 M | vivo |
| GILTS | GBP | 1.076532 | ~53 K GBP | ~3.7 K | vivo |
| EUROB | EUR | 1.034126 | ~505 EUR | 151.5 | vivo (sin liquidez) |
| MEX | MXN | 1.000000 | — | 777 | **fin de vida 16-nov-2026** |
| KTB | KRW | 1.020573 | — | 101 | **fin de vida 16-nov-2026** |
| MEXe | (principal de CETES) | — | — | ~7,899 en 18 cuentas (Horizon) | vivo en el toml |
| CETESZ | MXN (0 % APY) | — | — | — | en el toml como "special use" |

**Sandbox** (`api.sand.etherfuse.com`, Stellar **Testnet**), emisor `GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4`: CETES, USTRY, TESOURO, GILTS (KTB y varios bonos subsoberanos de Solana, como estados mexicanos y de EE. UU., llegaron a fin de vida en noviembre de 2026).

> **Regla de oro de Etherfuse:** no codificar los identificadores; leerlos de `GET /supported_assets?chain=stellar` (autenticado) o de `GET /lookup/stablebonds` (público), porque el emisor cambia entre sandbox y producción.

### 2.4 MXNe vs MEXe vs MEX: qué peso on-chain usar
- **MXNe (Real MXN):** lo emite **Brale** (EE. UU.), respaldado por CETES de Etherfuse y redimible 1:1. Solo empresas de EE. UU. elegibles acuñan y redimen. En Stellar, Horizon muestra **146 MXNe en 7 cuentas** (emisor `GCQCNWT22JDLENQAVIE6DRJGHWAQ6EX2H5ABGPV55EJUPPZM5UA7KHZR`, toml de brale.xyz); el toml actual de Brale ya no lo lista. DefiLlama muestra casi todo su AUM en Solana. **Conclusión: en Stellar es prácticamente legado.** Algunos ejemplos de la SDF (ai-etherfuse-integration, mar-2026) todavía rampan MXN↔MXNe con Etherfuse, pero hay que revisar `supported_assets` antes de usarlo.
- **MEXe:** el *Principal Token* de CETES. Representa el principal de un CETES al vencimiento, separado del rendimiento, y se puede "desenvolver" en cualquier momento para recuperar CETES a valor presente. En la tabla de comisiones, MXN↔MEXe cuesta **0 bps**, MEXe→CETES 0 bps y CETES→MEXe 5 bps. Es el candidato natural para un **saldo en pesos** dentro de Mongli.mou.
- **MEX:** token especial a 0 % APY, ya en fin de vida.
- **Cuidado con activos falsos:** en Horizon hay decenas de activos con código `MXN`/`MEX` de emisores dudosos, por ejemplo tomls en "federalreserve.us.com" o "grupocarso.netlify.app", con supplies de miles de millones. También existe `anchormxn.com` (3,751 trustlines, dominio caído). **Mongli.mou necesita una lista blanca de emisores** validada en base de datos.

---

## 3. API de Etherfuse v2 a detalle

### 3.1 Entornos y acceso
| | Sandbox | Producción |
|---|---|---|
| API | `https://api.sand.etherfuse.com` | `https://api.etherfuse.com` |
| Dashboard | `sandbox.etherfuse.com` (también citado como `devnet.etherfuse.com`) | `app.etherfuse.com` |
| Red Stellar | **Testnet** | Mainnet |
| API key | prefijo `api_sand_`; requiere organización **empresa** con KYB aprobado (en sandbox, botón *Approve KYB*) | KYB real en `etherfuse.com/start`; llaves en `app.etherfuse.com/account/manage` |
| Límite | **500 MXN por cotización** (`400 sandbox-limit-exceeded`) | sin ese tope; límites por riel (`minAmount`/`maxAmount`) y `GET` de *amount limits* |
| Webhooks | acepta `http` | exige `https` |

Pasos en sandbox (autoservicio, sin humanos):
1. Registrarse.
2. Crear una organización de empresa.
3. Aprobar el KYB simulado.
4. Crear la API key.
5. Probarla con `GET /me` y header `Authorization: <key>`.

### 3.2 Convenciones
- Auth: `Authorization: <api key>` **sin** `Bearer`. Es la confusión más común, documentada por la SDF.
- JSON en camelCase. Montos como **string decimal** (`"1000.50"`); `feeBps` como entero. Fechas ISO-8601 en UTC.
- Errores **RFC 9457** (`application/problem+json`) con `type` estable: `registration-info-required`, `organization-not-approved`, `payment-account-unavailable`, `authorization-expired`, etc.
- Paginación con `pageSize`/`pageNumber`. Hay guía de **idempotencia** (`Idempotency-Key`).

### 3.3 Modelo de recursos
```
Tu organización (empresa, KYB)  ── API key
   └── Organizaciones cliente (personal → KYC | empresa → KYB)
          ├── Cuentas de pago (payment_account)
          │     ├── bank:   clabe (MX, SPEI) | pixKey (BR, PIX)
          │     ├── wallet: address + chain
          │     └── embeddedWallet: llave pública P-256 (solo Stellar)
          ├── Cotizaciones (quote, 2 min)  → origen y destino son payment accounts; un lado debe ser wallet
          └── Órdenes (order, id = quoteId) → fundingInstructions → estados → webhooks
```

### 3.4 Endpoints principales (v2)
| Área | Endpoint |
|---|---|
| Identidad | `GET /me` |
| Clientes | `POST /organization`, `GET /organizations`, `GET/PUT /organization/{id}`, límites de montos |
| Socio | fijar el *partner fee* por defecto de la organización |
| KYC/KYB | `GET /organization/{id}/kyc[?requirements=true]`, enviar datos y documentos de verificación, cuestionario, catálogo de ocupaciones, importar sesión de **Sumsub** (*share token*), `GET /organization/{id}/kyb` |
| Lanzar al usuario | JWT del socio → `/auth/launch` con `scope`/`target` (`verification`→`/idv`, `kyb`→`/kyb`), postMessage, OAuth token exchange |
| Cuentas de pago | `GET …/payment_account/requirements`, `POST …/payment_account` (201 nueva, 200 repetida, 409 de otra organización), `GET`/`PUT`, responder requisitos |
| Activos | `GET /supported_assets`, saldos de la organización y de la cuenta de pago |
| Lookup público | `/lookup/stablebonds`, tipos de cambio, tabla de comisiones, costos de tokens, países restringidos y códigos de país |
| Cotización | `POST /organization/{id}/quote` |
| Órdenes | `POST /organization/{id}/order`, `GET …/order/{id}`, `GET /orders`, `POST …/cancel` (202), `…/funding_instructions/refresh`, `…/claim`, `…/authorization` |
| Sandbox | `POST …/order/{id}/fiat_received` (simula SPEI/PIX), `POST …/kyb/simulate` |
| Estados de cuenta | listar y descargar CSV/PDF de *partner statements* |
| Webhooks | CRUD de `/webhook_subscription`; eventos `orderUpdated`, `paymentAccountUpdated`, `kycUpdated`, `kybUpdated` |

Spec OpenAPI: `https://api.etherfuse.com/openapi-v2.json`. Índice para LLMs: `https://docs.etherfuse.com/llms.txt`.

### 3.5 Máquina de estados de una orden
`created` (espera fondos) → `funded` → [`sourcingLiquidity`] → [`claimable`] → `completed`.
Estados terminales alternos: `failed` (sigue un reembolso) → `refunded`, y `canceled` (por ti o por vencer el `fundingDeadline`).

- **On-ramp MXN:** `fundingInstructions.destination` trae la CLABE, `bankName` y `recipientName`. El usuario debe transferir el **monto exacto**, **desde la CLABE registrada en la orden**, con `reference` como *referencia numérica*. Un SPEI desde otra cuenta **no fondea** la orden aunque traiga la referencia.
- **Off-ramp:** el usuario paga en Stellar `source.amount` del activo a `address` (con `memo` si viene). La orden queda `completed` cuando el banco receptor acepta el SPEI. Si el banco devuelve el pago minutos después, la orden sigue `completed` y Etherfuse contacta al socio.
- **Trazabilidad:** `fundingTransactionId` y `deliveryTransactionId` (claves de rastreo SPEI o hashes) y `fundingProviderReference`.

### 3.6 Particularidades de Stellar
- Formato de activo `CODE:ISSUER`.
- **Trustlines:** el on-ramp las crea con el claim; para off-ramp o swap deben existir antes de crear la orden.
- **Reservas:** ~1 XLM por cuenta más ~0.5 XLM por trustline.
- **Claimable balances:** si la wallet destino no existe o no tiene trustline, la cotización incluye un `walletSponsor` y la orden pasa a `claimable`. `POST …/claim` devuelve un `preparedTransaction` que crea la trustline y reclama el saldo; el usuario lo firma. Es ideal para usuarios nuevos sin XLM.
- Las transacciones preparadas usan el número de secuencia de la wallet: si la wallet envía otra transacción antes, falla con `tx_bad_seq` y hay que pedir *refresh*. Vencen en el `fundingDeadline`.
- **No hay faucet de USDC en sandbox:** se rampa CETES y luego se hace swap a USDC. Etherfuse también rampa **USDC y EURC** en Stellar (según el starter pack de la SDF).
- **No ofrece on-ramp directo a XLM.** Para entregar XLM, Mongli.mou tendría que hacer un *path payment* o swap (SDEX, Soroswap) después de recibir USDC o CETES.

### 3.7 Wallets embebidas (solo Stellar)
- Se registran con `kind: "embeddedWallet"` y una **llave pública P-256** (SEC1 en hex, comprimida o no). Etherfuse crea y opera la wallet y paga el gas, que factura al costo. Una llave puede controlar muchas wallets.
- Para mover fondos, la orden trae `authorization.method.message`. Quien tiene la llave firma con **ECDSA P-256/SHA-256** y se envía con `POST …/authorization`. Errores típicos: `409 authorization-expired`, `400 invalid-signature`.
- Costo: **0.10 USD por firma** más gas al costo, facturados aparte.
- En sandbox vienen apagadas; hay que pedirle a Etherfuse que las active.
- **Ojo legal:** según la propia documentación, si Mongli.mou guarda la llave, podría considerarse custodio o transmisor de dinero. Si la llave es una **passkey del usuario** (WebAuthn también usa P-256), el usuario firma y Mongli.mou no custodia.

### 3.8 KYC/KYB
- Datos: nombre, fecha de nacimiento, identificador fiscal, país, domicilio, identificación oficial con foto, comprobante de domicilio (si la identificación no trae domicilio y con menos de 3 meses), ocupación, selfie con prueba de vida, aceptación de contratos y correo.
- **México:** **CURP y RFC obligatorios**. El RFC se valida contra el SAT y el nombre debe coincidir.
- Tres flujos:
  - **WebSDK** alojado (iframe con `allow="camera *; microphone *"`, `&lang=es`).
  - **API** (tu interfaz recoge los datos; el usuario solo hace la selfie).
  - **Sumsub shared token**: reutiliza un KYC hecho en otra plataforma.
- Estados: `notStarted` → `inProgress` → `submitted` → `approved` | `denied`. Por requisito: `pending`, `awaitingReview`, `actionRequired` o `satisfied`. Los requisitos se desbloquean en orden.
- Sandbox de México: persona de prueba **CARLOS RAMIREZ LOPEZ**, RFC `HEGL900101AB6`, cualquier CURP bien formado. CLABE de prueba generada con un dígito verificador válido. RFC comodín `XAXX010101000`. El titular `Rechazo Ejemplo` fuerza un rechazo.
- Problemas que reportó la SDF (starter pack, oct/nov-2026): enviar los contratos por API daba **406**, así que convenía usar la URL de onboarding (iframe). Cada `G…` solo puede registrarse a un cliente. Las órdenes tardan **3–10 s** en indexarse (un 404 inmediato es normal). Hay que guardar `customerId`/`organizationId` **para siempre** por usuario.

### 3.9 Webhooks
- Header `X-Signature: sha256=<hex>`: HMAC-SHA256 sobre el **JSON canonizado RFC 8785 (JCS)**, no sobre el body crudo. El secreto es de 32 bytes en base64 URL-safe y se entrega **una sola vez**.
- Hasta 3 intentos separados por 5 s. No hay reenvío posterior: para recuperar el estado se lee el recurso con `GET`. No documenta un ID de evento para deduplicar, así que **la deduplicación la pone Mongli.mou** (por ejemplo, `orderId + status + updatedAt`).
- Contraste con Pey/KioPay: allá se usa *Standard Webhooks* sobre el body crudo con `webhook-id`. Mongli.mou necesita una capa de verificación **por proveedor**.

### 3.10 Comisiones
| Concepto | Valor |
|---|---|
| Efectivo → Stablebond (MXN→CETES) | 0 bps |
| Stablebond → efectivo (CETES→MXN) | 5 bps |
| MXN ↔ MEXe | 0 bps |
| CETES → MEXe | 5 bps |
| FX México (por volumen de 30 días en USD) | 0–5 M: **20 bps** · 5–10 M: 15 · 10–50 M: 10 · 50–100 M: 8 · 100 M+: 5 (tabla del starter pack de la SDF; el sitio oficial solo confirma los 20 bps del primer tramo) |
| Entre mercados | se cobra el FX más alto de los dos |
| **Partner fee** (Mongli.mou) | 0–**500 bps** por cotización; prioridad: override por cotización, luego default de la organización, luego 0. Se paga mensualmente, ~2 semanas después del cierre |
| Wallet sponsor / bridge | cargo fijo, sin monto publicado **[sin confirmar]** |
| Wallet embebida | 0.10 USD por firma más gas al costo |

Ejemplo: un on-ramp de 1,000 MXN → USDC cuesta 2 MXN de FX. Con un partner fee de 50 bps, Mongli.mou gana 5 MXN.

### 3.11 Fortalezas
- Es la **única rampa MXN con activo local en Stellar** (CETES/MEXe) que cumple los criterios comerciales y de desarrollador del scorecard de la SDF.
- Sandbox de **alta fidelidad**: los tokens llegan de verdad a testnet.
- Documentación precisa, OpenAPI, llms.txt y servidor MCP.
- Errores RFC 9457, órdenes idempotentes y comisiones detalladas en cada cotización.
- Claimable balances para onboarding sin XLM.
- Wallets embebidas compatibles con passkeys.
- Partner fee como modelo de ingreso.
- Multicadena (bridge de LayerZero), Brasil (PIX/TESOURO) en camino.
- Respaldo del ecosistema: inversión de la SDF, custodia de Anchorage, colateral en Templar y Blend.

### 3.12 Debilidades y huecos (oportunidades para Mongli.mou)
- **No es un anchor SEP:** no tiene SEP-6, SEP-24, SEP-31 ni SEP-38. Las wallets estándar de Stellar (Freighter, Lobstr, Vesseo, demo wallet) **no pueden usarlo sin código a la medida**. Este es el hueco más claro.
- **No hay efectivo:** cash-in/cash-out en México figura como "Coming soon".
- No hay rampa directa a XLM ni faucet de USDC en sandbox.
- El sandbox topa en 500 MXN y el KYC solo acepta una persona fija.
- Los webhooks no traen ID de evento, solo 3 reintentos y no se reenvían.
- La v1 muere el 17-ene-2027: los ejemplos de la comunidad basados en `/ramp/...` caducan.
- MXNe en Stellar es residual y MEX ya cerró: hay riesgo de confusión entre activos.
- La licencia regulatoria de Etherfuse en México no aparece en registros públicos que pude revisar: su página legal cita la LMV y la LFPC, pero no hay licencia CNBV verificable. **[sin confirmar]**

---

## 4. Otros anchors y rampas MXN/LATAM integrables

### 4.1 Recordatorio de los SEPs relevantes
| SEP | Para qué |
|---|---|
| SEP-1 | `stellar.toml`: descubrimiento de endpoints, activos y firmas |
| SEP-10 / **SEP-45** | Autenticación de wallet por reto firmado. SEP-45 sirve para **cuentas contrato** (smart wallets con passkeys) |
| SEP-12 | KYC estándar (campos SEP-9) |
| SEP-6 | Depósito y retiro programático (sin interfaz del anchor) |
| SEP-24 | Depósito y retiro interactivo (webview del anchor) |
| SEP-31 | Pagos transfronterizos entre anchors (remesas) |
| SEP-38 | Cotizaciones firmes (RFQ) |

El **Anchor Platform** de la SDF (Java) implementa SEP-1, 6, 10, 12, 24, 31, 38 y 45. Es la vía natural para que Mongli.mou **exponga** SEPs sobre proveedores propietarios.

### 4.2 Comparativa (MXN primero)
| Proveedor | México | Activo en Stellar | Rieles | SEPs / API | Acceso dev | Sandbox en testnet | Notas |
|---|---|---|---|---|---|---|---|
| **Etherfuse** | Sí | CETES, MEXe, USDC, EURC | SPEI (MX), PIX (BR) | API propia v2 (+SEP-10 en el toml) | Autoservicio | **Sí, alta fidelidad** | Recomendado como rampa base |
| **Koywe** | Sí (SPEI = `WIREMX`) | USDC | SPEI, AR (CVU/QR), CO (PSE), CL, PE | API propia (OpenAPI) | Credenciales por correo | On-ramp verificado en testnet (AR); off-ramp MX **sin verificar** | Buena opción para USDC multipaís |
| **Alfred Pay** | Sí (alianza con Grupo Elektra) | USDC (anuncia MXNa, etc. sin cadena clara) | SPEI, PIX, COELSA, ACH CO | API `/v1` (rehecha en sep-2026) | Autoservicio | **No**: el lado Stellar es simulado | Documentación desalineada con lo real |
| **BlindPay** | Sí | USDB (USDC) | SPEI | API propia | Autoservicio | Parcial (emisor USDB equivocado en on-ramp) | Payouts B2B, pricing público |
| **Bitso Business** | Sí | USDC (MXNB/BRL1 están en EVM, no en Stellar) | SPEI, PIX, PSE | API propia; históricamente **anchor receptor SEP-31** | Llaves autoservicio; fiat con permiso por mercado | Sí (retiro de USDC en testnet) | La mayor liquidez; ruta de Félix Pago |
| **Bridge (Stripe)** | Con **SPEI Endorsement** (ventas) | USDC (con memo en Stellar) | CLABE virtual SPEI, ACH, etc. | API propia | Gated para MXN | **[sin confirmar]** | Usado por Airtm; emisor de MGUSD |
| **MoneyGram Ramps** | Efectivo en México **[sin confirmar]** | USDC (MGUSD vive en Stellar desde 2-jun-2026, lo emite Bridge) | Efectivo en +170 países (retiro) | **SEP-10 + SEP-24** | Allowlist de dominio, certificación, KYB y contrato | Sí (testnet + *Production Preview*) | Límites: on 5–950 USDC, off 5–2,500 USDC por transacción. Ahora también en Solana |
| **Transak** | Compra de XLM/USDC con transferencia | XLM, USDC | No confirma payout SPEI | Widget | Comercial | — | Más útil como fallback con tarjeta |
| **Manteca** | No (AR, BR, CO) | USDC/XLM | PIX, CVU, BRE-B | API propia | Gated (ventas) | Sí (USDC real en testnet) | Para la expansión LATAM |
| **Kado** | — | — | — | Tenía SEP-24 | — | — | **Adquirida por Swapped.com (abr-2025)**; rampa marcada inactiva **[sin confirmar oficialmente]** |
| **Vibrant → Vesseo** | — | USDC | — | Wallet de Sunship (subsidiaria de la SDF) | — | — | Wallet, no rampa; posible **canal de distribución** |
| **Beans** | — | USDC | Tarjeta | Wallet | — | — | No encontré payout MXN |
| **Airtm** | Retiro bancario (según Spark) | USDC vía Bridge | — | — | — | — | Una sola fuente secundaria |
| **Mykobo** | No (EUR/SEPA) | EURC | SEPA | SEP-24 | — | — | Irrelevante para MXN; referencia de anchor SEP europeo |
| **testanchor.stellar.org** | — | SRT, USDC de testnet | Simulado | SEP-6/10/12/24/31/38 | Abierto | Sí | Para pruebas de conformidad SEP |

Otros que aparecen en el Anchor Directory para México (sin verificar a fondo): Amero Exchange, Anclap, Banxa, Dollarize, Puntored y Ripio.

### 4.3 Conclusión del panorama
- **Hoy no hay un anchor MXN con SEP-24/6 de alta fidelidad en testnet.** Etherfuse tiene la mejor API, pero es propietaria. Koywe y Bitso dan USDC con APIs propias. MoneyGram es SEP-24 pero exige allowlist y no confirma cobertura en México.
- El efectivo en México vía Stellar sigue sin resolverse: Etherfuse lo marca como "Coming soon" y MoneyGram no confirma.

---

## 5. KioPay: qué tiene y cómo reutilizarlo para una rampa MXN→XLM/USDC en testnet

### 5.1 Lo que ya existe en `/Users/alfa/Documents/personal/kiopay`
| Pieza | Archivo | Qué hace |
|---|---|---|
| Cliente Pey | `lib/peyClient.js` | `createCodiQr`, `sendCodiPush`, `registerBankAccount`, `getBankAccount`, `getTransaction`, `getQrTransactions`. Timeout, errores por `error.type` y logs con `requestId` sin la llave |
| Validaciones | `lib/peyValidate.js` | Monto > 0 con máximo 2 decimales y tope; `numRef` de 1–7 dígitos; vencimiento 0 o ≥ 360 s; metadata (≤ 50 pares, llave ≤ 40, valor ≤ 500); concepto ≤ 40; **CLABE de 18 dígitos con dígito verificador (pesos 3-7-1)**; teléfono de 10 dígitos; ULID; IDC del QR |
| Cobro QR | `api/codi/qr.js` | Exige sesión y membresía al puesto; cobra solo a la CLABE `ACTIVE` del puesto (409 `BANK_ACCOUNT_REQUIRED`); separa modo prueba y real; guarda el cobro **antes** de mostrar el QR |
| Estado | `api/codi/status.js` | Solo marca `PAID` con un webhook verificado o si Pey confirma `PAID`; nunca por otra vía. Vencido tras 60 s de gracia |
| Webhook | `api/webhooks/pey-events.js` | Firma *Standard Webhooks* sobre el body crudo; deduplica por `webhook-id`; responde 500 si falla la base para que Pey reintente |
| Núcleo de pagos | `lib/cobros/core.js` + `store.js` | `ingestPaymentEvent`: guarda el aviso primero; **UPDATE condicional** (`status IN ('pending','expired')`) para que solo un aviso gane; aplica pagos tardíos; doble pago → "requiere devolución"; monto menor → no se aplica; montos en **centavos enteros** |
| Esquema | `supabase/000_base.sql`, `001_cobros.sql`, `migrations/` | `CHECK` de rangos, estados, moneda = MXN, `unique` en `pey_charge_id` y `reference`, `delivered <= funded`; RPC transaccional `cobro_efecto` |
| Huella | `lib/transferAuth.js` | Reto HMAC **amarrado al pago exacto** (destinatario, monto, concepto, llave de idempotencia), vence en 2 min, nonce de un solo uso, firma WebAuthn verificada (`userVerification: required`) |
| Pruebas | `lib/pey.test.js`, `lib/cobros.test.js` | Firma válida, inválida y duplicada; tardío; doble pago; falla de base, etc. (60/60 pasan según el documento de traspaso) |

### 5.2 Límites de Pey para una rampa
- **No hay sandbox: todo es producción** (docs.pey.mx). Se prueba con $0.01 reales.
- **No hay payouts SPEI de salida** en la API pública (solo CoDi QR, push, liga de pago y consulta), ni devoluciones, ni evento de vencimiento. Solo existen los estados `PENDING` y `PAID`. **Un solo webhook por API key.**
- La CLABE de pruebas de Pey **no devuelve el dinero**.
- No encontré en los términos públicos de Pey si permite usar los cobros para comprar activos virtuales **[sin confirmar]**. Hay que preguntarle a Pey (contacto de la documentación: ramon@pey.mx) antes de cualquier uso real.
- Un QR de CoDi de Pey **paga a la cuenta del comercio en Pey**, no a una CLABE arbitraria. Por eso **no puede fondear una orden de Etherfuse**, que exige un SPEI desde la CLABE registrada del usuario hacia la CLABE de Etherfuse con su referencia.

### 5.3 Diseño propuesto: tres modos de rampa en Mongli.mou

**Modo A · "Etherfuse Sandbox" (recomendado para la beta en testnet)**
```
Usuario ─(passkey)─► Mongli.mou API ─► Etherfuse sandbox
  1. POST /organization (cliente) + launch /idv (KYC de prueba)  → kycUpdated
  2. POST payment_account: CLABE (validada con el validateClabe de KioPay) + wallet G… o embeddedWallet P-256
  3. POST quote (MXN → CETES | MEXe | USDC; ≤ 500 MXN)          → se muestran las comisiones de fees[]
  4. POST order (id = quoteId, idempotente)                     → fundingInstructions (CLABE + referencia)
  5. [sandbox] POST …/fiat_received                             → funded → (claimable → claim) → completed
  6. (opcional) swap USDC→XLM por path payment / Soroswap en testnet
```
- Mueve **tokens reales de testnet**, no mueve dinero real y no exige licencias. Es lo más defendible para la demo de Instawards.
- El botón "Simular depósito SPEI" equivale al "Simular pago" de KioPay (`op: 'simular'`): **corre el mismo pipeline** que el webhook real.

**Modo B · "Cobro CoDi real + liquidación testnet" (solo demo controlada)**
- Reutiliza `api/codi/qr.js` tal cual: QR de $0.01–$10 MXN reales, confirmado por webhook verificado, y luego Mongli.mou envía **USDC/XLM de testnet** desde una tesorería de testnet.
- Sirve para enseñar el riel mexicano real (CoDi/Banxico) y la latencia de punta a punta.
- **Riesgos:** se cobra dinero real a cambio de tokens sin valor. Hay que marcarlo como "Prueba", topar montos, tener una política de devolución manual y confirmar los términos de Pey. **No se debe escalar a mainnet** porque convertiría a Mongli.mou en receptor de pesos para entregar activos virtuales (ver la sección 6).

**Modo C · Producción en mainnet (después del award)**
- Etherfuse producción recibe el SPEI y es la contraparte con KYC. Mongli.mou orquesta y cobra un **partner fee**.
- CoDi/Pey se queda para lo que ya hace bien: **cobros de comercios en pesos** (pagos, facturas, cuentas divididas) que **no** compran cripto. Opcionalmente, el comercio decide después invertir su saldo vía Etherfuse desde **su propia CLABE**, con su propio KYC.

### 5.4 Qué se porta de KioPay a Mongli.mou
1. **Validaciones** (`peyValidate.js`): CLABE con dígito verificador, montos con 2 decimales, conceptos, metadata. Agregar validación de RFC (12/13), CURP (18), dirección Stellar (`StrKey.isValidEd25519PublicKey` / contratos `C…`), memo y `CODE:ISSUER` contra la **lista blanca** de activos.
2. **Dinero en centavos** (`parseMoney`, `pesosToCents`) y, para activos Stellar, **enteros de 7 decimales (stroops)**. Las APIs externas usan strings decimales.
3. **Núcleo idempotente** (`ingestPaymentEvent`): generalizarlo a `ingestProviderEvent(provider, event)`. Guardar antes de actuar, UPDATE condicional por estado y manejo de tardío, duplicado y monto menor.
4. **Tablas con `CHECK`** al estilo `000_base.sql`: `ramp_orders` (estado con `CHECK` de la máquina de Etherfuse, `unique(provider, provider_order_id)`, `quote_id unique`), `provider_events` (`unique(provider, dedupe_key)`), `payment_accounts` (`clabe ~ '^[0-9]{18}$'`, `unique(provider, clabe)`), `kyc_profiles` (estado y requisitos), `asset_allowlist` (`code`, `issuer`, `network`, `provider`, `verified_from_toml_at`). Agregar RLS por organización.
5. **Webhooks:** el patrón de `pey-events.js` (verificar firma, responder 500 si falla la base) más un verificador **JCS + HMAC** para Etherfuse y deduplicación propia.
6. **Huella WebAuthn amarrada al monto** (`transferAuth.js`) para aprobar off-ramps. Con P-256 puede convertirse directamente en el **firmante de la wallet embebida de Etherfuse**, o en firmante de una **smart wallet Soroban** (passkey-kit, SEP-45).
7. **Modo demo sin llaves** (`PEY_MOCK`): un `MONI_MOCK` con el mismo pipeline para que la demo nunca falle.

---

## 6. Marco regulatorio mexicano (alto nivel; no es asesoría legal)

| Norma / autoridad | Qué implica para Mongli.mou |
|---|---|
| **Ley Fintech** (DOF 9-mar-2018; última reforma 14-nov-2025) · **CNBV** | Las ITF (IFPE = fondos de pago electrónico, IFC = crowdfunding) necesitan autorización. Mongli.mou **no debe captar ni guardar saldos en pesos de terceros** sin ser IFPE o banco, o sin un socio regulado |
| **Banxico Circular 4/2019** (+ 37/2020) | Bancos e ITF solo pueden hacer operaciones **internas** con activos virtuales, con autorización. No pueden dar intercambio, custodia ni transmisión a clientes. Por eso los socios bancarios y fintech suelen rechazar flujos cripto |
| **Banxico SPEI (Circular 14/2017 y modificaciones)** | Los SPEI dirigidos a **clientes de participantes que operan activos virtuales** se acreditan **después de 24 h** y con validaciones extra (vigencia actual por confirmar con la Circular 2/2025). Afecta la experiencia "instantánea" si Mongli.mou o su socio quedan en esa categoría |
| **LFPIORPI art. 17 fr. XVI** (reforma 16-jul-2025) · **SHCP/UIF/SAT** | El intercambio habitual de activos virtuales por no financieros es **actividad vulnerable**. Aviso cuando la operación sea ≥ **210 UMA** (≈ **24,635 MXN** con la UMA 2026 de 117.31) o la comisión ≥ 4 UMA (≈ 469 MXN). Aviso de operación sospechosa en 24 h |
| **Acuerdo SHCP 7-ago-2026** (en vigor el **30-nov-2026**) | Datos mínimos de originador y beneficiario, incluidos identificadores de wallet (equivalente a *travel rule*). Conservación por **10 años**. Seis meses para que los registrados actualicen datos |
| **Resolución UIF 24-sep-2026** | Nuevos formatos con campos de compraventa de activos virtuales (vigentes el 1-dic-2026). Desde el 1-jun-2027, avisos electrónicos de los arts. 26 Bis–27 |
| **Iniciativa AVE** (sen. Alejandro Murat, 6-may-2026) | Stablecoins referenciadas al peso emitidas solo por **bancos o IFPE autorizados por Banxico**, con reservas 1:1 segregadas y auditadas. **Sigue en comisiones, no es ley.** Si se aprueba, emisores como Brale (MXNe) o tokens tipo MEX podrían necesitar autorización o un emisor local |
| **SAT** | Vender USDC/XLM por MXN es una enajenación gravable con las reglas generales de ISR (no hay ley cripto específica) |
| **Datos personales** | KYC (CURP, RFC, INE, selfie) son datos sensibles: aviso de privacidad, mínimo necesario, cifrado y retención alineada a los 10 años de PLD |

**Lectura práctica:**
- **Beta en testnet:** sin valor real, así que el riesgo regulatorio es mínimo (cuidar el Modo B).
- **Mainnet:** el patrón seguro es **"el proveedor regulado es la contraparte"**. Etherfuse (o Bitso o Koywe) hace el KYC, recibe el SPEI y entrega los tokens. Mongli.mou es software y orquestación, comparte el KYC por Sumsub y cobra un partner fee.
- Aun así, **hay que validar con un abogado fintech** si cobrar un partner fee sobre el intercambio, o guardar llaves de wallets embebidas, convierte a Mongli.mou en sujeto obligado (actividad vulnerable) o en custodio.

---

## 7. Implicaciones para Mongli.mou (ideas accionables)

1. **"Mongli Ramp", una API unificada de rampas:** un solo contrato `quote → order → status → webhook` con adaptadores por proveedor (Etherfuse primero, después Koywe, Bitso Business y MoneyGram). Normaliza estados (`created/funded/claimable/completed/failed/refunded/canceled`), errores RFC 9457 y montos (strings decimales en el borde, enteros por dentro).
2. **El hueco principal es una fachada SEP sobre Etherfuse.** Montar el **Anchor Platform** (SEP-1/10/45/12/6/24/38) detrás del dominio `mongli.mou`. Así **cualquier wallet de Stellar** (Freighter, Lobstr, Vesseo, demo wallet) puede depositar y retirar MXN↔CETES/MEXe/USDC vía SEP-24/6, y Mongli.mou crea por debajo las organizaciones cliente de Etherfuse. Hoy nadie ofrece un anchor MXN estándar con sandbox real. Es un argumento fuerte para Instawards. (Hay que confirmar con Etherfuse que su modelo de socio lo permite.)
3. **Lista blanca de activos verificada en base de datos:** la tabla `asset_allowlist` se llena desde el `stellar.toml` del emisor y desde `lookup/stablebonds`/`supported_assets`, por red (testnet/mainnet). Se rechaza cualquier `CODE:ISSUER` fuera de lista. Protege contra los `MXN` falsos que hay en Horizon y contra el cambio de emisores entre sandbox y producción.
4. **KYC una vez, reusable:** Mongli.mou hace KYC con Sumsub (o lanza el `/idv` de Etherfuse) y lo **comparte por share token** con Etherfuse y otros proveedores. Se valida CURP y RFC en nuestro servidor (formato y dígito) antes de mandarlos, para evitar rechazos `actionRequired`.
5. **Passkeys como firma universal:** la misma passkey P-256 sirve para (a) aprobar transferencias (patrón de KioPay), (b) firmar autorizaciones de la **wallet embebida de Etherfuse** y (c) controlar una **smart wallet Soroban** (passkey-kit, SEP-45). El usuario nunca ve una seed y Mongli.mou no custodia.
6. **Onboarding sin XLM:** usar las órdenes `claimable` de Etherfuse (el `walletSponsor` crea la cuenta y la trustline) o patrocinio de reservas con OpenZeppelin Relayer. El usuario recibe sus primeros CETES o USDC sin haber tocado XLM.
7. **"Tu Mongli rinde":** los saldos ociosos de los clientes de la API pueden quedarse en **CETES** (rendimiento de deuda soberana mexicana, ~5.5 % anual según fuentes de terceros **[sin confirmar]**) o en **MEXe** como "peso estable". Entrar cuesta 0 bps y salir 5 bps, así que el producto de tesorería para pymes se vuelve muy competitivo.
8. **Modelo de negocio con partner fee:** configurar un default (por ejemplo, 25–75 bps) con override por cliente de la API. Conciliar con los *partner statements* (CSV/PDF) de Etherfuse.
9. **Webhooks robustos como producto:** como Etherfuse solo reintenta 3 veces y no reenvía, Mongli.mou agrega (a) cola con reintentos exponenciales hacia los clientes de la API, (b) un *reconciler* que hace `GET /orders` periódicamente y (c) una firma propia uniforme (Standard Webhooks, como Pey) hacia afuera.
10. **"Mongli Sandbox" para desarrolladores:** el modo mock (patrón `PEY_MOCK` de KioPay) más el puente a Etherfuse sandbox con botones "Simular SPEI", "Simular KYC aprobado" y "Simular rechazo" (`Rechazo Ejemplo`). Incluir un servidor MCP propio (como el de Etherfuse) para que agentes de IA integren Mongli.mou.
11. **Ruta MXN→XLM:** Etherfuse no rampa XLM. Implementar *path payment strict receive* USDC→XLM (SDEX/Soroswap) con un límite de slippage validado en el servidor. En testnet, mantener un pequeño market maker propio porque la liquidez es pobre.
12. **Efectivo:** **MoneyGram Ramps** (SEP-24) es la única vía de efectivo madura en Stellar. Pedir allowlist en ramps@moneygram.com, pasar certificación y KYB, y confirmar los países de cash-in (México no está confirmado). Mientras tanto, mostrar el efectivo como "próximamente" con honestidad.
13. **Expansión LATAM con adaptadores ya mapeados:** Koywe (AR/CO/CL/PE), Manteca (BR/AR/CO), Etherfuse Brasil (PIX/TESOURO). El starter pack de la SDF (`ElliotFriend/regional-starter-pack`, TypeScript portable) sirve como **base de código** y referencia de errores reales. Migrar su cliente de Etherfuse de v1 a **v2** antes del 17-ene-2027.
14. **Scorecard público de proveedores:** publicar en Mongli.mou un estado en vivo por proveedor (latencia, tasa de éxito, comisión efectiva), inspirado en el scorecard de dos lentes de la SDF. Diferencia a Mongli.mou como infraestructura "honesta".
15. **Cumplimiento integrado:** registrar por orden los datos que pide el Acuerdo del 7-ago-2026 (originador, beneficiario, wallet) aunque el proveedor sea la contraparte. Conservar 10 años y marcar en la base las operaciones ≥ 210 UMA. Así queda listo un posible registro como actividad vulnerable.
16. **Reuso directo de KioPay en la beta:** copiar `peyValidate.js`, el núcleo `ingestPaymentEvent`, el patrón de `CHECK` y RPC transaccional de Supabase, y `transferAuth.js`. Usar CoDi/Pey **solo** para cobros de comercio en pesos (producto "Mongli Cobros") y Etherfuse para todo lo que toca tokens.

### Roadmap sugerido para esta pieza
| Fase | Entregable |
|---|---|
| Beta testnet (Instawards) | Adaptador Etherfuse v2 sandbox, lista blanca de activos, KYC de prueba, on/off-ramp MXN↔CETES/MEXe/USDC, swap a XLM, webhooks con reconciliación, demo con passkey y "Simular SPEI" |
| Beta+ | Fachada SEP-24/6/38 + SEP-10/45 con el Anchor Platform sobre Etherfuse; adaptador Koywe (USDC); Mongli Sandbox con MCP |
| Mainnet (tras el award) | Etherfuse producción con KYB real, partner fee, opinión legal sobre la LFPIORPI, efectivo con MoneyGram si México califica, Bitso Business como segunda fuente de liquidez |

---

## 8. Preguntas abiertas para confirmar
1. ¿Etherfuse permite que un socio exponga sus rampas como **anchor SEP** con su propia marca? ¿Hay contrato de socio o revenue share además del partner fee?
2. ¿Cuál es el estado oficial de **MXNe** en Stellar y el plan de **MEXe** (liquidez, rampa directa MXN↔MEXe en la API)?
3. ¿Cuál es la figura regulatoria de Etherfuse en México y qué obligaciones PLD asume frente a los clientes del socio?
4. ¿Los términos de **Pey** permiten usar CoDi para compras de activos virtuales? ¿Cuándo llega su sandbox?
5. ¿En qué países hay **cash-in** de MoneyGram Ramps hoy, y México está incluido?
6. ¿Sigue vigente la regla de **24 h** de SPEI para clientes de proveedores de activos virtuales tras la Circular 2/2025?
7. ¿Cuáles son los montos actuales de las comisiones de `walletSponsor` y de bridge, y los límites de producción por riel SPEI (`GET` de amount limits)?

---

## Fuentes

**Etherfuse**
- https://docs.etherfuse.com/llms.txt
- https://docs.etherfuse.com/overview
- https://docs.etherfuse.com/initial-setup.md
- https://docs.etherfuse.com/test-environment.md
- https://docs.etherfuse.com/migration-guide.md
- https://docs.etherfuse.com/fees.md
- https://docs.etherfuse.com/glossary.md
- https://docs.etherfuse.com/mcp-overview.md
- https://docs.etherfuse.com/guides/chains/stellar.md
- https://docs.etherfuse.com/guides/countries/mexico.md
- https://docs.etherfuse.com/guides/embedded-wallets.md
- https://docs.etherfuse.com/guides/verifying-webhooks.md
- https://docs.etherfuse.com/guides/onboarding.md
- https://docs.etherfuse.com/guides/user-launch-flows.md
- https://support.etherfuse.com/articles/3367253525-transaction-fees
- https://api.etherfuse.com/lookup/stablebonds y https://api.sand.etherfuse.com/lookup/stablebonds (consultadas el 5-dic-2026 UTC)
- https://etherfuse.com/.well-known/stellar.toml
- https://etherfuse.com/products/fx
- https://etherfuse.substack.com/p/etherfuse-introduces-real-mxn-mxne
- https://app.etherfuse.com/legal/dev-docs
- https://bond-qaggap4of-etherfuse.vercel.app/legal

**MXNe y Brale**
- https://brale.xyz/blog/introducing-mxne
- https://prnewswire.com/news-releases/brale-releases-mxne-the-first-mexican-peso-backed-stablecoin-on-solana--stellar-302152053.html
- https://brale.xyz/case-studies/etherfuse
- https://defillama.com/stablecoin/real-mxn
- Horizon: https://horizon.stellar.org/assets?asset_code=MXNe (también MEXe, MXN y MEX), consultado el 4/5-dic-2026

**Stellar y ecosistema**
- https://stellar.org/blog/ecosystem/stellar-i-awards-2025
- https://stellar.org/blog/ecosystem/the-worlds-government-debt-is-coming-onchain-its-choosing-stellar
- https://messari.io/report/stellar-ecosystem-overview
- https://app.blockworks.com/report/state-of-stellar-q1-2026
- https://decrypt.co/240957/etherfuse-raises-3m-to-bring-emerging-market-debt-on-chain
- https://www.theblock.co/post/306490/tokenization-platform-etherfuse-funding-valuation
- https://www.anchorage.com/press-room/anchorage-digital-supports-custody-for-tokenized-cetes-etherfuses-tokenized-mexican-government-debt-on-stellar
- https://lumenloop.com/news/tokenized-etherfuse-moved-stellar-held-anchorage
- https://github.com/kaankacar/stellar-ai-guide-mx (guía DevRel de la SDF, Hack+ Alebrije CDMX 2026)
- https://github.com/ElliotFriend/regional-starter-pack (`src/lib/anchors/*`, `src/lib/config/anchors.ts`)
- https://regional-starter-pack.vercel.app/regions/mexico
- https://github.com/carstenjacobsen/ai-passkeys-integration
- https://github.com/carstenjacobsen/ai-etherfuse-integration
- https://developers.stellar.org/docs/platforms/anchor-platform
- https://developers.stellar.org/docs/tools/ramps/moneygram
- https://anchors.stellar.org/
- https://stellar.org/blog/tools-solutions/anchor-directory-guide-finding-interoperable-asset-issuers-on-off-ramps-stellar

**Otras rampas**
- https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps
- https://thedefiant.io/converge/tradfi-and-fintech/moneygram-ramps-goes-live-on-solana-with-cash-in-in-only-25-countries
- https://theblock.co/post/403320/moneygram-debuts-mgusd-stablecoin-on-stellar-for-its-global-payments-network
- https://apidocs.bridge.xyz/get-started/guides/move-money/mxn-spei-integration-guide
- https://stellar.org/case-studies/airtm-x-bridge-case-study
- https://docs.koywe.com/documentation/supported-currencies-payment-methods
- https://www.stellar.org/blog/latam-crypto-exchange-bitso-to-integrate-stellar-usdc
- https://stellar.org/felix-bitso
- https://blindpay.com/resources/more/usdc-to-mxn-routes-2026
- https://refreshmiami.com/news/alfred-pay-is-on-a-mission-to-build-bridges-between-legacy-and-stablecoin-rails-across-latin-america/
- https://transak.com/buy/xlm/mexico
- https://blockworks.co/news/kado-software-acquisition-swapped-dot-com
- https://docs.kado.money/integrations/customizing-your-integration/integrate-stellar-sep-24-anchor
- https://stellar.org/case-studies/vesseo
- https://www.spark.money/research/stablecoin-corridor-us-mexico-remittance

**KioPay y Pey (locales y oficiales)**
- `/Users/alfa/Documents/personal/kiopay/docs/PAGOS.md`
- `/Users/alfa/Documents/personal/kiopay/docs/INTEGRACION-COBROS.md`
- `/Users/alfa/Documents/personal/kiopay/api/codi/qr.js`
- `/Users/alfa/Documents/personal/kiopay/api/codi/status.js`
- `/Users/alfa/Documents/personal/kiopay/api/webhooks/pey-events.js`
- `/Users/alfa/Documents/personal/kiopay/lib/peyValidate.js`
- `/Users/alfa/Documents/personal/kiopay/lib/cobros/core.js`
- `/Users/alfa/Documents/personal/kiopay/lib/transferAuth.js`
- `/Users/alfa/Documents/personal/kiopay/supabase/*.sql`
- https://docs.pey.mx/docs/api/codi-api

**Regulación México**
- https://achivx.org/regulation/mexico/ (resumen con referencias al DOF: Ley Fintech, Circular 4/2019, LFPIORPI, Acuerdo del 7-ago-2026 y resolución UIF del 24-sep-2026)
- https://blockvoz.xyz/mexico-stablecoin-peso-iniciativa-ave-senado-2026/
- https://www.banxico.org.mx/sistemas-de-pago/6--acciones-regulatorias-po.html
- https://cms.law/en/int/expert-guides/cms-expert-guide-to-crypto-regulation/mexico
- https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2026/uma/uma2026.pdf (UMA 2026 = 117.31 MXN diarios)
- https://www.banxico.org.mx/publicaciones-y-prensa/reportes-sobre-el-sistema-financiero/recuadros/%7B4684197A-E3C8-1E7E-A4D5-3972E6EBAC3E%7D.pdf
