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

  it("auditoría clientes-4: con un kit ajeno (sin el relayer que anota) solo da failed si el error es de antes de enviar", async () => {
    const p = await load();
    const { ValidationError, SmartAccountError, SmartAccountErrorCode } = await import("smart-account-kit");
    const hash = "cd".repeat(32);
    const fakeKit = (r: unknown) => ({ transfer: async () => r }) as never;
    const cases: [unknown, string, string | undefined][] = [
      [{ success: false, hash, error: new Error("Transaction confirmation timed out") }, "unconfirmed", hash],
      [{ success: false, error: new ValidationError("Cannot transfer to self") }, "failed", undefined],
      // Sin saber qué hizo el relayer, un fallo de envío sin hash es ambiguo: no se le dice «puedes reintentar».
      [{ success: false, error: new SmartAccountError("Failed to fetch", SmartAccountErrorCode.TRANSACTION_SUBMISSION_FAILED) }, "timeout", undefined],
      [{ success: false, error: "Sponsor refused" }, "timeout", undefined],
      [undefined, "timeout", undefined],
    ];
    for (const [result, code, h] of cases) {
      await assert.rejects(p.payXlm(fakeKit(result), "GA…", "2.5"), (e: unknown) => {
        assert.ok(e instanceof p.PasskeyWalletError);
        assert.equal(e.code, code, JSON.stringify(result));
        assert.equal(e.hash, h);
        return true;
      });
    }
    assert.deepEqual(await p.payXlm(fakeKit({ success: true, hash }), "GA…", "2.5"), { hash });
  });

  /*
   * Auditoría clientes-4 (ronda 2): el código sale de la estructura (qué anotó el relayer del kit, el tipo y `cause` del
   * error), no de buscar «timeout» en el texto. Se usa el kit real: su sendAndPoll habla con el relayer y sondea el RPC
   * (falso), y el envoltorio de errores es el mismo de signAndSubmit.
   */
  describe("auditoría clientes-4: clasificación con la estructura del kit", () => {
    const HASH = "ab".repeat(32);
    type Kit = {
      transfer: (...a: unknown[]) => Promise<unknown>;
      createWallet: (...a: unknown[]) => Promise<unknown>;
      sendAndPoll: (tx: unknown) => Promise<unknown>;
      rpc: { pollTransaction: (...a: unknown[]) => Promise<unknown> };
      relayer: { send: (func: string, auth: string[]) => Promise<unknown> };
    };

    async function transferTx() {
      const sdk = await import("@stellar/stellar-sdk");
      const p = await load();
      const func = sdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
        new sdk.xdr.InvokeContractArgs({
          contractAddress: sdk.Address.fromString(p.MONGLI_PASSKEY_TESTNET.nativeTokenContract).toScAddress(),
          functionName: "transfer",
          args: [],
        }),
      );
      return new sdk.TransactionBuilder(new sdk.Account(sdk.Keypair.random().publicKey(), "0"), {
        fee: "100",
        networkPassphrase: p.MONGLI_PASSKEY_TESTNET.networkPassphrase,
      })
        .addOperation(sdk.Operation.invokeHostFunction({ func, auth: [] }))
        .setTimeout(30)
        .build();
    }

    /** Kit real cuyo `transfer` hace lo que hace el del kit después de firmar: sendAndPoll, con el catch de signAndSubmit. */
    async function kitThatSends(opts: { poll?: () => Promise<unknown>; relayer?: unknown } = {}) {
      const p = await load();
      const { wrapError, SmartAccountErrorCode } = await import("smart-account-kit");
      const kit = p.createMongliPasskeyKit({ appName: "A", storage: await memory(), ...(opts.relayer ? { relayer: opts.relayer as never } : {}) });
      const k = kit as unknown as Kit;
      const tx = await transferTx();
      k.rpc.pollTransaction = opts.poll ?? (async () => ({ status: "SUCCESS", ledger: 1 }));
      k.transfer = async () => {
        try {
          return await k.sendAndPoll(tx);
        } catch (err) {
          return { success: false, error: wrapError(err, SmartAccountErrorCode.TRANSACTION_SIGNING_FAILED) };
        }
      };
      return { p, kit };
    }

    /** Cambia el fetch global mientras corre `fn` (el relayer del SDK usa el fetch global). */
    async function withFetch<T>(impl: (url: string, init: RequestInit) => Promise<Response>, fn: () => Promise<T>): Promise<T> {
      const original = globalThis.fetch;
      globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => impl(String(url), init ?? {})) as typeof fetch;
      try {
        return await fn();
      } finally {
        globalThis.fetch = original;
      }
    }

    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const sponsorError = (status: number, code: string, message: string) => json(status, { success: false, error: { code, message }, message });

    async function codeOf(p: Awaited<ReturnType<typeof load>>, pay: Promise<unknown>) {
      try {
        await pay;
      } catch (e) {
        assert.ok(e instanceof p.PasskeyWalletError, String(e));
        return { code: e.code, hash: e.hash, message: e.message, cause: (e as Error & { cause?: unknown }).cause };
      }
      assert.fail("se esperaba un PasskeyWalletError");
    }

    it("cancelar el aviso de la passkey (NotAllowedError, que dice «timed out») da cancelled, no timeout", async () => {
      const p = await load();
      const { wrapError, SmartAccountErrorCode } = await import("smart-account-kit");
      const kit = p.createMongliPasskeyKit({ appName: "A", storage: await memory() });
      const notAllowed = new DOMException(
        "The operation either timed out or was not allowed. See: https://www.w3.org/TR/webauthn-2/#sctn-privacy-considerations-client.",
        "NotAllowedError",
      );
      // Así lo devuelve kit.transfer: signAndSubmit envuelve el error de WebAuthn como fallo de firma.
      (kit as unknown as Kit).transfer = async () => ({ success: false, error: wrapError(notAllowed, SmartAccountErrorCode.TRANSACTION_SIGNING_FAILED) });
      const r = await codeOf(p, p.payXlm(kit, "GA…", "2.5"));
      assert.equal(r.code, "cancelled");
      assert.equal(r.hash, undefined);
      assert.match(r.message, /no se firmó ni se envió nada/);
      assert.doesNotMatch(r.message, /revisa la wallet|consulta/);
      assert.equal((r.cause as { code?: number }).code, SmartAccountErrorCode.TRANSACTION_SIGNING_FAILED);

      // @simplewebauthn convierte la cancelación por AbortController en un error con name AbortError.
      const aborted = Object.assign(new Error("Authentication ceremony was sent an abort signal"), { name: "AbortError" });
      (kit as unknown as Kit).transfer = async () => ({ success: false, error: wrapError(aborted, SmartAccountErrorCode.TRANSACTION_SIGNING_FAILED) });
      assert.equal((await codeOf(p, p.payXlm(kit, "GA…", "2.5"))).code, "cancelled");

      // createWallet deja pasar el error de la passkey tal cual (lanza): también es cancelled y no se pidió al patrocinador.
      (kit as unknown as Kit).createWallet = async () => {
        throw notAllowed;
      };
      const created = await codeOf(p, p.createPasskeyWallet(kit, "ana@example.com"));
      assert.equal(created.code, "cancelled");
      assert.equal(created.cause, notAllowed);
    });

    it("conexión caída con el patrocinador (Failed to fetch) da timeout: pudo haberla enviado", async () => {
      const { p, kit } = await kitThatSends();
      const calls: Array<{ url: string; init: RequestInit }> = [];
      const r = await withFetch(
        async (url, init) => {
          calls.push({ url, init });
          throw new TypeError("Failed to fetch");
        },
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.equal(r.code, "timeout");
      assert.match(r.message, /No se sabe si se envió/);
      // El relayer del SDK habla el protocolo { func, auth } con el patrocinador por omisión.
      assert.equal(calls[0].url, p.DEFAULT_SPONSOR_URL);
      assert.equal(calls[0].init.method, "POST");
      const body = JSON.parse(String(calls[0].init.body));
      assert.equal(typeof body.func, "string");
      assert.deepEqual(body.auth, []);
    });

    it("el relayer no respondió a tiempo (AbortError) da timeout", async () => {
      const { p, kit } = await kitThatSends();
      const r = await withFetch(
        async () => {
          throw new DOMException("This operation was aborted", "AbortError");
        },
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.equal(r.code, "timeout");
      assert.match(r.message, /Relayer request timed out/);
    });

    it("un 504 o 500 del patrocinador sin hash da timeout; 503 sponsor_unavailable, 429 y 4xx dan failed", async () => {
      const cases: Array<[() => Response, string]> = [
        [() => new Response("<html>Gateway Timeout</html>", { status: 504 }), "timeout"],
        [() => new Response("", { status: 502 }), "timeout"],
        [() => sponsorError(500, "internal_error", "Error interno."), "timeout"],
        [() => sponsorError(503, "sponsor_unavailable", "El patrocinador no está configurado en este servidor."), "failed"],
        [() => sponsorError(503, "rpc_busy", "El RPC de Soroban está ocupado."), "failed"],
        [() => sponsorError(502, "sponsored_tx_rejected", "La red rechazó la transacción (txBadAuth)."), "failed"],
        [() => sponsorError(429, "sponsor_wallet_limit", "Esta wallet ya usó sus 20 transacciones patrocinadas de hoy."), "failed"],
        [() => sponsorError(422, "simulation_failed", "La simulación falló."), "failed"],
      ];
      for (const [response, code] of cases) {
        const { p, kit } = await kitThatSends();
        const r = await withFetch(async () => response(), () => codeOf(p, p.payXlm(kit, "GA…", "2.5")));
        assert.equal(r.code, code, (await response().text()).slice(0, 80));
        assert.equal(r.hash, undefined);
      }
      // El motivo del patrocinador llega al mensaje.
      const { p, kit } = await kitThatSends();
      const limit = await withFetch(
        async () => sponsorError(429, "sponsor_wallet_limit", "Esta wallet ya usó sus 20 transacciones patrocinadas de hoy."),
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.match(limit.message, /20 transacciones patrocinadas/);
    });

    it("patrocinador aceptó (pending) y el kit dejó de sondear: unconfirmed con el hash", async () => {
      const { p, kit } = await kitThatSends({ poll: async () => ({ status: "NOT_FOUND" }) });
      const r = await withFetch(
        async () => json(200, { success: true, hash: HASH, status: "pending" }),
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.equal(r.code, "unconfirmed");
      assert.equal(r.hash, HASH);
      assert.match(r.message, new RegExp(`consulta ${HASH}`));
    });

    it("patrocinador aceptó y el RPC se cayó al sondear (el kit lo reporta como fallo de firma, sin hash): unconfirmed con el hash del relayer", async () => {
      const { p, kit } = await kitThatSends({
        poll: async () => {
          throw new TypeError("fetch failed");
        },
      });
      const r = await withFetch(
        async () => json(200, { success: true, hash: HASH, status: "pending" }),
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.equal(r.code, "unconfirmed");
      assert.equal(r.hash, HASH);
    });

    it("patrocinador aceptó y la transacción falló on-chain: failed con el hash (no movió fondos)", async () => {
      const { p, kit } = await kitThatSends({ poll: async () => ({ status: "FAILED" }) });
      const r = await withFetch(
        async () => json(200, { success: true, hash: HASH, status: "pending" }),
        () => codeOf(p, p.payXlm(kit, "GA…", "2.5")),
      );
      assert.equal(r.code, "failed");
      assert.equal(r.hash, HASH);
    });

    it("éxito: devuelve el hash", async () => {
      const { p, kit } = await kitThatSends();
      const r = await withFetch(async () => json(200, { success: true, hash: HASH, status: "confirmed" }), () => p.payXlm(kit, "GA…", "2.5"));
      assert.deepEqual(r, { hash: HASH });
    });

    it("auditoría clientes-2: relayer propio (objeto con send) para cuando el patrocinador cae; su respuesta decide el código", async () => {
      const sent: Array<[string, string[]]> = [];
      let reply: () => Promise<unknown> = async () => ({ success: true, hash: HASH, status: "confirmed" });
      const relayer = {
        send: async (func: string, auth: string[]) => {
          sent.push([func, auth]);
          return reply();
        },
      };
      const { p, kit } = await kitThatSends({ relayer });
      // No toca la red: el kit usa el relayer propio.
      const r = await withFetch(
        async () => assert.fail("no debe llamar al patrocinador"),
        () => p.payXlm(kit, "GA…", "2.5"),
      );
      assert.deepEqual(r, { hash: HASH });
      assert.equal(sent.length, 1);
      assert.equal(typeof sent[0][0], "string");

      const cases: Array<[() => Promise<unknown>, string, string | undefined]> = [
        [async () => ({ success: false, error: "La cuenta de comisiones no tiene XLM" }), "failed", undefined],
        [async () => ({ success: false, error: "Relayer request timed out", errorCode: "TIMEOUT" }), "timeout", undefined],
        [async () => ({ success: false, error: "no se confirmó", hash: HASH }), "unconfirmed", HASH],
        [
          async () => {
            throw new Error("socket hang up");
          },
          "timeout",
          undefined,
        ],
      ];
      for (const [behaviour, code, hash] of cases) {
        reply = behaviour;
        const e = await codeOf(p, p.payXlm(kit, "GA…", "2.5"));
        assert.equal(e.code, code);
        assert.equal(e.hash, hash);
      }
    });

    it("relayer propio: valida la forma y no se combina con sponsorUrl", async () => {
      const p = await load();
      const storage = await memory();
      assert.throws(() => p.createMongliPasskeyKit({ appName: "A", storage, relayer: {} as never }), /relayer.*send/);
      assert.throws(() => p.createMongliPasskeyKit({ appName: "A", storage, relayer: null as never }), /relayer.*send/);
      assert.throws(
        () => p.createMongliPasskeyKit({ appName: "A", storage, relayer: { send: async () => ({ success: true }) }, sponsorUrl: "https://x" }),
        /relayer o sponsorUrl/,
      );
    });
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
