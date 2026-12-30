import type { PickupKind, WeaponId } from './types.js';
export { PLAYER_COLORS } from './types.js';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  maxAmmo: number; // -1 = infinita
  damage: number;
  pellets: number;
  spreadRad: number;
  projectileSpeed: number;
  projectileRadius: number;
  range: number;
  fireCooldown: number;
  knockback: number;
  color: string;
  accent: string;
  blastRadius?: number;
  arcHeight?: number;
  flightTimeMin?: number;
  flightTimeMax?: number;
}

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 960;
export const WORLD_MARGIN = 44;

export const FIGHTER_RADIUS = 24;
export const FIGHTER_MAX_HP = 100;
export const FIGHTER_BASE_SPEED = 295;
export const FIGHTER_SPEED_BOOST_MULT = 1.36;
export const FIGHTER_DASH_SPEED = 860;
export const FIGHTER_DASH_DURATION = 0.16;
export const FIGHTER_DASH_COOLDOWN = 2.6;

export const PICKUP_INTERACT_RADIUS = 84;
export const AUTO_ITEM_PICKUP_RADIUS = 42;
export const CRATE_SIZE = 54;
export const CRATE_MAX_HP = 60;

export const STORM_DELAY_SEC = 25;
export const STORM_SHRINK_DURATION_SEC = 48;
export const STORM_MIN_RADIUS = 135;
export const STORM_BASE_DPS = 12;

export const ITEM_LABELS: Record<Exclude<PickupKind, 'weapon'>, string> = {
  medkit: 'Botiquín',
  shield: 'Escudo',
  speed: 'Turbo',
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'shotgun', 'sniper', 'grenade'];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'Pistola Táctica',
    shortName: 'Pistola',
    maxAmmo: -1,
    damage: 19,
    pellets: 1,
    spreadRad: 0.035,
    projectileSpeed: 820,
    projectileRadius: 7,
    range: 560,
    fireCooldown: 0.27,
    knockback: 120,
    color: '#F5B700',
    accent: '#FFF3C4',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Escopeta de Cono',
    shortName: 'Escopeta',
    maxAmmo: 6,
    damage: 14,
    pellets: 5,
    spreadRad: 0.62,
    projectileSpeed: 740,
    projectileRadius: 6,
    range: 315,
    fireCooldown: 0.62,
    knockback: 230,
    color: '#FF6B2B',
    accent: '#FFD3B8',
  },
  sniper: {
    id: 'sniper',
    name: 'Rifle Láser',
    shortName: 'Láser',
    maxAmmo: 5,
    damage: 50,
    pellets: 1,
    spreadRad: 0.0,
    projectileSpeed: 1380,
    projectileRadius: 6.5,
    range: 880,
    fireCooldown: 0.85,
    knockback: 310,
    color: '#00C2FF',
    accent: '#D6F6FF',
  },
  grenade: {
    id: 'grenade',
    name: 'Mortero',
    shortName: 'Mortero',
    maxAmmo: 4,
    damage: 56,
    pellets: 1,
    spreadRad: 0,
    projectileSpeed: 540,
    projectileRadius: 11,
    range: 520,
    fireCooldown: 0.96,
    knockback: 360,
    color: '#FF3D7F',
    accent: '#FFD1E0',
    blastRadius: 118,
    arcHeight: 155,
    flightTimeMin: 0.42,
    flightTimeMax: 0.86,
  },
};

export const PICKABLE_WEAPONS: WeaponId[] = ['shotgun', 'sniper', 'grenade'];
