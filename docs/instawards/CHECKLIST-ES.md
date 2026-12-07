# Checklist del equipo: solicitud de Instawards (BAF × Stellar, cohorte de diciembre 2026)

> Actualizado el sábado 5 de diciembre de 2026, ~23:30 (hora de CDMX), después de la revisión adversarial y la reevaluación de jueces.
> **Fecha límite: lunes 7 de diciembre de 2026, 11:59 p.m., hora de la Ciudad de México.**
> Formulario: https://www.thebafnetwork.com/stellar/instawards/baf. **Nadie lo ha enviado; lo envía una persona del equipo.**
> **Todo lo que se pega en el formulario va en inglés.** Si algo llega en español o portugués, **BAF lo regresa y no lo puede mandar a la SDF**.
> Respuestas listas para copiar: [APPLICATION.md](APPLICATION.md). Documento a subir: [SOW.pdf](SOW.pdf). Presupuesto: [BUDGET.md](BUDGET.md). Evidencia con hashes: [EVIDENCE.md](EVIDENCE.md).

## 0. Estado real hoy (léanlo primero)

- **Instawards no tiene «primer lugar».** No es un concurso: cada solicitud se aprueba o se rechaza por sí sola. BAF revisa y **la SDF decide** (en 3 a 5 días hábiles). La meta es que la aprueben por USD 5,000, o por USD 3,600 con el plan reducido.
- **Lo técnico y los documentos ya están bien, pero PRODUCCIÓN ESTÁ VIEJA.** El sitio en vivo tiene liquidaciones reales en testnet (38 transacciones con hash al 5-dic, ver EVIDENCE.md §2). La solicitud describe el código actual, que **todavía no está desplegado**: hoy `bash docs/instawards/build/verify_live.sh` da **7 correctas y 14 fallas** contra producción (por ejemplo, `/en` todavía dice «For SCF reviewers»). Con el código actual en `next start` da 21/21. **Sin deploy (H10) la solicitud no coincide con el sitio.**
- **Hoy NO cumplimos todos los requisitos.** Hay bloqueos que **solo el equipo** puede resolver (tabla de abajo). Sin ellos no se puede enviar. Estimación interna, no oficial: con deploy, repo, wallet, datos y Chapter Lead nombrada con permiso, contestando con la verdad *We don't take part yet*: **25–35 %**; si además 3–5 desarrolladores de fuera hacen el quickstart, hay asistencia o demo en el capítulo y la cuenta del sandbox de Etherfuse existe: **40–55 %**.
- **Si la Chapter Lead recomienda esperar a enero, háganle caso.** La siguiente cohorte con participación real en el capítulo es mejor apuesta que una solicitud débil ahora.

### Bloqueos y acciones humanas

| # | Acción | Por qué | ¿Bloquea? | Hecho |
|---|---|---|---|---|
| H1 | **Contactar hoy a la Chapter Lead del capítulo México** (Fernanda Tello, Discord `feer_tello`, según la página oficial del capítulo: https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter). Mandarle `https://mongli-mou.vercel.app/en` y el SOW. Pedirle: permiso para nombrarla, su opinión de si conviene aplicar ahora o en enero, y un espacio para presentar la demo. Unirse al Discord y al Telegram del capítulo. | Las reglas oficiales exigen identificar al Chapter Lead que ayudó con la solicitud. Ella evalúa la participación. | **SÍ.** Sin su permiso no se escribe su nombre; sin nombre se incumple una regla oficial. | [ ] |
| H2 | **Participación en el capítulo:** contestar con la verdad (sección 4) y asistir o presentar en lo que haya antes del lunes. | Es requisito de elegibilidad. En 48 h no se llega a «activa». | **SÍ** (elegibilidad). | [ ] |
| H3 | **Repo público en GitHub desde una cuenta PERSONAL** (nunca la de una empresa). Antes: escanear secretos en todo el historial (sección 3). | El campo GitHub es obligatorio. Sin repo no se puede comprobar «Apache-2.0», CI ni el SDK. | **SÍ.** | [ ] |
| H4 | **Wallet G de mainnet del equipo**, activada con un poco de XLM (sección 2). | Campo obligatorio; ahí llega el pago en XLM. | **SÍ.** | [ ] |
| H5 | **Datos reales de cada miembro:** nombre legal, correo, Telegram y rol. Idealmente **2 personas o más**. Confirmar que todos son mayores de 18 años y no están en países o listas sancionadas. | Campos obligatorios. Las reglas del SCF (§1.2) piden un Representante y al menos 2 personas elegibles; no está claro si aplica a Instawards, así que **un equipo de una sola persona es un riesgo**. | **SÍ** (datos). El mínimo de 2 es riesgo. | [ ] |
| H6 | **3 a 5 desarrolladores de fuera** hacen el quickstart de `/en`, con su permiso y notas por escrito. | Permite contestar con verdad *Some informal conversations* y da evidencia de interés. | No, pero ayuda mucho. | [ ] |
| H7 | **Cuenta del sandbox de Etherfuse** (sección 9) y revisar `supported_assets` en Stellar (¿CETES o USDC?). | Convierte el mayor riesgo del Entregable 1 en un hecho comprobado. | No. | [ ] |
| H8 | **Video de 2 minutos** del flujo completo hasta stellar.expert, enlazado en *Other documents*. | Es lo que más ayuda a un revisor con prisa. | No. | [ ] |
| H9 | **Leer y aprobar el texto final** (inglés y honestidad, sección 6). Decidir 5,000 o 3,600. | El equipo firma los 7 consentimientos. La declaración de IA del SOW solo puede decir «the team has reviewed it» si es verdad. | **SÍ** (es la firma del equipo). | [ ] |
| H10 | **Commit y deploy** de los cambios del sitio (incluir los archivos nuevos sin rastrear: `src/lib/server/evidence.ts`, `src/app/api/v1/evidence/`, `src/app/api/v1/[...slug]/`, `src/app/en/quickstart.ts`, `src/app/evidencia/source.ts`, `src/app/reclamar/no-encontrado/`, `tests/hardening.test.ts`, `tests/review-fixes.test.ts`, `docs/instawards/build/verify_live.sh`). **Primero**, antes de H6. Después correr `bash docs/instawards/build/verify_live.sh` → debe dar 21/21. Luego **enviar** antes del lunes 23:59 de CDMX, sin autollenado. KYC después de la aprobación. | Si no se despliega lo que describe la solicitud, el revisor ve otra cosa en el sitio (hoy 14 fallas). | **SÍ.** | [ ] |

## 1. Datos que faltan (`[FILL IN: …]`)

Están en `APPLICATION.md`, `SOW.md`, `SOW.html` (y en `EVIDENCE.md` los del repo y el video). **No inventar ninguno.**

| Marcador | Dónde | Quién lo da |
|---|---|---|
| `[FILL IN: legal name]` | Formulario (equipo) y SOW §1 | Cada miembro (igual que en su identificación) |
| `[FILL IN: email]` | Formulario y SOW §1 | Contacto principal y cada miembro |
| `[FILL IN: Telegram]` | Formulario y SOW §1 | Cada miembro (`@usuario` público) |
| `[FILL IN: role]` | Formulario y SOW §1 | *Founder or CEO*, *Engineering / technical*, *Product / design*, *Business / growth* u *Other* |
| `[FILL IN: G… mainnet wallet]` | Formulario y SOW §1 | H4 |
| ~~`[FILL IN: GitHub repo URL]`~~ ✅ https://github.com/ALFA117/mongli-mou | Formulario, SOW §1, EVIDENCE.md | H3 |
| `[FILL IN: Chapter Lead name, only with their permission]` | Formulario y SOW §1 | H1 (solo con su permiso) |
| `[FILL IN: choose truthfully]` (3 veces) | Participación en el capítulo, ¿hablaron con usuarios?, dedicación | El equipo, con la guía de la sección 4 |
| `[FILL IN: 2-min video link]` / *Other documents* | Formulario y EVIDENCE.md | H8 (opcional; si no hay, dejar vacío) |
| `[FILL IN: date]` / `[FILL IN: event or call name]` | Aportes al capítulo (opcional) | Solo si de verdad presentaron algo |
| `[FILL IN: after a full human review, …]` | Final del SOW (declaración de IA) | H9: reemplazar por «The team has reviewed it and is responsible for its content.» solo si es cierto |

Comprobar al final: `grep -c "FILL IN" docs/instawards/SOW.html` debe dar **0** antes de generar el PDF que se sube.

## 2. Wallet Stellar del equipo en mainnet

El formulario pide la dirección **pública** (empieza con **G**, 56 caracteres). **Es mainnet, no testnet.**

1. Instalar una wallet no custodial: **Freighter** (https://www.freighter.app) o **LOBSTR** (https://lobstr.co).
2. Crear una cuenta **solo para el equipo**.
3. Frase de recuperación: escribirla **a mano en papel**, dos copias en lugares distintos. **Nunca** foto, nube, notas, correo, chat ni repo. Decidir por escrito quién la resguarda.
4. **Activarla:** una cuenta nueva no existe hasta que recibe al menos 1 XLM. Mandarle 2–5 XLM desde una cuenta propia o un exchange.
5. Comprobar: `https://stellar.expert/explorer/public/account/G...`, o `curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/stellar -H 'content-type: application/json' -d '{"address":"G...","network":"mainnet"}'` → `"exists":true`.
6. **No** usar una dirección de depósito de exchange (piden memo). **Nunca** pegar la llave secreta (empieza con **S**).

## 3. Repositorio público en GitHub (cuenta personal)

- [ ] Usar una cuenta **personal** de GitHub. **No** usar ninguna organización ni cuenta de empresa.
- [ ] **Escanear secretos en todo el historial** antes de subir (lo corre una persona del equipo): `gitleaks detect --source . --log-opts="--all"` o `trufflehog git file://. --only-verified`. Además: `git ls-files | grep -i env` solo debe mostrar `.env.example`.
- [ ] Si un secreto se subió alguna vez, **rotarlo** en Vercel o en el proveedor; borrarlo del repo no basta.
- [ ] Crear el repo público y subirlo. Abrir la URL en una ventana privada para confirmar que se ve sin iniciar sesión.
- [x] Pasar la URL para llenar `[FILL IN: GitHub repo URL]`, `REPO_URL` en `src/lib/site.ts` y la insignia de CI del README (hecho el 7-dic-2026: https://github.com/ALFA117/mongli-mou, público).
- [ ] **No publicar en npm.** El SOW dice que `@mongli/sdk` no está en npm y que el scope está por confirmar.

## 4. Capítulo Stellar México y opciones del formulario

Texto **exacto** de las opciones (copiado del HTML del formulario el 5-dic):

| Pregunta | Opciones | Qué contestar |
|---|---|---|
| *How does your team take part in your country's Ambassador chapter?* | *Actively: meetups, workshops, demos or collaboration* · *We have attended one or two events* · *We don't take part yet* | Hoy la verdad es **We don't take part yet**. *We have attended one or two events* solo si ya ocurrió antes de enviar. **Nunca** *Actively* sin que la Chapter Lead lo confirme. |
| *Chapter Lead or ambassador you have worked with* | Texto libre (opcional en el formulario, **obligatorio según las reglas**) | Nombre solo con permiso (H1). |
| *Are you building on Stellar?* | *Yes, we already build on Stellar* · *We are preparing to integrate it* · *Not yet* | **Yes, we already build on Stellar** (es verdad y se comprueba con los hashes). |
| *What stage is the project at?* | *Idea or prototype* · *MVP with test users* · *Live with users* | **Idea or prototype**. *MVP with test users* solo si personas de fuera usaron la beta y se puede mostrar (H6). **Nunca** *Live with users*. |
| *Have you talked to potential users or customers?* | *Yes, and we have evidence (interviews, demos, pilots)* · *Some informal conversations* · *Not yet* | *Some informal conversations* solo si pasó (H6); si no, **Not yet**. |
| *Have you received an Instaward before?* | *No, this would be the first* · *Yes, this would be the second* · *Yes, this would be the third* | **No, this would be the first**. |
| *Can your team dedicate itself to this sprint over the next 30 days?* | *Yes* · *Partially* · *No* | *Yes* solo si alguien puede dar ~125 h entre el 4-ene y el 2-feb; si no, *Partially*. |

Para unirse al capítulo: Discord de Stellar Developers (https://discord.com/invite/stellardev, canales de México y LATAM), eventos en Luma (https://luma.com/StarMakerLATAM) y el Telegram del capítulo que indique la Chapter Lead.

## 5. Llenar marcadores y regenerar el SOW

1. Editar `SOW.html` (y `SOW.md` para que coincidan) y reemplazar cada `[FILL IN: …]`. Si el equipo es de una persona, borrar el segundo miembro de la fila *Builder / Team Name*.
2. Regenerar `SOW.pdf` y `SOW.docx` (lo corre una persona del equipo; el entorno de Python queda fuera del proyecto):

```bash
python3 -m venv /tmp/sowvenv
/tmp/sowvenv/bin/pip install xhtml2pdf python-docx htmldocx
/tmp/sowvenv/bin/python -I docs/instawards/build/build_sow.py
```

El script avisa si quedan marcadores e imprime el tamaño (debe ser menor a 10 MB; hoy pesa ~144 KB).

3. Abrir el PDF y revisar: nombres, correo, wallet, repo, fechas (4-ene a 2-feb-2027) y monto iguales a los del formulario.
4. Si cambian la fecha de inicio al 14 de diciembre: cambiarla en SOW §1 y §5 y en BUDGET.md §4.
5. **Número de pruebas:** los documentos y `/en` dicen «330+ unit/API tests» (piso). El 6-dic el número exacto es **331** (EVIDENCE §3 lo dice con fecha) y 40 de base de datos. Si cambia, editar `TEST_COUNTS` en `src/lib/site.ts`, APPLICATION, SOW.md/html, BUDGET y EVIDENCE, y regenerar.

## 6. Revisar inglés y honestidad (domingo)

- [ ] Una persona del equipo lee **todo** APPLICATION.md y el SOW. El texto lo redactó una IA (Claude) a partir del código. La frase «The team has reviewed it…» solo entra si de verdad lo revisaron (H9).
- [ ] **Cada afirmación se puede comprobar en el sitio en vivo.** Antes de enviar, abrir: `/en`, `/evidencia`, `/estado`, `/desarrolladores/sdk`, `/.well-known/stellar.toml`, `/openapi.json` y 3 hashes de EVIDENCE.md en stellar.expert.
- [ ] **Webhooks:** los documentos ya dicen la verdad del código actual: los pagos y los saldos reclamables mandan eventos reales (eso ya está en producción desde 9e622e5) y la rampa manda `ramp.order.completed` real (**solo después del deploy, H10**). La consola manda eventos de ejemplo. El Entregable 1 (4) cobra los eventos que dispare Etherfuse con reintentos guardados, no lo que ya existe. Los documentos siguen sin dar cifras de topes a propósito.
- [ ] No decir nada que no exista: **no** hay usuarios externos, **no** hay Etherfuse conectado, **no** hay base de datos desplegada, **nada** corre en mainnet y `@mongli/sdk` **no** está en npm.
- [ ] Todo lo construido antes del sprint aparece como «not billed» (la SDF no paga trabajo ya hecho): pagos, claims, `/reclamar`, `@mongli/sdk`, `stellar.toml`, OpenAPI, `/evidencia`, esquema y pruebas.
- [ ] Ningún texto pasa el límite del formulario (tabla «Length check» al final de APPLICATION.md; el más justo es *Deliverable 1*: 1,899/2,000).

## 7. Enviar (lunes, con margen: antes de las 8:00 p.m.)

**Orden sugerido:**

1. Abrir el formulario en una ventana **sin autollenado** (o con el autollenado del navegador apagado). El formulario tiene un **campo oculto anti-spam llamado «Company»** (`hp_check`); si el navegador lo llena, la solicitud se puede descartar como spam. **No hay campo Company visible.**
2. **01 The project:** nombre, país (*Mexico*), *What are you building?*, sitio `https://mongli-mou.vercel.app/en`.
3. **02 The team:** contacto principal primero; luego «+ Add member» por cada persona.
4. **03 Fit:** opciones de la sección 4, con la verdad.
5. **04 SOW:** repo, wallet, monto (`5000` o `3600`), fecha (`2027-01-04`), subir **SOW.pdf**, *Other documents* (opcional), y pegar problema, entregables, evidencias, fuera de alcance, presupuesto y semanas desde APPLICATION.md (sin las líneas «Fill in» ni «Recommendation»).
6. *What comes after?*: **follow-on Instaward** y **SCF Build Award**. *Contributions to the chapter*: vacío salvo que sea verdad.
7. Marcar las **7 casillas** (el contador debe decir 7/7).
8. Revisar una vez más que todo esté en inglés y enviar. Captura de la confirmación.
9. Dudas: daniela@baf.network (lo escribe una persona del equipo).

## 8. Plan B: USD 3,600

Si la Chapter Lead o la SDF piden menos: **Entregables 1 + 3 = USD 3,600 (90 h)**, el Entregable 2 pasa al siguiente Instaward (BUDGET.md §6). Cambiar **a la vez** el monto, el campo de presupuesto, quitar el Entregable 2 del formulario y del SOW, y regenerar. También hay una variante de USD 5,000 donde el Entregable 2 es la conciliación de tres vías en lugar de passkeys.

## 9. Después de una aprobación

- **KYC de la SDF** antes de cualquier pago, por el enlace que manda la SDF (https://stellar.org/bd-kyc). Tener a la mano identificación vigente de quien recibe el pago y la dirección G.
- Pago en XLM al precio del día del pago (índice CF Benchmarks); el XLM sube y baja.
- Plan de pagos y revisiones durante el sprint, comunicados por la Chapter Lead.
- **Cuenta del sandbox de Etherfuse** (si no se hizo antes): https://sandbox.etherfuse.com/sign-up → organización de negocio → aprobar KYB simulado → API key `api_sand_…` guardada **solo** en `.env.local` y en Vercel, nunca en el repo. Revisar `supported_assets` en Stellar.

## 10. Riesgos y qué hacer

| Riesgo | Impacto | Qué hacemos |
|---|---|---|
| **Sin participación en el capítulo** | Requisito de elegibilidad; puede costar la aprobación | H1 y H2; contestar con la verdad; seguir el consejo de la Chapter Lead sobre ahora o enero |
| **Sin Chapter Lead nombrada** | Incumple una regla oficial | H1; solo con su permiso |
| **Equipo de una sola persona** | SCF §1.2 pide al menos 2 personas elegibles | Sumar a una segunda persona real si existe; nunca inventarla |
| **Sin repo público** | Campo obligatorio | H3 desde cuenta personal, con escaneo de secretos |
| Pedimos el máximo en etapa *Idea or prototype* | El monto depende del alcance y de qué tan listo está el proyecto | Plan B de USD 3,600 listo |
| Cobrar trabajo ya hecho | La SDF no lo paga | Todo lo existente está en «not billed»; los entregables son extensiones |
| Sandbox de Etherfuse: cuenta sin crear, tope de 500 MXN por cotización, CETES o USDC | Atrasa el Entregable 1 | H7; las metas cuentan entregas del activo que ofrezca el sandbox |
| Métricas que el equipo puede inflar | Un revisor puede dudar | Las metas separan lo del equipo de lo de usuarios externos (≥ 2 desarrolladores, ≥ 5 wallets de piloto) |
| Reinicio de testnet | Se borran los hashes de `/evidencia` | La foto con hashes está en EVIDENCE.md §2 |
| Abuso de la cuenta de testnet que paga, o alguien agota los límites | Se vacía, o los jueces ven `429` | Topes de 10 XLM / 10 USDC por movimiento, piso de 300 XLM (`503 treasury_low`) y Friendbot. Límites globales por hora y por instancia subidos a 150 movimientos y 80 liquidaciones para que unas pocas IPs no bloqueen a los jueces. Revisar `/estado` el día del envío |
| Vacaciones de diciembre | Atrasos | Sprint desde el 4 de enero (o el 14 de diciembre); contestar *Partially* si no se garantiza el tiempo |
| XLM volátil | El monto en pesos cambia | No está en el presupuesto |
| Regulación (LFPIORPI, SPPLD) | Solo aplica con dinero real | El sprint es 100 % testnet y está fuera de alcance |

## 11. Lo que este paquete NO hizo (a propósito)

- No envió el formulario, ni correos, ni mensajes.
- No creó la wallet, el repo, ni la cuenta de Etherfuse, ni publicó nada en npm.
- No hizo commit ni deploy.
- No inventó nombres, correos, usuarios, eventos, socios ni métricas. Los 38 hashes de EVIDENCE.md se sacaron con consultas GET de solo lectura a Horizon testnet y al sitio en vivo.

## 12. Verificación del sitio después del deploy

`docs/instawards/build/verify_live.sh` hace solo peticiones GET (no crea nada, no mueve fondos, no envía formularios) y revisa que el sitio diga lo mismo que la solicitud: `/en` para Instawards, 330+ pruebas, quickstart, SPEI simulado, `/api/v1/evidence`, 404/501 en JSON, `amountMxn`, `/reclamar/abc` → 404, sin marcador de repo, `openapi.json` con `/evidence`.

```bash
bash docs/instawards/build/verify_live.sh                        # producción: hoy 7/21, debe dar 21/21 tras el deploy
bash docs/instawards/build/verify_live.sh http://localhost:3019   # código local con next start
```
