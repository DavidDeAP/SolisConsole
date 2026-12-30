/**
 * Ilustración editorial geométrica a ancho completo para la casilla 02 ("El Impostor").
 * Estética de juego de mesa moderno: sin emojis, sin neón, encaje limpio Edge-to-Edge.
 */
export function ImpostorThumbnail() {
  return (
    <svg
      viewBox="0 0 320 150"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="El Impostor miniatura"
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <linearGradient id="impBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#26233A" />
          <stop offset="100%" stopColor="#1B192B" />
        </linearGradient>
      </defs>

      {/* Mesa de juego de mesa oscura cálida */}
      <rect width="320" height="150" fill="url(#impBg)" />

      {/* Patrón sutil de rombos de baraja */}
      <g opacity="0.08" fill="#FFFDF7">
        <path d="M24 26L30 34L24 42L18 34Z" />
        <path d="M294 26L300 34L294 42L288 34Z" />
        <path d="M40 112L46 120L40 128L34 120Z" />
        <path d="M280 110L286 118L280 126L274 118Z" />
      </g>

      {/* Halo cálido central */}
      <circle cx="160" cy="76" r="64" fill="rgba(255, 77, 61, 0.14)" />

      {/* Carta izquierda boca abajo (turquesa) */}
      <g transform="rotate(-18 98 86)">
        <rect x="74" y="42" width="48" height="72" rx="8" fill="#00A878" stroke="#1E1B2E" strokeWidth="3.5" />
        <rect x="81" y="49" width="34" height="58" rx="4" fill="none" stroke="rgba(255,253,247,0.55)" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="98" cy="78" r="8" fill="#FFFDF7" opacity="0.85" />
      </g>

      {/* Carta derecha boca abajo (crema/dorada) */}
      <g transform="rotate(18 222 86)">
        <rect x="198" y="42" width="48" height="72" rx="8" fill="#FFB300" stroke="#1E1B2E" strokeWidth="3.5" />
        <rect x="205" y="49" width="34" height="58" rx="4" fill="none" stroke="rgba(30,27,46,0.32)" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="222" cy="78" r="8" fill="#FFFDF7" opacity="0.9" />
      </g>

      {/* Carta protagonista central en bermellón */}
      <g transform="translate(160, 74)">
        <rect x="-34" y="-48" width="68" height="96" rx="11" fill="#FF4D3D" stroke="#FFFDF7" strokeWidth="3.5" />
        <rect x="-27" y="-41" width="54" height="82" rx="6" fill="none" stroke="rgba(255,253,247,0.45)" strokeWidth="2" />

        {/* Silueta misteriosa con sombrero y antifaz */}
        <path
          d="M-19 26C-19 11 -10 4 0 4C10 4 19 11 19 26Z"
          fill="#1E1B2E"
        />
        <circle cx="0" cy="-6" r="12" fill="#FFFDF7" stroke="#1E1B2E" strokeWidth="2.5" />
        {/* Antifaz */}
        <rect x="-12" y="-11" width="24" height="8" rx="4" fill="#1E1B2E" />
        <circle cx="-5" cy="-7" r="2.2" fill="#FF4D3D" />
        <circle cx="5" cy="-7" r="2.2" fill="#FF4D3D" />
        {/* Sombrero fedora geométrico */}
        <rect x="-20" y="-19" width="40" height="5" rx="2.5" fill="#1E1B2E" />
        <path d="M-12 -19L-9 -31H9L12 -19Z" fill="#1E1B2E" />
        <rect x="-10" y="-23" width="20" height="3.5" fill="#FFB300" />
      </g>
    </svg>
  );
}
