# 03 · Entregables, tramos y presupuesto

> 4 de diciembre de 2026. **Todo el presupuesto es una estimación** para discutir con el Chapter Lead y con el SCF; no es una cotización cerrada.
> Las fechas son tentativas: los Instawards dependen de que el capítulo Stellar México abra el sprint, y **la ronda SCF #47 no tiene fecha publicada** (https://communityfund.stellar.org/awards, consultado el 4-dic-2026: la última listada es #46, en *Panel Review*, con cierre el 9-nov-2026).

## 0. Reglas del SCF que dan forma a este plan (verificadas el 4-dic-2026)

| Regla | Fuente |
|---|---|
| Instawards: solo a través de un capítulo del Ambassador Program; participación activa («más que unirse a un Discord o ir a un evento»); alcance de **30 días o menos**; respuesta típica en **3–5 días hábiles**; primer award de **US$1,000–5,000** pagado en XLM; tope acumulado de **US$15,000** o hasta 2 follow-ons, que no son automáticos; KYC del SDF antes de cualquier pago | [Instawards, Official Rules](https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules) |
| Build Award: hasta **US$150,000 en XLM**; tracks Open, Integration y RFP; 3–6 meses | [Build Award](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award) |
| Pagos **10 % al aceptar, 20 % MVP, 30 % testnet, 40 % mainnet**; cada tramo con costo por entregable y forma de verificarlo; nada de criterios vagos como «pruebas completas» | [Budget & Deliverable Guidelines](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/budget-and-deliverable-guidelines) |
| Cada tramo se entrega **dentro de 90 días naturales** del pago anterior; sin aviso a communityfund@stellar.org se pierde el resto | Misma página |
| El presupuesto **no** paga auditorías, marketing, bounties, gastos legales, constitución de empresa ni trabajo ya hecho. En Integration, hasta **1/3** puede ir a pruebas con usuarios en los tramos 2 y 3, como línea separada | Misma página e [Integration Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track) |
| Tramo 2: **modelo de amenazas y plan de monitoreo** obligatorios. Integration: el tramo 3 se libera contra una **métrica on-chain** «modesta y creíble» ratificada por el panel, con la huella on-chain registrada al recibir el award | [Submission Criteria](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/submission-criteria) |
| Integration Track: chico US$25–50K, mediano US$50–100K, grande US$100–150K | [Integration Track](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award/integration-track) |
| Algunas jurisdicciones pueden quedar limitadas, por ejemplo **solo a testnet**; el SCF avisa después del Interest Form. **No sabemos si aplica a México (sin verificar)** | [Build Award](https://stellar.gitbook.io/scf-handbook/scf-awards/build-award) |

## 1. Supuestos del presupuesto

- **Tarifa de referencia:** US$40 por hora en los Instawards y US$45 por hora en el Build Award (desarrollo; hipótesis para un equipo pequeño en México, por confirmar con [EQUIPO]).
- **Horas estimadas con margen del 20 %** sobre el cálculo directo.
- **No incluye:** gastos legales, constitución de la empresa, auditoría (Audit Bank), marketing ni el trabajo ya hecho (sitio, API actual y esquema de base). El SCF no los paga.
- **Pago en XLM:** se convierte a USDC al recibirlo; la volatilidad no se cubre en el presupuesto.
- Los servicios de testnet (Etherfuse sandbox, Horizon, RPC público, Friendbot) son gratis. Supabase y Vercel arrancan en planes gratuitos.

## 2. Antes de pedir dinero (sin fondos, 7–20 de diciembre de 2026)

| Entregable | Criterio de aceptación |
|---|---|
| Unirse al capítulo Stellar México (formulario de ClickUp, Discord `#mexico` y `#latam`, Telegram StarMaker, eventos en Luma) y asistir a sus sesiones | Constancia de asistencia o mensaje en el canal; el Chapter Lead nos conoce |
| Enviar el Interest Form del SCF desde https://communityfund.stellar.org/ marcando Integration Track | Correo de confirmación del SCF |
| Preguntar al SCF si México tiene condición de jurisdicción | Respuesta escrita |

## 3. Instaward 1 · «Rampa MXN → USDC con el sandbox de Etherfuse» (30 días)

**Fechas tentativas:** 4 de enero al 2 de febrero de 2027. **Monto estimado: US$4,000** (100 h × US$40).

| # | Entregable | Criterio de aceptación (verificable por un revisor) | Horas |
|---|---|---|---|
| 1 | Repositorio público con licencia (Apache-2.0 o MIT) y CI | GitHub Actions corre `pnpm exec tsx --test tests/*.test.ts` y `node scripts/test-db.mjs` en cada push; insignia en verde en el README | 6 |
| 2 | Base de datos desplegada | `0001_mongli_core.sql` aplicada en un proyecto de Supabase; la API se conecta con el rol `mongli_api` (sin `service_role`); las 40 pruebas pasan también contra ese Postgres | 14 |
| 3 | Llaves de API de prueba | `mm_test_…` se guardan solo como prefijo + sha256; sin llave la API responde 401 con `{error:{code,message}}` | 10 |
| 4 | `POST /api/v1/ramps/orders` y `GET /api/v1/ramps/orders/{id}` sobre Etherfuse API v2 en sandbox | Una orden de 100–500 MXN (tope del sandbox: 500 MXN por cotización) llega a `completed` con un hash visible en `stellar.expert/explorer/testnet`; repetir con la misma `Idempotency-Key` devuelve la misma orden; otra llave con otro cuerpo devuelve 422 | 32 |
| 5 | Webhook entrante de Etherfuse | Firma HMAC verificada; firma inválida → 401; el mismo aviso dos veces no crea un segundo asiento; antes de cambiar de estado se confirma con un GET a Etherfuse | 12 |
| 6 | Webhook saliente firmado (Standard Webhooks) | Evento `ramp_order.completed` con encabezados `webhook-id`, `webhook-timestamp` y `webhook-signature`; ejemplo de verificación en Node en la documentación | 12 |
| 7 | Ledger de cada orden | Cada orden completada deja asientos que suman cero por activo; consulta `GET /api/v1/ledger/entries?order={id}`; 0 descuadres en todas las órdenes del sprint | 8 |
| 8 | Widget `/rampas` conectado al sandbox y video | La etiqueta cambia de «Simulado» a «Sandbox de Etherfuse · testnet»; video de 2 min con el flujo completo (guion en `05-guion-video-demo.md`) | 6 |

**Criterio de éxito del sprint:** al menos **2 desarrolladores externos del capítulo** completan una orden en testnet siguiendo el quickstart, y los hashes quedan listados en el reporte de cierre.

**Avance ya hecho (5-dic-2026, en código y sin desplegar; el SCF no paga trabajo ya hecho, así que hay que revisar las horas de los entregables 3 y 6 antes de enviar):**

- **Entregable 3:** ya existen llaves de prueba `sk_test_…`/`pk_test_…` **sin estado** (firmadas con HMAC, vencen a los 30 días) y `GET /api/v1/me` responde 401 con `{error:{code,message}}` sin llave. Falta lo que pide el criterio: guardarlas en la base como prefijo + sha256 (con revocación) y decidir el prefijo final (`mm_test_` en este plan, `sk_test_` en el código).
- **Entregable 6:** ya se firman eventos **de ejemplo** con Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`, hasta 3 intentos y protección SSRF) desde `/consola`. Falta mandarlos con órdenes reales y unificar el nombre del evento (`ramp_order.completed` en este plan, `ramp.order.completed` en el código).
- **Fuera del sprint, pero ya hecho:** retiro USDC/XLM → MXN con cotización real y pago simulado, y wallets con passkey en testnet (smart account de OpenZeppelin, comisión pagada por una cuenta de prueba del navegador). Pruebas: 94/94 en `tests/` y 40/40 en la base.

## 4. Instaward 2 · «KYC por niveles, conciliación y modelo de amenazas» (30 días, follow-on)

**Fechas tentativas:** 15 de febrero al 16 de marzo de 2027. **Monto estimado: US$4,400** (110 h × US$40). Requiere cerrar el Instaward 1 y la validación del Chapter Lead.

| # | Entregable | Criterio de aceptación | Horas |
|---|---|---|---|
| 1 | KYC por niveles 0–2 con el KYC del sandbox de Etherfuse | Un cliente nivel 0 que intenta una orden recibe 422 `kyc_limit_exceeded` (regla ya impuesta en la base); el nivel sube solo con el resultado del proveedor | 22 |
| 2 | Conciliación diaria de tres vías (órdenes de Etherfuse ↔ ledger ↔ Horizon testnet) | Reporte diario en `GET /api/v1/reconciliation/reports`; cuentas puente (`clearing:*`) en cero; cada diferencia sale como excepción con su orden | 26 |
| 3 | Modelo de amenazas STRIDE y plan de monitoreo on-chain | Documentos en `docs/` siguiendo la guía de threat modeling y la plantilla de monitoreo de developers.stellar.org; cada amenaza con su mitigación o un pendiente con fecha | 18 |
| 4 | Stellar Wallets Kit en el widget | Un usuario conecta una wallet externa en testnet y la orden se entrega a esa dirección | 10 |
| 5 | SDK de TypeScript mínimo | Paquete publicado en npm (nombre por confirmar) con `quote`, `createRampOrder`, `getRampOrder` y `verifyWebhook`; ejemplo que corre en < 15 min | 24 |
| 6 | Reporte de cierre | Métricas del sprint: órdenes, tiempos, errores y excepciones de conciliación | 10 |

## 5. Build Award · Integration Track, rango mediano (después de los Instawards)

**Monto estimado: US$51,000** (ver §6). Integraciones de la Integration List: **Etherfuse**, **Anchor Platform** y **Stellar Wallets Kit**; smart accounts con passkey con las herramientas de OpenZeppelin y del SDF. Fechas: dependen de la invitación a una ronda de 2027.

| Tramo | % | Plazo | Entregables | Criterio de aceptación | Horas |
|---|---|---|---|---|---|
| 0 | 10 % | Al aceptar | — | — | — |
| 1 · MVP | 20 % | ≤ 90 días | Off-ramp USDC → MXN en sandbox; wallets con passkey en testnet (Smart Account Kit + OZ `stellar-accounts`) con comisiones patrocinadas (OZ Channels testnet); dashboard mínimo (órdenes, entregas de webhooks, llaves) | Una wallet nueva con passkey recibe USDC de una on-ramp y hace una off-ramp sin tener XLM; hashes en stellar.expert | 300 |
| 2 · Testnet | 30 % | ≤ 90 días | Anchor Platform con SEP-1, SEP-10, SEP-12, SEP-24 y SEP-38 en testnet; webhooks salientes con reintentos de ~3 días y reenvío; STRIDE y monitoreo actualizados; pruebas con usuarios | Una wallet externa del ecosistema deposita MXN vía SEP-24 en testnet; `stellar.toml` publicado; informe de pruebas con al menos 5 usuarios | 380 |
| 3 · Mainnet | 40 % | ≤ 90 días | Despliegue en mainnet con Etherfuse en producción, dos proveedores de RPC con failover, documentación pública y monitoreo | Primera orden real en mainnet; métrica on-chain comprometida (abajo); 0 descuadres en la conciliación | 300 |

**Métrica on-chain propuesta para el tramo 3 (hipótesis, la ratifica el panel):** US$25,000 de volumen acumulado de rampas liquidadas en mainnet durante 60 días, desde al menos 30 cuentas de usuarios finales distintas, medido sobre las cuentas operadas por la app y las cuentas patrocinadas registradas al recibir el award. Sin volumen propio, *wash* ni incentivos atados a operar.

**Condiciones para el tramo 3 que el presupuesto no paga:** empresa constituida, KYB con Etherfuse, opinión de un abogado fintech (actividad vulnerable, LFPIORPI art. 17 fr. XVI) y aviso de privacidad revisado. Si el SCF nos limita a testnet, el tramo 3 se redefine con ellos.

## 6. Presupuesto estimado

| Concepto | Cálculo | Monto (USD) |
|---|---|---|
| Instaward 1 | 100 h × 40 | 4,000 |
| Instaward 2 | 110 h × 40 | 4,400 |
| **Total Instawards** | (tope del programa: 15,000) | **8,400** |
| Build · tramo 1 (MVP) | 300 h × 45 | 13,500 |
| Build · tramo 2 (testnet) | 380 h × 45 | 17,100 |
| Build · tramo 3 (mainnet) | 300 h × 45 | 13,500 |
| Build · pruebas con usuarios (tramos 2–3, línea separada) | sesiones de prueba y piloto con 5–10 comercios o apps; muy por debajo de 1/3 | 4,500 |
| Build · infraestructura de 6 meses (RPC de mainnet, Supabase, Vercel) | estimación; **(sin verificar)** que el SCF la acepte como costo de desarrollo | 2,400 |
| **Total Build Award** | rango mediano del Integration Track (50–100K) | **51,000** |

Por qué es conservador: el promedio de los Build Awards de 2025 fue de unos US$93,000 (`docs/investigacion/04-scf-instawards.md`) y premios parecidos de 2026 fueron de US$75,000 (Bando, #42), US$96,800 (VANK Anchor, #43) y US$100,000 (Minisend, #45), según los recaps oficiales resumidos en esa investigación. Pedimos menos porque reutilizamos Etherfuse, Anchor Platform y las cuentas de OpenZeppelin en lugar de escribir contratos propios, y porque el esquema de base ya está hecho (no se cobra).

## 7. Riesgos del plan

| Riesgo | Qué hacemos |
|---|---|
| El sandbox de Etherfuse cambia o cae | Mantener el modo simulado como respaldo, con su etiqueta; avisar en el reporte del sprint |
| La API v1 de Etherfuse se apaga el 17-ene-2027 | Integrar solo la v2 |
| Los Instawards no se aprueban o tardan | El Instaward 1 se puede hacer sin fondos; el Build Award no depende de ellos |
| El SCF limita México a testnet | Redefinir el tramo 3 con el SCF antes de enviar |
| Retraso de más de 90 días | Avisar a communityfund@stellar.org antes de que venza |
| Falta experiencia comprobable en Rust/Soroban | No prometemos contratos propios; usamos los de OpenZeppelin y lo decimos |
