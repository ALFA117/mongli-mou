/* Prueba de punta a punta REAL en testnet del botón «Reclamar con Freighter» de /reclamar/{id}.

   Qué es real: el servidor local, los saldos (POST /api/v1/claims), la página en un navegador de verdad, el paquete
   @stellar/freighter-api, Friendbot, Horizon y las transacciones.
   Qué está SIMULADO: la extensión. Este guion contesta sus mensajes (los mismos nombres que usa la extensión 5.55.0) y
   firma con una cuenta desechable creada en cada corrida; la llave se queda en Node y nunca entra a la página. No
   prueba las ventanas de la extensión real.

   No corre con las demás pruebas (no termina en .test.ts): gasta XLM y USDC de prueba y necesita un navegador.
     pnpm exec next dev -p 3061        # con MONGLI_TESTNET_SECRET en .env.local
     NAVEGADOR="/ruta/a/chrome" pnpm exec tsx tests/reclamar-freighter.e2e.ts
   Variables: MONGLI_BASE_URL (solo localhost), NAVEGADOR (Chrome, Brave o Chromium) y CAPTURAS (carpeta para PNG). */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Account, Keypair, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { EMISOR_USDC, HORIZON_TESTNET, PASSPHRASE_TESTNET } from "../src/lib/reclamar/logica";

const BASE = process.env.MONGLI_BASE_URL ?? "http://localhost:3061";
assert.match(BASE, /^http:\/\/(localhost|127\.0\.0\.1):\d+$/, "Esta prueba solo corre contra un servidor local");
const NAVEGADOR = process.env.NAVEGADOR ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CAPTURAS = process.env.CAPTURAS;
const MAINNET = "Public Global Stellar Network ; September 2015";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta<T>(que: string, fn: () => Promise<T | false | null | undefined>, ms = 60_000): Promise<T> {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > fin) throw new Error(`Se acabó el tiempo esperando: ${que}`);
    await espera(250);
  }
}
const horizon = async (ruta: string) => {
  const r = await fetch(`${HORIZON_TESTNET}${ruta}`);
  return r.ok ? await r.json() : null;
};

/* ------------------------------------ API local ------------------------------------ */

let sk = "";
async function crearSaldo(destination: string, asset: "XLM" | "USDC", amount: string): Promise<{ id: string; balanceId: string }> {
  if (!sk) {
    const k = await (await fetch(`${BASE}/api/v1/keys`, { method: "POST" })).json();
    assert.ok(k.secretKey, "El servidor local no dio llave de prueba");
    sk = k.secretKey;
  }
  const r = await fetch(`${BASE}/api/v1/claims`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sk}`, "Idempotency-Key": randomUUID(), "Content-Type": "application/json" },
    body: JSON.stringify({ destination, asset, amount, expiresInDays: 1 }),
  });
  const c = await r.json();
  assert.ok(r.ok, `POST /claims ${r.status} ${c?.error?.code}`);
  return { id: c.id, balanceId: c.balanceId };
}

/* --------------------------------- Navegador (CDP) --------------------------------- */

type Mensaje = { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { message: string }; sessionId?: string };

class Cdp {
  private n = 0;
  private pend = new Map<number, { si: (v: never) => void; no: (e: Error) => void }>();
  oyentes: ((m: Mensaje) => void)[] = [];
  constructor(private ws: WebSocket) {
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data)) as Mensaje;
      if (m.id !== undefined) {
        const p = this.pend.get(m.id);
        this.pend.delete(m.id);
        if (m.error) p?.no(new Error(m.error.message));
        else p?.si(m.result as never);
      } else for (const o of this.oyentes) o(m);
    });
  }
  enviar<T = unknown>(method: string, params: object = {}, sessionId?: string): Promise<T> {
    const id = ++this.n;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise<T>((si, no) => this.pend.set(id, { si: si as (v: never) => void, no }));
  }
}

/** La extensión simulada: lo que contesta a cada mensaje del paquete oficial. */
type Extension = { instalada: boolean; red: string; llave: Keypair; rechaza: boolean; firmas: number; /** Tarda en contestar la firma hasta que se llame a `soltar`. */ tarda?: Promise<void> };

class Pagina {
  consola: string[] = [];
  scripts: string[] = [];
  perderRespuesta = false;
  perdidas = 0;
  /** Desde que es true, el servidor local deja de contestar esta página; `pedidas` cuenta lo que se le pidió desde entonces. */
  sinServidor = false;
  pedidas: string[] = [];
  private constructor(
    private cdp: Cdp,
    private s: string,
    private target: string,
    readonly ext: Extension,
  ) {}

  static async abrir(cdp: Cdp, url: string, ext: Extension, ancho = 1280): Promise<Pagina> {
    const { targetId } = await cdp.enviar<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.enviar<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    const p = new Pagina(cdp, sessionId, targetId, ext);
    cdp.oyentes.push((m) => m.sessionId === sessionId && void p.evento(m));
    for (const d of ["Page", "Runtime", "Log", "Network"]) await p.cmd(`${d}.enable`);
    await p.cmd("Emulation.setDeviceMetricsOverride", { width: ancho, height: 900, deviceScaleFactor: 1, mobile: false });
    // Los envíos a Horizon se pausan cuando YA hay respuesta: así se puede perder sin impedir que la transacción entre.
    // Las lecturas de la propia página pasan por aquí para poder cortarlas después de reclamar.
    await p.cmd("Fetch.enable", {
      patterns: [
        { urlPattern: `${HORIZON_TESTNET}/transactions`, requestStage: "Response" },
        { urlPattern: `${BASE}/*reclamar/clm_*`, requestStage: "Request" },
      ],
    });
    await p.cmd("Runtime.addBinding", { name: "__extension" });
    await p.cmd("Page.addScriptToEvaluateOnNewDocument", {
      source: `addEventListener("message", (e) => {
        if (e.source === window && e.data?.source === "FREIGHTER_EXTERNAL_MSG_REQUEST") window.__extension(JSON.stringify(e.data));
      });`,
    });
    await p.cmd("Page.navigate", { url });
    await hasta("la página hidratada", () => p.js<boolean>(`!!document.querySelector("#como-title") && Object.keys(document.querySelector("#como-title ~ div button") ?? {}).some((k) => k.startsWith("__react"))`), 90_000);
    return p;
  }

  private cmd<T = unknown>(m: string, p: object = {}) {
    return this.cdp.enviar<T>(m, p, this.s);
  }

  private async evento(m: Mensaje) {
    const p = (m.params ?? {}) as Record<string, never>;
    if (m.method === "Runtime.bindingCalled" && p["name"] === "__extension") return this.contestar(JSON.parse(p["payload"]));
    if (m.method === "Runtime.exceptionThrown") this.consola.push(`excepción: ${JSON.stringify(p["exceptionDetails"]).slice(0, 300)}`);
    if (m.method === "Runtime.consoleAPICalled" && p["type"] === "error") this.consola.push(`console.error: ${JSON.stringify(p["args"]).slice(0, 300)}`);
    if (m.method === "Log.entryAdded") {
      const e = p["entry"] as { level: string; text: string; url?: string };
      if (e.level === "error") this.consola.push(`${e.text} ${e.url ?? ""}`);
    }
    if (m.method === "Network.responseReceived" && p["type"] === "Script") this.scripts.push((p["response"] as { url: string }).url);
    if (m.method === "Fetch.requestPaused") {
      const requestId = p["requestId"];
      const { url } = p["request"] as { url: string };
      if (this.sinServidor && url.startsWith(BASE)) {
        this.pedidas.push(url);
        await this.cmd("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" });
      } else if (this.perderRespuesta && (p["request"] as { method: string }).method === "POST") {
        this.perderRespuesta = false;
        this.perdidas++;
        await this.cmd("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" });
      } else await this.cmd("Fetch.continueRequest", { requestId });
    }
  }

  private async contestar(q: { messageId: number; type: string; transactionXdr?: string; networkPassphrase?: string; accountToSign?: string }) {
    const { ext } = this;
    if (!ext.instalada) return; // sin extensión nadie contesta
    let res: object = {};
    if (q.type === "REQUEST_CONNECTION_STATUS") res = { isConnected: true };
    else if (q.type === "REQUEST_NETWORK_DETAILS")
      res = { networkDetails: { network: ext.red === MAINNET ? "PUBLIC" : "TESTNET", networkName: "", networkUrl: "", networkPassphrase: ext.red } };
    else if (q.type === "REQUEST_ACCESS") res = { publicKey: ext.llave.publicKey() };
    else if (q.type === "SUBMIT_TRANSACTION") {
      ext.firmas++;
      if (ext.tarda) await ext.tarda;
      if (ext.rechaza) res = { apiError: { code: -4, message: "The user rejected this request." }, error: "The user rejected this request." };
      else {
        assert.equal(q.networkPassphrase, PASSPHRASE_TESTNET);
        assert.equal(q.accountToSign, ext.llave.publicKey());
        const t = TransactionBuilder.fromXdr(q.transactionXdr!, PASSPHRASE_TESTNET) as Transaction;
        t.sign(ext.llave);
        res = { signedTransaction: t.toXdr(), signerAddress: ext.llave.publicKey() };
      }
    }
    // «messagedId» está así, con la errata, en el protocolo de la extensión.
    await this.js(`window.postMessage(${JSON.stringify({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: q.messageId, ...res })}, location.origin)`);
  }

  async js<T>(expression: string): Promise<T> {
    const r = await this.cmd<{ result: { value: T }; exceptionDetails?: { text: string } }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  }
  /** Texto de la tarjeta de reclamar. */
  texto = () => this.js<string>(`document.querySelector("#como-title").closest("section").innerText`);
  async pulsar(texto: string) {
    const r = await this.js<{ x: number; y: number; encima: boolean } | null>(`(async () => {
      const b = [...document.querySelectorAll("#como-title ~ div button")].find((b) => b.innerText.trim() === ${JSON.stringify(texto)});
      if (!b) return null;
      // «instant»: el sitio usa scroll-behavior: smooth y las coordenadas saldrían de medio desplazamiento.
      b.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise((r) => setTimeout(r, 300));
      const c = b.getBoundingClientRect();
      const x = c.x + c.width / 2, y = c.y + c.height / 2;
      return { x, y, encima: b.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert.ok(r, `No está el botón «${texto}». En pantalla:\n${await this.texto()}`);
    assert.ok(r.encima, `Algo tapa el botón «${texto}»`);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await this.cmd("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  }
  async ve(texto: string, ms?: number) {
    try {
      await hasta(`«${texto}»`, async () => (await this.texto()).includes(texto), ms);
    } catch (e) {
      throw new Error(`${(e as Error).message}\nEn pantalla:\n${await this.texto()}\nConsola: ${this.consola.join("\n")}`);
    }
  }
  async captura(nombre: string) {
    if (!CAPTURAS) return;
    const { data } = await this.cmd<{ data: string }>("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(join(CAPTURAS, `${nombre}.png`), Buffer.from(data, "base64"));
  }
  /** Errores de consola (incluidos los de la CSP), salvo el 404 con que Horizon dice que una cuenta o un saldo no existe. */
  errores = () => this.consola.filter((x) => !(x.includes("status of 404") && x.includes(`${HORIZON_TESTNET}/`)));
  /** El hash que enseña el resultado. */
  hash = () => this.js<string>(`document.querySelector("#como-title").closest("section").innerText.match(/\\b[0-9a-f]{64}\\b/)?.[0] ?? ""`);
  desborde = () => this.js<number>(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  cerrar = () => this.cdp.enviar("Target.closeTarget", { targetId: this.target });
}

/* -------------------------------------- Casos -------------------------------------- */

async function operaciones(hash: string): Promise<string[]> {
  const tx = await hasta(`la transacción ${hash.slice(0, 8)} en Horizon`, () => horizon(`/transactions/${hash}`));
  assert.equal(tx.successful, true);
  const ops = await horizon(`/transactions/${hash}/operations`);
  return ops._embedded.records.map((o: { type: string }) => o.type);
}

const bien = (t: string) => console.log(`  ok  ${t}`);

async function main() {
  const perfil = mkdtempSync(join(tmpdir(), "mongli-e2e-"));
  const nav = spawn(NAVEGADOR, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${perfil}`, "--no-first-run", "--no-default-browser-check", "about:blank"], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  try {
    const ws = await new Promise<string>((si, no) => {
      let s = "";
      nav.stderr.on("data", (d) => {
        s += d;
        const m = /ws:\/\/\S+/.exec(s);
        if (m) si(m[0]);
      });
      nav.on("error", no);
      setTimeout(() => no(new Error("El navegador no abrió")), 30_000);
    });
    const socket = new WebSocket(ws);
    await new Promise((si, no) => (socket.addEventListener("open", si), socket.addEventListener("error", no)));
    const cdp = new Cdp(socket);

    const yo = Keypair.random();
    const ext = (mas: Partial<Extension> = {}): Extension => ({ instalada: true, red: PASSPHRASE_TESTNET, llave: yo, rechaza: false, firmas: 0, ...mas });
    console.log(`Cuenta desechable: ${yo.publicKey()}`);

    console.log("1. XLM a una cuenta sin fondear (español)");
    const a = await crearSaldo(yo.publicKey(), "XLM", "2.00");
    let p = await Pagina.abrir(cdp, `${BASE}/es/reclamar/${a.id}`, ext());
    await p.captura("1-inicio");
    const antes = new Set(p.scripts);
    await p.pulsar("Reclamar con Freighter");
    await p.ve("Tu cuenta todavía no existe en testnet");
    assert.equal(p.ext.firmas, 0);
    const nuevos = p.scripts.filter((s) => !antes.has(s));
    assert.ok(nuevos.length > 0, "El código de Freighter y del SDK debía bajarse al pulsar");
    bien(`avisa que falta fondear, sin pedir firma; el código se bajó al pulsar (${nuevos.length} archivos)`);
    await p.captura("1-sin-fondear");
    await p.pulsar("Fondear con XLM de prueba y reclamar");
    p.sinServidor = true; // desde aquí, volver a leer la página fallaría
    await p.ve("El saldo de prueba ya está en tu cuenta", 90_000);
    const h1 = await p.hash();
    assert.deepEqual(await operaciones(h1), ["claim_claimable_balance"]);
    assert.equal(await horizon(`/claimable_balances/${a.balanceId}`), null);
    assert.equal(await p.js(`document.activeElement?.textContent?.trim()`), "Reclamado");
    bien(`fondeó, firmó y reclamó: ${h1}; el foco quedó en el resultado`);
    await hasta("la tarjeta del saldo en «Reclamado»", () => p.js<boolean>(`document.querySelector("#saldo-title + p").innerText.trim() === "Reclamado"`), 5_000);
    // Regresión: a los 6 s la página se volvía a leer y, si esa lectura fallaba, el aviso de error borraba el éxito y su hash.
    await espera(10_000);
    assert.equal(await p.hash(), h1);
    assert.equal(await p.js(`document.activeElement?.textContent?.trim()`), "Reclamado");
    assert.equal(await p.js(`document.querySelector("#saldo-title + p").innerText.trim()`), "Reclamado");
    assert.deepEqual(p.pedidas, [], "Después de reclamar, la página no debe depender de otra lectura del servidor");
    bien("con el servidor sin contestar, la tarjeta dice «Reclamado» y el hash y el foco siguen en su lugar 10 s después");
    await p.captura("1-listo");
    assert.deepEqual(p.errores(), []);
    await p.cerrar();

    console.log("2. USDC sin trustline (inglés, 320 px), con los tropiezos antes");
    const b = await crearSaldo(yo.publicKey(), "USDC", "1.00");
    p = await Pagina.abrir(cdp, `${BASE}/reclamar/${b.id}`, ext({ instalada: false }), 320);
    await p.pulsar("Claim with Freighter");
    await p.ve("We couldn't find Freighter in this browser");
    assert.equal(await p.js(`document.querySelector("#como-title ~ div details").open`), true);
    assert.equal(await p.js(`document.querySelector('#como-title ~ div a[href="https://varialwallet.com/"]') !== null`), true);
    assert.ok((await p.desborde()) <= 0, "Hay desplazamiento horizontal a 320 px");
    await p.captura("2-sin-freighter-320");
    bien("sin extensión: enlace oficial y pasos a mano abiertos, sin desborde a 320 px");
    await p.cerrar();

    p = await Pagina.abrir(cdp, `${BASE}/reclamar/${b.id}`, ext({ red: MAINNET }), 320);
    await p.pulsar("Claim with Freighter");
    await p.ve("Freighter is on another network");
    p.ext.red = PASSPHRASE_TESTNET;
    p.ext.llave = Keypair.random();
    await p.pulsar("Try again");
    await p.ve("Freighter has another account active");
    assert.equal(p.ext.firmas, 0);
    bien("red equivocada y cuenta equivocada: no pide firma");
    p.ext.llave = yo;
    await p.pulsar("Try again");
    await p.ve("Your account doesn't accept test USDC yet");
    assert.equal(p.ext.firmas, 0);
    assert.ok((await p.desborde()) <= 0);
    await p.captura("2-trustline-320");
    p.ext.rechaza = true;
    await p.pulsar("Add USDC and claim");
    await p.ve("You cancelled in Freighter");
    assert.ok(await horizon(`/claimable_balances/${b.balanceId}`), "El saldo debía seguir ahí");
    bien("firma cancelada: el saldo sigue en la red");
    p.ext.rechaza = false;
    await p.pulsar("Try again");
    await p.ve("Your account doesn't accept test USDC yet");
    await p.pulsar("Add USDC and claim");
    await p.ve("The test balance is now in your testnet account", 90_000);
    const h2 = await p.hash();
    assert.deepEqual(await operaciones(h2), ["change_trust", "claim_claimable_balance"]);
    const cuenta = await horizon(`/accounts/${yo.publicKey()}`);
    const linea = cuenta.balances.find((x: { asset_code?: string; asset_issuer?: string }) => x.asset_code === "USDC" && x.asset_issuer === EMISOR_USDC);
    assert.equal(linea?.balance, "1.0000000");
    assert.ok((await p.desborde()) <= 0);
    await p.captura("2-listo-320");
    bien(`trustline y reclamo en una sola transacción: ${h2}; la cuenta tiene 1 USDC de prueba`);
    assert.deepEqual(p.errores(), []);
    await p.cerrar();

    console.log("3. Se pierde la respuesta de Horizon después de que la transacción entró");
    const c = await crearSaldo(yo.publicKey(), "XLM", "1.00");
    p = await Pagina.abrir(cdp, `${BASE}/es/reclamar/${c.id}`, ext());
    let soltar = () => {};
    p.ext.tarda = new Promise<void>((r) => (soltar = r));
    await p.pulsar("Reclamar con Freighter");
    await p.ve("Revisa la transacción en Freighter y fírmala.");
    await p.ve("¿No ves la ventana?", 20_000);
    await p.captura("3-esperando-firma");
    await p.pulsar("Dejar de esperar");
    assert.equal(await p.js(`document.activeElement?.innerText?.trim()`), "Reclamar con Freighter");
    soltar();
    p.ext.tarda = undefined;
    await espera(3_000);
    assert.equal(p.ext.firmas, 1);
    assert.ok(await horizon(`/claimable_balances/${c.balanceId}`), "Una firma tardía no debía enviarse");
    bien("aviso de lentitud y «Dejar de esperar»: la firma que llegó tarde no se envió");
    p.ext.firmas = 0;
    p.perderRespuesta = true;
    await p.pulsar("Reclamar con Freighter");
    await p.ve("El saldo de prueba ya está en tu cuenta", 90_000);
    assert.equal(p.perdidas, 1);
    assert.equal(p.ext.firmas, 1);
    const h3 = await p.hash();
    assert.deepEqual(await operaciones(h3), ["claim_claimable_balance"]);
    bien(`encontró la transacción por su hash sin firmar otra: ${h3}`);
    // La conexión perdida a propósito es el único error esperado aquí.
    assert.deepEqual(p.errores().filter((x) => !x.includes("ERR_CONNECTION_RESET")), []);
    await p.cerrar();

    console.log("4. Alguien ya lo reclamó desde otro lado con la página abierta");
    const d = await crearSaldo(yo.publicKey(), "XLM", "1.00");
    p = await Pagina.abrir(cdp, `${BASE}/es/reclamar/${d.id}`, ext());
    const { sequence } = await horizon(`/accounts/${yo.publicKey()}`);
    const t = new TransactionBuilder(new Account(yo.publicKey(), sequence), { fee: "10000", networkPassphrase: PASSPHRASE_TESTNET })
      .addOperation(Operation.claimClaimableBalance({ balanceId: d.balanceId }))
      .setTimeout(60)
      .build();
    t.sign(yo);
    const r = await fetch(`${HORIZON_TESTNET}/transactions`, { method: "POST", body: new URLSearchParams({ tx: t.toXdr() }) });
    assert.equal(r.status, 200);
    await p.pulsar("Reclamar con Freighter");
    await p.ve("Este saldo ya se reclamó");
    assert.equal(await p.hash(), Buffer.from(t.hash()).toString("hex"));
    assert.equal(p.ext.firmas, 0);
    await p.captura("4-ya-reclamado");
    bien("dice que ya se reclamó y con qué transacción, sin pedir firma");
    assert.deepEqual(p.errores(), []);
    await p.cerrar();
    console.log("Todo bien.");
  } finally {
    nav.kill();
    await new Promise((s) => (nav.exitCode !== null || nav.signalCode ? s(0) : nav.on("exit", s)));
    rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
