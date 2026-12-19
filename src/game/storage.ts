import type { QualityLevel, TouchControlMode, WeaponId, WeaponSkin } from '../shared/types.ts';
import { WEAPONS_BY_ID } from '../shared/weapons.ts';

const SETTINGS_KEY = 'mono_chaos_settings_v1';
const MASTERY_KEY = 'mono_chaos_mastery_v1';
const PROFILE_KEY = 'mono_chaos_profile_v1';

export interface UserSettings {
  quality: QualityLevel;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  touchControls: TouchControlMode;
  screenShake: boolean;
  reducedFlash: boolean;
  autoPickup: boolean;
}

export interface WeaponMasteryEntry {
  xp: number;
  matches: number;
  wins: number;
  kos: number;
  skin: WeaponSkin;
}

export type MasteryMap = Partial<Record<WeaponId, WeaponMasteryEntry>>;

export interface UserProfile {
  name: string;
  favoriteWeapon: WeaponId;
  favorites?: WeaponId[];
  recentWeapons?: WeaponId[];
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  quality: 'HIGH',
  bgmVolume: 0.48,
  sfxVolume: 0.72,
  muted: false,
  touchControls: 'AUTO',
  screenShake: true,
  reducedFlash: false,
  autoPickup: true,
};

export interface QualityPreset {
  label: string;
  maxDpr: number;
  maxParticles: number;
  maxSplats: number;
  maxTrails: number;
  particleScale: number;
  splatLife: number;
  wobbleLines: boolean;
  paperGrain: boolean;
  bgDetail: number; // 0..2
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  ULTRA_LOW: {
    label: 'ULTRA LOW',
    maxDpr: 1.0,
    maxParticles: 65,
    maxSplats: 28,
    maxTrails: 20,
    particleScale: 0.35,
    splatLife: 6,
    wobbleLines: false,
    paperGrain: false,
    bgDetail: 0,
  },
  LOW: {
    label: 'LOW',
    maxDpr: 1.0,
    maxParticles: 150,
    maxSplats: 70,
    maxTrails: 40,
    particleScale: 0.6,
    splatLife: 11,
    wobbleLines: false,
    paperGrain: true,
    bgDetail: 1,
  },
  MEDIUM: {
    label: 'MEDIUM',
    maxDpr: 1.25,
    maxParticles: 320,
    maxSplats: 140,
    maxTrails: 70,
    particleScale: 0.85,
    splatLife: 18,
    wobbleLines: true,
    paperGrain: true,
    bgDetail: 1,
  },
  HIGH: {
    label: 'HIGH',
    maxDpr: 1.5,
    maxParticles: 560,
    maxSplats: 240,
    maxTrails: 110,
    particleScale: 1.0,
    splatLife: 28,
    wobbleLines: true,
    paperGrain: true,
    bgDetail: 2,
  },
  ULTRA: {
    label: 'ULTRA',
    maxDpr: 2.0,
    maxParticles: 900,
    maxSplats: 380,
    maxTrails: 160,
    particleScale: 1.35,
    splatLife: 40,
    wobbleLines: true,
    paperGrain: true,
    bgDetail: 2,
  },
};

export function loadSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      ...DEFAULT_USER_SETTINGS,
      ...parsed,
      quality: parsed.quality && parsed.quality in QUALITY_PRESETS ? parsed.quality : 'HIGH',
      autoPickup: typeof parsed.autoPickup === 'boolean' ? parsed.autoPickup : DEFAULT_USER_SETTINGS.autoPickup,
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveSettings(settings: UserSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { name: 'PLAYER', favoriteWeapon: 'HAMMER', favorites: [], recentWeapons: [] };
    const p = JSON.parse(raw) as Partial<UserProfile>;
    return {
      name: typeof p.name === 'string' && p.name.trim() ? p.name.slice(0, 14) : 'PLAYER',
      favoriteWeapon: p.favoriteWeapon && p.favoriteWeapon in WEAPONS_BY_ID ? p.favoriteWeapon : 'HAMMER',
      favorites: Array.isArray(p.favorites) ? p.favorites.filter((id): id is WeaponId => id in WEAPONS_BY_ID) : [],
      recentWeapons: Array.isArray(p.recentWeapons) ? p.recentWeapons.filter((id): id is WeaponId => id in WEAPONS_BY_ID).slice(0, 8) : [],
    };
  } catch {
    return { name: 'PLAYER', favoriteWeapon: 'HAMMER', favorites: [], recentWeapons: [] };
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore
  }
}

export function toggleFavoriteWeapon(weaponId: WeaponId): WeaponId[] {
  const profile = loadProfile();
  const list = new Set<WeaponId>(profile.favorites ?? []);
  if (list.has(weaponId)) list.delete(weaponId);
  else list.add(weaponId);
  const next = Array.from(list);
  saveProfile({ ...profile, favorites: next });
  return next;
}

export function recordRecentWeapon(weaponId: WeaponId): WeaponId[] {
  const profile = loadProfile();
  const next = [weaponId, ...(profile.recentWeapons ?? []).filter((id) => id !== weaponId)].slice(0, 8);
  saveProfile({ ...profile, recentWeapons: next, favoriteWeapon: weaponId });
  return next;
}

export function loadMastery(): MasteryMap {
  try {
    const raw = localStorage.getItem(MASTERY_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as MasteryMap;
  } catch {
    return {};
  }
}

export function saveMastery(map: MasteryMap): void {
  try {
    localStorage.setItem(MASTERY_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function getMasteryEntry(map: MasteryMap, weaponId: WeaponId): WeaponMasteryEntry {
  return (
    map[weaponId] ?? {
      xp: 0,
      matches: 0,
      wins: 0,
      kos: 0,
      skin: 'DEFAULT',
    }
  );
}

export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.round(55 * Math.pow(level - 1, 1.38));
}

export function getMasteryLevel(xp: number): number {
  for (let lv = 30; lv >= 1; lv -= 1) {
    if (xp >= xpForLevel(lv)) return lv;
  }
  return 1;
}

export function getMasteryTitle(weaponId: WeaponId, xp: number): string {
  return getMasteryLevel(xp) >= 20 ? WEAPONS_BY_ID[weaponId].masteryTitle : '';
}

export const MASTERY_MILESTONES = [
  { level: 1, label: '基本武器' },
  { level: 5, label: '白黒反転スキン' },
  { level: 10, label: '専用エフェクト' },
  { level: 15, label: '専用勝利モーション' },
  { level: 20, label: '専用称号' },
  { level: 30, label: 'マスタリースキン' },
] as const;

export function awardMasteryXp(
  weaponId: WeaponId,
  gainedXp: number,
  didWin: boolean,
  kos: number,
): { map: MasteryMap; prevLevel: number; newLevel: number; entry: WeaponMasteryEntry } {
  const map = loadMastery();
  const prev = getMasteryEntry(map, weaponId);
  const prevLevel = getMasteryLevel(prev.xp);
  const next: WeaponMasteryEntry = {
    xp: prev.xp + Math.max(10, Math.round(gainedXp)),
    matches: prev.matches + 1,
    wins: prev.wins + (didWin ? 1 : 0),
    kos: prev.kos + kos,
    skin: prev.skin,
  };
  map[weaponId] = next;
  saveMastery(map);
  return { map, prevLevel, newLevel: getMasteryLevel(next.xp), entry: next };
}
