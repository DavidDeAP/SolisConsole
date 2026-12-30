import type {
  GolfAimPreview,
  GolfHostAction,
  GolfShotPayload,
  GolfSnapshot,
} from '../../../../shared/games/golf/types.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../../../shared/protocol.js';
import { GolfSimulation } from './GolfSimulation.js';

export interface GolfSessionHooks {
  onSnapshot: (snapshot: GolfSnapshot) => void;
  onHaptic: (payload: HapticEventPayload) => void;
}

export class GolfSession {
  public readonly gameId = 'golf';
  private readonly sim: GolfSimulation;

  constructor(hooks: GolfSessionHooks) {
    this.sim = new GolfSimulation({
      onSnapshot: hooks.onSnapshot,
      onHaptic: hooks.onHaptic,
    });
  }

  public syncPlayers(slots: Record<number, LobbySlotInfo>): void {
    this.sim.syncLobbyPlayers(slots);
  }

  public onPlayerLeft(slot: number): void {
    this.sim.removePlayer(slot);
  }

  public setAim(slot: number, aim: { angle: number; power: number; active: boolean } | null): void {
    this.sim.setAim(slot, aim);
  }

  public setMapOverview(slot: number, active: boolean): void {
    this.sim.setMapOverview(slot, active);
  }

  public shoot(slot: number, payload: GolfShotPayload): void {
    this.sim.shoot(slot, payload);
  }

  public selectTarget(slot: number, targetSlot: number): void {
    this.sim.selectTarget(slot, targetSlot);
  }

  public handleHostAction(
    action: GolfHostAction,
    isHost: boolean,
    slots: Record<number, LobbySlotInfo>,
  ): void {
    this.sim.handleHostAction(action, isHost, slots);
  }

  public tick(dt: number): void {
    this.sim.tick(dt);
  }

  public getSnapshot(): GolfSnapshot {
    return this.sim.getSnapshot();
  }

  public destroy(): void {
    // Cleanup handled by RoomManager
  }
}
