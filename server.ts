import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type { Socket } from 'socket.io';
import {
  FIGHTER_PALETTE,
  FIXED_DT,
  MAX_PLAYERS,
  RECONNECT_GRACE_MS,
  SERVER_SNAPSHOT_MS,
  WEAPON_SELECT_SECONDS,
  createEmptyInput,
} from './src/shared/types.ts';
import type {
  FighterInput,
  GameEvent,
  LobbyPlayer,
  MapId,
  MatchPhase,
  PlatformSnapshot,
  RoomSettings,
  RoomState,
  WeaponId,
  WeaponSkin,
  WorldSnapshot,
} from './src/shared/types.ts';
import {
  assignBalancedSlots,
  clampPlayersCount,
  createDefaultSettings,
  isValidDifficulty,
  isValidMode,
  isValidSkin,
  makeCpuPlayer,
  pickRandomWeapon,
  sanitizeName,
  sanitizeRoomCode,
  syncAutoFillCpus,
} from './src/shared/defaults.ts';
import { isValidWeaponId } from './src/shared/weapons.ts';
import { MAP_IDS, isValidMapId } from './src/shared/maps.ts';
import { isValidAnomalyId } from './src/shared/anomalies.ts';
import { GameEngine } from './src/shared/engine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_ROOMS = 50;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface SocketMeta {
  roomCode: string | null;
  playerId: string | null;
  controlCount: number;
  controlResetAt: number;
  inputCount: number;
  inputResetAt: number;
  createCount: number;
  createResetAt: number;
}

interface RoomPlayerRecord extends LobbyPlayer {
  socketId: string | null;
  reconnectToken: string | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface ServerRoom {
  code: string;
  phase: MatchPhase;
  settings: RoomSettings;
  players: RoomPlayerRecord[];
  activeMapId: MapId;
  weaponSelectEndAt: number;
  weaponSelectTimer: NodeJS.Timeout | null;
  engine: GameEngine | null;
  simTimer: NodeJS.Timeout | null;
  lastStepAt: number;
  accumulator: number;
  lastSnapshotAt: number;
  snapshotSeq: number;
  bufferedEvents: GameEvent[];
  lastPlatformHash: string;
  lastRound: number;
  createdAt: number;
  lastActivityAt: number;
}

const rooms = new Map<string, ServerRoom>();
const socketMeta = new Map<string, SocketMeta>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function getAllowedOrigins(): Set<string> | null {
  const raw = [process.env.APP_URL, process.env.ALLOWED_ORIGIN].filter(Boolean).join(',');
  if (!raw.trim()) return null;
  const set = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) set.add(trimmed);
  }
  return set.size > 0 ? set : null;
}

function checkRate(meta: SocketMeta, kind: 'control' | 'input' | 'create'): boolean {
  const now = Date.now();
  if (kind === 'control') {
    if (now > meta.controlResetAt) {
      meta.controlCount = 0;
      meta.controlResetAt = now + 1000;
    }
    meta.controlCount += 1;
    return meta.controlCount <= 22;
  }
  if (kind === 'input') {
    if (now > meta.inputResetAt) {
      meta.inputCount = 0;
      meta.inputResetAt = now + 1000;
    }
    meta.inputCount += 1;
    return meta.inputCount <= 80;
  }
  if (now > meta.createResetAt) {
    meta.createCount = 0;
    meta.createResetAt = now + 60_000;
  }
  meta.createCount += 1;
  return meta.createCount <= 8;
}

function toPublicPlayer(p: RoomPlayerRecord): LobbyPlayer {
  return {
    id: p.id,
    name: p.name,
    isCpu: p.isCpu,
    isHost: p.isHost,
    isSpectator: p.isSpectator,
    connected: p.connected,
    ready: p.ready,
    team: p.team,
    slot: p.slot,
    color: p.color,
    weaponId: p.weaponId,
    weaponLocked: p.weaponLocked,
    weaponSkin: p.weaponSkin,
    masteryLevel: p.masteryLevel,
    title: p.title,
  };
}

function serializeRoom(room: ServerRoom): RoomState {
  const remain =
    room.phase === 'WEAPON_SELECT'
      ? Math.max(0, Math.ceil((room.weaponSelectEndAt - Date.now()) / 1000))
      : 0;
  return {
    code: room.code,
    phase: room.phase,
    settings: { ...room.settings, enabledAnomalies: [...room.settings.enabledAnomalies] },
    players: room.players.map(toPublicPlayer),
    weaponSelectRemaining: remain,
    activeMapId: room.activeMapId,
    isOnline: true,
  };
}

function hashPlatforms(plats: PlatformSnapshot[]): string {
  return plats
    .map((p) => `${p.id}:${p.kind}:${p.x},${p.y},${p.a}:${p.hp ?? ''}:${p.crumbling ?? ''}:${p.telegraph ?? ''}`)
    .join('|');
}

function ensureHost(room: ServerRoom): void {
  const hasHost = room.players.some((p) => !p.isCpu && p.isHost && p.connected);
  if (hasHost) return;
  for (const p of room.players) p.isHost = false;
  const next = room.players.find((p) => !p.isCpu && p.connected) ?? room.players.find((p) => !p.isCpu);
  if (next) {
    next.isHost = true;
    next.ready = true;
  }
}

function stopRoomLoops(room: ServerRoom): void {
  if (room.simTimer) {
    clearInterval(room.simTimer);
    room.simTimer = null;
  }
  if (room.weaponSelectTimer) {
    clearInterval(room.weaponSelectTimer);
    room.weaponSelectTimer = null;
  }
}

function destroyRoom(room: ServerRoom): void {
  stopRoomLoops(room);
  for (const p of room.players) {
    if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
  }
  room.engine = null;
  rooms.delete(room.code);
}

function maybeCleanupEmptyRoom(room: ServerRoom): void {
  const anyHuman = room.players.some((p) => !p.isCpu);
  if (!anyHuman) {
    destroyRoom(room);
  }
}

async function main(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  const server = http.createServer(app);
  const allowedOrigins = getAllowedOrigins();

  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: false,
      methods: ['GET', 'POST'],
    },
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      if (!origin || !allowedOrigins) return cb(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) return cb(null, true);
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const fwdHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim().toLowerCase();
        const reqHost = String(req.headers.host ?? '').trim().toLowerCase();
        if ((fwdHost && originHost === fwdHost) || (reqHost && originHost === reqHost)) {
          return cb(null, true);
        }
      } catch {
        return cb('Invalid origin', false);
      }
      return cb('Origin not allowed', false);
    },
    pingInterval: 10000,
    pingTimeout: 10000,
    maxHttpBufferSize: 16 * 1024,
  });

  function broadcastRoom(room: ServerRoom): void {
    room.lastActivityAt = Date.now();
    io.to(room.code).emit('room:state', serializeRoom(room));
  }

  function startBattle(room: ServerRoom): void {
    if (room.weaponSelectTimer) {
      clearInterval(room.weaponSelectTimer);
      room.weaponSelectTimer = null;
    }

    // Lock everyone's selected weapon and fill CPUs if auto-fill is enabled
    room.players = syncAutoFillCpus(room.players, room.settings).map((lp) => {
      const existing = room.players.find((rp) => rp.id === lp.id);
      if (existing) {
        existing.slot = lp.slot;
        existing.color = lp.color;
        existing.weaponLocked = true;
        if (existing.isCpu) existing.weaponId = pickRandomWeapon();
        return existing;
      }
      return {
        ...lp,
        socketId: null,
        reconnectToken: null,
        disconnectTimer: null,
      };
    });

    // Ensure at least 2 active players in non-training modes
    const active = room.players.filter((p) => !p.isSpectator);
    if (active.length < 2) {
      const cpu = makeCpuPlayer(`cpu_${Date.now().toString(36)}`, active.length, 'B');
      room.players.push({
        ...cpu,
        socketId: null,
        reconnectToken: null,
        disconnectTimer: null,
      });
    }
    assignBalancedSlots(room.players);

    room.phase = 'PLAYING';
    room.engine = new GameEngine(room.settings);
    room.engine.startMatch(room.players.map(toPublicPlayer), room.activeMapId);
    room.lastStepAt = Date.now();
    room.accumulator = 0;
    room.lastSnapshotAt = 0;
    room.snapshotSeq = 0;
    room.bufferedEvents = [];
    room.lastPlatformHash = '';
    room.lastRound = 0;

    broadcastRoom(room);

    // Send immediate initial full snapshot
    const initialSnap = room.engine.getSnapshot(true);
    room.lastPlatformHash = hashPlatforms(initialSnap.platforms);
    room.lastRound = initialSnap.round;
    io.to(room.code).emit('game:snapshot', initialSnap);

    if (room.simTimer) clearInterval(room.simTimer);
    room.simTimer = setInterval(() => {
      const engine = room.engine;
      if (!engine) return;
      const now = Date.now();
      const dt = Math.min(60, now - room.lastStepAt);
      room.lastStepAt = now;
      room.accumulator += dt;

      let steps = 0;
      while (room.accumulator >= FIXED_DT && steps < 4) {
        engine.step();
        const evs = engine.drainEvents();
        if (evs.length > 0 && room.bufferedEvents.length < 220) {
          room.bufferedEvents.push(...evs);
        }
        room.accumulator -= FIXED_DT;
        steps += 1;
      }

      const phaseChanged = engine.phase !== room.phase;
      if (phaseChanged) {
        room.phase = engine.phase;
      }

      if (now - room.lastSnapshotAt >= SERVER_SNAPSHOT_MS || phaseChanged) {
        room.lastSnapshotAt = now;
        room.snapshotSeq += 1;
        const rawSnap = engine.getSnapshot(false);
        const snap: Omit<WorldSnapshot, 'platforms'> & { platforms?: PlatformSnapshot[] } = rawSnap;
        snap.events = room.bufferedEvents;
        room.bufferedEvents = [];

        const pHash = hashPlatforms(rawSnap.platforms);
        const isKeyframe =
          room.snapshotSeq % 20 === 1 ||
          snap.round !== room.lastRound ||
          phaseChanged ||
          pHash !== room.lastPlatformHash;

        if (isKeyframe) {
          room.lastPlatformHash = pHash;
          room.lastRound = snap.round;
        } else {
          // Delta omission of unchanged platforms
          snap.platforms = undefined;
        }

        io.to(room.code).emit('game:snapshot', snap);

        if (phaseChanged) {
          broadcastRoom(room);
        }

        if (engine.phase === 'RESULTS') {
          if (room.simTimer) {
            clearInterval(room.simTimer);
            room.simTimer = null;
          }
        }
      }
    }, Math.floor(FIXED_DT));
  }

  function startWeaponSelect(room: ServerRoom): void {
    stopRoomLoops(room);
    room.engine = null;
    room.phase = 'WEAPON_SELECT';
    room.activeMapId =
      room.settings.mapId === 'RANDOM'
        ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)]
        : room.settings.mapId;

    for (const p of room.players) {
      p.isSpectator = false;
      p.weaponLocked = p.isCpu;
      if (p.isCpu) p.weaponId = pickRandomWeapon();
    }
    assignBalancedSlots(room.players);

    if (room.settings.mode === 'TRAINING') {
      startBattle(room);
      return;
    }

    room.weaponSelectEndAt = Date.now() + WEAPON_SELECT_SECONDS * 1000;
    broadcastRoom(room);

    room.weaponSelectTimer = setInterval(() => {
      if (room.phase !== 'WEAPON_SELECT') return;
      const remain = room.weaponSelectEndAt - Date.now();
      const humans = room.players.filter((p) => !p.isCpu && !p.isSpectator && p.connected);
      const allLocked = humans.length > 0 && humans.every((h) => h.weaponLocked);
      if (remain <= 0 || allLocked) {
        startBattle(room);
      } else {
        broadcastRoom(room);
      }
    }, 500);
  }

  function returnToLobby(room: ServerRoom): void {
    stopRoomLoops(room);
    room.engine = null;
    room.phase = 'LOBBY';
    // Remove disconnected humans that timed out and convert spectators back to active (up to 8)
    room.players = room.players.filter((p) => p.isCpu || p.connected);
    let activeCount = 0;
    for (const p of room.players) {
      if (!p.isCpu) {
        if (activeCount < MAX_PLAYERS) {
          p.isSpectator = false;
          p.ready = p.isHost;
          p.weaponLocked = false;
          activeCount += 1;
        } else {
          p.isSpectator = true;
        }
      }
    }
    // Trim excess CPUs if humans filled slots
    room.players = syncAutoFillCpus(room.players, room.settings).map((lp) => {
      const existing = room.players.find((rp) => rp.id === lp.id);
      return existing ?? { ...lp, socketId: null, reconnectToken: null, disconnectTimer: null };
    });
    ensureHost(room);
    assignBalancedSlots(room.players);
    broadcastRoom(room);
  }

  function leaveCurrentRoom(socket: Socket, explicit: boolean): void {
    const meta = socketMeta.get(socket.id);
    if (!meta || !meta.roomCode || !meta.playerId) return;
    const room = rooms.get(meta.roomCode);
    const playerId = meta.playerId;
    socket.leave(meta.roomCode);
    meta.roomCode = null;
    meta.playerId = null;
    if (!room) return;

    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const player = room.players[idx];
    if (player.socketId && player.socketId !== socket.id) return;

    if (explicit || room.phase === 'LOBBY') {
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      room.players.splice(idx, 1);
      if (room.engine) {
        room.engine.markPlayerAsCpuOrRemove(playerId);
      }
      ensureHost(room);
      assignBalancedSlots(room.players);
      broadcastRoom(room);
      maybeCleanupEmptyRoom(room);
      return;
    }

    // Disconnect grace period during active match for reconnect
    player.connected = false;
    player.socketId = null;
    if (room.engine) {
      room.engine.markPlayerAsCpuOrRemove(playerId);
    }
    ensureHost(room);
    broadcastRoom(room);

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      const curIdx = room.players.findIndex((p) => p.id === playerId);
      if (curIdx !== -1 && !room.players[curIdx].connected) {
        room.players.splice(curIdx, 1);
        ensureHost(room);
        broadcastRoom(room);
        maybeCleanupEmptyRoom(room);
      }
    }, RECONNECT_GRACE_MS);
  }

  io.on('connection', (socket) => {
    const now = Date.now();
    const meta: SocketMeta = {
      roomCode: null,
      playerId: null,
      controlCount: 0,
      controlResetAt: now + 1000,
      inputCount: 0,
      inputResetAt: now + 1000,
      createCount: 0,
      createResetAt: now + 60_000,
    };
    socketMeta.set(socket.id, meta);

    socket.on('room:create', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate(meta, 'create')) {
        ack?.({ ok: false, error: 'ルーム作成の回数制限に達しました。少し待ってください。' });
        return;
      }
      if (rooms.size >= MAX_ROOMS) {
        ack?.({ ok: false, error: '現在サーバーが満室です。少し待ってから再試行してください。' });
        return;
      }
      leaveCurrentRoom(socket, true);
      const data = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      const name = sanitizeName(data.name, 'PLAYER 1');
      const mode = isValidMode(data.mode) && data.mode !== 'TRAINING' ? data.mode : 'QUICK';
      const weaponId: WeaponId = isValidWeaponId(data.weaponId) ? data.weaponId : 'HAMMER';
      const weaponSkin: WeaponSkin = isValidSkin(data.weaponSkin) ? data.weaponSkin : 'DEFAULT';
      const masteryLevel = Math.max(1, Math.min(30, Math.round(Number(data.masteryLevel) || 1)));
      const title = sanitizeName(data.title, '').slice(0, 16);

      const code = generateRoomCode();
      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const reconnectToken = generateToken();
      const settings = createDefaultSettings(mode);

      const host: RoomPlayerRecord = {
        id: playerId,
        name,
        isCpu: false,
        isHost: true,
        isSpectator: false,
        connected: true,
        ready: true,
        team: 'A',
        slot: 0,
        color: FIGHTER_PALETTE[0],
        weaponId,
        weaponLocked: false,
        weaponSkin,
        masteryLevel,
        title,
        socketId: socket.id,
        reconnectToken,
        disconnectTimer: null,
      };

      const filled = syncAutoFillCpus([host], settings).map((lp) =>
        lp.id === host.id ? host : { ...lp, socketId: null, reconnectToken: null, disconnectTimer: null },
      );

      const room: ServerRoom = {
        code,
        phase: 'LOBBY',
        settings,
        players: filled,
        activeMapId: settings.mapId === 'RANDOM' ? 'ROOFTOP' : settings.mapId,
        weaponSelectEndAt: 0,
        weaponSelectTimer: null,
        engine: null,
        simTimer: null,
        lastStepAt: 0,
        accumulator: 0,
        lastSnapshotAt: 0,
        snapshotSeq: 0,
        bufferedEvents: [],
        lastPlatformHash: '',
        lastRound: 0,
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
      };
      rooms.set(code, room);
      meta.roomCode = code;
      meta.playerId = playerId;
      socket.join(code);

      ack?.({ ok: true, playerId, reconnectToken, room: serializeRoom(room) });
      broadcastRoom(room);
    });

    socket.on('room:join', (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRate(meta, 'control')) {
        ack?.({ ok: false, error: '操作が速すぎます。' });
        return;
      }
      const data = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      const code = sanitizeRoomCode(data.code);
      const room = rooms.get(code);
      if (!room) {
        ack?.({ ok: false, error: 'ルームが見つかりません。コードを確認してください。' });
        return;
      }

      // Check reconnect token first (constant-time comparison)
      if (typeof data.playerId === 'string' && typeof data.reconnectToken === 'string' && data.reconnectToken.length === 48) {
        const providedBuf = Buffer.from(data.reconnectToken, 'utf8');
        const existing = room.players.find((p) => {
          if (p.isCpu || p.id !== data.playerId || !p.reconnectToken) return false;
          const storedBuf = Buffer.from(p.reconnectToken, 'utf8');
          return storedBuf.length === providedBuf.length && crypto.timingSafeEqual(storedBuf, providedBuf);
        });
        if (existing) {
          if (existing.disconnectTimer) {
            clearTimeout(existing.disconnectTimer);
            existing.disconnectTimer = null;
          }
          existing.connected = true;
          existing.socketId = socket.id;
          meta.roomCode = code;
          meta.playerId = existing.id;
          socket.join(code);
          if (room.engine) {
            room.engine.reconnectHuman(existing.id, existing.name);
          }
          ack?.({
            ok: true,
            playerId: existing.id,
            reconnectToken: existing.reconnectToken,
            room: serializeRoom(room),
            snapshot: room.engine ? room.engine.getSnapshot(false) : undefined,
          });
          broadcastRoom(room);
          return;
        }
      }

      leaveCurrentRoom(socket, true);
      const name = sanitizeName(data.name, `PLAYER ${room.players.length + 1}`);
      const weaponId: WeaponId = isValidWeaponId(data.weaponId) ? data.weaponId : 'HAMMER';
      const weaponSkin: WeaponSkin = isValidSkin(data.weaponSkin) ? data.weaponSkin : 'DEFAULT';
      const masteryLevel = Math.max(1, Math.min(30, Math.round(Number(data.masteryLevel) || 1)));
      const title = sanitizeName(data.title, '').slice(0, 16);

      // Replace a CPU in lobby if full
      if (room.phase === 'LOBBY') {
        const activeHumans = room.players.filter((p) => !p.isCpu && !p.isSpectator).length;
        if (activeHumans >= room.settings.maxPlayers) {
          ack?.({ ok: false, error: 'このルームは満員です。' });
          return;
        }
        const activeAll = room.players.filter((p) => !p.isSpectator).length;
        if (activeAll >= room.settings.maxPlayers) {
          const cpuIdx = room.players.findIndex((p) => p.isCpu);
          if (cpuIdx !== -1) room.players.splice(cpuIdx, 1);
        }
      }

      const isSpectator = room.phase !== 'LOBBY';
      const countA = room.players.filter((p) => !p.isSpectator && p.team === 'A').length;
      const countB = room.players.filter((p) => !p.isSpectator && p.team === 'B').length;
      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const reconnectToken = generateToken();
      const slot = room.players.filter((p) => !p.isSpectator).length;

      const joiner: RoomPlayerRecord = {
        id: playerId,
        name,
        isCpu: false,
        isHost: false,
        isSpectator,
        connected: true,
        ready: false,
        team: countA <= countB ? 'A' : 'B',
        slot,
        color: FIGHTER_PALETTE[slot % FIGHTER_PALETTE.length],
        weaponId,
        weaponLocked: false,
        weaponSkin,
        masteryLevel,
        title,
        socketId: socket.id,
        reconnectToken,
        disconnectTimer: null,
      };
      room.players.push(joiner);
      ensureHost(room);
      assignBalancedSlots(room.players);

      meta.roomCode = code;
      meta.playerId = playerId;
      socket.join(code);

      ack?.({
        ok: true,
        playerId,
        reconnectToken,
        room: serializeRoom(room),
        snapshot: room.engine ? room.engine.getSnapshot(false) : undefined,
      });
      broadcastRoom(room);
    });

    socket.on('room:leave', () => {
      leaveCurrentRoom(socket, true);
    });

    socket.on('room:toggleReady', () => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const p = room.players.find((pl) => pl.id === meta.playerId);
      if (!p || p.isHost || p.isSpectator) return;
      p.ready = !p.ready;
      broadcastRoom(room);
    });

    socket.on('room:swapTeam', (payload: unknown) => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller) return;
      const data = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      const targetId = typeof data.targetId === 'string' && caller.isHost ? data.targetId : caller.id;
      const target = room.players.find((pl) => pl.id === targetId);
      if (!target) return;
      target.team = target.team === 'A' ? 'B' : 'A';
      broadcastRoom(room);
    });

    socket.on('room:updateSettings', (payload: unknown) => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller || !caller.isHost) return;
      if (typeof payload !== 'object' || payload === null) return;
      const data = payload as Record<string, unknown>;
      const s = room.settings;

      if (isValidMode(data.mode) && data.mode !== 'TRAINING') s.mode = data.mode;
      if (data.mapId === 'RANDOM' || isValidMapId(data.mapId)) s.mapId = data.mapId;
      if (typeof data.maxPlayers === 'number') {
        const humans = room.players.filter((p) => !p.isCpu && !p.isSpectator).length;
        s.maxPlayers = Math.max(humans, clampPlayersCount(data.maxPlayers));
      }
      if (typeof data.winPoints === 'number' && Number.isFinite(data.winPoints)) {
        s.winPoints = Math.max(1, Math.min(15, Math.round(data.winPoints)));
      }
      if (typeof data.matchSeconds === 'number' && Number.isFinite(data.matchSeconds)) {
        s.matchSeconds = Math.max(60, Math.min(600, Math.round(data.matchSeconds)));
      }
      if (typeof data.roundSeconds === 'number' && Number.isFinite(data.roundSeconds)) {
        s.roundSeconds = Math.max(15, Math.min(90, Math.round(data.roundSeconds)));
      }
      if (isValidDifficulty(data.cpuDifficulty)) s.cpuDifficulty = data.cpuDifficulty;
      if (typeof data.autoFillCpu === 'boolean') s.autoFillCpu = data.autoFillCpu;
      if (typeof data.anomaliesEnabled === 'boolean') s.anomaliesEnabled = data.anomaliesEnabled;
      if (Array.isArray(data.enabledAnomalies)) {
        s.enabledAnomalies = Array.from(new Set(data.enabledAnomalies.filter(isValidAnomalyId)));
      }

      if (s.autoFillCpu) {
        room.players = syncAutoFillCpus(room.players, s).map((lp) => {
          const existing = room.players.find((rp) => rp.id === lp.id);
          return existing ?? { ...lp, socketId: null, reconnectToken: null, disconnectTimer: null };
        });
      }
      broadcastRoom(room);
    });

    socket.on('room:addCpu', () => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller || !caller.isHost) return;
      const active = room.players.filter((p) => !p.isSpectator);
      if (active.length >= room.settings.maxPlayers) return;
      const countA = active.filter((p) => p.team === 'A').length;
      const countB = active.filter((p) => p.team === 'B').length;
      const cpu = makeCpuPlayer(`cpu_${crypto.randomBytes(4).toString('hex')}`, active.length, countA <= countB ? 'A' : 'B');
      room.players.push({ ...cpu, socketId: null, reconnectToken: null, disconnectTimer: null });
      assignBalancedSlots(room.players);
      broadcastRoom(room);
    });

    socket.on('room:removeCpu', (payload: unknown) => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller || !caller.isHost) return;
      const data = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      const targetId = typeof data.id === 'string' ? data.id : null;
      const idx = targetId
        ? room.players.findIndex((p) => p.id === targetId && p.isCpu)
        : [...room.players].reverse().findIndex((p) => p.isCpu);
      const realIdx = targetId ? idx : idx === -1 ? -1 : room.players.length - 1 - idx;
      if (realIdx === -1) return;
      room.players.splice(realIdx, 1);
      assignBalancedSlots(room.players);
      broadcastRoom(room);
    });

    socket.on('room:startMatch', (ack?: (res: unknown) => void) => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'LOBBY') return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller || !caller.isHost) {
        ack?.({ ok: false, error: 'ホストのみ試合を開始できます。' });
        return;
      }
      const unready = room.players.filter((p) => !p.isCpu && !p.isHost && !p.isSpectator && !p.ready);
      if (unready.length > 0) {
        ack?.({ ok: false, error: '未準備のプレイヤーがいます。' });
        return;
      }
      const activeCount = room.players.filter((p) => !p.isSpectator).length;
      if (activeCount < 2 && !room.settings.autoFillCpu) {
        ack?.({ ok: false, error: '対戦には最低2人必要です（CPU追加または自動補充を有効にしてください）。' });
        return;
      }
      startWeaponSelect(room);
      ack?.({ ok: true });
    });

    socket.on('room:returnLobby', () => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const caller = room.players.find((pl) => pl.id === meta.playerId);
      if (!caller || !caller.isHost) return;
      returnToLobby(room);
    });

    socket.on('weapon:select', (payload: unknown) => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || (room.phase !== 'WEAPON_SELECT' && room.phase !== 'LOBBY')) return;
      const p = room.players.find((pl) => pl.id === meta.playerId);
      if (!p || (room.phase === 'WEAPON_SELECT' && p.weaponLocked)) return;
      const data = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>;
      if (isValidWeaponId(data.weaponId)) p.weaponId = data.weaponId;
      if (isValidSkin(data.weaponSkin)) p.weaponSkin = data.weaponSkin;
      if (typeof data.masteryLevel === 'number') {
        p.masteryLevel = Math.max(1, Math.min(30, Math.round(data.masteryLevel)));
      }
      if (typeof data.title === 'string') {
        p.title = sanitizeName(data.title, '').slice(0, 16);
      }
      broadcastRoom(room);
    });

    socket.on('weapon:lock', () => {
      if (!checkRate(meta, 'control') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.phase !== 'WEAPON_SELECT') return;
      const p = room.players.find((pl) => pl.id === meta.playerId);
      if (!p || p.isSpectator) return;
      p.weaponLocked = true;
      const humans = room.players.filter((pl) => !pl.isCpu && !pl.isSpectator && pl.connected);
      if (humans.length > 0 && humans.every((h) => h.weaponLocked)) {
        startBattle(room);
      } else {
        broadcastRoom(room);
      }
    });

    socket.on('game:input', (payload: unknown) => {
      if (!checkRate(meta, 'input') || !meta.roomCode || !meta.playerId) return;
      const room = rooms.get(meta.roomCode);
      if (!room || !room.engine || (room.phase !== 'PLAYING' && room.phase !== 'ROUND_END')) return;
      if (typeof payload !== 'object' || payload === null) return;
      const d = payload as Record<string, unknown>;
      let drawPoints: Array<{ x: number; y: number }> | undefined;
      if (Array.isArray(d.drawPoints) && d.drawPoints.length >= 2) {
        drawPoints = d.drawPoints
          .slice(0, 12)
          .filter(
            (pt): pt is { x: number; y: number } =>
              typeof pt === 'object' &&
              pt !== null &&
              typeof (pt as { x?: unknown }).x === 'number' &&
              typeof (pt as { y?: unknown }).y === 'number' &&
              Number.isFinite((pt as { x: number }).x) &&
              Number.isFinite((pt as { y: number }).y),
          )
          .map((pt) => ({
            x: Math.max(40, Math.min(1560, pt.x)),
            y: Math.max(40, Math.min(920, pt.y)),
          }));
        if (drawPoints.length < 2) drawPoints = undefined;
      }
      const input: FighterInput = {
        ...createEmptyInput(),
        moveX: typeof d.moveX === 'number' && Number.isFinite(d.moveX) ? Math.max(-1, Math.min(1, d.moveX)) : 0,
        jump: Boolean(d.jump),
        aimAngle: typeof d.aimAngle === 'number' && Number.isFinite(d.aimAngle) ? d.aimAngle : 0,
        leftAction: Boolean(d.leftAction),
        rightAction: Boolean(d.rightAction),
        ability: Boolean(d.ability),
        modeSwitch: Boolean(d.modeSwitch),
        polarityFlip: Boolean(d.polarityFlip),
        limp: Boolean(d.limp),
        interact: Boolean(d.interact),
        ...(drawPoints ? { drawPoints } : {}),
        seq: typeof d.seq === 'number' ? d.seq : undefined,
      };
      room.engine.setInput(meta.playerId, input);
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket, false);
      socketMeta.delete(socket.id);
    });
  });

  // Periodic stale room cleanup
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const room of Array.from(rooms.values())) {
      const noConnectedHumans = !room.players.some((p) => !p.isCpu && p.connected);
      if (noConnectedHumans && now - room.lastActivityAt > RECONNECT_GRACE_MS + 10_000) {
        destroyRoom(room);
      } else if (now - room.lastActivityAt > 30 * 60_000) {
        destroyRoom(room);
      }
    }
  }, 30_000);
  cleanupTimer.unref();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexFile = path.resolve(distDir, 'index.html');
      if (indexFile.startsWith(distDir + path.sep) && fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Build not found. Run npm run build first.');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MONO CHAOS server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'dev'})`);
  });

  const shutdown = () => {
    clearInterval(cleanupTimer);
    for (const room of Array.from(rooms.values())) destroyRoom(room);
    io.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error('Failed to start MONO CHAOS server:', err);
  process.exit(1);
});
