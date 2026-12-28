# Guion del video de D1 (D1-20)

> **Preparación, no cobrable. Este video todavía no se puede grabar:** al 25 de diciembre de 2026 la API no crea órdenes en el sandbox de Etherfuse. Se graba en la semana 4, cuando estén D1-16 (20 órdenes) y D1-17 (inicio rápido y ejemplo de webhook).
> La voz está escrita como se dirá ese día. Antes de grabar se borra o se cambia cualquier frase que no sea cierta.

- **Duración:** 2:05 planeados, 2:15 como máximo.
- **Formato:** 16:9, 1920 × 1080, letra de la terminal en 20 pt o más. Voz en español y subtítulos en español e inglés.
- **Regla:** todo se graba contra producción. Se puede cortar una espera si aparece «espera recortada». No se cambia ningún dato ni se tapa un error.
- **Siempre en pantalla:** «Etherfuse sandbox · Stellar testnet · sin dinero real».

## Escenas

| # | Tiempo | Pantalla | Qué se hace | Voz |
|---|---|---|---|---|
| 1 | 0:00–0:12 | Inicio rápido en el sitio | Se ve el título y se baja al primer comando | «Esto es Mongli.mou, una API para pasar de pesos a activos en Stellar. Hoy vas a ver una orden completa en el sandbox de Etherfuse. Es una prueba: no hay dinero real.» |
| 2 | 0:12–0:32 | Terminal | `POST /api/v1/ramp/orders` por 200 MXN, con `Idempotency-Key`. Sale el ID de la orden | «Creo una orden de doscientos pesos por USDC de prueba. Si repito la petición con la misma llave de idempotencia, me regresa la misma orden.» Se repite y se ve el mismo ID |
| 3 | 0:32–0:50 | Terminal | Se simula el depósito con el evento `fiat_received` del sandbox | «El depósito lo simula el sandbox de Etherfuse: aquí nadie transfirió pesos.» |
| 4 | 0:50–1:10 | Terminal del ejemplo de webhook | Llega `ramp.order.completed` y el ejemplo escribe «firma válida» | «Cuando la orden se completa, mi servidor recibe un webhook firmado y revisa la firma antes de creerle.» |
| 5 | 1:10–1:28 | stellar.expert, testnet | Se abre el hash de esa orden | «Esta es la entrega en la testnet de Stellar. El hash es público: lo puede abrir cualquiera.» |
| 6 | 1:28–1:46 | `/evidencia` | Se busca la misma orden en la lista | «La misma orden aparece en nuestra página de evidencia, junto con las demás del sprint.» |
| 7 | 1:46–1:58 | `/evidencia`, conciliación | Se ven conciliadas y sin pareja, y el enlace al SQL | «Y aquí comparamos cada orden con la red. El SQL está publicado para que lo revises.» |
| 8 | 1:58–2:05 | Inicio rápido y repo | Las dos direcciones en pantalla | «El código es abierto y la guía está en el sitio. Pruébala.» |

La cifra de órdenes se dice solo si es la de `/evidencia` en ese momento. Si alguna quedó vencida o sin pareja, la escena 7 lo muestra igual.

## Qué debe existir antes de grabar

- [ ] La orden se crea en `POST /api/v1/ramp/orders` contra Etherfuse (D1-06) y se completa con `fiat_received` (D1-08).
- [ ] El ejemplo de webhook corre con lo que dice el inicio rápido (D1-17).
- [ ] `/evidencia` tiene la sección de órdenes del sandbox (D1-15) y la conciliación (D3-08).
- [ ] Los comandos de las escenas 2 y 3 se copiaron del inicio rápido publicado, sin cambios.
- [ ] Dos ensayos completos seguidos sin error, con cronómetro.

## Que no salga ningún secreto

Antes:

- [ ] Llave `sk_test_` nueva, solo para el video. Se carga en la terminal **antes** de grabar, con `read -rs MONGLI_SK && export MONGLI_SK`: así no se ve ni queda en el historial.
- [ ] No correr en cámara el paso 1 del inicio rápido: imprime la `sk_test_`.
- [ ] No usar `curl -v`, `env`, `set -x` ni abrir un `.env`.
- [ ] El ejemplo de webhook no imprime el `whsec_` ni los encabezados completos.
- [ ] Perfil limpio del navegador: sin marcadores, sesiones, extensiones ni autocompletar.
- [ ] Notificaciones apagadas; terminal sin nombre de usuario ni ruta personal en el prompt.

Después, sobre **el archivo final**:

```bash
mkdir -p cuadros && ffmpeg -i demo.mp4 -vf mpdecimate -fps_mode vfr cuadros/%05d.png   # solo los cuadros que cambian
```

- [ ] Revisar todos los cuadros. Buscar `sk_test_`, `whsec_`, `api_sand_`, `S…`, `Bearer`, correos, nombres y rutas personales.
- [ ] Los subtítulos y la descripción tampoco los traen.
- [ ] Si algo se vio, se vuelve a grabar. **Difuminar no basta** si la llave ya salió en un archivo compartido: también se cambia.
- [ ] Una segunda persona repite la revisión.
- [ ] Borrar la carpeta `cuadros` y las tomas sin usar.

| Revisión | Quién | Fecha | Resultado |
|---|---|---|---|
| Primera | | | |
| Segunda | | | |

## Publicación

| Dato | Valor |
|---|---|
| Duración final (2:15 o menos) | |
| ID de la orden y hash que se ven | |
| Enlace (abre sin iniciar sesión) | |

El enlace se agrega al README, a [D1-evidencia.md](D1-evidencia.md) §6 y a [CIERRE.md](CIERRE.md). Publicarlo lo hace una persona del equipo.

## Si algo no llega

- **Sin llave de Etherfuse:** el video no se graba. No se sustituye con la rampa de hoy, que tiene el SPEI simulado por nosotros; se reporta como no logrado.
- **Sin conciliación publicada:** se quita la escena 7 y el video queda en 1:53.
