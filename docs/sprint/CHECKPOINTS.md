# Checkpoints con BAF: 14 y 28 días después del pago

> **Preparación, no cobrable.** Agendas y notas en blanco: ninguna reunión ha ocurrido y todavía no hay fecha de pago.
> El [SOW aprobado](../instawards/APPROVED-SCOPE.md) pide dos reuniones de seguimiento, dos y cuatro semanas después de recibir los fondos. **El repo es público:** aquí no van datos de pago, nombres de terceros ni nada que BAF pida guardar en privado.

## Fechas

Se cuentan desde que llega **el pago completo**, no desde la transacción de prueba que manda SDF antes. Por confirmar con BAF.

| Dato | Fecha |
|---|---|
| Pago completo recibido | |
| Checkpoint 1 (pago + 14 días) | |
| Checkpoint 2 (pago + 28 días) | |
| Día y hora acordados con BAF: checkpoint 1 / checkpoint 2 | |
| Formulario de cierre: cuándo lo abre BAF | |

```bash
# macOS: cambia la fecha por la del pago
PAGO=2027-01-20; date -j -v+14d -f %Y-%m-%d $PAGO +%Y-%m-%d; date -j -v+28d -f %Y-%m-%d $PAGO +%Y-%m-%d
```

Ejemplo: con un pago el 20 de enero serían el 3 y el 17 de febrero, los dos después del cierre del sprint (2 de febrero). En ese caso se enseña lo que ya está cerrado y **el sitio, las sondas y `/evidencia` siguen encendidos** hasta el checkpoint 2.

## La víspera de cada uno

- [ ] Sacar las cifras el mismo día y guardar la salida con su hora:

  ```bash
  MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/metricas-cierre.mjs --desde 2027-01-04 --hasta 2027-02-02
  bash docs/instawards/build/verify_live.sh
  ```

  Es el mismo comando de [CIERRE.md](CIERRE.md) y así se queda después del 2 de febrero: lo posterior no entra a las cifras del sprint. Antes de esa fecha el script avisa que la cifra es parcial.

- [ ] Abrir cada enlace en una ventana sin sesión iniciada.
- [ ] Cerrar terminales, correo y pestañas con llaves antes de compartir pantalla.
- [ ] Llevar escrito lo que **no** se logró y por qué.
- [ ] Tener listas las preguntas para BAF.

Si algo no existe ese día, se dice «todavía no está» y se quita de la demostración. No se enseñan maquetas ni órdenes simuladas como si fueran de Etherfuse.

## Checkpoint 1 · 20 minutos

| Min | Tema | Qué se enseña |
|---|---|---|
| 0–2 | Resumen | Tres frases: qué se prometió, qué está hecho y qué está atorado |
| 2–6 | D2 en vivo | Crear una wallet en `/wallets`, pagar y abrir el hash: la comisión la paga la cuenta patrocinadora |
| 6–10 | D1 | Una orden del sandbox con su hash, **si ya hay llave de Etherfuse**. Si no, en qué va el trámite y qué está probado sin ella |
| 10–13 | D3 | Base conectada, primera orden conciliada y sondas, según lo que exista |
| 13–15 | Cifras | La tabla de abajo, junto a la meta |
| 15–20 | Preguntas para BAF y acuerdos | Se leen los acuerdos en voz alta antes de colgar |

### Cifras

| Métrica | Meta del SOW | Cifra | Medida el | Enlace o comando |
|---|---|---|---|---|
| Órdenes completadas del sandbox | 20 | | | |
| Wallets con passkey (de ellas, de pilotos) | 30 (5) | | | |
| Transacciones patrocinadas | 30 | | | |
| Órdenes completadas y conciliadas | 100 % | | | |
| Días completos de uptime | 14 | | | |
| Sesiones de piloto | 5 | | | |
| Desarrolladores externos | 2 | | | |

### Preguntas para BAF

- [ ] ¿Aceptan que el 100 % de conciliación se mida sobre las órdenes completadas, con las vencidas y fallidas publicadas aparte?
- [ ] ¿Cuándo abre el formulario de cierre y qué formato piden para la evidencia?
- [ ] ¿Queda confirmado el día del checkpoint 2?
- [ ] Solo si se decidió no crear la persona de prueba de KYC (P-02): ¿lo aceptan por escrito?

### Notas

| Dato | |
|---|---|
| Fecha, hora y duración | |
| Quiénes del equipo estuvieron | |
| Qué funcionó y qué falló en la demostración | |
| Comentarios de BAF, resumidos | |
| Cambios de alcance (solo cuentan confirmados por escrito) | |

| Acuerdo | Quién | Para cuándo | Hecho |
|---|---|---|---|
| | | | |

## Checkpoint 2 · 30 minutos

| Min | Tema | Qué se enseña |
|---|---|---|
| 0–3 | Acuerdos del checkpoint 1 | La tabla de arriba, con lo que se cumplió y lo que no |
| 3–6 | Video de D1 | El [video de 2 minutos](GUION-VIDEO-D1.md), si ya está publicado |
| 6–12 | D1 | `/evidencia` con las órdenes, un hash al azar elegido por BAF y su conciliación |
| 12–17 | D2 | Conteo de wallets separado en equipo, pilotos y script; app de ejemplo y versión publicada |
| 17–21 | D3 | `/estado` con el historial, la CI y el [resumen de pilotos](../pilotos/RESUMEN.md) |
| 21–25 | Lo que no se logró | La sección del mismo nombre en [CIERRE.md](CIERRE.md) |
| 25–30 | Formulario, siguiente paso y acuerdos | Fecha del formulario y quién lo llena |

### Cifras

| Métrica | Meta del SOW | Checkpoint 1 | Checkpoint 2 | Medida el | Enlace o comando |
|---|---|---|---|---|---|
| Órdenes completadas del sandbox | 20 | | | | |
| Wallets con passkey (de ellas, de pilotos) | 30 (5) | | | | |
| Transacciones patrocinadas | 30 | | | | |
| Órdenes completadas y conciliadas | 100 % | | | | |
| Registros sin pareja | 0 | | | | |
| Días completos de uptime | 14 | | | | |
| Sesiones de piloto | 5 | | | | |
| Desarrolladores externos | 2 | | | | |

Lo que se mida después del 2 de febrero se anota aparte y no se suma a las cifras del sprint. Se mide con `--desde 2027-02-03`; el script avisa que ese rango pasa del cierre.

### Notas

| Dato | |
|---|---|
| Fecha, hora y duración | |
| Quiénes del equipo estuvieron | |
| Qué funcionó y qué falló en la demostración | |
| Comentarios de BAF, resumidos | |
| Qué falta para el cierre | |

| Acuerdo | Quién | Para cuándo | Hecho |
|---|---|---|---|
| | | | |

## Después de cada uno, el mismo día

- [ ] Mandar a BAF los acuerdos por escrito en el grupo de seguimiento.
- [ ] Pasar las cifras a [CIERRE.md](CIERRE.md) y las tareas nuevas al tablero.
