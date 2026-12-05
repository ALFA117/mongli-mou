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

## Reglas
- Español de México, frases cortas. Nada simulado sin decirlo; lo real dice «en vivo» o «testnet real».
- Animación con `motion/react` (v15): springs en interacción (`whileTap` 0.97), tweens 150–300 ms en entradas, `AnimatePresence` en cambios de estado. Solo transform y opacity.
- Accesibilidad: foco visible, áreas táctiles ≥ 44 px, labels visibles, errores con `role="alert"`, `aria-live` en resultados.
- Móvil primero: probar a 380 px, sin scroll horizontal; en retículas, `min-w-0` en columnas con código.
- Cada pantalla con datos: skeleton con la forma real, vacío útil, error con causa y Reintentar, éxito.
- Next.js 16.5: lee `node_modules/next/dist/docs/` antes de usar APIs que no conozcas. Route Handlers en `src/app/api/**/route.ts`.
