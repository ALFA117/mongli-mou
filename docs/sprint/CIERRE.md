# Reporte de cierre del sprint

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Plantilla vacía: ninguna cifra está medida todavía.
> Sprint del 4 de enero al 2 de febrero de 2027. Metas copiadas de [APPROVED-SCOPE.md](../instawards/APPROVED-SCOPE.md). Todo es testnet y sandbox.

## Fechas

| Fecha | Qué | Quién |
|---|---|---|
| 29 ene | Última orden y último piloto | Los dos |
| 31 ene | Corte de cifras y borrador de este reporte | Los dos |
| 1 feb | Revisión: cada quien revisa las cifras del otro | Los dos |
| 2 feb | Conciliación final, cierre de cifras y reporte publicado | Los dos |
| Por confirmar con BAF | Formulario de cierre, cuando BAF lo abra. Checkpoint 1 (fecha de pago + 14 días) y checkpoint 2 (+ 28 días) | Los dos |

Las cuatro primeras son metas internas. Si el checkpoint 2 cae después del 2 de febrero, producción, sondas y `/evidencia` siguen encendidas hasta ese día, y lo que se mida después se anota aparte.

## Metas del SOW

Cada cifra lleva un enlace, un comando o un SQL con el que otra persona obtiene el mismo número. Si no se llegó, se pone la cifra real y se explica abajo.

### D1 · Rampa con el sandbox de Etherfuse

| Meta | Cifra | Medida el | Evidencia y cómo se mide | Quién la llena |
|---|---|---|---|---|
| 20 o más órdenes completadas (100–500 MXN) con hash en stellar.expert | | | `/evidencia` y [D1-evidencia.md](D1-evidencia.md) §3 | Diego |
| 2 o más desarrolladores externos completan una orden con el quickstart | | | [D1-evidencia.md](D1-evidencia.md) §5, con permiso | Los dos |
| Un `Idempotency-Key` repetido devuelve la misma orden | | | [D1-evidencia.md](D1-evidencia.md) §4 | Diego |
| Una firma inválida responde 401 | | | [D1-evidencia.md](D1-evidencia.md) §4 | Diego |

### D2 · Passkey y patrocinador

| Meta | Cifra | Medida el | Evidencia y cómo se mide | Quién la llena |
|---|---|---|---|---|
| 30 o más wallets con passkey creadas con el patrocinador | | | `/evidencia` y la historia de la cuenta patrocinadora en stellar.expert, desde el 4 de enero | Edgar |
| 5 o más de esas wallets son de pilotos de fuera, contadas aparte | | | [RESUMEN.md](../pilotos/RESUMEN.md) | Los dos |
| 30 o más transacciones patrocinadas | | | Igual que las wallets | Edgar |
| La app de ejemplo corre desde el README en menos de 15 minutos | | | [D2-evidencia.md](D2-evidencia.md): tiempo, fecha y hash (D2-05) | Edgar |

Las wallets y las transacciones patrocinadas se cuentan con [`scripts/metricas-cierre.mjs`](../../scripts/metricas-cierre.mjs), que solo lee de Horizon. Con `--json` da cada hash y cada dirección, para guardar la copia:

```bash
MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/metricas-cierre.mjs --desde 2027-01-04 --hasta 2027-02-02
```

Las wallets se reportan en tres grupos: equipo, pilotos y creadas con script. Las anteriores al 4 de enero no cuentan.

| Equipo | Pilotos | Script | Total del sprint | Antes del sprint (no cuentan) |
|---|---|---|---|---|
| | | | | |

### D3 · Base de datos, conciliación, uptime y pilotos

| Meta | Cifra | Medida el | Evidencia y cómo se mide | Quién la llena |
|---|---|---|---|---|
| 100 % de las órdenes del sprint conciliadas con su hash | | | `/evidencia` y el SQL publicado (D3-08) | Edgar |
| 0 registros sin pareja | | | Igual que la anterior | Edgar |
| CI en verde | | | Enlace a la última corrida en `main`, con Postgres real y la prueba de carrera | Edgar |
| 14 días o más de historial de uptime | | | `/estado` y [D3-uptime.md](D3-uptime.md) | Edgar |
| 5 sesiones de piloto | | | [RESUMEN.md](../pilotos/RESUMEN.md) | Los dos |

**Regla de conciliación (propuesta, por confirmar con BAF):** el 100 % se mide sobre las órdenes completadas. Las demás se publican aquí con su número:

| Completadas | Conciliadas | Sin pareja | Vencidas | Fallidas | Devueltas | Abiertas al corte |
|---|---|---|---|---|---|---|
| | | | | | | |

Respuesta de BAF sobre esta regla (fecha y resumen): _pendiente_

## Evidencia prometida

| Entregable | Pieza | Enlace | Quién la llena |
|---|---|---|---|
| D1 | Código de la rampa y CI en el repo público | | Diego |
| D1 | Quickstart | | Diego |
| D1 | Video de demo de 2 minutos | | Diego |
| D1 | IDs de orden de los desarrolladores externos (con permiso) | | Los dos |
| D2 | Código del módulo y release con etiqueta | | Edgar |
| D2 | App de ejemplo | | Edgar |
| D2 | Cuenta patrocinadora en stellar.expert | | Edgar |
| D3 | Corridas de la CI | | Edgar |
| D3 | `/evidencia` con la conciliación y el SQL | | Edgar |
| D3 | `/estado` con el historial | | Edgar |
| D3 | Resumen anónimo de pilotos | | Los dos |

## Lo que no se logró

| Meta o pieza | Hasta dónde llegó | Por qué | Qué sigue |
|---|---|---|---|
| | | | |

## Cambios frente al SOW

| Cambio | Por qué | Confirmado por BAF (fecha) |
|---|---|---|
| El SDK se llama `@mongli-mou/sdk` y no `@mongli/sdk` | El scope `@mongli` es de otra persona | |
| | | |

## Trabajo previo que no se cobra

Lo hecho antes del 4 de enero va aquí, separado de las cifras de arriba. Hasta ahora: el módulo de passkey y el patrocinador ([PR #10](https://github.com/ALFA117/mongli-mou/pull/10), [D2-evidencia.md](D2-evidencia.md)), la auditoría de seguridad ([AUDITORIA-2026-12-24.md](AUDITORIA-2026-12-24.md)) y estas plantillas.

## Horas

| Entregable | Presupuesto | Reales |
|---|---|---|
| D1 | 55 h | |
| D2 | 35 h | |
| D3 | 35 h | |
| Cierre (C-01) | No tiene partida propia | |

## Antes de publicar

- [ ] Cada cifra tiene fecha, enlace y una segunda persona que la comprobó.
- [ ] `bash docs/instawards/build/verify_live.sh` pasa en producción.
- [ ] Los enlaces abren sin iniciar sesión.
- [ ] No hay nombres, correos, llaves ni datos de la wallet de pago.
- [ ] Cada ID de orden y dirección de personas de fuera tiene su permiso firmado.
- [ ] Hay copia de los hashes y del JSON de Horizon, por si se reinicia la testnet.
