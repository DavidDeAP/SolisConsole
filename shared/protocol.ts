import type {
  ArenaSnapshot,
  ControllerHudState,
  MatchPhase,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerSlot,
} from './game/types.js';
import type {
  ImpostorHostAction,
  ImpostorPrivatePayload,
  ImpostorPublicSnapshot,
} from './games/impostor/types.js';
import type {
  GolfAimPreview,
  GolfHostAction,
  GolfShotPayload,
  GolfSnapshot,
} from './games/golf/types.js';

export * from './game/types.js';
export * from './game/weapons.js';
export * from './games/registry.js';
export * from './games/brawler/maps.js';
export * from './games/impostor/types.js';
export * from './games/impostor/words.js';
export * from './games/golf/types.js';
export * from './games/golf/modifiers.js';
export * from './games/golf/holes.js';

export const MAX_ROOM_PLAYERS = 20;

/**
 * Paleta de 20 colores vibrantes y contrastados para salas grandes (El Impostor).
 * Los slots 1–4 coinciden exactamente con PLAYER_COLORS de Solis Arena.
 */
export const EXTENDED_SLOT_COLORS: string[] = [
  '#FF4D3D', // 1 - Coral
  '#2979FF', // 2 - Azul eléctrico
  '#FFB300', // 3 - Amarillo sol
  '#00C853', // 4 - Verde menta
  '#E040FB', // 5 - Orquídea
  '#00B8D4', // 6 - Turquesa
  '#FF6D00', // 7 - Naranja
  '#651FFF', // 8 - Índigo
  '#C51162', // 9 - Frambuesa
  '#00BFA5', // 10 - Jade
  '#AA00FF', // 11 - Amatista
  '#D50000', // 12 - Carmesí
  '#2962FF', // 13 - Cobalto
  '#64DD17', // 14 - Lima
  '#FFD600', // 15 - Canario
  '#FF3D00', // 16 - Bermellón
  '#304FFE', // 17 - Zafiro
  '#0091EA', // 18 - Celeste
  '#AEEA00', // 19 - Pistacho
  '#8D6E63', // 20 - Terracota suave
];

export function getSlotColor(slot: number): string {
  return EXTENDED_SLOT_COLORS[(Math.max(1, slot) - 1) % EXTENDED_SLOT_COLORS.length];
}

export type ConsoleMode = 'welcome' | 'hub' | 'game';

export type HubDirection = 'up' | 'down' | 'left' | 'right';

export type HapticKind =
  | 'fire'
  | 'hit'
  | 'pickup'
  | 'dash'
  | 'super'
  | 'elim'
  | 'victory'
  | 'nav'
  | 'locked'
  | 'turn'
  | 'reveal';

export interface LobbySlotInfo {
  slot: number;
  name: string;
  color: string;
  connected: boolean;
  ready: boolean;
  isBot: boolean;
  id: string;
}

export interface HubToast {
  slotIndex: number;
  text: string;
  seq: number;
}

export interface RoomSnapshot {
  code: string;
  createdAt: number;
  hostConnected: boolean;
  mode: ConsoleMode;
  activeGameId: string | null;
  hubCursorIndex: number;
  hubToast: HubToast | null;
  hostSlot: number;
  /** Sub-fase cuando hay un juego tipo Arena activo */
  phase: MatchPhase;
  slots: Record<number, LobbySlotInfo>;
  playerCount: number;
  canStart: boolean;
}

export interface JoinRoomPayload {
  code: string;
  name?: string;
  clientId?: string;
}

export interface HapticEventPayload {
  slot: number;
  kind: HapticKind;
  pattern: number | number[];
}

export interface NetworkInfoResponse {
  port: number;
  origin: string;
  lanUrls: string[];
  isHttps: boolean;
  nodeEnv: string;
}

export interface RoomActionResult<T = RoomSnapshot> {
  ok: boolean;
  error?: string;
  data?: T;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'arena:snapshot': (snapshot: ArenaSnapshot) => void;
  'controller:hud': (hud: ControllerHudState) => void;
  'controller:haptic': (payload: HapticEventPayload) => void;
  'impostor:snapshot': (snapshot: ImpostorPublicSnapshot) => void;
  'impostor:private': (payload: ImpostorPrivatePayload) => void;
  'golf:snapshot': (snapshot: GolfSnapshot) => void;
  'room:closed': (payload: { code: string; reason: string }) => void;
  'ping:pong': (clientTs: number) => void;
}

export interface ClientToServerEvents {
  'host:create': (
    payload: { preferredCode?: string } | undefined,
    ack: (res: RoomActionResult<RoomSnapshot>) => void,
  ) => void;
  'player:join': (
    payload: JoinRoomPayload,
    ack: (res: RoomActionResult<{ room: RoomSnapshot; slot: number; name: string }>) => void,
  ) => void;
  'player:update_name': (payload: { name: string }) => void;

  // ----- Controles de Hub (Menú 3×3) -----
  'hub:enter': () => void;
  'hub:navigate': (payload: { direction?: HubDirection; index?: number }) => void;
  'hub:select': (payload?: { index?: number }) => void;
  'game:return_to_hub': () => void;

  // ----- Controles de Solis Arena (casilla 01) -----
  'lobby:ready': (payload: { ready: boolean }) => void;
  'lobby:add_bot': (ack?: (res: RoomActionResult<RoomSnapshot>) => void) => void;
  'lobby:remove_bot': (payload?: { slot?: PlayerSlot }) => void;
  'lobby:start': (ack?: (res: RoomActionResult<RoomSnapshot>) => void) => void;
  'match:rematch': (ack?: (res: RoomActionResult<RoomSnapshot>) => void) => void;
  'match:to_lobby': () => void;
  'match:input': (payload: PlayerInputPayload) => void;
  'match:action': (payload: PlayerActionPayload) => void;

  // ----- Controles de El Impostor (casilla 02) -----
  'impostor:request_state': () => void;
  'impostor:seen': () => void;
  'impostor:host_action': (payload: ImpostorHostAction) => void;

  // ----- Controles de Solis Golf (casilla 03) -----
  'golf:request_state': () => void;
  'golf:aim': (payload: { angle: number; power: number; active: boolean }) => void;
  'golf:map_preview': (payload: { active: boolean }) => void;
  'golf:shoot': (payload: GolfShotPayload) => void;
  'golf:select_target': (payload: { targetSlot: number }) => void;
  'golf:host_action': (payload: GolfHostAction) => void;

  'ping:check': (clientTs: number) => void;
}

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}
