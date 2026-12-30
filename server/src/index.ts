import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import {
  GOLF_HOLES,
  validateGolfHoles,
  type ClientToServerEvents,
  type NetworkInfoResponse,
  type ServerToClientEvents,
} from '../../shared/protocol.js';
import { RoomManager } from './rooms.js';

function resolveProjectRoot(startDir: string): string {
  let current = startDir;
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(current, 'package.json'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir, '../..');
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolveProjectRoot(__dirname);
const CLIENT_DIST_DIR = path.resolve(ROOT_DIR, 'dist/client');
const CLIENT_SRC_DIR = path.resolve(ROOT_DIR, 'client');

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const NODE_ENV = process.env.NODE_ENV ?? 'development';
const IS_PROD =
  NODE_ENV === 'production' ||
  (fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html')) && !process.env.VITE_DEV);

function getLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const candidates: Array<{ url: string; score: number }> = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    const lowerName = name.toLowerCase();
    const isVirtual = /virtual|vbox|vmware|hyper-v|docker|wsl|vethernet|loopback|tailscale|zerotier/.test(lowerName);

    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      let score = 0;
      if (isVirtual || info.address.startsWith('192.168.56.')) score -= 50;
      if (/wi-?fi|wlan|ethernet|en\d/.test(lowerName)) score += 30;
      if (info.address.startsWith('192.168.1.') || info.address.startsWith('192.168.0.')) score += 20;
      else if (info.address.startsWith('192.168.')) score += 10;
      else if (info.address.startsWith('10.')) score += 8;

      candidates.push({ url: `http://${info.address}:${port}`, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return Array.from(new Set(candidates.map((c) => c.url)));
}

const SIM_TICK_HZ = 40;
const SIM_DT = 1 / SIM_TICK_HZ;

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: true, methods: ['GET', 'POST'] },
    transports: ['websocket', 'polling'],
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  const holeIssues = validateGolfHoles();
  if (holeIssues.length > 0) {
    console.warn('[Solis Golf] Avisos de validación de hoyos:', holeIssues);
  } else {
    console.log(`[Solis Golf] ${GOLF_HOLES.length} hoyos validados correctamente (sin solapes).`);
  }

  const rooms = new RoomManager({
    onRoomState: (roomCode, snapshot) => {
      io.to(`room:${roomCode}`).emit('room:state', snapshot);
    },
    onHaptic: (_roomCode, targetSocketId, payload) => {
      io.to(targetSocketId).emit('controller:haptic', payload);
    },
    onImpostorSnapshot: (roomCode, snapshot) => {
      io.to(`room:${roomCode}`).emit('impostor:snapshot', snapshot);
    },
    onImpostorPrivate: (targetSocketId, payload) => {
      io.to(targetSocketId).emit('impostor:private', payload);
    },
    onGolfSnapshot: (roomCode, snapshot) => {
      io.to(`room:${roomCode}`).emit('golf:snapshot', snapshot);
    },
  });

  // Bucle físico autoritativo dedicado de Solis Putt (60 Hz × 6 subpasos)
  let lastGolfTickMs = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.033, Math.max(0.004, (now - lastGolfTickMs) / 1000));
    lastGolfTickMs = now;
    rooms.tickGolf(dt);
  }, 1000 / 60);

  let lastTickMs = performance.now();
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.005, (now - lastTickMs) / 1000));
    lastTickMs = now;

    rooms.tickAll(
      dt,
      (hostSocketId, snapshot) => {
        io.to(hostSocketId).emit('arena:snapshot', snapshot);
      },
      (playerSocketId, hud) => {
        io.to(playerSocketId).emit('controller:hud', hud);
      },
    );
  }, SIM_DT * 1000);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', tickHz: SIM_TICK_HZ, ts: Date.now() });
  });

  app.get('/api/network-info', (req, res) => {
    const forwardedProto = req.headers['x-forwarded-proto'];
    const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : req.protocol;
    const forwardedHost = req.headers['x-forwarded-host'];
    const host =
      typeof forwardedHost === 'string'
        ? forwardedHost.split(',')[0].trim()
        : req.get('host') ?? `localhost:${PORT}`;

    const payload: NetworkInfoResponse = {
      port: PORT,
      origin: `${proto}://${host}`,
      lanUrls: getLanUrls(PORT),
      isHttps: proto === 'https',
      nodeEnv: IS_PROD ? 'production' : 'development',
    };
    res.json(payload);
  });

  io.on('connection', (socket) => {
    socket.on('host:create', (payload, ack) => {
      const snapshot = rooms.createOrClaimHostRoom(socket.id, payload?.preferredCode);
      socket.join(`room:${snapshot.code}`);
      socket.emit('room:state', snapshot);
      ack?.({ ok: true, data: snapshot });
    });

    socket.on('player:join', (payload, ack) => {
      const result = rooms.joinPlayer(socket.id, payload.code, payload.name, payload.clientId);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      socket.join(`room:${result.room.code}`);
      io.to(`room:${result.room.code}`).emit('room:state', result.room);
      const impSnap = rooms.getImpostorSnapshotForSocket(socket.id);
      if (impSnap) socket.emit('impostor:snapshot', impSnap);
      const golfSnap = rooms.getGolfSnapshotForSocket(socket.id);
      if (golfSnap) socket.emit('golf:snapshot', golfSnap);
      ack?.({
        ok: true,
        data: { room: result.room, slot: result.slot, name: result.name },
      });
    });

    socket.on('player:update_name', ({ name }) => {
      const snapshot = rooms.updatePlayerName(socket.id, name);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    // ----- Hub 3×3 -----
    socket.on('hub:enter', () => {
      const snapshot = rooms.enterHub(socket.id);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    socket.on('hub:navigate', (payload) => {
      const snapshot = rooms.navigateHub(socket.id, payload);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    socket.on('hub:select', (payload) => {
      const snapshot = rooms.selectHubSlot(socket.id, payload?.index);
      if (snapshot) {
        io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
        const impSnap = rooms.getImpostorSnapshotForSocket(socket.id);
        if (impSnap) io.to(`room:${snapshot.code}`).emit('impostor:snapshot', impSnap);
        const golfSnap = rooms.getGolfSnapshotForSocket(socket.id);
        if (golfSnap) io.to(`room:${snapshot.code}`).emit('golf:snapshot', golfSnap);
      }
    });

    socket.on('game:return_to_hub', () => {
      const snapshot = rooms.returnToHub(socket.id);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    // ----- El Impostor (casilla 02) -----
    socket.on('impostor:request_state', () => {
      const impSnap = rooms.getImpostorSnapshotForSocket(socket.id);
      if (impSnap) socket.emit('impostor:snapshot', impSnap);
      rooms.emitImpostorPrivateIfNeeded(socket.id);
    });

    socket.on('impostor:seen', () => {
      rooms.markImpostorSeen(socket.id);
    });

    socket.on('impostor:host_action', (payload) => {
      rooms.handleImpostorHostAction(socket.id, payload);
    });

    // ----- Solis Putt (casilla 03) -----
    socket.on('golf:request_state', () => {
      const golfSnap = rooms.getGolfSnapshotForSocket(socket.id);
      if (golfSnap) socket.emit('golf:snapshot', golfSnap);
    });

    socket.on('golf:aim', (payload) => {
      rooms.setGolfAim(socket.id, payload);
    });

    socket.on('golf:map_preview', (payload) => {
      rooms.setGolfMapOverview(socket.id, Boolean(payload?.active));
    });

    socket.on('golf:shoot', (payload) => {
      rooms.golfShoot(socket.id, payload);
    });

    socket.on('golf:select_target', (payload) => {
      if (typeof payload?.targetSlot === 'number') {
        rooms.golfSelectTarget(socket.id, payload.targetSlot);
      }
    });

    socket.on('golf:host_action', (payload) => {
      rooms.handleGolfHostAction(socket.id, payload);
    });

    // ----- Juego Activo -----
    socket.on('lobby:ready', ({ ready }) => {
      const snapshot = rooms.setReady(socket.id, ready);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    socket.on('lobby:add_bot', (ack) => {
      const result = rooms.addBot(socket.id);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(`room:${result.room.code}`).emit('room:state', result.room);
      ack?.({ ok: true, data: result.room });
    });

    socket.on('lobby:remove_bot', (payload) => {
      const snapshot = rooms.removeBot(socket.id, payload?.slot);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    socket.on('lobby:start', (ack) => {
      const result = rooms.startMatch(socket.id);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(`room:${result.room.code}`).emit('room:state', result.room);
      ack?.({ ok: true, data: result.room });
    });

    socket.on('match:rematch', (ack) => {
      const result = rooms.rematch(socket.id);
      if (!result.ok) {
        ack?.({ ok: false, error: result.error });
        return;
      }
      io.to(`room:${result.room.code}`).emit('room:state', result.room);
      ack?.({ ok: true, data: result.room });
    });

    socket.on('match:to_lobby', () => {
      const snapshot = rooms.returnToGameLobby(socket.id);
      if (snapshot) io.to(`room:${snapshot.code}`).emit('room:state', snapshot);
    });

    socket.on('match:input', (payload) => {
      rooms.setPlayerInput(socket.id, payload);
    });

    socket.on('match:action', (payload) => {
      rooms.performPlayerAction(socket.id, payload);
    });

    socket.on('ping:check', (clientTs) => {
      socket.emit('ping:pong', clientTs);
    });

    socket.on('disconnect', () => {
      const result = rooms.leaveSocket(socket.id);
      if (!result || !result.snapshot) return;
      io.to(`room:${result.roomCode}`).emit('room:state', result.snapshot);
    });
  });

  if (IS_PROD && fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html'))) {
    app.use(express.static(CLIENT_DIST_DIR));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(ROOT_DIR, 'vite.config.ts'),
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'custom',
    });

    app.use(vite.middlewares);

    app.get('/{*splat}', async (req, res, next) => {
      try {
        const templatePath = path.join(CLIENT_SRC_DIR, 'index.html');
        const rawTemplate = fs.readFileSync(templatePath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, rawTemplate);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const lanUrls = getLanUrls(PORT);
    console.log('');
    console.log('  Solis Console — Hub 3×3 + Arena PvP (5 mapas)');
    console.log('  ---------------------------------------------');
    console.log(`  Modo:    ${IS_PROD ? 'producción' : 'desarrollo (Vite middleware)'}`);
    console.log(`  Tick:    ${SIM_TICK_HZ} Hz autoritativo`);
    console.log(`  Local:   http://localhost:${PORT}`);
    for (const url of lanUrls) {
      console.log(`  LAN:     ${url}`);
    }
    console.log('  Rutas:   / (TV Consola)   ·   /play?room=XXXX (Mando horizontal / PC)');
    console.log('');
  });
}

startServer().catch((err) => {
  console.error('Error iniciando Solis Console:', err);
  process.exit(1);
});
