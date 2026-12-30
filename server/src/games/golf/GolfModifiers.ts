import {
  GOLF_BALL_RADIUS,
  GOLF_CUP_RADIUS,
  GOLF_WORLD_H,
  GOLF_WORLD_W,
} from '../../../../shared/games/golf/holes.js';
import {
  GOLF_MODIFIERS,
  getGolfModifierDef,
  getWindLabel,
} from '../../../../shared/games/golf/modifiers.js';
import type {
  GolfActiveGlobalModifier,
  GolfActiveModifiersState,
  GolfBallState,
  GolfEvent,
  GolfHoleDef,
  GolfModifierId,
  GolfPlayerModifierEffect,
  GolfWindDir,
  GolfZoneRect,
} from '../../../../shared/games/golf/types.js';

const WIND_DIRS: GolfWindDir[] = ['N', 'S', 'E', 'W'];

function pointInPoly(px: number, py: number, pts: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInRect(px: number, py: number, r: GolfZoneRect, pad = 0): boolean {
  return px >= r.x - pad && px <= r.x + r.w + pad && py >= r.y - pad && py <= r.y + r.h + pad;
}

function spawnDynamicPuddles(
  hole: GolfHoleDef,
  balls: GolfBallState[],
  existing: GolfZoneRect[],
): GolfZoneRect[] {
  const targetCount = Math.random() < 0.5 ? 3 : 4;
  const created: GolfZoneRect[] = [];
  const allWater = [...(hole.water ?? []), ...existing];

  for (let attempt = 0; attempt < 180 && created.length < targetCount; attempt += 1) {
    const w = 72 + Math.round(Math.random() * 24);
    const h = 56 + Math.round(Math.random() * 22);
    const x = 140 + Math.random() * (GOLF_WORLD_W - 280 - w);
    const y = 140 + Math.random() * (GOLF_WORLD_H - 280 - h);
    const cx = x + w / 2;
    const cy = y + h / 2;

    // Debe caer dentro de algún polígono de fairway
    const insideFairway = hole.fairway.some((fp) => pointInPoly(cx, cy, fp.points));
    if (!insideFairway) continue;

    // Lejos del tee y del hoyo
    if (Math.hypot(cx - hole.tee.x, cy - hole.tee.y) < 110) continue;
    if (Math.hypot(cx - hole.cup.x, cy - hole.cup.y) < GOLF_CUP_RADIUS + 95) continue;

    // No tapar ninguna pelota activa
    const hitsBall = balls.some(
      (b) => !b.sunk && !b.maxedOut && pointInRect(b.x, b.y, { id: '', x, y, w, h }, b.radius + 24),
    );
    if (hitsBall) continue;

    // No solapar agua existente ni otros charcos recién creados
    const overlapsWater = [...allWater, ...created].some(
      (wz) =>
        !(x + w + 16 < wz.x || x > wz.x + wz.w + 16 || y + h + 16 < wz.y || y > wz.y + wz.h + 16),
    );
    if (overlapsWater) continue;

    created.push({
      id: `rain-${Date.now()}-${created.length}-${Math.floor(Math.random() * 999)}`,
      x: Math.round(x),
      y: Math.round(y),
      w,
      h,
    });
  }

  return created;
}

/**
 * Motor modular de los 16 modificadores de Solis Golf (Fase 6).
 * Gestiona efectos globales (por turnos totales), efectos personales (por turno del jugador)
 * y efectos instantáneos / dirigidos sobre rivales.
 */
export class GolfModifiersEngine {
  private globals: GolfActiveGlobalModifier[] = [];
  private byPlayer = new Map<number, GolfPlayerModifierEffect[]>();
  private dynamicWater: GolfZoneRect[] = [];

  public reset(): void {
    this.globals = [];
    this.byPlayer.clear();
    this.dynamicWater = [];
  }

  public getDynamicWater(): GolfZoneRect[] {
    return this.dynamicWater;
  }

  public hasPlayerEffect(slot: number, id: GolfModifierId): boolean {
    const list = this.byPlayer.get(slot);
    return Boolean(list?.some((e) => e.id === id && e.turnsLeft > 0));
  }

  public getEligibleRivals(pickerSlot: number, balls: GolfBallState[]): GolfBallState[] {
    return balls.filter((b) => b.slot !== pickerSlot && !b.sunk && !b.maxedOut);
  }

  public getCandidatePool(pickerSlot: number, balls: GolfBallState[]): GolfModifierId[] {
    const hasRivals = this.getEligibleRivals(pickerSlot, balls).length > 0;
    return GOLF_MODIFIERS.filter((m) => (m.scope === 'target' ? hasRivals : true)).map((m) => m.id);
  }

  public rollRandom(pickerSlot: number, balls: GolfBallState[]): {
    candidates: GolfModifierId[];
    chosenId: GolfModifierId;
    windDir?: GolfWindDir;
  } {
    const candidates = this.getCandidatePool(pickerSlot, balls);
    const chosenId = candidates[Math.floor(Math.random() * candidates.length)] ?? 'extra_turn';
    const windDir =
      chosenId === 'wind' ? WIND_DIRS[Math.floor(Math.random() * WIND_DIRS.length)] : undefined;
    return { candidates, chosenId, windDir };
  }

  public getWindDir(): GolfWindDir | null {
    const w = this.globals.find((g) => g.id === 'wind' && g.turnsLeft > 0);
    return w?.windDir ?? null;
  }

  public getBallRadiusScale(): number {
    if (this.globals.some((g) => g.id === 'giant_balls' && g.turnsLeft > 0)) return 1.4;
    if (this.globals.some((g) => g.id === 'tiny_balls' && g.turnsLeft > 0)) return 0.65;
    return 1;
  }

  public getCupRadiusScale(): number {
    if (this.globals.some((g) => g.id === 'giant_cup' && g.turnsLeft > 0)) return 1.65;
    return 1;
  }

  public isFrozenMap(): boolean {
    return this.globals.some((g) => g.id === 'frozen_map' && g.turnsLeft > 0);
  }

  public isPinballWalls(): boolean {
    return this.globals.some((g) => g.id === 'pinball_walls' && g.turnsLeft > 0);
  }

  public syncBallRadii(balls: GolfBallState[]): void {
    const scale = this.getBallRadiusScale();
    const targetR = Number((GOLF_BALL_RADIUS * scale).toFixed(2));
    for (const b of balls) {
      b.radius = targetR;
    }
  }

  public applyModifier(
    id: GolfModifierId,
    picker: GolfBallState,
    balls: GolfBallState[],
    hole: GolfHoleDef,
    windDir: GolfWindDir | undefined,
    events: GolfEvent[],
    targetBall?: GolfBallState | null,
  ): { extraTurn: boolean; bannerDesc: string; bannerName: string; bannerAccent: string } {
    const def = getGolfModifierDef(id);
    let bannerDesc = def.shortDesc;
    let bannerName = def.name;
    let extraTurn = false;

    switch (id) {
      case 'self_reset': {
        picker.x = hole.tee.x;
        picker.y = hole.tee.y;
        picker.lastSafeX = hole.tee.x;
        picker.lastSafeY = hole.tee.y;
        picker.vx = 0;
        picker.vy = 0;
        events.push({ type: 'reset_to_tee', slot: picker.slot, x: hole.tee.x, y: hole.tee.y });
        bannerDesc = `${picker.name} vuelve a la salida.`;
        break;
      }

      case 'sabotage_reset': {
        if (targetBall) {
          targetBall.x = hole.tee.x;
          targetBall.y = hole.tee.y;
          targetBall.lastSafeX = hole.tee.x;
          targetBall.lastSafeY = hole.tee.y;
          targetBall.vx = 0;
          targetBall.vy = 0;
          events.push({
            type: 'reset_to_tee',
            slot: targetBall.slot,
            x: hole.tee.x,
            y: hole.tee.y,
          });
          bannerDesc = `${targetBall.name} vuelve a la salida.`;
        }
        break;
      }

      case 'swap_positions': {
        if (targetBall) {
          const px = picker.x;
          const py = picker.y;
          picker.x = targetBall.x;
          picker.y = targetBall.y;
          picker.lastSafeX = picker.x;
          picker.lastSafeY = picker.y;
          targetBall.x = px;
          targetBall.y = py;
          targetBall.lastSafeX = targetBall.x;
          targetBall.lastSafeY = targetBall.y;
          events.push({
            type: 'swap',
            slot: picker.slot,
            targetSlot: targetBall.slot,
            x: picker.x,
            y: picker.y,
            x2: targetBall.x,
            y2: targetBall.y,
          });
          bannerDesc = `${picker.name} y ${targetBall.name} intercambian posición.`;
        }
        break;
      }

      case 'rain_puddles': {
        const added = spawnDynamicPuddles(hole, balls, this.dynamicWater);
        this.dynamicWater.push(...added);
        bannerDesc = `Han aparecido ${added.length} charcos nuevos en el césped.`;
        break;
      }

      case 'shockwave': {
        events.push({ type: 'shockwave', slot: picker.slot, x: picker.x, y: picker.y });
        let pushed = 0;
        for (const other of balls) {
          if (other.slot === picker.slot || other.sunk || other.maxedOut) continue;
          const dx = other.x - picker.x;
          const dy = other.y - picker.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 420) {
            const nx = dist > 1 ? dx / dist : 1;
            const ny = dist > 1 ? dy / dist : 0;
            const force = Math.max(220, 620 * (1 - dist / 460));
            other.vx += nx * force;
            other.vy += ny * force;
            other.strokesThisHole = Math.max(1, other.strokesThisHole);
            pushed += 1;
          }
        }
        bannerDesc =
          pushed > 0
            ? `Onda radial: ${pushed} rival${pushed === 1 ? '' : 'es'} empujado${pushed === 1 ? '' : 's'}.`
            : 'Onda radial desatada en el césped.';
        break;
      }

      case 'extra_turn': {
        extraTurn = true;
        events.push({ type: 'extra_turn', slot: picker.slot, x: picker.x, y: picker.y });
        bannerDesc = `${picker.name} dispara otra vez al instante.`;
        break;
      }

      case 'tiny_balls': {
        // Excluye bolas gigantes para evitar conflicto
        this.globals = this.globals.filter((g) => g.id !== 'giant_balls' && g.id !== 'tiny_balls');
        this.globals.push({ id, name: def.name, turnsLeft: def.turns, accent: def.accent });
        this.syncBallRadii(balls);
        break;
      }

      case 'giant_balls': {
        this.globals = this.globals.filter((g) => g.id !== 'tiny_balls' && g.id !== 'giant_balls');
        this.globals.push({ id, name: def.name, turnsLeft: def.turns, accent: def.accent });
        this.syncBallRadii(balls);
        break;
      }

      case 'wind': {
        const dir = windDir ?? 'E';
        this.globals = this.globals.filter((g) => g.id !== 'wind');
        this.globals.push({
          id,
          name: `Viento ${getWindLabel(dir)}`,
          turnsLeft: def.turns,
          accent: def.accent,
          windDir: dir,
        });
        bannerName = `Vendaval ${getWindLabel(dir)}`;
        bannerDesc = `Viento fuerte hacia el ${getWindLabel(dir).toLowerCase()} durante 3 turnos.`;
        break;
      }

      case 'frozen_map':
      case 'pinball_walls':
      case 'giant_cup': {
        this.globals = this.globals.filter((g) => g.id !== id);
        this.globals.push({ id, name: def.name, turnsLeft: def.turns, accent: def.accent });
        break;
      }

      case 'rivals_half':
      case 'sticky_brake':
      case 'inverted_sling': {
        for (const other of balls) {
          if (other.slot === picker.slot || other.sunk || other.maxedOut) continue;
          this.setPlayerEffect(other.slot, {
            id,
            name: def.name,
            turnsLeft: def.turns,
            accent: def.accent,
          });
        }
        break;
      }

      case 'ghost_ball': {
        this.setPlayerEffect(picker.slot, {
          id,
          name: def.name,
          turnsLeft: def.turns,
          accent: def.accent,
        });
        break;
      }
    }

    events.push({
      type: 'modifier_trigger',
      slot: picker.slot,
      text: bannerName,
      color: def.accent,
      x: picker.x,
      y: picker.y,
    });

    return { extraTurn, bannerDesc, bannerName, bannerAccent: def.accent };
  }

  /**
   * Decrementa efectos al finalizar el disparo de un jugador:
   * - Los globales bajan 1 en cada turno completado.
   * - Los personales del lanzador bajan 1 al completar su propio disparo.
   */
  public onTurnCompleted(shooterSlot: number, balls: GolfBallState[]): void {
    // Decrementar globales
    this.globals = this.globals
      .map((g) => ({ ...g, turnsLeft: g.turnsLeft - 1 }))
      .filter((g) => g.turnsLeft > 0);

    // Decrementar personales del jugador que acaba de tirar
    const list = this.byPlayer.get(shooterSlot);
    if (list) {
      const next = list
        .map((e) => ({ ...e, turnsLeft: e.turnsLeft - 1 }))
        .filter((e) => e.turnsLeft > 0);
      if (next.length === 0) this.byPlayer.delete(shooterSlot);
      else this.byPlayer.set(shooterSlot, next);
    }

    this.syncBallRadii(balls);
  }

  public getState(): GolfActiveModifiersState {
    const byPlayerObj: Record<number, GolfPlayerModifierEffect[]> = {};
    for (const [slot, list] of this.byPlayer.entries()) {
      if (list.length > 0) byPlayerObj[slot] = list.map((e) => ({ ...e }));
    }
    return {
      globals: this.globals.map((g) => ({ ...g })),
      windDir: this.getWindDir(),
      cupRadiusScale: this.getCupRadiusScale(),
      ballRadiusScale: this.getBallRadiusScale(),
      frozenMap: this.isFrozenMap(),
      pinballWalls: this.isPinballWalls(),
      byPlayer: byPlayerObj,
    };
  }

  public getPlayerEffectsMap(): Record<number, Set<GolfModifierId>> {
    const out: Record<number, Set<GolfModifierId>> = {};
    for (const [slot, list] of this.byPlayer.entries()) {
      out[slot] = new Set(list.filter((e) => e.turnsLeft > 0).map((e) => e.id));
    }
    return out;
  }

  private setPlayerEffect(slot: number, eff: GolfPlayerModifierEffect): void {
    const list = this.byPlayer.get(slot) ?? [];
    const filtered = list.filter((e) => e.id !== eff.id);
    filtered.push(eff);
    this.byPlayer.set(slot, filtered);
  }
}
