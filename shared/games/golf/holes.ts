import { GOLF_HOLES_CLASSIC, makeRectWalls } from './holesClassic.js';
import { GOLF_HOLES_EXPANSION } from './holesExpansion.js';
import { GOLF_MYSTERY_BOX_RADIUS } from './modifiers.js';
import type {
  GolfHoleDef,
  GolfMatchLength,
  GolfMovingWall,
  GolfWallSegment,
} from './types.js';

export { GOLF_HOLES_CLASSIC } from './holesClassic.js';
export { GOLF_HOLES_EXPANSION } from './holesExpansion.js';

export const GOLF_WORLD_W = 1280;
export const GOLF_WORLD_H = 720;

export const GOLF_BALL_RADIUS = 13;
export const GOLF_CUP_RADIUS = 20;
export const GOLF_MAX_STROKES = 10;
export const GOLF_MAX_PLAYERS = 8;

export const GOLF_MIN_POWER_SPEED = 170;
export const GOLF_MAX_POWER_SPEED = 980;
export const GOLF_FRICTION = 0.85;
export const GOLF_LINEAR_DRAG = 80;
export const GOLF_STOP_SPEED = 9.5;
export const GOLF_WALL_RESTITUTION = 0.82;
export const GOLF_BALL_RESTITUTION = 0.92;
export const GOLF_CUP_MAX_SINK_SPEED = 540;

export const GOLF_SAND_FRICTION = 5.4;
export const GOLF_SAND_DRAG = 280;
export const GOLF_ICE_FRICTION = 0.14;
export const GOLF_ICE_DRAG = 14;
export const GOLF_PORTAL_COOLDOWN = 0.45;

export function getMovingWallRect(
  mw: GolfMovingWall,
  simTime: number,
): { x: number; y: number; w: number; h: number } {
  const t = (Math.sin(simTime * mw.speed + mw.phase) + 1) * 0.5;
  const cx = mw.ax + (mw.bx - mw.ax) * t;
  const cy = mw.ay + (mw.by - mw.ay) * t;
  return { x: cx - mw.w / 2, y: cy - mw.h / 2, w: mw.w, h: mw.h };
}

export const rectWalls = makeRectWalls;

/**
 * Catálogo completo de 30 hoyos (15 clásicos + 15 de la expansión Fase 6):
 * 10 Fáciles, 10 Medios, 10 Difíciles.
 */
export const GOLF_HOLES: GolfHoleDef[] = [
  ...GOLF_HOLES_CLASSIC,
  ...GOLF_HOLES_EXPANSION,
];

// Alias para compatibilidad
export const GOLF_TEST_HOLES = GOLF_HOLES;

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Generador escalonado de torneo sin repeticiones (sobre los 30 hoyos):
 * - 5 Hoyos: 2 Fáciles → 2 Medios → 1 Difícil
 * - 9 Hoyos: 3 Fáciles → 3 Medios → 3 Difíciles
 * Evita repetir el Hoyo 1 respecto a la partida anterior.
 */
export function buildCoursePlaylist(
  numHoles: GolfMatchLength,
  lastFirstHoleId?: string | null,
): GolfHoleDef[] {
  const easy = shuffle(GOLF_HOLES.filter((h) => h.difficulty === 'Fácil'));
  const med = shuffle(GOLF_HOLES.filter((h) => h.difficulty === 'Medio'));
  const hard = shuffle(GOLF_HOLES.filter((h) => h.difficulty === 'Difícil'));

  if (lastFirstHoleId && easy.length > 1 && easy[0].id === lastFirstHoleId) {
    [easy[0], easy[1]] = [easy[1], easy[0]];
  }

  const chosen =
    numHoles === 5
      ? [...easy.slice(0, 2), ...med.slice(0, 2), ...hard.slice(0, 1)]
      : [...easy.slice(0, 3), ...med.slice(0, 3), ...hard.slice(0, 3)];

  return chosen.map((hole, idx) => ({ ...hole, number: idx + 1 }));
}

function pointToSegDist(px: number, py: number, s: GolfWallSegment): number {
  const sx = s.x2 - s.x1;
  const sy = s.y2 - s.y1;
  const lenSq = sx * sx + sy * sy;
  const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((px - s.x1) * sx + (py - s.y1) * sy) / lenSq)) : 0;
  return Math.hypot(px - (s.x1 + t * sx), py - (s.y1 + t * sy));
}

/**
 * Valida geométricamente los 30 hoyos:
 * - Par válido (2..5)
 * - Portales estrictamente en pares
 * - Tee y cup fuera de agua
 * - Cajas Misteriosas sin solapar muros, agua, tee ni cup
 */
export function validateGolfHoles(): string[] {
  const issues: string[] = [];
  for (const h of GOLF_HOLES) {
    if (h.par < 2 || h.par > 5) issues.push(`${h.id}: par inválido (${h.par})`);

    // Portales deben ir estrictamente en pares
    if (h.portals && h.portals.length > 0) {
      const counts = new Map<string, number>();
      for (const p of h.portals) {
        counts.set(p.pairId, (counts.get(p.pairId) ?? 0) + 1);
      }
      for (const [pairId, cnt] of counts.entries()) {
        if (cnt !== 2) issues.push(`${h.id}: portal pairId="${pairId}" tiene ${cnt} extremos (esperado 2)`);
      }
    }

    // Spawn y cup fuera de agua
    for (const wz of h.water ?? []) {
      const inWater = (pt: { x: number; y: number }, pad = 0) =>
        pt.x >= wz.x - pad && pt.x <= wz.x + wz.w + pad && pt.y >= wz.y - pad && pt.y <= wz.y + wz.h + pad;
      if (inWater(h.tee)) issues.push(`${h.id}: tee dentro de agua ${wz.id}`);
      if (inWater(h.cup)) issues.push(`${h.id}: cup dentro de agua ${wz.id}`);
    }

    // Cajas Misteriosas: no solapan muros, agua, tee ni cup
    for (const mb of h.mysteryBoxes ?? []) {
      const r = mb.radius ?? GOLF_MYSTERY_BOX_RADIUS;
      if (Math.hypot(mb.x - h.tee.x, mb.y - h.tee.y) < r + GOLF_BALL_RADIUS + 20) {
        issues.push(`${h.id}: mysteryBox ${mb.id} demasiado cerca del tee`);
      }
      if (Math.hypot(mb.x - h.cup.x, mb.y - h.cup.y) < r + GOLF_CUP_RADIUS + 20) {
        issues.push(`${h.id}: mysteryBox ${mb.id} demasiado cerca del cup`);
      }
      for (const wz of h.water ?? []) {
        if (
          mb.x >= wz.x - r * 0.5 &&
          mb.x <= wz.x + wz.w + r * 0.5 &&
          mb.y >= wz.y - r * 0.5 &&
          mb.y <= wz.y + wz.h + r * 0.5
        ) {
          issues.push(`${h.id}: mysteryBox ${mb.id} solapa agua ${wz.id}`);
        }
      }
      for (const seg of h.walls) {
        if (pointToSegDist(mb.x, mb.y, seg) < r + 4) {
          issues.push(`${h.id}: mysteryBox ${mb.id} solapa un muro`);
          break;
        }
      }
    }
  }
  return issues;
}
