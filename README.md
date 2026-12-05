# Mongli.mou

**La infraestructura de pesos para tu app.** Una API sobre Stellar para verificar usuarios (CLABE, RFC, CURP, correo y direcciones de Stellar), abrir wallets con passkey y conectar pesos con USDC o XLM por SPEI y CoDi, con un ledger de doble partida y precios públicos en pesos. El nombre viene de *mono*: la marca es un mono con una banana.

- **Sitio:** https://mongli-mou.vercel.app · [Rampas](https://mongli-mou.vercel.app/rampas) · [Wallets](https://mongli-mou.vercel.app/wallets) · [Desarrolladores](https://mongli-mou.vercel.app/desarrolladores) · [Consola](https://mongli-mou.vercel.app/consola) · [Estado](https://mongli-mou.vercel.app/estado) · [Marca](https://mongli-mou.vercel.app/marca)
- **Plan maestro:** [docs/PLAN.md](docs/PLAN.md) · **Proveedores y altas:** [docs/PROVEEDORES.md](docs/PROVEEDORES.md) · **Base de datos:** [docs/BASE-DE-DATOS.md](docs/BASE-DE-DATOS.md) · **Guía de UI:** [docs/GUIA-UI.md](docs/GUIA-UI.md)
- **Investigación:** [docs/investigacion/](docs/investigacion) (01–12: competencia, SCF, Etherfuse, Stellar, diseño, UX de rampas, proveedores y APIs reales)

> [!NOTE]
> **Beta en testnet.** Funciona de verdad: la API de verificación; la cotización de depósito (MXN → USDC/XLM) y de retiro (USDC/XLM → MXN) con tipo de cambio público y el DEX de Stellar; el estado de la red; las wallets de testnet desde el navegador (en `/estado`); las **wallets con passkey** en testnet (`/wallets`, smart account de OpenZeppelin con smart-account-kit, sin llaves de proveedor); y las **llaves de prueba** (`sk_test`/`pk_test`) con **webhooks firmados** de ejemplo (`/consola`). Está **simulado y marcado así**: la CLABE de pago, el envío de cripto, el SPEI y la liquidación de la rampa en ambos sentidos (falta el sandbox de Etherfuse) y los eventos de los webhooks. El ledger de doble partida existe solo en el esquema SQL. No se mueve dinero real.
>
> Estado del despliegue: al 5-dic-2026, https://mongli-mou.vercel.app todavía no tiene `/wallets`, `/consola` ni `/api/v1/keys` (responden 404); existen en el código y se prueban en local hasta el próximo despliegue.
>
> En producción, las llaves y los webhooks necesitan `MONGLI_KEY_SECRET` (ver [docs/PROVEEDORES.md](docs/PROVEEDORES.md#variables-de-entorno-cuando-lleguen-las-llaves)); sin ella responden `503 not_configured`.

## Stack

Next.js 16.5 (App Router, Turbopack, Cache Components) · React 19.3 · Tailwind CSS 4.3 · Motion 15 · Three.js 0.187 · @stellar/stellar-sdk 17 · PGlite (pruebas de SQL) · Vercel.

```bash
pnpm install
pnpm dev                                  # http://localhost:3000
pnpm exec tsx --test tests/*.test.ts      # 94 pruebas: validadores y API (49), llaves y webhooks (32), retiro (13)
node scripts/test-db.mjs                  # 40 pruebas de la migración SQL contra Postgres en memoria
pnpm build
```

## Estructura

| Ruta | Qué hay |
|:--|:--|
| `src/app/page.tsx` | Landing de 8 secciones: hero con mono 3D y cotización en vivo, «Construido sobre», bento de 5 productos, cómo funciona con llamada real a la API, garantías, red Stellar en vivo, novedades y CTA |
| `src/app/rampas` | Widget de rampa con dos pestañas. **Depositar** (MXN → USDC/XLM): cotización con cuenta regresiva y desglose, wallet verificada en testnet, instrucciones SPEI simuladas, seguimiento y recibo. **Retirar** (`/rampas#retirar`, USDC/XLM → MXN): cotización real, CLABE validada con la API, envío y SPEI simulados |
| `src/app/wallets` · `src/lib/passkey/*` | Wallets con passkey en testnet: WebAuthn, smart account de OpenZeppelin, fondeo con Friendbot y pago firmado con la huella. La comisión la paga una cuenta G de prueba creada en el navegador |
| `src/app/consola` | Consola en modo prueba: crea `sk_test`/`pk_test`, consulta la app y manda webhooks de ejemplo firmados. `/demo` (la consola simulada vieja) redirige aquí |
| `src/app/desarrolladores` · `public/openapi.json` | Documentación de la API con panel «Probar» en cada endpoint en vivo (incluidos los que piden llave), guía de webhooks y OpenAPI 3.1. Se regenera con `pnpm exec tsx src/components/devdocs/generate-openapi.ts` |
| `src/app/estado` | Estado de los componentes con latencia real y wallet de testnet en `/estado#testnet` (Friendbot + pago firmado en el navegador) |
| `src/app/api/v1/*` | `verify/{email,clabe,rfc,curp,stellar}`, `network`, `quote` (depósito y retiro), `status`, `keys`, `me`, `webhooks/{secret,test}` |
| `src/lib/server/*` | Validadores (CLABE con catálogo de bancos, RFC, CURP, correo con MX y desechables, Stellar), cotización, llaves sin estado (HMAC), webhooks (Standard Webhooks), protección SSRF, caché y límites |
| `supabase/migrations/0001_mongli_core.sql` | Esquema con validaciones en la base: CHECK, triggers de doble partida, transiciones de estado, idempotencia |
| `src/app/{precios,seguridad,comparativa,hoja-de-ruta,marca}` · `not-found.tsx` | Páginas interiores y 404 con la mascota |
| `src/components/brand/*` | Isotipo, íconos propios, cargadores de banana, banana 3D en CSS |
| `src/components/hero/MonkeyScene.tsx` | Cabeza de mono 3D en Three.js, hecha con primitivas, con bananas en órbita |
| `public/brand/*.webp` · `arte/gen_monos.sh` | Mascota generada en local con FLUX.2 Klein y recortada |

## DESIGN_NOTES

- **Dirección «Selva de precisión»** (de [09-referencias-diseno.md](docs/investigacion/09-referencias-diseno.md)): el esqueleto de Stripe, Bridge y Modern Treasury con el guiño de Mailchimp. Un solo acento, **banana `#FFD23F`**; verde hoja solo para éxito; neutros cálidos (selva de noche y papel crema). Instrument Sans + Geist Mono + una palabra en Instrument Serif itálica por pantalla.
- **Marca:** el isotipo es una cara de mono geométrica: el mechón dibuja una M y la sonrisa es una banana. Se lee a 16 px (favicon) y está en el ícono de Apple y en la imagen OG. La mascota (6 poses) solo aparece en bienvenida, celebraciones sin montos, novedades y 404; nunca junto a montos, CLABE, llaves, seguridad o errores con dinero (por eso los recibos de la rampa usan un ícono de éxito y no el mono) (regla tomada de la guía de marca de GitHub).
- **3D:** el hero es una cabeza de mono de vinil en Three.js que sigue al puntero y parpadea, con bananas en órbita (los pagos). El fondo fijo lleva retícula de puntos, dos halos y bananas con grosor real en CSS 3D, con parallax por scroll. Se pausa con la pestaña oculta y se queda quieto con `prefers-reduced-motion`.
- **Menos es más:** la home bajó de 12 a 8 secciones. La comparativa, la hoja de ruta, los precios y la arquitectura tienen su propia página.
- **Honestidad:** cada bloque dice si es «En vivo», «Testnet» o «En construcción». La CLABE de la rampa dice «Datos simulados: no transfieras». Las cifras de Stellar enlazan a su fuente.

## FIX_NOTES

- Rediseño completo (4-dic-2026). Lo que se corrigió al verificar:
  - Un amarillo sobre crema sin contraste en modo claro: el texto usa `--banana-fg` (`#7A5800` en claro) y la banana solo rellena.
  - La tarjeta de cotización tapaba la cara del mono en celular: ahora va debajo del 3D en pantallas chicas.
  - `Date.now()` en el estado inicial del widget rompía el prerender (Cache Components): se movió a un efecto.
  - Una banana del fondo quedaba sobre el logo: se movió al borde derecho.
  - El recorte de la mascota dejaba magenta entre brazos y cuerpo: se recortó con detección de color completa y limpieza de bordes. Se descartaron dos imágenes (una con un logo ajeno en la laptop y otra que no se pudo recortar limpio).

## Checklist de 2 minutos en el celular

1. Abre https://mongli-mou.vercel.app: el mono 3D aparece, sigue tu dedo y la tarjeta de cotización dice «en vivo». No hay scroll horizontal.
2. Baja a «Cómo funciona» y toca «Ejecutar en vivo»: responde la API real con HTTP 200 y el banco de la CLABE.
3. Toca el sol/luna: todo se sigue leyendo en claro.
4. Abre «Rampas», escribe `20`: sale el error del mínimo. Pon `500`, «Continuar», pega `GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN` y sal del campo: dice «Cuenta activa en testnet». Crea la orden y toca «Simular SPEI recibido»: avanza la línea de tiempo (con los mismos estados que la base: `awaiting_deposit` → `completed`) y sale el recibo marcado «Simulado · testnet», sin mascota.
5. En «Rampas» cambia a «Retirar»: pon `25` USDC, usa la CLABE de ejemplo y sigue hasta el recibo marcado «Simulado · testnet».
6. Abre «Wallets» y toca «Crear wallet con passkey»: acepta con tu huella o rostro y espera unos 20 s. Sale la dirección C con 100 XLM de prueba. Firma un pago con la passkey.
7. Abre «Consola», crea una llave y manda un webhook de prueba a una URL tuya (por ejemplo, de webhook.site).
8. Abre «Estado»: cada componente con su latencia. Abre una ruta que no existe: sale el mono dormido.
9. Activa «Reducir movimiento» y recarga: el fondo queda quieto y todo sigue visible.
