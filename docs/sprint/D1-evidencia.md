# D1: evidencia de la rampa con el sandbox de Etherfuse

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Plantilla vacía: hoy no hay ninguna orden del sandbox. Todo será testnet y sandbox, sin dinero real.
> Alcance: [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md) (D1). Tareas: [PLAN-SPRINT.md](PLAN-SPRINT.md).

Reglas para llenarla:

- Solo entra lo que pasó de verdad, con su fecha y hora de CDMX. Lo que falló también se anota.
- Nada de llaves, secretos, nombres ni correos. Los IDs de orden de personas de fuera solo con su permiso firmado ([CONSENTIMIENTO.md](../pilotos/CONSENTIMIENTO.md)).
- No se borran filas. Una orden vencida o fallida se queda con su estado.

## 1. Configuración del sandbox (P-01, D1-02) · llena Diego

| Dato | Valor | Fecha |
|---|---|---|
| ID de nuestra organización (`GET /me`) | | |
| Identificador y emisor de USDC (`GET /supported_assets?chain=stellar`) | | |
| ID de la cuenta de pago CLABE | | |
| ID de la cuenta de pago wallet | | |
| Cuenta de fondeo de Etherfuse que firma el fee bump (se ve en la primera entrega) | | |

### Persona de prueba de KYC

El SOW la incluye en D1. Propuesta: crearla una vez; se decide en P-02.

| Dato | Valor |
|---|---|
| Decisión de P-02 (crearla / pedir a BAF trabajar sin ella) | |
| ID de la persona de prueba | |
| Fecha de `kyc/simulate` | |
| Resultado de `GET kyc` | |
| Si no se crea: fecha y enlace o copia de la respuesta escrita de BAF, sin datos personales | |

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
