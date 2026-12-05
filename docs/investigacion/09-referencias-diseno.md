# 09 · Referencias de diseño y dirección visual para Mongli.mou

> 4 de diciembre de 2026 · Reporte de investigación de diseño.
> Convenciones: **✅ leído** en la página o fuente primaria hoy · **⚠️ sin confirmar** (fuente de terceros o no se pudo leer) · **(propuesta)** = recomendación nuestra.
> Objetivo: que la landing deje de verse informal y amontonada, y que la marca del mono y las bananas se vea **premium, no infantil**.

---

## 0. Resumen en 15 líneas

1. Los sitios serios de infraestructura financiera (Stripe, Circle, Privy, Modern Treasury, Plaid, Mercury, Ramp) **repiten casi el mismo esqueleto**: hero corto → barra de logos o cifras → productos (4 a 6 tarjetas) → cómo funciona/código → cifras de escala → confianza/cumplimiento → CTA final → footer de 4 a 8 columnas. ✅
2. La densidad "premium" viene de **una idea por sección**, mucho aire y **pocos efectos**: la guía de confianza fintech que revisamos recomienda **un efecto ambiental y una interacción por pantalla** y tipografía grotesca neutra. ✅ (fuente de agencia, no estándar)
3. Mongli.mou hoy tiene **12 secciones**, y solo el hero junta un fondo canvas con malla + aurora + monedas 3D CSS, un orbe 3D, una pila animada de eventos y una línea de comando. Además usa **4 colores de acento** a la vez (menta, oro, azul, rojo). Eso explica lo "atascado".
4. Las marcas serias con mascota (GitHub, Mailchimp) **separan logotipo y mascota**: GitHub prohíbe usar a Mona como logo y la saca de temas de **dinero, seguridad y disculpas**; Mailchimp siempre acompaña el nombre con el ícono de Freddie y pide mucho espacio libre. ✅
5. Dirección propuesta: **"Selva de precisión"**. Fondo negro cálido con un toque verde, **un solo acento: amarillo banana `#FFD23F`**, verde hoja solo para estados de éxito, tipografía **Instrument Sans + Geist Mono** (ambas en Google Fonts ✅).
6. El mono vive en el **isotipo** (geométrico, sirve a 16 px) y como **mascota ilustrada/3D en máximo un momento por pantalla**, nunca en precios, seguridad, errores de dinero ni textos legales.
7. Íconos propios con motivo de selva (banana, huella, liana, racimo, coco, palmera) **solo para los productos y conceptos de marca**; para la interfaz genérica se queda Lucide.
8. Loader: **banana que se dibuja con un trazo** (stroke-dashoffset, 1.2 s); en modo de movimiento reducido, solo un pulso de opacidad.
9. Nueva landing de **8 secciones** (de 12) y un mapa de páginas priorizado: rampas, wallets, verificación, docs, precios, seguridad, estado, changelog.

---

## 1. Método y fuentes

Leímos las páginas en vivo con WebFetch el 4-dic-2026 y buscamos análisis publicados. Lo que no se pudo leer se marca.

| Sitio | Qué se leyó | Estado |
|---|---|---|
| stripe.com (versión México) | Landing completa, footer | ✅ |
| docs.stripe.com | Portada de docs | ✅ |
| linear.app | Landing y artículo "behind the latest design refresh" | ✅ (la landing no entregó nav ni footer) |
| vercel.com | Landing (versión para agentes) y Geist | ✅ parcial: no entregó el diseño visual |
| mercury.com | Landing, tono, footer | ✅ |
| ramp.com | Landing, footer | ✅ |
| bridge.xyz | Landing, nav, footer | ✅ |
| privy.io | Landing, footer | ✅ |
| circle.com | Landing, footer, notas regulatorias | ✅ |
| plaid.com | Landing, bloque de código, footer | ✅ |
| clerk.com | Landing | ✅ (sin nav ni footer en lo entregado) |
| moderntreasury.com | Landing, código, footer | ✅ |
| increase.com | Solo texto mínimo | ⚠️ no entregó la página visual |
| resend.com | Devolvió un índice en Markdown para agentes, no la landing | ⚠️ no se pudo analizar el diseño |
| status.stripe.com / cloudflarestatus.com | Stripe quedó en "Loading…"; Cloudflare sí | ⚠️ / ✅ |
| brand.github.com (mascotas, ilustración, tipografía) | Reglas de Mona y de ilustración | ✅ |
| mailchimp.com/about/brand-assets y /design | Reglas de Freddie | ✅ (sin hex oficiales en texto) |
| Duolingo | design.duolingo.com redirige al blog; colores vía terceros | ⚠️ |
| Evil Martians, "100 devtool landing pages" (2025) | Hallazgos completos | ✅ |
| Utsubo, "Trust design patterns for fintech" | 12 señales de confianza | ✅ (opinión de agencia) |

Nota: varias páginas (Linear, Vercel, Resend, Clerk) hoy sirven una versión en texto para agentes de IA, así que de esas obtuvimos **estructura y copy**, no colores ni tamaños. Donde decimos algo visual de ellas viene de análisis de terceros y va marcado ⚠️. Linear incluía un mensaje dirigido a agentes de IA; lo ignoramos.

---

## 2. Ficha por referencia

### 2.1 Stripe ✅
- **Orden**: hero ("Infraestructura financiera para aumentar tus ingresos") + carrusel de logos → **bento de 6 tarjetas** con mini-interfaces reales (factura por uso, panel de riesgo con puntaje 98/24) → banner de evento → **4 cifras** (135+ monedas, 99.999 % de disponibilidad…) → casos enterprise con métricas → startups → plataformas → **desarrolladores con 3 métricas de API** → noticias en carrusel → CTA final con 2 tarjetas ("Ve lo que pagarás", "Empieza a construir").
- **Footer**: newsletter arriba + **7 columnas** (Productos y precios, Soluciones, Desarrolladores, Integraciones, Recursos, Empresa, Soporte) + selector de región + copyright.
- **Detalle útil**: en la home **no hay fragmentos de código**; el código vive en docs. Las tarjetas del bento muestran **producto de verdad en miniatura**, no íconos.
- **Visual (terceros ⚠️)**: Söhne en peso ligero (~300) para titulares, retícula de 4 columnas con líneas tenues visibles, degradado de malla solo en el tercio superior, índigo `#533AFD`/`#635BFF` como acento.
- **Docs ✅**: portada con "Comienza aquí", 3 columnas de casos de uso y luego "Explorar por producto" agrupado (Payments, Revenue, Risk, Data…). Incluye ruta para agentes (`stripe docs`, habilidades).

### 2.2 Linear ✅
- **Orden**: hero de una línea + interfaz real de un issue → "Powering the companies building the future" + 3 tarjetas numeradas como figuras ("Fig 0.1, 0.2, 0.3") → 4 bloques de flujo (Intake, Plan, AI, Build), cada uno con mock de interfaz y "Learn more →" a su página → **changelog con 4 entradas fechadas** → testimonios + cifra (50,000 equipos) → CTA "Built for the future. Available today."
- **Principios de su rediseño** (artículo oficial): "No compitas por atención que no te has ganado"; "La estructura se debe sentir, no ver". Quitaron íconos de más, achicaron los que quedaron, suavizaron separadores, pasaron de grises azulados a **grises más cálidos** y conservaron la densidad sin abrumar. ✅
- Rediseño 2024: titulares en **Inter Display**, cuerpo en Inter; temas generados en **LCH** con 3 entradas (base, acento, contraste) en lugar de 98 variables. ✅

### 2.3 Vercel ✅ parcial
- Estructura: qué es → "empieza aquí" (guía, llms.txt, docs, precios) → **3 pasos numerados** → bloque de terminal con comandos de instalación → productos en 5 grupos → casos de uso → 3 historias con cifra → planes → FAQ.
- Sistema **Geist**: Geist Sans y Geist Mono, color de alto contraste, la **retícula visible** como parte de la estética, íconos propios para developer tools, "materiales" (radios, rellenos, bordes, sombras) como presets. ✅

### 2.4 Mercury ✅
- 13 bloques, pero **cada uno con una sola idea** y titular de dos frases con ritmo: "Radically different banking.", "Banking's been a headache. Now, it's a head start."
- **Aviso regulatorio en el hero** ("fintech, no banco asegurado por la FDIC") y bloque de seguridad propio ("Standard protection stops short…").
- Cifras: 450K+ clientes, US$20B+ al mes, 4.9 en App Store. Prensa con titulares. Footer de **8 columnas** + disclaimers.

### 2.5 Ramp ✅
- Hero con campo de correo y botón, **cifra viva** en un banner, logos con cifra de clientes (85,000), 5 mosaicos de producto, un formulario de recomendaciones, varias secciones con video y una cita de cliente cada una, muro de 17 testimonios, CTA repetido.
- Footer: fila de enlaces + **5 columnas** + dirección + disclaimers de emisores.
- Lección: es de los más largos; funciona porque **cada sección repite la misma plantilla** (titular, visual, una cita).

### 2.6 Bridge (Stripe) ✅
- **El más austero**: hero "Make money move" con un botón → logos sin texto → **4 productos** (Orchestration, Issuance, Cards, Wallets) con ícono, una línea y "View product" → 4 soluciones → 3 beneficios con imagen → CTA. Sin código, sin testimonios, casi sin cifras.
- Footer mínimo (2 columnas) + **divulgaciones por región** (EE. UU., EEE…).
- Lección: para infraestructura de stablecoins, **menos es más creíble**.

### 2.7 Privy (Stripe) ✅
- Hero de una frase → 7 tarjetas de casos de uso solo texto → **4 cifras** (200M+ cuentas, 180+ países, US$25B+ al mes, 99.99 % uptime) → casos de estudio → "Built for developers. Trusted by enterprises." (seguridad por diseño, marca blanca, escala) → CTA "Get started in minutes. Go live in hours."
- Footer de **4 columnas largas** (Producto 13 enlaces, Soluciones 13, Developer con *Trust center*, *Security handbook* y *Bug bounty*, Recursos con *Brand guidelines*).

### 2.8 Circle ✅
- Hero con imagen 3D geométrica abstracta → logos → bloque de IA con captura → **pestañas por caso de uso** → **cuadrícula de 14 productos con filtros** → **huella regulatoria por país** con banderas y licencias → cifras → noticias → 2 tarjetas de CTA ("Partner", "Build").
- Notas legales visibles: qué entidad presta cada servicio, que los activos digitales no tienen seguro de depósito, fechas en las cifras ("As of April 2025").
- Lección para nosotros: **la sección de "quién hace qué y bajo qué regulación"** da más confianza que cualquier efecto.

### 2.9 Plaid ✅
- Hero + 5 tarjetas de solución → IA con notificaciones simuladas de apps reales → 4 cifras de red → **bloque de código**: "Want access to 12K banks? We've got the API keys." con un snippet de Python (`/auth/get`) y botones "Get the API keys" / "Read the docs" → carrusel → formulario de contacto.
- Footer de **7 columnas**. Tienen mascota histórica (Benjamin Franklin) usada **solo en un promo del hero**, no en la interfaz.

### 2.10 Clerk ✅
- Hero con **un prompt copiable para agentes** ("Add Clerk auth to my app: clerk.com/SKILL.md") → lista de productos → nombres de clientes → bloques por producto con lista de funciones → agentes (MCP, CLI) → frameworks → integraciones → 8 testimonios → FAQ → CTA "Start now, no strings attached."

### 2.11 Modern Treasury ✅ (lo más parecido a nosotros: dinero + ledger)
- Hero "Build Products That Move Money" + **carrusel de 33 logos** → 4 tarjetas con ilustración de producto → **3 cifras** → "One API, from Onboarding to Reconciliation" en **4 pasos numerados** (Onboard, Create accounts, Move money, Operate) con **un bloque de código: POST y su respuesta 201** → testimonios → CTA con formulario.
- Footer de 6 columnas (Products, Resources, Solutions, Docs, Customers, Company con *Security*).

### 2.12 Marcas serias con mascota

| Marca | Regla clave | Fuente |
|---|---|---|
| **GitHub (Mona)** | "No uses mascotas como logos". No interrumpir flujos, no en ventas, soporte ni capacitación. **No en temas serios: dinero, seguridad, ofertas enterprise, disculpas, crisis**. No como relleno: "less is more". Estilo 3D "Octocat 2.0" es el actual; el plano clásico queda para nostalgia. Variante más brillante para modo oscuro. | brand.github.com ✅ |
| **GitHub (ilustración)** | Escala de expresión: **arte protagonista** para momentos grandes, **patrones discretos** para lo cotidiano. Los patrones no deben competir con el contenido. | ✅ |
| **GitHub (tipografía)** | Mona Sans con tamaño óptico y versión mono; jerarquía en 3 niveles (título, encabezado, cuerpo); evitar tracking manual y mono en mayúsculas de varias líneas. | ✅ |
| **Mailchimp (Freddie)** | El nombre **siempre** va con el ícono de Freddie; Freddie siempre guiña; versión inversa diseñada para fondos oscuros (no recolorear); mucho espacio libre. Color héroe "Cavendish Yellow" + "Peppercorn" para acentos. | ✅ (hex `#FFE01B`/`#241C15` solo en terceros ⚠️) |
| **Duolingo (Duo)** | Los colores base salen de la mascota (Feather Green `#58CC02`); tipografía propia Feather Bold. | ⚠️ terceros; la página oficial redirige |

**Conclusión de mascotas**: Mailchimp demuestra que un animal amarillo puede ser marca premium si el **logo es simple y el color es uno**. GitHub demuestra la regla de oro para una fintech: **la mascota celebra y acompaña, nunca explica dinero ni seguridad**. Duolingo es el ejemplo de lo que **no** queremos copiar en tono (muy lúdico para infraestructura de pagos).

---

## 3. Patrones que se repiten

| Patrón | Qué vimos | Regla para Mongli (propuesta) |
|---|---|---|
| **Orden de la landing** | Hero → confianza → productos → cómo funciona/código → cifras → seguridad/regulación → CTA. Evil Martians encontró el mismo esqueleto en 100 devtools. ✅ | Copiarlo. No inventar orden. |
| **Hero** | Una frase grande, una línea de apoyo, 2 botones (primario fuerte + secundario ligero), un visual. Botones con verbo específico ("Start building"), no "Get started" genérico. ✅ | "Crear llaves de testnet" + "Leer la documentación". |
| **Confianza justo después del hero** | Logos (Stripe, Circle, MT, Bridge) o cifras (Privy, MT). ✅ | Sin clientes aún: barra **"Construido sobre"** con tecnologías abiertas y estándares (Stellar, SEP-10/12/24, Soroban, Passkeys/WebAuthn, SPEI). ⚠️ No usar logos de terceros que sugieran alianza sin permiso (Mailchimp lo prohíbe explícitamente para su marca; asumir lo mismo para todos). |
| **Productos** | 4 a 6 tarjetas, ícono + una línea + enlace (Bridge, Privy, MT). Stripe usa bento con mini-interfaces. | **Bento de 5**: 1 tarjeta grande (Rampas) + 4 normales. Cada tarjeta con una mini-interfaz real, no párrafos. |
| **Código** | No en la home de Stripe; sí un snippet en Plaid y un POST + 201 en Modern Treasury; terminal en Vercel; prompt para agentes en Clerk. ✅ | **Un solo bloque de código** en la home: petición + respuesta con pestañas cURL/Node/Python y botón copiar. El "playground" completo se va a /docs. |
| **Cifras** | 3 o 4 cifras con fecha o fuente (Circle pone "As of April 2025"). ✅ | 3 cifras de **Stellar** con fuente (no nuestras, porque no hay producción). |
| **Seguridad y regulación** | Mercury pone el aviso regulatorio en el hero; Circle tiene sección de licencias por país; Privy enlaza Trust center y bug bounty. ✅ | Sección "Cómo cuidamos el dinero" + página /seguridad + aviso claro "Beta en testnet, aún sin operar dinero real". |
| **Testimonios** | Al final, cortos, con nombre y empresa. ✅ | Aún no hay. **No inventar.** Sustituir por "Hoja de ruta pública" o citas reales cuando existan. |
| **Changelog visible** | Linear muestra 4 entradas fechadas en la home. ✅ | Tira de 3 entradas fechadas: comunica que el proyecto está vivo. |
| **CTA final** | Bloque ancho, fondo distinto, un mensaje, un objetivo. ✅ | Un bloque con banana grande de fondo (único uso fuerte de la mascota abajo). |
| **Footer** | 4 a 8 columnas, newsletter, región/idioma, divulgaciones legales. ✅ | 5 columnas + aviso legal + "Hecho en México". |
| **Efectos** | Pocos. "La estructura se debe sentir, no ver" (Linear). Guía fintech: 1 ambiental + 1 interactivo por pantalla, con movimiento reducido. ✅ | Ver §5.4. |
| **Tipografía** | Grotescas neutras (Söhne, Inter Display, Geist, Mona Sans). La guía de confianza fintech desaconseja fuentes display decorativas. ✅ | Instrument Sans + Geist Mono. |
| **Color** | Un acento fuerte por marca (índigo Stripe, amarillo Mailchimp, verde Duolingo). Linear movió sus grises a tonos cálidos. ✅ | Banana como único acento; grises cálidos. |

---

## 4. Diagnóstico de la landing actual (código en `src/`)

Lo que hace que se vea "atascada":

1. **12 secciones** en `src/app/page.tsx`: Hero, Marquee, Products, Playground, RampDemo, Architecture, Facts, Comparison, Pricing, Roadmap, Faq, Cta. Tres de ellas (Playground, RampDemo, Architecture) explican lo mismo: cómo se mueve el dinero.
2. **Hero con 5 cosas en movimiento o compitiendo**: fondo canvas con malla de ondas, aurora y monedas CSS 3D (`ambient/AmbientBackground.tsx`), orbe 3D (`hero/HeroOrb.tsx`), pila de eventos que rota cada 2.4 s (`EventStream`), línea de comando copiable y badges.
3. **Cuatro acentos simultáneos**: menta `#3DF5A6`, oro `#FFC94D`, azul `#5CC8FF` y rojo; además, en el titular de la rampa se pinta SPEI en oro y USDC en menta. Nada destaca porque todo destaca.
4. **Fondo azul-negro frío** `#04060D` con menta neón: es la estética "cripto genérica", no la de una marca de mono y bananas.
5. **Bricolage Grotesque** en titulares: tiene ojos de letra irregulares y personalidad "creativa"; ayuda a que se lea informal en un producto financiero.
6. **Logo**: una "M" en un cuadro menta con un punto dorado. No hay mono ni banana: la marca no se reconoce.
7. Animaciones con Motion en 14 archivos (Console 11 usos, RampDemo 11, Playground 9, Nav 7): casi todo entra o se mueve.

---

## 5. Dirección de diseño: "Selva de precisión" (propuesta)

**Idea en una frase**: *La disciplina de Stripe con el guiño de Mailchimp.* El dinero se presenta sobrio y exacto; el mono aparece como firma, no como decoración.

### 5.1 Cinco principios

1. **Una idea por sección, una acción por sección.**
2. **Un solo acento (banana).** El verde hoja existe solo para "éxito/confirmado"; el rojo solo para errores.
3. **El mono firma, no explica.** Logo siempre; mascota ilustrada en máximo un lugar por pantalla y nunca cerca de dinero, seguridad o legal (regla de GitHub).
4. **Producto real en lugar de adornos.** Mini-interfaces, recibos, eventos de webhook y respuestas de API reales en vez de orbes y partículas.
5. **Honestidad visible.** "Beta en testnet", fuentes en las cifras, sin logos de clientes que no existen.

### 5.2 Paleta exacta

Contraste calculado con la fórmula WCAG 2.x (relación de luminancia). Todos los textos pasan AA (≥ 4.5:1) sobre los tres fondos de su modo.

**Modo oscuro (predeterminado)**: negro cálido con un toque de verde selva, no azul.

| Token | Hex | Uso | Contraste sobre `bg` |
|---|---|---|---|
| `--bg` | `#0C0D0A` | Fondo de página | — |
| `--surface` | `#14160F` | Tarjetas | — |
| `--surface-2` | `#1B1E15` | Tarjeta elevada, hover | — |
| `--surface-3` | `#23271C` | Inputs, pestañas activas | — |
| `--border` | `rgb(236 232 214 / 0.10)` | Bordes | — |
| `--border-strong` | `rgb(236 232 214 / 0.18)` | Bordes de foco/hover | — |
| `--text` | `#F3F0E5` | Texto principal (blanco hueso) | 17.1:1 |
| `--muted` | `#B5B09E` | Texto secundario | 9.0:1 |
| `--subtle` | `#8F8A78` | Metadatos, pies | 5.6:1 |
| `--banana` (acento) | `#FFD23F` | Botón primario, foco, palabra destacada, isotipo | 13.5:1 |
| `--banana-ink` | `#16140C` | Texto sobre banana | 12.8:1 sobre `#FFD23F` |
| `--banana-soft` | `rgb(255 210 63 / 0.12)` | Fondos de badge | — |
| `--leaf` (éxito) | `#4CD08A` | "Confirmado", "liquidado", checks | 9.9:1 |
| `--sky` (info) | `#7DB6FF` | Enlaces en docs, estados informativos | 9.3:1 |
| `--danger` | `#FF7A6B` | Errores | 7.7:1 |
| `--code-bg` | `#0A0B08` | Bloques de código | texto `#E8E4D6` 15.5:1 |

**Modo claro**: papel cálido (no blanco azulado).

| Token | Hex | Uso | Contraste sobre `bg` |
|---|---|---|---|
| `--bg` | `#FAF8F1` | Fondo | — |
| `--surface` | `#FFFFFF` | Tarjetas | — |
| `--surface-2` | `#F2EFE4` | Elevado/hover | — |
| `--surface-3` | `#E8E4D6` | Inputs | — |
| `--border` | `rgb(28 25 15 / 0.10)` | Bordes | — |
| `--text` | `#16140C` | Texto | 17.3:1 |
| `--muted` | `#57523F` | Secundario | 7.4:1 |
| `--subtle` | `#6B6652` | Metadatos | 5.4:1 |
| `--banana` | `#FFD23F` | **Solo rellenos** (botón, resaltado), nunca texto | 1.4:1 como superficie → requiere borde |
| `--banana-edge` | `#9A7400` | Borde de 1 px del botón banana y del foco | 4.1:1 (pasa 3:1 de elementos no textuales) |
| `--banana-text` | `#7A5A00` | Texto/enlaces "de marca" | 6.0:1 |
| `--leaf` | `#0B7340` | Éxito | 5.6:1 |
| `--sky` | `#1A5DB5` | Info/enlaces | 6.0:1 |
| `--danger` | `#B3261E` | Errores | 6.2:1 |
| `--code-bg` | `#16140C` | Código (oscuro también en modo claro, como Stripe docs) | — |

Reglas de color:
- Proporción aproximada por pantalla: **90 % neutros, 8 % banana, 2 % verde/rojo/azul de estado** (propuesta, inspirada en el uso de un solo color héroe de Mailchimp).
- Banana **nunca** como color de párrafo en modo claro.
- Nada de degradados arcoíris. Un único degradado permitido: halo radial banana al 8–10 % de opacidad detrás del visual del hero.
- Gráficas: banana para la serie principal, `--muted` para comparativas.

### 5.3 Tipografía (Google Fonts, disponibilidad verificada ✅)

| Rol | Fuente | Pesos | Por qué |
|---|---|---|---|
| Titulares y cuerpo | **Instrument Sans** (variable, con eje de ancho) | 400, 500, 600 | Grotesca neutra con carácter discreto; el eje de ancho permite titulares un poco condensados sin cambiar de familia. Cumple la recomendación de "grotesca neutra" para fintech. |
| Código, cifras, IDs, montos | **Geist Mono** | 400, 500 | Cifras tabulares y aspecto de herramienta de desarrollo (lo usa Vercel). |
| Acento opcional | **Instrument Serif** itálica | 400 | Máximo **una palabra por pantalla** (por ejemplo "tu propio *Mongli*"). Si se duda, no usarla. |

Escala (escritorio → móvil), interlineado y tracking:

| Estilo | Tamaño | Interlineado | Tracking | Peso |
|---|---|---|---|---|
| Display (solo H1) | 64 → 40 px | 1.02 | −0.03 em | 600 |
| H2 | 44 → 32 px | 1.08 | −0.02 em | 600 |
| H3 | 24 → 20 px | 1.25 | −0.01 em | 600 |
| Lead | 20 → 18 px | 1.5 | 0 | 400, color `--muted` |
| Cuerpo | 16 px | 1.6 | 0 | 400 |
| Pequeño | 14 px | 1.5 | 0 | 400/500 |
| Eyebrow | 12 px Geist Mono | 1.4 | +0.08 em, mayúsculas | 500, color `--subtle` (no banana) |
| Montos | Geist Mono, `font-variant-numeric: tabular-nums` | — | — | 500 |

Reglas: largo de línea de párrafo 60–72 caracteres; titulares máximo 2 líneas en escritorio; no más de 3 pesos tipográficos en una pantalla.

### 5.4 Densidad y espacio (reglas)

- Contenedor máximo **1200 px**, retícula de 12 columnas, márgenes 24 px en móvil.
- Separación entre secciones: **128 px** escritorio, **80 px** móvil. Dentro de la sección: titular → contenido 48 px.
- Máximo **3 tarjetas por fila** (el bento puede tener 1 grande + 2 chicas). Máximo **5 tarjetas** por sección.
- Cada tarjeta: un título (H3), una línea (máximo 2), un visual o una lista de máximo 3 viñetas. Sin párrafos largos dentro de tarjetas.
- Radios: 12 px tarjetas, 8 px botones e inputs, 999 px solo para badges.
- Bordes de 1 px en lugar de sombras grandes. Sombras solo en elementos flotantes (menús, toasts).
- **Presupuesto de movimiento por pantalla** (viewport): **1 efecto ambiental + 1 interacción**. Entradas con fade + 8 px de desplazamiento, 300 ms, una sola vez. Nada que rote en bucle cada pocos segundos fuera del hero.
- `prefers-reduced-motion`: sin bucles, sin parallax, el 3D se sustituye por la imagen fija.

### 5.5 Qué quitar o fusionar (concreto)

| Hoy | Acción |
|---|---|
| `AmbientBackground` (malla canvas + aurora + monedas CSS 3D en toda la página) | **Quitar** de todas las secciones. Sustituir por fondo liso + retícula de puntos muy tenue (opacidad 4–6 %) solo en el hero. |
| `HeroOrb` (orbe 3D) | **Reemplazar** por el único modelo 3D de marca (§5.7) o por una composición de producto (recibo de rampa). No ambos. |
| `EventStream` en bucle | Convertir en **una tarjeta estática** de 3 eventos con la marca de tiempo; animar solo al entrar. |
| `Marquee` | Cambiar a barra **estática** "Construido sobre" (5–6 nombres en texto o marcas monocromas permitidas). |
| `Playground` + `RampDemo` + `Architecture` | **Fusionar** en una sola sección "Cómo funciona" con 4 pasos y un bloque de código; el playground completo va a `/docs`. |
| `Facts` | Reducir a 3 cifras con fuente dentro de "Por qué Stellar" o de la sección de confianza. |
| `Comparison` (tabla contra Accesly y Pollar) | **Sacar de la home** a `/comparativa`. Las marcas grandes no comparan contra competidores con nombre en la portada (ninguna de las 11 revisadas lo hace); además envejece rápido. |
| `Roadmap` | Convertir en tira de **changelog** (3 entradas fechadas) + enlace a `/hoja-de-ruta`. |
| `Pricing` | Dejar un **teaser** de una línea ("Precios públicos en pesos") + enlace a `/precios`. |
| Colores oro/azul/menta en titulares | Un solo acento; quitar los `text-gold` y `text-accent` de palabras sueltas. |
| Bricolage Grotesque + IBM Plex Sans + JetBrains Mono | Instrument Sans + Geist Mono. |

### 5.6 Logo (propuesta)

**Logotipo = isotipo + nombre**, siempre juntos en la navegación (regla Mailchimp). El isotipo es geométrico, no un dibujo.

Dos rutas para bocetar:
- **Ruta A, "Mono-M" (recomendada)**: una cara de mono frontal construida con 3 círculos (cabeza + dos orejas) donde el contorno de la cara forma una **M**; los ojos son dos puntos. Dentro de un cuadro redondeado banana (radio 28 %), trazo `--banana-ink`. Debe leerse a 16 px (favicon) y en una sola tinta.
- **Ruta B, "Banana-M"**: dos bananas curvas espejadas forman la M; el punto de pago en tránsito queda en el centro. Más abstracta, más "fintech", menos reconocible como mono.

Reglas:
- Wordmark: **"Mongli"** en Instrument Sans 600, tracking −0.02 em. El sufijo **".mou" en `--subtle`** (no en acento) o se omite en la navegación, porque `.mou` no es un dominio real (ver PLAN §0).
- Versión inversa diseñada para fondo oscuro, no recolorear a mano.
- Espacio libre mínimo = altura de la oreja del mono alrededor del isotipo.
- Tamaños: favicon 16/32, app icon 180/512, OG 1200×630.
- El isotipo **no** guiña ni cambia de expresión; las expresiones son de la mascota.

### 5.7 La mascota con moderación

**Nombre sugerido**: "Mongli" (el mono). Personaje: mono capuchino o mono araña estilizado, **3D suave tipo arcilla mate** (como el Octocat 2.0 de GitHub, que su guía describe como más expresivo en 3D), paleta limitada: pelaje café `#5B4632`, cara crema `#F3E6CF`, banana `#FFD23F`. Sin colores fuera de la paleta.

Dónde **sí**:
| Lugar | Forma | Frecuencia |
|---|---|---|
| Hero | Un modelo 3D pequeño (mono sosteniendo una banana-moneda) o una banana 3D que gira lento al mover el mouse; carga diferida con imagen fija de póster | 1 vez |
| CTA final | Silueta grande de banana o del mono en `--banana-soft` como fondo | 1 vez |
| 404 | Mono buscando entre lianas: "Esta rama no existe" | página |
| Estados vacíos del dashboard/docs | Ilustración pequeña 2D de línea | 1 por vista |
| Éxito al crear llaves / primer pago en testnet | Mono celebrando, 1.5 s, una vez | evento |
| Loader | Banana (§5.9), no el mono | — |
| Stickers, redes, swag, eventos SCF | Libre | — |

Dónde **nunca** (regla de GitHub adaptada): precios, seguridad, KYC, cumplimiento, textos legales, mensajes de error con dinero, conciliaciones, correos de incidentes, documentación de referencia de la API.

Implementación 3D (propuesta): un solo `.glb` optimizado (meta < 300 KB con compresión Draco/Meshopt) cargado con `next/dynamic` y `ssr:false`, renderizado solo cuando el hero está en pantalla, con póster `.webp` como fallback y para `prefers-reduced-motion`. Si el modelo no está listo, usar la ilustración 2D: **mejor sin 3D que con un 3D genérico**.

### 5.8 Íconos propios

Familia de **12–16 íconos** en retícula de 24 px, trazo 1.5 px, puntas redondeadas, misma esquina que Lucide para convivir con él. Lucide se queda para la UI genérica (copiar, cerrar, flechas, menú).

| Concepto | Ícono propio | Idea |
|---|---|---|
| Rampas MXN ↔ USDC | **Liana** que une dos hojas | cruzar de un lado al otro |
| Wallets con passkey | **Coco** con cerradura en la parte superior | guarda lo valioso, cáscara dura |
| Pagos/USDC | **Banana-moneda** (banana dentro de un círculo) | la unidad de valor de la marca |
| Dispersiones/lotes | **Racimo** de 3 bananas | uno a muchos |
| Verificación (correo/teléfono/CLABE) | **Huella de mono** con check | identidad comprobada |
| KYC por niveles | Huella + 3 barras | niveles |
| Webhooks/eventos | **Oreja de mono** con ondas | "te avisamos" |
| Ledger de doble partida | **Palmera** con dos hojas simétricas | equilibrio, raíz |
| Conciliación | Dos bananas cruzadas en X | cuadra |
| Idempotencia | Banana con "×1" | nunca dos veces |
| Testnet | Hoja con matraz pequeño | pruebas |
| Estado del sistema | Hoja con pulso | salud |
| Mainnet | Árbol completo | producción |

Reglas: un ícono propio por tarjeta de producto, en `--banana` sobre `--banana-soft`; nunca dos íconos propios juntos. En docs y tablas, solo Lucide.

### 5.9 Loader con banana y estados de carga

- **Loader de página/acción larga** (> 600 ms): contorno SVG de banana de 24–48 px que se **dibuja** con `stroke-dasharray`/`stroke-dashoffset` en 1.2 s, *ease-in-out*, en bucle; al terminar, una pequeña rotación de 8°. Color `--banana`, trazo 2 px.
  ```css
  .banana-loader path { stroke-dasharray: 120; animation: draw 1.2s ease-in-out infinite; }
  @keyframes draw { from { stroke-dashoffset: 120 } to { stroke-dashoffset: 0 } }
  @media (prefers-reduced-motion: reduce) {
    .banana-loader path { animation: pulse 1.6s ease-in-out infinite; stroke-dasharray: none }
    @keyframes pulse { 50% { opacity: .45 } }
  }
  ```
- Accesible: `role="status"` y texto oculto "Cargando…".
- **Acciones cortas** (< 600 ms): sin loader; el botón cambia su texto ("Creando…") y se deshabilita.
- **Contenido**: *skeletons* en `--surface-2` con brillo muy sutil; no usar la banana dentro de tablas.
- **Pasos de una rampa** (cotización → fondeo → liquidación): barra de progreso con 4 nodos; el nodo activo es una banana pequeña, los completados un check `--leaf`.

### 5.10 Microinteracciones (pocas y útiles)

- Botón primario: banana, al hover sube 1 px y oscurece 6 %; al presionar baja 1 px. 150 ms.
- Copiar código: el ícono cambia a check `--leaf` 1.5 s + toast discreto.
- Foco: anillo de 2 px `--banana` (claro: `--banana-edge`) con 2 px de separación, siempre visible con teclado.
- Pestañas de lenguaje de código: indicador que se desliza (layout animation de Motion).
- Cifras: contador que sube **una sola vez** al entrar, en Geist Mono.
- Enlaces "Leer más →": la flecha se mueve 2 px.
- Tarjetas del bento: el visual interno se anima solo al hover (por ejemplo, el recibo pasa de "pendiente" a "liquidado").

### 5.11 Cómo mostrar código y API (estilo Stripe/Plaid/Modern Treasury)

- Bloque dividido: **petición a la izquierda, respuesta a la derecha** (en móvil, una arriba de la otra).
- Pestañas: cURL · Node · Python. Botón copiar. Numeración de líneas tenue. Una línea resaltada con `--banana-soft` (la cabecera `Idempotency-Key`, que es nuestro diferenciador).
- La respuesta muestra el **ciclo de vida real** del objeto: `status: "quote" → "funded" → "settled"` con un mini-stepper debajo.
- Etiqueta visible **"Simulado · testnet"** mientras no haya API pública (honestidad, ver PLAN).
- Un prompt copiable para agentes al estilo Clerk ("Agrega rampas MXN a mi app: mongli…/SKILL.md") **solo cuando exista ese archivo**.

---

## 6. Lista priorizada

### 6.1 Nueva landing (8 secciones, en este orden)

| # | Sección | Contenido | Notas |
|---|---|---|---|
| 1 | **Hero** | Eyebrow "Beta en testnet · Stellar". H1: "La infraestructura de pesos para tu app." Lead de 1 línea. Botones "Crear llaves de testnet" / "Leer la documentación". Visual: mono 3D con banana-moneda **o** tarjeta de recibo de rampa ($500 MXN → 27.13 USDC). | 1 efecto ambiental (halo + mono) |
| 2 | **Construido sobre** | Barra estática: Stellar · Soroban · SEP-10/12/24 · Passkeys (WebAuthn) · SPEI | Texto o marcas monocromas permitidas ⚠️ revisar lineamientos de cada marca |
| 3 | **Productos (bento de 5)** | Grande: Rampas MXN ↔ USDC. Chicas: Wallets con passkey, Cobros SPEI/CoDi, Verificación (correo, teléfono, CLABE, RFC, CURP), Webhooks y ledger | Íconos propios §5.8 |
| 4 | **Cómo funciona** | 4 pasos (Verifica → Crea wallet → Recibe pesos → Liquida en USDC) + un bloque de código petición/respuesta | Sustituye Playground, RampDemo y Architecture |
| 5 | **El dinero siempre cuadra** | 3 garantías: idempotencia obligatoria, ledger de doble partida, conciliación diaria banco ↔ ledger ↔ cadena; enlace a /seguridad | Sin mascota |
| 6 | **Por qué Stellar** | 3 cifras públicas con fuente y fecha | Sin mascota |
| 7 | **Lo nuevo** | 3 entradas de changelog fechadas + enlace a hoja de ruta; teaser de precios | — |
| 8 | **CTA final** | "Ten tu propio Mongli." + correo para beta | Banana grande de fondo |
| — | **Footer** | 5 columnas: Productos · Desarrolladores (Docs, API, Estado, Changelog, GitHub) · Empresa (Nosotros, Marca, Contacto) · Seguridad (Seguridad, Divulgación responsable) · Legal (Aviso de privacidad, Términos). Abajo: aviso "Mongli.mou está en beta en testnet y no opera dinero real", tema claro/oscuro, "Hecho en México" | Inspirado en Privy (Trust center, Brand) y Stripe (región) |

### 6.2 Páginas

| Prioridad | Página | Por qué | Referencia |
|---|---|---|---|
| **P0** | `/` (landing nueva) | Primera impresión | Stripe, Bridge, MT |
| **P0** | `/seguridad` | Las fintech serias tienen una página de confianza enlazada desde varios lugares | Privy (Trust center), guía Utsubo #12 |
| **P0** | `/docs` → quickstart + playground actual | El playground deja la home y vive aquí | docs.stripe.com |
| **P0** | 404 con mascota | Uso sano de la mascota, barato | GitHub |
| **P1** | `/productos/rampas` | Producto estrella; flujo SPEI → USDC con estados | Linear (página por flujo) |
| **P1** | `/productos/wallets` | Passkeys, sin frase semilla | Privy |
| **P1** | `/productos/verificacion` | Correo, teléfono, CLABE, RFC, CURP, KYC por niveles | Plaid (por caso de uso) |
| **P1** | `/precios` | Ya existe el contenido en `Pricing.tsx` | Vercel, Stripe |
| **P1** | `/estado` | Banner de estado general + componentes (API, Rampas, Webhooks, Horizon/RPC) + historial de incidentes; puede leer de un proveedor de status page | cloudflarestatus.com (banner, incidentes, mantenimiento, API pública) |
| **P1** | `/changelog` | Señal de proyecto vivo | Linear |
| **P2** | `/comparativa` | La tabla actual sale de la home | — |
| **P2** | `/hoja-de-ruta` | Roadmap actual + SCF | — |
| **P2** | `/marca` | Logo, colores, uso de la mascota (estas mismas reglas) | Privy, GitHub y Mailchimp publican brand guidelines |
| **P2** | `/legal/privacidad`, `/legal/terminos` | Obligatorio antes de recolectar correos (LFPDPPP en México) ⚠️ validar con abogado | — |

---

## 7. Lista de verificación antes de publicar

- [ ] Máximo 8 secciones en la home; cada una con un H2 y una acción.
- [ ] Un solo acento (banana); ninguna palabra pintada en otro color dentro de titulares.
- [ ] Mascota: máximo 1 aparición por viewport; ninguna en precios, seguridad, legal, errores.
- [ ] 1 efecto ambiental + 1 interacción por viewport; nada en bucle fuera del hero; `prefers-reduced-motion` respetado.
- [ ] Contrastes de §5.2 aplicados; foco visible con teclado.
- [ ] Logo legible a 16 px y en una tinta.
- [ ] Cifras con fuente y fecha; ningún logo de cliente ni testimonio inventado.
- [ ] "Beta en testnet" visible en hero, código y footer.
- [ ] Lighthouse móvil: el 3D no bloquea el LCP (póster primero).

---

## 8. Lo que no pudimos confirmar

- Los colores y fuentes exactos de Stripe (Söhne, `#533AFD`), Mailchimp (`#FFE01B`) y Duolingo (`#58CC02`) vienen de análisis de terceros, no de sus guías oficiales en texto.
- Diseño visual de Resend, Increase, Vercel y Clerk: sus páginas nos entregaron versiones en texto para agentes.
- La estructura de status.stripe.com (no terminó de cargar).
- Si Stellar, Etherfuse u otras marcas permiten mostrar su logo en "Construido sobre": hay que leer sus lineamientos o pedir permiso antes de usarlos.

---

## 9. Fuentes

- Stripe: https://stripe.com · https://docs.stripe.com
- Análisis de terceros sobre Stripe (⚠️): https://styles.refero.design/style/48e5de76-05d5-4c4e-a269-c7c245b291ec · https://fontalternatives.com/inspiration/stripe-sohne/ · https://anthonyhobday.com/sideprojects/attentiontodetail/stripe.html
- Linear: https://linear.app · https://linear.app/now/behind-the-latest-design-refresh · https://linear.app/blog/how-we-redesigned-the-linear-ui
- Vercel: https://vercel.com · https://vercel.com/geist/introduction
- Mercury: https://mercury.com
- Ramp: https://ramp.com
- Bridge: https://www.bridge.xyz
- Privy: https://www.privy.io
- Circle: https://www.circle.com
- Plaid: https://plaid.com
- Clerk: https://clerk.com
- Modern Treasury: https://www.moderntreasury.com
- Increase: https://increase.com
- Resend: https://resend.com
- Cloudflare Status: https://www.cloudflarestatus.com
- GitHub Brand: https://brand.github.com/graphic-elements/mascots · https://brand.github.com/graphic-elements/illustration · https://brand.github.com/foundations/typography
- Mailchimp: https://mailchimp.com/about/brand-assets/ · https://mailchimp.com/design/
- Duolingo (⚠️ terceros): https://www.canny-creative.com/brand-breakdown/brand/duolingo/ · https://www.creativebloq.com/news/feather-bold
- Evil Martians, 100 devtool landing pages: https://evilmartians.com/chronicles/we-studied-100-devtool-landing-pages-here-is-what-actually-works-in-2025
- Utsubo, señales de confianza fintech: https://www.utsubo.com/blog/fintech-website-trust-design-patterns
- Google Fonts (Instrument Sans, Instrument Serif, Geist Mono verificadas con la API de CSS el 4-dic-2026): https://fonts.google.com
