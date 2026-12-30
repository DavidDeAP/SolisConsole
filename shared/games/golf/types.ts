export type GolfPhase =
  | 'lobby'
  | 'playing'
  | 'roulette'
  | 'target_select'
  | 'hole_end'
  | 'finished';

export type GolfMatchLength = 5 | 9;

export interface Vec2 {
  x: number;
  y: number;
}

export interface GolfWallSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thickness?: number;
  restitution?: number;
  style?: 'wood' | 'stone' | 'bumper';
}

export interface GolfPolygonSurface {
  points: Vec2[];
}

export interface GolfZoneRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Dirección en radianes para zonas `boost` y `slope` */
  angle?: number;
  /** Intensidad de empuje / aceleración */
  strength?: number;
}

export interface GolfBumper {
  id: string;
  x: number;
  y: number;
  radius: number;
  restitution?: number;
}

export interface GolfMovingWall {
  id: string;
  /** Centro inicial */
  ax: number;
  ay: number;
  /** Centro final */
  bx: number;
  by: number;
  w: number;
  h: number;
  /** Velocidad angular en radianes/s (movimiento sinusoidal determinista) */
  speed: number;
  phase: number;
}

export interface GolfPortal {
  id: string;
  pairId: string;
  x: number;
  y: number;
  radius: number;
  color: string;
}

export interface GolfMysteryBox {
  id: string;
  x: number;
  y: number;
  radius?: number;
}

export interface GolfHoleDef {
  id: string;
  number: number;
  name: string;
  difficulty: 'Fácil' | 'Medio' | 'Difícil';
  par: number;
  tee: Vec2;
  cup: Vec2;
  fairway: GolfPolygonSurface[];
  walls: GolfWallSegment[];
  sand?: GolfZoneRect[];
  ice?: GolfZoneRect[];
  boosts?: GolfZoneRect[];
  slopes?: GolfZoneRect[];
  water?: GolfZoneRect[];
  bumpers?: GolfBumper[];
  movingWalls?: GolfMovingWall[];
  portals?: GolfPortal[];
  mysteryBoxes?: GolfMysteryBox[];
}

export type GolfModifierId =
  | 'self_reset'
  | 'sabotage_reset'
  | 'swap_positions'
  | 'rain_puddles'
  | 'shockwave'
  | 'extra_turn'
  | 'rivals_half'
  | 'tiny_balls'
  | 'giant_balls'
  | 'wind'
  | 'frozen_map'
  | 'pinball_walls'
  | 'sticky_brake'
  | 'giant_cup'
  | 'inverted_sling'
  | 'ghost_ball';

export type GolfWindDir = 'N' | 'S' | 'E' | 'W';

export interface GolfModifierDef {
  id: GolfModifierId;
  name: string;
  shortDesc: string;
  kind: 'instant' | 'timed';
  scope: 'self' | 'target' | 'map' | 'global' | 'rivals';
  turns: number;
  badgeText: string;
  accent: string;
}

export interface GolfActiveGlobalModifier {
  id: GolfModifierId;
  name: string;
  turnsLeft: number;
  accent: string;
  windDir?: GolfWindDir;
}

export interface GolfPlayerModifierEffect {
  id: GolfModifierId;
  name: string;
  turnsLeft: number;
  accent: string;
}

export interface GolfActiveModifiersState {
  globals: GolfActiveGlobalModifier[];
  windDir: GolfWindDir | null;
  cupRadiusScale: number;
  ballRadiusScale: number;
  frozenMap: boolean;
  pinballWalls: boolean;
  byPlayer: Record<number, GolfPlayerModifierEffect[]>;
}

export interface GolfRouletteState {
  slot: number;
  pickerName: string;
  pickerColor: string;
  candidates: GolfModifierId[];
  chosenId: GolfModifierId;
  elapsed: number;
  duration: number;
  /** Etiqueta de dirección si tocó Vendaval Lateral */
  windDir?: GolfWindDir;
}

export interface GolfTargetSelectState {
  pickerSlot: number;
  pickerName: string;
  pickerColor: string;
  modifierId: GolfModifierId;
  modifierName: string;
  remainingSec: number;
  totalSec: number;
  eligibleSlots: number[];
}

export interface GolfBallState {
  slot: number;
  name: string;
  color: string;
  isBot: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Última posición segura desde donde tiró (recolocación tras caer en agua) */
  lastSafeX: number;
  lastSafeY: number;
  /** Cooldown de portal para evitar bucles infinitos */
  portalCooldown: number;
  strokesThisHole: number;
  totalStrokes: number;
  sunk: boolean;
  maxedOut: boolean;
  sinkProgress: number;
  scoresByHole: number[];
  /** Estadísticas para los premios del podio */
  aces: number;
  birdies: number;
  bumps: number;
}

export interface GolfAimPreview {
  slot: number;
  angle: number;
  power: number;
  active: boolean;
}

export interface GolfEvent {
  type:
    | 'shot'
    | 'wall_hit'
    | 'ball_hit'
    | 'bumper_hit'
    | 'boost'
    | 'water_splash'
    | 'portal'
    | 'lip_out'
    | 'sunk'
    | 'max_strokes'
    | 'hole_change'
    | 'mystery_pickup'
    | 'modifier_trigger'
    | 'shockwave'
    | 'swap'
    | 'reset_to_tee'
    | 'extra_turn';
  slot?: number;
  targetSlot?: number;
  id?: string;
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  intensity?: number;
  strokes?: number;
  color?: string;
  text?: string;
}

export interface GolfAward {
  title: string;
  playerName: string;
  color: string;
  valueLabel: string;
}

export interface GolfResultRow {
  slot: number;
  name: string;
  color: string;
  isBot: boolean;
  totalStrokes: number;
  totalPar: number;
  diffToPar: number;
  scoresByHole: number[];
  aces: number;
  birdies: number;
  bumps: number;
  placement: number;
}

export interface GolfSnapshot {
  phase: GolfPhase;
  matchLength: GolfMatchLength;
  mysteryBoxesEnabled: boolean;
  holeIndex: number;
  holeDef: GolfHoleDef;
  pickedBoxIds: string[];
  dynamicWater: GolfZoneRect[];
  activeModifiers: GolfActiveModifiersState;
  roulette: GolfRouletteState | null;
  targetSelect: GolfTargetSelectState | null;
  lastModifierBanner: { name: string; desc: string; accent: string; seq: number } | null;
  lobbyNotice: string | null;
  holeParsPlayed: number[];
  holeEndProgress: number; // 0..1 barra discreta durante Scorecard
  simTime: number;
  parTotal: number;
  currentTurnSlot: number | null;
  waitingForStop: boolean;
  balls: GolfBallState[];
  aimPreview: GolfAimPreview | null;
  mapOverview: boolean;
  results: GolfResultRow[] | null;
  awards: GolfAward[] | null;
  events: GolfEvent[];
  eventSeq: number;
}

export interface GolfShotPayload {
  angle: number;
  power: number;
}

export type GolfHostAction =
  | { action: 'set_length'; matchLength: GolfMatchLength }
  | { action: 'set_mystery_boxes'; enabled: boolean }
  | { action: 'add_bot' }
  | { action: 'remove_bot'; slot?: number }
  | { action: 'start' }
  | { action: 'next_hole' }
  | { action: 'rematch' }
  | { action: 'back_to_lobby' };
