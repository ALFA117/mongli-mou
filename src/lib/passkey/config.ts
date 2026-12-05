/* Configuración pública de la demo de wallets con passkey en la testnet de Stellar.
   Nada aquí es secreto: son direcciones y hashes de contratos ya desplegados por
   Stellar/OpenZeppelin y publicados en el repo de smart-account-kit
   (demo/.env.example y docs/deployments-stellar-accounts-0.8-2026-10-25.md). */

export const PASSKEY_TESTNET = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: "Test SDF Network ; September 2015",
  friendbotUrl: "https://friendbot.stellar.org",
  explorerUrl: "https://stellar.expert/explorer/testnet",
  /** Cuenta inteligente de OpenZeppelin, build stellar-accounts v0.8.0 (WASM ya subido a testnet). */
  accountWasmHash: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  /** Verificador WebAuthn (secp256r1) ya desplegado en testnet. */
  webauthnVerifierAddress: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  /** Contrato del activo nativo (XLM) en testnet: SAC. */
  nativeTokenContract: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  /** Indexador público de Mercury (lecturas sin llave): solo para encontrar tu wallet desde otro dispositivo. */
  indexerUrl: "https://testnet.mercurydata.app/rest/smart-account-indexer",
} as const;

/** Clave de localStorage. Solo guarda datos públicos (id de credencial, dirección C, llave pública, hashes). */
export const PASSKEY_STORAGE_KEY = "mongli:passkey-wallet";

/** Nombre que verá la persona en su gestor de passkeys. */
export const PASSKEY_APP_NAME = "Mongli.mou (testnet)";

/** XLM que la cuenta de comisiones le pasa a la wallet nueva para que tenga con qué pagar. */
export const FUND_AMOUNT_XLM = 100;

/** Pago de ejemplo por defecto. */
export const DEFAULT_PAYMENT_XLM = 10;

export const STROOPS_PER_XLM = BigInt(10_000_000);
