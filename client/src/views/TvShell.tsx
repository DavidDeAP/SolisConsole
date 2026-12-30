import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NetworkInfoResponse, RoomSnapshot } from '@shared/protocol';
import { SoundEngine } from '@/engine/audio/SoundEngine';
import { createConsoleSocket, type TypedSocket } from '@/lib/socket';
import { TvHubGrid } from './hub/TvHubGrid';
import { TvWelcome } from './hub/TvWelcome';
import { TvGameApp } from './tv/TvGameApp';
import { ImpostorTvView } from '@/games/impostor/ImpostorTvView';
import { GolfTvView } from '@/games/golf/GolfTvView';

/**
 * Router principal de la consola en TV:
 * - `welcome`: QR grande + P1–P4. Al conectarse P1 pasa suave (~0.8s) al Menú 3×3.
 * - `hub`: Cuadrícula 3×3 con mini-QR siempre visible para P2–P4.
 * - `game`: Delega en el módulo del juego activo (`activeGameId`).
 */
export function TvShell() {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfoResponse | null>(null);
  const [muted, setMuted] = useState(false);

  const socketRef = useRef<TypedSocket | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const prevCursorRef = useRef<number | null>(null);
  const prevToastSeqRef = useRef<number>(0);
  const prevModeRef = useRef<string>('welcome');
  const autoHubTimerRef = useRef<number | null>(null);

  useEffect(() => {
    soundRef.current = new SoundEngine();
    return () => {
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfoResponse | null) => {
        if (data) setNetworkInfo(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const socket = createConsoleSocket();
    socketRef.current = socket;

    const registerHost = () => {
      const savedCode = window.sessionStorage.getItem('solis:roomCode') ?? undefined;
      socket.emit('host:create', savedCode ? { preferredCode: savedCode } : undefined, (res) => {
        if (res.ok && res.data) {
          setRoom(res.data);
          window.sessionStorage.setItem('solis:roomCode', res.data.code);
        }
      });
    };

    socket.on('connect', registerHost);

    socket.on('room:state', (nextRoom) => {
      // Sonido al moverse en la cuadrícula 3×3
      if (nextRoom.mode === 'hub') {
        if (prevModeRef.current === 'welcome') {
          soundRef.current?.playLaunch();
        } else if (prevCursorRef.current !== null && prevCursorRef.current !== nextRoom.hubCursorIndex) {
          soundRef.current?.playNav();
        }
        prevCursorRef.current = nextRoom.hubCursorIndex;

        if (nextRoom.hubToast && nextRoom.hubToast.seq !== prevToastSeqRef.current) {
          prevToastSeqRef.current = nextRoom.hubToast.seq;
          soundRef.current?.playLocked();
        }
      } else if (nextRoom.mode === 'game' && prevModeRef.current === 'hub') {
        soundRef.current?.playLaunch();
      }
      prevModeRef.current = nextRoom.mode;

      // Transición automática suave (~0.8s) desde la bienvenida QR al Menú 3×3 al entrar P1
      const hasHuman = Object.values(nextRoom.slots).some((s) => s && !s.isBot);
      if (nextRoom.mode === 'welcome' && hasHuman && autoHubTimerRef.current === null) {
        soundRef.current?.playLaunch();
        autoHubTimerRef.current = window.setTimeout(() => {
          autoHubTimerRef.current = null;
          socket.emit('hub:enter');
        }, 820);
      }

      setRoom(nextRoom);
    });

    return () => {
      if (autoHubTimerRef.current !== null) {
        window.clearTimeout(autoHubTimerRef.current);
        autoHubTimerRef.current = null;
      }
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  const handleToggleMute = useCallback(() => {
    if (!soundRef.current) return;
    setMuted(soundRef.current.toggleMute());
  }, []);

  const handleEnterHub = useCallback(() => {
    soundRef.current?.unlock();
    socketRef.current?.emit('hub:enter');
  }, []);

  const handleSelectIndex = useCallback((index: number) => {
    soundRef.current?.unlock();
    socketRef.current?.emit('hub:select', { index });
  }, []);

  const handleFocusIndex = useCallback((index: number) => {
    socketRef.current?.emit('hub:navigate', { index });
  }, []);

  const handleReturnToHub = useCallback(() => {
    soundRef.current?.playNav();
    socketRef.current?.emit('game:return_to_hub');
  }, []);

  // Atajos cómodos de teclado en la TV cuando está en Hub 3×3
  useEffect(() => {
    if (!room || room.mode !== 'hub') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowUp' || e.code === 'KeyW') socketRef.current?.emit('hub:navigate', { direction: 'up' });
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') socketRef.current?.emit('hub:navigate', { direction: 'down' });
      else if (e.code === 'ArrowLeft' || e.code === 'KeyA') socketRef.current?.emit('hub:navigate', { direction: 'left' });
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') socketRef.current?.emit('hub:navigate', { direction: 'right' });
      else if (e.code === 'Enter') socketRef.current?.emit('hub:select');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room]);

  const { joinUrl, displayUrl } = useMemo(() => {
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
    const base = isLocalhost && networkInfo?.lanUrls?.[0] ? networkInfo.lanUrls[0] : currentOrigin;
    const code = room?.code ?? '';
    const full = code ? `${base}/play?room=${code}` : base;
    return { joinUrl: full, displayUrl: full.replace(/^https?:\/\//, '') };
  }, [networkInfo, room?.code]);

  if (!room || room.mode === 'welcome') {
    return (
      <TvWelcome
        roomCode={room?.code ?? ''}
        joinUrl={joinUrl}
        displayUrl={displayUrl}
        slots={room?.slots ?? {}}
        muted={muted}
        onToggleMute={handleToggleMute}
        onEnterHub={handleEnterHub}
      />
    );
  }

  if (room.mode === 'game' && room.activeGameId === 'golf' && socketRef.current) {
    return (
      <GolfTvView
        room={room}
        socket={socketRef.current}
        sound={soundRef.current}
        joinUrl={joinUrl}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReturnToHub={handleReturnToHub}
      />
    );
  }

  if (room.mode === 'game' && room.activeGameId === 'impostor' && socketRef.current) {
    return (
      <ImpostorTvView
        room={room}
        socket={socketRef.current}
        sound={soundRef.current}
        joinUrl={joinUrl}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReturnToHub={handleReturnToHub}
      />
    );
  }

  if (room.mode === 'game' && room.activeGameId === 'brawler' && socketRef.current) {
    return (
      <TvGameApp
        room={room}
        socket={socketRef.current}
        sound={soundRef.current}
        joinUrl={joinUrl}
        displayUrl={displayUrl}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReturnToHub={handleReturnToHub}
      />
    );
  }

  return (
    <TvHubGrid
      roomCode={room.code}
      joinUrl={joinUrl}
      slots={room.slots}
      hostSlot={room.hostSlot}
      cursorIndex={room.hubCursorIndex}
      toast={room.hubToast}
      muted={muted}
      onToggleMute={handleToggleMute}
      onSelectIndex={handleSelectIndex}
      onFocusIndex={handleFocusIndex}
    />
  );
}
