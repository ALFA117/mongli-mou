# Checklist del equipo: Instaward aprobado (BAF × Stellar, cohorte de diciembre 2026)

> Actualizado el 19 de diciembre de 2026.
> **Aprobado el 14 de diciembre de 2026: USD 5,000 pagados en XLM.** El alcance aprobado está en [APPROVED-SCOPE.md](APPROVED-SCOPE.md). Los demás documentos de esta carpeta (SOW, BUDGET y APPLICATION) son borradores que no se enviaron; si dicen otra cosa, manda APPROVED-SCOPE.md.

## 0. Dónde estamos

- [x] Solicitud enviada (7 de diciembre de 2026).
- [x] Aprobación por correo de la SDF (14 de diciembre de 2026).
- [x] KYC en Persona de cada integrante y formulario de Airtable con el W-8BEN y la wallet (enviados el 17 de diciembre).
- [ ] Transacción de prueba de la SDF a la wallet del equipo. Avisan por correo.
- [ ] Confirmar la transacción de prueba (contestando el correo) y mandar captura al grupo de Telegram del seguimiento.
- [ ] Pago completo, en una sola transferencia. Según el formulario, dentro de los 14 días después de validar los formularios fiscales.
- [ ] Checkpoint 1 con BAF: **dos semanas después de recibir los fondos**.
- [ ] Checkpoint 2 con BAF: **cuatro semanas después de recibir los fondos**.
- [ ] Formulario de cierre con la evidencia del trabajo (llega al terminar las cuatro semanas). Stellar hace la revisión final con eso y con lo registrado en los checkpoints.

> **Vacaciones de BAF y Stellar: del 23 de diciembre al 4 de enero.** Lo que se pregunte en esos días se contesta al regreso. Desde el 4 de enero los revisores escriben para ver el KYC, confirmar si llegaron los fondos y agendar el checkpoint 1. Si el KYC termina o los fondos llegan durante las vacaciones, hay que avisar en el grupo de Telegram. Todos los integrantes del equipo deben estar en el grupo.

## 1. Mientras llega el pago

| # | Acción | Por qué | Hecho |
|---|---|---|---|
| P1 | Revisar el correo de quien recibe el pago, incluida la carpeta de spam. | Ahí llega el aviso de la transacción de prueba. | [ ] |
| P2 | No mover ni vaciar la wallet. La frase de recuperación la guarda solo quien recibe el pago, en papel y en dos lugares. | La SDF no repone fondos perdidos. | [ ] |
| P3 | ~~Preguntar desde cuándo cuentan los plazos.~~ Respondido el 18 de diciembre: los checkpoints cuentan desde que se reciben los fondos (2 y 4 semanas). | El trabajo que se reporta tiene que caer dentro del sprint. | [x] |
| P4 | **Abrir la cuenta del sandbox de Etherfuse** (sección 4) y sacar la llave de API. | Sin ella no arranca el Entregable 1, que es el que más pesa. Desde diciembre el KYB del sandbox lo aprueba una persona de Etherfuse, así que puede tardar días. **18 de diciembre: cuenta creada y KYB solicitado; falta que Etherfuse lo apruebe y crear la llave.** | [~] |
| P5 | **Crear la organización `@mongli` en npm con 2FA.** | El Entregable 2 promete publicar el SDK en npm. | [ ] |
| P6 | Aprobar o cambiar las 10 decisiones propuestas en `docs/sprint/D1-decisiones.md` (ruta, organización, estados, activo CETES, trustline, webhooks, evidencia). | Hay que tenerlo antes de escribir el cliente de Etherfuse. | [ ] |
| P7 | **Ajustes de GitHub:** proteger `main`, encender Dependabot y el reporte privado de vulnerabilidades. | Son minutos y quien revise el repo lo ve. | [ ] |
| P8 | Ver con un contador si quien recibe el pago tiene que declararlo en México. | La SDF dice que cada quien responde por sus impuestos donde vive. No frena el pago. | [ ] |

## 2. El sprint: lo que prometimos

**Entregable 1 · Etherfuse API v2 sandbox (USD 2,500)**
- [ ] Una orden creada con `POST /api/v1/ramp/orders` la procesa el sandbox de Etherfuse y termina con un hash de testnet **entregado por el proveedor**, en lugar de nuestra cuenta.
- [ ] **10 o más órdenes del sandbox** en `/evidencia`, cada una con su hash verificable en stellar.expert y separadas de las liquidaciones propias que hicimos antes del sprint.
- [ ] Video de una orden de principio a fin.
- [ ] Commits y PRs públicos en el repo.

**Entregable 2 · Passkey y patrocinador de comisiones en `@mongli/sdk` (USD 1,500)**
- [ ] Módulo de passkey para el navegador y módulo de patrocinio de comisiones para wallets de passkey.
- [ ] **SDK publicado en npm**, con etiqueta en el repo y README con ejemplos que funcionen.
- [ ] **3 o más transacciones firmadas con passkey y con comisión patrocinada**, visibles en el explorador.

**Entregable 3 · Conciliación y reporte (USD 1,000)**
- [ ] Script de conciliación con pruebas, que empata cada orden del sprint con su hash en la cadena y marca las que no cuadran.
- [ ] Reporte en el repo con el **100 % de las órdenes conciliadas** (o las excepciones y por qué).

**Fuera de alcance:** mainnet y dinero real, SPEI real, retiros, base de datos y ledger de producción, contratos propios de Soroban, y KYC o licencias propios.

## 3. Plan de cuatro semanas desde que llegan los fondos (con los dos checkpoints en mente)

| Días | Trabajo | Para la reunión |
|---|---|---|
| 1–7 | Llave del sandbox, cliente de Etherfuse v2, crear órdenes y consultar su estado. | — |
| 8–14 | Flujo completo con hashes entregados por Etherfuse, publicados en `/evidencia`. | **Checkpoint 1 (semana 2): primeras órdenes del sandbox con hash en `/evidencia`.** |
| 15–21 | Módulo de passkey y patrocinador en el SDK, con pruebas y ejemplos. Publicación en npm. | — |
| 22–28 | Conciliación y reporte, 10 o más órdenes por el flujo completo, video y cierre. | **Checkpoint 2 (semana 4) y formulario de cierre: los tres entregables con su evidencia.** |

## 4. Cuenta del sandbox de Etherfuse

1. Registrarse en https://sandbox.etherfuse.com/sign-up con el correo del equipo.
2. Crear la organización de negocio y pulsar **«Approve my business»**. Eso manda una solicitud que aprueba el equipo de Etherfuse; sin ella no hay llave ni cotizaciones.
3. Crear la llave de API (`api_sand_…`) y guardarla **solo** en `.env.local` y en Vercel. **Nunca** en el repo ni en un chat.
4. Con la llave, pedir `GET /me` y `GET /supported_assets?chain=stellar` y anotar en `docs/sprint/D1-decisiones.md` el ID de la organización y el identificador de CETES. En Stellar el sandbox entrega CETES; USDC solo con un swap después.
5. Usar la API **v2**: la v1 se apaga el 17 de enero de 2027 (ver `docs/sprint/etherfuse-v1-v2.md`).

## 5. Después del sprint

- **Instawards de seguimiento:** hasta USD 15,000 en total, sumando este. No son automáticos: dependen de que el sprint salga bien y de que la Chapter Lead lo confirme.
- **SCF Build Award:** hasta USD 150,000 en XLM, por tramos. Se empieza con el formulario de interés en communityfund.stellar.org.

## 6. Reglas que no cambian

- **Todo es testnet.** No se mueve dinero real hasta tener empresa, opinión legal y Etherfuse en producción.
- **No inventar nada:** usuarios, órdenes, métricas ni nombres. Si algo no se logró, el reporte lo dice.
- **Ningún secreto en el repo:** ni llaves de Stellar, ni de Etherfuse, ni tokens de npm. Si uno se filtra, se cambia en el proveedor; borrarlo del repo no basta.
- **Cuentas propias del equipo** para todo lo de este proyecto, separadas de las de cualquier otra organización.
- Lo que hace Claude se revisa antes de subirlo. Los formularios, los correos y las firmas los hace una persona del equipo.

## 7. Comprobar el sitio

`docs/instawards/build/verify_live.sh` solo hace peticiones GET: no crea nada ni mueve fondos.

```bash
bash docs/instawards/build/verify_live.sh                        # producción
bash docs/instawards/build/verify_live.sh http://localhost:3019   # código local con next start
```
