import type {
  ArenaSnapshot,
  ControllerHudState,
  MatchPhase,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerSlot,
} from '../../../shared/game/types.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../../shared/protocol.js';

export interface GameSessionCallbacks {
  onHaptic: (payload: HapticEventPayload) => void;
  onPhaseChange: (phase: MatchPhase) => void;
}

/**
 * Interfaz común de sesión de juego en el servidor.
 * Permite añadir nuevos juegos al Hub 3×3 sin tocar RoomManager ni el protocolo base.
 */
export interface IGameSession {
  readonly gameId: string;
  getPhase(): MatchPhase;
  init(participants: LobbySlotInfo[]): void;
  resetToLobby(): void;
  handleInput(slot: PlayerSlot, payload: PlayerInputPayload): void;
  handleAction(slot: PlayerSlot, payload: PlayerActionPayload): void;
  onPlayerLeft(slot: PlayerSlot): void;
  tick(dt: number): void;
  getSnapshot(): ArenaSnapshot;
  getControllerHud(slot: PlayerSlot): ControllerHudState | null;
  destroy(): void;
}

export interface GameModule {
  readonly id: string;
  createSession(callbacks: GameSessionCallbacks): IGameSession;
}
