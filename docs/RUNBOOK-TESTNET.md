# Runbook: reinicio de la testnet, reversa de un despliegue y caída en producción

> 7-dic-2026, corregido el 25-dic-2026. Secciones 0 a 5: qué hacer cuando el SDF reinicia la testnet (borra cuentas, saldos, contratos e historia). Sección 6: cómo revertir un despliegue y qué hacer si producción se cae.
> Basado en el código actual: `src/lib/server/settlement.ts`, `src/lib/server/idempotency.ts`, `src/lib/server/sponsor.ts`,
> `src/lib/passkey/config.ts`, `src/lib/passkey/kit.ts`, `src/app/.well-known/stellar.toml/route.ts`.
> Los reinicios se avisan con al menos 2 semanas en el Stellar Dashboard (ver `investigacion/06-stellar-core-infra.md`).

## 0. Lo que NO existe todavía

`PLAN.md` (§ riesgos técnicos) promete un **script de re-siembra idempotente** de testnet. **Ese script no existe.** Hasta que exista, este runbook es el procedimiento manual. Lo que sí hay en `scripts/`:

| Archivo | Para qué | ¿Mueve fondos de prueba? |
|---|---|---|
| `test-db.mjs` | Pruebas de la base en PGlite | No |
| `casos-de-uso.mjs` | Los 20 casos de uso de [CASOS-DE-USO.md](CASOS-DE-USO.md) contra el sitio | Sí |
| `sponsor-smoke.ts` | Una transferencia pagada por el patrocinador, sin passkey | Sí |
| `passkey-sponsor-e2e.mts` | Crear una wallet con una passkey de software y pagar con ella | Sí |
| `base-url.mjs` | Ayuda de los anteriores: por omisión apuntan al servidor local | No |

Aparte, `tests/reclamar-freighter.e2e.ts` prueba el botón de `/reclamar/{id}`: crea saldos y los reclama de verdad en testnet, con la extensión simulada. Solo corre contra un servidor local y necesita Chrome, Brave o Chromium; las instrucciones están al inicio del archivo.

Los tres que mueven fondos sirven para verificar después de un reinicio (sección 4).

## 1. Antes del reinicio (cuando salga el aviso)

1. **Respaldar la evidencia.** El reinicio borra toda la historia de la cuenta caliente, así que `/evidencia`, `/api/v1/evidence` y los enlaces de stellar.expert dejan de resolver. Guardar la respuesta completa:

   ```bash
   curl -s "https://mongli-mou.vercel.app/api/v1/evidence?limit=200" \
     > docs/instawards/respaldos/evidence-$(date -u +%F).json
   ```

   `limit` admite 1 a 200. Si la respuesta trae `"truncated": true`, hay más movimientos de los que caben; anotarlo en el respaldo. El respaldo anterior es `docs/instawards/respaldos/evidence-2026-12-08.json`, y `docs/instawards/EVIDENCE.md` §2 guarda la foto del 5-dic. Ese respaldo cubre la cuenta caliente, no las transacciones del patrocinador: para esas hay que guardar aparte la historia de su cuenta en Horizon.
2. Anotar en `EVIDENCE.md` que después de la fecha del reinicio los enlaces de testnet ya no resuelven y que el respaldo es la fuente.
3. Revisar en el repo de `smart-account-kit` (o en el anuncio del reinicio) si OpenZeppelin/Stellar van a volver a desplegar la cuenta inteligente y el verificador WebAuthn, y con qué direcciones (ver §3).

## 2. Qué se recrea solo (no hay que hacer nada)

| Pieza | Por qué se recrea sola | Dónde |
|---|---|---|
| Cuenta caliente de liquidación (`GDPGQ…NAW2K`) | La dirección sale de `MONGLI_TESTNET_SECRET`, que no cambia. En el primer envío, `ensureTreasury()` ve que la cuenta no existe y `refill()` le pide a Friendbot que la cree («testnet se reinició: Friendbot crea la cuenta de nuevo»). Si Friendbot no responde, la API contesta `503 hot_account_empty` y no envía nada | `settlement.ts` (`ensureTreasury`, `refill`) |
| Saldo de la cuenta caliente | Debajo de 1,000 XLM de prueba se recarga con Friendbot + merge de una cuenta temporal; nunca envía si quedaría debajo del piso de 300 (`503 treasury_low`) | `settlement.ts` (`REFILL_BELOW_XLM`, `TREASURY_FLOOR_XLM`) |
| Cuenta patrocinadora de comisiones (`GBBZG…2XMQF`) | La dirección sale de `MONGLI_KEY_SECRET`, así que es la misma mientras no se rote. En el primer `POST /api/v1/sponsor`, si la cuenta no existe, `createSponsorAccount()` la crea con Friendbot; si Friendbot no responde, contesta `503 sponsor_unavailable`. Debajo de 1,000 XLM de prueba se recarga sola y no envía si quedaría bajo su piso de 20 (`503 sponsor_low`). Volver a patrocinar wallets también depende de la sección 3.1 | `sponsor.ts` (`createSponsorAccount`, `refillSponsor`) |
| `stellar.toml` | `ACCOUNTS` se calcula en cada petición con `getHotAccount()`; la dirección es la misma | `src/app/.well-known/stellar.toml/route.ts` |
| Liquidación en USDC de prueba | Si el destino no tiene trustline o el DEX de testnet no tiene liquidez, la orden se liquida en XLM de prueba (comportamiento ya existente). Mientras no haya liquidez de USDC después del reinicio, todas las órdenes saldrán en XLM | `settlement.ts` (plan de pago, `pathPaymentStrictReceive`) |
| Cuenta de comisiones de `/wallets` | Se crea en el navegador con Friendbot en cada sesión; no guarda nada | `src/lib/passkey/fee-payer.ts` |
| Contrato SAC de XLM (`nativeTokenContract`) | Su dirección se deriva de la red y del activo nativo; no depende de un despliegue | `src/lib/passkey/config.ts` |
| Páginas de estado (`/estado`, `/api/v1/status`) | Leen Horizon, RPC, Friendbot, el tipo de cambio y los saldos de las dos cuentas en vivo. Mientras la cuenta patrocinadora no exista, su componente `sponsor` sale en `ok: false`, pero no baja el `ok` general. Se corrige solo después del primer envío patrocinado: el tablero no la crea | `src/lib/server/status.ts` |

## 3. Qué hay que actualizar a mano

### 3.1 `/wallets` (passkeys): `src/lib/passkey/config.ts`

`PASSKEY_TESTNET` tiene fijos dos valores que **dejan de servir** después del reinicio:

- `accountWasmHash`: hash del WASM de la cuenta inteligente de OpenZeppelin (`stellar-accounts` v0.8.0). El hash depende solo de los bytes del WASM, pero el WASM tiene que **volver a subirse** a la testnet nueva. Si nadie lo sube, crear una wallet falla.
- `webauthnVerifierAddress`: dirección del contrato verificador WebAuthn (secp256r1). Un contrato redesplegado puede tener **otra dirección**.

Qué hacer:
1. Buscar los valores nuevos donde salieron los actuales: `demo/.env.example` y `docs/deployments-stellar-accounts-*.md` del repo de `smart-account-kit` (comentario al inicio de `config.ts`).
2. Si no se publican, subir nosotros el WASM y desplegar el verificador con Stellar CLI, y poner el hash y la dirección nuevos en `config.ts`. (Procedimiento por escribir; hoy no hay script.)
3. `indexerUrl` (Mercury): comprobar que vuelve a indexar la testnet nueva; si no, «encontrar mi wallet desde otro dispositivo» falla, pero crear y pagar siguen funcionando.
4. Las wallets viejas guardadas en `localStorage` (`mongli:passkey-wallet`) apuntan a contratos que ya no existen. `PasskeyWallet.tsx` ya detecta este caso (comprueba que el RPC esté vivo y sugiere olvidar la wallet); la persona usa «Olvidar la wallet guardada» y crea otra.
5. Probar en `/wallets`: crear wallet, recibir fondeo, pagar.

### 3.2 Idempotencia de pagos y saldos reclamables

Cada pago y saldo reclamable crea una **cuenta marcador** derivada de la `Idempotency-Key` (`src/lib/server/idempotency.ts`); «404 = la llave no se ha usado». El reinicio borra los marcadores, así que **una `Idempotency-Key` usada antes del reinicio vuelve a mover dinero de prueba** si se repite después. Con dinero de prueba no hay daño real, pero hay que decirlo en el changelog y en la documentación de la API si alguien reintenta llamadas viejas.

De la misma forma, la idempotencia de la rampa de prueba busca el memo `mongli:<orden>` en la historia de Horizon: una orden de antes del reinicio ya no se encuentra.

### 3.3 Enlaces y ejemplos fijos

- `/reclamar/clm_<hash>` de antes del reinicio responden 404 (el saldo reclamable ya no existe). El botón «Reclamar con Freighter» no guarda nada: funciona con los saldos nuevos.
- Los hashes reales de `docs/instawards/EVIDENCE.md` (§2 y §2.1) dejan de abrir en stellar.expert: marcarlos como «antes del reinicio de <fecha>». Las respuestas de ejemplo de `src/components/devdocs/spec.ts` usan la dirección `GDPGQ…` (sigue siendo válida) y **algunos hashes reales** (por ejemplo `5ac9daa1…` y `682e2be7…`, que también están en EVIDENCE.md): esos dejan de abrir y hay que cambiarlos por hashes nuevos o marcarlos como de ejemplo.
- USDC de prueba de Circle: el emisor fijo es `TESTNET_USDC_ISSUER` (`GBBD47…FLA5`) en `settlement.ts`. **Por confirmar** que Circle conserva ese emisor después de un reinicio; si cambia, actualizar la constante, `EMISOR_USDC` en `src/lib/reclamar/logica.ts` (una prueba falla si no coinciden) y el paso 3 del quickstart (`--line "USDC:<issuer>"`).

## 4. Verificación después del reinicio

```bash
bash docs/instawards/build/verify_live.sh            # comprobaciones de solo lectura del sitio
curl -s https://mongli-mou.vercel.app/api/v1/status   # tesorería, patrocinador y redes en vivo
curl -s https://mongli-mou.vercel.app/.well-known/stellar.toml
```

Después, las pruebas de humo. **Mueven fondos de prueba y gastan cupos**; por omisión van al servidor local, y a producción solo si se pide de forma explícita:

```bash
MONGLI_BASE_URL=https://mongli-mou.vercel.app node scripts/casos-de-uso.mjs
SPONSOR_URL=https://mongli-mou.vercel.app/api/v1/sponsor pnpm exec tsx scripts/sponsor-smoke.ts 1
MONGLI_BASE_URL=https://mongli-mou.vercel.app pnpm exec tsx scripts/passkey-sponsor-e2e.mts 1   # después de la sección 3.1
```

`sponsor-smoke.ts` recrea la cuenta patrocinadora si no existe. `passkey-sponsor-e2e.mts` falla mientras el WASM y el verificador no estén de vuelta en la testnet.

Luego correr el quickstart de `/en` de punta a punta (llaves → cuenta con Friendbot → trustline → cotización → orden + depósito simulado → pago y saldo reclamable) y comprobar que la primera orden recreó la cuenta caliente (Horizon: `GET /accounts/GDPGQ…`).

## 5. Pendiente para que esto sea automático

Escribir el script de re-siembra que promete `PLAN.md`: respaldo de evidencia, creación de la cuenta caliente, subida del WASM y despliegue del verificador (o lectura de los valores publicados), y una corrida del quickstart como prueba de humo. Mientras no exista, no decir en ningún documento que la beta «se re-siembra sola».

## 6. Reversa de un despliegue y caída en producción

> **Sin ensayar.** Escrito el 25-dic-2026 con la documentación de Vercel ([Instant Rollback](https://vercel.com/docs/instant-rollback), [`vercel rollback`](https://vercel.com/docs/cli/rollback)) y la CLI 65.16. Los comandos de lectura se probaron; la reversa no. Conviene ensayarla una vez antes del 4 de enero y anotar aquí la fecha.

### 6.1 Quién decide (propuesta por aprobar entre los dos)

- Quien detecte la caída y tenga acceso al proyecto `mongli-mou` en Vercel puede **volver al despliegue anterior sin esperar permiso**, y avisa al otro en ese momento.
- Se decide entre los dos: tocar la base de datos, rotar un secreto, o volver a desplegar después de la reversa.
- Una reversa no arregla algo que falla fuera de nosotros (6.3). Primero se mira qué falla.

### 6.2 Ver qué está en producción

Hoy se despliega con la CLI de Vercel desde una computadora del equipo, no desde GitHub al fusionar. Desde una carpeta cualquiera, con la sesión de la cuenta personal del equipo:

```bash
vercel inspect mongli-mou.vercel.app     # id, URL y hora del despliegue que sirve el dominio

# Los últimos 5 despliegues de producción con su commit (el primero es el más reciente):
vercel ls mongli-mou --environment production -n 5 --json </dev/null 2>/dev/null | python3 -c '
import json, sys, datetime
for d in json.load(sys.stdin)["deployments"]:
    f = datetime.datetime.fromtimestamp(d["createdAt"] / 1000).strftime("%F %H:%M")
    print(f, d["state"], d.get("meta", {}).get("githubCommitSha", "sin commit")[:7], d["url"])'
```

El más reciente no siempre es el que sirve el dominio: después de una reversa, manda lo que diga `vercel inspect`. El commit es el de la carpeta desde la que se desplegó y no prueba que no hubiera cambios sin guardar en ella. Por eso solo se despliega desde `main` limpio y actualizado (`git status` vacío).

### 6.3 ¿Es nuestro o de fuera?

```bash
curl -s https://mongli-mou.vercel.app/api/v1/status     # qué componente falla
bash docs/instawards/build/verify_live.sh               # solo GET
```

| Lo que se ve | Causa probable | Qué hacer |
|---|---|---|
| El sitio da 5xx o 404 justo después de desplegar | El despliegue | Reversa (6.4) |
| El sitio no responde y no hubo despliegue | Vercel o la cuota del plan | [vercel-status.com](https://www.vercel-status.com) y el panel de uso. La reversa no ayuda |
| `horizon_testnet`, `rpc_testnet` o `friendbot` caídos en `/api/v1/status` | Red de Stellar | [status.stellar.org](https://status.stellar.org) y esperar. Si fue un reinicio, sección 1 |
| `503 treasury_low` o `hot_account_empty` | La cuenta caliente no se pudo recargar | Revisar Friendbot. No revertir |
| `503 sponsor_low` o `sponsor_unavailable` | La cuenta patrocinadora o el RPC | Ver su saldo en Horizon y esperar la recarga. No revertir |
| `sponsor` en `ok: false`, con el `ok` general en `true` | Saldo del patrocinador bajo (menos de 1,000 XLM) pero todavía paga, cuenta por crear, o Horizon no dejó leer el saldo. `/estado` lo muestra en amarillo | No es una caída. Leer su `detail`; la cuenta se recarga o se crea en el siguiente envío patrocinado |
| `sponsor` en `ok: false` y el `ok` general en `false`, sin otra falla | El patrocinador ya no puede pagar: menos de 21 XLM o sin configurar | Con saldo bajo, igual que `sponsor_low`. Sin configurar, revisar `MONGLI_KEY_SECRET` en Vercel. `/wallets` sigue con una cuenta de prueba creada en el navegador |
| Alguien dice que reclamó en `/reclamar/{id}` y no lo ve | La página estaba abierta desde antes o Horizon falló | Buscar el hash que mostró el botón en stellar.expert (testnet). Un saldo solo se puede cobrar una vez: no hay riesgo de cobro doble |
| `503 not_configured` | Falta o cambió una variable en Vercel | Corregir la variable y volver a desplegar: un despliegue ya hecho conserva las variables con las que se construyó |

### 6.4 Volver al despliegue anterior

1. Anotar la hora, el despliegue y el commit que están fallando (6.2).
2. Volver atrás. En el panel de Vercel: proyecto `mongli-mou` → **Instant Rollback** → confirmar. O con la CLI:

   ```bash
   vercel rollback <url-del-despliegue-anterior>
   vercel rollback status mongli-mou
   ```

   En el plan Hobby solo se puede volver al despliegue de producción **inmediatamente anterior**. Si ese también está mal, se despliega de nuevo un commit bueno desde una carpeta aparte:

   ```bash
   git fetch origin && git worktree add ../mongli-reversa <commit-bueno>
   cd ../mongli-reversa && vercel link && vercel deploy --prod     # elegir el proyecto mongli-mou de la cuenta personal
   ```

3. Comprobar (6.5).
4. Arreglar con un PR normal hacia `main`. Después de una reversa, Vercel deja de asignar el dominio a los despliegues nuevos: el arreglo no sale en vivo hasta promoverlo con `vercel promote <url>` (o **Manage** en el panel). Con eso se vuelve al comportamiento normal.

**Lo que la reversa no deshace:** la base de datos, las variables de entorno del proyecto, los jobs de Supabase y lo ya enviado a la testnet.

### 6.5 Qué comprobar después

```bash
vercel inspect mongli-mou.vercel.app                    # el dominio apunta al despliegue esperado
bash docs/instawards/build/verify_live.sh               # todo en OK
curl -s https://mongli-mou.vercel.app/api/v1/status     # "ok": true
curl -s https://mongli-mou.vercel.app/api/v1/sponsor    # available: true y la misma cuenta GBBZG…2XMQF
```

Abrir `/es/rampas`, `/es/wallets` y `/evidencia` en el navegador. Anotar la caída (inicio, fin, causa y arreglo) en [sprint/D3-uptime.md](sprint/D3-uptime.md). El historial de uptime no se corrige ni se borra: una caída cuenta como caída.

### 6.6 Regla para las migraciones de la base (cuando exista en producción, D3)

Hoy producción no usa base de datos. Desde que la use:

- **Cada migración tiene que funcionar con la versión anterior del código**, porque la reversa regresa el código y no la base. Se agrega primero (columna nueva que acepte nulos, tabla nueva), se despliega el código que la usa, y lo viejo se quita en otra migración, después.
- Orden: migración → comprobar que el sitio de hoy sigue bien → despliegue.
- Una migración aplicada no se edita ni se borra. Si salió mal, se corrige con otra migración.
- Antes de una migración que cambie datos existentes, respaldo con `pg_dump` guardado fuera del repo.
- **Restaurar ese respaldo en un proyecto nuevo abre la base si no se prepara antes**: Supabase concede a `anon` y `authenticated` todo lo que se crea en `public`, y el volcado no trae las revocaciones. Pasos:
  1. Crear los roles `mongli_api`, `mongli_api_login` y `mongli_worker`, que `pg_dump` no guarda.
  2. Antes de cargar, como `postgres`: `alter default privileges in schema public revoke all on tables from anon, authenticated;` y lo mismo con `on sequences` y `on functions`.
  3. Al terminar debe dar 0: `select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'mongli%' and has_function_privilege('anon', oid, 'execute');`
