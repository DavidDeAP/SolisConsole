import type { WeaponId, WorldEvent } from '@shared/game/types';

/**
 * Sintetizador procedural Web Audio API para Solis Arena.
 * Diferencia cada arma, impactos, cajas, curaciones, KO y fanfarria de victoria
 * sin ningún archivo MP3 externo.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlock = () => {
        this.unlock();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
        window.removeEventListener('touchstart', unlock);
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
      window.addEventListener('touchstart', unlock, { passive: true });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.02);
    }
    if (!this.muted) this.unlock();
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.36;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public handleEvents(events: WorldEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          this.playShot(ev.weaponId);
          break;
        case 'hit':
          if (ev.source !== 'storm') this.playHit(ev.shielded);
          break;
        case 'crate_break':
          this.playCrateBreak();
          break;
        case 'explosion':
          this.playExplosion(ev.kind === 'super');
          break;
        case 'pickup':
          this.playPickup();
          break;
        case 'heal':
          this.playHeal();
          break;
        case 'dash':
          this.playDash();
          break;
        case 'elimination':
          this.playElimination();
          break;
        case 'countdown_tick':
          this.playCountdown(ev.value);
          break;
      }
    }
  }

  public playVictoryFanfare(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const start = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.24, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(g);
      g.connect(gain);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  public playNav(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playLaunch(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [523.25, 659.25, 987.77].forEach((freq, i) => {
      const t = now + i * 0.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playLocked(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.11);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Tick limpio cuando un jugador confirma VISTO en El Impostor */
  public playVistoTick(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.06);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Campana suave y cálida al pasar al siguiente turno en El Impostor */
  public playTurnChime(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /** Pulso grave de tensión durante el barrido final de El Impostor */
  public playSuspensePulse(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Acorde dramático al revelar quién era el impostor */
  public playImpostorReveal(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const chord = [196, 233.08, 293.66, 392];
    chord.forEach((f, idx) => {
      const t = now + idx * 0.03;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, t);
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.18 : 0.16, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      osc.connect(filter);
      filter.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 1.0);
    });
  }

  // ----- Audio procedural para Solis Golf -----
  public playGolfPutt(power = 0.5): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const p = Math.max(0.1, Math.min(1, power));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 + p * 140, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.09);
    g.gain.setValueAtTime(0.12 + p * 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.12);
    if (p > 0.65) this.playNoiseBurst(0.05, 1100, 0.14 * p);
  }

  public playGolfWall(intensity = 0.5): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(0.24, intensity * 0.24));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280 + intensity * 120, now);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.06);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playGolfBallHit(intensity = 0.5): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    // Clic cristalino estilo billar
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450 + intensity * 420, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);
    g.gain.setValueAtTime(0.09 + intensity * 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playGolfSink(isAce = false): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    // Golpe hueco al caer en la copa
    [320, 210, 440].forEach((freq, i) => {
      const t = now + i * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.1);
    });
    // Acorde alegre (más largo si es Hoyo en Uno)
    const chord = isAce ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99];
    chord.forEach((f, idx) => {
      const t = now + 0.14 + idx * 0.07;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  public playGolfTurn(): void {
    this.playTurnChime();
  }

  public playGolfBumper(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.08);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playGolfBoost(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.18);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playGolfSplash(): void {
    this.playNoiseBurst(0.28, 950, 0.3);
  }

  public playGolfPortal(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [660, 990, 1320].forEach((f, idx) => {
      const t = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  public playGolfMystery(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playGolfRouletteTick(pitchRatio = 0.5): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420 + pitchRatio * 340, now);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playGolfRouletteWin(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [587.33, 880, 1174.66].forEach((f, idx) => {
      const t = now + idx * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.2, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  public playGolfShockwave(): void {
    this.playNoiseBurst(0.32, 420, 0.35);
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.3);
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.33);
  }

  public playGolfSwap(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.28);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playGolfReset(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.34);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  private playShot(weaponId: WeaponId): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;

    if (weaponId === 'pistol') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(g);
      g.connect(gain);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (weaponId === 'shotgun') {
      this.playNoiseBurst(0.14, 700, 0.34);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.16);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(gain);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (weaponId === 'sniper') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1240, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.19);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      g.connect(gain);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (weaponId === 'grenade') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.16);
      g.gain.setValueAtTime(0.3, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g);
      g.connect(gain);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  }

  private playHit(shielded: boolean): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = shielded ? 'sine' : 'square';
    osc.frequency.setValueAtTime(shielded ? 880 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(shielded ? 1280 : 120, now + 0.05);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  private playCrateBreak(): void {
    this.playNoiseBurst(0.16, 480, 0.26);
  }

  private playExplosion(isSuper: boolean): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    this.playNoiseBurst(isSuper ? 0.42 : 0.36, isSuper ? 1200 : 520, isSuper ? 0.4 : 0.45);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isSuper ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isSuper ? 320 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.38);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  private playPickup(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  private playHeal(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    [659.25, 880, 1174.66].forEach((freq, i) => {
      const t = now + i * 0.05;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(g);
      g.connect(gain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  private playDash(): void {
    this.playNoiseBurst(0.11, 1600, 0.18);
  }

  private playElimination(): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.28);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  private playCountdown(value: number): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const isGo = value === 0;
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(isGo ? 0.3 : 0.2, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isGo ? 0.34 : 0.16));
    osc.connect(g);
    g.connect(gain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.36 : 0.18));
  }

  private playNoiseBurst(duration: number, cutoffHz: number, volume: number): void {
    const out = this.out();
    if (!out) return;
    const { ctx, gain } = out;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, ctx.currentTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(gain);
    src.start();
  }

  private out(): { ctx: AudioContext; gain: GainNode } | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return { ctx: this.ctx, gain: this.masterGain };
  }
}
