import type { PickupKind, PlayerSlot, WeaponId } from '@shared/game/types';
import { PLAYER_COLORS } from '@shared/game/weapons';

export function PlayerAvatar({ slot, size = 56, isBot = false }: { slot: PlayerSlot; size?: number; isBot?: boolean }) {
  const c = PLAYER_COLORS[slot];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <circle cx="32" cy="34" r="24" fill={c.hex} stroke="#1E1B2E" strokeWidth="4" />
      <path d="M 16 44 A 22 22 0 0 0 48 44" stroke={c.dark} strokeWidth="5" strokeLinecap="round" opacity="0.6" />
      <ellipse cx="22" cy="22" rx="7" ry="4" transform="rotate(-24 22 22)" fill="rgba(255,255,255,0.42)" />
      {isBot ? (
        <>
          <line x1="32" y1="4" x2="32" y2="11" stroke="#1E1B2E" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="32" cy="4" r="3.5" fill="#FFE066" stroke="#1E1B2E" strokeWidth="2.2" />
          <rect x="18" y="25" width="28" height="16" rx="6" fill="#1E1B2E" />
          <circle cx="26" cy="33" r="3.5" fill="#00E5FF" />
          <circle cx="38" cy="33" r="3.5" fill="#00E5FF" />
        </>
      ) : (
        <>
          <rect x="19" y="24" width="26" height="17" rx="8" fill="#FFFDF5" stroke="#1E1B2E" strokeWidth="3" />
          <circle cx="26.5" cy="32.5" r="3" fill="#1E1B2E" />
          <circle cx="37.5" cy="32.5" r="3" fill="#1E1B2E" />
          <circle cx="25.5" cy="31.2" r="1" fill="#FFFFFF" />
          <circle cx="36.5" cy="31.2" r="1" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}

export function WeaponIcon({ id, size = 24 }: { id: WeaponId; size?: number }) {
  switch (id) {
    case 'pistol':
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path d="M4 9H22V14H13L11 22H6.5L8.2 14H4V9Z" fill="#3A3E50" stroke="#1E1B2E" strokeWidth="2" strokeLinejoin="round" />
          <rect x="17" y="10.2" width="5" height="3.2" fill="#F5B700" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <rect x="3" y="8" width="22" height="5" rx="2" fill="#3A3E50" stroke="#1E1B2E" strokeWidth="2" />
          <rect x="3" y="14" width="22" height="5" rx="2" fill="#3A3E50" stroke="#1E1B2E" strokeWidth="2" />
          <rect x="8" y="7" width="8" height="14" rx="2" fill="#FF6B2B" stroke="#1E1B2E" strokeWidth="1.8" />
        </svg>
      );
    case 'sniper':
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <rect x="2" y="12" width="24" height="5" rx="2" fill="#2A3342" stroke="#1E1B2E" strokeWidth="2" />
          <rect x="9" y="7" width="9" height="4.5" rx="1.5" fill="#00C2FF" stroke="#1E1B2E" strokeWidth="1.8" />
          <circle cx="24" cy="14.5" r="2.2" fill="#00E5FF" />
        </svg>
      );
    case 'grenade':
      return (
        <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <circle cx="14" cy="16" r="8.5" fill="#FF3D7F" stroke="#1E1B2E" strokeWidth="2.2" />
          <rect x="11" y="4" width="6" height="5" rx="1.5" fill="#FFE066" stroke="#1E1B2E" strokeWidth="1.8" />
          <circle cx="11" cy="13" r="2.2" fill="rgba(255,255,255,0.45)" />
        </svg>
      );
  }
}

export function PickupIcon({ kind, weaponId, size = 24 }: { kind: PickupKind; weaponId?: WeaponId; size?: number }) {
  if (kind === 'weapon' && weaponId) return <WeaponIcon id={weaponId} size={size} />;
  if (kind === 'medkit') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="9" y="3" width="6" height="18" rx="1.5" fill="#00C853" stroke="#1E1B2E" strokeWidth="1.6" />
        <rect x="3" y="9" width="18" height="6" rx="1.5" fill="#00C853" stroke="#1E1B2E" strokeWidth="1.6" />
      </svg>
    );
  }
  if (kind === 'shield') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 2L20 6V12C20 17 16.2 20.4 12 22C7.8 20.4 4 17 4 12V6L12 2Z" fill="#00B0FF" stroke="#1E1B2E" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14 2L5 14H12L10 22L19 10H12L14 2Z" fill="#FFB300" stroke="#1E1B2E" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function CrownIcon({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 28" fill="none" aria-hidden="true">
      <path d="M3 23L6 6L13 14L18 3L23 14L30 6L33 23H3Z" fill="#FFD54F" stroke="#1E1B2E" strokeWidth="3" strokeLinejoin="round" />
      <rect x="3" y="21" width="30" height="5" rx="2" fill="#FFB300" stroke="#1E1B2E" strokeWidth="2.5" />
    </svg>
  );
}

export function DashIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 12H16M16 12L11 7M16 12L11 17" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 7H8M4 17H8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
    </svg>
  );
}

export function SuperIcon({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2L14.9 8.5L22 9.2L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.2L9.1 8.5L12 2Z" fill="currentColor" stroke="#1E1B2E" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function RotatePhoneIcon({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="14" y="22" width="38" height="24" rx="5" fill="#F2DEC0" stroke="#1E1B2E" strokeWidth="3.5" />
      <circle cx="46" cy="34" r="2.2" fill="#1E1B2E" />
      <path d="M18 14C24 8 36 8 44 13" stroke="#FF4D3D" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M43 7L45 14L38 15" stroke="#FF4D3D" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
