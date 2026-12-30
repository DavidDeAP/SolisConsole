import {
  GOLF_BALL_RADIUS,
  GOLF_BALL_RESTITUTION,
  GOLF_CUP_MAX_SINK_SPEED,
  GOLF_CUP_RADIUS,
  GOLF_FRICTION,
  GOLF_ICE_DRAG,
  GOLF_ICE_FRICTION,
  GOLF_LINEAR_DRAG,
  GOLF_PORTAL_COOLDOWN,
  GOLF_SAND_DRAG,
  GOLF_SAND_FRICTION,
  GOLF_STOP_SPEED,
  GOLF_WALL_RESTITUTION,
  getMovingWallRect,
} from '../../../../shared/games/golf/holes.js';
import {
  GOLF_MYSTERY_BOX_RADIUS,
  getWindVector,
} from '../../../../shared/games/golf/modifiers.js';
import type {
  GolfBallState,
  GolfBumper,
  GolfEvent,
  GolfHoleDef,
  GolfModifierId,
  GolfWallSegment,
  GolfWindDir,
  GolfZoneRect,
} from '../../../../shared/games/golf/types.js';

export const GOLF_SUBSTEPS = 6;
const WIND_ACCEL = 165;

export interface GolfPhysicsModifiers {
  mysteryBoxesEnabled?: boolean;
  pickedBoxIds?: Set<string>;
  onBoxPicked?: (slot: number, boxId: string) => void;
  dynamicWater?: GolfZoneRect[];
  frozenMap?: boolean;
  pinballWalls?: boolean;
  windDir?: GolfWindDir | null;
  cupRadiusScale?: number;
  playerEffects?: Record<number, Set<GolfModifierId>>;
}

function pointInZone(px: number, py: number, z: GolfZoneRect): boolean {
  return px >= z.x && px <= z.x + z.w && py >= z.y && py <= z.y + z.h;
}

function closestPointOnSegment(
  px: number,
  py: number,
  seg: GolfWallSegment,
): { cx: number; cy: number; nx: number; ny: number; dist: number } {
  const sx = seg.x2 - seg.x1;
  const sy = seg.y2 - seg.y1;
  const lenSq = sx * sx + sy * sy;
  let t = 0;
  if (lenSq > 1e-8) {
    t = Math.max(0, Math.min(1, ((px - seg.x1) * sx + (py - seg.y1) * sy) / lenSq));
  }
  const cx = seg.x1 + t * sx;
  const cy = seg.y1 + t * sy;
  const dx = px - cx;
  const dy = py - cy;
  const dist = Math.hypot(dx, dy);

  if (dist > 1e-6) {
    return { cx, cy, nx: dx / dist, ny: dy / dist, dist };
  }
  const len = Math.sqrt(lenSq) || 1;
  return { cx, cy, nx: -sy / len, ny: sx / len, dist: 0 };
}

function resolveBallWall(
  ball: GolfBallState,
  seg: GolfWallSegment,
  events: GolfEvent[],
  emitThrottle: Set<string>,
  restitutionOverride?: number,
): void {
  const halfThick = (seg.thickness ?? 0) * 0.5;
  const minDist = ball.radius + halfThick;
  const hit = closestPointOnSegment(ball.x, ball.y, seg);
  if (hit.dist >= minDist) return;

  const pen = minDist - hit.dist;
  ball.x += hit.nx * pen;
  ball.y += hit.ny * pen;

  const vn = ball.vx * hit.nx + ball.vy * hit.ny;
  if (vn < 0) {
    const e = restitutionOverride ?? seg.restitution ?? GOLF_WALL_RESTITUTION;
    ball.vx -= (1 + e) * vn * hit.nx;
    ball.vy -= (1 + e) * vn * hit.ny;

    const impactSpeed = Math.abs(vn);
    if (impactSpeed > 45) {
      const key = `w-${ball.slot}`;
      if (!emitThrottle.has(key)) {
        emitThrottle.add(key);
        events.push({
          type: 'wall_hit',
          slot: ball.slot,
          x: hit.cx,
          y: hit.cy,
          intensity: Math.min(1, impactSpeed / 650),
        });
      }
    }
  }
}

function resolveBallRect(
  ball: GolfBallState,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  restitution: number,
  events: GolfEvent[],
  emitThrottle: Set<string>,
): void {
  const nearX = Math.max(rx, Math.min(ball.x, rx + rw));
  const nearY = Math.max(ry, Math.min(ball.y, ry + rh));
  const dx = ball.x - nearX;
  const dy = ball.y - nearY;
  const dSq = dx * dx + dy * dy;
  if (dSq >= ball.radius * ball.radius) return;

  let nx = 0;
  let ny = 0;
  let pen = 0;
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    nx = dx / d;
    ny = dy / d;
    pen = ball.radius - d;
  } else {
    const l = ball.x - rx;
    const r = rx + rw - ball.x;
    const t = ball.y - ry;
    const b = ry + rh - ball.y;
    const m = Math.min(l, r, t, b);
    if (m === l) { nx = -1; pen = l + ball.radius; }
    else if (m === r) { nx = 1; pen = r + ball.radius; }
    else if (m === t) { ny = -1; pen = t + ball.radius; }
    else { ny = 1; pen = b + ball.radius; }
  }

  ball.x += nx * pen;
  ball.y += ny * pen;

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + restitution) * vn * nx;
    ball.vy -= (1 + restitution) * vn * ny;
    const key = `mw-${ball.slot}`;
    if (Math.abs(vn) > 45 && !emitThrottle.has(key)) {
      emitThrottle.add(key);
      events.push({
        type: 'wall_hit',
        slot: ball.slot,
        x: nearX,
        y: nearY,
        intensity: Math.min(1, Math.abs(vn) / 600),
      });
    }
  }
}

function resolveBallBumper(
  ball: GolfBallState,
  bumper: GolfBumper,
  events: GolfEvent[],
  emitThrottle: Set<string>,
): void {
  const dx = ball.x - bumper.x;
  const dy = ball.y - bumper.y;
  const dist = Math.hypot(dx, dy);
  const minDist = ball.radius + bumper.radius;
  if (dist >= minDist || dist < 1e-6) return;

  const nx = dx / dist;
  const ny = dy / dist;
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const e = bumper.restitution ?? 1.3;
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    const outSpeed = Math.hypot(ball.vx, ball.vy);
    if (outSpeed < 360) {
      const boost = 360 / Math.max(1, outSpeed);
      ball.vx *= boost;
      ball.vy *= boost;
    }

    const key = `bp-${ball.slot}-${bumper.id}`;
    if (!emitThrottle.has(key)) {
      emitThrottle.add(key);
      events.push({
        type: 'bumper_hit',
        slot: ball.slot,
        id: bumper.id,
        x: bumper.x,
        y: bumper.y,
        intensity: Math.min(1, Math.abs(vn) / 500),
      });
    }
  }
}

function resolveBallBall(
  a: GolfBallState,
  b: GolfBallState,
  events: GolfEvent[],
  emitThrottle: Set<string>,
  aGhost: boolean,
  bGhost: boolean,
): void {
  if (a.sunk || b.sunk || a.maxedOut || b.maxedOut) return;
  if (a.strokesThisHole === 0 || b.strokesThisHole === 0) return;
  if (aGhost || bGhost) return;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = a.radius + b.radius;
  if (dist >= minDist || dist < 1e-6) return;

  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;

  // Masa proporcional al radio al cuadrado (bolas gigantes empujan más, diminutas menos)
  const ma = Math.max(0.2, (a.radius / GOLF_BALL_RADIUS) ** 2);
  const mb = Math.max(0.2, (b.radius / GOLF_BALL_RADIUS) ** 2);
  const invMa = 1 / ma;
  const invMb = 1 / mb;
  const invSum = invMa + invMb;

  a.x -= nx * overlap * (invMa / invSum);
  a.y -= ny * overlap * (invMa / invSum);
  b.x += nx * overlap * (invMb / invSum);
  b.y += ny * overlap * (invMb / invSum);

  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const relNormal = rvx * nx + rvy * ny;
  if (relNormal >= 0) return;

  const j = (-(1 + GOLF_BALL_RESTITUTION) * relNormal) / invSum;
  a.vx -= j * invMa * nx;
  a.vy -= j * invMa * ny;
  b.vx += j * invMb * nx;
  b.vy += j * invMb * ny;

  const intensity = Math.min(1, Math.abs(relNormal) / 600);
  if (intensity > 0.08) {
    const key = `b-${Math.min(a.slot, b.slot)}-${Math.max(a.slot, b.slot)}`;
    if (!emitThrottle.has(key)) {
      emitThrottle.add(key);
      events.push({ type: 'ball_hit', x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, intensity });
    }
  }
}

export function stepGolfPhysics(
  balls: GolfBallState[],
  hole: GolfHoleDef,
  dt: number,
  simTime: number,
  events: GolfEvent[],
  mods?: GolfPhysicsModifiers,
): boolean {
  const subDt = dt / GOLF_SUBSTEPS;
  const emitThrottle = new Set<string>();
  const cup = hole.cup;
  const cupScale = mods?.cupRadiusScale ?? 1;
  const effectiveCupRadius = GOLF_CUP_RADIUS * cupScale;
  const allWater =
    mods?.dynamicWater && mods.dynamicWater.length > 0
      ? [...(hole.water ?? []), ...mods.dynamicWater]
      : (hole.water ?? []);
  const windVec = mods?.windDir ? getWindVector(mods.windDir) : null;

  for (let step = 0; step < GOLF_SUBSTEPS; step += 1) {
    const tNow = simTime + step * subDt;

    // 1. Integrar movimiento, superficies, viento, rampas, turbos y fricción
    for (const ball of balls) {
      if (ball.portalCooldown > 0) {
        ball.portalCooldown = Math.max(0, ball.portalCooldown - subDt);
      }

      if (ball.sunk) {
        if (ball.sinkProgress > 0.12) {
          ball.sinkProgress = Math.max(0.12, ball.sinkProgress - subDt * 3.8);
          ball.x += (cup.x - ball.x) * Math.min(1, subDt * 18);
          ball.y += (cup.y - ball.y) * Math.min(1, subDt * 18);
        }
        continue;
      }
      if (ball.maxedOut) continue;

      const effs = mods?.playerEffects?.[ball.slot];
      const isGhost = Boolean(effs?.has('ghost_ball'));
      const isSticky = Boolean(effs?.has('sticky_brake'));

      const inSand = !isGhost && Boolean(hole.sand?.some((z) => pointInZone(ball.x, ball.y, z)));
      const inIce =
        Boolean(mods?.frozenMap) ||
        Boolean(hole.ice?.some((z) => pointInZone(ball.x, ball.y, z)));
      let activeForce = false;

      // Viento global lateral (empuja pelotas en movimiento)
      const speedBefore = Math.hypot(ball.vx, ball.vy);
      if (windVec && speedBefore > 12) {
        activeForce = true;
        ball.vx += windVec.x * WIND_ACCEL * subDt;
        ball.vy += windVec.y * WIND_ACCEL * subDt;
      }

      // Rampas / pendientes suaves (las bolas fantasma las ignoran)
      if (!isGhost && hole.slopes) {
        for (const sl of hole.slopes) {
          if (pointInZone(ball.x, ball.y, sl)) {
            activeForce = true;
            const ang = sl.angle ?? 0;
            const str = sl.strength ?? 200;
            ball.vx += Math.cos(ang) * str * subDt;
            ball.vy += Math.sin(ang) * str * subDt;
          }
        }
      }

      // Paneles turbo direccionales
      if (hole.boosts) {
        for (const bo of hole.boosts) {
          if (pointInZone(ball.x, ball.y, bo)) {
            activeForce = true;
            const ang = bo.angle ?? 0;
            const str = bo.strength ?? 1300;
            ball.vx += Math.cos(ang) * str * subDt;
            ball.vy += Math.sin(ang) * str * subDt;
            const key = `bo-${ball.slot}-${bo.id}`;
            if (!emitThrottle.has(key)) {
              emitThrottle.add(key);
              events.push({ type: 'boost', slot: ball.slot, x: ball.x, y: ball.y });
            }
          }
        }
      }

      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 0.01) {
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        let fric = inSand ? GOLF_SAND_FRICTION : inIce ? GOLF_ICE_FRICTION : GOLF_FRICTION;
        let drag = inSand ? GOLF_SAND_DRAG : inIce ? GOLF_ICE_DRAG : GOLF_LINEAR_DRAG;
        if (isSticky) {
          fric *= 1.6;
          drag *= 1.6;
        }
        const nextSpeed = Math.max(0, speed * Math.exp(-fric * subDt) - drag * subDt);
        if (!activeForce && nextSpeed < GOLF_STOP_SPEED) {
          ball.vx = 0;
          ball.vy = 0;
        } else if (nextSpeed > 0.01) {
          const ratio = nextSpeed / speed;
          ball.vx *= ratio;
          ball.vy *= ratio;
        }
      }
    }

    // 1.5. Cajas Misteriosas (trigger circular, no frena la pelota)
    if (mods?.mysteryBoxesEnabled && hole.mysteryBoxes && mods.pickedBoxIds) {
      for (const ball of balls) {
        if (ball.sunk || ball.maxedOut || ball.strokesThisHole === 0) continue;
        for (const box of hole.mysteryBoxes) {
          if (mods.pickedBoxIds.has(box.id)) continue;
          const br = box.radius ?? GOLF_MYSTERY_BOX_RADIUS;
          if (Math.hypot(ball.x - box.x, ball.y - box.y) <= ball.radius + br) {
            mods.pickedBoxIds.add(box.id);
            mods.onBoxPicked?.(ball.slot, box.id);
            events.push({
              type: 'mystery_pickup',
              slot: ball.slot,
              id: box.id,
              x: box.x,
              y: box.y,
            });
          }
        }
      }
    }

    // 2. Portales emparejados (conservan velocidad y dirección con cooldown)
    if (hole.portals && hole.portals.length >= 2) {
      for (const ball of balls) {
        if (ball.sunk || ball.maxedOut || ball.strokesThisHole === 0 || ball.portalCooldown > 0) continue;
        for (const portal of hole.portals) {
          if (Math.hypot(ball.x - portal.x, ball.y - portal.y) < portal.radius + ball.radius * 0.35) {
            const mate = hole.portals.find((p) => p.pairId === portal.pairId && p.id !== portal.id);
            if (mate) {
              ball.x = mate.x;
              ball.y = mate.y;
              ball.portalCooldown = GOLF_PORTAL_COOLDOWN;
              events.push({ type: 'portal', slot: ball.slot, x: mate.x, y: mate.y, color: mate.color });
              break;
            }
          }
        }
      }
    }

    // 3. Colisión pelota vs muros estáticos, obstáculos móviles y bumpers
    for (const ball of balls) {
      if (ball.sunk || ball.maxedOut) continue;
      const effs = mods?.playerEffects?.[ball.slot];
      const isSticky = Boolean(effs?.has('sticky_brake'));
      const wallRestOverride = isSticky
        ? 0.22
        : mods?.pinballWalls
          ? 1.22
          : undefined;

      for (const seg of hole.walls) {
        resolveBallWall(ball, seg, events, emitThrottle, wallRestOverride);
      }
      if (hole.movingWalls) {
        for (const mw of hole.movingWalls) {
          const r = getMovingWallRect(mw, tNow);
          resolveBallRect(ball, r.x, r.y, r.w, r.h, wallRestOverride ?? 0.88, events, emitThrottle);
        }
      }
      if (hole.bumpers) {
        for (const bp of hole.bumpers) {
          resolveBallBumper(ball, bp, events, emitThrottle);
        }
      }
    }

    // 4. Colisión elástica pelota vs pelota (Tee Ghosting + Bola Fantasma)
    for (let i = 0; i < balls.length; i += 1) {
      for (let j = i + 1; j < balls.length; j += 1) {
        const aGhost = Boolean(mods?.playerEffects?.[balls[i].slot]?.has('ghost_ball'));
        const bGhost = Boolean(mods?.playerEffects?.[balls[j].slot]?.has('ghost_ball'));
        resolveBallBall(balls[i], balls[j], events, emitThrottle, aGhost, bGhost);
      }
    }

    // 5. Peligro de agua (+1 golpe penalización y vuelta a última posición segura)
    if (allWater.length > 0) {
      for (const ball of balls) {
        if (ball.sunk || ball.maxedOut || ball.strokesThisHole === 0) continue;
        const hitWater = allWater.some((wz) => pointInZone(ball.x, ball.y, wz));
        if (hitWater) {
          events.push({ type: 'water_splash', slot: ball.slot, x: ball.x, y: ball.y });
          ball.x = ball.lastSafeX;
          ball.y = ball.lastSafeY;
          ball.vx = 0;
          ball.vy = 0;
          ball.strokesThisHole += 1;
          ball.totalStrokes += 1;
        }
      }
    }

    // 6. Física del hoyo (entrada segura incluso con Bolas Gigantes y Hoyo Gigante)
    for (const ball of balls) {
      if (ball.sunk || ball.maxedOut || ball.strokesThisHole === 0) continue;
      const dx = cup.x - ball.x;
      const dy = cup.y - ball.y;
      const d = Math.hypot(dx, dy);
      const speed = Math.hypot(ball.vx, ball.vy);
      const sizeBonus = Math.max(0, ball.radius - GOLF_BALL_RADIUS) * 0.75;
      const sinkCaptureR = effectiveCupRadius + 2 + sizeBonus;

      if (d < sinkCaptureR + 4) {
        if (speed <= GOLF_CUP_MAX_SINK_SPEED && d < sinkCaptureR) {
          const pull = 1200 * subDt;
          const nd = d || 1;
          ball.vx += (dx / nd) * pull;
          ball.vy += (dy / nd) * pull;

          if (d < effectiveCupRadius * 0.72 + sizeBonus * 0.5 || speed < 150) {
            ball.sunk = true;
            ball.vx = 0;
            ball.vy = 0;
            ball.scoresByHole.push(ball.strokesThisHole);
            events.push({ type: 'sunk', slot: ball.slot, x: cup.x, y: cup.y, strokes: ball.strokesThisHole });
          }
        } else if (speed > GOLF_CUP_MAX_SINK_SPEED && d < sinkCaptureR) {
          const tangentX = -dy / (d || 1);
          const tangentY = dx / (d || 1);
          const side = ball.vx * tangentX + ball.vy * tangentY >= 0 ? 1 : -1;
          ball.vx += tangentX * side * 95;
          ball.vy += tangentY * side * 95;
          ball.vx *= 0.88;
          ball.vy *= 0.88;

          const key = `lip-${ball.slot}`;
          if (!emitThrottle.has(key)) {
            emitThrottle.add(key);
            events.push({ type: 'lip_out', slot: ball.slot, x: cup.x, y: cup.y });
          }
        }
      }
    }
  }

  return balls.some((b) => !b.sunk && !b.maxedOut && Math.hypot(b.vx, b.vy) >= GOLF_STOP_SPEED);
}
