# 06 · Mapa técnico de la infraestructura de Stellar para desarrolladores (2025-2026)

> Investigación para Mongli.mou. Fecha de corte: **4 de diciembre de 2026**.
> Método: documentación oficial (developers.stellar.org, stellar.org/blog), repos de GitHub leídos con `gh`, y **consultas en vivo** a la red (Horizon de mainnet, RPC público de mainnet y RPC de testnet del SDF) para confirmar versiones, límites y tarifas. Lo que no pude confirmar está marcado como **(sin confirmar)**.
> Documentos hermanos: `01-accesly.md`, `02-pollar.md`, `03-stellar-reinbet.md` (qué es "Stellar reinbet"), `07-infra-como-servicio.md`.

---

## 0. Resumen en 12 líneas

1. **La red está en Protocol 30 "Bell"** en mainnet y testnet (lo verifiqué en vivo: Horizon `30.0.1`, core `30.0.0`, RPC `30.0.1`). Los ledgers siguen cerrando cada ~5 s.
2. En 2025-2026 hubo **ocho upgrades** (P23 a P30). Los que más nos importan son la ejecución en paralelo y los eventos unificados (P23), el SAC que crea trustlines (P26), la delegación de firmas para smart accounts (P27), las direcciones **muxed de contrato `W…`** (P30) y la criptografía ZK y poscuántica (P25, P26 y P30).
3. **Horizon está "cerca del fin de vida"**, pero no tiene fecha de apagado. **Stellar RPC** es el camino oficial. El SDF **no hospeda RPC de mainnet**, así que en producción necesitamos un proveedor o un nodo propio. RPC guarda ~7 días de historia, así que para historia larga hace falta un indexador, Galexie o Hubble.
4. **Launchtube está retirado** desde marzo de 2026. Lo reemplazan **OpenZeppelin Relayer** y **Stellar Channels** (servicio administrado por OZ para patrocinar comisiones).
5. El stack recomendado de smart wallets es **Smart Account Kit (v0.11.0) + contratos Smart Account de OpenZeppelin (`stellar-accounts` v0.8.0) + passkeys (secp256r1) + Relayer**. Ninguno está auditado de punta a punta.
6. **Freighter ahora se llama Varial** (oct-2026). Stellar Wallets Kit va en v2.8 y ya lo lista así.
7. Los SEPs clave para rampas son **1, 10/45, 12, 6, 24, 31 y 38**. Los SEPs nuevos que nos sirven son **SEP-45** (autenticación de cuentas contrato), **SEP-59** (dar CLABE/SPEI o direcciones de depósito a un wallet), **SEP-61** (alta de trustlines sin fricción) y **SEP-60** (descubrimiento de wallets).
8. **Anchor Platform 5.0.1** ya soporta SEP-45 y usa stellar-rpc. **Stellar Disbursement Platform 7.1.0** trae wallets embebidas con passkeys, integración con Bridge y varias cuentas de dispersión.
9. Stablecoins: **USDC** (nativo; **CCTP V2 en vivo desde el 19-may-2026**), **EURC**, **USDT0**, MGUSD (Bridge/MoneyGram) y CETES tokenizados de **Etherfuse** (MXN por SPEI).
10. Oráculos: **Reflector** (gratis cada 5 min, SEP-40), RedStone, Band, DIA, Pyth y **Chainlink Data Feeds/Streams** (en mainnet desde oct-2026; **CCIP todavía no**).
11. **Pagos para agentes de IA:** x402 y MPP ya tienen soporte en Stellar (facilitador por OZ Relayer).
12. **Para Mongli.mou:** reutilizar el protocolo base, los contratos de OZ, el Relayer, Anchor Platform y los oráculos. Construir nuestra capa de **API unificada multi-tenant**: rampas MXN con KioPay/CoDi, ledger con validaciones fuertes en la base de datos, webhooks, KYC, verificación de correo, cuentas de wallet y reportes.

---

## 1. Estado actual de la red (verificado en vivo el 4-dic-2026)

| Dato | Mainnet | Testnet | Cómo lo verifiqué |
|---|---|---|---|
| Protocolo | **30** | **30** | `horizon.stellar.org/` y `getNetwork`/`getVersionInfo` de RPC |
| Stellar Core | 30.0.0 | 30.0.0 | ídem |
| Horizon / RPC | 30.0.1 / 30.0.1 | 30.0.1 | ídem |
| Cierre de ledger | ~5 s (`ledgerTargetCloseTimeMilliseconds = 5000`) | 5000 ms | config `CONTRACT_SCP_TIMING` vía `getLedgerEntries` |
| Comisión base (inclusion fee mínima) | 100 stroops = 0.00001 XLM | 100 stroops (p50 = 100, p99 = 200) | `/ledgers` de Horizon y `getFeeStats` |
| Reserva base | 0.5 XLM (5,000,000 stroops). Cuenta mínima = 2 × 0.5 = 1 XLM | igual | `/ledgers` (`base_reserve_in_stroops`) |
| Operaciones clásicas por ledger | 1,000 (`max_tx_set_size`) | 200 (según docs) | Horizon + docs de redes |
| Tx Soroban por ledger | 2,000 (`ledgerMaxTxCount`) | 2,000 | config `CONTRACT_EXECUTION_LANES` |
| Actividad observada | ~250-300 tx exitosas y ~600-900 ops por ledger | — | últimos 5 ledgers (65,828,841-845) |

Dato curioso: en mainnet la lista de **llaves congeladas por la red (CAP-77)** ya tiene entradas. Vi al menos tres. Es decir, el mecanismo de congelar ledger keys por voto de validadores ya se usó. No investigué a qué cuentas corresponden **(sin confirmar)**.

---

## 2. Línea de tiempo de protocolos (lo nuevo y lo que importa)

| Protocolo | Nombre | Mainnet | CAPs | Qué significa para una empresa de infraestructura |
|---|---|---|---|---|
| 20 | — | 19-mar-2024 | CAP-46 (Soroban) | Nacen los contratos inteligentes en Rust/Wasm. |
| 21 | — | 18-jun-2024 | 51, 53, 54, 55, 56 | **CAP-51 secp256r1**: hace posibles las **passkeys** on-chain. Extensión de TTL y costos más bajos. |
| 22 | — | 5-dic-2024 | 58, 59 | **Constructores** en contratos (despliegue + init atómico) y BLS12-381. |
| 23 | **Whisk** | 3-sep-2025 | 62, 63, 65, 66, 67, 68, 69, 70 | **Ejecución paralela** (CAP-63), **eventos unificados clásico + Soroban** (CAP-67: pagos clásicos emiten eventos `transfer/mint/burn` como los del SAC), archivado de estado "live" (CAP-62), caché de Wasm, `get_executable` (CAP-68), conversiones String/Bytes y tiempos de ledger configurables (CAP-70). |
| 24 | — | 22-oct-2025 | — | Parche de estabilidad: arregló un bug de archivado de estado introducido en Whisk. |
| 25 | **X-Ray** | 22-ene-2026 | 74, 75 | **BN254** y **Poseidon/Poseidon2**: primitivas de conocimiento cero (pruebas ZK verificables en contrato). **Cambio importante para Go**: el SDK se mudó a `github.com/stellar/go-stellar-sdk`. |
| 26 | **Yardstick** | 6-may-2026 | 73, 77, 78, 79, 80, 82 | **CAP-73: el SAC puede crear trustlines de cuentas G** (`trust()`), y una transferencia de XLM por SAC puede **crear la cuenta destino**. CAP-77: congelar ledger keys por consenso. CAP-78: TTL v2 más preciso. CAP-79: conversiones de strkey con muxed. CAP-80: más funciones BN254/BLS. CAP-82: aritmética 256 bits con chequeo de overflow. |
| 27 | **Zipper** | 8-jul-2026 | 71-01, 71-02 | **CAP-71-01: delegación de autenticación** para cuentas custom (una sola entrada de auth con varios firmantes delegados, sin replays entre cuentas). **CAP-71-02: credenciales `ADDRESS_V2`** atadas a la dirección del firmante. JS: `@stellar/stellar-base` se consolida dentro de `@stellar/stellar-sdk`. |
| 28 | **Adapter** | 16-sep-2026 | 83, 85, 86 | Consenso más rápido con ledgers vacíos (CAP-83). **Actualizaciones atómicas de flotas de contratos** con ejecutables externos (CAP-85, `CONTRACT_EXECUTABLE_EXTERNAL_REF`). Datos amigables a migraciones (CAP-86, sparse maps). Los validadores necesitan NTP. El SDK JS v17 construye credenciales V2 por omisión. |
| 29 | — | 1-oct-2026 | — | Parche de seguridad crítico de Core, sin cambios XDR. |
| 30 | **Bell** | 23-nov-2026 | 84, 87, 88 | **CAP-84: direcciones muxed de contrato (prefijo `W`)** = contrato + ID de 64 bits. **CAP-87: verificación de firmas poscuánticas ML-DSA (FIPS 204)** en contratos. **CAP-88: tiempos de cierre con resolución de milisegundos** en el header (los time bounds siguen en segundos; dos ledgers seguidos pueden caer en el mismo segundo). |

**Lecciones prácticas:**
- Stellar saca un upgrade cada ~2 meses. Cada uno exige **actualizar el SDK antes del voto de testnet y luego de mainnet**. Si decodificamos XDR crudo (indexadores propios), hay que regenerar los tipos (P28 y P30 rompieron decodificadores viejos).
- Necesitamos un **proceso de upgrades** dentro de Mongli.mou: Renovate/Dependabot, CI contra Futurenet/Testnet y un checklist por protocolo.

---

## 3. Soroban (contratos inteligentes)

### 3.1 Cómo funciona
- Contratos en **Rust → Wasm** con `soroban-sdk` (hoy **v30.0.0**, publicado el 24-nov-2026). El target de build es `wasm32v1-none`.
- **Simulación obligatoria:** todo `InvokeHostFunction` se simula primero con `simulateTransaction` (RPC). La simulación devuelve el *footprint* (llaves que se leen y escriben), los recursos y la tarifa de recursos, y las entradas de autorización que hay que firmar.
- **Autorización:** `address.require_auth()` en el contrato. Para cuentas G la firma es Ed25519 normal. Para cuentas contrato (C) se llama a `__check_auth` del contrato cuenta. Así funcionan passkeys, multisig, límites de gasto y session keys.
- **Almacenamiento:** `instance` (configuración del contrato), `persistent` (balances, datos que se archivan si expira su TTL y se pueden restaurar) y `temporary` (nonces, cotizaciones y sesiones que se borran al expirar). **Cada entrada paga "renta"** con su TTL. Si no se extiende, se archiva (persistente) o se pierde (temporal).
- **Eventos:** desde P23 (CAP-67) hay un solo formato de eventos para pagos clásicos y Soroban. Eso permite indexar **todos** los movimientos de USDC o XLM solo con `getEvents`/`queryEvents`.
- **Constructores** (P22): `__constructor` se ejecuta al desplegar, sin ventana de "init" atacable.
- **Funciones criptográficas del host:** Ed25519, secp256k1, **secp256r1 (passkeys)**, BLS12-381, **BN254**, **Poseidon/Poseidon2**, **ML-DSA-44/65/87**, SHA-256 y Keccak.

### 3.2 Límites de Soroban en mainnet (leídos en vivo de la configuración de red)

| Límite | Por transacción | Por ledger |
|---|---|---|
| Instrucciones de CPU | 400,000,000 | 580,000,000 |
| Memoria | 40 MiB (41,943,040 bytes) | — |
| Entradas leídas de disco | 200 | 2,000 |
| Bytes leídos de disco | 200,000 | 400,000 |
| Entradas escritas | 200 | 2,000 |
| Bytes escritos | 132,096 | 297,000 |
| Entradas en el footprint | 400 | — |
| Tamaño de la transacción | 132,096 bytes | 864,000 bytes |
| Eventos de contrato | 16,384 bytes | — |
| Tamaño máximo de un contrato Wasm | 131,072 bytes (128 KiB) | — |
| Tamaño de una llave / de una entrada | 250 bytes / 65,536 bytes | — |
| Tx Soroban por ledger | — | 2,000 |
| "Clusters" paralelos dependientes | — | 3 |

**TTL y archivado (mainnet):** TTL mínimo persistente = 2,073,600 ledgers (~120 días). TTL mínimo temporal = 17,280 ledgers (~1 día). TTL máximo = 3,110,400 ledgers (~180 días). En **testnet** los mínimos son mucho menores (7 días persistente y 1 hora temporal), así que en testnet las cosas expiran más rápido.

### 3.3 Tarifas (mainnet, en stroops; 1 XLM = 10,000,000 stroops)
Una transacción Soroban paga **comisión de inclusión** (subasta, mínimo 100) **+ comisión de recursos**. Los parámetros actuales son:

| Recurso | Tarifa |
|---|---|
| CPU | 3 stroops por cada 10,000 instrucciones (`feeRatePerInstructionsIncrement`) |
| Leer una entrada de disco | 781 por entrada + 223 por KB |
| Escribir una entrada | 1,250 por entrada + 437 por KB |
| Historia (tamaño de la tx) | 2,029 por KB |
| Ancho de banda (tamaño de la tx) | 203 por KB |
| Eventos | 2,500 por KB |
| Renta | Dinámica: depende del tamaño total del estado Soroban contra un objetivo de 3 GB en mainnet (crece con `sorobanStateRentFeeGrowthFactor = 5000`). Denominadores: persistente 1,215 y temporal 2,430. |

En la práctica, una transferencia de token Soroban cuesta del orden de **décimas de centavo de dólar**. Un pago clásico cuesta 100 stroops (0.00001 XLM). El costo real hay que medirlo con `simulateTransaction` porque la renta cambia. Los valores exactos están en `stellar network settings` (CLI) y en lab.stellar.org/network-limits.

### 3.4 Estándares de contrato
- **SEP-41** (interfaz de token: `transfer`, `approve`, `balance`, `decimals`…). La implementa el **SAC** y casi todos los tokens Wasm.
- **SEP-46/47/48** (metadatos, descubrimiento de interfaces y especificación de interfaz de contratos).
- **SEP-49** (contratos actualizables), **SEP-50** (NFT), **SEP-56** (vaults tokenizados, en FCP), **SEP-57** (T-REX / tokens regulados tipo ERC-3643), **SEP-58** (builds reproducibles para verificación) y **SEP-62** (dónde guardar `name/symbol/decimals` en storage; el 89.7 % de los tokens Wasm de mainnet ya lo hace).

### 3.5 OpenZeppelin Stellar Contracts (v0.8.0, oct-2026)
Crates en crates.io:

| Crate | Qué trae |
|---|---|
| `stellar-tokens` | Fungible, NFT, RWA y vaults |
| `stellar-access` | Roles y ownable |
| `stellar-accounts` | **Smart accounts** con firmantes, reglas de contexto y políticas |
| `stellar-contract-utils` | Pausable, upgradeable y cripto |
| `stellar-macros` | Macros como `#[only_owner]` y `#[when_not_paused]` |
| `stellar-governance` | Governor, votos y timelock |
| `stellar-finance` | Vesting |
| `stellar-fee-abstraction` | **Pagar comisiones en USDC** con un contrato `FeeForwarder` y un relayer |
| `stellar-confidential` | **Token confidencial**: saldos cifrados (Pedersen sobre Grumpkin) con pruebas Noir/UltraHonk, auditor y hooks de cumplimiento. Montos privados, direcciones visibles. |
| `zk-email` (en desarrollo, no publicado) | **Registro DKIM on-chain para verificar correos con zkEmail**. Encaja directo con la "verificación de correos" que pidió el usuario. |

La versión 0.7.0 tiene auditoría. La v0.8.0 es posterior a esa auditoría.

---

## 4. Acceso a datos: RPC, Horizon, Galexie, Hubble e indexadores

### 4.1 Stellar RPC (antes Soroban RPC)
- JSON-RPC. Métodos: `getEvents`, **`queryEvents` (beta**, cursores que no expiran, orden ascendente o descendente; sucesor de getEvents), `getFeeStats`, `getHealth`, `getLatestLedger`, `getLedgerEntries` (hasta 200 llaves por llamada), `getLedgers`, `getNetwork`, `getTransaction`, `getTransactions`, `getVersionInfo`, `sendTransaction` y `simulateTransaction`. Con `xdrFormat: "json"` regresa el XDR ya decodificado.
- **Retención: ~7 días.** "RPC Archive" (historia completa) solo aplica a `getLedgers` con ciertos proveedores.
- **Endpoints del SDF solo para testnet y futurenet:** `https://soroban-testnet.stellar.org` y `https://rpc-futurenet.stellar.org`. **No hay RPC de mainnet del SDF.**
- **Proveedores de mainnet:** Blockdaemon, Validation Cloud, QuickNode, NowNodes, Gateway, Ankr, Infstones, Obsrvr, Nodies, OnFinality, Lightsail (Quasar), Uniblock, Exaion, Alchemy, GetBlock, node101, Spectrum y Chainstack. Hay endpoints públicos gratis como `mainnet.sorobanrpc.com` (lo usé para esta investigación), Gateway, Nodies, Liquify y Lightsail.
- Los **eventos clásicos** (pagos no Soroban) solo salen por `getEvents` si el Core del nodo corre con `EMIT_CLASSIC_EVENTS=true`. Para ledgers de P22 o anteriores hace falta además `BACKFILL_STELLAR_ASSET_EVENTS=true`. Si un proveedor no lo activa, no vemos pagos clásicos.

### 4.2 Horizon
- REST. El SDF lo hospeda para mainnet, testnet y futurenet con **1 año de historia**.
- Estado oficial: **"nearing end-of-life in favor of RPC"**, sin fecha de apagado publicada. Sigue recibiendo versiones por protocolo (30.0.1). Algunos proveedores de datos ya fijaron sus propias fechas (Allium migró sus tablas antes del 10-jul-2026).
- **Recomendación:** no construir nada nuevo que dependa solo de Horizon. Úsalo como respaldo (por ejemplo, para la verificación del historial de creación en smart-account-kit) y migra a RPC + indexador.

### 4.3 Historia completa y analítica
- **Galexie:** exporta cada ledger como XDR a un *data lake* (GCS/S3). Hay data lakes públicos de terceros.
- **Ingest SDK + Processors (Go):** sirven para construir nuestro propio indexador sobre Galexie o RPC.
- **Hubble:** dataset público en BigQuery con historia completa (no es tiempo real). Incluye tablas de precios de Reflector.
- **Indexadores de terceros** (según la página oficial): Alchemy (Data API), **Allium (Portfolio APIs; fecha objetivo Q1-2026)**, OBSRVR (Gateway y Flow en beta privada), **The Graph Substreams** (sí soporta Stellar; los subgraphs no), **Goldsky Turbo** (reemplaza a Mirror), **Mercury** (Retroshades y Classic por GraphQL; en 2025 se rehízo como "light clients" open source; estado comercial 2026 **sin confirmar**), **SubQuery** (+ OnFinality) y **Space and Time** (Proof of SQL, desde Q4-2025).

---

## 5. SDKs y herramientas (versiones a dic-2026)

| Herramienta | Versión | Notas |
|---|---|---|
| `@stellar/stellar-sdk` (JS/TS) | **v17.5.0** (2-dic-2026) | v17.4+ soporta direcciones `W`. Absorbe `stellar-base`. Su representación XDR interna cambió (en mis pruebas `toXdrObject()` regresa objetos planos). |
| `soroban-sdk` (Rust) | **v30.0.0** | Para contratos. |
| Go | `github.com/stellar/go-stellar-sdk` **v0.9.0** | Repo nuevo desde P25. |
| Python (`stellar-sdk`, StellarCN) | **17.0.1** | Mantenido por la comunidad. |
| Java | **6.0.0** | Lo usa Anchor Platform. |
| iOS, PHP, C#/.NET, Flutter y Elixir | Comunitarios | Revisar compatibilidad en cada upgrade. |
| **Stellar CLI** | **v30.0.1** | Ver abajo. |
| **Stellar Wallets Kit** (Creit Tech) | **v2.8.0** | Por JSR (`@creit-tech/stellar-wallets-kit`). Soporta xBull, Albedo, **Varial (antes Freighter)**, Rabet, WalletConnect, Lobstr, Hana, HOT, Klever, OneKey y Bitget. Lo usan Stellar Lab y Blend. |
| **Scaffold Stellar** (`theahaco/scaffold-stellar`) | CLI v0.0.34 | Genera contratos + frontend + clientes tipados sincronizados. |
| Stellar Lab | lab.stellar.org | Construye, firma y envía transacciones. Muestra los límites de red. |
| IA | **Raven** (MCP remoto del SDF, raven.stellar.org), Stellar Docs MCP, skills oficiales `stellar/stellar-dev-skill` y skills.stellar.org | `stellar-build` es comunitario (kaankacar), no del SDF. |

**Stellar CLI (grupos de comandos):** `contract` (build, optimize, deploy, upload, invoke, **bindings** TS/Rust/Python, alias, extend, restore, inspect, fetch, asset deploy), `keys` (generate, fund con Friendbot), `network` (add/use/health/info/**settings**), `container` (Quickstart en Docker: red local), `tx` (new/sign/simulate/send/edit/decode), `token` (transfer, mint, clawback, set-authorized…), `events`, `ledger`, `snapshot` (para tests con estado real), `xdr`, `strkey`, `message sign/verify` (SEP-53), `fees`, `plugin`, `skill` y `doctor`.

---

## 6. Cuentas, direcciones y UX sin fricción

### 6.1 Tipos de dirección
| Prefijo | Qué es |
|---|---|
| `G…` | Cuenta clásica Ed25519 |
| `M…` | **Cuenta muxed** (CAP-27/SEP-23): G + ID de 64 bits. Una sola cuenta ómnibus con subcuentas virtuales, sin memo. |
| `C…` | Contrato (incluye smart wallets) |
| `W…` | **Contrato muxed** (CAP-84, P30): C + ID de 64 bits. Solo se acepta donde el contrato declara `MuxedAddress` (por ejemplo en `transfer` del SAC). No sirve como llave de storage. |

Para una plataforma multi-tenant, **M y W son oro**: una sola cuenta o contrato custodio por cliente, con un ID por usuario final. Los eventos CAP-67 traen `to_muxed_id`, así que la conciliación es exacta.

### 6.2 Patrocinio (que el usuario no necesite XLM)
- **Reservas patrocinadas (CAP-33):** `BeginSponsoringFutureReserves` … `EndSponsoringFutureReserves` en la misma transacción, firmada por las dos partes. Se puede crear una cuenta con **saldo 0**, con trustlines y signers pagados por nosotros, y reasignar o revocar el patrocinio con `RevokeSponsorship`. **Solo cubre reservas de cuentas G.** No cubre comisiones ni storage de contratos.
- **Fee-bump (CAP-15):** envolvemos la transacción del usuario y pagamos la comisión.
- **Para Soroban/smart wallets:** un **relayer** es la cuenta origen y paga. El usuario solo firma la entrada de autorización.
- **Abstracción de comisiones** (`stellar-fee-abstraction` de OZ): el usuario paga la comisión **en USDC** y el relayer cobra en ese token.
- **CAP-73 (P26):** una transferencia SAC de XLM puede **crear la cuenta destino**, y el SAC puede crear trustlines (`trust()`). Esto reduce los pasos de alta.
- **SEP-61 (Trustline Onboarder, borrador):** estándar para que un tercero (exchange o wallet) dé de alta al usuario en un activo clásico con **una firma o ninguna**. Se apoya en CAP-73 y en reservas patrocinadas.

### 6.3 Claimable balances (CAP-23)
Sirven para mandar fondos a alguien que **todavía no tiene trustline o cuenta**. El fondo queda "reclamable" con predicados de tiempo (absoluto o relativo, AND/OR/NOT). Son útiles para pagos por correo o teléfono ("te mandé dinero, reclámalo") y reembolsos con vencimiento. La reserva la paga quien crea el saldo y se le devuelve cuando se reclama.

### 6.4 Smart wallets con passkeys (estado dic-2026)
| Pieza | Estado | Notas |
|---|---|---|
| **Contratos Smart Account de OZ** (`stellar-accounts`) | v0.8.0 (hash `c514d35e…`) | Reglas de contexto (Default, CallContract, CreateContract, CreateContractExternalRef), firmantes `Delegated(G)` o `External(verificador)` y políticas (umbral, umbral ponderado, límite de gasto). |
| **Smart Account Kit** (`stellar/smart-account-kit`) | **v0.11.0** (27-nov-2026) | SDK TS oficial. Passkeys WebAuthn, Ed25519 y G delegadas. Validación del lado cliente. Proxy relayer para operaciones sin gas. Almacenamiento IndexedDB. Requiere Node ≥22.12 y stellar-sdk ^17.4. **"Unaudited integration software"**: su propio README pide limitar saldos y permisos. |
| **Passkey Kit** (ahora `stellar/passkey-kit`) | v0.20.1 | Más "hackeable" y con su propio contrato wallet. **Sin auditoría independiente.** |
| **Launchtube** | **Retirado** (repo archivado el 9-mar-2026) | No usar. |
| **OpenZeppelin Relayer** | v1.10.0 (AGPL-3.0) | Autohospedable. Maneja comisiones, *channel accounts* (envío en paralelo) y secuencias. Firmantes: keystore local, Google Cloud KMS o Turnkey. Plugins: **Channels** y **facilitador x402**. |
| **Stellar Channels** (administrado por OZ) | Testnet: `channels.openzeppelin.com/testnet` (llave en `/testnet/gen`) | OZ paga las comisiones con "fair use". La URL de mainnet y los precios **no aparecen en la página oficial (sin confirmar)**. API: `submitSorobanTransaction({func, auth})` y `submitTransaction({xdr})`. |
| **CAP-71 (P27)** | En mainnet | Delegación de firmantes en una sola entrada y credenciales V2. Transacciones más chicas para multisig/passkeys. Desde P28 los SDKs construyen V2 por omisión. |
| **SEP-45** | Borrador v0.1.1; ya implementado en Anchor Platform y SDP | Autenticación web (JWT) para cuentas **C**. SEP-10 cubre G y M. Para servir a todos hay que implementar las dos. |

**Riesgo del deployer compartido:** smart-account-kit usa por omisión un deployer determinista con **llave pública conocida**, que solo firma. Nunca se debe fondear. Si usamos un deployer propio, las direcciones de las wallets cambian, así que hay que decidirlo desde el día 1.

---

## 7. Pagos, liquidez y activos

### 7.1 Primitivas clásicas (siguen siendo lo más barato y rápido)
- **Payment**, **PathPaymentStrictSend/StrictReceive** (conversión atómica por rutas de hasta 5 saltos por el SDEX y los AMMs), **ManageBuy/SellOffer** (libro de órdenes nativo), **AMM de producto constante** (CAP-38: `LiquidityPoolDeposit/Withdraw`), **clawback** (CAP-35) y **autorización de trustlines** (`AUTH_REQUIRED`, `AUTH_REVOCABLE`, CAP-18/29). **SEP-8** cubre activos regulados con aprobación por transacción.
- **Time bounds, ledger bounds y min seq age** (CAP-21) permiten pagos programados y prefirmados.

### 7.2 DeFi de Soroban relevante
- **Aquarius:** el DEX más grande por volumen y TVL en 2026.
- **Soroswap:** agregador con SDK TS. Enruta por Soroswap AMM, Aquarius, Phoenix y SDEX.
- **Blend:** préstamos; TVL de ~$80M a ~$160M en 2026 según la fecha.
- **DeFindex:** vaults sobre Blend. **Stellar Broker** y LumAgg: routers.
- Cifras de DefiLlama que varían según el corte; tomarlas como orden de magnitud.

### 7.3 Stablecoins y activos
| Activo | Emisor (mainnet) | Notas |
|---|---|---|
| **USDC** | `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` (testnet: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`) | Nativo desde 2021. **CCTP V2 en vivo desde el 19-may-2026** (quema y acuñación con 23 cadenas). **USDC en Stellar tiene 7 decimales; las demás cadenas CCTP usan 6.** El forwarding service solo cubre salidas desde Stellar; las entradas aún no se soportaban a jul-2026. |
| **EURC** | `GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2` (testnet: `GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO`) | Circle. |
| **USDT0** | Tether vía LayerZero | En vivo en Stellar (2026). Ramp Network fue socio de lanzamiento. |
| **MGUSD** | Bridge para MoneyGram (jun-2026) | Según un artículo secundario (Eco). |
| **CETES tokenizados / MXN** | Etherfuse | Rampa MXN↔Stellar por **SPEI** (México en vivo). Los emisores cambian entre sandbox y producción: **no hardcodear**. RedStone publica feed de CETES. |

El **SAC** (Stellar Asset Contract) le da a cualquier activo clásico una interfaz SEP-41 para Soroban. Se despliega una vez por activo y cualquiera puede desplegarlo. Funciones de admin: `mint`, `clawback`, `set_authorized`, `set_admin` y `trust` (P26). Los saldos de cuentas G viven en trustlines (i64) y los de contratos C en storage (i128).

---

## 8. Anchors, rampas y SEPs

### 8.1 SEPs que importan para Mongli.mou
| SEP | Para qué | Estado |
|---|---|---|
| **1** stellar.toml | Descubrir servicios, llaves y activos del dominio | Active |
| **6** Deposit/Withdrawal API | Rampa **programática** (sin webview) | Active |
| **7** URI `web+stellar:` | Pedir firmas o pagos por QR o deep link (análogo a CoDi) | Active |
| **9 / 12** KYC | Campos estándar + API de KYC | Active |
| **10** Web Auth (G/M) | JWT firmando un reto | Active |
| **45** Web Auth (C) | JWT para smart wallets | Draft (ya implementado en AP/SDP) |
| **24** Hosted Deposit/Withdrawal | Rampa **interactiva** (webview del anchor) | Active |
| **31** Cross-border | Remesas B2B anchor↔anchor | Active |
| **38** Anchor RFQ | Cotizaciones firmadas (precio firme por tiempo) | Draft |
| **40** Oráculos | Interfaz de consumo de precios | Draft |
| **41** Token | Interfaz de tokens Soroban | Draft (estándar de facto) |
| **43 / 60** | API estándar de wallets web + descubrimiento por eventos de `window` | Draft (SEP-60 de sep-2026) |
| **53** Firmar mensajes | Probar posesión de una llave sin transacción | **Final** |
| **59** External Account API | **Dar instrumentos de depósito reutilizables ligados a una wallet: CLABE/SPEI, IBAN, ACH o direcciones de otras cadenas** | Draft v0.4.0 (2026) |
| **61** Trustline Onboarder | Alta de trustlines con 0-1 firmas | Draft (2026) |
| **34** Wallet Attribution | El anchor sabe qué wallet originó la petición | FCP |
| **8** Regulated Assets, **57** T-REX | Activos con cumplimiento | Active / Draft |

**SEP-59 es casi literalmente nuestro caso de uso:** "dame una CLABE a nombre de mi wallet". Si lo implementamos con KioPay/CoDi seríamos de los primeros en México.

### 8.2 Anchor Platform (SDF) — v5.0.1 (23-nov-2026)
- Implementa SEP-1, 6, 10, 12, 24, 31 (solo recepción), 38 y **45**. El negocio implementa un "business server" que recibe callbacks (KYC, cotizaciones, montos) y usa una Platform API para mover estados de transacción. Escrito en Java/Kotlin.
- La v5.0.1 sube a Java SDK 6.0.0 y CLI v30.0.1 (P30). Trae muchos arreglos de seguridad (SSRF en `client_domain`, no loggear PII, rechazar secretos publicados, IP de cliente confiable, manejo de pagos incompletos y límites de reembolsos). Es buena señal de madurez, y también una lista de cosas que **nosotros** debemos validar igual.
- Observa pagos vía **stellar-rpc**, ya no solo Horizon.

### 8.3 Stellar Disbursement Platform (SDP) — v7.1.0 (26-oct-2026)
- Pagos masivos (nómina, ayudas, remesas): CSV → invitaciones por SMS/correo → el receptor verifica su identidad → recibe en su wallet.
- Multi-tenant, MFA por OTP y reCAPTCHA. **Varias cuentas de dispersión por tenant** con llaves cifradas en sobre y **tablas de auditoría append-only** (v7.0). Reportes PDF (estado de cuenta por distribución y comprobante por pago, v7.1).
- **Wallets embebidas con passkeys**, transacciones patrocinadas, SEP-10/45, integración con **Circle** y con **Bridge** (cuentas virtuales). Helm chart, Docker y AWS.
- Es una referencia de arquitectura muy útil para nuestro "Mongli Payouts".

### 8.4 Rampas existentes
- **MoneyGram Ramps:** efectivo↔USDC con SEP-10 + SEP-24, KYC en webview y retiros en ~170+ países. Límites de sandbox de 5-950 USDC (entrada) y 5-2,500 USDC (salida). Partnership extendido en abril de 2026 (anunciado en Stellar House CDMX). Sirve para el "cash" del usuario. Términos específicos de México **sin confirmar**.
- **Anchor Directory** (anchors.stellar.org): ~82 anchors (abr-2026). En México y LatAm: Bitso, Etherfuse y TuCambio, entre otros.
- **Rain:** tarjetas Visa/Mastercard respaldadas por stablecoins, con soporte de Stellar desde mayo de 2025. Ver `03-stellar-reinbet.md` para la discusión de si "reinbet" se refiere a esto.

---

## 9. Oráculos

| Proveedor | Modelo | En Stellar |
|---|---|---|
| **Reflector** | Consenso multisig de nodos (DAO, token XRF) | **ReflectorPulse:** gratis, actualiza cada 5 min, SEP-40, tres contratos (DEX de Stellar, CEX/DEX externos y **FX fiat**). **ReflectorBeam:** más rápido, pagado en XRF. Suscripciones con webhooks por umbral. **No confirmé que MXN esté en el feed FX.** |
| **RedStone** | Push | XLM, BTC, ETH, USDC, EURC, PYUSD, BENJI, USDY y **CETES**. SEP-40. Auditado (Veridise, Zenith). |
| **Band** | BandChain | Contratos de referencia en mainnet y testnet. |
| **DIA** | Testnet | USDC, BTC y DIA. Oráculos a la medida. |
| **Pyth** | Pull (Pyth Pro) | 3,500+ feeds, incluido FX. Requiere suscripción (14 días de prueba). |
| **Chainlink** | Data Feeds (proxy, **no SEP-40**) y Data Streams (pull, con allowlist) | **En mainnet desde ~14-oct-2026.** CCIP: Stellar entró a Chainlink Scale (oct-2025), pero **CCIP no está en vivo** en Stellar todavía. |

Para el tipo de cambio **MXN/USD** usaríamos nuestro propio feed (Banxico FIX + cotización del proveedor de liquidez) firmado por nosotros, y lo cruzaríamos con Reflector FX, Pyth o Chainlink si alguno publica MXN.

---

## 10. Pagos para agentes de IA (nuevo en 2026)
- **x402** (protocolo de Coinbase: HTTP 402 + pago por petición) **en Stellar** desde marzo de 2026. Usa entradas de autorización Soroban. Paquete cliente `@x402/stellar`. Facilitadores: el de Coinbase (testnet) y el **"Built on Stellar"** sobre OZ Relayer con el plugin facilitador.
- **MPP** (sesiones con límite de gasto preautorizado) es el complemento: x402 cobra por petición y MPP abre una sesión.
- Para Mongli.mou: un endpoint "cobra por API" listo (por ejemplo, nuestra verificación de correo o KYC cobrada por llamada con x402) es un diferenciador de producto y de pitch.

---

## 11. Redes, Friendbot y entornos

| Red | Passphrase | RPC | Horizon | Friendbot |
|---|---|---|---|---|
| Mainnet | `Public Global Stellar Network ; September 2015` | Solo terceros | Terceros (y el del SDF, 1 año de historia) | — |
| Testnet | `Test SDF Network ; September 2015` | `https://soroban-testnet.stellar.org` | `https://horizon-testnet.stellar.org` | `https://friendbot.stellar.org` (10,000 XLM, con límite de peticiones) |
| Futurenet | `Test SDF Future Network ; October 2022` | `https://rpc-futurenet.stellar.org` | `https://horizon-futurenet.stellar.org` | `https://friendbot-futurenet.stellar.org` |
| Local | — | `stellar container start` (Quickstart) | — | integrado |

- **Reinicios de testnet:** 2-4 por año a las 17:00 UTC, avisados con ≥2 semanas en el Stellar Dashboard. **No quedan reinicios en 2026** y no hay fechas de 2027 aún. Toda la beta debe poder **re-sembrarse sola** (script idempotente que recrea emisores, trustlines, contratos y datos demo).
- Futurenet se reinicia sin calendario. Úsala solo para probar el siguiente protocolo.

---

## 12. Fortalezas y huecos del ecosistema (visión de infraestructura)

**Fortalezas**
- Comisiones ínfimas y finalidad en ~5 s, sin reorganizaciones (SCP).
- Primitivas de pago **nativas** (DEX, path payments, muxed, sponsorship, claimable balances, clawback) que en otras cadenas hay que programar.
- USDC nativo + CCTP V2. EURC, USDT0 y una red de anchors y efectivo real (MoneyGram).
- Estándares (SEPs) para KYC, rampas y auth que ningún otro L1 tiene tan maduros.
- Soroban con criptografía moderna (passkeys, ZK, poscuántica) y ejecución paralela.
- OpenZeppelin como socio oficial (contratos, relayer, smart accounts, fee abstraction, tokens confidenciales).

**Debilidades y huecos (oportunidades para Mongli.mou)**
1. **Fragmentación tras la deprecación de Horizon:** RPC solo guarda 7 días, el SDF no da RPC de mainnet y los indexadores se pagan por separado. → **Una API de datos unificada** (saldos, historial, webhooks) es valiosa.
2. **Wallets con passkeys sin auditoría de punta a punta** (smart-account-kit y passkey-kit lo advierten). → Ofrecer una capa **gestionada, con límites y monitoreo** encima.
3. **Fee sponsorship administrado con "fair use" y precios poco claros** (Channels). → Ofrecer patrocinio con cuotas, facturación y límites por cliente.
4. **Rampas en MXN** dependen de pocos actores (Etherfuse, Bitso, MoneyGram) y **SEP-59 (CLABE por wallet)** casi no está implementado. → KioPay/CoDi + SEP-59 es diferenciador.
5. **Webhooks:** no existe un servicio oficial de webhooks de pagos de Stellar. Anchor Platform solo tiene callbacks internos. → "Stripe-like webhooks for Stellar".
6. **Upgrades cada ~2 meses** que rompen XDR y SDKs. → Absorber esa complejidad es parte del valor del servicio.
7. **Verificación de identidad y correo on-chain** aún inmadura (zk-email de OZ no publicado). → Ofrecer verificación de correo off-chain hoy, con atestaciones on-chain después.
8. **Oráculo MXN** no confirmado en los feeds públicos. → Publicar nuestro feed MXN (SEP-40).

---

## 13. Implicaciones para Mongli.mou

### 13.1 Construir vs reutilizar

| Capa | Reutilizamos | Construimos nosotros |
|---|---|---|
| Ledger, consenso, pagos | Red Stellar (clásico + Soroban) | — |
| Tokens | SAC para USDC/EURC/XLM. OZ `stellar-tokens` si emitimos algo | Lista blanca de activos y metadatos validados (SEP-62) |
| Wallets | OZ `stellar-accounts` + Smart Account Kit (passkeys) y Stellar Wallets Kit (Varial, Lobstr, xBull, Rabet…) | **"Mongli Wallets API"**: alta con correo y passkey, cuentas G patrocinadas o C, muxed/W por usuario final, políticas por defecto (límite diario y lista de contratos permitidos) y recuperación |
| Comisiones | OZ Relayer **autohospedado** + plugin Channels + `stellar-fee-abstraction` | **"Mongli Gas Tank"**: presupuesto de comisiones por tenant, cuotas, alertas, cobro en USDC y facturación |
| Datos | Proveedor RPC (2 para redundancia), Galexie + Ingest SDK, Hubble para analítica | **"Mongli Data/Webhooks"**: indexador propio de eventos CAP-67 filtrado por cuentas de clientes, saldos, historial y webhooks firmados (Standard Webhooks, como ya hace KioPay con Pey) con reintentos e idempotencia |
| Rampas MXN | Anchor Platform (SEP-1/10/45/12/6/24/38) como motor de protocolo. Etherfuse y MoneyGram como liquidez y efectivo alternos | **Business server MXN**: CoDi/SPEI vía Pey (de KioPay), cotizador MXN↔USDC (SEP-38), **SEP-59 (CLABE por wallet)**, conciliación banco↔cadena y socio regulado para custodiar MXN |
| KYC / verificación | SEP-9/12 (formato), proveedor KYC externo | **"Mongli Verify"**: verificación de correo (OTP/magic link), teléfono y KYC por niveles. Después, atestaciones on-chain (zk-email cuando OZ lo publique) |
| Oráculos | Reflector, RedStone y Chainlink | Feed MXN propio (SEP-40) con Banxico FIX |
| Pagos masivos | SDP como referencia (o desplegarlo tal cual por tenant) | API de dispersión integrada a nuestro ledger |
| Pagos por API (IA) | x402 + facilitador de OZ Relayer | Cobro por llamada de nuestros propios endpoints |
| Contratos propios | OZ (access, pausable, upgradeable, fee-abstraction) | Pocos y chicos: **escrow/claimable** de pagos por correo, **router de comisiones** de la plataforma y **registro de tenants/atestaciones**. Todo lo demás, off-chain o con primitivas nativas. |

### 13.2 Validaciones "fuertes" en la base de datos (lo que el usuario pidió)
Inspirado en los arreglos de seguridad de Anchor Platform 5.0.1 y SDP 7.x:
- **Ledger de doble entrada** en Postgres con `CHECK` (montos > 0, `numeric(38,7)` para los 7 decimales de Stellar), `UNIQUE` en `(tenant_id, idempotency_key)` y en `tx_hash + op_index`, y **tablas de auditoría append-only** (triggers que impiden UPDATE/DELETE).
- **Máquina de estados** de transacciones de rampa (como SEP-24/31: `incomplete → pending_user_transfer_start → … → completed/refunded/error`) validada por trigger. No se permiten saltos ilegales.
- **Row-Level Security por tenant.** Las llaves de API se guardan hasheadas y con scopes, nunca en claro. El cache de validación de llaves va **acotado por tenant** (bug real corregido en SDP 6.6).
- **Conciliación automática:** todo depósito on-chain (evento CAP-67 con `to_muxed_id`) debe cuadrar con un registro y todo pago CoDi/SPEI con un webhook firmado (verificar la firma con el body crudo y deduplicar por `webhook-id`, como en KioPay).
- **Validación de direcciones G/M/C/W** con el SDK ≥17.4. Las `W` solo se aceptan donde el destino soporte `MuxedAddress`.
- **Límites por usuario y tenant** (diario, por transacción y por nivel de KYC) aplicados en la base de datos **y** en las políticas del smart account.
- Firmas atadas al pago exacto (KioPay ya lo hace con WebAuthn): reto HMAC con monto, destino e idempotencia.

### 13.3 Plan técnico sugerido (beta → Instaward → mainnet)
1. **Beta en testnet (4-6 semanas):** API REST + SDK TS. Wallets con passkey (Smart Account Kit v0.11 + OZ v0.8.0). Relayer propio en testnet (o Channels testnet). Indexador de eventos + webhooks. Rampa MXN **simulada** (KioPay ya tiene modo demo). SEP-1/10/45/12/24 con Anchor Platform. Script de re-siembra por si reinician testnet.
2. **Pitch para el SCF:** el **Instaward** (hasta ~$15K, vía embajadores locales) es para validar el MVP. Después viene **Build Award** (hasta $150K en XLM, por tramos). El *Integration Track* es para integrar "building blocks" existentes, que es nuestro caso con OZ, Anchor Platform y Reflector. Destacar los huecos 1, 4, 5 y 8 de la sección 12.
3. **Mainnet:** dos proveedores RPC con failover, Relayer con firmante en KMS, auditoría de nuestros contratos, socio regulado para MXN (IFPE/anchor), CoDi real vía Pey (no tiene sandbox: todo es producción, ojo), límites bajos al inicio y monitoreo de cada upgrade de protocolo.

### 13.4 Riesgos a vigilar
- Que Horizon se apague con poco aviso. Mitigación: no depender de él.
- Cambios de XDR por protocolo. Mitigación: CI contra Futurenet y Testnet.
- Contratos de smart accounts sin auditoría de la versión exacta que usemos. Mitigación: límites y políticas.
- El deployer compartido de smart-account-kit. Mitigación: decidir desde el día 1 si usamos un deployer propio.
- La regulación mexicana (Ley Fintech, IFPE) para custodiar MXN. Es imprescindible un socio regulado.
- Que la renta de storage Soroban suba si crece el estado de la red. Mitigación: diseñar contratos con poco estado persistente y usar temporales.

---

## 14. Fuentes

**Protocolos y red**
- https://stellar.org/protocol-upgrades
- https://stellar.org/blog/developers/introducing-whisk-stellar-protocol-23
- https://stellar.org/blog/developers/protocol-23-upgrade-guide
- https://stellar.org/blog/developers/stellar-x-ray-protocol-25-upgrade-guide
- https://stellar.org/blog/foundation-news/stellar-yardstick-protocol-26-upgrade-guide
- https://stellar.org/blog/foundation-news/stellar-zipper-protocol-27-upgrade-guide
- https://stellar.org/blog/developers/adapter-protocol-28-upgrade-guide
- https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- https://developers.stellar.org/docs/networks/software-versions
- https://developers.stellar.org/docs/networks
- https://developers.stellar.org/docs/networks/resource-limits-fees
- https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071-01.md
- https://github.com/stellar/stellar-protocol/blob/master/core/cap-0071-02.md
- Consultas en vivo: https://horizon.stellar.org/ , https://horizon.stellar.org/ledgers , RPC `https://soroban-testnet.stellar.org` (getNetwork, getVersionInfo, getFeeStats, getLedgerEntries de CONFIG_SETTING) y `https://mainnet.sorobanrpc.com` (getLedgerEntries de CONFIG_SETTING)

**Datos**
- https://developers.stellar.org/docs/data
- https://developers.stellar.org/docs/data/apis/migrate-from-horizon-to-rpc
- https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods
- https://developers.stellar.org/docs/data/apis/rpc/providers
- https://developers.stellar.org/docs/data/indexers
- https://stellar.org/blog/foundation-news/stellar-rpc-has-arrived
- https://docs.allium.so/changelog/deprecated-stellar-v1
- https://xycloolabs-blog.pages.dev/tags/zephyr

**Herramientas, SDKs y wallets**
- https://github.com/stellar/js-stellar-sdk , https://github.com/stellar/rs-soroban-sdk , https://github.com/stellar/go-stellar-sdk , https://github.com/StellarCN/py-stellar-base , https://github.com/stellar/java-stellar-sdk
- https://github.com/stellar/stellar-cli (FULL_HELP_DOCS.md) y https://developers.stellar.org/docs/tools/cli
- https://github.com/theahaco/scaffold-stellar
- https://github.com/Creit-Tech/Stellar-Wallets-Kit
- https://blockchain.news/news/stellar-freighter-rebrands-varial-discover-directory
- https://developers.stellar.org/docs/build/building-with-ai y https://skills.stellar.org/

**Smart wallets, relayers y comisiones**
- https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- https://github.com/stellar/smart-account-kit
- https://github.com/stellar/passkey-kit
- https://github.com/stellar/launchtube
- https://developers.stellar.org/docs/tools/openzeppelin-relayer
- https://github.com/OpenZeppelin/openzeppelin-relayer
- https://github.com/OpenZeppelin/stellar-contracts (incluye `packages/fee-abstraction`, `packages/confidential` y `packages/zk-email`)
- https://developers.stellar.org/docs/build/guides/transactions/sponsored-reserves
- https://developers.stellar.org/meetings/2026/08/20

**Activos, SEPs y anchors**
- https://developers.stellar.org/docs/tokens/stellar-asset-contract
- https://github.com/stellar/stellar-protocol/blob/master/ecosystem/README.md (y sep-0045, 0059, 0060, 0061, 0062, 0057, 0034)
- https://developers.stellar.org/docs/platforms/anchor-platform y https://github.com/stellar/java-stellar-anchor-sdk/releases (5.0.1)
- https://developers.stellar.org/docs/platforms/stellar-disbursement-platform y https://github.com/stellar/stellar-disbursement-platform-backend (README, CHANGELOG, 7.1.0)
- https://developers.stellar.org/docs/tools/ramps
- https://stellar.org/blog/tools-solutions/introducing-stellar-ramps-access-stellars-on-off-ramps-with-a-single-integration
- https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps
- https://stellar.org/press/moneygram-and-stellar-extend-partnership-to-scale-real-world-stablecoin-utility-globally
- https://developers.circle.com/stablecoins/usdc-contract-addresses
- https://developers.circle.com/stablecoins/eurc-contract-addresses
- https://developers.circle.com/release-notes/cctp-2026
- https://www.crossmint.com/announcement/cctp-stellar
- https://stellar.org/blog/foundation-news/usdt0-is-now-live-on-stellar
- https://eco.com/support/en/articles/15346519-stellar-stablecoins-2026-usdc-eurc-mgusd-and-how-they-differ
- https://docs.etherfuse.com/overview
- https://www.rain.xyz/blog/rain-expands-support-to-solana-tron-and-stellar-enabling-more-partners-to-launch-stablecoin-powered-card-programs
- https://defillama.com/chain/stellar

**Oráculos y pagos para agentes**
- https://developers.stellar.org/docs/data/oracles/oracle-providers
- https://github.com/reflector-network/reflector-contract
- https://stellar.org/blog/foundation-news/stellar-to-join-chainlink-scale-and-adopt-data-feeds-data-streams-and-ccip-to-power-next-gen-defi-applications
- https://cryptobriefing.com/stellar-integrates-chainlink-data-services-defi/
- https://developers.stellar.org/docs/build/agentic-payments/x402
- https://stellar.org/blog/foundation-news/x402-on-stellar
- https://docs.openzeppelin.com/relayer/guides/stellar-x402-facilitator-guide

**Financiamiento (contexto)**
- https://communityfund.stellar.org/
- https://stellar.gitbook.io/scf-handbook/scf-awards/build-award
- https://stellar.org/blog/ecosystem/introducing-scf-v7

**Proyecto propio**
- KioPay (repositorio privado del equipo), notas de pagos (cobros CoDi con Pey, webhooks firmados, WebAuthn atado al pago)
