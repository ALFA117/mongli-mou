# Checklist del equipo: Instaward aprobado (BAF × Stellar, cohorte de diciembre 2026)

> Actualizado el 24 de diciembre de 2026.
> **Aprobado el 14 de diciembre de 2026: USD 5,000 pagados en XLM.** El 24 de diciembre BAF compartió en el grupo el SOW aprobado: es **`SOW-oficial`**, la versión de **20 órdenes** (el resumen está en [APPROVED-SCOPE.md](APPROVED-SCOPE.md)). Los otros SOW, BUDGET y APPLICATION de esta carpeta son borradores que no se enviaron.
> **Sprint: del 4 de enero al 2 de febrero de 2027.** La página del equipo con todas las tareas: https://mongli-equipo.vercel.app (los datos están en [`equipo/tareas.json`](../../equipo/tareas.json)).

## 0. Dónde estamos

- [x] Solicitud enviada (7 de diciembre de 2026).
- [x] Aprobación por correo de la SDF (14 de diciembre de 2026).
- [x] KYC en Persona de cada integrante y formulario de Airtable con el W-8BEN y la wallet (enviados el 17 de diciembre).
- [x] BAF confirmó cuál es el SOW aprobado (24 de diciembre): el de 20 órdenes.
- [ ] Transacción de prueba de la SDF a la wallet del equipo. Avisan por correo. **El pago quedó programado para enero** (Fer, 24 de diciembre).
- [ ] Confirmar la transacción de prueba (contestando el correo) y mandar captura al grupo de Telegram del seguimiento.
- [ ] Pago completo, en una sola transferencia.
- [ ] Checkpoint 1 con BAF: **dos semanas después de recibir los fondos**.
- [ ] Checkpoint 2 con BAF: **cuatro semanas después de recibir los fondos**.
- [ ] Formulario de cierre con la evidencia del trabajo (llega al terminar las cuatro semanas).

> **Vacaciones de BAF y Stellar: del 23 de diciembre al 4 de enero.** Fer pidió seguir avanzando con el SOW y juntar evidencia: «al ser aceptados el pago está seguro».

## 1. Antes del 4 de enero

| # | Acción | Por qué | Hecho |
|---|---|---|---|
| P1 | Revisar el correo de quien recibe el pago, incluida la carpeta de spam. | Ahí llega el aviso de la transacción de prueba. | [ ] |
| P2 | No mover ni vaciar la wallet. La frase de recuperación la guarda solo quien recibe el pago, en papel y en dos lugares. | La SDF no repone fondos perdidos. | [ ] |
| P3 | Saber desde cuándo cuentan los plazos. Respondido: los checkpoints cuentan desde que se reciben los fondos. | El trabajo que se reporta tiene que caer dentro del sprint. | [x] |
| P4 | **Cuenta del sandbox de Etherfuse** (sección 4): KYB aprobado y llave de API. | Sin ella no arranca el Entregable 1. **18 de diciembre: cuenta creada y KYB solicitado.** | [~] |
| P5 | **Crear la organización `mongli-mou` en npm con 2FA** (el scope `@mongli` ya tiene otro dueño; el SDK se publica como `@mongli-mou/sdk`). | El Entregable 2 promete un release con etiqueta; publicarlo en npm es lo natural. | [ ] |
| P6 | Revisar las decisiones de `docs/sprint/D1-decisiones.md` con el SOW de 20: **ahora sí hay base de datos** (decisión 3) e `Idempotency-Key` obligatorio en nuestra API. | Se escribieron pensando en la versión sin base de datos. | [ ] |
| P7 | Ajustes de GitHub: `main` protegida (hecho el 24 de diciembre) y Diego con acceso (hecho). Falta encender las alertas de seguridad de Dependabot, el escaneo de secretos y el reporte privado de vulnerabilidades. | Quien revise el repo lo ve. | [~] |
| P8 | Ver con un contador si quien recibe el pago tiene que declararlo en México. | Cada quien responde por sus impuestos donde vive. No frena el pago. | [ ] |
| P9 | Conseguir **5 pilotos** y **2 desarrolladores externos** desde ya (nombres solo con su permiso). | Son metas del SOW y dependen de otras personas. | [ ] |
| P10 | Encender las **sondas de uptime de 5 minutos** el primer día del sprint. | Se piden **14 días** de historial en `/estado`; si se encienden tarde no alcanzan. | [ ] |

## 2. El sprint: lo que prometimos

**Entregable 1 · Rampa con el sandbox de Etherfuse v2 (USD 2,200)**
- [ ] Cliente de Etherfuse v2 (organización, persona de prueba de KYC, cuentas de pago CLABE y wallet, cotizaciones).
- [ ] Órdenes guardadas con `Idempotency-Key` obligatorio y máquina de estados; repetir la llave devuelve la misma orden.
- [ ] Webhooks de Etherfuse verificados (HMAC-SHA256), sin duplicados y confirmados; una firma inválida devuelve 401.
- [ ] Eventos `ramp.order.*` hacia el cliente, con reintentos guardados.
- [ ] Entregas como claimable balance visibles en `/reclamar`.
- [ ] Widget con la etiqueta «Etherfuse sandbox · testnet», quickstart y video de demo de 2 minutos.
- [ ] **20 o más órdenes completadas** en el sandbox (100–500 MXN), cada una con su hash en stellar.expert y listadas en `/evidencia`.
- [ ] **2 o más desarrolladores externos** completan una orden siguiendo el quickstart.

**Entregable 2 · Passkey y patrocinador de comisiones en `@mongli-mou/sdk` (USD 1,400)**
- [x] Módulo de passkey para el navegador (`@mongli-mou/sdk/passkey`), construido antes del sprint (PR #10).
- [x] Patrocinador de comisiones de testnet con límite por wallet, lista de llamadas permitidas y comisión máxima, en producción (PR #10).
- [x] Pruebas de la política del patrocinador en la CI.
- [ ] Reconectar la wallet desde un segundo dispositivo sincronizado (probado de verdad).
- [ ] App de ejemplo en Next.js que corra desde el README en menos de 15 minutos.
- [ ] Release con etiqueta (y publicación en npm).
- [ ] **30 o más wallets** creadas con el patrocinador, **5 o más de pilotos fuera del equipo** (contadas aparte), y **30 o más transacciones patrocinadas**, con el conteo en `/evidencia`.

**Entregable 3 · Persistencia, conciliación, uptime y piloto (USD 1,400)**
- [ ] El esquema de Postgres que ya existe, en Supabase, con un rol de mínimo privilegio.
- [ ] Pruebas de base de datos en la CI contra Postgres real, con una prueba de carrera.
- [ ] Asientos contables por orden con verificación de suma cero por activo.
- [ ] Conciliación de cada orden del sprint contra su entrega en Horizon, con el SQL publicado: **100 % conciliadas, 0 sin pareja**.
- [ ] Llaves de API de prueba persistentes y revocables.
- [ ] Sondas de uptime cada 5 minutos con **14 o más días** de historial en `/estado`.
- [ ] **5 sesiones de piloto** documentadas (resumen anónimo en el repo).

**Fuera de alcance:** mainnet y dinero real, custodia de fondos, licencias, KYC/KYB de producción, retiros con Etherfuse, Anchor Platform (SEP-24/38), contratos propios de Soroban y auditorías, CoDi, apps móviles nativas, marketing e incentivos pagados.

## 3. Plan de cuatro semanas (4 de enero al 2 de febrero de 2027)

| Semana | Trabajo | Resultado esperado |
|---|---|---|
| 1 · 4–10 ene | Llave del sandbox y cliente de Etherfuse v2; Supabase con el esquema y el rol; pruebas de base de datos en la CI; llaves de API persistentes; sondas de uptime. | Primera cotización del sandbox por nuestra API; CI en verde contra Postgres real. |
| 2 · 11–17 ene | Órdenes sobre Etherfuse (guardadas, `Idempotency-Key`, máquina de estados); webhooks entrantes; asientos con suma cero; conciliación ledger ↔ Horizon. | Primera orden completada con hash en stellar.expert y conciliada. **Checkpoint 1 si los fondos llegan al inicio.** |
| 3 · 18–24 ene | Eventos `ramp.order.*` con reintentos; entregas en `/reclamar`; widget; módulo de passkey y patrocinador (ya adelantados). | Primeras wallets patrocinadas del sprint. |
| 4 · 25 ene – 2 feb | Quickstart y ejemplo de webhook; sesiones con 2 desarrolladores externos; app de ejemplo, docs y release del SDK; `/evidencia` completa; 5 pilotos; video; reporte de cierre. | Todas las metas medidas y publicadas. **Checkpoint 2 y formulario de cierre.** |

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
