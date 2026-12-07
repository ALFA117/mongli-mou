# 04 · Declaración de uso de inteligencia artificial

> 4 de diciembre de 2026. El Open Track del SCF pide «divulgación completa del uso de artefactos generados o asistidos por IA (docs, código, etc.)» ([Open Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track), consultado el 4-dic-2026). El Integration Track no lo exige en su página, pero lo declaramos igual: la investigación del SCF menciona la documentación generada con IA sin revisión como causa frecuente de votos «No» (`docs/investigacion/04-scf-instawards.md` §3.6).
>
> **Antes de enviar:** una persona del equipo tiene que leer, corregir y firmar esta declaración y los demás documentos de `docs/SCF/`. Este texto también lo redactó una IA.

## 1. Resumen

Mongli.mou se construyó con ayuda intensiva de IA. Lo decimos sin rodeos porque cualquier revisor lo puede ver en el historial de git: **6 de los 7 commits** del repositorio (todos menos el inicial de Create Next App) llevan la línea `Co-Authored-By: Claude` (asistente de programación de Anthropic, usado con Claude Code). La IA no decide qué se publica: cada cambio lo pide, lo revisa y lo integra una persona.

## 2. Qué hizo la IA, por área

| Área | Herramienta | Qué produjo | Qué hace la persona |
|---|---|---|---|
| **Código de la app y la API** (`src/`) | Claude (Anthropic) vía Claude Code | La mayor parte del código: rutas `/api/v1`, validadores, widget de rampa (depósito y retiro), wallet de testnet, wallets con passkey, llaves de prueba, webhooks firmados de prueba, páginas y componentes | Define el alcance, prueba en el navegador y en el celular, decide qué se publica y hace los commits |
| **Esquema de base de datos y pruebas** (`supabase/migrations/`, `scripts/test-db.mjs`, `tests/`) | Claude | Migración SQL, 40 pruebas de base y 127 pruebas de validadores, API, llaves de prueba, webhooks y retiro (5-dic-2026; 174 con la rampa de prueba), incluida una ronda de QA adversarial | Corre las pruebas; revisa las reglas de negocio (topes KYC, estados) |
| **Investigación** (`docs/investigacion/01–12`, `docs/PLAN.md`) | Claude con búsqueda web y consultas en vivo a APIs públicas | Reportes con fuentes, fechas y marcas de «sin confirmar» | Corrige nombres dictados, valida conclusiones y decide la ruta |
| **Diseño y marca** | Claude | Sistema visual, isotipo de mono en SVG, cabeza 3D en Three.js hecha con primitivas | Elige la dirección (mono y banana), aprueba o rechaza cada propuesta |
| **Imágenes de la mascota** (`public/brand/*.webp`) | **FLUX.2 [klein] 4B** de Black Forest Labs, corrido **en local** en una Mac con `mflux` (cuantizado a 4 bits, 4 pasos). Script: `arte/gen_monos.sh` | 6 poses de la mascota; el recorte del fondo lo hizo un script | Descartó dos imágenes (una tenía un logo ajeno en una laptop y otra no se pudo recortar limpio) |
| **Selva del recorrido** (`public/cine/v3/`) | **FLUX.2 [klein] 4B** en local (`mflux`): una portada y 14 cuadros encajados, cada uno hecho desde el centro del anterior (img2img con el borde fijo), para que la cámara entre a la misma selva sin cortes. Profundidad con **Depth Anything V2 Small**, también en local. Script: `arte/cine3/cadena.py` | Las 15 imágenes y sus mapas de profundidad; el motor WebGL (código, Claude) hace el zoom continuo | Pidió el efecto («como un video metiéndose a la selva»), eligió la portada entre 3 candidatas y revisa que las uniones no se noten |
| **Documentos de la solicitud** (`docs/SCF/`) y borrador del aviso de privacidad | Claude | Primer borrador de cada documento | **Pendiente:** lectura y corrección humana antes de enviar |

**Licencia del modelo de imágenes:** FLUX.2 [klein] 4B se publica con licencia Apache-2.0 según su ficha oficial en Hugging Face (https://huggingface.co/black-forest-labs/FLUX.2-klein-4B, consultada el 4-dic-2026). Las versiones 9B tienen otra licencia no comercial; no las usamos. Depth Anything V2 **Small** (profundidad del recorrido) se publica con Apache-2.0; las versiones Base y Large no son comerciales y no las usamos (**pendiente:** confirmar en su ficha antes de enviar).

## 3. Qué revisa el equipo humano (y cómo se comprueba)

| Revisión | Cómo se comprueba |
|---|---|
| Que todo lo que se dice «en vivo» funcione | Llamadas reales a https://mongli-mou.vercel.app/api/v1/* antes de cada entrega (evidencia en `01-resumen.md`) |
| Que las pruebas pasen | `pnpm exec tsx --test tests/*.test.ts` (61/61 el 4-dic-2026; 127/127 y después 174/174 el 5-dic-2026, con la rampa de prueba) y `node scripts/test-db.mjs` (40/40); en CI desde el Instaward 1 |
| Que lo simulado diga «Simulado», «Testnet» o «En construcción» | Recorrido manual del sitio en celular y escritorio |
| Que la mascota no aparezca junto a montos, CLABE, llaves, seguridad o errores con dinero | Regla de marca; revisión visual en cada página |
| Que no se filtren secretos | Ningún archivo versionado contiene llaves secretas de Stellar, tokens JWT ni archivos `.env` (búsqueda con `git grep` el 4-dic-2026); las variables van en Vercel o Supabase |
| Datos regulatorios y legales | **No los valida la IA ni el equipo:** requieren abogado fintech antes de mainnet |

## 4. Límites que reconocemos

- **La revisión humana no sustituye una auditoría.** No hay auditoría externa del código ni de la base de datos.
- **No hay contratos Soroban propios.** No tenemos experiencia comprobable en Rust/Soroban dentro de este repositorio; por eso el plan usa contratos de OpenZeppelin y herramientas del SDF.
- **La investigación con IA puede equivocarse.** Cada dato importante tiene su fuente y fecha; lo que no se pudo confirmar dice «sin verificar».
- **Los textos regulatorios** (`docs/AVISO-PRIVACIDAD-BORRADOR.md`, sección de regulación de `/seguridad`) son borradores para un abogado, no asesoría legal.

## 5. Compromiso

En cada entrega del SCF seguiremos marcando en el commit qué partes salieron de la IA (`Co-Authored-By`), corriendo las pruebas antes de publicar y declarando aquí cualquier herramienta nueva.

Firma: [NOMBRE DEL RESPONSABLE] · [FECHA DE REVISIÓN HUMANA]
