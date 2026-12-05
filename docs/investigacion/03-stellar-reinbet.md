# 03 — ¿Qué es "Stellar reinbet"?

> Investigación hecha el 4 de diciembre de 2026 para Mongli.mou.
> El nombre llegó por dictado de voz ("Stellar reinbet" / "Reinvent stellar"). Nadie del equipo sabía cómo se escribe, así que aquí se prueban las variantes, se dice cuál es la más probable y con qué evidencia, y se explica cómo nos sirve cada una.

---

## 1. Resumen y veredicto

| Candidato | Qué es | Parecido con el sonido "reinbet" | Encaja con "lo puedes utilizar" | Confianza |
|---|---|---|---|---|
| **Rabet** (rabet.io) | Wallet de Stellar de código abierto (extensión de navegador + móvil) que se inyecta en la web como `window.rabet`, al estilo MetaMask | **Alto**: en inglés se pronuncia "RA-bet"/"REI-bet"; "Stellar Rabet" ≈ "Stellar reinbet" | Alto: es algo que una app "usa" para conectar usuarios | **~55 % (la más probable)** |
| **Stellar Wave** (Drips Wave) | Programa mensual del SDF, operado por Drips, que paga en USDC a contribuidores que resuelven issues de repos open source de Stellar | Bajo-medio ("Wave" ≠ "reinbet"), pero es el "programa" del que más se habla entre equipos en 2026 | Alto: "puedes usar Stellar Wave" para que la comunidad construya tus SDKs gratis | ~25 % |
| **Rain** (rain.xyz) | Emisor de tarjetas Visa respaldadas por stablecoins; soporte nativo en Stellar desde mayo de 2025 | Medio ("Rain" + algo) | Medio: tarjetas para nuestros clientes | ~10 % |
| **Rise In** | Plataforma educativa que hace hackatones, bootcamps y "Builder Challenges" de Stellar con el SDF | Medio-bajo ("raiz-in") | Bajo-medio | ~5 % |
| "Stellar Reinvent", "Stellar Rainbow", "Stellar Rebate", "Stellar Rewards", "Stellar Rainmaker", "Stellar Raise" | **No existe** ningún programa, producto ni herramienta oficial con esos nombres (búsquedas en stellar.org, developers.stellar.org, communityfund y prensa 2025-2026) | — | — | ~0 % |

**Conclusión:** lo más probable es que la persona del equipo dijera **"Rabet"** (la wallet). La segunda opción seria es **Stellar Wave** (el programa de recompensas de Drips). Como las dos sirven para Mongli.mou y cuestan poco, **la recomendación es integrar Rabet (vía Stellar Wallets Kit) Y meter nuestros repos públicos a Stellar Wave**. Aun así, **conviene preguntarle a esa persona con una sola frase**: "¿la wallet Rabet o el programa Stellar Wave de Drips?".

Lo que **no se pudo confirmar**: no hay ninguna fuente que diga "Stellar reinbet" literalmente; todo lo de arriba es inferencia fonética + contexto.

---

## 2. Candidato 1 (el más probable): Rabet — wallet de Stellar

### 2.1 Qué es
- Wallet **no custodial y open source** para Stellar. Se presenta como "el MetaMask de Stellar": el usuario guarda sus llaves cifradas en su propio dispositivo y "inicia sesión" en apps de Stellar con ella.
- Productos: **extensión** para Chrome, Firefox, Edge y Brave; además hay app móvil (`rabet-mobile`) y la web menciona escritorio.
- Repo: `github.com/rabetofficial/rabet-extension` — licencia GPL-3.0, ~630 estrellas.
- **Estado de mantenimiento:** última versión **1.8.0 (23-dic-2025)**, que agregó `signMessage`. La versión anterior (1.7.7) fue de abril de 2025. El repo móvil se tocó por última vez en enero de 2025. Es decir: **sigue viva pero con poco ritmo**; en 2026 no hubo releases.
- Tiene un token de gobernanza llamado **RBT** (irrelevante para nosotros; no lo necesitamos).
- Un análisis de 2026 (Scopuly) dice que Rabet ya es menos dominante que los flujos nuevos (passkeys/smart wallets, Varial — el nuevo nombre de Freighter desde oct-2026 —, MetaMask que ya trae Stellar por defecto, etc.).

### 2.2 Cómo funciona (API inyectada)
Leí el código fuente (`src/client_script/index.ts`). La extensión inyecta un objeto global `window.rabet` que se comunica con la extensión por eventos `CustomEvent` del DOM. Métodos reales:

| Método | Qué hace | Devuelve |
|---|---|---|
| `rabet.connect()` | Pide permiso al usuario para conectar el sitio | `{ publicKey, ... }` |
| `rabet.sign(xdr, network)` | Firma una transacción en XDR. `network` = `"mainnet"` o `"testnet"` | `{ xdr }` firmado |
| `rabet.signMessage(message)` | Firma un mensaje arbitrario (nuevo en v1.8.0) | firma |
| `rabet.getNetwork()` | Red activa | red |
| `rabet.isUnlocked()` | Si la wallet está desbloqueada | booleano |
| `rabet.disconnect()` / `rabet.close()` | Desconecta / cierra ventana | — |
| `rabet.on('accountChanged' \| 'networkChanged', cb)` | Escucha cambios de cuenta o de red | — |

No hace falta instalar SDK: si la extensión está, el objeto existe.

### 2.3 Cómo se integra (forma recomendada)
**No integrarla "a mano"; usar Stellar Wallets Kit** (Creit Tech, `@creit.tech/stellar-wallets-kit`), que ya trae un módulo `rabet.module.ts` junto a Varial/Freighter, xBull, Albedo, Lobstr, Hana, Ledger, Trezor, WalletConnect, MetaMask, OneKey, Bitget, etc. (repo activo, último push 20-nov-2026). Así un solo botón "Conectar wallet" soporta Rabet y todas las demás.

Limitaciones que el propio Kit documenta para Rabet:
- **No soporta `signAuthEntry`** → no puede firmar solo las *authorization entries* de Soroban. Sí puede firmar la transacción completa (XDR) aunque tenga llamadas a contratos, pero los flujos avanzados de Soroban (firmas delegadas, `require_auth` de un tercero, relayers/fee-bump con auth separada) no funcionan con Rabet.
- El Kit todavía marca `signMessage` y `getNetwork` como no soportados (el Kit no se ha actualizado a la v1.8.0 de Rabet).
- Solo redes **PUBLIC** y **TESTNET** (no futurenet ni redes locales).
- Rabet tarda en inyectar `window.rabet`; el Kit espera 100 ms antes de detectarla.

### 2.4 Precios y límites
Gratis, sin llaves de API, sin contrato. El único "costo" es la fee normal de Stellar de cada transacción.

### 2.5 Fortalezas
- Cero costo, cero dependencia comercial, open source.
- Base de usuarios histórica en Stellar (la usaban Lumenswap, Scopuly, NiceTrade, etc.).
- API mínima y simple; ya viene dentro de Stellar Wallets Kit.

### 2.6 Debilidades / huecos
- Ritmo de mantenimiento bajo (sin release en 2026).
- Sin `signAuthEntry` → incompleta para Soroban moderno.
- Es para **usuarios cripto** que ya tienen extensión; el público de Mongli.mou (empresas y personas en México que pagan en pesos) normalmente **no** tendrá Rabet. Para ellos necesitamos wallets embebidas (passkeys / smart wallets / custodia propia), no extensiones.
- Licencia GPL-3.0: podemos **usarla** sin problema (es otro programa), pero **no** copiar su código dentro de nuestros SDKs sin volverlos GPL.

---

## 3. Candidato 2: Stellar Wave (programa de Drips Wave financiado por el SDF)

### 3.1 Qué es
- Programa **mensual** de "sprints" de contribución open source. El **SDF** pone una bolsa de dinero; **Drips** opera la plataforma; los **mantenedores** (nosotros) meten issues de sus repos; los **contribuidores** los resuelven y cobran **en USDC**.
- Arrancó en **enero de 2026** ("Stellar Wave 1") y en **noviembre de 2026 ya iba en la Wave 11**.
- Cifras públicas (auto-reportadas por Drips/promotores): **más de USD 400 mil repartidos**, **más de 200 repos** en el programa, **más de 50 mil issues resueltos**, más de 1,000 desarrolladores atraídos sólo en el Q1-2026; una wave reciente tuvo 700+ contribuidores en 500+ repos.
- El reporte trimestral Q3-2026 del SDF lo menciona como uno de los motores de crecimiento de desarrolladores de Stellar (junto con **GrantFox**, otra plataforma de bounties de Stellar que reemplazó a OnlyDust).

### 3.2 Cómo funciona (para nosotros como mantenedores)
1. Entrar a la app de Drips Wave con GitHub e **instalar la GitHub App de Drips Wave** en nuestra organización.
2. **Aplicar cada repo público** a "Stellar Wave". El SDF/organizadores lo aprueban o rechazan. Si lo rechazan no se puede reaplicar: sólo apelar (primera apelación a las 2 semanas, máximo 3, con 1 mes de espera tras cada apelación negada).
3. Agregar issues desde el panel o poniéndoles la etiqueta **`Stellar Wave`** en GitHub.
4. Asignar complejidad, que define los puntos: **Trivial = 100**, **Medium = 150**, **High = 200**.
5. Cuando abre la Wave (≈ una semana a 10 días cada mes), los contribuidores aplican; revisamos su perfil (métricas de GitHub, tasa de PRs mergeados) y asignamos.
6. Revisamos y mergeamos el PR y **marcamos el issue como resuelto antes de que cierre la Wave**.
7. Al cierre, la bolsa se reparte **proporcional a los puntos** de cada quien y lo cobran on-chain. **El mantenedor no paga nada.**
8. Reseñas mutuas anónimas durante 14 días. Los issues no resueltos pasan a la siguiente Wave.

### 3.3 Precios y límites
Gratis para el mantenedor. Sólo repos **públicos**. Hay límites de cuántas aplicaciones puede tener un contribuidor a la vez. La conversión puntos → dólares no es fija (depende de la bolsa y de cuántos puntos se generen ese mes).

### 3.4 Fortalezas para Mongli.mou
- **Mano de obra pagada por el SDF** para lo que es bien de público: SDKs (JS/TS, Python, Go, PHP), ejemplos, docs en inglés/español, tests, plugins (WooCommerce, Shopify, Next.js), CLI, adaptadores de wallets.
- **Señal fuerte para el SCF / Instawards**: tener repos aprobados en Stellar Wave, con contribuidores externos e issues resueltos, demuestra tracción de desarrolladores y compromiso con el ecosistema (los revisores del SCF valoran actividad open source real).
- Visibilidad ante 700+ devs de Stellar cada mes = futuros integradores de nuestras APIs.

### 3.5 Debilidades / riesgos
- Calidad variable de los PRs; requiere tiempo de revisión del equipo cada mes.
- Sólo repos públicos: el núcleo sensible (motor de rampas, conciliación CoDi, KYC, reglas antifraude, llaves) **no** debe ir ahí.
- Riesgo de "issues de relleno" si no se planean bien; el SDF puede rechazar repos de poca calidad.

---

## 4. Candidato 3: Rain — tarjetas Visa respaldadas por stablecoins

- **Qué es:** plataforma de **emisión de tarjetas** (Visa, y miembro principal de Mastercard desde mayo de 2026 según terceros) donde el colateral y la liquidación diaria con Visa se hacen en stablecoins. Rain Products, Inc. es program manager; tarjetas de débito en EE.UU. emitidas por Cross River Bank.
- **Stellar:** el 29-mayo-2025 anunció **soporte nativo en Stellar** (con Solana; la nota de prensa sindicada también incluye Tron), orientado a remesas y pagos transfronterizos. Funciona con wallets custodiales y no custodiales.
- **LatAm:** dice operar en Norteamérica y LAC; tiene programas en Colombia (Qash) y LatAm (NAKA+). **No encontré confirmación de un programa en México.**
- **Integración:** su documentación (`docs.rain.xyz`) está **cerrada con código de acceso**; hay que ser partner (proceso comercial + KYB). No pude ver endpoints públicos.
- **Para Mongli.mou:** sería la pieza "tarjeta" del menú (gastar el saldo USDC de Stellar en cualquier comercio Visa). No es para la beta; sí para la fase post-award. Alternativas a comparar en su momento: Reap (emisor principal en México y Hong Kong), BlindPay, etc.

---

## 5. Candidato 4: Rise In

- Plataforma educativa que, junto con el SDF, organiza hackatones (p. ej. APAC Stellar Hackathon 2026), "Stellar Build Station" (sprints de 21 días en ciudades de India), residencias y "Builder Challenges" mensuales.
- Para Mongli.mou: canal para **difundir nuestras APIs** (talleres "construye tu app de pagos en pesos con Mongli.mou") y posible fuente de usuarios-desarrolladores. Poca relación con "reinbet".

---

## 6. Variantes descartadas (con evidencia)

- **Stellar Reinvent / Rainbow / Rebate / Rewards / Rainmaker / Raise:** búsquedas en stellar.org, developers.stellar.org, communityfund.stellar.org, blog trimestral Q2 y Q3-2026 del SDF y prensa: **no aparece** ningún programa ni herramienta con esos nombres.
- **Stellar Ramp / "rampa":** no hay un producto oficial llamado así; las rampas en Stellar se hacen con *anchors* (SEP-6/24/31) y el *Anchor Directory*. Eso se cubre en otros reportes de esta carpeta.
- **Stellar Build Better / Stellar Hacks:** existen (Build Better Smart Contract Challenge 2024, hackatones), pero suenan nada parecido a "reinbet".
- Programas reales del SDF en 2025-2026 que sí podemos usar (aunque no sean "reinbet"): **SCF (incluye Instawards de hasta USD 15 mil para prototipos)**, **Stellar Ambassador Program** (desde ago-2026, nivel *Builder* da acceso a Instawards), **Stellar Wave** (Drips), **GrantFox** (bounties), **CV Labs accelerator**, **Bug Bounty unificado en HackerOne** (desde 7-may-2026), **HackMeridian**.

---

## 7. Implicaciones para Mongli.mou (accionable)

1. **Confirmar con una pregunta** a la persona del equipo: "¿Rabet (la wallet) o Stellar Wave (Drips)?". Mientras tanto, hacer las dos cosas de abajo, que son baratas.
2. **Wallets "trae la tuya" con Stellar Wallets Kit** en nuestro widget/checkout y en el dashboard de desarrolladores: un solo componente soporta Rabet, Varial (ex-Freighter), xBull, Lobstr, Hana, Albedo, Ledger, Trezor, MetaMask y WalletConnect. No escribir integraciones wallet por wallet.
3. **No depender de Rabet para Soroban:** si un flujo necesita `signAuthEntry` (contratos con autorización de terceros, pagos programados, escrows), detectarlo y ofrecer otra wallet o nuestra **wallet embebida** (passkeys/smart wallet). Rabet sirve para pagos clásicos, trustlines y transacciones completas.
4. **Para el usuario común mexicano, wallet embebida por defecto** (crear cuenta con correo + passkey, sin extensión). Las extensiones como Rabet quedan como opción "avanzada / cripto-nativa". Esto también nos diferencia de Accesly/Pollar.
5. **Usar `signMessage` (Rabet v1.8.0, Varial, etc.) para "Iniciar sesión con Stellar"** (SEP-10/SEP-45 style): el desarrollador prueba que controla una cuenta sin pagar fee. Útil en nuestro portal de API keys.
6. **Abrir repos públicos y aplicarlos a Stellar Wave desde la beta (testnet):** `moni-sdk-js`, `moni-sdk-python`, `moni-cli`, `moni-examples`, `moni-docs`, plugins (WooCommerce/Shopify/Next.js), adaptadores de webhooks. Preparar 20-40 issues bien escritos con etiqueta `Stellar Wave` (mezcla 100/150/200 puntos). El núcleo (rampas MXN/CoDi de KioPay, KYC, conciliación, antifraude) se queda **privado**.
7. **Usar las métricas de Stellar Wave en la solicitud del SCF/Instawards:** número de contribuidores externos, issues cerrados, repos aprobados. Es evidencia concreta de "bien público" y adopción de desarrolladores.
8. **Unirse al Stellar Ambassador Program (nivel Builder)** como ruta adicional hacia Instawards (hasta USD 15 mil para prototipar).
9. **Tarjetas (Rain) como fase 3, post-award y post-mainnet:** abrir conversación comercial con Rain (y comparar con Reap, que sí documenta México) para que los saldos USDC de Mongli.mou puedan gastarse con Visa. No meterlo en la beta.
10. **Revisar licencias:** Rabet es GPL-3.0 → usarla como dependencia externa (extensión del usuario) está bien; no copiar su código. Stellar Wallets Kit tiene licencia propia (revisar antes de distribuir).

---

## 8. Fuentes

- Rabet, sitio oficial: https://rabet.io/
- Rabet, documentación: https://docs.rabet.io
- Rabet, repo y código de la API inyectada: https://github.com/rabetofficial/rabet-extension (archivo `src/client_script/index.ts`; commits v1.8.0 del 22-23 dic 2025)
- Rabet en Chrome Web Store: https://chromewebstore.google.com/detail/rabet/hgmoaheomcjnaheggkfafnjilfcefbmo
- Rabet en Firefox Add-ons: https://addons.mozilla.org/en-US/firefox/addon/rabet/
- Stellar Wallets Kit, módulo Rabet: https://github.com/Creit-Tech/Stellar-Wallets-Kit (`src/sdk/modules/rabet.module.ts`)
- Scopuly, "Stellar Wallets in 2026": https://scopuly.medium.com/stellar-wallets-in-2026-why-the-ecosystem-needs-more-than-one-best-wallet-bd20eeb57b9b
- Issue de adaptador Rabet pendiente (sep-2026): https://github.com/RaceeyXo/use-stellar/issues/395
- Drips Wave (producto): https://www.drips.network/solutions/wave
- Drips Wave (docs): https://docs.drips.network/wave/
- Drips Wave, participación de mantenedores: https://docs.drips.network/wave/maintainers/participating-in-a-wave/
- Lumen Loop, lanzamiento de Stellar Wave 1: https://lumenloop.com/news/drips-wave-launching-january
- Radworks, Drips Q1-2026: https://community.radworks.org/t/drips-org-q1-2026-update/3721
- Stellar Nigeria, "Over $400,000 went to Stellar contributors": https://dev.to/stellar_nigeria/over-400000-went-to-stellar-contributors-this-year-33jd
- SDF, Q3-2026 "The rail put to work": https://stellar.org/blog/foundation-news/q3-2026-the-rail-put-to-work
- SDF, Q2-2026: https://stellar.org/blog/foundation-news/q2-2026-what-stellar-was-built-for-has-arrived
- Stellar Ambassador Program (Blockchain.News): https://blockchain.news/news/stellar-ambassador-program-launch
- Freighter → Varial: https://blockchain.news/news/stellar-freighter-rebrands-varial-discover-directory
- Wallets en developers.stellar.org: https://developers.stellar.org/docs/tools/developer-tools/wallets
- GrantFox en SCF: https://communityfund.stellar.org/project/grantfox-4zq
- Rain + Stellar (sitio de Rain): https://www.rain.xyz/resources/rain-expands-support-to-solana-and-stellar-enabling-more-partners-to-launch-stablecoin-powered-card-programs
- Rain + Stellar (CoinDesk, 29-may-2025): https://www.coindesk.com/business/2025/05/29/rain-expands-stablecoin-visa-cards-to-solana-tron-and-stellar-as-digital-payment-gains-momentum
- Rain, emisión de tarjetas: https://www.rain.xyz/product/card-issuing
- Comparativo de emisores de tarjetas con stablecoins: https://blindpay.com/resources/more/stablecoin-card-issuing-platforms-compared
- Rise In + Stellar, hackatón APAC: https://bitpinas.com/feature/rise-in-stellar-apac-hackathon/
- Rise In en SCF: https://communityfund.stellar.org/project/rise-in
