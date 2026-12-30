import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { getSlotColor, type LobbySlotInfo, type PlayerSlot } from '@shared/protocol';
import { CrownIcon, PlayerAvatar } from '@/engine/controller/GameIcons';

interface TvWelcomeProps {
  roomCode: string;
  joinUrl: string;
  displayUrl: string;
  slots: Record<number, LobbySlotInfo>;
  muted: boolean;
  onToggleMute: () => void;
  onEnterHub: () => void;
}

const SLOTS: PlayerSlot[] = [1, 2, 3, 4];

export function TvWelcome({
  roomCode,
  joinUrl,
  displayUrl,
  slots,
  muted,
  onToggleMute,
  onEnterHub,
}: TvWelcomeProps) {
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

  const hasPlayer = Object.values(slots).some((s) => s && !s.isBot);

  return (
    <div className="lobby-screen">
      <header className="lobby-topbar">
        <div className="lobby-brand">
          <div className="lobby-logo-badge">
            <CrownIcon size={30} />
          </div>
          <div>
            <h1 className="lobby-title">Solis Console</h1>
            <p className="lobby-subtitle">Consola de salón · 1–4 jugadores</p>
          </div>
        </div>

        <div className="lobby-actions">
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
          <button type="button" className="arcade-btn arcade-btn--sm" onClick={onToggleMute}>
            {muted ? 'Sonido OFF' : 'Sonido ON'}
          </button>
        </div>
      </header>

      <main className="lobby-main">
        <section className="slots-board" aria-label="Jugadores conectados">
          <div className="slots-grid">
            {SLOTS.map((slot) => {
              const info = slots[slot];
              const hex = getSlotColor(slot);
              if (!info) {
                return (
                  <div key={slot} className="slot-card slot-card--empty">
                    <div className="slot-card__avatar">P{slot}</div>
                    <div className="slot-card__info">
                      <div className="slot-card__tag">
                        <span className="slot-card__dot" style={{ background: hex }} />
                        <span>P{slot}</span>
                      </div>
                      <div className="slot-card__name" style={{ opacity: 0.45 }}>
                        Esperando...
                      </div>
                      <span className="slot-card__status">Escanea el QR</span>
                    </div>
                  </div>
                );
              }

              return (
                <div key={slot} className="slot-card slot-card--ready">
                  <div className="slot-card__avatar" style={{ backgroundColor: `${hex}26` }}>
                    <PlayerAvatar slot={slot} size={64} isBot={info.isBot} />
                  </div>
                  <div className="slot-card__info">
                    <div className="slot-card__tag">
                      <span className="slot-card__dot" style={{ background: hex }} />
                      <span>P{slot}</span>
                    </div>
                    <div className="slot-card__name">{info.name}</div>
                    <span className="slot-card__status slot-card__status--ready">
                      {slot === 1 ? 'Anfitrión listo' : 'Conectado'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="slots-footer">
            <span className="slots-footer__hint">
              {hasPlayer
                ? 'Jugador 1 conectado — abriendo el menú de juegos…'
                : 'Escanea el QR con tu móvil en horizontal para entrar al menú.'}
            </span>

            <div className="slots-footer__btns">
              <button type="button" className="arcade-btn arcade-btn--gold" onClick={onEnterHub}>
                Ver Menú
              </button>
            </div>
          </div>
        </section>

        <aside className="qr-module" aria-label="Código QR de la sala">
          <div className="qr-module__head">
            <span>Únete a la sala</span>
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
