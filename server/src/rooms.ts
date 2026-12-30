import {
  GAME_SLOTS,
  MAX_PLAYERS,
  MAX_ROOM_PLAYERS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  getSlotByIndex,
  getSlotColor,
  normalizeRoomCode,
  type ConsoleMode,
  type GolfHostAction,
  type GolfShotPayload,
  type GolfSnapshot,
  type HapticEventPayload,
  type HubDirection,
  type HubToast,
  type ImpostorHostAction,
  type ImpostorPrivatePayload,
  type ImpostorPublicSnapshot,
  type LobbySlotInfo,
  type MatchPhase,
  type PlayerActionPayload,
  type PlayerInputPayload,
  type PlayerSlot,
  type RoomSnapshot,
} from '../../shared/protocol.js';
import { ImpostorSession } from './games/impostor/index.js';
import { GolfSession } from './games/golf/index.js';
import { GAME_MODULES } from './games/index.js';
import type { IGameSession } from './games/types.js';

const BOT_NAMES = ['Bolt', 'Terra', 'Nexo', 'Kuma'];
const ROOM_ORPHAN_TTL_MS = 10 * 60 * 1000;

interface ManagedRoom {
  code: string;
  createdAt: number;
  hostSocketId: string | null;
  mode: ConsoleMode;
  activeGameId: string | null;
  hubCursorIndex: number;
  hubToast: HubToast | null;
  toastSeq: number;
  slots: Record<number, LobbySlotInfo>;
  clientIdToSlot: Map<string, number>;
  activeSession: IGameSession | null;
  impostorSession: ImpostorSession | null;
  golfSession: GolfSession | null;
  cleanupTimer: NodeJS.Timeout | null;
  hudAccum: number;
}

export interface SocketMembership {
  roomCode: string;
  role: 'host' | 'player';
  slot?: number;
}

export interface RoomManagerEvents {
  onRoomState: (roomCode: string, snapshot: RoomSnapshot) => void;
  onHaptic: (roomCode: string, targetSocketId: string, payload: HapticEventPayload) => void;
  onImpostorSnapshot: (roomCode: string, snapshot: ImpostorPublicSnapshot) => void;
  onImpostorPrivate: (socketId: string, payload: ImpostorPrivatePayload) => void;
  onGolfSnapshot: (roomCode: string, snapshot: GolfSnapshot) => void;
}

/**
 * RoomManager multipropósito (hasta 20 jugadores en sala).
 * - Para `Solis Arena` (brawler): solo los slots 1–4 juegan; 5–20 quedan en espectador limpio.
 * - Para `El Impostor`: todos los jugadores humanos (3–20) participan con roles estrictamente privados.
 */
export class RoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly membership = new Map<string, SocketMembership>();

  constructor(private readonly hooks: RoomManagerEvents) {}

  public createOrClaimHostRoom(hostSocketId: string, preferredCode?: string): RoomSnapshot {
    const prev = this.membership.get(hostSocketId);
    if (prev && prev.role === 'host') {
      const prevRoom = this.rooms.get(prev.roomCode);
      if (prevRoom && prevRoom.hostSocketId === hostSocketId) {
        prevRoom.hostSocketId = null;
        this.scheduleCleanup(prevRoom);
      }
      this.membership.delete(hostSocketId);
    }

    const normalizedPreferred = preferredCode ? normalizeRoomCode(preferredCode) : '';
    let room: ManagedRoom | undefined;

    if (normalizedPreferred.length === ROOM_CODE_LENGTH) {
      const existing = this.rooms.get(normalizedPreferred);
      if (existing && (!existing.hostSocketId || existing.hostSocketId === hostSocketId)) {
        room = existing;
      } else if (!existing) {
        room = this.createRoomRecord(normalizedPreferred, hostSocketId);
      }
    }

    if (!room) {
      room = this.createRoomRecord(this.generateUniqueCode(), hostSocketId);
    }

    room.hostSocketId = hostSocketId;
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    this.membership.set(hostSocketId, { roomCode: room.code, role: 'host' });
    return this.toSnapshot(room);
  }

  public joinPlayer(
    socketId: string,
    rawCode: string,
    rawName?: string,
    clientId?: string,
  ): { ok: true; room: RoomSnapshot; slot: number; name: string } | { ok: false; error: string } {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== ROOM_CODE_LENGTH) {
      return { ok: false, error: 'El código de sala debe tener 4 letras.' };
    }

    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `La sala ${code} no existe o ha expirado.` };
    }

    const baseName = (rawName ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!baseName) {
      return { ok: false, error: 'Escribe tu nombre antes de entrar.' };
    }

    this.leaveSocket(socketId);

    const safeClientId = (clientId ?? '').trim().slice(0, 64);
    let slot: number | null = null;
    if (safeClientId) {
      const prevSlot = room.clientIdToSlot.get(safeClientId);
      if (prevSlot && room.slots[prevSlot] && !room.slots[prevSlot].isBot) {
        // Reconexión: reutilizar el slot anterior y desvincular el socket antiguo
        const oldSocketId = room.slots[prevSlot].id;
        if (oldSocketId && oldSocketId !== socketId) {
          this.membership.delete(oldSocketId);
        }
        slot = prevSlot;
      }
    }

    if (!slot) {
      slot = this.findAvailableSlot(room, MAX_ROOM_PLAYERS);
    }
    if (!slot) {
      const botSlot = this.findLastBotSlot(room);
      if (botSlot) {
        delete room.slots[botSlot];
        slot = botSlot;
      } else {
        return { ok: false, error: `La sala está llena (máximo ${MAX_ROOM_PLAYERS} jugadores).` };
      }
    }

    const cleanedName = this.dedupePlayerName(room, baseName, slot);

    room.slots[slot] = {
      slot,
      id: socketId,
      name: cleanedName,
      color: getSlotColor(slot),
      connected: true,
      ready: room.slots[slot]?.ready ?? false,
      isBot: false,
    };
    if (safeClientId) {
      room.clientIdToSlot.set(safeClientId, slot);
    }

    this.membership.set(socketId, { roomCode: code, role: 'player', slot });
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    if (room.impostorSession) {
      room.impostorSession.syncPlayers(room.slots);
    }
    if (room.golfSession) {
      room.golfSession.syncPlayers(room.slots);
    }

    return { ok: true, room: this.toSnapshot(room), slot, name: cleanedName };
  }

  public updatePlayerName(socketId: string, rawName: string): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return null;
    const room = this.rooms.get(member.roomCode);
    const info = room?.slots[member.slot];
    if (!room || !info || info.isBot) return null;

    const base = rawName.trim().replace(/\s+/g, ' ').slice(0, 16);
    if (base) {
      info.name = this.dedupePlayerName(room, base, member.slot);
      if (room.impostorSession) {
        room.impostorSession.syncPlayers(room.slots);
      }
      if (room.golfSession) {
        room.golfSession.syncPlayers(room.slots);
      }
    }
    return this.toSnapshot(room);
  }

  private dedupePlayerName(room: ManagedRoom, baseName: string, excludeSlot?: number): string {
    const taken = new Set(
      Object.values(room.slots)
        .filter((s) => s && !s.isBot && s.slot !== excludeSlot)
        .map((s) => s.name.toLowerCase()),
    );
    if (!taken.has(baseName.toLowerCase())) return baseName;
    for (let n = 2; n <= 99; n += 1) {
      const suffix = ` ${n}`;
      const candidate = `${baseName.slice(0, Math.max(1, 16 - suffix.length)).trim()}${suffix}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return baseName;
  }

  public enterHub(socketId: string): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room) return null;
    if (room.mode === 'welcome') {
      room.mode = 'hub';
      room.hubToast = null;
    }
    return this.toSnapshot(room);
  }

  public navigateHub(
    socketId: string,
    payload: { direction?: HubDirection; index?: number },
  ): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room || room.mode !== 'hub') return null;

    const cur = room.hubCursorIndex;
    const col = cur % 3;
    const row = Math.floor(cur / 3);
    let next = cur;

    if (typeof payload.index === 'number' && payload.index >= 0 && payload.index < GAME_SLOTS.length) {
      next = Math.floor(payload.index);
    } else if (payload.direction) {
      switch (payload.direction) {
        case 'left':
          next = row * 3 + ((col + 2) % 3);
          break;
        case 'right':
          next = row * 3 + ((col + 1) % 3);
          break;
        case 'up':
          next = ((row + 2) % 3) * 3 + col;
          break;
        case 'down':
          next = ((row + 1) % 3) * 3 + col;
          break;
      }
    }

    if (next !== cur) {
      room.hubCursorIndex = next;
      const hostPlayer = room.slots[this.getHostPlayerSlot(room)];
      if (hostPlayer && !hostPlayer.isBot) {
        this.hooks.onHaptic(room.code, hostPlayer.id, {
          slot: hostPlayer.slot,
          kind: 'nav',
          pattern: 10,
        });
      }
    }

    return this.toSnapshot(room);
  }

  public selectHubSlot(socketId: string, indexOverride?: number): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room || room.mode !== 'hub') return null;

    const targetIndex =
      typeof indexOverride === 'number' && indexOverride >= 0 && indexOverride < GAME_SLOTS.length
        ? Math.floor(indexOverride)
        : room.hubCursorIndex;
    room.hubCursorIndex = targetIndex;

    const slotDef = getSlotByIndex(targetIndex);
    const hostPlayer = room.slots[this.getHostPlayerSlot(room)];

    if (slotDef.status !== 'playable') {
      room.toastSeq += 1;
      room.hubToast = {
        slotIndex: targetIndex,
        text: `Ranura ${slotDef.code} disponible — Próximamente`,
        seq: room.toastSeq,
      };
      if (hostPlayer && !hostPlayer.isBot) {
        this.hooks.onHaptic(room.code, hostPlayer.id, {
          slot: hostPlayer.slot,
          kind: 'locked',
          pattern: [18, 30, 18],
        });
      }
      return this.toSnapshot(room);
    }

    this.destroyActiveSessions(room);

    if (slotDef.id === 'golf') {
      room.golfSession = new GolfSession({
        onSnapshot: (snap) => {
          this.hooks.onGolfSnapshot(room.code, snap);
        },
        onHaptic: (payload) => {
          const info = room.slots[payload.slot];
          if (info && !info.isBot) {
            this.hooks.onHaptic(room.code, info.id, payload);
          }
        },
      });
      room.activeGameId = 'golf';
      room.mode = 'game';
      room.hubToast = null;
      room.golfSession.syncPlayers(room.slots);
      return this.toSnapshot(room);
    }

    if (slotDef.id === 'impostor') {
      room.impostorSession = new ImpostorSession({
        onPublicSnapshot: (snap) => {
          this.hooks.onImpostorSnapshot(room.code, snap);
        },
        onPrivatePayload: (targetSocketId, payload) => {
          this.hooks.onImpostorPrivate(targetSocketId, payload);
        },
        onHaptic: (payload) => {
          const info = room.slots[payload.slot];
          if (info && !info.isBot) {
            this.hooks.onHaptic(room.code, info.id, payload);
          }
        },
      });
      room.activeGameId = 'impostor';
      room.mode = 'game';
      room.hubToast = null;
      room.impostorSession.syncPlayers(room.slots);
      return this.toSnapshot(room);
    }

    const module = GAME_MODULES[slotDef.id];
    if (!module) return this.toSnapshot(room);

    room.activeSession = module.createSession({
      onHaptic: (payload) => {
        const info = room.slots[payload.slot];
        if (info && !info.isBot) {
          this.hooks.onHaptic(room.code, info.id, payload);
        }
      },
      onPhaseChange: () => {
        this.hooks.onRoomState(room.code, this.toSnapshot(room));
      },
    });
    room.activeGameId = slotDef.id;
    room.mode = 'game';
    room.hubToast = null;

    for (const s of Object.values(room.slots)) {
      if (s && !s.isBot) s.ready = false;
    }

    return this.toSnapshot(room);
  }

  public returnToHub(socketId: string): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room) return null;

    this.destroyActiveSessions(room);
    room.activeGameId = null;
    room.mode = 'hub';
    room.hubToast = null;

    for (const key of Object.keys(room.slots)) {
      const slotNum = Number(key);
      if (room.slots[slotNum]?.isBot) {
        delete room.slots[slotNum];
      } else if (room.slots[slotNum]) {
        room.slots[slotNum].ready = false;
      }
    }

    return this.toSnapshot(room);
  }

  // ----- Eventos de Solis Putt (casilla 03, 60 Hz) -----
  public getGolfSnapshotForSocket(socketId: string): GolfSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    return room?.golfSession?.getSnapshot() ?? null;
  }

  public setGolfAim(socketId: string, aim: { angle: number; power: number; active: boolean } | null): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.golfSession?.setAim(member.slot, aim);
  }

  public setGolfMapOverview(socketId: string, active: boolean): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.golfSession?.setMapOverview(member.slot, active);
  }

  public golfShoot(socketId: string, payload: GolfShotPayload): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.golfSession?.shoot(member.slot, payload);
  }

  public golfSelectTarget(socketId: string, targetSlot: number): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.golfSession?.selectTarget(member.slot, targetSlot);
  }

  public handleGolfHostAction(socketId: string, action: GolfHostAction): void {
    const member = this.membership.get(socketId);
    if (!member) return;
    const room = this.rooms.get(member.roomCode);
    if (!room?.golfSession) return;
    const isHost = member.role === 'host' || member.slot === this.getHostPlayerSlot(room);
    room.golfSession.handleHostAction(action, isHost, room.slots);
  }

  public tickGolf(dt: number): void {
    for (const room of this.rooms.values()) {
      if (room.mode === 'game' && room.activeGameId === 'golf' && room.golfSession) {
        room.golfSession.tick(dt);
      }
    }
  }

  // ----- Eventos de El Impostor -----
  public getImpostorSnapshotForSocket(socketId: string): ImpostorPublicSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    return room?.impostorSession?.getPublicSnapshot() ?? null;
  }

  public emitImpostorPrivateIfNeeded(socketId: string): void {
    const member = this.membership.get(socketId);
    if (!member || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.impostorSession?.emitPrivateTo(member.slot);
  }

  public markImpostorSeen(socketId: string): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return;
    const room = this.rooms.get(member.roomCode);
    room?.impostorSession?.markSeen(member.slot);
  }

  public handleImpostorHostAction(socketId: string, payload: ImpostorHostAction): void {
    const member = this.membership.get(socketId);
    if (!member) return;
    const room = this.rooms.get(member.roomCode);
    if (!room?.impostorSession) return;
    const hostSlot = this.getHostPlayerSlot(room);
    const isHost = member.role === 'host' || member.slot === hostSlot;
    room.impostorSession.handleHostAction(payload, isHost);
  }

  // ----- Eventos de Solis Arena (máximo 4 combatientes activos) -----
  public setReady(socketId: string, ready: boolean): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot) return null;
    const room = this.rooms.get(member.roomCode);
    const info = room?.slots[member.slot];
    if (!room || !info || info.isBot) return null;

    info.ready = Boolean(ready);
    return this.toSnapshot(room);
  }

  public addBot(socketId: string): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const member = this.membership.get(socketId);
    if (!member) return { ok: false, error: 'No perteneces a ninguna sala.' };
    const room = this.rooms.get(member.roomCode);
    if (!room) return { ok: false, error: 'Sala no encontrada.' };
    if (room.activeSession && room.activeSession.getPhase() !== 'lobby') {
      return { ok: false, error: 'Solo puedes añadir bots en el lobby.' };
    }

    const slot = this.findAvailableSlot(room, MAX_PLAYERS);
    if (!slot) {
      return { ok: false, error: 'Solis Arena admite máximo 4 combatientes.' };
    }

    room.slots[slot] = {
      slot,
      id: `bot-${slot}`,
      name: `Bot ${BOT_NAMES[(slot - 1) % BOT_NAMES.length]}`,
      color: getSlotColor(slot),
      connected: true,
      ready: true,
      isBot: true,
    };

    return { ok: true, room: this.toSnapshot(room) };
  }

  public removeBot(socketId: string, targetSlot?: PlayerSlot): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room) return null;
    if (room.activeSession && room.activeSession.getPhase() !== 'lobby') return null;

    const slot = targetSlot && room.slots[targetSlot]?.isBot ? targetSlot : this.findLastBotSlot(room);
    if (!slot) return null;

    delete room.slots[slot];
    return this.toSnapshot(room);
  }

  public startMatch(socketId: string): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    const member = this.membership.get(socketId);
    if (!member) return { ok: false, error: 'Sala no encontrada.' };
    const room = this.rooms.get(member.roomCode);
    if (!room || !room.activeSession) return { ok: false, error: 'No hay ningún juego activo.' };

    const participants = this.getBrawlerParticipants(room);
    if (participants.length < 2) {
      return { ok: false, error: 'Se necesitan al menos 2 jugadores o bots para empezar.' };
    }

    room.activeSession.init(participants);
    return { ok: true, room: this.toSnapshot(room) };
  }

  public rematch(socketId: string): { ok: true; room: RoomSnapshot } | { ok: false; error: string } {
    return this.startMatch(socketId);
  }

  public returnToGameLobby(socketId: string): RoomSnapshot | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    const room = this.rooms.get(member.roomCode);
    if (!room || !room.activeSession) return null;

    room.activeSession.resetToLobby();
    for (const s of Object.values(room.slots)) {
      if (s && !s.isBot) s.ready = false;
    }
    return this.toSnapshot(room);
  }

  public setPlayerInput(socketId: string, payload: PlayerInputPayload): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot || member.slot > MAX_PLAYERS) return;
    const room = this.rooms.get(member.roomCode);
    if (!room?.activeSession) return;
    room.activeSession.handleInput(member.slot as PlayerSlot, payload);
  }

  public performPlayerAction(socketId: string, payload: PlayerActionPayload): void {
    const member = this.membership.get(socketId);
    if (!member || member.role !== 'player' || !member.slot || member.slot > MAX_PLAYERS) return;
    const room = this.rooms.get(member.roomCode);
    if (!room?.activeSession) return;
    room.activeSession.handleAction(member.slot as PlayerSlot, payload);
  }

  public tickAll(
    dt: number,
    onArenaSnapshot: (hostSocketId: string, snapshot: ReturnType<IGameSession['getSnapshot']>) => void,
    onPlayerHud: (playerSocketId: string, hud: NonNullable<ReturnType<IGameSession['getControllerHud']>>) => void,
  ): void {
    for (const room of this.rooms.values()) {
      const session = room.activeSession;
      if (!session || room.mode !== 'game' || room.activeGameId !== 'brawler') continue;
      if (session.getPhase() === 'lobby') continue;

      session.tick(dt);

      if (room.hostSocketId) {
        onArenaSnapshot(room.hostSocketId, session.getSnapshot());
      }

      room.hudAccum += dt;
      if (room.hudAccum >= 0.08) {
        room.hudAccum = 0;
        for (let s = 1 as PlayerSlot; s <= MAX_PLAYERS; s = (s + 1) as PlayerSlot) {
          const info = room.slots[s];
          if (!info || info.isBot) continue;
          const hud = session.getControllerHud(s);
          if (hud) onPlayerHud(info.id, hud);
        }
      }
    }
  }

  public leaveSocket(socketId: string): {
    roomCode: string;
    role: 'host' | 'player';
    snapshot: RoomSnapshot | null;
  } | null {
    const member = this.membership.get(socketId);
    if (!member) return null;
    this.membership.delete(socketId);

    const room = this.rooms.get(member.roomCode);
    if (!room) return null;

    if (member.role === 'host') {
      if (room.hostSocketId === socketId) room.hostSocketId = null;
      this.scheduleCleanup(room);
      return { roomCode: room.code, role: 'host', snapshot: this.toSnapshot(room) };
    }

    if (member.slot && room.slots[member.slot]?.id === socketId) {
      if (member.slot <= MAX_PLAYERS) {
        room.activeSession?.onPlayerLeft(member.slot as PlayerSlot);
      }
      room.impostorSession?.onPlayerLeft(member.slot);
      room.golfSession?.onPlayerLeft(member.slot);
      delete room.slots[member.slot];
    }

    const humanCount = Object.values(room.slots).filter((s) => s && !s.isBot).length;
    if (!room.hostSocketId && humanCount === 0) {
      this.scheduleCleanup(room);
    }

    return { roomCode: room.code, role: 'player', snapshot: this.toSnapshot(room) };
  }

  private destroyActiveSessions(room: ManagedRoom): void {
    room.activeSession?.destroy();
    room.activeSession = null;
    room.impostorSession?.destroy();
    room.impostorSession = null;
    room.golfSession?.destroy();
    room.golfSession = null;
  }

  private createRoomRecord(code: string, hostSocketId: string): ManagedRoom {
    const room: ManagedRoom = {
      code,
      createdAt: Date.now(),
      hostSocketId,
      mode: 'welcome',
      activeGameId: null,
      hubCursorIndex: 0,
      hubToast: null,
      toastSeq: 0,
      slots: {},
      clientIdToSlot: new Map<string, number>(),
      activeSession: null,
      impostorSession: null,
      golfSession: null,
      cleanupTimer: null,
      hudAccum: 0,
    };
    this.rooms.set(code, room);
    return room;
  }

  private getHostPlayerSlot(room: ManagedRoom): number {
    for (let s = 1; s <= MAX_ROOM_PLAYERS; s += 1) {
      const info = room.slots[s];
      if (info && !info.isBot) return s;
    }
    return 1;
  }

  private getBrawlerParticipants(room: ManagedRoom): LobbySlotInfo[] {
    const list: LobbySlotInfo[] = [];
    for (let s = 1; s <= MAX_PLAYERS; s += 1) {
      const info = room.slots[s];
      if (info) list.push({ ...info });
    }
    return list;
  }

  private findAvailableSlot(room: ManagedRoom, maxSlot: number): number | null {
    for (let s = 1; s <= maxSlot; s += 1) {
      if (!room.slots[s]) return s;
    }
    return null;
  }

  private findLastBotSlot(room: ManagedRoom): number | null {
    for (let s = MAX_PLAYERS; s >= 1; s -= 1) {
      if (room.slots[s]?.isBot) return s;
    }
    return null;
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `Z${Date.now().toString(36).slice(-3).toUpperCase()}`;
  }

  private scheduleCleanup(room: ManagedRoom): void {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = setTimeout(() => {
      const humanCount = Object.values(room.slots).filter((s) => s && !s.isBot).length;
      if (!room.hostSocketId && humanCount === 0) {
        this.destroyActiveSessions(room);
        this.rooms.delete(room.code);
      }
    }, ROOM_ORPHAN_TTL_MS);
  }

  private toSnapshot(room: ManagedRoom): RoomSnapshot {
    const slots: Record<number, LobbySlotInfo> = {};
    for (let s = 1; s <= MAX_ROOM_PLAYERS; s += 1) {
      const info = room.slots[s];
      if (info) slots[s] = { ...info };
    }
    const phase: MatchPhase = room.activeSession?.getPhase() ?? 'lobby';
    const brawlerCount = this.getBrawlerParticipants(room).length;
    return {
      code: room.code,
      createdAt: room.createdAt,
      hostConnected: Boolean(room.hostSocketId),
      mode: room.mode,
      activeGameId: room.activeGameId,
      hubCursorIndex: room.hubCursorIndex,
      hubToast: room.hubToast,
      hostSlot: this.getHostPlayerSlot(room),
      phase,
      slots,
      playerCount: Object.keys(slots).length,
      canStart: brawlerCount >= 2,
    };
  }
}
