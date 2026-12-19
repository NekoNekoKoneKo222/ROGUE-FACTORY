import { ALL_ANOMALY_IDS } from './anomalies.ts';
import {
  DEFAULT_MATCH_SECONDS,
  DEFAULT_ROUND_SECONDS,
  DEFAULT_WIN_POINTS,
  FIGHTER_PALETTE,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from './types.ts';
import type {
  CpuDifficulty,
  GameMode,
  LobbyPlayer,
  RoomSettings,
  WeaponId,
  WeaponSkin,
} from './types.ts';
import { WEAPON_IDS } from './weapons.ts';

export const CPU_NAMES = [
  'SUMI',
  'KAGE',
  'SHIRO',
  'KURO',
  'FUDE',
  'BOKU',
  'TEN',
  'SEN',
] as const;

export function createDefaultSettings(mode: GameMode = 'QUICK'): RoomSettings {
  return {
    mode,
    mapId: mode === 'TRAINING' ? 'ROOFTOP' : 'ROOFTOP',
    maxPlayers: mode === 'TRAINING' ? 2 : 4,
    winPoints: mode === 'TRAINING' ? 99 : DEFAULT_WIN_POINTS,
    matchSeconds: mode === 'TRAINING' ? 9999 : DEFAULT_MATCH_SECONDS,
    roundSeconds: mode === 'TRAINING' ? 9999 : DEFAULT_ROUND_SECONDS,
    cpuDifficulty: 'NORMAL',
    autoFillCpu: true,
    anomaliesEnabled: mode === 'FREE',
    enabledAnomalies: [...ALL_ANOMALY_IDS],
  };
}

export function sanitizeName(raw: unknown, fallback = 'PLAYER'): string {
  if (typeof raw !== 'string') return fallback;
  // Strip control characters and collapse whitespace
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 14);
}

export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function isValidMode(v: unknown): v is GameMode {
  return v === 'QUICK' || v === 'TEAM' || v === 'FREE' || v === 'TRAINING';
}

export function isValidDifficulty(v: unknown): v is CpuDifficulty {
  return v === 'EASY' || v === 'NORMAL' || v === 'HARD';
}

export function isValidSkin(v: unknown): v is WeaponSkin {
  return v === 'DEFAULT' || v === 'INVERTED' || v === 'MASTERY';
}

export function clampPlayersCount(n: number): number {
  if (!Number.isFinite(n)) return 4;
  return Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, Math.round(n)));
}

export function pickRandomWeapon(exclude?: WeaponId): WeaponId {
  const pool = exclude ? WEAPON_IDS.filter((w) => w !== exclude) : WEAPON_IDS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function makeCpuPlayer(id: string, slot: number, team: 'A' | 'B'): LobbyPlayer {
  return {
    id,
    name: `${CPU_NAMES[slot % CPU_NAMES.length]}`,
    isCpu: true,
    isHost: false,
    isSpectator: false,
    connected: true,
    ready: true,
    team,
    slot,
    color: FIGHTER_PALETTE[slot % FIGHTER_PALETTE.length],
    weaponId: pickRandomWeapon(),
    weaponLocked: true,
    weaponSkin: 'DEFAULT',
    masteryLevel: 1,
    title: '',
  };
}

export function assignBalancedSlots(players: LobbyPlayer[]): void {
  const active = players.filter((p) => !p.isSpectator);
  active.forEach((p, idx) => {
    p.slot = idx;
    p.color = FIGHTER_PALETTE[idx % FIGHTER_PALETTE.length];
  });
}

export function syncAutoFillCpus(players: LobbyPlayer[], settings: RoomSettings): LobbyPlayer[] {
  let list = [...players];
  if (!settings.autoFillCpu) return list;
  const target = clampPlayersCount(settings.maxPlayers);
  const nonSpec = () => list.filter((p) => !p.isSpectator);

  // Remove excess CPUs first
  while (nonSpec().length > target) {
    const cpuIdx = [...list].reverse().findIndex((p) => p.isCpu);
    if (cpuIdx === -1) break;
    list.splice(list.length - 1 - cpuIdx, 1);
  }

  // Add CPUs to reach target
  while (nonSpec().length < target) {
    const countA = nonSpec().filter((p) => p.team === 'A').length;
    const countB = nonSpec().filter((p) => p.team === 'B').length;
    const team: 'A' | 'B' = countA <= countB ? 'A' : 'B';
    const slot = nonSpec().length;
    list.push(makeCpuPlayer(`cpu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, slot, team));
  }

  assignBalancedSlots(list);
  return list;
}
