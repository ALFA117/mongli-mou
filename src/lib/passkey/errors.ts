/* Traducción de errores de WebAuthn, smart-account-kit, Soroban y la testnet a algo que
   una persona entienda: qué pasó y qué hacer, en inglés o en español. Sin dependencias del
   SDK para poder importarlo de forma estática en el componente. */

import type { Lang } from "@/lib/i18n";

/** Texto en los dos idiomas. */
export type Bilingue = Record<Lang, string>;

/** Error ya traducido: lo que pasó y qué hacer, en los dos idiomas. */
export class PasskeyDemoError extends Error {
  constructor(
    public reason: Bilingue,
    public fix: Bilingue,
  ) {
    super(reason.en);
    this.name = "PasskeyDemoError";
  }
}

export type Explained = {
  /** "cancelled" no es un error: la persona cerró el diálogo de la passkey. */
  kind: "cancelled" | "error";
  cause: string;
  fix: string;
  /** Código técnico corto para quien quiera buscarlo (opcional). */
  code?: string;
};

type Par = [cause: Bilingue, fix: Bilingue];

/** Códigos de error del contrato del activo nativo (SAC) de Soroban. */
const SAC_ERRORS: Record<number, Par> = {
  6: [
    { es: "La cuenta destino no existe en testnet.", en: "The destination account does not exist on testnet." },
    {
      es: "Usa una dirección G ya fondeada (o una C desplegada) e inténtalo de nuevo.",
      en: "Use a funded G address (or a deployed C address) and try again.",
    },
  ],
  8: [
    { es: "El monto no puede ser negativo.", en: "The amount can't be negative." },
    { es: "Escribe un monto mayor que cero.", en: "Enter an amount greater than zero." },
  ],
  10: [
    { es: "La wallet no tiene saldo suficiente para ese pago.", en: "The wallet doesn't have enough balance for that payment." },
    {
      es: "Pulsa «Fondear con XLM de prueba» o manda un monto menor.",
      en: "Press “Fund with test XLM” or send a smaller amount.",
    },
  ],
  13: [
    {
      es: "La cuenta destino no existe en testnet o no acepta XLM.",
      en: "The destination account doesn't exist on testnet or doesn't accept XLM.",
    },
    {
      es: "Revisa la dirección: debe ser una cuenta G fondeada o un contrato C.",
      en: "Check the address: it must be a funded G account or a C contract.",
    },
  ],
};

/** Nombres de error de los contratos de OpenZeppelin que vale la pena explicar. */
const CONTRACT_NAMES: Record<string, Par> = {
  SignatureExpired: [
    { es: "La firma de la passkey expiró antes de llegar a la red.", en: "The passkey signature expired before it reached the network." },
    { es: "Vuelve a firmar; la firma dura cerca de una hora.", en: "Sign again; a signature lasts about an hour." },
  ],
  InvalidSignature: [
    { es: "El contrato rechazó la firma de la passkey.", en: "The contract rejected the passkey signature." },
    { es: "Vuelve a intentarlo; si persiste, crea una wallet nueva.", en: "Try again; if it keeps happening, create a new wallet." },
  ],
  ContextRuleNotFound: [
    { es: "La wallet no tiene una regla que autorice esta operación.", en: "The wallet has no rule that authorizes this operation." },
    { es: "Crea una wallet nueva desde esta página.", en: "Create a new wallet from this page." },
  ],
  UnvalidatedContext: [
    { es: "Ninguna regla de la wallet autorizó esta operación.", en: "None of the wallet's rules authorized this operation." },
    {
      es: "Vuelve a firmar con la misma passkey con la que creaste la wallet.",
      en: "Sign again with the same passkey you used to create the wallet.",
    },
  ],
};

export function explainPasskeyError(err: unknown, lang: Lang = "en"): Explained {
  const r = (b: Bilingue) => b[lang];
  const out = (kind: Explained["kind"], cause: Bilingue, fix: Bilingue, code?: string): Explained => ({
    kind,
    cause: r(cause),
    fix: r(fix),
    ...(code ? { code } : {}),
  });

  if (err instanceof PasskeyDemoError) return out("error", err.reason, err.fix);

  const e = err as { name?: string; message?: string; code?: unknown; cause?: unknown; contractErrorName?: string; contractCode?: number };
  const cause = (e?.cause ?? {}) as { name?: string; message?: string };
  const name = e?.name ?? "";
  const msg = `${e?.message ?? ""} ${cause?.message ?? ""}`;

  // 1. WebAuthn: la persona canceló, se agotó el tiempo o el navegador lo bloqueó.
  if (
    name === "NotAllowedError" ||
    cause?.name === "NotAllowedError" ||
    e?.code === 4004 ||
    e?.code === "ERROR_CEREMONY_ABORTED" ||
    /timed out or was not allowed|not allowed by the user agent|ceremony was (?:aborted|cancel)/i.test(msg)
  ) {
    return out(
      "cancelled",
      { es: "Se canceló la passkey.", en: "The passkey was cancelled." },
      {
        es: "Cerraste el diálogo o se acabó el tiempo. No se creó ni firmó nada; puedes intentarlo otra vez cuando quieras.",
        en: "You closed the dialog or it timed out. Nothing was created or signed; you can try again whenever you like.",
      },
    );
  }
  if (name === "InvalidStateError" || cause?.name === "InvalidStateError") {
    return out(
      "error",
      { es: "Este dispositivo ya tiene esa passkey registrada.", en: "This device already has that passkey registered." },
      {
        es: "Usa otro nombre de usuario de prueba o «Ya tengo una passkey» para reconectar.",
        en: "Use a different test username, or “I already have a passkey” to reconnect.",
      },
    );
  }
  if (name === "SecurityError" || cause?.name === "SecurityError") {
    return out(
      "error",
      { es: "El navegador bloqueó la passkey por seguridad.", en: "The browser blocked the passkey for security reasons." },
      {
        es: "Las passkeys solo funcionan en HTTPS o en localhost, y no dentro de algunos iframes. Abre la página directamente.",
        en: "Passkeys only work over HTTPS or on localhost, and not inside some iframes. Open the page directly.",
      },
    );
  }
  if (
    name === "ConstraintError" ||
    cause?.name === "ConstraintError" ||
    /did not provide a public key|not an uncompressed P-256|valid P-256/i.test(msg)
  ) {
    return out(
      "error",
      { es: "Tu dispositivo no pudo crear una passkey compatible.", en: "Your device couldn't create a compatible passkey." },
      {
        es: "Hace falta una passkey con verificación (huella, rostro o PIN) y llave P-256. Prueba con el gestor de passkeys del sistema o con otro dispositivo.",
        en: "You need a passkey with user verification (fingerprint, face or PIN) and a P-256 key. Try your system's passkey manager or another device.",
      },
    );
  }
  if (e?.code === 4003 || name === "NotSupportedError" || /not supported|WebAuthn is not/i.test(msg)) {
    return out(
      "error",
      { es: "Este navegador no soporta passkeys.", en: "This browser doesn't support passkeys." },
      {
        es: "Prueba con Chrome, Safari, Edge o Firefox recientes, en un dispositivo con huella, rostro o PIN.",
        en: "Try a recent Chrome, Safari, Edge or Firefox on a device with fingerprint, face or PIN.",
      },
    );
  }

  // 2. El kit no pudo comprobar de forma segura que la wallet es de esa passkey.
  if (
    /^Wallet(Provenance|Ownership|Ambiguous|CodeNotAccepted)Error$/.test(name) ||
    /birth claim|birth provenance|Birth verification failed|No immutable birth|not one exact live signer|not the wallet's immutable|runs unaccepted code/i.test(msg)
  ) {
    return out(
      "error",
      {
        es: "No pudimos comprobar en la red que esa wallet es de tu passkey.",
        en: "We couldn't verify on-chain that this wallet belongs to your passkey.",
      },
      {
        es: "Para conectar sin datos guardados, el kit necesita que el indexador público de testnet confirme cómo nació la wallet, y a veces tarda o no la tiene. Reintenta en unos minutos; si sigue igual, crea una wallet nueva.",
        en: "To connect without saved data, the kit needs the public testnet indexer to confirm how the wallet was created, and sometimes it lags or doesn't have it. Retry in a few minutes; if nothing changes, create a new wallet.",
      },
    );
  }

  // 3. Errores de contrato ya decodificados por el kit (OpenZeppelin, verificador WebAuthn).
  if (e?.contractErrorName && CONTRACT_NAMES[e.contractErrorName]) {
    const [c, f] = CONTRACT_NAMES[e.contractErrorName];
    return out("error", c, f, `${e.contractErrorName} (#${e.contractCode})`);
  }
  if (e?.contractErrorName) {
    return out(
      "error",
      {
        es: `El contrato de la wallet rechazó la operación (${e.contractErrorName}).`,
        en: `The wallet contract rejected the operation (${e.contractErrorName}).`,
      },
      { es: "Revisa los datos e inténtalo de nuevo.", en: "Check the details and try again." },
      `#${e.contractCode}`,
    );
  }

  // 4. Errores de Soroban en texto: Error(Contract, #N) del SAC y fallas de presupuesto.
  const contract = /Error\(Contract, #(\d+)\)/.exec(msg);
  if (contract) {
    const n = Number(contract[1]);
    const known = SAC_ERRORS[n];
    if (known) return out("error", known[0], known[1], `Error(Contract, #${n})`);
    return out(
      "error",
      { es: `Un contrato rechazó la operación (código #${n}).`, en: `A contract rejected the operation (code #${n}).` },
      { es: "Revisa la dirección y el monto e inténtalo de nuevo.", en: "Check the address and the amount and try again." },
      `Error(Contract, #${n})`,
    );
  }
  if (/Error\(Budget|ExceededLimit|resource limit/i.test(msg)) {
    return out(
      "error",
      { es: "La operación excedió los recursos de Soroban.", en: "The operation exceeded Soroban's resource limits." },
      { es: "Reintenta; si persiste, es un problema de la testnet.", en: "Retry; if it keeps happening, it's a testnet issue." },
    );
  }
  if (/Error\(Auth|InvalidAction|require_auth|auth/i.test(msg) && /Simulation failed|HostError/i.test(msg)) {
    return out(
      "error",
      { es: "La red no aceptó la autorización de la passkey.", en: "The network didn't accept the passkey authorization." },
      {
        es: "Vuelve a firmar. Si persiste, crea una wallet nueva (la testnet pudo reiniciarse).",
        en: "Sign again. If it keeps happening, create a new wallet (testnet may have been reset).",
      },
    );
  }
  if (/txBadSeq|tx_bad_seq/i.test(msg)) {
    return out(
      "error",
      { es: "La secuencia de la cuenta de comisiones cambió.", en: "The fee account's sequence number changed." },
      { es: "Reintenta: armamos la transacción otra vez.", en: "Retry: we'll build the transaction again." },
    );
  }
  if (/txInsufficientBalance|insufficient/i.test(msg)) {
    return out(
      "error",
      { es: "La cuenta de comisiones se quedó sin saldo.", en: "The fee account ran out of balance." },
      { es: "Recarga la página para crear otra con Friendbot.", en: "Reload the page to create a new one with Friendbot." },
    );
  }
  if (/TRY_AGAIN_LATER|\b429\b|Too Many Requests/i.test(msg)) {
    return out(
      "error",
      { es: "El RPC de testnet está saturado.", en: "The testnet RPC is overloaded." },
      { es: "Espera unos segundos y reintenta.", en: "Wait a few seconds and retry." },
    );
  }
  if (/Refused by fee payer/i.test(msg)) {
    return out(
      "error",
      { es: "La cuenta de comisiones se negó a enviar esta operación.", en: "The fee account refused to submit this operation." },
      {
        es: "Solo paga operaciones firmadas por tu passkey o por el despliegue de la wallet. Recarga la página y vuelve a intentarlo.",
        en: "It only pays for operations signed by your passkey or by the wallet deployment. Reload the page and try again.",
      },
    );
  }
  if (/indexer/i.test(msg)) {
    return out(
      "error",
      { es: "El indexador público de testnet no respondió.", en: "The public testnet indexer didn't respond." },
      {
        es: "Lo usamos solo para encontrar tu wallet desde otro navegador. Reintenta en unos minutos.",
        en: "We only use it to find your wallet from another browser. Retry in a few minutes.",
      },
    );
  }
  if (/not found on-chain|may not have been deployed/i.test(msg)) {
    return out(
      "error",
      { es: "La wallet guardada ya no existe en testnet.", en: "The saved wallet no longer exists on testnet." },
      {
        es: "La testnet se reinicia de vez en cuando y borra todo. Olvida esta wallet y crea una nueva.",
        en: "Testnet is reset from time to time and everything is wiped. Forget this wallet and create a new one.",
      },
    );
  }
  if (
    err instanceof TypeError ||
    e?.code === "ERR_NETWORK" ||
    /Failed to fetch|fetch failed|Network ?Error|Load failed|ECONNREFUSED|ENOTFOUND|ECONNRESET/i.test(msg)
  ) {
    return out(
      "error",
      { es: "No pudimos conectar con la testnet de Stellar.", en: "We couldn't connect to the Stellar testnet." },
      {
        es: "Revisa tu conexión o si un bloqueador corta soroban-testnet.stellar.org o friendbot.stellar.org.",
        en: "Check your connection, or whether a blocker is cutting off soroban-testnet.stellar.org or friendbot.stellar.org.",
      },
    );
  }
  if (/timed out|timeout|confirmation/i.test(msg) || name === "TimeoutError" || name === "AbortError") {
    return out(
      "error",
      { es: "La testnet tardó demasiado en confirmar.", en: "Testnet took too long to confirm." },
      {
        es: "La operación pudo entrar igual. Actualiza el saldo antes de reintentar para no repetirla.",
        en: "The operation may have gone through anyway. Refresh the balance before retrying so you don't repeat it.",
      },
    );
  }
  const detalle = e?.message ? e.message.slice(0, 220) : "";
  return out(
    "error",
    { es: "Algo falló al hablar con la testnet.", en: "Something went wrong talking to testnet." },
    {
      es: "Reintenta en unos segundos." + (detalle ? ` Detalle técnico: ${detalle}` : ""),
      en: "Retry in a few seconds." + (detalle ? ` Technical detail: ${detalle}` : ""),
    },
  );
}
