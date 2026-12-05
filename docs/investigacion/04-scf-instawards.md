# 04 — Stellar Community Fund (SCF), Instawards y otros fondos del SDF

> Investigación hecha el 4 de diciembre de 2026 para Mongli.mou.
> Fuente principal: el **SCF Handbook** (stellar.gitbook.io/scf-handbook, que se declara "fuente de verdad" del programa), leído completo en su versión Markdown, más los recaps oficiales de las rondas #41 a #45, el Impact Report 2025 y los recaps del Ambassador Program de septiembre a noviembre de 2026.
> Los montos del SCF están en USD, pero **siempre se pagan en XLM** al precio de CF Benchmarks (`XLMUSD_RR`) del día del pago.

---

## 0. Resumen en 12 líneas

1. El SCF sigue siendo el fondo principal del ecosistema: más de **$42M** repartidos a más de **650 proyectos** desde 2019. En 2025 dio **154 Build Awards por $14.4M** (unos $93K de promedio, con cerca del 25 % de aceptación).
2. Desde **enero de 2026** corre **SCF 7.0**. Toda entrada nueva empieza con un **Interest Form** en communityfund.stellar.org. Si pasas el filtro, te **invitan** a una ronda. Ya no hay solicitud abierta directa.
3. **"Instaword Ti" = Instawards.** Son becas pequeñas que **solo se piden a través de un capítulo local del Stellar Ambassador Program** (para nosotros, Stellar México). El primer award suele ser de **$1K a $5K** y se puede llegar a **$15K en total** con hasta 2 follow-ons. Cada uno financia un **sprint de 30 días**, y el SDF decide en **3 a 5 días hábiles**.
4. **Build Award: hasta $150K** en 4 pagos: **10 % al aceptar, 20 % MVP, 30 % testnet y 40 % mainnet**. Hay 3 tracks: **Open** (novedoso y con voto comunitario), **Integration** (integra "building blocks" del ecosistema y necesita tracción) y **RFP** (herramientas que pide el ecosistema).
5. La ruta de **testnet a mainnet está metida en los tranches**: el último pago (40 %) es el lanzamiento en mainnet **más "UX readiness"**. En el Integration Track, además, solo se libera al cumplir una **métrica onchain comprometida** (NAV o volumen).
6. Desde agosto de 2026, **el tranche 2 exige un threat model (STRIDE) y un plan de monitoreo onchain**. Desde julio de 2026, si pasan **90 días sin entregar un tranche y no avisaste**, pierdes el resto del award.
7. Las **referencias pesan mucho**: en SCF #45, 25 de 40 premiados (63 %) llegaron referidos, y 7 de 8 en el Open Track.
8. Las rondas recientes repartieron $2.5M a $4.6M cada una. **#45**: 40 proyectos y $4.04M. **#46** cerró el 9 de noviembre de 2026 y está en Panel Review. **#47 todavía no tiene fecha publicada.**
9. **Alerta competitiva:** **Pollar** ganó **$89,500 en SCF #45 (Open Track)** con un pitch casi igual al nuestro: un SDK de wallets embebidas con login por Google o correo, cobro en USDC y **una API unificada de on/off-ramp sobre 7 anchors en 6 países de LatAm**, con webhooks, conciliación y niveles de KYC. Mongli.mou tiene que diferenciarse con claridad o integrarse con Pollar.
10. Las rampas de **MXN** ya tienen piezas oficiales en la **Integration List**: **Etherfuse** (CETES tokenizados), **Koywe** (opera en México), **alfredpay**, **Bridge**, **MoneyGram**, **Anchor Platform** y **SDP**. Integrarlas es justo lo que premia el Integration Track.
11. Programas que vienen después del Build: Audit Bank (auditorías casi gratis), Growth Hack ($20K más hasta $200K por desempeño), Liquidity Award (hasta $100K), Public Goods (hasta $50K por trimestre) y, fuera del SCF, Matching Fund (hasta $500K) y Marketing Grants (hasta $500K).
12. **Riesgos:** el SDF puede imponer **condiciones por jurisdicción**, por ejemplo financiar solo hasta testnet. **El juego está prohibido.** La documentación generada con IA y la falta de experiencia verificable en Soroban/Rust son motivos frecuentes de voto "No". En el Open Track es **obligatorio declarar el uso de IA**.

---

## 1. Qué es el SCF y cómo está organizado en diciembre de 2026

- **Quién lo opera:** la Stellar Development Foundation (SDF), con aportes de la comunidad. Los "verified members" votan en el Open Track mediante **Neural Quorum Governance (NQG)**, un voto ponderado por reputación con delegación en quórums.
- **Puerta de entrada única:** el **Interest Form** en [communityfund.stellar.org](https://communityfund.stellar.org). Un panel lo revisa de forma continua con tres criterios: valor para Stellar o Soroban, elegibilidad y alineación, y capacidad del equipo. A los proyectos que no tienen referencia se les aplica un **prescreen con IA** y después revisión humana.
- **Después del Interest Form hay tres caminos posibles:**
  1. Invitación a una ronda del **Build Award** (con la fecha límite por correo).
  2. Envío a un **capítulo de embajadores** para incubación e **Instawards**.
  3. Invitación a programas de apoyo: Public Goods, Audit Bank, Liquidity, Growth Hack y aceleradoras.
- **Historia corta:** SCF 5.0 tenía Activation y Community Awards. SCF 6.0 y 6.1 tenían Build Awards de 3 pagos iguales y revisión de abstracts. **Kickstart** (H1 2025: 41 equipos y $570K) **se canceló** por bajo retorno y lo reemplazaron los **Instawards**. **SCF 7.0** arrancó en enero de 2026 con la ronda #41.

### Cambios del handbook en 2026 (por fecha)

| Fecha | Cambio |
|---|---|
| Ene 2026 | Lanza SCF 7.0: 3 tracks, pagos 10/20/30/40, programa de referidos, follow-on hasta $150K (y hasta $300K caso por caso), y auditoría de UX y pruebas de usuario para los equipos Build. |
| Abr 2026 | Tiempos estimados de integración por partner. Más guía para el Open Track y el RFP. Algunos equipos de Integration y RFP tienen que reunirse con los revisores. |
| Jul 2026 | **Time-gating**: 90 días máximo entre tranches o pierdes el resto. El SDF puede pedir **KYC/KYB otra vez** en cualquier momento. |
| Ago 2026 | **Threat model + plan de monitoreo obligatorios en el tranche 2.** En el Integration Track, el tranche 3 depende de una **métrica onchain** y hasta **1/3 del presupuesto** puede ir a pruebas con usuarios reales. Se agregan **condiciones por jurisdicción** (por ejemplo, solo testnet). |
| Sep 2026 | LayerZero entra a la Integration List. |

---

## 2. Instawards (lo que el usuario dictó como "Instaword Ti")

**Nombre correcto:** *Instawards*. Lo confirman la página oficial del handbook y sus Official Rules.

### 2.1 Qué son
Son becas **pequeñas y rápidas** para builders en etapa temprana que **participan activamente en un capítulo local del Stellar Ambassador Program**. Pagan trabajo **acotado y corto (sprints de 30 días)**. **No tienen convocatoria abierta**: es el Chapter Lead quien abre la oportunidad y ayuda a preparar la solicitud. Son la evolución "descentralizada" de Kickstart.

### 2.2 Elegibilidad
- Participar activamente en un capítulo local (en nuestro caso, **Stellar México**).
- Estar construyendo en Stellar o a punto de hacerlo.
- Tener un alcance corto, claro y alcanzable.
- Buscar apoyo para ejecutar ya, no financiamiento de largo plazo.
- Cumplir además las Official Rules generales del SCF: mayor de 18 años, sin sanciones OFAC, sin juego, etc.

"**Participación activa**" significa ir con regularidad a meetups, workshops u office hours, mostrar avances o demos, colaborar con otros builders, aplicar el feedback de los leads y aportar al programa del capítulo. **Unirse al Discord no basta.** El Chapter Lead evalúa la participación y el SDF tiene la decisión final.

### 2.3 Proceso (oficial)
1. Participar en el capítulo de forma constante y compartir el proyecto abiertamente.
2. Definir con el Chapter Lead un **scope de sprint de 30 días** que corresponda a uno de los "tiers" de Instaward.
3. Enviar la solicitud (el Chapter Lead puede iniciarla). Hay que **nombrar al Chapter Lead** que ayudó.
4. El SDF revisa de forma continua y **responde en 3 a 5 días hábiles**: aprobado, feedback o rechazado.
5. Se acuerda con el SDF un plan con hitos de desembolso, entregables y expectativas.
6. **KYC del SDF** en [stellar.org/bd-kyc](https://stellar.org/bd-kyc) **antes de cualquier pago**. El pago es en XLM.
7. Ejecutar el sprint (unos 30 días), con check-ins y revisión al final frente a los criterios de éxito.
8. Si sale bien, se puede pedir un follow-on.

### 2.4 Montos
- **Primer Instaward:** normalmente **$1,000 a $5,000 USD en XLM**, según el alcance y qué tan listo esté el proyecto.
- **Tope acumulado:** **$15,000 en XLM** por proyecto, **o hasta 2 follow-ons**. Cada follow-on necesita un sprint distinto, el anterior completado (validado por el Chapter Lead), el feedback incorporado y que el proyecto siga avanzando en Stellar.
- **Ejemplos reales:** Türkiye repartió $134K en 27 proyectos en noviembre de 2026 (unos $5K por proyecto). Filipinas, $95K en 19 proyectos (unos $5K). Bolivia usó Instawards como premios de hackatón (USD 10K).

### 2.5 Qué scopes funcionan (según las reglas)
- **Sí:** primer MVP desplegado en Stellar, integrar pagos de Stellar en una app que ya existe, sacar una función clave para usuarios piloto, tooling open source para otros builders. Siempre con un entregable concreto, criterios de éxito verificables y un monto proporcional.
- **No:** exploración vaga, investigación abierta o roadmap de largo plazo.

### 2.6 Instawards en México (2026)
- **Capítulo Stellar México.** Chapter Lead: **Fernanda Tello** (Discord `feer_tello`). Canales `#latam` y `#mexico` en el Stellar Dev Discord, Telegram "StarMaker Ambassadors", eventos en Luma (StarMaker LATAM) y formulario para unirse (ClickUp) en la página del capítulo.
- **Instawards mexicanos aprobados:** **MicoPay** (red self-custodial de cash-in/cash-out con escrow en contrato, **un competidor cercano en "efectivo"**) y **TIFS** en octubre. **Seyf** (ahorro en USDC con login por correo, sin seed phrase ni XLM, y rendimiento vía Blend), **PaperPay**, **Cumple&Cobra** y **Mañana Seguro** en noviembre.
- **Actividad del capítulo:** bootcamp **"Código 402: Agentes que Pagan"** (x402 en Stellar, 109 participantes), **"Ship It: Builder Challenge"** (30 equipos), GOYA HACK (UNAM), Ruta Universitaria en Puebla (666 estudiantes), bootcamp en TESH y Cumbre Blockchain Morelos.
- Las referencias de capítulo **sí llevan al Build Award**. Ejemplo: Brasil refirió a PigFi, Haven y BWB, que ganaron $343K en SCF #45. **Formalmente, Instawards y Build son caminos separados.**

---

## 3. SCF Build Award (el premio grande)

### 3.1 Datos generales
- **Hasta $150,000 en XLM** por proyecto y por vida (los follow-ons cuentan dentro de ese tope). Por encima de eso, caso por caso hasta **$300K** de por vida, escribiendo a communityfund@stellar.org.
- Cubre **hasta unos 4 meses de desarrollo** hasta mainnet. La duración típica es de 3 a 6 meses y **el máximo es 6**.
- **Solo un proyecto a la vez por persona.** Primero terminas los entregables de un award y después pides otro.
- **Política de reintentos:** con 3 rechazos quedas bloqueado 3 rondas, y cada rechazo adicional suma 3 rondas más.

### 3.2 Los tres tracks

| Track | Para quién | Quién decide | Presupuesto guía | Nota clave |
|---|---|---|---|---|
| **Open** | Equipos con experiencia y algo **nuevo** (protocolos o primitivas) | 2 revisores del panel de delegados, luego **voto comunitario NQG**, y el panel decide al final | Hasta $150K | Si replicas algo que ya existe, te mandan al Integration Track o tienes que demostrar una mejora clara. |
| **Integration** | Apps **con tracción** (onchain, otra cadena u **offchain**) que integran building blocks de la lista oficial | 2 revisores (un tercero si hay empate), **sin voto comunitario**, a veces con reunión | Chico $25–50K, mediano $50–100K, grande $100–150K | **El tranche 3 depende de una métrica onchain.** La mayor parte del presupuesto debe ir a la integración. La mayoría de los partners se integran en menos de 40 horas. |
| **RFP** | Herramientas para desarrolladores que responden a un **RFP abierto** del trimestre | Solo el panel | Según el RFP | Exige historial open source. Algunos RFPs **excluyen a builders que el SCF no conoce**. |

**RFPs abiertos (Q4 2026):**
1. Analítica web y de API multi-tenant para proyectos del ecosistema (Umami o GoatCounter, OpenTelemetry, 12 meses de hosting).
2. Herramienta de auditoría de cobertura XDR/CAP y guía para endurecer indexers.

Ninguno encaja con Mongli.mou.

### 3.3 La **Integration List** (lo que más nos sirve)
Para entrar al Integration Track hay que integrar al menos un building block de esta lista. Se revisa cada trimestre. Las más relevantes para rampas MXN e infraestructura:

| Categoría | Building block | Tiempo estimado de integración |
|---|---|---|
| Fiat / Anchors | **Etherfuse** (Stablebonds: CETES y bonos gubernamentales tokenizados con rendimiento) | 1–2 semanas |
| Fiat / Anchors | **Koywe** (on/off-ramp, KYC/KYB, webhooks, cuentas virtuales; **opera en México** y en AR, BR, CL, CO, PE, BO y EE. UU.; tiene sandbox) | Widget: menos de 1 día; API: 1–2 semanas; custom: 3–5 semanas |
| Fiat / Anchors | **alfredpay** (stablecoins ↔ rieles bancarios de LatAm) | — |
| Fiat / Anchors | **Bridge** (pagos y tesorería multimoneda) | 1–5 días |
| Fiat / Anchors | **MoneyGram Ramps** (efectivo en ventanilla) | 1+ mes |
| Fiat / Anchors | **Anchor Platform** del SDF (para montar tu propio anchor SEP-6/24/31) | 1+ mes |
| Fiat / Anchors | Abroad, BlindPay, Mercuryo | 1–2 semanas |
| Pagos masivos | **Stellar Disbursement Platform (SDP)** | — |
| Wallets | **Privy**, **DFNS**, **Stellar Wallets Kit**, **Freighter Connect** | — |
| DeFi | **DeFindex** (rendimiento para wallets), Aquarius, Soroswap, Stellar Broker, Templar, **Trustless Work** (escrow). **Blend** está "temporalmente retirado" de la lista | menos de 1 día a 2 semanas |
| Cross-chain | **Circle CCTP**, Allbridge, Axelar, LayerZero, NEAR Intents | — |

### 3.4 Pagos y entregables (de testnet a mainnet)

| Pago | % | Cuándo | Qué se espera |
|---|---|---|---|
| #0 | 10 % | Al aceptar el award | — |
| #1 | 20 % | **MVP** | Contratos principales en testnet, UI simple, CLI. **Debe ser desarrollo real, no planeación.** |
| #2 | 30 % | **Testnet** (o equivalente) | Profundidad funcional, integraciones y adapters. **Más threat model STRIDE y plan de monitoreo onchain** (obligatorio desde agosto de 2026). |
| #3 | 40 % | **Mainnet** (o equivalente) | Despliegue, docs, SDK, monitoreo, métricas de go-live **y "UX readiness"**: onboarding claro, interfaces probadas y validación básica de usabilidad. "Solo desplegar en mainnet ya no basta". **En el Integration Track también hay que cumplir la métrica onchain comprometida.** |

- **La métrica onchain del Integration Track:**
  - La propone el equipo: NAV, volumen acumulado o algo equivalente, con un umbral y una ventana de medición. El panel la ratifica o la ajusta. Se espera un número "modesto y creíble".
  - Al recibir el award se registra la **huella onchain**: IDs de contratos Soroban, cuentas emisoras de activos, wallets que opera la app y **cuentas patrocinadas (CAP-33)**.
  - Hay un dashboard compartido por proyecto. **El volumen autogenerado, wash o sybil no cuenta.**
- **Cómo se cobra cada tranche:** formulario de Tranche Completion (llega por correo junto con el pago #0), revisión del equipo SCF o de delegados, y pago.
- **Plazos:** cada tranche se entrega **máximo 90 días** después del pago anterior. Si vas tarde **avisa antes** a communityfund@stellar.org: avisar no garantiza una extensión, pero el silencio significa perder el resto.
- **Qué no paga el presupuesto:** auditorías (van por el Audit Bank), marketing y adquisición, bounties, airdrops y premios, gastos legales o de constitución, y trabajo ya hecho. Excepción en Integration: hasta 1/3 para **pruebas de validación con usuarios reales** (contenido educativo, landing, eventos de demo, pilotos), sin incentivos atados a comportamiento onchain.

### 3.5 Criterios de evaluación
- **Prescreen (filtro de forma):** entregables vagos o sin costo asignado, presupuestos inflados, gastos no permitidos, falta de arquitectura técnica y, en Integration, falta de una métrica creíble para el tranche 3.
- **Panel:**
  1. Product readiness y tracción **verificable dentro de la propia solicitud**. **No se considera material externo.**
  2. Calidad de la solicitud: técnica, clara y completa.
  3. Caso de uso de Stellar con explicación técnica y **arquitectura completa**.
  4. **Build readiness:** roadmap definido, devs con experiencia y reutilización de herramientas del ecosistema.
  5. **Relevancia de Stellar:** no un uso superficial ni solo como almacenamiento.
  6. **Plan para hacer open source los smart contracts.**
  7. Presupuesto proporcional y solo para los componentes integrados con Stellar.
  8. 3 tranches bien definidos, con costo y forma de verificar cada entregable.
  9. Valor para el ecosistema y **diferenciación**.
- **Extras del Open Track:**
  - Análisis de mercado.
  - **Declaración de uso de IA.**
  - **Una fuente unificada** (por ejemplo, Gitbook) con roadmap, diagramas, plan de pruebas y prototipos de UI/UX.
  - **Video del equipo.**
  - Evidencia de haber construido y escalado productos similares.
  - Cómo se va a medir el crecimiento onchain.
- **Si emites un stablecoin respaldado en fiat:** stellar.toml (SEP-1) con URL de prueba de reservas o auditoría.
- **Incompatibilidades:** las empresas con inversión del **Matching Fund o del Enterprise Fund** no son elegibles. Tampoco quien tenga grants del SDF activos que se traslapen con el trabajo pedido.

### 3.6 Proceso y tiempos
Interest Form → (2 semanas) Build Submission → (1 semana) Prescreen y Panel → (1 semana) voto comunitario, solo en el Open Track → (1 semana) recolección de datos y KYC/KYB → pago #0. **En la práctica pasan unos 5 a 7 semanas entre la invitación y el primer pago.**

Los revisores del Open Track **tienen que dar una razón cuando votan "No"**. Las razones más comunes en SCF #41 fueron:
1. **Poco encaje con el ecosistema**: proyectos que funcionarían igual en cualquier cadena.
2. **Profundidad técnica**: documentación generada con IA y falta de experiencia verificable en Soroban/Rust.
3. Presupuesto desproporcionado sin historial en Stellar.
4. Falta de tracción verificable.

### 3.7 Calendario de rondas (communityfund.stellar.org/awards)

| Ronda | Fecha límite para enviar | Estado (4 de diciembre de 2026) |
|---|---|---|
| SCF #41 | 8 feb 2026 | Cerrada |
| SCF #42 | 15 mar 2026 | Cerrada |
| SCF #43 | 26 abr 2026 | Cerrada |
| SCF #44 | 14 jun 2026 | Cerrada |
| SCF #45 | 16 ago 2026 | Cerrada (recap publicado el 23 de septiembre) |
| **SCF #46** | **9 nov 2026** | **Panel Review** |
| SCF #47 | **Sin publicar** | Es probable que sea en enero o febrero de 2027 (**inferencia propia**, no es dato oficial) |

El sitio dice que las rondas son "cada 6 semanas", pero en la práctica el intervalo en 2026 fue de 5 a 12 semanas. **Para entrar a #47 hay que mandar el Interest Form ya.**

---

## 4. Qué ha ganado recientemente (infraestructura, pagos y rampas)

### 4.1 Totales por ronda en 2026

| Ronda | Proyectos premiados | Total | Aceptación |
|---|---|---|---|
| #41 | 34 | $3.94M | 85 envíos (Open 12/33) |
| #42 | 27 | $2.46M | Open 7/32 · Integration 19/44 · RFP 1/7 |
| #43 | 29 | $3.14M | Open 10/39 · Integration 19/30 |
| #44 | 46 | $4.56M | Récord: 175 envíos · Open 12/50 · Integration 26/95 · RFP 8/30 |
| #45 | 40 | $4.04M | Open 8 ($838K) · Integration 28 ($2.76M) · RFP 4 ($445K) |

**Lectura:** el **Integration Track se lleva la mayor parte del dinero** y su tasa de aceptación va del 27 % al 63 %.

### 4.2 Ejemplos concretos con monto (los más parecidos a Mongli.mou)

| Proyecto | Ronda / track | Monto | Qué hace |
|---|---|---|---|
| **Pollar** | #45 Open | **$89,500** | SDK de wallets embebidas (Google o correo), cobro en USDC y **API unificada de on/off-ramp sobre 7 anchors en 6 países de LatAm**, con webhooks, conciliación y niveles de KYC. **Competidor directo.** |
| Balance | #45 Integration | $125,000 | Custodia institucional de XLM/USDC más Anchor Platform y SDP (adapters en su API de custodia) |
| Crebit Rate Locks | #45 Integration | $100,000 | API para fijar el tipo de cambio por plazos cortos, con liquidación en USDC |
| Minisend | #45 Integration | $100,000 | Anchor y riel de liquidación: USDC → M-Pesa, Airtel o banco (SEPs y CCTP) |
| lomi. | #45 Integration | $95,000 | Puente y anchor XOF/USDC para un procesador de pagos de África Occidental |
| Slimepay | #45 Integration | $35,000 | Anchor con Anchor Platform (SEP-24/SEP-6) para monedas africanas |
| Haven | #45 Integration | $97,000 | Neobanco con smart accounts, passkeys (secp256r1) y recuperación onchain |
| Fermah Pay | #45 Open | $65,000 | Pagos agénticos del lado del vendedor: ledger de cobro prepago, cargos recurrentes en USDC y compatible con x402 |
| Rail402 / AgentSmith / Rumble Fish | #45 RFP | $125K / $122K / $78K | Facilitadores x402 y descubrimiento "Bazaar" para agentes de IA |
| Astrolabe | #45 Open | $117,900 | Explorador con API pública (Galexie, ClickHouse) |
| **VERSO** | #44 Integration | $110,000 | **Primer anchor regulado de Perú** |
| Basilic | #44 Integration | $100,000 | Infraestructura B2B de LatAm: ruteo entre banca y stablecoins |
| Muney | #44 Integration | $95,000 | Infra B2B de stablecoins: cash-out con comercios, pagos locales |
| ElementPay | #44 Integration | $89,999 | Stablecoins ↔ rieles locales: cobros, pagos y conciliación |
| ROZO | #44 Open | $98,000 | API basada en intents para "pagar con 1 tap" |
| Smart Treasury Account | #44 Open | $127,500 | Wallet de tesorería programable con políticas onchain |
| Passkey UI | #44 RFP | $95,000 | SDK y UI de passkeys para smart accounts |
| **VANK Anchor** | #43 Integration | $96,800 | Anchor USDC↔COP vía PSE (SEP-24) para wallets y fintechs de Colombia |
| Bexo Wallet | #43 Integration | $90,000 | Wallet de LatAm con rampa de ARS y pagos QR |
| **Bando** | #42 Integration | $75,000 | **Empresas mexicanas invirtiendo en CETES tokenizados vía Etherfuse** |
| Paywit | #41 Open | $70,000 | Capa de pagos con stablecoins para comercios, sin depender de una wallet específica |
| Conomy P4P | #41 Integration | $103,000 | API unificada para cobrar, retener, dividir y dispersar fondos multi-país |
| CashAbroad | #41 Integration | $90,000 | Liquidación en Stellar para flujos de pago empresariales entre ramps |
| Smart Account Onboarding | #41 RFP | $150,000 | Implementación de referencia para dar de alta smart accounts |

**Accesly:** aparece como **envío** a SCF #40 ("Frictionless Onboarding for Stellar", pedía $100K) con un SDK de login social sobre Soroban. **No encontré evidencia de que haya ganado** un Build Award. Más detalle en el reporte de Accesly.

### 4.3 Tendencias que premian (Impact Report 2025 y recaps 2026)
- Wallets reales que integran DeFi sin jerga cripto. Ejemplo: Meru con Blend, $770M de volumen.
- Stablecoins como columna vertebral de remesas, nómina y comercio: anchors locales, mobile money y tarjetas.
- RWA y tokenización (CETES, bienes raíces, crédito privado).
- **Pagos agénticos y x402** (RFP en Q3 2026, bootcamp en México).
- Infraestructura plug-and-play que integra Stellar en días (DFNS, Mercuryo).
- Seguridad continua: threat modeling y monitoreo.

---

## 5. Programas de apoyo dentro del SCF

| Programa | Monto | Para quién | Cómo se entra |
|---|---|---|---|
| **Audit Bank** | Hasta el 100 % de la auditoría. Copago del 5 % en la auditoría inicial, **reembolsable** si arreglas críticos, altos y medios en 20 días hábiles. Follow-ups: 20 % y 50 %. Sin copago a partir de $10M de TVL | Proyectos **financiados por el SCF**, en testnet y casi listos para mainnet, con **STRIDE** y resultados de herramientas de auto-revisión (Almanax, Scout, Komet). Prioridad: protocolos financieros, contratos de infraestructura (oráculos, vaults, **account abstraction**) y apps grandes. Los demás necesitan 10K MAA, $100K de TVL o $100K de volumen | Formulario que manda el SCF. Firmas: Certora, Code4rena, ChainSecurity, Halborn, Oak, OtterSec, Runtime Verification, Spearbit/Cantina, Veridise, Zellic y algunas en periodo de prueba |
| **Growth Hack** | **$20K** por adelantado. El top 5 se reparte **$50K, $100K o $200K** según el crecimiento total de WAA. Pago 50/50 con una condición de retención (caída de 70 % o menos) | Protocolos o apps **ya en mainnet**. Cohortes trimestrales de 10 a 15 equipos | Por invitación o convocatoria. Hay que armar un dashboard en Dune (WAA y volumen) |
| **Liquidity Award** | $50K base más $50K suplementario (con 7 días seguidos de TVL arriba de $250K) | Protocolos financieros auditados en mainnet | Por invitación. **Se está rediseñando en 2026** |
| **Public Goods Award** | Hasta **$50K por propuesta por trimestre** (50 % al aprobarse y 50 % tras revisión) | Mantenedores de bienes públicos (SDKs, exploradores, gobernanza) | Por invitación, con voto en Soroban Governor |
| Referral Program | El que refiere puede recibir hasta el 1 % del award (en XLM) | Referidores aprobados por el SCF | Código de referido en el Interest Form |

---

## 6. Otros programas del SDF y del ecosistema

| Programa | Qué da | Nota para nosotros |
|---|---|---|
| **Matching Fund** (parte del Enterprise Fund) | **Hasta $500K USD** igualando lo que ponga un inversionista líder profesional (pre-seed a Serie B) | **Te deja fuera del SCF después** y se cancelan los grants que tengas. Conviene usarlo más adelante, ya con ronda. |
| **Enterprise Fund** | Inversión estratégica | Sin solicitud: el SDF contacta a las empresas. |
| **Marketing Grants** | Hasta $500K (USD, USDC o XLM) | Requiere producto vivo en Stellar. Paga marketing, adquisición, incentivos y PR, justo lo que el SCF no cubre. |
| Currency Support / Infrastructure Grants | Variable | Sin solicitud. Para emisores de stablecoins, endpoints de depósito y retiro, y market makers. **Encaja con un anchor MXN maduro.** |
| Academic Research Grant | Hasta $150K | Para universidades. |
| **Bug Bounty** | Hasta $250K en XLM (protocolo) y hasta $50K (Soroban) | — |
| **Stellar Wave** (Drips) | Ciclos mensuales de 7 días. Los contribuidores ganan puntos por resolver issues de repos de Stellar. **$75K por wave** (waves 4 a 11; la 11 fue del 18 al 25 de noviembre) | Podemos registrar nuestros repos públicos (SDKs y ejemplos) para que la comunidad los mejore. |
| **Meridian 2026** | Conferencia anual: Lisboa, 28 y 29 de octubre de 2026. **HackMeridian** fue el 25 y 26 de octubre | Ya pasó. Hay que preparar Meridian 2027 y sus demo days. |
| Stellar House Mexico City | Evento del SDF en abril de 2026 (renovación de la alianza con MoneyGram para LatAm) | Muestra que México es prioridad. |
| Hackatones regionales | Ship It, Código 402, Codember, GOYA HACK, etc. Varios pagan premios en Instawards | Vía de entrada rápida para darnos a conocer con el capítulo. |

---

## 7. Fortalezas y debilidades del SCF como fuente de fondos

**Fortalezas**
- Mucho dinero y constante: unos $4M por ronda, $14.4M en 2025.
- Ruta clara: Instaward → Build → Audit → Growth → Matching o Marketing.
- **Infraestructura de pagos y rampas de LatAm es justo lo que se está premiando.**
- Hay soporte no monetario: auditorías, UX audit, introducciones con partners y demo days.

**Debilidades y huecos**
- **Se paga en XLM**, con volatilidad. El pago se valúa el día en que se hace, no el día en que se aprueba.
- **Todo se financia por entregables.** El 70 % llega después del MVP. En Integration el 40 % depende de tracción real.
- **No paga** marketing, gastos legales ni auditorías, ni trabajo ya hecho.
- La competencia crece (175 envíos en #44) y **la referencia es casi obligatoria** en la práctica.
- El tope de por vida ($150K, o $300K caso por caso) **cuenta todas las rondas**.
- **Condiciones por jurisdicción:** el SDF puede limitar el award a testnet. **No encontré una lista pública de jurisdicciones afectadas** y no puedo confirmar si México está incluida. Hay que preguntarlo en cuanto contesten el Interest Form.
- La gobernanza NQG concentra poder: 19 % de los votantes (Pilots) tiene el 57 % del voto en #45. **Ser conocido en el Discord importa.**

---

## 8. Implicaciones para Mongli.mou (acciones concretas)

### 8.1 Ruta recomendada de financiamiento
1. **Esta semana:**
   - Unirse al **capítulo Stellar México**: formulario de la página del capítulo, Discord `#mexico` y `#latam`, Telegram StarMaker.
   - Presentarse con **Fernanda Tello** (Chapter Lead) y empezar a ir a las llamadas semanales.
   - Mandar el **Interest Form del SCF** marcando el **Integration Track** y pidiendo un **código de referido** al Chapter Lead o a algún alumni del SCF.
2. **Sprint Instaward 1 (30 días, $3–5K): "Mongli.mou Ramp API en testnet".**
   - Endpoint `POST /v1/onramp` MXN→USDC en testnet, usando la experiencia de cobro CoDi de KioPay (Pey) como origen de fondos simulado.
   - Webhook firmado.
   - SDK de TypeScript mínimo.
   - Demo pública.
   - Criterio de éxito: 3 apps externas haciendo un on-ramp de punta a punta en testnet.
3. **Sprint Instaward 2 ($5K): validaciones y KYC por niveles.**
   - Verificación de correo, niveles de KYC, límites por nivel, idempotencia y conciliación.
   - **Más el threat model STRIDE** (lo vamos a necesitar de todos modos para el tranche 2 del Build).
4. **Build Award (Integration Track, rango "Large" de $100–150K)** en la primera ronda de 2027:
   - Integrar **Etherfuse** (CETES/MXN), **Koywe** (rampa MXN con sandbox) o **alfredpay**, más **Anchor Platform** (SEP-6/24/31 propio para MXN), **Privy o DFNS** (wallets embebidas) y **SDP** (dispersión masiva).
   - Apoyar la tracción en KioPay, porque se permite tracción offchain.
5. **Después de mainnet:** Audit Bank (si hay contratos Soroban de account abstraction o escrow), Growth Hack y después Marketing Grant o Matching Fund. **Ojo:** el Matching Fund te saca del SCF.

### 8.2 Estructura de tranches sugerida (alineada a las reglas)

| Tranche | Entregables verificables (ejemplos) |
|---|---|
| #1 MVP (20 %) | API REST de rampa MXN↔USDC en testnet. SDK de TypeScript publicado en npm. Contrato Soroban de escrow o cuentas patrocinadas en testnet. Video del flujo de punta a punta. |
| #2 Testnet (30 %) | Integración con Etherfuse, Koywe o alfredpay en sandbox. Anchor Platform con SEP-24 para MXN. KYC por niveles. Webhooks con reintentos. Panel de conciliación. **STRIDE y plan de monitoreo onchain** (eventos, alertas). |
| #3 Mainnet (40 %) | Despliegue en mainnet. Docs públicas. Pruebas de usabilidad con comercios de KioPay. **Métrica onchain comprometida**, por ejemplo: "$50K USD de volumen acumulado en 60 días a través de N cuentas patrocinadas y del emisor registrado". Tiene que ser modesta y creíble. |

### 8.3 Cómo diferenciarnos de Pollar (requisito para no quedar como "réplica")
- **México primero y con rieles nativos:** CoDi/SPEI vía Pey, que KioPay ya opera, en lugar de solo agregar anchors de terceros. Esto da **cobro QR y push en pesos, liquidado a USDC en Stellar**.
- **Validaciones en base de datos como producto:** idempotencia, retos firmados, conciliación neta, antifraude y límites por nivel. Es algo que KioPay ya tiene y que se puede presentar como "compliance-by-design".
- **Pagos agénticos (x402)** para APIs que cobran por petición. Es una tendencia premiada y hay comunidad en México (Código 402).
- **Una alternativa es proponer *integrar* Pollar** como building block cuando entre a la Integration List, y posicionar a Mongli.mou como la capa MXN y comercial.

### 8.4 Checklist para la solicitud (lo que revisan los evaluadores)
- [ ] Una frase de valor en la primera línea. Nada de "transformar el futuro de...".
- [ ] Arquitectura completa con diagrama (Mermaid), **cómo se usa Stellar en el núcleo** (SEPs, Soroban, cuentas patrocinadas CAP-33, fee-bump) y por qué no funcionaría igual en otra cadena.
- [ ] Tracción verificable **dentro del documento**: métricas de KioPay, cobros CoDi procesados, comercios piloto.
- [ ] Equipo: experiencia comprobable en Rust/Soroban (repos), perfiles y redes sociales, y **video del equipo**.
- [ ] **Declaración de uso de IA.** Evitar documentación que parezca generada sin revisión, porque fue causa de votos "No".
- [ ] Presupuesto por entregable, solo para desarrollo. Sin marketing, legal ni auditoría. Sin inflar (el promedio de 2025 fue de unos $93K).
- [ ] Plan para hacer open source los contratos y el SDK. Licencia Apache-2.0 o MIT.
- [ ] Gitbook o Notion unificado con roadmap, diagramas, plan de pruebas y prototipos.
- [ ] Si emitimos un token MXN propio: stellar.toml (SEP-1) con prueba de reservas.
- [ ] **En la landing y el material: nada de "Backed by SDF" ni del logo del SDF.** Solo "Built on Stellar" o "recipient of an SCF award" **con el disclaimer oficial**.

### 8.5 Riesgos a resolver con el SCF y con un abogado
1. **Condición por jurisdicción para México:** preguntar directamente si nos limitarían a testnet.
2. **Regulación mexicana:** confirmar con un abogado si operar una rampa MXN↔cripto necesita socio regulado (IFPE, banco o casa de cambio) y cómo aplican la Ley Fintech y las disposiciones de Banxico. El SCF exige cumplir la ley local y **no te da ninguna validación legal**. Este punto no se investigó aquí.
3. **El juego está prohibido** en todo el SCF. No aceptar como clientes de la API a casinos ni casas de apuestas, aunque sean integradores.
4. **Volatilidad de XLM:** convertir los pagos a USDC en cuanto lleguen y no depender del precio.
5. **Time-gating de 90 días:** planear los tranches con margen y avisar antes de cualquier retraso.

### 8.6 Sobre "Stellar reinbet"
No apareció ningún programa del SDF o del SCF con ese nombre. Revisé el handbook completo, stellar.org/grants-and-funding y los recaps. El análisis fonético está en `03-stellar-reinbet.md`, donde la opción más probable es **Rabet** (wallet) y la siguiente es **Stellar Wave** (Drips). Dentro del contexto de **fondos**, lo único parecido es **Stellar Wave**, descrito arriba. Dentro del contexto de **rampas**, existe la marca oficial **"Stellar Ramps"** (estándares SEP para conectarse a la red de anchors), que también podría ser lo que se quiso decir.

---

## 9. Fuentes

**SCF Handbook (oficial)**
- Índice: https://stellar.gitbook.io/scf-handbook/llms.txt
- Bienvenida y novedades 2026: https://stellar.gitbook.io/scf-handbook/welcome-to-the-scf-handbook
- Instawards: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards
- Instawards, Official Rules: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules
- Official Rules for Submissions: https://stellar.gitbook.io/scf-handbook/scf-awards/official-rules-for-submissions
- Build Award: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award
- Submission Criteria: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/submission-criteria
- Budget & Deliverables: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/budget-and-deliverable-guidelines
- Open Track: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track
- Integration Track: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track
- Integration List: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track/integration-list
- RFP Track: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/rfp-track
- Resubmission: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/resubmission
- Quarterly Governance: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/quarterly-governance-process
- Referral Program: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/referral-program
- Recomendaciones: https://stellar.gitbook.io/scf-handbook/scf-awards/helpful-resources/overall-recommendations-for-submissions
- Información adicional del proyecto: https://stellar.gitbook.io/scf-handbook/scf-awards/helpful-resources/additional-project-information
- Audit Bank, Official Rules: https://stellar.gitbook.io/scf-handbook/supporting-programs/audit-bank/official-rules
- Liquidity Award, Official Rules: https://stellar.gitbook.io/scf-handbook/supporting-programs/stellar-liquidity-award/official-rules
- Growth Hack, Official Rules: https://stellar.gitbook.io/scf-handbook/supporting-programs/growth-hack/official-rules
- Public Goods Award, Official Rules: https://stellar.gitbook.io/scf-handbook/supporting-programs/public-goods-award/official-rules
- FAQ: https://stellar.gitbook.io/scf-handbook/additional-support/faq

**Sitio y blog oficiales**
- Rondas y fechas: https://communityfund.stellar.org/awards
- KYC del SDF: https://stellar.org/bd-kyc
- SCF 7.0: https://stellar.org/blog/ecosystem/introducing-scf-v7
- Grants & Funding del SDF: https://stellar.org/grants-and-funding
- Matching Fund: https://stellar.org/grants-and-funding/matching-fund
- Ambassador Program, noviembre 2026: https://stellar.org/blog/developers/stellar-ambassador-program-november-2026
- Ambassador Program, septiembre y octubre 2026: https://stellar.org/blog/ecosystem/stellar-ambassador-program-september-october-2026
- Ambassador Program, Instawards: https://stellar.gitbook.io/ambassador-program/get-involved/instawards
- Capítulos de LatAm: https://stellar.gitbook.io/ambassador-program/chapters/latin-america
- Capítulo México: https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter
- Stellar Ramps: https://stellar.org/blog/developers/introducing-stellar-ramps-access-stellars-on-off-ramps-with-a-single-integration
- Ramps en la documentación: https://developers.stellar.org/docs/tools/ramps
- Guía de threat modeling: https://developers.stellar.org/docs/build/security-docs/threat-modeling
- Plantilla de plan de monitoreo: https://developers.stellar.org/docs/build/security-docs/monitoring/monitoring-template-builders
- Meridian 2026: https://meridian.stellar.org/ y https://meridian.stellar.org/hackmeridian

**Recaps e informes (Stellar Community en Medium, leídos vía el feed RSS oficial)**
- Feed: https://medium.com/feed/stellar-community
- SCF #45: https://medium.com/stellar-community/scf-45-round-recap-1ecf281821ab
- SCF #44: https://medium.com/stellar-community/scf-44-round-recap-b5e8acd87045
- SCF #43: https://medium.com/stellar-community (recap #43, en el feed)
- SCF #42: https://medium.com/stellar-community/scf-42-round-recap-2400da87b250
- SCF #41: https://medium.com/stellar-community/scf-41-round-recap-319b63ca1218
- 2025 Impact Report: https://medium.com/stellar-community/stellar-community-fund-2025-impact-report-6f6c6361aaca

**Otros**
- Stellar Wave (Drips): https://www.drips.network/wave/stellar
- Accesly, envío a SCF #40: https://communityfund.stellar.org/awards/rec9zh7vNhlW5M1Hc · https://github.com/Accesly/SmartContracts
- Rain y la tarjeta de MoneyGram en Stellar: https://thepaypers.com/crypto-web3-and-cbdc/news/moneygram-launches-stablecoin-backed-card-with-visa-network
