# Checklist del equipo: Instawards (BAF × Stellar, cohorte de diciembre 2026)

> Actualizado el 11 de diciembre de 2026.
> **La solicitud se envió el 7 de diciembre de 2026.** Ahora toca esperar la respuesta, dar seguimiento y preparar el sprint (4 de enero al 2 de febrero de 2027).
> Plantillas con las que se preparó la solicitud: [APPLICATION.md](APPLICATION.md), [SOW.md](SOW.md) (de ahí salen SOW.pdf y SOW.docx), [BUDGET.md](BUDGET.md) y [EVIDENCE.md](EVIDENCE.md). Las versiones enviadas, con los datos del equipo, no están en el repo (ver sección 1). El alcance del sprint está en el SOW: entregables y metas en §4.1, semanas en §5.1 y evidencia en §6.

## 0. Dónde estamos

- **Instawards no es un concurso.** Cada solicitud se aprueba o se rechaza por separado: BAF la revisa y la SDF decide (normalmente en 3 a 5 días hábiles).
- **El sitio en vivo coincide con la solicitud.** `bash docs/instawards/build/verify_live.sh` da **28 de 28** contra producción (11-dic-2026).
- **Los textos del sitio dicen la verdad.** Lo que todavía no existe (Etherfuse, la base de datos desplegada, el ledger, SEP-24/38, CoDi, la conciliación, los reembolsos, el KYC y el patrocinio de comisiones) aparece como planeado o simulado. El depósito por SPEI y el retiro son simulados. Lo que sí es real, en la testnet de Stellar, es la liquidación de la rampa (un pago desde nuestra cuenta `GDPGQ…NAW2K`), los pagos, los saldos reclamables y las wallets con passkey.
- **Lo que falta es el trabajo del sprint.** Hoy no hay código de Etherfuse, no hay base de datos desplegada ni patrocinador de comisiones en el servidor. Eso es justo lo que financia el SOW.

## 1. Lo que se envió (anotarlo en privado)

Hay que dejar por escrito **qué se mandó exactamente**, porque el informe final tiene que coincidir. Va en `docs/instawards/private/`, que git ignora y **nunca se sube**:

- [ ] Monto pedido (USD 5,000 con los tres entregables, o USD 3,600 con el plan B de BUDGET.md §6).
- [ ] Fecha de inicio que quedó en el formulario.
- [ ] Respuestas de la sección *Fit* (participación en el capítulo, etapa, conversaciones con usuarios y dedicación).
- [ ] Datos de la Chapter Lead que quedaron en el formulario (solo con su permiso).
- [ ] Integrantes y rol de cada uno, y cómo se reparten las ~125 horas.
- [ ] Captura de la confirmación del envío.

## 2. Mientras llega la respuesta (diciembre)

| # | Acción | Por qué | Quién | Hecho |
|---|---|---|---|---|
| D1 | Si **para el 15 de diciembre** no hay respuesta, escribir al contacto de BAF que da la página de Instawards, con el nombre del proyecto y la fecha de envío. | El plazo normal es de 3 a 5 días hábiles. | Equipo | [ ] |
| D2 | **Participar activamente en el capítulo Stellar México**: ir a eventos, presentar la demo y entrar al Discord y al Telegram del capítulo. | Es requisito de elegibilidad, y la Chapter Lead da seguimiento al sprint. | Equipo | [ ] |
| D3 | **Abrir la cuenta del sandbox de Etherfuse** (sección 5) y revisar qué activo entrega en Stellar testnet (¿CETES o USDC?). | El SOW (§4.3) promete crear la cuenta del sandbox antes del sprint, y la semana 1 (4 al 10 de enero) debe terminar con la primera cotización del sandbox por la API de Mongli.mou (§5.1). Además, su API v1 se apaga el 17 de enero de 2027: hay que usar la v2. | Equipo | [ ] |
| D4 | **Crear el proyecto de Supabase con una cuenta del equipo** (la del correo de D6) y guardar `DATABASE_URL` en Vercel. Ojo: el plan gratis se pausa tras una semana sin uso; si se crea en diciembre, reactivarlo el 4 de enero (después lo mantiene activo la vigilancia de D10, como dice BUDGET.md §7). | El Entregable 3 y las órdenes del Entregable 1 necesitan una base de datos real. | Equipo | [ ] |
| D5 | **Ajustes de GitHub:** proteger la rama `main`, encender las alertas de Dependabot y el reporte privado de vulnerabilidades (SECURITY.md lo pone como primer canal, «cuando esté activado»). | Son minutos y cierran huecos que un revisor puede ver. | Equipo | [ ] |
| D6 | **Correo del equipo**, distinto de los personales. | Para dar de alta proveedores, recibir reportes de seguridad y firmar los consentimientos. Luego se publica primero en `public/.well-known/security.txt` y en la sección de divulgación de `/seguridad`, y se actualiza SECURITY.md (que hoy dice que no hay buzón de seguridad). | Equipo | [ ] |
| D7 | **Empezar a buscar gente:** al menos 2 desarrolladores de fuera y 5 pilotos (desarrolladores o negocios pequeños). | Son metas medibles de los tres entregables y no se consiguen en la última semana. | Equipo | [ ] |
| D8 | **Aviso de privacidad y formato de consentimiento**, revisados por un abogado, antes de la primera sesión con pilotos. | La ley pide el aviso antes de juntar datos personales. Hoy solo hay un borrador que dice «NO PUBLICAR». | Equipo + abogado | [ ] |
| D9 | **Decidir lo que `docs/sprint/D1-diseno.md` deja abierto:** la ruta (`/ramp/orders` o `/ramps/orders`), si se agregan los estados `claimable` y `canceled`, y cómo se nombran los activos. | Sin esto no se pueden escribir la migración, el cliente de Etherfuse ni el SDK. | Equipo (Claude propone) | [ ] |
| D10 | **Vigilancia cada 5 minutos.** Abrir una cuenta gratuita de un servicio de monitoreo externo. | El SOW promete sondas cada 5 minutos y 14 días o más de historial en `/estado` al 2 de febrero. Va en la semana 1 (SOW §5.1); el 19 de enero es el último día que todavía da 14 días. El SOW dice «from a GitHub Actions schedule», pero ese cron no es confiable: `vigilancia.yml` está programado cada hora y del 8 al 11 de diciembre corrió solo 6 veces en unas 80 horas. Si se usa un servicio externo, avisarle a la Chapter Lead y decirlo en el informe final como cambio respecto al SOW. | Equipo abre la cuenta; Claude conecta | [ ] |

## 3. Si aprueban

- [ ] **KYC de la SDF** antes de cualquier pago, por el enlace que manda la SDF. Tener a la mano la identificación vigente de quien recibe el pago.
- [ ] Confirmar que la **wallet G de mainnet** del formulario está activada (con al menos 1 XLM) y que la frase de recuperación está guardada en papel, en dos lugares. **Nunca** en foto, nube, chat ni repo.
- [ ] El pago llega en XLM, al tipo XLM/USD de CF Benchmarks del día del pago (BUDGET.md); el XLM sube y baja y esa variación no está presupuestada.
- [ ] Acordar con la Chapter Lead cómo y cuándo se revisa el avance y la evidencia.
- [ ] Empezar el sprint el 4 de enero con lo de la sección 4.

## 4. El sprint (4 de enero al 2 de febrero de 2027)

Semana por semana está en SOW §5.1. Estas son las metas que se van a revisar (SOW §4.1) y la evidencia que se entrega (SOW §6):

**Entregable 1 · Rampa con el sandbox de Etherfuse v2 por la API de Mongli.mou**
- [ ] Cliente de Etherfuse v2: organización, persona de KYC de prueba, cuentas CLABE y de wallet, cotizaciones.
- [ ] Órdenes guardadas en la base, con Idempotency-Key obligatoria y máquina de estados.
- [ ] Webhooks de Etherfuse verificados (HMAC sobre JSON canónico), sin repetidos y confirmados con una consulta.
- [ ] Eventos `ramp.order.*` según el estado de Etherfuse (funded, completed, failed, expired), con reintentos guardados en la base.
- [ ] `/reclamar` acepta los saldos reclamables que deja Etherfuse.
- [ ] Quitar el candado que solo acepta USDC y XLM si el sandbox entrega otro activo.
- [ ] `/rampas` con la etiqueta «Etherfuse sandbox · testnet».
- [ ] **20 o más órdenes completadas** del sandbox (de 100 a 500 MXN cada una) en `/evidencia`, cada una con el ID de orden de Etherfuse, monto, activo y su hash en stellar.expert, separadas de las liquidaciones en testnet que el equipo hizo antes del sprint.
- [ ] **2 o más desarrolladores de fuera** completan una orden desde el quickstart (sus IDs de orden, con su permiso, en el informe final).
- [ ] Pruebas: la misma Idempotency-Key devuelve la misma orden y una firma de webhook inválida da 401.
- [ ] Quickstart con un ejemplo de verificación de webhooks en Node y **video de 2 minutos**.

**Entregable 2 · Módulo de passkey y patrocinador de comisiones en `@mongli/sdk`** (no aplica con el plan B)
- [ ] Módulo de passkey reutilizable, con reconexión desde otro dispositivo.
- [ ] Patrocinador de comisiones en el servidor (testnet), con límite por wallet guardado en la base, lista de contratos permitidos y comisión máxima.
- [ ] App de ejemplo, documentación, pruebas en CI y release con etiqueta.
- [ ] **30 o más wallets con passkey** creadas por el patrocinador, **5 o más de ellas de pilotos de fuera del equipo** (contadas aparte), y **30 o más transacciones patrocinadas**, visibles en el historial de la cuenta patrocinadora en stellar.expert.
- [ ] La app de ejemplo corre desde el README en menos de 15 minutos.

**Entregable 3 · Persistencia, conciliación, disponibilidad y pilotos**
- [ ] El esquema que ya existe, desplegado en Supabase con un rol de permisos mínimos.
- [ ] Las pruebas de la base en CI contra un Postgres real (hoy corren en PGlite en memoria), con una prueba de carrera, y CI en verde.
- [ ] Asientos del ledger por orden, con revisión de suma cero por activo.
- [ ] Conciliación ledger ↔ Horizon publicada en `/evidencia` con su SQL. Meta: 100 % de las órdenes del sprint con su hash de entrega en la cadena y 0 registros sin pareja entre el ledger y Horizon.
- [ ] Llaves de prueba guardadas y revocables (prefijo + SHA-256).
- [ ] Vigilancia cada 5 minutos desde la semana 1, con **14 días o más de historial** en `/estado` (ver D10: el SOW dice GitHub Actions; si se usa otro servicio, se avisa).
- [ ] **5 sesiones con pilotos**, con consentimiento y un resumen anónimo en el repo.

**Al cierre:** informe final con cada ID de orden, hash y métrica, y lo que no se logró dicho tal cual.

## 5. Cuenta del sandbox de Etherfuse

1. Registrarse en https://sandbox.etherfuse.com/sign-up con el correo del equipo (D6).
2. Crear la organización de negocio y aprobar el KYB simulado.
3. Crear la llave de API (`api_sand_…`) y guardarla **solo** en `.env.local` y en Vercel. **Nunca** en el repo, ni en un chat o un correo.
4. Revisar `supported_assets` en Stellar y anotar qué activo entrega (CETES o USDC). Eso decide el punto «quitar el candado» del Entregable 1.
5. Usar la API **v2** (la v1 se apaga el 17 de enero de 2027; ver `docs/sprint/etherfuse-v1-v2.md`).

## 6. Si rechazan o piden cambios

- **Si piden menos monto:** pasar al plan B de BUDGET.md §6 (Entregables 1 y 3, USD 3,600, 90 h). El Entregable 2 queda para el siguiente Instaward. Cambiar a la vez el SOW, el campo de presupuesto y el monto pedido (BUDGET.md §6), y quitar de `/evidencia` el conteo de wallets patrocinadas.
- **Si el motivo es la participación en el capítulo:** seguir con D2 y volver a solicitar en la siguiente cohorte.
- **En cualquier caso**, D3, D4 y D9 sirven igual: son la base del producto con o sin beca.

## 7. Reglas que no cambian

- **Todo es testnet.** No se mueve dinero real hasta tener empresa, opinión legal y Etherfuse en producción.
- **No inventar nada:** usuarios, eventos, socios, métricas ni nombres. Si algo no se logró, el informe lo dice.
- **Ningún secreto en el repo** (llaves de Stellar, de Etherfuse, de Supabase ni tokens). Si uno se filtra, se cambia en el proveedor: borrarlo del repo no basta.
- **Cuentas propias del equipo** para todo lo de este proyecto, separadas de las de cualquier otra organización.
- **No publicar `@mongli/sdk` en npm** hasta decidir el nombre del paquete y crear la organización con 2FA.
- Lo que hace Claude se revisa antes de subirlo. Los formularios, los correos y las firmas los hace una persona del equipo.

## 8. Comprobar el sitio

`docs/instawards/build/verify_live.sh` solo hace peticiones GET: no crea nada, no mueve fondos y no envía formularios. Revisa que el sitio diga lo mismo que la solicitud.

```bash
bash docs/instawards/build/verify_live.sh                        # producción (11-dic-2026: 28/28)
bash docs/instawards/build/verify_live.sh http://localhost:3019   # código local con next start
```
