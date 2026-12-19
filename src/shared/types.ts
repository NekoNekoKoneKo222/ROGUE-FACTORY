export const FIXED_DT = 1000 / 60;
export const SERVER_SNAPSHOT_HZ = 20;
export const SERVER_SNAPSHOT_MS = 1000 / SERVER_SNAPSHOT_HZ;
export const MAX_PLAYERS = 8;
export const MIN_PLAYERS = 2;
export const WEAPON_SELECT_SECONDS = 15;
export const DEFAULT_ROUND_SECONDS = 30;
export const DEFAULT_MATCH_SECONDS = 300;
export const DEFAULT_WIN_POINTS = 5;
export const MAX_HP = 100;
export const MAX_IMPACT = 300;
export const POLARITY_COOLDOWN_MS = 5000;
export const RECONNECT_GRACE_MS = 30000;

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 960;
export const DEATH_MARGIN_X = 340;
export const DEATH_MARGIN_TOP = 380;
export const DEATH_MARGIN_BOTTOM = 260;

export const CAT_TERRAIN = 0x0001;
export const CAT_WHITE_WALL = 0x0002;
export const CAT_BLACK_WALL = 0x0004;
export const CAT_FIGHTER = 0x0008;
export const CAT_WEAPON = 0x0010;
export const CAT_PROJECTILE = 0x0020;

export type Polarity = 'BLACK' | 'WHITE';

export type WeaponId =
  | 'HAMMER'
  | 'BOXING'
  | 'RECOIL_CANNON'
  | 'FAN'
  | 'PLUNGER'
  | 'SPRING'
  | 'UMBRELLA'
  | 'FISHING_ROD'
  | 'MAGNET'
  | 'CHAIR'
  | 'BALLOON'
  | 'TRAMPOLINE'
  | 'VACUUM'
  | 'ROCKET'
  | 'RUBBER_ROPE'
  | 'SHIELD'
  | 'BLACK_HOLE'
  | 'REVERSE_MIRROR'
  | 'STONE'
  | 'SUCTION'
  | 'GRAVITY'
  | 'ICE'
  | 'GLUE'
  | 'WEIGHT'
  | 'RUBBER'
  | 'WHEEL'
  | 'PENCIL'
  | 'PORTAL'
  | 'ZIPPER'
  | 'PROPELLER'
  | 'PUPPET'
  | 'BONELESS'
  | 'STATUE'
  | 'STRETCH'
  | 'COPY'
  | 'REMOTE'
  | 'CLOCK'
  | 'SWAP'
  | 'ERASER'
  | 'PAINT'
  | 'EMPTY_HAND';

export type WeaponCategory =
  | 'ALL'
  | 'ATTACK'
  | 'MOVEMENT'
  | 'PHYSICS'
  | 'RAGDOLL'
  | 'TERRAIN'
  | 'TRICK'
  | 'SPECIAL';

export type SuctionMode = 'PRECISE' | 'AVERAGE';
export type SuctionTargetKind = 'NONE' | 'STATIC' | 'DYNAMIC' | 'ENTITY';
export type WeightMode = 'LIGHT' | 'NORMAL' | 'HEAVY';
export type BonelessMode = 'HARD' | 'SOFT' | 'LIQUID';
export type PaintInk =
  | 'GRAY'
  | 'RED'
  | 'BLUE'
  | 'YELLOW'
  | 'GREEN'
  | 'PURPLE'
  | 'MIX_BOUNCE'
  | 'MIX_SLIP_PULL'
  | 'MIX_DELAY_BOUNCE'
  | 'MIX_CYCLE';

export interface PhysicsLabSettings {
  cooldownsDisabled: boolean;
  gravityOverride: boolean;
  gravityAngle: number; // radians, PI/2 = normal down
  freezeCpu: boolean;
  slowMo: boolean;
}

export type WeaponSkin = 'DEFAULT' | 'INVERTED' | 'MASTERY';

export type MapId =
  | 'ROOFTOP'
  | 'FACTORY'
  | 'BALANCE'
  | 'GLASS_WORLD'
  | 'TRAIN'
  | 'INVERSION';

export type AnomalyId =
  | 'NO_GRAVITY'
  | 'HEAVY_HEAD'
  | 'LONG_ARM'
  | 'ICE_WORLD'
  | 'SUPER_BOUNCE'
  | 'ONE_LEG'
  | 'MAGNET'
  | 'GIANT'
  | 'REVERSE'
  | 'NO_BONES';

export type GameMode = 'QUICK' | 'TEAM' | 'FREE' | 'TRAINING';

export type CpuDifficulty = 'EASY' | 'NORMAL' | 'HARD';

export type MatchPhase =
  | 'LOBBY'
  | 'WEAPON_SELECT'
  | 'PLAYING'
  | 'ROUND_END'
  | 'RESULTS';

export type ColorStage =
  | 'MONOCHROME'
  | 'FIRST COLOR'
  | 'AWAKENING'
  | 'COLOR CHAOS'
  | 'FULL COLOR'
  | 'OVERCOLOR';

export type QualityLevel = 'ULTRA_LOW' | 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';

export type TouchControlMode = 'AUTO' | 'ON' | 'OFF';

export const BODY_PART_NAMES = [
  'head',
  'torso',
  'pelvis',
  'upperArmL',
  'lowerArmL',
  'upperArmR',
  'lowerArmR',
  'upperLegL',
  'lowerLegL',
  'upperLegR',
  'lowerLegR',
] as const;

export type BodyPartName = (typeof BODY_PART_NAMES)[number];

export interface FighterInput {
  moveX: number; // -1..1
  jump: boolean;
  aimAngle: number; // radians
  leftAction: boolean; // punch / hold to grab left
  rightAction: boolean; // punch / hold to grab right
  ability: boolean; // Q
  modeSwitch: boolean; // R (weapon-specific mode toggle)
  polarityFlip: boolean; // E
  limp: boolean; // Shift
  interact: boolean; // F pickup / drop-throw weapon
  drawPoints?: Array<{ x: number; y: number }>; // PENCIL stroke (sanitized server-side)
  seq?: number;
}

export function createEmptyInput(): FighterInput {
  return {
    moveX: 0,
    jump: false,
    aimAngle: 0,
    leftAction: false,
    rightAction: false,
    ability: false,
    modeSwitch: false,
    polarityFlip: false,
    limp: false,
    interact: false,
  };
}

export interface RoomSettings {
  mode: GameMode;
  mapId: MapId | 'RANDOM';
  maxPlayers: number;
  winPoints: number;
  matchSeconds: number;
  roundSeconds: number;
  cpuDifficulty: CpuDifficulty;
  autoFillCpu: boolean;
  anomaliesEnabled: boolean;
  enabledAnomalies: AnomalyId[];
}

export interface LobbyPlayer {
  id: string;
  name: string;
  isCpu: boolean;
  isHost: boolean;
  isSpectator: boolean;
  connected: boolean;
  ready: boolean;
  team: 'A' | 'B';
  slot: number;
  color: string;
  weaponId: WeaponId;
  weaponLocked: boolean;
  weaponSkin: WeaponSkin;
  masteryLevel: number;
  title: string;
}

export interface RoomState {
  code: string;
  phase: MatchPhase;
  settings: RoomSettings;
  players: LobbyPlayer[];
  weaponSelectRemaining: number;
  activeMapId: MapId;
  isOnline: boolean;
}

export interface PartSnapshot {
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
  r?: number;
}

export interface FighterSnapshot {
  id: string;
  name: string;
  isCpu: boolean;
  team: 'A' | 'B';
  slot: number;
  color: string;
  hp: number;
  maxHp: number;
  impact: number;
  alive: boolean;
  score: number;
  polarity: Polarity;
  polarityCd: number;
  polarityMaxCd: number;
  airJumpsLeft?: number;
  stunTimer: number;
  limp: boolean;
  sitting: boolean;
  squash: number; // -0.35..0.35 visual only
  facing: 1 | -1;
  aimAngle: number;
  heldWeaponId: string | null;
  heldWeaponType: WeaponId | null;
  chosenWeapon: WeaponId;
  weaponSkin: WeaponSkin;
  masteryLevel: number;
  title: string;
  abilityCd: number;
  abilityMaxCd: number;
  abilityActive: boolean;
  magnetMode: 'ATTRACT' | 'REPEL';
  stoneHeavy: boolean;
  suctionOn: boolean;
  suctionMode: SuctionMode;
  suctionActive: boolean;
  suctionTargetKind: SuctionTargetKind;
  suctionNormalX: number;
  suctionNormalY: number;
  suctionGravX: number;
  suctionGravY: number;
  suctionCd: number;
  gravActive?: boolean;
  weightMode?: WeightMode;
  massScale?: number;
  rubberOn?: boolean;
  wheelOn?: boolean;
  bonelessMode?: BonelessMode;
  statueActive?: boolean;
  propellerActive?: boolean;
  stretchActive?: boolean;
  stretchAngle?: number;
  stretchDist?: number;
  remoteInverted?: boolean;
  remoteJumpInverted?: boolean;
  frozen?: boolean;
  paintInk?: PaintInk;
  hasErasedPlat?: boolean;
  puppetActive?: boolean;
  iceSlideMode?: boolean;
  glued?: boolean;
  grabbingL: boolean;
  grabbingR: boolean;
  invuln: boolean;
  shielding: boolean;
  mirroring: boolean;
  fallingFast: boolean;
  celebrating: boolean;
  parts: PartSnapshot[];
}

export interface WeaponSnapshot {
  id: string;
  type: WeaponId;
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
  holderId: string | null;
  ownerId: string;
  skin: WeaponSkin;
  durability: number;
  maxDurability: number;
  color: string;
  heavy: boolean;
  open: boolean;
  active: boolean;
}

export type PlatformKind =
  | 'SOLID'
  | 'ONEWAY'
  | 'CONVEYOR'
  | 'MOVING'
  | 'CRUSHER'
  | 'SEESAW'
  | 'GLASS'
  | 'WHITE_PASS'
  | 'BLACK_PASS'
  | 'TRAMPOLINE'
  | 'TRAIN_CAR';

export interface PlatformSnapshot {
  id: string;
  kind: PlatformKind;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  hp?: number;
  maxHp?: number;
  broken?: boolean;
  crumbling?: number; // 0..1 warning before collapse
  conveyorSpeed?: number;
  telegraph?: number; // 0..1 crusher or inversion warning
  superBounce?: boolean;
  colorHex?: string;
  isPencil?: boolean;
  zipped?: boolean;
  iced?: boolean;
}

export type ProjectileKind =
  | 'CANNONBALL'
  | 'SHOCKWAVE'
  | 'TORNADO'
  | 'PLUNGER_DART'
  | 'HOOK'
  | 'BLACK_HOLE'
  | 'WIND_PUFF'
  | 'ROPE_DART'
  | 'UPDRAFT';

export interface ProjectileSnapshot {
  id: string;
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  ownerId: string;
  color: string;
  life: number;
  maxLife: number;
  awakened: boolean;
}

export interface TetherSnapshot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'PLUNGER' | 'FISHING' | 'RUBBER' | 'GRAB' | 'PUPPET' | 'GLUE';
  color: string;
  tension: number;
}

export interface PortalSnapshot {
  id: string;
  ownerId: string;
  pairIndex: 0 | 1;
  x: number;
  y: number;
  a: number;
  nx: number;
  ny: number;
  life: number;
  maxLife: number;
  color: string;
  shared: boolean;
}

export interface PaintPatchSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ink: PaintInk;
  life: number;
  maxLife: number;
  color: string;
  cyclePhase: number;
}

export interface IceZoneSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  life: number;
  maxLife: number;
}

export interface TimeZoneSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface CloneSnapshot {
  id: string;
  ownerId: string;
  color: string;
  life: number;
  maxLife: number;
  parts: PartSnapshot[];
}

export type GameEvent =
  | { type: 'ink'; x: number; y: number; vx: number; vy: number; color: string; count: number; forceColor?: boolean; size?: number }
  | { type: 'splat'; platformId: string; lx: number; ly: number; r: number; color: string }
  | { type: 'hit'; x: number; y: number; intensity: number; word?: string; color: string }
  | { type: 'sound'; name: SoundName; volume?: number; pitch?: number }
  | { type: 'ko'; x: number; y: number; victimId: string; victimName: string; color: string }
  | { type: 'break'; x: number; y: number; w: number; h: number; color: string }
  | { type: 'awaken'; level: number; stage: ColorStage; x?: number; y?: number }
  | { type: 'trail'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; fancy?: boolean }
  | { type: 'shock'; x: number; y: number; r: number; color: string }
  | { type: 'flip'; x: number; y: number; polarity: Polarity };

export type SoundName =
  | 'punch'
  | 'weaponHit'
  | 'fall'
  | 'spring'
  | 'wind'
  | 'ink'
  | 'break'
  | 'awaken'
  | 'victory'
  | 'defeat'
  | 'grab'
  | 'throw'
  | 'cannon'
  | 'polarity'
  | 'pickup'
  | 'countdown'
  | 'ko'
  | 'rocket'
  | 'blackhole';

export interface PlayerMatchStat {
  id: string;
  name: string;
  isCpu: boolean;
  team: 'A' | 'B';
  color: string;
  weaponId: WeaponId;
  title: string;
  score: number;
  kos: number;
  damageDealt: number;
  throws: number;
  rank: number;
}

export interface WorldSnapshot {
  tick: number;
  time: number;
  phase: MatchPhase;
  mode: GameMode;
  mapId: MapId;
  round: number;
  roundTimer: number;
  matchTimer: number;
  suddenDeath: boolean;
  overcolor: boolean;
  colorLevel: number;
  colorStage: ColorStage;
  timeScale: number;
  windX: number;
  inversionTelegraph: number;
  invertedState: boolean;
  activeAnomalies: AnomalyId[];
  teamScoreA: number;
  teamScoreB: number;
  winPoints: number;
  roundWinnerText: string | null;
  roundWinnerColor: string | null;
  matchWinnerText: string | null;
  fighters: FighterSnapshot[];
  weapons: WeaponSnapshot[];
  platforms: PlatformSnapshot[];
  projectiles: ProjectileSnapshot[];
  tethers: TetherSnapshot[];
  portals?: PortalSnapshot[];
  paintPatches?: PaintPatchSnapshot[];
  iceZones?: IceZoneSnapshot[];
  timeZones?: TimeZoneSnapshot[];
  clones?: CloneSnapshot[];
  events: GameEvent[];
  stats?: PlayerMatchStat[];
}

export const FIGHTER_PALETTE = [
  '#D93829', // Vermilion Ink
  '#1D56B8', // Cobalt Ink
  '#E09112', // Marigold Ink
  '#14805A', // Emerald Ink
  '#C42B7B', // Magenta Ink
  '#0E7C86', // Teal Ink
  '#D65A1A', // Persimmon Ink
  '#5243C2', // Indigo Ink
] as const;

export const TEAM_COLORS = {
  A: '#D93829',
  B: '#1D56B8',
} as const;
