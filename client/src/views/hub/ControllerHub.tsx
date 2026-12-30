import { useEffect, useState } from 'react';
import {
  GAME_SLOTS,
  getSlotByIndex,
  getSlotColor,
  type HubDirection,
  type RoomSnapshot,
} from '@shared/protocol';
import { PlayerAvatar } from '@/engine/controller/GameIcons';

interface ControllerHubProps {
  slot: number;
  playerName: string;
  room: RoomSnapshot;
  onNavigate: (dir: HubDirection) => void;
  onSelect: () => void;
  onUpdateName: (name: string) => void;
}

/**
 * Mando horizontal para navegar la cuadrícula 3×3 del Hub desde el móvil.
 * - P1 (anfitrión): cruceta D-pad + botón grande JUGAR / SELECCIONAR.
 * - P2–P4: tarjeta limpia con su color/avatar, juego señalado en vivo y editor de apodo opcional.
 */
export function ControllerHub({
  slot,
  playerName,
  room,
  onNavigate,
  onSelect,
  onUpdateName,
}: ControllerHubProps) {
  const isHost = slot === room.hostSlot;
  const slotColor = getSlotColor(slot);
  const avatarSlot = ((((slot - 1) % 4) + 1) as 1 | 2 | 3 | 4);
  const focusedSlot = getSlotByIndex(room.hubCursorIndex);
  const isPlayable = focusedSlot.status === 'playable';
  const [draftName, setDraftName] = useState(playerName);

  // Navegación cómoda desde teclado en PC (WASD / Flechas / Enter / Espacio)
  useEffect(() => {
    if (!isHost) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        onNavigate('up');
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        onNavigate('down');
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        onNavigate('left');
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        onNavigate('right');
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isHost, onNavigate, onSelect]);

  if (!isHost) {
    return (
      <div className="pad-lobby">
        <div className="pad-profile-card">
          <PlayerAvatar slot={avatarSlot} size={74} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pad-slot-pill" style={{ background: slotColor }}>
              P{slot} · SALA {room.code}
            </span>
            <h2 style={{ margin: '8px 0 4px', fontSize: 24 }}>{playerName}</h2>
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
              Esperando a que P{room.hostSlot} elija juego…
            </span>
          </div>
        </div>

        <div className="pad-hub-guest-panel">
          <div className="pad-hub-preview">
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
              SEÑALANDO CASILLA {focusedSlot.code}
            </span>
            <strong style={{ fontSize: 22 }}>{focusedSlot.title}</strong>
            {focusedSlot.subtitle ? (
              <span style={{ fontSize: 13, color: 'var(--ink-soft)' }}>{focusedSlot.subtitle}</span>
            ) : null}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="pad-input"
              style={{ flex: 1, height: 42, fontSize: 14 }}
              maxLength={14}
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder="Cambiar apodo"
            />
            <button
              type="button"
              className="arcade-btn arcade-btn--sm arcade-btn--gold"
              onClick={() => onUpdateName(draftName)}
            >
              Guardar
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pad-hub-host">
      {/* Izquierda: cruceta D-pad táctil */}
      <div className="hub-dpad-zone">
        <div className="hub-dpad">
          <button
            type="button"
            className="hub-dpad-btn hub-dpad-btn--up"
            onPointerDown={() => onNavigate('up')}
            aria-label="Arriba"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <path d="M6 15L12 9L18 15" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="hub-dpad-btn hub-dpad-btn--left"
            onPointerDown={() => onNavigate('left')}
            aria-label="Izquierda"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <path d="M15 6L9 12L15 18" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="hub-dpad-center" aria-hidden="true" />
          <button
            type="button"
            className="hub-dpad-btn hub-dpad-btn--right"
            onPointerDown={() => onNavigate('right')}
            aria-label="Derecha"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <path d="M9 6L15 12L9 18" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            className="hub-dpad-btn hub-dpad-btn--down"
            onPointerDown={() => onNavigate('down')}
            aria-label="Abajo"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <path d="M6 9L12 15L18 9" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <span className="joystick-label">Menú</span>
      </div>

      {/* Centro: mini preview de la casilla seleccionada */}
      <div className="pad-hub-center">
        <span className="pad-slot-pill" style={{ background: slotColor }}>
          P{slot} · {room.code}
        </span>

        <div className="pad-hub-mini-grid" aria-hidden="true">
          {GAME_SLOTS.map((g) => (
            <div
              key={g.id}
              className={`pad-hub-mini-cell ${
                g.slotIndex === room.hubCursorIndex ? 'pad-hub-mini-cell--active' : ''
              } ${g.status === 'playable' ? 'pad-hub-mini-cell--playable' : ''}`}
              style={
                g.slotIndex === room.hubCursorIndex
                  ? { backgroundColor: slotColor }
                  : undefined
              }
            />
          ))}
        </div>

        <div className="pad-hub-selected-meta">
          <span className="mono" style={{ fontSize: 11, color: '#e2fbff' }}>
            CASILLA {focusedSlot.code}
          </span>
          <strong style={{ fontSize: 22, color: '#fff', textShadow: '0 2px 0 #1E1B2E' }}>
            {focusedSlot.title}
          </strong>
        </div>
      </div>

      {/* Derecha: botón protagonista JUGAR / SELECCIONAR */}
      <div className="pad-hub-confirm-zone">
        <button
          type="button"
          className={`arcade-btn pad-hub-select-btn ${
            isPlayable ? 'arcade-btn--go' : 'arcade-btn--gold'
          }`}
          onClick={onSelect}
        >
          <span style={{ fontSize: 24 }}>{isPlayable ? 'JUGAR' : 'VER'}</span>
          <span className="mono" style={{ fontSize: 11, opacity: 0.9 }}>
            {isPlayable ? 'ENTRAR AL LOBBY' : 'PRÓXIMAMENTE'}
          </span>
        </button>
      </div>
    </div>
  );
}
