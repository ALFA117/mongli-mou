# Proveedores: dónde registrarnos

> 4-dic-2026. Versión corta. El detalle con costos, requisitos y fuentes está en [investigacion/11-proveedores-registro.md](investigacion/11-proveedores-registro.md).
> Todo lo de **Ahora** es gratis y no pide empresa constituida. Usen el correo del equipo, activen 2FA y no pasen llaves por chat.

## Ahora (esta semana)

| # | Para qué | Enlace | Quién |
|---|---|---|---|
| 1 | Soporte técnico de Stellar (#mexico, #latam) | https://discord.com/invite/stellardev | Todos |
| 2 | **Capítulo Stellar México**: única vía a los Instawards | https://forms.clickup.com/90131604307/f/2ky468uk-22693/GDSBIVKQ86I7ERFBNT · Telegram https://t.me/StarMakerAmbassadorss · Eventos https://luma.com/StarMakerLATAM | Todos |
| 3 | **SCF Interest Form** (botón "Indicate Your Interest") | https://communityfund.stellar.org/ | Fundador |
| 4 | **Etherfuse sandbox**: rampa MXN ↔ USDC (crear organización de negocio → "Approve KYB" → API key) | https://sandbox.etherfuse.com/sign-up | Dev líder |
| 5 | Patrocinar comisiones en testnet (OpenZeppelin Channels). Abrir **una sola vez**: cada visita crea una llave | https://channels.openzeppelin.com/testnet/gen | Dev líder |
| 6 | USDC de prueba y laboratorio de Stellar | https://faucet.circle.com/ · https://lab.stellar.org/ | Dev |
| 7 | ~~GitHub~~ **Hecho**: repo público en https://github.com/ALFA117/mongli-mou (cuenta personal, público desde el 7-dic-2026) | https://github.com/ALFA117/mongli-mou | Dev líder |
| 8 | Correo transaccional (códigos, recibos) | https://resend.com/signup | Dev |
| 9 | KYC México en una API (CURP vs RENAPO, INE, AML), sandbox gratis | https://business.didit.me/ | Dev |
| 10 | Errores de la API | https://sentry.io/signup/ | Dev |
| 11 | Monitoreo y página de estado pública | https://betterstack.com/ | Dev |
| 12 | Cobro CoDi (ya lo usamos en KioPay; sin sandbox) | https://portal.pey.mx | Dev líder |
| 13 | Base de datos (aplicar todo `supabase/migrations/`, en orden) | https://supabase.com/dashboard/sign-up | Dev líder |
| 14 | Apartar dominio .mx | https://www.akky.mx/ | Fundador |

**No registrarse** en Launchtube ni en OpenZeppelin Defender: ya no existen.

## Beta en testnet (dic – feb)

| Para qué | Enlace |
|---|---|
| Rampa alterna con Stellar testnet (instancia `development`) | https://app.blindpay.com/sign-up/ |
| Rampa alterna (escribir a support@bridge.xyz; MXN a sales@bridge.xyz) | https://dashboard.bridge.xyz/ |
| Anchor LatAm (pedir demo y sandbox) | https://alfredpay.io/schedule-demo |
| Validar RFC con el SAT y CLABE con prueba del centavo (100 tokens gratis) | https://verificamex.com/ |
| Códigos por WhatsApp/SMS | https://www.twilio.com/try-twilio |
| RPC de Stellar (50M unidades gratis al mes) | https://app.validationcloud.io/auth/login?screen_hint=signup |
| RPC de respaldo | https://www.ankr.com/rpc/stellar/ |
| Indexador de Soroban | https://mercurydata.app/get-started |
| Límites de tasa e idempotencia | https://console.upstash.com/ |
| Trabajos con reintentos (webhooks, conciliación) | https://app.inngest.com/sign-up |
| Listas de sanciones | https://sanctionssearch.ofac.treas.gov/ · https://www.opensanctions.org/ |
| Opinión legal fintech (antes de mainnet) | https://legalparadox.com/ |

## Mainnet (cuando exista la persona moral)

Etherfuse producción (https://etherfuse.com/start) · alta en el SPPLD (https://sppld.sat.gob.mx/pld/index.html) · e.firma de la empresa (https://citas.sat.gob.mx/) · KYC del SDF para cobrar awards (https://stellar.org/bd-kyc, el enlace lo manda el SDF) · Vercel Pro · Supabase Pro · STP o Bitso Business si hacen falta.

## Mensaje para el equipo

```
Equipo, para arrancar Mongli.mou en testnet necesitamos abrir estas cuentas lo antes posible.
Reglas: correo del equipo (no el personal), 2FA activado y NADA de llaves por chat: van al gestor de contraseñas.
Ninguna cuesta dinero para abrirla ni pide empresa constituida (todas tienen plan gratis; CoDi/pey no tiene sandbox y se prueba con cobros reales de $0.01).

STELLAR (todos):
1) Discord de Stellar Developers (#mexico y #latam): https://discord.com/invite/stellardev
2) Capítulo Stellar México (por aquí salen los Instawards): https://forms.clickup.com/90131604307/f/2ky468uk-22693/GDSBIVKQ86I7ERFBNT
   Telegram: https://t.me/StarMakerAmbassadorss · Eventos: https://luma.com/StarMakerLATAM
3) SCF Interest Form (lo llena el fundador): https://communityfund.stellar.org/ -> botón "Indicate Your Interest"

TÉCNICO (dev líder):
4) Etherfuse sandbox: https://sandbox.etherfuse.com/sign-up -> crear ORGANIZACIÓN de negocio -> "Approve KYB" -> crear API key
5) Comisiones patrocinadas en testnet: https://channels.openzeppelin.com/testnet/gen (ábranla UNA vez y guarden la llave)
6) USDC de prueba: https://faucet.circle.com/ · Laboratorio: https://lab.stellar.org/
7) GitHub: ya está hecho, el repo es https://github.com/ALFA117/mongli-mou
8) Correos: https://resend.com/signup
9) KYC sandbox: https://business.didit.me/
10) Errores: https://sentry.io/signup/ · Estado: https://betterstack.com/
11) Base de datos: https://supabase.com/dashboard/sign-up
12) CoDi: https://portal.pey.mx

NO se registren en Launchtube ni en OpenZeppelin Defender: ya no existen.
La demo está en https://mongli-mou.vercel.app (la API de verificación ya funciona en /desarrolladores).
Cuando terminen, contesten "listo + qué cuentas abrieron".
```

## Variables de entorno cuando lleguen las llaves

| Variable | De dónde |
|---|---|
| `ETHERFUSE_API_KEY` | Etherfuse sandbox → organización → API keys (`api_sand:…`) |
| `ETHERFUSE_WEBHOOK_SECRET` | Etherfuse lo da una sola vez, al crear la suscripción (abajo) |
| `CRON_SECRET` | **La genera el equipo** con `openssl rand -base64 32`. Es la contraseña del reloj, que revisa las órdenes y manda los reintentos (abajo) |
| `OZ_CHANNELS_API_KEY` | channels.openzeppelin.com/testnet/gen |
| `RESEND_API_KEY` | resend.com → API Keys |
| `DIDIT_API_KEY` | business.didit.me → API |
| `SENTRY_DSN` | sentry.io → proyecto |
| `DATABASE_URL` | Supabase → Project Settings → Database |
| `MONGLI_KEY_SECRET` | **No es de un proveedor: la genera el equipo** con `openssl rand -base64 32` (mínimo 32 caracteres). Firma las llaves `sk_test`/`pk_test` y deriva los secretos `whsec_` de los webhooks. Sin ella, `/api/v1/keys`, `/me` y `/webhooks/*` responden `503 not_configured` en producción. Si se cambia, todas las llaves y secretos de webhook emitidos dejan de valer |

Se cargan en Vercel (`vercel env add`), nunca en el código ni en el navegador.

### Avisos de Etherfuse (webhooks)

Se conectan una vez, cuando la API ya está publicada con su base de datos: Etherfuse no puede llamar a `localhost`.

1. Crear la suscripción con `POST https://api.sand.etherfuse.com/webhook_subscription` y el cuerpo `{"url": "https://<dominio>/api/v1/webhooks/etherfuse", "eventType": "orderUpdated"}` ([documentación](https://docs.etherfuse.com/webhooks)).
2. La respuesta trae `secret` **una sola vez**. Guardarlo en el gestor de contraseñas y en Vercel como `ETHERFUSE_WEBHOOK_SECRET` (Sensitive), y volver a desplegar.
3. Hacer una orden de prueba y no consultarla: a los 2 minutos debe estar en `completed`, y en `etherfuse_events` sus avisos deben tener `confirmed_at`. Sin filas ahí, la completó el reloj y los avisos no están llegando.

**Entre los pasos 1 y 2** los avisos reciben `503`: Etherfuse los intenta 3 veces, cada 5 segundos, y no los manda después. Esas órdenes las pone al día el reloj (abajo) o quien las consulte.

**Para cambiar el secreto** hace falta otra suscripción, y Etherfuse no acepta dos con la misma dirección y el mismo evento. Etherfuse pide crear la nueva con otra dirección, por ejemplo la de un segundo dominio del mismo sitio. Para no perder avisos: poner los dos secretos separados por coma, desplegar y borrar la suscripción anterior.

### Reloj de las órdenes y de los avisos a las apps

**Sin él se pueden perder cambios.** A los avisos de Etherfuse se les responde 200 antes de consultar la orden: si esa consulta falla, solo el reloj la repite. También revisa las órdenes abiertas cuyo aviso nunca llegó ([BASE-DE-DATOS.md](BASE-DE-DATOS.md), sección 15).

Cada aviso `ramp.order.*` sale en cuanto cambia la orden y, si la app no contesta, otra vez a los 5 segundos. Los demás reintentos, que llegan hasta 3 días después, necesitan que algo llame a `POST /api/v1/webhooks/deliver` cada poco tiempo. Es la misma llamada: hace las dos cosas.

En tu máquina lo hace `node scripts/db-local.mjs next dev`. **Publicado todavía no está configurado.** Falta elegir quién lo llama, y debe ser uno solo: pg_cron en Supabase, como propone la decisión 15 de [D1-decisiones.md](sprint/D1-decisiones.md), o un Schedule de Vercel. Con el de Vercel:

1. Guardar `CRON_SECRET` en Vercel (Sensitive). Vercel lo manda en cada llamada como `Authorization: Bearer …`.
2. Crear `vercel.json` con un [Schedule](https://vercel.com/docs/schedules):

   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "schedules": {
       "avisos-a-las-apps": { "schedule": "* * * * *", "path": "/api/v1/webhooks/deliver" }
     }
   }
   ```

3. Desplegar y correrlo una vez con `vercel schedules invoke avisos-a-las-apps`: la respuesta debe ser `{"ok":true,…}`.

Vercel recomienda que los relojes nuevos llamen a una función privada, sin URL pública. Aquí se usa la ruta porque es la misma que sirve en desarrollo; por eso revisa el secreto en cada llamada.

Cada minuto (`* * * * *`) pide el plan Pro. En Hobby el mínimo es cada 15 minutos (`*/15 * * * *`), con hasta 15 más de diferencia: los reintentos llegan igual, pero más tarde.

La demo de wallets con passkey (`/wallets`) no necesita ninguna variable: usa el RPC público de testnet, los contratos ya desplegados y el indexador Mercury en modo lectura. El relayer de OpenZeppelin (`OZ_CHANNELS_API_KEY`) solo hará falta para patrocinar comisiones desde un servidor propio.
