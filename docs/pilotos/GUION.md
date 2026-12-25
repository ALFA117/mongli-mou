# Guion de la sesión de piloto

> **Preparación, no cobrable; los conteos empiezan el 4 de enero de 2027.** Todavía no hay ninguna sesión hecha.
> Meta del SOW: 5 sesiones documentadas con desarrolladores o negocios pequeños de fuera del equipo. Metas internas: 2 al 24 de enero y 5 a más tardar el 29 de enero.

Dura de 30 a 45 minutos. Una persona del equipo guía y anota en una copia de [FICHA.md](FICHA.md).

## Antes

- [ ] La persona leyó y firmó el [consentimiento](CONSENTIMIENTO.md). La copia firmada va **fuera del repo**.
- [ ] Tiene alias (`P1`, `P2`…). La lista que une alias y nombre también va fuera del repo.
- [ ] El dispositivo acepta passkeys (Face ID, huella o PIN) y tiene un navegador al día.
- [ ] `/api/v1/status` y `/api/v1/sponsor` responden bien.
- [ ] Se sabe qué tareas aplican hoy. Las que dependen de algo que aún no existe se saltan y se anota «no disponible».
- [ ] Si se va a grabar la pantalla, está marcado en el consentimiento.

## Al empezar (3 min)

Decir con estas ideas:

- «Probamos el producto, no a ti. Si algo no se entiende, el problema es nuestro».
- «Todo es de prueba: no hay dinero real y no te vamos a pedir datos bancarios».
- «Piensa en voz alta. Puedes parar cuando quieras».

## Tareas (20–30 min)

Leer la tarea y no explicar cómo se hace. Ayudar solo si la persona se atora unos 2 minutos, y anotarlo.

| # | Tarea que se lee | Dónde | Está bien cuando | Disponible |
|---|---|---|---|---|
| 1 | «Crea una wallet con tu huella o tu cara» | `/es/wallets`, o la app de ejemplo cuando exista | Aparece una dirección que empieza con `C` | Hoy |
| 2 | «Manda un pago de prueba de 1 XLM» | Igual | Hay un hash que abre en stellar.expert | Hoy |
| 3 | «Cierra la página, vuelve a entrar y encuentra tu wallet» | Igual | Sale la misma dirección | Hoy |
| 4 | «Saca una llave de prueba y luego anúlala» (desarrolladores) | Consola o API | La llave deja de funcionar | Cuando termine D3-09 |
| 5 | «Compra 200 pesos de CETES de prueba» | `/es/rampas` | La orden queda completada con su hash | Cuando termine D1-14 |

- **Negocio pequeño:** 1, 2, 3 y 5.
- **Desarrollador:** 1, 2, 4 y 5.
- La prueba de los 15 minutos con la app de ejemplo (D2-05) y el quickstart con desarrolladores externos (D1-18) son sesiones aparte. Pueden ser con la misma persona, pero se registran por separado.

## Qué observar

- Tiempo de cada tarea y si terminó sola, con ayuda o no terminó.
- Dónde se detiene, qué relee y qué botón busca y no encuentra.
- Palabras que no entiende: passkey, testnet, wallet, hash, CETES.
- Si cree que el dinero es real. Es lo más importante de corregir.
- Mensajes de error, copiados tal cual.
- Dispositivo, sistema y navegador, sin número de serie ni nombre del equipo.

## Preguntas al final (5–10 min)

1. En tus palabras, ¿qué acabas de hacer?
2. ¿Qué fue lo más confuso?
3. ¿En algún momento pensaste que era dinero real?
4. ¿Para qué lo usarías, si es que lo usarías? ¿Qué usas hoy para eso?
5. ¿Qué te faltaría para confiar en esto?
6. Del 1 al 5, ¿qué tan fácil fue? ¿Por qué ese número?
7. Solo desarrolladores: ¿qué te faltó en la documentación?

No prometer fechas, pagos ni funciones. No pagar ni regalar nada a cambio de la sesión: los incentivos pagados están fuera del SOW.

## Después (el mismo día)

- [ ] Completar la ficha y revisar que no identifique a nadie.
- [ ] Abrir cada hash en stellar.expert y comprobar que la comisión la pagó la cuenta patrocinadora.
- [ ] Agregar la fila en [RESUMEN.md](RESUMEN.md).
- [ ] Abrir un issue por cada problema, sin datos de la persona.
- [ ] Actualizar las metas en `equipo/tareas.json`.
