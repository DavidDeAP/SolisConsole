import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSlotColor,
  normalizeRoomCode,
  type ControllerHudState,
  type HubDirection,
  type PlayerInputPayload,
  type PlayerSlot,
  type RoomSnapshot,
} from '@shared/protocol';
import { ControllerHub } from '@/views/hub/ControllerHub';
import { ImpostorControllerView } from '@/games/impostor/ImpostorControllerView';
import { GolfControllerView } from '@/games/golf/GolfControllerView';
import {
  CrownIcon,
  DashIcon,
  PickupIcon,
  PlayerAvatar,
  RotatePhoneIcon,
  SuperIcon,
  WeaponIcon,
} from '@/engine/controller/GameIcons';
import { VirtualJoystick } from '@/engine/controller/VirtualJoystick';
import { createConsoleSocket, triggerHaptic, type TypedSocket } from '@/lib/socket';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

function getRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  return normalizeRoomCode(new URLSearchParams(window.location.search).get('room') ?? '');
}

const RING_CIRCUMFERENCE = 2 * Math.PI * 36;

export function ControllerView() {
  const [roomCode, setRoomCode] = useState(getRoomCodeFromUrl);
  const [nickname, setNickname] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [slot, setSlot] = useState<number | null>(null);
  const [playerName, setPlayerName] = useState('');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [hud, setHud] = useState<ControllerHudState | null>(null);
  const [ready, setReady] = useState(false);

  const socketRef = useRef<TypedSocket | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const inputRef = useRef<PlayerInputPayload>({
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    aiming: false,
  });
  const lastInputSentMs = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef(false);
  const mouseAngleRef = useRef(0);

  const acquireWakeLock = useCallback(async () => {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) return;
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
    } catch {
      // Silencioso si no está disponible
    }
  }, []);

  useEffect(() => {
    if (!slot) return;
    acquireWakeLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') acquireWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [slot, acquireWakeLock]);

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, []);

  const emitInput = useCallback((force = false) => {
    const now = performance.now();
    if (!force && now - lastInputSentMs.current < 32) return;
    lastInputSentMs.current = now;
    socketRef.current?.emit('match:input', { ...inputRef.current });
  }, []);

  // Controles de escritorio integrados: WASD / Flechas + Ratón + E (Coger) + Espacio (Dash) + Q/Shift (Super)
  const mode = room?.mode ?? 'welcome';
  const activeGameId = room?.activeGameId ?? null;
  const phase = room?.phase ?? 'lobby';
  useEffect(() => {
    if (!slot || slot > 4 || mode !== 'game' || activeGameId !== 'brawler') return;

    const recomputeKeys = () => {
      const k = keysRef.current;
      let mx = 0;
      let my = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
      const mag = Math.hypot(mx, my);
      inputRef.current.moveX = mag > 0 ? mx / mag : 0;
      inputRef.current.moveY = mag > 0 ? my / mag : 0;
      emitInput(true);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.code === 'Space' && phase === 'playing') {
          socketRef.current?.emit('match:action', { action: 'dash' });
        } else if (e.code === 'KeyE' && phase === 'playing') {
          socketRef.current?.emit('match:action', { action: 'pickup' });
        } else if ((e.code === 'KeyQ' || e.code === 'ShiftLeft') && phase === 'playing') {
          socketRef.current?.emit('match:action', { action: 'super' });
        } else if (e.code === 'KeyR' && slot === 1 && (phase === 'victory' || phase === 'lobby')) {
          socketRef.current?.emit(phase === 'victory' ? 'match:rematch' : 'lobby:start');
        }
      }
      keysRef.current.add(e.code);
      recomputeKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      recomputeKeys();
    };

    const onMouseMove = (e: MouseEvent) => {
      if (phase !== 'playing') return;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      if (Math.hypot(dx, dy) > 12) {
        mouseAngleRef.current = Math.atan2(dy, dx);
        inputRef.current.aimX = Math.cos(mouseAngleRef.current);
        inputRef.current.aimY = Math.sin(mouseAngleRef.current);
        inputRef.current.aiming = true;
        emitInput();
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if (phase !== 'playing' || e.button !== 0) return;
      if ((e.target as HTMLElement)?.closest('button, .joystick-zone')) return;
      mouseDownRef.current = true;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const angle = Math.atan2(e.clientY - cy, e.clientX - cx);
      mouseAngleRef.current = angle;
      socketRef.current?.emit('match:action', { action: 'fire', angle, power: 0.78 });
    };

    const onMouseUp = () => {
      mouseDownRef.current = false;
    };

    // Disparo continuo cómodo al mantener clic en escritorio
    const holdInterval = window.setInterval(() => {
      if (mouseDownRef.current && phase === 'playing') {
        socketRef.current?.emit('match:action', {
          action: 'fire',
          angle: mouseAngleRef.current,
          power: 0.78,
        });
      }
    }, 110);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMouseMove as EventListener);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.clearInterval(holdInterval);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove as EventListener);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [slot, mode, activeGameId, phase, emitInput]);

  // Refresco periódico suave de input analógico mientras se mantiene el joystick activo
  useEffect(() => {
    if (!slot || slot > 4 || mode !== 'game' || activeGameId !== 'brawler' || phase !== 'playing') return;
    const interval = window.setInterval(() => {
      const i = inputRef.current;
      if (i.moveX !== 0 || i.moveY !== 0 || i.aiming) {
        socketRef.current?.emit('match:input', { ...i });
      }
    }, 55);
    return () => window.clearInterval(interval);
  }, [slot, mode, activeGameId, phase]);

  const handleJoin = async () => {
    const code = normalizeRoomCode(roomCode);
    if (code.length !== 4) {
      setError('Introduce un código de sala de 4 letras.');
      return;
    }

    const cleanName = nickname.trim().replace(/\s+/g, ' ').slice(0, 16);
    if (!cleanName) {
      setError('Escribe tu nombre real para unirte (ej. Lucía, Marcos, Papá).');
      return;
    }

    setError(null);
    setJoining(true);

    try {
      const socket = socketRef.current ?? createConsoleSocket();
      socketRef.current = socket;

      socket.off('room:state');
      socket.on('room:state', (nextRoom) => {
        setRoom(nextRoom);
      });

      socket.off('controller:hud');
      socket.on('controller:hud', (nextHud) => {
        setHud(nextHud);
      });

      socket.off('controller:haptic');
      socket.on('controller:haptic', (payload) => {
        triggerHaptic(payload.pattern);
      });

      if (!socket.connected) {
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => reject(new Error('No se pudo conectar al servidor.')), 6000);
          socket.once('connect', () => {
            window.clearTimeout(timer);
            resolve();
          });
        });
      }

      let clientId = '';
      try {
        clientId = window.sessionStorage.getItem('solis_client_id') ?? '';
        if (!clientId) {
          clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
          window.sessionStorage.setItem('solis_client_id', clientId);
        }
      } catch {
        clientId = '';
      }

      const joined = await new Promise<{
        ok: boolean;
        error?: string;
        slot?: number;
        name?: string;
        room?: RoomSnapshot;
      }>((resolve) => {
        socket.emit('player:join', { code, name: cleanName, clientId }, (res) => {
          if (res.ok && res.data) {
            resolve({ ok: true, slot: res.data.slot, name: res.data.name, room: res.data.room });
          } else {
            resolve({ ok: false, error: res.error ?? 'No se pudo entrar a la sala.' });
          }
        });
      });

      if (!joined.ok || !joined.slot || !joined.room) {
        setError(joined.error ?? 'No se pudo entrar a la sala.');
        setJoining(false);
        return;
      }

      setSlot(joined.slot);
      setPlayerName(joined.name ?? `Jugador ${joined.slot}`);
      setRoom(joined.room);
      setReady(false);
      triggerHaptic(22);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión.');
    } finally {
      setJoining(false);
    }
  };

  const toggleReady = () => {
    const next = !ready;
    setReady(next);
    triggerHaptic(14);
    socketRef.current?.emit('lobby:ready', { ready: next });
  };

  const handleMoveStick = useCallback(
    (vec: { x: number; y: number; active: boolean }) => {
      inputRef.current.moveX = vec.x;
      inputRef.current.moveY = vec.y;
      emitInput(true);
    },
    [emitInput],
  );

  const handleAimStick = useCallback(
    (vec: { x: number; y: number; active: boolean; power: number }) => {
      inputRef.current.aimX = vec.x;
      inputRef.current.aimY = vec.y;
      inputRef.current.aiming = vec.active;
      emitInput();
    },
    [emitInput],
  );

  const handleAimRelease = useCallback((info: { angle: number; power: number; quickTap: boolean }) => {
    triggerHaptic(12);
    if (info.quickTap) {
      socketRef.current?.emit('match:action', { action: 'quick_fire' });
    } else {
      socketRef.current?.emit('match:action', {
        action: 'fire',
        angle: info.angle,
        power: info.power,
      });
    }
  }, []);

  const handleHubNavigate = useCallback((direction: HubDirection) => {
    triggerHaptic(10);
    socketRef.current?.emit('hub:navigate', { direction });
  }, []);

  const handleHubSelect = useCallback(() => {
    triggerHaptic(18);
    socketRef.current?.emit('hub:select');
  }, []);

  const handleUpdateName = useCallback((nextName: string) => {
    const clean = nextName.trim().slice(0, 14);
    if (!clean) return;
    setPlayerName(clean);
    socketRef.current?.emit('player:update_name', { name: clean });
  }, []);

  const handleReturnToHub = useCallback(() => {
    triggerHaptic(12);
    socketRef.current?.emit('game:return_to_hub');
  }, []);

  const spec = {
    label: slot ? `P${slot}` : 'P1',
    hex: slot ? getSlotColor(slot) : getSlotColor(1),
  };
  const brawlerAvatarSlot = (slot && slot >= 1 && slot <= 4 ? slot : 1) as PlayerSlot;
  const isHost = Boolean(slot && room && slot === room.hostSlot);

  // Si estamos en "Solis Golf", usamos el controlador de minigolf (vertical cómodo)
  if (slot && room && mode === 'game' && activeGameId === 'golf' && socketRef.current) {
    return (
      <GolfControllerView
        slot={slot}
        playerName={playerName}
        room={room}
        socket={socketRef.current}
        onReturnToHub={handleReturnToHub}
      />
    );
  }

  // Si estamos en "El Impostor", usamos vista vertical natural dedicada (sin aviso de girar!)
  if (slot && room && mode === 'game' && activeGameId === 'impostor' && socketRef.current) {
    return (
      <ImpostorControllerView
        slot={slot}
        playerName={playerName}
        room={room}
        socket={socketRef.current}
        onUpdateName={handleUpdateName}
        onReturnToHub={handleReturnToHub}
      />
    );
  }

  return (
    <div className="pad-shell">
      {/* Aviso de giro en horizontal solo en juegos horizontales (Solis Arena / Hub) */}
      <div className={`rotate-overlay ${slot ? 'rotate-overlay--active' : ''}`}>
        <div className="rotate-card">
          <RotatePhoneIcon size={64} />
          <h2>Gira el móvil en horizontal</h2>
          <p>Usa doble joystick horizontal para apuntar y esquivar como en una consola portátil.</p>
        </div>
      </div>

      {/* 1. Pantalla de entrada */}
      {!slot ? (
        <div className="pad-join">
          <div className="pad-join-card">
            <div className="pad-join-card__head">
              <h1>Solis Console</h1>
              {roomCode ? <span className="pad-room-chip">{roomCode}</span> : null}
            </div>

            {!getRoomCodeFromUrl() ? (
              <div className="pad-field">
                <label htmlFor="sala-input">Código de sala</label>
                <input
                  id="sala-input"
                  className="pad-input pad-input--code"
                  maxLength={4}
                  placeholder="KMVR"
                  value={roomCode}
                  onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
                />
              </div>
            ) : null}

            <div className="pad-field">
              <label htmlFor="nick-input">Tu nombre (obligatorio)</label>
              <input
                id="nick-input"
                className="pad-input"
                maxLength={16}
                placeholder="Ej. Lucía, Marcos, Papá"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleJoin();
                }}
              />
            </div>

            {error ? <div className="pad-error">{error}</div> : null}

            <button
              type="button"
              className="arcade-btn arcade-btn--primary"
              style={{ width: '100%', padding: '14px 20px', fontSize: 18 }}
              onClick={handleJoin}
              disabled={joining}
            >
              {joining ? 'Entrando…' : 'Entrar a la sala'}
            </button>
          </div>
        </div>
      ) : null}

      {/* 1.5. Mando de navegación del Menú Principal (Hub) */}
      {slot && room && (mode === 'welcome' || mode === 'hub') ? (
        <ControllerHub
          slot={slot}
          playerName={playerName}
          room={room}
          onNavigate={handleHubNavigate}
          onSelect={handleHubSelect}
          onUpdateName={handleUpdateName}
        />
      ) : null}

      {/* 1.8. Si hay 5–20 jugadores y se elige Solis Arena (máx 4), los extra esperan como espectadores */}
      {slot && mode === 'game' && activeGameId === 'brawler' && slot > 4 ? (
        <div className="pad-overlay-card">
          <div className="pad-result-box">
            <PlayerAvatar slot={brawlerAvatarSlot} size={62} />
            <h2>Observando la arena</h2>
            <p className="imp-ctrl-muted">
              <em>Solis Arena</em> admite hasta 4 combatientes a la vez. Sigues conectado como <strong>{playerName}</strong> para el próximo juego.
            </p>
          </div>
        </div>
      ) : null}

      {/* 2. Fase de Lobby en el mando (Solis Arena) */}
      {slot && slot <= 4 && mode === 'game' && activeGameId === 'brawler' && phase === 'lobby' ? (
        <div className="pad-lobby">
          <div className="pad-profile-card">
            <PlayerAvatar slot={brawlerAvatarSlot} size={74} />
            <div>
              <span className="pad-slot-pill" style={{ background: spec.hex }}>
                {spec.label} · SALA {room?.code}
              </span>
              <h2 style={{ margin: '8px 0 4px', fontSize: 26 }}>{playerName}</h2>
              <span className="mono" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                {ready ? '¡LISTO PARA LA ARENA!' : 'Esperando inicio…'}
              </span>
            </div>
          </div>

          <div className="pad-lobby-actions">
            <button
              type="button"
              className={`arcade-btn ${ready ? 'arcade-btn--go' : 'arcade-btn--gold'}`}
              style={{ width: '100%', fontSize: 20, padding: '16px 20px' }}
              onClick={toggleReady}
            >
              {ready ? '¡LISTO! (toca para cancelar)' : '¡ESTOY LISTO!'}
            </button>

            {isHost ? (
              <>
                <div className="pad-lobby-row">
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--blue arcade-btn--sm"
                    onClick={() => socketRef.current?.emit('lobby:add_bot')}
                    disabled={Object.keys(room?.slots ?? {}).filter((k) => Number(k) <= 4).length >= 4}
                  >
                    + Bot IA
                  </button>
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--sm"
                    onClick={() => socketRef.current?.emit('lobby:remove_bot', {})}
                  >
                    − Quitar Bot
                  </button>
                </div>
                <div className="pad-lobby-row">
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--sm"
                    onClick={handleReturnToHub}
                  >
                    ← Menú
                  </button>
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--primary arcade-btn--sm"
                    disabled={!room?.canStart}
                    onClick={() => socketRef.current?.emit('lobby:start')}
                  >
                    Empezar
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 3. Fase de Victoria */}
      {slot && slot <= 4 && mode === 'game' && activeGameId === 'brawler' && phase === 'victory' ? (
        <div className="pad-overlay-card">
          <div className="pad-result-box">
            {hud?.winnerSlot === slot ? <CrownIcon size={44} /> : <PlayerAvatar slot={brawlerAvatarSlot} size={62} />}
            <h2>
              {hud?.winnerSlot === slot
                ? '¡VICTORIA!'
                : hud?.placement
                  ? `Quedaste #${hud.placement}`
                  : 'Fin de ronda'}
            </h2>
            <div className="pad-result-stats">
              <span>{hud?.kills ?? 0} KO</span>
              <span>{hud?.damageDealt ?? 0} Daño</span>
            </div>
            {isHost ? (
              <div style={{ display: 'flex', gap: 10, width: '100%' }}>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--sm"
                  style={{ flex: 1 }}
                  onClick={handleReturnToHub}
                >
                  ← Menú
                </button>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--gold arcade-btn--sm"
                  style={{ flex: 1 }}
                  onClick={() => socketRef.current?.emit('match:to_lobby')}
                >
                  Lobby
                </button>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--go arcade-btn--sm"
                  style={{ flex: 1.4 }}
                  onClick={() => socketRef.current?.emit('match:rematch')}
                >
                  Otra ronda
                </button>
              </div>
            ) : (
              <span className="mono" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
                Esperando a que P{room?.hostSlot ?? 1} lance la revancha…
              </span>
            )}
          </div>
        </div>
      ) : null}

      {/* 4. Modo Espectador si te eliminan */}
      {slot && slot <= 4 && mode === 'game' && activeGameId === 'brawler' && (phase === 'playing' || phase === 'countdown') && hud && !hud.alive ? (
        <div className="pad-overlay-card">
          <div className="pad-result-box">
            <PlayerAvatar slot={brawlerAvatarSlot} size={60} />
            <h2>Eliminado (#{hud.placement ?? '-'})</h2>
            <div className="pad-result-stats">
              <span>{hud.kills} KO</span>
              <span>{hud.damageDealt} Daño</span>
              <span>{hud.aliveCount} vivos</span>
            </div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
              Sigue la final en la TV…
            </span>
          </div>
        </div>
      ) : null}

      {/* 5. Mando activo doble joystick */}
      {slot && slot <= 4 && mode === 'game' && activeGameId === 'brawler' && (phase === 'playing' || phase === 'countdown') && (!hud || hud.alive) ? (
        <>
          <div className="pad-hud-bar">
            <div className="pad-status-group">
              <span className="pad-slot-pill" style={{ background: spec.hex }}>
                {spec.label}
              </span>
              <div className="pad-hp-track">
                <div
                  className="pad-hp-fill"
                  style={{
                    width: `${hud ? Math.max(0, (hud.hp / hud.maxHp) * 100) : 100}%`,
                    background: hud && hud.hp < 35 ? '#FF3B30' : '#00C853',
                  }}
                />
                {hud && hud.shield > 0 ? (
                  <div
                    className="pad-hp-shield"
                    style={{ width: `${Math.min(100, (hud.shield / 40) * 100)}%` }}
                  />
                ) : null}
              </div>
              <span className="pad-hp-text">{hud?.hp ?? 100}</span>
            </div>

            <div className="pad-weapon-pill">
              <WeaponIcon id={hud?.weaponId ?? 'pistol'} size={22} />
              <span>{hud?.weaponName ?? 'Pistola'}</span>
              <span className="pad-ammo-mono">
                {hud && hud.maxAmmo > 0 ? `${hud.ammo}/${hud.maxAmmo}` : '∞'}
              </span>
            </div>
          </div>

          <div className="pad-controls-deck">
            <VirtualJoystick
              variant="move"
              accentColor={spec.hex}
              label="Mover"
              onChange={handleMoveStick}
            />

            <div className="pad-center-info">
              <span className="pad-alive-badge">
                {hud?.aliveCount ?? 2} vivos · {hud?.kills ?? 0} KO
              </span>
              <div className="pad-pc-hint">
                PC: WASD mover · Ratón/Clic disparar
                <br />
                E coger · Espacio dash · Q super
              </div>
            </div>

            <div className="pad-right-cluster">
              <div className="pad-action-stack">
                {/* Coger arma / objeto */}
                <button
                  type="button"
                  className={`pad-circle-btn pad-circle-btn--pickup ${
                    hud?.nearbyPickup ? 'pad-circle-btn--pickup-glow' : ''
                  }`}
                  onPointerDown={() => socketRef.current?.emit('match:action', { action: 'pickup' })}
                  disabled={!hud?.nearbyPickup}
                  aria-label="Coger arma u objeto"
                >
                  {hud?.nearbyPickup ? (
                    <PickupIcon kind={hud.nearbyPickup.kind} weaponId={hud.nearbyPickup.weaponId} size={22} />
                  ) : (
                    <WeaponIcon id="shotgun" size={20} />
                  )}
                  <span>{hud?.nearbyPickup ? hud.nearbyPickup.label : 'Coger'}</span>
                </button>

                {/* Dash con anillo de cooldown */}
                <button
                  type="button"
                  className="pad-circle-btn"
                  onPointerDown={() => socketRef.current?.emit('match:action', { action: 'dash' })}
                  aria-label="Dash / Esquivar"
                >
                  <svg className="pad-ring-svg" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(30,27,46,0.16)" strokeWidth="5" />
                    <circle
                      cx="40"
                      cy="40"
                      r="36"
                      fill="none"
                      stroke="#2979FF"
                      strokeWidth="5"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE * (1 - (hud?.dashReadyRatio ?? 1))}
                      strokeLinecap="round"
                    />
                  </svg>
                  <DashIcon size={22} />
                  <span>Dash</span>
                </button>

                {/* Super / Nova Burst con anillo de carga */}
                <button
                  type="button"
                  className={`pad-circle-btn ${
                    (hud?.superCharge ?? 0) >= 100 ? 'pad-circle-btn--super-ready' : ''
                  }`}
                  onPointerDown={() => socketRef.current?.emit('match:action', { action: 'super' })}
                  disabled={(hud?.superCharge ?? 0) < 100}
                  aria-label="Habilidad especial Super"
                >
                  <svg className="pad-ring-svg" viewBox="0 0 80 80">
                    <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(30,27,46,0.16)" strokeWidth="5" />
                    <circle
                      cx="40"
                      cy="40"
                      r="36"
                      fill="none"
                      stroke="#FFB300"
                      strokeWidth="5"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={RING_CIRCUMFERENCE * (1 - (hud?.superCharge ?? 0) / 100)}
                      strokeLinecap="round"
                    />
                  </svg>
                  <SuperIcon size={22} />
                  <span>{(hud?.superCharge ?? 0) >= 100 ? 'SUPER' : `${hud?.superCharge ?? 0}%`}</span>
                </button>
              </div>

              <VirtualJoystick
                variant="aim"
                accentColor="#FF4D3D"
                label="Apuntar / Disparar"
                onChange={handleAimStick}
                onRelease={handleAimRelease}
              />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
