import {
  AppType,
  BaseWeaponType,
  CpuDifficulty,
  GameMode,
  MapId,
  PlatformDef,
  SystemEventType,
  WeaponId,
  WindowSizeClass,
} from './types';

export const WORLD_WIDTH = 1440;
export const WORLD_HEIGHT = 820;
export const FLOOR_Y = 768; // BREAK OS タスクバー床の上端
export const WALL_THICKNESS = 60;
export const FIXED_DT = 1 / 60;
export const MAX_PLAYERS = 8;
export const MAX_WINDOWS = 16;
export const MAX_PAINT_PER_PLAYER = 5;
export const MAX_SHARDS = 160;
export const MAX_PROJECTILES = 70;
export const MATCH_DURATION_BRAWL = 300; // 5分
export const MATCH_DURATION_CAPTURE = 300;
export const MATCH_DURATION_LAST = 240;
export const MATCH_DURATION_VIRUS = 240;
export const CAPTURE_WIN_SCORE = 200;
export const RESPAWN_SECONDS = 3.0;
export const RESPAWN_INVULN_SECONDS = 2.0;

export interface CharacterPalette {
  id: string;
  name: string;
  hex: string; // 1P メインカラー
  alt: [string, string, string, string]; // 1P, 2P, 3P, 4P カラー
  trim: [string, string, string, string]; // アクセントライン / バンド色
}

export const PLAYER_COLORS: CharacterPalette[] = [
  {
    id: 'cobalt',
    name: 'コバルト',
    hex: '#3B82F6',
    alt: ['#3B82F6', '#93C5FD', '#1D4ED8', '#38BDF8'],
    trim: ['#FFFFFF', '#FDE047', '#F97316', '#0F172A'],
  },
  {
    id: 'orange',
    name: 'オレンジ',
    hex: '#F97316',
    alt: ['#F97316', '#FDBA74', '#EA580C', '#FB923C'],
    trim: ['#FFFFFF', '#22D3EE', '#FDE047', '#0F172A'],
  },
  {
    id: 'emerald',
    name: 'エメラルド',
    hex: '#10B981',
    alt: ['#10B981', '#6EE7B7', '#047857', '#84CC16'],
    trim: ['#FFFFFF', '#F472B6', '#FACC15', '#0F172A'],
  },
  {
    id: 'crimson',
    name: 'クリムゾン',
    hex: '#EF4444',
    alt: ['#EF4444', '#FCA5A5', '#B91C1C', '#FB7185'],
    trim: ['#FFFFFF', '#38BDF8', '#FDE047', '#0F172A'],
  },
  {
    id: 'amber',
    name: 'アンバー',
    hex: '#F59E0B',
    alt: ['#F59E0B', '#FDE68A', '#B45309', '#FACC15'],
    trim: ['#0F172A', '#3B82F6', '#FFFFFF', '#EF4444'],
  },
  {
    id: 'violet',
    name: 'バイオレット',
    hex: '#8B5CF6',
    alt: ['#8B5CF6', '#C4B5FD', '#6D28D9', '#A855F7'],
    trim: ['#FFFFFF', '#34D399', '#F472B6', '#FDE047'],
  },
  {
    id: 'cyan',
    name: 'シアン',
    hex: '#06B6D4',
    alt: ['#06B6D4', '#67E8F9', '#0E7490', '#2DD4BF'],
    trim: ['#FFFFFF', '#F97316', '#FDE047', '#0F172A'],
  },
  {
    id: 'rose',
    name: 'ローズ',
    hex: '#EC4899',
    alt: ['#EC4899', '#F9A8D4', '#BE185D', '#F43F5E'],
    trim: ['#FFFFFF', '#22D3EE', '#A3E635', '#0F172A'],
  },
];

export function resolvePaletteVariant(
  hexOrBase: string,
  variant: 1 | 2 | 3 | 4 = 1
): { color: string; trimColor: string; variant: 1 | 2 | 3 | 4 } {
  const lower = hexOrBase.toLowerCase();
  const palette =
    PLAYER_COLORS.find((p) => p.alt.some((a) => a.toLowerCase() === lower)) ??
    PLAYER_COLORS[0];
  const idx = Math.max(0, Math.min(3, variant - 1));
  return {
    color: palette.alt[idx],
    trimColor: palette.trim[idx],
    variant,
  };
}

export function assignUniquePlayerColors(
  baseColor: string,
  requestedVariant: 1 | 2 | 3 | 4,
  usedColors: Set<string>
): { color: string; trimColor: string; variant: 1 | 2 | 3 | 4 } {
  // First try requested variant
  const primary = resolvePaletteVariant(baseColor, requestedVariant);
  if (!usedColors.has(primary.color.toLowerCase())) {
    usedColors.add(primary.color.toLowerCase());
    return primary;
  }
  // If same base color is taken, shift to 2P / 3P / 4P alternate color!
  for (const v of [2, 3, 4, 1] as (1 | 2 | 3 | 4)[]) {
    const candidate = resolvePaletteVariant(baseColor, v);
    if (!usedColors.has(candidate.color.toLowerCase())) {
      usedColors.add(candidate.color.toLowerCase());
      return candidate;
    }
  }
  // Fallback to any unused palette color
  for (const pal of PLAYER_COLORS) {
    if (!usedColors.has(pal.hex.toLowerCase())) {
      usedColors.add(pal.hex.toLowerCase());
      return { color: pal.alt[0], trimColor: pal.trim[0], variant: 1 };
    }
  }
  return primary;
}

export const GAME_MODES: { id: GameMode; label: string; desc: string }[] = [
  { id: 'DESKTOP_BRAWL', label: 'デスクトップ乱闘', desc: '5分間KOバトル · 3秒復活' },
  { id: 'LAST_PROCESS', label: 'ラストプロセス', desc: '復活なし · 安全エリア縮小' },
  { id: 'SYSTEM_CAPTURE', label: 'システム占領', desc: '2チーム戦 · CPU / RAM / STORAGE' },
  { id: 'VIRUS_INVASION', label: 'ウイルス侵攻', desc: '協力PvE · ウイルス防衛戦' },
];

export const MAP_DEFS: Record<
  MapId,
  { name: string; desc: string; platforms: PlatformDef[]; captureZones: { id: 'CPU' | 'RAM' | 'STORAGE'; x: number; y: number }[] }
> = {
  DESKTOP_PRIME: {
    name: 'デスクトップ・プライム',
    desc: 'フォルダ足場が並ぶ基本のBREAK OS画面',
    platforms: [
      { id: 'p_recycle', x: 112, y: 726, w: 120, h: 18, label: 'ゴミ箱', kind: 'RECYCLE', oneWay: false },
      { id: 'p_left', x: 340, y: 580, w: 220, h: 20, label: 'Projects/', kind: 'FOLDER', oneWay: true },
      { id: 'p_mid', x: 720, y: 455, w: 260, h: 20, label: 'Kernel/', kind: 'FOLDER', oneWay: true },
      { id: 'p_right', x: 1100, y: 580, w: 220, h: 20, label: 'System/', kind: 'FOLDER', oneWay: true },
      { id: 'p_top_l', x: 430, y: 310, w: 180, h: 18, label: 'Cache/', kind: 'FOLDER', oneWay: true },
      { id: 'p_top_r', x: 1010, y: 310, w: 180, h: 18, label: 'Temp/', kind: 'FOLDER', oneWay: true },
    ],
    captureZones: [
      { id: 'CPU', x: 340, y: 540 },
      { id: 'RAM', x: 720, y: 415 },
      { id: 'STORAGE', x: 1100, y: 540 },
    ],
  },
  DUAL_MONITOR: {
    name: 'デュアルモニター',
    desc: '中央ブリッジで繋がれた2画面構成',
    platforms: [
      { id: 'dm_l1', x: 260, y: 590, w: 280, h: 20, label: 'モニター01', kind: 'MONITOR', oneWay: true },
      { id: 'dm_l2', x: 280, y: 380, w: 220, h: 18, label: 'ドック左', kind: 'FOLDER', oneWay: true },
      { id: 'dm_mid', x: 720, y: 510, w: 180, h: 20, label: 'HDMI橋', kind: 'MONITOR', oneWay: true },
      { id: 'dm_r1', x: 1180, y: 590, w: 280, h: 20, label: 'モニター02', kind: 'MONITOR', oneWay: true },
      { id: 'dm_r2', x: 1160, y: 380, w: 220, h: 18, label: 'ドック右', kind: 'FOLDER', oneWay: true },
      { id: 'dm_top', x: 720, y: 270, w: 200, h: 18, label: '同期バス', kind: 'RACK', oneWay: true },
    ],
    captureZones: [
      { id: 'CPU', x: 260, y: 550 },
      { id: 'RAM', x: 720, y: 470 },
      { id: 'STORAGE', x: 1180, y: 550 },
    ],
  },
  SERVER_RACK: {
    name: 'サーバーラック',
    desc: 'ウィンドウを積み上げやすい縦型多層ステージ',
    platforms: [
      { id: 'sr_1l', x: 290, y: 630, w: 220, h: 18, label: 'ブレードA1', kind: 'RACK', oneWay: true },
      { id: 'sr_1r', x: 1150, y: 630, w: 220, h: 18, label: 'ブレードB1', kind: 'RACK', oneWay: true },
      { id: 'sr_2m', x: 720, y: 525, w: 320, h: 20, label: 'コアスイッチ', kind: 'RACK', oneWay: true },
      { id: 'sr_3l', x: 360, y: 390, w: 210, h: 18, label: 'ブレードA2', kind: 'RACK', oneWay: true },
      { id: 'sr_3r', x: 1080, y: 390, w: 210, h: 18, label: 'ブレードB2', kind: 'RACK', oneWay: true },
      { id: 'sr_4m', x: 720, y: 260, w: 240, h: 18, label: 'ルートノード', kind: 'RACK', oneWay: true },
    ],
    captureZones: [
      { id: 'CPU', x: 290, y: 590 },
      { id: 'RAM', x: 720, y: 220 },
      { id: 'STORAGE', x: 1150, y: 590 },
    ],
  },
};

export interface WeaponDef {
  id: WeaponId;
  name: string;
  ext: string;
  damage: number;
  specialCooldown: number;
  attackCooldown: number;
  color: string;
  desc: string;
  isFused?: boolean;
}

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  TXT: {
    id: 'TXT',
    name: 'テキストブレード',
    ext: '.txt',
    damage: 8,
    attackCooldown: 0.2,
    specialCooldown: 4.5,
    color: '#38BDF8',
    desc: '高速連撃の近接剣 · Rキーで文字の斬撃波',
  },
  ZIP: {
    id: 'ZIP',
    name: 'ZIPボム',
    ext: '.zip',
    damage: 25,
    attackCooldown: 0.7,
    specialCooldown: 12,
    color: '#F97316',
    desc: '範囲爆発の投擲爆弾 · ウィンドウも吹き飛ばす (CT12秒)',
  },
  PNG: {
    id: 'PNG',
    name: 'イメージシールド',
    ext: '.png',
    damage: 6,
    attackCooldown: 0.45,
    specialCooldown: 6,
    color: '#10B981',
    desc: '耐久値60の盾 · しゃがみで投射物を反射',
  },
  MP3: {
    id: 'MP3',
    name: 'サウンドブラスター',
    ext: '.mp3',
    damage: 12,
    attackCooldown: 0.52,
    specialCooldown: 5,
    color: '#A855F7',
    desc: '強いノックバックの音波砲 · 複数物体を押し出す',
  },
  EXE: {
    id: 'EXE',
    name: 'エグゼキューター',
    ext: '.exe',
    damage: 10,
    attackCooldown: 0.48,
    specialCooldown: 20,
    color: '#EF4444',
    desc: 'ランダムな特殊プログラムを実行 (CT20秒)',
  },
  GIF: {
    id: 'GIF',
    name: 'GIFループ',
    ext: '.gif',
    damage: 6,
    attackCooldown: 0.58,
    specialCooldown: 5,
    color: '#EC4899',
    desc: 'ブーメラン · 1ヒット6ダメ / 最大4ヒット',
  },
  EXPLOSIVE_TEXT: {
    id: 'EXPLOSIVE_TEXT',
    name: '爆裂テキスト弾',
    ext: '.txz',
    damage: 18,
    attackCooldown: 0.42,
    specialCooldown: 7,
    color: '#FB923C',
    desc: '合成(.txt+.zip) · 着弾で爆発する文字弾',
    isFused: true,
  },
  ORBIT_SHIELD: {
    id: 'ORBIT_SHIELD',
    name: '回転シールド',
    ext: '.pngf',
    damage: 9,
    attackCooldown: 0.35,
    specialCooldown: 6,
    color: '#34D399',
    desc: '合成(.png+.gif) · 周囲を回る可動防御盾',
    isFused: true,
  },
  HOMING_SONIC: {
    id: 'HOMING_SONIC',
    name: '追尾音波砲',
    ext: '.mxe',
    damage: 14,
    attackCooldown: 0.55,
    specialCooldown: 9,
    color: '#C084FC',
    desc: '合成(.mp3+.exe) · 敵を自動追尾する音波弾',
    isFused: true,
  },
  DATA_SHURIKEN: {
    id: 'DATA_SHURIKEN',
    name: 'データ手裏剣',
    ext: '.gxt',
    damage: 9,
    attackCooldown: 0.28,
    specialCooldown: 4.5,
    color: '#F472B6',
    desc: '合成(.txt+.gif) · 高速で戻る連射ブレード',
    isFused: true,
  },
  SHOCK_HAMMER: {
    id: 'SHOCK_HAMMER',
    name: 'ショックハンマー',
    ext: '.mpz',
    damage: 20,
    attackCooldown: 0.65,
    specialCooldown: 9,
    color: '#FB7185',
    desc: '合成(.zip+.mp3) · 衝撃波を伴う重爆破',
    isFused: true,
  },
  FIREWALL_BOOMERANG: {
    id: 'FIREWALL_BOOMERANG',
    name: 'ファイアウォール環',
    ext: '.fwg',
    damage: 11,
    attackCooldown: 0.5,
    specialCooldown: 6,
    color: '#2DD4BF',
    desc: '合成(.png+.mp3) · 障壁を張る往復リング',
    isFused: true,
  },
  VIRUS_ZIP: {
    id: 'VIRUS_ZIP',
    name: 'ウイルス圧縮爆弾',
    ext: '.vzp',
    damage: 26,
    attackCooldown: 0.72,
    specialCooldown: 11,
    color: '#DC2626',
    desc: '合成(.zip+.exe) · 高威力の汚染グレネード',
    isFused: true,
  },
  OVERCLOCK_BLADE: {
    id: 'OVERCLOCK_BLADE',
    name: 'オーバークロック剣',
    ext: '.xtx',
    damage: 13,
    attackCooldown: 0.16,
    specialCooldown: 6,
    color: '#FACC15',
    desc: '合成(.txt+.exe) · 超高速コードカタナ',
    isFused: true,
  },
};

export const BASE_WEAPONS: BaseWeaponType[] = ['TXT', 'ZIP', 'PNG', 'MP3', 'EXE', 'GIF'];

export const APP_META: Record<AppType, { title: string; short: string; color: string; sizeClass: WindowSizeClass; w: number; h: number; hp: number }> = {
  PAINT: { title: 'ペイント', short: '描', color: '#EC4899', sizeClass: 'MEDIUM', w: 158, h: 108, hp: 75 },
  NOTEPAD: { title: 'メモ帳', short: '文', color: '#38BDF8', sizeClass: 'SMALL', w: 122, h: 86, hp: 50 },
  CALCULATOR: { title: '電卓', short: '算', color: '#F59E0B', sizeClass: 'SMALL', w: 114, h: 90, hp: 55 },
  EXPLORER: { title: 'ファイル管理', short: '箱', color: '#EAB308', sizeClass: 'LARGE', w: 196, h: 126, hp: 115 },
  TERMINAL: { title: 'ターミナル', short: 'CLI', color: '#10B981', sizeClass: 'MEDIUM', w: 164, h: 104, hp: 85 },
  TASK_MANAGER: { title: 'タスク管理', short: '管理', color: '#6366F1', sizeClass: 'LARGE', w: 188, h: 120, hp: 105 },
  BROWSER: { title: 'ブラウザ', short: '店', color: '#3B82F6', sizeClass: 'LARGE', w: 204, h: 128, hp: 110 },
  MEDIA_PLAYER: { title: 'メディア', short: '音', color: '#A855F7', sizeClass: 'MEDIUM', w: 154, h: 96, hp: 75 },
};

export const WINDOW_DAMAGE_BY_CLASS: Record<WindowSizeClass | 'MAXIMIZED', number> = {
  SMALL: 8,
  MEDIUM: 15,
  LARGE: 25,
  MAXIMIZED: 35,
};

export const SYSTEM_EVENT_META: Record<SystemEventType, { label: string; desc: string; duration: number }> = {
  BLUE_SCREEN: { label: 'ブルースクリーン', desc: '画面が青くなり配置がシャッフル', duration: 6 },
  LOW_MEMORY: { label: 'メモリ不足', desc: '新規ウィンドウ生成が不可', duration: 10 },
  GRAVITY_ERROR: { label: '重力異常', desc: '重力の向きが反転', duration: 9 },
  FILE_CORRUPTION: { label: 'ファイル破損', desc: '一部ファイル武器が変化', duration: 7 },
  POPUP_STORM: { label: 'ポップアップ嵐', desc: '小型ウィンドウが大量落下', duration: 8 },
  SYSTEM_UPDATE: { label: 'システム更新', desc: 'デスクトップが一部再構築', duration: 7 },
  CURSOR_INVASION: { label: 'カーソル襲来', desc: '巨大NPCカーソルが窓を投げ飛ばす', duration: 12 },
};

export const BROWSER_SHOP_ITEMS = [
  { id: 'MEDKIT' as const, name: '修復パッチキット', cost: 40, desc: 'HPを即時 +45 回復' },
  { id: 'ENERGY_CELL' as const, name: 'コンデンサセル', cost: 30, desc: 'エネルギーを +60 回復' },
  { id: 'TXT' as const, name: 'テキストブレード (.txt)', cost: 35, desc: '高速連撃の剣' },
  { id: 'ZIP' as const, name: 'ZIPボム (.zip)', cost: 65, desc: '範囲爆発の投擲爆弾' },
  { id: 'PNG' as const, name: 'イメージシールド (.png)', cost: 50, desc: '耐久60の反射盾' },
  { id: 'MP3' as const, name: 'サウンドブラスター (.mp3)', cost: 55, desc: '高ノックバック音波砲' },
  { id: 'GIF' as const, name: 'GIFループ (.gif)', cost: 50, desc: '最大4ヒットのブーメラン' },
  { id: 'EXE' as const, name: 'エグゼキューター (.exe)', cost: 75, desc: 'ランダム特殊効果' },
];

export const TERMINAL_COSTS: Record<string, { cost: number; cd: number; desc: string }> = {
  'gravity reverse': { cost: 35, cd: 10, desc: '6秒間、重力を反転させる' },
  'spawn window': { cost: 25, cd: 5, desc: '近くに物理ウィンドウを生成' },
  'shield enable': { cost: 30, cd: 8, desc: 'シールドを50まで回復' },
  'repair self': { cost: 40, cd: 12, desc: '自分のHPを +35 回復' },
  'process scan': { cost: 15, cd: 5, desc: '敵やファイルの状況をスキャン' },
};

export const CPU_NAMES = [
  'KRNL-01',
  'DAEMON-2',
  'BYTE-FOX',
  'SYNC-BOT',
  'CACHE-X',
  'NODE-9',
  'TASK-IV',
];

export const CPU_CONFIG: Record<CpuDifficulty, { react: number; accuracy: number; aggression: number }> = {
  EASY: { react: 0.55, accuracy: 0.45, aggression: 0.4 },
  NORMAL: { react: 0.25, accuracy: 0.72, aggression: 0.68 },
  HARD: { react: 0.08, accuracy: 0.92, aggression: 0.88 },
};
