/*
 * Regresiones de la ronda de ataques del 25-dic-2026 (docs/sprint/PLAN-PRUEBAS-Y-ENTREGA.md). Sin red.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { NextRequest } from "next/server";
import { signWebhook, verifyWebhook as sdkVerify } from "../packages/mongli-js/src/webhooks";
import { Mongli, MongliError } from "../packages/mongli-js/src/index";
import { config, crearProxy } from "../src/proxy";
import { ApiError, handle } from "../src/lib/server/http";
import { resolvePublic, SsrfError } from "../src/lib/server/ssrf";
import { EVENT_TYPES, verifyWebhook as serverVerify, WebhookVerificationError } from "../src/lib/server/webhooks";
import openapi from "../public/openapi.json";

/* connection() de Next exige una petición real del servidor; aquí se llama al handler directo, así que no hace nada. */
(createRequire(import.meta.url)("next/server") as { connection: () => Promise<void> }).connection = async () => {};

process.env.MONGLI_KEY_SECRET ??= "secreto-de-prueba-solo-para-estas-pruebas-0123456789";

const SECRETO = "whsec_" + Buffer.alloc(32, 7).toString("base64");

describe("LLA-1 · una tolerancia inválida no apaga la protección contra repeticiones", () => {
  const cuerpo = JSON.stringify({ type: "ramp.order.created", timestamp: "2026-12-25T00:00:00.000Z", data: {} });
  const viejo = Math.floor(Date.now() / 1000) - 30 * 86_400;
  const encabezados = async (ts: number) => ({
    "webhook-id": "msg_1",
    "webhook-timestamp": String(ts),
    "webhook-signature": await signWebhook(SECRETO, "msg_1", ts, cuerpo),
  });
  for (const [nombre, opciones] of [
    ["toleranceSeconds NaN", { toleranceSeconds: Number.NaN }],
    ["toleranceSeconds Infinity", { toleranceSeconds: Number.POSITIVE_INFINITY }],
    ["now NaN", { now: Number.NaN }],
  ] as const) {
    it(`${nombre}: un webhook de hace 30 días se rechaza (SDK y servidor)`, async () => {
      const h = await encabezados(viejo);
      await assert.rejects(sdkVerify(cuerpo, h, SECRETO, opciones), (e: unknown) => (e as { code?: string }).code === "timestamp_too_old");
      assert.throws(
        () => serverVerify(SECRETO, h, cuerpo, opciones),
        (e: unknown) => e instanceof WebhookVerificationError && e.code === "timestamp_too_old",
      );
    });
    it(`${nombre}: uno reciente se sigue aceptando`, async () => {
      const h = await encabezados(Math.floor(Date.now() / 1000));
      assert.equal((await sdkVerify(cuerpo, h, SECRETO, opciones)).type, "ramp.order.created");
    });
  }
});

describe("LLA-2 · webhookUrl con IP literal", () => {
  it("una IP pública se entrega tal cual, sin DNS", async () => {
    assert.deepEqual(await resolvePublic("8.8.8.8"), [{ address: "8.8.8.8", family: 4 }]);
    assert.deepEqual(await resolvePublic("[2606:4700:4700::1111]"), [{ address: "2606:4700:4700::1111", family: 6 }]);
  });
  it("una IP privada, de enlace local o mapeada se sigue bloqueando", async () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1", "0.0.0.0", "::1", "[::1]", "fd00:ec2::254", "::ffff:127.0.0.1", "64:ff9b::7f00:1"]) {
      await assert.rejects(resolvePublic(ip), (e: unknown) => e instanceof SsrfError && e.code === "url_blocked_ip", ip);
    }
  });
});

describe("HTT-01 · rutas mal codificadas: 400, no 500", () => {
  const proxy = crearProxy(async () => {
    throw new Error("no debe consultar Horizon");
  });
  const pide = (path: string, headers?: Record<string, string>) => proxy(new NextRequest(`https://mongli-mou.vercel.app${path}`, { headers }));

  it("en la API responde JSON 400 invalid_path en el idioma pedido", async () => {
    for (const p of ["/api/v1/claims/%E0%A4", "/api/v1/%zz", "/api/v1/payments/%ff", "/api/v1/verify/%ff"]) {
      const res = await pide(p);
      assert.equal(res.status, 400, p);
      assert.equal(((await res.json()) as { error: { code: string } }).error.code, "invalid_path");
    }
    const en = await pide("/api/v1/%zz", { "accept-language": "en-US" });
    assert.match(((await en.json()) as { error: { message: string } }).error.message, /percent-encoding/);
  });
  it("fuera de la API también es 400", async () => {
    for (const p of ["/rampas/%ff", "/opengraph-image%ff", "/%ff.txt"]) assert.equal((await pide(p)).status, 400, p);
  });
  it("un archivo o metadato con «%» bien codificado pasa sin reescribirse", async () => {
    for (const p of ["/foto%20uno.png", "/_next/static/chunks/%5Blang%5D.js", "/icon%20x"]) {
      const res = await pide(p);
      assert.equal(res.headers.get("x-middleware-next"), "1", p);
      assert.equal(res.headers.get("x-middleware-rewrite"), null, p);
    }
  });
  it("una ruta de la API bien codificada pasa sin reescribirse", async () => {
    const res = await pide("/api/v1/verify%20x");
    assert.equal(res.headers.get("x-middleware-next"), "1");
    assert.equal(res.headers.get("x-middleware-rewrite"), null);
  });
  it("PAGINA es el mismo patrón que el primer matcher", async () => {
    const fuente = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
    const pagina = /const PAGINA = \/(.+)\/;/.exec(fuente)?.[1];
    assert.equal(pagina, `^${config.matcher[0]}$`.replaceAll("/", "\\/"));
  });
  it("el Proxy solo atiende la API si la ruta lleva «%»", () => {
    const patrones = config.matcher.map((m) => new RegExp(`^${m}$`));
    const atiende = (p: string) => patrones.some((r) => r.test(p));
    assert.equal(atiende("/api/v1/payments"), false);
    assert.equal(atiende("/api/v1/claims/%E0%A4"), true);
  });
});

describe("HTT-02 · el OpenAPI lista todos los eventos que manda el servidor", () => {
  it("WebhookSecretResponse.eventTypes", () => {
    const esquema = (openapi as unknown as { components: { schemas: Record<string, { properties: Record<string, { items: { enum: string[] } }> }> } }).components.schemas.WebhookSecretResponse;
    assert.deepEqual([...esquema.properties.eventTypes.items.enum].sort(), [...EVENT_TYPES].sort());
  });
});

describe("INT-01 · toda petición lleva id y los 5xx quedan registrados sin secretos", () => {
  const lineas: string[] = [];
  beforeEach(() => {
    lineas.length = 0;
    mock.method(console, "error", (...a: unknown[]) => void lineas.push(a.map(String).join(" ")));
  });
  afterEach(() => mock.restoreAll());
  const peticion = () =>
    new Request("http://localhost/api/v1/payments?token=NO_DEBE_SALIR", { method: "POST", headers: { "x-real-ip": "192.0.2.91", authorization: "Bearer sk_test_NO_DEBE_SALIR" }, body: "CUERPO_SECRETO" });

  it("503: el id del encabezado es el de la línea del registro", async () => {
    const res = await handle(async () => {
      throw new ApiError(503, "horizon_unavailable", "Horizon no responde.");
    })(peticion());
    const id = res.headers.get("x-request-id") ?? "";
    assert.match(id, /^req_[0-9a-f]{32}$/);
    assert.equal(lineas.length, 1);
    const linea = JSON.parse(lineas[0]) as Record<string, unknown>;
    assert.deepEqual([linea.id, linea.status, linea.code, linea.metodo, linea.ruta], [id, 503, "horizon_unavailable", "POST", "/api/v1/payments"]);
    assert.doesNotMatch(lineas[0], /NO_DEBE_SALIR|CUERPO_SECRETO|192\.0\.2\.91/);
  });
  it("un 400 lleva id, pero no ensucia el registro; lo que guarda la CDN no lleva id", async () => {
    const malo = await handle(async () => {
      throw new ApiError(400, "invalid_body", "x");
    })(peticion());
    assert.match(malo.headers.get("x-request-id") ?? "", /^req_/);
    assert.equal(lineas.length, 0);
    const guardada = await handle(async () => ({ ok: true }), { cacheSeconds: 30 })(new Request("http://localhost/api/v1/network", { headers: { "x-real-ip": "192.0.2.92" } }));
    assert.equal(guardada.headers.get("x-request-id"), null);
  });
  it("el SDK lo expone en MongliError.requestId", async () => {
    const fetchFalso = (async () =>
      Response.json({ error: { code: "horizon_unavailable", message: "x" } }, { status: 503, headers: { "X-Request-Id": "req_abc" } })) as typeof fetch;
    await assert.rejects(new Mongli({ fetch: fetchFalso, maxRetries: 0 }).status(), (e: unknown) => e instanceof MongliError && e.requestId === "req_abc");
  });
});

describe("INT-10 · las rutas privadas rechazan a quien no trae llave o token", () => {
  let ip = 1;
  const pide = (path: string, method: string, headers: Record<string, string> = {}) =>
    new Request(`http://localhost/api/v1${path}`, {
      method,
      headers: { "x-real-ip": `198.51.100.${ip++}`, ...(method === "POST" ? { "content-type": "application/json" } : {}), ...headers },
      ...(method === "POST" ? { body: "{}" } : {}),
    });
  type Fn = (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>;
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const pagos = "pay_" + "a".repeat(64);
  const reclamo = "clm_" + "a".repeat(64);
  const casos: [string, "GET" | "POST", () => Promise<unknown>, string][] = [
    ["/me", "GET", () => import("../src/app/api/v1/me/route"), ""],
    ["/webhooks/secret", "GET", () => import("../src/app/api/v1/webhooks/secret/route"), ""],
    ["/webhooks/test", "POST", () => import("../src/app/api/v1/webhooks/test/route"), ""],
    ["/payments", "POST", () => import("../src/app/api/v1/payments/route"), ""],
    ["/claims", "POST", () => import("../src/app/api/v1/claims/route"), ""],
    [`/payments/${pagos}`, "GET", () => import("../src/app/api/v1/payments/[id]/route"), pagos],
    [`/claims/${reclamo}`, "GET", () => import("../src/app/api/v1/claims/[id]/route"), reclamo],
  ];
  for (const [ruta, metodo, cargar, id] of casos) {
    it(`${metodo} ${ruta.slice(0, 24)}: 401 sin llave y con una llave inventada`, async () => {
      const fn = ((await cargar()) as Record<string, Fn>)[metodo];
      for (const h of [{}, { authorization: "Bearer sk_test_inventada" }] as Record<string, string>[]) {
        const res = await fn(pide(ruta, metodo, h), ctx(id));
        assert.equal(res.status, 401, JSON.stringify(h));
        assert.match(((await res.json()) as { error: { code: string } }).error.code, /api_key/);
      }
    });
  }
  it("GET /ramp/orders/{id}: sin token o con uno inventado no muestra la orden", async () => {
    const { GET } = (await import("../src/app/api/v1/ramp/orders/[id]/route")) as unknown as Record<string, Fn>;
    for (const h of [{}, { "x-order-token": "ord_inventado" }] as Record<string, string>[]) {
      const res = await GET(pide("/ramp/orders/onr_test_abc", "GET", h), ctx("onr_test_abc"));
      assert.ok(res.status >= 400 && res.status < 500, String(res.status));
    }
  });
});

describe("DIN-H2: dos instancias avisan del mismo pago", () => {
  it("el webhook-id depende del movimiento: el receptor descarta el repetido", async () => {
    const { eventMessageId } = await import("../src/lib/server/webhooks");
    const id = (app: string, type: string, hash: string) => eventMessageId("secreto-de-pruebas-con-mas-de-32-caracteres", app, type, hash);
    const base = id("app_a", "payment.completed", "a".repeat(64));
    assert.match(base, /^msg_[0-9a-f]{24}$/);
    assert.equal(base, id("app_a", "payment.completed", "a".repeat(64)));
    assert.notEqual(base, id("app_b", "payment.completed", "a".repeat(64)));
    assert.notEqual(base, id("app_a", "claim.created", "a".repeat(64)));
    assert.notEqual(base, id("app_a", "payment.completed", "b".repeat(64)));
  });
});
