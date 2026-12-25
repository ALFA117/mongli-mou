# Guía de UI de Mongli.mou (para quien construya pantallas)

Marca: un **mono** de vinil (pelaje cacao, cara crema, sudadera verde selva) y **bananas** como motivo del dinero que se mueve. Debe verse **premium y serio** (como Stripe, Linear o Mercury) con la mascota usada con moderación.

## Tokens (Tailwind 4, definidos en `src/app/globals.css`)
- Fondo y superficies: `bg-bg`, `bg-surface`, `bg-surface-2`, `bg-surface-3`. Bordes: `border-line`, `border-line-strong`.
- Texto: `text-ink` (principal), `text-muted` (secundario), `text-subtle` (terciario, mínimo 12 px).
- Marca: `bg-banana` (relleno de botón primario, siempre con `text-banana-ink`), `text-banana-fg` (texto/ícono amarillo: en claro se oscurece), `bg-banana-soft`.
- Verde selva: `text-leaf-fg`, `bg-leaf-soft`, `bg-leaf`. Info: `text-info`, `bg-info-soft`. Error: `text-danger`, `bg-danger-soft`.
- Código: `bg-code` (siempre oscuro) con texto `#e9e6d6`.
- Sombras: `shadow-1`, `shadow-2`, `shadow-glow`. Radios: `rounded-xl` (20), `rounded-2xl` (28).
- Tipografía: utilidades `text-display`, `text-h2`, `text-h3`, `text-eyebrow`, `text-lead`; `font-mono` para montos, direcciones, códigos.
- Nunca colores sueltos (hex) en componentes, salvo dentro de bloques de código oscuros.

## Componentes que ya existen (reusar)
- `src/components/ui/primitives.tsx`: `Button` (variantes primary/secondary/ghost, `loading`), `ButtonLink`, `Card`, `Badge`, `Input` (label visible, error con role=alert), `Skeleton`, `EmptyState`, `ErrorState` (con Reintentar), `Mono` (trunca al centro).
- `src/components/ui/Toast.tsx`: `useToast()`.
- `src/components/ui/Reveal.tsx`: `Reveal`, `StaggerGroup`, `StaggerItem` (entradas por scroll que solo actúan tras hidratar).
- `src/components/brand/icons.tsx`: íconos propios (IconBanana, IconBunch, IconMonkey, IconPaw, IconBridge, IconShield, IconMailCheck, IconVineHook, IconLedger, IconEnergy, IconVineLink, IconNetwork, IconCode). Lucide para íconos genéricos (flechas, check, copiar).
- `src/components/brand/BananaLoader.tsx`: `BananaSpinner`, `BananaDots` (úsalos en vez de spinners genéricos).
- `src/components/brand/Logo.tsx`: `Logo`, `MonkeyMark`.
- `src/components/layout/Nav.tsx` y el `Footer` (se montan en cada página).
- `src/components/compacto/` (para páginas largas que no abrumen):
  - `Rutas`: ruta de navegación arriba del título («Home › Developers › SDK» / «Inicio › Desarrolladores › SDK»). Se arma sola con la URL (sin el `/es`); `actual` cambia el nombre del último tramo. Si agregas una página, pon su nombre en los dos idiomas en `NOMBRES`.
  - `EnEstaPagina`: índice fijo de pastillas bajo la barra que marca la sección en la que vas. Recibe `items` (`{ id, label }`); cada sección necesita `id` y `scroll-mt`. El prop `en` ya no hace falta (el idioma sale de la página).
  - `Detalle`: texto largo plegado en un `<details>`; el resumen por omisión ya sale en el idioma de la página («Show details» / «Ver detalles»). Nunca escondas ahí avisos de «simulado», «testnet» ni límites de dinero.
  - `Pestanas`: pestañas accesibles (flechas, Inicio/Fin); todos los paneles quedan en el HTML y un `#ancla` abre la pestaña que lo contiene. `etiqueta` (nombre accesible) y los `label` se pasan ya traducidos.
- `src/components/micro/` (movimiento fino; una sola vez por pantalla y nunca junto a montos si retrasa o confunde):
  - `Pildora`: marca que se desliza en pestañas y selectores (dos bordes con resortes distintos). Ya la usan `Pestanas`, Depositar/Retirar y USDC/XLM.
  - `Revelar`: esqueleto que destapa el contenido real sin saltos. El esqueleto debe medir lo mismo que el contenido (`HUESO`). Los errores van con `directo`.
  - `InterruptorElastico`: solo para ajustes que se aplican al instante. Si hay que «Guardar», usa una casilla.
  - `MantenerParaConfirmar`: 1.5 s para acciones que no se deshacen. Siempre con otra ruta al lado (diálogo), como en `OlvidarLlave`.
  - `EnlaceMagnetico`: solo el botón principal del inicio, solo con mouse. Nunca en acciones con dinero.
  - Todas respetan el movimiento reducido, también si se cambia con la página abierta (`useMovimientoReducido`).

## Idiomas (inglés por omisión, español en `/es`)
- **Inglés es el idioma por omisión y va sin prefijo** (`/rampas`); **español va en `/es`** (`/es/rampas`). Por dentro todo vive en `src/app/[lang]/`; `src/proxy.ts` reescribe `/x` → `/en/x`. La página para revisores es `/en` (por dentro `src/app/[lang]/en`).
- `src/lib/i18n.ts`: `Lang` (`"en" | "es"`), `ruta(lang, "/rampas#x")` (agrega `/es` en español; deja igual `/api/…`, archivos, enlaces externos y `#anclas`), `partirRuta`, `otroIdioma` (botón de idioma), `alternos` (canonical y hreflang), `t(lang, { en, es })` y `CONTACTO` (Telegram del equipo para marcas de agua y pie).
- `src/lib/idioma-servidor.ts`, solo en **componentes de servidor**: `idioma()` (lee `next/root-params`) y `metaPagina(path, { en: { title, description }, es: { … } })` para el `generateMetadata` de cada página (canonical, hreflang y Open Graph propios). `path` es la ruta en inglés, sin `/es`.
- `src/components/i18n/Idioma.tsx`, en **componentes de cliente**: `useLang()` y `useRuta()` (`const r = useRuta(); <Link href={r("/rampas")}>`).
- Ojo: un archivo **sin** `"use client"` que se importa desde uno con `"use client"` se vuelve de cliente; ahí no sirve `idioma()`: usa `useLang()` o recibe `lang` por prop.
- Patrón para textos: un objeto `{ en, es }` por bloque (`t(lang, { en: "Hello", es: "Hola" })` o `textos[lang]`). **Las dos versiones deben tener las mismas secciones, tarjetas y botones**: si algo existe en español, existe en inglés (y al revés). Nada se esconde por idioma.
- Enlaces internos siempre con `ruta()` / `useRuta()`, nunca `/es/...` escrito a mano.

## Reglas
- Inglés (por omisión) y español de México, frases cortas, con el mismo contenido en los dos. Nada simulado sin decirlo; lo real dice «en vivo» / «live» o «testnet real» / «real testnet».
- Animación con `motion/react` (v15): springs en interacción (`whileTap` 0.97), tweens 150–300 ms en entradas, `AnimatePresence` en cambios de estado. Solo transform y opacity.
- Accesibilidad: foco visible, áreas táctiles ≥ 44 px, labels visibles, errores con `role="alert"`, `aria-live` en resultados.
- Móvil primero: probar a 380 px, sin scroll horizontal; en retículas, `min-w-0` en columnas con código.
- Cada pantalla con datos: skeleton con la forma real, vacío útil, error con causa y Reintentar, éxito.
- Next.js 16.5: lee `node_modules/next/dist/docs/` antes de usar APIs que no conozcas. Route Handlers en `src/app/api/**/route.ts`.
