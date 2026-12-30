import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  GOLF_MAX_PLAYERS,
  getGolfModifierDef,
  getWindLabel,
  type GolfModifierId,
  type GolfSnapshot,
  type RoomSnapshot,
} from '@shared/protocol';
import type { SoundEngine } from '@/engine/audio/SoundEngine';
import { CrownIcon } from '@/engine/controller/GameIcons';
import { GolfCanvasView } from './GolfCanvasView';
import { GolfModifierIcon } from './GolfModifierIcon';

function scoreCellClass(strokes: number | undefined, par: number | undefined): string {
  if (strokes === undefined || par === undefined) return 'score-cell--par';
  if (strokes === 1) return 'score-cell--ace';
  if (strokes < par) return 'score-cell--birdie';
  if (strokes === par) return 'score-cell--par';
  return 'score-cell--bogey';
}

function formatDiffToPar(diff: number): string {
  if (diff === 0) return 'E';
  return diff > 0 ? `+${diff}` : `${diff}`;
}

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, i) => {
  const colors = ['#FF4D3D', '#2979FF', '#FFB300', '#00C853', '#FFE066', '#FFFDF7'];
  return {
    id: i,
    left: `${(i * 4.3 + (i % 3) * 1.4) % 98}%`,
    color: colors[i % colors.length],
    delay: `${(i % 8) * 0.24}s`,
    duration: `${3.2 + (i % 5) * 0.45}s`,
    rotate: `${(i * 47) % 360}deg`,
    shape: i % 3 === 0 ? 'circle' : i % 3 === 1 ? 'diamond' : 'rect',
  };
});

interface GolfTvViewProps {
  room: RoomSnapshot;
  socket: import('@/lib/socket').TypedSocket;
  sound: SoundEngine | null;
  joinUrl: string;
  muted: boolean;
  onToggleMute: () => void;
  onReturnToHub: () => void;
}

export function GolfTvView({
  room,
  socket,
  sound,
  joinUrl,
  muted,
  onToggleMute,
  onReturnToHub,
}: GolfTvViewProps) {
  const [snap, setSnap] = useState<GolfSnapshot | null>(null);
  const [qrSvg, setQrSvg] = useState('');
  const [turnBanner, setTurnBanner] = useState<{ name: string; color: string; seq: number } | null>(null);
  const [modBanner, setModBanner] = useState<{ name: string; desc: string; accent: string; seq: number } | null>(null);
  const [rouletteDisplayId, setRouletteDisplayId] = useState<GolfModifierId>('extra_turn');
  const lastModSeqRef = useRef(0);
  const lastRouletteTickRef = useRef(-1);
  const rouletteWonRef = useRef(false);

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
    let lastTurn: number | null = null;
    let bannerTimer: number | null = null;
    let modTimer: number | null = null;
    let seq = 0;

    const onSnap = (next: GolfSnapshot) => {
      if (
        next.phase === 'playing' &&
        next.currentTurnSlot !== null &&
        next.currentTurnSlot !== lastTurn
      ) {
        lastTurn = next.currentTurnSlot;
        const b = next.balls.find((x) => x.slot === next.currentTurnSlot);
        if (b) {
          seq += 1;
          setTurnBanner({ name: b.name, color: b.color, seq });
          sound?.playGolfTurn();
          if (bannerTimer) window.clearTimeout(bannerTimer);
          bannerTimer = window.setTimeout(() => setTurnBanner(null), 1350);
        }
      }

      if (next.lastModifierBanner && next.lastModifierBanner.seq !== lastModSeqRef.current) {
        lastModSeqRef.current = next.lastModifierBanner.seq;
        setModBanner(next.lastModifierBanner);
        if (modTimer) window.clearTimeout(modTimer);
        modTimer = window.setTimeout(() => setModBanner(null), 2600);
      }

      setSnap(next);
    };

    socket.on('golf:snapshot', onSnap);
    socket.emit('golf:request_state');
    return () => {
      if (bannerTimer) window.clearTimeout(bannerTimer);
      if (modTimer) window.clearTimeout(modTimer);
      socket.off('golf:snapshot', onSnap);
    };
  }, [socket, sound]);

  // Animación local desacelerada de la Ruleta en la TV (~2.4 s) con ticks Web Audio API
  useEffect(() => {
    const r = snap?.roulette;
    if (!r || snap?.phase !== 'roulette') {
      lastRouletteTickRef.current = -1;
      rouletteWonRef.current = false;
      return;
    }
    const progress = Math.min(1, r.elapsed / Math.max(0.1, r.duration));
    const eased = 1 - Math.pow(1 - progress, 3);
    const totalSteps = 18;
    const step = Math.floor(eased * totalSteps);

    if (progress >= 0.92) {
      setRouletteDisplayId(r.chosenId);
      if (!rouletteWonRef.current) {
        rouletteWonRef.current = true;
        sound?.playGolfRouletteWin();
      }
    } else if (step !== lastRouletteTickRef.current) {
      lastRouletteTickRef.current = step;
      const cand = r.candidates[step % Math.max(1, r.candidates.length)] ?? r.chosenId;
      setRouletteDisplayId(cand);
      sound?.playGolfRouletteTick(progress);
    }
  }, [snap?.phase, snap?.roulette, sound]);

  const sendHost = (action: import('@shared/protocol').GolfHostAction) => {
    socket.emit('golf:host_action', action);
  };

  const balls = snap?.balls ?? [];
  const currentBall = balls.find((b) => b.slot === snap?.currentTurnSlot) ?? null;
  const totalInRoom = Object.keys(room.slots).length;

  // Siguientes 2 turnos en cola compacta
  const upcomingBalls = (() => {
    if (!snap || balls.length <= 1 || snap.currentTurnSlot === null) return [];
    const curIdx = balls.findIndex((b) => b.slot === snap.currentTurnSlot);
    if (curIdx === -1) return [];
    const out: typeof balls = [];
    for (let i = 1; i < balls.length && out.length < 2; i += 1) {
      const cand = balls[(curIdx + i) % balls.length];
      if (!cand.sunk && !cand.maxedOut) out.push(cand);
    }
    return out;
  })();

  // FASE A — Lobby
  if (!snap || snap.phase === 'lobby') {
    return (
      <div className="golf-lobby-screen">
        <header className="imp-tv-topbar">
          <div className="imp-tv-brand">
            <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
              ← Menú
            </button>
            <div>
              <h1 className="imp-tv-title">Solis Golf</h1>
              <span className="imp-tv-sub">
                Minigolf PvP · {balls.length}/{GOLF_MAX_PLAYERS} jugadores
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

        <main className="golf-lobby-body">
          <div className="golf-players-grid">
            {Array.from({ length: GOLF_MAX_PLAYERS }, (_, i) => {
              const b = balls[i];
              if (!b) {
                return (
                  <div key={`empty-${i}`} className="golf-player-slot golf-player-slot--empty">
                    <span className="mono">#{i + 1} LIBRE</span>
                  </div>
                );
              }
              return (
                <div key={b.slot} className="golf-player-slot">
                  <span className="golf-ball-badge" style={{ backgroundColor: b.color }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="golf-player-slot__name">{b.name}</div>
                    <span className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
                      {b.isBot ? 'BOT IA' : `P${b.slot}`}
                    </span>
                  </div>
                  {b.isBot ? (
                    <button
                      type="button"
                      className="slot-card__remove"
                      style={{ position: 'static' }}
                      onClick={() => sendHost({ action: 'remove_bot', slot: b.slot })}
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="slots-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`arcade-btn arcade-btn--sm ${snap?.matchLength === 5 || !snap ? 'arcade-btn--gold' : ''}`}
                onClick={() => sendHost({ action: 'set_length', matchLength: 5 })}
              >
                5 Hoyos (Rápida)
              </button>
              <button
                type="button"
                className={`arcade-btn arcade-btn--sm ${snap?.matchLength === 9 ? 'arcade-btn--gold' : ''}`}
                onClick={() => sendHost({ action: 'set_length', matchLength: 9 })}
              >
                9 Hoyos (Torneo)
              </button>
              <button
                type="button"
                className={`arcade-btn arcade-btn--sm ${snap?.mysteryBoxesEnabled !== false ? 'arcade-btn--purple' : ''}`}
                onClick={() =>
                  sendHost({
                    action: 'set_mystery_boxes',
                    enabled: snap?.mysteryBoxesEnabled === false,
                  })
                }
              >
                {snap?.mysteryBoxesEnabled !== false
                  ? 'Cajas Misteriosas: FIESTA (ON)'
                  : 'Cajas Misteriosas: CLÁSICO (OFF)'}
              </button>
              {snap?.lobbyNotice ? (
                <span className="mono" style={{ fontSize: 12, color: '#704900', background: '#FFE58F', padding: '4px 10px', borderRadius: 999, border: '2px solid var(--ink)' }}>
                  {snap.lobbyNotice}
                </span>
              ) : null}
              {totalInRoom > GOLF_MAX_PLAYERS ? (
                <span className="mono" style={{ fontSize: 11 }}>
                  ({totalInRoom} en sala: juegan los 8 primeros)
                </span>
              ) : null}
            </div>

            <div className="slots-footer__btns">
              <button
                type="button"
                className="arcade-btn arcade-btn--blue"
                disabled={balls.length >= GOLF_MAX_PLAYERS}
                onClick={() => sendHost({ action: 'add_bot' })}
              >
                + Bot IA
              </button>
              <button
                type="button"
                className="arcade-btn arcade-btn--go"
                disabled={balls.length < 1}
                onClick={() => sendHost({ action: 'start' })}
              >
                Empezar partida
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // FASE B/C — Juego activo y fin de hoyo
  const diffClass =
    snap.holeDef.difficulty === 'Difícil'
      ? 'golf-diff--hard'
      : snap.holeDef.difficulty === 'Medio'
        ? 'golf-diff--med'
        : 'golf-diff--easy';

  return (
    <div className="golf-play-screen">
      <GolfCanvasView snapshot={snap} sound={sound} />

      <div className="golf-hud-top">
        <div className="tv-hud-pill" style={{ gap: 10 }}>
          <span>Hoyo {snap.holeIndex + 1}/{snap.matchLength} · Par {snap.holeDef.par}</span>
          <span className="mono" style={{ fontSize: 12, color: 'var(--ink-soft)' }}>
            {snap.holeDef.name}
          </span>
          <span className={`golf-diff-badge ${diffClass}`}>
            {snap.holeDef.difficulty.toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {currentBall ? (
            <div className="tv-hud-pill" style={{ background: '#FFE066' }}>
              <span className="golf-ball-badge" style={{ backgroundColor: currentBall.color, width: 14, height: 14 }} />
              <span>{currentBall.name}</span>
              <span className="mono" style={{ fontSize: 12 }}>
                {currentBall.strokesThisHole}/10
              </span>
            </div>
          ) : null}

          {upcomingBalls.length > 0 ? (
            <div className="golf-next-queue">
              <span className="mono" style={{ fontSize: 10, opacity: 0.7 }}>SIG.</span>
              {upcomingBalls.map((b) => (
                <span
                  key={b.slot}
                  className="golf-ball-badge"
                  style={{ backgroundColor: b.color, width: 16, height: 16 }}
                  title={b.name}
                />
              ))}
            </div>
          ) : null}

          <button type="button" className="tv-hud-pill" onClick={onToggleMute}>
            {muted ? 'SILENCIO' : 'SONIDO ON'}
          </button>
        </div>
      </div>

      {turnBanner && snap.phase === 'playing' ? (
        <div key={turnBanner.seq} className="golf-turn-toast-wrap">
          <div className="golf-turn-toast" style={{ backgroundColor: turnBanner.color }}>
            TURNO DE {turnBanner.name.toUpperCase()}
          </div>
        </div>
      ) : null}

      {/* Banner breve cuando se aplica un modificador */}
      {modBanner && snap.phase === 'playing' ? (
        <div key={`mod-${modBanner.seq}`} className="golf-mod-toast-wrap">
          <div className="golf-mod-toast" style={{ borderColor: '#1E1B2E', background: modBanner.accent }}>
            <strong>{modBanner.name}</strong>
            <span>{modBanner.desc}</span>
          </div>
        </div>
      ) : null}

      {/* Chips compactos de modificadores globales y brújula de viento */}
      {(snap.activeModifiers?.globals?.length > 0 || snap.activeModifiers?.windDir) &&
      (snap.phase === 'playing' || snap.phase === 'target_select') ? (
        <div className="golf-active-mods-bar">
          {snap.activeModifiers.windDir ? (
            <div className="golf-wind-compass">
              <span
                className="golf-wind-arrow"
                style={{
                  transform: `rotate(${
                    snap.activeModifiers.windDir === 'E'
                      ? 0
                      : snap.activeModifiers.windDir === 'S'
                        ? 90
                        : snap.activeModifiers.windDir === 'W'
                          ? 180
                          : -90
                  }deg)`,
                }}
              >
                →
              </span>
              <span className="mono">VIENTO {getWindLabel(snap.activeModifiers.windDir)}</span>
            </div>
          ) : null}
          {snap.activeModifiers.globals.map((g) => (
            <div key={g.id} className="golf-mod-chip" style={{ backgroundColor: g.accent }}>
              <GolfModifierIcon id={g.id} size={20} />
              <span>{g.name}</span>
              <span className="mono golf-mod-turns">{g.turnsLeft}T</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Animación de Ruleta en la TV (~2.4 s) */}
      {snap.phase === 'roulette' && snap.roulette ? (() => {
        const def = getGolfModifierDef(rouletteDisplayId);
        const landed = snap.roulette.elapsed / snap.roulette.duration >= 0.92;
        return (
          <div className="golf-overlay-backdrop" role="dialog" aria-label="Ruleta de Caja Misteriosa">
            <div className={`golf-roulette-card ${landed ? 'golf-roulette-card--landed' : ''}`}>
              <div className="golf-roulette-top">
                <GolfModifierIcon id="mystery" size={32} />
                <div>
                  <span className="mono golf-roulette-kicker">CAJA MISTERIOSA · {snap.roulette.pickerName.toUpperCase()}</span>
                  <h2 className="golf-roulette-title">
                    {landed ? '¡MODIFICADOR ELEGIDO!' : 'GIRANDO RULETA…'}
                  </h2>
                </div>
              </div>

              <div
                className="golf-roulette-reel"
                style={{ borderColor: '#1E1B2E', backgroundColor: `${def.accent}1F` }}
              >
                <div className="golf-roulette-icon-box" style={{ backgroundColor: def.accent }}>
                  <GolfModifierIcon id={def.id} size={56} />
                </div>
                <div className="golf-roulette-copy">
                  <span className="mono golf-roulette-badge" style={{ backgroundColor: def.accent }}>
                    {def.badgeText}
                  </span>
                  <strong className="golf-roulette-name">
                    {def.id === 'wind' && landed && snap.roulette.windDir
                      ? `Vendaval ${getWindLabel(snap.roulette.windDir)}`
                      : def.name}
                  </strong>
                  <p className="golf-roulette-desc">{def.shortDesc}</p>
                </div>
              </div>

              <div className="golf-progress-track">
                <div
                  className="golf-progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round((snap.roulette.elapsed / snap.roulette.duration) * 100))}%`,
                    backgroundColor: '#7E57C2',
                  }}
                />
              </div>
            </div>
          </div>
        );
      })() : null}

      {/* Fase de selección de víctima en móvil */}
      {snap.phase === 'target_select' && snap.targetSelect ? (
        <div className="golf-overlay-backdrop" role="dialog" aria-label="Selección de objetivo">
          <div className="golf-target-tv-card">
            <div className="golf-roulette-icon-box" style={{ backgroundColor: snap.targetSelect.pickerColor }}>
              <GolfModifierIcon id={snap.targetSelect.modifierId} size={48} />
            </div>
            <h2 className="golf-target-tv-title">
              {snap.targetSelect.pickerName} está eligiendo víctima…
            </h2>
            <p className="golf-scorecard-sub">
              <strong>{snap.targetSelect.modifierName}</strong> · Mira tu móvil para elegir
            </p>
            <div className="golf-target-countdown mono">
              {Math.ceil(snap.targetSelect.remainingSec)}s
            </div>
            <div className="golf-progress-track">
              <div
                className="golf-progress-fill"
                style={{
                  width: `${Math.round((snap.targetSelect.remainingSec / snap.targetSelect.totalSec) * 100)}%`,
                  backgroundColor: '#FF4D3D',
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {snap.phase === 'hole_end' ? (
        <div className="golf-overlay-backdrop" role="dialog" aria-label="Tarjeta de puntuación">
          <div className="golf-scorecard">
            <div className="golf-scorecard-head">
              <div>
                <h2 className="golf-scorecard-title">
                  Clasificación · Tras Hoyo {snap.holeIndex + 1}/{snap.matchLength}
                </h2>
                <p className="golf-scorecard-sub">
                  {snap.holeDef.name} (Par {snap.holeDef.par}) · Siguiente hoyo automáticamente…
                </p>
              </div>
              <div className="golf-score-legend">
                <span className="score-chip score-cell--ace">1</span>
                <span className="score-chip score-cell--birdie">−1</span>
                <span className="score-chip score-cell--par">PAR</span>
                <span className="score-chip score-cell--bogey">+1</span>
              </div>
            </div>

            <div className="golf-scorecard-table-wrap">
              <table className="golf-score-table">
                <thead>
                  <tr>
                    <th className="col-rank">#</th>
                    <th className="col-player">Jugador</th>
                    {snap.holeParsPlayed.map((par, idx) => (
                      <th key={`h-${idx}`} className="col-hole">
                        <span>H{idx + 1}</span>
                        <small>P{par}</small>
                      </th>
                    ))}
                    <th className="col-total">TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {[...balls]
                    .sort((a, b) => a.totalStrokes - b.totalStrokes || a.slot - b.slot)
                    .map((b, rankIdx) => {
                      const playedPar = snap.holeParsPlayed.reduce((acc, p) => acc + p, 0);
                      const diff = b.totalStrokes - playedPar;
                      return (
                        <tr
                          key={b.slot}
                          className={rankIdx === 0 ? 'golf-score-row--lead' : undefined}
                        >
                          <td className="col-rank mono">#{rankIdx + 1}</td>
                          <td className="col-player">
                            <span className="golf-row-player">
                              <span className="golf-row-dot" style={{ backgroundColor: b.color }} />
                              <span className="golf-row-name">{b.name}</span>
                              {b.isBot ? <span className="golf-bot-tag">BOT</span> : null}
                            </span>
                          </td>
                          {snap.holeParsPlayed.map((par, idx) => {
                            const s = b.scoresByHole[idx];
                            return (
                              <td key={`s-${b.slot}-${idx}`} className="col-hole">
                                <span className={`score-cell ${scoreCellClass(s, par)}`}>
                                  {s ?? '—'}
                                </span>
                              </td>
                            );
                          })}
                          <td className="col-total">
                            <span className="golf-total-num mono">{b.totalStrokes}</span>
                            <small className="golf-total-diff mono">{formatDiffToPar(diff)}</small>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <div className="golf-progress-track" aria-label="Progreso hacia el siguiente hoyo">
              <div
                className="golf-progress-fill"
                style={{ width: `${Math.round(snap.holeEndProgress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {snap.phase === 'finished' && snap.results ? (
        <div className="golf-overlay-backdrop golf-podium-backdrop" role="dialog" aria-label="Podio final Solis Golf">
          <div className="golf-confetti-layer" aria-hidden="true">
            {CONFETTI_PIECES.map((p) => (
              <span
                key={p.id}
                className={`golf-confetti golf-confetti--${p.shape}`}
                style={{
                  left: p.left,
                  backgroundColor: p.color,
                  animationDelay: p.delay,
                  animationDuration: p.duration,
                  transform: `rotate(${p.rotate})`,
                }}
              />
            ))}
          </div>

          <div className="golf-podium-card">
            <div className="golf-podium-header">
              <div className="victory-winner">
                <CrownIcon size={40} />
                <div>
                  <h2 className="victory-title">¡{snap.results[0]?.name} gana Solis Golf!</h2>
                  <p className="victory-sub">
                    Podio final · {snap.matchLength} hoyos · Par {snap.parTotal}
                  </p>
                </div>
              </div>
              <div className="golf-podium-actions-top">
                <button type="button" className="arcade-btn arcade-btn--sm" onClick={onReturnToHub}>
                  ← Volver al Menú
                </button>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--gold arcade-btn--sm"
                  onClick={() => sendHost({ action: 'back_to_lobby' })}
                >
                  Cambiar opciones
                </button>
                <button
                  type="button"
                  className="arcade-btn arcade-btn--go arcade-btn--sm"
                  onClick={() => sendHost({ action: 'rematch' })}
                >
                  Otra partida
                </button>
              </div>
            </div>

            {/* Podio visual 2º | 1º | 3º */}
            <div className="golf-podium-stage">
              {[1, 0, 2].map((posIdx) => {
                const r = snap.results?.[posIdx];
                if (!r) return null;
                const tier = posIdx === 0 ? 'first' : posIdx === 1 ? 'second' : 'third';
                return (
                  <div key={r.slot} className={`golf-pedestal golf-pedestal--${tier}`}>
                    <div className="golf-pedestal-ball" style={{ backgroundColor: r.color }}>
                      {posIdx === 0 ? (
                        <span className="golf-pedestal-crown">
                          <CrownIcon size={24} />
                        </span>
                      ) : null}
                      <span className="golf-pedestal-rank mono">{r.placement}º</span>
                    </div>
                    <div className="golf-pedestal-name">
                      {r.name}
                      {r.isBot ? <span className="golf-bot-tag">BOT</span> : null}
                    </div>
                    <div className="golf-pedestal-score mono">
                      {r.totalStrokes} golpes · {formatDiffToPar(r.diffToPar)}
                    </div>
                    <div className="golf-pedestal-block">
                      <span className="mono">{r.placement}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Premios de mejores jugadas */}
            {snap.awards && snap.awards.length > 0 ? (
              <div className="golf-awards-row">
                {snap.awards.map((award) => (
                  <div key={award.title} className="golf-award-card">
                    <span className="golf-award-dot" style={{ backgroundColor: award.color }} />
                    <div className="golf-award-text">
                      <span className="golf-award-title mono">{award.title}</span>
                      <strong className="golf-award-player">
                        {award.playerName} <small className="mono">({award.valueLabel})</small>
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Resumen compacto del resto de posiciones si hay más de 3 jugadores */}
            {snap.results.length > 3 ? (
              <div className="golf-rest-standings">
                {snap.results.slice(3).map((r) => (
                  <div key={r.slot} className="golf-rest-pill">
                    <span className="mono">#{r.placement}</span>
                    <span className="golf-row-dot" style={{ backgroundColor: r.color }} />
                    <span>{r.name}</span>
                    {r.isBot ? <span className="golf-bot-tag">BOT</span> : null}
                    <strong className="mono">{r.totalStrokes}</strong>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
