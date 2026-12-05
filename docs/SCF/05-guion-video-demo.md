# 05 · Guion del video demo (2 min 30 s)

> 4 de diciembre de 2026. Regla del video: **solo se muestra lo que funciona hoy** en https://mongli-mou.vercel.app, y cada vez que algo es simulado se dice en voz y se ve en pantalla.
> Grabación: pantalla de celular (380–430 px de ancho) para la app y de escritorio para la terminal. Sin música encima de la voz. Subtítulos en español.
> **Antes de grabar**, repetir cada toma: los servicios públicos de testnet (Friendbot, Horizon) a veces se saturan. Si algo falla en la toma, se vuelve a grabar; no se edita para ocultarlo.

| # | Tiempo | Pantalla | Qué se hace | Voz (texto sugerido) |
|---|---|---|---|---|
| 1 | 0:00–0:12 | Portada del sitio en el celular | Abrir https://mongli-mou.vercel.app. Se ve la tarjeta de cotización «en vivo» | «Esto es Mongli.mou: una API para que una app mexicana verifique a sus usuarios y mueva pesos a USDC sobre Stellar. Es una beta en testnet; les enseño lo que ya funciona y lo que todavía no.» |
| 2 | 0:12–0:30 | Sección «Cómo funciona» | Tocar «Ejecutar en vivo». Se ve la respuesta HTTP 200 con el banco de la CLABE | «Esta llamada es real: valida una CLABE con su dígito verificador y nos dice el banco. Igual validamos RFC, CURP, correo y direcciones de Stellar.» |
| 3 | 0:30–0:55 | `/rampas` | Escribir `500`. Se ven el tipo de cambio, las comisiones (20 + 50 bps = $3.50) y la cuenta regresiva de 2 min | «La cotización también es real: tipo de cambio público y el precio del DEX de Stellar. Las comisiones salen desglosadas y el precio vence en dos minutos.» |
| 4 | 0:55–1:10 | `/rampas`, paso de destino | Pegar una dirección G de testnet y salir del campo: «Cuenta activa en testnet» | «Revisamos que la dirección exista en la red antes de crear la orden.» |
| 5 | 1:10–1:30 | `/rampas`, instrucciones de pago | Crear la orden. **Acercar la cámara al aviso «Datos simulados» (la CLABE y la referencia son de demostración: no transfieras)**. Tocar «Simular SPEI recibido» y ver avanzar la línea de tiempo hasta el recibo | «Desde aquí es simulado: la CLABE, el SPEI y la liquidación son de demostración, porque todavía no conectamos el sandbox de Etherfuse. Ese es el primer entregable que pedimos financiar.» |
| 6 | 1:30–1:55 | `/estado` | Ver los componentes con su latencia. Bajar a la wallet de testnet: «Crear wallets de prueba» y luego «Enviar 25 XLM de A a B». Abrir el enlace a stellar.expert | «Esto sí toca la red: creamos dos cuentas en testnet con llaves que nunca salen del navegador, las fondea Friendbot y mandamos 25 XLM. Aquí está la transacción en el explorador.» |
| 7 | 1:55–2:15 | Terminal en escritorio | Correr `pnpm exec tsx --test tests/*.test.ts` (174 pruebas al 5-dic-2026, contando la rampa de prueba) y `node scripts/test-db.mjs` (40 pruebas) | «La base de datos se defiende sola: asientos que no cuadran, saltos de estado ilegales o una CLABE mala se rechazan dentro de Postgres. Hoy está probada en memoria; desplegarla y conectarla a la API es parte del primer sprint.» |
| 8 | 2:15–2:30 | `/seguridad` y el archivo `docs/SCF/03-entregables-y-tramos.md` | Mostrar la sección de divulgación y la tabla del Instaward 1 | «Lo siguiente: órdenes reales en el sandbox de Etherfuse, webhooks firmados y el ledger conectado, en 30 días. Gracias.» |

**Toma 5 cuando la rampa de prueba esté desplegada.** En el código (sin desplegar al 5-dic-2026) el SPEI sigue simulado, pero «Simular SPEI recibido» ya manda un **pago real en la testnet de Stellar** (USDC o XLM de prueba, memo `mongli:<id>`). Cuando `https://mongli-mou.vercel.app/evidencia` responda 200 y se compruebe en producción, la voz de la toma 5 pasa a: «La CLABE y el SPEI son de demostración: todavía no conectamos el sandbox de Etherfuse. Pero el pago en Stellar es real, en testnet: aquí está el hash, y la orden aparece en nuestra página de evidencia.» Se abre el enlace a stellar.expert y luego `/evidencia`. Mientras no esté desplegada, se queda la voz de la tabla.

## Lo que no se muestra (y por qué)

- **`/demo` (consola):** usa datos de ejemplo; mostrarla sin explicación podría parecer actividad real.
- **Los endpoints `beta` del OpenAPI** (clientes, pagos, payouts, links de pago, eventos reales de webhooks, ledger): no responden todavía.
- **`/wallets` (passkey), `/consola` (llaves `sk_test` y webhooks de prueba firmados) y el retiro:** al 5-dic-2026 están en el código pero no en producción, y el guion se graba contra producción. Cuando se desplieguen y se comprueben, se puede agregar una toma de `/wallets` (crear la wallet con la huella y firmar un pago en testnet) diciendo que la comisión la paga una cuenta de prueba, y una de `/consola` aclarando que los eventos son de ejemplo.
- **Cifras de usuarios o volumen:** no hay. No se mencionan.
- **La mascota** no aparece en las tomas de montos, CLABE ni seguridad (tomas 3, 5 y 8 se encuadran sin ella).

## Lista de comprobación antes de publicar

- [ ] Cada toma se grabó con el sitio de producción, no con datos editados.
- [ ] El letrero «Datos simulados» se lee en el video (toma 5).
- [ ] El hash de la toma 6 abre en stellar.expert.
- [ ] Ningún secreto en pantalla: la wallet de testnet solo muestra direcciones públicas (la llave secreta de prueba vive en memoria y no se pinta); revisar que siga así antes de grabar.
- [ ] Una persona del equipo revisó el texto de la voz (ver `04-uso-de-ia.md`).
