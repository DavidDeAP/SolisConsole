import {
  GOLF_BALL_RADIUS,
  GOLF_HOLES,
  GOLF_MAX_PLAYERS,
  GOLF_MAX_POWER_SPEED,
  GOLF_MAX_STROKES,
  GOLF_MIN_POWER_SPEED,
  buildCoursePlaylist,
} from '../../../../shared/games/golf/holes.js';
import { getGolfModifierDef } from '../../../../shared/games/golf/modifiers.js';
import type {
  GolfAimPreview,
  GolfAward,
  GolfBallState,
  GolfEvent,
  GolfHoleDef,
  GolfHostAction,
  GolfMatchLength,
  GolfPhase,
  GolfResultRow,
  GolfRouletteState,
  GolfShotPayload,
  GolfSnapshot,
  GolfTargetSelectState,
} from '../../../../shared/games/golf/types.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../../../shared/protocol.js';
import { chooseBotShot } from './GolfBotAI.js';
import { GolfModifiersEngine } from './GolfModifiers.js';
import { stepGolfPhysics } from './GolfPhysics.js';

const BOT_NAMES = ['PuttBot', 'Eagle', 'Birdie', 'Bogey', 'Iron', 'Wedge', 'Caddy'];
const BOT_COLORS = ['#FF4D3D', '#2979FF', '#FFB300', '#00C853', '#E040FB', '#00B8D4', '#FF6D00', '#651FFF'];
const HOLE_END_DURATION_SEC = 5.0;
const BOT_AIM_PREVIEW_SEC = 0.72;
const ROULETTE_DURATION_SEC = 2.4;
const TARGET_SELECT_DURATION_SEC = 10.0;
const BOT_TARGET_DELAY_SEC = 1.0;

export interface GolfCallbacks {
  onSnapshot: (snapshot: GolfSnapshot) => void;
  onHaptic: (payload: HapticEventPayload) => void;
}

export class GolfSimulation {
  private phase: GolfPhase = 'lobby';
  private matchLength: GolfMatchLength = 5;
  private mysteryBoxesEnabled = true;
  private holeIndex = 0;
  private holeSequence: GolfHoleDef[] = [];
  private lastFirstHoleId: string | null = null;
  private simTime = 0;
  private balls: GolfBallState[] = [];
  private bots: Array<{ slot: number; name: string; color: string }> = [];
  private currentTurnIdx = 0;
  private waitingForStop = false;
  private aimPreview: GolfAimPreview | null = null;
  private mapOverview = false;
  private results: GolfResultRow[] | null = null;
  private awards: GolfAward[] | null = null;

  // Cajas Misteriosas y Ruleta
  private readonly modifiers = new GolfModifiersEngine();
  private pickedBoxIds = new Set<string>();
  private pendingBoxSlot: number | null = null;
  private roulette: GolfRouletteState | null = null;
  private targetSelect: GolfTargetSelectState | null = null;
  private lastModifierBanner: { name: string; desc: string; accent: string; seq: number } | null = null;
  private lobbyNotice: string | null = null;
  private modifierBannerSeq = 0;
  private botTargetTimer = 0;
  private rouletteEmitAccum = 0;
  private targetEmitAccum = 0;
  private pendingShockwaveWait = false;

  private events: GolfEvent[] = [];
  private eventSeq = 0;
  private botThinkTimer = 0;
  private botPlannedShot: GolfShotPayload | null = null;
  private holeEndTimer = 0;
  private movingWallEmitAccum = 0;
  private lastShooterSlot: number | null = null;
  private dirty = true;

  constructor(private readonly callbacks: GolfCallbacks) {}

  public syncLobbyPlayers(roomSlots: Record<number, LobbySlotInfo>): void {
    if (this.phase !== 'lobby') {
      for (const b of this.balls) {
        const info = roomSlots[b.slot];
        if (info && !info.isBot) b.name = info.name;
      }
      this.dirty = true;
      return;
    }

    const humans = Object.values(roomSlots)
      .filter((s) => s && !s.isBot)
      .sort((a, b) => a.slot - b.slot)
      .slice(0, GOLF_MAX_PLAYERS);

    const maxBots = Math.max(0, GOLF_MAX_PLAYERS - humans.length);
    if (this.bots.length > maxBots) {
      this.bots = this.bots.slice(0, maxBots);
      this.lobbyNotice = 'Se retiró un bot para dar hueco al nuevo jugador.';
    }

    const usedSlots = new Set(humans.map((h) => h.slot));
    const reindexedBots: typeof this.bots = [];
    let nextSlot = 1;
    for (const bot of this.bots) {
      while (usedSlots.has(nextSlot) && nextSlot <= 99) nextSlot += 1;
      usedSlots.add(nextSlot);
      reindexedBots.push({
        slot: nextSlot,
        name: bot.name,
        color: BOT_COLORS[(nextSlot - 1) % BOT_COLORS.length],
      });
    }
    this.bots = reindexedBots;

    const hole = GOLF_HOLES[0];
    this.balls = [
      ...humans.map((h) => this.createBall(h.slot, h.name, h.color, false, hole)),
      ...this.bots.map((b) => this.createBall(b.slot, b.name, b.color, true, hole)),
    ].sort((a, b) => a.slot - b.slot);

    this.dirty = true;
    this.emitSnapshot();
  }

  public removePlayer(slot: number): void {
    const idx = this.balls.findIndex((b) => b.slot === slot && !b.isBot);
    if (idx === -1) return;

    if (this.phase === 'lobby') {
      this.balls.splice(idx, 1);
      this.dirty = true;
      this.emitSnapshot();
      return;
    }

    this.balls[idx].maxedOut = true;
    this.balls[idx].vx = 0;
    this.balls[idx].vy = 0;

    if (this.phase === 'target_select' && this.targetSelect) {
      if (this.targetSelect.pickerSlot === slot) {
        this.resolveTargetSelection(null);
      } else {
        this.targetSelect.eligibleSlots = this.targetSelect.eligibleSlots.filter((s) => s !== slot);
        if (this.targetSelect.eligibleSlots.length === 0) {
          this.resolveTargetSelection(null);
        }
      }
    } else if (this.getCurrentTurnSlot() === slot && !this.waitingForStop && this.phase === 'playing') {
      this.advanceTurn();
    }
    this.dirty = true;
    this.emitSnapshot();
  }

  public setAim(slot: number, aim: { angle: number; power: number; active: boolean } | null): void {
    if (this.phase !== 'playing' || this.waitingForStop) return;
    if (this.getCurrentTurnSlot() !== slot) return;
    if (!aim || !aim.active) {
      this.aimPreview = null;
    } else {
      const inverted = this.modifiers.hasPlayerEffect(slot, 'inverted_sling');
      const halfPower = this.modifiers.hasPlayerEffect(slot, 'rivals_half');
      const rawAngle = Number.isFinite(aim.angle) ? aim.angle : 0;
      const rawPower = Math.max(0.05, Math.min(1, Number.isFinite(aim.power) ? aim.power : 0));
      this.aimPreview = {
        slot,
        angle: inverted ? rawAngle + Math.PI : rawAngle,
        power: halfPower ? rawPower * 0.5 : rawPower,
        active: true,
      };
    }
    this.dirty = true;
    this.emitSnapshot();
  }

  public setMapOverview(slot: number, active: boolean): void {
    if (this.phase !== 'playing') return;
    if (this.getCurrentTurnSlot() !== slot) return;
    this.mapOverview = Boolean(active);
    this.dirty = true;
    this.emitSnapshot();
  }

  public shoot(slot: number, payload: GolfShotPayload): void {
    if (this.phase !== 'playing' || this.waitingForStop) return;
    if (this.getCurrentTurnSlot() !== slot) return;
    const ball = this.balls.find((b) => b.slot === slot);
    if (!ball || ball.sunk || ball.maxedOut) return;

    const inverted = !ball.isBot && this.modifiers.hasPlayerEffect(slot, 'inverted_sling');
    const halfPower = this.modifiers.hasPlayerEffect(slot, 'rivals_half');

    const basePower = Math.max(0.08, Math.min(1, Number.isFinite(payload.power) ? payload.power : 0.5));
    const power = halfPower ? basePower * 0.5 : basePower;
    const baseAngle = Number.isFinite(payload.angle) ? payload.angle : 0;
    const angle = inverted ? baseAngle + Math.PI : baseAngle;
    const speed = GOLF_MIN_POWER_SPEED + (GOLF_MAX_POWER_SPEED - GOLF_MIN_POWER_SPEED) * power;

    ball.lastSafeX = ball.x;
    ball.lastSafeY = ball.y;
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.strokesThisHole += 1;
    ball.totalStrokes += 1;

    this.lastShooterSlot = ball.slot;
    this.pendingBoxSlot = null;
    this.pendingShockwaveWait = false;
    this.aimPreview = null;
    this.botPlannedShot = null;
    this.mapOverview = false;
    this.waitingForStop = true;
    this.pushEvent({ type: 'shot', slot: ball.slot, x: ball.x, y: ball.y, intensity: power });

    if (!ball.isBot) {
      this.callbacks.onHaptic({ slot: ball.slot, kind: 'fire', pattern: Math.round(12 + power * 18) });
    }

    this.dirty = true;
    this.emitSnapshot();
  }

  public selectTarget(slot: number, targetSlot: number): void {
    if (this.phase !== 'target_select' || !this.targetSelect) return;
    if (this.targetSelect.pickerSlot !== slot) return;
    if (!this.targetSelect.eligibleSlots.includes(targetSlot)) return;
    this.resolveTargetSelection(targetSlot);
  }

  public handleHostAction(action: GolfHostAction, isHost: boolean, roomSlots: Record<number, LobbySlotInfo>): void {
    if (!isHost) return;

    switch (action.action) {
      case 'set_length': {
        if (this.phase !== 'lobby') return;
        this.matchLength = action.matchLength === 9 ? 9 : 5;
        this.dirty = true;
        this.emitSnapshot();
        break;
      }
      case 'set_mystery_boxes': {
        if (this.phase !== 'lobby') return;
        this.mysteryBoxesEnabled = Boolean(action.enabled);
        this.dirty = true;
        this.emitSnapshot();
        break;
      }
      case 'add_bot': {
        if (this.phase !== 'lobby' || this.balls.length >= GOLF_MAX_PLAYERS) return;
        this.lobbyNotice = null;
        const name = BOT_NAMES[this.bots.length % BOT_NAMES.length];
        this.bots.push({ slot: 0, name, color: '#888' });
        this.syncLobbyPlayers(roomSlots);
        break;
      }
      case 'remove_bot': {
        if (this.phase !== 'lobby' || this.bots.length === 0) return;
        this.lobbyNotice = null;
        if (typeof action.slot === 'number') {
          this.bots = this.bots.filter((b) => b.slot !== action.slot);
        } else {
          this.bots.pop();
        }
        this.syncLobbyPlayers(roomSlots);
        break;
      }
      case 'start':
      case 'rematch': {
        if (this.balls.length < 1) return;
        this.startMatch();
        break;
      }
      case 'next_hole': {
        if (this.phase === 'hole_end') {
          this.advanceToNextHole();
        }
        break;
      }
      case 'back_to_lobby': {
        this.phase = 'lobby';
        this.results = null;
        this.awards = null;
        this.aimPreview = null;
        this.botPlannedShot = null;
        this.waitingForStop = false;
        this.mapOverview = false;
        this.roulette = null;
        this.targetSelect = null;
        this.pendingBoxSlot = null;
        this.modifiers.reset();
        this.pickedBoxIds.clear();
        this.lastModifierBanner = null;
        this.syncLobbyPlayers(roomSlots);
        break;
      }
    }
  }

  public tick(dt: number): void {
    if (this.phase === 'lobby' || this.phase === 'finished') return;

    this.simTime += dt;

    if (this.phase === 'hole_end') {
      this.holeEndTimer -= dt;
      this.movingWallEmitAccum += dt;
      if (this.movingWallEmitAccum >= 0.1) {
        this.movingWallEmitAccum = 0;
        this.emitSnapshot();
      }
      if (this.holeEndTimer <= 0) {
        this.advanceToNextHole();
      }
      return;
    }

    const hole = this.getCurrentHole();

    // ----- Fase RULETA en TV (~2.4 s) -----
    if (this.phase === 'roulette' && this.roulette) {
      this.roulette.elapsed += dt;
      this.rouletteEmitAccum += dt;
      if (this.roulette.elapsed >= this.roulette.duration) {
        this.finishRoulette();
      } else if (this.rouletteEmitAccum >= 0.05) {
        this.rouletteEmitAccum = 0;
        this.emitSnapshot();
      }
      return;
    }

    // ----- Fase SELECCIÓN DE OBJETIVO en móvil (10 s) -----
    if (this.phase === 'target_select' && this.targetSelect) {
      const picker = this.balls.find((b) => b.slot === this.targetSelect!.pickerSlot);
      if (picker?.isBot) {
        this.botTargetTimer -= dt;
        if (this.botTargetTimer <= 0) {
          const targetSlot = this.chooseBotTarget(picker, hole, this.targetSelect.eligibleSlots);
          this.resolveTargetSelection(targetSlot);
          return;
        }
      }
      this.targetSelect.remainingSec = Math.max(0, this.targetSelect.remainingSec - dt);
      this.targetEmitAccum += dt;
      if (this.targetSelect.remainingSec <= 0) {
        const randIdx = Math.floor(Math.random() * this.targetSelect.eligibleSlots.length);
        this.resolveTargetSelection(this.targetSelect.eligibleSlots[randIdx] ?? null);
      } else if (this.targetEmitAccum >= 0.1) {
        this.targetEmitAccum = 0;
        this.emitSnapshot();
      }
      return;
    }

    // ----- Fase JUEGO: física de bolas en movimiento -----
    if (this.waitingForStop) {
      const stillMoving = stepGolfPhysics(this.balls, hole, dt, this.simTime - dt, this.events, {
        mysteryBoxesEnabled: this.mysteryBoxesEnabled,
        pickedBoxIds: this.pickedBoxIds,
        onBoxPicked: (slot) => {
          // Máximo 1 ruleta por disparo
          if (this.pendingBoxSlot === null) {
            this.pendingBoxSlot = slot;
          }
        },
        dynamicWater: this.modifiers.getDynamicWater(),
        frozenMap: this.modifiers.isFrozenMap(),
        pinballWalls: this.modifiers.isPinballWalls(),
        windDir: this.modifiers.getWindDir(),
        cupRadiusScale: this.modifiers.getCupRadiusScale(),
        playerEffects: this.modifiers.getPlayerEffectsMap(),
      });

      if (this.events.length > 0) {
        this.eventSeq += 1;
        for (const ev of this.events) {
          if (ev.type === 'ball_hit' && this.lastShooterSlot !== null) {
            const shooter = this.balls.find((b) => b.slot === this.lastShooterSlot);
            if (shooter) shooter.bumps += 1;
          } else if (ev.type === 'sunk' && ev.slot !== undefined) {
            const sunkBall = this.balls.find((b) => b.slot === ev.slot);
            if (sunkBall && ev.strokes !== undefined) {
              if (ev.strokes === 1) sunkBall.aces += 1;
              else if (ev.strokes <= hole.par - 1) sunkBall.birdies += 1;
            }
          }
        }
      }
      this.dirty = true;

      if (!stillMoving) {
        this.waitingForStop = false;
        if (this.pendingShockwaveWait) {
          this.pendingShockwaveWait = false;
          this.finalizeTurnAndAdvance(false);
        } else {
          this.onBallsSettled();
        }
      }
      this.emitSnapshot();
      return;
    }

    if (hole.movingWalls && hole.movingWalls.length > 0) {
      this.movingWallEmitAccum += dt;
      if (this.movingWallEmitAccum >= 0.05) {
        this.movingWallEmitAccum = 0;
        this.dirty = true;
      }
    }

    // Turno ágil de Bot IA (~0.72 s mostrando su línea de apuntado en la TV)
    const current = this.getCurrentBall();
    if (current && current.isBot && !current.sunk && !current.maxedOut) {
      if (!this.botPlannedShot) {
        this.botPlannedShot = chooseBotShot(current, hole, this.simTime);
        this.botThinkTimer = BOT_AIM_PREVIEW_SEC;
        const halfPower = this.modifiers.hasPlayerEffect(current.slot, 'rivals_half');
        this.aimPreview = {
          slot: current.slot,
          angle: this.botPlannedShot.angle,
          power: halfPower ? this.botPlannedShot.power * 0.5 : this.botPlannedShot.power,
          active: true,
        };
        this.dirty = true;
      }
      this.botThinkTimer -= dt;
      if (this.botThinkTimer <= 0) {
        this.shoot(current.slot, this.botPlannedShot);
      } else if (this.dirty) {
        this.emitSnapshot();
      }
    } else if (this.dirty) {
      this.emitSnapshot();
    }
  }

  public getSnapshot(): GolfSnapshot {
    const holeDef = this.getCurrentHole();
    const parTotal = this.holeSequence.reduce((sum, h) => sum + h.par, 0) || holeDef.par;
    const holeParsPlayed = this.holeSequence.slice(0, this.holeIndex + 1).map((h) => h.par);
    const holeEndProgress =
      this.phase === 'hole_end'
        ? Math.max(0, Math.min(1, 1 - this.holeEndTimer / HOLE_END_DURATION_SEC))
        : 0;

    return {
      phase: this.phase,
      matchLength: this.matchLength,
      mysteryBoxesEnabled: this.mysteryBoxesEnabled,
      holeIndex: this.holeIndex,
      holeDef,
      pickedBoxIds: [...this.pickedBoxIds],
      dynamicWater: this.modifiers.getDynamicWater(),
      activeModifiers: this.modifiers.getState(),
      roulette: this.roulette ? { ...this.roulette } : null,
      targetSelect: this.targetSelect
        ? { ...this.targetSelect, eligibleSlots: [...this.targetSelect.eligibleSlots] }
        : null,
      lastModifierBanner: this.lastModifierBanner ? { ...this.lastModifierBanner } : null,
      lobbyNotice: this.lobbyNotice,
      holeParsPlayed,
      holeEndProgress: Number(holeEndProgress.toFixed(3)),
      simTime: Number(this.simTime.toFixed(3)),
      parTotal,
      currentTurnSlot: this.phase === 'playing' ? this.getCurrentTurnSlot() : null,
      waitingForStop: this.waitingForStop,
      balls: this.balls.map((b) => ({
        ...b,
        scoresByHole: [...b.scoresByHole],
      })),
      aimPreview: this.aimPreview ? { ...this.aimPreview } : null,
      mapOverview: this.mapOverview,
      results: this.results,
      awards: this.awards,
      events: this.events,
      eventSeq: this.eventSeq,
    };
  }

  private onBallsSettled(): void {
    // 1. Marcar los que llegaron al máximo de golpes
    for (const b of this.balls) {
      if (!b.sunk && !b.maxedOut && b.strokesThisHole >= GOLF_MAX_STROKES) {
        b.maxedOut = true;
        b.scoresByHole.push(GOLF_MAX_STROKES);
        this.pushEvent({ type: 'max_strokes', slot: b.slot, strokes: GOLF_MAX_STROKES });
      }
    }

    // 2. Comprobar si ya acabó el hoyo antes de lanzar ruleta
    const activeLeft = this.balls.filter((b) => !b.sunk && !b.maxedOut);
    if (activeLeft.length === 0) {
      this.pendingBoxSlot = null;
      this.finishHoleOrMatch();
      return;
    }

    // 3. Si en este disparo se recogió una caja misteriosa -> Ruleta en TV
    if (this.pendingBoxSlot !== null) {
      const picker = this.balls.find((b) => b.slot === this.pendingBoxSlot);
      this.pendingBoxSlot = null;
      if (picker) {
        const roll = this.modifiers.rollRandom(picker.slot, this.balls);
        this.phase = 'roulette';
        this.rouletteEmitAccum = 0;
        this.roulette = {
          slot: picker.slot,
          pickerName: picker.name,
          pickerColor: picker.color,
          candidates: roll.candidates,
          chosenId: roll.chosenId,
          elapsed: 0,
          duration: ROULETTE_DURATION_SEC,
          windDir: roll.windDir,
        };
        if (!picker.isBot) {
          this.callbacks.onHaptic({ slot: picker.slot, kind: 'pickup', pattern: [18, 30, 18] });
        }
        this.dirty = true;
        return;
      }
    }

    // 4. Turno normal completado
    this.finalizeTurnAndAdvance(false);
  }

  private finishRoulette(): void {
    if (!this.roulette) {
      this.phase = 'playing';
      this.finalizeTurnAndAdvance(false);
      return;
    }
    const { slot, chosenId, windDir } = this.roulette;
    const picker = this.balls.find((b) => b.slot === slot);
    const def = getGolfModifierDef(chosenId);
    this.roulette = null;

    if (!picker) {
      this.phase = 'playing';
      this.finalizeTurnAndAdvance(false);
      return;
    }

    // Si requiere elegir rival -> abrir fase target_select
    if (def.scope === 'target') {
      const eligible = this.modifiers.getEligibleRivals(picker.slot, this.balls);
      if (eligible.length > 0) {
        this.phase = 'target_select';
        this.targetEmitAccum = 0;
        this.botTargetTimer = BOT_TARGET_DELAY_SEC;
        this.targetSelect = {
          pickerSlot: picker.slot,
          pickerName: picker.name,
          pickerColor: picker.color,
          modifierId: chosenId,
          modifierName: def.name,
          remainingSec: TARGET_SELECT_DURATION_SEC,
          totalSec: TARGET_SELECT_DURATION_SEC,
          eligibleSlots: eligible.map((b) => b.slot),
        };
        if (!picker.isBot) {
          this.callbacks.onHaptic({ slot: picker.slot, kind: 'turn', pattern: [24, 40, 24] });
        }
        this.dirty = true;
        this.emitSnapshot();
        return;
      }
    }

    this.applyChosenModifier(chosenId, picker, windDir, null);
  }

  private resolveTargetSelection(targetSlot: number | null): void {
    const ts = this.targetSelect;
    this.targetSelect = null;
    if (!ts) {
      this.phase = 'playing';
      this.finalizeTurnAndAdvance(false);
      return;
    }
    const picker = this.balls.find((b) => b.slot === ts.pickerSlot);
    const target = targetSlot !== null ? this.balls.find((b) => b.slot === targetSlot) : null;
    if (!picker) {
      this.phase = 'playing';
      this.finalizeTurnAndAdvance(false);
      return;
    }
    this.applyChosenModifier(ts.modifierId, picker, undefined, target);
  }

  private applyChosenModifier(
    id: GolfRouletteState['chosenId'],
    picker: GolfBallState,
    windDir: GolfRouletteState['windDir'],
    targetBall: GolfBallState | null | undefined,
  ): void {
    const hole = this.getCurrentHole();
    const res = this.modifiers.applyModifier(id, picker, this.balls, hole, windDir, this.events, targetBall);
    this.eventSeq += 1;
    this.modifierBannerSeq += 1;
    this.lastModifierBanner = {
      name: res.bannerName,
      desc: res.bannerDesc,
      accent: res.bannerAccent,
      seq: this.modifierBannerSeq,
    };

    this.phase = 'playing';

    // Si es Onda Expansiva y empujó a alguna pelota, dejar que la física termine antes de avanzar
    if (id === 'shockwave' && this.balls.some((b) => Math.hypot(b.vx, b.vy) > 10)) {
      this.waitingForStop = true;
      this.pendingShockwaveWait = true;
      this.dirty = true;
      this.emitSnapshot();
      return;
    }

    // Si el picker embocó justo al recoger una caja y le tocó Tiro Extra, no puede repetir
    const grantExtra = res.extraTurn && !picker.sunk && !picker.maxedOut;
    this.finalizeTurnAndAdvance(grantExtra);
    this.dirty = true;
    this.emitSnapshot();
  }

  private chooseBotTarget(picker: GolfBallState, hole: GolfHoleDef, eligibleSlots: number[]): number {
    const candidates = this.balls.filter((b) => eligibleSlots.includes(b.slot) && b.slot !== picker.slot);
    if (candidates.length === 0) return eligibleSlots[0];
    // Elige al rival mejor posicionado (más cerca del hoyo o menor puntuación total)
    candidates.sort((a, b) => {
      const da = Math.hypot(hole.cup.x - a.x, hole.cup.y - a.y);
      const db = Math.hypot(hole.cup.x - b.x, hole.cup.y - b.y);
      return da - db || a.totalStrokes - b.totalStrokes;
    });
    return candidates[0].slot;
  }

  private finalizeTurnAndAdvance(grantExtraTurn: boolean): void {
    // Decrementar turnos de modificadores globales y personales del jugador que disparó
    if (this.lastShooterSlot !== null) {
      this.modifiers.onTurnCompleted(this.lastShooterSlot, this.balls);
    }

    const activeLeft = this.balls.filter((b) => !b.sunk && !b.maxedOut);
    if (activeLeft.length === 0) {
      this.finishHoleOrMatch();
      return;
    }

    if (grantExtraTurn) {
      const cur = this.getCurrentBall();
      if (cur && !cur.sunk && !cur.maxedOut) {
        this.botPlannedShot = null;
        if (!cur.isBot) {
          this.callbacks.onHaptic({ slot: cur.slot, kind: 'turn', pattern: 22 });
        }
        return;
      }
    }

    this.advanceTurn();
  }

  private finishHoleOrMatch(): void {
    if (this.holeIndex >= this.matchLength - 1) {
      this.finishMatch();
    } else {
      this.phase = 'hole_end';
      this.holeEndTimer = HOLE_END_DURATION_SEC;
      this.dirty = true;
    }
  }

  private startMatch(): void {
    this.holeSequence = buildCoursePlaylist(this.matchLength, this.lastFirstHoleId);
    this.lastFirstHoleId = this.holeSequence[0]?.id ?? null;

    this.holeIndex = 0;
    this.simTime = 0;
    this.results = null;
    this.awards = null;
    this.lobbyNotice = null;
    for (const b of this.balls) {
      b.totalStrokes = 0;
      b.scoresByHole = [];
      b.aces = 0;
      b.birdies = 0;
      b.bumps = 0;
    }
    this.setupHole();
  }

  private setupHole(): void {
    // Reset total de modificadores, cajas y charcos dinámicos en cada hoyo nuevo
    this.modifiers.reset();
    this.pickedBoxIds.clear();
    this.pendingBoxSlot = null;
    this.pendingShockwaveWait = false;
    this.roulette = null;
    this.targetSelect = null;
    this.lastModifierBanner = null;
    this.lastShooterSlot = null;

    const hole = this.getCurrentHole();
    for (const b of this.balls) {
      b.x = hole.tee.x;
      b.y = hole.tee.y;
      b.lastSafeX = hole.tee.x;
      b.lastSafeY = hole.tee.y;
      b.portalCooldown = 0;
      b.vx = 0;
      b.vy = 0;
      b.radius = GOLF_BALL_RADIUS;
      b.strokesThisHole = 0;
      b.sunk = false;
      b.maxedOut = false;
      b.sinkProgress = 1;
    }

    this.phase = 'playing';
    this.currentTurnIdx = 0;
    this.waitingForStop = false;
    this.aimPreview = null;
    this.botPlannedShot = null;
    this.mapOverview = false;
    this.pushEvent({ type: 'hole_change' });
    this.dirty = true;
    this.emitSnapshot();
  }

  private advanceTurn(): void {
    if (this.balls.length === 0) return;
    for (let step = 1; step <= this.balls.length; step += 1) {
      const nextIdx = (this.currentTurnIdx + step) % this.balls.length;
      const cand = this.balls[nextIdx];
      if (!cand.sunk && !cand.maxedOut) {
        this.currentTurnIdx = nextIdx;
        this.botPlannedShot = null;
        if (!cand.isBot) {
          this.callbacks.onHaptic({ slot: cand.slot, kind: 'turn', pattern: 22 });
        }
        return;
      }
    }
  }

  private advanceToNextHole(): void {
    this.holeIndex += 1;
    if (this.holeIndex >= this.matchLength) {
      this.finishMatch();
      return;
    }
    this.setupHole();
  }

  private finishMatch(): void {
    this.phase = 'finished';
    this.roulette = null;
    this.targetSelect = null;
    this.modifiers.reset();
    const parTotal = this.holeSequence.reduce((sum, h) => sum + h.par, 0);
    const sorted = [...this.balls].sort((a, b) => a.totalStrokes - b.totalStrokes);
    this.results = sorted.map((b, idx) => ({
      slot: b.slot,
      name: b.name,
      color: b.color,
      isBot: b.isBot,
      totalStrokes: b.totalStrokes,
      totalPar: parTotal,
      diffToPar: b.totalStrokes - parTotal,
      scoresByHole: [...b.scoresByHole],
      aces: b.aces,
      birdies: b.birdies,
      bumps: b.bumps,
      placement: idx + 1,
    }));

    const awards: GolfAward[] = [];
    if (this.results[0]) {
      awards.push({
        title: 'Menor nº de golpes',
        playerName: this.results[0].name,
        color: this.results[0].color,
        valueLabel: `${this.results[0].totalStrokes} golpes`,
      });
    }
    const topBirdie = [...this.results].sort((a, b) => b.aces * 2 + b.birdies - (a.aces * 2 + a.birdies))[0];
    if (topBirdie && topBirdie.aces + topBirdie.birdies > 0) {
      awards.push({
        title: topBirdie.aces > 0 ? 'Más Hoyos en 1' : 'Más Birdies',
        playerName: topBirdie.name,
        color: topBirdie.color,
        valueLabel: topBirdie.aces > 0 ? `${topBirdie.aces} en 1` : `${topBirdie.birdies} birdies`,
      });
    }
    const topBumper = [...this.results].sort((a, b) => b.bumps - a.bumps)[0];
    if (topBumper && topBumper.bumps > 0) {
      awards.push({
        title: 'Rey de los empujones',
        playerName: topBumper.name,
        color: topBumper.color,
        valueLabel: `${topBumper.bumps} choques`,
      });
    }
    this.awards = awards;

    this.dirty = true;
    this.emitSnapshot();
  }

  private getCurrentHole(): GolfHoleDef {
    return this.holeSequence[this.holeIndex] ?? GOLF_HOLES[0];
  }

  private getCurrentBall(): GolfBallState | null {
    return this.balls[this.currentTurnIdx] ?? null;
  }

  private getCurrentTurnSlot(): number | null {
    return this.getCurrentBall()?.slot ?? null;
  }

  private createBall(slot: number, name: string, color: string, isBot: boolean, hole: GolfHoleDef): GolfBallState {
    return {
      slot,
      name,
      color,
      isBot,
      x: hole.tee.x,
      y: hole.tee.y,
      lastSafeX: hole.tee.x,
      lastSafeY: hole.tee.y,
      portalCooldown: 0,
      vx: 0,
      vy: 0,
      radius: GOLF_BALL_RADIUS,
      strokesThisHole: 0,
      totalStrokes: 0,
      sunk: false,
      maxedOut: false,
      sinkProgress: 1,
      scoresByHole: [],
      aces: 0,
      birdies: 0,
      bumps: 0,
    };
  }

  private pushEvent(ev: GolfEvent): void {
    this.events.push(ev);
    this.eventSeq += 1;
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    this.callbacks.onSnapshot(snap);
    this.events = [];
    this.dirty = false;
  }
}
