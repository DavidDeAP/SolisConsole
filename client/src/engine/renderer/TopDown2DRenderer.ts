import { getBrawlerMapById, type ThemedArenaMap } from '@shared/games/brawler/maps';
import type {
  ArenaSnapshot,
  CameraConfig,
  CrateState,
  FighterState,
  PickupState,
  ProjectileState,
  WeaponId,
  WorldEvent,
} from '@shared/game/types';
import { PLAYER_COLORS, WEAPONS, WORLD_HEIGHT, WORLD_MARGIN, WORLD_WIDTH } from '@shared/game/weapons';
import type { ArenaRenderer } from './IRenderer';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  outline?: boolean;
  shape: 'circle' | 'rect' | 'cross' | 'ring';
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface ScorchDecal {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface InterpFighter {
  x: number;
  y: number;
  angle: number;
  walkCycle: number;
}

const INK = '#1E1B2E';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Renderer Canvas 2D "Sunlit Tactile Arcade" optimizado para 60 fps en Samsung TV.
 * Pre-renderiza la isla base en un offscreen canvas y proyecta sombras suaves cenitales,
 * líneas de apuntado, arbustos animados y efectos ("juice") en tiempo real.
 */
export class TopDown2DRenderer implements ArenaRenderer {
  private container: HTMLElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private bgCanvas: HTMLCanvasElement | null = null;
  private activeMap: ThemedArenaMap = getBrawlerMapById('canon-terracota');
  private activeMapId = this.activeMap.id;

  private latestSnapshot: ArenaSnapshot | null = null;
  private fighterInterp = new Map<number, InterpFighter>();
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private decals: ScorchDecal[] = [];

  private lastFrameMs = 0;
  private shakeStrength = 0;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  public mount(container: HTMLElement): void {
    this.container = container;
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buildStaticArenaLayer();
    this.resize();
  }

  public resize(): void {
    if (!this.container || !this.canvas || !this.ctx) return;
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(320, rect.width);
    this.height = Math.max(240, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  public pushSnapshot(snapshot: ArenaSnapshot): void {
    this.latestSnapshot = snapshot;
    if (snapshot.mapId && snapshot.mapId !== this.activeMapId) {
      this.activeMap = getBrawlerMapById(snapshot.mapId);
      this.activeMapId = this.activeMap.id;
      this.decals = [];
      this.particles = [];
      this.texts = [];
      this.fighterInterp.clear();
      this.buildStaticArenaLayer();
    }
    for (const f of snapshot.fighters) {
      if (!this.fighterInterp.has(f.slot)) {
        this.fighterInterp.set(f.slot, {
          x: f.x,
          y: f.y,
          angle: f.aimAngle,
          walkCycle: f.walkCycle,
        });
      }
    }
  }

  public handleEvents(events: WorldEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'shot': {
          const spec = WEAPONS[ev.weaponId];
          this.particles.push({
            x: ev.x,
            y: ev.y,
            z: 18,
            vx: Math.cos(ev.angle) * 60,
            vy: Math.sin(ev.angle) * 60,
            vz: 0,
            life: 0.14,
            maxLife: 0.14,
            size: ev.weaponId === 'shotgun' ? 20 : 14,
            color: spec.accent,
            shape: 'circle',
          });
          if (ev.weaponId === 'shotgun') {
            this.shakeStrength = Math.max(this.shakeStrength, 4.5);
          } else if (ev.weaponId === 'sniper') {
            this.shakeStrength = Math.max(this.shakeStrength, 5);
          }
          break;
        }

        case 'hit': {
          this.texts.push({
            x: ev.x + (Math.random() - 0.5) * 20,
            y: ev.y - 34,
            vy: -56,
            text: `-${ev.amount}`,
            color: ev.shielded ? '#38C8FF' : ev.source === 'storm' ? '#FF8F00' : '#FFFFFF',
            life: 0.72,
            maxLife: 0.72,
            scale: ev.amount >= 45 ? 1.25 : 1,
          });
          const count = ev.source === 'explosion' ? 8 : 5;
          for (let i = 0; i < count; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 90 + Math.random() * 170;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 16,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 40 + Math.random() * 80,
              life: 0.28 + Math.random() * 0.16,
              maxLife: 0.44,
              size: 5 + Math.random() * 4,
              color: ev.shielded ? '#4DD7FF' : PLAYER_COLORS[ev.targetSlot].light,
              outline: true,
              shape: 'circle',
            });
          }
          break;
        }

        case 'crate_hit': {
          for (let i = 0; i < 4; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 80 + Math.random() * 120;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 18,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 80,
              life: 0.26,
              maxLife: 0.26,
              size: 7,
              color: '#D9934C',
              outline: true,
              shape: 'rect',
            });
          }
          break;
        }

        case 'crate_break': {
          this.shakeStrength = Math.max(this.shakeStrength, 4);
          this.decals.push({
            x: ev.x,
            y: ev.y,
            radius: 30,
            life: 6,
            maxLife: 6,
            color: 'rgba(130, 82, 42, 0.26)',
          });
          for (let i = 0; i < 12; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 110 + Math.random() * 190;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 20,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 140 + Math.random() * 90,
              life: 0.48 + Math.random() * 0.2,
              maxLife: 0.68,
              size: 8 + Math.random() * 5,
              color: i % 2 === 0 ? '#E39A4A' : '#A96127',
              outline: true,
              shape: 'rect',
            });
          }
          break;
        }

        case 'explosion': {
          this.shakeStrength = Math.max(this.shakeStrength, ev.kind === 'super' ? 12 : 10);
          this.decals.push({
            x: ev.x,
            y: ev.y,
            radius: ev.radius * 0.72,
            life: 8,
            maxLife: 8,
            color: ev.kind === 'super' ? 'rgba(41, 121, 255, 0.22)' : 'rgba(45, 32, 26, 0.34)',
          });
          this.particles.push({
            x: ev.x,
            y: ev.y,
            z: 8,
            vx: 0,
            vy: 0,
            vz: 0,
            life: 0.34,
            maxLife: 0.34,
            size: ev.radius,
            color: ev.kind === 'super' ? ev.color ?? '#00C2FF' : '#FF7B29',
            shape: 'ring',
          });
          for (let i = 0; i < 20; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 100 + Math.random() * 340;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 10,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 120 + Math.random() * 140,
              life: 0.42 + Math.random() * 0.24,
              maxLife: 0.66,
              size: 8 + Math.random() * 10,
              color:
                ev.kind === 'super'
                  ? i % 2 === 0
                    ? '#FFFFFF'
                    : ev.color ?? '#FFB300'
                  : i % 3 === 0
                    ? '#FFF2A6'
                    : i % 2 === 0
                      ? '#FF6A2B'
                      : '#3B2C28',
              outline: false,
              shape: 'circle',
            });
          }
          break;
        }

        case 'heal': {
          this.texts.push({
            x: ev.x,
            y: ev.y - 36,
            vy: -48,
            text: `+${ev.amount}`,
            color: '#00E676',
            life: 0.9,
            maxLife: 0.9,
            scale: 1.15,
          });
          for (let i = 0; i < 7; i += 1) {
            this.particles.push({
              x: ev.x + (Math.random() - 0.5) * 44,
              y: ev.y + (Math.random() - 0.5) * 32,
              z: 12,
              vx: (Math.random() - 0.5) * 28,
              vy: -55 - Math.random() * 45,
              vz: 0,
              life: 0.72,
              maxLife: 0.72,
              size: 10,
              color: '#00E676',
              shape: 'cross',
            });
          }
          break;
        }

        case 'dash': {
          for (let i = 0; i < 8; i += 1) {
            const spread = (Math.random() - 0.5) * 0.7;
            const ang = ev.angle + Math.PI + spread;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 8,
              vx: Math.cos(ang) * (70 + Math.random() * 90),
              vy: Math.sin(ang) * (70 + Math.random() * 90),
              vz: 0,
              life: 0.28,
              maxLife: 0.28,
              size: 8 + Math.random() * 7,
              color: 'rgba(255, 255, 255, 0.85)',
              shape: 'circle',
            });
          }
          break;
        }

        case 'pickup': {
          const color =
            ev.kind === 'weapon' && ev.weaponId
              ? WEAPONS[ev.weaponId].color
              : ev.kind === 'medkit'
                ? '#00E676'
                : ev.kind === 'shield'
                  ? '#00C2FF'
                  : '#FFB300';
          this.particles.push({
            x: ev.x,
            y: ev.y,
            z: 6,
            vx: 0,
            vy: 0,
            vz: 0,
            life: 0.28,
            maxLife: 0.28,
            size: 46,
            color,
            shape: 'ring',
          });
          break;
        }

        case 'elimination': {
          this.shakeStrength = Math.max(this.shakeStrength, 10.5);
          const color = PLAYER_COLORS[ev.victimSlot].hex;
          this.decals.push({
            x: ev.x,
            y: ev.y,
            radius: 36,
            life: 14,
            maxLife: 14,
            color: `${color}33`,
          });
          this.texts.push({
            x: ev.x,
            y: ev.y - 42,
            vy: -44,
            text: 'KO',
            color: '#FFE066',
            life: 1.05,
            maxLife: 1.05,
            scale: 1.65,
          });
          for (let i = 0; i < 18; i += 1) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 120 + Math.random() * 260;
            this.particles.push({
              x: ev.x,
              y: ev.y,
              z: 18,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 110,
              life: 0.55 + Math.random() * 0.25,
              maxLife: 0.8,
              size: 7 + Math.random() * 7,
              color: i % 2 === 0 ? color : '#FFF7DA',
              outline: true,
              shape: i % 3 === 0 ? 'rect' : 'circle',
            });
          }
          break;
        }
      }
    }
  }

  public render(_cameraConfig: CameraConfig, nowMs: number): void {
    const ctx = this.ctx;
    const snap = this.latestSnapshot;
    if (!ctx) return;

    const dt = this.lastFrameMs ? Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000)) : 1 / 60;
    this.lastFrameMs = nowMs;

    this.stepEffects(dt);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Fondo temático del mapa (mar turquesa, pradera esmeralda, cantera solar, etc.)
    const theme = this.activeMap.theme;
    const seaGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    seaGrad.addColorStop(0, theme.seaTop);
    seaGrad.addColorStop(1, theme.seaBottom);
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Ondas sutiles animadas en el agua
    this.drawSeaWaves(ctx, nowMs / 1000);

    // Cámara global que encuadra la arena completa 16:9 con márgenes limpios para HUD
    const padX = 28;
    const padY = 44;
    const scale = Math.min((this.width - padX * 2) / WORLD_WIDTH, (this.height - padY * 2) / WORLD_HEIGHT);
    const offsetX = (this.width - WORLD_WIDTH * scale) / 2;
    const offsetY = (this.height - WORLD_HEIGHT * scale) / 2;

    const shakeX = this.shakeStrength > 0.2 ? (Math.random() - 0.5) * this.shakeStrength * 2 : 0;
    const shakeY = this.shakeStrength > 0.2 ? (Math.random() - 0.5) * this.shakeStrength * 2 : 0;

    ctx.translate(offsetX + shakeX, offsetY + shakeY);
    ctx.scale(scale, scale);

    // Capa estática pre-renderizada (isla, losas cálidas, arena, borde terracota)
    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0);
    }

    if (!snap) {
      ctx.restore();
      return;
    }

    // Interpolación suave de combatientes a 60 fps
    const smooth = 1 - Math.exp(-22 * dt);
    for (const f of snap.fighters) {
      let interp = this.fighterInterp.get(f.slot);
      if (!interp) {
        interp = { x: f.x, y: f.y, angle: f.aimAngle, walkCycle: f.walkCycle };
        this.fighterInterp.set(f.slot, interp);
      } else {
        interp.x = lerp(interp.x, f.x, smooth);
        interp.y = lerp(interp.y, f.y, smooth);
        interp.angle = lerpAngle(interp.angle, f.aimAngle, smooth);
        interp.walkCycle = lerp(interp.walkCycle, f.walkCycle, smooth);
      }
    }

    // 1. Marcas / cráteres en el suelo
    this.drawDecals(ctx);

    // 2. Guías de apuntado proyectadas en el suelo (joystick derecho)
    for (const f of snap.fighters) {
      if (!f.alive || !f.isAiming) continue;
      const interp = this.fighterInterp.get(f.slot)!;
      this.drawAimGuide(ctx, f, interp);
    }

    // 3. Proyectiles en vuelo de suelo (anillos de aterrizaje para granadas)
    for (const p of snap.projectiles) {
      if (p.weaponId === 'grenade' && p.targetX !== undefined && p.targetY !== undefined) {
        this.drawGrenadeTarget(ctx, p, nowMs / 1000);
      }
    }

    // 4. Objetos recogibles (armas, botiquín, escudo, turbo)
    for (const pickup of snap.pickups) {
      this.drawPickup(ctx, pickup);
    }

    // 5. Muros sólidos y cajas destructibles con sombra direccional
    for (const wall of this.activeMap.walls) {
      this.drawWall(ctx, wall.x, wall.y, wall.w, wall.h, wall.style);
    }
    for (const crate of snap.crates) {
      this.drawCrate(ctx, crate);
    }

    // 6. Combatientes (siluetas táctiles, arma visible, vida y escudo)
    for (const f of snap.fighters) {
      if (!f.alive) continue;
      const interp = this.fighterInterp.get(f.slot)!;
      this.drawFighter(ctx, f, interp, nowMs / 1000);
    }

    // 7. Copas de arbustos esmeralda (por encima de los combatientes para sensación de sigilo)
    this.drawBushes(ctx, nowMs / 1000);

    // 8. Proyectiles activos
    for (const p of snap.projectiles) {
      this.drawProjectile(ctx, p);
    }

    // 9. Partículas ("juice")
    this.drawParticles(ctx);

    // 10. Zona de Tormenta / Gas tóxico ámbar-verde que se cierra
    this.drawStorm(ctx, snap, nowMs / 1000);

    // 11. Números flotantes de daño / curación / KO
    this.drawFloatingTexts(ctx);

    ctx.restore();
  }

  public destroy(): void {
    if (this.container) this.container.innerHTML = '';
    this.canvas = null;
    this.ctx = null;
    this.bgCanvas = null;
    this.container = null;
  }

  private buildStaticArenaLayer(): void {
    const off = document.createElement('canvas');
    off.width = WORLD_WIDTH;
    off.height = WORLD_HEIGHT;
    const ctx = off.getContext('2d');
    if (!ctx) return;
    const theme = this.activeMap.theme;

    // Espuma blanca de orilla
    drawRoundedRect(ctx, 2, 2, WORLD_WIDTH - 4, WORLD_HEIGHT - 4, 48);
    ctx.fillStyle = theme.foamColor;
    ctx.fill();

    // Borde exterior temático
    drawRoundedRect(ctx, 14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28, 40);
    ctx.fillStyle = theme.rimColor;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Arena soleada interior (losas alternadas según tema del mapa)
    const innerX = WORLD_MARGIN;
    const innerY = WORLD_MARGIN;
    const innerW = WORLD_WIDTH - WORLD_MARGIN * 2;
    const innerH = WORLD_HEIGHT - WORLD_MARGIN * 2;

    ctx.save();
    drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 24);
    ctx.clip();

    ctx.fillStyle = theme.floorAlt;
    ctx.fillRect(innerX, innerY, innerW, innerH);

    // Rejilla suave de baldosas
    const tile = 76;
    for (let y = innerY; y < innerY + innerH; y += tile) {
      for (let x = innerX; x < innerX + innerW; x += tile) {
        const checker = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = checker ? theme.floorBase : theme.floorAlt;
        ctx.fillRect(x, y, tile, tile);
      }
    }

    // Emblema geométrico central
    ctx.fillStyle = theme.centerRingFill;
    ctx.beginPath();
    ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 185, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = theme.centerRingStroke;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 112, 0, Math.PI * 2);
    ctx.strokeStyle = theme.centerRingStroke;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Líneas tácticas de pista
    ctx.strokeStyle = theme.lineColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(WORLD_WIDTH / 2, innerY + 18);
    ctx.lineTo(WORLD_WIDTH / 2, innerY + innerH - 18);
    ctx.moveTo(innerX + 18, WORLD_HEIGHT / 2);
    ctx.lineTo(innerX + innerW - 18, WORLD_HEIGHT / 2);
    ctx.stroke();

    // Marcas de spawn de 4 jugadores
    for (const sp of this.activeMap.playerSpawns) {
      const col = PLAYER_COLORS[sp.slot].hex;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 44, 0, Math.PI * 2);
      ctx.fillStyle = `${col}1E`;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 7]);
      ctx.strokeStyle = `${col}77`;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Almohadillas de aparición de armas
    for (const pad of this.activeMap.weaponPads) {
      ctx.beginPath();
      ctx.arc(pad.x, pad.y, 26, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 27, 46, 0.08)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(30, 27, 46, 0.18)';
      ctx.stroke();
    }

    // Acento vegetal en las 4 esquinas
    ctx.fillStyle = theme.cornerGrass;
    const corners: Array<[number, number]> = [
      [innerX, innerY],
      [innerX + innerW, innerY],
      [innerX, innerY + innerH],
      [innerX + innerW, innerY + innerH],
    ];
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    drawRoundedRect(ctx, innerX, innerY, innerW, innerH, 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    this.bgCanvas = off;
  }

  private drawSeaWaves(ctx: CanvasRenderingContext2D, time: number): void {
    ctx.save();
    ctx.strokeStyle = this.activeMap.theme.waveColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i += 1) {
      const y = ((i * 58 + 20) % this.height);
      const x = ((i * 190 + time * 18) % (this.width + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 22, y - 6, x + 44, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDecals(ctx: CanvasRenderingContext2D): void {
    for (const d of this.decals) {
      const alpha = Math.min(1, d.life / Math.min(2, d.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawWall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    style: 'terracotta' | 'stone' | 'pillar',
  ): void {
    const face = 16;

    // Sombra proyectada direccional (sol desde arriba-izquierda)
    drawRoundedRect(ctx, x + 10, y + 14, w, h, 14);
    ctx.fillStyle = 'rgba(30, 27, 46, 0.24)';
    ctx.fill();

    // Base frontal oscura (efecto extrusión 2.5D táctil)
    const palette = this.activeMap.theme.wallPalettes[style];

    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = palette.side;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Cara superior iluminada
    drawRoundedRect(ctx, x + 2, y - face + 14, w - 4, Math.max(18, h - face), 12);
    ctx.fillStyle = palette.top;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Bisel superior de luz
    drawRoundedRect(ctx, x + 9, y + 4, w - 18, Math.max(8, h - face - 16), 7);
    ctx.fillStyle = palette.rim;
    ctx.globalAlpha = 0.48;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawCrate(ctx: CanvasRenderingContext2D, crate: CrateState): void {
    const x = crate.x - crate.w / 2;
    const y = crate.y - crate.h / 2;
    const size = crate.w;

    // Sombra
    drawRoundedRect(ctx, x + 7, y + 10, size, size, 10);
    ctx.fillStyle = 'rgba(30, 27, 46, 0.25)';
    ctx.fill();

    // Cuerpo de madera cálida
    drawRoundedRect(ctx, x, y, size, size, 10);
    ctx.fillStyle = crate.hitFlash > 0.2 ? '#FFFFFF' : '#A96127';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    if (crate.hitFlash <= 0.2) {
      drawRoundedRect(ctx, x + 3, y + 2, size - 6, size - 11, 8);
      ctx.fillStyle = '#E09747';
      ctx.fill();

      // Cruces metálicas / cinta de botín
      ctx.strokeStyle = '#754116';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 9, y + 9);
      ctx.lineTo(x + size - 9, y + size - 15);
      ctx.moveTo(x + size - 9, y + 9);
      ctx.lineTo(x + 9, y + size - 15);
      ctx.stroke();

      // Estrella / rombo dorado central
      ctx.fillStyle = '#FFE169';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(crate.x, crate.y - 10);
      ctx.lineTo(crate.x + 8, crate.y - 2);
      ctx.lineTo(crate.x, crate.y + 6);
      ctx.lineTo(crate.x - 8, crate.y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Barra de vida compacta solo si recibió daño
    if (crate.hp < crate.maxHp) {
      const bw = size - 8;
      const bh = 6;
      const bx = crate.x - bw / 2;
      const by = y - 12;
      drawRoundedRect(ctx, bx, by, bw, bh, 3);
      ctx.fillStyle = INK;
      ctx.fill();
      drawRoundedRect(ctx, bx + 1, by + 1, (bw - 2) * Math.max(0, crate.hp / crate.maxHp), bh - 2, 2);
      ctx.fillStyle = '#FFD54F';
      ctx.fill();
    }
  }

  private drawPickup(ctx: CanvasRenderingContext2D, p: PickupState): void {
    const bob = Math.sin(p.bobPhase) * 4;
    const x = p.x;
    const y = p.y + bob;

    // Sombra fija en el suelo
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 15, 18 - bob * 0.4, 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 27, 46, 0.22)';
    ctx.fill();

    // Halo brillante
    const ringColor =
      p.kind === 'weapon' && p.weaponId
        ? WEAPONS[p.weaponId].color
        : p.kind === 'medkit'
          ? '#00E676'
          : p.kind === 'shield'
            ? '#00C2FF'
            : '#FFB300';

    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = ringColor;
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    // Icono geométrico del objeto (cero emojis)
    ctx.save();
    ctx.translate(x, y);
    if (p.kind === 'medkit') {
      ctx.fillStyle = '#00C853';
      ctx.fillRect(-4, -11, 8, 22);
      ctx.fillRect(-11, -4, 22, 8);
    } else if (p.kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(10, -7);
      ctx.lineTo(8, 5);
      ctx.lineTo(0, 12);
      ctx.lineTo(-8, 5);
      ctx.lineTo(-10, -7);
      ctx.closePath();
      ctx.fillStyle = '#00B0FF';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    } else if (p.kind === 'speed') {
      ctx.beginPath();
      ctx.moveTo(3, -12);
      ctx.lineTo(-8, 2);
      ctx.lineTo(0, 2);
      ctx.lineTo(-3, 12);
      ctx.lineTo(9, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fillStyle = '#FFB300';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    } else if (p.weaponId) {
      this.drawMiniWeaponGlyph(ctx, p.weaponId);
    }
    ctx.restore();
  }

  private drawMiniWeaponGlyph(ctx: CanvasRenderingContext2D, id: WeaponId): void {
    ctx.fillStyle = INK;
    if (id === 'shotgun') {
      ctx.fillRect(-12, -5, 22, 5);
      ctx.fillRect(-12, 1, 22, 5);
      ctx.fillStyle = '#FF6B2B';
      ctx.fillRect(-5, -6, 8, 13);
    } else if (id === 'sniper') {
      ctx.fillRect(-14, -2.5, 28, 5);
      ctx.fillStyle = '#00C2FF';
      ctx.fillRect(-6, -6, 10, 4);
      ctx.beginPath();
      ctx.arc(13, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'grenade') {
      ctx.beginPath();
      ctx.arc(0, 1, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#FF3D7F';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = '#FFE066';
      ctx.fillRect(-2, -12, 4, 5);
    } else {
      ctx.fillRect(-9, -4, 18, 6);
    }
  }

  private drawAimGuide(ctx: CanvasRenderingContext2D, f: FighterState, interp: InterpFighter): void {
    const spec = WEAPONS[f.weaponId];
    const power = Math.max(0.25, f.aimPower);
    ctx.save();
    ctx.translate(interp.x, interp.y);

    if (f.weaponId === 'grenade') {
      const targetDist = Math.max(150, spec.range * power);
      const tx = Math.cos(interp.angle) * targetDist;
      const ty = Math.sin(interp.angle) * targetDist;

      // Arco punteado
      ctx.strokeStyle = 'rgba(255, 61, 127, 0.72)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      // Anillo de impacto
      ctx.beginPath();
      ctx.arc(tx, ty, spec.blastRadius ?? 115, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 61, 127, 0.14)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 61, 127, 0.8)';
      ctx.stroke();
    } else if (f.weaponId === 'shotgun') {
      const len = spec.range * 0.92;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.strokeStyle = 'rgba(255, 107, 43, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, len, interp.angle - spec.spreadRad / 2, interp.angle + spec.spreadRad / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (f.weaponId === 'sniper') {
      const len = spec.range;
      ctx.strokeStyle = 'rgba(0, 194, 255, 0.75)';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(Math.cos(interp.angle) * 28, Math.sin(interp.angle) * 28);
      ctx.lineTo(Math.cos(interp.angle) * len, Math.sin(interp.angle) * len);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      const len = Math.min(340, spec.range * 0.65);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 9]);
      ctx.beginPath();
      ctx.moveTo(Math.cos(interp.angle) * 28, Math.sin(interp.angle) * 28);
      ctx.lineTo(Math.cos(interp.angle) * len, Math.sin(interp.angle) * len);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  private drawGrenadeTarget(ctx: CanvasRenderingContext2D, p: ProjectileState, time: number): void {
    const r = p.blastRadius ?? 115;
    const progress = Math.min(1, p.age / p.maxAge);
    ctx.save();
    ctx.translate(p.targetX!, p.targetY!);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 61, 127, ${0.12 + progress * 0.16})`;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = time % 0.18 < 0.09 ? '#FF3D7F' : '#FFFFFF';
    ctx.stroke();

    // Anillo interior que se cierra hacia el impacto
    ctx.beginPath();
    ctx.arc(0, 0, r * progress, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 61, 127, 0.6)';
    ctx.stroke();
    ctx.restore();
  }

  private drawFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterState,
    interp: InterpFighter,
    time: number,
  ): void {
    const spec = PLAYER_COLORS[f.slot];
    const hiddenAlpha = f.inBush && f.revealedTimer <= 0 ? 0.48 : 1;

    ctx.save();
    ctx.translate(interp.x, interp.y);
    ctx.globalAlpha = hiddenAlpha;

    // Anillo de aura en el suelo con el color del jugador (lectura instantánea a 3 m)
    ctx.beginPath();
    ctx.ellipse(0, 12, f.radius + 7, (f.radius + 7) * 0.56, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30, 27, 46, 0.28)';
    ctx.fill();

    // Aura de velocidad
    if (f.speedTimer > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, f.radius + 11 + Math.sin(time * 20) * 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFB300';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Aura de Super lista (anillo dorado pulsante!)
    if (f.superCharge >= 100) {
      ctx.beginPath();
      ctx.arc(0, 0, f.radius + 10 + Math.sin(time * 10) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Cuerpo rotado hacia donde apunta
    ctx.save();
    ctx.rotate(interp.angle);

    // Patitas animadas al caminar
    const stride = Math.sin(interp.walkCycle) * 7;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(stride, -14, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(-stride, 14, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cuerpo circular principal con contorno nítido y brillo especular
    ctx.beginPath();
    ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
    ctx.fillStyle = f.hitFlash > 0.2 ? '#FFFFFF' : spec.hex;
    ctx.fill();
    ctx.lineWidth = 4.2;
    ctx.strokeStyle = INK;
    ctx.stroke();

    if (f.hitFlash <= 0.2) {
      // Sombra inferior interna
      ctx.beginPath();
      ctx.arc(0, 0, f.radius - 3, 0.2, Math.PI - 0.2);
      ctx.strokeStyle = spec.dark;
      ctx.lineWidth = 5;
      ctx.stroke();

      // Brillo especular superior
      ctx.beginPath();
      ctx.ellipse(-6, -8, 9, 5, -0.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.fill();

      // Visor expresivo
      drawRoundedRect(ctx, 5, -11, 13, 22, 6);
      ctx.fillStyle = '#FFFDF5';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();

      // Ojos decididos
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(13, -4.8, 2.5, 0, Math.PI * 2);
      ctx.arc(13, 4.8, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arma equipada en mano derecha con retroceso
    const kick = f.recoil * 7;
    this.drawHeldWeapon(ctx, f.weaponId, 16 - kick, 14);
    ctx.restore();

    // Escudo temporal (burbuja celeste)
    if (f.shield > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, f.radius + 9, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 194, 255, 0.16)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#38D4FF';
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // HUD diegético: etiqueta P1-P4 + barra de vida encima
    const barW = 56;
    const barH = 9;
    const bx = -barW / 2;
    const by = -f.radius - 22;

    drawRoundedRect(ctx, bx, by, barW, barH, 4.5);
    ctx.fillStyle = INK;
    ctx.fill();

    const hpRatio = Math.max(0, Math.min(1, f.hp / f.maxHp));
    if (hpRatio > 0) {
      drawRoundedRect(ctx, bx + 2, by + 2, (barW - 4) * hpRatio, barH - 4, 2.5);
      ctx.fillStyle = hpRatio > 0.45 ? spec.hex : '#FF3B30';
      ctx.fill();
    }

    // Segmento de escudo sobre la barra de vida
    if (f.shield > 0) {
      const sRatio = Math.min(1, f.shield / f.maxShield);
      drawRoundedRect(ctx, bx + 2, by - 4, (barW - 4) * sRatio, 3.5, 2);
      ctx.fillStyle = '#38D4FF';
      ctx.fill();
    }

    // Nombre / etiqueta corta encima de la barra
    ctx.font = '700 13px "Fredoka", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    const label = `${spec.label}`;
    ctx.strokeText(label, 0, by - 7);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, 0, by - 7);

    // Pips de munición debajo del personaje si tiene arma especial
    if (f.maxAmmo > 0) {
      const pipSize = 6;
      const gap = 3;
      const totalW = f.maxAmmo * pipSize + (f.maxAmmo - 1) * gap;
      const startX = -totalW / 2;
      const py = f.radius + 14;
      const wCol = WEAPONS[f.weaponId].color;
      for (let i = 0; i < f.maxAmmo; i += 1) {
        ctx.fillStyle = i < f.ammo ? wCol : 'rgba(30, 27, 46, 0.35)';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        drawRoundedRect(ctx, startX + i * (pipSize + gap), py, pipSize, 6, 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawHeldWeapon(
    ctx: CanvasRenderingContext2D,
    weaponId: WeaponId,
    x: number,
    y: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = INK;

    if (weaponId === 'pistol') {
      drawRoundedRect(ctx, -2, -4, 18, 8, 3);
      ctx.fillStyle = '#3A3E50';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F5B700';
      ctx.fillRect(10, -2, 5, 4);
    } else if (weaponId === 'shotgun') {
      drawRoundedRect(ctx, -4, -6, 24, 12, 3);
      ctx.fillStyle = '#4A3832';
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 14, -5.5, 10, 4.5, 1.5);
      ctx.fillStyle = '#2C303D';
      ctx.fill();
      ctx.stroke();
      drawRoundedRect(ctx, 14, 1, 10, 4.5, 1.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FF6B2B';
      ctx.fillRect(2, -4, 8, 8);
    } else if (weaponId === 'sniper') {
      drawRoundedRect(ctx, -6, -4, 38, 8, 2.5);
      ctx.fillStyle = '#2A3342';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#00C2FF';
      ctx.fillRect(8, -2.5, 22, 5);
      drawRoundedRect(ctx, 2, -7.5, 10, 4, 1.5);
      ctx.fillStyle = '#D6F6FF';
      ctx.fill();
      ctx.stroke();
    } else if (weaponId === 'grenade') {
      drawRoundedRect(ctx, -5, -7.5, 24, 15, 5);
      ctx.fillStyle = '#3C3242';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FF3D7F';
      ctx.fillRect(10, -6.5, 7, 13);
    }
    ctx.restore();
  }

  private drawBushes(ctx: CanvasRenderingContext2D, time: number): void {
    const theme = this.activeMap.theme;
    for (const b of this.activeMap.bushes) {
      const sway = Math.sin(time * 2.1 + b.x * 0.02) * 2.2;
      ctx.save();
      drawRoundedRect(ctx, b.x + sway * 0.4, b.y, b.w, b.h, 24);
      ctx.fillStyle = theme.bushBase;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = INK;
      ctx.stroke();

      const stepX = 36;
      const stepY = 36;
      for (let py = b.y + 20; py < b.y + b.h - 10; py += stepY) {
        for (let px = b.x + 22; px < b.x + b.w - 10; px += stepX) {
          ctx.beginPath();
          ctx.arc(px + sway, py, 16, 0, Math.PI * 2);
          ctx.fillStyle = (px + py) % 2 === 0 ? theme.bushMid : theme.bushLight;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(px + sway - 4, py - 5, 5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, p: ProjectileState): void {
    const spec = WEAPONS[p.weaponId];
    const zScale = 1 + (p.z || 0) / 220;

    if (p.weaponId === 'grenade') {
      // Sombra en el suelo
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 12 * (1 - (p.z / 300)), 7 * (1 - (p.z / 300)), 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 27, 46, 0.28)';
      ctx.fill();

      // Granada elevada según altura parabólica z
      ctx.save();
      ctx.translate(p.x, p.y - p.z * 0.72);
      ctx.scale(zScale, zScale);
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fillStyle = spec.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-3, -3, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
      return;
    }

    const angle = Math.atan2(p.vy, p.vx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);

    if (p.weaponId === 'sniper') {
      // Estela láser veloz
      drawRoundedRect(ctx, -32, -4, 42, 8, 4);
      ctx.fillStyle = spec.color;
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = INK;
      ctx.stroke();
      drawRoundedRect(ctx, -20, -2, 26, 4, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.4, p.radius * 0.95, 0, 0, Math.PI * 2);
      ctx.fillStyle = spec.color;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(2, -1, p.radius * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }
    ctx.restore();
  }

  private drawStorm(ctx: CanvasRenderingContext2D, snap: ArenaSnapshot, time: number): void {
    const s = snap.storm;
    if (!s.active && s.startsInSec > 6) return;

    ctx.save();
    // Si aún no empieza, solo muestra aviso del anillo futuro
    if (!s.active) {
      ctx.beginPath();
      ctx.arc(s.centerX, s.centerY, s.targetRadius, 0, Math.PI * 2);
      ctx.setLineDash([12, 10]);
      ctx.strokeStyle = 'rgba(255, 143, 0, 0.42)';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    // Máscara exterior de gas tóxico verde-ámbar
    ctx.beginPath();
    ctx.rect(-60, -60, WORLD_WIDTH + 120, WORLD_HEIGHT + 120);
    ctx.arc(s.centerX, s.centerY, Math.max(0, s.currentRadius), 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(130, 196, 42, 0.34)';
    ctx.fill();

    // Borde luminoso vibrante de la tormenta
    ctx.beginPath();
    ctx.arc(s.centerX, s.centerY, Math.max(0, s.currentRadius), 0, Math.PI * 2);
    ctx.lineWidth = 8 + Math.sin(time * 8) * 2;
    ctx.strokeStyle = '#9BE22B';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // Próximo centro seguro
    ctx.beginPath();
    ctx.arc(s.centerX, s.centerY, s.targetRadius, 0, Math.PI * 2);
    ctx.setLineDash([10, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const t = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = t;

      if (p.shape === 'ring') {
        const radius = p.size * (1 - t * 0.65);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.lineWidth = 10 * t;
        ctx.strokeStyle = p.color;
        ctx.stroke();
      } else if (p.shape === 'cross') {
        ctx.translate(p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.fillRect(-3, -p.size / 2, 6, p.size);
        ctx.fillRect(-p.size / 2, -3, p.size, 6);
      } else if (p.shape === 'rect') {
        ctx.translate(p.x, p.y - p.z * 0.3);
        ctx.rotate(t * 5);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        if (p.outline) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
        }
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y - p.z * 0.25, p.size * (0.4 + 0.6 * t), 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        if (p.outline) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (const ft of this.texts) {
      const t = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.translate(ft.x, ft.y);
      const pop = t > 0.8 ? 1 + (t - 0.8) * 1.5 : 1;
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.font = '700 26px "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = INK;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }

  private stepEffects(dt: number): void {
    this.shakeStrength = Math.max(0, this.shakeStrength - dt * 28);

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z = Math.max(0, p.z + p.vz * dt);
      p.vz -= 280 * dt;
      p.vx *= Math.exp(-3.5 * dt);
      p.vy *= Math.exp(-3.5 * dt);
      return p.life > 0;
    });

    this.texts = this.texts.filter((ft) => {
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-3 * dt);
      return ft.life > 0;
    });

    this.decals = this.decals.filter((d) => {
      d.life -= dt;
      return d.life > 0;
    });
  }
}
