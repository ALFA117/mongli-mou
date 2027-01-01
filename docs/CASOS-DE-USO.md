# Casos de uso de Mongli.mou

> Auditoría del 17-dic-2026, hecha como jefe de producto. Todo en testnet.
> Cada caso tiene una prueba automática en [`scripts/casos-de-uso.mjs`](../scripts/casos-de-uso.mjs). Mueve fondos **de prueba**: una orden de rampa, un pago de 1 XLM y un claim de 1 XLM. Por omisión corre contra el servidor local (`http://localhost:3017`, `pnpm dev -p 3017`); otro puerto local con `BASE=http://localhost:3000`. Un servidor remoto, producción incluida, solo se pide de forma explícita con `MONGLI_BASE_URL` (una variable `BASE` que apunte a un host remoto se rechaza). La auditoría del 17-dic se corrió contra producción.
>
> ```bash
> node scripts/casos-de-uso.mjs                                                  # servidor local
> MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/casos-de-uso.mjs   # producción
> ```
>
> **Ojo:** `POST /api/v1/keys` permite 5 llaves por hora por IP. Si corres el script más de 5 veces en una hora, el caso 1 sale con 429 y los que necesitan llave (10, 11 y 12) fallan detrás de él. Eso es el límite funcionando, no un error.

> Los ataques, las pruebas de usuario y el plan de entrega están en [sprint/PLAN-PRUEBAS-Y-ENTREGA.md](sprint/PLAN-PRUEBAS-Y-ENTREGA.md).

## Quiénes usan Mongli.mou

- **Desarrollador:** integra la API en su app (fintech, marketplace, nómina) desde su servidor.
- **Usuario de la rampa:** prueba el depósito de pesos a USDC desde el celular.
- **Revisor de la SDF:** tiene 10 minutos para comprobar qué funciona de verdad.
- **Operador:** quiere saber si el servicio y la red están sanos.

## Los 20 casos

| # | Quién | Caso | Cómo se comprueba | Resultado 17-dic |
|---|---|---|---|---|
| 1 | Desarrollador | Crear llaves de prueba y consultar su app | `POST /keys` y `GET /me` con la `sk_test` | ✅ |
| 2 | Desarrollador | Validar la CLABE que da un cliente | CLABE buena (banco Banamex) y una con el dígito verificador mal (dice cuál esperaba) | ✅ |
| 3 | Desarrollador | Validar RFC y CURP | Formato, fecha y dígito verificador; saca la fecha de nacimiento | ✅ |
| 4 | Desarrollador | Validar un correo con error de dedo | `ana@gmial.com` → sugiere `ana@gmail.com` | ✅ |
| 5 | Desarrollador | Impedir que un usuario pegue su llave secreta | Una `S…` responde 400 `secret_key_detected`; una dirección corta, `valid: false` | ✅ |
| 6 | Desarrollador | Cotizar un depósito MXN → USDC | Tipo de cambio público, precio del DEX y vencimiento en 2 min | ✅ ≈0.5 s |
| 7 | Desarrollador | Cotizar un retiro USDC → MXN | Cotización de solo lectura | ✅ |
| 8 | Usuario de la rampa | Depositar y recibir en su wallet | Orden en XLM → SPEI simulado → pago **real** en testnet desde nuestra cuenta; repetir el depósito no paga dos veces | ✅ ≈3–5 s |
| 9 | Desarrollador | Entender por qué falla una orden | Sin token 401, destino malo 400, monto enorme 400, cada uno con su código | ✅ |
| 10 | Desarrollador | Mandar un pago sin duplicarlo | Mismo `Idempotency-Key` dos veces → el mismo pago | ✅ ≈4 s |
| 11 | Desarrollador | Mandar dinero que se reclama después | Claimable balance, página `/reclamar/{id}` y `GET /claims/{id}`. Desde el 25-dic la página también permite cobrarlo con la extensión Freighter; esa parte tiene su propia prueba (abajo) | ✅ ≈4.5 s |
| 12 | Desarrollador | Probar su receptor de webhooks | Secreto y evento de muestra firmado (Standard Webhooks) | ✅ |
| 13 | Desarrollador | Recibir errores útiles | Sin llave 401, ruta inexistente 404, ruta planeada 501, siempre en JSON | ✅ |
| 14 | Desarrollador | Generar un cliente desde la especificación | `/openapi.json` en OpenAPI 3.1 con 32 rutas y CORS | ✅ |
| 15 | Desarrollador | Llamar a la API desde el navegador | Preflight CORS de `/quote` y `/verify/*` | ✅ |
| 16 | Usuario de la rampa | Abrir la rampa en inglés y en español | `/rampas` y `/es/rampas` | ✅ |
| 17 | Revisor de la SDF | Comprobar que el pago existe en la red | El hash de la orden está en Horizon testnet, exitoso y con memo `mongli:<orden>` | ✅ |
| 18 | Revisor de la SDF | Ver toda la evidencia en un lugar | `/evidencia` y `/api/v1/ramp/evidence` incluyen la orden recién hecha | ✅ |
| 19 | Operador | Saber si el servicio está sano | `/api/v1/status` y `/api/v1/network` con latencias reales | ✅ |
| 20 | Wallets y anclas | Descubrir a Mongli.mou en Stellar | `/.well-known/stellar.toml` (SEP-1) con CORS abierto | ✅ |

Además, a mano:
- La orden en **USDC** a una wallet con trustline (paso 3 del inicio rápido para revisores) entregó 9.97 USDC de prueba comprados en el DEX de testnet, en ≈4 s.
- Desde el 22-dic, las órdenes en **USDC** las procesa y entrega el sandbox de Etherfuse (≈2 min) y la wallet se registra antes. Se probó en vivo desde un servidor local con el SDK, con el inicio rápido y con [`scripts/orden-etherfuse.mjs`](../scripts/orden-etherfuse.mjs). Por eso el caso 8 usa XLM: no necesita registrar una wallet en cada corrida.
- **Reclamar con la extensión (25-dic, caso 11):** el botón «Reclamar con Freighter» de `/reclamar/{id}` revisa red y cuenta, fondea o agrega la trustline si hace falta, y reclama. Lo prueba [`tests/reclamar-freighter.e2e.ts`](../tests/reclamar-freighter.e2e.ts) en testnet contra un servidor local, con la extensión **simulada**. No está probado con la extensión real (ahora se llama Varial), y `casos-de-uso.mjs` no lo cubre: solo revisa que la página abra.
- **113 enlaces** del sitio en los dos idiomas, sin ninguno roto. Todas las páginas tienen título, descripción y un solo `h1`.

## Lo que se mejoró

| Fecha | Mejora | Caso |
|---|---|---|
| 17-dic | El 429 de `POST /keys` mandaba los encabezados del límite general («te quedan 30 de 60»), así que un cliente que los leyera reintentaba en vano. Ahora dice el límite real: 5 por hora, 0 restantes y cuándo se libera | 1 |
| 17-dic | El inicio rápido de `/en` se rompía con «Copy code»: dejaba `MONGLI_SK="sk_test_…"`, `DEST="G…"` y `ORDER_ID="onr_test_…"` literales, y usaba `uuidgen`. Ahora cada bloque guarda los valores solo (con `python3`), la opción B queda comentada y las llaves de idempotencia son fijas (`review-pay-1`). Probado tal cual en bash y zsh; `tests/quickstart.test.ts` impide que regresen los marcadores | 17, 18 |
| 17-dic | README, hoja de ruta y «Novedades» al día con la aprobación: el README ya no promete un ledger de Postgres en el sprint (está fuera de alcance), la hoja de ruta ya no dice «producción con el award», la Fase 1 ya no termina después de la 2 y hay una novedad del 14-dic | 17, 18 |
| 17-dic | Rampa: la CLABE de demostración decía «STP · beneficiario: Mongli» y la CLABE, la referencia, el monto y la dirección de retiro traían botón de copiar. Ahora dice que el banco 999 no existe y que no se transfiera, y esas filas llevan la etiqueta «Simulado» en vez del botón | 8, 16 |
| 17-dic | Textos en presente sobre cosas que no existen: la descripción del repo en GitHub prometía «payouts and passkey wallets» (responden 501), la tarjeta de rampas decía que los pesos «entran y salen» y el README decía «open passkey wallets». Ahora dicen qué funciona hoy y qué está planeado | 17, 18 |
| 17-dic | /rampas: las llamadas de diseño (`/v1/ramp_quotes`, `/v1/onramps`) parecían reales y la etiqueta «diseño · beta» no se veía en el celular. Ahora cada pestaña dice si es diseño o si funciona hoy, en todos los tamaños, y cada bloque de diseño empieza con un comentario que manda a `POST /api/v1/ramp/orders` | 9, 13 |
| 17-dic | /evidencia: las horas salen en hora de la Ciudad de México sin decirlo; ahora lo dice (UTC−6). La frase «cada orden de prueba termina en una transacción» ahora aclara que es la orden cuyo depósito simulado se confirmó | 18 |
| 17-dic | Idempotencia: la sección general de /desarrolladores decía «la llave se guardará 24 h» y que la llave se guardaba en una base, contra «no hay ventana de 24 h» en pagos. Ahora dice lo que hace hoy y enlaza a pagos; además se explica la operación `create_account` de 1 XLM que se ve en el explorador (es el marcador, no una comisión) | 2, 7 |
| 17-dic | Inicio rápido en español: nueva página `/es/desarrolladores/inicio-rapido` (y `/desarrolladores/inicio-rapido` en inglés) con los mismos seis pasos y los mismos comandos y variables; /desarrolladores, el SDK y /evidencia ya no mandan a la versión en inglés. Una prueba compara los comandos de los dos idiomas | 1, 3 |
| 17-dic | Rampa: «Crea una wallet de testnet» mandaba a /estado y se perdía la orden. Ahora un botón crea la cuenta en el navegador, la fondea con Friendbot, llena el destino y muestra la llave secreta para copiarla (nunca llega al servidor) | 6, 7 |
| 17-dic | Errores de la API en inglés: con `Accept-Language: en` el `message` sale en inglés (tabla por `code`, ~75 códigos) y la respuesta trae `Content-Language`; el `code` no cambia y sin el encabezado todo sigue igual. Las páginas propias siguen recibiendo español. `missing_order_token` ya menciona `X-Order-Token`. Además se regresó a la doc el `409 idempotency_in_progress`, que sí existe (se había quitado por error en la mejora de idempotencia) | 2, 11, 12 |
| 25-dic | `/reclamar/{id}` solo explicaba cómo cobrar a mano en Stellar Laboratory. Ahora se puede cobrar ahí mismo con la extensión Freighter en testnet; los pasos a mano siguen como respaldo. Falta probarlo con la extensión real | 11 |
| 25-dic | El inicio rápido avisa a quien da un taller con una sola red: 5 llaves y 6 órdenes de rampa liquidadas por hora, y que preparar las llaves antes no sube el tope de la rampa. Los topes no cambiaron | 1, 8 |

## Pendientes priorizados

Salen de la auditoría de producto del 17-dic (revisor, desarrollador y usuario en celular). Se atacan de una en una, con prueba, commit y deploy.

| # | Pendiente | A quién afecta | Tamaño | Estado |
|---|---|---|---|---|
| 1 | El inicio rápido de /en se rompía al copiarlo entero | Revisor de la SDF | Chico | ✅ 17-dic |
| 2 | Los mensajes de la API salen solo en español; con `Accept-Language: en` deberían salir en inglés (el `code` no cambia). El widget traduce con expresiones regulares sobre el texto del servidor. `missing_order_token` no menciona `X-Order-Token` | Revisor, desarrollador externo | Mediano | ✅ 17-dic |
| 3 | El README y la hoja de ruta siguen con textos de antes de la aprobación: el README promete «Postgres ledger» (fuera de alcance), el subtítulo de la hoja de ruta habla de producción, la Fase 1 termina después de la 2 y «Novedades» no tiene la aprobación | Revisor | Chico | ✅ 17-dic |
| 4 | La idempotencia se explica de tres formas (memo, cuenta marcador y «Beta, 24 h»), y ninguna página explica la operación extra de `create_account` de 1 XLM | Revisor técnico, desarrollador | Chico | ✅ 17-dic |
| 5 | No hay inicio rápido en español: `/es/desarrolladores` manda a la versión en inglés y las variables cambian de nombre | Desarrollador mexicano | Mediano | ✅ 17-dic |
| 6 | En el celular, «Crea una wallet de testnet» saca al usuario de la rampa y se pierde lo que llevaba | Usuario en celular | Mediano | ✅ 17-dic |
| 7 | La CLABE de demostración dice «STP», trae botones de copiar y no cuadra con el banco 999 que genera el servidor | Usuario en celular | Chico | ✅ 17-dic |
| 8 | En /rampas, los endpoints que son solo diseño (`/v1/ramp_quotes`, `/v1/onramps`) parecen reales; la etiqueta «diseño · beta» no se ve en el celular | Desarrollador | Chico | ✅ 17-dic |
| 9 | Textos en presente sobre cosas que no existen: la descripción del repo en GitHub (payouts, wallets) y la tarjeta «Pesos por SPEI entran… y salen» | Revisor, visitante | Chico | ✅ 17-dic |
| 10 | /evidencia: horas sin zona horaria, respaldo del 8-dic desactualizado y «every test order ends in a transaction» | Revisor | Chico | ✅ 17-dic (sin regenerar el respaldo del 8-dic, que queda como respaldo con fecha) |

Otros, sin prioridad todavía: `/es/desarrolladores` pesa 1.1 MB de HTML (115 KB comprimido) y la tabla de errores se manda dos veces. En un taller con una sola red Wi-Fi, los topes de 5 llaves y 6 órdenes de rampa por hora siguen bloqueando a los equipos de más; el inicio rápido y [pilotos/GUION.md](pilotos/GUION.md) ya lo avisan y dicen qué hacer.
