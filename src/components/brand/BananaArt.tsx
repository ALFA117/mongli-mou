/* Banana ilustrada (SVG con volumen) para fondos, estados y decoración.
   El id del degradado se recibe para no chocar cuando hay varias en la página. */
export function BananaArt({ id, className = "" }: { id: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff1a6" />
          <stop offset="0.45" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#e0a800" />
        </linearGradient>
        <linearGradient id={`${id}-shade`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M12.5 13.5c-3 13 1.5 27 12 34.5 8 5.7 17.6 6.6 25.6 4.4 2.6-.7 2.7-3.6.4-4.2-10-2.6-18.6-8.6-24.3-17.6-3.2-5.1-5-10.7-5.4-16.4-.2-2.8-7.6-3.6-8.3-.7Z"
        fill={`url(#${id}-body)`}
      />
      <path
        d="M14.4 16.5c.3 9.5 4.4 19 12.2 25.4"
        fill="none"
        stroke={`url(#${id}-shade)`}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M12.6 14.2c-.6-3.4.2-6.2 2.4-8.2l3.6 1.4c-1.6 2.2-2 4.6-1.6 7.4Z" fill="#7a5a12" />
      <path d="M50.4 48.2c1.6.5 2.6 1.6 2.4 3.2l-2.5 1.1c-.4-1.5-1.1-2.6-2.4-3.4Z" fill="#5a3d0c" />
    </svg>
  );
}

/* Banana con grosor real en CSS 3D: varias capas apiladas en Z para que al girar no se vuelva una línea. */
export function Banana3D({ id, size = 64, spin = 18, tilt = -20 }: { id: string; size?: number; spin?: number; tilt?: number }) {
  const layers = [-3, -1.5, 0, 1.5, 3];
  return (
    <div style={{ width: size, height: size, perspective: 600 }}>
      <div
        className="banana-3d relative size-full"
        style={{ ["--spin" as string]: `${spin}s`, ["--tilt" as string]: `${tilt}deg` }}
      >
        {layers.map((z, i) => (
          <div key={z} style={{ transform: `translateZ(${z * (size / 64)}px)`, filter: i === 2 ? undefined : "brightness(0.82)" }}>
            <BananaArt id={`${id}-${i}`} className="size-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
