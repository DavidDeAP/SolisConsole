import type {
  ImpostorHostAction,
  ImpostorPrivatePayload,
  ImpostorPublicSnapshot,
} from '../../../../shared/games/impostor/types.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../../../shared/protocol.js';
import { ImpostorSimulation } from './ImpostorSimulation.js';

export interface ImpostorSessionHooks {
  onPublicSnapshot: (snapshot: ImpostorPublicSnapshot) => void;
  onPrivatePayload: (socketId: string, payload: ImpostorPrivatePayload) => void;
  onHaptic: (payload: HapticEventPayload) => void;
}

/**
 * Wrapper modular de sesión para El Impostor.
 * Separado del bucle 40 Hz de Solis Arena: solo emite eventos cuando cambia el estado.
 */
export class ImpostorSession {
  public readonly gameId = 'impostor';
  private readonly sim: ImpostorSimulation;

  constructor(hooks: ImpostorSessionHooks) {
    this.sim = new ImpostorSimulation({
      onPublicUpdate: hooks.onPublicSnapshot,
      onPrivateUpdate: hooks.onPrivatePayload,
      onHaptic: hooks.onHaptic,
    });
  }

  public syncPlayers(slots: Record<number, LobbySlotInfo>): void {
    this.sim.syncLobbyPlayers(slots);
  }

  public onPlayerLeft(slot: number): void {
    this.sim.removePlayer(slot);
  }

  public markSeen(slot: number): void {
    this.sim.markSeen(slot);
  }

  public handleHostAction(payload: ImpostorHostAction, isHost: boolean): void {
    this.sim.handleHostAction(payload, isHost);
  }

  public getPublicSnapshot(): ImpostorPublicSnapshot {
    return this.sim.getPublicSnapshot();
  }

  public emitPrivateTo(slot: number): void {
    this.sim.emitCurrentPrivateTo(slot);
  }

  public destroy(): void {
    this.sim.destroy();
  }
}
