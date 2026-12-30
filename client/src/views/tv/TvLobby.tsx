import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { PLAYER_COLORS, type LobbySlotInfo, type PlayerSlot } from '@shared/protocol';
import { CrownIcon, PlayerAvatar } from '@/engine/controller/GameIcons';

interface TvLobbyProps {
  roomCode: string;
  joinUrl: string;
  displayUrl: string;
  slots: Record<number, LobbySlotInfo>;
  canStart: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onAddBot: () => void;
  onRemoveBot: (slot: PlayerSlot) => void;
  onStart: () => void;
  onReturnToHub: () => void;
}

const SLOTS: PlayerSlot[] = [1, 2, 3, 4];

export function TvLobby({
  roomCode,
  joinUrl,
  displayUrl,
  slots,
  canStart,
  muted,
  onToggleMute,
  onAddBot,
  onRemoveBot,
  onStart,
  onReturnToHub,
}: TvLobbyProps) {
  const [qrSvg, setQrSvg] = useState('');

  useEffect(() => {
    let active = true;
    if (!joinUrl || !roomCode) return;

    QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#1E1B2E', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });

    return () => {
      active = false;
    };
  }, [joinUrl, roomCode]);

  const count = SLOTS.filter((s) => Boolean(slots[s])).length;
  const totalInRoom = Object.keys(slots).length;
  const full = count >= 4;

  return (
    <div className="lobby-screen">
      <header className="lobby-topbar">
        <div className="lobby-brand">
          <div className="lobby-logo-badge">
            <CrownIcon size={30} />
          </div>
          <div>
            <h1 className="lobby-title">Solis Arena</h1>
            <p className="lobby-subtitle">Supervivencia PvP · 2–4 jugadores</p>
          </div>
        </div>

        <div className="lobby-actions">
          <button
            type="button"
            className="arcade-btn arcade-btn--sm"
            onClick={onReturnToHub}
          >
            ← Volver al Menú
          </button>
          <a
            className="arcade-btn arcade-btn--sm"
            href={roomCode ? `/play?room=${roomCode}` : '#'}
            target={roomCode ? '_blank' : undefined}
            rel="noreferrer"
            style={{
              textDecoration: 'none',
              opacity: roomCode ? 1 : 0.55,
              pointerEvents: roomCode ? 'auto' : 'none',
            }}
          >
            Abrir mando PC
          </a>
          <button
            type="button"
            className="arcade-btn arcade-btn--sm"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? 'Sonido OFF' : 'Sonido ON'}
          </button>
        </div>
      </header>

      <main className="lobby-main">
        <section className="slots-board" aria-label="Ranuras de jugadores">
          <div className="slots-grid">
            {SLOTS.map((slot) => {
              const info = slots[slot];
              const spec = PLAYER_COLORS[slot];
              if (!info) {
                return (
                  <div key={slot} className="slot-card slot-card--empty">
                    <div className="slot-card__avatar">{spec.label}</div>
                    <div className="slot-card__info">
                      <div className="slot-card__tag">
                        <span className="slot-card__dot" style={{ background: spec.hex }} />
                        <span>{spec.label} · {spec.defaultName}</span>
                      </div>
                      <div className="slot-card__name" style={{ opacity: 0.48 }}>
                        Esperando...
                      </div>
                      <span className="slot-card__status">Escanea el QR</span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={slot}
                  className={`slot-card ${info.ready ? 'slot-card--ready' : ''}`}
                >
                  <div
                    className="slot-card__avatar"
                    style={{ backgroundColor: spec.soft }}
                  >
                    <PlayerAvatar slot={slot} size={64} isBot={info.isBot} />
                  </div>
                  <div className="slot-card__info">
                    <div className="slot-card__tag">
                      <span className="slot-card__dot" style={{ background: spec.hex }} />
                      <span>{spec.label}</span>
                    </div>
                    <div className="slot-card__name">{info.name}</div>
                    <span
                      className={`slot-card__status ${
                        info.isBot
                          ? 'slot-card__status--bot'
                          : info.ready
                            ? 'slot-card__status--ready'
                            : ''
                      }`}
                    >
                      {info.isBot ? 'BOT IA' : info.ready ? '¡LISTO!' : 'Conectado'}
                    </span>
                  </div>
                  {info.isBot ? (
                    <button
                      type="button"
                      className="slot-card__remove"
                      onClick={() => onRemoveBot(slot)}
                      title="Quitar bot"
                      aria-label={`Quitar ${info.name}`}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="slots-footer">
            <span className="slots-footer__hint">
              {totalInRoom > 4
                ? `${totalInRoom} en sala — juegan los 4 primeros (el resto observa en la TV).`
                : canStart
                  ? `${count} combatientes listos. ¡Pulsa Empezar para entrar a la arena!`
                  : 'Conecta 2–4 móviles o añade un Bot IA para jugar solo.'}
            </span>

            <div className="slots-footer__btns">
              <button
                type="button"
                className="arcade-btn arcade-btn--blue"
                onClick={onAddBot}
                disabled={full}
              >
                + Bot IA
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn--go"
                onClick={onStart}
                disabled={!canStart}
              >
                Empezar partida
              </button>
            </div>
          </div>
        </section>

        <aside className="qr-module" aria-label="Código QR de la sala">
          <div className="qr-module__head">
            <span>Únete con tu móvil</span>
            <span>Horizontal</span>
          </div>

          <div className="qr-module__box">
            {qrSvg ? (
              <div
                style={{ width: '100%', height: '100%' }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
                aria-label={`QR para sala ${roomCode}`}
              />
            ) : (
              <span className="mono">Generando QR…</span>
            )}
          </div>

          <div className="qr-module__code-bar">
            <span className="qr-module__code-label">Sala</span>
            <span className="qr-module__code-value">{roomCode || '----'}</span>
          </div>

          <div className="qr-module__url" title={joinUrl}>
            {displayUrl}
          </div>
        </aside>
      </main>
    </div>
  );
}
