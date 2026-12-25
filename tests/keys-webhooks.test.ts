import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import {
  authenticateSecretKey,
  createKeyPair,
  getServerSecret,
  KEY_TTL_MS,
  verifyApiKey,
} from "../src/lib/server/apikeys";
import { handle } from "../src/lib/server/http";
import {
  assertPublicAddresses,
  blockedIpReason,
  checkWebhookUrl,
  resolvePublic,
  safePost,
  SsrfError,
  type SafeTarget,
} from "../src/lib/server/ssrf";
import {
  buildSampleEvent,
  deliverWebhook,
  deriveWebhookSecret,
  excerpt,
  signWebhook,
  verifyWebhook,
  WebhookVerificationError,
  type DeliveryDeps,
} from "../src/lib/server/webhooks";

const SECRET = "secreto-de-pruebas-unitarias-con-mas-de-32-caracteres";
const T0 = Date.UTC(2026, 11, 4, 12, 0, 0);

/* ------------------------------------------------------------------ */
/* Llaves                                                              */
/* ------------------------------------------------------------------ */

describe("Llaves de prueba", () => {
  const pair = createKeyPair(SECRET, T0);

  it("crea sk_test y pk_test de la misma app que vencen a los 30 días", () => {
    assert.match(pair.secretKey, /^sk_test_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
    assert.match(pair.publishableKey, /^pk_test_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
    assert.match(pair.app, /^app_[A-Za-z0-9]+$/);
    assert.equal(pair.expiresAt.getTime() - pair.createdAt.getTime(), KEY_TTL_MS);
    const sk = verifyApiKey(pair.secretKey, SECRET, T0 + 1000);
    const pk = verifyApiKey(pair.publishableKey, SECRET, T0 + 1000);
    assert.ok(sk.ok && pk.ok);
    assert.equal(sk.ok && sk.kind, "secret");
    assert.equal(pk.ok && pk.kind, "publishable");
    assert.equal(sk.ok && sk.app, pair.app);
  });

  it("rechaza llaves alteradas, de otro secreto, cambiadas de tipo o basura", () => {
    const [body, sig] = pair.secretKey.slice("sk_test_".length).split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ v: 1, app: "app_otraappdeprueba", iat: 1, exp: 9999999999, kind: "sk" }),
    ).toString("base64url");
    const flip = sig[0] === "A" ? "B" + sig.slice(1) : "A" + sig.slice(1);
    const cases = [
      `sk_test_${forgedPayload}.${sig}`,
      `sk_test_${body}.${flip}`,
      `pk_test_${body}.${sig}`, // misma firma con otro prefijo
      "sk_test_abc",
      "",
      "Bearer x",
    ];
    for (const k of cases) {
      const r = verifyApiKey(k, SECRET, T0);
      assert.equal(r.ok, false, k);
      assert.equal(!r.ok && r.code, "invalid_api_key", k);
    }
    const other = verifyApiKey(pair.secretKey, "otro-secreto-distinto-de-mas-de-32-caracteres", T0);
    assert.equal(!other.ok && other.code, "invalid_api_key");
  });

  it("explica que las llaves live todavía no existen", () => {
    const r = verifyApiKey("sk_live_abc.def", SECRET, T0);
    assert.equal(!r.ok && r.code, "invalid_api_key");
    assert.match(!r.ok ? r.message : "", /live/);
  });

  it("marca como vencida una llave de más de 30 días", () => {
    const r = verifyApiKey(pair.secretKey, SECRET, T0 + KEY_TTL_MS + 1000);
    assert.equal(r.ok, false);
    assert.equal(!r.ok && r.status, 401);
    assert.equal(!r.ok && r.code, "expired_api_key");
  });

  it("en producción sin MONGLI_KEY_SECRET no hay secreto (503); en desarrollo hay uno marcado", () => {
    assert.equal(getServerSecret({ NODE_ENV: "production" } as NodeJS.ProcessEnv), null);
    assert.equal(getServerSecret({ NODE_ENV: "production", MONGLI_KEY_SECRET: "corto" } as NodeJS.ProcessEnv), null);
    assert.equal(getServerSecret({ NODE_ENV: "development" } as NodeJS.ProcessEnv)?.source, "dev");
    assert.equal(getServerSecret({ NODE_ENV: "production", MONGLI_KEY_SECRET: SECRET } as NodeJS.ProcessEnv)?.source, "env");
  });
});

describe("Autenticación de endpoints privados", () => {
  // En pruebas NODE_ENV no es "production": se usa el secreto de desarrollo.
  const dev = getServerSecret()!;
  const pair = createKeyPair(dev.value);
  const req = (auth?: string) => new Request("http://x/api/v1/me", { headers: auth ? { authorization: auth } : {} });

  it("acepta sk_test, rechaza pk_test (403), sin llave o mal formada (401)", () => {
    const ok = authenticateSecretKey(req(`Bearer ${pair.secretKey}`));
    assert.equal(ok.ok, true);
    const pk = authenticateSecretKey(req(`Bearer ${pair.publishableKey}`));
    assert.equal(!pk.ok && pk.status, 403);
    const none = authenticateSecretKey(req());
    assert.equal(!none.ok && none.code, "missing_api_key");
    const basic = authenticateSecretKey(req("Basic abc"));
    assert.equal(!basic.ok && basic.code, "invalid_api_key");
    const bad = authenticateSecretKey(req("Bearer sk_test_nada.nada"));
    assert.equal(!bad.ok && bad.status, 401);
  });

  it("verify/quote: sk_test sube el límite a 300 y agrega X-Mongli-App; llave inválida → 401; sin llave igual", async () => {
    const route = handle(async () => ({ ok: true }), { cacheSeconds: 15 });
    const ip = { "x-forwarded-for": `203.0.113.${Math.floor(Math.random() * 250)}` };

    const keyed = await route(
      new Request("http://x/api/v1/quote?amount=500", { headers: { ...ip, authorization: `Bearer ${pair.secretKey}` } }),
    );
    assert.equal(keyed.status, 200);
    assert.equal(keyed.headers.get("x-mongli-app"), pair.app);
    assert.equal(keyed.headers.get("x-ratelimit-limit"), "300");
    assert.match(keyed.headers.get("cache-control") ?? "", /no-store/);

    const bad = await route(
      new Request("http://x/api/v1/verify/clabe", { headers: { ...ip, authorization: "Bearer sk_test_falsa.falsa" } }),
    );
    assert.equal(bad.status, 401);
    assert.equal(((await bad.json()) as { error: { code: string } }).error.code, "invalid_api_key");

    const anon = await route(new Request("http://x/api/v1/quote?amount=500", { headers: ip }));
    assert.equal(anon.status, 200);
    assert.equal(anon.headers.get("x-mongli-app"), null);
    // Sin llave la respuesta la guarda la CDN: no lleva X-RateLimit-* (serían el cupo de otro cliente).
    assert.equal(anon.headers.get("x-ratelimit-limit"), null);
    assert.match(anon.headers.get("cache-control") ?? "", /s-maxage=15/);

    // Fuera de verify/quote el encabezado se ignora (no cambia el comportamiento de otras rutas).
    const other = await route(new Request("http://x/api/v1/status", { headers: { ...ip, authorization: "Bearer x" } }));
    assert.equal(other.status, 200);
  });
});

/* ------------------------------------------------------------------ */
/* Firmas de webhooks (Standard Webhooks)                              */
/* ------------------------------------------------------------------ */

describe("Firmas de webhooks", () => {
  const whsec = deriveWebhookSecret(SECRET, "app_prueba123456");
  const body = JSON.stringify(buildSampleEvent("ramp.order.created", "app_prueba123456", T0));
  const ts = Math.floor(T0 / 1000);
  const headers = (over: Record<string, string> = {}) => ({
    "webhook-id": "msg_1",
    "webhook-timestamp": String(ts),
    "webhook-signature": signWebhook(whsec, "msg_1", ts, body),
    ...over,
  });
  const expectCode = (fn: () => unknown, code: string) =>
    assert.throws(fn, (e: unknown) => e instanceof WebhookVerificationError && e.code === code);

  it("coincide con el vector de prueba de las librerías de Standard Webhooks", () => {
    const sig = signWebhook("whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "msg_p5jXN8AQM9LWM0D4loKWxJek", 1614265330, '{"test": 2432232314}');
    assert.equal(sig, "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
  });

  it("el secreto es whsec_ con 32 bytes y depende de la app", () => {
    assert.match(whsec, /^whsec_[A-Za-z0-9+/]{43}=$/);
    assert.notEqual(whsec, deriveWebhookSecret(SECRET, "app_otra12345678"));
  });

  it("verifica una firma válida (también con Headers y varias firmas)", () => {
    const parsed = verifyWebhook(whsec, headers(), body, { now: T0 + 30_000 }) as { type: string };
    assert.equal(parsed.type, "ramp.order.created");
    const multi = `v1,AAAA v1a,zzz ${signWebhook(whsec, "msg_1", ts, body)}`;
    assert.ok(verifyWebhook(whsec, new Headers(headers({ "webhook-signature": multi })), body, { now: T0 }));
  });

  it("rechaza cuerpo alterado, secreto equivocado, id cambiado y encabezados faltantes", () => {
    expectCode(() => verifyWebhook(whsec, headers(), body.replace("500.00", "900.00"), { now: T0 }), "invalid_signature");
    expectCode(() => verifyWebhook(deriveWebhookSecret(SECRET, "app_otra12345678"), headers(), body, { now: T0 }), "invalid_signature");
    expectCode(() => verifyWebhook(whsec, headers({ "webhook-id": "msg_2" }), body, { now: T0 }), "invalid_signature");
    expectCode(() => verifyWebhook(whsec, headers({ "webhook-signature": "v2,abc" }), body, { now: T0 }), "invalid_signature");
    expectCode(() => verifyWebhook(whsec, { "webhook-id": "msg_1" }, body, { now: T0 }), "missing_headers");
    expectCode(() => verifyWebhook(whsec, headers({ "webhook-timestamp": "abc" }), body, { now: T0 }), "invalid_timestamp");
  });

  it("tolerancia de 5 minutos: rechaza firmas viejas o del futuro", () => {
    assert.ok(verifyWebhook(whsec, headers(), body, { now: T0 + 299_000 }));
    expectCode(() => verifyWebhook(whsec, headers(), body, { now: T0 + 301_000 }), "timestamp_too_old");
    expectCode(() => verifyWebhook(whsec, headers(), body, { now: T0 - 301_000 }), "timestamp_too_new");
  });

  it("los eventos de ejemplo están marcados como simulados", () => {
    for (const t of ["ramp.order.created", "ramp.order.completed", "verification.completed"] as const) {
      const e = buildSampleEvent(t, "app_x12345678");
      assert.equal(e.type, t);
      assert.equal(e.data.simulated, true);
      assert.equal(e.data.livemode, false);
    }
  });

  it("el extracto se corta en 300 bytes sin partir caracteres", () => {
    assert.equal(excerpt("hola"), "hola");
    const long = excerpt("ñ".repeat(400));
    assert.ok(Buffer.byteLength(long) <= 303);
    assert.ok(!long.includes("�"));
  });
});

describe("Entrega con reintentos", () => {
  const target = checkWebhookUrl("https://example.com/hook", false);
  const whsec = deriveWebhookSecret(SECRET, "app_prueba123456");

  function fakeDeps(statuses: (number | Error)[]) {
    let clock = T0;
    const sleeps: number[] = [];
    const calls: Record<string, string>[] = [];
    const deps: DeliveryDeps = {
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      post: async (_t, _b, h) => {
        calls.push(h);
        clock += 120;
        const s = statuses.shift() ?? 200;
        if (s instanceof Error) throw s;
        return { status: s, latencyMs: 120, body: `respuesta ${s}`, location: s === 301 ? "https://otro.example/x" : null };
      },
    };
    return { deps, sleeps, calls };
  }

  it("entrega a la primera con 2xx", async () => {
    const { deps, calls } = fakeDeps([200]);
    const r = await deliverWebhook({ target, secret: whsec, id: "msg_a", body: "{}" }, deps);
    assert.equal(r.delivered, true);
    assert.equal(r.attempts.length, 1);
    assert.equal(r.attempts[0].excerpt, "respuesta 200");
    assert.ok(verifyWebhook(whsec, calls[0], "{}", { now: T0 }));
  });

  it("reintenta 5xx y errores de red con espera creciente, mismo webhook-id", async () => {
    const { deps, sleeps, calls } = fakeDeps([500, new Error("ECONNRESET"), 204]);
    const r = await deliverWebhook({ target, secret: whsec, id: "msg_b", body: "{}" }, deps);
    assert.equal(r.delivered, true);
    assert.deepEqual(r.attempts.map((a) => a.status), [500, null, 204]);
    assert.ok(sleeps[1] > sleeps[0]);
    assert.ok(calls.every((h) => h["webhook-id"] === "msg_b"));
  });

  it("se rinde tras 3 intentos y no reintenta 4xx ni redirecciones", async () => {
    const three = await deliverWebhook({ target, secret: whsec, id: "msg_c", body: "{}" }, fakeDeps([503, 503, 503]).deps);
    assert.equal(three.delivered, false);
    assert.equal(three.attempts.length, 3);
    const four = await deliverWebhook({ target, secret: whsec, id: "msg_d", body: "{}" }, fakeDeps([400]).deps);
    assert.equal(four.attempts.length, 1);
    const redirect = await deliverWebhook({ target, secret: whsec, id: "msg_e", body: "{}" }, fakeDeps([301]).deps);
    assert.equal(redirect.attempts.length, 1);
    assert.match(redirect.attempts[0].error ?? "", /redirecci/);
  });

  it("no pasa del presupuesto de ~15 s aunque cada intento tarde 5 s", async () => {
    let clock = T0;
    const deps: DeliveryDeps = {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      post: async (_t, _b, _h, o) => {
        clock += o.timeoutMs;
        throw Object.assign(new Error("Sin respuesta en 5 s"), { name: "TimeoutError" });
      },
    };
    const r = await deliverWebhook({ target, secret: whsec, id: "msg_f", body: "{}" }, deps);
    assert.ok(clock - T0 <= 15_000, `tardó ${clock - T0} ms`);
    assert.ok(r.attempts.length >= 2);
  });
});

/* ------------------------------------------------------------------ */
/* SSRF                                                                */
/* ------------------------------------------------------------------ */

describe("SSRF: URL", () => {
  const rejects = (url: string, code: string, dev = false) =>
    assert.throws(
      () => checkWebhookUrl(url, dev),
      (e: unknown) => e instanceof SsrfError && e.code === code,
      `${url} debía rechazarse con ${code}`,
    );

  it("acepta https a dominios públicos en el puerto 443", () => {
    assert.equal(checkWebhookUrl("https://example.com/hook?x=1", false).host, "example.com");
    assert.equal(checkWebhookUrl("https://hooks.example.com:443/a", false).port, 443);
    assert.equal(checkWebhookUrl("https://8.8.8.8/hook", false).host, "8.8.8.8");
  });

  it("solo https y solo puerto 443", () => {
    rejects("http://example.com/hook", "url_scheme");
    rejects("ftp://example.com/hook", "url_scheme");
    rejects("file:///etc/passwd", "url_scheme");
    rejects("javascript:alert(1)", "invalid_url");
    rejects("https://example.com:8443/hook", "url_port");
    rejects("https://example.com:22/", "url_port");
  });

  it("rechaza credenciales en la URL", () => {
    rejects("https://user:pass@example.com/", "url_credentials");
    rejects("https://user@example.com/", "url_credentials");
    rejects("https://example.com@127.0.0.1/", "url_credentials");
  });

  it("rechaza IPs en decimal, octal, hex, abreviadas y hosts %-codificados", () => {
    rejects("https://2130706433/", "url_numeric_host");
    rejects("https://0x7f000001/", "url_numeric_host");
    rejects("https://0x7f.0.0.1/", "url_numeric_host");
    rejects("https://0177.0.0.1/", "url_numeric_host");
    rejects("https://017700000001/", "url_numeric_host");
    rejects("https://127.1/", "url_numeric_host");
    rejects("https://%31%32%37.0.0.1/", "url_host_encoded");
  });

  it("rechaza IPs literales privadas, loopback, link-local, CGNAT, multicast, 0.0.0.0 y metadatos", () => {
    for (const u of [
      "https://127.0.0.1/",
      "https://10.1.2.3/",
      "https://172.16.0.1/",
      "https://192.168.1.10/",
      "https://169.254.169.254/latest/meta-data/",
      "https://169.254.10.1/",
      "https://100.64.0.1/",
      "https://224.0.0.1/",
      "https://0.0.0.0/",
      "https://255.255.255.255/",
      "https://[::1]/",
      "https://[::]/",
      "https://[::ffff:127.0.0.1]/",
      "https://[::ffff:7f00:1]/",
      "https://[::ffff:8.8.8.8]/",
      "https://[fd00:ec2::254]/",
      "https://[fe80::1]/",
      "https://[fc00::1]/",
      "https://[ff02::1]/",
      "https://[64:ff9b::7f00:1]/",
      "https://[2002:7f00:1::]/",
    ]) {
      rejects(u, "url_blocked_ip");
    }
  });

  it("rechaza nombres internos o de una sola etiqueta", () => {
    rejects("https://localhost/", "url_internal_host");
    rejects("https://intranet/", "url_internal_host");
    rejects("https://api.localhost/", "url_internal_host");
    rejects("https://metadata.google.internal/", "url_internal_host");
    rejects("https://printer.local/", "url_internal_host");
  });

  it("en desarrollo permite http://localhost con puerto; en producción no", () => {
    const t = checkWebhookUrl("http://localhost:4555/hook", true);
    assert.equal(t.allowLoopback, true);
    assert.equal(t.port, 4555);
    assert.equal(checkWebhookUrl("http://127.0.0.1:4555/", true).allowLoopback, true);
    assert.equal(checkWebhookUrl("http://[::1]:4555/", true).allowLoopback, true);
    rejects("http://localhost:4555/hook", "url_scheme", false);
    rejects("https://localhost/hook", "url_internal_host", false);
    // La excepción de desarrollo no abre otras redes internas ni formatos raros.
    rejects("http://10.0.0.1/", "url_scheme", true);
    rejects("http://2130706433:4555/", "url_scheme", true);
    rejects("https://0x7f000001/", "url_numeric_host", true);
    rejects("http://user:pw@localhost:4555/", "url_credentials", true);
  });
});

describe("SSRF: IPs y DNS", () => {
  it("clasifica IPs públicas y bloqueadas", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "2a00:1450:4001:80b::200e"]) {
      assert.equal(blockedIpReason(ip), null, ip);
    }
    for (const ip of ["127.0.0.1", "10.0.0.1", "100.100.100.100", "169.254.169.254", "::1", "::ffff:10.0.0.1", "fd00:ec2::254", "fe80::abcd", "0.0.0.0"]) {
      assert.notEqual(blockedIpReason(ip), null, ip);
    }
    assert.match(blockedIpReason("169.254.169.254") ?? "", /metadatos/);
    assert.match(blockedIpReason("fd00:ec2::254") ?? "", /metadatos/);
    assert.equal(blockedIpReason("127.0.0.1", true), null);
    assert.equal(blockedIpReason("::1", true), null);
    assert.notEqual(blockedIpReason("10.0.0.1", true), null);
  });

  it("rechaza un dominio si UNA de sus IP es privada (DNS mixto / rebinding)", async () => {
    const mixed = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];
    await assert.rejects(resolvePublic("trampa.example", false, mixed), (e: unknown) => e instanceof SsrfError && e.code === "url_blocked_ip");
    const mapped = async () => [{ address: "::ffff:169.254.169.254", family: 6 }];
    await assert.rejects(resolvePublic("trampa.example", false, mapped), SsrfError);
    const ok = await resolvePublic("bien.example", false, async () => [{ address: "93.184.216.34", family: 4 }]);
    assert.equal(ok.length, 1);
    await assert.rejects(
      resolvePublic("noexiste.example", false, async () => {
        throw new Error("ENOTFOUND");
      }),
      (e: unknown) => e instanceof SsrfError && e.code === "dns_failed",
    );
    assert.throws(() => assertPublicAddresses("vacio.example", []), SsrfError);
  });
});

describe("SSRF: envío real a un receptor local", () => {
  let server: Server;
  let port = 0;
  let hits: { url: string; headers: IncomingMessage["headers"]; body: string }[] = [];

  before(async () => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        hits.push({ url: req.url ?? "", headers: req.headers, body });
        if (req.url === "/redirect") {
          res.writeHead(302, { Location: "/destino-secreto" });
          return res.end();
        }
        if (req.url === "/big") {
          res.writeHead(200, { "Content-Type": "text/plain" });
          return res.end("x".repeat(1_000_000));
        }
        if (req.url === "/slow") return; // nunca responde
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"recibido":true}');
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as AddressInfo).port;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  const local = (path: string): SafeTarget => checkWebhookUrl(`http://127.0.0.1:${port}${path}`, true);

  it("envía, el receptor recibe encabezados Standard Webhooks y la firma verifica", async () => {
    hits = [];
    const whsec = deriveWebhookSecret(SECRET, "app_local1234567");
    const body = JSON.stringify(buildSampleEvent("ramp.order.completed", "app_local1234567"));
    const r = await deliverWebhook({ target: local("/hook"), secret: whsec, id: "msg_local", body });
    assert.equal(r.delivered, true);
    assert.equal(r.attempts[0].excerpt, '{"recibido":true}');
    assert.equal(hits.length, 1);
    const parsed = verifyWebhook(whsec, hits[0].headers as Record<string, string>, hits[0].body) as { type: string };
    assert.equal(parsed.type, "ramp.order.completed");
  });

  it("no sigue redirecciones", async () => {
    hits = [];
    const r = await safePost(local("/redirect"), "{}", {});
    assert.equal(r.status, 302);
    assert.deepEqual(hits.map((h) => h.url), ["/redirect"]);
  });

  it("lee la respuesta con tope de bytes", async () => {
    const r = await safePost(local("/big"), "{}", {}, { maxBytes: 4096 });
    assert.equal(r.status, 200);
    assert.ok(r.body.length <= 4096);
  });

  it("corta por timeout", async () => {
    await assert.rejects(safePost(local("/slow"), "{}", {}, { timeoutMs: 300 }), (e: unknown) => e instanceof Error && e.name === "TimeoutError");
  });

  it("el lookup del socket bloquea un nombre que resuelve a loopback (sin la excepción de desarrollo)", async () => {
    hits = [];
    const t: SafeTarget = { url: new URL(`http://localhost:${port}/hook`), host: "localhost", port, allowLoopback: false };
    await assert.rejects(safePost(t, "{}", {}), (e: unknown) => e instanceof SsrfError);
    assert.equal(hits.length, 0);
  });
});
