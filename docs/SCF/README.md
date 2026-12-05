# Solicitud al Stellar Community Fund · índice

> Borradores del 4 de diciembre de 2026 para pedir **Instawards** por medio del capítulo Stellar México y, después, un **Build Award** en el Integration Track del SCF. Todo lo que se presenta como funcionando se comprobó ese día; lo demás dice «Simulado», «Planeado» o «(sin verificar)». Actualizados el 5-dic-2026 con el trabajo nuevo que está en el código pero **todavía no en producción** (wallets con passkey en testnet, llaves `sk_test` sin estado, webhooks de prueba firmados y retiro con cotización real y pago simulado) y con el conteo de pruebas de ese día (127/127 en el último commit, 174/174 con la rampa de prueba, y 40/40).
>
> **Antes de enviar cualquier documento:** una persona del equipo lo lee, lo corrige y llena los `[CAMPOS]`. La declaración de uso de IA (`04`) explica por qué.

| Documento | Para qué sirve |
|---|---|
| [01-resumen.md](01-resumen.md) | Problema, solución, por qué Stellar, qué funciona hoy (con enlaces y evidencia) y qué es simulado |
| [02-arquitectura-tecnica.md](02-arquitectura-tecnica.md) | Componentes, diagramas Mermaid (general y flujo de la rampa), piezas de Stellar usadas y planeadas, seguridad |
| [03-entregables-y-tramos.md](03-entregables-y-tramos.md) | Reglas del SCF verificadas, sprints de 30 días con criterios de aceptación, tramos del Build Award, métrica on-chain y presupuesto estimado |
| [04-uso-de-ia.md](04-uso-de-ia.md) | Declaración de uso de IA (código, investigación, diseño, imágenes con FLUX.2 [klein] 4B en local) y qué revisa el equipo humano |
| [05-guion-video-demo.md](05-guion-video-demo.md) | Guion de 2 min 30 s, toma por toma, que solo muestra cosas reales y dice qué es simulado |

Relacionado:

- Borrador del aviso de privacidad (no publicar sin abogado): [../AVISO-PRIVACIDAD-BORRADOR.md](../AVISO-PRIVACIDAD-BORRADOR.md)
- Política de divulgación: https://mongli-mou.vercel.app/seguridad#divulgacion · archivo `public/.well-known/security.txt` (RFC 9116)
- Plan maestro: [../PLAN.md](../PLAN.md) · Investigación del SCF: [../investigacion/04-scf-instawards.md](../investigacion/04-scf-instawards.md) · Base de datos: [../BASE-DE-DATOS.md](../BASE-DE-DATOS.md)

## Fuentes oficiales consultadas el 4-dic-2026

- Portada del SCF (Instawards, Build hasta US$150K en XLM, Grow): https://communityfund.stellar.org/
- Rondas: https://communityfund.stellar.org/awards (última listada: #46, *Panel Review*, cierre 9-nov-2026; #47 sin fecha)
- Instawards y sus reglas: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards · https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules
- Build Award: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award
- Presupuesto y entregables: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/budget-and-deliverable-guidelines
- Criterios de envío: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/submission-criteria
- Integration Track y su lista: https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track · https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track/integration-list
- Open Track (declaración de IA y video del equipo): https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/open-track
- Capítulo México (Chapter Lead, formulario, Discord, Telegram, Luma): https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter
- Instawards en el Ambassador Program: https://stellar.gitbook.io/ambassador-program/get-involved/instawards

## Lo que no pudimos confirmar

- Si México tiene condición de jurisdicción (por ejemplo, solo testnet). El SCF lo avisa después del Interest Form.
- La fecha de la ronda SCF #47.
- Los «tiers» exactos de Instawards (las reglas mencionan tiers pero no los publican; se definen con el Chapter Lead).
- Si el presupuesto de infraestructura (RPC, hospedaje) cuenta como costo de desarrollo.
- Los Instawards mexicanos aprobados en 2026 (MicoPay, TIFS, Seyf y otros) vienen de la investigación del 4-dic-2026 (`docs/investigacion/04-scf-instawards.md` §2.6); no se volvieron a revisar hoy.
