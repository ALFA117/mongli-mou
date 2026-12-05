/* Marca de Mongli: cara de mono geométrica. El mechón y las cejas dibujan una «M»;
   la sonrisa es una banana. Funciona a 16 px (favicon) y en grande. */

export function MonkeyMark({ className = "size-9", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <rect width="48" height="48" rx="14" fill="var(--banana)" />
      {/* orejas */}
      <circle cx="9.5" cy="25" r="6" fill="var(--fur)" />
      <circle cx="38.5" cy="25" r="6" fill="var(--fur)" />
      <circle cx="9.8" cy="25" r="3" fill="var(--skin)" />
      <circle cx="38.2" cy="25" r="3" fill="var(--skin)" />
      {/* cabeza */}
      <circle cx="24" cy="25.5" r="14" fill="var(--fur)" />
      {/* máscara */}
      <path
        d="M24 19.5c1.6-2.6 4.1-3.7 6.6-3.2 3.3.7 4.9 4 4.2 7.2-.3 1.3-.2 2.4.4 3.7 1.7 3.9-1.4 8.6-11.2 8.6s-12.9-4.7-11.2-8.6c.6-1.3.7-2.4.4-3.7-.7-3.2.9-6.5 4.2-7.2 2.5-.5 5 .6 6.6 3.2Z"
        fill="var(--skin)"
      />
      {/* M del mechón */}
      <path d="M17.5 14.2 21 11l3 3.4 3-3.4 3.5 3.2" fill="none" stroke="var(--fur-dark)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      {/* ojos */}
      <circle cx="19.6" cy="23" r="2" fill="var(--ink-dark)" />
      <circle cx="28.4" cy="23" r="2" fill="var(--ink-dark)" />
      <circle cx="20.3" cy="22.3" r=".6" fill="#fff" />
      <circle cx="29.1" cy="22.3" r=".6" fill="#fff" />
      {/* sonrisa-banana */}
      <path d="M18.6 29.6c2.9 3 7.9 3 10.8 0" fill="none" stroke="var(--fur-dark)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ withText = true, size = "size-9" }: { withText?: boolean; size?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <MonkeyMark className={size} />
      {withText && (
        <span className="font-display text-[1.15rem] font-bold tracking-[-0.02em] text-ink">
          mongli<span className="text-banana-fg">.mou</span>
        </span>
      )}
    </span>
  );
}
