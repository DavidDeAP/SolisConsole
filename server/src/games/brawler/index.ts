import type {
  ArenaSnapshot,
  ControllerHudState,
  MatchPhase,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerSlot,
} from '../../../../shared/game/types.js';
import type { LobbySlotInfo } from '../../../../shared/protocol.js';
import { ArenaSimulation } from '../../simulation.js';
import type { GameModule, GameSessionCallbacks, IGameSession } from '../types.js';

class BrawlerSession implements IGameSession {
  public readonly gameId = 'brawler';
  private readonly sim: ArenaSimulation;

  constructor(callbacks: GameSessionCallbacks) {
    this.sim = new ArenaSimulation(callbacks);
  }

  public getPhase(): MatchPhase {
    return this.sim.getPhase();
  }

  public init(participants: LobbySlotInfo[]): void {
    this.sim.startRound(participants);
  }

  public resetToLobby(): void {
    this.sim.resetToLobby();
  }

  public handleInput(slot: PlayerSlot, payload: PlayerInputPayload): void {
    this.sim.setInput(slot, payload);
  }

  public handleAction(slot: PlayerSlot, payload: PlayerActionPayload): void {
    this.sim.performAction(slot, payload);
  }

  public onPlayerLeft(slot: PlayerSlot): void {
    this.sim.removePlayerMidMatch(slot);
  }

  public tick(dt: number): void {
    this.sim.step(dt);
  }

  public getSnapshot(): ArenaSnapshot {
    return this.sim.getSnapshot();
  }

  public getControllerHud(slot: PlayerSlot): ControllerHudState | null {
    return this.sim.getControllerHud(slot);
  }

  public destroy(): void {
    this.sim.resetToLobby();
  }
}

export const BrawlerGameModule: GameModule = {
  id: 'brawler',
  createSession(callbacks) {
    return new BrawlerSession(callbacks);
  },
};
