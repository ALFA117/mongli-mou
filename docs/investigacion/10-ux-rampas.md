# 10 · UX y UI de rampas y cobros: benchmark y diseño de `/rampas`

> Investigación para **Mongli.mou** · 4 de diciembre de 2026
> Alcance: cómo resuelven los mejores flujos de rampa fiat↔cripto y de cobro los pasos, la cotización y su vigencia, las comisiones, los estados de la orden, las instrucciones SPEI/CoDi, el KYC, los errores, los límites y los recibos. Con eso se propone el diseño exacto de la página `/rampas` (widget, pasos, estados y textos en español) y la API de órdenes.
> Método: lectura directa de la documentación oficial (docs.stripe.com, docs.etherfuse.com, docs.pollar.xyz, dev.moonpay.com, docs.transak.com y transak.com, docs.cdp.coinbase.com, docs.rampnetwork.com, mercadopago.com.mx/developers, especificación SEP-24 en GitHub, developer.moneygram.com y developers.stellar.org) más búsquedas web para Bitso, Koywe, Alfred Pay y CoDi. Lo que no pude leer en una fuente primaria está marcado **[sin confirmar]**. Los datos de reportes anteriores se citan como [05], [02], etc.

---

## 0. Resumen ejecutivo

1. **Todos los buenos flujos tienen la misma columna vertebral:** monto → cotización → (KYC solo si hace falta) → destino → revisar → pagar → seguimiento → recibo. Lo que los distingue es **qué tan claro muestran el dinero**: cuánto pagas, cuánto recibes, qué cobra cada quien y hasta cuándo vale el precio.
2. **Hay dos relojes distintos y casi nadie los explica bien.** El precio vale poco tiempo: Etherfuse da **2 minutos** por cotización y Transak de **5 a 10 segundos**. El plazo para pagar es más largo: Etherfuse da **25 minutos** después de crear la orden para que llegue el SPEI, y Mercado Pago deja configurar de **1 a 30 días**. Mongli.mou debe mostrar los dos relojes por separado: "Precio garantizado 1:52" y "Paga antes de las 14:32".
3. **Etherfuse es la referencia técnica directa** porque es nuestro proveedor. Sus estados son `created → funded → sourcingLiquidity → claimable → completed`, con `failed`, `canceled` y `refunded`. Exige el **monto exacto** desde **la cuenta registrada del cliente** con la **referencia numérica**. Una transferencia de otra cuenta no fondea la orden aunque traiga la referencia correcta, y los montos equivocados se devuelven (`returnedDeposits[]`).
4. **La CLABE no llega en el 201.** En Etherfuse, `fundingInstructions.destination` aparece después, por webhook `orderUpdated` o al volver a leer la orden. El widget necesita un estado intermedio honesto: "Generando tus datos de pago…". No debe mostrar una CLABE inventada.
5. **Desglose de comisiones:** los mejores muestran filas separadas. Coinbase separa `coinbase_fee`, `network_fee`, `payment_subtotal` y `payment_total`. MoonPay separa `feeAmount`, `extraFeeAmount` (la del socio) y `networkFeeAmount`, y su guía pide mostrar en $0.00 una comisión que existe pero vale cero. Etherfuse manda `fees[]` con `transactionFee`, `partnerFee`, `walletSponsor`, `bridge` y `networkFee`. **Mongli.mou debe mostrar siempre la comisión del desarrollador como fila propia.**
6. **Estados que el usuario necesita ver:** "Esperando tu transferencia", "Ya la vimos" (opcional, como `PAYMENT_DONE_MARKED_BY_USER` de Transak), "Pago recibido", "Convirtiendo", "Enviando a tu wallet", "Listo", "En revisión", "Venció", "Falló" y "Reembolsado". Propongo 11 estados canónicos (sección 6.4) que mapean 1 a 1 con Etherfuse, SEP-24, Stripe, Transak y MoonPay.
7. **Fallas explicables:** Pollar marca qué tramo falló, quién lo resuelve (`resolutionOwner`) y qué hacer (`resolutionAction`), y permite reintentar desde ese tramo. Es la mejor práctica encontrada y Mongli.mou la adopta: `failure.resolution_owner` = `user | developer | mongli | provider`.
8. **KYC dentro del flujo, no antes:** Stripe y Pollar piden datos solo cuando la ruta lo exige. Etherfuse pide **CURP + RFC** para México, valida el RFC contra el SAT y compara el nombre. Su KYC WebSDK se abre por POST a `/auth/launch` con `lang=es`, conserva el progreso y necesita `allow="camera *; microphone *"` si va en un iframe.
9. **Límites:** se validan **antes** de abrir el widget o de pedir la cotización. MoonPay lo dice explícito: un error de monto dentro del widget obliga a volver a escribir el monto. Datos confirmados: el sandbox de Etherfuse topa en 500 MXN por cotización; Stripe MX exige un mínimo de 10 MXN; el máximo de CoDi lo fija cada banco, pero Banxico pide que no baje de 8,000 MXN (Banamex: 12,514.67 MXN).
10. **Recibos:** SEP-24 y Etherfuse separan monto de entrada, monto de salida y comisiones (`fee_details.breakdown` debe sumar `total`). Para SPEI, el comprobante oficial es el **CEP de Banxico**, que se consulta con la clave de rastreo. Para Stellar, basta con el hash y un enlace al explorador.
11. **Seguimiento persistente:** MoonPay exige un *toast* que "persiste hasta que llega la cripto" y una pantalla de historial. Stripe permite reanudar la sesión con el mismo `client_secret`. Mongli.mou: el usuario puede cerrar el widget y volver sin perder la orden.
12. **CoDi:** sirve para cobrar (QR o mensaje de cobro que se paga desde la app del banco y viaja por SPEI). **[sin confirmar]** si un pago CoDi puede fondear una orden de Etherfuse, porque Etherfuse exige la referencia numérica y la cuenta registrada. Por eso el diseño deja **SPEI como método principal de las rampas** y **CoDi como método de cobro** (checkout), con la pestaña CoDi en la rampa activada solo con un proveedor que lo soporte.

---

## 1. Fuentes leídas y qué tan confiables son

| Proveedor | Qué se leyó | Confianza |
|---|---|---|
| **Stripe Crypto Onramp** | Guía *Embedded onramp*: estados, cotizaciones, errores, eventos de front y apariencia | Alta (doc oficial) |
| **Stripe Checkout / transferencias MX** | Página "Pagos con transferencia bancaria de México" (es-419) | Alta |
| **Etherfuse** | `get-order`, `create-quote`, `testing-onramps`, `countries/mexico`, `kyc-websdk` y `llms.txt` | Alta |
| **Pollar** | `core-concepts/ramps`, `ramp-flow`, `sdk-reference/pollar-react` (RampWidget), `operator-guide/ramps/orders` y `guides/payments-ui` | Alta |
| **MoonPay** | Referencia `getbuytransaction`, guías de diseño on-ramp y off-ramp | Alta |
| **Transak** | Estados de orden (docs) y glosario "quote expiry" | Alta en estados, media en tiempos (dos cifras distintas) |
| **Coinbase Onramp** | `core-features/transaction-status` y resultados de búsqueda sobre límites y Guest Checkout | Media (límites con cifras contradictorias) |
| **Ramp Network** | Página de webhooks (tipos de evento). La lista completa de estados **no se pudo leer** | Baja en estados |
| **Mercado Pago** | Checkout API (Orders), transferencias SPEI (es) | Alta |
| **SEP-24 (Stellar)** | Especificación en GitHub: estados y campos | Alta |
| **MoneyGram Ramps** | Resúmenes de developer.moneygram.com y developers.stellar.org. La lista de estados y la guía UX **no se pudieron leer** | Media |
| **Bitso** | Artículos de soporte (vía búsqueda): pasos para depositar por SPEI y CLABE fija | Media |
| **Koywe** | Página de webhooks y estados (vía búsqueda) | Media |
| **Alfred Pay** | readme.io (vía búsqueda): `fiatPaymentInstructions` con CLABE, referencia y vencimiento. La página directa dio 404 | Media |
| **CoDi** | Banxico, Banamex y Xataka (vía búsqueda) | Media |

---

## 2. Benchmark por proveedor

### 2.1 Stripe Crypto Onramp
- **Integraciones:** página hospedada (`crypto.link.com`), widget embebido (`OnrampElement` en React) y componentes nativos (SDK móvil). El widget embebido solo está disponible en la UE y EE. UU.; no aplica en México, pero sirve como modelo.
- **Sesión con estado en el servidor:** `POST /v1/crypto/onramp_sessions` devuelve `client_secret`. Si se monta el widget con el mismo secreto, el usuario **regresa donde se quedó**. Stripe pide no registrar el `client_secret` en logs, no ponerlo en URLs y servirlo solo por TLS.
- **Estados:** `initialized` (creada sin usar), `rejected` (KYC, sanciones o fraude), `requires_payment` (ya pasó el onboarding y está en la pantalla de pago; si el pago falla, se queda aquí), `fulfillment_processing` (pagó y falta entregar la cripto) y `fulfillment_complete`.
- **Cotizaciones:** `GET /v1/crypto/onramp/quotes` devuelve `destination_amount`, `fees.network_fee_monetary`, `fees.transaction_fee_monetary`, `source_total_amount` y `rate_fetched_at`. Por omisión, las comisiones **se suman** al monto de origen. Stripe advierte que, si la cotización vence antes de abrir el widget, el usuario puede ver otra un poco distinta.
- **Errores tipados**, por ejemplo `crypto_onramp_unsupported_country`, `crypto_onramp_unsupportable_customer`, `crypto_onramp_disabled` (incidente o ataque) y `crypto_onramp_invalid_source_destination_pair`. Stripe recomienda **mostrar el widget solo si la creación de la sesión dio 200** y tener una UI alternativa.
- **Eventos de front:** `onramp_ui_loaded` y `onramp_session_updated`. Webhook: `crypto.onramp_session.updated` en cada cambio de estado (no al crear).
- **Prellenado de KYC** con `kyc_details` (correo, nombre, fecha de nacimiento y domicilio; nunca el SSN) para quitar fricción.
- **Apariencia:** `appearance.theme: 'dark'`, cambiable en vivo con `setAppearance`.

### 2.2 Stripe: transferencias bancarias en México (modelo de checkout con SPEI)
- **Flujo del cliente en 4 pasos:** elige transferencia → recibe los datos de la cuenta y una **referencia** → transfiere desde su banco → recibe la confirmación.
- Stripe **concilia solo**: un pago parcial deja que el cliente complete con otra transferencia, y un pago de más queda como saldo a favor (aplicable o reembolsable).
- Confirmación: casi todos los pagos en menos de 30 minutos en días hábiles; en fines de semana o días festivos, al siguiente día hábil.
- Mínimo **10.00 MXN**. Reembolsos asíncronos de hasta 5 días hábiles, que no se pueden cancelar. Sin disputas.
- Checkout muestra una **página hospedada con las instrucciones y el estado** del pago.

### 2.3 Etherfuse (nuestro proveedor de rampa)
- **Flujo de API:** registrar cuentas de pago (CLABE como origen y wallet como destino, hasta que su dirección quede en `ready`) → `POST /quote` (vence **2 min** después de `createdAt`) → `POST /order` con `quoteId` (idempotente: el mismo `quoteId` devuelve la orden existente con 200) → el cliente paga antes de `fundingDeadline` (**25 min**) → seguimiento por webhook `orderUpdated`.
- **Estados:** `created`, `funded`, `sourcingLiquidity`, `claimable`, `completed`, `failed`, `canceled` y `refunded`. Si la orden no se fondea antes del plazo, pasa a `canceled`.
- **Instrucciones de pago:** `fundingInstructions.rail` (`spei`), `.reference` (referencia numérica, solo en `spei` y `pix`), `.destination.clabe`, `.bankName` y `.recipientName`. **`destination` no viene en el 201**; llega después.
- **Reglas de fondeo en México:** el cliente envía el `source.amount` exacto desde la cuenta bancaria de la orden. "A transfer from another account doesn't fund the order, even with the right reference." La referencia va en el campo *referencia numérica* del SPEI.
- **Depósitos devueltos:** `returnedDeposits[]` con `amount`, `depositTransactionId`, `returnTransactionId` y `returnedAt`. **Un depósito devuelto no termina la orden.**
- **Cotización:** `midMarketRate`, `rateBeforeFees`, `rateAfterFees`, `feeBps`, `feeAmount` y `fees[]` (`type`, `amount`, `asset`, `bps`). `destinationAmount` ya viene **neto de comisiones**. `partnerFeeBpsOverride` se topa en 500.
- **Errores de monto:** `amount-out-of-range` (puede traer `minimumSourceAmount`), `order-limit-exceeded`, `volume-limit-exceeded` (con lo que queda en USD), `quote-expired` y `sandbox-limit-exceeded` (más de 500 MXN en sandbox).
- **Falla:** `failure.code` (hoy solo `fulfillmentFailed`) y `failure.message`.
- **Off-ramp:** queda `completed` cuando el banco receptor acepta el SPEI. El banco aún puede devolverlo "por unos minutos" después; en ese caso la orden sigue `completed` y Etherfuse se pone en contacto.
- **KYC de México:** CURP y RFC; el RFC se valida contra el SAT y se compara el nombre. CLABE de 18 dígitos con dígito verificador; el titular necesita `taxId` de 13 caracteres (persona física) o 12 (persona moral). Si otra organización ya registró la CLABE: `409 payment-account-unavailable`.
- **KYC WebSDK:** formulario POST a `/auth/launch` con un JWT, `target=/idv&lang=es` y `return_url`. Conserva el progreso. Webhook `kycUpdated` con `kyc.approved: true`.
- **Sandbox:** persona fija CARLOS RAMIREZ LOPEZ (los datos completos están en la guía de México) y `POST /order/{id}/fiat_received` para simular el SPEI (403 en producción).

### 2.4 Pollar (competidor directo en LATAM)
- **Orden compuesta de tramos** (`PROVIDER_ONRAMP`, `PROVIDER_OFFRAMP`, `SWAP` y `BRIDGE`). Cada cotización trae sus tramos con montos, comisiones, tiempo estimado y `requiredFields`. Las rutas rechazadas traen `failure` con `resolutionOwner` y `resolutionAction`, y una ruta que espera verificación trae `requirement`.
- **`pendingAction.kind`:** `FIAT_PAYMENT` (QR en `instructions.scannable`, datos bancarios o página hospedada), `SIGNATURE`, `COSIGN_APPROVAL` y `KYC`.
- **Seguimiento:** `pollRampOrder` respeta `nextPollAfter`, y `listRampOrders({open})` lista las órdenes que se pueden reanudar.
- **Fallas:** `PROVIDER_ORDER_EXPIRED` (venció antes de pagar; no hubo cobro) y `PROVIDER_REJECTED` (rechazada después del pago; el widget enlaza a soporte con el ID de la orden y un botón para copiarlo). Hay reintento desde el tramo que se detuvo.
- **`<RampWidget>`:** pantallas `input`, `loading_quote`, `select_route`, `contact`, `status` y `error`. Prop `language` (en, es, pt), `openRampModal({direction, country, fiat, asset, amount})` y plantilla presentacional `<RampWidgetTemplate>` con *handlers* (`onFindRoute`, `onSelectQuote`, `onSign`, `onRetry`, `onCheckPayment` y otros). "Signing a leg only runs on a user press; polling never signs."
- **"Funds in transit":** si un swap o un bridge falla, el saldo se queda en la wallet puente y el widget muestra "funds in transit" con botón de reintentar.
- **Vista de operador:** estados `awaiting payment`, `processing`, `completed`, `failed` y `refunded`. Tramos `ACTIVE`, `AWAITING_ACTION`, `COMPLETED`, `HELD` y `FAILED`. Columna **"Needs"**: quién tiene que actuar (Pollar, la app, el usuario o el socio de pago).

### 2.5 MoonPay
- **Estados de compra:** `waitingPayment` (transferencia bancaria aún no recibida), `pending`, `waitingAuthorization` (3DS), `failed` y `completed`.
- **Etapas:** `stage_one_ordering`, `stage_one_waiting_payment`, `stage_one_waiting_authentication`, `stage_two_verification`, `stage_three_processing` y `stage_four_delivery`, cada una con `not_started | in_progress | success | failed` y su propio `failureReason` (`payment_authorization_declined`, `timeout_bank_transfer`, `rejected_kyc`, `daily_purchase_limit_exceeded` y otros). **Es el modelo a copiar para la línea de tiempo.**
- **Comisiones:** `feeAmount`, `extraFeeAmount` (la del socio), `networkFeeAmount` y `areFeesIncluded`. `quoteExpiresAt` existe; el ejemplo muestra 30 min, pero no hay un plazo fijo documentado.
- **Guía de diseño (on-ramp):** botones de compra muy visibles (citan al menos 2x de volumen); pantalla de monto **propia** antes del widget (+6 % de conversión al saltar la del widget); validar contra límites antes; métodos de pago con logo y **tiempo estimado**; insignia "ID verified" y "Previously used"; pantalla de carga con **los dos logos**; tema propio (+20 % pasan la pantalla de OTP); *toast* que **persiste hasta que llega la cripto**; seguimiento con `status`, `failureReason`, `stages` y `cryptoTransactionId`.
- **Guía de diseño (off-ramp):** botón "Máx" que descuenta la comisión de red estimada; evitar el depósito manual con QR (la gente se equivoca) y preferir la función nativa de envío de la app (`onInitiateDeposit`); mostrar los datos del depósito para confirmarlos antes de enviar; si existe *tag* o memo, incluirlo siempre; toda integración debe ofrecer seguimiento después de la venta.

### 2.6 Transak
- **Estados:** `AWAITING_PAYMENT_FROM_USER`, `PAYMENT_DONE_MARKED_BY_USER` (el usuario dice que ya pagó), `PROCESSING`, `PENDING_DELIVERY_FROM_TRANSAK`, `ON_HOLD_PENDING_DELIVERY_FROM_TRANSAK`, `COMPLETED`, `CANCELLED`, `FAILED`, `REFUNDED` y `EXPIRED`.
- **Vigencia del precio:** "roughly five to ten seconds" en su página de comisiones. Su API whitelabel dice que la cotización "se refresca cada minuto". Probablemente aplican a superficies distintas **[sin confirmar]**.
- **Recomendaciones del glosario:** mostrar la vigencia con una **cuenta regresiva**, **refrescar en el mismo lugar** sin regresar al usuario al inicio, y en métodos lentos (transferencia bancaria) decir claro que **el tipo final se fija al liquidar**. Advierte que un precio que cambia en silencio al confirmar genera disputas.
- Cada sesión del widget es de un solo uso.

### 2.7 Coinbase Onramp
- **Estados:** `ONRAMP_TRANSACTION_STATUS_IN_PROGRESS`, `..._SUCCESS` y `..._FAILED`.
- **Campos de recibo:** `purchase_amount`, `payment_subtotal` (sin comisiones), `coinbase_fee`, `network_fee`, `payment_total`, `exchange_rate` y `tx_hash`. Es un buen esquema de recibo.
- **Límites [sin confirmar]:** documentos viejos dicen 500 USD por semana con mínimo de 5 USD y los nuevos hablan de hasta 2.5K USD por semana. Según las búsquedas, Guest Checkout hospedado se retiró el 30-jun-2026 a favor de la Headless Onramp API.

### 2.8 Ramp Network
- **Webhooks de compra:** `CREATED`, `RELEASED` y `RETURNED`. De venta: `CREATED`, `RELEASED` y `EXPIRED`. Su modelo histórico es de **escrow**: los tokens se bloquean al crear y se liberan al detectar el pago.
- **No pude leer la lista completa de estados de compra** (la página de eventos no cargó) **[sin confirmar]**.

### 2.9 MoneyGram Ramps
- **Flujo:** SEP-10 → SEP-24 → webview de MoneyGram para KYC y detalles → la wallet consulta hasta ver `pending_user_transfer_start` → envía o recibe USDC con el memo indicado. En retiros, el usuario recibe un **número de referencia** para cobrar en ventanilla.
- **Límites [sin confirmar, cifras de la guía]:** de 5 a 950 USDC al entrar y de 5 a 2,500 USDC al salir. Según [05], **no encontré cobertura de efectivo en México**.

### 2.10 Bitso
- **Patrón de CLABE fija por usuario:** Wallet → Pesos mexicanos → Depositar → SPEI → **copiar tu CLABE**, y transferir desde la banca en línea. Según su soporte, tarda "unos minutos" y no tiene costo.
- Usa Nvio Pagos México para SPEI. Cuando migró de proveedor, **cambió la CLABE** de los usuarios y les avisó por correo. Lección: una CLABE fija es cómoda, pero si cambia hay que avisar con mucha claridad.
- **[sin confirmar]** el mínimo de depósito en Bitso.

### 2.11 Koywe y Alfred Pay
- **Koywe:** estados por webhook `WAITING` (creada, esperando pago), `PENDING` (pago recibido), `IN_PROGRESS`, `DELIVERED`, `REJECTED` (vencida, solo en transferencias) y `REFUND_STARTED`. **[sin confirmar]** la vigencia de la cotización.
- **Alfred Pay:** después de aprobar el KYC se genera una **cuenta virtual por cliente**. La respuesta del on-ramp trae `fiatPaymentInstructions` con tipo de pago, **CLABE, referencia y fecha de vencimiento**. Su sandbox no envía transacciones a testnet [05].

### 2.12 Mercado Pago (checkout con SPEI)
- **Pago:** `payment_method.id = clabe`, tipo `bank_transfer`. La respuesta trae `reference` ("Número de referencia de la CLABE") y **`ticket_url`**, una página hospedada con las instrucciones a la que se redirige al comprador.
- **Vencimiento:** `expiration_time` entre **1 y 30 días** (recomiendan `P3D`). Si pagan después, el dinero regresa a la cuenta de Mercado Pago del pagador.
- **Estados:** `action_required`, con `status_detail = waiting_payment` (la página también menciona `waiting_transfer`, dato inconsistente) y la orden en `processing`. Solo se puede cancelar en `action_required`.

### 2.13 CoDi
- El comercio genera un **QR** o un **mensaje de cobro** (*push*). El comprador lo lee con la app de su banco, revisa cuenta, monto y concepto, y acepta. Entre bancos distintos viaja por SPEI. Se permite el **QR sin monto**.
- **Vigencia:** la fija quien cobra; los QR de comercio pueden vencer.
- **Monto máximo:** lo pone cada banco, pero Banxico pide que **no sea menor a 8,000 MXN**. Banamex: 12,514.67 MXN, actualizado cada 1 de enero.
- Para Mongli.mou, CoDi entra por Pey (núcleo de KioPay) [05]. Pey no tiene sandbox, devoluciones ni evento de vencimiento, así que en la demo el QR es ilustrativo.

### 2.14 SEP-24 (el estándar que Mongli Anchor va a exponer)
- **Estados:** `incomplete`, `pending_user_transfer_start`, `pending_user_transfer_complete`, `pending_external`, `pending_anchor`, `on_hold`, `pending_stellar`, `pending_trust`, `pending_user`, `completed`, `refunded`, `expired`, `no_market`, `too_small`, `too_large` y `error`.
- **Campos:** `amount_in`, `amount_out`, `fee_details` (`total`, `asset` y `breakdown[]`, que debe sumar `total`), `more_info_url` (página con datos bancarios y estado), `refunds` (`amount_refunded`, `amount_fee` y `payments[]`) y `user_action_required_by` (fecha límite, solo en estados que esperan al usuario).

---

## 3. Patrones extraídos (qué hacen bien y qué copiamos)

### 3.1 Pasos del flujo
| Paso | Quién lo hace bien | Regla para Mongli.mou |
|---|---|---|
| Monto | MoonPay (pantalla propia, chips y validación previa) | El monto vive en nuestra UI. Se valida contra límites **antes** de cotizar |
| Cotización | Etherfuse (2 min) y Transak (refresco en el mismo lugar) | Cuenta regresiva visible; al vencer se refresca sola y se resalta lo que cambió |
| KYC | Stripe y Pollar (solo si la ruta lo pide), Etherfuse WebSDK | Pedirlo **solo** cuando el nivel no alcanza, explicando por qué y qué desbloquea |
| Destino | Stripe (`lock_wallet_address`) | La wallet Mongli viene prellenada y bloqueada; una dirección externa se valida y se revisa la trustline |
| Revisar | MoonPay (cotización vigente en la misma vista que el botón) | Resumen con desglose completo y el monto que recibes, marcado como **garantizado** |
| Pagar | Stripe MX, Mercado Pago y Etherfuse | CLABE, referencia, monto exacto y fecha límite, cada uno con botón de copiar |
| Seguimiento | MoonPay (etapas) y Pollar (quién actúa) | Línea de tiempo con 5 hitos, hora de cada uno, y se puede cerrar y volver |
| Recibo | Coinbase (campos) y SEP-24 (`fee_details`) | Folio, desglose, clave de rastreo SPEI (con enlace al CEP) y hash de Stellar |

### 3.2 Cotización y vigencia
- **Dos relojes, dos textos:** "Precio garantizado por 1:52" (cotización, 2 min) y "Paga antes de las 14:32 · quedan 24:10" (plazo de fondeo, 25 min en Etherfuse).
- **Dónde se fija el precio:** con Etherfuse, el precio queda **fijo al crear la orden** a partir de una cotización vigente. El usuario tiene 25 minutos para pagar **ese** monto exacto y recibe **ese** monto en cripto (`destinationAmount` ya neto). **[sin confirmar]** si Etherfuse ajusta el monto entregado cuando el SPEI llega tarde pero dentro del plazo; la documentación no lo menciona. Hay que probarlo en sandbox.
- **Refresco en el mismo lugar:** al vencer, se pide otra cotización sin regresar al usuario al inicio. Si el monto que recibe cambia más de 0.5 %, se resalta en amarillo con el texto "El precio cambió: antes 26.95 USDC, ahora 26.81 USDC".
- **Tipo de cambio en las dos direcciones:** "1 USDC = 18.42 MXN" con un botón que lo invierte a "1 MXN = 0.0543 USDC".

### 3.3 Desglose de comisiones (filas fijas, nunca escondidas)
| Fila | Origen | Ejemplo |
|---|---|---|
| Comisión de cambio | Etherfuse `transactionFee` (20 bps FX [05]) | $1.00 |
| Comisión de servicio Mongli | Nuestra comisión (50 bps según el plan) | $2.50 |
| Comisión de la app | `partnerFee` / `developer` (0 si no hay) | $0.00 |
| Red Stellar | `networkFee` o `walletSponsor` (la patrocinamos) | $0.00 · "La pagamos nosotros" |
| **Total de comisiones** | Suma | **$3.50 (0.70 %)** |

Reglas: una comisión que existe pero vale 0 se muestra como $0.00 (MoonPay). La suma del desglose debe dar el total (SEP-24). El porcentaje efectivo se muestra junto al total.

### 3.4 Estados: equivalencias entre proveedores
| Mongli.mou (propuesta) | Etherfuse | SEP-24 | Stripe Onramp | Transak | MoonPay | Pollar (operador) |
|---|---|---|---|---|---|---|
| `requires_action` | `claimable` (trustline), KYC pendiente | `incomplete`, `pending_user`, `pending_trust` | `initialized` | — | `waitingAuthorization` | `AWAITING_ACTION` |
| `awaiting_funds` | `created` | `pending_user_transfer_start` | `requires_payment` | `AWAITING_PAYMENT_FROM_USER` | `waitingPayment` | `awaiting payment` |
| `awaiting_funds` + `user_marked_paid=true` | — | — | — | `PAYMENT_DONE_MARKED_BY_USER` | — | — |
| `funds_received` | `funded` | `pending_anchor` | `fulfillment_processing` | `PROCESSING` | `pending` (etapa 1 ok) | `processing` |
| `processing` | `sourcingLiquidity` | `pending_stellar` / `pending_external` | `fulfillment_processing` | `PENDING_DELIVERY_FROM_TRANSAK` | `pending` (etapas 3 y 4) | `processing` |
| `on_hold` | — | `on_hold` | — | `ON_HOLD_PENDING_DELIVERY…` | — | `HELD` |
| `completed` | `completed` | `completed` | `fulfillment_complete` | `COMPLETED` | `completed` | `completed` |
| `expired` | `canceled` por plazo | `expired` | — | `EXPIRED` | `timeout_bank_transfer` | `PROVIDER_ORDER_EXPIRED` |
| `canceled` | `canceled` | — | — | `CANCELLED` | — | — |
| `failed` | `failed` | `error`, `no_market`, `too_small`, `too_large` | `rejected` | `FAILED` | `failed` | `failed` |
| `refunded` | `refunded` | `refunded` | — | `REFUNDED` | — | `refunded` |

### 3.5 Cómo mostrar CLABE, referencia y QR
- **CLABE en grupos 3-3-11-1** (banco, plaza, cuenta y dígito verificador), en fuente monoespaciada con `tabular-nums`, y botón "Copiar" que **copia sin espacios**.
- **Referencia numérica** aparte, con su propio botón y la nota "Escríbela en el campo *Referencia numérica* de tu banco".
- **Monto exacto** con centavos y su propio botón de copiar: "$500.00 exactos. Si mandas otra cantidad, te la regresamos".
- **Beneficiario y banco** (`recipientName` y `bankName`) como texto plano para que el usuario lo compare con lo que muestra su app bancaria.
- **Cuenta de origen obligatoria:** "Transfiere desde tu cuenta •••• 4821 (BBVA). Si la transferencia sale de otra cuenta, no podremos acreditarla".
- **Compartir y guardar:** "Copiar todo" (un bloque de texto listo para pegar), "Compartir" y "Descargar instrucciones (PDF)", como el `ticket_url` de Mercado Pago.
- **QR CoDi:** en una pestaña aparte, con el monto incluido y la leyenda "Escanéalo con la app de tu banco". En la demo dice "QR de demostración: no se puede pagar".

### 3.6 KYC dentro del flujo
- **Niveles del plan:** 0 correo · 1 identidad · 2 comprobante. Etherfuse pide CURP y RFC para cualquier orden en México, así que **el nivel 1 es el mínimo para usar la rampa**.
- **Pantalla de KYC:** qué se pide, por qué ("Lo pide la ley para mover dinero entre pesos y activos digitales") y cuánto tarda ("Normalmente menos de 2 minutos").
- **Validación en vivo:** CURP (18 caracteres con formato oficial), RFC (13 para persona física) y nombre igual al del RFC según el SAT.
- **Para INE y selfie**, el WebSDK de Etherfuse en ventana o iframe con permisos de cámara (`allow="camera *; microphone *"`), `lang=es` y `return_url` de vuelta al widget.
- **Estados del KYC:** "En revisión", "Aprobado: ya puedes continuar", "Te falta un dato" y "No pudimos verificarte". En el último caso se explica el motivo si el proveedor lo da y se ofrece contacto con soporte.

### 3.7 Errores, mínimos y máximos
- Validar en la UI con `GET /v1/ramp_limits` (mínimo, máximo por orden y lo que le queda al usuario en el mes según su nivel) **antes** de cotizar.
- Mensajes con tres partes: qué pasó, por qué y qué hacer, más un botón con la acción.
- **Datos confirmados para la demo:** sandbox de Etherfuse ≤ 500 MXN, mínimo de Stripe MX 10 MXN y máximo CoDi ≥ 8,000 MXN (según el banco). La ley obliga a dar avisos desde 210 UMA (~24,635 MXN) [05].

### 3.8 Recibos
- **Campos mínimos:** folio (`onr_…`), fecha y hora (America/Mexico_City), estado, monto pagado, desglose de comisiones, tipo de cambio aplicado, monto recibido, cuenta de origen enmascarada, wallet de destino enmascarada, **clave de rastreo SPEI**, **hash de Stellar** con enlace al explorador, proveedor regulado (Etherfuse) y contacto de soporte.
- **Off-ramp:** enlace al **CEP de Banxico** para que el usuario baje el comprobante oficial del SPEI con su clave de rastreo.
- **Acciones:** "Descargar PDF", "Copiar folio" y "Compartir".

### 3.9 Componentes de UI que usan todos
Selector de dirección (comprar/vender), campo de monto con moneda, chips de montos rápidos, selector de activo con icono y red, línea de tipo de cambio, desglose plegable, cuenta regresiva, *stepper* o indicador de progreso, tarjeta de cuenta bancaria, bloque de instrucciones con botones de copiar, QR, línea de tiempo vertical con etapas, insignia de estado, *toast* persistente, pantalla de error con acción, recibo, historial de órdenes y banner de modo de prueba.

---

## 4. Diseño de la página `/rampas`

### 4.1 Objetivo y tono
- Dos públicos: el **usuario final** que prueba el widget y el **desarrollador** que evalúa la API. La página debe probar que es infraestructura seria: estados claros, comisiones visibles y una API concisa.
- **Marca:** el mono y las bananas aparecen en **momentos de espera y de éxito** (cargadores, "listo" y estados vacíos). **Nunca** junto a la CLABE, los montos ni los errores de dinero. Ahí el tono es sobrio. Así se ve única sin verse informal.
- **Paleta:** la de `globals.css`. `--banana` para acción primaria y progreso, `--leaf` para éxito, `--info` para "en proceso", `--danger` para fallas y `--surface-*` para tarjetas.

### 4.2 Estructura de la página (escritorio ≥ 1024 px)
```
┌──────────────────────────────────────────────────────────────────────┐
│ Header global (Logo mono · Producto · Rampas · Docs · Sandbox)       │
├───────────────────────────────┬──────────────────────────────────────┤
│ H1: Pesos ↔ USDC en minutos,  │  ┌──────── WIDGET 440px ─────────┐   │
│ con SPEI y sin sorpresas.     │  │ [Depositar pesos][Retirar]    │   │
│ Sub: Cotización garantizada,  │  │ ...pasos...                   │   │
│ comisiones a la vista y       │  └───────────────────────────────┘   │
│ seguimiento en cada paso.     │  Banner: Modo prueba · testnet       │
│ • Etherfuse (regulado) • SPEI │                                      │
│ • Stellar • Passkey           │                                      │
├───────────────────────────────┴──────────────────────────────────────┤
│ Cómo funciona (3 pasos con ilustración de mono): Cotiza → Paga → Recibe│
├──────────────────────────────────────────────────────────────────────┤
│ Comisiones transparentes: tabla de la sección 3.3 con ejemplo de $500 │
├──────────────────────────────────────────────────────────────────────┤
│ Estados de una orden (diagrama horizontal, clic = descripción)        │
├──────────────────────────────────────────────────────────────────────┤
│ Para desarrolladores: 3 llamadas (tabs curl / TS / webhook)           │
├──────────────────────────────────────────────────────────────────────┤
│ Cobertura honesta: SPEI ✓ sandbox · CoDi ◐ cobros · XLM ◐ · Efectivo ✗│
├──────────────────────────────────────────────────────────────────────┤
│ Preguntas frecuentes (acordeón)                                       │
└──────────────────────────────────────────────────────────────────────┘
```
En móvil (< 768 px), el widget va primero, a lo ancho y sin márgenes laterales, y el texto del hero pasa abajo.

**Textos del hero:**
- H1: **"Pesos ↔ USDC en minutos, con SPEI y sin sorpresas."**
- Subtítulo: "Cotización garantizada, todas las comisiones a la vista y seguimiento de tu orden en cada paso. Construido sobre Stellar con Etherfuse como socio regulado."
- Insignias: "SPEI · Etherfuse · Stellar · Passkey".
- Nota bajo el widget: "Modo prueba: usa testnet y el sandbox de Etherfuse. No se mueve dinero real."

**Cobertura** (insignias honestas): SPEI → USDC/CETES: **Sandbox**. USDC → SPEI: **Sandbox**. MXN → XLM (*path payment*): **Próximamente**. CoDi: **En cobros**. Efectivo: **No disponible**.

**Preguntas frecuentes:**
1. *¿Cuánto tarda?* "Cuando llega tu SPEI, normalmente unos minutos. Las transferencias en fin de semana o día festivo pueden acreditarse hasta el siguiente día hábil."
2. *¿Qué pasa si transfiero otra cantidad?* "Te la regresamos a la misma cuenta y tu orden sigue esperando el monto exacto hasta la fecha límite."
3. *¿Por qué me piden CURP y RFC?* "La ley mexicana obliga a identificar a quien cambia pesos por activos digitales. Tus datos los verifica Etherfuse y no los compartimos con la app."
4. *¿Puedo cancelar?* "Sí, mientras no hayas transferido. Si ya transferiste, espera a que se acredite o pide un reembolso desde tu recibo."
5. *¿Quién guarda mi dinero?* "Tus USDC llegan a tu wallet con passkey: solo tú puedes moverlos."
6. *¿Qué pasa si se vence el plazo?* "La orden se cancela sin cobro. Si tu transferencia llega después, te la regresamos."

### 4.3 Anatomía del widget `<MongliRamp>`
```
┌─────────────────────────────────────────┐
│ [Depositar pesos | Retirar a mi banco]  │  ← control segmentado
│ ●──●──○──○  Paso 2 de 4 · Revisa        │  ← stepper (barra banana)
├─────────────────────────────────────────┤
│                 CONTENIDO               │
├─────────────────────────────────────────┤
│ [ Botón primario a todo lo ancho ]      │
│ 🔒 Etherfuse · Stellar · Folio onr_…    │  ← pie de confianza
└─────────────────────────────────────────┘
```
- Ancho de 440 px en escritorio y 100 % en móvil; radio de 20 px; `--surface` con borde `--border` y `--shadow-2`.
- Alto mínimo fijo (~560 px) para que no brinque entre pasos; transición lateral de 180 ms (Motion) y, con `prefers-reduced-motion`, solo cambio de opacidad.
- Los botones de copiar, el control segmentado y el CTA miden al menos 44 px de alto.

### 4.4 Flujo de depósito (MXN → USDC/XLM/CETES), pantalla por pantalla

**Paso 1 · Monto** (`step=amount`)
- Etiqueta "Depositas", campo grande con el prefijo "$" y el sufijo "MXN", y chips de $200, $500, $1,000 y $5,000. En modo prueba, el chip de $5,000 sale deshabilitado con el tooltip "Máximo en sandbox: $500".
- Etiqueta "Recibes", con el monto calculado y un selector de activo: "USDC · Dólar digital", "XLM · Stellar Lumens (próximamente)" y "CETES · Bonos tokenizados".
- Línea de tipo de cambio: "1 USDC = 18.42 MXN ⇄" y, a la derecha, el anillo de cuenta regresiva "1:52".
- Desglose plegable: "Comisiones $3.50 (0.70 %) ▾" (tabla de la sección 3.3).
- Llegada estimada: "Llega en ~5 min después de tu transferencia".
- CTA: **"Continuar"**.
- Errores en línea (debajo del campo, en `--danger`):
  - Debajo del mínimo: "El monto mínimo es $100.00 MXN." (el mínimo real se lee de `/v1/ramp_limits`).
  - Arriba del máximo: "Puedes depositar hasta $500.00 MXN por orden en modo prueba."
  - Arriba del límite del nivel: "Con tu nivel de verificación te quedan $3,200.00 MXN este mes. **Subir de nivel**".
- Al vencer la cotización: se refresca sola, el anillo vuelve a 2:00 y, si el monto que recibes cambió más de 0.5 %, aparece el aviso "El precio se actualizó".

**Paso 2 · Verifica tu identidad** (`step=kyc`, solo si el nivel no alcanza)
- Título: "Verifica tu identidad para continuar".
- Texto: "Es una sola vez. La ley pide identificar a quien cambia pesos por activos digitales. Etherfuse revisa tus datos; la app no los ve."
- Campos: "CURP" (validación de formato en vivo, ✓ verde), "RFC con homoclave" y "Nombre completo como aparece en tu RFC".
- CTA: "Verificar". Estado intermedio: animación del mono con lupa y el texto "Revisando con el SAT… normalmente menos de 2 minutos".
- Si piden INE y selfie: botón "Continuar con Etherfuse" que abre el WebSDK con `lang=es`, y la nota "Necesitarás tu INE y la cámara de tu celular".
- Resultados posibles:
  - "Listo, ya estás verificado" (avanza solo).
  - "El nombre no coincide con tu RFC. Revisa acentos y apellidos" (vuelve a la edición).
  - "No pudimos verificarte en este momento" (botón "Contactar soporte").

**Paso 3 · Tu cuenta bancaria** (`step=bank`)
- Título: "¿Desde qué cuenta vas a transferir?"
- Lista de CLABEs guardadas (tarjeta con el logo del banco, "BBVA •••• 4821" y "A tu nombre ✓") y la opción "+ Agregar CLABE".
- Al agregar: campo "CLABE (18 dígitos)". Con los 3 primeros dígitos se muestra el banco ("BBVA México") y con el dígito verificador "CLABE válida ✓" o "Esta CLABE no es válida: revisa el último dígito".
- Aviso fijo: "Solo puedes pagar desde una cuenta a tu nombre. Si transfieres desde otra cuenta, te regresamos el dinero."
- CTA: "Usar esta cuenta".

**Paso 4 · Revisa y confirma** (`step=review`)
- Resumen en filas:
  - Depositas: **$500.00 MXN**
  - Comisión de cambio: $1.00
  - Comisión de servicio: $2.50
  - Comisión de la app: $0.00
  - Red Stellar: $0.00 · "La pagamos nosotros"
  - Tipo de cambio: 1 USDC = 18.42 MXN
  - **Recibes: 26.95 USDC** · insignia "Garantizado"
  - Llega a: "Tu wallet Mongli •••• 7GQ2"
  - Pagas desde: "BBVA •••• 4821"
- Anillo de cuenta regresiva: "Precio garantizado 1:31".
- Texto legal pequeño: "Al confirmar aceptas los Términos de Mongli.mou y de Etherfuse. Etherfuse procesa la conversión."
- CTA: **"Confirmar y ver datos de pago"**. Si la cotización vence en esta pantalla, se refresca sola y el botón se bloquea 1 s mientras se resalta el cambio.

**Paso 5 · Paga por SPEI** (`step=fund`)
- Encabezado: "Transfiere **$500.00 MXN** desde tu banco" y la línea "Paga antes de las **14:32** · quedan **24:10**" (barra de progreso que se vacía).
- Pestañas: **"Transferencia SPEI"** | "CoDi (QR)". La pestaña CoDi solo aparece si el proveedor lo soporta; en la demo lleva la insignia "Demo".
- Mientras `destination` no exista: *skeleton* del bloque y el texto "Generando tus datos de pago…" con el cargador de banana. **No se muestra ninguna CLABE de relleno.**
- Bloque de datos (cada fila con "Copiar"):
  - CLABE: `646 180 12345678901 2`
  - Referencia numérica: `4829107`
  - Beneficiario: "Etherfuse …" (`recipientName` tal cual)
  - Banco: "STP" (`bankName` tal cual)
  - Monto exacto: `$500.00`
- Botones secundarios: "Copiar todo" y "Compartir instrucciones".
- Lista de pasos:
  1. "Abre la app de tu banco y elige *Transferir a otra cuenta (SPEI)*."
  2. "Pega la CLABE y escribe la referencia numérica."
  3. "Envía **exactamente $500.00** desde tu cuenta BBVA •••• 4821."
- Avisos (en `--info-soft`, no en rojo): "Una sola transferencia por el monto exacto. Si envías otra cantidad o desde otra cuenta, te la regresamos."
- Botón secundario: **"Ya transferí"**. Pone `user_marked_paid=true` (como `PAYMENT_DONE_MARKED_BY_USER` de Transak) y cambia el encabezado a "Buscando tu transferencia… puede tardar unos minutos". **No cambia el estado real.**
- Enlace: "Cancelar orden" (solo en `awaiting_funds` y sin pago detectado), con confirmación: "¿Cancelar? Si ya transferiste, no canceles: te avisaremos cuando llegue."
- Solo en modo prueba: botón **"Simular SPEI recibido"**, que llama a `test_helpers/.../simulate_spei` y por dentro a `fiat_received` de Etherfuse.

**Paso 6 · Seguimiento** (`step=status`)
- Línea de tiempo vertical, con hora en cada hito:
  1. ✓ "Orden creada · 14:07"
  2. ● "Pago recibido · 14:12 · Clave de rastreo BNET01002412…"
  3. ○ "Convirtiendo a USDC"
  4. ○ "Enviando a tu wallet"
  5. ○ "Listo"
- El hito activo lleva un pulso suave en `--info`; los terminados, ✓ en `--leaf`.
- Texto: "Puedes cerrar esta ventana. Te avisaremos por correo y aquí mismo cuando llegue."
- Región `aria-live="polite"` que anuncia cada cambio de hito.
- Al terminar: el mono con una banana (animación de 1.2 s, sin confeti excesivo), "¡Listo! Recibiste **26.95 USDC**", y los botones "Ver recibo" y "Hacer otro depósito".

**Paso 7 · Recibo** (`step=receipt`)
- Encabezado "Recibo de depósito", folio `onr_01JF…` con copiar, y la insignia de estado.
- Secciones:
  - **Montos:** pagaste, desglose de comisiones, tipo de cambio y recibiste.
  - **Origen:** BBVA •••• 4821, clave de rastreo SPEI y hora.
  - **Destino:** wallet •••• 7GQ2, hash de Stellar y el enlace "Ver en Stellar Expert ↗".
  - **Proveedor:** "Conversión procesada por Etherfuse".
- Acciones: "Descargar PDF", "Compartir" y "¿Algo salió mal? Contactar soporte" (lleva el folio prellenado).

### 4.5 Flujo de retiro (USDC → MXN)
1. **Monto:** "Retiras" en USDC, con el saldo visible ("Disponible: 120.50 USDC") y el botón **"Máx"**. Como la red la patrocinamos, Máx usa el saldo completo. Si no la patrocináramos, Máx restaría la comisión de red (MoonPay). "Recibes en tu banco": $2,201.15 MXN, con la cuenta regresiva de la cotización.
2. **Cuenta destino:** CLABE a tu nombre, validada por Mongli Verify (dígito verificador, banco y titular). Aviso: "Solo enviamos a cuentas a tu nombre".
3. **Revisar:** desglose completo y "Llega en ~minutos por SPEI (días hábiles)".
4. **Confirma con tu passkey:** "Confirma con Face ID, huella o el PIN de tu dispositivo". La firma **solo** ocurre al presionar el botón ("polling never signs", Pollar). La huella WebAuthn queda amarrada al monto y destino exactos (patrón de otro proyecto propio (privado)).
5. **Seguimiento:** "USDC enviado" → "Recibimos tu USDC" → "Enviando SPEI a BBVA •••• 4821" → "Depositado · clave de rastreo …".
6. **Recibo:** con el enlace "Descargar comprobante SPEI (CEP de Banxico) ↗" y la nota "Tu banco puede tardar unos minutos en reflejarlo".

### 4.6 Textos por estado (insignia + título + descripción + acción)
| Estado | Insignia (color) | Título | Descripción | Acción |
|---|---|---|---|---|
| `requires_action` | Ámbar "Falta un paso" | "Necesitamos algo de ti" | Según `next_action`: "Verifica tu identidad", "Agrega tu CLABE" o "Confirma con tu passkey" | Botón de la acción |
| `awaiting_funds` | Banana "Esperando tu pago" | "Transfiere $500.00 MXN" | "Paga antes de las 14:32." | "Ver datos de pago" |
| `awaiting_funds` + marcado | Banana "Buscando tu pago" | "Buscando tu transferencia" | "Los SPEI suelen llegar en minutos. En días inhábiles puede ser el siguiente día hábil." | — |
| `funds_received` | Azul "Pago recibido" | "Recibimos tu transferencia" | "Clave de rastreo BNET…. Ahora convertimos tus pesos." | — |
| `processing` | Azul "En proceso" | "Convirtiendo y enviando" | "Estamos convirtiendo a USDC y enviándolo a tu wallet." | — |
| `on_hold` | Ámbar "En revisión" | "Tu orden está en revisión" | "Hacemos una revisión de rutina. Puede tardar hasta 24 h. Tu dinero está seguro." | "Contactar soporte" |
| `completed` | Verde "Completado" | "¡Listo!" | "Recibiste 26.95 USDC." | "Ver recibo" |
| `expired` | Gris "Venció" | "El plazo para pagar terminó" | "No se te cobró nada. Si transferiste tarde, te regresamos el dinero a tu cuenta." | "Crear nueva orden" |
| `canceled` | Gris "Cancelada" | "Cancelaste esta orden" | "No se te cobró nada." | "Crear nueva orden" |
| `failed` | Rojo "No se completó" | "No pudimos completar tu orden" | `failure.user_message` + quién lo resuelve | Según `resolution_action` |
| `refunding` | Ámbar "Reembolso en curso" | "Te estamos regresando tu dinero" | "Los reembolsos por SPEI tardan hasta 5 días hábiles." | — |
| `refunded` | Gris "Reembolsada" | "Te regresamos $500.00 MXN" | "A BBVA •••• 4821 · clave de rastreo …" | "Ver recibo" |

El tiempo de 24 h en revisión se apoya en que Banxico puede retener hasta 24 h los SPEI a clientes de proveedores de activos virtuales [05]. El de 5 días hábiles en reembolsos sale de Stripe MX; el plazo real de Etherfuse está **[sin confirmar]**.

### 4.7 Catálogo de errores (código de API → texto para el usuario)
| Código | Texto | Acción |
|---|---|---|
| `amount_too_small` | "El monto mínimo es $X MXN." | Corregir el monto |
| `amount_too_large` | "El máximo por orden es $X MXN." | Corregir el monto |
| `limit_exceeded` | "Con tu nivel de verificación te quedan $X este mes." | "Subir de nivel" |
| `quote_expired` | "El precio se actualizó. Revisa el nuevo monto." | Se refresca solo |
| `kyc_required` | "Verifica tu identidad para continuar." | Abrir KYC |
| `kyc_rejected` | "No pudimos verificar tu identidad." | "Contactar soporte" |
| `bank_account_invalid` | "Esta CLABE no es válida. Revisa los 18 dígitos." | Editar |
| `bank_account_name_mismatch` | "La cuenta debe estar a tu nombre." | Usar otra CLABE |
| `bank_account_unavailable` | "Esta CLABE ya está registrada por otra cuenta." | "Contactar soporte" |
| `deposit_returned` (evento) | "Recibimos $480.00, pero tu orden era de $500.00. Te regresamos $480.00 a tu cuenta. Tu orden sigue abierta hasta las 14:32." | Ver datos de pago |
| `deposit_wrong_account` (evento) | "Llegó una transferencia desde una cuenta que no es la tuya registrada. La regresamos." | Ver datos de pago |
| `trustline_missing` | "Tu wallet necesita activar USDC. Lo hacemos por ti en un toque." | "Activar USDC" |
| `provider_unavailable` | "Nuestro socio de conversión no responde. No se te cobró nada. Intenta en unos minutos." | "Reintentar" |
| `rate_limited` | "Demasiados intentos. Espera unos segundos." | — |
| `unsupported_region` | "Las rampas por ahora solo están disponibles en México." | — |

---

## 5. Componentes a construir (en `mongli-mou`)

> Antes de escribir código hay que leer la guía de `node_modules/next/dist/docs/` (lo pide `AGENTS.md`: Next.js 16 trae cambios incompatibles).

| Archivo | Tipo | Responsabilidad |
|---|---|---|
| `src/app/rampas/page.tsx` | Server | Página, `metadata` (título "Rampas MXN ↔ USDC · Mongli.mou") y secciones |
| `src/components/ramp/MongliRamp.tsx` | Client | Contenedor del widget: pestañas, stepper, máquina de estados y pie de confianza |
| `src/components/ramp/machine.ts` | Lib | `useReducer` con `step`, `order` y `quote`; transiciones de la sección 6.4; en la demo simula con temporizadores |
| `src/components/ramp/AmountStep.tsx` | Client | Campo de monto, chips, `AssetSelect`, `RateLine` y `FeeBreakdown` |
| `src/components/ramp/CountdownRing.tsx` | Client | Anillo SVG; anuncia por `aria-live` a los 30 s y al vencer, no cada segundo |
| `src/components/ramp/FeeBreakdown.tsx` | Client | Tabla plegable; la suma se comprueba en desarrollo con `console.assert` |
| `src/components/ramp/KycStep.tsx` | Client | CURP, RFC y nombre con validadores (`lib/validators/curp.ts`, `rfc.ts`) |
| `src/components/ramp/BankAccountStep.tsx` | Client | CLABE con dígito verificador y banco por prefijo (catálogo de bancos SPEI) |
| `src/components/ramp/ReviewStep.tsx` | Client | Resumen y CTA |
| `src/components/ramp/FundingInstructions.tsx` | Client | CLABE 3-3-11-1, `CopyField`, "Copiar todo", plazo y pestaña CoDi |
| `src/components/ramp/CodiQr.tsx` | Client | QR (librería `qrcode`) con marca de agua "DEMO" mientras no haya Pey real |
| `src/components/ramp/OrderTimeline.tsx` | Client | Línea de tiempo de 5 hitos con `aria-live` |
| `src/components/ramp/StatusBadge.tsx` | Shared | Insignia por estado (tabla 4.6) |
| `src/components/ramp/Receipt.tsx` | Client | Recibo con enlaces al explorador y al CEP |
| `src/components/ramp/CopyField.tsx` | Client | Botón "Copiar" → "Copiado ✓" durante 1.5 s; copia sin espacios |
| `src/components/ramp/TestModeBanner.tsx` | Shared | "Modo prueba · testnet · sin dinero real" |
| `src/components/ramp/sections/*` | Server | Cómo funciona, comisiones, estados, API, cobertura y FAQ |

Reutilizar `BananaLoader`, `Logo`, `Toast` y `primitives` que ya existen en `src/components/brand` y `src/components/ui`.

**Accesibilidad:**
- Montos con `inputmode="decimal"`.
- Errores ligados con `aria-describedby`.
- Foco al título de cada paso al avanzar.
- Contraste AA en los dos temas.
- Mientras se carga, el botón primario dice "Calculando…".
- Nada depende solo del color: cada insignia lleva texto.

---

## 6. API de órdenes de rampa (propuesta)

Se apoya en el plan (sección 5.1): `POST /v1/ramp_quotes`, `POST /v1/onramps`, `POST /v1/offramps`. Convenciones: estilo Stripe, `Authorization: Bearer mm_test_sk_…`, `Idempotency-Key` obligatorio en cada POST que mueve dinero, montos como **cadenas decimales** con su moneda (el ledger guarda centavos enteros), fechas ISO 8601 en UTC y prefijos de ID (`rq_`, `onr_`, `ofr_`, `pa_`, `rs_`, `evt_`).

### 6.1 Endpoints
| Método | Ruta | Qué hace |
|---|---|---|
| GET | `/v1/ramp_limits?customer=cus_…&direction=on` | Mínimo, máximo por orden, lo que queda en el mes, nivel KYC y el siguiente nivel |
| POST | `/v1/ramp_quotes` | Cotización firme por 120 s (la de Etherfuse) |
| POST | `/v1/payment_accounts` | Registra una CLABE (Mongli Verify y luego Etherfuse) |
| POST | `/v1/onramps` | Crea la orden de depósito desde una cotización vigente |
| GET | `/v1/onramps/{id}` | Lee la orden; trae `next_poll_after` |
| GET | `/v1/onramps?customer=…&status=open` | Órdenes abiertas para reanudar |
| POST | `/v1/onramps/{id}/cancel` | Solo en `awaiting_funds` sin pago detectado |
| POST | `/v1/onramps/{id}/mark_paid` | Marca "ya transferí"; solo informativo |
| GET | `/v1/onramps/{id}/receipt` | Recibo en JSON; con `?format=pdf`, en PDF |
| POST | `/v1/offramps` · GET `/v1/offramps/{id}` · POST `/v1/offramps/{id}/authorize` | Retiro; `authorize` recibe la firma WebAuthn/Soroban |
| POST | `/v1/ramp_sessions` | Crea `client_secret` para el widget (como `OnrampSession` de Stripe) |
| POST | `/v1/test_helpers/onramps/{id}/simulate_spei` | Solo en test: simula el depósito (`fiat_received` en Etherfuse) |
| POST | `/v1/test_helpers/onramps/{id}/simulate_wrong_amount` | Solo en test: provoca un `deposit_returned` |

### 6.2 Cotización
```http
POST /v1/ramp_quotes
Idempotency-Key: 6d1c…
{
  "direction": "on",
  "customer": "cus_01J…",
  "source": { "currency": "MXN", "amount": "500.00", "rail": "spei" },
  "destination": { "asset": "USDC", "network": "stellar", "wallet": "wal_01J…" }
}
```
```json
{
  "id": "rq_01JF…",
  "object": "ramp_quote",
  "direction": "on",
  "source": { "currency": "MXN", "amount": "500.00", "rail": "spei" },
  "destination": { "asset": "USDC", "network": "stellar", "amount": "26.95" },
  "rate": { "mid_market": "18.4200", "before_fees": "18.4200", "after_fees": "18.5529", "display": "1 USDC = 18.42 MXN" },
  "fees": [
    { "type": "fx", "label": "Comisión de cambio", "amount": "1.00", "currency": "MXN", "bps": 20, "paid_to": "provider" },
    { "type": "platform", "label": "Comisión de servicio", "amount": "2.50", "currency": "MXN", "bps": 50, "paid_to": "mongli" },
    { "type": "developer", "label": "Comisión de la app", "amount": "0.00", "currency": "MXN", "bps": 0, "paid_to": "developer" },
    { "type": "network", "label": "Red Stellar", "amount": "0.00", "currency": "MXN", "sponsored": true }
  ],
  "fees_total": { "amount": "3.50", "currency": "MXN", "effective_bps": 70 },
  "estimated_arrival_seconds": 300,
  "provider": "etherfuse",
  "provider_quote_id": "…",
  "expires_at": "2026-12-04T20:09:00Z",
  "livemode": false
}
```
`fees_total.amount` siempre es la suma de `fees[].amount`; hay una prueba de propiedades con fast-check y un `CHECK` en la base. Las cifras de `rate`, `fees` y `effective_bps` son **ilustrativas** y no salen de una cotización real.

### 6.3 Orden de depósito
```http
POST /v1/onramps
Idempotency-Key: 9a2e…
{ "quote": "rq_01JF…", "customer": "cus_01J…", "source_account": "pa_01J…", "metadata": { "order_ref": "A-123" } }
```
```json
{
  "id": "onr_01JF…",
  "object": "onramp",
  "status": "awaiting_funds",
  "next_action": {
    "type": "fund_spei",
    "fund_spei": {
      "ready": true,
      "clabe": "646180123456789012",
      "reference": "4829107",
      "beneficiary": "…",
      "bank_name": "STP",
      "amount": "500.00",
      "currency": "MXN",
      "from_account": { "id": "pa_01J…", "bank_name": "BBVA México", "last4": "4821" },
      "deadline": "2026-12-04T20:32:00Z",
      "hosted_instructions_url": "https://…/i/onr_01JF…"
    }
  },
  "user_marked_paid": false,
  "source": { "currency": "MXN", "amount": "500.00" },
  "destination": { "asset": "USDC", "network": "stellar", "amount": "26.95", "wallet": "wal_01J…", "address": "C…" },
  "fees": [ "…igual que la cotización…" ],
  "timeline": [
    { "step": "created", "status": "succeeded", "at": "2026-12-04T20:07:00Z" },
    { "step": "funds_received", "status": "pending", "at": null },
    { "step": "conversion", "status": "not_started", "at": null },
    { "step": "delivery", "status": "not_started", "at": null },
    { "step": "completed", "status": "not_started", "at": null }
  ],
  "funding": { "spei_tracking_key": null, "received_at": null, "returned_deposits": [] },
  "delivery": { "stellar_tx_hash": null, "explorer_url": null },
  "failure": null,
  "refund": null,
  "receipt_url": null,
  "next_poll_after": "2026-12-04T20:07:15Z",
  "provider": { "name": "etherfuse", "order_id": "…", "status": "created" },
  "livemode": false
}
```
- Mientras Etherfuse no entregue `destination`, `fund_spei.ready = false` y los campos de la CLABE van en `null`. El widget muestra "Generando tus datos de pago…".
- `next_action.type` puede ser: `verify_identity` (trae `url` del WebSDK), `add_bank_account`, `fund_spei`, `fund_codi` (trae `qr_payload`, `expires_at`), `authorize_transfer` (off-ramp, trae `challenge`) o `enable_trustline`.

### 6.4 Máquina de estados
```
requires_action ──► awaiting_funds ──► funds_received ──► processing ──► completed
       ▲                 │   │                │                │
       └─(KYC/trustline)─┘   ├─► expired      ├─► on_hold ─────┤
                             └─► canceled     └─► failed ──► refunding ──► refunded
```
- Transiciones permitidas en una tabla `ramp_order_transitions` y aplicadas con un `CHECK` o *trigger* en Postgres. Cualquier otra transición se rechaza.
- `completed`, `expired`, `canceled`, `failed` (sin reembolso) y `refunded` son terminales.
- Mapeo desde Etherfuse: `created`→`awaiting_funds`; `funded`→`funds_received`; `sourcingLiquidity`→`processing`; `claimable`→`requires_action` (`enable_trustline`), aunque con trustline patrocinada no debería ocurrir; `completed`→`completed`; `failed`→`failed`; `canceled` con el plazo vencido→`expired` y si no→`canceled`; `refunded`→`refunded`.
- Mapeo a SEP-24 (Mongli Anchor): `awaiting_funds`→`pending_user_transfer_start`, `funds_received`→`pending_anchor`, `processing`→`pending_stellar`, `on_hold`→`on_hold`, `requires_action`→`pending_user` o `pending_trust`, y el resto con su mismo nombre. `user_action_required_by` = `deadline`.

### 6.5 Falla explicable (inspirada en Pollar)
```json
"failure": {
  "code": "provider_fulfillment_failed",
  "message": "Etherfuse no pudo completar la conversión.",
  "user_message": "No pudimos completar tu orden. Tu dinero está seguro y te lo vamos a regresar.",
  "failed_step": "conversion",
  "resolution_owner": "mongli",
  "resolution_action": "refund",
  "retryable": false,
  "provider_code": "fulfillmentFailed"
}
```
`resolution_owner`: `user` (el usuario corrige algo), `developer` (configuración de la app), `mongli` (lo resolvemos nosotros) o `provider` (esperamos al socio). El dashboard muestra la columna **"Quién actúa"**, como "Needs" en Pollar.

### 6.6 Eventos (webhooks con Standard Webhooks: `webhook-id`, `webhook-timestamp`, `webhook-signature`)
`onramp.created`, `onramp.requires_action`, `onramp.awaiting_funds`, `onramp.funding_instructions_ready`, `onramp.deposit_returned`, `onramp.funds_received`, `onramp.processing`, `onramp.on_hold`, `onramp.completed`, `onramp.expired`, `onramp.canceled`, `onramp.failed`, `onramp.refunded`. Lo mismo con el prefijo `offramp.*`, más `offramp.authorized` y `offramp.payout_sent`.

Cada evento trae `id` único. Etherfuse no lo trae, así que deduplicamos con `orderId + status + updatedAt` [05]. Cada evento lleva la orden completa.

### 6.7 Formato de error
```json
{ "error": {
  "type": "invalid_request_error",
  "code": "amount_too_small",
  "message": "source.amount must be ≥ 100.00 MXN",
  "user_message": "El monto mínimo es $100.00 MXN.",
  "param": "source.amount",
  "details": { "minimum": "100.00", "currency": "MXN" },
  "doc_url": "https://…/docs/errors#amount_too_small",
  "request_id": "req_…"
} }
```
- `message` es técnico (en inglés, para logs); `user_message` va en español y se puede mostrar tal cual.
- Mapeo desde Etherfuse: `amount-out-of-range`→`amount_too_small`/`amount_too_large` (con `minimumSourceAmount`→`details.minimum`); `order-limit-exceeded`→`amount_too_large`; `volume-limit-exceeded`→`limit_exceeded`; `quote-expired`→`quote_expired`; `sandbox-limit-exceeded`→`amount_too_large` con `details.sandbox=true`; `payment-account-unavailable`→`bank_account_unavailable`.

### 6.8 Widget como SDK (`@moni/react`, nombre del scope por confirmar)
```tsx
<MongliRamp
  clientSecret={rs.client_secret}       // de POST /v1/ramp_sessions (servidor)
  direction="on"                         // "on" | "off"
  defaultAmount="500"
  appearance={{ theme: "dark", accent: "#ffd23f", radius: 20 }}
  locale="es-MX"
  onStatusChange={(order) => {}}
  onComplete={(order) => {}}
  onClose={() => {}}
/>
```
- El `client_secret` no se guarda en logs ni en URLs, igual que en Stripe.
- Montar el widget con el mismo `client_secret` reanuda la orden donde se quedó.
- El widget solo se monta si `POST /v1/ramp_sessions` respondió 200. Si no, se muestra una tarjeta alternativa: "Las rampas no están disponibles en este momento".

---

## 7. Qué falta confirmar

1. **Etherfuse:** si respeta el monto entregado de la orden cuando el SPEI llega tarde pero dentro de los 25 minutos, y cuánto tarda un reembolso (`refunded`). Hay que probarlo en sandbox.
2. **Etherfuse:** mínimos y máximos por orden y límites mensuales en producción (la guía de México no los da).
3. **CoDi como fondeo de una orden de Etherfuse:** **[sin confirmar]**. Exige la referencia numérica y la cuenta registrada.
4. **Lista completa de estados de Ramp Network** y **vigencia de la cotización de Koywe**: no se pudieron leer.
5. **Coinbase:** límites actuales y si Guest Checkout hospedado se retiró de verdad (las búsquedas dan cifras que chocan).
6. **Límites por nivel KYC de Mongli.mou** (por ejemplo, el nivel 1 por debajo de 210 UMA al mes): propuesta pendiente de **opinión legal** [05].
7. **Mercado Pago:** si el `status_detail` real es `waiting_payment` o `waiting_transfer` (su propia página dice los dos).

---

## 8. Fuentes

- Stripe, Crypto Onramp (resumen): https://docs.stripe.com/crypto/onramp
- Stripe, Embedded onramp (estados, cotizaciones, errores, eventos): https://docs.stripe.com/crypto/onramp/embedded
- Stripe, transferencias bancarias de México: https://docs.stripe.com/payments/mx-bank-transfers?locale=es-419
- Etherfuse, índice: https://docs.etherfuse.com/llms.txt
- Etherfuse, obtener orden: https://docs.etherfuse.com/api-reference/orders/get-order.md
- Etherfuse, crear cotización: https://docs.etherfuse.com/api-reference/quotes/create-quote.md
- Etherfuse, pruebas de on-ramp: https://docs.etherfuse.com/guides/testing-onramps.md
- Etherfuse, México: https://docs.etherfuse.com/guides/countries/mexico.md
- Etherfuse, KYC WebSDK: https://docs.etherfuse.com/guides/kyc-websdk.md
- Pollar, rampas: https://docs.pollar.xyz/docs/core-concepts/ramps
- Pollar, flujo de rampa: https://docs.pollar.xyz/docs/core-concepts/ramp-flow
- Pollar, React SDK (RampWidget): https://docs.pollar.xyz/docs/sdk-reference/pollar-react
- Pollar, UI de pagos: https://docs.pollar.xyz/docs/guides/payments-ui
- Pollar, órdenes (operador): https://docs.pollar.xyz/docs/operator-guide/ramps/orders
- MoonPay, transacción de compra: https://dev.moonpay.com/api-reference/widget/getbuytransaction.md
- MoonPay, guía de diseño on-ramp: https://dev.moonpay.com/widget/on-ramp/design-guide.md
- MoonPay, guía de diseño off-ramp: https://dev.moonpay.com/widget/off-ramp/design-guide
- Transak, estados de orden: https://docs.transak.com/docs/tracking-user-kyc-and-order-status
- Transak, vencimiento de cotización: https://transak.com/glossary/quote-expiry
- Transak, cálculo de comisiones: https://transak.com/fees-pricing-calculation
- Coinbase, estado de transacción: https://docs.cdp.coinbase.com/onramp/core-features/transaction-status.md
- Coinbase, FAQ de onramp: https://docs.cdp.coinbase.com/onramp/additional-resources/faq
- Ramp Network, webhooks: https://docs.rampnetwork.com/webhooks
- Mercado Pago, transferencias SPEI (Orders): https://www.mercadopago.com.mx/developers/es/docs/checkout-api-orders/payment-integration/spei-transfers
- SEP-24: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0024.md
- Stellar, wallet SEP-24: https://developers.stellar.org/docs/build/apps/wallet/sep24
- MoneyGram Ramps: https://developer.moneygram.com/moneygram-developer/docs/moneygram-ramps
- Stellar, guía de MoneyGram Access: https://developers.stellar.org/docs/building-apps/moneygram-access-integration-guide
- Bitso, depósito SPEI: https://support.bitso.com/hc/en-us/articles/4415147781012-How-to-make-an-SPEI-transfer-in-Mexican-pesos
- Bitso, cambio de CLABE: https://support.bitso.com/hc/en-us/articles/9217803568660-Why-did-my-CLABE-for-SPEI-deposits-change-and-how-do-I-find-it
- Koywe, webhooks y estados: https://docs.koywe.com/documentation/webhooks-and-callbacks
- Alfred Pay, crear pago: https://alfredpay.readme.io/docs/how-to-create-a-payment
- Banxico, CoDi: https://www.banxico.org.mx/sistemas-de-pago/codi-cobro-digital-banco-me.html
- Banamex, cobro digital: https://www.banamex.com/es/centro-de-ayuda/servicios-digitales/app-banamex/cobro-digital.htm
- Xataka, guía de CoDi: https://www.xataka.com.mx/aplicaciones/codi-guia-definitiva-como-pagar-como-vender-que-no-solo-codigos-qr-que-bancos-participan-mexico
- Reportes internos: [02] `02-pollar.md`, [05] `05-etherfuse-rampas-mxn.md`, plan maestro `docs/PLAN.md`
