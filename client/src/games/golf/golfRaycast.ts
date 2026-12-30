import type { GolfWallSegment, Vec2 } from '@shared/protocol';

export interface AimRayResult {
  origin: Vec2;
  endPoint: Vec2;
  hitWall: boolean;
  hitNormal?: Vec2;
  /** Tramo corto del primer rebote reflejado (solo si intersecta dentro del alcance) */
  bounceEnd?: Vec2;
}

/**
 * Paleta continua de potencia: esmeralda (#00C853) → amarillo sol (#FFB300) → bermellón (#FF4D3D).
 */
export function getPowerColor(power: number): string {
  const p = Math.max(0, Math.min(1, power));
  if (p < 0.5) {
    const t = p / 0.5;
    const r = Math.round(0 + (255 - 0) * t);
    const g = Math.round(200 + (179 - 200) * t);
    const b = Math.round(83 + (0 - 83) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (p - 0.5) / 0.5;
  const r = Math.round(255 + (255 - 255) * t);
  const g = Math.round(179 + (77 - 179) * t);
  const b = Math.round(0 + (61 - 0) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Raycast 2D exacto contra los muros del hoyo para previsualizar el primer rebote.
 * Usa intersección paramétrica rayo-segmento restando el radio de la pelota para
 * aproximar visualmente el punto real de rebote del centro de la pelota.
 */
export function castAimRay(
  origin: Vec2,
  angle: number,
  maxLen: number,
  walls: GolfWallSegment[],
  ballRadius: number,
  bounceLen = 84,
): AimRayResult {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  let bestT = maxLen;
  let bestNormal: Vec2 | undefined;
  let hitWall = false;

  for (const seg of walls) {
    const sx = seg.x2 - seg.x1;
    const sy = seg.y2 - seg.y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-7) continue;

    const qx = seg.x1 - origin.x;
    const qy = seg.y1 - origin.y;
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * dy - qy * dx) / denom;

    if (t > 2 && u >= -0.01 && u <= 1.01) {
      // Restamos el radio de la pelota proyectado sobre la normal para acercar el centro
      const segLen = Math.hypot(sx, sy) || 1;
      let nx = -sy / segLen;
      let ny = sx / segLen;
      if (dx * nx + dy * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      const dot = Math.abs(dx * nx + dy * ny);
      const tCenter = Math.max(2, t - ballRadius / Math.max(0.28, dot));

      if (tCenter < bestT) {
        bestT = tCenter;
        bestNormal = { x: nx, y: ny };
        hitWall = true;
      }
    }
  }

  const endPoint: Vec2 = {
    x: origin.x + dx * bestT,
    y: origin.y + dy * bestT,
  };

  if (!hitWall || !bestNormal) {
    return { origin, endPoint, hitWall: false };
  }

  // Vector reflejado r = d - 2(d·n)n
  const vn = dx * bestNormal.x + dy * bestNormal.y;
  const rx = dx - 2 * vn * bestNormal.x;
  const ry = dy - 2 * vn * bestNormal.y;

  const bounceEnd: Vec2 = {
    x: endPoint.x + rx * bounceLen,
    y: endPoint.y + ry * bounceLen,
  };

  return {
    origin,
    endPoint,
    hitWall: true,
    hitNormal: bestNormal,
    bounceEnd,
  };
}
