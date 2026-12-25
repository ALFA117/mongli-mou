# Hoja para cronometrar el inicio rápido

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Plantilla vacía: nadie de fuera del equipo la ha usado todavía.
> **El repo es público.** Copiarla como `docs/pilotos/reloj-Dev-1.md`, con alias. Nada de nombres, correos, empresa ni llaves.

Sirve para tres mediciones distintas. Se marca una por hoja:

- [ ] **Inicio rápido de hoy** (seis pasos con curl, SPEI simulado): https://mongli-mou.vercel.app/es/desarrolladores/inicio-rapido. Es un ensayo: no cuenta para ninguna meta del SOW.
- [ ] **Inicio rápido con el sandbox de Etherfuse** (D1-17 y D1-18). Todavía no existe.
- [ ] **App de ejemplo desde el README** (D2-05, meta: menos de 15 minutos). Todavía no existe.

## Antes de arrancar el reloj

- [ ] [Consentimiento](CONSENTIMIENTO.md) firmado y guardado fuera del repo.
- [ ] La persona no ha visto estos pasos antes.
- [ ] `curl -s https://mongli-mou.vercel.app/api/v1/status` responde.
- [ ] En la red de la sesión nadie creó llaves en la última hora: el tope es de 5 por hora por IP. Si es un taller, ver [GUION.md](GUION.md#si-es-un-taller-con-una-sola-red).
- [ ] La pantalla no se proyecta ni se graba mientras se ve la `sk_test`: el paso 1 la imprime.

| Dato | Valor |
|---|---|
| Alias | |
| Fecha y hora de inicio (CDMX) | |
| Sistema, terminal y navegador | |
| ¿Ya tenía `python3`? ¿Y la CLI de Stellar? | |
| Experiencia con Stellar (ninguna / algo / la usa) | |

## Reglas del reloj

1. **Empieza** cuando la persona abre la página. Instalar lo que falte **sí** cuenta y se anota aparte.
2. **Termina** cuando abre en stellar.expert el hash de un pago hecho por ella.
3. El reloj no se detiene por errores, esperas ni dudas. Si se cae un servicio de fuera, se anota la hora y la sesión se repite otro día; las dos hojas se guardan.
4. No se ayuda antes de 2 minutos de atorarse. Cada ayuda se anota: con ayuda, el tiempo se reporta como «con ayuda».

## Tiempos

Se anota el minuto del reloj al **terminar** cada paso, por ejemplo `3:40`.

| Paso | Qué se ve cuando está bien | Minuto | Solo / con ayuda / no terminó | Qué pasó (error exacto) |
|---|---|---|---|---|
| 0. Instalar lo que faltaba | La herramienta responde en la terminal | | | |
| 1. Llaves | Sale un JSON con `secretKey` | | | |
| 2. Cuenta | `DEST=G…` con su dirección | | | |
| 3. Trustline (opcional) | La transacción pasa, o se saltó el paso | | | |
| 4. Cotización | Sale un JSON con el tipo de cambio | | | |
| 5. Orden de rampa | `"status":"completed"` y un hash | | | |
| 6. Pago y saldo reclamable | Un `pay_…` y un `clm_…` | | | |
| Fin: abrió su hash en stellar.expert | La página muestra su transacción | | | |

Para la app de ejemplo se cambian los pasos por los de su README, con las mismas reglas.

## Resultado

| Dato | Valor |
|---|---|
| Tiempo total | |
| ¿15 minutos o menos? (sí / no) | |
| ¿Sin ayuda? (sí / no) | |
| Hash del pago, si dio permiso de publicarlo | |
| Paso más lento y por qué | |
| Lo primero que cambiaría la persona, en sus palabras | |

**Se reporta el tiempo real aunque pase de 15 minutos.** No se borran hojas ni se elige la mejor.

## Después

- [ ] Pasar el resultado a [D1-evidencia.md](../sprint/D1-evidencia.md) §5 (inicio rápido con Etherfuse) o a [D2-evidencia.md](../sprint/D2-evidencia.md) (app de ejemplo).
- [ ] Abrir un issue por cada paso que falló o pasó de 4 minutos.
- [ ] Revisar que la hoja no tenga llaves ni datos de la persona.
