import { randomInt } from 'node:crypto';
import type {
  ImpostorCategoryId,
  ImpostorConfig,
  ImpostorHostAction,
  ImpostorPhase,
  ImpostorPrivatePayload,
  ImpostorPublicPlayer,
  ImpostorPublicSnapshot,
  ImpostorRevealResult,
} from '../../../../shared/games/impostor/types.js';
import {
  IMPOSTOR_WORDS,
  getCategoryLabel,
  type ConcreteImpostorCategory,
} from '../../../../shared/games/impostor/words.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../../../shared/protocol.js';

interface InternalPlayer {
  slot: number;
  socketId: string;
  name: string;
  color: string;
  seen: boolean;
  isImpostor: boolean;
  turnIndex: number;
}

const CONCRETE_CATEGORIES: ConcreteImpostorCategory[] = [
  'comida',
  'animales',
  'lugares',
  'cultura',
  'objetos',
  'deportes',
  'profesiones',
];

function secureShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface ImpostorCallbacks {
  onPublicUpdate: (snapshot: ImpostorPublicSnapshot) => void;
  onPrivateUpdate: (socketId: string, payload: ImpostorPrivatePayload) => void;
  onHaptic: (payload: HapticEventPayload) => void;
}

/**
 * Simulación autoritativa de "El Impostor" (3–20 jugadores).
 *
 * SEGURIDAD ESTRICTA:
 * - `getPublicSnapshot()` jamás expone `secretWord` ni `isImpostor` hasta `phase === 'revealed'`.
 * - `getPrivatePayload()` jamás incluye la propiedad `word` cuando `role === 'impostor'`.
 */
export class ImpostorSimulation {
  private phase: ImpostorPhase = 'lobby';
  private roundId = 0;
  private config: ImpostorConfig = { impostorCount: 1, category: 'all' };

  private players = new Map<number, InternalPlayer>();
  private turnOrder: number[] = [];
  private speakingRound = 1;
  private currentTurnPos = 0;

  private secretWord = '';
  private activeCategoryLabel = 'Todas (Mezcla)';
  private usedWordsByCat = new Map<string, Set<string>>();

  private eventSeq = 0;
  private lastEvent: ImpostorPublicSnapshot['lastEvent'] = 'none';
  private revealSweepSlot: number | null = null;
  private revealTimers: NodeJS.Timeout[] = [];
  private autoAdvanceTimer: NodeJS.Timeout | null = null;

  constructor(private readonly callbacks: ImpostorCallbacks) {}

  public syncLobbyPlayers(slots: Record<number, LobbySlotInfo>): void {
    if (this.phase === 'lobby') {
      const next = new Map<number, InternalPlayer>();
      const humans = Object.values(slots)
        .filter((s) => s && !s.isBot)
        .sort((a, b) => a.slot - b.slot);

      humans.forEach((h, idx) => {
        next.set(h.slot, {
          slot: h.slot,
          socketId: h.id,
          name: h.name,
          color: h.color,
          seen: false,
          isImpostor: false,
          turnIndex: idx,
        });
      });

      this.players = next;
      const maxImp = this.computeMaxImpostors(humans.length);
      if (this.config.impostorCount > maxImp) {
        this.config.impostorCount = maxImp;
      }
      this.broadcastPublic();
      return;
    }

    // Durante partida activa, solo sincronizamos nombres o sockets si cambian
    let changed = false;
    for (const p of this.players.values()) {
      const info = slots[p.slot];
      if (info && !info.isBot) {
        if (info.name !== p.name) {
          p.name = info.name;
          changed = true;
        }
        p.socketId = info.id;
      }
    }
    if (changed) this.broadcastPublic();
  }

  public removePlayer(slot: number): void {
    if (!this.players.has(slot)) return;
    this.players.delete(slot);

    if (this.phase === 'lobby') {
      const maxImp = this.computeMaxImpostors(this.players.size);
      if (this.config.impostorCount > maxImp) {
        this.config.impostorCount = maxImp;
      }
      this.broadcastPublic();
      return;
    }

    this.turnOrder = this.turnOrder.filter((s) => s !== slot);
    if (this.currentTurnPos >= this.turnOrder.length && this.turnOrder.length > 0) {
      this.currentTurnPos = this.turnOrder.length - 1;
    }
    if (this.phase === 'deal') {
      this.checkAllSeenAndSchedule();
    }
    this.broadcastPublic();
  }

  public markSeen(slot: number): void {
    if (this.phase !== 'deal' && this.phase !== 'speaking' && this.phase !== 'round_end') return;
    const p = this.players.get(slot);
    if (!p || p.seen) return;

    p.seen = true;
    this.bumpEvent('seen');
    this.sendPrivateTo(p);
    this.broadcastPublic();

    if (this.phase === 'deal') {
      this.checkAllSeenAndSchedule();
    }
  }

  public handleHostAction(payload: ImpostorHostAction, isHost: boolean): void {
    if (!isHost) return;

    switch (payload.action) {
      case 'set_config': {
        if (this.phase !== 'lobby') return;
        if (payload.category) {
          this.config.category = payload.category;
        }
        if (typeof payload.impostorCount === 'number' && Number.isFinite(payload.impostorCount)) {
          const maxImp = this.computeMaxImpostors(this.players.size);
          this.config.impostorCount = Math.max(1, Math.min(maxImp, Math.floor(payload.impostorCount)));
        }
        this.broadcastPublic();
        break;
      }

      case 'start':
      case 'new_game': {
        if (this.players.size < 3) return;
        this.startNewRound();
        break;
      }

      case 'force_speaking': {
        if (this.phase !== 'deal') return;
        this.clearAutoAdvance();
        this.enterSpeakingPhase();
        break;
      }

      case 'next_turn': {
        if (this.phase !== 'speaking') return;
        if (this.currentTurnPos < this.turnOrder.length - 1) {
          this.currentTurnPos += 1;
          this.bumpEvent('turn');
          this.pingCurrentSpeaker();
          this.broadcastPublic();
        } else {
          this.phase = 'round_end';
          this.bumpEvent('round_end');
          this.broadcastPublic();
        }
        break;
      }

      case 'next_speaking_round': {
        if (this.phase !== 'round_end') return;
        this.speakingRound += 1;
        // Vuelve al PRIMER jugador manteniendo exactamente el mismo orden fijo
        this.currentTurnPos = 0;
        this.phase = 'speaking';
        this.bumpEvent('turn');
        this.pingCurrentSpeaker();
        this.broadcastPublic();
        break;
      }

      case 'reveal': {
        if (this.phase !== 'speaking' && this.phase !== 'round_end') return;
        this.startRevealSequence();
        break;
      }

      case 'change_options': {
        this.clearTimers();
        this.phase = 'lobby';
        this.revealSweepSlot = null;
        this.lastEvent = 'none';
        for (const p of this.players.values()) {
          p.seen = false;
          p.isImpostor = false;
        }
        const maxImp = this.computeMaxImpostors(this.players.size);
        if (this.config.impostorCount > maxImp) {
          this.config.impostorCount = maxImp;
        }
        this.broadcastPublic();
        break;
      }
    }
  }

  public emitCurrentPrivateTo(slot: number): void {
    if (this.phase === 'lobby') return;
    const p = this.players.get(slot);
    if (p) this.sendPrivateTo(p);
  }

  public getPublicSnapshot(): ImpostorPublicSnapshot {
    const players: ImpostorPublicPlayer[] = Array.from(this.players.values())
      .sort((a, b) => a.turnIndex - b.turnIndex)
      .map((p) => ({
        slot: p.slot,
        name: p.name,
        color: p.color,
        seen: p.seen,
        turnIndex: p.turnIndex,
      }));

    const seenCount = players.filter((p) => p.seen).length;
    let reveal: ImpostorRevealResult | null = null;

    if (this.phase === 'revealed') {
      const impostors = Array.from(this.players.values()).filter((p) => p.isImpostor);
      reveal = {
        impostorSlots: impostors.map((i) => i.slot),
        impostorNames: impostors.map((i) => i.name),
        secretWord: this.secretWord,
        categoryLabel: this.activeCategoryLabel,
      };
    }

    return {
      phase: this.phase,
      roundId: this.roundId,
      config: { ...this.config },
      maxImpostors: this.computeMaxImpostors(players.length),
      categoryLabel: this.activeCategoryLabel,
      players,
      seenCount,
      totalPlayers: players.length,
      speakingRound: this.speakingRound,
      currentTurnPos: this.currentTurnPos,
      turnOrder: [...this.turnOrder],
      revealSweepSlot: this.phase === 'revealing' ? this.revealSweepSlot : null,
      reveal,
      eventSeq: this.eventSeq,
      lastEvent: this.lastEvent,
    };
  }

  public destroy(): void {
    this.clearTimers();
  }

  private startNewRound(): void {
    this.clearTimers();
    this.roundId += 1;
    this.speakingRound = 1;
    this.currentTurnPos = 0;
    this.revealSweepSlot = null;

    // 1. Elegir palabra sin repetir dentro de la sesión
    const { word, categoryLabel } = this.drawSecretWord(this.config.category);
    this.secretWord = word;
    this.activeCategoryLabel = categoryLabel;

    // 2. Orden aleatorio fijo para TODA la partida
    const allSlots = Array.from(this.players.keys());
    this.turnOrder = secureShuffle(allSlots);
    this.turnOrder.forEach((slot, idx) => {
      const p = this.players.get(slot);
      if (p) {
        p.turnIndex = idx;
        p.seen = false;
        p.isImpostor = false;
      }
    });

    // 3. Elegir impostores con aleatoriedad criptográfica
    const maxImp = this.computeMaxImpostors(allSlots.length);
    const impCount = Math.max(1, Math.min(maxImp, this.config.impostorCount));
    const shuffledForRole = secureShuffle(allSlots);
    for (let i = 0; i < impCount; i += 1) {
      const imp = this.players.get(shuffledForRole[i]);
      if (imp) imp.isImpostor = true;
    }

    this.phase = 'deal';
    this.lastEvent = 'none';

    // 4. Emitir payloads privados INDIVIDUALES (impostor SIN `word`)
    for (const p of this.players.values()) {
      this.sendPrivateTo(p);
    }

    this.broadcastPublic();
  }

  private drawSecretWord(category: ImpostorCategoryId): { word: string; categoryLabel: string } {
    const concrete: ConcreteImpostorCategory =
      category === 'all'
        ? CONCRETE_CATEGORIES[randomInt(0, CONCRETE_CATEGORIES.length)]
        : category;

    const pool = IMPOSTOR_WORDS[concrete];
    let used = this.usedWordsByCat.get(concrete);
    if (!used) {
      used = new Set<string>();
      this.usedWordsByCat.set(concrete, used);
    }

    let available = pool.filter((w) => !used!.has(w));
    if (available.length === 0) {
      used.clear();
      available = pool;
    }

    const chosen = available[randomInt(0, available.length)];
    used.add(chosen);

    return {
      word: chosen,
      categoryLabel: getCategoryLabel(concrete),
    };
  }

  private sendPrivateTo(p: InternalPlayer): void {
    const payload: ImpostorPrivatePayload = p.isImpostor
      ? {
          roundId: this.roundId,
          role: 'impostor',
          categoryLabel: this.activeCategoryLabel,
          seen: p.seen,
        }
      : {
          roundId: this.roundId,
          role: 'civilian',
          categoryLabel: this.activeCategoryLabel,
          word: this.secretWord,
          seen: p.seen,
        };

    this.callbacks.onPrivateUpdate(p.socketId, payload);
  }

  private checkAllSeenAndSchedule(): void {
    const allSeen = Array.from(this.players.values()).every((p) => p.seen);
    if (!allSeen || this.autoAdvanceTimer) return;

    // Pausa dramática ~0.85s cuando todos confirman VISTO
    this.autoAdvanceTimer = setTimeout(() => {
      this.autoAdvanceTimer = null;
      if (this.phase === 'deal') {
        this.enterSpeakingPhase();
      }
    }, 850);
  }

  private enterSpeakingPhase(): void {
    this.phase = 'speaking';
    this.speakingRound = 1;
    this.currentTurnPos = 0;
    this.bumpEvent('turn');
    this.pingCurrentSpeaker();
    this.broadcastPublic();
  }

  private pingCurrentSpeaker(): void {
    const slot = this.turnOrder[this.currentTurnPos];
    if (slot === undefined) return;
    this.callbacks.onHaptic({ slot, kind: 'turn', pattern: 30 });
  }

  private startRevealSequence(): void {
    this.clearTimers();
    this.phase = 'revealing';
    this.bumpEvent('reveal_start');

    const order = this.turnOrder.length > 0 ? this.turnOrder : Array.from(this.players.keys());
    // Barrido de tensión ~2.8 segundos desacelerando ligeramente antes de destapar
    const totalSteps = 14;
    let elapsed = 0;

    for (let i = 0; i < totalSteps; i += 1) {
      const delay = 110 + i * 16;
      elapsed += delay;
      const sweepSlot = order[i % order.length];
      const timer = setTimeout(() => {
        if (this.phase !== 'revealing') return;
        this.revealSweepSlot = sweepSlot;
        this.broadcastPublic();
      }, elapsed);
      this.revealTimers.push(timer);
    }

    const doneTimer = setTimeout(() => {
      if (this.phase !== 'revealing') return;
      this.revealSweepSlot = null;
      this.phase = 'revealed';
      this.bumpEvent('reveal_done');
      this.broadcastPublic();

      for (const p of this.players.values()) {
        this.callbacks.onHaptic({
          slot: p.slot,
          kind: 'reveal',
          pattern: p.isImpostor ? [40, 35, 65] : 24,
        });
      }
    }, elapsed + 420);
    this.revealTimers.push(doneTimer);

    this.broadcastPublic();
  }

  private computeMaxImpostors(playerCount: number): number {
    if (playerCount <= 2) return 1;
    return Math.max(1, Math.floor((playerCount - 1) / 2));
  }

  private bumpEvent(ev: ImpostorPublicSnapshot['lastEvent']): void {
    this.eventSeq += 1;
    this.lastEvent = ev;
  }

  private broadcastPublic(): void {
    this.callbacks.onPublicUpdate(this.getPublicSnapshot());
  }

  private clearAutoAdvance(): void {
    if (this.autoAdvanceTimer) {
      clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearAutoAdvance();
    for (const t of this.revealTimers) clearTimeout(t);
    this.revealTimers = [];
  }
}
