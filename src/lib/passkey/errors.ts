/* Traducción de errores de WebAuthn, smart-account-kit, Soroban y la testnet a algo que
   una persona entienda: qué pasó y qué hacer. Sin dependencias del SDK para poder
   importarlo de forma estática en el componente. */

/** Error ya traducido: lo que pasó y qué hacer, en español. */
export class PasskeyDemoError extends Error {
  constructor(
    public reason: string,
    public fix: string,
  ) {
    super(reason);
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

/** Códigos de error del contrato del activo nativo (SAC) de Soroban. */
const SAC_ERRORS: Record<number, [string, string]> = {
  6: ["La cuenta destino no existe en testnet.", "Usa una dirección G ya fondeada (o una C desplegada) e inténtalo de nuevo."],
  8: ["El monto no puede ser negativo.", "Escribe un monto mayor que cero."],
  10: [
    "La wallet no tiene saldo suficiente para ese pago.",
    "Pulsa «Fondear con XLM de prueba» o manda un monto menor.",
  ],
  13: ["La cuenta destino no existe en testnet o no acepta XLM.", "Revisa la dirección: debe ser una cuenta G fondeada o un contrato C."],
};

/** Nombres de error de los contratos de OpenZeppelin que vale la pena explicar. */
const CONTRACT_NAMES: Record<string, [string, string]> = {
  SignatureExpired: ["La firma de la passkey expiró antes de llegar a la red.", "Vuelve a firmar; la firma dura cerca de una hora."],
  InvalidSignature: ["El contrato rechazó la firma de la passkey.", "Vuelve a intentarlo; si persiste, crea una wallet nueva."],
  ContextRuleNotFound: ["La wallet no tiene una regla que autorice esta operación.", "Crea una wallet nueva desde esta página."],
  UnvalidatedContext: ["Ninguna regla de la wallet autorizó esta operación.", "Vuelve a firmar con la misma passkey con la que creaste la wallet."],
};

export function explainPasskeyError(err: unknown): Explained {
  if (err instanceof PasskeyDemoError) return { kind: "error", cause: err.reason, fix: err.fix };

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
    return {
      kind: "cancelled",
      cause: "Se canceló la passkey.",
      fix: "Cerraste el diálogo o se acabó el tiempo. No se creó ni firmó nada; puedes intentarlo otra vez cuando quieras.",
    };
  }
  if (name === "InvalidStateError" || cause?.name === "InvalidStateError") {
    return {
      kind: "error",
      cause: "Este dispositivo ya tiene esa passkey registrada.",
      fix: "Usa otro nombre de usuario de prueba o «Ya tengo una passkey» para reconectar.",
    };
  }
  if (name === "SecurityError" || cause?.name === "SecurityError") {
    return {
      kind: "error",
      cause: "El navegador bloqueó la passkey por seguridad.",
      fix: "Las passkeys solo funcionan en HTTPS o en localhost, y no dentro de algunos iframes. Abre la página directamente.",
    };
  }
  if (
    name === "ConstraintError" ||
    cause?.name === "ConstraintError" ||
    /did not provide a public key|not an uncompressed P-256|valid P-256/i.test(msg)
  ) {
    return {
      kind: "error",
      cause: "Tu dispositivo no pudo crear una passkey compatible.",
      fix: "Hace falta una passkey con verificación (huella, rostro o PIN) y llave P-256. Prueba con el gestor de passkeys del sistema o con otro dispositivo.",
    };
  }
  if (e?.code === 4003 || name === "NotSupportedError" || /not supported|WebAuthn is not/i.test(msg)) {
    return {
      kind: "error",
      cause: "Este navegador no soporta passkeys.",
      fix: "Prueba con Chrome, Safari, Edge o Firefox recientes, en un dispositivo con huella, rostro o PIN.",
    };
  }

  // 2. El kit no pudo comprobar de forma segura que la wallet es de esa passkey.
  if (
    /^Wallet(Provenance|Ownership|Ambiguous|CodeNotAccepted)Error$/.test(name) ||
    /birth claim|birth provenance|Birth verification failed|No immutable birth|not one exact live signer|not the wallet's immutable|runs unaccepted code/i.test(msg)
  ) {
    return {
      kind: "error",
      cause: "No pudimos comprobar en la red que esa wallet es de tu passkey.",
      fix:
        "Para conectar sin datos guardados, el kit necesita que el indexador público de testnet confirme cómo nació la wallet, y a veces tarda o no la tiene. Reintenta en unos minutos; si sigue igual, crea una wallet nueva.",
    };
  }

  // 3. Errores de contrato ya decodificados por el kit (OpenZeppelin, verificador WebAuthn).
  if (e?.contractErrorName && CONTRACT_NAMES[e.contractErrorName]) {
    const [c, f] = CONTRACT_NAMES[e.contractErrorName];
    return { kind: "error", cause: c, fix: f, code: `${e.contractErrorName} (#${e.contractCode})` };
  }
  if (e?.contractErrorName) {
    return {
      kind: "error",
      cause: `El contrato de la wallet rechazó la operación (${e.contractErrorName}).`,
      fix: "Revisa los datos e inténtalo de nuevo.",
      code: `#${e.contractCode}`,
    };
  }

  // 4. Errores de Soroban en texto: Error(Contract, #N) del SAC y fallas de presupuesto.
  const contract = /Error\(Contract, #(\d+)\)/.exec(msg);
  if (contract) {
    const n = Number(contract[1]);
    const known = SAC_ERRORS[n];
    if (known) return { kind: "error", cause: known[0], fix: known[1], code: `Error(Contract, #${n})` };
    return {
      kind: "error",
      cause: `Un contrato rechazó la operación (código #${n}).`,
      fix: "Revisa la dirección y el monto e inténtalo de nuevo.",
      code: `Error(Contract, #${n})`,
    };
  }
  if (/Error\(Budget|ExceededLimit|resource limit/i.test(msg)) {
    return { kind: "error", cause: "La operación excedió los recursos de Soroban.", fix: "Reintenta; si persiste, es un problema de la testnet." };
  }
  if (/Error\(Auth|InvalidAction|require_auth|auth/i.test(msg) && /Simulation failed|HostError/i.test(msg)) {
    return {
      kind: "error",
      cause: "La red no aceptó la autorización de la passkey.",
      fix: "Vuelve a firmar. Si persiste, crea una wallet nueva (la testnet pudo reiniciarse).",
    };
  }
  if (/txBadSeq|tx_bad_seq/i.test(msg)) {
    return { kind: "error", cause: "La secuencia de la cuenta de comisiones cambió.", fix: "Reintenta: armamos la transacción otra vez." };
  }
  if (/txInsufficientBalance|insufficient/i.test(msg)) {
    return { kind: "error", cause: "La cuenta de comisiones se quedó sin saldo.", fix: "Recarga la página para crear otra con Friendbot." };
  }
  if (/TRY_AGAIN_LATER|\b429\b|Too Many Requests/i.test(msg)) {
    return { kind: "error", cause: "El RPC de testnet está saturado.", fix: "Espera unos segundos y reintenta." };
  }
  if (/Refused by fee payer/i.test(msg)) {
    return {
      kind: "error",
      cause: "La cuenta de comisiones se negó a enviar esta operación.",
      fix: "Solo paga operaciones firmadas por tu passkey o por el despliegue de la wallet. Recarga la página y vuelve a intentarlo.",
    };
  }
  if (/indexer/i.test(msg)) {
    return {
      kind: "error",
      cause: "El indexador público de testnet no respondió.",
      fix: "Lo usamos solo para encontrar tu wallet desde otro navegador. Reintenta en unos minutos.",
    };
  }
  if (/not found on-chain|may not have been deployed/i.test(msg)) {
    return {
      kind: "error",
      cause: "La wallet guardada ya no existe en testnet.",
      fix: "La testnet se reinicia de vez en cuando y borra todo. Olvida esta wallet y crea una nueva.",
    };
  }
  if (
    err instanceof TypeError ||
    e?.code === "ERR_NETWORK" ||
    /Failed to fetch|fetch failed|Network ?Error|Load failed|ECONNREFUSED|ENOTFOUND|ECONNRESET/i.test(msg)
  ) {
    return {
      kind: "error",
      cause: "No pudimos conectar con la testnet de Stellar.",
      fix: "Revisa tu conexión o si un bloqueador corta soroban-testnet.stellar.org o friendbot.stellar.org.",
    };
  }
  if (/timed out|timeout|confirmation/i.test(msg) || name === "TimeoutError" || name === "AbortError") {
    return {
      kind: "error",
      cause: "La testnet tardó demasiado en confirmar.",
      fix: "La operación pudo entrar igual. Actualiza el saldo antes de reintentar para no repetirla.",
    };
  }
  return {
    kind: "error",
    cause: "Algo falló al hablar con la testnet.",
    fix: "Reintenta en unos segundos." + (e?.message ? ` Detalle técnico: ${e.message.slice(0, 220)}` : ""),
  };
}
