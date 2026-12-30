import {
  GOLF_MAX_POWER_SPEED,
  GOLF_MIN_POWER_SPEED,
} from '../../../../shared/games/golf/holes.js';
import type {
  GolfBallState,
  GolfEvent,
  GolfHoleDef,
  GolfShotPayload,
} from '../../../../shared/games/golf/types.js';
import { stepGolfPhysics } from './GolfPhysics.js';

function segmentBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  hole: GolfHoleDef,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1) return false;
  const steps = Math.ceil(len / 24);
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const px = ax + dx * t;
    const py = ay + dy * t;
    // Agua en línea directa
    if (hole.water?.some((w) => px >= w.x - 10 && px <= w.x + w.w + 10 && py >= w.y - 10 && py <= w.y + w.h + 10)) {
      return true;
    }
    // Muro sólido en línea directa
    for (const seg of hole.walls) {
      const sx = seg.x2 - seg.x1;
      const sy = seg.y2 - seg.y1;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-6) continue;
      const qx = seg.x1 - ax;
      const qy = seg.y1 - ay;
      const u = (qx * sy - qy * sx) / denom;
      const v = (qx * dy - qy * dx) / denom;
      if (u > 0.04 && u < 0.96 && v >= -0.02 && v <= 1.02) return true;
    }
  }
  return false;
}

function addHumanJitter(shot: GolfShotPayload): GolfShotPayload {
  // Variación natural humana: ±4° de ángulo y ±8% de fuerza
  const angleJitter = (Math.random() - 0.5) * ((8 * Math.PI) / 180);
  const powerJitter = (Math.random() - 0.5) * 0.16;
  return {
    angle: shot.angle + angleJitter,
    power: Math.max(0.16, Math.min(0.98, shot.power + powerJitter)),
  };
}

/**
 * IA rápida y creíble para los bots de Solis Putt:
 * 1. Si hay línea directa limpia al hoyo -> apunta con fuerza proporcional.
 * 2. Si hay muro o agua -> prueba portales (si existen) + batería de ángulos candidatos
 *    mediante simulación física rápida, penalizando agua y premiando cercanía al hoyo.
 * 3. Aplica pequeña variación humana (±4°, ±8%).
 */
export function chooseBotShot(
  bot: GolfBallState,
  hole: GolfHoleDef,
  simTime: number,
): GolfShotPayload {
  const distToCup = Math.hypot(hole.cup.x - bot.x, hole.cup.y - bot.y);

  // 1. Camino directo limpio
  if (!segmentBlocked(bot.x, bot.y, hole.cup.x, hole.cup.y, hole)) {
    const angle = Math.atan2(hole.cup.y - bot.y, hole.cup.x - bot.x);
    const power = Math.max(0.2, Math.min(0.96, distToCup / 760));
    return addHumanJitter({ angle, power });
  }

  // 2. Si hay portales, comprobar cuál acerca más al hoyo
  const candidates: Array<{ angle: number; power: number }> = [];
  if (hole.portals && hole.portals.length >= 2) {
    for (const p of hole.portals) {
      const mate = hole.portals.find((m) => m.pairId === p.pairId && m.id !== p.id);
      if (!mate) continue;
      if (Math.hypot(mate.x - hole.cup.x, mate.y - hole.cup.y) < distToCup * 0.9) {
        const ang = Math.atan2(p.y - bot.y, p.x - bot.x);
        const d = Math.hypot(p.x - bot.x, p.y - bot.y);
        candidates.push({ angle: ang, power: Math.max(0.32, Math.min(0.95, d / 580)) });
      }
    }
  }

  // 3. Batería ligera de ángulos candidatos (incluyendo rebotes en paredes)
  const baseAngle = Math.atan2(hole.cup.y - bot.y, hole.cup.x - bot.x);
  const offsets = [0, 0.28, -0.28, 0.56, -0.56, 0.88, -0.88, 1.25, -1.25, 1.6, -1.6, Math.PI];
  for (const off of offsets) {
    candidates.push({ angle: baseAngle + off, power: 0.72 });
  }

  let bestShot: GolfShotPayload = { angle: baseAngle, power: 0.65 };
  let bestScore = Infinity;

  for (const cand of candidates) {
    const speed = GOLF_MIN_POWER_SPEED + (GOLF_MAX_POWER_SPEED - GOLF_MIN_POWER_SPEED) * cand.power;
    const simBall: GolfBallState = {
      ...bot,
      x: bot.x,
      y: bot.y,
      lastSafeX: bot.x,
      lastSafeY: bot.y,
      vx: Math.cos(cand.angle) * speed,
      vy: Math.sin(cand.angle) * speed,
      strokesThisHole: Math.max(1, bot.strokesThisHole),
      sunk: false,
      maxedOut: false,
      sinkProgress: 1,
      portalCooldown: 0,
      scoresByHole: [],
    };
    const evs: GolfEvent[] = [];
    for (let i = 0; i < 32; i += 1) {
      stepGolfPhysics([simBall], hole, 1 / 30, simTime + i / 30, evs);
      if (simBall.sunk) break;
    }

    const hitWater = evs.some((e) => e.type === 'water_splash');
    const finalDist = simBall.sunk ? -500 : Math.hypot(hole.cup.x - simBall.x, hole.cup.y - simBall.y);
    const score = finalDist + (hitWater ? 600 : 0);

    if (score < bestScore) {
      bestScore = score;
      bestShot = cand;
    }
  }

  return addHumanJitter(bestShot);
}
