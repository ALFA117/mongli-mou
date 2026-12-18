# Casos de uso de Mongli.mou

> Auditoría del 17-dic-2026, hecha como jefe de producto. Todo en testnet.
> Cada caso tiene una prueba automática en [`scripts/casos-de-uso.mjs`](../scripts/casos-de-uso.mjs). El script corre contra producción, o contra otro sitio con `BASE=…`. Mueve fondos **de prueba**: una orden de rampa, un pago de 1 XLM y un claim de 1 XLM.
>
> ```bash
> node scripts/casos-de-uso.mjs
> ```
>
> **Ojo:** `POST /api/v1/keys` permite 5 llaves por hora por IP. Si corres el script más de 5 veces en una hora, el caso 1 sale con 429 y los que necesitan llave (10, 11 y 12) fallan detrás de él. Eso es el límite funcionando, no un error.

## Quiénes usan Mongli.mou

- **Desarrollador:** integra la API en su app (fintech, marketplace, nómina) desde su servidor.
- **Usuario de la rampa:** prueba el depósito de pesos a USDC desde el celular.
- **Revisor de la SDF:** tiene 10 minutos para comprobar qué funciona de verdad.
- **Operador:** quiere saber si el servicio y la red están sanos.

## Los 20 casos

| # | Quién | Caso | Cómo se comprueba | Resultado 17-dic |
|---|---|---|---|---|
| 1 | Desarrollador | Crear llaves de prueba y consultar su app | `POST /keys` y `GET /me` con la `sk_test` | ✅ |
| 2 | Desarrollador | Validar la CLABE que da un cliente | CLABE buena (banco Banamex) y una con el dígito verificador mal (dice cuál esperaba) | ✅ |
| 3 | Desarrollador | Validar RFC y CURP | Formato, fecha y dígito verificador; saca la fecha de nacimiento | ✅ |
| 4 | Desarrollador | Validar un correo con error de dedo | `ana@gmial.com` → sugiere `ana@gmail.com` | ✅ |
| 5 | Desarrollador | Impedir que un usuario pegue su llave secreta | Una `S…` responde 400 `secret_key_detected`; una dirección corta, `valid: false` | ✅ |
| 6 | Desarrollador | Cotizar un depósito MXN → USDC | Tipo de cambio público, precio del DEX y vencimiento en 2 min | ✅ ≈0.5 s |
| 7 | Desarrollador | Cotizar un retiro USDC → MXN | Cotización de solo lectura | ✅ |
| 8 | Usuario de la rampa | Depositar y recibir en su wallet | Orden → SPEI simulado → pago **real** en testnet; repetir el depósito no paga dos veces | ✅ ≈3–5 s |
| 9 | Desarrollador | Entender por qué falla una orden | Sin token 401, destino malo 400, monto enorme 400, cada uno con su código | ✅ |
| 10 | Desarrollador | Mandar un pago sin duplicarlo | Mismo `Idempotency-Key` dos veces → el mismo pago | ✅ ≈4 s |
| 11 | Desarrollador | Mandar dinero que se reclama después | Claimable balance, página `/reclamar/{id}` y `GET /claims/{id}` | ✅ ≈4.5 s |
| 12 | Desarrollador | Probar su receptor de webhooks | Secreto y evento de muestra firmado (Standard Webhooks) | ✅ |
| 13 | Desarrollador | Recibir errores útiles | Sin llave 401, ruta inexistente 404, ruta planeada 501, siempre en JSON | ✅ |
| 14 | Desarrollador | Generar un cliente desde la especificación | `/openapi.json` en OpenAPI 3.1 con 28 rutas y CORS | ✅ |
| 15 | Desarrollador | Llamar a la API desde el navegador | Preflight CORS de `/quote` y `/verify/*` | ✅ |
| 16 | Usuario de la rampa | Abrir la rampa en inglés y en español | `/rampas` y `/es/rampas` | ✅ |
| 17 | Revisor de la SDF | Comprobar que el pago existe en la red | El hash de la orden está en Horizon testnet, exitoso y con memo `mongli:<orden>` | ✅ |
| 18 | Revisor de la SDF | Ver toda la evidencia en un lugar | `/evidencia` y `/api/v1/ramp/evidence` incluyen la orden recién hecha | ✅ |
| 19 | Operador | Saber si el servicio está sano | `/api/v1/status` y `/api/v1/network` con latencias reales | ✅ |
| 20 | Wallets y anclas | Descubrir a Mongli.mou en Stellar | `/.well-known/stellar.toml` (SEP-1) con CORS abierto | ✅ |

Además, a mano:
- La orden en **USDC** a una wallet con trustline (paso 3 del inicio rápido para revisores) entregó 9.97 USDC de prueba comprados en el DEX de testnet, en ≈4 s.
- **113 enlaces** del sitio en los dos idiomas, sin ninguno roto. Todas las páginas tienen título, descripción y un solo `h1`.

## Lo que se mejoró

| Fecha | Mejora | Caso |
|---|---|---|
| 17-dic | El 429 de `POST /keys` mandaba los encabezados del límite general («te quedan 30 de 60»), así que un cliente que los leyera reintentaba en vano. Ahora dice el límite real: 5 por hora, 0 restantes y cuándo se libera | 1 |

## Pendientes priorizados

Se llenan con la auditoría de producto (revisor, desarrollador y usuario en celular). Se atacan de una en una, con prueba, commit y deploy.
