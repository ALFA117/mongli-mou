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

### Si es un taller con una sola red

Quienes usan el mismo Wi-Fi casi siempre salen con la misma IP, así que **toda la sala comparte los topes por hora**. El que primero se acaba es el de llaves: **5 por hora por IP**.

| Tope por hora y por IP | Cuánto alcanza en una red | Qué se ve al llegar |
|---|---|---|
| 5 llaves nuevas | 5 personas o equipos | `key_creation_limited` |
| 12 wallets registradas con Etherfuse | 12 personas o equipos (paso 3, opcional) | `wallet_registration_limited` |
| 6 órdenes de rampa liquidadas en XLM, **aunque cada equipo ya tenga su llave**; 20 en USDC, si hicieron el paso 3 | 6 depósitos simulados en XLM o 20 en USDC (paso 5) | `settlement_limited` |
| 30 transacciones patrocinadas | Unas 15 personas, si cada una crea su wallet y hace un pago | `sponsor_ip_limit` |

Qué hacer:

1. **Hasta 5 equipos por hora en la red**, cada uno con una llave y una orden. En el [inicio rápido](https://mongli-mou.vercel.app/es/desarrolladores/inicio-rapido), la llave hace falta para el paso 3, el paso 5 en USDC y el paso 6; el paso 5 en XLM no la pide.
2. **Si son más, repartir conexiones:** unos equipos en el Wi-Fi y otros con los datos de su celular. Conviene probarlo antes, porque varios celulares de la misma compañía también pueden compartir IP.
3. **Preparar las llaves antes no sube el tope de la rampa.** Quita la espera del paso 1, pero en la red siguen siendo 6 órdenes liquidadas por hora en XLM: del séptimo equipo en adelante falla el paso 5. Los equipos de más que tengan llave hacen el paso 3 para pedirla en USDC; los demás usan otra conexión o **se saltan el paso 5**; el paso 6 no depende de él.
4. **Si aun así se preparan**, son a lo más 5 por hora desde tu red. Duran 30 días y todavía no se pueden anular. A cada equipo se le da la suya en privado: nunca en el proyector, en un chat de grupo ni en el repo.
5. **Quienes comparten llave** cambian cada uno el `Idempotency-Key`. Si lo repiten con otro destino, la API responde 422.
6. **Si ya salió el error**, la respuesta dice cuántos minutos esperar. Mientras tanto, los pasos 2 y 4 no usan llave, y el 5 tampoco si la orden es en XLM.
7. **No proyectar el paso 1:** imprime la `sk_test`.

Los topes viven en la memoria de cada servidor y a veces dejan pasar de más. No hay que contar con eso.

Para medir tiempos se usa [HOJA-15-MIN.md](HOJA-15-MIN.md); para invitar, [INVITACION.md](INVITACION.md).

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
