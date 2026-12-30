import {
  GOLF_STOP_SPEED,
  GOLF_WORLD_H,
  GOLF_WORLD_W,
  type GolfSnapshot,
} from '@shared/protocol';

export type GolfCameraMode =
  | 'intro_flyover'
  | 'aim_frame'
  | 'follow_ball'
  | 'pan_to_next'
  | 'map_overview';

export interface CameraTransform {
  x: number;
  y: number;
  zoom: number; // multiplicador sobre fitScale
  mode: GolfCameraMode;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Cámara dinámica 2D para Solis Putt (60 fps, sin tirones):
 * - intro_flyover (~1.8 s): muestra el banderín y vuela hasta el tee.
 * - aim_frame: zoom intermedio cómodo + look-ahead en la dirección del slingshot.
 * - follow_ball: seguimiento con adelanto de velocidad y zoom-out si chocan varias pelotas.
 * - pan_to_next (~0.7 s, easeInOutCubic): transición elegante al siguiente turno.
 * - map_overview: zoom-out completo al pulsar VER MAPA en el móvil.
 */
export class GolfCamera {
  private x = GOLF_WORLD_W / 2;
  private y = GOLF_WORLD_H / 2;
  private zoom = 1;
  private mode: GolfCameraMode = 'map_overview';

  private lastHoleIndex = -1;
  private lastTurnSlot: number | null = null;
  private introTimer = 0;
  private panTimer = 0;
  private panStartX = GOLF_WORLD_W / 2;
  private panStartY = GOLF_WORLD_H / 2;
  private panStartZoom = 1;
  private panTargetX = GOLF_WORLD_W / 2;
  private panTargetY = GOLF_WORLD_H / 2;
  private panTargetZoom = 1.36;

  public resetForHole(holeX: number, holeY: number): void {
    this.x = holeX;
    this.y = holeY;
    this.zoom = 1.32;
    this.mode = 'intro_flyover';
    this.introTimer = 1.85;
    this.panTimer = 0;
  }

  public update(
    snap: GolfSnapshot,
    dt: number,
    viewportW: number,
    viewportH: number,
  ): CameraTransform {
    const hole = snap.holeDef;
    const fitScale = Math.min((viewportW - 36) / GOLF_WORLD_W, (viewportH - 64) / GOLF_WORLD_H);

    // Detectar cambio de hoyo -> vuelo inicial del hoyo
    if (snap.holeIndex !== this.lastHoleIndex) {
      this.lastHoleIndex = snap.holeIndex;
      this.lastTurnSlot = snap.currentTurnSlot;
      this.resetForHole(hole.cup.x, hole.cup.y);
    }

    // Prioridad 1: vista panorámica pedida desde el móvil (VER MAPA)
    if (snap.mapOverview) {
      this.mode = 'map_overview';
      this.dampTo(GOLF_WORLD_W / 2, GOLF_WORLD_H / 2, 1.0, dt, 7.5, viewportW, viewportH, fitScale);
      return this.current();
    }

    // Prioridad 2: vuelo de introducción (~1.8 s)
    if (this.mode === 'intro_flyover' && !snap.waitingForStop) {
      this.introTimer -= dt;
      if (this.introTimer > 1.15) {
        // Mantener brevemente sobre el banderín
        this.dampTo(hole.cup.x, hole.cup.y, 1.34, dt, 6.0, viewportW, viewportH, fitScale);
      } else if (this.introTimer > 0) {
        // Deslizar suavemente hacia la salida (tee)
        const p = 1 - this.introTimer / 1.15;
        const e = easeInOutCubic(clamp(p, 0, 1));
        const tx = hole.cup.x + (hole.tee.x - hole.cup.x) * e;
        const ty = hole.cup.y + (hole.tee.y - hole.cup.y) * e;
        this.dampTo(tx, ty, 1.28, dt, 9.5, viewportW, viewportH, fitScale);
      } else {
        this.mode = 'aim_frame';
      }
      return this.current();
    }

    // Prioridad 3: fin de hoyo, resultados, ruleta o selección de objetivo -> plano general limpio
    if (
      snap.phase === 'hole_end' ||
      snap.phase === 'finished' ||
      snap.phase === 'roulette' ||
      snap.phase === 'target_select'
    ) {
      this.mode = 'map_overview';
      this.dampTo(GOLF_WORLD_W / 2, GOLF_WORLD_H / 2, 1.0, dt, 5.5, viewportW, viewportH, fitScale);
      return this.current();
    }

    // Prioridad 4: seguimiento de pelotas en movimiento
    const moving = snap.balls.filter(
      (b) => !b.sunk && !b.maxedOut && Math.hypot(b.vx, b.vy) >= GOLF_STOP_SPEED,
    );
    if (snap.waitingForStop && moving.length > 0) {
      this.mode = 'follow_ball';
      if (moving.length === 1) {
        const b = moving[0];
        const leadX = b.x + b.vx * 0.2;
        const leadY = b.y + b.vy * 0.2;
        this.dampTo(leadX, leadY, 1.34, dt, 7.2, viewportW, viewportH, fitScale);
      } else {
        // Varias pelotas en movimiento tras colisión: encuadra todas con zoom-out suave
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const b of moving) {
          minX = Math.min(minX, b.x);
          maxX = Math.max(maxX, b.x);
          minY = Math.min(minY, b.y);
          maxY = Math.max(maxY, b.y);
        }
        const spanW = maxX - minX + 280;
        const spanH = maxY - minY + 220;
        const zoomForSpan = clamp(Math.min(GOLF_WORLD_W / spanW, GOLF_WORLD_H / spanH), 1.0, 1.32);
        this.dampTo((minX + maxX) / 2, (minY + maxY) / 2, zoomForSpan, dt, 6.2, viewportW, viewportH, fitScale);
      }
      return this.current();
    }

    // Detectar cambio de turno -> paneo suave de ~0.7 s
    const activeBall = snap.balls.find((b) => b.slot === snap.currentTurnSlot);
    if (snap.currentTurnSlot !== this.lastTurnSlot && activeBall) {
      this.lastTurnSlot = snap.currentTurnSlot;
      this.mode = 'pan_to_next';
      this.panTimer = 0;
      this.panStartX = this.x;
      this.panStartY = this.y;
      this.panStartZoom = this.zoom;
      this.panTargetX = activeBall.x;
      this.panTargetY = activeBall.y;
      this.panTargetZoom = 1.36;
    }

    if (this.mode === 'pan_to_next' && activeBall) {
      this.panTimer += dt;
      const t = clamp(this.panTimer / 0.72, 0, 1);
      const e = easeInOutCubic(t);
      const nx = this.panStartX + (activeBall.x - this.panStartX) * e;
      const ny = this.panStartY + (activeBall.y - this.panStartY) * e;
      const nz = this.panStartZoom + (this.panTargetZoom - this.panStartZoom) * e;
      const clamped = this.clampCenter(nx, ny, nz, viewportW, viewportH, fitScale);
      this.x = clamped.x;
      this.y = clamped.y;
      this.zoom = nz;
      if (t >= 1) this.mode = 'aim_frame';
      return this.current();
    }

    // Prioridad 5: encuadre de apuntado con look-ahead dinámico
    if (activeBall) {
      this.mode = 'aim_frame';
      let tx = activeBall.x;
      let ty = activeBall.y;
      let targetZoom = 1.36;
      if (snap.aimPreview && snap.aimPreview.active && snap.aimPreview.slot === activeBall.slot) {
        const lookDist = 65 + snap.aimPreview.power * 125;
        tx += Math.cos(snap.aimPreview.angle) * lookDist;
        ty += Math.sin(snap.aimPreview.angle) * lookDist;
        targetZoom = 1.24 - snap.aimPreview.power * 0.14;
      }
      this.dampTo(tx, ty, targetZoom, dt, 6.8, viewportW, viewportH, fitScale);
    }

    return this.current();
  }

  private dampTo(
    tx: number,
    ty: number,
    tz: number,
    dt: number,
    speed: number,
    viewportW: number,
    viewportH: number,
    fitScale: number,
  ): void {
    const k = 1 - Math.exp(-speed * dt);
    const nextZoom = this.zoom + (tz - this.zoom) * k;
    const clamped = this.clampCenter(tx, ty, nextZoom, viewportW, viewportH, fitScale);
    this.x += (clamped.x - this.x) * k;
    this.y += (clamped.y - this.y) * k;
    this.zoom = nextZoom;
  }

  private clampCenter(
    cx: number,
    cy: number,
    zoom: number,
    viewportW: number,
    viewportH: number,
    fitScale: number,
  ): { x: number; y: number } {
    const effScale = fitScale * zoom;
    const halfViewW = viewportW / (2 * effScale);
    const halfViewH = viewportH / (2 * effScale);
    const marginX = 50;
    const marginY = 40;

    let x = cx;
    let y = cy;
    if (halfViewW * 2 >= GOLF_WORLD_W + marginX * 2) {
      x = GOLF_WORLD_W / 2;
    } else {
      x = clamp(cx, halfViewW - marginX, GOLF_WORLD_W + marginX - halfViewW);
    }

    if (halfViewH * 2 >= GOLF_WORLD_H + marginY * 2) {
      y = GOLF_WORLD_H / 2;
    } else {
      y = clamp(cy, halfViewH - marginY, GOLF_WORLD_H + marginY - halfViewH);
    }
    return { x, y };
  }

  private current(): CameraTransform {
    return { x: this.x, y: this.y, zoom: this.zoom, mode: this.mode };
  }
}
