import { useEffect, useState } from 'react';
import {
  IMPOSTOR_CATEGORIES,
  getSlotColor,
  type ImpostorCategoryId,
  type ImpostorHostAction,
  type ImpostorPrivatePayload,
  type ImpostorPublicSnapshot,
  type RoomSnapshot,
} from '@shared/protocol';
import type { TypedSocket } from '@/lib/socket';
import { triggerHaptic } from '@/lib/socket';

interface ImpostorControllerViewProps {
  slot: number;
  playerName: string;
  room: RoomSnapshot;
  socket: TypedSocket;
  onUpdateName: (name: string) => void;
  onReturnToHub: () => void;
}

/**
 * Mando VERTICAL natural de "El Impostor" (sin bloqueo horizontal).
 * Garantiza privacidad total: tras pulsar VISTO, la pantalla es 100 % idéntica
 * para civiles e impostores. El rol/palabra solo aparece mientras se mantiene pulsado.
 */
export function ImpostorControllerView({
  slot,
  playerName,
  room,
  socket,
  onUpdateName,
  onReturnToHub,
}: ImpostorControllerViewProps) {
  const [snap, setSnap] = useState<ImpostorPublicSnapshot | null>(null);
  const [priv, setPriv] = useState<ImpostorPrivatePayload | null>(null);
  const [cardRevealed, setCardRevealed] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [draftName, setDraftName] = useState(playerName);

  const isHost = slot === room.hostSlot;
  const hostName = room.slots[room.hostSlot]?.name ?? `P${room.hostSlot}`;
  const slotColor = getSlotColor(slot);

  useEffect(() => {
    setDraftName(playerName);
  }, [playerName]);

  useEffect(() => {
    const onSnap = (next: ImpostorPublicSnapshot) => {
      setSnap(next);
    };
    const onPrivate = (payload: ImpostorPrivatePayload) => {
      setPriv((prev) => {
        if (!prev || prev.roundId !== payload.roundId) {
          setCardRevealed(false);
          setPeeking(false);
        }
        return payload;
      });
    };

    socket.on('impostor:snapshot', onSnap);
    socket.on('impostor:private', onPrivate);
    socket.emit('impostor:request_state');
    return () => {
      socket.off('impostor:snapshot', onSnap);
      socket.off('impostor:private', onPrivate);
    };
  }, [socket]);

  const sendHost = (action: ImpostorHostAction) => {
    triggerHaptic(14);
    socket.emit('impostor:host_action', action);
  };

  const handleMarkSeen = () => {
    triggerHaptic(18);
    setPeeking(false);
    setCardRevealed(false);
    socket.emit('impostor:seen');
  };

  const currentSpeakerSlot =
    snap && snap.phase === 'speaking' ? snap.turnOrder[snap.currentTurnPos] : null;
  const nextSpeakerSlot =
    snap && snap.phase === 'speaking' && snap.currentTurnPos < snap.turnOrder.length - 1
      ? snap.turnOrder[snap.currentTurnPos + 1]
      : null;
  const currentSpeaker =
    currentSpeakerSlot !== null ? snap?.players.find((p) => p.slot === currentSpeakerSlot) : null;
  const nextSpeaker =
    nextSpeakerSlot !== null ? snap?.players.find((p) => p.slot === nextSpeakerSlot) : null;
  const isMyTurn = currentSpeakerSlot === slot;

  const hasSeen = Boolean(priv?.seen);

  return (
    <div className="imp-ctrl-shell">
      {/* Cabecera compacta */}
      <header className="imp-ctrl-top">
        <span className="pad-slot-pill" style={{ backgroundColor: slotColor }}>
          {playerName}
        </span>
        <span className="imp-ctrl-room mono">SALA {room.code}</span>
      </header>

      {/* FASE A — Sala de configuración */}
      {!snap || snap.phase === 'lobby' ? (
        <div className="imp-ctrl-body">
          <div className="imp-ctrl-card">
            <h1 className="imp-ctrl-heading">El Impostor</h1>
            <p className="imp-ctrl-muted">
              {snap ? `${snap.totalPlayers} en sala` : 'Conectando…'} · Todos hablan en persona en el salón.
            </p>

            {/* Edición rápida de nombre */}
            <div style={{ display: 'flex', gap: 8, width: '100%' }}>
              <input
                className="pad-input"
                style={{ flex: 1, height: 42, fontSize: 15 }}
                maxLength={16}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Tu nombre"
              />
              <button
                type="button"
                className="arcade-btn arcade-btn--sm arcade-btn--gold"
                onClick={() => onUpdateName(draftName)}
              >
                OK
              </button>
            </div>
          </div>

          {isHost && snap ? (
            <div className="imp-ctrl-card imp-ctrl-card--config">
              <div className="imp-config-group">
                <span className="imp-config-label">Impostores</span>
                <div className="imp-stepper-row">
                  {Array.from({ length: Math.max(1, snap.maxImpostors) }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`imp-choice-chip ${snap.config.impostorCount === n ? 'imp-choice-chip--active' : ''}`}
                      onClick={() => sendHost({ action: 'set_config', impostorCount: n })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="imp-config-group">
                <span className="imp-config-label">Categoría</span>
                <div className="imp-cat-grid">
                  {IMPOSTOR_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`imp-cat-chip ${snap.config.category === cat.id ? 'imp-cat-chip--active' : ''}`}
                      onClick={() => sendHost({ action: 'set_config', category: cat.id as ImpostorCategoryId })}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                disabled={snap.totalPlayers < 3}
                onClick={() => sendHost({ action: 'start' })}
              >
                {snap.totalPlayers < 3 ? 'Mínimo 3 jugadores' : 'EMPEZAR PARTIDA'}
              </button>

              <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
                ← Volver al Menú
              </button>
            </div>
          ) : (
            <div className="imp-ctrl-card">
              <span className="imp-ctrl-muted">
                Esperando a que <strong>{hostName}</strong> inicie la partida…
              </span>
            </div>
          )}
        </div>
      ) : null}

      {/* FASE B — Reparto secreto */}
      {snap && snap.phase === 'deal' && priv ? (
        <div className="imp-ctrl-body">
          {!hasSeen ? (
            <>
              <div className="imp-flip-scene" onClick={() => setCardRevealed(true)}>
                <div className={`imp-flip-card ${cardRevealed ? 'imp-flip-card--flipped' : ''}`}>
                  {/* Cara oculta inicial */}
                  <div className="imp-flip-face imp-flip-face--back">
                    <span className="mono" style={{ fontSize: 12, letterSpacing: '0.16em', opacity: 0.75 }}>
                      TU PAPEL SECRETO
                    </span>
                    <strong style={{ fontSize: 28 }}>Toca para ver</strong>
                    <span style={{ fontSize: 13, opacity: 0.8 }}>Asegúrate de que nadie mire</span>
                  </div>

                  {/* Cara secreta */}
                  <div
                    className={`imp-flip-face imp-flip-face--front ${
                      priv.role === 'impostor' ? 'imp-face--impostor' : 'imp-face--civilian'
                    }`}
                  >
                    <span className="mono imp-face-cat">{priv.categoryLabel}</span>
                    {priv.role === 'impostor' ? (
                      <>
                        <div className="imp-stamp">IMPOSTOR</div>
                        <p className="imp-face-desc">
                          Finge que sabes la palabra y pásalo desapercibido
                        </p>
                      </>
                    ) : (
                      <>
                        <span className="mono" style={{ fontSize: 11, opacity: 0.72 }}>
                          PALABRA SECRETA
                        </span>
                        <div className="imp-secret-word">{priv.word}</div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                disabled={!cardRevealed}
                onClick={handleMarkSeen}
              >
                VISTO
              </button>
            </>
          ) : (
            <NeutralPrivateScreen
              priv={priv}
              peeking={peeking}
              setPeeking={setPeeking}
              subtitle="Mira a la TV · Esperando al resto"
              counter={`${snap.seenCount} / ${snap.totalPlayers} listos`}
            />
          )}

          {isHost ? (
            <button
              type="button"
              className="arcade-btn arcade-btn--sm"
              style={{ marginTop: 'auto' }}
              onClick={() => sendHost({ action: 'force_speaking' })}
            >
              Empezar ya ({snap.seenCount}/{snap.totalPlayers})
            </button>
          ) : null}
        </div>
      ) : null}

      {/* FASE C — Rondas de palabras */}
      {snap && (snap.phase === 'speaking' || snap.phase === 'round_end') && priv ? (
        <div className="imp-ctrl-body">
          {/* Banner de turno actual (neutro respecto al rol) */}
          <div className={`imp-turn-card ${isMyTurn ? 'imp-turn-card--mine' : ''}`}>
            {snap.phase === 'round_end' ? (
              <>
                <span className="mono" style={{ fontSize: 11 }}>RONDA {snap.speakingRound} COMPLETADA</span>
                <strong>Debatid en persona</strong>
              </>
            ) : isMyTurn ? (
              <>
                <span className="mono" style={{ fontSize: 11 }}>RONDA {snap.speakingRound}</span>
                <strong>¡TE TOCA HABLAR!</strong>
              </>
            ) : (
              <>
                <span className="mono" style={{ fontSize: 11 }}>RONDA {snap.speakingRound} · TURNO DE</span>
                <strong>{currentSpeaker?.name ?? '…'}</strong>
              </>
            )}
          </div>

          <NeutralPrivateScreen
            priv={priv}
            peeking={peeking}
            setPeeking={setPeeking}
            subtitle="Palabra guardada · Mira a la TV"
          />

          {/* Panel del Host abajo para el pulgar */}
          {isHost ? (
            <div className="imp-host-dock">
              {snap.phase === 'speaking' ? (
                <button
                  type="button"
                  className="arcade-btn arcade-btn--gold imp-big-btn"
                  onClick={() => sendHost({ action: 'next_turn' })}
                >
                  <span>{nextSpeaker ? `SIGUIENTE →` : 'FINALIZAR RONDA'}</span>
                  {nextSpeaker ? (
                    <span className="mono" style={{ fontSize: 12, opacity: 0.78 }}>
                      {nextSpeaker.name}
                    </span>
                  ) : null}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--blue imp-big-btn"
                    onClick={() => sendHost({ action: 'next_speaking_round' })}
                  >
                    OTRA RONDA DE PALABRAS
                  </button>
                  <button
                    type="button"
                    className="arcade-btn arcade-btn--primary imp-big-btn"
                    onClick={() => sendHost({ action: 'reveal' })}
                  >
                    ACABAR Y REVELAR IMPOSTOR
                  </button>
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* FASE D — Revelación y post-partida */}
      {snap && (snap.phase === 'revealing' || snap.phase === 'revealed') ? (
        <div className="imp-ctrl-body">
          <div className="imp-ctrl-card" style={{ gap: 12 }}>
            {snap.phase === 'revealing' ? (
              <>
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  MOMENTO DE LA VERDAD
                </span>
                <h2 style={{ margin: 0, fontSize: 28 }}>Mira a la TV…</h2>
              </>
            ) : snap.reveal ? (
              <>
                <span className="mono" style={{ fontSize: 11, color: '#FF4D3D', fontWeight: 700 }}>
                  {snap.reveal.impostorNames.length > 1 ? 'IMPOSTORES' : 'IMPOSTOR'}
                </span>
                <h2 style={{ margin: 0, fontSize: 28 }}>
                  {snap.reveal.impostorNames.join(' · ')}
                </h2>
                <div className="imp-word-pill">
                  <span className="mono" style={{ fontSize: 10 }}>PALABRA</span>
                  <strong>{snap.reveal.secretWord}</strong>
                </div>
              </>
            ) : null}
          </div>

          {isHost && snap.phase === 'revealed' ? (
            <div className="imp-host-dock">
              <button
                type="button"
                className="arcade-btn arcade-btn--go imp-big-btn"
                onClick={() => sendHost({ action: 'new_game' })}
              >
                NUEVA PARTIDA
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn--gold"
                onClick={() => sendHost({ action: 'change_options' })}
              >
                Cambiar opciones
              </button>
              <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
                ← Volver al Menú
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Pantalla neutra 100 % IDÉNTICA para civiles e impostores tras pulsar VISTO.
 * El contenido secreto solo existe visible mientras se mantiene el dedo pulsado.
 */
function NeutralPrivateScreen({
  priv,
  peeking,
  setPeeking,
  subtitle,
  counter,
}: {
  priv: ImpostorPrivatePayload;
  peeking: boolean;
  setPeeking: (v: boolean) => void;
  subtitle: string;
  counter?: string;
}) {
  const showPeek = () => setPeeking(true);
  const hidePeek = () => setPeeking(false);

  return (
    <div
      className={`imp-neutral-card ${
        peeking
          ? priv.role === 'impostor'
            ? 'imp-face--impostor'
            : 'imp-face--civilian'
          : ''
      }`}
    >
      {peeking ? (
        <>
          <span className="mono imp-face-cat">{priv.categoryLabel}</span>
          {priv.role === 'impostor' ? (
            <div className="imp-stamp">IMPOSTOR</div>
          ) : (
            <div className="imp-secret-word">{priv.word}</div>
          )}
        </>
      ) : (
        <>
          <strong style={{ fontSize: 22 }}>{subtitle}</strong>
          {counter ? <span className="mono" style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{counter}</span> : null}
        </>
      )}

      <button
        type="button"
        className="imp-peek-btn"
        onPointerDown={showPeek}
        onPointerUp={hidePeek}
        onPointerLeave={hidePeek}
        onPointerCancel={hidePeek}
      >
        Mantener pulsado para recordar
      </button>
    </div>
  );
}
