/**
 * @mongli-mou/sdk — SDK oficial de TypeScript para la API de Mongli.mou.
 * Todo corre en la testnet de Stellar: lo simulado (SPEI) se marca como simulado y las
 * liquidaciones son reales en testnet (sin valor).
 */

export {
  Mongli,
  SDK_VERSION,
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MOVEMENT_TIMEOUT_MS,
  MAX_TIMEOUT_MS,
  DEFAULT_MAX_RETRIES,
  VerifyResource,
  RampResource,
  RampOrdersResource,
  RampWalletsResource,
  walletProofText,
  KeysResource,
  WebhooksResource,
  PaymentsResource,
  ClaimsResource,
  SponsorResource,
} from "./client.js";
export type { MongliOptions, RequestOptions } from "./client.js";
export { MongliError, WebhookVerificationError, parseErrorBody } from "./errors.js";
export type { ProblemDetails, RateLimitInfo, MongliErrorInit, WebhookErrorCode } from "./errors.js";
export { verifyWebhook, signWebhook, WEBHOOK_TOLERANCE_SECONDS } from "./webhooks.js";
export type { VerifyWebhookOptions, WebhookHeaders, WebhookPayload } from "./webhooks.js";
export type * from "./types.js";

export { Mongli as default } from "./client.js";
