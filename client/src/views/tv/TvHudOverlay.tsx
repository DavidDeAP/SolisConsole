import type { ArenaSnapshot } from '@shared/game/types';
import { PLAYER_COLORS } from '@shared/game/weapons';

export interface KillFeedItem {
  id: number;
  text: string;
  color: string;
}

interface TvHudOverlayProps {
  snapshot: ArenaSnapshot | null;
  killFeed: KillFeedItem[];
  muted: boolean;
  onToggleMute: () => void;
}

export function TvHudOverlay({ snapshot, killFeed, muted, onToggleMute }: TvHudOverlayProps) {
  if (!snapshot) return null;

  const aliveCount = snapshot.fighters.filter((f) => f.alive).length;
  const isCountdown = snapshot.phase === 'countdown';

  return (
    <>
      <div className="tv-hud">
        <div className="tv-hud__top">
          <div style={{ display: 'flex', gap: 10 }}>
            <div className="tv-hud-pill">
              <span>Vivos:</span>
              <span className="mono">{aliveCount}/{snapshot.fighters.length}</span>
            </div>

            <div
              className={`tv-hud-pill ${
                snapshot.storm.active ? 'tv-hud-pill--danger' : 'tv-hud-pill--storm'
              }`}
            >
              {snapshot.storm.active
                ? `Tormenta activa · ${snapshot.storm.dps} DPS`
                : `Gas en ${snapshot.storm.startsInSec}s`}
            </div>
          </div>

          <div className="tv-hud__feed">
            <button
              type="button"
              className="tv-hud-pill"
              onClick={onToggleMute}
              style={{ fontSize: 13 }}
            >
              {muted ? 'Audio OFF' : 'Audio ON'}
            </button>

            {killFeed.map((item) => (
              <div
                key={item.id}
                className="kill-toast"
                style={{ borderLeftWidth: 7, borderLeftColor: item.color }}
              >
                {item.text}
              </div>
            ))}
          </div>
        </div>

        <div className="tv-hud__roster">
          {snapshot.fighters.map((f) => {
            const c = PLAYER_COLORS[f.slot];
            return (
              <div
                key={f.slot}
                className={`roster-chip ${!f.alive ? 'roster-chip--dead' : ''}`}
              >
                <span
                  className="slot-card__dot"
                  style={{ background: c.hex, width: 10, height: 10 }}
                />
                <span>{c.label} {f.name}</span>
                <span className="mono" style={{ fontSize: 11, color: '#6b6580' }}>
                  {f.kills} KO
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {isCountdown ? (
        <div className="countdown-overlay" aria-live="assertive">
          <div className="countdown-stack">
            <div className="map-banner">
              <span className="map-banner__kicker">Mapa seleccionado</span>
              <span className="map-banner__name">{snapshot.mapName}</span>
              <span className="map-banner__tag">{snapshot.mapTagline}</span>
            </div>
            <div key={snapshot.countdownValue} className="countdown-num">
              {snapshot.countdownValue > 0 ? snapshot.countdownValue : '¡PELEA!'}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
