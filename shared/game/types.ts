export type PlayerSlot = 1 | 2 | 3 | 4;

export type MatchPhase = 'lobby' | 'countdown' | 'playing' | 'victory';

export type WeaponId = 'pistol' | 'shotgun' | 'sniper' | 'grenade';

export type PickupKind = 'weapon' | 'medkit' | 'shield' | 'speed';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CameraConfig {
  mode: 'shared-topdown' | 'split-screen';
  /** Slot focal cuando el renderer opera en pantalla dividida futura */
  focusSlots?: PlayerSlot[];
}

export interface PlayerColorSpec {
  slot: PlayerSlot;
  hex: string;
  dark: string;
  light: string;
  soft: string;
  label: string;
  defaultName: string;
  avatarId: 'coral' | 'volt' | 'sun' | 'mint';
}

export const MAX_PLAYERS = 4;

export const PLAYER_COLORS: Record<PlayerSlot, PlayerColorSpec> = {
  1: {
    slot: 1,
    hex: '#FF4D3D',
    dark: '#C92C1E',
    light: '#FF8A7D',
    soft: 'rgba(255, 77, 61, 0.18)',
    label: 'P1',
    defaultName: 'Rojo',
    avatarId: 'coral',
  },
  2: {
    slot: 2,
    hex: '#2979FF',
    dark: '#144EC0',
    light: '#78ADFF',
    soft: 'rgba(41, 121, 255, 0.18)',
    label: 'P2',
    defaultName: 'Azul',
    avatarId: 'volt',
  },
  3: {
    slot: 3,
    hex: '#FFB300',
    dark: '#C47F00',
    light: '#FFD566',
    soft: 'rgba(255, 179, 0, 0.2)',
    label: 'P3',
    defaultName: 'Sol',
    avatarId: 'sun',
  },
  4: {
    slot: 4,
    hex: '#00C853',
    dark: '#008E3A',
    light: '#64E696',
    soft: 'rgba(0, 200, 83, 0.18)',
    label: 'P4',
    defaultName: 'Menta',
    avatarId: 'mint',
  },
};

export interface WallObstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Altura en unidades de mundo (3D-ready; <= 1.0 permite lanzar granadas por encima) */
  height: number;
  style: 'terracotta' | 'stone' | 'pillar';
}

export interface BushZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpawnPad {
  id: string;
  x: number;
  y: number;
  kind: 'player' | 'weapon' | 'item';
}

export interface ArenaMapDefinition {
  id: string;
  name: string;
  width: number;
  height: number;
  walls: WallObstacle[];
  bushes: BushZone[];
  playerSpawns: Array<{ slot: PlayerSlot; x: number; y: number }>;
  cratePositions: Array<{ x: number; y: number }>;
  weaponPads: Array<{ x: number; y: number; weaponId: WeaponId }>;
  itemPads: Array<{ x: number; y: number; kind: Exclude<PickupKind, 'weapon'> }>;
}

export interface CrateState {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

export interface PickupState {
  id: string;
  kind: PickupKind;
  weaponId?: WeaponId;
  x: number;
  y: number;
  z: number;
  bobPhase: number;
}

export interface ProjectileState {
  id: string;
  ownerSlot: PlayerSlot;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  /** Para granadas: coordenadas de impacto proyectadas */
  targetX?: number;
  targetY?: number;
  blastRadius?: number;
  age: number;
  maxAge: number;
}

export interface FighterStats {
  slot: PlayerSlot;
  name: string;
  isBot: boolean;
  color: string;
  kills: number;
  damageDealt: number;
  cratesBroken: number;
  weaponsUsed: WeaponId[];
  survivalTimeSec: number;
  placement: number;
}

export interface FighterState {
  slot: PlayerSlot;
  name: string;
  isBot: boolean;
  color: string;
  alive: boolean;
  /** Posición en coordenadas de mundo (3D-ready) */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  /** Ángulo actual del cuerpo/arma en radianes */
  aimAngle: number;
  /** Vector normalizado del joystick derecho mientras se apunta */
  isAiming: boolean;
  aimPower: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  shieldTimer: number;
  speedTimer: number;
  weaponId: WeaponId;
  ammo: number;
  maxAmmo: number;
  fireCooldown: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashTimer: number;
  superCharge: number; // 0..100
  inBush: boolean;
  /** Visible a enemigos lejanos (se revela temporalmente al disparar) */
  revealedTimer: number;
  hitFlash: number;
  recoil: number;
  walkCycle: number;
  kills: number;
  damageDealt: number;
  cratesBroken: number;
}

export interface StormState {
  centerX: number;
  centerY: number;
  currentRadius: number;
  targetRadius: number;
  startRadius: number;
  active: boolean;
  /** Segundos restantes hasta que empiece la tormenta */
  startsInSec: number;
  dps: number;
}

export type WorldEvent =
  | {
      type: 'shot';
      slot: PlayerSlot;
      weaponId: WeaponId;
      x: number;
      y: number;
      angle: number;
    }
  | {
      type: 'hit';
      targetSlot: PlayerSlot;
      amount: number;
      x: number;
      y: number;
      source: 'weapon' | 'storm' | 'explosion' | 'super';
      shielded: boolean;
    }
  | {
      type: 'crate_hit';
      crateId: string;
      x: number;
      y: number;
      amount: number;
    }
  | {
      type: 'crate_break';
      x: number;
      y: number;
    }
  | {
      type: 'explosion';
      x: number;
      y: number;
      radius: number;
      kind: 'grenade' | 'super';
      color?: string;
    }
  | {
      type: 'pickup';
      slot: PlayerSlot;
      kind: PickupKind;
      weaponId?: WeaponId;
      x: number;
      y: number;
    }
  | {
      type: 'heal';
      slot: PlayerSlot;
      amount: number;
      x: number;
      y: number;
    }
  | {
      type: 'dash';
      slot: PlayerSlot;
      x: number;
      y: number;
      angle: number;
    }
  | {
      type: 'elimination';
      victimSlot: PlayerSlot;
      victimName: string;
      killerSlot: PlayerSlot | null;
      killerName: string | null;
      weaponId?: WeaponId | 'storm';
      x: number;
      y: number;
    }
  | {
      type: 'countdown_tick';
      value: number; // 3, 2, 1, 0 (GO)
    };

export interface ArenaSnapshot {
  tick: number;
  serverTime: number;
  phase: MatchPhase;
  elapsedSec: number;
  countdownValue: number;
  mapId: string;
  mapName: string;
  mapTagline: string;
  worldWidth: number;
  worldHeight: number;
  fighters: FighterState[];
  projectiles: ProjectileState[];
  crates: CrateState[];
  pickups: PickupState[];
  storm: StormState;
  events: WorldEvent[];
  winnerSlot: PlayerSlot | null;
  roundSummary: FighterStats[] | null;
}

export interface NearbyPickupHud {
  id: string;
  kind: PickupKind;
  weaponId?: WeaponId;
  label: string;
}

export interface ControllerHudState {
  phase: MatchPhase;
  slot: PlayerSlot;
  alive: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  speedActive: boolean;
  weaponId: WeaponId;
  weaponName: string;
  ammo: number;
  maxAmmo: number;
  dashReadyRatio: number; // 0..1
  superCharge: number; // 0..100
  nearbyPickup: NearbyPickupHud | null;
  kills: number;
  aliveCount: number;
  winnerSlot: PlayerSlot | null;
  placement: number | null;
  damageDealt: number;
  stormActive: boolean;
  countdownValue: number;
}

export interface PlayerInputPayload {
  moveX: number; // -1..1
  moveY: number; // -1..1
  aimX: number; // -1..1
  aimY: number; // -1..1
  aiming: boolean;
}

export type PlayerActionKind = 'fire' | 'quick_fire' | 'pickup' | 'dash' | 'super';

export interface PlayerActionPayload {
  action: PlayerActionKind;
  angle?: number;
  power?: number; // 0..1 para lanzamiento de granada
}
