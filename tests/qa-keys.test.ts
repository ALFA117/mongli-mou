/**
 * Revisión adversarial de llaves de API y webhooks.
 * Cada bloque intenta romper algo: llaves falsificadas o alteradas, encabezados raros,
 * SSRF por URL o por DNS, agotamiento, fugas del secreto y configuración de producción.
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { describe, it } from "node:test";
import {
  authenticateSecretKey,
  createKeyPair,
  deriveKey,
  getServerSecret,
  KEY_TTL_MS,
  readBearer,
  verifyApiKey,
} from "../src/lib/server/apikeys";
import { clientIp, handle, isCrossSiteBrowserRequest, takeRateLimit } from "../src/lib/server/http";
import { checkWebhookUrl, resolvePublic, safeLookup, SsrfError } from "../src/lib/server/ssrf";
import {
  buildSampleEvent,
  deliverWebhook,
  deriveWebhookSecret,
  signWebhook,
  verifyWebhook,
  WebhookVerificationError,
  type DeliveryDeps,
} from "../src/lib/server/webhooks";

const SECRET = "qa-secreto-de-pruebas-adversariales-0123456789abcdef";
/** El secreto de desarrollo está en el código fuente: cualquiera lo puede leer. */
const PUBLIC_DEV_SECRET = "mongli-dev-secret--SOLO-DESARROLLO--no-usar-en-produccion";
const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const DAY = 24 * 60 * 60;

/** Firma un payload arbitrario con el secreto (lo que haría alguien que conoce el secreto). */
function forge(secret: string, payload: object, prefix = "sk_test_"): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", deriveKey(secret, "apikey:v1"))
    .update(`${prefix}${body}`)
    .digest()
    .subarray(0, 16)
    .toString("base64url");
  return `${prefix}${body}.${sig}`;
}

const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
const code = (r: ReturnType<typeof verifyApiKey>) => (r.ok ? "ok" : r.code);

/* ------------------------------------------------------------------ */
/* Secreto del servidor                                                */
/* ------------------------------------------------------------------ */

describe("QA llaves: secreto del servidor", () => {
  it("en producción NO firma con el secreto de desarrollo público aunque lo pongan en MONGLI_KEY_SECRET", () => {
    assert.equal(getServerSecret(env({ NODE_ENV: "production", MONGLI_KEY_SECRET: PUBLIC_DEV_SECRET })), null);
    assert.equal(getServerSecret(env({ NODE_ENV: "production", MONGLI_KEY_SECRET: `  ${PUBLIC_DEV_SECRET}  ` })), null);
  });

  it("en producción rechaza secretos cortos o de baja entropía (aaaa…, 1212…)", () => {
    for (const weak of ["", "   ", "corto", "a".repeat(64), "12".repeat(20), "abcabcabc".repeat(5)]) {
      assert.equal(getServerSecret(env({ NODE_ENV: "production", MONGLI_KEY_SECRET: weak })), null, JSON.stringify(weak));
    }
    assert.equal(getServerSecret(env({ NODE_ENV: "production", MONGLI_KEY_SECRET: SECRET }))?.source, "env");
  });

  it("un despliegue de Vercel (production o preview) cuenta como producción aunque NODE_ENV no lo diga", () => {
    assert.equal(getServerSecret(env({ VERCEL_ENV: "production" })), null);
    assert.equal(getServerSecret(env({ VERCEL_ENV: "preview", NODE_ENV: "development" })), null);
    // `vercel env pull` deja VERCEL_ENV=development en local: ahí sí hay secreto de desarrollo.
    assert.equal(getServerSecret(env({ VERCEL_ENV: "development", NODE_ENV: "development" }))?.source, "dev");
  });

  it("en desarrollo un secreto débil cae al de desarrollo (marcado), nunca se usa tal cual", () => {
    assert.equal(getServerSecret(env({ NODE_ENV: "development", MONGLI_KEY_SECRET: "a".repeat(64) }))?.source, "dev");
  });
});

/* ------------------------------------------------------------------ */
/* Llaves falsificadas o alteradas                                     */
/* ------------------------------------------------------------------ */

describe("QA llaves: falsificación y alteración", () => {
  const pair = createKeyPair(SECRET, T0, "app_qaprueba12345");
  const [body, sig] = pair.secretKey.slice("sk_test_".length).split(".");
  const now = T0 + 60_000;

  it("la llave buena pasa (control)", () => {
    assert.equal(code(verifyApiKey(pair.secretKey, SECRET, now)), "ok");
  });

  it("firma truncada, extendida, con padding o con caracteres no url-safe → inválida", () => {
    const variants = [
      `sk_test_${body}.${sig.slice(0, -1)}`,
      `sk_test_${body}.${sig}A`,
      `sk_test_${body}.${sig}=`,
      `sk_test_${body}.${sig}==`,
      `sk_test_${body}=.${sig}`,
      `sk_test_${body.replace(/-/g, "+").replace(/_/g, "/")}x+/.${sig}`,
      `sk_test_${body}.${sig.replace(/.$/, "+")}`,
      `sk_test_${body}.${sig.slice(0, 21)}/`,
      `sk_test_${body}..${sig}`,
      `sk_test_${body}.${sig}.${sig}`,
      `sk_test_.${sig}`,
      `${pair.secretKey}\u0000`,
      `${pair.secretKey.slice(0, 20)}​${pair.secretKey.slice(20)}`,
    ];
    for (const v of variants) assert.equal(code(verifyApiKey(v, SECRET, now)), "invalid_api_key", JSON.stringify(v));
  });

  it("la firma no es maleable: el último carácter base64url tiene bits de relleno y aun así se rechaza otro valor", () => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = sig.at(-1)!;
    const sameBits = [...alphabet].filter((c) => c !== last && (alphabet.indexOf(c) >> 4) === (alphabet.indexOf(last) >> 4));
    assert.ok(sameBits.length > 0);
    for (const c of sameBits) {
      const alt = `sk_test_${body}.${sig.slice(0, -1)}${c}`;
      // Decodifican a los mismos 16 bytes…
      assert.deepEqual(Buffer.from(sig.slice(0, -1) + c, "base64url"), Buffer.from(sig, "base64url"));
      // …pero comparamos el texto canónico, así que no hay dos llaves válidas para lo mismo.
      assert.equal(code(verifyApiKey(alt, SECRET, now)), "invalid_api_key", alt);
    }
  });

  it("payload cambiado (otra app, exp mayor, kind cambiado) sin volver a firmar → inválida", () => {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as Record<string, unknown>;
    for (const change of [{ app: "app_otraapp12345" }, { exp: (p.exp as number) + 1 }, { kind: "pk" }, { v: 2 }]) {
      const b = Buffer.from(JSON.stringify({ ...p, ...change })).toString("base64url");
      assert.equal(code(verifyApiKey(`sk_test_${b}.${sig}`, SECRET, now)), "invalid_api_key", JSON.stringify(change));
    }
  });

  it("pk como sk (cambiando el prefijo) → inválida; pk legítima en endpoint privado → 403", () => {
    const pkAsSk = pair.publishableKey.replace(/^pk_/, "sk_");
    assert.equal(code(verifyApiKey(pkAsSk, SECRET, now)), "invalid_api_key");
    const skAsPk = pair.secretKey.replace(/^sk_/, "pk_");
    assert.equal(code(verifyApiKey(skAsPk, SECRET, now)), "invalid_api_key");
  });

  it("sk_live / pk_live → mensaje claro de que no existen", () => {
    for (const k of ["sk_live_abc", pair.secretKey.replace("_test_", "_live_"), "pk_live_x"]) {
      const r = verifyApiKey(k, SECRET, now);
      assert.equal(!r.ok && r.code, "invalid_api_key");
      assert.match(!r.ok ? r.message : "", /live todavía no existen/);
    }
  });

  it("vencida justo en exp; válida un segundo antes", () => {
    assert.equal(code(verifyApiKey(pair.secretKey, SECRET, T0 + KEY_TTL_MS - 1000)), "ok");
    assert.equal(code(verifyApiKey(pair.secretKey, SECRET, T0 + KEY_TTL_MS)), "expired_api_key");
  });

  it("aunque esté bien firmada, rechaza exp en el futuro lejano, iat en el futuro o exp absurdo (no truena con 500)", () => {
    const iat = Math.floor(now / 1000);
    const app = "app_qaprueba12345";
    const cases: [string, object][] = [
      ["exp a 10 años", { v: 1, app, iat, exp: iat + 3650 * DAY, kind: "sk" }],
      ["exp 1e15 (Date inválida)", { v: 1, app, iat, exp: 1e15, kind: "sk" }],
      ["iat en el futuro", { v: 1, app, iat: iat + 2 * DAY, exp: iat + 20 * DAY, kind: "sk" }],
      ["exp antes que iat", { v: 1, app, iat, exp: iat - 1, kind: "sk" }],
      ["iat negativo", { v: 1, app, iat: -1, exp: iat + DAY, kind: "sk" }],
    ];
    for (const [label, payload] of cases) {
      const r = verifyApiKey(forge(SECRET, payload), SECRET, now);
      // Rechazada como inválida (401), no como vencida ni aceptada con fechas que harían tronar
      // toISOString() en /me (exp 1e15 → Date inválida → 500).
      assert.equal(code(r), "invalid_api_key", label);
    }
    // Control: una llave de 30 días firmada a mano sí pasa.
    assert.equal(code(verifyApiKey(forge(SECRET, { v: 1, app, iat, exp: iat + 30 * DAY, kind: "sk" }), SECRET, now)), "ok");
  });

  it("una llave firmada con el secreto de desarrollo público no sirve con el secreto real", () => {
    const devPair = createKeyPair(PUBLIC_DEV_SECRET, T0);
    assert.equal(code(verifyApiKey(devPair.secretKey, SECRET, now)), "invalid_api_key");
  });

  it("entradas enormes o binarias no truenan y se rechazan rápido", () => {
    const started = performance.now();
    for (const v of ["sk_test_" + "A".repeat(100_000) + "." + "A".repeat(22), "\u0000".repeat(10_000), "sk_test_" + "é".repeat(5000)]) {
      assert.equal(code(verifyApiKey(v, SECRET, now)), "invalid_api_key");
    }
    assert.ok(performance.now() - started < 200);
  });
});

/* ------------------------------------------------------------------ */
/* Encabezado Authorization                                            */
/* ------------------------------------------------------------------ */

describe("QA llaves: encabezado Authorization", () => {
  const dev = getServerSecret()!;
  const pair = createKeyPair(dev.value);
  const req = (h: HeadersInit) => new Request("http://x/api/v1/me", { headers: h });

  it("malformados → 401 invalid_api_key (no se cuelan como válidos)", () => {
    for (const h of [
      "Bearer",
      "Bearer ",
      `Bearer${pair.secretKey}`,
      `Basic ${pair.secretKey}`,
      `Bearer "${pair.secretKey}"`,
      `Bearer ${pair.secretKey} extra`,
      `Bearer ${pair.secretKey},`,
      `Token ${pair.secretKey}`,
      pair.secretKey,
    ]) {
      const r = authenticateSecretKey(req({ authorization: h }));
      assert.equal(!r.ok && r.status, 401, h);
    }
  });

  it("duplicado (dos llaves) → se rechaza en vez de escoger una", () => {
    const h = new Headers();
    h.append("authorization", `Bearer ${pair.secretKey}`);
    h.append("authorization", `Bearer ${pair.secretKey}`);
    assert.equal(readBearer(new Request("http://x", { headers: h })), "");
    const r = authenticateSecretKey(new Request("http://x/api/v1/me", { headers: h }));
    assert.equal(!r.ok && r.code, "invalid_api_key");
  });

  it("variantes válidas de espacios y mayúsculas sí pasan", () => {
    for (const h of [`bearer ${pair.secretKey}`, `BEARER   ${pair.secretKey}  `, `Bearer\t${pair.secretKey}`]) {
      assert.equal(authenticateSecretKey(req({ authorization: h })).ok, true, h);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Límites e IP del cliente                                            */
/* ------------------------------------------------------------------ */

describe("QA llaves: límites por IP y por llave", () => {
  it("con varios proxies usa la IP que agregó el último (la de la derecha), no la que escribió el cliente", () => {
    const r = new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 198.51.100.7" } });
    assert.equal(clientIp(r), "198.51.100.7");
    assert.equal(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "198.51.100.8" } })), "198.51.100.8");
  });

  it("una IP falsa con forma de cubeta interna no puede gastar el límite de webhooks de otra app", async () => {
    const victim = `webhooks:app_victimaqa${Math.floor(Math.random() * 1e6)}`;
    const route = handle(async () => ({ ok: true }));
    for (let i = 0; i < 12; i++) {
      await route(new Request("http://x/api/v1/status", { headers: { "x-forwarded-for": victim } }));
    }
    // La víctima todavía tiene sus 10 webhooks por minuto.
    const rl = takeRateLimit(victim, 10);
    assert.equal(rl.allowed, true);
    assert.equal(rl.remaining, 9);
  });

  it("valores basura en x-forwarded-for no se usan como llave tal cual", () => {
    for (const junk of ["app:app_x", "keys:1.2.3.4", "webhooks:app_x", "<script>", "a".repeat(500), "999.1.1.1"]) {
      const ip = clientIp(new Request("http://x", { headers: { "x-forwarded-for": junk } }));
      assert.equal(ip, "unknown", junk);
    }
    assert.equal(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "2001:db8::1" } })), "2001:db8:0:0::/64");
    assert.equal(clientIp(new Request("http://x", { headers: { "x-real-ip": "203.0.113.9" } })), "203.0.113.9");
    assert.equal(clientIp(new Request("http://x")), "local");
  });

  it("IPv6: toda una /64 comparte cubeta (si no, una sola /64 daría cubetas sin fin)", () => {
    const ip = (v: string) => clientIp(new Request("http://x", { headers: { "x-forwarded-for": v } }));
    assert.equal(ip("2001:db8:aa:bb:1:2:3:4"), "2001:db8:aa:bb::/64");
    assert.equal(ip("2001:db8:aa:bb:ffff:ffff:ffff:ffff"), "2001:db8:aa:bb::/64");
    assert.equal(ip("2001:DB8:AA:BB::9"), "2001:db8:aa:bb::/64", "sin distinguir mayúsculas ni forma abreviada");
    assert.notEqual(ip("2001:db8:aa:bc::1"), ip("2001:db8:aa:bb::1"), "otra /64, otra cubeta");
    assert.equal(ip("::ffff:198.51.100.7"), "198.51.100.7", "IPv4 mapeada = la misma IPv4");
    assert.equal(ip("::1"), "0:0:0:0::/64");
    // El límite general (60/min) se agota para toda la /64, no por dirección.
    const route = handle(async () => ({ ok: true }));
    return (async () => {
      const prefijo = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16)}:1`;
      let ultimo = 200;
      for (let i = 0; i < 70; i++) {
        const res = await route(new Request("http://x/api/v1/status", { headers: { "x-forwarded-for": `${prefijo}::${(i + 1).toString(16)}` } }));
        ultimo = res.status;
      }
      assert.equal(ultimo, 429, "70 direcciones distintas de la misma /64 comparten el límite general");
    })();
  });

  it("POST /keys desde otro sitio (navegador, sec-fetch-site: cross-site) se detecta", () => {
    const r = (v?: string) => new Request("http://x/api/v1/keys", { method: "POST", headers: v ? { "sec-fetch-site": v } : {} });
    assert.equal(isCrossSiteBrowserRequest(r("cross-site")), true);
    for (const ok of [undefined, "same-origin", "same-site", "none"]) assert.equal(isCrossSiteBrowserRequest(r(ok)), false, ok);
  });
});

/* ------------------------------------------------------------------ */
/* SSRF                                                                */
/* ------------------------------------------------------------------ */

describe("QA SSRF: URLs", () => {
  const blocked = (u: string, dev = false) =>
    assert.throws(() => checkWebhookUrl(u, dev), (e: unknown) => e instanceof SsrfError, u);

  it("bloquea IPs internas en todas sus formas", () => {
    for (const u of [
      "https://127.1/",
      "https://0x7f000001/",
      "https://2130706433/",
      "https://017700000001/",
      "https://0177.0.0.1/",
      "https://127.000.000.001/",
      "https://[::ffff:127.0.0.1]/",
      "https://[::ffff:7f00:1]/",
      "https://[0:0:0:0:0:ffff:127.0.0.1]/",
      "https://[::1]/",
      "https://[::]/",
      "https://169.254.169.254/",
      "https://[::ffff:a9fe:a9fe]/",
      "https://[fd00:ec2::254]/",
      "https://[64:ff9b::7f00:1]/",
      "https://[2002:7f00:1::]/",
      "https://[fe80::1]/",
      "https://10.1.2.3/",
      "https://172.16.0.1/",
      "https://172.31.255.255/",
      "https://192.168.1.1/",
      "https://100.64.0.1/",
      "https://0.0.0.0/",
      "https://0/",
      "https://127。0。0。1/",
      "https://①②⑦.0.0.1/",
      "https://127.0.0.①/",
      "https://０ｘ７ｆ.0.0.1/",
      "https://ⓛⓞⓒⓐⓛⓗⓞⓢⓣ/",
      "https://localhost./",
      "https://127.0.0.1./",
      "https://metadata.google.internal/",
      "https://ex%61mple.com/",
    ]) {
      blocked(u);
    }
  });

  it("bloquea esquemas raros, credenciales y puertos que no son 443", () => {
    for (const u of [
      "file:///etc/passwd",
      "file://localhost/etc/passwd",
      "ftp://example.com/",
      "gopher://example.com/",
      "data:text/plain,hola",
      "javascript:alert(1)",
      "http://example.com/",
      "https://user:pass@example.com/",
      "https://user@example.com/",
      "https://example.com:443@127.0.0.1/",
      "http://localhost:3017@example.com/",
      "https://example.com:8443/",
      "https://example.com:22/",
      "https://example.com:65536/",
      "https:/example.com",
      "https:example.com",
    ]) {
      blocked(u);
    }
    // Con la excepción de desarrollo tampoco pasan file/gopher a localhost.
    blocked("file://localhost/etc/passwd", true);
    blocked("gopher://localhost:6379/_INFO", true);
  });

  it("el receptor local solo se permite fuera de producción", () => {
    const prev = process.env.NODE_ENV;
    const set = (v: string | undefined) => ((process.env as Record<string, string | undefined>).NODE_ENV = v);
    try {
      set("production");
      blocked("http://localhost:3017/hook");
      blocked("http://127.0.0.1:4599/hook");
      blocked("http://[::1]:4599/hook");
      set("development");
      assert.equal(checkWebhookUrl("http://localhost:3017/hook").allowLoopback, true);
    } finally {
      set(prev);
    }
  });

  it("deja pasar dominios públicos normales (con punto final o puerto 443 explícito)", () => {
    for (const u of ["https://example.com/hook", "https://example.com./hook", "https://example.com:443/hook", "https://8.8.8.8/x"]) {
      assert.equal(checkWebhookUrl(u, false).port, 443, u);
    }
  });
});

describe("QA SSRF: DNS y rebinding", () => {
  const fixed =
    (...addresses: string[]) =>
    async (): Promise<LookupAddress[]> =>
      addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));

  it("nombres que resuelven a privadas (localtest.me, 127.0.0.1.nip.io, metadatos) se bloquean", async () => {
    const cases: [string, string[]][] = [
      ["localtest.me", ["127.0.0.1", "::1"]],
      ["127.0.0.1.nip.io", ["127.0.0.1"]],
      ["10.0.0.1.nip.io", ["10.0.0.1"]],
      ["169.254.169.254.nip.io", ["169.254.169.254"]],
      ["aws.example", ["fd00:ec2::254"]],
      ["mapeada.example", ["::ffff:192.168.0.1"]],
      ["cgnat.example", ["100.64.1.1"]],
    ];
    for (const [host, ips] of cases) {
      await assert.rejects(resolvePublic(host, false, fixed(...ips)), (e: unknown) => e instanceof SsrfError && e.code === "url_blocked_ip", host);
    }
  });

  it("rebinding: aunque la revisión previa vea una IP pública, el socket vuelve a validar y bloquea", async () => {
    let calls = 0;
    const rebinding = async (): Promise<LookupAddress[]> => (calls++ === 0 ? [{ address: "93.184.216.34", family: 4 }] : [{ address: "127.0.0.1", family: 4 }]);
    await resolvePublic("rebind.example", false, rebinding); // revisión previa de la ruta: pasa
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      safeLookup(false, rebinding)("rebind.example", { all: true }, (e) => resolve(e)),
    );
    assert.ok(err instanceof SsrfError, "el lookup del socket debe rechazar la segunda respuesta");
  });

  it("un DNS que nunca contesta no deja colgada la petición (timeout)", async () => {
    const never = () => new Promise<LookupAddress[]>(() => {});
    const started = Date.now();
    await assert.rejects(resolvePublic("lento.example", false, never, 200), (e: unknown) => e instanceof SsrfError && e.code === "dns_timeout");
    assert.ok(Date.now() - started < 1500);
  });
});

/* ------------------------------------------------------------------ */
/* Webhooks: firma y fugas                                             */
/* ------------------------------------------------------------------ */

describe("QA webhooks: firma estricta y sin fugas", () => {
  const app = "app_qawebhook1234";
  const whsec = deriveWebhookSecret(SECRET, app);
  const body = JSON.stringify(buildSampleEvent("ramp.order.completed", app, T0));
  const ts = Math.floor(T0 / 1000);
  const sig = signWebhook(whsec, "msg_qa", ts, body).slice(3);
  const h = (s: string) => ({ "webhook-id": "msg_qa", "webhook-timestamp": String(ts), "webhook-signature": s });
  const rejects = (s: string) =>
    assert.throws(() => verifyWebhook(whsec, h(s), body, { now: T0 }), (e: unknown) => e instanceof WebhookVerificationError, s);

  it("acepta la firma canónica", () => {
    assert.ok(verifyWebhook(whsec, h(`v1,${sig}`), body, { now: T0 }));
  });

  it("rechaza variantes no canónicas de la misma firma (sin padding, url-safe, con basura)", () => {
    rejects(`v1,${sig.replace(/=+$/, "")}`);
    rejects(`v1,${sig.replace(/\+/g, "-").replace(/\//g, "_")}${sig.includes("+") || sig.includes("/") ? "" : "-"}`);
    rejects(`v1,${sig}=`);
    rejects(`v1,${sig}AAAA`);
    rejects(`v1,${sig.slice(0, -4)}`);
    rejects(`v1,${sig},extra`);
    rejects(`V1,${sig}`);
  });

  it("el ejemplo de 500 MXN coincide con la cotización real (≈ 25.12 USDC, no 28.71)", () => {
    const e = buildSampleEvent("ramp.order.created", app, T0);
    const d = e.data as { source?: { amount: string }; destination?: { amount: string } };
    assert.equal(d.source?.amount, "500.00");
    assert.equal(d.destination?.amount, "25.12");
  });

  it("el secreto del servidor y el whsec no aparecen en errores, intentos ni encabezados", async () => {
    let clock = T0;
    const deps: DeliveryDeps = {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      post: async () => {
        clock += 100;
        throw new Error("No se pudo conectar (ECONNREFUSED)");
      },
    };
    const r = await deliverWebhook({ target: checkWebhookUrl("https://example.com/x", false), secret: whsec, id: "msg_qa", body }, deps);
    const dump = JSON.stringify(r);
    assert.ok(!dump.includes(SECRET));
    assert.ok(!dump.includes(whsec) && !dump.includes(whsec.slice(6)));
    // Un secreto inválido tampoco se repite en el mensaje de error.
    try {
      signWebhook("whsec_corto", "id", 1, "{}");
    } catch (e) {
      assert.ok(!(e as Error).message.includes("corto"));
    }
  });

  it("las respuestas de error de la API no incluyen el secreto del servidor", async () => {
    const route = handle(async (req) => {
      const a = authenticateSecretKey(req);
      return a;
    });
    const dev = getServerSecret()!;
    for (const auth of ["Bearer sk_test_xxxxxxxxxxxxxxxxxxxx.aaaaaaaaaaaaaaaaaaaaaa", "Bearer", "Basic x"]) {
      const res = await route(new Request("http://x/api/v1/me", { headers: { authorization: auth, "x-forwarded-for": "198.51.100.200" } }));
      const text = await res.text();
      assert.ok(!text.includes(dev.value));
      for (const [, v] of res.headers) assert.ok(!v.includes(dev.value));
    }
  });
});
