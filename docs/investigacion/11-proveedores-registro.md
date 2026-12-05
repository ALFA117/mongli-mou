# 11 · Proveedores y registros: dónde tiene que darse de alta el equipo

> Investigación del 4 de diciembre de 2026 para Mongli.mou. Abrimos cada enlace ese día (con `curl` y leyendo la página) y anotamos a dónde lleva.
>
> **Revisión del mismo 4-dic-2026:** se volvieron a abrir los ~190 enlaces (con `curl` y, en las páginas que solo cargan con JavaScript, en un navegador real). Se corrigieron los rotos (Openpay, SAT e.firma y RFC, XSD de la UIF) y se marcaron con **(sin verificar)** los que no se pudieron confirmar.
>
> **Cómo leer las marcas**
> - **OK** = el enlace abrió y lleva a lo que dice la tabla.
> - **OK (login)** = abre la pantalla de entrar o crear cuenta del proveedor.
> - **Bloqueado por bot** = el sitio existe, pero su protección anti-bots (Cloudflare) no deja que una máquina lo lea. En un navegador normal abre bien.
> - **No confirmado** = no lo pudimos comprobar en una fuente oficial. Hay que preguntarlo al proveedor.
> - **(sin verificar)** = el enlace no se pudo confirmar en la revisión (no respondió, da error o no lleva a lo que dice). Probarlo a mano antes de usarlo.
> - Los costos están en dólares (USD) salvo que se diga otra cosa. Si dice "aprox." es que no salió en la página de precios oficial ese día.
>
> No es asesoría legal ni fiscal. Lo regulatorio se confirma con un abogado fintech antes de mainnet (ver §9).

---

## 0. Resumen en 12 puntos

1. **Hoy no hace falta empresa constituida para casi nada.** Todo lo de testnet y sandbox se abre con correo y persona física. La persona moral (acta, RFC, e.firma, KYB) se necesita para la **producción de rampas** (Etherfuse, BlindPay, Bridge, Bitso Business, STP) y para el **alta en el SPPLD**.
2. **Lo que urge esta semana es lo de Stellar:** el Discord de desarrolladores, el formulario del **capítulo Stellar México** (por ahí entran los Instawards) y el **Interest Form del SCF**.
3. **El Interest Form no tiene URL propia.** Es un botón "Indicate Your Interest" en la portada de https://communityfund.stellar.org/ que abre un formulario dentro de la misma página. `/interest-form` da 404.
4. **Etherfuse sandbox es autoservicio y gratis:** https://sandbox.etherfuse.com (registro: https://sandbox.etherfuse.com/sign-up). Creas una organización de negocio, das clic en "Approve KYB" (en sandbox es simulado) y generas la llave `api_sand_…`. En la **cuenta personal no se pueden crear llaves**.
5. **Patrocinio de comisiones en testnet:** abrir https://channels.openzeppelin.com/testnet/gen **genera al instante** una API key de testnet de OpenZeppelin Channels (lo dice el README oficial del plugin; en la revisión no lo volvimos a abrir para no generar llaves de más). Para mainnet el mismo README da https://channels.openzeppelin.com/gen; el costo no está publicado.
6. **No registrarse en OpenZeppelin Defender** (se retiró el 1-jul-2026) **ni en Launchtube** (archivado el 9-mar-2026; `launchtube.xyz` ya ni resuelve). Los dos los reemplaza OpenZeppelin Relayer más Channels.
7. **Rampas alternas a Etherfuse con sandbox real en Stellar testnet:** **BlindPay** (instancia `development` con Stellar testnet, KYC auto-aprobado y token de prueba USDB) y **Bridge** (sandbox, pero primero hay que escribir a support@bridge.xyz, y para MXN/SPEI a sales@bridge.xyz).
8. **Koywe:** su documentación actual **no menciona Stellar**. El sandbox se pide por correo a soporte@koywe.com. Prioridad baja hasta que confirmen que soportan Stellar.
9. **KYC en México con un solo proveedor y barato:** Didit cobra **$0.33 por KYC completo**, **$0.20 por validar CURP contra RENAPO**, $0.20 por validar INE y $0.20 por revisar listas AML. Da **$10 de crédito al mes**, el sandbox es gratis y la consola está en https://business.didit.me. Verificamex regala **100 tokens de prueba** y valida RFC con el SAT y CLABE con "prueba del centavo".
10. **El SMS a México es caro:** Twilio cobra **$0.1819 por segmento** más **$0.05 por verificación exitosa**. Conviene usar WhatsApp o correo para los códigos y dejar el SMS como respaldo.
11. **El SDF no da RPC de mainnet.** Para testnet basta el RPC público `https://soroban-testnet.stellar.org`. Para mainnet hay que contratar **dos** proveedores (sugerencia: Validation Cloud, que regala 50M unidades de cómputo al mes, más QuickNode o Ankr; los endpoints públicos de Nodies no respondieron en la revisión).
12. **Lo legal en México:** el intercambio de activos virtuales es **actividad vulnerable**. Hay que dar de alta la empresa en el SPPLD (https://sppld.sat.gob.mx/pld/index.html), y para eso se necesita la **e.firma de la persona moral**. El formato de avisos cambia el **1-jun-2027**.

---

## 1. Antes de registrarse: reglas del equipo

- **Un correo de equipo**, no personales. Por ejemplo `dev@<dominio>` o un Google Group. Así, si alguien sale, las cuentas no se pierden.
- **2FA en todo** (app autenticadora o llave física) y un **gestor de contraseñas compartido** (Bitwarden o 1Password).
- **Ninguna llave por WhatsApp ni Slack.** Las llaves van al gestor de contraseñas o a las variables de Vercel o Supabase.
- **Sandbox y producción con nombres distintos.** Nuestras llaves serán `mm_test_…` y `mm_live_…` (PLAN §5).
- **Quién da de alta qué:** la cuenta técnica la abre quien vaya a integrar. Las cuentas que piden KYB (empresa) las abre el **representante legal**.
- **Datos que conviene tener listos para la fase mainnet (persona moral).** Es lo típico que piden los KYB; cada proveedor confirma su lista:
  - Acta constitutiva y, si aplica, poderes del representante.
  - **Constancia de situación fiscal (RFC)** y comprobante de domicilio fiscal reciente.
  - INE o pasaporte del representante legal y de los **beneficiarios finales** (quien tenga 25 % o más).
  - Estructura accionaria, descripción del negocio y flujo de fondos, sitio web y dominio corporativo.
  - Políticas de PLD/KYC (manual de cumplimiento) y, en algunos casos, una opinión legal.
  - CLABE de la cuenta bancaria de la empresa.

---

## 2. Grupo 1: Stellar y Stellar Community Fund (SCF)

| Proveedor / sitio | Para qué lo usamos | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **Discord de Stellar Developers** | Soporte técnico, canales `#mexico` y `#latam`, anuncios del SCF. También ahí se pedían tokens de Launchtube (ya no) | https://discord.com/invite/stellardev (también `discord.gg/stellardev`) | OK | Gratis | Cuenta de Discord | **Ahora** |
| **Capítulo Stellar México** (Programa de Embajadores) | **Única vía para pedir Instawards** ($1K–5K por sprint de 30 días). Chapter Lead: Fernanda Tello (Discord `feer_tello`) | Página: https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter · **Formulario de ingreso (ClickUp):** https://forms.clickup.com/90131604307/f/2ky468uk-22693/GDSBIVKQ86I7ERFBNT · Telegram: https://t.me/StarMakerAmbassadorss · Eventos (Luma): https://luma.com/StarMakerLATAM | OK (los 4) | Gratis | Datos personales y perfil. Piden **participación activa** (meetups, office hours, demos); no basta con estar en Discord | **Ahora** |
| **SCF – Interest Form** | Entrada obligatoria al SCF 7.0 (Build Award, hasta $150K en XLM) | https://communityfund.stellar.org/ → botón **"Indicate Your Interest"** (el formulario se abre en la misma página). Info de los awards: https://communityfund.stellar.org/awards | OK. `/interest-form` da **404** | Gratis | Datos del proyecto y del equipo, enlaces. Código de referido opcional (pedirlo al Chapter Lead) | **Ahora** |
| **SCF – Verified Members** | Para votar y participar en la gobernanza del SCF | https://stellar.gitbook.io/scf-handbook/governance/verified-members | OK | Gratis | Según el handbook | Beta |
| **KYC del SDF** | Obligatorio **antes de cobrar** cualquier award (Instawards o Build). El pago es en XLM | https://stellar.org/bd-kyc | OK. La página dice que lo procesa un tercero, pero **no publica la lista de documentos ni el enlace directo**; el enlace lo manda el SDF cuando aprueban | Gratis | No confirmado. Lo típico: identificación y, si cobra la empresa, documentos de KYB | Cuando aprueben el primer Instaward |
| **Stellar Lab** | Crear y fondear cuentas, armar y firmar transacciones, probar contratos | https://lab.stellar.org/ · Fondear cuenta: https://lab.stellar.org/account/fund | OK | Gratis, **sin registro** | Nada | **Ahora** |
| **Friendbot** | Fondear cuentas de testnet con XLM de prueba | `https://friendbot.stellar.org/?addr=<G…>` | OK (sin `addr` responde 400 "Bad Request", que es lo esperado) | Gratis, sin registro | Nada | **Ahora** |
| **Stellar Expert** | Explorador: revisar transacciones, contratos y cuentas | https://stellar.expert/explorer/testnet (mainnet: `/explorer/public`) | OK | Gratis, sin registro | Nada | **Ahora** |
| **Circle Faucet** | USDC de prueba en Stellar testnet (MoneyGram y otras rampas lo piden) | https://faucet.circle.com/ | OK | Gratis | Nada | **Ahora** |
| **Directorio de anchors** | Ver qué anchors y rampas operan y en qué país | https://anchors.stellar.org/ · https://developers.stellar.org/docs/tools/ramps | OK | Gratis | Nada | Referencia |

---

## 3. Grupo 2: Rampas MXN y cobro en pesos (SPEI / CoDi)

### 3.1 Rampas cripto ↔ MXN

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **Etherfuse – sandbox** | **Rampa principal.** MXN ↔ USDC/CETES/MXNe en Stellar testnet; SPEI simulado | Panel: https://sandbox.etherfuse.com · **Registro:** https://sandbox.etherfuse.com/sign-up · Crear organización (ya con sesión): https://sandbox.etherfuse.com/account/manage · KYB simulado (ya con sesión): https://sandbox.etherfuse.com/start · API: `https://api.sand.etherfuse.com` · Guía: https://docs.etherfuse.com/initial-setup.md | OK (`devnet.etherfuse.com` redirige a `sandbox.etherfuse.com`; sin sesión, `/account/manage` y `/start` mandan a `/sign-up`) | **Gratis.** Tope de 500 MXN por cotización [05] | Correo y contraseña. Hay que crear una **organización de negocio**, porque la cuenta personal no puede tener llaves. El KYB en sandbox es un botón | **Ahora** |
| **Etherfuse – producción** | Lo mismo con dinero real; partner fee de hasta 500 bps como ingreso | Panel: https://app.etherfuse.com · KYB: https://etherfuse.com/start (redirige a `app.etherfuse.com/start`) · API: `https://api.etherfuse.com` | OK | FX MXN↔USD: 20 bps (menos de $5M al mes); entrar a CETES 0 bps, salir 5 bps; wallet embebida $0.10 por firma [05] | **KYB real con revisión.** La guía no publica la lista de documentos; hay que pedírsela. Además, la organización tiene que estar **aprobada para cotizar** | Mainnet |
| **BlindPay** | Rampa alterna: SPEI (recibir y enviar MXN) y USDC en Stellar | Crear cuenta: https://app.blindpay.com/sign-up/ · Panel: https://app.blindpay.com · Docs: https://blindpay.com/docs/overview | Docs OK. El panel responde (el sign-up tiene protección anti-bots). `docs.blindpay.com` **no existe** | **Instancia `development` gratis:** Stellar **testnet**, KYC auto-aprobado, pay-ins que se completan solos en ~30 s, token de prueba **USDB** (no USDC). Comisiones de producción **no publicadas** | Sandbox: correo. Producción: KYB (no documentado en lo que leímos) | Beta |
| **Bridge (de Stripe)** | Rampa alterna y referencia de diseño de API; soporta Stellar como `payment_rail` | Panel: https://dashboard.bridge.xyz/ (login) · Demo: https://www.bridge.xyz/requestfreedemo · Sandbox: https://apidocs.bridge.xyz/get-started/introduction/quick-start/setting-up-sandbox.md · API sandbox: `https://api.sandbox.bridge.xyz` (es la base de la API; abierta en navegador da 404, es normal) | OK | Sandbox gratis, **pero primero hay que escribir a support@bridge.xyz** para abrir la cuenta de desarrollador. **MXN/SPEI solo escribiendo a sales@bridge.xyz** | Datos de empresa; en producción, KYB | Beta (pedir acceso ya, porque tardan) |
| **Alfred Pay (alfredpay)** | Anchor LatAm con integración Stellar (SEP-6), KYC lite y full | Panel: https://dashboard.alfredpay.io/login · Demo: https://alfredpay.io/schedule-demo · Docs: https://alfred.gitbook.io/alfred-integration-docs | OK. **Ojo:** la doc manda a `sandbox.alfredpay.io`, pero ese dominio **no resuelve** y `alfredpay.io/get-started` da 404 | Sandbox: hay que pedirlo en la demo. Una fuente de terceros dice que su sandbox **no manda transacciones reales a testnet** (no confirmado). Costo no publicado | Producción con onboarding completo (KYB) | Beta |
| **Koywe** | On/off-ramp LatAm con MXN por transferencia a CLABE | Inicio: https://www.koywe.com/es/start · Docs: https://docs.koywe.com/ · Credenciales sandbox: https://docs.koywe.com/en/getting-started/credentials | OK | Sandbox: **se pide por correo a soporte@koywe.com** (API sandbox `api-sandbox.koywe.com`). **Su documentación no menciona Stellar** (buscamos en toda la doc) | Datos de empresa | Baja hasta que confirmen Stellar |
| **Bitso Business** | Liquidez MXN/USDC, pagos y FX para empresas; Bitso tiene USDC en Stellar | https://business.bitso.com/ · Formulario de contacto: https://bitso.com/business/contact-form · Docs de pagos y fondeo: https://docs.bitso.com/bitso-payouts-funding/docs | OK | Sin sandbox público de autoservicio confirmado. Costo bajo cotización | Persona moral con KYB | Mainnet |
| **MoneyGram Ramps** | Retiro y depósito en efectivo con USDC en Stellar (SEP-24) | Docs nuevas: https://xramps.moneygram.com/ops/developer/ · Acceso (página "Ramps Instant Access"): https://developer.moneygram.com/moneygram-developer/docs/access-to-moneygram-ramps (el enlace viejo de `moneygram-group.readme.io` redirige aquí) · Docs anteriores (marcadas como deprecadas): https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps | OK | Testnet: escribir a **ramps@moneygram.com** con el dominio del `stellar.toml` (necesita llave de firma de testnet). Production Preview: de 10 a 20 USDC por transacción. **México no aparece nombrado**; hay que revisar su hoja de países | Dominio con `stellar.toml`, wallet registrada | Beta (opcional) |

### 3.2 Cobro en pesos (CoDi y SPEI)

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **pey** | Cobro **CoDi** (QR o notificación push) con webhook. Ya se usa en KioPay | Portal (registro y API key): https://portal.pey.mx · Docs: https://docs.pey.mx/ · API CoDi: https://docs.pey.mx/docs/api/codi-api | OK | **"Por el momento, la API no tiene costo."** **No hay sandbox** (dice "Próximamente"); se prueba en producción con $0.01 MXN | Cuenta bancaria propia. Requisitos de persona física o moral **no confirmados**. Términos para compras de cripto **no confirmados** [05] | **Ahora** (demo controlada) |
| **STP** | Participante directo de SPEI: CLABEs propias, dispersión y cobranza por SPEI | https://www.stpmex.com/ (redirige a `stp.mx/es/`) · Contacto y ventas: https://stp.mx/es/contacto · Portal de clientes: https://portal.stpmex.com/spei/login/code | OK | Sin sandbox de autoservicio público. Costo bajo contrato | Persona moral, contrato y KYB | Mainnet |
| **Conekta** | Cobros en línea (tarjeta, efectivo y transferencia) | Registro: https://panel.conekta.com/register · Panel: https://panel.conekta.com/ · Docs: https://developers.conekta.com/ | OK | Llaves de prueba en el panel. Comisiones: ver su sitio (no las revisamos) | Persona física con actividad empresarial o persona moral, RFC y CLABE | Mainnet (si hace falta tarjeta) |
| **Openpay (BBVA)** | Cobros en línea, incluye pago por transferencia | Registro: https://portalopenpay.openpay.mx/register · Sandbox: https://sandbox-dashboard.openpay.mx/login · Docs: https://www.openpay.mx/documentacion · Guía de cobro por transferencia: https://documents.openpay.mx/docs/bank-charge.html | OK (corregido: `openpay.mx/registro` y `openpay.mx/docs/` mandaban a la portada) | Sandbox gratis. Comisiones no revisadas | RFC y datos fiscales | Mainnet (opcional) |

---

## 4. Grupo 3: KYC/KYB y verificación de identidad en México

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **Didit** | **KYC por niveles en una sola API:** INE/pasaporte, prueba de vida, cotejo facial, **CURP vs RENAPO**, **INE vigente**, listas AML/PEP, teléfono y correo | Consola: https://business.didit.me/ · Docs: https://docs.didit.me/ · Precios: https://didit.me/pricing | OK | **Sandbox gratis** (respuestas simuladas, sin cobro). **$10 de crédito gratis al mes** si te registras con correo de trabajo. KYC completo $0.33 · **CURP (RENAPO) $0.20** · INE vigente $0.20 · AML $0.20 · monitoreo AML $0.07 por persona al año · teléfono $0.02 + operador · correo $0.02 (precios desde 1-nov-2026) | Correo de trabajo | **Ahora** |
| **Verificamex** | Validaciones mexicanas puntuales: **CURP (RENAPO)**, **RFC (SAT)** con razón social y CP, INE (lista nominal), OCR de INE, **CLABE con "prueba del centavo"** | Sitio: https://verificamex.com/ · Docs API: https://identity.docs.verificamex.com/ · Precios: https://verificamex.com/precios/verificacion-identidad · Validador de CLABE gratis: https://herramientas.verificamex.com/validar-cuenta-clabe | OK (`/registro` da 404; el registro está en los botones "Probar gratis" de la portada. La portada confirma "100 tokens de prueba gratis") | **100 tokens de prueba gratis**, pago por uso sin contrato. Precio por consulta: en su cotizador | Correo; para facturar, RFC | Beta |
| **Nubarium** | Validación de RFC, INE y CURP, prueba de vida y score de riesgo por teléfono o correo | Sitio: https://nubarium.com/ · Contacto: https://nubarium.com/contacto · Docs API: https://documenter.nubarium.com/ | OK | Sin prueba gratis ni sandbox publicados; se contrata un paquete. Precios no publicados | Contrato | Alternativa |
| **Incode** (absorbió a **MetaMap**) | KYC empresarial con fuerte presencia en México | https://incode.com/ · Developers: https://developer.incode.com/get-started-with-incode/ · Demo: https://incode.com/demo/ | OK. `metamap.com` dice "MetaMap is now part of Incode" | Bajo cotización | Empresa | Mainnet (comparar) |
| **Truora** | KYC LatAm (validación por WhatsApp, antecedentes) | https://www.truora.com/ · Cuenta: https://account.truora.com/ · Ventas: https://www.truora.com/es/contacto-ventas | OK | No confirmado | Empresa | Alternativa |
| **Veriff** | KYC global | https://www.veriff.com/ · Panel: https://station.veriff.com/ · Ventas: https://www.veriff.com/contact-sales | OK | Bajo cotización | Empresa | Alternativa |
| **Jumio** | KYC global, empresarial | https://www.jumio.com/ · Contacto: https://www.jumio.com/contact/ | OK | Bajo cotización | Empresa | Alternativa |
| **CURP oficial (gob.mx)** | Consulta manual de CURP; útil para soporte, no como API | https://www.gob.mx/curp/ | OK | Gratis | Nada | Referencia |
| **RFC en el SAT** | Inscripción de la persona moral en el RFC | Ficha 43/CFF "Inscripción en el RFC de personas morales": https://www.sat.gob.mx/gobmx/Paginas/Ficha_43_cff.html · Portal del SAT: https://www.sat.gob.mx/portal/public/home | OK (corregido: `sat.gob.mx/portal/public/tramites/rfc` da 404 en navegador) | Gratis | e.firma para varios trámites | Referencia |
| **OFAC (EE. UU.)** | Lista SDN de sancionados. Descarga de datos sin registro | Búsqueda: https://sanctionssearch.ofac.treas.gov/ · Servicio de listas: https://ofac.treasury.gov/sanctions-list-service · Lista SDN: https://sanctionslist.ofac.treas.gov/Home/SdnList | OK | Gratis. No mencionan una API oficial, solo archivos descargables | Nada | Beta |
| **OpenSanctions** | Listas de sanciones y **PEP** consolidadas, con API de screening | https://www.opensanctions.org/ · Licencias: https://www.opensanctions.org/licensing/ | OK | Licencia CC BY-NC: **el uso comercial requiere licencia pagada**. API por créditos, con créditos gratis al registrarse. No dicen si cubren PEP de México | Correo | Beta |
| **ComplyAdvantage** | Screening AML/PEP empresarial | https://www.complyadvantage.com/ | OK | Bajo cotización | Empresa | Mainnet (si Didit no alcanza) |

> **Lista de Personas Bloqueadas (UIF, México):** no encontramos una consulta pública por API. Cómo se accede como sujeto obligado **queda por confirmar con el abogado**.

---

## 5. Grupo 4: Verificación de correo y teléfono

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **Resend** | Correos transaccionales: códigos de verificación, recibos, alertas | https://resend.com/signup · Precios: https://resend.com/pricing | OK | **Gratis: 3,000 correos al mes (máximo 100 al día), 3 dominios.** Pro: $20 al mes por 50,000 correos | Correo y verificar el dominio (DNS: SPF, DKIM) | **Ahora** |
| **Postmark** | Alternativa con muy buena entregabilidad para correos transaccionales | https://account.postmarkapp.com/sign_up · Precios: https://postmarkapp.com/pricing | OK | Gratis: 100 correos al mes. Básico: $15 al mes por 10,000 | Correo y aprobación de la cuenta | Respaldo |
| **SendGrid (Twilio)** | Alternativa | https://sendgrid.com/ (redirige a twilio.com/en-us/sendgrid) · Registro: https://signup.sendgrid.com/ | OK (login) | Plan gratis **no confirmado** | Correo | No necesario |
| **Amazon SES** | Correo masivo barato (si ya usamos AWS para KMS) | https://aws.amazon.com/ses/ · Consola: https://console.aws.amazon.com/ses/ | OK | Aprox. $0.10 por cada 1,000 correos (no confirmado hoy); arranca en "sandbox" y hay que pedir salir de él | Cuenta AWS con tarjeta | Mainnet (opcional) |
| **Twilio Verify** | Códigos por SMS, WhatsApp o correo | Crear cuenta: https://www.twilio.com/try-twilio · Docs: https://www.twilio.com/docs/verify · Precios: https://www.twilio.com/en-us/verify/pricing · SMS México: https://www.twilio.com/en-us/sms/pricing/mx | OK | Prueba gratis sin tarjeta (monto no indicado). **$0.05 por verificación exitosa** más canal: **SMS a México $0.1819 por segmento**. La plantilla de WhatsApp sale con dos precios distintos en la misma página ($0.0034 y $0.0147) | Correo y teléfono | Beta |
| **Vonage Verify** | Alternativa a Twilio | Registro: https://dashboard.nexmo.com/sign-up (redirige al login de Vonage) · Docs: https://developer.vonage.com/en/verify/overview | OK (login) | Crédito de prueba **no confirmado** | Correo y teléfono | Alternativa |
| **Bird (antes MessageBird)** | Alternativa de SMS y WhatsApp | https://bird.com/ (messagebird.com redirige aquí) · App: https://app.bird.com/ | OK | No confirmado | Correo | Alternativa |
| **ZeroBounce** | Validar que el correo existe antes de mandar el código | Registro: https://www.zerobounce.net/members/signup · Precios: https://www.zerobounce.net/email-validation-pricing | OK | Créditos gratis mensuales **no confirmados** | Correo | Opcional |
| **Abstract API (Email Validation)** | Igual que la anterior, plan gratis | https://www.abstractapi.com/api/email-verification-validation-api · Registro: https://app.abstractapi.com/users/signup | OK | La página dice "Free Tier" (límite no confirmado) | Correo | Opcional |
| **Kickbox** | Igual | https://kickbox.com/ · Registro: https://app.kickbox.com/signup | OK | No confirmado | Correo | Opcional |

> **Recomendación:** correo con Resend; teléfono con **Didit** ($0.02 más el cargo del operador) o con Twilio Verify por **WhatsApp primero** y SMS solo de respaldo. Una sola validación de correo (Abstract o ZeroBounce) basta para frenar correos desechables.

---

## 6. Grupo 5: Wallets, relayers y firmas en Stellar

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **OpenZeppelin Channels (administrado)** | **Patrocinar comisiones** y mandar transacciones Soroban en paralelo, sin que el usuario tenga XLM | **API key de testnet al instante:** https://channels.openzeppelin.com/testnet/gen · Docs: https://docs.openzeppelin.com/relayer/plugins/channels · Cliente: https://github.com/OpenZeppelin/relayer-plugin-channels | OK. Al abrir `/testnet/gen` responde `201` con una `apiKey` nueva (dato de la primera revisión; no se volvió a abrir para no generar llaves) | Testnet gratis. **Mainnet:** el README oficial da https://channels.openzeppelin.com/gen para generar la llave, pero **el costo no está publicado**; contacto en https://www.openzeppelin.com/request?id=talk_to_an_expert-navbar | Nada en testnet | **Ahora** |
| **OpenZeppelin Relayer (autohospedado)** | Nuestro propio relayer con el plugin Channels (control total en mainnet) | Docs: https://docs.openzeppelin.com/relayer · Código: https://github.com/OpenZeppelin/openzeppelin-relayer | OK | Gratis (código abierto, AGPL-3.0); pagamos servidor y XLM de las cuentas canal | Nada | Beta / Mainnet |
| **Smart Account Kit** | SDK de wallets con **passkey** (contratos de OpenZeppelin) | https://github.com/stellar/smart-account-kit · npm: `smart-account-kit` | OK | Gratis. Pide un RPC (`soroban-testnet.stellar.org` en testnet); el indexador por defecto es **Mercury** y **no pide llave** para lecturas públicas | Nada | **Ahora** |
| **Launchtube** | — | https://github.com/stellar/launchtube | **Archivado el 9-mar-2026.** `launchtube.xyz` y `testnet.launchtube.xyz` **no resuelven**. El README dice no usarlo en proyectos nuevos | — | — | **No registrarse** |
| **OpenZeppelin Defender** | — | https://defender.openzeppelin.com/ | **Retirado el 1-jul-2026**; nuevas altas cerradas desde el 30-jun-2025 | — | — | **No registrarse** |
| **Turnkey** | Custodia de llaves en enclaves seguros (TEE) para llaves de servidor (fondeador del relayer, firmas de anchor), como alternativa a AWS KMS | Panel: https://app.turnkey.com/ · Precios: https://www.turnkey.com/pricing | OK | **25 firmas gratis al mes**; luego $0.10 por firma. Pro: $99 al mes ($0.05 por firma). **No hay página de Stellar**: Turnkey firma con Ed25519 y se dice "independiente de la cadena", pero hay que confirmar con ellos | Correo; tarjeta después de 25 firmas | Mainnet (evaluar contra AWS KMS) |

---

## 7. Grupo 6: RPC e indexadores de Stellar

> Testnet: el SDF da RPC público y gratis en `https://soroban-testnet.stellar.org`. **Para mainnet el SDF no hospeda RPC.** Lista oficial de proveedores: https://developers.stellar.org/docs/data/apis/rpc/providers (OK).

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **Validation Cloud** | RPC de Stellar en testnet y mainnet (proveedor principal sugerido) | Registro: https://app.validationcloud.io/auth/login?screen_hint=signup · Stellar: https://www.validationcloud.io/stellar | OK | **Gratis: 50M unidades de cómputo al mes.** Planes de pago no publicados | Correo | Beta |
| **QuickNode** | RPC de respaldo (failover) | Docs de Stellar: https://www.quicknode.com/docs/stellar · Página de Stellar: https://www.quicknode.com/chains/stellar · Precios: https://www.quicknode.com/pricing | OK (`/chains/xlm` da 404; usar `/chains/stellar`) | Plan gratis **no confirmado** para Stellar; mainnet y testnet por HTTP, sin WSS | Correo; tarjeta en planes de pago | Mainnet |
| **Nodies** | RPC público y gratis (testnet y mainnet) | https://www.nodies.app/ (`nodies.org` redirige aquí) · Testnet: `https://stellar-soroban-testnet-public.nodies.app` (sin verificar) · Mainnet: `https://stellar-soroban-public.nodies.app` (sin verificar) | Sitio OK. Los dos endpoints vienen de la lista oficial del SDF, pero en la revisión **no respondieron** a `getHealth` (contestan "Unsupported path") | Los endpoints públicos no piden registro (si vuelven a funcionar) | Nada | Beta (respaldo) |
| **Blockdaemon** | RPC empresarial | https://www.blockdaemon.com/ (el enlace del SDF `/apply/soroban` ahora redirige a `/networks`) | OK | Bajo cotización | Empresa | Mainnet (opcional) |
| **Ankr** | RPC (mainnet con archivo) | https://www.ankr.com/rpc/stellar/ · Endpoint: `https://rpc.ankr.com/stellar_soroban` | OK (el endpoint respondió `healthy` a `getHealth` por POST) | Plan gratis con límites (no confirmados) | Correo | Opcional |
| **Mercury** | Indexador nativo de Stellar/Soroban (Retroshades); indexador por defecto de Smart Account Kit | https://mercurydata.app/ · Empezar: https://mercurydata.app/get-started | OK | Precios **no publicados** (`/pricing` da 404) | Correo | Beta |
| **Goldsky** | Streaming e indexado de datos de Stellar (Turbo Pipelines) | https://goldsky.com/chains/stellar · Docs: https://docs.goldsky.com/chains/stellar · App: https://app.goldsky.com | OK | Precios en https://goldsky.com/pricing (no los revisamos). **Las fuentes se contradicen** sobre si "Mirror" sigue con Stellar; usar Turbo | Correo | Mainnet (opcional) |
| **SubQuery** | Indexador de código abierto con soporte de Stellar y Soroban | https://subquery.network/ · Guía rápida: https://subquery.network/doc/indexer/quickstart/quickstart_chains/stellar.html | OK | Autohospedado gratis; hosting de pago | Nada | Opcional |
| Otros de la lista del SDF | Chainstack, Alchemy, Gateway, OnFinality, Lightsail (Quasar), NowNodes, GetBlock y otros | Chainstack: https://chainstack.com/build-better-with-stellar/ · Alchemy: https://dashboard.alchemy.com | OK | Varía | Correo | Si falla alguno |

---

## 8. Grupo 7: Infraestructura propia

| Proveedor | Para qué | Enlace exacto | Estado | Sandbox / costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **GitHub (organización)** | Repos (hoy el repo de Mongli.mou **no tiene remoto**), CI, issues, entregables públicos para el SCF | https://github.com/signup · Nueva organización: https://github.com/organizations/plan | Bloqueado por bot (abre en navegador) | Organización gratis | Correo | **Ahora** |
| **Vercel** | Landing y dashboard (ya hay proyecto `mongli-mou`) | https://vercel.com/signup · Precios: https://vercel.com/pricing | OK | Hobby gratis. **Pro: $20 por desarrollador al mes.** Si Hobby permite uso comercial **no se dice en la doc de planes**; revisar los Términos antes de cobrar | Correo o GitHub | **Ahora** (Pro antes de mainnet) |
| **Supabase** | Postgres (ledger, RLS, pgmq, pg_cron, Vault) y autenticación | https://supabase.com/dashboard/sign-up · Precios: https://supabase.com/pricing | OK | Gratis: 2 proyectos, 500 MB, **se pausa tras 1 semana sin uso**. **Pro desde $25 al mes** | Correo o GitHub | **Ahora** (Pro en beta, para que no se pause) |
| **Upstash (Redis y QStash)** | Límites de tasa (rate limit), idempotencia rápida, colas HTTP | https://console.upstash.com/ · Precios: https://upstash.com/pricing | OK | Redis gratis: 500K comandos al mes, 250 MB, 1 base. Pago por uso: $0.2 por 100K comandos | Correo | Beta |
| **Inngest** | Trabajos durables: reintentos de webhooks, conciliación, flujos de rampa | https://app.inngest.com/sign-up · Precios: https://www.inngest.com/pricing | OK | **Gratis: 50,000 ejecuciones al mes.** Pro: $99 al mes | Correo o GitHub | Beta (elegir este **o** Trigger.dev) |
| **Trigger.dev** | Alternativa a Inngest | https://cloud.trigger.dev/ · Precios: https://trigger.dev/pricing | OK | Gratis: $5 de cómputo al mes y 20 ejecuciones simultáneas. Hobby $10, Pro $50 | Correo o GitHub | Alternativa |
| **Sentry** | Errores y rendimiento de la API, el SDK y el dashboard | https://sentry.io/signup/ · Precios: https://sentry.io/pricing/ | OK | Developer gratis: 5,000 errores y 1 usuario. Team: $29 al mes ($26 anual) | Correo | **Ahora** |
| **Better Stack** | Monitoreo de disponibilidad y **página de estado pública** (meta del PLAN: "página de estado viva") | https://betterstack.com/ · Precios: https://betterstack.com/pricing | OK | **Gratis: 10 monitores y 1 página de estado** (1,000 suscriptores) | Correo | **Ahora** |
| **Instatus** | Alternativa para la página de estado | https://instatus.com/ · Precios: https://instatus.com/pricing | OK (`/signup` da 404; registrarse desde la portada) | Plan gratis; Pro desde $20 al mes | Correo | Alternativa |
| **Cloudflare** | DNS, WAF, protección DDoS y Turnstile (anti-bots en formularios) | https://dash.cloudflare.com/sign-up · https://www.cloudflare.com/ | Bloqueado por bot / OK | Plan gratis (lo sabemos por experiencia; no lo revisamos hoy) | Correo | Beta |
| **Dominio .mx (Akky)** | `mongli.mx` o similar; da confianza y lo piden los KYB | https://www.akky.mx/ (`/dominios/mx` redirige a la portada) | OK. Akky es registrador acreditado de .MX. `nic.mx` **no respondió** desde aquí | En la portada (con JavaScript) aparecen .COM.MX a $186.75 MXN y "Dominio MX" a $482.30 MXN por 1 año, con IVA. Confirmar en el carrito antes de pagar | Datos del titular (mejor a nombre de la empresa cuando exista) | **Ahora** (apartar el nombre) |
| **AWS (KMS)** | Llaves del servidor en KMS (Ed25519 soportado desde nov-2025 [07]) | https://aws.amazon.com/ | — | Pago por uso | Cuenta con tarjeta | Mainnet |

---

## 9. Grupo 8: Legal y cumplimiento en México

| Sitio / proveedor | Para qué | Enlace exacto | Estado | Costo | Qué piden | Prioridad |
|---|---|---|---|---|---|---|
| **SPPLD (Portal de PLD del SAT/UIF)** | Alta y registro como quien realiza **actividad vulnerable**; presentar avisos e informes | Portal: https://sppld.sat.gob.mx/pld/index.html · Sistema (alta y avisos): https://sppld.sat.gob.mx/pld/interiores/sppld.html · **Activos virtuales:** https://sppld.sat.gob.mx/pld/interiores/activos.html | OK | Gratis | e.firma vigente de la persona moral y su representante (lo usual; **confirmar con el abogado**) | Mainnet (planearlo desde la beta) |
| **Documentos de activos virtuales (UIF)** | Qué debo saber, instructivos y XSD de avisos. **El formato nuevo rige desde el 1-jun-2027** (reforma DOF del 24-sep-2026) | "¿Qué debo saber?": https://www.pld.hacienda.gob.mx/work/models/PLD/documentos/actividades/act_avi.pdf · Instructivo nuevo: https://www.pld.hacienda.gob.mx/work/models/PLD/documentos/instructivos/instructivo_avi2.xlsx · XSD nuevo (sin verificar): https://www.pld.hacienda.gob.mx/work/models/PLD/documentos/xsd/avi2.xsd · XSD vigente hasta el 31-may-2027: https://www.pld.hacienda.gob.mx/work/models/PLD/documentos/xsd/avi.xsd | El PDF y el instructivo nuevo abren bien. **El XSD nuevo (`avi2.xsd`) da 404** aunque la página oficial de activos virtuales lo enlaza; también dan 404 su ejemplo XML y la plantilla `avi2.zip`. El XSD vigente (`avi.xsd`) sí abre. Volver a intentarlo más adelante | Gratis | — | Beta (para diseñar el modelo de datos) |
| **UIF** | Información oficial de la Unidad de Inteligencia Financiera | https://www.gob.mx/uif | OK | — | — | Referencia |
| **SAT – e.firma** | Firma electrónica de la empresa y del representante: requisito para SPPLD, facturación y varios KYB | Ficha 105/CFF "Solicitud del certificado de e.firma": https://www.sat.gob.mx/gobmx/Paginas/ficha_105_cff.html · **Citas:** https://citas.sat.gob.mx/ | OK (corregido: `sat.gob.mx/portal/public/tramites/e-firma` da 404 en navegador). La ficha dice: personas físicas y morales, en oficina del SAT con cita, llevar USB y correo vigente; toman huellas, foto, iris y firma | Gratis | Persona moral (lo usual; **confirmar en la ficha del SAT**): cita, representante con su propia e.firma, acta constitutiva, poder notarial, identificación y memoria USB con el archivo `.req` | Mainnet (sacar cita en cuanto exista el acta) |
| **CNBV** | Ley Fintech (ITF), modelos novedosos y consultas | https://www.gob.mx/cnbv | OK | — | — | Referencia |
| **FinTech México (asociación)** | Red, guías y contactos regulatorios | https://www.fintechmexico.org/ | OK | Membresía (precio no revisado) | Empresa | Opcional |
| **Legal Paradox** | Despacho fintech y blockchain (su sitio dice que está rankeado en Chambers) | https://legalparadox.com/ | OK | Bajo cotización | — | **Beta** (opinión legal antes de mainnet) |
| **Ritch Mueller** | Despacho corporativo y financiero grande | https://www.ritch.com.mx/ | OK | Bajo cotización | — | Alternativa |
| **Creel** | Despacho corporativo y financiero grande | https://www.creel.mx/ | OK | Bajo cotización | — | Alternativa |
| **Galicia Abogados** | Despacho corporativo y financiero grande | https://www.galicia.com.mx/ | OK | Bajo cotización | — | Alternativa |
| **Basham** | Despacho corporativo | https://basham.com.mx/ | OK | Bajo cotización | — | Alternativa |

> **Contexto regulatorio** (detalle en [05] y PLAN §9): recibir pesos de terceros y entregar cripto es actividad vulnerable (LFPIORPI art. 17 fr. XVI). Hay avisos desde 210 UMA y datos tipo *travel rule*, que se guardan 10 años. La estrategia es que **Etherfuse sea la contraparte regulada** y Mongli.mou la capa de software, pero eso lo tiene que validar el abogado. La práctica fintech de los despachos grandes hay que confirmarla en la primera llamada; no la verificamos.

---

## 10. Orden sugerido (qué se hace cada semana)

| Cuándo | Qué | Quién |
|---|---|---|
| **Esta semana (dic 2026)** | Discord Stellar · formulario del capítulo México, Telegram y Luma · SCF Interest Form · GitHub org · Etherfuse sandbox (organización de negocio y llave) · API key de Channels testnet · Circle faucet · Resend · Didit (sandbox) · Sentry · Better Stack · apartar dominio .mx | Dev líder (técnico) y fundador (SCF y capítulo) |
| **Fase 1 · Beta en testnet (21 dic – 14 feb)** | Escribir a support@bridge.xyz y a sales@bridge.xyz (MXN) · BlindPay instancia `development` · demo de Alfred · Koywe (preguntar por Stellar) · Upstash · Inngest · Validation Cloud y Ankr · Mercury · Twilio Verify · Verificamex · OpenSanctions/OFAC · pasar Supabase a Pro · **llamada con abogado fintech** · Etherfuse: pasar a la API **v2** (la v1 muere el 17-ene-2027) | Dev líder y fundador |
| **Cuando aprueben un Instaward** | KYC del SDF (stellar.org/bd-kyc, enlace que manda el SDF) | Quien cobra |
| **Fase 4 · Mainnet (abr–jul 2027)** | Persona moral: acta, RFC, **e.firma** · Etherfuse producción (KYB) · alta en **SPPLD** · 2 RPC de pago · KMS o Turnkey · Vercel Pro · Cloudflare · Bitso Business / STP si hacen falta · comparar Incode/Veriff/Jumio | Representante legal y dev líder |

---

## 11. Lo que no pudimos confirmar (preguntar por escrito)

1. **SDF:** lista de documentos del KYC y si México tiene restricción por jurisdicción (que los awards se limiten a testnet).
2. **Etherfuse:** documentos del KYB de producción, licencia en México y correo de soporte para socios.
3. **Alfred Pay:** URL vigente del sandbox (`sandbox.alfredpay.io` no resuelve) y si su sandbox manda transacciones a Stellar testnet.
4. **Koywe:** si soporta Stellar (su documentación no lo menciona).
5. **BlindPay y Bridge:** comisiones de producción, requisitos de KYB y si el SPEI de Bridge está disponible para una empresa mexicana.
6. **OpenZeppelin Channels:** cuánto cuesta en **mainnet** (la llave se genera en https://channels.openzeppelin.com/gen según su README, pero no hay precios ni límites publicados).
7. **Turnkey:** soporte formal de Stellar.
8. **pey:** requisitos de alta y si sus términos permiten cobrar por compras de cripto.
9. **MoneyGram:** si México tiene retiro y depósito en efectivo.
10. **Vercel Hobby:** si permite uso comercial (revisar Términos).
11. **Precios no publicados:** Mercury, QuickNode para Stellar, Nubarium, Verificamex por consulta.
12. **UIF:** cómo consulta un sujeto obligado la Lista de Personas Bloqueadas, y cuándo publican bien el XSD nuevo de activos virtuales (`avi2.xsd` da 404).
13. **Nodies:** si sus endpoints públicos de Stellar siguen activos (no respondieron en la revisión).

---

## 12. Fuentes (abiertas el 4-dic-2026)

- SCF: https://communityfund.stellar.org/ · https://stellar.org/blog/ecosystem/introducing-scf-v7 · https://stellar.gitbook.io/scf-handbook/governance/verified-members
- Capítulo México: https://stellar.gitbook.io/ambassador-program/chapters/latin-america/mexico-chapter
- KYC del SDF: https://stellar.org/bd-kyc
- Etherfuse: https://docs.etherfuse.com/test-environment.md · https://docs.etherfuse.com/initial-setup.md
- BlindPay: https://blindpay.com/docs/overview · https://blindpay.com/docs/learn/instances.md · https://blindpay.com/docs/llms.txt
- Bridge: https://apidocs.bridge.xyz/get-started/introduction/quick-start/setting-up-sandbox.md · https://apidocs.bridge.xyz/get-started/guides/move-money/mxn-spei-integration-guide.md · https://apidocs.bridge.xyz/get-started/guides/move-money/supported-blockchains.md
- Alfred: https://alfred.gitbook.io/alfred-integration-docs · https://alfred.gitbook.io/alfred-integration-docs/llms.txt
- Koywe: https://docs.koywe.com/ · https://docs.koywe.com/llms-full.txt
- MoneyGram: https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps · https://xramps.moneygram.com/ops/developer/
- pey: https://docs.pey.mx/
- Didit: https://didit.me/pricing · https://didit.me/pricing.json
- Verificamex: https://verificamex.com/ · Nubarium: https://nubarium.com/
- OFAC: https://ofac.treasury.gov/sanctions-list-service · OpenSanctions: https://www.opensanctions.org/licensing/
- Twilio: https://www.twilio.com/en-us/verify/pricing · https://www.twilio.com/en-us/sms/pricing/mx
- Resend: https://resend.com/pricing · Postmark: https://postmarkapp.com/pricing
- OpenZeppelin: https://docs.openzeppelin.com/relayer/plugins/channels · https://www.openzeppelin.com/news/expanding-stellar-support-with-relayer-service · Defender: https://www.openzeppelin.com/news/doubling-down-on-open-source-and-phasing-out-defender · https://www.openzeppelin.com/news/defender-sunset-faq
- Launchtube: https://github.com/stellar/launchtube · Smart Account Kit: https://github.com/stellar/smart-account-kit
- Turnkey: https://www.turnkey.com/pricing
- RPC: https://developers.stellar.org/docs/data/apis/rpc/providers · https://www.validationcloud.io/ · https://www.quicknode.com/docs/stellar · https://www.quicknode.com/chains/stellar
- Indexadores: https://mercurydata.app/ · https://docs.goldsky.com/chains/stellar · https://subquery.network/doc/indexer/quickstart/quickstart_chains/stellar.html
- Infraestructura: https://supabase.com/pricing · https://vercel.com/pricing · https://vercel.com/docs/plans/hobby · https://upstash.com/pricing · https://www.inngest.com/pricing · https://trigger.dev/pricing · https://sentry.io/pricing/ · https://betterstack.com/pricing · https://instatus.com/pricing
- Legal: https://sppld.sat.gob.mx/pld/index.html · https://sppld.sat.gob.mx/pld/interiores/activos.html · https://citas.sat.gob.mx/ · https://www.sat.gob.mx/gobmx/Paginas/ficha_105_cff.html · https://www.sat.gob.mx/gobmx/Paginas/Ficha_43_cff.html
- OpenZeppelin Channels (llaves testnet y mainnet): https://github.com/OpenZeppelin/relayer-plugin-channels (README, sección "Generate API Keys")
- Openpay: https://www.openpay.mx/documentacion
- Investigación previa del repo: [04] SCF e Instawards, [05] Etherfuse y rampas MXN, [06] Stellar core e infraestructura, [07] infraestructura como servicio, PLAN.md

---

## 13. Mensaje listo para el equipo (WhatsApp / Slack)

Copiar y pegar tal cual. Todos los enlaces se abrieron el 4-dic-2026.

```
Equipo, para arrancar Mongli.mou en testnet necesitamos abrir estas cuentas ESTA SEMANA (antes del viernes 11 de diciembre).
Reglas: usen el correo del equipo (no el personal), activen 2FA y NO pasen llaves por chat: van al gestor de contraseñas.
Ninguna cuesta dinero para abrirla ni pide empresa constituida (todas tienen plan gratis; CoDi/pey no tiene sandbox y se prueba con cobros reales de $0.01).

STELLAR Y FONDEO (todos):
1) Discord de Stellar Developers; entren a #mexico y #latam: https://discord.com/invite/stellardev
2) Formulario del capítulo Stellar México (por aquí salen los Instawards): https://forms.clickup.com/90131604307/f/2ky468uk-22693/GDSBIVKQ86I7ERFBNT
   Telegram: https://t.me/StarMakerAmbassadorss  ·  Eventos: https://luma.com/StarMakerLATAM
3) SCF Interest Form (lo llena el fundador): https://communityfund.stellar.org/  -> botón "Indicate Your Interest"

TÉCNICO (dev líder):
4) Etherfuse sandbox: https://sandbox.etherfuse.com/sign-up  -> crear ORGANIZACIÓN de negocio -> "Approve KYB" -> crear API key (en la cuenta personal no deja)
5) Llave de testnet para patrocinar comisiones (OpenZeppelin Channels): https://channels.openzeppelin.com/testnet/gen  (cada vez que se abre crea una llave nueva: ábranla UNA vez y guarden la llave)
6) USDC de prueba: https://faucet.circle.com/  ·  Laboratorio de Stellar: https://lab.stellar.org/
7) Organización de GitHub: https://github.com/organizations/plan
8) Correos transaccionales: https://resend.com/signup
9) KYC (sandbox gratis): https://business.didit.me/
10) Errores: https://sentry.io/signup/  ·  Página de estado: https://betterstack.com/

NO se registren en Launchtube ni en OpenZeppelin Defender: ya no existen.

Lista completa con costos y prioridades: docs/investigacion/11-proveedores-registro.md
Cuando terminen, contesten con "listo + qué cuentas abrieron".
```
