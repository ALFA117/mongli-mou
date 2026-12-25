# Auditoría de seguridad e infraestructura · 24 de diciembre de 2026

Revisión del repo, la API en producción (https://mongli-mou.vercel.app), el tablero del equipo, GitHub, Vercel y las dependencias. La pregunta de fondo: **¿hay fugas (secretos, datos) o grifos (rutas que alguien de fuera puede usar para gastar nuestros recursos o tumbar el servicio a los clientes)?**

## Cómo se hizo

- **8 revisores por área**, cada uno leyendo el código real: grifos de fondos, llaves y autenticación, validación de entradas, concurrencia, disponibilidad, superficie pública, cadena de suministro y clientes (SDK). Después hubo **verificación adversaria** de cada hallazgo y un **crítico final** que buscó lo que faltaba.
- Lecturas en vivo, solo GET, contra producción, Horizon y el RPC de testnet. No se mandó ningún POST a producción ni se tocaron fondos.
- Las correcciones se hicieron en **4 ramas aisladas**, cada una con su propio revisor. Hubo tres rondas de corrección y revisión. Al final, un panel de tres revisores independientes (seguridad, regresiones y honestidad de la documentación) leyó el cambio completo, y lo que encontró se corrigió antes de fusionar. Todo entró en un solo PR con la CI completa (pruebas, tipos, lint y build).
- Revisiones automáticas: `pnpm audit`, búsqueda de secretos en el árbol y en toda la historia de git, la configuración de seguridad de GitHub y las variables usadas en el código.

## Resultado

**51 hallazgos** (2 de severidad alta). Estado al cierre de esta auditoría:

- ✅ Arreglado: 35
- 🟡 Arreglado en parte: 4
- ⏳ Pasa al sprint (D3): 9
- ➖ Aceptado por diseño: 3

**Fugas:** no se encontraron secretos reales en el repo ni en la historia. La única alerta de escaneo de secretos era el vector de prueba público de Standard Webhooks y se cerró como «usado en pruebas». No hay correos ni datos personales en el repo público ni en el tablero. Las llaves (MONGLI_KEY_SECRET, MONGLI_TESTNET_SECRET y la del sandbox de Etherfuse) viven solo en Vercel y en `.env.local`.

**Grifos:** el más grave era el del patrocinador de comisiones (`grifos-1`). Cualquiera podía hacer que nuestra cuenta pagara la ejecución de un contrato suyo, hasta 5 XLM por tx, unas 170 veces el costo real. Quedó cerrado con la lista de contratos permitidos antes y después de simular, el tope bajó a 1 XLM y la cuenta tiene piso y recarga automática.

## Lo que se encendió en GitHub y Vercel

- Alertas de vulnerabilidades y actualizaciones de seguridad de Dependabot.
- Escaneo de secretos y **protección al hacer push**: GitHub rechaza un push que traiga una llave reconocible.
- **Reporte privado de vulnerabilidades**: es el canal que ahora indican SECURITY.md y /seguridad.
- `main` protegida: PR + 1 aprobación + la CI «Types, lint, tests and build».
- Tablero del equipo: el proyecto de Vercel publica solo la carpeta `equipo/`, con CSP estricta y `noindex`.

## Hallazgos

| ID | Severidad | Área | Hallazgo | Verificación | Estado | Qué se hizo / por qué |
|---|---|---|---|---|---|---|
| `disponibilidad-1` | Alta | Disponibilidad, límites y dependencias externas | Amplificación hacia Horizon mainnet con /quote y /verify usando llaves sk_test gratuitas y montos variables | confirmado | ✅ Arreglado | La cotización en USDC ya no consulta el DEX; la caché del DEX va por tramos de monto; tope de consultas salientes a Horizon mainnet con último precio conocido (stale). |
| `grifos-1` | Alta | Grifos de fondos y abuso económico | El patrocinador paga ejecución de código arbitrario del atacante: la lista permitida solo mira la función de arriba | confirmado | ✅ Arreglado | Lista de contratos permitidos antes de simular (WASM de la wallet, constructor sin políticas, solo firmantes WebAuthn) y revisión del footprint después de simular; tope por tx de 5 a 1 XLM. |
| `auth-1` | Media | Autenticación, llaves de API y autorización | La revisión de fuerza de MONGLI_KEY_SECRET acepta secretos adivinables, y POST /keys da muestras gratis para atacarlos sin conexión | probable | ⏳ Pasa al sprint (D3) | El valor de producción está marcado como sensible en Vercel y no se puede leer para revisar su formato; endurecer la regla sin comprobarlo podría dejar las llaves en 503, y rotarlo cambia la dirección del patrocinador. .env.example ya pide 32 bytes aleatorios (openssl rand -hex 32); la regla estricta entra junto con la rotación de D2-03. |
| `auth-2` | Media | Autenticación, llaves de API y autorización | Un solo secreto raíz sin versión: rotar MONGLI_KEY_SECRET rompe todo a la vez y puede pagar dos veces la misma Idempotency-Key | confirmado | ⏳ Pasa al sprint (D3) | Secreto propio para el patrocinador y procedimiento de rotación: D2-03. |
| `auth-3` | Media | Autenticación, llaves de API y autorización | Las llaves no se pueden renovar para la misma app: cada 30 días cambian la app, el whsec, el acceso a los pagos y el alcance de la idempotencia | confirmado | ⏳ Pasa al sprint (D3) | Llaves renovables para la misma app: D3-09 (llaves persistentes). |
| `auth-4` | Media | Autenticación, llaves de API y autorización | Las llaves se emiten de forma anónima, y con pocas IP se agota el tope global de movimientos y liquidaciones de todos los clientes | confirmado | ⏳ Pasa al sprint (D3) | Registro de llaves por cuenta y límites en el store compartido: D3-09 y D2-02. |
| `clientes-1` | Media | SDK e impacto en los clientes que integran | El SDK no funciona desde el navegador: el encabezado X-Mongli-Client (y Authorization con pk_test) no pasa el preflight de CORS | confirmado | ✅ Arreglado | El preflight CORS acepta X-Mongli-Client y Authorization. |
| `clientes-2` | Media | SDK e impacto en los clientes que integran | `sponsorUrl: null` en @mongli/sdk/passkey no sirve: la wallet no puede pagar sus comisiones y queda atada al patrocinador | confirmado | ✅ Arreglado | sponsorUrl: null da un error claro; se puede pasar un relayer propio. |
| `clientes-3` | Media | SDK e impacto en los clientes que integran | Los timeouts y errores de red no se reintentan aunque haya Idempotency-Key automática: un reintento manual del integrador paga dos veces | confirmado | ✅ Arreglado | Reintentos ante red caída y timeout con la misma Idempotency-Key; 409 idempotency_in_progress con Retry-After. |
| `concurrencia-1` | Media | Idempotencia, concurrencia y estado | La cola del patrocinador suelta el candado antes de que la tx entre al ledger: dos patrocinios seguidos reutilizan la misma secuencia y el segundo falla con 502 | confirmado | ✅ Arreglado | Secuencia llevada en el proceso; simulación fuera del candado; reintento ante txBadSeq sin reutilizar secuencias. |
| `concurrencia-2` | Media | Idempotencia, concurrencia y estado | Las llamadas de red dentro del candado del patrocinador no tienen timeout: un RPC lento bloquea todos los patrocinios de la instancia hasta ~5 min | confirmado | ✅ Arreglado | Tope de tiempo en cada llamada de red y plazo de espera en la cola: 503 rpc_busy con Retry-After en vez de un 504. |
| `disponibilidad-2` | Media | Disponibilidad, límites y dependencias externas | /reclamar/clm_<hex aleatorio> consulta Horizon testnet en cada petición, sin límite de tasa ni caché de negativos | confirmado | ✅ Arreglado | Igual que entradas-1. |
| `disponibilidad-3` | Media | Disponibilidad, límites y dependencias externas | La purga de cubetas al pasar de 20,000 borra también los topes diarios y por hora (sponsor:global, keys:*, movement) | probable | ✅ Arreglado | Igual que grifos-5. |
| `disponibilidad-4` | Media | Disponibilidad, límites y dependencias externas | Los límites por IP usan la dirección IPv6 completa: un solo /64 da cubetas ilimitadas | descartado | ✅ Arreglado | La primera verificación lo descartó porque el sitio no tiene IPv6 (sin registro AAAA), pero el panel final lo reabrió y se cerró igual: los límites por IP agrupan una IPv6 por su /64. |
| `disponibilidad-5` | Media | Disponibilidad, límites y dependencias externas | El patrocinador llama al RPC de Soroban y a Friendbot sin timeout dentro de una cola serial | confirmado | ✅ Arreglado | Igual que concurrencia-2. |
| `extra-1` | Media | Revisión final | Las tarjetas Open Graph se generan de nuevo en cada petición (~318 KB, sin caché de CDN ni límite de tasa): cualquiera puede gastar la cuota de Vercel y dejar caído todo el proyecto, la API incluida | confirmado | ✅ Arreglado | Las tarjetas Open Graph se guardan en la CDN. |
| `grifos-2` | Media | Grifos de fondos y abuso económico | El límite por wallet del patrocinador se esquiva con una wallet o un `to` C nuevos en cada petición (comprobado) | confirmado | 🟡 Arreglado en parte | El límite diario cuenta también a la cuenta G que fondea; esquivarlo exige una G fondeada distinta por petición. Entre instancias se cierra con D2-02. |
| `grifos-3` | Media | Grifos de fondos y abuso económico | La cuenta patrocinadora no tiene piso ni recarga: una vez vacía, el servicio queda caído hasta un arreglo manual | confirmado | ✅ Arreglado | Piso de 20 XLM (503 sponsor_low con Retry-After) y recarga automática con Friendbot bajo 1,000 XLM, sin bloquear la petición. |
| `grifos-4` | Media | Grifos de fondos y abuso económico | Topes globales de la rampa (80/h) y de pagos (150/h) que agota un anónimo, y que el spam entrante convierte en topes por instancia | confirmado | ⏳ Pasa al sprint (D3) | Topes globales en Horizon y llaves anónimas: se reparte por app y se ligan las llaves a una cuenta con D3-09. Mientras tanto, /seguridad dice abiertamente que los topes globales de la beta se pueden agotar. |
| `suministro-1` | Media | Cadena de suministro, CI/CD y repo | Producción corre Next 16.5.0, afectada por 7 avisos de seguridad ya corregidos en 16.5.2; el PR #8 lleva 3 días abierto con CI en verde | confirmado | ✅ Arreglado | Next y React subidos a 16.5.3 (eslint-config-next 16.5.3). |
| `suministro-2` | Media | Cadena de suministro, CI/CD y repo | Producción se despliega con la CLI de Vercel desde la máquina local, antes de que termine CI y sin quedar ligada a un commit; la protección de main no aplica al administrador | confirmado | ⏳ Pasa al sprint (D3) | Despliegue desde la CLI local: se pasa a desplegar solo desde main con la integración de Git de Vercel antes del sprint. |
| `suministro-3` | Media | Cadena de suministro, CI/CD y repo | Dependabot ya no puede abrir PRs nuevos: tiene 5 abiertos con límite de 5, y las alertas y actualizaciones de seguridad están apagadas | confirmado | ✅ Arreglado | Se aplicaron las actualizaciones de Dependabot en un PR y se cerraron los PR viejos. |
| `suministro-4` | Media | Cadena de suministro, CI/CD y repo | Repositorio público sin escaneo de secretos ni protección al hacer push, aunque se sube directo a main | confirmado | ✅ Arreglado | Escaneo de secretos y protección al hacer push encendidos. |
| `suministro-5` | Media | Cadena de suministro, CI/CD y repo | No existe un canal privado que funcione para reportar vulnerabilidades: SECURITY.md, security.txt y /seguridad se mandan uno al otro en círculo | confirmado | ✅ Arreglado | Reporte privado de vulnerabilidades encendido en GitHub; SECURITY.md apunta ahí. |
| `superficie-1` | Media | Superficie HTTP, CORS, cabeceras y cliente | El tablero del equipo publicado (mongli-equipo.vercel.app) responde 404 NOT_FOUND en todas las rutas | confirmado | ✅ Arreglado | El proyecto de Vercel del tablero publica solo equipo/ y se despliega solo desde main. |
| `superficie-2` | Media | Superficie HTTP, CORS, cabeceras y cliente | /api/v1/sponsor acepta POST desde cualquier sitio: una página ajena puede agotar el tope global y la demo /wallets no tiene respaldo | confirmado | ➖ Aceptado por diseño | POST /sponsor abierto a otros sitios es a propósito: los integradores lo llaman desde su navegador. El abuso se frena con los topes y la lista de contratos de grifos-1. |
| `auth-5` | Baja | Autenticación, llaves de API y autorización | El token de orden (credencial al portador) viaja en la URL (?token=) y queda en los registros | confirmado | ⏳ Pasa al sprint (D3) | El token de orden en la URL se cambia por encabezado cuando las órdenes vivan en la base (D1-06). |
| `clientes-4` | Baja | SDK e impacto en los clientes que integran | PasskeyWalletError no distingue «falló» de «no se confirmó a tiempo»: reintentar payXlm puede transferir dos veces desde la wallet de la persona | probable | ✅ Arreglado | PasskeyWalletError distingue cancelado, fallido, sin confirmar (con hash) y timeout, según la estructura del kit; operaciones cruzadas sobre el mismo kit se clasifican de forma conservadora; WAIT_TIMEOUT de OpenZeppelin con hash cuenta como «pudo salir». |
| `clientes-5` | Baja | SDK e impacto en los clientes que integran | Desfase de contrato: /payments puede responder 409 no_trustline y 409 trustline_full, que el OpenAPI y el README solo documentan como 400 | confirmado | ✅ Arreglado | 409 no_trustline y trustline_full documentados en el OpenAPI y el README. |
| `clientes-6` | Baja | SDK e impacto en los clientes que integran | El candado contra la sk_test en el cliente no cubre React Native, Expo ni Electron | confirmado | ✅ Arreglado | El candado contra la sk_test en el cliente cubre React Native, Expo y Electron. |
| `concurrencia-3` | Baja | Idempotencia, concurrencia y estado | Dos instancias que firman con la cuenta caliente a la vez: el choque de secuencia (tx_insufficient_fee) no se reintenta, responde 502 y gasta los cupos | probable | ✅ Arreglado | Un 503 o TRY_AGAIN_LATER de Horizon se reintenta con espera; tx_insufficient_fee solo espera la secuencia si hay un envío propio pendiente (si no, un reintento corto). El cupo de simulate-deposit solo se devuelve por fallas del servidor sin envío. **25-dic:** faltaba el caso real, en que Horizon se queda callado hasta 30 s; corregido (`DIN-H1` en el [plan de pruebas](PLAN-PRUEBAS-Y-ENTREGA.md)). |
| `concurrencia-4` | Baja | Idempotencia, concurrencia y estado | El mapa de límites se vacía completo al pasar de 20 000 cubetas: las cubetas de 24 h por wallet del patrocinador permiten reiniciar los topes diarios y por hora de la instancia | probable | 🟡 Arreglado en parte | La purga ya no reinicia las cubetas de 24 h; entre instancias se cierra con D2-02. |
| `concurrencia-5` | Baja | Idempotencia, concurrencia y estado | Estado de orden imposible: una orden puede pasar de «expired» a «completed» | confirmado | ✅ Arreglado | Una orden solo se da por vencida cuando Horizon ya ingirió más allá de su vencimiento. |
| `concurrencia-6` | Baja | Idempotencia, concurrencia y estado | El webhook ramp.order.completed se pierde si el primer envío fue ambiguo | confirmado | 🟡 Arreglado en parte | Un envío ambiguo se anuncia por webhook cuando se confirma; cubre reintentos en la misma instancia. Lo persistente llega con D1-12. |
| `disponibilidad-6` | Baja | Disponibilidad, límites y dependencias externas | Tipo de cambio sin caché de errores ni último valor conocido: cada cotización espera hasta 12 s cuando caen las dos fuentes | confirmado | ✅ Arreglado | Último valor conocido del tipo de cambio (stale con ageSeconds) y stale-while-revalidate. |
| `disponibilidad-7` | Baja | Disponibilidad, límites y dependencias externas | Los 503 por caída de un servicio externo no llevan Retry-After (horizon_unavailable, fx_unavailable, dex_unavailable, sponsor_unavailable) | confirmado | ✅ Arreglado | Los 503 por caída de un servicio externo traen Retry-After; los permanentes por configuración no. |
| `disponibilidad-8` | Baja | Disponibilidad, límites y dependencias externas | Las cotizaciones en USDC y la creación de órdenes USDC esperan a Horizon mainnet sin necesitarlo | confirmado | ✅ Arreglado | Las cotizaciones USDC no esperan a Horizon mainnet. |
| `entradas-1` | Baja | Validación de entradas, inyección y SSRF | /reclamar/clm_<id al azar> hace una consulta a Horizon en cada petición, sin límite de tasa ni caché de los ids que no existen | confirmado | ✅ Arreglado | Memoria negativa de 8 s y límite por IP en /reclamar, también dentro de la página (antes se podía saltar por /en/ y las peticiones RSC); tope por instancia de 60 lecturas por minuto a Horizon. |
| `entradas-2` | Baja | Validación de entradas, inyección y SSRF | CURP y RFC no se normalizan a Unicode NFC: una Ñ descompuesta (NFD) o un espacio de ancho cero invalida documentos correctos | confirmado | ✅ Arreglado | CURP y RFC se normalizan a NFC y se quitan los caracteres invisibles. |
| `entradas-3` | Baja | Validación de entradas, inyección y SSRF | verify/email marca como «sintaxis inválida» los correos con dominio internacionalizado (IDN) que son válidos | confirmado | ✅ Arreglado | Correos con dominio internacionalizado (IDN) se validan con UTS #46; guiones revisados después de convertir. |
| `grifos-5` | Baja | Grifos de fondos y abuso económico | Al pasar de 20,000 cubetas se borran TODOS los límites, incluido el tope global del patrocinador | confirmado | ✅ Arreglado | La purga ya no borra los topes globales ni las cubetas largas; se acota por purga. |
| `grifos-6` | Baja | Grifos de fondos y abuso económico | Consultas a Horizon sin caché ni límite propio antes de los límites de envío (amplificación contra la IP de salida) | probable | ✅ Arreglado | Caché corta de la liquidación y del movimiento por id y límite propio para las consultas de estado. |
| `grifos-7` | Baja | Grifos de fondos y abuso económico | Saldos reclamables vencidos y cuentas marcador nunca se recuperan; el piso de tesorería ignora las reservas bloqueadas | confirmado | ⏳ Pasa al sprint (D3) | Recuperar saldos reclamables vencidos y cuentas marcador: limpieza programada cuando exista el scheduler (D3-03a). |
| `suministro-6` | Baja | Cadena de suministro, CI/CD y repo | El SDK fija smart-account-kit en exactamente 0.11.0 como peer y anuncia Node >=20; el PR #4 (0.11.1) trae endurecimiento de WebAuthn que nos sirve y quedaría fuera del SDK | confirmado | ✅ Arreglado | smart-account-kit 0.11.1 con versión exacta; peer del SDK >=0.11.1 <0.12.0; requisitos de Node documentados. |
| `suministro-7` | Baja | Cadena de suministro, CI/CD y repo | El scope @mongli ya existe en npm aunque el equipo cree que está libre: el entregable de publicar el SDK puede estar bloqueado | probable | ⏳ Pasa al sprint (D3) | El scope @mongli ya existe en npm con otro dueño: decidido el 25-dic: el SDK se llama @mongli-mou/sdk y el repo ya usa ese nombre. Falta crear la organización en npm (t-npm) y publicar (D2-07). |
| `suministro-8` | Baja | Cadena de suministro, CI/CD y repo | Los scripts de humo apuntan a producción por omisión y hacen POST que mueven fondos de la tesorería y gastan cupos | confirmado | ✅ Arreglado | Los scripts de humo apuntan a localhost por omisión; producción solo con MONGLI_BASE_URL explícito. |
| `superficie-3` | Baja | Superficie HTTP, CORS, cabeceras y cliente | La sk_test recordada vive en localStorage, la CSP no limita script-src ni connect-src y la llave no se puede revocar | probable | 🟡 Arreglado en parte | connect-src en la CSP limitado a los hosts que usa el sitio; la revocación de llaves llega con D3-09. |
| `disponibilidad-10` | Info | Disponibilidad, límites y dependencias externas | Las respuestas guardadas en la CDN repiten los X-RateLimit-* de otro cliente | confirmado | ✅ Arreglado | Las respuestas públicas cacheables ya no llevan X-RateLimit-* de otro cliente. |
| `disponibilidad-9` | Info | Disponibilidad, límites y dependencias externas | Ninguna ruta declara maxDuration, aunque el peor caso de liquidación y pago pasa de 150 s | probable | ✅ Arreglado | maxDuration = 300 declarado en las rutas que envían (simulate-deposit, payments, claims y sponsor). |
| `entradas-4` | Info | Validación de entradas, inyección y SSRF | /webhooks/test funciona como proxy POST abierto hacia cualquier HTTPS público y devuelve 300 bytes de la respuesta | confirmado | ➖ Aceptado por diseño | Es la función de un probador de webhooks; la protección SSRF es sólida. Tope por dominio de destino cuando haya store compartido. |
| `suministro-9` | Info | Cadena de suministro, CI/CD y repo | Los dos avisos de axios que marca pnpm audit no son alcanzables: el SDK de Stellar 17.5 usa fetch por omisión | confirmado | ➖ Aceptado por diseño | Los avisos de axios no son alcanzables (el SDK de Stellar usa fetch); además se fijó axios >= 1.22 con un override. |

## Lo que queda abierto y cuándo se cierra

Casi todo lo pendiente tiene la misma causa: **los límites viven en la memoria de cada instancia de Vercel y las llaves no tienen registro**. Eso se arregla con la base de datos compartida del entregable D3. Las tareas del plan que lo cierran:

- **D2-02**: límites del patrocinador en Postgres, con función atómica y tope global de despliegues (cierra lo que falta de `grifos-2`, `grifos-5` y `concurrencia-4` entre instancias).
- **D3-09**: llaves persistentes y revocables (cierra `auth-3`, `auth-4` y el riesgo de llaves que no se pueden invalidar en `superficie-3`).
- **D2-03** y `docs/seguridad/rotacion-secretos.md`: secreto propio para el patrocinador y procedimiento de rotación (cierra `auth-2`).
- **D3-03a**: sonda del saldo del patrocinador con alerta.
- Límite por host de destino para `/webhooks/test` (`entradas-4`) en el store compartido.

Plan completo con semanas, responsables y criterios: [PLAN-SPRINT.md](PLAN-SPRINT.md).

## Cómo volver a correr las revisiones

```bash
pnpm exec tsx --test tests/*.test.ts && pnpm exec tsc --noEmit && pnpm exec eslint .
pnpm audit --prod
git log --all -p | grep -nE '(S[A-Z2-7]{55}|sk_live_|whsec_[A-Za-z0-9+/]{20,}|api_sand_[A-Za-z0-9]{8,})' | grep -v tests/
bash docs/instawards/build/verify_live.sh   # solo GET contra producción
```

