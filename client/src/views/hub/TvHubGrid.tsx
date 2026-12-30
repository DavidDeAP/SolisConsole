import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  GAME_SLOTS,
  MAX_ROOM_PLAYERS,
  getSlotColor,
  type HubToast,
  type LobbySlotInfo,
} from '@shared/protocol';
import { CrownIcon } from '@/engine/controller/GameIcons';
import { ImpostorThumbnail } from '@/games/impostor/ImpostorThumbnail';
import { SolisGolfThumbnail } from '@/games/golf/SolisGolfThumbnail';

interface TvHubGridProps {
  roomCode: string;
  joinUrl: string;
  slots: Record<number, LobbySlotInfo>;
  hostSlot: number;
  cursorIndex: number;
  toast: HubToast | null;
  muted: boolean;
  onToggleMute: () => void;
  onSelectIndex: (index: number) => void;
  onFocusIndex: (index: number) => void;
}

const PREVIEW_SLOTS = [1, 2, 3, 4];

function SolisArenaThumbnail() {
  return (
    <svg
      viewBox="0 0 320 150"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="Solis Arena miniatura"
      style={{ width: '100%', height: '100%', display: 'block' }}
    >
      <defs>
        <linearGradient id="hubSea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1CB2C0" />
          <stop offset="100%" stopColor="#12859F" />
        </linearGradient>
      </defs>
      <rect width="320" height="150" fill="url(#hubSea)" />
      {/* Isla */}
      <rect x="28" y="16" width="264" height="118" rx="18" fill="#C96D43" stroke="#1E1B2E" strokeWidth="4" />
      <rect x="40" y="26" width="240" height="98" rx="12" fill="#F4E1C1" stroke="#1E1B2E" strokeWidth="3" />
      {/* Anillo central */}
      <circle cx="160" cy="75" r="28" fill="rgba(255,247,232,0.75)" stroke="rgba(201,109,67,0.38)" strokeWidth="3" />
      {/* Muros y arbustos */}
      <rect x="78" y="42" width="38" height="18" rx="6" fill="#E07549" stroke="#1E1B2E" strokeWidth="2.5" />
      <rect x="204" y="90" width="38" height="18" rx="6" fill="#8E97AB" stroke="#1E1B2E" strokeWidth="2.5" />
      <rect x="202" y="38" width="42" height="28" rx="10" fill="#32B864" stroke="#1E1B2E" strokeWidth="2.5" />
      <rect x="76" y="84" width="42" height="28" rx="10" fill="#32B864" stroke="#1E1B2E" strokeWidth="2.5" />
      {/* Cajas centrales */}
      <rect x="144" y="59" width="16" height="16" rx="3" fill="#E09747" stroke="#1E1B2E" strokeWidth="2" />
      <rect x="162" y="75" width="16" height="16" rx="3" fill="#E09747" stroke="#1E1B2E" strokeWidth="2" />
      {/* Personajes P1 y P2 */}
      <circle cx="116" cy="70" r="11" fill="#FF4D3D" stroke="#1E1B2E" strokeWidth="3" />
      <circle cx="120" cy="68" r="2" fill="#FFF" />
      <circle cx="204" cy="72" r="11" fill="#2979FF" stroke="#1E1B2E" strokeWidth="3" />
      <circle cx="200" cy="70" r="2" fill="#FFF" />
      {/* Línea disparo */}
      <line x1="129" y1="70" x2="184" y2="71" stroke="#F5B700" strokeWidth="4" strokeDasharray="6 6" strokeLinecap="round" />
    </svg>
  );
}

export function TvHubGrid({
  roomCode,
  joinUrl,
  slots,
  hostSlot,
  cursorIndex,
  toast,
  muted,
  onToggleMute,
  onSelectIndex,
  onFocusIndex,
}: TvHubGridProps) {
  const [miniQrSvg, setMiniQrSvg] = useState('');
  const [bounceSeq, setBounceSeq] = useState<number | null>(null);
  const hostAccent = getSlotColor(hostSlot);
  const connectedList = Object.values(slots)
    .filter((s): s is LobbySlotInfo => Boolean(s))
    .sort((a, b) => a.slot - b.slot);
  const hostInfo = slots[hostSlot] ?? connectedList[0];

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
        if (active) setMiniQrSvg(svg);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [joinUrl, roomCode]);

  useEffect(() => {
    if (!toast) return;
    setBounceSeq(toast.seq);
    const t = window.setTimeout(() => setBounceSeq(null), 1900);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className="hub-screen">
      {/* Barra superior compacta: Marca + Jugadores P1–P4 + Mini-QR siempre activo */}
      <header className="hub-topbar">
        <div className="hub-brand">
          <div className="lobby-logo-badge" style={{ width: 44, height: 44, borderRadius: 14 }}>
            <CrownIcon size={24} />
          </div>
          <div>
            <h1 className="hub-title">Solis Console</h1>
            <p className="hub-subtitle">Elige un juego con el mando de P{hostSlot}</p>
          </div>
        </div>

        <div className="hub-players-strip" aria-label="Jugadores en sala">
          {connectedList.length <= 4 ? (
            PREVIEW_SLOTS.map((s) => {
              const info = slots[s];
              return (
                <div
                  key={s}
                  className={`hub-player-chip ${info ? 'hub-player-chip--active' : ''}`}
                >
                  <span
                    className="slot-card__dot"
                    style={{
                      background: info ? getSlotColor(s) : 'transparent',
                      width: 10,
                      height: 10,
                    }}
                  />
                  <span className="mono">P{s}</span>
                  {info ? <span className="hub-player-chip__name">{info.name}</span> : null}
                </div>
              );
            })
          ) : (
            <div className="hub-player-chip hub-player-chip--active" style={{ padding: '5px 16px', gap: 10 }}>
              <span
                className="slot-card__dot"
                style={{ background: hostInfo?.color ?? hostAccent, width: 10, height: 10 }}
              />
              <span>{hostInfo ? hostInfo.name : `P${hostSlot}`}</span>
              <span className="mono" style={{ opacity: 0.6 }}>·</span>
              <span className="mono">{connectedList.length}/{MAX_ROOM_PLAYERS} EN SALA</span>
            </div>
          )}
        </div>

        <div className="hub-right-cluster">
          <div className="hub-mini-qr-card" title={`Escanea para unirte a la sala ${roomCode}`}>
            <div className="hub-mini-qr-box">
              {miniQrSvg ? (
                <div
                  style={{ width: '100%', height: '100%' }}
                  dangerouslySetInnerHTML={{ __html: miniQrSvg }}
                />
              ) : null}
            </div>
            <div className="hub-mini-qr-meta">
              <span className="hub-mini-qr-label">SALA</span>
              <span className="hub-mini-qr-code">{roomCode || '----'}</span>
            </div>
          </div>

          <button
            type="button"
            className="arcade-btn arcade-btn--sm"
            onClick={onToggleMute}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 9H8.5L14 4.5V19.5L8.5 15H4V9Z" fill="currentColor" stroke="#1E1B2E" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="M17.5 9L22 15M22 9L17.5 15" stroke="#FF4D3D" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 9H8.5L14 4.5V19.5L8.5 15H4V9Z" fill="currentColor" stroke="#1E1B2E" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="M17.5 8.5C19 10 19.6 11 19.6 12C19.6 13 19 14 17.5 15.5" stroke="#1E1B2E" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M20.2 6C22.4 8.2 23 10.2 23 12C23 13.8 22.4 15.8 20.2 18" stroke="#1E1B2E" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            )}
            <span>{muted ? 'SILENCIO' : 'SONIDO ON'}</span>
          </button>
        </div>
      </header>

      {/* Cuadrícula simétrica 3×3 sin scroll vertical en 16:9 */}
      <main className="hub-grid" role="grid" aria-label="Menú principal 3 por 3">
        {GAME_SLOTS.map((game) => {
          const isFocused = cursorIndex === game.slotIndex;
          const isPlayable = game.status === 'playable';
          const isBouncing = bounceSeq !== null && toast?.slotIndex === game.slotIndex;

          return (
            <button
              key={game.id}
              type="button"
              className={`hub-tile ${isPlayable ? 'hub-tile--playable' : 'hub-tile--empty'} ${
                isFocused ? 'hub-tile--focused' : ''
              } ${isBouncing ? 'hub-tile--bounce' : ''}`}
              style={
                isFocused
                  ? { borderColor: hostAccent, boxShadow: `0 8px 0 #1E1B2E, 0 0 0 4px ${hostAccent}` }
                  : undefined
              }
              onMouseEnter={() => onFocusIndex(game.slotIndex)}
              onClick={() => onSelectIndex(game.slotIndex)}
              aria-label={isPlayable ? `${game.title}. Listo para jugar.` : `Ranura ${game.code}. Próximamente.`}
            >
              {isPlayable ? (
                <>
                  <div className="hub-tile__thumb">
                    {game.id === 'impostor' ? (
                      <ImpostorThumbnail />
                    ) : game.id === 'golf' ? (
                      <SolisGolfThumbnail />
                    ) : (
                      <SolisArenaThumbnail />
                    )}
                    <span className="hub-tile__code">{game.code}</span>
                    <span className="hub-tile__badge hub-tile__badge--ready">
                      {game.badgeText}
                    </span>
                  </div>
                  <div className="hub-tile__body">
                    <span className="hub-tile__title">{game.title}</span>
                    <span className="hub-tile__sub">{game.subtitle}</span>
                  </div>
                </>
              ) : (
                <div className="hub-tile__empty-inner">
                  <span className="hub-tile__empty-num">{game.code}</span>
                  <div className="hub-tile__slot-mark" aria-hidden="true" />
                  <span className="hub-tile__empty-label">{game.badgeText}</span>
                </div>
              )}
            </button>
          );
        })}
      </main>

      {/* Aviso discreto inferior (no bloqueante) */}
      <footer className="hub-footer">
        {toast && bounceSeq === toast.seq ? (
          <div className="hub-toast" role="status">
            {toast.text}
          </div>
        ) : (
          <div className="hub-footer__hint">
            <span>Usa la cruceta del móvil de P{hostSlot} para moverte</span>
            <span className="hub-sep">·</span>
            <span>Pulsa <strong>Jugar</strong> o <strong>Enter</strong> para abrir</span>
          </div>
        )}
      </footer>
    </div>
  );
}
