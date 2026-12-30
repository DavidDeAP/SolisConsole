/**
 * Ilustración SVG a ancho completo para la casilla 03 ("Solis Golf").
 * Green ondulado soleado, banderín bermellón y pelota trazando rebote discontinuo.
 */
export function SolisGolfThumbnail() {
  return (
    <svg
      viewBox="0 0 320 150"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Solis Golf miniatura"
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <linearGradient id="puttFairway" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35BD69" />
          <stop offset="100%" stopColor="#239650" />
        </linearGradient>
      </defs>

      {/* Fondo de madera / borde soleado */}
      <rect width="320" height="150" fill="#D49556" />

      {/* Green interior con rayas de césped */}
      <rect x="14" y="14" width="292" height="122" rx="18" fill="url(#puttFairway)" stroke="#1E1B2E" strokeWidth="4" />
      <g opacity="0.16" fill="#FFFFFF">
        <rect x="16" y="16" width="44" height="118" />
        <rect x="104" y="16" width="44" height="118" />
        <rect x="192" y="16" width="44" height="118" />
      </g>

      {/* Curva ondulada más clara del green */}
      <ellipse cx="236" cy="76" rx="58" ry="44" fill="#52D17E" opacity="0.6" />

      {/* Bumper de madera superior en ángulo */}
      <path d="M128 16L164 46L200 16Z" fill="#C9733C" stroke="#1E1B2E" strokeWidth="3.5" strokeLinejoin="round" />

      {/* Línea discontinua de rebote (bank shot) */}
      <path
        d="M72 96L158 49L236 78"
        fill="none"
        stroke="#FFFDF7"
        strokeWidth="4"
        strokeDasharray="7 7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Hoyo + banderín bermellón */}
      <ellipse cx="236" cy="78" rx="13" ry="9" fill="#1E1B2E" />
      <line x1="236" y1="78" x2="236" y2="22" stroke="#1E1B2E" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M236 22L276 34L236 46Z" fill="#FF4D3D" stroke="#1E1B2E" strokeWidth="3" strokeLinejoin="round" />

      {/* Pelota blanca con sombra */}
      <ellipse cx="73" cy="105" rx="11" ry="6" fill="rgba(30,27,46,0.28)" />
      <circle cx="72" cy="96" r="11" fill="#FFFDF7" stroke="#1E1B2E" strokeWidth="3" />
      <circle cx="68.5" cy="92.5" r="3" fill="rgba(255,255,255,0.9)" />
      <circle cx="75.5" cy="99" r="1.4" fill="rgba(30,27,46,0.18)" />
    </svg>
  );
}
