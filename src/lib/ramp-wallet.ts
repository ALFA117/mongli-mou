/**
 * Texto que firma una wallet (SEP-53, Keypair.signMessage) para registrarse en POST /api/v1/ramp/wallets.
 * Lo usan el navegador al firmar y el servidor al comprobar: prueba que quien la registra tiene su llave. Repetir la
 * misma firma solo vuelve a registrar la misma wallet.
 */
export const walletProofText = (address: string) => `Mongli.mou: registrar wallet de prueba ${address}`;
