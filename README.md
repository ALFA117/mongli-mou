# Mongli.mou

**Ten tu propio Mongli.** Infraestructura de dinero sobre Stellar: una API para wallets con passkeys, pagos, rampas de pesos (MXN) a USDC/XLM vía SPEI y CoDi, verificación de correo, KYC, dispersión, links de cobro, webhooks firmados y un ledger de doble partida con validaciones en base de datos.

- **Demo en vivo:** https://mongli-mou.vercel.app (landing) · https://mongli-mou.vercel.app/demo (consola)
- **Plan maestro:** [docs/PLAN.md](docs/PLAN.md)
- **Investigación:** [docs/investigacion/](docs/investigacion) (Accesly, Pollar, «Stellar reinbet», SCF/Instawards, Etherfuse y rampas MXN, infraestructura de Stellar, infraestructura como servicio, arquitectura de datos)

> [!NOTE]
> Esta versión es una **demo de presentación**. Los eventos, respuestas de la API, tipos de cambio, montos y llaves son simulados y están marcados así en pantalla. La beta corre en testnet de Stellar; mainnet llega después del award del SCF y de la auditoría.

## Stack

Next.js 16.5 (App Router, Turbopack) · React 19.3 · Tailwind CSS 4.3 · Motion 15 (`motion/react`) · Three.js 0.187 · Lucide · Vercel.

```bash
pnpm install
pnpm dev        # http://localhost:3000
pnpm build
```

## Estructura

| Ruta | Qué hay |
|:--|:--|
| `src/app/page.tsx` | Landing: hero 3D, productos, playground de API, rampa MXN, arquitectura, datos de Stellar, comparativa, hoja de ruta, preguntas y CTA |
| `src/app/demo` | Consola demo con skeletons, búsqueda, estado vacío, error con reintento, webhooks y llaves |
| `src/components/ambient/AmbientBackground.tsx` | Fondo 3D fijo (terreno de ondas + aurora + monedas CSS 3D) |
| `src/components/hero/HeroOrb.tsx` | Núcleo Three.js del hero (red + nodos + órbitas con pagos) |
| `src/lib/content.ts` · `src/lib/facts.ts` | Textos, comparativa, ruta y datos con su fuente |
| `design-system/mongli-mou/MASTER.md` | Sistema de diseño base de UI/UX Pro Max |

## DESIGN_NOTES

- **Sistema de diseño:** salió de UI/UX Pro Max (`--design-system`, motion 8, variance 7): estilo *Minimalism & Swiss* para plataformas de desarrolladores, fondo casi negro, acento verde «endpoint», tipografía JetBrains Mono + IBM Plex Sans. Lo adapté así: el verde pasó a **menta** (dinero que se mueve), sumé **oro** (el peso) y **cian** (la red), y agregué **Bricolage Grotesque** como display para que no se vea como una plantilla técnica más. Tokens en `globals.css` para oscuro y claro (en claro los tonos se oscurecen para llegar a 4.5:1).
- **Fondo 3D:** el dado dio la **receta 2 (terreno de ondas)**. La adapté a pagos: la malla es la red y en sus nodos brillan pulsos menta como pagos; encima, aurora lejana con parallax por scroll y **monedas CSS 3D reales** (MXN, USDC, XLM, con canto de 12 segmentos) con parallax por puntero. Completa en la landing, tranquila en `/demo`. Móvil: menos columnas, sin monedas que tapen texto, `devicePixelRatio` ≤ 2. Se pausa con la pestaña oculta y queda estático con `prefers-reduced-motion`.
- **Hero:** Three.js (cargado con `next/dynamic`, sin SSR): icosaedro en malla («la red»), nube de nodos («los Mongli de cada cliente») y tres órbitas por las que viajan paquetes en los colores de MXN, USDC y XLM. A su lado, un flujo de eventos (`email.verified`, `wallet.created`, `ramp.mxn_received`…) etiquetado como simulado.
- **Detalle propio:** el logo es una «M» de dos órbitas con un punto de oro (el pago en tránsito); el playground muestra cada validación antes de tocar la red; la rampa usa las mismas reglas que tendrá la base de datos (mínimo, máximo por nivel KYC, dos decimales).
- **Animación (Motion):** entrada escalonada del hero (visible sin JS gracias a `data-js` + respaldo CSS), `whileInView` solo tras hidratar, springs en botones y tarjetas (tilt 3D), `layoutId` en nav, tabs y selectores, `AnimatePresence` en estados, contadores en los datos de Stellar y línea de progreso por scroll en la hoja de ruta. `MotionConfig reducedMotion="user"`.
- **Honestidad:** todo lo simulado dice «simulación», «ejemplo» o «demo»; la comparativa marca que la columna de Mongli.mou es lo planeado para la beta; cada dato de Stellar enlaza a su fuente.

## FIX_NOTES

- Proyecto nuevo (no había nada antes). Ajustes hechos durante la verificación:
  - En 380 px el bloque de código del playground ensanchaba la página: se agregó `min-w-0` a las columnas de la retícula.
  - Textos de 11 px subidos a 12 px (mínimo de la guía).
  - Monedas 3D que tapaban el badge del hero: movidas a los bordes y ocultas en pantallas medianas y en celular.
  - El terreno de ondas bajó de intensidad para no competir con el texto.
  - La API de Motion se verificó contra la versión instalada (se fijó `motion@15.0.1`; pnpm había resuelto un canary).

## Checklist de 2 minutos en el celular

1. Abre https://mongli-mou.vercel.app: el hero entra escalonado y el núcleo 3D gira; no hay scroll horizontal.
2. Toca el botón de sol/luna: cambia a claro y todo se sigue leyendo.
3. En «API · pruébala aquí», elige «Rampa MXN → USDC» y toca «Correr ejemplo»: los pasos se van marcando y aparece la respuesta.
4. En «Rampa de pesos», escribe `20`: sale el error del mínimo. Escribe `1500` y toca «Simular rampa»: el recorrido se ilumina y sale un aviso.
5. Abre el menú (☰) → «Consola»: primero se ven skeletons, luego las transacciones; busca `xyz` (estado vacío) y toca «Simular caída» → «Recargar» → «Reintentar».
6. Activa «Reducir movimiento» en el sistema y recarga: el fondo queda quieto y todo sigue visible.
