/* Indicador de carga de Mongli: una banana que gira y se «pela» con el progreso.
   Solo CSS (transform/opacity), respeta prefers-reduced-motion. */

export function BananaSpinner({ className = "size-5", label }: { className?: string; label?: string }) {
  return (
    <span role={label ? "status" : undefined} className="inline-flex items-center gap-2">
      <svg viewBox="0 0 24 24" className={`banana-spin ${className}`} aria-hidden>
        <path
          d="M4.5 14.5c3.4 4 10.3 3.6 13.6-1.6 1.5-2.4 1.9-5.1 1.3-7.7"
          fill="none"
          stroke="currentColor"
          strokeOpacity=".25"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          className="banana-dash"
          d="M4.5 14.5c3.4 4 10.3 3.6 13.6-1.6 1.5-2.4 1.9-5.1 1.3-7.7"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          pathLength={100}
        />
        <path d="M19.4 5.2 20.6 3.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {label && <span>{label}</span>}
    </span>
  );
}

/** Tres bananas que rebotan: carga de página o sección. */
export function BananaDots({ label = "Cargando" }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-end gap-1.5 text-banana">
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 24 24" className="banana-bounce size-5" style={{ animationDelay: `${i * 0.12}s` }} aria-hidden>
          <path d="M4.5 14.5c3.4 4 10.3 3.6 13.6-1.6 1.5-2.4 1.9-5.1 1.3-7.7" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      ))}
      <span className="sr-only">{label}</span>
    </span>
  );
}
