import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  assignUniquePlayerColors,
  CPU_NAMES,
  FIXED_DT,
  MAX_PLAYERS,
  PLAYER_COLORS,
  resolvePaletteVariant,
} from './src/shared/constants';
import {
  DEFAULT_CHARACTER_ID,
  isValidCharacterId,
  pickCpuCharacterId,
  resolveCharacterColors,
} from './src/shared/characters/CharacterRegistry';
import { SimulationEngine } from './src/shared/SimulationEngine';
import {
  AppCommand,
  CharacterId,
  CpuDifficulty,
  GameMode,
  MapId,
  PlayerInput,
  RoomState,
  TeamId,
} from './src/shared/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface RoomPlayerRecord {
  id: string;
  sessionToken: string;
  socketId: string | null;
  name: string;
  characterId: CharacterId;
  color: string;
  trimColor: string;
  colorVariant: 1 | 2 | 3 | 4;
  isCpu: boolean;
  connected: boolean;
  team: TeamId;
  ping: number;
}

interface RoomRecord {
  code: string;
  hostId: string;
  phase: 'LOBBY' | 'PLAYING' | 'FINISHED';
  mode: GameMode;
  mapId: MapId;
  cpuFill: boolean;
  cpuDifficulty: CpuDifficulty;
  players: Map<string, RoomPlayerRecord>;
  sim: SimulationEngine | null;
  interval: NodeJS.Timeout | null;
  snapshotTick: number;
  lastActivity: number;
}

const rooms = new Map<string, RoomRecord>();
const socketToRoom = new Map<string, { code: string; playerId: string }>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(out) ? makeRoomCode() : out;
}

function makePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeName(raw: unknown): string {
  const s = String(raw || '').trim().slice(0, 16);
  return s.replace(/[<>&"'`]/g, '') || 'PLAYER';
}

function sanitizeColor(raw: unknown, fallbackIdx: number): string {
  const s = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  return PLAYER_COLORS[fallbackIdx % PLAYER_COLORS.length].hex;
}

function serializeRoom(room: RoomRecord): RoomState {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    mode: room.mode,
    mapId: room.mapId,
    cpuFill: room.cpuFill,
    cpuDifficulty: room.cpuDifficulty,
    maxPlayers: MAX_PLAYERS,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      color: p.color,
      trimColor: p.trimColor,
      colorVariant: p.colorVariant,
      isHost: p.id === room.hostId,
      isCpu: p.isCpu,
      connected: p.connected,
      team: p.team,
      ping: p.ping,
    })),
  };
}

function broadcastRoomState(io: SocketIOServer, room: RoomRecord) {
  io.to(room.code).emit('room:state', serializeRoom(room));
}

function stopRoomSim(room: RoomRecord) {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
  if (room.sim) {
    room.sim.destroy();
    room.sim = null;
  }
}

function startRoomMatch(io: SocketIOServer, room: RoomRecord) {
  stopRoomSim(room);
  room.phase = 'PLAYING';
  room.lastActivity = Date.now();
  room.snapshotTick = 0;

  const sim = new SimulationEngine();
  sim.onNotify = (title, body, severity) => {
    io.to(room.code).emit('game:notify', {
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      body,
      severity,
      time: new Date().toTimeString().slice(0, 8),
    });
  };
  room.sim = sim;

  const participants: {
    id: string;
    name: string;
    characterId: CharacterId;
    color: string;
    colorVariant?: 1 | 2 | 3 | 4;
    isCpu: boolean;
    cpuDifficulty?: CpuDifficulty;
    team: TeamId;
  }[] = [];

  for (const p of room.players.values()) {
    participants.push({
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      color: p.color,
      colorVariant: p.colorVariant,
      isCpu: false,
      team: p.team,
    });
  }

  // Optional CPU fill with distinct characters & colors
  if (room.cpuFill && participants.length < 4) {
    let idx = 0;
    const usedChars = new Set<CharacterId>(participants.map((p) => p.characterId));
    while (participants.length < 4 && idx < CPU_NAMES.length) {
      const cpuChar = pickCpuCharacterId(idx, Array.from(usedChars));
      usedChars.add(cpuChar);
      const cpuVar = (((idx % 2) + 1) as 1 | 2);
      const cpuPal = resolveCharacterColors(cpuChar, cpuVar);
      participants.push({
        id: `cpu_${idx + 1}`,
        name: CPU_NAMES[idx],
        characterId: cpuChar,
        color: cpuPal.color,
        colorVariant: cpuVar,
        isCpu: true,
        cpuDifficulty: room.cpuDifficulty,
        team: (participants.length % 2) as TeamId,
      });
      idx += 1;
    }
  }

  sim.startMatch({
    mode: room.mode,
    mapId: room.mapId,
    players: participants,
  });

  broadcastRoomState(io, room);
  io.to(room.code).emit('game:started', { mode: room.mode, mapId: room.mapId });
  io.to(room.code).emit('game:snapshot', sim.getSnapshot());

  // 60Hz fixed physics tick, 20Hz snapshot broadcast
  room.interval = setInterval(() => {
    if (!room.sim) return;
    room.sim.step(FIXED_DT);
    room.snapshotTick += 1;

    if (room.sim.phase === 'FINISHED' && room.phase !== 'FINISHED') {
      room.phase = 'FINISHED';
      io.to(room.code).emit('game:snapshot', room.sim.getSnapshot());
      broadcastRoomState(io, room);
      return;
    }

    if (room.snapshotTick % 3 === 0) {
      io.to(room.code).emit('game:snapshot', room.sim.getSnapshot());
    }
  }, Math.round(FIXED_DT * 1000));
}

function leaveCurrentRoom(io: SocketIOServer, socket: Socket, permanent: boolean) {
  const ref = socketToRoom.get(socket.id);
  if (!ref) return;
  socketToRoom.delete(socket.id);
  socket.leave(ref.code);

  const room = rooms.get(ref.code);
  if (!room) return;
  const p = room.players.get(ref.playerId);
  if (!p) return;

  if (permanent) {
    room.players.delete(ref.playerId);
    if (room.sim) room.sim.setPlayerConnected(ref.playerId, false);
  } else {
    p.connected = false;
    p.socketId = null;
    if (room.sim) room.sim.setPlayerConnected(ref.playerId, false);
  }

  if (room.hostId === ref.playerId) {
    const nextHost = Array.from(room.players.values()).find((x) => x.connected) ?? Array.from(room.players.values())[0];
    if (nextHost) room.hostId = nextHost.id;
  }

  const anyConnected = Array.from(room.players.values()).some((x) => x.connected);
  if (!anyConnected && permanent) {
    stopRoomSim(room);
    rooms.delete(room.code);
    return;
  }

  room.lastActivity = Date.now();
  broadcastRoomState(io, room);
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => r.phase === 'LOBBY')
      .slice(0, 20)
      .map((r) => ({
        code: r.code,
        mode: r.mode,
        mapId: r.mapId,
        players: r.players.size,
        maxPlayers: MAX_PLAYERS,
      }));
    res.json({ rooms: publicRooms });
  });

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: false,
    },
    pingInterval: 5000,
    pingTimeout: 10000,
  });

  io.on('connection', (socket) => {
    socket.on('ping:check', (sentAt: number) => {
      socket.emit('ping:pong', sentAt);
      const ref = socketToRoom.get(socket.id);
      if (ref && typeof sentAt === 'number') {
        const room = rooms.get(ref.code);
        const p = room?.players.get(ref.playerId);
        if (room && p) {
          const rtt = Math.max(1, Math.min(999, Math.round(Date.now() - sentAt)));
          p.ping = rtt;
          room.sim?.setPlayerPing(p.id, rtt);
        }
      }
    });

    socket.on('room:create', (payload: { name?: string; characterId?: CharacterId; color?: string; colorVariant?: 1 | 2 | 3 | 4; mode?: GameMode; mapId?: MapId; sessionToken?: string }, cb?: (res: unknown) => void) => {
      leaveCurrentRoom(io, socket, true);
      const code = makeRoomCode();
      const playerId = makePlayerId();
      const token = String(payload?.sessionToken || `tok_${Math.random().toString(36).slice(2, 12)}`);
      const mode: GameMode = ['DESKTOP_BRAWL', 'LAST_PROCESS', 'SYSTEM_CAPTURE', 'VIRUS_INVASION', 'TRAINING'].includes(String(payload?.mode))
        ? (payload.mode as GameMode)
        : 'DESKTOP_BRAWL';
      const mapId: MapId = ['DESKTOP_PRIME', 'DUAL_MONITOR', 'SERVER_RACK'].includes(String(payload?.mapId))
        ? (payload.mapId as MapId)
        : 'DESKTOP_PRIME';

      const characterId: CharacterId = isValidCharacterId(payload?.characterId)
        ? payload.characterId
        : DEFAULT_CHARACTER_ID;
      const reqVar: 1 | 2 | 3 | 4 = [1, 2, 3, 4].includes(Number(payload?.colorVariant)) ? (Number(payload?.colorVariant) as 1 | 2 | 3 | 4) : 1;
      const pal = resolveCharacterColors(characterId, reqVar);

      const rec: RoomPlayerRecord = {
        id: playerId,
        sessionToken: token,
        socketId: socket.id,
        name: sanitizeName(payload?.name),
        characterId,
        color: pal.color,
        trimColor: pal.trimColor,
        colorVariant: reqVar,
        isCpu: false,
        connected: true,
        team: 0,
        ping: 10,
      };

      const room: RoomRecord = {
        code,
        hostId: playerId,
        phase: 'LOBBY',
        mode,
        mapId,
        cpuFill: true,
        cpuDifficulty: 'NORMAL',
        players: new Map([[playerId, rec]]),
        sim: null,
        interval: null,
        snapshotTick: 0,
        lastActivity: Date.now(),
      };
      rooms.set(code, room);
      socketToRoom.set(socket.id, { code, playerId });
      socket.join(code);

      broadcastRoomState(io, room);
      cb?.({ ok: true, code, playerId, sessionToken: token, room: serializeRoom(room) });
    });

    socket.on('room:join', (payload: { code?: string; name?: string; characterId?: CharacterId; color?: string; colorVariant?: 1 | 2 | 3 | 4; sessionToken?: string }, cb?: (res: unknown) => void) => {
      const code = String(payload?.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        cb?.({ ok: false, error: 'ルームコードが見つかりません' });
        return;
      }

      const token = String(payload?.sessionToken || `tok_${Math.random().toString(36).slice(2, 12)}`);
      // Check reconnect match
      const existing = Array.from(room.players.values()).find((p) => p.sessionToken === token);
      if (existing) {
        leaveCurrentRoom(io, socket, false);
        existing.connected = true;
        existing.socketId = socket.id;
        socketToRoom.set(socket.id, { code, playerId: existing.id });
        socket.join(code);
        room.sim?.setPlayerConnected(existing.id, true);
        broadcastRoomState(io, room);
        if (room.sim) socket.emit('game:snapshot', room.sim.getSnapshot());
        cb?.({ ok: true, code, playerId: existing.id, sessionToken: token, reconnected: true, room: serializeRoom(room) });
        return;
      }

      if (room.players.size >= MAX_PLAYERS) {
        cb?.({ ok: false, error: '満員です（最大8人）' });
        return;
      }

      leaveCurrentRoom(io, socket, true);
      const playerId = makePlayerId();
      const idx = room.players.size;
      const characterId: CharacterId = isValidCharacterId(payload?.characterId)
        ? payload.characterId
        : pickCpuCharacterId(idx);
      const used = new Set(Array.from(room.players.values()).map((x) => x.color.toLowerCase()));
      const reqVar: 1 | 2 | 3 | 4 = [1, 2, 3, 4].includes(Number(payload?.colorVariant)) ? (Number(payload?.colorVariant) as 1 | 2 | 3 | 4) : 1;
      const charPal = resolveCharacterColors(characterId, reqVar);
      const pal = assignUniquePlayerColors(charPal.color, reqVar, used);
      const rec: RoomPlayerRecord = {
        id: playerId,
        sessionToken: token,
        socketId: socket.id,
        name: sanitizeName(payload?.name),
        characterId,
        color: charPal.color,
        trimColor: charPal.trimColor,
        colorVariant: pal.variant,
        isCpu: false,
        connected: true,
        team: (idx % 2) as TeamId,
        ping: 10,
      };
      room.players.set(playerId, rec);
      socketToRoom.set(socket.id, { code, playerId });
      socket.join(code);
      if (room.sim && room.phase === 'PLAYING') {
        room.sim.addLatePlayer(playerId, rec.name, rec.color, rec.colorVariant, rec.characterId);
      }
      room.lastActivity = Date.now();
      broadcastRoomState(io, room);
      cb?.({ ok: true, code, playerId, sessionToken: token, room: serializeRoom(room) });
    });

    socket.on('room:update', (payload: { mode?: GameMode; mapId?: MapId; cpuFill?: boolean; cpuDifficulty?: CpuDifficulty; characterId?: CharacterId; color?: string; colorVariant?: 1 | 2 | 3 | 4; team?: TeamId }) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room) return;
      const p = room.players.get(ref.playerId);
      if (!p) return;

      const nextChar = payload.characterId && isValidCharacterId(payload.characterId)
        ? payload.characterId
        : p.characterId;
      const nextVar: 1 | 2 | 3 | 4 = [1, 2, 3, 4].includes(Number(payload.colorVariant))
        ? (Number(payload.colorVariant) as 1 | 2 | 3 | 4)
        : p.colorVariant;

      if (payload.characterId && isValidCharacterId(payload.characterId)) {
        p.characterId = nextChar;
        const resolved = resolveCharacterColors(nextChar, nextVar);
        p.color = resolved.color;
        p.trimColor = resolved.trimColor;
        p.colorVariant = nextVar;
      } else if ((payload.color && /^#[0-9a-fA-F]{6}$/.test(payload.color)) || payload.colorVariant) {
        const resolved = resolveCharacterColors(nextChar, nextVar);
        p.color = resolved.color;
        p.trimColor = resolved.trimColor;
        p.colorVariant = nextVar;
      }
      if (payload.team === 0 || payload.team === 1) {
        p.team = payload.team;
      }
      if (room.hostId === ref.playerId && room.phase === 'LOBBY') {
        if (payload.mode && ['DESKTOP_BRAWL', 'LAST_PROCESS', 'SYSTEM_CAPTURE', 'VIRUS_INVASION', 'TRAINING'].includes(payload.mode)) {
          room.mode = payload.mode;
        }
        if (payload.mapId && ['DESKTOP_PRIME', 'DUAL_MONITOR', 'SERVER_RACK'].includes(payload.mapId)) {
          room.mapId = payload.mapId;
        }
        if (typeof payload.cpuFill === 'boolean') room.cpuFill = payload.cpuFill;
        if (payload.cpuDifficulty && ['EASY', 'NORMAL', 'HARD'].includes(payload.cpuDifficulty)) {
          room.cpuDifficulty = payload.cpuDifficulty;
        }
      }
      room.lastActivity = Date.now();
      broadcastRoomState(io, room);
    });

    socket.on('room:start', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room || room.hostId !== ref.playerId) return;
      startRoomMatch(io, room);
    });

    socket.on('room:return_lobby', () => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room || room.hostId !== ref.playerId) return;
      stopRoomSim(room);
      room.phase = 'LOBBY';
      broadcastRoomState(io, room);
    });

    socket.on('room:leave', () => {
      leaveCurrentRoom(io, socket, true);
    });

    socket.on('game:input', (input: Partial<PlayerInput>) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room?.sim || room.phase !== 'PLAYING') return;
      room.sim.setPlayerInput(ref.playerId, input);
    });

    socket.on('game:cycle_weapon', (cb?: (res: unknown) => void) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room?.sim || room.phase !== 'PLAYING') {
        cb?.({ ok: false, weapon: null });
        return;
      }
      const weapon = room.sim.cycleWeapon(ref.playerId);
      cb?.({ ok: true, weapon });
    });

    socket.on('game:app_cmd', (cmd: AppCommand, cb?: (res: unknown) => void) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room?.sim || room.phase !== 'PLAYING') {
        cb?.({ ok: false, message: 'Match not active' });
        return;
      }
      const res = room.sim.executeAppCommand(ref.playerId, cmd);
      cb?.(res);
    });

    socket.on('game:list_processes', (cb?: (res: unknown) => void) => {
      const ref = socketToRoom.get(socket.id);
      if (!ref) return;
      const room = rooms.get(ref.code);
      if (!room?.sim) {
        cb?.([]);
        return;
      }
      cb?.(room.sim.getPlayerProcesses(ref.playerId));
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(io, socket, false);
    });
  });

  // Periodic stale room cleanup (prevents memory leaks)
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
      if (!anyConnected && now - room.lastActivity > 5 * 60 * 1000) {
        stopRoomSim(room);
        rooms.delete(code);
      }
    }
  }, 60_000);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const clientDir = path.basename(distDir) === 'dist' ? distDir : path.resolve(distDir, 'dist');
    app.use(express.static(clientDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[SYSTEM BREAKER] Server running on port ${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
