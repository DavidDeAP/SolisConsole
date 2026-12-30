import type { GolfModifierId } from '@shared/protocol';

interface GolfModifierIconProps {
  id: GolfModifierId | 'mystery';
  size?: number;
}

/**
 * Iconos vectoriales limpios estilo consola/juego de mesa para los 16 modificadores
 * y la Caja Misteriosa (sin emojis ni arte neón).
 */
export function GolfModifierIcon({ id, size = 36 }: GolfModifierIconProps) {
  const s = { width: size, height: size, viewBox: '0 0 40 40', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' };
  const ink = '#1E1B2E';

  switch (id) {
    case 'mystery':
      return (
        <svg {...s}>
          <rect x="4" y="4" width="32" height="32" rx="8" fill="#FFE066" stroke={ink} strokeWidth="3.2" />
          <path d="M15 15.5C15 12.2 17.3 10.5 20.2 10.5C23.1 10.5 25.2 12.3 25.2 14.9C25.2 17.6 22.8 18.6 21.1 19.7C20.3 20.3 20 21 20 22.3" stroke={ink} strokeWidth="3.6" strokeLinecap="round" />
          <circle cx="20" cy="27.5" r="2.2" fill={ink} />
        </svg>
      );
    case 'self_reset':
    case 'sabotage_reset':
      return (
        <svg {...s}>
          <path d="M29 20C29 25 25 29 20 29C15 29 11 25 11 20C11 15 15 11 20 11H26" stroke={ink} strokeWidth="3.4" strokeLinecap="round" />
          <path d="M22 7L27 11L22 15" stroke={ink} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20" cy="20" r="4" fill={id === 'self_reset' ? '#FF4D3D' : '#E53935'} stroke={ink} strokeWidth="2.4" />
        </svg>
      );
    case 'swap_positions':
      return (
        <svg {...s}>
          <path d="M8 14H30M30 14L24 8M30 14L24 20" stroke="#8E24AA" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M32 26H10M10 26L16 20M10 26L16 32" stroke={ink} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'rain_puddles':
      return (
        <svg {...s}>
          <path d="M20 7C20 7 11 18 11 24C11 29 15 33 20 33C25 33 29 29 29 24C29 18 20 7 20 7Z" fill="#29B6F6" stroke={ink} strokeWidth="3" />
          <path d="M16 24C16 26.2 17.8 28 20 28" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'shockwave':
      return (
        <svg {...s}>
          <circle cx="20" cy="20" r="15" stroke="#FF6D00" strokeWidth="2.8" strokeDasharray="4 4" />
          <circle cx="20" cy="20" r="10" stroke={ink} strokeWidth="2.8" />
          <circle cx="20" cy="20" r="4.5" fill="#FF6D00" stroke={ink} strokeWidth="2.4" />
        </svg>
      );
    case 'extra_turn':
      return (
        <svg {...s}>
          <polygon points="10,8 28,20 10,32" fill="#00C853" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <line x1="30" y1="9" x2="30" y2="31" stroke={ink} strokeWidth="3.4" strokeLinecap="round" />
        </svg>
      );
    case 'rivals_half':
      return (
        <svg {...s}>
          <rect x="6" y="13" width="28" height="14" rx="7" fill="#FFFDF7" stroke={ink} strokeWidth="3" />
          <rect x="8.5" y="15.5" width="12" height="9" rx="4.5" fill="#D84315" />
          <line x1="20" y1="8" x2="20" y2="32" stroke={ink} strokeWidth="2.6" strokeDasharray="3 3" />
        </svg>
      );
    case 'tiny_balls':
      return (
        <svg {...s}>
          <circle cx="20" cy="20" r="14" stroke={ink} strokeWidth="2.4" strokeDasharray="4 4" />
          <circle cx="20" cy="20" r="6" fill="#7E57C2" stroke={ink} strokeWidth="3" />
        </svg>
      );
    case 'giant_balls':
      return (
        <svg {...s}>
          <circle cx="20" cy="20" r="14" fill="#F59E0B" stroke={ink} strokeWidth="3.4" />
          <circle cx="15" cy="15" r="3.5" fill="rgba(255,255,255,0.65)" />
        </svg>
      );
    case 'wind':
      return (
        <svg {...s}>
          <path d="M6 14H26C28.8 14 31 11.8 31 9C31 7 29.5 6 27.8 6" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M6 21H32C34 21 35.5 22.4 35.5 24.4C35.5 26.2 34 27.6 32 27.6" stroke="#0288D1" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M10 29H24" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'frozen_map':
      return (
        <svg {...s}>
          <line x1="20" y1="6" x2="20" y2="34" stroke="#00ACC1" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="6" y1="20" x2="34" y2="20" stroke="#00ACC1" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="10" y1="10" x2="30" y2="30" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="30" y1="10" x2="10" y2="30" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'pinball_walls':
      return (
        <svg {...s}>
          <rect x="6" y="6" width="28" height="28" rx="6" fill="#FCE4EC" stroke="#EC407A" strokeWidth="3.6" />
          <path d="M11 26L20 12L29 26" stroke={ink} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20" cy="12" r="3" fill="#EC407A" stroke={ink} strokeWidth="2" />
        </svg>
      );
    case 'sticky_brake':
      return (
        <svg {...s}>
          <rect x="7" y="10" width="26" height="20" rx="10" fill="#8D6E63" stroke={ink} strokeWidth="3" />
          <line x1="14" y1="15" x2="14" y2="25" stroke="#FFFDF7" strokeWidth="3.4" strokeLinecap="round" />
          <line x1="26" y1="15" x2="26" y2="25" stroke="#FFFDF7" strokeWidth="3.4" strokeLinecap="round" />
        </svg>
      );
    case 'giant_cup':
      return (
        <svg {...s}>
          <circle cx="20" cy="20" r="14" fill="#14121F" stroke="#FFB300" strokeWidth="4.4" />
          <circle cx="20" cy="20" r="8" stroke="#FFFFFF" strokeWidth="2.4" strokeDasharray="3 3" />
        </svg>
      );
    case 'inverted_sling':
      return (
        <svg {...s}>
          <path d="M12 14L20 6L28 14" stroke="#C2185B" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M28 26L20 34L12 26" stroke={ink} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="20" y1="7" x2="20" y2="33" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'ghost_ball':
      return (
        <svg {...s}>
          <path d="M11 31V18C11 12.5 15 8.5 20 8.5C25 8.5 29 12.5 29 18V31L25 27.5L20 31L15 27.5L11 31Z" fill="#C5CAE9" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="16.5" cy="18" r="2" fill={ink} />
          <circle cx="23.5" cy="18" r="2" fill={ink} />
        </svg>
      );
  }
}
