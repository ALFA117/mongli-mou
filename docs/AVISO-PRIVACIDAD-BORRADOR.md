# Aviso de privacidad integral de Mongli.mou · BORRADOR

> **NO PUBLICAR.** Este es un borrador de trabajo redactado con ayuda de IA el 4 de diciembre de 2026. **No se publica en el sitio ni se muestra a usuarios hasta que un abogado en protección de datos personales lo revise y apruebe.** No es asesoría legal.
>
> Los textos entre corchetes `[ASÍ]` son datos que todavía no existen (no hay empresa constituida, domicilio ni correo del equipo) o decisiones pendientes. Las notas que empiezan con **Nota para revisión** se borran antes de publicar.

## Base legal verificada (para quien revise)

| Punto | Qué encontramos | Fuente (consultada el 4-dic-2026) |
|---|---|---|
| Ley vigente | **Nueva** Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP), publicada en el DOF el **20 de marzo de 2025**; abrogó la ley del 5 de julio de 2010 y entró en vigor al día siguiente de su publicación | Texto vigente de la Cámara de Diputados: https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf (transitorios Primero y Segundo del decreto) |
| Última reforma | DOF **14-11-2025**, de homologación con el Código Nacional de Procedimientos Civiles y Familiares | https://www.diputados.gob.mx/LeyesBiblio/ref/lfpdppp.htm |
| Autoridad | **Secretaría Anticorrupción y Buen Gobierno** (art. 2, fr. XV); el INAI dejó de existir y sus funciones pasaron a otros entes (transitorio Cuarto del decreto) | Mismo texto |
| Contenido mínimo del aviso | Art. 15, fr. I a VI: identidad y domicilio del responsable; datos tratados, identificando los sensibles; finalidades, distinguiendo las que requieren consentimiento; opciones para limitar uso o divulgación; medios para ejercer derechos ARCO; cómo se comunican los cambios | Mismo texto |
| Aviso simplificado | En medios electrónicos se da un aviso simplificado con al menos las fr. I a IV del art. 15 y el sitio del aviso integral (art. 16, fr. II) | Mismo texto |
| Datos sensibles | Consentimiento **expreso y por escrito** (firma autógrafa, firma electrónica o mecanismo de autenticación) (art. 8) | Mismo texto |
| ARCO | Requisitos de la solicitud (art. 28); respuesta en **20 días** y ejecución en **15 días** siguientes, ampliables una vez por un periodo igual (art. 31); gratuito salvo costos de reproducción o envío (art. 34) | Mismo texto |
| Transferencias | El aviso lleva una cláusula sobre si la persona acepta o no la transferencia (art. 35); excepciones sin consentimiento en el art. 36 | Mismo texto |
| Vulneraciones | Se informan de inmediato si afectan de forma significativa derechos patrimoniales o morales (art. 19) | Mismo texto |
| Reglamento | La ley remite a un Reglamento nuevo. **No encontramos su publicación en el DOF (sin verificar)**. Confirmar si sigue aplicando el Reglamento de 2011 en lo que no contradiga la ley o si ya hay uno nuevo | Búsqueda web del 4-dic-2026 sin resultado oficial |
| Conservación para PLD | Las operaciones con activos virtuales son actividad vulnerable (LFPIORPI art. 17 fr. XVI) y la información se conserva **10 años**. **Confirmar con el abogado** | `docs/investigacion/05-etherfuse-rampas-mxn.md` §6 |

**Nota para revisión:** hoy el sitio **no guarda datos personales**. La lista de espera no tiene backend (lo dice en pantalla) y la API de verificación procesa CLABE, RFC, CURP, correo o dirección de Stellar en la petición y responde sin escribir en una base. Sí quedan en memoria de cada servidor, por hasta un minuto, las direcciones IP para el límite de peticiones, y Vercel (el proveedor de hospedaje) registra las peticiones en sus bitácoras. Este aviso se redacta para la beta privada, cuando sí se guarden datos.

---

## 1. Quién es el responsable

**[RAZÓN SOCIAL DE LA EMPRESA]**, con nombre comercial **Mongli.mou** (en adelante, «Mongli.mou» o «nosotros»), con domicilio en **[CALLE, NÚMERO, COLONIA, ALCALDÍA O MUNICIPIO, CÓDIGO POSTAL, ESTADO, MÉXICO]**, es responsable del tratamiento de tus datos personales.

Contacto de privacidad: **[CORREO DE PRIVACIDAD]** · Persona o departamento responsable: **[NOMBRE O ÁREA DE DATOS PERSONALES]**.

**Nota para revisión:** mientras no exista la persona moral, el responsable sería la persona física que opera el sitio. Definir con el abogado si conviene esperar a constituir la empresa antes de abrir la beta privada.

## 2. Qué datos tratamos

Mongli.mou ofrece una API a empresas y desarrolladores («clientes») para verificar usuarios y mover pesos a activos digitales en la red Stellar. Tratamos datos de dos tipos de personas:

### 2.1 Personas de los equipos clientes (desarrolladores)

- Identificación y contacto: nombre, correo de trabajo, empresa, puesto.
- Datos de cuenta: usuario, llaves de API (guardamos solo un resumen criptográfico, nunca la llave completa) y bitácora de uso.
- Datos técnicos: dirección IP, fecha y hora de las peticiones, navegador.

### 2.2 Usuarios finales de las apps de nuestros clientes

Según el servicio que use la app:

- **Identificación:** nombre, fecha de nacimiento, CURP, RFC, nacionalidad.
- **Contacto:** correo electrónico, teléfono.
- **Financieros y patrimoniales:** CLABE interbancaria, banco, montos y fechas de operaciones, referencias de SPEI, direcciones públicas de la red Stellar e identificadores de transacciones.
- **Para verificar identidad (KYC):** imagen de identificación oficial y fotografía o video del rostro (prueba de vida). **Estos los recaba y procesa el proveedor de verificación [NOMBRE DEL PROVEEDOR DE KYC]**; nosotros guardamos el resultado y el nivel de verificación, no las imágenes.
- **Técnicos:** dirección IP y dispositivo al operar.

### 2.3 Datos personales sensibles

Las **imágenes del rostro usadas para comparación biométrica** pueden considerarse datos sensibles. Solo se tratan con tu **consentimiento expreso y por escrito**, que se recaba por medio electrónico **[MECANISMO DE AUTENTICACIÓN: por ejemplo, casilla con firma electrónica o confirmación con passkey]** antes de iniciar la verificación.

**Nota para revisión:** confirmar con el abogado si el resultado biométrico que recibimos del proveedor (aprobado o rechazado) también es dato sensible y cómo documentar el consentimiento del art. 8 cuando lo recaba el proveedor.

### 2.4 Lo que no guardamos

- **Llaves privadas ni frases semilla** de wallets: las wallets se firman en el dispositivo del usuario.
- El valor en claro de las verificaciones de CLABE, RFC o CURP: guardamos un resumen criptográfico y una versión enmascarada.

## 3. Para qué usamos tus datos

### 3.1 Finalidades necesarias para el servicio (no requieren tu consentimiento por ser necesarias para la relación jurídica, art. 9 fr. IV)

1. Crear y administrar la cuenta del cliente y sus llaves de API.
2. Verificar la identidad de usuarios finales y asignar su nivel de verificación y sus límites.
3. Validar CLABE, RFC, CURP, correo y direcciones de Stellar.
4. Crear, procesar y dar seguimiento a órdenes de depósito y retiro de pesos y activos digitales, junto con nuestros proveedores.
5. Llevar el registro contable de las operaciones y conciliarlo con bancos, proveedores y la red Stellar.
6. Prevenir fraude, abuso y operaciones con recursos de procedencia ilícita, y cumplir las obligaciones legales que nos apliquen (incluida la Ley Federal para la Prevención e Identificación de Operaciones con Recursos de Procedencia Ilícita).
7. Atender solicitudes de soporte y de derechos ARCO.
8. Proteger la seguridad de la plataforma (límites de peticiones, bitácoras de auditoría).

### 3.2 Finalidades adicionales (requieren tu consentimiento; puedes negarte sin que eso afecte el servicio)

1. Enviarte novedades del producto y avisos de la beta.
2. Encuestas de satisfacción y pruebas de usabilidad.
3. Estadísticas de uso agregadas para mejorar el producto.

Si no quieres que usemos tus datos para estas finalidades, escribe a **[CORREO DE PRIVACIDAD]** o desmarca la casilla correspondiente al registrarte.

## 4. Con quién compartimos tus datos

### 4.1 Transferencias (a terceros que los usan para sus propios fines)

| Destinatario | Para qué | ¿Requiere tu consentimiento? |
|---|---|---|
| **[RAZÓN SOCIAL DE ETHERFUSE U OTRO PROVEEDOR DE RAMPA]** | Ejecutar la conversión de pesos a activos digitales y el SPEI; su propio KYC y cumplimiento | No, si es necesaria por un contrato celebrado en tu interés (art. 36 fr. IV) **[confirmar con el abogado]** |
| Autoridades competentes (por ejemplo, SHCP, UIF, SAT) | Cumplir obligaciones legales o requerimientos fundados | No (art. 36 fr. I y V) |
| La app del cliente a través de la cual usas Mongli.mou | Que la app conozca el resultado de tu verificación y el estado de tus operaciones | **[Definir con el abogado: el cliente puede ser responsable por su cuenta y no un tercero]** |

[ ] Acepto que mis datos se transfieran en los términos de esta sección. **Nota para revisión:** el art. 35 pide una cláusula de aceptación o rechazo; decidir dónde y cómo se recaba.

### 4.2 Proveedores que tratan datos por nuestra cuenta (encargados)

Usamos proveedores que solo tratan datos siguiendo nuestras instrucciones y con medidas de seguridad: hospedaje del sitio y la API (**Vercel Inc.**, servidores fuera de México), base de datos (**Supabase Inc.**, región **[REGIÓN]**), verificación de identidad (**[PROVEEDOR DE KYC]**) y correo (**[PROVEEDOR DE CORREO]**).

**Nota para revisión:** confirmar si estas remisiones internacionales necesitan alguna mención o cláusula adicional bajo la ley de 2025.

### 4.3 La red Stellar es pública

Las transacciones en la red Stellar (direcciones, montos, fecha y, en su caso, memo) quedan registradas **de forma pública y permanente** y nadie, ni nosotros, las puede borrar. **No escribimos nombres, CURP, RFC ni CLABE en la red.** Por eso el derecho de cancelación aplica a nuestros sistemas, pero no al registro público de la red.

## 5. Cómo limitar el uso o divulgación de tus datos

- Escribe a **[CORREO DE PRIVACIDAD]** pidiendo dejar de recibir comunicaciones o limitar una finalidad adicional.
- Puedes inscribirte en el Registro Público para Evitar Publicidad de la PROFECO (https://repep.profeco.gob.mx/). **[Verificar el enlace vigente antes de publicar]**
- Mantenemos una lista interna de personas que pidieron no recibir comunicaciones.

## 6. Derechos ARCO y revocación del consentimiento

Tienes derecho a **acceder** a tus datos, **rectificarlos**, **cancelarlos** y **oponerte** a su tratamiento (derechos ARCO), y a **revocar** tu consentimiento cuando no sea necesario para cumplir una obligación.

También puedes oponerte a que una decisión automatizada, sin intervención humana, te produzca efectos jurídicos no deseados o afecte de forma significativa tus intereses (art. 26 fr. II). **[Describir si la verificación de identidad o los límites deciden de forma automática y cómo pedir una revisión humana.]**

**Cómo presentar la solicitud:** por correo a **[CORREO DE PRIVACIDAD]** o en **[FORMULARIO EN EL SITIO]**, con lo que pide el art. 28 de la LFPDPPP:

1. Tu nombre y un domicilio o medio para recibir la respuesta.
2. Documentos que acrediten tu identidad o, en su caso, la de tu representante.
3. Descripción clara de los datos sobre los que ejerces el derecho (salvo en el acceso).
4. El derecho que ejerces o lo que pides.
5. Cualquier dato que ayude a localizar tus datos (por ejemplo, la app desde la que te registraste).

**Plazos:** te respondemos en un máximo de **20 días** desde que recibimos la solicitud y, si procede, la hacemos efectiva dentro de los **15 días** siguientes. Ambos plazos pueden ampliarse una sola vez por un periodo igual si el caso lo justifica (art. 31). El trámite es **gratuito**; solo podrían cobrarse costos de reproducción o envío (art. 34).

**Límites:** podemos negar la cancelación cuando debamos conservar los datos por una obligación legal, por ejemplo la conservación de información de operaciones con activos virtuales (art. 25 de la LFPDPPP; plazo **[CONFIRMAR: 10 años según la LFPIORPI]**). En ese caso los datos se **bloquean**: se guardan sin usarse hasta que venza el plazo y después se eliminan.

Si consideras que no atendimos tu solicitud, puedes acudir a la **Secretaría Anticorrupción y Buen Gobierno**.

## 7. Cuánto tiempo guardamos los datos

| Datos | Plazo | Motivo |
|---|---|---|
| Cuenta del cliente | Mientras la cuenta esté activa y **[PLAZO]** después | Relación contractual y obligaciones fiscales |
| Expediente de verificación y operaciones | **[CONFIRMAR: 10 años]** desde la operación | Prevención de lavado de dinero |
| Bitácoras técnicas (IP, peticiones) | **[PLAZO, por ejemplo 90 días]** | Seguridad |
| Comunicaciones de producto | Hasta que pidas la baja | Consentimiento |

## 8. Seguridad y vulneraciones

Aplicamos medidas administrativas, técnicas y físicas: cifrado en tránsito, acceso mínimo por roles en la base de datos, aislamiento por cliente, bitácora de auditoría que no se puede editar, y llaves de API guardadas solo como resumen criptográfico. Si ocurre una vulneración que afecte de forma significativa tus derechos patrimoniales o morales, **te avisaremos de inmediato** por **[MEDIO: correo registrado]** para que puedas defenderte (art. 19).

## 9. Cookies y tecnologías similares

Hoy el sitio no usa cookies de publicidad ni de analítica. Guarda en tu navegador (almacenamiento local) solo tu preferencia de tema claro u oscuro. **[Actualizar esta sección si se agregan analítica, sesiones de inicio o datos de wallets en el navegador.]**

## 10. Menores de edad

Mongli.mou no está dirigido a menores de 18 años y no recaba sus datos a sabiendas. Las operaciones de rampa requieren mayoría de edad.

## 11. Cambios a este aviso

Publicaremos cualquier cambio en **[URL DEL AVISO, por ejemplo https://mongli-mou.vercel.app/privacidad]** con su fecha de actualización y, si el cambio afecta finalidades o transferencias, te avisaremos por correo antes de aplicarlo y te pediremos tu consentimiento cuando haga falta.

Última actualización: **[FECHA DE PUBLICACIÓN APROBADA POR EL ABOGADO]**

---

## Aviso de privacidad simplificado (para formularios)

**Nota para revisión:** el art. 16 fr. II pide que, cuando los datos se recaben por medios electrónicos, se dé un aviso simplificado con las fr. I a IV del art. 15 y el enlace al integral. Texto propuesto:

> **[RAZÓN SOCIAL]** (Mongli.mou), con domicilio en **[DOMICILIO]**, tratará tus datos de identificación, contacto, financieros y, si haces la verificación de identidad, la imagen de tu rostro (dato sensible, solo con tu consentimiento expreso) para crear tu cuenta, verificar tu identidad, procesar tus operaciones y cumplir la ley. Con tu consentimiento, también para enviarte novedades y encuestas; si no lo deseas, escribe a **[CORREO DE PRIVACIDAD]**. Consulta el aviso integral en **[URL]**.

## Pendientes antes de publicar

1. Constituir la empresa o definir quién es el responsable; llenar todos los `[CAMPOS]`.
2. Revisión de un abogado en datos personales (y en PLD para los plazos de conservación).
3. Confirmar si existe Reglamento nuevo de la LFPDPPP de 2025.
4. Elegir proveedor de KYC y documentar cómo se recaba el consentimiento del art. 8.
5. Confirmar la figura de Etherfuse (o el proveedor de rampa) y de las apps clientes: responsables, terceros o encargados.
6. Crear el correo de privacidad y el formulario ARCO.
7. Publicar en una ruta del sitio (por ejemplo `/privacidad`) y enlazarlo desde el pie, la lista de espera y cualquier formulario.
