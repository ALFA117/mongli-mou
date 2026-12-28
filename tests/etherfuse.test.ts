/*
 * Cliente del sandbox de Etherfuse: configuración, errores, reintentos y estados. Sin red (tests/etherfuse-fake.ts).
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { clearCache } from "../src/lib/server/cache";
import { deriveEtherfuseStatus, ETHERFUSE_FUNDING_ACCOUNT, EtherfuseError, etherfuseClient, readDelivery, readEtherfuseConfig, type EtherfuseOrder } from "../src/lib/server/etherfuse";
import { ApiError } from "../src/lib/server/http";
import { MENSAJES_EN } from "../src/lib/server/mensajes-en";
import { createOrder, encodeOrderToken, ORDER_TOKEN_MAX_LENGTH, orderProvider, parseCreateOrderBody, verifyOrderToken, type CreateOrderInput } from "../src/lib/server/orders";
import { settleOrder } from "../src/lib/server/settlement";
import { BANK_ID, ETHERFUSE_TEST_USDC, FakeEtherfuse, FUNDING_ACCOUNT, HASH, KEY, ORG, T0, USDC, WALLET_ID } from "./etherfuse-fake";

const SECRET = "secreto-de-prueba-0123456789abcdefghij";
const DEST = "GBLQIMWNJZ7TRVDMFGSC6OYUSUKYD774QZWN3GA3NJHZM7AU3UVGWDVJ";
const QUOTE = { sourceAccountId: BANK_ID, destinationAccountId: WALLET_ID, amountMxn: "100" };
const code = (c: string) => (err: unknown) => err instanceof ApiError && err.code === c;

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  clearCache();
  mock.method(console, "error", (...args: unknown[]) => void logs.push(args.map(String).join(" ")));
});
afterEach(() => mock.restoreAll());

describe("Configuración de Etherfuse (solo sandbox)", () => {
  it("lee la llave y saca de ella la organización", () => {
    assert.deepEqual(readEtherfuseConfig({ ETHERFUSE_API_KEY: ` ${KEY}\n` }), { ok: true, apiKey: KEY, organizationId: ORG });
  });

  it("sin llave, con una de producción o mal copiada: not_configured, sin repetir la llave", () => {
    for (const bad of [undefined, "", KEY.replace("api_sand", "api_prod"), KEY.replace("api_sand", "api_sand_x"), KEY.slice(0, -1), `Bearer ${KEY}`, `${KEY}\nX-Otro: 1`]) {
      const cfg = readEtherfuseConfig({ ETHERFUSE_API_KEY: bad });
      assert.ok(!cfg.ok && cfg.status === 503 && cfg.code === "not_configured", String(bad));
      assert.ok(!JSON.stringify(cfg).includes("llave-de-mentira"));
    }
    assert.throws(() => etherfuseClient(new FakeEtherfuse(DEST).deps({})), code("not_configured"));
  });
});

describe("Cliente de Etherfuse", () => {
  it("la llave va sin Bearer, solo al sandbox y sin seguir redirecciones, con tiempo límite", async () => {
    const ef = new FakeEtherfuse(DEST);
    await etherfuseClient(ef.deps()).listAccounts();
    assert.equal(ef.calls[0].headers.get("authorization"), KEY);
    assert.equal(ef.calls[0].redirect, "error");
    assert.ok(ef.calls[0].signal instanceof AbortSignal);
  });

  it("lista las cuentas con lo que cada una puede mandar y recibir", async () => {
    const ef = new FakeEtherfuse(DEST);
    ef.bankReady = false;
    assert.deepEqual(await etherfuseClient(ef.deps()).listAccounts(), [
      { id: BANK_ID, kind: "bank", address: null, sourceRails: [], destinationRails: ["spei"] },
      { id: WALLET_ID, kind: "wallet", address: DEST, sourceRails: ["stellar"], destinationRails: ["stellar"] },
    ]);
  });

  it("un riel en mantenimiento no cuenta como listo", async () => {
    const ef = new FakeEtherfuse(DEST);
    ef.maintenance = true;
    for (const a of await etherfuseClient(ef.deps()).listAccounts()) assert.deepEqual([a.sourceRails, a.destinationRails], [[], []]);
  });

  it("recorre todas las páginas de cuentas, con tope", async () => {
    const ef = new FakeEtherfuse(DEST);
    const deps = ef.deps();
    const pages: string[] = [];
    deps.fetch = (async (url: string) => {
      pages.push(new URL(url).searchParams.get("pageNumber") as string);
      return Response.json({ items: [], totalPages: pages.length > 100 ? 1 : 1_000_000 });
    }) as typeof fetch;
    await etherfuseClient(deps).listAccounts();
    assert.equal(pages.length, 20);
    assert.deepEqual(pages.slice(0, 3), ["0", "1", "2"]);
  });

  it("cotiza y crea la orden: mismo id, memo nuestro y el USDC de Circle", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    const quote = await client.createQuote(QUOTE);
    assert.equal(quote.destinationAmount, "5.0029225");
    assert.equal(quote.feeAmount, "0.20");
    assert.deepEqual(ef.calls.map((c) => `${c.method} ${c.path}`), ["GET /supported_assets?chain=stellar", `POST /organization/${ORG}/quote`]);
    assert.deepEqual(ef.calls[1].body, {
      source: { type: "stored", id: BANK_ID },
      destination: { type: "stored", id: WALLET_ID },
      sourceAmount: "100",
      sourceAsset: "MXN",
      destinationAsset: USDC,
    });
    const order = await client.createOrder({ quoteId: quote.quoteId, memo: "mongli:onr_test_aqgdrf2b7zqf" });
    assert.equal(order.id, quote.quoteId);
    assert.equal(order.status, "created");
    assert.deepEqual(order.payment, { reference: "1000599", clabe: null, bankName: null, beneficiary: null });
    assert.equal(ef.orders.get(order.id)?.memo, "mongli:onr_test_aqgdrf2b7zqf");
  });

  it("solo cotiza si Etherfuse todavía ofrece el USDC de Circle, en cualquier lugar de la lista", async () => {
    for (const catalog of [[USDC, ETHERFUSE_TEST_USDC], [ETHERFUSE_TEST_USDC, "CETES:GC3CW7EDYRTWQ635VDIGY6S4ZUF5L6TQ7AA4MWS7LEQDBLUSZXV7UPS4", USDC]]) {
      clearCache();
      const ef = new FakeEtherfuse(DEST);
      ef.catalog = catalog;
      await etherfuseClient(ef.deps()).createQuote(QUOTE);
      assert.equal(ef.calls[1].body?.destinationAsset, USDC);
    }
  });

  it("sin el USDC de Circle no cotiza ni usa el otro USDC, y lo vuelve a preguntar", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    ef.catalog = [ETHERFUSE_TEST_USDC];
    for (let i = 1; i <= 2; i++) {
      await assert.rejects(client.createQuote(QUOTE), (e: unknown) => code("provider_asset_unavailable")(e) && (e as ApiError).status === 503);
      assert.equal(ef.count("GET /supported_assets"), i, "un «no» no se guarda");
    }
    assert.equal(ef.count("POST"), 0);
    ef.catalog = [ETHERFUSE_TEST_USDC, USDC];
    await client.createQuote(QUOTE);
  });

  it("un «sí» del catálogo vale una hora", async () => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    try {
      const ef = new FakeEtherfuse(DEST);
      const client = etherfuseClient(ef.deps());
      await client.createQuote(QUOTE);
      mock.timers.tick(59 * 60_000);
      await client.createQuote(QUOTE);
      assert.equal(ef.count("GET /supported_assets"), 1);
      mock.timers.tick(61_000);
      ef.catalog = [];
      await assert.rejects(client.createQuote(QUOTE), code("provider_asset_unavailable"));
      assert.equal(ef.count("GET /supported_assets"), 2);
    } finally {
      mock.timers.reset();
    }
  });

  it("si el catálogo no responde o cambió de forma, no cotiza a ciegas", async () => {
    for (const [reply, expected, status] of [
      ["timeout", "provider_unavailable", 503],
      [{ status: 500, slug: "internal-error" }, "provider_unavailable", 503],
      [{ status: 200, raw: "{}" }, "provider_unexpected_response", 502],
      [{ status: 200, raw: '{"tokens":{}}' }, "provider_unexpected_response", 502],
    ] as const) {
      const ef = new FakeEtherfuse(DEST);
      for (let i = 0; i < 3; i++) ef.forced.push({ match: "/supported_assets", reply });
      await assert.rejects(etherfuseClient(ef.deps()).createQuote(QUOTE), (e: unknown) => code(expected)(e) && (e as ApiError).status === status, JSON.stringify(reply));
      assert.equal(ef.count("POST"), 0);
    }
  });

  it("si la respuesta de crear se pierde, reintenta con la misma cotización y no duplica", async () => {
    for (const reply of ["lands", "timeout", { status: 503, slug: "service-unavailable" }, { status: 409, slug: "conflict" }] as const) {
      const ef = new FakeEtherfuse(DEST);
      const client = etherfuseClient(ef.deps());
      const { quoteId } = await client.createQuote(QUOTE);
      ef.forced.push({ match: "/order", reply });
      const order = await client.createOrder({ quoteId, memo: "m" });
      assert.equal(order.id, quoteId);
      assert.equal(ef.orders.size, 1);
      assert.equal(ef.count("POST") - 1, 2);
    }
  });

  it("deja de insistir al tercer intento, y un rechazo claro no se reintenta", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    const { quoteId } = await client.createQuote(QUOTE);
    for (let i = 0; i < 4; i++) ef.forced.push({ match: "/order", reply: "timeout" });
    await assert.rejects(client.createOrder({ quoteId, memo: "m" }), code("provider_unavailable"));
    assert.equal(ef.count("POST") - 1, 3);
    assert.equal(ef.sleeps, 2, "espera entre intentos");
    ef.forced = [];
    await client.createOrder({ quoteId, memo: "m" });
    const second = await client.createQuote(QUOTE);
    const before = ef.count("/order");
    await assert.rejects(client.createOrder({ quoteId: second.quoteId, memo: "m" }), (e: unknown) => code("amount_in_use")(e) && (e as ApiError).status === 409);
    assert.equal(ef.count("/order"), before + 1);
  });

  it("si se pierden todas las respuestas pero la orden sí quedó, la recupera", async () => {
    for (const last of ["timeout", { status: 429, slug: "rate-limit-exceeded" }] as const) {
      const ef = new FakeEtherfuse(DEST);
      const client = etherfuseClient(ef.deps());
      const { quoteId } = await client.createQuote(QUOTE);
      ef.forced.push({ match: "POST /organization/", reply: "lands" }, { match: "POST /organization/", reply: last }, { match: "POST /organization/", reply: "timeout" });
      assert.equal((await client.createOrder({ quoteId, memo: "m" })).id, quoteId);
      assert.equal(ef.count(`GET /organization/${ORG}/order/`), 1);
    }
  });

  it("un 429 al crear no se reintenta ni busca la orden", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    const { quoteId } = await client.createQuote(QUOTE);
    ef.forced.push({ match: "/order", reply: { status: 429, slug: "rate-limit-exceeded" } });
    await assert.rejects(client.createOrder({ quoteId, memo: "m" }), code("provider_unavailable"));
    assert.equal(ef.count("/order"), 1);
  });

  it("solo acepta como hash 64 dígitos hexadecimales", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    const { quoteId } = await client.createQuote(QUOTE);
    await client.createOrder({ quoteId, memo: "m" });
    ef.advance(quoteId, "completed", { deliveryTransactionId: "../accounts/x" });
    assert.equal((await client.getOrder(quoteId)).deliveryHash, null);
    ef.advance(quoteId, "completed");
    assert.equal((await client.getOrder(quoteId)).deliveryHash, HASH);
  });

  it("traduce los errores por su tipo y no deja pasar el texto de Etherfuse", async () => {
    const cases: [number, string, string, number][] = [
      [400, "sandbox-limit-exceeded", "amount_too_high", 400],
      [400, "volume-limit-exceeded", "amount_too_high", 400],
      [400, "amount-out-of-range", "amount_out_of_range", 400],
      [401, "unauthorized", "not_configured", 503],
      [403, "forbidden", "not_configured", 503],
      [404, "not-found", "provider_rejected", 502],
      [422, "quote-unavailable", "provider_unavailable", 503],
      [422, "unsupported", "provider_rejected", 502],
      [429, "rate-limit-exceeded", "provider_unavailable", 503],
      [500, "internal-error", "provider_unavailable", 503],
    ];
    for (const [status, slug, expected, ours] of cases) {
      const ef = new FakeEtherfuse(DEST);
      ef.forced.push({ match: "/quote", reply: { status, slug, headers: status === 429 ? { "retry-after": "7" } : {} } });
      await assert.rejects(etherfuseClient(ef.deps()).createQuote(QUOTE), (err: unknown) => {
        assert.ok(err instanceof EtherfuseError);
        assert.equal(err.code, expected, slug);
        assert.equal(err.status, ours, slug);
        assert.ok(MENSAJES_EN[err.code], `${err.code} tiene mensaje en inglés`);
        assert.doesNotMatch(err.message, /texto en inglés/);
        if (status === 429) assert.equal(err.headers?.["Retry-After"], "7");
        return true;
      });
    }
    assert.ok(logs.some((l) => l.includes("unsupported") && l.includes("6b2afb2c0000000009d308f7ef4d1d79")), "registra el traceId para soporte");
  });

  it("la llave no sale en errores ni en registros, falle como falle", async () => {
    for (const reply of ["timeout", { status: 500, raw: `<html>${KEY}</html>` }, { status: 200, raw: `no es JSON ${KEY}` }, { status: 401, slug: "unauthorized" }] as const) {
      const ef = new FakeEtherfuse(DEST);
      ef.forced.push({ match: "/quote", reply });
      const err = await etherfuseClient(ef.deps()).createQuote(QUOTE).then(() => assert.fail("debía fallar"), (e: unknown) => e as Error);
      assert.ok(err instanceof ApiError);
      const seen = [err.message, err.stack, String(err.cause), JSON.stringify(err), JSON.stringify(err, Object.getOwnPropertyNames(err)), ...logs].join("\n");
      assert.ok(!seen.includes("llave-de-mentira"), "la llave no aparece");
    }
  });

  it("una respuesta con otra forma o un estado desconocido falla en lugar de inventar", async () => {
    const ef = new FakeEtherfuse(DEST);
    const client = etherfuseClient(ef.deps());
    const { quoteId } = await client.createQuote(QUOTE);
    await client.createOrder({ quoteId, memo: "m" });
    (ef.orders.get(quoteId) as { status: string }).status = "teleported";
    await assert.rejects(client.getOrder(quoteId), code("provider_unexpected_response"));
    ef.forced.push({ match: "/quote", reply: { status: 200, raw: "{}" } });
    await assert.rejects(client.createQuote(QUOTE), code("provider_unexpected_response"));
    await assert.rejects(client.getOrder("00000000-0000-4000-8000-000000000000"), code("order_not_found"));
  });
});

describe("Estados de una orden de Etherfuse", () => {
  const order = { exp: Math.floor(T0 / 1000) + 1500 };
  const late = T0 + 1500_000;
  const remote = (status: string, extra: Partial<EtherfuseOrder> = {}) => ({ status: status as EtherfuseOrder["status"], fundingTransactionId: null, cancelReason: null, ...extra });

  it("traduce cada estado", () => {
    assert.equal(deriveEtherfuseStatus(order, remote("created"), T0), "awaiting_deposit");
    assert.equal(deriveEtherfuseStatus(order, remote("created"), late), "expired");
    assert.equal(deriveEtherfuseStatus(order, remote("funded"), T0), "sending");
    assert.equal(deriveEtherfuseStatus(order, remote("sourcingLiquidity"), late), "sending");
    assert.equal(deriveEtherfuseStatus(order, remote("claimable"), late), "sending");
    assert.equal(deriveEtherfuseStatus(order, remote("completed"), late), "completed");
    assert.equal(deriveEtherfuseStatus(order, remote("failed"), T0), "failed");
    assert.equal(deriveEtherfuseStatus(order, remote("refunded"), T0), "refunded");
  });

  it("«created» con el depósito ya asociado es sending, aunque haya vencido el plazo", () => {
    const deposited = remote("created", { fundingTransactionId: "simulated-fiat-received:x" });
    assert.equal(deriveEtherfuseStatus(order, deposited, T0), "sending");
    assert.equal(deriveEtherfuseStatus(order, deposited, late), "sending");
    assert.equal(deriveEtherfuseStatus(order, remote("created"), T0, true), "sending");
  });

  it("cancelada por plazo o por nosotros es expired; por otra razón, failed", () => {
    assert.equal(deriveEtherfuseStatus(order, remote("canceled", { cancelReason: "fundingDeadlinePassed" }), T0), "expired");
    assert.equal(deriveEtherfuseStatus(order, remote("canceled", { cancelReason: "requested" }), T0), "expired");
    assert.equal(deriveEtherfuseStatus(order, remote("canceled", { cancelReason: "sourceAssetNotHeld" }), late), "failed");
    assert.equal(deriveEtherfuseStatus(order, remote("canceled"), late), "expired");
    assert.equal(deriveEtherfuseStatus(order, remote("canceled"), T0), "failed");
  });

  it("revisa en Horizon quién firmó la entrega", async () => {
    const ef = new FakeEtherfuse(DEST);
    assert.equal(ETHERFUSE_FUNDING_ACCOUNT, FUNDING_ACCOUNT);
    assert.equal((await readDelivery(HASH, ef.deps()))?.signedByEtherfuse, true);
    ef.feeAccount = DEST;
    assert.equal((await readDelivery(HASH, ef.deps()))?.signedByEtherfuse, false);
    ef.txSuccessful = false;
    assert.equal(await readDelivery(HASH, ef.deps()), null, "una transacción fallida no es una entrega");
    ef.txSuccessful = true;
    ef.horizonDown = true;
    assert.equal(await readDelivery(HASH, ef.deps()), null);
  });
});

describe("Token de una orden de Etherfuse", () => {
  const data = { amountMxn: 100, asset: "USDC" as const, amountOut: 5.0029225, xlmPerUsdc: null, usdMxn: 19.9483, feesMxn: 0.2, dest: DEST };
  const etherfuseOrderId = "42d1e6c3-d853-453f-ab56-000000000001";

  it("es v3 y guarda el id de Etherfuse; las demás órdenes siguen siendo v2", () => {
    const { token } = createOrder(SECRET, { ...data, etherfuseOrderId }, T0);
    assert.ok(token.length <= ORDER_TOKEN_MAX_LENGTH);
    const info = verifyOrderToken(token, SECRET, T0);
    assert.ok(info.ok && info.order.v === 3 && info.order.etherfuseOrderId === etherfuseOrderId);
    const own = verifyOrderToken(createOrder(SECRET, data, T0).token, SECRET, T0);
    assert.ok(own.ok && own.order.v === 2 && own.order.etherfuseOrderId === undefined);
  });

  it("rechaza mezclas: v2 con id de Etherfuse, v3 sin id, id mal formado o XLM", () => {
    const { payload } = createOrder(SECRET, { ...data, etherfuseOrderId }, T0);
    for (const bad of [{ v: 2 as const }, { etherfuseOrderId: undefined }, { etherfuseOrderId: "../../me" }, { asset: "XLM" as const }]) {
      assert.equal(verifyOrderToken(encodeOrderToken(SECRET, { ...payload, ...bad }), SECRET, T0).ok, false, JSON.stringify(bad));
    }
  });

  it("nuestra cuenta de testnet se niega a pagarla", async () => {
    const { payload } = createOrder(SECRET, { ...data, etherfuseOrderId }, T0);
    const ef = new FakeEtherfuse(DEST);
    await assert.rejects(settleOrder(payload, ef.deps()), /no liquida órdenes de Etherfuse/);
    assert.equal(ef.calls.length, 0);
  });

  it("«provider» es opcional y solo acepta los dos valores", () => {
    const body = { amountMxn: 100, destination: DEST };
    assert.equal((parseCreateOrderBody({ ...body, provider: "etherfuse_sandbox" }) as { provider?: string }).provider, "etherfuse_sandbox");
    assert.equal((parseCreateOrderBody({ ...body, provider: "self_test" }) as { provider?: string }).provider, "self_test");
    for (const none of [{}, { provider: null }]) assert.equal("provider" in parseCreateOrderBody({ ...body, ...none }), false);
    const bad = parseCreateOrderBody({ ...body, provider: "etherfuse" });
    assert.ok("ok" in bad && bad.code === "invalid_provider");
  });

  it("sin «provider», el USDC siempre es de Etherfuse: nuestra cuenta solo lo paga si se le pide", () => {
    const usdc = { amountMxn: 100, asset: "USDC" as const, destination: DEST };
    const cases: [CreateOrderInput, string][] = [
      [usdc, "etherfuse_sandbox"], // sin llave o sin base, la ruta responde el error: nunca cambia de proveedor sola
      [{ ...usdc, webhookUrl: "https://hooks.example.com/x" }, "etherfuse_sandbox"],
      [{ ...usdc, asset: "XLM" }, "self_test"],
      [{ ...usdc, provider: "self_test" }, "self_test"],
      [{ ...usdc, provider: "etherfuse_sandbox" }, "etherfuse_sandbox"],
      [{ ...usdc, asset: "XLM", provider: "etherfuse_sandbox" }, "etherfuse_sandbox"], // y la ruta responde 400
    ];
    for (const [input, expected] of cases) assert.equal(orderProvider(input), expected, JSON.stringify(input));
  });
});
