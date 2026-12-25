/**
 * Pruebas del SDK para el patrocinador (`mongli.sponsor`) y el módulo `@mongli/sdk/passkey`, sin red.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Mongli, MongliError } from "../packages/mongli-js/src/index";

function fakeFetch(status = 200, body: unknown = { success: true }) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fn = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  return { fetch: fn as typeof fetch, calls };
}

describe("SDK: sponsor", () => {
  it("info() hace GET /sponsor sin llave", async () => {
    const f = fakeFetch(200, { network: "testnet", available: true, sponsor: "G…" });
    const m = new Mongli({ apiKey: "pk_test_x", fetch: f.fetch, baseUrl: "https://api.test/api/v1" });
    const info = await m.sponsor.info();
    assert.equal(info.available, true);
    assert.equal(f.calls[0].url, "https://api.test/api/v1/sponsor");
    assert.equal(new Headers(f.calls[0].init.headers).get("authorization"), null);
  });

  it("submit() manda { func, auth } por POST y no reintenta un 503", async () => {
    const f = fakeFetch(503, { error: { code: "sponsor_unavailable", message: "x" } });
    const m = new Mongli({ fetch: f.fetch, retryBaseDelayMs: 0 });
    await assert.rejects(m.sponsor.submit({ func: "AAAA", auth: ["BBBB"] }), (e: unknown) => e instanceof MongliError && e.code === "sponsor_unavailable");
    assert.equal(f.calls.length, 1, "un envío de transacción no se repite solo");
    assert.equal(f.calls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(String(f.calls[0].init.body)), { func: "AAAA", auth: ["BBBB"] });
  });

  it("submit() valida la forma antes de salir a la red", async () => {
    const f = fakeFetch();
    const m = new Mongli({ fetch: f.fetch });
    await assert.rejects(m.sponsor.submit({ func: "AAAA" } as never), (e: unknown) => e instanceof MongliError && e.code === "invalid_sponsor_request");
    assert.equal(f.calls.length, 0);
  });
});

describe("SDK: @mongli/sdk/passkey", () => {
  // smart-account-kit solo se publica como ESM: el módulo se carga con import() dinámico.
  const load = () => import("../packages/mongli-js/src/passkey");
  const memory = async () => new (await import("smart-account-kit")).MemoryStorage();
  const relayerUrl = (kit: unknown) => (kit as { relayer?: { url: string } }).relayer?.url;

  it("usa el patrocinador de producción como relayer por omisión", async () => {
    const p = await load();
    const kit = p.createMongliPasskeyKit({ appName: "Prueba", storage: await memory() });
    assert.equal(relayerUrl(kit), p.DEFAULT_SPONSOR_URL);
    assert.equal(p.DEFAULT_SPONSOR_URL, "https://mongli-mou.vercel.app/api/v1/sponsor");
  });

  it("baseUrl y sponsorUrl cambian el relayer", async () => {
    const p = await load();
    const storage = await memory();
    assert.equal(relayerUrl(p.createMongliPasskeyKit({ appName: "A", storage, baseUrl: "http://localhost:3000/api/v1/" })), "http://localhost:3000/api/v1/sponsor");
    assert.equal(relayerUrl(p.createMongliPasskeyKit({ appName: "A", storage, sponsorUrl: "https://mi.relayer/x" })), "https://mi.relayer/x");
    assert.equal(relayerUrl(p.createMongliPasskeyKit({ appName: "A", storage, sponsorUrl: " https://mi.relayer/x " })), "https://mi.relayer/x");
  });

  it("auditoría clientes-2: sin patrocinador no hay kit (sponsorUrl: null o vacío lanza un error claro)", async () => {
    // Antes quedaba un kit sin relayer y con el deployer compartido: crear o pagar fallaba siempre.
    const p = await load();
    const storage = await memory();
    for (const sponsorUrl of [null, "", "   ", 42]) {
      assert.throws(() => p.createMongliPasskeyKit({ appName: "A", storage, sponsorUrl } as never), /sponsorUrl.*relayer/, String(sponsorUrl));
    }
  });

  it("pide appName y valida el monto antes de pedir la passkey", async () => {
    const p = await load();
    assert.throws(() => p.createMongliPasskeyKit({ appName: " " }), /appName/);
    const kit = p.createMongliPasskeyKit({ appName: "A", storage: await memory() });
    for (const bad of ["0", "-1", "1.12345678", "abc"]) {
      await assert.rejects(p.payXlm(kit, "GA…", bad), (e: unknown) => e instanceof p.PasskeyWalletError && e.code === "invalid_amount");
    }
  });

  it("auditoría clientes-4: PasskeyWalletError distingue failed, unconfirmed (con hash) y timeout", async () => {
    const p = await load();
    const hash = "cd".repeat(32);
    const fakeKit = (r: unknown) => ({ transfer: async () => r }) as never;
    const cases: [unknown, string, string | undefined][] = [
      // El patrocinador envió la transacción pero el kit dejó de sondear antes de que entrara.
      [{ success: false, hash, error: new Error("Transaction confirmation timed out") }, "unconfirmed", hash],
      // El patrocinador no respondió: no hay hash y pudo haberla enviado.
      [{ success: false, error: "Relayer request timed out" }, "timeout", undefined],
      // Rechazo definitivo (con o sin hash).
      [{ success: false, hash, error: new Error("Transaction failed on-chain") }, "failed", hash],
      [{ success: false, error: "Sponsor refused" }, "failed", undefined],
      [undefined, "failed", undefined],
    ];
    for (const [result, code, h] of cases) {
      await assert.rejects(p.payXlm(fakeKit(result), "GA…", "2.5"), (e: unknown) => {
        assert.ok(e instanceof p.PasskeyWalletError);
        assert.equal(e.code, code);
        assert.equal(e.hash, h);
        if (code === "unconfirmed") assert.match(e.message, new RegExp(`consulta ${hash}`));
        if (code === "timeout") assert.match(e.message, /revisa la wallet/);
        return true;
      });
    }
    const okKit = fakeKit({ success: true, hash });
    assert.deepEqual(await p.payXlm(okKit, "GA…", "2.5"), { hash });
  });

  it("la configuración de testnet coincide con la de la demo /wallets", async () => {
    const p = await load();
    const { PASSKEY_TESTNET } = await import("../src/lib/passkey/config");
    for (const k of ["rpcUrl", "networkPassphrase", "accountWasmHash", "webauthnVerifierAddress", "nativeTokenContract", "indexerUrl"] as const) {
      assert.equal(p.MONGLI_PASSKEY_TESTNET[k], PASSKEY_TESTNET[k], k);
    }
  });

  it("package.json publica el subpath ./passkey y deja el kit como dependencia opcional", () => {
    const pkg = JSON.parse(readFileSync("packages/mongli-js/package.json", "utf8"));
    assert.equal(pkg.exports["./passkey"].import, "./dist/passkey.js");
    // Auditoría suministro-6: un rango compatible acepta 0.11.1 (verifica siempre la prueba WebAuthn) sin ERESOLVE.
    assert.equal(pkg.peerDependencies["smart-account-kit"], "^0.11.0");
    assert.equal(pkg.peerDependenciesMeta["smart-account-kit"].optional, true);
    const root = readFileSync("packages/mongli-js/src/index.ts", "utf8");
    assert.doesNotMatch(root, /smart-account-kit|passkey/, "la raíz del SDK sigue sin dependencias");
  });
});
