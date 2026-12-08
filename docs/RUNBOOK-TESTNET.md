# Runbook: reinicio de la testnet de Stellar

> 7-dic-2026. Qué hacer cuando el SDF reinicia la testnet (borra cuentas, saldos, contratos e historia).
> Basado en el código actual: `src/lib/server/settlement.ts`, `src/lib/server/idempotency.ts`,
> `src/lib/passkey/config.ts`, `src/lib/passkey/kit.ts`, `src/app/.well-known/stellar.toml/route.ts`.
> Los reinicios se avisan con al menos 2 semanas en el Stellar Dashboard (ver `investigacion/06-stellar-core-infra.md`).

## 0. Lo que NO existe todavía

`PLAN.md` (§ riesgos técnicos) promete un **script de re-siembra idempotente** de testnet. **Ese script no existe**: en `scripts/` solo está `test-db.mjs`. Hasta que exista, este runbook es el procedimiento manual.

## 1. Antes del reinicio (cuando salga el aviso)

1. **Respaldar la evidencia.** El reinicio borra toda la historia de la cuenta caliente, así que `/evidencia`, `/api/v1/evidence` y los enlaces de stellar.expert dejan de resolver. Guardar la respuesta completa:

   ```bash
   curl -s "https://mongli-mou.vercel.app/api/v1/evidence?limit=200" \
     > docs/instawards/respaldos/evidence-$(date -u +%F).json
   ```

   `limit` admite 1 a 200. Si la respuesta trae `"truncated": true`, hay más movimientos de los que caben; anotarlo en el respaldo. El respaldo anterior es `docs/instawards/respaldos/evidence-2026-12-08.json`, y `docs/instawards/EVIDENCE.md` §2 guarda la foto del 5-dic.
2. Anotar en `EVIDENCE.md` que después de la fecha del reinicio los enlaces de testnet ya no resuelven y que el respaldo es la fuente.
3. Revisar en el repo de `smart-account-kit` (o en el anuncio del reinicio) si OpenZeppelin/Stellar van a volver a desplegar la cuenta inteligente y el verificador WebAuthn, y con qué direcciones (ver §3).

## 2. Qué se recrea solo (no hay que hacer nada)

| Pieza | Por qué se recrea sola | Dónde |
|---|---|---|
| Cuenta caliente de liquidación (`GDPGQ…NAW2K`) | La dirección sale de `MONGLI_TESTNET_SECRET`, que no cambia. En el primer envío, `ensureTreasury()` ve que la cuenta no existe y `refill()` le pide a Friendbot que la cree («testnet se reinició: Friendbot crea la cuenta de nuevo»). Si Friendbot no responde, la API contesta `503 hot_account_empty` y no envía nada | `settlement.ts` (`ensureTreasury`, `refill`) |
| Saldo de la cuenta caliente | Debajo de 1,000 XLM de prueba se recarga con Friendbot + merge de una cuenta temporal; nunca envía si quedaría debajo del piso de 300 (`503 treasury_low`) | `settlement.ts` (`REFILL_BELOW_XLM`, `TREASURY_FLOOR_XLM`) |
| `stellar.toml` | `ACCOUNTS` se calcula en cada petición con `getHotAccount()`; la dirección es la misma | `src/app/.well-known/stellar.toml/route.ts` |
| Liquidación en USDC de prueba | Si el destino no tiene trustline o el DEX de testnet no tiene liquidez, la orden se liquida en XLM de prueba (comportamiento ya existente). Mientras no haya liquidez de USDC después del reinicio, todas las órdenes saldrán en XLM | `settlement.ts` (plan de pago, `pathPaymentStrictReceive`) |
| Cuenta de comisiones de `/wallets` | Se crea en el navegador con Friendbot en cada sesión; no guarda nada | `src/lib/passkey/fee-payer.ts` |
| Contrato SAC de XLM (`nativeTokenContract`) | Su dirección se deriva de la red y del activo nativo; no depende de un despliegue | `src/lib/passkey/config.ts` |
| Páginas de estado (`/estado`, `/api/v1/status`) | Leen Horizon, RPC y Friendbot en vivo | `src/lib/server/status.ts` |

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

- `/reclamar/clm_<hash>` de antes del reinicio responden 404 (el saldo reclamable ya no existe).
- Los hashes reales de `docs/instawards/EVIDENCE.md` (§2 y §2.1) dejan de abrir en stellar.expert: marcarlos como «antes del reinicio de <fecha>». Las respuestas de ejemplo de `src/components/devdocs/spec.ts` usan la dirección `GDPGQ…` (sigue siendo válida) y **algunos hashes reales** (por ejemplo `5ac9daa1…` y `682e2be7…`, que también están en EVIDENCE.md): esos dejan de abrir y hay que cambiarlos por hashes nuevos o marcarlos como de ejemplo.
- USDC de prueba de Circle: el emisor fijo es `TESTNET_USDC_ISSUER` (`GBBD47…FLA5`) en `settlement.ts`. **Por confirmar** que Circle conserva ese emisor después de un reinicio; si cambia, actualizar la constante y el paso 3 del quickstart (`--line "USDC:<issuer>"`).

## 4. Verificación después del reinicio

```bash
bash docs/instawards/build/verify_live.sh            # comprobaciones de solo lectura del sitio
curl -s https://mongli-mou.vercel.app/api/v1/status   # tesorería y redes en vivo
curl -s https://mongli-mou.vercel.app/.well-known/stellar.toml
```

Luego correr el quickstart de `/en` de punta a punta (llaves → cuenta con Friendbot → trustline → cotización → orden + depósito simulado → pago y saldo reclamable) y comprobar que la primera orden recreó la cuenta caliente (Horizon: `GET /accounts/GDPGQ…`).

## 5. Pendiente para que esto sea automático

Escribir el script de re-siembra que promete `PLAN.md`: respaldo de evidencia, creación de la cuenta caliente, subida del WASM y despliegue del verificador (o lectura de los valores publicados), y una corrida del quickstart como prueba de humo. Mientras no exista, no decir en ningún documento que la beta «se re-siembra sola».
