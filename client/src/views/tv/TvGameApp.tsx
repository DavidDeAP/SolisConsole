import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArenaSnapshot, CameraConfig, PlayerSlot, RoomSnapshot } from '@shared/protocol';
import type { SoundEngine } from '@/engine/audio/SoundEngine';
import type { ArenaRenderer } from '@/engine/renderer/IRenderer';
import { TopDown2DRenderer } from '@/engine/renderer/TopDown2DRenderer';
import type { TypedSocket } from '@/lib/socket';
import { TvHudOverlay, type KillFeedItem } from './TvHudOverlay';
import { TvLobby } from './TvLobby';
import { TvVictory } from './TvVictory';

const SHARED_CAMERA: CameraConfig = { mode: 'shared-topdown' };

interface TvGameAppProps {
  room: RoomSnapshot;
  socket: TypedSocket;
  sound: SoundEngine | null;
  joinUrl: string;
  displayUrl: string;
  muted: boolean;
  onToggleMute: () => void;
  onReturnToHub: () => void;
}

export function TvGameApp({
  room,
  socket,
  sound,
  joinUrl,
  displayUrl,
  muted,
  onToggleMute,
  onReturnToHub,
}: TvGameAppProps) {
  const [arenaSnap, setArenaSnap] = useState<ArenaSnapshot | null>(null);
  const [killFeed, setKillFeed] = useState<KillFeedItem[]>([]);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);
  const killIdRef = useRef(1);
  const victoryPlayedRef = useRef(false);

  // Montar renderer agnóstico (intercambiable por futuro SplitScreen3DRenderer)
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const renderer: ArenaRenderer = new TopDown2DRenderer();
    renderer.mount(host);
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    window.addEventListener('resize', onResize, { passive: true });

    let rafId = 0;
    const loop = (now: number) => {
      renderer.render(SHARED_CAMERA, now);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('resize', onResize);
      window.cancelAnimationFrame(rafId);
      renderer.destroy();
      rendererRef.current = null;
    };
  }, []);

  // Limpiar feed al reiniciar o volver al lobby
  useEffect(() => {
    if (room.phase === 'lobby') {
      setArenaSnap(null);
      setKillFeed([]);
      victoryPlayedRef.current = false;
    } else if (room.phase === 'countdown') {
      setKillFeed([]);
      victoryPlayedRef.current = false;
    }
  }, [room.phase]);

  // Escuchar snapshots autoritativos de la arena
  useEffect(() => {
    const onArena = (snap: ArenaSnapshot) => {
      rendererRef.current?.pushSnapshot(snap);
      if (snap.events.length > 0) {
        rendererRef.current?.handleEvents(snap.events);
        sound?.handleEvents(snap.events);

        const elims = snap.events.filter((ev) => ev.type === 'elimination');
        if (elims.length > 0) {
          setKillFeed((prev) => {
            const added = elims.map((ev) => ({
              id: killIdRef.current++,
              text: ev.killerName
                ? `${ev.killerName} eliminó a ${ev.victimName}`
                : `${ev.victimName} cayó en la tormenta`,
              color: ev.killerSlot
                ? snap.fighters.find((f) => f.slot === ev.killerSlot)?.color ?? '#FF4D3D'
                : '#9BE22B',
            }));
            return [...added, ...prev].slice(0, 4);
          });
        }
      }

      if (snap.phase === 'victory' && !victoryPlayedRef.current) {
        victoryPlayedRef.current = true;
        sound?.playVictoryFanfare();
      }

      setArenaSnap(snap);
    };

    socket.on('arena:snapshot', onArena);
    return () => {
      socket.off('arena:snapshot', onArena);
    };
  }, [socket, sound]);

  const handleAddBot = useCallback(() => {
    sound?.unlock();
    socket.emit('lobby:add_bot');
  }, [socket, sound]);

  const handleRemoveBot = useCallback(
    (slot: PlayerSlot) => {
      socket.emit('lobby:remove_bot', { slot });
    },
    [socket],
  );

  const handleStart = useCallback(() => {
    sound?.unlock();
    socket.emit('lobby:start');
  }, [socket, sound]);

  const handleRematch = useCallback(() => {
    sound?.unlock();
    socket.emit('match:rematch');
  }, [socket, sound]);

  const handleToLobby = useCallback(() => {
    socket.emit('match:to_lobby');
  }, [socket]);

  // Atajos cómodos de teclado en la TV
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'b' && room.phase === 'lobby') {
        handleAddBot();
      } else if (e.key === 'Enter' && room.phase === 'lobby' && room.canStart) {
        handleStart();
      } else if (e.key === 'Enter' && room.phase === 'victory') {
        handleRematch();
      } else if (e.key === 'Escape' && (room.phase === 'lobby' || room.phase === 'victory')) {
        onReturnToHub();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room.phase, room.canStart, handleAddBot, handleStart, handleRematch, onReturnToHub]);

  return (
    <div className="arena-root">
      <div
        ref={canvasHostRef}
        className="arena-canvas-host"
        style={{ opacity: room.phase === 'lobby' ? 0 : 1 }}
      />

      {room.phase === 'lobby' ? (
        <TvLobby
          roomCode={room.code}
          joinUrl={joinUrl}
          displayUrl={displayUrl}
          slots={room.slots}
          canStart={room.canStart}
          muted={muted}
          onToggleMute={onToggleMute}
          onAddBot={handleAddBot}
          onRemoveBot={handleRemoveBot}
          onStart={handleStart}
          onReturnToHub={onReturnToHub}
        />
      ) : (
        <TvHudOverlay
          snapshot={arenaSnap}
          killFeed={killFeed}
          muted={muted}
          onToggleMute={onToggleMute}
        />
      )}

      {room.phase === 'victory' && arenaSnap?.roundSummary ? (
        <TvVictory
          winnerSlot={arenaSnap.winnerSlot}
          mapName={arenaSnap.mapName}
          summary={arenaSnap.roundSummary}
          onRematch={handleRematch}
          onToLobby={handleToLobby}
          onReturnToHub={onReturnToHub}
        />
      ) : null}
    </div>
  );
}
