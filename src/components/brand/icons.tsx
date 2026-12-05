/* Íconos propios de Mongli (24×24, trazo redondeado, currentColor).
   Banana = dinero que se mueve; liana = conexión; huella = identidad. */

type P = { className?: string; strokeWidth?: number };

function Svg({ className = "size-6", strokeWidth = 1.8, children }: P & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Pagos: una banana en movimiento. */
export const IconBanana = (p: P) => (
  <Svg {...p}>
    <path d="M4.5 14.5c3.4 4 10.3 3.6 13.6-1.6 1.5-2.4 1.9-5.1 1.3-7.7" />
    <path d="M7.2 13.6c3.3 1.8 7.6.9 9.7-2.8" />
    <path d="M19.4 5.2 20.6 3.4" />
    <path d="M4.5 14.5 3.4 15" />
  </Svg>
);

/** Dispersión: racimo de bananas. */
export const IconBunch = (p: P) => (
  <Svg {...p}>
    <path d="M12 4.5v3" />
    <path d="M12 7.5c-3.8.6-6.6 4.6-6.4 10.2" />
    <path d="M12 7.5c-.9 3.8-.6 8.4 1 11.9" />
    <path d="M12 7.5c3.2 1.6 5.4 5.6 5.6 9.7" />
    <path d="M10.2 4.5h3.6" />
  </Svg>
);

/** Cuenta / wallet: cara de mono. */
export const IconMonkey = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12.5" r="7" />
    <path d="M5 11.3a2.4 2.4 0 1 1 0 4.6" />
    <path d="M19 11.3a2.4 2.4 0 1 0 0 4.6" />
    <path d="M9.3 16.1c1.6 1.4 3.8 1.4 5.4 0" />
    <path d="M9.5 11.2h.01M14.5 11.2h.01" strokeWidth={2.6} />
    <path d="m9.8 6.4 1.1-1 1.1 1.1 1.1-1.1 1.1 1" />
  </Svg>
);

/** Passkey: huella de mano de mono. */
export const IconPaw = (p: P) => (
  <Svg {...p}>
    <path d="M8.2 20c-2.2-1-3-3.2-2.2-5.3l1.3-3.3c.6-1.4 2.2-2 3.5-1.4l.9.4c.8.3 1.7.3 2.5 0l.9-.4c1.3-.6 2.9 0 3.5 1.4l1.3 3.3c.8 2.1 0 4.3-2.2 5.3-2.3 1-6 1-8.5 0Z" />
    <path d="M7.4 6.6v.01M10.6 4.6v.01M13.9 4.6v.01M17.1 6.6v.01" strokeWidth={3} />
  </Svg>
);

/** Rampa: puente de liana entre dos orillas (pesos ↔ cripto). */
export const IconBridge = (p: P) => (
  <Svg {...p}>
    <path d="M3 8v11M21 8v11" />
    <path d="M3 9c3 6 15 6 18 0" />
    <path d="M3 15h18" />
    <path d="M7.5 12.6V15M12 13.5V15M16.5 12.6V15" />
  </Svg>
);

/** KYC / seguridad: escudo con banana. */
export const IconShield = (p: P) => (
  <Svg {...p}>
    <path d="M12 3.2 5 6v5.6c0 4.3 2.9 7.6 7 9.2 4.1-1.6 7-4.9 7-9.2V6l-7-2.8Z" />
    <path d="M8.8 12.9c1.6 2 4.8 1.9 6.4-.5.6-.9.8-2 .6-3" />
  </Svg>
);

/** Correo verificado. */
export const IconMailCheck = (p: P) => (
  <Svg {...p}>
    <path d="M20 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7" />
    <path d="m3.5 6.5 8.5 6 8.5-6" />
    <path d="m15.5 18 2 2 3.5-4" />
  </Svg>
);

/** Webhooks: liana que termina en gancho. */
export const IconVineHook = (p: P) => (
  <Svg {...p}>
    <path d="M6 3c0 3 2.5 3.5 2.5 6S6 12 6 15a5 5 0 0 0 10 0v-2" />
    <path d="m13.5 15.5 2.5-2.5 2.5 2.5" />
    <path d="M8.5 6.5c1.4-.2 2.4-1 2.8-2.2" />
  </Svg>
);

/** Ledger: libro de doble partida. */
export const IconLedger = (p: P) => (
  <Svg {...p}>
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H12v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Z" />
    <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H12v16h6.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" />
    <path d="M7 8.5h2M7 12h2M15 8.5h2M15 12h2" />
  </Svg>
);

/** Gas patrocinado: banana con energía. */
export const IconEnergy = (p: P) => (
  <Svg {...p}>
    <path d="M5 15c3 3.6 9.2 3.3 12.2-1.4 1.4-2.2 1.7-4.6 1.2-7" />
    <path d="m11.5 7-2 3.5h3l-2 3.5" />
    <path d="M18.4 6.6 19.5 5" />
  </Svg>
);

/** Links de cobro: eslabones de liana. */
export const IconVineLink = (p: P) => (
  <Svg {...p}>
    <path d="M9.5 14.5 14.5 9.5" />
    <path d="M10.5 6.5 12 5a4 4 0 0 1 5.7 5.7L16.2 12" />
    <path d="M13.5 17.5 12 19a4 4 0 0 1-5.7-5.7L7.8 12" />
    <path d="M17.5 3.5c.8.3 1.4.9 1.7 1.7" />
  </Svg>
);

/** Red: palmera con nodos. */
export const IconNetwork = (p: P) => (
  <Svg {...p}>
    <path d="M12 21v-9" />
    <path d="M12 12c-1-3-4-4.5-7.5-3.5M12 12c1-3 4-4.5 7.5-3.5M12 12c-.5-3.5 1-6.5 4-8M12 12c.5-3.5-1-6.5-4-8" />
    <circle cx="4.5" cy="8.5" r="1" fill="currentColor" />
    <circle cx="19.5" cy="8.5" r="1" fill="currentColor" />
  </Svg>
);

/** Código / API: llaves con hojita. */
export const IconCode = (p: P) => (
  <Svg {...p}>
    <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
    <path d="M13.5 5 10.5 19" />
  </Svg>
);
