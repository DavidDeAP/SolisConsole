import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  GOLF_MAX_PLAYERS,
  getSlotColor,
  type GolfHostAction,
  type GolfSnapshot,
  type RoomSnapshot,
} from '@shared/protocol';
import type { TypedSocket } from '@/lib/socket';
import { triggerHaptic } from '@/lib/socket';
import { getPowerColor } from './golfRaycast';

interface GolfControllerViewProps {
  slot: number;
  playerName: string;
  room: RoomSnapshot;
  socket: TypedSocket;
  onReturnToHub: () => void;
}

const CANCEL_DEADZONE_PX = 24;
const MAX_PULL_PX = 148;
const AIM_THROTTLE_MS = 33; // ~30 Hz

/**
 * Mando móvil vertical "Slingshot / Pull-Back" para Solis Golf (Fase 2).
 * - Toca en la pelota o en cualquier punto del tapete y arrastra hacia atrás.
 * - Devuélvelo al círculo central para cancelar el tiro sin consumir golpe.
 * - Funciona igual con dedo en móvil y con ratón en PC.
 */
export function GolfControllerView({
  slot,
  playerName,
  room,
  socket,
  onReturnToHub,
}: GolfControllerViewProps) {
  const [snap, setSnap] = useState<GolfSnapshot | null>(null);
  const [pulling, setPulling] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [power, setPower] = useState(0);
  const [pullVec, setPullVec] = useState({ dx: 0, dy: 0 });
  const [mapOpen, setMapOpen] = useState(false);

  const activePointerIdRef = useRef<number | null>(null);
  const anchorRef = useRef({ x: 0, y: 0 });
  const lastEmitMsRef = useRef(0);
  const crossed50Ref = useRef(false);
  const crossed100Ref = useRef(false);
  const aimRef = useRef({ angle: 0, power: 0, valid: false });

  const isHost = slot === room.hostSlot;
  const slotColor = getSlotColor(slot);

  useEffect(() => {
    const onSnap = (next: GolfSnapshot) => {
      setSnap(next);
      if (next.waitingForStop) {
        setPulling(false);
        setCancelled(false);
        setPower(0);
        setPullVec({ dx: 0, dy: 0 });
        setMapOpen(false);
      }
    };
    socket.on('golf:snapshot', onSnap);
    socket.emit('golf:request_state');
    return () => {
      socket.off('golf:snapshot', onSnap);
    };
  }, [socket]);

  const sendHost = (action: GolfHostAction) => {
    triggerHaptic(14);
    socket.emit('golf:host_action', action);
  };

  const toggleMapOverview = () => {
    const next = !mapOpen;
    setMapOpen(next);
    triggerHaptic(10);
    socket.emit('golf:map_preview', { active: next });
  };

  const myTurn = Boolean(
    snap && snap.phase === 'playing' && !snap.waitingForStop && snap.currentTurnSlot === slot,
  );
  const myBall = snap?.balls.find((b) => b.slot === slot);
  const currentBall = snap?.balls.find((b) => b.slot === snap.currentTurnSlot);

  // Ranking actual en vivo para mostrar cuando esperas tu turno
  const myRank = (() => {
    if (!snap || !myBall) return null;
    const sorted = [...snap.balls].sort((a, b) => a.totalStrokes - b.totalStrokes);
    const idx = sorted.findIndex((b) => b.slot === slot);
    return idx >= 0 ? idx + 1 : null;
  })();

  const emitAim = (angle: number, p: number, active: boolean, force = false) => {
    const now = performance.now();
    if (!force && now - lastEmitMsRef.current < AIM_THROTTLE_MS) return;
    lastEmitMsRef.current = now;
    socket.emit('golf:aim', { angle, power: p, active });
  };

  const handlePadDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!myTurn || activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    anchorRef.current = { x: e.clientX, y: e.clientY };
    crossed50Ref.current = false;
    crossed100Ref.current = false;
    aimRef.current = { angle: 0, power: 0, valid: false };
    setPulling(true);
    setCancelled(true);
    setPower(0);
    setPullVec({ dx: 0, dy: 0 });
  };

  const handlePadMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const rawDx = e.clientX - anchorRef.current.x;
    const rawDy = e.clientY - anchorRef.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(MAX_PULL_PX, dist);
    const pullAngle = Math.atan2(rawDy, rawDx);

    // Offset visual del elástico hacia atrás
    setPullVec({
      dx: Math.cos(pullAngle) * clampedDist,
      dy: Math.sin(pullAngle) * clampedDist,
    });

    if (dist < CANCEL_DEADZONE_PX) {
      setCancelled(true);
      setPower(0);
      crossed50Ref.current = false;
      crossed100Ref.current = false;
      if (aimRef.current.valid) {
        aimRef.current.valid = false;
        emitAim(0, 0, false, true);
      }
      return;
    }

    // Dirección de disparo opuesta al arrastre hacia atrás
    const shotAngle = Math.atan2(-rawDy, -rawDx);
    const p = Math.min(1, (dist - CANCEL_DEADZONE_PX) / (MAX_PULL_PX - CANCEL_DEADZONE_PX));

    // Micro-pulsos hápticos discretos al cruzar 50% y 100%
    if (p >= 0.5 && !crossed50Ref.current) {
      crossed50Ref.current = true;
      triggerHaptic(8);
    } else if (p < 0.44) {
      crossed50Ref.current = false;
    }
    if (p >= 0.99 && !crossed100Ref.current) {
      crossed100Ref.current = true;
      triggerHaptic(14);
    } else if (p < 0.92) {
      crossed100Ref.current = false;
    }

    setCancelled(false);
    setPower(p);
    aimRef.current = { angle: shotAngle, power: p, valid: true };
    emitAim(shotAngle, p, true);
  };

  const handlePadUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    activePointerIdRef.current = null;

    const { angle, power: p, valid } = aimRef.current;
    aimRef.current = { angle: 0, power: 0, valid: false };
    setPulling(false);
    setCancelled(false);
    setPower(0);
    setPullVec({ dx: 0, dy: 0 });

    if (!valid || p < 0.06) {
      emitAim(0, 0, false, true);
      return;
    }

    emitAim(angle, p, false, true);
    triggerHaptic(26);
    socket.emit('golf:shoot', { angle, power: p });
  };

  if (slot > GOLF_MAX_PLAYERS) {
    return (
      <div className="imp-ctrl-shell">
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-ctrl-card">
            <h2>Observando Solis Golf</h2>
            <p className="imp-ctrl-muted">
              Máximo {GOLF_MAX_PLAYERS} jugadores simultáneos. Sigues conectado como <strong>{playerName}</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Jugador que se unió con la partida ya empezada
  if (snap && snap.phase !== 'lobby' && !myBall) {
    return (
      <div className="golf-ctrl-shell">
        <header className="imp-ctrl-top">
          <span className="pad-slot-pill" style={{ backgroundColor: slotColor }}>
            {playerName}
          </span>
          <span className="imp-ctrl-room mono">SALA {room.code}</span>
        </header>
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-ctrl-card" style={{ padding: 28, gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 24 }}>Partida en curso</h2>
            <p className="imp-ctrl-muted">
              Has entrado en mitad de un partido de <strong>Solis Golf</strong>. Entrarás automáticamente en la siguiente partida cuando vuelvan al lobby.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const myEffects = snap?.activeModifiers?.byPlayer?.[slot] ?? [];
  const isInverted = myEffects.some((e) => e.id === 'inverted_sling');
  const isHalfPower = myEffects.some((e) => e.id === 'rivals_half');
  const isGhost = myEffects.some((e) => e.id === 'ghost_ball');
  const isSticky = myEffects.some((e) => e.id === 'sticky_brake');

  const powerColor = getPowerColor(isHalfPower ? power * 0.5 : power);
  const powerPct = Math.round((isHalfPower ? power * 0.5 : power) * 100);
  const shootDx = isInverted ? pullVec.dx : -pullVec.dx;
  const shootDy = isInverted ? pullVec.dy : -pullVec.dy;
  const shootAngleDeg = (Math.atan2(shootDy, shootDx) * 180) / Math.PI;
  const bandLength = Math.hypot(pullVec.dx, pullVec.dy);

  return (
    <div className="golf-ctrl-shell">
      <header className="imp-ctrl-top">
        <span className="pad-slot-pill" style={{ backgroundColor: slotColor }}>
          {playerName}
        </span>
        <span className="imp-ctrl-room mono">SALA {room.code}</span>
      </header>

      {/* Lobby */}
      {!snap || snap.phase === 'lobby' ? (
        <div className="imp-ctrl-body">
          <div className="imp-ctrl-card">
            <h1 className="imp-ctrl-heading">Solis Golf</h1>
            <p className="imp-ctrl-muted">
              {snap ? `${snap.balls.length}/${GOLF_MAX_PLAYERS} en el tee` : 'Conectando…'}
            </p>
          </div>

          {isHost && snap ? (
            <div className="imp-ctrl-card imp-ctrl-card--config">
              <div className="imp-stepper-row" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className={`arcade-btn arcade-btn--sm ${snap.matchLength === 5 ? 'arcade-btn--gold' : ''}`}
                  onClick={() => sendHost({ action: 'set_length', matchLength: 5 })}
                >
                  5 Hoyos
                </button>
                <button
                  type="button"
                  className={`arcade-btn arcade-btn--sm ${snap.matchLength === 9 ? 'arcade-btn--gold' : ''}`}
                  onClick={() => sendHost({ action: 'set_length', matchLength: 9 })}
                >
                  9 Hoyos
                </button>
              </div>

              <div className="pad-lobby-row">
                <button
                  type="button"
                  className="arcade-btn arcade-btn--blue arcade-btn--sm"
                  disabled={snap.balls.length >= GOLF_MAX_PLAYERS}
                  onClick={() => sendHost({ action: 'add_bot' })}
                >
                  + Bot
                </button>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--sm"
                  onClick={() => sendHost({ action: 'remove_bot' })}
                >
                  − Bot
                </button>
              </div>

              <button
                type="button"
                className={`arcade-btn arcade-btn--sm ${snap.mysteryBoxesEnabled ? 'arcade-btn--purple' : ''}`}
                onClick={() =>
                  sendHost({ action: 'set_mystery_boxes', enabled: !snap.mysteryBoxesEnabled })
                }
              >
                {snap.mysteryBoxesEnabled
                  ? 'Cajas Misteriosas: FIESTA (ON)'
                  : 'Cajas Misteriosas: CLÁSICO (OFF)'}
              </button>

              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                onClick={() => sendHost({ action: 'start' })}
              >
                EMPEZAR PARTIDA
              </button>

              <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
                ← Volver al Menú
              </button>
            </div>
          ) : (
            <div className="imp-ctrl-card">
              <span className="imp-ctrl-muted">Esperando a que el anfitrión inicie el partido…</span>
            </div>
          )}
        </div>
      ) : null}

      {/* Ruleta activa en TV */}
      {snap && snap.phase === 'roulette' ? (
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-ctrl-card" style={{ padding: 28, gap: 10 }}>
            <span className="mono" style={{ fontSize: 11, color: '#7E57C2', fontWeight: 700 }}>
              ¡CAJA MISTERIOSA!
            </span>
            <h2 style={{ margin: 0, fontSize: 26 }}>Girando ruleta…</h2>
            <span className="imp-ctrl-muted">Mira la TV para ver el modificador.</span>
          </div>
        </div>
      ) : null}

      {/* Selección de objetivo rival */}
      {snap && snap.phase === 'target_select' && snap.targetSelect ? (
        snap.targetSelect.pickerSlot === slot ? (
          <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
            <div className="imp-ctrl-card" style={{ gap: 6 }}>
              <span className="mono" style={{ fontSize: 11, color: '#E53935', fontWeight: 700 }}>
                {snap.targetSelect.modifierName.toUpperCase()} · {Math.ceil(snap.targetSelect.remainingSec)}s
              </span>
              <h2 style={{ margin: 0, fontSize: 24 }}>ELIGE TU OBJETIVO</h2>
            </div>

            <div className="golf-target-list">
              {snap.targetSelect.eligibleSlots.map((tSlot) => {
                const target = snap.balls.find((b) => b.slot === tSlot);
                if (!target) return null;
                return (
                  <button
                    key={tSlot}
                    type="button"
                    className="golf-target-btn"
                    onClick={() => {
                      triggerHaptic(24);
                      socket.emit('golf:select_target', { targetSlot: tSlot });
                    }}
                  >
                    <span className="golf-target-dot" style={{ backgroundColor: target.color }} />
                    <span className="golf-target-name">{target.name}</span>
                    {target.isBot ? <span className="golf-bot-tag">BOT</span> : null}
                    <span className="mono golf-target-strokes">{target.totalStrokes}G</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
            <div className="imp-ctrl-card" style={{ padding: 26, gap: 10 }}>
              <span className="mono" style={{ fontSize: 11 }}>
                {snap.targetSelect.modifierName.toUpperCase()} · {Math.ceil(snap.targetSelect.remainingSec)}s
              </span>
              <h2 style={{ margin: 0, fontSize: 22 }}>
                {snap.targetSelect.pickerName} está eligiendo…
              </h2>
              <span className="imp-ctrl-muted">Mira la TV.</span>
            </div>
          </div>
        )
      ) : null}

      {/* Turno activo: Tapete radial Slingshot */}
      {snap && snap.phase === 'playing' && myTurn ? (
        <div className="slingshot-layout">
          <div className="slingshot-hud-strip">
            <div>
              <strong style={{ fontSize: 16 }}>¡TU TURNO!</strong>
              <div className="mono" style={{ fontSize: 11, opacity: 0.82 }}>
                Hoyo {snap.holeIndex + 1}/{snap.matchLength} · Par {snap.holeDef.par} · Golpe #{(myBall?.strokesThisHole ?? 0) + 1}
              </div>
            </div>
            <button
              type="button"
              className={`arcade-btn arcade-btn--sm ${mapOpen ? 'arcade-btn--gold' : ''}`}
              onClick={toggleMapOverview}
            >
              {mapOpen ? 'CERRAR MAPA' : 'VER MAPA'}
            </button>
          </div>

          {myEffects.length > 0 ? (
            <div className="slingshot-mod-banners">
              {isInverted ? (
                <div className="sling-mod-banner sling-mod-banner--invert">
                  ¡CONTROLES INVERTIDOS! Arrastra hacia donde quieres disparar
                </div>
              ) : null}
              {isHalfPower ? (
                <div className="sling-mod-banner sling-mod-banner--half">
                  POTENCIA LIMITADA AL 50%
                </div>
              ) : null}
              {isGhost ? (
                <div className="sling-mod-banner sling-mod-banner--ghost">
                  BOLA FANTASMA · Ignoras rivales, arena y pendientes
                </div>
              ) : null}
              {isSticky ? (
                <div className="sling-mod-banner sling-mod-banner--sticky">
                  FRENO PEGAJOSO · Sin rebote y frenado extra
                </div>
              ) : null}
            </div>
          ) : null}

          <div
            className="slingshot-pad"
            onPointerDown={handlePadDown}
            onPointerMove={handlePadMove}
            onPointerUp={handlePadUp}
            onPointerCancel={handlePadUp}
            role="application"
            aria-label="Tapete táctil slingshot para apuntar y disparar"
          >
            {/* Marcas radiales de potencia 25%, 50%, 75%, 100% */}
            <div className="sling-ring sling-ring--100"><span className="sling-mark">100%</span></div>
            <div className="sling-ring sling-ring--75"><span className="sling-mark">75%</span></div>
            <div className="sling-ring sling-ring--50"><span className="sling-mark">50%</span></div>
            <div className="sling-ring sling-ring--25"><span className="sling-mark">25%</span></div>

            {/* Zona muerta central / cancelación */}
            <div className={`sling-deadzone ${pulling && cancelled ? 'sling-deadzone--cancel' : ''}`} />

            {/* Elástico y flecha opuesta al arrastrar */}
            {pulling && !cancelled ? (
              <>
                <div
                  className="sling-band"
                  style={{
                    width: bandLength,
                    backgroundColor: powerColor,
                    transform: `rotate(${Math.atan2(pullVec.dy, pullVec.dx)}rad)`,
                  }}
                />
                <div
                  className="sling-dir-arrow"
                  style={{
                    width: 48 + power * 58,
                    transform: `rotate(${shootAngleDeg}deg)`,
                    backgroundColor: powerColor,
                  }}
                />
              </>
            ) : null}

            {/* Pelota propia */}
            <div
              className="sling-ball"
              style={{
                backgroundColor: slotColor,
                transform: pulling
                  ? `translate3d(${pullVec.dx.toFixed(1)}px, ${pullVec.dy.toFixed(1)}px, 0)`
                  : 'translate3d(0px, 0px, 0)',
              }}
            />

            {/* Etiqueta inferior dinámica */}
            <div className="sling-caption">
              {pulling ? (
                cancelled ? (
                  <span className="sling-cancel-pill">Soltar aquí para cancelar</span>
                ) : (
                  <span className="sling-power-pill" style={{ backgroundColor: powerColor }}>
                    POTENCIA {powerPct}%
                  </span>
                )
              ) : (
                <span>Arrastra hacia atrás para disparar</span>
              )}
            </div>
          </div>

          {/* Barra de potencia */}
          <div className="sling-meter-track">
            <div
              className="sling-meter-fill"
              style={{ width: `${powerPct}%`, backgroundColor: powerColor }}
            />
          </div>
        </div>
      ) : null}

      {/* Estado: Pelota en movimiento */}
      {snap && snap.phase === 'playing' && snap.waitingForStop ? (
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-ctrl-card" style={{ padding: 30, gap: 12 }}>
            <div className="golf-rolling-ball" style={{ backgroundColor: currentBall?.color ?? slotColor }} />
            <h2 style={{ margin: 0, fontSize: 26 }}>¡En movimiento!</h2>
            <span className="imp-ctrl-muted">
              Mira la TV hasta que se detengan todas las pelotas…
            </span>
          </div>
        </div>
      ) : null}

      {/* Estado: Fin de hoyo (Scorecard en TV) */}
      {snap && snap.phase === 'hole_end' ? (
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-turn-card">
            <span className="mono" style={{ fontSize: 11 }}>
              HOYO {snap.holeIndex + 1}/{snap.matchLength} COMPLETADO
            </span>
            <strong>Mira la clasificación en la TV</strong>
          </div>

          <div className="imp-ctrl-card">
            <div className="golf-wait-stats">
              <div>
                <span className="mono">GOLPES</span>
                <strong>{myBall?.totalStrokes ?? 0}</strong>
              </div>
              <div>
                <span className="mono">HOYO</span>
                <strong>{myBall?.scoresByHole[snap.holeIndex] ?? myBall?.strokesThisHole ?? 0}</strong>
              </div>
              <div>
                <span className="mono">PUESTO</span>
                <strong>#{myRank ?? '-'}</strong>
              </div>
            </div>
          </div>

          {isHost ? (
            <div className="imp-host-dock">
              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                onClick={() => sendHost({ action: 'next_hole' })}
              >
                SIGUIENTE HOYO →
              </button>
            </div>
          ) : (
            <div className="imp-ctrl-card">
              <span className="imp-ctrl-muted">Siguiente hoyo en unos segundos…</span>
            </div>
          )}
        </div>
      ) : null}

      {/* Estado: Turno de otro jugador (sin controles activos para evitar toques accidentales) */}
      {snap && snap.phase === 'playing' && !myTurn && !snap.waitingForStop ? (
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-turn-card">
            <span className="mono" style={{ fontSize: 11 }}>
              HOYO {snap.holeIndex + 1}/{snap.matchLength} · PAR {snap.holeDef.par}
            </span>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span
                className="slot-card__dot"
                style={{ backgroundColor: currentBall?.color ?? '#999', width: 14, height: 14 }}
              />
              <span>
                {myBall?.sunk
                  ? `¡Embocado en ${myBall.strokesThisHole}!`
                  : `Turno de ${currentBall?.name ?? '…'}`}
              </span>
            </strong>
          </div>

          <div className="imp-ctrl-card">
            <div className="golf-wait-stats">
              <div>
                <span className="mono">GOLPES</span>
                <strong>{myBall?.totalStrokes ?? 0}</strong>
              </div>
              <div>
                <span className="mono">HOYO</span>
                <strong>{myBall?.strokesThisHole ?? 0}/10</strong>
              </div>
              <div>
                <span className="mono">PUESTO</span>
                <strong>#{myRank ?? '-'}</strong>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Resultados finales */}
      {snap && snap.phase === 'finished' ? (
        <div className="imp-ctrl-body" style={{ justifyContent: 'center' }}>
          <div className="imp-ctrl-card">
            <h2>{snap.results?.[0]?.slot === slot ? '¡Ganaste!' : 'Partida terminada'}</h2>
            <span className="imp-ctrl-muted">
              Puesto #{myRank ?? '-'} · Total: {myBall?.totalStrokes ?? 0} golpes
            </span>
          </div>
          {isHost ? (
            <div className="imp-host-dock">
              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                onClick={() => sendHost({ action: 'rematch' })}
              >
                OTRA PARTIDA
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn--gold arcade-btn--sm"
                onClick={() => sendHost({ action: 'back_to_lobby' })}
              >
                CAMBIAR OPCIONES
              </button>
              <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
                ← Volver al Menú
              </button>
            </div>
          ) : (
            <div className="imp-ctrl-card">
              <span className="imp-ctrl-muted">Esperando al anfitrión…</span>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
