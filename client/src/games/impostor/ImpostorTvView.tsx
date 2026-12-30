import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import type { ImpostorPublicSnapshot, RoomSnapshot } from '@shared/protocol';
import type { SoundEngine } from '@/engine/audio/SoundEngine';
import type { TypedSocket } from '@/lib/socket';

interface ImpostorTvViewProps {
  room: RoomSnapshot;
  socket: TypedSocket;
  sound: SoundEngine | null;
  joinUrl: string;
  muted: boolean;
  onToggleMute: () => void;
  onReturnToHub: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function ImpostorTvView({
  room,
  socket,
  sound,
  joinUrl,
  muted,
  onToggleMute,
  onReturnToHub,
}: ImpostorTvViewProps) {
  const [snap, setSnap] = useState<ImpostorPublicSnapshot | null>(null);
  const [qrSvg, setQrSvg] = useState('');
  const lastSeqRef = useRef(0);
  const lastSweepRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!joinUrl) return;
    QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#1E1B2E', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [joinUrl]);

  useEffect(() => {
    const onSnap = (next: ImpostorPublicSnapshot) => {
      if (next.eventSeq !== lastSeqRef.current) {
        lastSeqRef.current = next.eventSeq;
        if (next.lastEvent === 'seen') sound?.playVistoTick();
        else if (next.lastEvent === 'turn') sound?.playTurnChime();
        else if (next.lastEvent === 'round_end') sound?.playTurnChime();
        else if (next.lastEvent === 'reveal_done') sound?.playImpostorReveal();
      }
      if (next.phase === 'revealing' && next.revealSweepSlot !== null && next.revealSweepSlot !== lastSweepRef.current) {
        lastSweepRef.current = next.revealSweepSlot;
        sound?.playSuspensePulse();
      }
      if (next.phase !== 'revealing') {
        lastSweepRef.current = null;
      }
      setSnap(next);
    };

    socket.on('impostor:snapshot', onSnap);
    socket.emit('impostor:request_state');
    return () => {
      socket.off('impostor:snapshot', onSnap);
    };
  }, [socket, sound]);

  const players = snap?.players ?? [];
  const hostInfo = room.slots[room.hostSlot];
  const orderedPlayers =
    snap && snap.turnOrder.length > 0
      ? snap.turnOrder
          .map((slot) => players.find((p) => p.slot === slot))
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
      : players;

  const currentSpeakerSlot =
    snap && snap.phase === 'speaking' ? snap.turnOrder[snap.currentTurnPos] : null;
  const currentSpeaker =
    currentSpeakerSlot !== null ? players.find((p) => p.slot === currentSpeakerSlot) ?? null : null;

  const denseGrid = players.length > 10;

  return (
    <div className="imp-tv-screen">
      {/* Barra superior común limpia */}
      <header className="imp-tv-topbar">
        <div className="imp-tv-brand">
          <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
            ← Menú
          </button>
          <div>
            <h1 className="imp-tv-title">El Impostor</h1>
            <span className="imp-tv-sub">
              {snap?.phase === 'lobby'
                ? `${players.length}/20 jugadores · mín. 3`
                : snap?.phase === 'deal'
                  ? `Reparto secreto · ${snap.seenCount}/${snap.totalPlayers} listos`
                  : snap?.phase === 'speaking'
                    ? `Ronda ${snap.speakingRound} · ${snap.categoryLabel}`
                    : snap?.phase === 'round_end'
                      ? `Ronda ${snap.speakingRound} completada`
                      : snap?.phase === 'revealing'
                        ? 'Revelando identidad…'
                        : 'Fin de partida'}
            </span>
          </div>
        </div>

        <div className="hub-right-cluster">
          <div className="hub-mini-qr-card">
            <div className="hub-mini-qr-box">
              {qrSvg ? (
                <div style={{ width: '100%', height: '100%' }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
              ) : null}
            </div>
            <div className="hub-mini-qr-meta">
              <span className="hub-mini-qr-label">SALA</span>
              <span className="hub-mini-qr-code">{room.code}</span>
            </div>
          </div>

          <button type="button" className="arcade-btn arcade-btn--sm" onClick={onToggleMute}>
            {muted ? 'SILENCIO' : 'SONIDO ON'}
          </button>
        </div>
      </header>

      {/* FASE A — Sala de configuración (Lobby) */}
      {!snap || snap.phase === 'lobby' ? (
        <main className="imp-tv-body">
          <div className="imp-config-bar">
            <div className="imp-pill">
              <span className="mono">IMPOSTORES</span>
              <strong>{snap?.config.impostorCount ?? 1}</strong>
            </div>
            <div className="imp-pill">
              <span className="mono">CATEGORÍA</span>
              <strong>{snap?.categoryLabel ?? 'Todas (Mezcla)'}</strong>
            </div>
            <div className="imp-pill imp-pill--gold">
              <span className="mono">ANFITRIÓN</span>
              <strong>{hostInfo?.name ?? `P${room.hostSlot}`}</strong>
            </div>
          </div>

          <div className={`imp-players-grid ${denseGrid ? 'imp-players-grid--dense' : ''}`}>
            {players.map((p) => (
              <div key={p.slot} className="imp-player-card">
                <div className="imp-avatar" style={{ backgroundColor: p.color }}>
                  {getInitials(p.name)}
                </div>
                <span className="imp-player-name">{p.name}</span>
                {p.slot === room.hostSlot ? (
                  <span className="imp-role-tag imp-role-tag--host">HOST</span>
                ) : null}
              </div>
            ))}
          </div>

          <footer className="imp-tv-footer">
            {players.length < 3 ? (
              <span>Se necesitan al menos <strong>3 jugadores</strong> para empezar (escanea el QR arriba).</span>
            ) : (
              <span>Todo listo. <strong>{hostInfo?.name ?? 'El Host'}</strong> elige opciones y pulsa <strong>Empezar partida</strong> en su móvil.</span>
            )}
          </footer>
        </main>
      ) : null}

      {/* FASE B — Reparto secreto y confirmación VISTO */}
      {snap && snap.phase === 'deal' ? (
        <main className="imp-tv-body">
          <div className="imp-stage-banner">
            <h2 className="imp-stage-title">Mira tu móvil en privado</h2>
            <p className="imp-stage-sub">Pulsa <strong>VISTO</strong> cuando memorices tu papel</p>
            <div className="imp-counter-pill">
              <span>{snap.seenCount} / {snap.totalPlayers}</span>
              <span>LISTOS</span>
            </div>
          </div>

          <div className={`imp-players-grid ${denseGrid ? 'imp-players-grid--dense' : ''}`}>
            {players.map((p) => (
              <div
                key={p.slot}
                className={`imp-player-card ${p.seen ? 'imp-player-card--seen' : ''}`}
              >
                <div className="imp-avatar" style={{ backgroundColor: p.color }}>
                  {getInitials(p.name)}
                </div>
                <span className="imp-player-name">{p.name}</span>
                <span className={`imp-role-tag ${p.seen ? 'imp-role-tag--ok' : ''}`}>
                  {p.seen ? 'VISTO' : 'MIRANDO…'}
                </span>
              </div>
            ))}
          </div>
        </main>
      ) : null}

      {/* FASE C — Turnos de palabras en persona */}
      {snap && (snap.phase === 'speaking' || snap.phase === 'round_end') ? (
        <main className="imp-tv-body imp-tv-body--center">
          {snap.phase === 'speaking' && currentSpeaker ? (
            <div key={`${snap.speakingRound}-${currentSpeaker.slot}`} className="imp-speaker-spotlight">
              <span className="imp-speaker-kicker">RONDA {snap.speakingRound} · TURNO DE</span>
              <div className="imp-speaker-row">
                <div className="imp-avatar imp-avatar--xl" style={{ backgroundColor: currentSpeaker.color }}>
                  {getInitials(currentSpeaker.name)}
                </div>
                <h2 className="imp-speaker-name">{currentSpeaker.name}</h2>
              </div>
              <p className="imp-speaker-hint">Di una palabra relacionada en voz alta</p>
            </div>
          ) : (
            <div className="imp-speaker-spotlight imp-speaker-spotlight--done">
              <span className="imp-speaker-kicker">RONDA {snap.speakingRound} COMPLETADA</span>
              <h2 className="imp-speaker-name">¿Otra vuelta o revelamos?</h2>
              <p className="imp-speaker-hint">
                Debatid en persona. <strong>{hostInfo?.name ?? 'El Host'}</strong> elige en su móvil.
              </p>
            </div>
          )}

          {/* Lista clara del orden fijo de la vuelta */}
          <div className="imp-order-strip" aria-label="Orden de turnos">
            {orderedPlayers.map((p, idx) => {
              const isCurrent = snap.phase === 'speaking' && idx === snap.currentTurnPos;
              const isDone = snap.phase === 'round_end' || idx < snap.currentTurnPos;
              return (
                <div
                  key={p.slot}
                  className={`imp-order-chip ${isCurrent ? 'imp-order-chip--now' : ''} ${
                    isDone ? 'imp-order-chip--done' : ''
                  }`}
                >
                  <span className="mono" style={{ opacity: 0.65 }}>{idx + 1}.</span>
                  <span
                    className="slot-card__dot"
                    style={{ backgroundColor: p.color, width: 10, height: 10 }}
                  />
                  <span>{p.name}</span>
                </div>
              );
            })}
          </div>
        </main>
      ) : null}

      {/* FASE D — Revelación dramática y resultado final */}
      {snap && (snap.phase === 'revealing' || snap.phase === 'revealed') ? (
        <main className="imp-tv-body">
          {snap.phase === 'revealing' ? (
            <div className="imp-stage-banner">
              <h2 className="imp-stage-title">¿Quién era El Impostor?</h2>
              <p className="imp-stage-sub">Preparando la revelación…</p>
            </div>
          ) : snap.reveal ? (
            <div className="imp-reveal-hero">
              <div className="imp-reveal-impostors">
                <span className="imp-reveal-kicker">
                  {snap.reveal.impostorNames.length > 1 ? 'LOS IMPOSTORES ERAN' : 'EL IMPOSTOR ERA'}
                </span>
                <div className="imp-reveal-names">
                  {snap.reveal.impostorNames.join(' · ')}
                </div>
              </div>

              <div className="imp-reveal-word-card">
                <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)', letterSpacing: '0.14em' }}>
                  PALABRA SECRETA · {snap.reveal.categoryLabel.toUpperCase()}
                </span>
                <strong className="imp-reveal-word">{snap.reveal.secretWord}</strong>
              </div>
            </div>
          ) : null}

          <div className={`imp-players-grid ${denseGrid ? 'imp-players-grid--dense' : ''}`}>
            {players.map((p) => {
              const isSweep = snap.phase === 'revealing' && snap.revealSweepSlot === p.slot;
              const isImp =
                snap.phase === 'revealed' && Boolean(snap.reveal?.impostorSlots.includes(p.slot));
              return (
                <div
                  key={p.slot}
                  className={`imp-player-card ${isSweep ? 'imp-player-card--sweep' : ''} ${
                    isImp ? 'imp-player-card--impostor' : ''
                  }`}
                >
                  <div className="imp-avatar" style={{ backgroundColor: isImp ? '#FF4D3D' : p.color }}>
                    {getInitials(p.name)}
                  </div>
                  <span className="imp-player-name">{p.name}</span>
                  {snap.phase === 'revealed' ? (
                    <span className={`imp-role-tag ${isImp ? 'imp-role-tag--imp' : 'imp-role-tag--ok'}`}>
                      {isImp ? 'IMPOSTOR' : 'CIVIL'}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </main>
      ) : null}
    </div>
  );
}
