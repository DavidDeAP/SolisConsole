import type { FighterStats, PlayerSlot } from '@shared/game/types';
import { WEAPONS } from '@shared/game/weapons';
import { CrownIcon, PlayerAvatar } from '@/engine/controller/GameIcons';

interface TvVictoryProps {
  winnerSlot: PlayerSlot | null;
  mapName?: string;
  summary: FighterStats[];
  onRematch: () => void;
  onToLobby: () => void;
  onReturnToHub: () => void;
}

export function TvVictory({ winnerSlot, mapName, summary, onRematch, onToLobby, onReturnToHub }: TvVictoryProps) {
  const winner = summary.find((s) => s.slot === winnerSlot) ?? summary[0] ?? null;

  return (
    <div className="victory-backdrop" role="dialog" aria-label="Resultados de la ronda">
      <div className="victory-card">
        <div className="victory-head">
          <div className="victory-winner">
            {winner ? (
              <div style={{ position: 'relative' }}>
                <div style={{ position: 'absolute', top: -22, left: '50%', transform: 'translateX(-50%)' }}>
                  <CrownIcon size={34} />
                </div>
                <PlayerAvatar slot={winner.slot} size={76} isBot={winner.isBot} />
              </div>
            ) : null}
            <div>
              <h2 className="victory-title">
                {winner ? `¡${winner.name} gana!` : 'Empate en la arena'}
              </h2>
              <p className="victory-sub">
                {mapName ? `${mapName} · ` : ''}Fin de la ronda · Estadísticas
              </p>
            </div>
          </div>
        </div>

        <table className="summary-table">
          <thead>
            <tr>
              <th>Puesto</th>
              <th>Jugador</th>
              <th>KO</th>
              <th>Daño</th>
              <th>Cajas</th>
              <th>Armas</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((row) => (
              <tr
                key={row.slot}
                className={`summary-row ${row.placement === 1 ? 'summary-row--winner' : ''}`}
              >
                <td className="mono">#{row.placement}</td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className="slot-card__dot"
                      style={{ background: row.color }}
                    />
                    <span>P{row.slot} · {row.name}</span>
                  </span>
                </td>
                <td className="mono">{row.kills}</td>
                <td className="mono">{row.damageDealt}</td>
                <td className="mono">{row.cratesBroken}</td>
                <td style={{ fontSize: 13 }}>
                  {row.weaponsUsed.map((w) => WEAPONS[w].shortName).join(', ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="victory-actions">
          <button type="button" className="arcade-btn" onClick={onReturnToHub}>
            ← Volver al Menú
          </button>
          <button type="button" className="arcade-btn arcade-btn--gold" onClick={onToLobby}>
            Lobby
          </button>
          <button type="button" className="arcade-btn arcade-btn--go" onClick={onRematch}>
            Otra ronda
          </button>
        </div>
      </div>
    </div>
  );
}
