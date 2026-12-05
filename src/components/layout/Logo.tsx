/* Marca propia: una "M" hecha de dos órbitas que se cruzan (dos cuentas que se pagan),
   con un punto que es el pago en tránsito. */
export function Logo({ withText = true }: { withText?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--accent)" />
        <path
          d="M8 22V11.5c0-1 1.2-1.5 1.9-.8L16 17l6.1-6.3c.7-.7 1.9-.2 1.9.8V22"
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="17" r="2.2" fill="var(--gold)" stroke="var(--accent-ink)" strokeWidth="1.2" />
      </svg>
      {withText && (
        <span className="font-display text-lg font-bold tracking-tight text-ink">
          Mongli<span className="text-accent">.mou</span>
        </span>
      )}
    </span>
  );
}
