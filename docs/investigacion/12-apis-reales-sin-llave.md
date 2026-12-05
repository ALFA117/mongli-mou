# 12. APIs reales que Mongli.mou puede conectar ya (sin llave o con llave gratis)

> Fecha de las pruebas: 4 de diciembre de 2026 (las respuestas traen hora UTC del 5 de diciembre, ~00:50).
> Método: cada endpoint se probó con `curl` o con Node 26 desde la Mac. Las respuestas están **recortadas**, pero son reales.
> Proyecto: Next.js 16.5 con `cacheComponents: true` (ver `next.config.ts`). Esto cambia cómo se escriben los Route Handlers (sección 0).
>
> **Revisión 2 (4-dic-2026, ~01:00 UTC del 5-dic):** un segundo agente volvió a correr 30+ de los ejemplos con `curl` y Node 26.13.1. Todos los endpoints siguen respondiendo igual. Se corrigió el código de CLABE/RFC/CURP (fechas imposibles, RFC con guiones, excepciones del SAT, banco no identificado), un `cacheLife` que faltaba, un renglón roto en la tabla de bancos y detalles de formato. Ver "Revisión independiente" al final.
> Los números (ledger, comisiones, precios) son de ese momento y cambian cada segundo: úsalos como ejemplo de forma, no como valores fijos.

## Resumen en una tabla

| # | Servicio | ¿Llave? | ¿Funcionó hoy? | Para qué le sirve a Mongli.mou |
|---|---|---|---|---|
| a | Horizon mainnet `horizon.stellar.org` | No | Sí | Ledger en vivo, comisiones, cuentas, pagos, **cotización real XLM→USDC**, libro de órdenes |
| a | Horizon testnet `horizon-testnet.stellar.org` | No | Sí | Igual, en red de pruebas; enviar transacciones de la demo |
| b | Stellar RPC testnet `soroban-testnet.stellar.org` | No | Sí | `getHealth`, `getLatestLedger`, `getFeeStats`, `getNetwork` |
| b | RPC mainnet de terceros (`mainnet.sorobanrpc.com`, `soroban-rpc.mainnet.stellar.gateway.fm`, `rpc.lightsail.network`) | No | Sí | Lo mismo en mainnet. **La SDF no tiene RPC público de mainnet** |
| c | Friendbot `friendbot.stellar.org` | No | Sí | Crear y fondear cuentas testnet (10,000 XLM). Hicimos un pago real testnet |
| d | Stellar Expert API **testnet** | No | Sí | Datos de cuenta y tx testnet |
| d | Stellar Expert API **public** (mainnet) | **De pago (x402)** | 402 | Casi todo cobra 0.01 USDC por consulta. Solo búsqueda y directorio siguen gratis |
| e | Frankfurter v2 (incluye **FIX de Banxico**) | No | Sí | USD/MXN oficial sin token |
| e | open.er-api.com | No | Sí | USD/MXN diario (pide atribución) |
| e | Etherfuse `lookup/exchange_rate` | No | Sí | USD/MXN casi en tiempo real (5 fuentes) |
| e | exchangerate.host | **Sí** (ahora es de apilayer) | Error 101 | Ya no sirve sin llave |
| e | Banxico SIE | **Sí, token gratis** | 400 "Token inválido" sin token | FIX oficial directo de Banxico |
| f | Etherfuse `lookup/*` | No | Sí | Precio de CETES en MXN, tasa anual, tipo de cambio, comisiones |
| g | DNS MX (Node `dns/promises`, DoH de Cloudflare y Google) | No | Sí | Saber si un dominio de correo puede recibir correo |
| g | Lista `disposable-email-domains` (CC0) | No | Sí, 10,520 dominios | Bloquear correos desechables |
| h | CLABE / RFC / CURP | No (algoritmos locales) | Probados con casos | Validación instantánea sin proveedor |
| i | Catálogo de instituciones SPEI de Banxico (CEP) | No | Sí, 97 instituciones | Nombre del banco a partir de la CLABE |

---

## 0. Cómo se escriben estos Route Handlers en *este* Next.js 16

Lo leí en `node_modules/next/dist/docs/app/api-reference/file-conventions/route.md`, `.../route-segment-config/runtime.md` y `guides/migrating-to-cache-components.md`:

1. **No pongas `export const runtime = 'nodejs'`.** Con `cacheComponents: true` está prohibido; Cache Components ya usa Node por defecto. Además, el runtime Edge está **deprecado**.
2. **No uses `export const revalidate` ni `dynamic`.** Para cachear, mete la llamada externa en una función aparte con `'use cache'` y `cacheLife(...)`. La directiva no se puede poner en el `GET` mismo.
3. Si el handler lee `request.nextUrl.searchParams`, `headers()` o `cookies()`, se vuelve dinámico solo (se ejecuta en cada petición). Lo cacheado es la función auxiliar.
4. Perfiles de `cacheLife`: `seconds` (revalida cada 1 s, expira en 1 min), `minutes` (1 min / 1 h), `hours` (1 h / 1 día), `days` (1 día / 1 semana). También acepta un objeto `{ stale, revalidate, expire }` en segundos.
5. `RouteContext<'/ruta/[id]'>` es global para tipar `params` (que es una `Promise`).

Dependencia que falta en el proyecto: `pnpm add @stellar/stellar-sdk` (versión actual en npm: **17.5.0**, revisada hoy con `npm view`).

Estructura sugerida:

```
src/lib/stellar.ts        → clientes Horizon/RPC + cotizaciones
src/lib/fx.ts             → USD/MXN de 3 fuentes
src/lib/verificaciones.ts → CLABE, RFC, CURP, correo
src/lib/bancos-spei.ts    → catálogo de bancos
src/app/api/red/route.ts
src/app/api/cotizar/route.ts
src/app/api/fx/route.ts
src/app/api/testnet/cuenta/route.ts
src/app/api/testnet/pago/route.ts
src/app/api/verificar/[tipo]/route.ts
src/app/api/cetes/route.ts
```

---

## a) Stellar Horizon (mainnet y testnet)

**URLs:** `https://horizon.stellar.org` (mainnet) y `https://horizon-testnet.stellar.org` (testnet).
**Llave:** ninguna.
**Límites:** según la documentación oficial, el límite por defecto es **3,600 peticiones por hora por IP** (`PER_HOUR_RATE_LIMIT`). Al pasarlo responde 429. En las respuestas de hoy no vimos encabezados `X-Ratelimit-*`, así que no pude confirmar el límite exacto que usa la SDF ahora. La SDF también anunció que su Horizon solo guarda **1 año de historial**. Sobre una "deprecación" de Horizon encontré información que se contradice y ningún anuncio oficial con fecha de apagado. Recomendación: usar Horizon para la demo y planear la migración a RPC o a un proveedor.

### Último ledger

```bash
curl "https://horizon.stellar.org/ledgers?order=desc&limit=1"
```
Respuesta real (recortada):
```json
{"sequence":65829143,"closed_at":"2026-12-05T00:50:52Z","successful_transaction_count":289,
 "operation_count":690,"base_fee_in_stroops":100,"protocol_version":30}
```
Testnet, misma consulta: `{"sequence":6081642,"closed_at":"2026-12-05T00:50:58Z","successful_transaction_count":3,"base_fee_in_stroops":100,"protocol_version":30}`.

### fee_stats

```bash
curl https://horizon.stellar.org/fee_stats
```
```json
{"last_ledger":"65829143","last_ledger_base_fee":"100","ledger_capacity_usage":"1.06",
 "fee_charged":{"min":"100","mode":"100","p50":"3483","p90":"5674","p99":"24265","max":"1438585"},
 "max_fee":{"mode":"58005","p50":"18652","p90":"2250003"}}
```
Para leerlo: 100 stroops = 0.00001 XLM. Hoy la mediana cobrada fue 3,483 stroops (≈ 0.00035 XLM). Para pagos simples basta con ofrecer el p70–p90.

### Activo USDC de Circle y cuenta del emisor

```bash
curl "https://horizon.stellar.org/assets?asset_code=USDC&asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
curl "https://horizon.stellar.org/accounts/GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
```
```json
{"asset_code":"USDC","balances":{"authorized":"287812437.6688929"},
 "accounts":{"authorized":2619617},"num_liquidity_pools":910,
 "flags":{"auth_required":false,"auth_revocable":true,"auth_clawback_enabled":false},
 "_links":{"toml":{"href":"https://circle.com/.well-known/stellar.toml"}}}
{"id":"GA5ZSEJY…KZVN","home_domain":"circle.com","subentry_count":6}
```
Dato útil: el contrato Soroban (SAC) de este USDC en mainnet es `CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`. Lo calculé con `new Asset('USDC', emisor).contractId(Networks.PUBLIC)`.

### Pagos de una cuenta

```bash
curl "https://horizon.stellar.org/accounts/GA5ZSEJY…KZVN/payments?order=desc&limit=2"
```
```json
{"type":"payment","created_at":"2026-12-04T21:50:05Z",
 "transaction_hash":"b5f6a704…c07d","from":"GAFK7XFZ…C3WQ","to":"GA5ZSEJY…KZVN",
 "amount":"4388231.9000000","asset_code":"USDC"}
```

### Cotización real XLM → USDC (strict-send)

```bash
curl "https://horizon.stellar.org/paths/strict-send?source_asset_type=native&source_amount=100&destination_assets=USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"
```
Respuesta (resumida a monto origen, monto destino y ruta):
```
100.0000000 XLM -> 10.3556359 USDC  ruta: [PYUSD]
100.0000000 XLM -> 10.3532000 USDC  ruta: []  (directo)
```
Con 250 XLM, el código de la sección final devolvió `{ usdc: '25.7526371', ruta: ['yXLM'] }`.
La inversa (strict-receive, "¿cuántos XLM necesito para recibir 100 USDC?") dio `965.8849438 XLM -> 100 USDC`.
Revisión 2 (10 minutos después): 100 XLM → 10.2477075 USDC por `USDM → sUSD`, 10.2436978 por `EURMTL`, 10.2417403 por `yXLM` y 10.2416570 directo; strict-receive pidió 976.4978177 XLM por 100 USDC. Las rutas y montos cambian minuto a minuto.
**Ojo:** el mejor resultado no siempre viene primero. Hay que ordenar por `destination_amount` (el código de abajo ya lo hace).
La consulta inversa se escribe así:
```bash
curl "https://horizon.stellar.org/paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&destination_amount=100"
```

### Libro de órdenes XLM/USDC

```bash
curl "https://horizon.stellar.org/order_book?selling_asset_type=native&buying_asset_type=credit_alphanum4&buying_asset_code=USDC&buying_asset_issuer=GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN&limit=3"
```
```
bids [{"price":"0.1035320","amount":"198.7636618"}, {"price":"0.1034765","amount":"517.3825000"}, …]
asks [{"price":"0.1037860","amount":"57.1614463"},  {"price":"0.1037870","amount":"7800.0000000"}, …]
```
El precio está en USDC por XLM: hoy 1 XLM ≈ 0.1035–0.1038 USDC, con un *spread* de ~0.25 %.

### Código recomendado

```ts
// src/lib/stellar.ts
import { cacheLife } from "next/cache";

export const HORIZON = {
  mainnet: "https://horizon.stellar.org",
  testnet: "https://horizon-testnet.stellar.org",
} as const;
export const USDC_MAINNET = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

type Red = keyof typeof HORIZON;

async function horizon<T>(red: Red, ruta: string, params?: Record<string, string>): Promise<T> {
  const url = new URL(ruta, HORIZON[red]);
  for (const [k, v] of Object.entries(params ?? {})) url.searchParams.set(k, v);
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`Horizon ${red} ${r.status} en ${ruta}`);
  return r.json() as Promise<T>;
}

export async function estadoRed(red: Red) {
  "use cache";
  cacheLife("seconds");
  const [ledgers, fees] = await Promise.all([
    horizon<{ _embedded: { records: { sequence: number; closed_at: string; successful_transaction_count: number; protocol_version: number }[] } }>(
      red, "/ledgers", { order: "desc", limit: "1" }),
    horizon<{ last_ledger_base_fee: string; ledger_capacity_usage: string; fee_charged: Record<string, string> }>(red, "/fee_stats"),
  ]);
  const l = ledgers._embedded.records[0];
  return {
    red, ledger: l.sequence, cerradoEn: l.closed_at, txExitosas: l.successful_transaction_count,
    protocolo: l.protocol_version, comisionBase: Number(fees.last_ledger_base_fee),
    comisionP50: Number(fees.fee_charged.p50), comisionP90: Number(fees.fee_charged.p90),
    usoCapacidad: Number(fees.ledger_capacity_usage),
  };
}

/** Cotización real de mercado: cuánto USDC recibes por `xlm` XLM (mainnet). */
export async function cotizarXlmAUsdc(xlm: string) {
  "use cache";
  cacheLife({ stale: 10, revalidate: 10, expire: 60 });
  const j = await horizon<{ _embedded: { records: { destination_amount: string; path: { asset_code?: string }[] }[] } }>(
    "mainnet", "/paths/strict-send",
    { source_asset_type: "native", source_amount: xlm, destination_assets: `USDC:${USDC_MAINNET}` });
  const mejor = [...j._embedded.records].sort((a, b) => Number(b.destination_amount) - Number(a.destination_amount))[0];
  if (!mejor) return null;
  return {
    xlm, usdc: mejor.destination_amount,
    precio: Number(mejor.destination_amount) / Number(xlm),
    ruta: mejor.path.map((p) => p.asset_code ?? "XLM"),
  };
}

export async function libroXlmUsdc() {
  "use cache";
  cacheLife("seconds");
  const j = await horizon<{ bids: { price: string; amount: string }[]; asks: { price: string; amount: string }[] }>(
    "mainnet", "/order_book",
    { selling_asset_type: "native", buying_asset_type: "credit_alphanum4", buying_asset_code: "USDC", buying_asset_issuer: USDC_MAINNET, limit: "5" });
  const compra = Number(j.bids[0]?.price), venta = Number(j.asks[0]?.price);
  return { compra, venta, medio: (compra + venta) / 2, spreadPct: ((venta - compra) / venta) * 100, bids: j.bids, asks: j.asks };
}
```

```ts
// src/app/api/cotizar/route.ts   →  GET /api/cotizar?xlm=100
import type { NextRequest } from "next/server";
import { cotizarXlmAUsdc, libroXlmUsdc } from "@/lib/stellar";

export async function GET(req: NextRequest) {
  const xlm = req.nextUrl.searchParams.get("xlm") ?? "100";
  if (!/^\d{1,9}(\.\d{1,7})?$/.test(xlm) || Number(xlm) <= 0) {
    return Response.json({ error: "monto_invalido" }, { status: 400 });
  }
  try {
    const [cotizacion, libro] = await Promise.all([cotizarXlmAUsdc(xlm), libroXlmUsdc()]);
    return Response.json({ fuente: "horizon.stellar.org", red: "mainnet", cotizacion, libro: { compra: libro.compra, venta: libro.venta, spreadPct: libro.spreadPct } });
  } catch (e) {
    return Response.json({ error: "horizon_no_disponible", detalle: String(e) }, { status: 502 });
  }
}
```

```ts
// src/app/api/red/route.ts   →  GET /api/red?red=testnet
import type { NextRequest } from "next/server";
import { estadoRed } from "@/lib/stellar";
import { rpc } from "@/lib/rpc";

export async function GET(req: NextRequest) {
  const red = req.nextUrl.searchParams.get("red") === "mainnet" ? "mainnet" : "testnet";
  const [horizon, salud] = await Promise.allSettled([estadoRed(red), rpc(red, "getHealth")]);
  return Response.json({
    horizon: horizon.status === "fulfilled" ? horizon.value : { error: String(horizon.reason) },
    rpc: salud.status === "fulfilled" ? salud.value : { error: String(salud.reason) },
  });
}
```

---

## b) Stellar RPC (antes Soroban RPC)

**Testnet (SDF, oficial):** `https://soroban-testnet.stellar.org`. Sin llave.
**Mainnet:** la SDF **no** publica un RPC de mainnet gratuito. Estos tres públicos de terceros respondieron hoy sin llave:
`https://mainnet.sorobanrpc.com`, `https://soroban-rpc.mainnet.stellar.gateway.fm` y `https://rpc.lightsail.network`.
En la primera prueba los dos primeros devolvieron el mismo `id` de ledger; en la Revisión 2 coincidieron Gateway.fm y Lightsail (65829271) y sorobanrpc.com iba uno atrás (65829270). Que coincidan es normal si se consultan en el mismo segundo, así que **no** prueba que compartan backend. Ninguno de los tres tiene SLA: sirven para la demo, no para producción. La SDF no publica límites para el RPC de testnet.

Petición (JSON-RPC 2.0, siempre `POST`):
```bash
curl -X POST https://soroban-testnet.stellar.org -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}'
```
Respuestas reales:
```json
// testnet getHealth
{"result":{"status":"healthy","latestLedger":6081645,"oldestLedger":5960686,"ledgerRetentionWindow":120960}}
// testnet getLatestLedger
{"result":{"id":"0ad3340d…8dae","protocolVersion":30,"sequence":6081646,"closeTime":"1796431878","headerXdr":"AAAAHkj8…"}}
// testnet getFeeStats
{"result":{"sorobanInclusionFee":{"min":"100","mode":"100","p99":"200","transactionCount":"547","ledgerCount":50},"inclusionFee":{"min":"100","mode":"100",…}}}
// testnet getNetwork
{"result":{"friendbotUrl":"https://friendbot.stellar.org/","passphrase":"Test SDF Network ; September 2015","protocolVersion":30}}
// mainnet (mainnet.sorobanrpc.com) getHealth
{"result":{"status":"healthy","latestLedger":65829148,"ledgerRetentionWindow":120960}}
// mainnet getFeeStats
{"result":{"sorobanInclusionFee":{"mode":"200","p99":"200","transactionCount":"6066"},"inclusionFee":{"mode":"100","p80":"5674","p90":"5674"}}}
```
`ledgerRetentionWindow: 120960` equivale a unos 7 días de historial (un ledger cada ~5 s). Para historial más largo se usa Horizon o un indexador.

```ts
// src/lib/rpc.ts
import { cacheLife } from "next/cache";

const RPC = {
  testnet: ["https://soroban-testnet.stellar.org"],
  mainnet: ["https://mainnet.sorobanrpc.com", "https://rpc.lightsail.network"], // terceros, sin SLA
} as const;

type Metodo = "getHealth" | "getLatestLedger" | "getFeeStats" | "getNetwork";

export async function rpc(red: keyof typeof RPC, method: Metodo) {
  "use cache";
  cacheLife("seconds");
  let ultimoError: unknown;
  for (const url of RPC[red]) {                       // intenta el siguiente si uno falla
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method }),
        signal: AbortSignal.timeout(6000),
      });
      const j = await r.json();
      if (j.error) throw new Error(j.error.message);
      return { proveedor: new URL(url).host, ...j.result };
    } catch (e) { ultimoError = e; }
  }
  throw ultimoError;
}
```

---

## c) Friendbot + pago real en testnet (probado de punta a punta)

**URL:** `https://friendbot.stellar.org/?addr=<G...>` (GET). Sin llave. Da **10,000 XLM de prueba**.
Si la cuenta ya existe, hoy **no** falla: manda otro pago de 10,000 XLM (lo probé: HTTP 200, `"successful": true`).
Testnet se reinicia de vez en cuando y borra todas las cuentas, así que la demo debe poder recrearlas sola.

### Lo que pasó hoy (salida real de `node pago.mjs`, SDK 17.5.0, Node 26.13.1)

```
A GDBZ7326H5HOKCD6PHWHAOGBFDUWWGUGYV6DERBSRIIGWTTIRH4J4Z6G
B GBEG6WEJ6RC77MWZNKAZZXWYYLCC2TMMTWSMWIBJSH4BKUPUBYZORAEG
friendbot 200 bde88158848f96931a747f246dcdefb577ed634b1c3e7128d5c67f770e0d10c2
friendbot 200 920e13e64760e29b06073de91b117004d2f1c3317fd43a01727d4966250e88b0
saldo A [ 'native:10000.0000000' ]
pago ok true 26bf65f8fd7f154ee4f0c9d3d9c365e18777652519fc21027b073ce5792ba4ac ledger 6081653
saldo B [ 'native:10025.5000000' ]
pagos B [ { type: 'payment', amount: '25.5000000', from: 'GDBZ…4Z6G' },
          { type: 'create_account', amount: '10000.0000000', from: 'GAIH3ULL…ZNSR' } ]
```
Confirmación en Horizon: `{"successful":true,"ledger":6081653,"fee_charged":"100","memo":"mongli demo"}`.
Se puede ver en: `https://stellar.expert/explorer/testnet/tx/26bf65f8fd7f154ee4f0c9d3d9c365e18777652519fc21027b073ce5792ba4ac`.

### Código mínimo en JS que funcionó (copiado tal cual)

```js
import { Keypair, Horizon, TransactionBuilder, Networks, Operation, Asset, Memo, BASE_FEE } from "@stellar/stellar-sdk";

const server = new Horizon.Server("https://horizon-testnet.stellar.org");
const a = Keypair.random();
const b = Keypair.random();

for (const kp of [a, b]) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  console.log("friendbot", r.status, (await r.json()).hash);
}

const cuentaA = await server.loadAccount(a.publicKey());
const tx = new TransactionBuilder(cuentaA, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.payment({ destination: b.publicKey(), asset: Asset.native(), amount: "25.5" }))
  .addMemo(Memo.text("mongli demo"))
  .setTimeout(60)
  .build();
tx.sign(a);
const res = await server.submitTransaction(tx);
console.log("pago ok", res.successful, res.hash, "ledger", res.ledger);
```

Nota: en el SDK 17, `require('@stellar/stellar-sdk/package.json')` falla con `ERR_PACKAGE_PATH_NOT_EXPORTED` porque el paquete no exporta esa ruta. No afecta el uso normal.

### Route Handlers (solo testnet)

```ts
// src/app/api/testnet/cuenta/route.ts   →  POST /api/testnet/cuenta
// Crea una cuenta testnet nueva y la fondea. La secreta se regresa UNA vez para la demo; nunca en mainnet.
import { Keypair } from "@stellar/stellar-sdk";

export async function POST() {
  const kp = Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return Response.json({ error: "friendbot_fallo", status: r.status }, { status: 502 });
  const { hash } = (await r.json()) as { hash: string };
  return Response.json({
    red: "testnet",
    publica: kp.publicKey(),
    secreta: kp.secret(),            // solo demo testnet; en producción la llave vive en el passkey/smart wallet
    fondeo: { xlm: "10000", tx: hash, explorador: `https://stellar.expert/explorer/testnet/tx/${hash}` },
  });
}
```

```ts
// src/app/api/testnet/pago/route.ts   →  POST /api/testnet/pago  { "destino": "G...", "monto": "5" }
// Paga desde la cuenta "tesorería demo" (MONGLI_TESTNET_SECRET en Vercel, NUNCA una llave de mainnet).
import { Keypair, Horizon, TransactionBuilder, Networks, Operation, Asset, Memo, StrKey } from "@stellar/stellar-sdk";

const server = new Horizon.Server("https://horizon-testnet.stellar.org");

export async function POST(req: Request) {
  const secreta = process.env.MONGLI_TESTNET_SECRET;
  if (!secreta) return Response.json({ error: "sin_configurar" }, { status: 500 });

  const { destino, monto } = (await req.json()) as { destino?: string; monto?: string };
  if (!destino || !StrKey.isValidEd25519PublicKey(destino)) return Response.json({ error: "destino_invalido" }, { status: 400 });
  if (!monto || !/^\d{1,6}(\.\d{1,7})?$/.test(monto) || Number(monto) > 100) return Response.json({ error: "monto_invalido" }, { status: 400 });

  const origen = Keypair.fromSecret(secreta);
  const cuenta = await server.loadAccount(origen.publicKey());
  const fees = await server.feeStats();
  const tx = new TransactionBuilder(cuenta, { fee: fees.fee_charged.p70, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: destino, asset: Asset.native(), amount: monto }))
    .addMemo(Memo.text("mongli.mou demo"))
    .setTimeout(60)
    .build();
  tx.sign(origen);
  try {
    const res = await server.submitTransaction(tx);
    return Response.json({ ok: true, hash: res.hash, ledger: res.ledger, explorador: `https://stellar.expert/explorer/testnet/tx/${res.hash}` });
  } catch (e: any) {
    // Horizon devuelve los códigos en e.response.data.extras.result_codes (p. ej. op_no_destination si la cuenta no existe)
    return Response.json({ ok: false, codigos: e?.response?.data?.extras?.result_codes ?? String(e) }, { status: 400 });
  }
}
```
Ponle límites de uso (por IP o por sesión) para que nadie vacíe la tesorería de la demo. Friendbot la puede rellenar.

---

## d) Stellar Expert API

**Base:** `https://api.stellar.expert/explorer/{testnet|public}/…`

### Testnet: gratis, funciona

```bash
curl https://api.stellar.expert/explorer/testnet/account/GDBZ7326H5HOKCD6PHWHAOGBFDUWWGUGYV6DERBSRIIGWTTIRH4J4Z6G
```
```json
{"address":"GDBZ7326…4Z6G","created":1796431903,"creator":"GAIH3ULL…ZNSR","payments":2,"trades":0,
 "activity":{"yearly":"low","monthly":"low"},"assets":["XLM"]}
```
```bash
curl https://api.stellar.expert/explorer/testnet/tx/26bf65f8…a4ac
```
```json
{"id":"26120500740628480","hash":"26bf65f8…a4ac","ledger":6081653,"ts":1796431913,"protocol":30,"body":"AAAAAgAAAADDn+9e…","meta":"AAAABAAA…"}
```
`testnet/asset/XLM` también respondió (trae `price7d` con el precio de XLM en mainnet, de 0.1266 a 0.1102 USD en la semana).

### Public (mainnet): ahora es de pago con x402

`public/account/…`, `public/asset/…`, `public/tx/…` y `public/ledger/…` respondieron **HTTP 402**:
```json
{"error":"Payment Required. Payment required","status":402}
```
El encabezado `payment-required`, decodificado de base64, dice:
```json
{"x402Version":2,"resource":{"url":"https://api.stellar.expert/explorer/public/asset/XLM","description":"StellarExpert API"},
 "accepts":[{"scheme":"exact","network":"stellar:pubnet","amount":"100000",
   "asset":"CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
   "payTo":"GCCVHOHJ72ZG2NOXD5DUAEDL3JEITF5XLGBV5DAXC5KO34ZQO44DA24K","maxTimeoutSeconds":120,
   "extra":{"areFeesSponsored":true}}]}
```
Es decir: **0.01 USDC por consulta** (100000 unidades del contrato USDC de 7 decimales), pagado en mainnet con el protocolo x402. No encontré documentación pública de StellarExpert que lo explique; esto sale de la respuesta real.

**Lo que sigue gratis en mainnet** (probado):
- Búsqueda de activos: `GET /explorer/public/asset?search=USDC&limit=1` → `{"asset":"USDC-GA5Z…KZVN-1","trustlines":{"total":2618432,"funded":752018},"price":1.001091,"rating":{"average":9},"payments":127881894}`
- Directorio: `GET /explorer/directory/GA5ZSEJY…KZVN` → `{"name":"Centre","domain":"centre.io","tags":["anchor","issuer"]}`. Sirve para mostrar el nombre de cuentas conocidas.
- `GET /explorer/public/account?search=…` → 402 (de pago).

**Recomendación:** para datos de mainnet usa Horizon (gratis). Para el usuario, enlaza las **páginas web** del explorador, que son gratis: `https://stellar.expert/explorer/public/tx/<hash>`, `…/public/account/<G…>`, `…/testnet/tx/<hash>`.

```ts
// src/lib/explorador.ts
import { cacheLife } from "next/cache";

export const explorador = (red: "testnet" | "public", tipo: "tx" | "account" | "asset", id: string) =>
  `https://stellar.expert/explorer/${red}/${tipo}/${id}`;

export async function etiquetaDirectorio(cuenta: string) {
  "use cache";
  cacheLife("days"); // el directorio casi no cambia (antes estaba comentado y usaba el perfil por defecto)
  const r = await fetch(`https://api.stellar.expert/explorer/directory/${cuenta}`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) return null;
  const j = (await r.json()) as { name?: string; domain?: string; tags?: string[] };
  return j.name ? { nombre: j.name, dominio: j.domain, etiquetas: j.tags ?? [] } : null;
}
```

---

## e) Tipo de cambio USD/MXN gratis

| Fuente | URL de prueba | Respuesta real (4-dic-2026) | Llave | Límites y condiciones |
|---|---|---|---|---|
| **Frankfurter v2, proveedor BANXICO (FIX)** | `https://api.frankfurter.dev/v2/rates?base=USD&quotes=MXN&providers=BANXICO` | `[{"date":"2026-12-04","base":"USD","quote":"MXN","rate":19.7427}]` | No | Sin cuotas, solo un límite "anti abuso" no publicado y sin garantía de disponibilidad. Uso comercial permitido. Cache CDN de ~24 h (`max-age=85408`) |
| Frankfurter v2, mezcla de proveedores | `…/v2/rates?base=USD&quotes=MXN` | `rate: 19.7287` | No | Igual |
| Frankfurter v1 (ECB, deprecado pero vivo) | `https://api.frankfurter.dev/v1/latest?base=USD&symbols=MXN` (también `api.frankfurter.app/latest?from=USD&to=MXN`) | `{"date":"2026-12-04","rates":{"MXN":19.8037}}` | No | v1 sigue disponible "indefinidamente" |
| **Etherfuse** | `https://api.etherfuse.com/lookup/exchange_rate/usd_to_mxn?max_age=900` | `{"rate":"19.76953","sources":{…5 fuentes…},"updated_at":1796431960}` | No | La OpenAPI dice "Public. No API key required". Límites no publicados. Es el tipo de cambio más fresco (segundos) y es el de quien hará la rampa |
| open.er-api.com | `https://open.er-api.com/v6/latest/USD` | `"MXN": 19.7626`, `time_last_update_utc: "Sat, 05 Dec 2026 00:02:31 +0000"` | No | Se actualiza 1 vez al día. Limita la frecuencia (429 con bloqueo de 20 min); recomiendan pedir máx. 1 vez por hora. **Exige atribución** ("Rates By Exchange Rate API" con enlace) y prohíbe redistribuir los datos |
| fawazahmed0 currency-api (jsDelivr) | `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json` | `2026-12-04  19.71851361` | No | CDN. Es un respaldo; no revisé su metodología |
| exchangerate.host | `https://api.exchangerate.host/live?source=USD&currencies=MXN` | `{"success":false,"error":{"code":101,"type":"missing_access_key"}}` | **Sí** | Ya es de apilayer. `/latest` redirige a su documentación. **No sirve sin llave** |
| **Banxico SIE** (directo) | `https://www.banxico.org.mx/SieAPIRest/service/v1/series/SF43718/datos/oportuno` | Sin token: `{"error":{"mensaje":"Token inválido","detalle":"…Para obtener un token consultar la url adjunta."}}` | **Sí, gratis**, en `https://www.banxico.org.mx/SieAPIRest/service/v1/token` | Por token: datos oportunos **80/min y 40,000/día**; históricos **200 por 5 min y 10,000/día**. Si te pasas, se bloquea esa categoría hasta que termine la ventana o el día (hora CDMX). Se manda en el encabezado `Bmx-Token` |

`SF43718` es la serie del tipo de cambio FIX. Frankfurter declara que su proveedor `BANXICO` es `rate_type: "FIX"`, con `data_url` igual a la API SIE. Con eso Mongli.mou puede mostrar el **FIX oficial sin pedir token**. Si quieren depender directamente de Banxico, el token tarda unos minutos y es gratis.

**Comprobación cruzada con datos on-chain:** 100 USDC compran 1,650.39 CETES en el DEX de Stellar (strict-send, ver f). Cada CETES vale 1.195152 MXN, así que 100 USDC ≈ 1,972.47 MXN. Eso implica **19.72 MXN/USD**, que cuadra con las fuentes anteriores (19.74 a 19.80).

```ts
// src/lib/fx.ts
import { cacheLife } from "next/cache";

type Tasa = { fuente: string; tasa: number; fecha: string };

const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(6000) }).then((r) => {
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
});

export async function usdMxn() {
  "use cache";
  cacheLife("minutes");
  const res = await Promise.allSettled<Tasa>([
    get("https://api.etherfuse.com/lookup/exchange_rate/usd_to_mxn?max_age=900")
      .then((j: { rate: string; updated_at: number }) => ({ fuente: "etherfuse", tasa: Number(j.rate), fecha: new Date(j.updated_at * 1000).toISOString() })),
    get("https://api.frankfurter.dev/v2/rates?base=USD&quotes=MXN&providers=BANXICO")
      .then((j: { rate: number; date: string }[]) => ({ fuente: "banxico_fix", tasa: j[0].rate, fecha: j[0].date })),
    get("https://open.er-api.com/v6/latest/USD")
      .then((j: { rates: Record<string, number>; time_last_update_utc: string }) => ({ fuente: "open_er_api", tasa: j.rates.MXN, fecha: j.time_last_update_utc })),
  ]);
  const tasas = res.flatMap((r) => (r.status === "fulfilled" && Number.isFinite(r.value.tasa) ? [r.value] : []));
  if (!tasas.length) throw new Error("sin_fuentes_fx");
  const ordenadas = tasas.map((t) => t.tasa).sort((a, b) => a - b);
  return { mediana: ordenadas[Math.floor(ordenadas.length / 2)], tasas };
}
```
```ts
// src/app/api/fx/route.ts   →  GET /api/fx
import { usdMxn } from "@/lib/fx";

export async function GET() {
  try {
    return Response.json({ par: "USD/MXN", ...(await usdMxn()), atribucion: "Rates By Exchange Rate API (exchangerate-api.com)" });
  } catch {
    return Response.json({ error: "fx_no_disponible" }, { status: 502 });
  }
}
```
**Ojo con Frankfurter v2 (Revisión 2):** la primera llamada a `/v2/rates` se quedó sin respuesta 15 s (HTTP 000) en las dos URL; al repetir respondió en ~2 s con `cf-cache-status: HIT`. Cuando el CDN no tiene la respuesta en caché, puede tardar más que los 6 s del `timeout` de arriba. No rompe nada porque `Promise.allSettled` sigue con las otras fuentes, pero no la uses como fuente única.

Salida real de la función (probada con Node): `[{fuente:'banxico_fix',tasa:19.7427,fecha:'2026-12-04'}, {fuente:'etherfuse',tasa:19.76936,fecha:'2026-12-05T00:56:25.000Z'}, {fuente:'open_er_api',tasa:19.7626,…}]`.
Este `GET` no lee datos de la petición, así que con Cache Components se prerenderiza y luego se revalida según `cacheLife("minutes")`. Es lo que queremos.

---

## f) Etherfuse: endpoints públicos

Producción: `https://api.etherfuse.com`. Sandbox: `https://api.sand.etherfuse.com` (también responde `lookup/stablebonds` sin llave).
La OpenAPI pública (`https://api.etherfuse.com/openapi-v2.json`) marca estos endpoints sin seguridad (`security: [{}]`):

| Endpoint | Probado | Qué trae |
|---|---|---|
| `GET /lookup/stablebonds` | 200 | 7 bonos con `tokenPriceDecimal`, `bondCurrency`, identificadores por cadena, `endOfLifeAt` |
| `GET /lookup/stablebond/{símbolo}` | 200 | Un bono |
| `GET /lookup/tokens/cost` y `/lookup/tokens/cost/{símbolo}` | 200 | Precio en moneda local y en USD, **tasa anual en puntos base**, tipo de cambio usado |
| `GET /lookup/exchange_rate` y `/lookup/exchange_rate/usd_to_{moneda}` | 200 | Tipo de cambio con 5 fuentes. Acepta `max_age` en segundos |
| `GET /lookup/fees` | 200 | Comisiones FX por volumen y comisiones dentro del mercado |
| `GET /lookup/restricted-countries`, `/lookup/country-codes` | 200 | Países restringidos para KYC/KYB |
| `GET /ramp/*` | **401** `{"error":"Authorization header not found"}` | Las rampas sí requieren llave (ver doc 05) |

Respuestas reales (recortadas):
```json
// /lookup/stablebond/CETES
{"name":"Etherfuse CETES","symbol":"CETES","bondCurrency":"MXN","tokenPriceDecimal":"1.195152",
 "netValueDecimal":"57040565.289924","purchaseOrderAmount":"32.748369","redeemOrderAmount":"5208.735749",
 "blockchains":[{"blockchain":"stellar","tokenIdentifier":"CETES-GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC","totalSupply":"34736150.9310587","decimals":7}, …],
 "endOfLifeAt":null}

// /lookup/tokens/cost/CETES  (Revisión 2: así viene de verdad la fecha, con nanosegundos y "+00:00")
{"token_symbol":"CETES","end_of_life_at":null,"token_kind":"bond","currency":"MXN","token_cost_in_fiat":"1.195154",
 "token_cost_in_usd":"0.060456","fiat_exchange_rate_with_usd":"19.76903","current_basis_points":534,
 "current_time":"2026-12-05T01:02:22.841739350+00:00","sources":{…5 fuentes…}}

// /lookup/exchange_rate/usd_to_mxn
{"rate":"19.76953","sources":{"7a5e931b-…":{"rate":"19.782","updated_at":1796431995},
 "8e1e2967-…":{"rate":"19.76906",…},"aba2c7ff-…":{"rate":"19.7669521075",…},"d2ce2919-…":{"rate":"19.766804",…}},"updated_at":1796431960}

// /lookup/fees  → la respuesta completa es { "fx": [ {currency, tiers} por moneda ], "withinMarket": [ {currency, fees:[{sourceKind, destinationKind, feeBps}]} ] }
// Este es el elemento de fx con currency = "MXN":
{"currency":"MXN","tiers":[{"minVolumeUsd":"0","maxVolumeUsd":"5000000","feeBps":20},{"…":"…","feeBps":15},{"feeBps":10},{"feeBps":8},{"minVolumeUsd":"100000000","maxVolumeUsd":null,"feeBps":5}]}
// withinMarket: fiat→stablebond 0 bps; stablebond→fiat 5 bps
```
- **¿Dan precio de CETES?** Sí: `tokenPriceDecimal` / `token_cost_in_fiat` en MXN (1.195152 hoy) y en USD (0.060456).
- **¿Dan rendimiento?** Sí: `current_basis_points: 534`. Según la OpenAPI es "the bond's annual rate in basis points", o sea **5.34 % anual** hoy.
- **¿Dan FX?** Sí: `lookup/exchange_rate`.
- Otros bonos el 4-dic-2026: CETES (MXN), USTRY (USD, 1.082571), TESOURO (BRL), GILTS (GBP), EUROB (EUR). **KTB y MEX** tienen `endOfLifeAt: 2026-11-16`: no mostrarlos.
- En el DEX de Stellar, 100 USDC → **1,650.3938498 CETES** (strict-send directo, emisor `GCRYUGD5…MYWC`, `home_domain: etherfuse.com`).
- Límites de uso: **no publicados**. Cachea 1 minuto como mínimo.

```ts
// src/app/api/cetes/route.ts   →  GET /api/cetes
import { cacheLife } from "next/cache";

async function cetes() {
  "use cache";
  cacheLife("minutes");
  const r = await fetch("https://api.etherfuse.com/lookup/tokens/cost/CETES", { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`etherfuse ${r.status}`);
  const j = (await r.json()) as {
    token_cost_in_fiat: string; token_cost_in_usd: string; fiat_exchange_rate_with_usd: string;
    current_basis_points: number; current_time: string; end_of_life_at: string | null;
  };
  return {
    precioMxn: Number(j.token_cost_in_fiat),
    precioUsd: Number(j.token_cost_in_usd),
    tasaAnualPct: j.current_basis_points / 100,
    usdMxn: Number(j.fiat_exchange_rate_with_usd),
    activoStellar: "CETES:GCRYUGD5NVARGXT56XEZI5CIFCQETYHAPQQTHO2O3IQZTHDH4LATMYWC", // verificar contra lookup/stablebonds, no codificar en producción
    al: new Date(j.current_time).toISOString(), // viene como "2026-12-05T01:02:22.841739350+00:00"; Date lo entiende (probado en Node 26)
    vigente: j.end_of_life_at === null,
  };
}

export async function GET() {
  try { return Response.json({ fuente: "api.etherfuse.com (público)", ...(await cetes()) }); }
  catch { return Response.json({ error: "etherfuse_no_disponible" }, { status: 502 }); }
}
```

---

## g) Validar correo sin proveedor

### 1) ¿El dominio recibe correo? (registros MX)

**Node (`node:dns/promises`, sin llave ni límites propios):** salida real:
```
gmail.com      [{"exchange":"alt1.gmail-smtp-in.l.google.com","priority":10}, {"exchange":"gmail-smtp-in.l.google.com","priority":5}]
outlook.com    [{"exchange":"outlook-com.olc.protection.outlook.com","priority":5}]
example.com    [{"exchange":"","priority":0}]        ← "null MX" (RFC 7505): el dominio declara que NO recibe correo
mailinator.com [{"exchange":"mail2.mailinator.com","priority":1}, …]   ← tiene MX, pero es desechable
dominio-que-no-existe-zz9.com  ERR ENOTFOUND
```
**DNS-over-HTTPS** (útil si algún día corre fuera de Node):
```bash
curl -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=gmail.com&type=MX"
# {"Status":0,"Answer":[{"name":"gmail.com","type":15,"TTL":1408,"data":"5 gmail-smtp-in.l.google.com."}, …]}
curl "https://dns.google/resolve?name=mongli-no-existe-xyz123.mx&type=MX"
# {"Status":3, …}   ← NXDOMAIN, el dominio no existe
curl -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=example.com&type=MX"
# {"Status":0,"Answer":[{"data":"0 ."}]}   ← null MX
```
No encontré límites publicados para el DoH JSON de Cloudflare o Google. Úsalo con caché.
Si un dominio no tiene MX pero sí registro A, el RFC 5321 permite entregar al A (Node responde `ENODATA`). Trátalo como "dudoso", no como "inválido".

### 2) ¿Es desechable?

Lista: `https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf`
- Hoy: **10,520 dominios** (uno por línea). Incluye mailinator.com, guerrillamail.com, yopmail.com, 10minutemail.com y temp-mail.org.
- Licencia **CC0 1.0** (dominio público). Último commit el 1-dic-2026 y ~5,800 estrellas.
- Recomendación: **copiarla al repo** (`src/data/desechables.txt`) y actualizarla con un cron o una GitHub Action semanal. Así no depende de GitHub en cada petición.

### 3) Lo que esto NO prueba

Que el buzón exista ni que sea de la persona. Para eso hace falta mandar un código (OTP) por correo con Resend, Postmark o SES. Esto solo filtra basura antes de gastar un envío.

```ts
// src/lib/verificaciones.ts (parte correo)
import { resolveMx } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import path from "node:path";

let desechables: Set<string> | null = null;
async function listaDesechables() {
  if (!desechables) {
    const txt = await readFile(path.join(process.cwd(), "src/data/desechables.txt"), "utf8");
    desechables = new Set(txt.split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean));
  }
  return desechables;
}

export async function verificarCorreo(correo: string) {
  const m = /^[^\s@]{1,64}@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(correo.trim());
  if (!m) return { ok: false, motivo: "formato" } as const;
  const dominio = m[1].toLowerCase();
  if ((await listaDesechables()).has(dominio)) return { ok: false, motivo: "desechable", dominio } as const;
  try {
    const mx = (await resolveMx(dominio)).filter((r) => r.exchange && r.exchange !== ".");
    if (!mx.length) return { ok: false, motivo: "dominio_no_recibe_correo", dominio } as const;   // null MX
    return { ok: true, dominio, servidor: mx.sort((a, b) => a.priority - b.priority)[0].exchange } as const;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENODATA") return { ok: true, dominio, dudoso: true, motivo: "sin_mx_usa_A" } as const;
    return { ok: false, motivo: code === "ENOTFOUND" ? "dominio_no_existe" : `dns_${code}`, dominio } as const;
  }
}
```
Salida real con la lista descargada hoy: `ana@gmail.com → ok`, `x@mailinator.com → desechable`, `y@example.com → sin MX (null MX)`, `z@dominio-que-no-existe-zz9.com → dns_ENOTFOUND`, `malo@ → formato`.

---

## h) CLABE, RFC y CURP: algoritmos con casos probados

Todo corre localmente: sin red, sin costo, en menos de 1 ms. **Advertencia:** que el dígito verificador cuadre **no** prueba que la cuenta, el RFC o la CURP existan ni que sean de esa persona. Para eso hacen falta el SAT, RENAPO o un proveedor de KYC (y para la CLABE, un depósito de centavos o la validación de titular del SPEI).

### CLABE (18 dígitos)

Estructura: **3 banco + 3 plaza + 11 cuenta + 1 dígito de control**. Banxico define la CLABE así (18 dígitos, banco, plaza, cuenta y control).
Algoritmo del dígito de control: pesos **3, 7, 1** cíclicos sobre los 17 primeros dígitos. Se suma el **último dígito** de cada producto y el control es `(10 − (suma mod 10)) mod 10`.
No encontré el texto oficial de Banxico con la fórmula. Coinciden Wikipedia, la ABM y bibliotecas abiertas, y los casos de abajo confirman que funciona.

Contexto de 2026: la **Circular 10/2026** de Banxico (DOF 17-jun-2026, cumplimiento al **14-dic-2026**) permite identificar la cuenta destino con los **10 dígitos del celular** asociado (cuentas nivel 2, 3 y 4), además de la CLABE y la tarjeta. La CLABE **no desaparece**. Fuente: Expansión, 6-sep-2026.

| Caso | Resultado del código |
|---|---|
| `002010077777777771` (ejemplo clásico de Banamex) | válida, banco 002 BANAMEX, plaza 010 |
| `032180000118359719` (ejemplo que circula en documentación pública; el 032 no está en la lista CEP de hoy) | válida, banco 032, `advertencia: "banco_no_identificado"` |
| `646180157000000004` (sintética, STP) | válida, banco 646 STP |
| `002010777777777770` (dígito de control 0, caso de la biblioteca `clabe-validator`) | válida, BANAMEX |
| `014027000005555558` (caso de `clabe-validator`) | válida, SANTANDER |
| `0020 1007 7777 7777 71` (con espacios) | válida, se limpian espacios y guiones |
| `000000000000000000` | el dígito **sí cuadra**; antes salía "válida" sin más. Ahora sale válida con `advertencia: "banco_no_identificado"` |
| `012180001234567897` | **inválida**, dígito esperado 9 |
| `012180001234567890` | **inválida**, dígito esperado 9 |
| `12345` | **inválida**, debe tener 18 dígitos |

Lo que este código **no** revisa: que la plaza (dígitos 4 a 6) exista. `clabe-validator` sí tiene un catálogo de plazas (por ejemplo, rechaza la plaza 539 de `002539016003269411`); aquí esa CLABE sale válida. No encontré un catálogo oficial de plazas publicado por Banxico, así que no lo agregamos.

### RFC (12 caracteres persona moral, 13 persona física)

Fuente: el documento del SAT obtenido vía INFOMEX (solicitud **0610100135506**), publicado por Solución Factible:
`solucionfactible.com/sfic/capitulos/timbrado/rfc-digito-verificador_en.jsp`, `rfc-clave-direfenciadora-homonimia.jsp`, `rfc-anexos.jsp`.

- **Dígito verificador (Anexo 3):** los valores son `0-9 → 0-9`, `A-N → 10-23`, `& → 24`, `O-Z → 25-36`, `espacio → 37`, `Ñ → 38`. A la persona moral se le antepone un espacio para tener 12 posiciones. La suma es `Σ valor × (13 − i)`. Con `r = suma mod 11`: si `r = 0` el dígito es `0`; si `11 − r = 10` es `A`; en otro caso es `11 − r`.
  - Ejemplo oficial: `GODE561231GR` da suma 1026, 1026 mod 11 = 3 y dígito **8**, o sea `GODE561231GR8`. Nuestro código da 8.
- **Homoclave (Anexos 1 y 2):** se convierte el nombre `APELLIDO1 APELLIDO2 NOMBRES` a pares de dígitos (Anexo 1), se antepone un 0 y se suma `int(par[i..i+1]) × dígito[i+1]`. De la suma se toman las 3 últimas cifras y se dividen entre 34: cociente y residuo dan los 2 caracteres del Anexo 2 (`123456789ABCDEFGHIJKLMNPQRSTUVWXYZ`).
  - Ejemplo oficial: "GOMEZ DIAZ EMMA" da suma 2535; 535 / 34 = 15 con residuo 25, o sea **GR**. Nuestro código da `GR`.
  - Solo sirve como **aproximación**. El SAT asigna la homoclave final y hay reglas de palabras excluidas y altisonantes (Anexos 4 a 6) que no implementamos. **No rechaces un RFC porque la homoclave no coincida.**
- Advertencia conocida (biblioteca `validate-rfc`): hay RFC reales que el SAT acepta aunque su dígito no cuadre. La biblioteca trae 5 en `src/validRfcs.json` (revisado hoy): `DAA020218JY1`, `EDG811007RB3`, `LIM0011098G0`, `LME060822IH5`, `NFS0103297H5`. El código de abajo los acepta. Aun así, si el dígito no cuadra en producción, **pide confirmación** en lugar de bloquear: puede haber más casos que nadie ha listado.
- Lo que **no** revisa: las palabras altisonantes (Anexo 4). El SAT y RENAPO las cambian (p. ej. "FETO" no se asigna), y `validate-rfc` / `validate-curp` rechazan esos RFC/CURP con `FORBIDDEN_WORD`. Si lo quieren, la lista está en `github.com/manuelmhtr/validate-curp/blob/main/src/forbiddenWords.json` (licencia MIT). Hoy `FETO930411792` sale válido con nuestro código.

| Caso | Resultado |
|---|---|
| `GODE561231GR8` (ejemplo SAT) | válido, persona física |
| `GODE561231GR9` | **inválido**, esperado 8 |
| `EKU9003173C9` (RFC de pruebas del SAT para CFDI) | válido, persona moral |
| `CACX7605101P8` (RFC de pruebas del SAT) | válido, persona física |
| `IIA040805DZ4` (RFC de pruebas del SAT) | válido, persona moral |
| `MHTR93041179A`, `RET130705MD5`, `Ñ&T130705MD6` (casos de `validate-rfc`) | válidos (dígito `A`, persona moral, y con `Ñ` y `&`) |
| `  mhtr-930411/79a  ` | válido como `MHTR93041179A`. **Antes fallaba** por los guiones y la diagonal |
| `LME060822IH5` (excepción del SAT) | válido. **Antes salía inválido** (esperado 3) |
| `XAXX010101000` / `XEXX010101000` | `tipo: "generico"` / `tipo: "extranjero"` (antes ambos salían "genérico") |
| `ABC991332AB1` | **inválido**, fecha (mes 13) |
| `GODE560231GR4` (31 de febrero, con dígito correcto) | **inválido**, fecha. **Antes pasaba** porque el regex aceptaba cualquier día 01–31 en cualquier mes |

### CURP (18 caracteres)

Estructura: 4 letras, fecha AAMMDD, sexo, 2 letras de estado (`NE` = nacido en el extranjero), 3 consonantes internas, posición 17 (dígito si nació antes de 2000, letra si nació en 2000 o después) y dígito verificador.
Dígito verificador: diccionario `0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ` (Ñ = 24), suma de `valor × (18 − i)` para i = 0..16 y dígito `(10 − suma mod 10) mod 10`.
**No encontré** la fórmula en el texto oficial del Instructivo Normativo de RENAPO (DOF 18-jun-2018, modificado el 18-oct-2021). El Acuerdo de 1996 solo dice que la posición 18 es un dígito verificador asignado por Gobernación. La fórmula viene de fuentes secundarias y bibliotecas abiertas y es la que usa todo el mercado, pero no está confirmada con un texto oficial.
Sexo `X`: el regex acepta `H`, `M` y `X` (RENAPO incorporó la opción no binaria). Confírmalo con RENAPO antes de depender de esto.

Casos (las CURP son **sintéticas**: calculé el dígito, no son de personas reales):

| Caso | Resultado |
|---|---|
| `GODE561231MDFMZM01` | válida, 1956-12-31, M, DF |
| `GODE561231MDFMZM02` | **inválida**, esperado 1 |
| `PERJ050715HJCRRNA2` | válida, 2005-07-15, H, JC |
| `PERJ050715HJCRRNA3` | **inválida**, esperado 2 |
| `GODE561231MZZMZM04` | **inválida**, formato (estado ZZ) |
| `MOTR930411HJCRMN03`, `SABC560626MDFLRN01` (casos de la biblioteca `validate-curp`) | válidas; coincide con el dígito que esa biblioteca calcula |
| `MOTR930411HNERMN03`, `GOXE760210HNENXR09` (nacidos en el extranjero, `NE`) | válidas |
| `motr930411hjcrmn03` | válida (se pasa a mayúsculas) |
| `MOTR930411HJCRMN06` | **inválida**, esperado 3 |
| `MOTR931311HJCRMN02` (mes 13) | **inválida**, fecha |
| `GODE560231MDFMZM03` (31 de febrero, con dígito correcto) | **inválida**, fecha. **Antes pasaba** y devolvía `nacimiento: "1956-02-31"` |

La CURP con `Ñ` (`MOTR930411HJCRMÑ03`) sale "formato inválido": es lo correcto, RENAPO usa `X` en lugar de `Ñ` en la CURP. Las palabras altisonantes (`FETO…`) tampoco se revisan aquí (ver RFC).

### Código (Revisión 2: probado con Node 26.13.1; todas las salidas de arriba salen de aquí)

```ts
// src/lib/verificaciones.ts (parte identidad)
import { BANCOS_SPEI } from "./bancos-spei";

/** true si AAAA-MM-DD existe en el calendario (rechaza 31 de febrero, 30 de febrero, etc.). */
function fechaExiste(anio: number, mes: number, dia: number): boolean {
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

// ---------- CLABE ----------
export function digitoClabe(primeros17: string): number {
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(primeros17[i]) * pesos[i % 3]) % 10;
  return (10 - (suma % 10)) % 10;
}

export function validarClabe(clabe: string) {
  const c = clabe.replace(/[\s-]/g, "");
  if (!/^\d{18}$/.test(c)) return { ok: false, motivo: "La CLABE debe tener 18 dígitos" } as const;
  const esperado = digitoClabe(c.slice(0, 17));
  if (esperado !== Number(c[17])) return { ok: false, motivo: `Dígito verificador incorrecto (esperado ${esperado})` } as const;
  const banco = c.slice(0, 3);
  const nombreBanco = BANCOS_SPEI[banco] ?? null;
  return {
    ok: true, banco, nombreBanco, plaza: c.slice(3, 6), cuenta: c.slice(6, 17),
    // "000000000000000000" cuadra el dígito pero no es de ningún banco: no lo rechazamos solo, pero hay que pedir confirmación.
    ...(nombreBanco ? {} : { advertencia: "banco_no_identificado" }),
  } as const;
}

// ---------- RFC ----------
const RFC_ANEXO3 = "0123456789ABCDEFGHIJKLMN&OPQRSTUVWXYZ Ñ"; // índice = valor
const RE_RFC = /^([A-ZÑ&]{3,4})(\d{2})(\d{2})(\d{2})([A-Z\d]{2})([A\d])$/;
// RFC reales cuyo dígito NO cuadra pero el SAT acepta (lista de la biblioteca validate-rfc, src/validRfcs.json, revisada el 4-dic-2026).
const RFC_EXCEPCIONES = new Set(["DAA020218JY1", "EDG811007RB3", "LIM0011098G0", "LME060822IH5", "NFS0103297H5"]);

export function digitoRfc(sinDigito: string): string {
  const base = sinDigito.length === 11 ? " " + sinDigito : sinDigito;
  let suma = 0;
  for (let i = 0; i < 12; i++) suma += Math.max(0, RFC_ANEXO3.indexOf(base[i])) * (13 - i);
  const r = suma % 11;
  if (r === 0) return "0";
  return 11 - r === 10 ? "A" : String(11 - r);
}

export function validarRfc(rfc: string) {
  const r = rfc.toUpperCase().replace(/[^A-Z0-9Ñ&]/g, ""); // quita espacios, guiones y diagonales: "gode-561231/gr8" → "GODE561231GR8"
  if (r === "XAXX010101000") return { ok: true, tipo: "generico", rfc: r } as const;
  if (r === "XEXX010101000") return { ok: true, tipo: "extranjero", rfc: r } as const;
  const m = RE_RFC.exec(r);
  if (!m) return { ok: false, motivo: "Formato inválido" } as const;
  // El RFC no trae siglo; 2000 es bisiesto, así que el 29 de febrero se acepta con cualquier AA divisible entre 4.
  if (!fechaExiste(2000 + Number(m[2]), Number(m[3]), Number(m[4]))) return { ok: false, motivo: "Fecha inválida" } as const;
  const tipo = m[1].length === 4 ? "fisica" : "moral";
  const esperado = digitoRfc(r.slice(0, -1));
  if (esperado !== r.at(-1) && !RFC_EXCEPCIONES.has(r)) {
    return { ok: false, motivo: `Dígito verificador incorrecto (esperado ${esperado})`, tipo } as const;
  }
  return { ok: true, tipo, rfc: r } as const;
}

const ANEXO1: Record<string, string> = {
  " ": "00", "0": "00", "1": "01", "2": "02", "3": "03", "4": "04", "5": "05", "6": "06", "7": "07", "8": "08", "9": "09",
  "&": "10", A: "11", B: "12", C: "13", D: "14", E: "15", F: "16", G: "17", H: "18", I: "19",
  J: "21", K: "22", L: "23", M: "24", N: "25", O: "26", P: "27", Q: "28", R: "29",
  S: "32", T: "33", U: "34", V: "35", W: "36", X: "37", Y: "38", Z: "39", "Ñ": "40",
};
const ANEXO2 = "123456789ABCDEFGHIJKLMNPQRSTUVWXYZ";

/** Aproximación de la homoclave. Entrada: "APELLIDO1 APELLIDO2 NOMBRES". Solo el SAT la asigna. */
export function homoclave(nombre: string): string {
  const limpio = nombre.toUpperCase()
    .normalize("NFD").replace(/[̀-̂̄-ͯ]/g, "") // quita acentos pero conserva la tilde de la Ñ (U+0303)
    .normalize("NFC").replace(/\s+/g, " ").trim();
  const cadena = "0" + [...limpio].map((ch) => ANEXO1[ch] ?? "00").join("");
  let suma = 0;
  for (let i = 0; i < cadena.length - 1; i++) suma += Number(cadena.slice(i, i + 2)) * Number(cadena[i + 1]);
  const n = suma % 1000;
  return ANEXO2[Math.floor(n / 34)] + ANEXO2[n % 34];
}

// ---------- CURP ----------
const CURP_DIC = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";
const ESTADOS = "AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE";
const RE_CURP = new RegExp(`^[A-Z][AEIOUX][A-Z]{2}(\\d{2})(\\d{2})(\\d{2})[HMX](${ESTADOS})[B-DF-HJ-NP-TV-Z]{3}([0-9A-Z])\\d$`);

export function digitoCurp(primeros17: string): number {
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += CURP_DIC.indexOf(primeros17[i]) * (18 - i);
  return (10 - (suma % 10)) % 10;
}

export function validarCurp(curp: string) {
  const c = curp.toUpperCase().replace(/[\s-]/g, "");
  const m = RE_CURP.exec(c);
  if (!m) return { ok: false, motivo: "Formato inválido" } as const;
  const anio = (/\d/.test(m[5]) ? 1900 : 2000) + Number(m[1]); // posición 17: dígito = antes de 2000, letra = 2000 o después
  if (!fechaExiste(anio, Number(m[2]), Number(m[3]))) return { ok: false, motivo: "Fecha inválida" } as const;
  const esperado = digitoCurp(c.slice(0, 17));
  if (esperado !== Number(c[17])) return { ok: false, motivo: `Dígito verificador incorrecto (esperado ${esperado})` } as const;
  return { ok: true, nacimiento: `${anio}-${m[2]}-${m[3]}`, sexo: c[10], estado: m[4] } as const;
}
```

```ts
// src/app/api/verificar/[tipo]/route.ts   →  POST /api/verificar/clabe  { "valor": "002010077777777771" }
import { validarClabe, validarRfc, validarCurp, verificarCorreo } from "@/lib/verificaciones";

const VALIDADORES = {
  clabe: async (v: string) => validarClabe(v),
  rfc: async (v: string) => validarRfc(v),
  curp: async (v: string) => validarCurp(v),
  correo: (v: string) => verificarCorreo(v),
} as const;

export async function POST(req: Request, ctx: RouteContext<"/api/verificar/[tipo]">) {
  const { tipo } = await ctx.params;
  const fn = VALIDADORES[tipo as keyof typeof VALIDADORES];
  if (!fn) return Response.json({ error: "tipo_no_soportado" }, { status: 404 });
  const { valor } = (await req.json().catch(() => ({}))) as { valor?: string };
  if (typeof valor !== "string" || valor.length > 254) return Response.json({ error: "valor_invalido" }, { status: 400 });
  const resultado = await fn(valor);
  return Response.json({ tipo, nivel: "formato_y_digito", ...resultado }); // "nivel" deja claro que no es verificación de identidad
}
```
Usa `POST` y no `GET` para no dejar RFC, CURP ni correos en URLs ni en logs de acceso.

---

## i) Catálogo de bancos SPEI (códigos de 3 dígitos de la CLABE)

**Fuente oficial:** Banxico, *Comprobante Electrónico de Pago, Servicio de Consulta por Lotes*, "Listado de instituciones financieras": `https://www.banxico.org.mx/cep-scl/listaInstituciones.do` (HTML público, sin llave). Hoy lista **97 instituciones**.
La clave de Banxico tiene 5 dígitos (`40012` BBVA, `90646` STP, `40638` NU, `2001` BANXICO). Los **3 últimos dígitos son el prefijo de la CLABE** (012, 646, 638, 001). En la lista de hoy no hay dos instituciones con los mismos 3 dígitos.
Banxico publica además PDFs separados de participantes directos e indirectos del SPEI (`banxico.org.mx/servicios/spei_-informacion-banco-mex.html`).
Notas: 901 CLS, 902 INDEVAL y 903 CoDi Valida no son bancos de cuentas de personas. Prefijos de bancos que ya no operan (p. ej. el 032 del ejemplo de abajo) no aparecen; muestra "banco no identificado" sin rechazar la CLABE.

| CLABE (3) | Nombre corto Banxico | Clave Banxico (5) |
|---|---|---|
| 001 | BANXICO | 2001 |
| 002 | BANAMEX | 40002 |
| 006 | BANCOMEXT | 37006 |
| 009 | BANOBRAS | 37009 |
| 012 | BBVA MEXICO | 40012 |
| 014 | SANTANDER | 40014 |
| 019 | BANJERCITO | 37019 |
| 021 | HSBC | 40021 |
| 030 | BAJIO | 40030 |
| 036 | INBURSA | 40036 |
| 042 | MIFEL | 40042 |
| 044 | SCOTIABANK | 40044 |
| 058 | BANREGIO | 40058 |
| 059 | INVEX | 40059 |
| 060 | BANSI | 40060 |
| 062 | AFIRME | 40062 |
| 072 | BANORTE | 40072 |
| 106 | BANK OF AMERICA | 40106 |
| 108 | MUFG | 40108 |
| 110 | JP MORGAN | 40110 |
| 112 | BMONEX | 40112 |
| 113 | VE POR MAS | 40113 |
| 124 | CITI MEXICO | 40124 |
| 127 | AZTECA | 40127 |
| 128 | KAPITAL | 40128 |
| 129 | BARCLAYS | 40129 |
| 130 | COMPARTAMOS | 40130 |
| 132 | MULTIVA BANCO | 40132 |
| 133 | ACTINVER | 40133 |
| 135 | NAFIN | 37135 |
| 136 | INTERCAM BANCO | 40136 |
| 137 | BANCOPPEL | 40137 |
| 138 | UALA | 40138 |
| 140 | CONSUBANCO | 40140 |
| 141 | VOLKSWAGEN | 40141 |
| 145 | BBASE | 40145 |
| 147 | BANKAOOL | 40147 |
| 148 | PAGATODO | 40148 |
| 150 | INMOBILIARIO | 40150 |
| 151 | DONDE | 40151 |
| 152 | BANCREA | 40152 |
| 154 | BANCO COVALTO | 40154 |
| 155 | ICBC | 40155 |
| 156 | SABADELL | 40156 |
| 157 | SHINHAN | 40157 |
| 158 | MIZUHO BANK | 40158 |
| 159 | BANK OF CHINA | 40159 |
| 160 | BANCO S3 | 40160 |
| 166 | BaBien | 37166 |
| 167 | HEY BANCO | 40167 |
| 168 | HIPOTECARIA FED | 37168 |
| 170 | REVOLUT BANK | 40170 |
| 600 | MONEXCB | 90600 |
| 601 | GBM | 90601 |
| 602 | MASARI | 90602 |
| 605 | VALUE | 90605 |
| 616 | FINAMEX | 90616 |
| 617 | VALMEX | 90617 |
| 620 | PROFUTURO | 90620 |
| 631 | TRF | 90631 |
| 634 | FINCOMUN | 90634 |
| 638 | NUBANK | 40638 |
| 646 | STP | 90646 |
| 652 | CREDICAPITAL | 90652 |
| 653 | KUSPIT | 90653 |
| 656 | UNAGRA | 90656 |
| 659 | ASP INTEGRA OPC | 90659 |
| 660 | Altor | 90660 |
| 661 | KLAR | 90661 |
| 670 | LIBERTAD | 90670 |
| 677 | CAJA POP MEXICA | 90677 |
| 680 | CRISTOBAL COLON | 90680 |
| 683 | CAJA TELEFONIST | 90683 |
| 684 | TRANSFER | 90684 |
| 685 | FONDO (FIRA) | 90685 |
| 688 | CREDICLUB | 90688 |
| 699 | FONDEADORA | 90699 |
| 703 | TESORED | 90703 |
| 706 | ARCUS FI | 90706 |
| 710 | NVIO | 90710 |
| 714 | PPBALANCEMX | 90714 |
| 715 | CASHI CUENTA | 90715 |
| 720 | MexPago | 90720 |
| 721 | albo | 90721 |
| 722 | Mercado Pago W | 90722 |
| 723 | Cuenca | 90723 |
| 725 | COOPDESARROLLO | 90725 |
| 727 | TRANSFER DIRECT | 90727 |
| 728 | SPIN BY OXXO | 90728 |
| 729 | Dep y Pag Dig | 90729 |
| 730 | Clip | 90730 |
| 732 | Peibo | 90732 |
| 734 | FINCO PAY | 90734 |
| 738 | FINTOC | 90738 |
| 901 | CLS | 90901 |
| 902 | INDEVAL | 90902 |
| 903 | CoDi Valida | 90903 |

Mapa listo para `src/lib/bancos-spei.ts` (generado del HTML de Banxico de hoy; vuelve a generarlo cada mes):

```ts
export const BANCOS_SPEI: Record<string, string> = {
  "001": "BANXICO", "002": "BANAMEX", "006": "BANCOMEXT", "009": "BANOBRAS", "012": "BBVA MEXICO",
  "014": "SANTANDER", "019": "BANJERCITO", "021": "HSBC", "030": "BAJIO", "036": "INBURSA", "042": "MIFEL",
  "044": "SCOTIABANK", "058": "BANREGIO", "059": "INVEX", "060": "BANSI", "062": "AFIRME", "072": "BANORTE",
  "106": "BANK OF AMERICA", "108": "MUFG", "110": "JP MORGAN", "112": "BMONEX", "113": "VE POR MAS",
  "124": "CITI MEXICO", "127": "AZTECA", "128": "KAPITAL", "129": "BARCLAYS", "130": "COMPARTAMOS",
  "132": "MULTIVA BANCO", "133": "ACTINVER", "135": "NAFIN", "136": "INTERCAM BANCO", "137": "BANCOPPEL",
  "138": "UALA", "140": "CONSUBANCO", "141": "VOLKSWAGEN", "145": "BBASE", "147": "BANKAOOL",
  "148": "PAGATODO", "150": "INMOBILIARIO", "151": "DONDE", "152": "BANCREA", "154": "BANCO COVALTO",
  "155": "ICBC", "156": "SABADELL", "157": "SHINHAN", "158": "MIZUHO BANK", "159": "BANK OF CHINA",
  "160": "BANCO S3", "166": "BaBien", "167": "HEY BANCO", "168": "HIPOTECARIA FED", "170": "REVOLUT BANK",
  "600": "MONEXCB", "601": "GBM", "602": "MASARI", "605": "VALUE", "616": "FINAMEX", "617": "VALMEX",
  "620": "PROFUTURO", "631": "TRF", "634": "FINCOMUN", "638": "NUBANK", "646": "STP", "652": "CREDICAPITAL",
  "653": "KUSPIT", "656": "UNAGRA", "659": "ASP INTEGRA OPC", "660": "Altor", "661": "KLAR",
  "670": "LIBERTAD", "677": "CAJA POP MEXICA", "680": "CRISTOBAL COLON", "683": "CAJA TELEFONIST",
  "684": "TRANSFER", "685": "FONDO (FIRA)", "688": "CREDICLUB", "699": "FONDEADORA", "703": "TESORED",
  "706": "ARCUS FI", "710": "NVIO", "714": "PPBALANCEMX", "715": "CASHI CUENTA", "720": "MexPago",
  "721": "albo", "722": "Mercado Pago W", "723": "Cuenca", "725": "COOPDESARROLLO", "727": "TRANSFER DIRECT",
  "728": "SPIN BY OXXO", "729": "Dep y Pag Dig", "730": "Clip", "732": "Peibo", "734": "FINCO PAY",
  "738": "FINTOC", "901": "CLS", "902": "INDEVAL", "903": "CoDi Valida",
};
```

Extra sin llave relacionado: **Banxico CEP** (`https://www.banxico.org.mx/cep/`, respondió 200) permite descargar el comprobante oficial de un SPEI con fecha, clave de rastreo, banco emisor y receptor, cuenta y monto. Sirve para que Mongli.mou **compruebe que un depósito SPEI sí ocurrió**. No lo probé con datos reales porque requiere una transferencia real. El servicio por lotes (`/cep-scl/`) existe para automatizarlo.

---

## Qué conectar primero (orden sugerido)

1. `/api/red` y `/api/cotizar` (Horizon y RPC): la portada muestra ledger en vivo, comisión real y precio XLM→USDC real.
2. `/api/fx` + `/api/cetes`: cotizador MXN↔USDC con FIX de Banxico, tasa de Etherfuse y rendimiento real de CETES (5.34 % hoy).
3. `/api/verificar/[tipo]`: CLABE (con nombre del banco), RFC, CURP y correo en la demo de KYC nivel 0.
4. `/api/testnet/cuenta` y `/api/testnet/pago`: el usuario crea una wallet testnet y manda un pago real, con enlace a StellarExpert.
5. Después, con llaves: Etherfuse sandbox (rampas), token de Banxico SIE y un proveedor RPC con SLA para mainnet.

## Fuentes consultadas

- Horizon, límites: https://developers.stellar.org/docs/data/apis/horizon/api-reference/structure/rate-limiting
- SDF, Horizon con 1 año de datos: https://stellar.org/blog/foundation-news/sdf-s-horizon-limiting-data-to-1-year
- RPC de mainnet (la SDF no tiene público): https://chainstack.com/learn/how-to/how-to-get-stellar-rpc-endpoint/
- x402 en Stellar: https://developers.stellar.org/docs/build/agentic-payments/x402
- Frankfurter: https://frankfurter.dev/ · ExchangeRate-API, acceso abierto: https://www.exchangerate-api.com/docs/free
- Banxico SIE, límites: https://www.banxico.org.mx/SieAPIRest/service/v1/doc/limiteConsultas · token: https://www.banxico.org.mx/SieAPIRest/service/v1/token
- Etherfuse OpenAPI: https://api.etherfuse.com/openapi-v2.json
- Lista de desechables: https://github.com/disposable-email-domains/disposable-email-domains
- RFC (documento SAT vía INFOMEX 0610100135506): https://www.solucionfactible.com/sfic/capitulos/timbrado/rfc-digito-verificador_en.jsp y https://www.solucionfactible.com/sfic/capitulos/timbrado/rfc-anexos.jsp
- Advertencia de RFC con dígito que no cuadra: https://github.com/manuelmhtr/validate-rfc
- CURP, Instructivo Normativo: https://dof.gob.mx/nota_detalle_popup.php?codigo=5526717 y modificación https://dof.gob.mx/nota_detalle_popup.php?codigo=5632965
- Bancos SPEI: https://www.banxico.org.mx/cep-scl/listaInstituciones.do · https://www.banxico.org.mx/servicios/spei_-informacion-banco-mex.html
- Circular 10/2026 (celular como identificador): https://expansion.mx/finanzas-personales/2026/09/06/clabe-no-desaparece-banco-de-mexico-cambiara-transferencias

---

## Revisión independiente (4-dic-2026, ~01:00 UTC del 5-dic)

Se volvieron a correr con `curl` y Node 26.13.1, desde la Mac:

| Ejemplo | Resultado hoy |
|---|---|
| Horizon mainnet y testnet: `/ledgers`, `/fee_stats`, `/assets?USDC`, `/accounts/<Circle>`, `/accounts/<Circle>/payments` | 200, misma forma. Ledger 65829269 (mainnet) y 6081768 (testnet), protocolo 30, `home_domain: circle.com` |
| Horizon `/paths/strict-send`, `/paths/strict-receive`, `/order_book` XLM/USDC | 200. 1 XLM ≈ 0.1027–0.1029 USDC; el mejor camino **no** venía primero (confirmado) |
| Horizon `/paths/strict-send` USDC→CETES | 100 USDC → 1,650.5852517 CETES, directo |
| RPC testnet `getHealth`, `getLatestLedger`, `getFeeStats`, `getNetwork` | 200, todo igual a lo documentado |
| RPC mainnet de terceros (`mainnet.sorobanrpc.com`, `soroban-rpc.mainnet.stellar.gateway.fm`, `rpc.lightsail.network`) | Los tres `healthy`. Gateway.fm y Lightsail dieron el mismo ledger exacto en esta prueba |
| Transacción testnet `26bf65f8…a4ac` en Horizon y en `api.stellar.expert/explorer/testnet/tx/…` | Existe: `successful: true`, ledger 6081653, `memo: "mongli demo"` |
| StellarExpert `public/asset/XLM` | 402 (de pago), confirmado. Búsqueda `public/asset?search=USDC` y `directory/<Circle>` siguen gratis |
| Frankfurter v2 (BANXICO y mezcla), v1 y `api.frankfurter.app` | 200 con 19.7427, 19.7287 y 19.8037. La v2 tardó >15 s en la primera llamada (ver sección e) |
| Etherfuse `exchange_rate`, `tokens/cost/CETES`, `stablebonds`, `fees`, sandbox `stablebonds`, `ramp/quote` | 200 en los públicos (7 bonos; KTB y MEX con `endOfLifeAt` 16-nov-2026); `ramp/*` → 401 |
| open.er-api.com, fawazahmed0, exchangerate.host, Banxico SIE sin token | 19.7626 / 19.7185 / error 101 / "Token inválido", igual que lo documentado |
| DNS MX con Node y DoH (Cloudflare, Google) | Igual a lo documentado (gmail, outlook, null MX de example.com, mailinator, ENOTFOUND, NXDOMAIN) |
| Lista de desechables | 10,520 líneas; los 5 dominios de ejemplo están |
| Catálogo CEP de Banxico | 97 instituciones. El mapa `BANCOS_SPEI` de la sección i coincide **clave por clave y nombre por nombre** con el HTML de hoy |
| `npm view @stellar/stellar-sdk version` | 17.5.0 |

No se repitió el pago de Friendbot (crear cuentas nuevas), pero la transacción de la primera prueba se confirmó en Horizon y StellarExpert.

**Validadores de CLABE/RFC/CURP:** además de los casos propios, se corrieron los casos de prueba públicos de tres bibliotecas abiertas: `center-key/clabe-validator` (spec/node.spec.js), `manuelmhtr/validate-rfc` y `manuelmhtr/validate-curp` (src/__tests__). El algoritmo de dígito verificador coincide en todos. Las diferencias que quedan son a propósito y están documentadas arriba: no se valida la plaza de la CLABE ni las palabras altisonantes.

Correcciones hechas en esta revisión:
1. RFC y CURP aceptaban fechas imposibles (31 de febrero, 30 de febrero). Se agregó `fechaExiste`.
2. RFC con guiones, diagonales o espacios internos (`mhtr-930411/79a`) se rechazaba. Ahora se limpia.
3. Los 5 RFC reales que el SAT acepta con dígito "incorrecto" ahora pasan.
4. `XEXX010101000` ahora dice `tipo: "extranjero"` en vez de `"generico"`.
5. CLABE de banco desconocido (incluida `000000000000000000`) ahora trae `advertencia: "banco_no_identificado"`.
6. La regex de acentos de `homoclave` tenía caracteres combinantes invisibles pegados en el código; se cambió por `̀-̂̄-ͯ` (misma salida, `GR` para "GÓMEZ DÍAZ EMMA").
7. `etiquetaDirectorio` tenía `cacheLife` comentado y sin importar.
8. La tabla de bancos tenía un renglón suelto ("97") que rompía el Markdown.
9. Formato real de `current_time` de Etherfuse y forma completa de `/lookup/fees`.
