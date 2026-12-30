import { useEffect, useRef } from 'react';
import {
  GOLF_BALL_RADIUS,
  GOLF_CUP_RADIUS,
  GOLF_MYSTERY_BOX_RADIUS,
  GOLF_WORLD_H,
  GOLF_WORLD_W,
  getMovingWallRect,
  getWindVector,
  type GolfEvent,
  type GolfSnapshot,
} from '@shared/protocol';
import type { SoundEngine } from '@/engine/audio/SoundEngine';
import { GolfCamera } from './GolfCamera';
import { castAimRay, getPowerColor } from './golfRaycast';

const INK = '#1E1B2E';

interface GolfParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'rect';
  rot: number;
}

interface GolfFloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

interface GolfCanvasViewProps {
  snapshot: GolfSnapshot;
  sound: SoundEngine | null;
}

function getHoleScoreLabel(strokes: number, par: number): { text: string; color: string; ace: boolean } {
  if (strokes === 1) return { text: '¡HOYO EN UNO!', color: '#FFE066', ace: true };
  const diff = strokes - par;
  if (diff <= -2) return { text: '¡EAGLE!', color: '#FFE066', ace: false };
  if (diff === -1) return { text: '¡BIRDIE!', color: '#7CFFAD', ace: false };
  if (diff === 0) return { text: 'PAR', color: '#FFFFFF', ace: false };
  if (diff === 1) return { text: 'BOGEY', color: '#FFD180', ace: false };
  return { text: `+${diff}`, color: '#FF9E80', ace: false };
}

export function GolfCanvasView({ snapshot, sound }: GolfCanvasViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapRef = useRef<GolfSnapshot>(snapshot);
  const soundRef = useRef<SoundEngine | null>(sound);
  const lastEventSeqRef = useRef(0);
  const cameraRef = useRef(new GolfCamera());
  const particlesRef = useRef<GolfParticle[]>([]);
  const textsRef = useRef<GolfFloatingText[]>([]);
  const trailsRef = useRef<Map<number, TrailPoint[]>>(new Map());
  const bumperPulseRef = useRef<Map<string, number>>(new Map());
  const shockwavesRef = useRef<ShockwaveRing[]>([]);
  const shakeRef = useRef(0);

  snapRef.current = snapshot;
  soundRef.current = sound;

  // Procesar eventos de física y audio sin repetir
  useEffect(() => {
    if (snapshot.eventSeq === lastEventSeqRef.current) return;
    lastEventSeqRef.current = snapshot.eventSeq;
    const events: GolfEvent[] = snapshot.events ?? [];
    if (events.length === 0) return;

    for (const ev of events) {
      if (ev.type === 'shot') {
        soundRef.current?.playGolfPutt(ev.intensity ?? 0.5);
        shakeRef.current = Math.max(shakeRef.current, (ev.intensity ?? 0.5) * 3.5);
      } else if (ev.type === 'wall_hit') {
        soundRef.current?.playGolfWall(ev.intensity ?? 0.5);
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        for (let i = 0; i < 6; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 110;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.28 + Math.random() * 0.14,
            maxLife: 0.42,
            size: 4 + Math.random() * 3,
            color: '#FFF6DE',
            shape: 'circle',
            rot: 0,
          });
        }
      } else if (ev.type === 'ball_hit') {
        soundRef.current?.playGolfBallHit(ev.intensity ?? 0.5);
        shakeRef.current = Math.max(shakeRef.current, (ev.intensity ?? 0.5) * 5);
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        for (let i = 0; i < 9; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 70 + Math.random() * 160;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.32,
            maxLife: 0.32,
            size: 4.5,
            color: i % 2 === 0 ? '#FFE066' : '#FFFFFF',
            shape: 'rect',
            rot: Math.random() * Math.PI,
          });
        }
      } else if (ev.type === 'bumper_hit') {
        soundRef.current?.playGolfBumper();
        if (ev.id) bumperPulseRef.current.set(ev.id, 1);
        shakeRef.current = Math.max(shakeRef.current, 5.5);
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        for (let i = 0; i < 8; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * 165,
            vy: Math.sin(ang) * 165,
            life: 0.28,
            maxLife: 0.28,
            size: 5,
            color: i % 2 === 0 ? '#FFE066' : '#FF4D3D',
            shape: 'circle',
            rot: 0,
          });
        }
      } else if (ev.type === 'boost') {
        soundRef.current?.playGolfBoost();
      } else if (ev.type === 'water_splash') {
        soundRef.current?.playGolfSplash();
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        textsRef.current.push({
          x: cx,
          y: cy - 28,
          vy: -38,
          text: '+1 AGUA',
          color: '#7CE8FF',
          life: 1.1,
          maxLife: 1.1,
          scale: 1.0,
        });
        for (let i = 0; i < 14; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 60 + Math.random() * 140;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.45,
            maxLife: 0.45,
            size: 6,
            color: i % 2 === 0 ? '#FFFFFF' : '#58D6F7',
            shape: 'circle',
            rot: 0,
          });
        }
      } else if (ev.type === 'portal') {
        soundRef.current?.playGolfPortal();
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        for (let i = 0; i < 10; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * 120,
            vy: Math.sin(ang) * 120,
            life: 0.36,
            maxLife: 0.36,
            size: 5,
            color: ev.color ?? '#CE93D8',
            shape: 'circle',
            rot: 0,
          });
        }
      } else if (ev.type === 'sunk') {
        const label = getHoleScoreLabel(ev.strokes ?? 2, snapshot.holeDef.par);
        soundRef.current?.playGolfSink(label.ace);
        const cx = ev.x ?? snapshot.holeDef.cup.x;
        const cy = ev.y ?? snapshot.holeDef.cup.y;
        textsRef.current.push({
          x: cx,
          y: cy - 38,
          vy: -42,
          text: label.text,
          color: label.color,
          life: 1.5,
          maxLife: 1.5,
          scale: label.ace ? 1.35 : 1.08,
        });
        const confettiColors = ['#FF4D3D', '#2979FF', '#FFB300', '#00C853', '#FFFDF7'];
        const count = label.ace ? 32 : 20;
        for (let i = 0; i < count; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 85 + Math.random() * 240;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 40,
            life: 0.8 + Math.random() * 0.45,
            maxLife: 1.25,
            size: 6 + Math.random() * 5,
            color: confettiColors[i % confettiColors.length],
            shape: 'rect',
            rot: Math.random() * Math.PI,
          });
        }
      } else if (ev.type === 'mystery_pickup') {
        soundRef.current?.playGolfMystery();
        shakeRef.current = Math.max(shakeRef.current, 4);
        const cx = ev.x ?? 0;
        const cy = ev.y ?? 0;
        textsRef.current.push({
          x: cx,
          y: cy - 28,
          vy: -44,
          text: '¡CAJA MISTERIOSA!',
          color: '#FFE066',
          life: 1.45,
          maxLife: 1.45,
          scale: 1.05,
        });
        const cols = ['#FFE066', '#AB47BC', '#FFFDF7', '#FF6D00'];
        for (let i = 0; i < 18; i += 1) {
          const ang = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
          const spd = 90 + Math.random() * 170;
          particlesRef.current.push({
            x: cx,
            y: cy,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 0.55 + Math.random() * 0.25,
            maxLife: 0.8,
            size: 6,
            color: cols[i % cols.length],
            shape: i % 2 === 0 ? 'rect' : 'circle',
            rot: Math.random() * Math.PI,
          });
        }
      } else if (ev.type === 'shockwave') {
        soundRef.current?.playGolfShockwave();
        shakeRef.current = Math.max(shakeRef.current, 9);
        shockwavesRef.current.push({ x: ev.x ?? 0, y: ev.y ?? 0, life: 0.72, maxLife: 0.72 });
      } else if (ev.type === 'swap') {
        soundRef.current?.playGolfSwap();
        for (const pt of [
          { x: ev.x ?? 0, y: ev.y ?? 0 },
          { x: ev.x2 ?? 0, y: ev.y2 ?? 0 },
        ]) {
          for (let i = 0; i < 12; i += 1) {
            const ang = (Math.PI * 2 * i) / 12;
            particlesRef.current.push({
              x: pt.x,
              y: pt.y,
              vx: Math.cos(ang) * 145,
              vy: Math.sin(ang) * 145,
              life: 0.45,
              maxLife: 0.45,
              size: 5.5,
              color: '#CE93D8',
              shape: 'circle',
              rot: 0,
            });
          }
        }
      } else if (ev.type === 'reset_to_tee') {
        soundRef.current?.playGolfReset();
        textsRef.current.push({
          x: ev.x ?? 0,
          y: (ev.y ?? 0) - 30,
          vy: -36,
          text: '¡AL INICIO!',
          color: '#FF8A80',
          life: 1.2,
          maxLife: 1.2,
          scale: 1.0,
        });
      } else if (ev.type === 'hole_change') {
        trailsRef.current.clear();
        particlesRef.current = [];
        textsRef.current = [];
        shockwavesRef.current = [];
      }
    }
  }, [snapshot]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 1280;
    let height = 720;
    let dpr = 1;
    let lastMs = performance.now();

    const resize = () => {
      const r = host.getBoundingClientRect();
      width = Math.max(320, r.width);
      height = Math.max(240, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };
    resize();
    window.addEventListener('resize', resize, { passive: true });

    let rafId = 0;
    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;
      const s = snapRef.current;
      const hole = s.holeDef;

      // Decaimiento de pulsos de bumpers
      for (const [bid, val] of bumperPulseRef.current.entries()) {
        const next = val - dt * 6;
        if (next <= 0) bumperPulseRef.current.delete(bid);
        else bumperPulseRef.current.set(bid, next);
      }

      // Actualizar partículas, textos y estelas
      shakeRef.current = Math.max(0, shakeRef.current - dt * 20);
      particlesRef.current = particlesRef.current.filter((p) => {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-2.8 * dt);
        p.vy *= Math.exp(-2.8 * dt);
        p.rot += dt * 4;
        return p.life > 0;
      });
      textsRef.current = textsRef.current.filter((ft) => {
        ft.life -= dt;
        ft.y += ft.vy * dt;
        ft.vy *= Math.exp(-2.2 * dt);
        return ft.life > 0;
      });
      shockwavesRef.current = shockwavesRef.current.filter((sw) => {
        sw.life -= dt;
        return sw.life > 0;
      });

      for (const b of s.balls) {
        const speed = Math.hypot(b.vx, b.vy);
        let list = trailsRef.current.get(b.slot);
        if (!list) {
          list = [];
          trailsRef.current.set(b.slot, list);
        }
        if (speed > 45 && !b.sunk) {
          list.push({ x: b.x, y: b.y, alpha: Math.min(0.65, speed / 750) });
          if (list.length > 14) list.shift();
        }
        for (const tp of list) tp.alpha = Math.max(0, tp.alpha - dt * 2.1);
        while (list.length > 0 && list[0].alpha <= 0.02) list.shift();
      }

      // Actualizar cámara dinámica
      const cam = cameraRef.current.update(s, dt, width, height);
      const fitScale = Math.min((width - 36) / GOLF_WORLD_W, (height - 64) / GOLF_WORLD_H);
      const effScale = fitScale * cam.zoom;
      const shakeX = shakeRef.current > 0.2 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;
      const shakeY = shakeRef.current > 0.2 ? (Math.random() - 0.5) * shakeRef.current * 2 : 0;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Exterior soleado (océano turquesa con olas suaves)
      const bg = ctx.createLinearGradient(0, 0, 0, height);
      bg.addColorStop(0, '#1CB2C0');
      bg.addColorStop(1, '#12849E');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 16; i += 1) {
        const wy = (i * 56 + 18) % height;
        const wx = ((i * 195 + (now / 1000) * 18) % (width + 140)) - 70;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 24, wy - 6, wx + 48, wy);
        ctx.stroke();
      }

      // Aplicar transformación de cámara
      ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
      ctx.scale(effScale, effScale);
      ctx.translate(-cam.x, -cam.y);

      // 2. Fairway (green jugable con franjas alternas de siega)
      for (const poly of hole.fairway) {
        if (poly.points.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(poly.points[0].x, poly.points[0].y);
        for (let i = 1; i < poly.points.length; i += 1) {
          ctx.lineTo(poly.points[i].x, poly.points[i].y);
        }
        ctx.closePath();

        // Sombra proyectada exterior del green
        ctx.save();
        ctx.translate(10, 14);
        ctx.fillStyle = 'rgba(30, 27, 46, 0.28)';
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = s.activeModifiers?.frozenMap ? '#8FE4FA' : '#29B15E';
        ctx.fill();
        ctx.clip();

        ctx.fillStyle = s.activeModifiers?.frozenMap ? '#B4F0FF' : '#34C26B';
        for (let x = 0; x < GOLF_WORLD_W; x += 68) {
          if ((x / 68) % 2 === 0) ctx.fillRect(x, 0, 34, GOLF_WORLD_H);
        }

        if (s.activeModifiers?.frozenMap) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 14;
          for (let gx = -GOLF_WORLD_H; gx < GOLF_WORLD_W + GOLF_WORLD_H; gx += 120) {
            ctx.beginPath();
            ctx.moveTo(gx, GOLF_WORLD_H);
            ctx.lineTo(gx + GOLF_WORLD_H, 0);
            ctx.stroke();
          }
        }

        // Halo sutil de green alrededor del hoyo
        ctx.beginPath();
        ctx.arc(hole.cup.x, hole.cup.y, 82, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(130, 255, 165, 0.14)';
        ctx.fill();
        ctx.restore();
      }

      // 2.5. Modificadores de superficie: Arena, Hielo, Agua, Pendientes, Turbo, Portales y Raíles móviles
      const tSec = now / 1000;

      // Arena / Búnker
      for (const z of hole.sand ?? []) {
        ctx.save();
        ctx.fillStyle = '#E8C67D';
        ctx.strokeStyle = '#9C7838';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(138, 98, 34, 0.28)';
        for (let py = z.y + 12; py < z.y + z.h - 8; py += 16) {
          for (let px = z.x + 12; px < z.x + z.w - 8; px += 18) {
            ctx.beginPath();
            ctx.arc(px + ((py % 32) / 6), py, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Hielo
      for (const z of hole.ice ?? []) {
        ctx.save();
        ctx.fillStyle = '#AEEBFF';
        ctx.strokeStyle = '#38A8D6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 14);
        ctx.fill();
        ctx.stroke();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 10;
        for (let gx = z.x - z.h; gx < z.x + z.w + z.h; gx += 64) {
          ctx.beginPath();
          ctx.moveTo(gx, z.y + z.h);
          ctx.lineTo(gx + z.h, z.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Agua / Foso (+ charcos dinámicos de Lluvia de Charcos)
      const allWater =
        s.dynamicWater && s.dynamicWater.length > 0
          ? [...(hole.water ?? []), ...s.dynamicWater]
          : (hole.water ?? []);
      for (const z of allWater) {
        ctx.save();
        ctx.fillStyle = '#0D7896';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 12);
        ctx.fill();
        ctx.stroke();
        ctx.clip();
        ctx.strokeStyle = 'rgba(130, 232, 255, 0.42)';
        ctx.lineWidth = 3;
        for (let ry = z.y + 18; ry < z.y + z.h - 10; ry += 26) {
          const shift = Math.sin(tSec * 2 + ry * 0.08) * 10;
          ctx.beginPath();
          ctx.moveTo(z.x + 12 + shift, ry);
          ctx.quadraticCurveTo(z.x + z.w * 0.5 + shift, ry - 6, z.x + z.w - 12 + shift, ry);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Pendientes / Rampas
      for (const sl of hole.slopes ?? []) {
        const ang = sl.angle ?? 0;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 244, 196, 0.28)';
        ctx.strokeStyle = 'rgba(30, 27, 46, 0.2)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(sl.x, sl.y, sl.w, sl.h, 10);
        ctx.fill();
        ctx.stroke();
        ctx.clip();
        ctx.translate(sl.x + sl.w / 2, sl.y + sl.h / 2);
        ctx.rotate(ang);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const span = Math.max(sl.w, sl.h);
        const offset = ((tSec * 38) % 36) - 18;
        for (let sx = -span / 2 + offset; sx < span / 2; sx += 36) {
          ctx.beginPath();
          ctx.moveTo(sx - 8, -18);
          ctx.lineTo(sx + 8, 0);
          ctx.lineTo(sx - 8, 18);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Paneles Turbo
      for (const bo of hole.boosts ?? []) {
        const ang = bo.angle ?? 0;
        ctx.save();
        ctx.fillStyle = '#FFAB00';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(bo.x, bo.y, bo.w, bo.h, 12);
        ctx.fill();
        ctx.stroke();
        ctx.clip();
        ctx.translate(bo.x + bo.w / 2, bo.y + bo.h / 2);
        ctx.rotate(ang);
        ctx.strokeStyle = '#FFFDF7';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const span = Math.max(bo.w, bo.h);
        const offset = ((tSec * 120) % 34) - 17;
        for (let sx = -span / 2 + offset; sx < span / 2; sx += 34) {
          ctx.beginPath();
          ctx.moveTo(sx - 9, -16);
          ctx.lineTo(sx + 9, 0);
          ctx.lineTo(sx - 9, 16);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Portales emparejados
      for (const portal of hole.portals ?? []) {
        ctx.save();
        ctx.translate(portal.x, portal.y);
        ctx.beginPath();
        ctx.arc(0, 0, portal.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#1E1B2E';
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = portal.color;
        ctx.stroke();

        ctx.rotate(tSec * 2.4);
        ctx.beginPath();
        ctx.arc(0, 0, portal.radius - 7, 0, Math.PI * 2);
        ctx.setLineDash([7, 7]);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Raíles visibles de obstáculos móviles
      for (const mw of hole.movingWalls ?? []) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(mw.ax, mw.ay);
        ctx.lineTo(mw.bx, mw.by);
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(30, 27, 46, 0.25)';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 8]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 3. Zona de salida (Tee pad)
      ctx.beginPath();
      ctx.arc(hole.tee.x, hole.tee.y, 28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(244, 225, 193, 0.8)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(30, 27, 46, 0.45)';
      ctx.stroke();
      ctx.setLineDash([]);

      // 4. Hoyo (copa profunda + aro blanco + aura dorada si es Hoyo Gigante)
      const cupScale = s.activeModifiers?.cupRadiusScale ?? 1;
      const cupR = GOLF_CUP_RADIUS * cupScale;
      if (cupScale > 1.05) {
        const auraPulse = 1 + Math.sin(now / 190) * 0.08;
        ctx.beginPath();
        ctx.arc(hole.cup.x, hole.cup.y, (cupR + 12) * auraPulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 193, 7, 0.28)';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#FFB300';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(hole.cup.x, hole.cup.y, cupR, 0, Math.PI * 2);
      ctx.fillStyle = '#14121F';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = cupScale > 1.05 ? '#FFE066' : '#FFFFFF';
      ctx.stroke();

      // 4.5. Cajas Misteriosas flotantes (solo si están activas y no recogidas)
      if (s.mysteryBoxesEnabled && hole.mysteryBoxes) {
        const picked = new Set(s.pickedBoxIds ?? []);
        for (const box of hole.mysteryBoxes) {
          if (picked.has(box.id)) continue;
          const br = box.radius ?? GOLF_MYSTERY_BOX_RADIUS;
          const pulse = 1 + Math.sin(tSec * 4.2 + box.x * 0.03) * 0.07;
          const tilt = Math.sin(tSec * 2.2 + box.y * 0.02) * 0.14;
          const bob = Math.sin(tSec * 3.1 + box.x * 0.02) * 2.5;
          ctx.save();
          ctx.translate(box.x, box.y + bob);

          // Sombra suave
          ctx.beginPath();
          ctx.ellipse(2, br + 2 - bob, br * 0.85, br * 0.38, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(30, 27, 46, 0.28)';
          ctx.fill();

          ctx.rotate(tilt);
          ctx.scale(pulse, pulse);

          // Cuerpo dorado / violeta con borde tinta
          const side = br * 1.65;
          ctx.beginPath();
          ctx.roundRect(-side / 2, -side / 2, side, side, 9);
          ctx.fillStyle = '#7E57C2';
          ctx.fill();
          ctx.lineWidth = 4;
          ctx.strokeStyle = INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(-side / 2 + 4, -side / 2 + 4, side - 8, side - 8, 6);
          ctx.fillStyle = '#FFD54F';
          ctx.fill();
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = INK;
          ctx.stroke();

          // Signo '?' vectorial
          ctx.font = '800 20px "Fredoka", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3;
          ctx.strokeStyle = INK;
          ctx.strokeText('?', 0, 1);
          ctx.fillStyle = '#7E57C2';
          ctx.fillText('?', 0, 1);
          ctx.restore();
        }
      }

      // 5. Muros 2.5D táctiles (sombra + extrusión + contorno + bisel iluminado)
      ctx.lineCap = 'round';
      const pinball = Boolean(s.activeModifiers?.pinballWalls);
      for (const w of hole.walls) {
        const col =
          pinball
            ? { side: '#AD1457', top: '#EC407A', rim: '#FFE082' }
            : w.style === 'bumper'
              ? { side: '#B8291E', top: '#FF4D3D', rim: '#FF988E' }
              : w.style === 'stone'
                ? { side: '#5E6678', top: '#949EB3', rim: '#D2D9E8' }
                : { side: '#8F4D22', top: '#D47B42', rim: '#F2AE79' };

        ctx.beginPath();
        ctx.moveTo(w.x1 + 4, w.y1 + 7);
        ctx.lineTo(w.x2 + 4, w.y2 + 7);
        ctx.lineWidth = 20;
        ctx.strokeStyle = 'rgba(30, 27, 46, 0.26)';
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.lineWidth = 20;
        ctx.strokeStyle = INK;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1);
        ctx.lineTo(w.x2, w.y2);
        ctx.lineWidth = 13;
        ctx.strokeStyle = col.side;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - 1.5);
        ctx.lineTo(w.x2, w.y2 - 1.5);
        ctx.lineWidth = 9;
        ctx.strokeStyle = col.top;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(w.x1, w.y1 - 3.5);
        ctx.lineTo(w.x2, w.y2 - 3.5);
        ctx.lineWidth = 3;
        ctx.strokeStyle = col.rim;
        ctx.stroke();
      }

      // 5.5. Obstáculos móviles 2.5D y Bumpers de rebote pinball
      for (const mw of hole.movingWalls ?? []) {
        const r = getMovingWallRect(mw, s.simTime);
        ctx.save();
        ctx.fillStyle = 'rgba(30, 27, 46, 0.26)';
        ctx.beginPath();
        ctx.roundRect(r.x + 5, r.y + 8, r.w, r.h, 9);
        ctx.fill();

        ctx.fillStyle = '#FF7043';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 9);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath();
        ctx.roundRect(r.x + 5, r.y + 5, Math.max(6, r.w - 10), Math.max(6, r.h * 0.25), 5);
        ctx.fill();
        ctx.restore();
      }

      for (const bp of hole.bumpers ?? []) {
        const pulse = bumperPulseRef.current.get(bp.id) ?? 0;
        const r = bp.radius * (1 + pulse * 0.26);
        ctx.save();
        ctx.translate(bp.x, bp.y);
        ctx.beginPath();
        ctx.arc(3, 6, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(30, 27, 46, 0.28)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = pulse > 0.2 ? '#FFE066' : '#FF4D3D';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = INK;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = '#FFD54F';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFDF7';
        ctx.fill();
        ctx.restore();
      }

      // 6. Mira progresiva + predicción del primer rebote (Raycast 2D)
      if (s.aimPreview && s.aimPreview.active && !s.waitingForStop) {
        const shooter = s.balls.find((b) => b.slot === s.aimPreview!.slot);
        if (shooter && !shooter.sunk) {
          const power = s.aimPreview.power;
          const aimColor = getPowerColor(power);
          const previewLen = 95 + power * 360;
          const bounceLen = 65 + power * 65;
          const ray = castAimRay(
            { x: shooter.x, y: shooter.y },
            s.aimPreview.angle,
            previewLen,
            hole.walls,
            shooter.radius || GOLF_BALL_RADIUS,
            bounceLen,
          );

          ctx.save();
          const dx = ray.endPoint.x - ray.origin.x;
          const dy = ray.endPoint.y - ray.origin.y;
          const segDist = Math.hypot(dx, dy);
          const step = 22;
          const dotCount = Math.floor(segDist / step);

          for (let i = 1; i <= dotCount; i += 1) {
            const frac = (i * step) / Math.max(1, segDist);
            const px = ray.origin.x + dx * frac;
            const py = ray.origin.y + dy * frac;
            const dotR = 3.5 + (1 - frac * 0.45) * 3.8;
            ctx.beginPath();
            ctx.arc(px, py, dotR, 0, Math.PI * 2);
            ctx.fillStyle = aimColor;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = INK;
            ctx.stroke();
          }

          if (ray.hitWall && ray.bounceEnd) {
            ctx.beginPath();
            ctx.moveTo(ray.endPoint.x, ray.endPoint.y);
            ctx.lineTo(ray.bounceEnd.x, ray.bounceEnd.y);
            ctx.lineWidth = 4.5;
            ctx.setLineDash([8, 8]);
            ctx.strokeStyle = '#FFFDF7';
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.beginPath();
            ctx.arc(ray.endPoint.x, ray.endPoint.y, 10, 0, Math.PI * 2);
            ctx.fillStyle = aimColor;
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = INK;
            ctx.stroke();
          } else {
            ctx.translate(ray.endPoint.x, ray.endPoint.y);
            ctx.rotate(s.aimPreview.angle);
            ctx.beginPath();
            ctx.moveTo(10, 0);
            ctx.lineTo(-7, -8);
            ctx.lineTo(-4, 0);
            ctx.lineTo(-7, 8);
            ctx.closePath();
            ctx.fillStyle = aimColor;
            ctx.fill();
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = INK;
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 7. Estelas suaves de velocidad
      for (const b of s.balls) {
        const list = trailsRef.current.get(b.slot);
        if (!list) continue;
        for (const tp of list) {
          ctx.save();
          ctx.globalAlpha = tp.alpha * 0.45;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y, b.radius * 0.65, 0, Math.PI * 2);
          ctx.fillStyle = b.color;
          ctx.fill();
          ctx.restore();
        }
      }

      // 8. Pelotas con personalidad
      const sortedBalls = [...s.balls].sort((a, b) => {
        if (a.slot === s.currentTurnSlot) return 1;
        if (b.slot === s.currentTurnSlot) return -1;
        return a.slot - b.slot;
      });

      let ballNearCup = false;
      for (const b of sortedBalls) {
        if (b.maxedOut) continue;
        if (!b.sunk && Math.hypot(b.x - hole.cup.x, b.y - hole.cup.y) < 96) {
          ballNearCup = true;
        }
        const isTurn = b.slot === s.currentTurnSlot && !s.waitingForStop;
        const r = b.radius * b.sinkProgress;

        const isGhost = Boolean(
          s.activeModifiers?.byPlayer?.[b.slot]?.some((e) => e.id === 'ghost_ball'),
        );
        ctx.save();
        ctx.translate(b.x, b.y);
        if (isGhost) ctx.globalAlpha = 0.56;

        if (isTurn) {
          const pulse = 1 + Math.sin(now / 180) * 0.14;
          ctx.beginPath();
          ctx.arc(0, 0, (b.radius + 9) * pulse, 0, Math.PI * 2);
          ctx.strokeStyle = isGhost ? '#C5CAE9' : '#FFE066';
          ctx.lineWidth = 4;
          if (isGhost) ctx.setLineDash([6, 5]);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (!b.sunk) {
          ctx.beginPath();
          ctx.ellipse(2.5, 5.5, r, r * 0.65, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(30, 27, 46, 0.3)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.fill();
        ctx.lineWidth = 3.4;
        ctx.strokeStyle = INK;
        ctx.stroke();

        if (b.sinkProgress > 0.4) {
          ctx.beginPath();
          ctx.arc(-r * 0.3, -r * 0.32, r * 0.32, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.fill();
        }

        if (isTurn && !b.sunk) {
          ctx.font = '700 13px "Fredoka", sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = INK;
          ctx.strokeText(b.name, 0, -b.radius - 13);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(b.name, 0, -b.radius - 13);
        }

        ctx.restore();
      }

      // 9. Banderín bermellón (se atenúa/levanta suavemente cuando hay una pelota cerca)
      ctx.save();
      ctx.translate(hole.cup.x, hole.cup.y);
      ctx.globalAlpha = ballNearCup ? 0.34 : 1;
      if (ballNearCup) ctx.translate(0, -14);
      ctx.lineWidth = 4;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -60);
      ctx.stroke();

      const wave = Math.sin(now / 240) * 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -60);
      ctx.lineTo(40, -47 + wave);
      ctx.lineTo(0, -34);
      ctx.closePath();
      ctx.fillStyle = '#FF4D3D';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.restore();

      // 10. Ondas expansivas, partículas y confeti geométrico
      for (const sw of shockwavesRef.current) {
        const p = 1 - sw.life / sw.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, 24 + p * 380, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(2, 14 * (1 - p));
        ctx.strokeStyle = '#FF6D00';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, 16 + p * 260, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1.5, 6 * (1 - p));
        ctx.strokeStyle = '#FFE066';
        ctx.stroke();
        ctx.restore();
      }

      for (const p of particlesRef.current) {
        const t = Math.max(0, p.life / p.maxLife);
        ctx.save();
        ctx.globalAlpha = t;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * t, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 11. Textos flotantes (Hoyo en Uno, Birdie, Par...)
      for (const ft of textsRef.current) {
        const t = Math.max(0, ft.life / ft.maxLife);
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 1.4);
        ctx.translate(ft.x, ft.y);
        const pop = t > 0.8 ? 1 + (t - 0.8) * 1.4 : 1;
        ctx.scale(ft.scale * pop, ft.scale * pop);
        ctx.font = '700 28px "Fredoka", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 6;
        ctx.strokeStyle = INK;
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      }

      ctx.restore();

      // 12. Líneas animadas de aire en pantalla si hay Vendaval Lateral activo
      if (s.activeModifiers?.windDir) {
        const wv = getWindVector(s.activeModifiers.windDir);
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let i = 0; i < 18; i += 1) {
          const base = (i * 97 + tSec * 360) % (Math.max(width, height) + 120);
          const lane = ((i * 157 + 41) % Math.max(width, height));
          let x1 = 0;
          let y1 = 0;
          if (wv.x !== 0) {
            x1 = wv.x > 0 ? base - 60 : width - base + 60;
            y1 = lane % height;
          } else {
            x1 = lane % width;
            y1 = wv.y > 0 ? base - 60 : height - base + 60;
          }
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + wv.x * 58, y1 + wv.y * 58);
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={hostRef} className="golf-canvas-host">
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
