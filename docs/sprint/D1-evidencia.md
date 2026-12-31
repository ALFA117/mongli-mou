# D1: evidencia de la rampa con el sandbox de Etherfuse

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Todavía no hay ninguna orden que cuente para la meta; las 15 pruebas previas al sprint están en la sección 1. Todo será testnet y sandbox, sin dinero real.
> Alcance: [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md) (D1). Tareas: [PLAN-SPRINT.md](PLAN-SPRINT.md).

Reglas para llenarla:

- Solo entra lo que pasó de verdad, con su fecha y hora de CDMX. Lo que falló también se anota.
- Nada de llaves, secretos, nombres ni correos. Los IDs de orden de personas de fuera solo con su permiso firmado ([CONSENTIMIENTO.md](../pilotos/CONSENTIMIENTO.md)).
- No se borran filas. Una orden vencida o fallida se queda con su estado.

## 1. Configuración del sandbox (P-01, D1-02) · llena Diego

| Dato | Valor | Fecha |
|---|---|---|
| ID de nuestra organización (`GET /me`) | | |
| Identificador y emisor de USDC (`GET /supported_assets?chain=stellar`) | «USD Coin», `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (el de Circle). El catálogo trae otro USDC, «Etherfuse Test USDC» (`GC3CW7ED…`), que no se usa | 28-dic-2026 (dato de Diego) |
| ID de la cuenta de pago CLABE | | |
| ID de la cuenta de pago wallet | | |
| Cuenta de fondeo de Etherfuse que firma el fee bump (se ve en la primera entrega) | `GAVBH3HAEZDPYJLN3SFTOTXQFF7WTV2SLDQSBNY6DH4PBQVB7D66SFKK` | 28-dic-2026 (Horizon) |

### Persona de prueba de KYC

El SOW la incluye en D1. Se crea una vez ([decisión 19](D1-decisiones.md)).

| Dato | Valor |
|---|---|
| Decisión de P-02 (crearla / pedir a BAF trabajar sin ella) | Crearla |
| ID de la persona de prueba | |
| Fecha de `kyc/simulate` | |
| Resultado de `GET kyc` | |
| Si no se crea: fecha y enlace o copia de la respuesta escrita de BAF, sin datos personales | |

### Pruebas previas al sprint: 15 entregas (NO cuentan para la meta)

Las hizo Diego con su integración, que todavía no está en `main` ni en producción. Revisadas en Horizon testnet el 28-dic-2026: las 15 son exitosas, son un pago en USDC de Circle y la comisión la pagó la cuenta de fondeo de Etherfuse. Horizon no dice el monto en pesos ni el ID de la orden, así que eso no está revisado.

| # | Fecha y hora (UTC) | USDC | Hash |
|---|---|---|---|
| 1 | 2026-12-22 22:37:02 | 5.0029224 | [`72e2bdf3…ca3de53f`](https://stellar.expert/explorer/testnet/tx/72e2bdf3ee3ae0c1961458f7557fc3b220bf5af01319b8c03962d431ca3de53f) |
| 2 | 2026-12-22 22:49:47 | 5.1531754 | [`e5c6b33a…988c0d6e`](https://stellar.expert/explorer/testnet/tx/e5c6b33ac06b05efcdeac458fb77783c332f7e187ff54f93778ddf1c988c0d6e) |
| 3 | 2026-12-22 23:30:57 | 10.0017437 | [`334a7709…a4b2edce`](https://stellar.expert/explorer/testnet/tx/334a77094cf2545ec9dd806c7c63573e33302e00d4d82a7e9b2285eca4b2edce) |
| 4 | 2026-12-22 23:54:27 | 2.5014173 | [`3303f3c0…40122e0e`](https://stellar.expert/explorer/testnet/tx/3303f3c0aeded4e71d2f331a2c07e73476cd1287f81ead7cfce9f8a140122e0e) |
| 5 | 2026-12-23 00:11:02 | 10.0057647 | [`9c5c7851…ee286bc1`](https://stellar.expert/explorer/testnet/tx/9c5c7851469cbc3193ddda9c30d72e1db927da7b848ce11cf92396b4ee286bc1) |
| 6 | 2026-12-23 00:11:32 | 19.5150663 | [`b3c3f0b7…61d8ce29`](https://stellar.expert/explorer/testnet/tx/b3c3f0b74989d8dca1c27b321a1019a1e14b36db395b85da17a58d1d61d8ce29) |
| 7 | 2026-12-23 00:16:27 | 10.8083444 | [`63292ef1…51d8e2a4`](https://stellar.expert/explorer/testnet/tx/63292ef134155e7d9fdfebee27168cc3d674cd8935c5f375b30a0f6a51d8e2a4) |
| 8 | 2026-12-23 15:32:23 | 6.8505010 | [`315b97c0…9b162f6c`](https://stellar.expert/explorer/testnet/tx/315b97c0de2db86b84e7afec31a38589b5b99e5884169d2d0b0c66439b162f6c) |
| 9 | 2026-12-24 18:47:19 | 6.2112142 | [`869ba07b…ba3df882`](https://stellar.expert/explorer/testnet/tx/869ba07bd5bdc97a5c05be50976bf6e7ab4db18011edc6e5bc4203d6ba3df882) |
| 10 | 2026-12-24 19:06:44 | 7.5476453 | [`6841d438…649cc9b1`](https://stellar.expert/explorer/testnet/tx/6841d4384e99e99f31a185d9c864890998d01f8f47f4f99c4dfacba4649cc9b1) |
| 11 | 2026-12-28 15:48:01 | 7.5145244 | [`60c24581…3e1a9942`](https://stellar.expert/explorer/testnet/tx/60c245811ade7437c518313175b2daacdf591e65bdddba1b2f1879d03e1a9942) |
| 12 | 2026-12-28 16:05:21 | 6.8641512 | [`ea061105…d62907b3`](https://stellar.expert/explorer/testnet/tx/ea06110584eab3d70eb7f80ca13b2cb6da5435fc14083abd089f7fddd62907b3) |
| 13 | 2026-12-28 16:08:51 | 7.1647709 | [`1adbbc37…748e00f9`](https://stellar.expert/explorer/testnet/tx/1adbbc3727d74af33058252cf941eeedb96c8615e0fb84565132e708748e00f9) |
| 14 | 2026-12-28 16:10:56 | 7.5655973 | [`3c179dc3…9025baed`](https://stellar.expert/explorer/testnet/tx/3c179dc3f6a8f4cbf351ee630bc53727d6e998ba86aa7bbe621083329025baed) |
| 15 | 2026-12-28 16:14:16 | 8.0111577 | [`766f63a5…9007b977`](https://stellar.expert/explorer/testnet/tx/766f63a5c4b7b3a1e8119a43db0bd795fb7e93a8dd214aa6c37fcab99007b977) |

## 2. Hitos del SOW

| Semana | Hito | Fecha y hora | Evidencia | Quién lo llena |
|---|---|---|---|---|
| 1 | Primera cotización del sandbox por la API de Mongli.mou (D1-04) | | `quoteId`, monto y respuesta sin secretos | Diego |
| 2 | Primera orden completada con hash (D1-08) | | ID y enlace a stellar.expert | Diego |
| 2 | Esa orden, conciliada por hash (D3-08a) | | Salida del comando | Edgar |

## 3. Órdenes del sprint (meta: 20 completadas, de 100 a 500 MXN)

Cuotas internas: 1 al 17 de enero, 10 al 24 de enero y 20 a más tardar el 29 de enero.

- **Entrega:** `directa` o `claimable`. En una `claimable`, el hash final es el del reclamo del cliente; se anota también el de la transacción que creó el saldo.
- **Conciliada:** `sí`, `no` (con el motivo) o `fuera` si la orden no se completó.
- **Origen:** `equipo`, `dev externo` o `piloto`.

| # | Fecha | ID de orden | Monto MXN | Activo y cantidad | Entrega | Estado final | Hash | Conciliada | Origen |
|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | |

### Resumen al corte

| Órdenes | Cantidad |
|---|---|
| Completadas | |
| Vencidas | |
| Fallidas | |
| Devueltas | |
| Abiertas al corte | |
| **Total creadas en el sprint** | |

## 4. Pruebas contra producción

| Meta del SOW | Cómo se prueba | Fecha | Resultado | Quién lo llena |
|---|---|---|---|---|
| Un `Idempotency-Key` repetido devuelve la misma orden (D1-06) | El mismo `curl` dos veces: mismo ID | | | Diego |
| Una firma inválida responde 401 (D1-09) | `curl` al webhook con una firma falsa | | | Diego |
| Eventos `ramp.order.*` con reintentos guardados (D1-12) | Bitácora de entregas de una orden, con un reintento | | | Diego |
| Entrega como claimable balance en `/reclamar` (D1-13) | Una orden a una wallet sin trustline del USDC del catálogo | | | Diego |
| Widget con la etiqueta «Etherfuse sandbox · testnet» (D1-14) | `verify_live.sh` y captura en es y en | | | Diego |

## 5. Desarrolladores externos (meta: 2)

| Alias | Fecha | ID de orden | Minutos con el quickstart | Permiso firmado (sí/no) | Issues abiertos |
|---|---|---|---|---|---|
| Dev-1 | | | | | |
| Dev-2 | | | | | |

## 6. Video de demo

| Dato | Valor |
|---|---|
| Enlace | |
| Duración | |
| Revisado cuadro por cuadro sin secretos ni datos personales (quién y cuándo) | |
