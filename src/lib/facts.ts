export type Fact = {
  label: string;
  detail: string;
  value?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  display?: string;
  source: string;
  sourceLabel: string;
};

/* Datos de la documentación oficial de Stellar (revisados en docs/investigacion/06-stellar-core-infra.md). */
export const FACTS: Fact[] = [
  {
    label: "Cierre de ledger",
    detail: "Un pago queda final en un solo ledger; no hay que esperar confirmaciones.",
    value: 5,
    prefix: "≈",
    suffix: " s",
    source: "https://developers.stellar.org/docs/learn/fundamentals/stellar-consensus-protocol",
    sourceLabel: "developers.stellar.org",
  },
  {
    label: "Comisión base",
    detail: "100 stroops por operación. Con gas patrocinado, tu usuario paga cero.",
    display: "0.00001 XLM",
    source: "https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering",
    sourceLabel: "developers.stellar.org",
  },
  {
    label: "Reserva base",
    detail: "Lo que una cuenta deja apartado. Nosotros la patrocinamos y la activamos solo cuando hace falta.",
    value: 0.5,
    decimals: 1,
    suffix: " XLM",
    source: "https://developers.stellar.org/docs/learn/fundamentals/lumens#base-reserves",
    sourceLabel: "developers.stellar.org",
  },
  {
    label: "Passkeys nativas",
    detail: "La red verifica firmas secp256r1 desde el Protocolo 21: la huella del teléfono firma directo.",
    display: "secp256r1",
    source: "https://developers.stellar.org/docs/build/apps/smart-wallets",
    sourceLabel: "developers.stellar.org",
  },
  {
    label: "Protocolo «Bell»",
    detail: "Versión 30 en mainnet desde el 23-nov-2026: direcciones muxed de contrato y firmas poscuánticas ML-DSA.",
    value: 30,
    prefix: "v",
    source: "https://horizon.stellar.org/",
    sourceLabel: "Horizon mainnet (consulta en vivo)",
  },
  {
    label: "Operaciones por ledger",
    detail: "Tope de operaciones clásicas por ledger en mainnet (max_tx_set_size), sin contar contratos Soroban.",
    value: 1000,
    prefix: "",
    source: "https://horizon.stellar.org/ledgers",
    sourceLabel: "Horizon /ledgers",
  },
];
