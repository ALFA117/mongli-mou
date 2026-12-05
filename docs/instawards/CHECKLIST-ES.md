# Checklist del equipo: solicitud de Instawards (BAF × Stellar, cohorte de diciembre 2026)

> Preparado el sábado 5 de diciembre de 2026.
> **Fecha límite: lunes 7 de diciembre de 2026, 11:59 p.m., hora de la Ciudad de México.**
> Formulario: https://www.thebafnetwork.com/stellar/instawards/baf (**nadie lo ha enviado; lo envía una persona del equipo**).
> **Todo lo que se pega en el formulario va en inglés.** Si va en español, la SDF lo regresa sin revisarlo.
> Respuestas listas para copiar: [APPLICATION.md](APPLICATION.md). Documento a subir: [SOW.pdf](SOW.pdf). Presupuesto: [BUDGET.md](BUDGET.md). Evidencia: [EVIDENCE.md](EVIDENCE.md).

## Resumen de lo que pedimos

- **USD 5,000** (se pagan en XLM) por un sprint de **30 días: del 4 de enero al 2 de febrero de 2027**.
- **Entregable 1 (USD 2,200):** rampa MXN → Stellar de punta a punta en testnet con el sandbox de Etherfuse v2, a través de nuestra API. Meta: 20 órdenes completadas con hash en stellar.expert y 2 desarrolladores de fuera.
- **Entregable 2 (USD 1,400):** wallets con passkey con comisiones patrocinadas, empaquetadas como SDK open source. Meta: 30 wallets en testnet.
- **Entregable 3 (USD 1,400):** base de datos en producción (ledger de doble partida), página pública de evidencia, historial de uptime y piloto con 5 usuarios de prueba.
- Las cuentas cuadran: 2,200 + 1,400 + 1,400 = 5,000 (125 h × USD 40, estimación).

## 1. Antes de todo (sábado)

- [ ] **Elegir al contacto principal.** Es la primera persona del equipo en el formulario. Recomendación: quien vaya a pasar el KYC de la SDF y vaya a recibir el pago. Necesita un correo que lea a diario y un usuario público de Telegram (`@usuario`, no número).
- [ ] **Juntar los datos de cada miembro:** nombre completo (igual que en su identificación oficial), correo, `@usuario` de Telegram y rol (*Founder or CEO*, *Engineering / technical*, *Product / design*, *Business / growth* u *Other*).
- [ ] **Decidir si hay empresa.** Si el formulario muestra el campo *Company* y no hay empresa constituida, se escribe que es un equipo independiente (ya viene así en APPLICATION.md). No inventar una razón social.
- [ ] **Confirmar elegibilidad básica:** un solo proyecto por equipo, enviado con el correo del contacto principal; el equipo es de uno de los 6 países (Argentina, Bolivia, Colombia, Costa Rica, México o Perú); quien recibirá el pago es mayor de 18 años y puede pasar el KYC de la SDF.
- [ ] **Confirmar quién puede dedicar unas 125 horas** entre el 4 de enero y el 2 de febrero (≈ 30 h por semana). Si nadie puede, contestar *Partially* en la pregunta de dedicación, no *Yes*.

## 2. Wallet Stellar del equipo en mainnet (sábado o domingo)

El formulario pide la dirección **pública** de la wallet del equipo (empieza con **G** y tiene 56 caracteres). Ahí la SDF manda el pago en XLM. **Es mainnet (red pública), no testnet.**

1. Instalar una wallet no custodial:
   - **Freighter** (extensión de navegador, la mantiene la Stellar Development Foundation): https://www.freighter.app
   - o **LOBSTR** (app para celular y web): https://lobstr.co
2. Crear una cuenta nueva **solo para el equipo** (no usar la wallet personal de nadie si se puede evitar).
3. **Frase de recuperación (12 o 24 palabras):**
   - Escribirla **a mano en papel**, en dos copias, guardadas en lugares distintos y seguros.
   - **Nunca** tomarle foto, ni guardarla en la nube, notas del celular, correo, WhatsApp, Telegram, Slack ni en el repo.
   - Decidir por escrito quién del equipo la resguarda.
4. **Activar la cuenta en mainnet:** una cuenta nueva no existe en la red hasta que recibe al menos 1 XLM (reserva mínima). Enviarle unos pocos XLM (por ejemplo 2–5 XLM) desde una cuenta propia o desde un exchange donde alguien del equipo ya tenga XLM. Sin activar, un pago normal a esa dirección puede fallar.
5. Copiar la dirección **G…** (pública) y comprobar que existe:
   - En el explorador: `https://stellar.expert/explorer/public/account/G...`
   - O con nuestra API: `curl -s -X POST https://mongli-mou.vercel.app/api/v1/verify/stellar -H 'content-type: application/json' -d '{"address":"G...","network":"mainnet"}'` → debe decir `"valid":true,"exists":true`.
6. **No usar** una dirección de depósito de un exchange (Bitso, Binance, etc.): esas piden *memo* y el pago se puede perder.
7. **Nunca** pegar en ningún lado la llave secreta (empieza con **S**). Si alguien la pega por error, crear otra wallet.
8. (Opcional, recomendado más adelante) agregar un segundo firmante (multifirma) para que una sola persona no controle los fondos.

## 3. Repositorio en GitHub (antes del domingo en la noche)

Hoy el repo **solo existe en la computadora** (no tiene remoto). El formulario pide la URL de GitHub y el SOW promete que el repo será público.

- [ ] Crear la cuenta u organización de GitHub del proyecto (por ejemplo `mongli-mou`).
- [ ] **Antes de subir, revisar que no se suban secretos:**
  - `git ls-files | grep -i env` no debe mostrar `.env.local` ni ningún `.env` con valores reales (`.env*` ya está en `.gitignore`).
  - `git log --all -p | grep -iE "sk_live|api_sand_|whsec_|MONGLI_KEY_SECRET=|SUPABASE_SERVICE"` no debe mostrar valores reales.
  - Si un secreto ya se subió alguna vez, **rotarlo** (cambiarlo en Vercel/proveedor); borrarlo del repo no basta.
- [ ] Decidir qué hacer con las imágenes grandes sin commit (`arte/cine2/`, `public/cine/v2/`): subirlas solo si se usan en el sitio.
- [ ] Crear el repo y subirlo (ejemplo con la CLI de GitHub, lo corre una persona del equipo): `gh repo create <org>/mongli-mou --public --source . --push`
- [ ] Confirmar que `LICENSE` (Apache-2.0) y el CI (`.github/workflows/ci.yml`), que se estaban agregando el 5-dic sin commit, entren al commit que se sube. Recomendado: un README en inglés corto (el actual está en español).
- [ ] Abrir la URL del repo en una ventana de incógnito para confirmar que se ve sin iniciar sesión (o dar acceso de lectura a quien revise).

## 4. Capítulo Stellar México (lo más débil de la solicitud: hacerlo ya)

Las reglas oficiales dicen que los Instawards son para equipos que **participan activamente** en su capítulo (y aclaran que eso va «más allá de unirse a un Discord o ir a un evento»), que el Chapter Lead lo evalúa y la SDF lo revisa, que el alcance se define **con el Chapter Lead** y que **la solicitud debe identificar al Chapter Lead que ayudó**. Hoy no tenemos registro de participación.

- [ ] Llenar el formulario de ingreso al capítulo (ClickUp): https://forms.clickup.com/90131604307/f/2ky468uk-22693/GDSBIVKQ86I7ERFBNT
- [ ] Unirse al Telegram de StarMaker Ambassadors: https://t.me/StarMakerAmbassadorss
- [ ] Revisar eventos en Luma (StarMaker LATAM) y apuntarse al próximo: https://luma.com/StarMakerLATAM
- [ ] Entrar al Discord de Stellar Developers, canales `#mexico` y `#latam`: https://discord.com/invite/stellardev
- [ ] Presentarse con el Chapter Lead del capítulo México (ver `docs/investigacion/04-scf-instawards.md` §2.6) con un mensaje corto en inglés o español, la liga de la demo y el SOW. **Pedirle que revise el alcance antes del lunes** y permiso para poner su nombre en el formulario y en el SOW (campo *Ambassador Chapter Lead*). Si no contesta a tiempo, dejar el campo del formulario vacío y en el SOW escribir `To be confirmed with the Stellar Mexico chapter`; es honesto, pero debilita la solicitud.
- [ ] Si el Chapter Lead sugiere un monto menor para el primer Instaward, usar la versión reducida de BUDGET.md §6 (D1 + D3 = USD 3,600) y cambiar a la vez el SOW, el campo de presupuesto y el monto pedido.
- [ ] Si quieren el enlace oficial por mensaje, **comentar "Instaward"** en el post de Instagram de @thebafnetwork (https://www.instagram.com/p/DgiWiScpQwq/). Lo hace una persona del equipo desde su cuenta.
- [ ] En el formulario, contestar con la verdad: *We don't take part yet* si no han ido a nada; *We have attended one or two events* solo si ya fueron. **No** marcar *Actively* sin que el Chapter Lead lo pueda confirmar.

## 5. Llenar placeholders y regenerar el SOW (domingo)

En `APPLICATION.md`, `SOW.md`, `SOW.html` hay marcadores entre corchetes: `[MAIN CONTACT FULL NAME]`, `[MAIN CONTACT EMAIL]`, `[@MAIN_CONTACT_TELEGRAM]`, `[MEMBER 2 FULL NAME]`, `[MEMBER 3 FULL NAME]`, `[CHAPTER LEAD NAME, …]` (ver sección 4), `[GITHUB ORG OR USER]`, `[TEAM STELLAR MAINNET PUBLIC ADDRESS…]`. Si el equipo es de dos personas, borrar el tercer miembro.

**Opción A (sin programar):** abrir `SOW.docx` en Word, Pages o Google Docs, reemplazar los marcadores (quitar el resaltado amarillo si queda) y exportar a PDF (**Archivo → Descargar → PDF** en Google Docs, o **Guardar como PDF** en Word). Revisar que el PDF pese menos de 10 MB.

**Opción B (mismo diseño que el PDF actual):** editar `SOW.html` y correr en la terminal, desde la carpeta del proyecto:

```bash
python3 -m venv /tmp/sowvenv
/tmp/sowvenv/bin/pip install xhtml2pdf python-docx htmldocx
/tmp/sowvenv/bin/python -I docs/instawards/build/build_sow.py
```

El script avisa si quedan marcadores y escribe `SOW.docx` y `SOW.pdf` con su tamaño. **No instala nada en el proyecto** (usa un entorno aparte en `/tmp`).

- [ ] Abrir el PDF final y revisar: nombres, correo, wallet, repo, fechas (4 ene – 2 feb 2027) y monto (5,000) iguales a los del formulario.
- [ ] Si cambian la fecha de inicio (por ejemplo, al 14 de diciembre), cambiarla también en la tabla de semanas del SOW y en BUDGET.md.

## 6. Revisar el inglés y la honestidad (domingo)

- [ ] Una persona del equipo lee **todo** APPLICATION.md y SOW en voz alta. El texto lo redactó una IA (Claude) a partir del código; la declaración de uso de IA ya va al final del SOW. Si nadie lo revisa, **borrar** la frase "the team has reviewed it" del SOW.
- [ ] **Rampa de prueba y `/evidencia`:** el 5-dic estaban terminadas en el repo pero **no desplegadas** (producción respondía 404 en `/evidencia` y `/api/v1/ramp/orders`). Los documentos ya lo dicen así. **Si se despliegan antes de enviar** y `https://mongli-mou.vercel.app/evidencia` abre con pagos reales de testnet: borrar «(finished in the repository; not yet deployed to the public beta as of December 5, 2026)» en `SOW.html` y `SOW.md`, y «and not yet deployed (December 5, 2026)» en el *Problem statement* de APPLICATION.md; luego regenerar el SOW. Si no se despliegan, no tocar nada. Y si se termina antes del lunes algo más del sprint, pasarlo a «ya existe» y bajar horas: la SDF no paga trabajo ya hecho.
- [ ] Actualizar el número de pruebas (174 + 40 en el árbol de trabajo al 5-dic; 127 + 40 en el último commit) si cambia: `pnpm exec tsx --test tests/*.test.ts` y `node scripts/test-db.mjs`.
- [ ] Verificar que nada prometa más de lo que existe: hoy **no** hay usuarios, **no** hay integración con Etherfuse ni con otro proveedor de rampa, **no** hay base de datos desplegada y **nada** corre en mainnet (ver EVIDENCE.md §1.4).
- [ ] Opciones de respuesta recomendadas (detalle en APPLICATION.md):
  - *Are you building on Stellar?* → **Yes, we already build on Stellar** (es verdad).
  - *Project stage* → **Idea or prototype**, salvo que antes del lunes personas de fuera del equipo prueben la beta y lo puedan mostrar (entonces *MVP with test users*). **Nunca** *Live with users*.
  - *Talked to users?* → **Some informal conversations** solo si es cierto; si no, **Not yet**.
  - *Instaward before?* → **No, this would be the first**.
  - *What comes after?* → **follow-on Instaward** y **SCF Build Award**.
  - *Contributions to the chapter* → vacío, salvo que sea verdad.

## 7. Enviar (lunes, con margen: antes de las 8:00 p.m.)

- [ ] Pegar cada campo desde APPLICATION.md (sin las líneas "Fill in" ni "Recommendation").
- [ ] Presupuesto por entregable: 2,200 + 1,400 + 1,400 = **5,000**, igual al monto pedido.
- [ ] Subir **SOW.pdf** (o SOW.docx) en el campo *SOW file*.
- [ ] *Other documents* (opcional): enlace a un Google Doc público con EVIDENCE.md, o dejar vacío.
- [ ] Marcar las **7 casillas** (el contador debe decir 7/7):
  1. El alcance se completa en 30 días o menos.
  2. Los Instawards financian ejecución, no exploración abierta.
  3. Máximo dos Instawards de seguimiento (follow-on) por proyecto.
  4. Cada Instaward tiene tope de USD 5,000.
  5. El total de Instawards no pasa de USD 15,000.
  6. La SDF exige KYC antes de cualquier pago y el equipo cumple la elegibilidad (reglas oficiales: https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules).
  7. BAF puede contactarnos por correo y Telegram, y aplicar no garantiza el Instaward.
- [ ] Tomar captura de la confirmación y guardarla.
- [ ] Dudas: daniela@baf.network (lo escribe una persona del equipo).

## 8. KYC de la SDF (después de una aprobación)

- La SDF revisa en unos 3–5 días hábiles; BAF revisa y **la SDF decide**.
- Antes de **cualquier** pago, la SDF pide KYC por su propio enlace (https://stellar.org/bd-kyc; el enlace oficial lo manda la SDF, no lo busquen en otro lado).
- Tener a la mano: identificación oficial vigente de la persona que recibirá el pago, sus datos personales y la dirección G de la wallet. La SDF puede pedir más documentos; seguir sus instrucciones.
- Requisitos generales de las reglas del SCF: mayor de 18 años, no estar en listas de sanciones ni en jurisdicciones sancionadas.
- El pago llega en XLM al precio del día del pago; el XLM sube y baja, y la SDF no garantiza su valor.
- Después de la aprobación se acuerda con la SDF un plan con hitos; hay check-ins durante el sprint y revisión final con el Chapter Lead.

## 9. Riesgos y qué hacer

| Riesgo | Impacto | Qué hacemos |
|---|---|---|
| **Participación en el capítulo casi nula** | Es requisito de elegibilidad; puede costar la aprobación | Unirse hoy, ir al próximo evento, presentarse con el Chapter Lead y contestar con la verdad |
| **Sin Chapter Lead identificado** | Las reglas piden nombrar al Chapter Lead que ayudó | Mandarle el SOW el sábado o domingo y pedir permiso para nombrarlo (sección 4) |
| Pedimos el máximo (USD 5,000) en etapa *Idea or prototype* | Las reglas dicen que el monto depende del alcance y de qué tan listo está el proyecto | Versión reducida lista en BUDGET.md §6 (USD 3,600, sin D2) por si la piden |
| Métricas que el propio equipo puede inflar (wallets, órdenes) | Un revisor puede dudar de las cifras | Las metas ya exigen ≥ 2 desarrolladores externos con órdenes y ≥ 5 wallets creadas por usuarios del piloto; reportar por separado lo que hizo el equipo |
| Sondas de uptime cada 5 min | El cron de Vercel en plan Hobby no corre cada 5 min | El SOW ya dice que las corre un horario de GitHub Actions (el mínimo es 5 min y a veces se retrasa); el historial lo dirá con honestidad |
| **Etherfuse sandbox sin cuenta todavía** | Bloquea el Entregable 1 en la semana 1 | Crear ya la cuenta: https://sandbox.etherfuse.com/sign-up → crear **organización de negocio** → "Approve KYB" (simulado) → crear API key `api_sand_…` → guardarla solo en `.env.local` y en Vercel, nunca en el repo |
| El sandbox no ofrece USDC para Stellar en nuestra organización | La rampa entregaría CETES en vez de USDC | Ya está escrito en el SOW: "USDC si el sandbox lo ofrece; si no, CETES". Confirmarlo con `GET /supported_assets?chain=stellar` en cuanto haya llave |
| Tope del sandbox: 500 MXN por cotización y una sola persona de prueba para KYC | Montos chicos | Las metas ya usan órdenes de 100–500 MXN |
| Repo todavía no está en GitHub | El formulario lo pide | Subirlo antes del lunes (sección 3), revisando secretos |
| No hay usuarios ni entrevistas | Etapa "Idea or prototype"; menos puntos en "fit" | El Entregable 3 incluye 5 sesiones de piloto; si alguien de fuera prueba la beta antes del lunes, documentarlo con permiso |
| Vacaciones de diciembre y disponibilidad del equipo (125 h) | Atrasos | Sprint propuesto desde el 4 de enero; si alguien no puede, contestar *Partially* |
| Supabase gratis pausa proyectos sin actividad | Página de evidencia caída | Las sondas cada 5 min lo mantienen activo; si no, plan de pago (lo paga el equipo, no el award) |
| Abuso del patrocinador de comisiones en testnet | Se vacía la cuenta de testnet | Límite por wallet, lista de llamadas permitidas y tope de comisión (ya en el SOW) |
| El relayer patrocinado de Stellar solo acepta su propio dominio | No podemos usarlo | Por eso el SOW usa cuenta patrocinadora propia u OpenZeppelin Channels en testnet (pedir su API key de testnet) |
| La SDF no paga trabajo ya hecho | Recorte del monto | El SOW separa lo existente ("not billed") de lo nuevo |
| Documentos hechos con IA sin revisión humana | Mala impresión en la revisión | Sección 6: lectura humana completa antes de enviar |
| XLM volátil | El monto en pesos puede cambiar | Convertir a USDC al recibir; no está cubierto en el presupuesto |
| KYC tarda o falla | Sin pago | Que el contacto principal tenga identificación vigente y sus datos coincidan con los del formulario |
| Regulación (LFPIORPI, SPPLD) | Solo aplica con dinero real | El sprint es 100 % testnet; está fuera de alcance y dicho en el SOW |

## 10. Lo que este paquete NO hizo (a propósito)

- No envió el formulario, ni correos, ni mensajes, ni comentó en Instagram.
- No creó la wallet, el repo de GitHub ni la cuenta de Etherfuse: los tiene que crear una persona del equipo.
- No inventó nombres, correos, usuarios, eventos ni métricas.
