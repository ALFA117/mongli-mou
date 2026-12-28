/* Órdenes que procesa el sandbox de Etherfuse (provider: "etherfuse_sandbox"). No es una ruta (no se llama route.ts). */

import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { walletProofText } from "@/lib/ramp-wallet";
import { database } from "@/lib/server/db";
import { ApiError } from "@/lib/server/http";
import {
  canReceive,
  deriveEtherfuseStatus,
  etherfuseClient,
  EtherfuseError,
  failureReason,
  findDelivery,
  quoteView,
  requireSandboxAmount,
  sourceBank,
  type EtherfuseAccount,
  type EtherfuseClient,
  type EtherfuseOrder,
} from "@/lib/server/etherfuse";
import type { Draft, SavedOrder, StoredQuote } from "@/lib/server/order-store";
import { createOrder, orderIdFromMemo, orderMemo, ORDERS_PER_HOUR_PER_IP, WALLETS_PER_HOUR_PER_IP, type CreateOrderInput, type OrderPayload } from "@/lib/server/orders";
import { parseQuoteParams } from "@/lib/server/quote";
import {
  defaultSettlementDeps,
  explorerTx,
  loadAccount,
  TESTNET_HORIZON,
  TESTNET_USDC_ISSUER,
  usdcRoom,
  type OrderStatus,
} from "@/lib/server/settlement";
import { accountExists } from "@/lib/server/stellar";
import { createdExtra, orderBase, requireTokenFits, takeHourlySlot, withPaymentData, type Webhook } from "./_shared";

type ProviderOrder = OrderPayload & { etherfuseOrderId: string };

export function isEtherfuseOrder(order: OrderPayload): order is ProviderOrder {
  return order.etherfuseOrderId !== undefined;
}

/* ------------------------------------------------------------------ */
/* Wallets de prueba                                                   */
/* ------------------------------------------------------------------ */

/** Cada orden recorre la lista de wallets registradas: este tope evita que alguien la llene. */
const MAX_WALLETS = 300;
const READY_CHECKS = 8;
const READY_CHECK_MS = 1_000;

/**
 * Registra en nuestra organización de Etherfuse una wallet de prueba para que pueda recibir USDC.
 * Etherfuse no comprueba de quién es la wallet, así que lo hacemos aquí: quien la registra firma walletProofText() con
 * su llave. Y como todo queda a nombre de nuestra organización, solo entran wallets de prueba: una dirección que
 * también existe en la red principal puede ser la de una persona y se rechaza.
 * Repetirlo no crea nada: devuelve la misma wallet, sin gastar cupo.
 */
export async function registerTestWallet(request: Request, rawAddress: string, rawSignature: unknown) {
  const address = rawAddress.trim().toUpperCase();
  if (StrKey.isValidEd25519SecretSeed(address)) {
    throw new ApiError(400, "secret_key_detected", "Eso es una llave secreta (empieza con S), no una dirección. No la compartas con nadie; usa tu dirección pública G.");
  }
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new ApiError(400, "invalid_address", "La dirección no es una cuenta de Stellar válida: empieza con G y tiene 56 caracteres.");
  }
  if (!provesOwnership(address, rawSignature)) {
    throw new ApiError(
      400,
      "invalid_wallet_signature",
      `«signature» debe ser la firma SEP-53 en base64 del texto «${walletProofText(address)}», hecha con la llave de esa wallet.`,
    );
  }

  const client = etherfuseClient();
  const accounts = await client.listAccounts();
  const existing = accounts.find((a) => a.kind === "wallet" && a.address === address);
  let account: EtherfuseAccount;
  if (existing) {
    account = existing;
  } else {
    if (accounts.filter((a) => a.kind === "wallet").length >= MAX_WALLETS) {
      throw new ApiError(503, "wallet_limit_reached", "Ya no caben más wallets de prueba en nuestra cuenta del sandbox de Etherfuse. Escríbenos para liberar espacio.");
    }
    await requireTestWallet(address);
    const release = takeHourlySlot(request, "ramp-wallets", WALLETS_PER_HOUR_PER_IP, "wallet_registration_limited", "registros de wallets");
    try {
      account = await client.registerWallet(address);
    } catch (err) {
      release();
      throw err;
    }
  }
  // Nace «pending» y en segundos queda lista. Si tarda más, se responde igual: crear la orden avisa si aún no puede recibir.
  for (let i = 0; i < READY_CHECKS && !canReceive(account); i++) {
    await defaultSettlementDeps.sleep(READY_CHECK_MS);
    account = await client.getAccount(account.id).catch(() => account);
  }
  return {
    status: existing ? 200 : 201,
    body: { ok: true, mode: "test", provider: "etherfuse_sandbox", network: "testnet", address, registered: true, ready: canReceive(account), reused: existing !== undefined },
  };
}

function provesOwnership(address: string, signature: unknown): boolean {
  if (typeof signature !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(signature)) return false;
  try {
    return Keypair.fromPublicKey(address).verifyMessage(walletProofText(address), Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

/**
 * Existe en testnet, con trustline de USDC, y no existe en la red principal. Esa última pregunta gasta del tope de
 * consultas a Horizon mainnet que se comparte con /verify/stellar, así que va al final; sin cupo no se registra.
 */
async function requireTestWallet(address: string): Promise<void> {
  const test = await loadAccount(defaultSettlementDeps, TESTNET_HORIZON, address);
  if (!test) throw notOnTestnet();
  if (usdcRoom(test) === null) throw noTrustline();
  const main = await accountExists(address, "mainnet");
  if (main === null) {
    throw new ApiError(503, "horizon_unavailable", "No pudimos comprobar que la wallet sea solo de prueba. Intenta de nuevo en unos segundos.", { "Retry-After": "10" });
  }
  if (main) {
    throw new ApiError(400, "mainnet_wallet_rejected", "Esa dirección también existe en la red principal de Stellar. Usa una wallet creada solo para pruebas.");
  }
}

const notOnTestnet = () =>
  new ApiError(400, "destination_not_found", "Esa cuenta no existe en la testnet de Stellar. Fondéala con Friendbot y agrégale la trustline de USDC.");
const noTrustline = () =>
  new ApiError(
    400,
    "no_trustline",
    `La cuenta destino no tiene trustline al USDC de prueba de Circle (emisor ${TESTNET_USDC_ISSUER}). Agrégala en tu wallet y vuelve a intentar.`,
  );

/* ------------------------------------------------------------------ */
/* Órdenes                                                             */
/* ------------------------------------------------------------------ */

/** Una orden sin depósito que lleva este tiempo se da por abandonada si alguien más necesita su monto. */
const ABANDONED_AFTER_MS = 10 * 60_000;
const CANCEL_CHECKS = 6;
const CANCEL_CHECK_MS = 1_000;

/**
 * Crea la orden en Etherfuse y la firma en nuestro token.
 * Exige que la wallet de destino ya esté registrada en nuestra organización de Etherfuse (POST /api/v1/ramp/wallets) y
 * que tenga trustline de USDC: sin ella Etherfuse deja un saldo reclamable y el hash final sería el del
 * reclamo de la wallet, no el de su entrega.
 * La orden se guarda en `draft` antes de crearla en Etherfuse: ahí su id es el de la cotización y ya se conoce.
 */
export async function createEtherfuseOrder(secret: string, input: CreateOrderInput, hook: Webhook | null, draft: Draft) {
  if (input.asset !== "USDC") {
    throw new ApiError(400, "provider_asset_not_supported", "Con provider \"etherfuse_sandbox\" el activo debe ser USDC.");
  }
  if (hook && !database()) {
    throw new ApiError(
      400,
      "provider_webhook_not_supported",
      "Este servidor no tiene base de datos: con provider \"etherfuse_sandbox\" no puede guardar los avisos para «webhookUrl». Consulta el estado con GET /api/v1/ramp/orders/{id}.",
    );
  }
  // Mismo mínimo que la cotización (50 MXN); el máximo es el del sandbox.
  const { amountMxn } = parseQuoteParams(new URLSearchParams({ amount: String(input.amountMxn), to: input.asset }));
  requireSandboxAmount(amountMxn);
  const client = etherfuseClient();
  // Antes de llamar a Etherfuse: así nuestro plazo de 25 min vence un poco antes que el suyo, nunca después.
  const now = Date.now();

  const [dest, accounts] = await Promise.all([loadAccount(defaultSettlementDeps, TESTNET_HORIZON, input.destination), client.listAccounts()]);
  if (!dest) throw notOnTestnet();
  const room = usdcRoom(dest);
  if (room === null) throw noTrustline();
  const registered = accounts.filter((a) => a.kind === "wallet" && a.address === input.destination);
  if (registered.length === 0) {
    throw new ApiError(
      400,
      "destination_not_registered",
      "Esa wallet no está registrada en nuestra cuenta del sandbox de Etherfuse, así que no puede entregarle. Crea una de prueba en /rampas o regístrala con POST /api/v1/ramp/wallets. Con provider \"self_test\" paga nuestra cuenta, sin registro.",
    );
  }
  const wallet = registered.find(canReceive);
  if (!wallet) {
    throw new ApiError(503, "destination_not_ready", "Esa wallet está registrada en el sandbox de Etherfuse, pero todavía no puede recibir (en revisión o en mantenimiento).");
  }
  const bank = sourceBank(accounts);

  const quote = await client.createQuote({ sourceAccountId: bank.id, destinationAccountId: wallet.id, amountMxn: String(amountMxn) });
  const view = quoteView(quote);
  const { amountOut } = view;
  if (room < amountOut) {
    throw new ApiError(400, "trustline_full", "La trustline de USDC de la cuenta destino no tiene espacio para ese monto (llegó a su límite).");
  }
  const { payload } = createOrder(
    secret,
    {
      amountMxn,
      asset: "USDC",
      amountOut,
      xlmPerUsdc: null,
      usdMxn: view.fx.usdMxn,
      feesMxn: view.fees.totalMxn,
      dest: input.destination,
      etherfuseOrderId: quote.quoteId,
      ...(hook ?? {}),
    },
    now,
  );
  requireTokenFits(secret, payload);
  const order = payload as ProviderOrder;
  await draft.save(order, view);
  return placeOrder(secret, client, order, view, draft);
}

/** Crea en Etherfuse una orden ya guardada y la confirma. */
async function placeOrder(secret: string, client: EtherfuseClient, order: ProviderOrder, quote: StoredQuote, draft: Draft) {
  const create = () => client.createOrder({ quoteId: order.etherfuseOrderId, memo: orderMemo(order.id) });
  let remote: EtherfuseOrder;
  try {
    remote = await create().catch(async (err) => {
      if (!(err instanceof ApiError) || err.code !== "amount_in_use" || !(await releaseAbandoned(client, order.amountMxn))) throw err;
      return create();
    });
  } catch (err) {
    if (wasRejected(err)) await draft.discard(err.slug ?? err.code).catch(() => {}); // si no se pudo, el reintento la retoma
    throw err;
  }
  await draft.confirm(remote.status);
  return etherfuseOrderView(order, remote, "awaiting_deposit", createdExtra(secret, order, quote));
}

/** true = Etherfuse contestó que no: la orden no existe. En cualquier otro error pudo haberse creado. */
const wasRejected = (err: unknown): err is EtherfuseError =>
  err instanceof EtherfuseError && !err.ambiguous && err.code !== "provider_unexpected_response";

/** Sigue con una orden que se guardó pero no se confirmó (el proceso se cayó o Etherfuse no contestó). */
export async function resumeEtherfuseOrder(secret: string, saved: SavedOrder, draft: Draft) {
  const order = withPaymentData(secret, saved.order) as ProviderOrder;
  const client = etherfuseClient();
  const remote = await client.findOrder(order.etherfuseOrderId);
  const status = remote && deriveEtherfuseStatus(order, remote, Date.now());
  if (remote && status !== "expired" && status !== "failed") {
    await draft.confirm(remote.status);
    return etherfuseOrderView(order, remote, status as OrderStatus, createdExtra(secret, order, saved.quote));
  }
  if (!remote && Date.now() < order.exp * 1000) {
    try {
      return await placeOrder(secret, client, order, saved.quote, draft);
    } catch (err) {
      // Su cotización dura unos 2 minutos: si ya venció, se crea otra orden con una nueva.
      if (wasRejected(err) && err.slug === "quote-expired") return null;
      throw err;
    }
  }
  await draft.discard("not_confirmed");
  return null;
}

/** La orden que ya creó una Idempotency-Key, con su estado de ahora. */
export async function replayEtherfuseOrder(secret: string, saved: SavedOrder) {
  return readEtherfuseOrder(withPaymentData(secret, saved.order) as ProviderOrder, createdExtra(secret, saved.order, saved.quote));
}

/**
 * Etherfuse acepta una sola orden en espera por monto. Si la que estorba es nuestra, no tiene depósito y lleva más de
 * 10 minutos, la cancela. Devuelve true cuando ese monto quedó libre. Nunca lanza: si algo falla, sigue ocupado.
 */
async function releaseAbandoned(client: EtherfuseClient, amountMxn: number): Promise<boolean> {
  try {
    const { orders } = await client.listOrders(1);
    const abandoned = orders.find(
      (o) =>
        o.status === "created" &&
        !o.fundingTransactionId &&
        orderIdFromMemo(o.memo) !== null &&
        Number(o.sourceAmount) === amountMxn &&
        o.createdAt !== null &&
        Date.now() - Date.parse(o.createdAt) > ABANDONED_AFTER_MS,
    );
    if (!abandoned) return false;
    await client.cancelOrder(abandoned.id);
    for (let i = 0; i < CANCEL_CHECKS; i++) {
      const { status } = await client.getOrder(abandoned.id);
      if (status !== "created") return status === "canceled";
      await defaultSettlementDeps.sleep(CANCEL_CHECK_MS);
    }
    return false;
  } catch (err) {
    if (err instanceof ApiError) return false;
    throw err;
  }
}

/** Cancela una orden sin depósito para liberar su monto. Etherfuse tarda unos segundos en marcarla. */
export async function cancelEtherfuseOrder(order: ProviderOrder) {
  const client = etherfuseClient();
  const before = await client.getOrder(order.etherfuseOrderId);
  const status = deriveEtherfuseStatus(order, before, Date.now());
  if (before.status === "canceled") return etherfuseOrderView(order, before, status, { cancelRequested: false });
  // Con el depósito hecho la orden ya se está entregando, aunque Etherfuse todavía la muestre como creada.
  if (before.status !== "created" || before.fundingTransactionId) throw new ApiError(409, "order_not_cancelable", "Esta orden ya no se puede cancelar: su depósito ya llegó o la orden ya terminó.");
  await client.cancelOrder(order.etherfuseOrderId);
  return etherfuseOrderView(order, before, status, { cancelRequested: true });
}

/** Estado actual, leído de Etherfuse. */
export async function readEtherfuseOrder(order: ProviderOrder, extra: Record<string, unknown> = {}) {
  const remote = await etherfuseClient().getOrder(order.etherfuseOrderId);
  return etherfuseOrderView(order, remote, deriveEtherfuseStatus(order, remote, Date.now()), extra);
}

/** Depósitos en curso en este proceso: dos clics seguidos comparten la misma llamada. */
const depositing = new Map<string, Promise<void>>();

/**
 * Avisa al sandbox que «llegó» el SPEI. Etherfuse entrega después (unos 2 minutos): la respuesta normal es «sending» y
 * el hash sale al consultar el estado. Si el depósito ya estaba hecho, responde el estado actual sin repetirlo.
 */
export async function simulateEtherfuseDeposit(request: Request, order: ProviderOrder) {
  const client = etherfuseClient();
  const before = await client.getOrder(order.etherfuseOrderId);
  const status = deriveEtherfuseStatus(order, before, Date.now());
  if (status === "expired") throw new ApiError(410, "order_expired", "La orden venció (25 minutos) o se canceló sin depósito simulado. Crea una nueva.");
  if (status !== "awaiting_deposit") return etherfuseOrderView(order, before, status, { spei: { simulated: true }, reused: true });

  const running = depositing.get(order.id);
  if (running) {
    await running;
  } else {
    // Aparte del cupo de simulate-deposit: aquí no gasta nuestra cuenta de testnet, así que caben todas las que se pueden crear.
    const release = takeHourlySlot(request, "ramp-deposit", ORDERS_PER_HOUR_PER_IP, "settlement_limited", "depósitos de prueba");
    const p = depositOnce().finally(() => depositing.delete(order.id));
    depositing.set(order.id, p);
    try {
      await p;
    } catch (err) {
      release();
      throw err;
    }
  }
  // El depósito ya quedó: si esta lectura falla, respondemos «sending» con lo que ya sabíamos.
  const after = await client.getOrder(order.etherfuseOrderId).catch(() => before);
  return etherfuseOrderView(order, after, deriveEtherfuseStatus(order, after, Date.now(), true), {
    spei: { simulated: true, ...(running ? {} : { receivedAt: new Date().toISOString() }) },
    reused: running !== undefined,
  });

  async function depositOnce(): Promise<void> {
    try {
      await client.simulateDeposit(order.etherfuseOrderId, before.sourceAmount);
    } catch (err) {
      // Sin respuesta clara, o rechazado porque otra instancia se adelantó: solo cuenta como hecho si la orden lo prueba.
      // No usa deriveEtherfuseStatus: si la orden acaba de vencer diría «expired» y el error se perdería.
      const now = await client.getOrder(order.etherfuseOrderId).catch(() => null);
      if (!now || now.status === "canceled" || (now.status === "created" && !now.fundingTransactionId)) throw err;
    }
  }
}

const SENDING_TEXT = "Etherfuse recibió el depósito simulado y está enviando el USDC en testnet. Suele tardar unos 2 minutos.";
const CLAIMABLE_TEXT = "Etherfuse dejó el USDC como saldo reclamable porque la wallet no tenía trustline: la wallet tiene que reclamarlo.";

async function etherfuseOrderView(order: ProviderOrder, remote: EtherfuseOrder, status: OrderStatus, extra: Record<string, unknown> = {}) {
  return {
    ...orderBase(order, status, "etherfuse_sandbox"),
    ...(status === "sending" ? { statusText: remote.status === "claimable" ? CLAIMABLE_TEXT : SENDING_TEXT } : {}),
    ...(status === "completed" ? { statusText: "Etherfuse completó la orden." } : {}),
    ...(remote.cancelReason === "requested" ? { statusText: "La orden se canceló antes del depósito. Crea una nueva." } : {}),
    providerOrderId: remote.id,
    providerStatus: remote.status,
    ...(status === "failed" ? { failureCode: failureReason(remote) } : {}),
    payment: {
      simulated: true,
      rail: "spei",
      // Los del sandbox de Etherfuse. La CLABE no viene al crear la orden y puede no venir nunca: no inventamos una.
      clabe: remote.payment.clabe,
      reference: remote.payment.reference,
      bankName: remote.payment.bankName,
      beneficiary: remote.payment.beneficiary,
      amountMxn: order.amountMxn,
      note: "Datos del sandbox de Etherfuse: no transfieras dinero. El depósito se simula con POST /api/v1/ramp/orders/{id}/simulate-deposit.",
    },
    settlement: await settlementView(order, remote, status),
    ...extra,
  };
}

async function settlementView(order: ProviderOrder, remote: EtherfuseOrder, status: OrderStatus) {
  const base = { network: "testnet", real: true, asset: "USDC" as const, usdcIssuer: TESTNET_USDC_ISSUER, to: order.dest };
  if (status !== "completed") {
    return { ...base, note: "El USDC de prueba lo entrega el sandbox de Etherfuse en la testnet de Stellar, no nuestra cuenta." };
  }
  const hash = remote.deliveryHash;
  if (!hash) return { ...base, amount: remote.destinationAmount, note: "Etherfuse marcó la orden como completada, pero todavía no da el hash de la entrega." };
  const delivery = await findDelivery(hash);
  return {
    ...base,
    amount: remote.destinationAmount,
    hash,
    ledger: delivery?.ledger ?? null,
    createdAt: delivery?.createdAt ?? null,
    from: delivery?.from ?? null,
    /** null = todavía no se pudo revisar en Horizon. */
    signedByEtherfuse: delivery?.signedByEtherfuse ?? null,
    explorerUrl: explorerTx(hash),
    note: !delivery
      ? "Etherfuse reporta esta entrega; todavía no la confirmamos en Horizon."
      : delivery.signedByEtherfuse
        ? "Entrega real en testnet del sandbox de Etherfuse: su cuenta de fondeo firmó la transacción. Sin valor real."
        : "Esta transacción no lleva la firma de la cuenta de fondeo de Etherfuse: lo normal es que sea el reclamo que firmó la wallet, no la entrega.",
  };
}
