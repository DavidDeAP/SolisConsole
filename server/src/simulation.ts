import { BRAWLER_MAPS, type ThemedArenaMap } from '../../shared/games/brawler/maps.js';
import type {
  ArenaSnapshot,
  ControllerHudState,
  CrateState,
  FighterState,
  FighterStats,
  MatchPhase,
  NearbyPickupHud,
  PickupKind,
  PickupState,
  PlayerActionPayload,
  PlayerInputPayload,
  PlayerSlot,
  ProjectileState,
  StormState,
  WallObstacle,
  WeaponId,
  WorldEvent,
} from '../../shared/game/types.js';
import {
  AUTO_ITEM_PICKUP_RADIUS,
  CRATE_MAX_HP,
  CRATE_SIZE,
  FIGHTER_BASE_SPEED,
  FIGHTER_DASH_COOLDOWN,
  FIGHTER_DASH_DURATION,
  FIGHTER_DASH_SPEED,
  FIGHTER_MAX_HP,
  FIGHTER_RADIUS,
  FIGHTER_SPEED_BOOST_MULT,
  ITEM_LABELS,
  PICKABLE_WEAPONS,
  PICKUP_INTERACT_RADIUS,
  PLAYER_COLORS,
  STORM_BASE_DPS,
  STORM_DELAY_SEC,
  STORM_MIN_RADIUS,
  STORM_SHRINK_DURATION_SEC,
  WEAPONS,
  WORLD_HEIGHT,
  WORLD_MARGIN,
  WORLD_WIDTH,
} from '../../shared/game/weapons.js';
import type { HapticEventPayload, LobbySlotInfo } from '../../shared/protocol.js';

interface InternalFighter extends FighterState {
  input: PlayerInputPayload;
  dashVx: number;
  dashVy: number;
  kbVx: number;
  kbVy: number;
  stormTickAccum: number;
  weaponsUsed: Set<WeaponId>;
  deathTimeSec: number | null;
  placement: number;
  botThinkTimer: number;
  botStrafeDir: number;
  botWanderAngle: number;
  botFireTimer: number;
}

const COUNTDOWN_SEC = 3.2;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function circleRectResolve(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): { x: number; y: number; collided: boolean } {
  const nearestX = clamp(cx, rx, rx + rw);
  const nearestY = clamp(cy, ry, ry + rh);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const dSq = dx * dx + dy * dy;

  if (dSq >= r * r) {
    return { x: cx, y: cy, collided: false };
  }

  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    const push = r - d;
    return { x: cx + (dx / d) * push, y: cy + (dy / d) * push, collided: true };
  }

  const leftPen = cx - rx + r;
  const rightPen = rx + rw - cx + r;
  const topPen = cy - ry + r;
  const bottomPen = ry + rh - cy + r;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
  if (minPen === leftPen) return { x: rx - r, y: cy, collided: true };
  if (minPen === rightPen) return { x: rx + rw + r, y: cy, collided: true };
  if (minPen === topPen) return { x: cx, y: ry - r, collided: true };
  return { x: cx, y: ry + rh + r, collided: true };
}

function pointInRect(px: number, py: number, rx: number, ry: number, rw: number, rh: number): boolean {
  return px >= rx && px <= rx + rw && py >= ry && py <= ry + rh;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface SimulationCallbacks {
  onHaptic: (payload: HapticEventPayload) => void;
  onPhaseChange: (phase: MatchPhase) => void;
}

/**
 * Simulación autoritativa de Solis Arena (40 ticks/s) con rotación aleatoria
 * de 5 mapas sin repetición ("bag / no-repeat").
 */
export class ArenaSimulation {
  private tickCount = 0;
  private phase: MatchPhase = 'lobby';
  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private elapsedSec = 0;
  private supplyTimer = 10;
  private nextEntityId = 1;

  // Rotación bag/no-repeat de los 5 mapas
  private mapBag: ThemedArenaMap[] = [];
  private lastMapId: string | null = null;
  private currentMap: ThemedArenaMap = BRAWLER_MAPS[0];

  private fighters = new Map<PlayerSlot, InternalFighter>();
  private projectiles: ProjectileState[] = [];
  private crates: CrateState[] = [];
  private pickups: PickupState[] = [];
  private events: WorldEvent[] = [];
  private storm: StormState = this.createInitialStorm();
  private winnerSlot: PlayerSlot | null = null;
  private roundSummary: FighterStats[] | null = null;

  constructor(private readonly callbacks: SimulationCallbacks) {}

  public getPhase(): MatchPhase {
    return this.phase;
  }

  public getCurrentMapId(): string {
    return this.currentMap.id;
  }

  private drawNextMap(): ThemedArenaMap {
    if (this.mapBag.length === 0) {
      let nextBag = shuffle(BRAWLER_MAPS);
      // Garantiza que nunca salga el mismo mapa dos rondas seguidas al rellenar la bolsa
      if (this.lastMapId && nextBag.length > 1 && nextBag[0].id === this.lastMapId) {
        const swapIdx = 1 + Math.floor(Math.random() * (nextBag.length - 1));
        [nextBag[0], nextBag[swapIdx]] = [nextBag[swapIdx], nextBag[0]];
      }
      this.mapBag = nextBag;
    }

    const picked = this.mapBag.shift()!;
    this.lastMapId = picked.id;
    return picked;
  }

  public startRound(participants: LobbySlotInfo[]): void {
    this.currentMap = this.drawNextMap();

    this.tickCount = 0;
    this.elapsedSec = 0;
    this.supplyTimer = 11;
    this.countdownTimer = COUNTDOWN_SEC;
    this.lastCountdownInt = 4;
    this.winnerSlot = null;
    this.roundSummary = null;
    this.projectiles = [];
    this.events = [];
    this.fighters.clear();
    this.storm = this.createInitialStorm();

    this.crates = this.currentMap.cratePositions.map((pos) => ({
      id: `crate-${this.nextEntityId++}`,
      x: pos.x,
      y: pos.y,
      z: 0,
      w: CRATE_SIZE,
      h: CRATE_SIZE,
      hp: CRATE_MAX_HP,
      maxHp: CRATE_MAX_HP,
      hitFlash: 0,
    }));

    this.pickups = [];
    for (const pad of this.currentMap.weaponPads) {
      this.pickups.push({
        id: `pk-${this.nextEntityId++}`,
        kind: 'weapon',
        weaponId: pad.weaponId,
        x: pad.x,
        y: pad.y,
        z: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }
    for (const pad of this.currentMap.itemPads) {
      this.pickups.push({
        id: `pk-${this.nextEntityId++}`,
        kind: pad.kind,
        x: pad.x,
        y: pad.y,
        z: 0,
        bobPhase: Math.random() * Math.PI * 2,
      });
    }

    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;
    for (const info of participants) {
      const fighterSlot = info.slot as PlayerSlot;
      const spawn = this.currentMap.playerSpawns.find((s) => s.slot === fighterSlot) ?? {
        slot: fighterSlot,
        x: cx,
        y: cy,
      };
      const angleToCenter = Math.atan2(cy - spawn.y, cx - spawn.x);
      const fighter: InternalFighter = {
        slot: fighterSlot,
        name: info.name,
        isBot: info.isBot,
        color: PLAYER_COLORS[fighterSlot].hex,
        alive: true,
        x: spawn.x,
        y: spawn.y,
        z: 0,
        vx: 0,
        vy: 0,
        radius: FIGHTER_RADIUS,
        aimAngle: angleToCenter,
        isAiming: false,
        aimPower: 0,
        hp: FIGHTER_MAX_HP,
        maxHp: FIGHTER_MAX_HP,
        shield: 0,
        maxShield: 40,
        shieldTimer: 0,
        speedTimer: 0,
        weaponId: 'pistol',
        ammo: -1,
        maxAmmo: -1,
        fireCooldown: 0,
        dashCooldown: 0,
        dashMaxCooldown: FIGHTER_DASH_COOLDOWN,
        dashTimer: 0,
        superCharge: 0,
        inBush: false,
        revealedTimer: 0,
        hitFlash: 0,
        recoil: 0,
        walkCycle: 0,
        kills: 0,
        damageDealt: 0,
        cratesBroken: 0,
        input: { moveX: 0, moveY: 0, aimX: 0, aimY: 0, aiming: false },
        dashVx: 0,
        dashVy: 0,
        kbVx: 0,
        kbVy: 0,
        stormTickAccum: 0,
        weaponsUsed: new Set<WeaponId>(['pistol']),
        deathTimeSec: null,
        placement: 1,
        botThinkTimer: 0.1 + Math.random() * 0.2,
        botStrafeDir: Math.random() < 0.5 ? -1 : 1,
        botWanderAngle: angleToCenter,
        botFireTimer: 0.4 + Math.random() * 0.5,
      };
      this.fighters.set(fighterSlot, fighter);
    }

    this.phase = 'countdown';
    this.callbacks.onPhaseChange('countdown');
  }

  public resetToLobby(): void {
    this.phase = 'lobby';
    this.projectiles = [];
    this.crates = [];
    this.pickups = [];
    this.events = [];
    this.fighters.clear();
    this.winnerSlot = null;
    this.roundSummary = null;
    this.callbacks.onPhaseChange('lobby');
  }

  public removePlayerMidMatch(slot: PlayerSlot): void {
    const f = this.fighters.get(slot);
    if (!f || !f.alive || this.phase === 'lobby' || this.phase === 'victory') return;
    f.isBot = true;
  }

  public setInput(slot: PlayerSlot, payload: PlayerInputPayload): void {
    const f = this.fighters.get(slot);
    if (!f || f.isBot) return;

    const moveMag = Math.hypot(payload.moveX, payload.moveY);
    const moveScale = moveMag > 1 ? 1 / moveMag : 1;
    const aimMag = Math.hypot(payload.aimX, payload.aimY);

    f.input = {
      moveX: clamp(payload.moveX * moveScale, -1, 1),
      moveY: clamp(payload.moveY * moveScale, -1, 1),
      aimX: clamp(payload.aimX, -1, 1),
      aimY: clamp(payload.aimY, -1, 1),
      aiming: Boolean(payload.aiming && aimMag > 0.16),
    };

    if (f.input.aiming) {
      f.aimAngle = Math.atan2(f.input.aimY, f.input.aimX);
      f.isAiming = true;
      f.aimPower = clamp(aimMag, 0, 1);
    } else {
      f.isAiming = false;
      f.aimPower = 0;
    }
  }

  public performAction(slot: PlayerSlot, payload: PlayerActionPayload): void {
    if (this.phase !== 'playing') return;
    const f = this.fighters.get(slot);
    if (!f || !f.alive) return;

    switch (payload.action) {
      case 'fire': {
        const angle =
          typeof payload.angle === 'number' && Number.isFinite(payload.angle)
            ? payload.angle
            : f.aimAngle;
        const power = clamp(payload.power ?? f.aimPower ?? 0.72, 0.25, 1);
        f.aimAngle = angle;
        this.tryFire(f, angle, power);
        break;
      }
      case 'quick_fire': {
        const target = this.findAutoAimTarget(f);
        const angle = target ? Math.atan2(target.y - f.y, target.x - f.x) : f.aimAngle;
        const power = target
          ? clamp(dist(f.x, f.y, target.x, target.y) / WEAPONS[f.weaponId].range, 0.35, 1)
          : 0.65;
        f.aimAngle = angle;
        this.tryFire(f, angle, power);
        break;
      }
      case 'pickup':
        this.tryManualPickup(f);
        break;
      case 'dash':
        this.tryDash(f);
        break;
      case 'super':
        this.trySuper(f);
        break;
    }
  }

  public step(dt: number): void {
    this.tickCount += 1;
    this.events = [];

    if (this.phase === 'lobby' || this.phase === 'victory') return;

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const ceilVal = Math.max(0, Math.ceil(this.countdownTimer));
      if (ceilVal !== this.lastCountdownInt && ceilVal <= 3) {
        this.lastCountdownInt = ceilVal;
        this.events.push({ type: 'countdown_tick', value: ceilVal });
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'playing';
        this.events.push({ type: 'countdown_tick', value: 0 });
        this.callbacks.onPhaseChange('playing');
      }
      for (const p of this.pickups) p.bobPhase += dt * 3;
      return;
    }

    this.elapsedSec += dt;
    this.updateStorm(dt);

    this.supplyTimer -= dt;
    if (this.supplyTimer <= 0 && this.pickups.length < 14 && this.storm.currentRadius > 230) {
      this.supplyTimer = 11.5;
      this.spawnRandomLootInSafeZone();
    }

    for (const f of this.fighters.values()) {
      if (!f.alive) continue;
      if (f.isBot) this.updateBotAI(f, dt);
      this.updateFighter(f, dt);
    }

    this.resolveFighterOverlaps();
    this.updateProjectiles(dt);

    for (const p of this.pickups) p.bobPhase += dt * 3.1;
    for (const c of this.crates) {
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 5.5);
    }

    this.checkVictory();
  }

  public getSnapshot(): ArenaSnapshot {
    return {
      tick: this.tickCount,
      serverTime: Date.now(),
      phase: this.phase,
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      mapId: this.currentMap.id,
      mapName: this.currentMap.name,
      mapTagline: this.currentMap.tagline,
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      fighters: Array.from(this.fighters.values()).map((f) => ({
        slot: f.slot,
        name: f.name,
        isBot: f.isBot,
        color: f.color,
        alive: f.alive,
        x: Math.round(f.x * 10) / 10,
        y: Math.round(f.y * 10) / 10,
        z: Math.round(f.z * 10) / 10,
        vx: Math.round(f.vx * 10) / 10,
        vy: Math.round(f.vy * 10) / 10,
        radius: f.radius,
        aimAngle: Number(f.aimAngle.toFixed(3)),
        isAiming: f.isAiming,
        aimPower: Number(f.aimPower.toFixed(2)),
        hp: Math.round(f.hp),
        maxHp: f.maxHp,
        shield: Math.round(f.shield),
        maxShield: f.maxShield,
        shieldTimer: Number(f.shieldTimer.toFixed(1)),
        speedTimer: Number(f.speedTimer.toFixed(1)),
        weaponId: f.weaponId,
        ammo: f.ammo,
        maxAmmo: f.maxAmmo,
        fireCooldown: Number(f.fireCooldown.toFixed(2)),
        dashCooldown: Number(f.dashCooldown.toFixed(2)),
        dashMaxCooldown: f.dashMaxCooldown,
        dashTimer: Number(f.dashTimer.toFixed(2)),
        superCharge: Math.round(f.superCharge),
        inBush: f.inBush,
        revealedTimer: Number(f.revealedTimer.toFixed(2)),
        hitFlash: Number(f.hitFlash.toFixed(2)),
        recoil: Number(f.recoil.toFixed(2)),
        walkCycle: Number(f.walkCycle.toFixed(2)),
        kills: f.kills,
        damageDealt: Math.round(f.damageDealt),
        cratesBroken: f.cratesBroken,
      })),
      projectiles: this.projectiles.map((p) => ({
        ...p,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        z: Math.round(p.z * 10) / 10,
      })),
      crates: this.crates.map((c) => ({ ...c })),
      pickups: this.pickups.map((p) => ({
        ...p,
        bobPhase: Number(p.bobPhase.toFixed(2)),
      })),
      storm: {
        centerX: Math.round(this.storm.centerX),
        centerY: Math.round(this.storm.centerY),
        currentRadius: Math.round(this.storm.currentRadius),
        targetRadius: Math.round(this.storm.targetRadius),
        startRadius: Math.round(this.storm.startRadius),
        active: this.storm.active,
        startsInSec: Math.max(0, Math.ceil(this.storm.startsInSec)),
        dps: Math.round(this.storm.dps),
      },
      events: this.events,
      winnerSlot: this.winnerSlot,
      roundSummary: this.roundSummary,
    };
  }

  public getControllerHud(slot: PlayerSlot): ControllerHudState | null {
    const f = this.fighters.get(slot);
    if (!f) return null;

    const aliveCount = Array.from(this.fighters.values()).filter((x) => x.alive).length;
    const nearby = f.alive ? this.findNearestPickup(f, PICKUP_INTERACT_RADIUS) : null;
    const nearbyPickup: NearbyPickupHud | null = nearby
      ? {
          id: nearby.id,
          kind: nearby.kind,
          weaponId: nearby.weaponId,
          label:
            nearby.kind === 'weapon' && nearby.weaponId
              ? WEAPONS[nearby.weaponId].shortName
              : ITEM_LABELS[nearby.kind as Exclude<PickupKind, 'weapon'>],
        }
      : null;

    return {
      phase: this.phase,
      slot: f.slot,
      alive: f.alive,
      hp: Math.round(f.hp),
      maxHp: f.maxHp,
      shield: Math.round(f.shield),
      speedActive: f.speedTimer > 0,
      weaponId: f.weaponId,
      weaponName: WEAPONS[f.weaponId].shortName,
      ammo: f.ammo,
      maxAmmo: f.maxAmmo,
      dashReadyRatio: f.dashMaxCooldown > 0 ? clamp(1 - f.dashCooldown / f.dashMaxCooldown, 0, 1) : 1,
      superCharge: Math.round(f.superCharge),
      nearbyPickup,
      kills: f.kills,
      aliveCount,
      winnerSlot: this.winnerSlot,
      placement: f.alive && this.phase === 'victory' ? 1 : !f.alive ? f.placement : null,
      damageDealt: Math.round(f.damageDealt),
      stormActive: this.storm.active,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
    };
  }

  private createInitialStorm(): StormState {
    const offsetX = (Math.random() - 0.5) * 180;
    const offsetY = (Math.random() - 0.5) * 120;
    const startRadius = Math.hypot(WORLD_WIDTH / 2, WORLD_HEIGHT / 2) + 40;
    return {
      centerX: WORLD_WIDTH / 2 + offsetX,
      centerY: WORLD_HEIGHT / 2 + offsetY,
      currentRadius: startRadius,
      startRadius,
      targetRadius: STORM_MIN_RADIUS,
      active: false,
      startsInSec: STORM_DELAY_SEC,
      dps: STORM_BASE_DPS,
    };
  }

  private updateStorm(dt: number): void {
    if (this.elapsedSec < STORM_DELAY_SEC) {
      this.storm.active = false;
      this.storm.startsInSec = STORM_DELAY_SEC - this.elapsedSec;
      return;
    }

    this.storm.active = true;
    this.storm.startsInSec = 0;
    const shrinkElapsed = this.elapsedSec - STORM_DELAY_SEC;
    const progress = clamp(shrinkElapsed / STORM_SHRINK_DURATION_SEC, 0, 1);
    this.storm.currentRadius =
      this.storm.startRadius + (this.storm.targetRadius - this.storm.startRadius) * progress;
    this.storm.dps = STORM_BASE_DPS + progress * 14;

    for (const f of this.fighters.values()) {
      if (!f.alive) continue;
      const d = dist(f.x, f.y, this.storm.centerX, this.storm.centerY);
      if (d > this.storm.currentRadius) {
        f.stormTickAccum += dt;
        if (f.stormTickAccum >= 0.55) {
          f.stormTickAccum = 0;
          this.applyDamage(f, Math.round(this.storm.dps * 0.55), null, 'storm');
        }
      } else {
        f.stormTickAccum = 0;
      }
    }
  }

  private updateFighter(f: InternalFighter, dt: number): void {
    if (f.fireCooldown > 0) f.fireCooldown = Math.max(0, f.fireCooldown - dt);
    if (f.dashCooldown > 0) f.dashCooldown = Math.max(0, f.dashCooldown - dt);
    if (f.dashTimer > 0) f.dashTimer = Math.max(0, f.dashTimer - dt);
    if (f.revealedTimer > 0) f.revealedTimer = Math.max(0, f.revealedTimer - dt);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt * 5.2);
    if (f.recoil > 0) f.recoil = Math.max(0, f.recoil - dt * 6.5);
    if (f.speedTimer > 0) f.speedTimer = Math.max(0, f.speedTimer - dt);
    if (f.shieldTimer > 0) {
      f.shieldTimer = Math.max(0, f.shieldTimer - dt);
      if (f.shieldTimer === 0) f.shield = 0;
    }

    if (f.superCharge < 100) {
      f.superCharge = Math.min(100, f.superCharge + dt * 2.2);
    }

    if (f.dashTimer > 0) {
      f.vx = f.dashVx;
      f.vy = f.dashVy;
    } else {
      const speedMult = f.speedTimer > 0 ? FIGHTER_SPEED_BOOST_MULT : 1;
      f.vx = f.input.moveX * FIGHTER_BASE_SPEED * speedMult + f.kbVx;
      f.vy = f.input.moveY * FIGHTER_BASE_SPEED * speedMult + f.kbVy;
    }

    const kbDecay = Math.exp(-10 * dt);
    f.kbVx *= kbDecay;
    f.kbVy *= kbDecay;
    if (Math.abs(f.kbVx) < 4) f.kbVx = 0;
    if (Math.abs(f.kbVy) < 4) f.kbVy = 0;

    const moveMag = Math.hypot(f.input.moveX, f.input.moveY);
    if (!f.isAiming && moveMag > 0.25 && !f.isBot) {
      const moveAngle = Math.atan2(f.input.moveY, f.input.moveX);
      const diff = normalizeAngle(moveAngle - f.aimAngle);
      f.aimAngle = normalizeAngle(f.aimAngle + diff * Math.min(1, dt * 11));
    }

    if (moveMag > 0.15) {
      f.walkCycle += dt * (f.speedTimer > 0 ? 18 : 13) * moveMag;
    }

    f.x = clamp(f.x + f.vx * dt, WORLD_MARGIN + f.radius, WORLD_WIDTH - WORLD_MARGIN - f.radius);
    f.y = clamp(f.y + f.vy * dt, WORLD_MARGIN + f.radius, WORLD_HEIGHT - WORLD_MARGIN - f.radius);

    for (const wall of this.currentMap.walls) {
      const res = circleRectResolve(f.x, f.y, f.radius, wall.x, wall.y, wall.w, wall.h);
      f.x = res.x;
      f.y = res.y;
    }

    for (const crate of this.crates) {
      const res = circleRectResolve(
        f.x,
        f.y,
        f.radius,
        crate.x - crate.w / 2,
        crate.y - crate.h / 2,
        crate.w,
        crate.h,
      );
      f.x = res.x;
      f.y = res.y;
    }

    f.inBush = this.currentMap.bushes.some((b) => pointInRect(f.x, f.y, b.x, b.y, b.w, b.h));

    const autoItem = this.findNearestPickup(f, AUTO_ITEM_PICKUP_RADIUS, true);
    if (autoItem && autoItem.kind !== 'weapon') {
      this.consumePickup(f, autoItem);
    }
  }

  private resolveFighterOverlaps(): void {
    const alive = Array.from(this.fighters.values()).filter((f) => f.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (d > 0.001 && d < minDist) {
          const push = (minDist - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  private tryFire(f: InternalFighter, angle: number, power: number): void {
    if (f.fireCooldown > 0) return;

    const spec = WEAPONS[f.weaponId];
    f.fireCooldown = spec.fireCooldown;
    f.recoil = 1;
    f.revealedTimer = 1.4;

    const muzzleDist = f.radius + 14;
    const muzzleX = f.x + Math.cos(angle) * muzzleDist;
    const muzzleY = f.y + Math.sin(angle) * muzzleDist;

    if (spec.id === 'grenade') {
      const targetDist = Math.max(150, spec.range * power);
      const targetX = clamp(f.x + Math.cos(angle) * targetDist, WORLD_MARGIN + 20, WORLD_WIDTH - WORLD_MARGIN - 20);
      const targetY = clamp(f.y + Math.sin(angle) * targetDist, WORLD_MARGIN + 20, WORLD_HEIGHT - WORLD_MARGIN - 20);
      const minT = spec.flightTimeMin ?? 0.42;
      const maxT = spec.flightTimeMax ?? 0.85;
      const flightTime = minT + (maxT - minT) * clamp(targetDist / spec.range, 0, 1);

      this.projectiles.push({
        id: `prj-${this.nextEntityId++}`,
        ownerSlot: f.slot,
        weaponId: spec.id,
        x: muzzleX,
        y: muzzleY,
        z: 18,
        vx: (targetX - muzzleX) / flightTime,
        vy: (targetY - muzzleY) / flightTime,
        vz: 0,
        radius: spec.projectileRadius,
        targetX,
        targetY,
        blastRadius: spec.blastRadius ?? 115,
        age: 0,
        maxAge: flightTime,
      });
    } else {
      for (let i = 0; i < spec.pellets; i += 1) {
        const spreadOffset =
          spec.pellets === 1
            ? (Math.random() - 0.5) * spec.spreadRad
            : -spec.spreadRad / 2 + (spec.spreadRad / (spec.pellets - 1)) * i + (Math.random() - 0.5) * 0.04;
        const shotAngle = angle + spreadOffset;
        this.projectiles.push({
          id: `prj-${this.nextEntityId++}`,
          ownerSlot: f.slot,
          weaponId: spec.id,
          x: muzzleX,
          y: muzzleY,
          z: 18,
          vx: Math.cos(shotAngle) * spec.projectileSpeed,
          vy: Math.sin(shotAngle) * spec.projectileSpeed,
          vz: 0,
          radius: spec.projectileRadius,
          age: 0,
          maxAge: spec.range / spec.projectileSpeed,
        });
      }
    }

    f.kbVx -= Math.cos(angle) * (spec.id === 'shotgun' ? 145 : spec.id === 'sniper' ? 95 : 42);
    f.kbVy -= Math.sin(angle) * (spec.id === 'shotgun' ? 145 : spec.id === 'sniper' ? 95 : 42);

    this.events.push({ type: 'shot', slot: f.slot, weaponId: spec.id, x: muzzleX, y: muzzleY, angle });

    if (!f.isBot) {
      this.callbacks.onHaptic({
        slot: f.slot,
        kind: 'fire',
        pattern: spec.id === 'shotgun' || spec.id === 'grenade' ? 24 : spec.id === 'sniper' ? 20 : 12,
      });
    }

    if (f.ammo > 0) {
      f.ammo -= 1;
      if (f.ammo === 0) {
        f.weaponId = 'pistol';
        f.ammo = -1;
        f.maxAmmo = -1;
      }
    }
  }

  private tryDash(f: InternalFighter): void {
    if (f.dashCooldown > 0 || f.dashTimer > 0) return;

    const moveMag = Math.hypot(f.input.moveX, f.input.moveY);
    const angle = moveMag > 0.15 ? Math.atan2(f.input.moveY, f.input.moveX) : f.aimAngle;

    f.dashTimer = FIGHTER_DASH_DURATION;
    f.dashCooldown = f.dashMaxCooldown;
    f.dashVx = Math.cos(angle) * FIGHTER_DASH_SPEED;
    f.dashVy = Math.sin(angle) * FIGHTER_DASH_SPEED;
    f.revealedTimer = 0.8;

    this.events.push({ type: 'dash', slot: f.slot, x: f.x, y: f.y, angle });
    if (!f.isBot) {
      this.callbacks.onHaptic({ slot: f.slot, kind: 'dash', pattern: 18 });
    }
  }

  private trySuper(f: InternalFighter): void {
    if (f.superCharge < 100) return;
    f.superCharge = 0;

    const blastRadius = 210;
    const damage = 44;

    f.shield = Math.min(f.maxShield, f.shield + 28);
    f.shieldTimer = 5.5;
    if (f.hp < f.maxHp) {
      const healAmt = Math.min(18, f.maxHp - f.hp);
      f.hp += healAmt;
      this.events.push({ type: 'heal', slot: f.slot, amount: healAmt, x: f.x, y: f.y });
    }
    f.revealedTimer = 1.6;

    this.events.push({ type: 'explosion', x: f.x, y: f.y, radius: blastRadius, kind: 'super', color: f.color });
    if (!f.isBot) {
      this.callbacks.onHaptic({ slot: f.slot, kind: 'super', pattern: [28, 25, 42] });
    }

    for (const target of this.fighters.values()) {
      if (!target.alive || target.slot === f.slot) continue;
      if (dist(f.x, f.y, target.x, target.y) <= blastRadius + target.radius) {
        const ang = Math.atan2(target.y - f.y, target.x - f.x);
        target.kbVx += Math.cos(ang) * 460;
        target.kbVy += Math.sin(ang) * 460;
        this.applyDamage(target, damage, f, 'super');
      }
    }

    this.damageCratesInRadius(f.x, f.y, blastRadius, 80, f);
  }

  private tryManualPickup(f: InternalFighter): void {
    const pickup = this.findNearestPickup(f, PICKUP_INTERACT_RADIUS);
    if (!pickup) return;
    this.consumePickup(f, pickup);
  }

  private findNearestPickup(f: InternalFighter, maxRadius: number, itemsOnly = false): PickupState | null {
    let best: PickupState | null = null;
    let bestDist = maxRadius;

    for (const p of this.pickups) {
      if (itemsOnly && p.kind === 'weapon') continue;
      const d = dist(f.x, f.y, p.x, p.y);
      if (d <= bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  private consumePickup(f: InternalFighter, pickup: PickupState): void {
    const idx = this.pickups.indexOf(pickup);
    if (idx === -1) return;
    this.pickups.splice(idx, 1);

    if (pickup.kind === 'weapon' && pickup.weaponId) {
      if (f.weaponId !== 'pistol' && f.ammo > 0 && f.weaponId !== pickup.weaponId) {
        this.pickups.push({
          id: `pk-${this.nextEntityId++}`,
          kind: 'weapon',
          weaponId: f.weaponId,
          x: clamp(f.x + (Math.random() - 0.5) * 28, WORLD_MARGIN + 30, WORLD_WIDTH - WORLD_MARGIN - 30),
          y: clamp(f.y + (Math.random() - 0.5) * 28, WORLD_MARGIN + 30, WORLD_HEIGHT - WORLD_MARGIN - 30),
          z: 0,
          bobPhase: 0,
        });
      }
      const spec = WEAPONS[pickup.weaponId];
      f.weaponId = spec.id;
      f.ammo = spec.maxAmmo;
      f.maxAmmo = spec.maxAmmo;
      f.weaponsUsed.add(spec.id);
    } else if (pickup.kind === 'medkit') {
      const amount = Math.min(45, f.maxHp - f.hp);
      f.hp += amount;
      this.events.push({ type: 'heal', slot: f.slot, amount: Math.max(amount, 45), x: f.x, y: f.y });
    } else if (pickup.kind === 'shield') {
      f.shield = f.maxShield;
      f.shieldTimer = 8.5;
    } else if (pickup.kind === 'speed') {
      f.speedTimer = 6.0;
    }

    this.events.push({ type: 'pickup', slot: f.slot, kind: pickup.kind, weaponId: pickup.weaponId, x: pickup.x, y: pickup.y });
    if (!f.isBot) {
      this.callbacks.onHaptic({ slot: f.slot, kind: 'pickup', pattern: [14, 24, 18] });
    }
  }

  private updateProjectiles(dt: number): void {
    const aliveList: ProjectileState[] = [];

    for (const p of this.projectiles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.weaponId === 'grenade') {
        const progress = clamp(p.age / p.maxAge, 0, 1);
        const arcHeight = WEAPONS.grenade.arcHeight ?? 150;
        p.z = Math.sin(progress * Math.PI) * arcHeight + 14 * (1 - progress);
        if (p.age >= p.maxAge) {
          this.detonateGrenade(p);
          continue;
        }
        aliveList.push(p);
        continue;
      }

      if (
        p.age >= p.maxAge ||
        p.x < WORLD_MARGIN ||
        p.x > WORLD_WIDTH - WORLD_MARGIN ||
        p.y < WORLD_MARGIN ||
        p.y > WORLD_HEIGHT - WORLD_MARGIN
      ) {
        continue;
      }

      if (this.hitsAnyWall(p.x, p.y, p.radius)) continue;

      const hitCrate = this.findHitCrate(p.x, p.y, p.radius);
      if (hitCrate) {
        const owner = this.fighters.get(p.ownerSlot) ?? null;
        this.damageCrate(hitCrate, WEAPONS[p.weaponId].damage, owner);
        continue;
      }

      let hitTarget: InternalFighter | null = null;
      for (const f of this.fighters.values()) {
        if (!f.alive || f.slot === p.ownerSlot) continue;
        if (dist(p.x, p.y, f.x, f.y) <= f.radius + p.radius) {
          hitTarget = f;
          break;
        }
      }

      if (hitTarget) {
        const owner = this.fighters.get(p.ownerSlot) ?? null;
        const spec = WEAPONS[p.weaponId];
        const ang = Math.atan2(p.vy, p.vx);
        hitTarget.kbVx += Math.cos(ang) * spec.knockback;
        hitTarget.kbVy += Math.sin(ang) * spec.knockback;
        this.applyDamage(hitTarget, spec.damage, owner, 'weapon', p.weaponId);
        continue;
      }

      aliveList.push(p);
    }

    this.projectiles = aliveList;
  }

  private detonateGrenade(p: ProjectileState): void {
    const blastRadius = p.blastRadius ?? 115;
    const owner = this.fighters.get(p.ownerSlot) ?? null;
    const maxDmg = WEAPONS.grenade.damage;

    this.events.push({ type: 'explosion', x: p.x, y: p.y, radius: blastRadius, kind: 'grenade' });

    for (const target of this.fighters.values()) {
      if (!target.alive) continue;
      const d = dist(p.x, p.y, target.x, target.y);
      if (d <= blastRadius + target.radius) {
        const falloff = target.slot === p.ownerSlot ? 0.35 : clamp(1 - (d / (blastRadius + target.radius)) * 0.45, 0.55, 1);
        const dmg = Math.round(maxDmg * falloff);
        const ang = Math.atan2(target.y - p.y, target.x - p.x);
        target.kbVx += Math.cos(ang) * WEAPONS.grenade.knockback * falloff;
        target.kbVy += Math.sin(ang) * WEAPONS.grenade.knockback * falloff;
        this.applyDamage(target, dmg, owner, 'explosion', 'grenade');
      }
    }

    this.damageCratesInRadius(p.x, p.y, blastRadius, 80, owner);
  }

  private damageCratesInRadius(cx: number, cy: number, radius: number, dmg: number, owner: InternalFighter | null): void {
    for (const crate of [...this.crates]) {
      if (dist(cx, cy, crate.x, crate.y) <= radius + crate.w * 0.5) {
        this.damageCrate(crate, dmg, owner);
      }
    }
  }

  private damageCrate(crate: CrateState, dmg: number, owner: InternalFighter | null): void {
    crate.hp -= dmg;
    crate.hitFlash = 1;
    this.events.push({ type: 'crate_hit', crateId: crate.id, x: crate.x, y: crate.y, amount: dmg });

    if (crate.hp <= 0) {
      const idx = this.crates.indexOf(crate);
      if (idx !== -1) this.crates.splice(idx, 1);
      if (owner) {
        owner.cratesBroken += 1;
        owner.superCharge = Math.min(100, owner.superCharge + 8);
      }
      this.events.push({ type: 'crate_break', x: crate.x, y: crate.y });
      this.spawnLootAt(crate.x, crate.y);
    }
  }

  private spawnLootAt(x: number, y: number): void {
    const roll = Math.random();
    if (roll < 0.48) {
      const weaponId = PICKABLE_WEAPONS[Math.floor(Math.random() * PICKABLE_WEAPONS.length)];
      this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'weapon', weaponId, x, y, z: 0, bobPhase: Math.random() * Math.PI * 2 });
    } else if (roll < 0.76) {
      this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'medkit', x, y, z: 0, bobPhase: Math.random() * Math.PI * 2 });
    } else if (roll < 0.9) {
      this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'shield', x, y, z: 0, bobPhase: Math.random() * Math.PI * 2 });
    } else {
      this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'speed', x, y, z: 0, bobPhase: Math.random() * Math.PI * 2 });
    }
  }

  private spawnRandomLootInSafeZone(): void {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.max(80, this.storm.currentRadius - 100);
      const x = clamp(this.storm.centerX + Math.cos(angle) * r, WORLD_MARGIN + 60, WORLD_WIDTH - WORLD_MARGIN - 60);
      const y = clamp(this.storm.centerY + Math.sin(angle) * r, WORLD_MARGIN + 60, WORLD_HEIGHT - WORLD_MARGIN - 60);
      if (!this.hitsAnyWall(x, y, 28) && !this.findHitCrate(x, y, 28)) {
        this.spawnLootAt(x, y);
        return;
      }
    }
  }

  private applyDamage(
    target: InternalFighter,
    rawAmount: number,
    attacker: InternalFighter | null,
    source: 'weapon' | 'storm' | 'explosion' | 'super',
    weaponId?: WeaponId,
  ): void {
    if (!target.alive || rawAmount <= 0) return;

    let remaining = rawAmount;
    let shielded = false;
    if (target.shield > 0 && source !== 'storm') {
      shielded = true;
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
      if (target.shield === 0) target.shieldTimer = 0;
    }

    target.hp = Math.max(0, target.hp - remaining);
    target.hitFlash = 1;
    target.revealedTimer = Math.max(target.revealedTimer, 1.0);

    if (attacker && attacker.slot !== target.slot) {
      attacker.damageDealt += rawAmount;
      attacker.superCharge = Math.min(100, attacker.superCharge + rawAmount * 0.55);
    }

    this.events.push({ type: 'hit', targetSlot: target.slot, amount: rawAmount, x: target.x, y: target.y, source, shielded });

    if (!target.isBot) {
      this.callbacks.onHaptic({ slot: target.slot, kind: 'hit', pattern: source === 'storm' ? 10 : [20, 15, 20] });
    }

    if (target.hp <= 0) {
      this.eliminateFighter(target, attacker, source === 'storm' ? 'storm' : weaponId);
    }
  }

  private eliminateFighter(victim: InternalFighter, killer: InternalFighter | null, weaponId?: WeaponId | 'storm'): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.deathTimeSec = this.elapsedSec;
    const stillAlive = Array.from(this.fighters.values()).filter((x) => x.alive).length;
    victim.placement = stillAlive + 1;

    if (killer && killer.slot !== victim.slot) {
      killer.kills += 1;
      killer.superCharge = Math.min(100, killer.superCharge + 28);
      if (!killer.isBot) {
        this.callbacks.onHaptic({ slot: killer.slot, kind: 'elim', pattern: [30, 35, 50] });
      }
    }

    if (victim.weaponId !== 'pistol') {
      this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'weapon', weaponId: victim.weaponId, x: victim.x - 16, y: victim.y, z: 0, bobPhase: 0 });
    }
    this.pickups.push({ id: `pk-${this.nextEntityId++}`, kind: 'medkit', x: victim.x + 16, y: victim.y, z: 0, bobPhase: 1.5 });

    this.events.push({
      type: 'elimination',
      victimSlot: victim.slot,
      victimName: victim.name,
      killerSlot: killer && killer.slot !== victim.slot ? killer.slot : null,
      killerName: killer && killer.slot !== victim.slot ? killer.name : null,
      weaponId,
      x: victim.x,
      y: victim.y,
    });
  }

  private checkVictory(): void {
    const alive = Array.from(this.fighters.values()).filter((f) => f.alive);
    if (alive.length > 1) return;

    this.phase = 'victory';
    const winner = alive[0] ?? null;
    this.winnerSlot = winner ? winner.slot : null;
    if (winner) {
      winner.placement = 1;
      if (!winner.isBot) {
        this.callbacks.onHaptic({ slot: winner.slot, kind: 'victory', pattern: [40, 40, 40, 40, 90] });
      }
    }

    this.roundSummary = Array.from(this.fighters.values())
      .map((f): FighterStats => ({
        slot: f.slot,
        name: f.name,
        isBot: f.isBot,
        color: f.color,
        kills: f.kills,
        damageDealt: Math.round(f.damageDealt),
        cratesBroken: f.cratesBroken,
        weaponsUsed: Array.from(f.weaponsUsed),
        survivalTimeSec: Math.round(f.deathTimeSec ?? this.elapsedSec),
        placement: f.placement,
      }))
      .sort((a, b) => a.placement - b.placement);

    this.callbacks.onPhaseChange('victory');
  }

  private findAutoAimTarget(f: InternalFighter): { x: number; y: number } | null {
    const spec = WEAPONS[f.weaponId];
    let bestTarget: { x: number; y: number } | null = null;
    let bestDist = spec.range * 1.15;

    for (const enemy of this.fighters.values()) {
      if (!enemy.alive || enemy.slot === f.slot) continue;
      const d = dist(f.x, f.y, enemy.x, enemy.y);
      if (enemy.inBush && enemy.revealedTimer <= 0 && d > 190) continue;
      if (d < bestDist) {
        bestDist = d;
        bestTarget = { x: enemy.x, y: enemy.y };
      }
    }

    if (bestTarget) return bestTarget;

    let crateBest = Math.min(340, spec.range);
    for (const c of this.crates) {
      const d = dist(f.x, f.y, c.x, c.y);
      if (d < crateBest) {
        crateBest = d;
        bestTarget = { x: c.x, y: c.y };
      }
    }
    return bestTarget;
  }

  private hitsAnyWall(x: number, y: number, r: number): boolean {
    for (const w of this.currentMap.walls) {
      if (circleRectResolve(x, y, r, w.x, w.y, w.w, w.h).collided) return true;
    }
    return false;
  }

  private findHitCrate(x: number, y: number, r: number): CrateState | null {
    for (const c of this.crates) {
      if (circleRectResolve(x, y, r, c.x - c.w / 2, c.y - c.h / 2, c.w, c.h).collided) {
        return c;
      }
    }
    return null;
  }

  private updateBotAI(bot: InternalFighter, dt: number): void {
    bot.botThinkTimer -= dt;
    bot.botFireTimer -= dt;

    for (const p of this.projectiles) {
      if (p.weaponId === 'grenade' && p.targetX !== undefined && p.targetY !== undefined) {
        if (dist(bot.x, bot.y, p.targetX, p.targetY) < (p.blastRadius ?? 115) + 18) {
          const awayAngle = Math.atan2(bot.y - p.targetY, bot.x - p.targetX);
          bot.input.moveX = Math.cos(awayAngle);
          bot.input.moveY = Math.sin(awayAngle);
          this.tryDash(bot);
          return;
        }
      }
    }

    const distToCenter = dist(bot.x, bot.y, this.storm.centerX, this.storm.centerY);
    const stormUrgent = this.storm.active && distToCenter > Math.max(90, this.storm.currentRadius - 95);
    const enemy = this.findNearestEnemyForBot(bot);
    const nearbyWeapon = bot.weaponId === 'pistol' ? this.findNearestPickup(bot, 380) : null;
    const nearbyHeal = bot.hp < 65 ? this.findNearestPickup(bot, 320, true) : null;

    if (bot.botThinkTimer <= 0) {
      bot.botThinkTimer = 0.35 + Math.random() * 0.35;
      if (Math.random() < 0.35) bot.botStrafeDir *= -1;
      bot.botWanderAngle += (Math.random() - 0.5) * 1.4;
    }

    let moveAngle = bot.botWanderAngle;
    if (stormUrgent) {
      moveAngle = Math.atan2(this.storm.centerY - bot.y, this.storm.centerX - bot.x);
    } else if (nearbyHeal && nearbyHeal.kind === 'medkit') {
      moveAngle = Math.atan2(nearbyHeal.y - bot.y, nearbyHeal.x - bot.x);
    } else if (nearbyWeapon && nearbyWeapon.kind === 'weapon') {
      moveAngle = Math.atan2(nearbyWeapon.y - bot.y, nearbyWeapon.x - bot.x);
      if (dist(bot.x, bot.y, nearbyWeapon.x, nearbyWeapon.y) <= PICKUP_INTERACT_RADIUS - 12) {
        this.consumePickup(bot, nearbyWeapon);
      }
    } else if (enemy) {
      const toEnemy = Math.atan2(enemy.y - bot.y, enemy.x - bot.x);
      const d = dist(bot.x, bot.y, enemy.x, enemy.y);
      const idealDist = bot.weaponId === 'shotgun' ? 190 : bot.weaponId === 'sniper' ? 420 : 310;
      if (d > idealDist + 60) moveAngle = toEnemy + bot.botStrafeDir * 0.32;
      else if (d < idealDist - 70) moveAngle = toEnemy + Math.PI + bot.botStrafeDir * 0.35;
      else moveAngle = toEnemy + (Math.PI / 2) * bot.botStrafeDir;
    }

    const steered = this.steerAroundWalls(bot.x, bot.y, moveAngle);
    bot.input.moveX = Math.cos(steered);
    bot.input.moveY = Math.sin(steered);

    if (enemy) {
      const d = dist(bot.x, bot.y, enemy.x, enemy.y);
      const angToEnemy = Math.atan2(enemy.y - bot.y, enemy.x - bot.x);
      const diff = normalizeAngle(angToEnemy - bot.aimAngle);
      bot.aimAngle = normalizeAngle(bot.aimAngle + diff * Math.min(1, dt * 8));

      if (bot.superCharge >= 100 && d < 175) this.trySuper(bot);

      const spec = WEAPONS[bot.weaponId];
      if (d < spec.range * 0.98 && bot.botFireTimer <= 0) {
        bot.botFireTimer = spec.fireCooldown + 0.25 + Math.random() * 0.45;
        this.tryFire(bot, angToEnemy + (Math.random() - 0.5) * 0.16, clamp(d / spec.range, 0.35, 1));
      }
    } else if (this.crates.length > 0 && bot.botFireTimer <= 0) {
      const nearestCrate = this.crates
        .map((c) => ({ c, d: dist(bot.x, bot.y, c.x, c.y) }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearestCrate && nearestCrate.d < 340) {
        const ang = Math.atan2(nearestCrate.c.y - bot.y, nearestCrate.c.x - bot.x);
        bot.aimAngle = ang;
        bot.botFireTimer = WEAPONS[bot.weaponId].fireCooldown + 0.35;
        this.tryFire(bot, ang, clamp(nearestCrate.d / WEAPONS[bot.weaponId].range, 0.4, 0.95));
      }
    }
  }

  private findNearestEnemyForBot(bot: InternalFighter): InternalFighter | null {
    let best: InternalFighter | null = null;
    let bestDist = Infinity;
    for (const f of this.fighters.values()) {
      if (!f.alive || f.slot === bot.slot) continue;
      const d = dist(bot.x, bot.y, f.x, f.y);
      if (f.inBush && f.revealedTimer <= 0 && d > 190) continue;
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }

  private steerAroundWalls(x: number, y: number, desiredAngle: number): number {
    const probeDist = 64;
    const isBlocked = (ang: number) => {
      const px = x + Math.cos(ang) * probeDist;
      const py = y + Math.sin(ang) * probeDist;
      if (px < WORLD_MARGIN + 24 || px > WORLD_WIDTH - WORLD_MARGIN - 24 || py < WORLD_MARGIN + 24 || py > WORLD_HEIGHT - WORLD_MARGIN - 24) {
        return true;
      }
      return this.currentMap.walls.some((w: WallObstacle) => pointInRect(px, py, w.x - 16, w.y - 16, w.w + 32, w.h + 32));
    };

    if (!isBlocked(desiredAngle)) return desiredAngle;
    for (const off of [0.55, -0.55, 1.1, -1.1, 1.65, -1.65, Math.PI]) {
      if (!isBlocked(desiredAngle + off)) return desiredAngle + off;
    }
    return desiredAngle;
  }
}
