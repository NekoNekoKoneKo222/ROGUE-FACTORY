export type GameMode =
  | 'DESKTOP_BRAWL'
  | 'LAST_PROCESS'
  | 'SYSTEM_CAPTURE'
  | 'VIRUS_INVASION'
  | 'TRAINING';

export type MapId = 'DESKTOP_PRIME' | 'DUAL_MONITOR' | 'SERVER_RACK';

export type CpuDifficulty = 'EASY' | 'NORMAL' | 'HARD';

export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';

export type WallpaperTheme = 'GRAPHITE' | 'BLUEPRINT' | 'SLATE';

export type StickmanAnimState =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Jump'
  | 'Fall'
  | 'Land'
  | 'Punch'
  | 'Grab'
  | 'Carry'
  | 'Throw'
  | 'Hurt'
  | 'Ragdoll'
  | 'GetUp'
  | 'KO'
  | 'DoubleJump'
  | 'WallSlide'
  | 'WallClimb'
  | 'Slide'
  | 'Hang'
  | 'Kick'
  | 'AirAttack'
  | 'Dodge';

export type AppType =
  | 'PAINT'
  | 'NOTEPAD'
  | 'CALCULATOR'
  | 'EXPLORER'
  | 'TERMINAL'
  | 'TASK_MANAGER'
  | 'BROWSER'
  | 'MEDIA_PLAYER';

export type BaseWeaponType = 'TXT' | 'ZIP' | 'PNG' | 'MP3' | 'EXE' | 'GIF';

export type FusedWeaponType =
  | 'EXPLOSIVE_TEXT'
  | 'ORBIT_SHIELD'
  | 'HOMING_SONIC'
  | 'DATA_SHURIKEN'
  | 'SHOCK_HAMMER'
  | 'FIREWALL_BOOMERANG'
  | 'VIRUS_ZIP'
  | 'OVERCLOCK_BLADE';

export type WeaponId = BaseWeaponType | FusedWeaponType;

export type WindowSizeClass = 'SMALL' | 'MEDIUM' | 'LARGE';

export type SystemEventType =
  | 'BLUE_SCREEN'
  | 'LOW_MEMORY'
  | 'GRAVITY_ERROR'
  | 'FILE_CORRUPTION'
  | 'POPUP_STORM'
  | 'SYSTEM_UPDATE'
  | 'CURSOR_INVASION';

export type CharacterId =
  | 'BLACK'
  | 'GREEN'
  | 'RED'
  | 'BLUE'
  | 'YELLOW'
  | 'PURPLE'
  | 'ORANGE'
  | 'PINK'
  | 'GRAY'
  | 'MAGENTA'
  | 'NAVY'
  | 'WHITE'
  | 'LIME'
  | 'CYAN'
  | 'BROWN'
  | 'SILVER'
  | 'TEAL'
  | 'GOLD';

export type TeamId = 0 | 1; // 0 = Blue Team, 1 = Orange Team (for SYSTEM_CAPTURE)

export interface RagdollLimbSnapshot {
  id: string;
  x: number;
  y: number;
  angle: number;
  w: number;
  h: number;
  kind: 'head' | 'torso' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg';
}

export interface BuffState {
  damageMult: number;
  speedMult: number;
  defenseMult: number;
  jumpMult: number;
  expiresAt: number;
  label: string;
}

export interface WeaponInventoryItem {
  uid: string;
  weaponId: WeaponId;
  name: string;
  durability?: number;
  maxDurability?: number;
}

export interface PlayerSnapshot {
  id: string;
  name: string;
  characterId: CharacterId;
  color: string;
  trimColor?: string;
  colorVariant?: 1 | 2 | 3 | 4;
  isCpu: boolean;
  cpuDifficulty?: CpuDifficulty;
  connected: boolean;
  team: TeamId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aimAngle: number;
  crouching: boolean;
  grounded: boolean;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  shieldHp: number;
  shieldMaxHp: number;
  shieldBrokenUntil: number;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;
  dashCooldown: number;
  attackCooldown: number;
  specialCooldown: number;
  specialMaxCooldown: number;
  chargeRatio: number; // 0..1 while charging Shift+LMB
  isCharging: boolean;
  passiveGauge: number; // 0..100 normalized gauge (Spirit / Static / Rhythm etc.)
  passiveStacks: number; // e.g. GREEN rhythm combo 0..5, BLUE chill stacks 0..3
  passiveReady: boolean; // empowered next attack ready
  passiveLabel: string;
  comboStep: number; // RED 0..2 rush punch step
  slowed: boolean;
  speedBoosted: boolean;
  playingMusic: boolean;
  stealthActive: boolean;
  bubbleShieldHp: number;
  counterReflectTimer: number;
  possessingWindowId: string | null;
  hangingWindowId: string | null;
  resizingWindowId: string | null;
  grabAnchorX: number | null;
  grabAnchorY: number | null;
  airJumpsLeft: number;
  wallContact: -1 | 0 | 1;
  grabbedWindowId: string | null;
  anim: StickmanAnimState;
  animTime: number;
  ragdollLimbs: RagdollLimbSnapshot[] | null;
  equippedWeapon: WeaponId | null;
  inventory: WeaponInventoryItem[];
  kos: number;
  deaths: number;
  damageDealt: number;
  captures: number;
  cycles: number; // Virtual currency for Browser shop
  buff: BuffState | null;
  orbitShieldAngle: number;
  mediaPlaying: boolean;
  ping: number;
}

export interface WindowSnapshot {
  id: string;
  appType: AppType;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  vx: number;
  vy: number;
  mass: number;
  sizeClass: WindowSizeClass;
  hp: number;
  maxHp: number;
  ownerId: string | null;
  minimized: boolean;
  maximized: boolean;
  crashed: boolean;
  grabbedBy: string | null;
  isPopup?: boolean;
  isMetal?: boolean;
  heatedTimer?: number;
  frozenTimer?: number;
  disabledTimer?: number;
  vibrateTimer?: number;
  stickyTimer?: number;
  occupantIds?: string[];
}

export interface FilePickupSnapshot {
  id: string;
  weaponId: BaseWeaponType;
  x: number;
  y: number;
  vy: number;
  label: string;
}

export interface ProjectileSnapshot {
  id: string;
  ownerId: string;
  kind:
    | 'TEXT_SLASH'
    | 'ZIP_BOMB'
    | 'SONIC_WAVE'
    | 'GIF_BOOMERANG'
    | 'NOTEPAD_BULLET'
    | 'EXPLOSIVE_TEXT'
    | 'HOMING_SONIC'
    | 'MEDIA_PULSE'
    | 'DATA_SHURIKEN'
    | 'FIREWALL_BOOMERANG'
    | 'VIRUS_SPIT'
    | 'FIREBALL'
    | 'NOTE_SHOT'
    | 'SOUND_WAVE'
    | 'ICE_SHOT'
    | 'SPARK_SHOT'
    | 'VOID_BULLET'
    | 'SPACE_BURST'
    | 'BOMB_THROW'
    | 'STRING_WHIP'
    | 'METAL_SHOT'
    | 'GLITCH_BULLET'
    | 'SHADOW_KNIFE'
    | 'LIGHT_SHOT'
    | 'SLIME_SHOT'
    | 'GIANT_SLIME'
    | 'BARRIER_SHOT'
    | 'METEOR_ROCK'
    | 'MIRROR_SHARD'
    | 'TOOL_SHOT'
    | 'CLOCK_NEEDLE'
    | 'TURRET_SHOT'
    | 'ICON_THROW';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  text?: string;
  color: string;
  returning?: boolean;
  life: number;
  noteVariant?: number;
  bounces?: number;
  chargeRatio?: number;
}

export interface IceWallSnapshot {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  life: number;
  maxLife: number;
}

export interface PortalPairSnapshot {
  id: string;
  ownerId: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface BeamSnapshot {
  id: string;
  ownerId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  color: string;
  accentColor: string;
  life: number;
  maxLife: number;
}

export interface LightningArcSnapshot {
  id: string;
  ownerId: string;
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

export interface SummonSnapshot {
  id: string;
  ownerId: string;
  kind: 'CLONE' | 'TURRET' | 'REMOTE_BOMB' | 'STONE_PILLAR' | 'AFTERIMAGE' | 'REFLECT_WALL' | 'MIRROR_WALL';
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  color: string;
  life: number;
  maxLife: number;
}

export interface FieldZoneSnapshot {
  id: string;
  ownerId: string;
  kind: 'STRING_NET' | 'STICKY_SLIME' | 'TIME_SLOW';
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface TetherSnapshot {
  id: string;
  ownerId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
}

export interface DesktopIconSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  broken: boolean;
  kind: 'FILE' | 'FOLDER' | 'SHORTCUT';
}

export interface WallpaperCrack {
  id: string;
  x: number;
  y: number;
  size: number;
  life: number;
}

export interface PaintShapeSnapshot {
  id: string;
  ownerId: string;
  kind: 'rect' | 'circle' | 'line';
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  color: string;
  hp: number;
  maxHp: number;
}

export interface VirusSnapshot {
  id: string;
  kind: 'TROJAN' | 'WORM' | 'RANSOM_CORE';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  facing: 1 | -1;
}

export interface CaptureZoneSnapshot {
  id: 'CPU' | 'RAM' | 'STORAGE';
  x: number;
  y: number;
  w: number;
  h: number;
  owner: TeamId | null;
  progress: number; // -100 (orange) to +100 (blue)
}

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  kind: 'FOLDER' | 'MONITOR' | 'RACK' | 'RECYCLE';
  oneWay?: boolean;
}

export interface ActiveEventState {
  type: SystemEventType;
  label: string;
  description: string;
  phase: 'WARNING' | 'ACTIVE';
  remaining: number;
}

export interface CursorBossState {
  active: boolean;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  grabbingWindowId: string | null;
  clicking: boolean;
}

export interface ProcessEntry {
  pid: string;
  ownerId: string;
  name: string;
  kind: 'WINDOW' | 'PAINT' | 'MEDIA' | 'SHIELD';
  memoryMb: number;
  hp: number;
  maxHp: number;
}

export interface MatchEventFX {
  id: string;
  type:
    | 'HIT'
    | 'KO'
    | 'WINDOW_BREAK'
    | 'EXPLOSION'
    | 'REFLECT'
    | 'TEXT_POP'
    | 'HEAL'
    | 'SONIC'
    | 'EVENT_NOTICE'
    | 'PURCHASE'
    | 'BEAM'
    | 'FIREBALL'
    | 'NOTE'
    | 'CHORD'
    | 'PUNCH_ARC'
    | 'KICK'
    | 'GROUND_SMASH'
    | 'ICE_FREEZE'
    | 'ICE_WALL'
    | 'LIGHTNING'
    | 'OVERCHARGE'
    | 'PORTAL_WARP'
    | 'SPACE_BURST';
  x: number;
  y: number;
  value?: string | number;
  color?: string;
  size?: number;
  time: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  severity: 'info' | 'warning' | 'error' | 'success';
}

export interface GameSnapshot {
  tick: number;
  phase: 'LOBBY' | 'PLAYING' | 'FINISHED';
  mode: GameMode;
  mapId: MapId;
  timeRemaining: number;
  elapsed: number;
  gravityDir: 1 | -1;
  safeZoneLeft: number;
  safeZoneRight: number;
  teamScores: [number, number];
  virusWave: number;
  virusRemaining: number;
  winnerId: string | null;
  winnerTeam: TeamId | null;
  winnerLabel: string | null;
  activeEvent: ActiveEventState | null;
  lowMemory: boolean;
  blueScreen: boolean;
  cursorBoss: CursorBossState;
  players: PlayerSnapshot[];
  windows: WindowSnapshot[];
  pickups: FilePickupSnapshot[];
  projectiles: ProjectileSnapshot[];
  paintShapes: PaintShapeSnapshot[];
  viruses: VirusSnapshot[];
  captureZones: CaptureZoneSnapshot[];
  platforms: PlatformDef[];
  iceWalls: IceWallSnapshot[];
  portals: PortalPairSnapshot[];
  beams: BeamSnapshot[];
  lightningArcs: LightningArcSnapshot[];
  summons: SummonSnapshot[];
  zones: FieldZoneSnapshot[];
  tethers: TetherSnapshot[];
  desktopIcons: DesktopIconSnapshot[];
  wallpaperCracks: WallpaperCrack[];
  taskbarDamagedTimer: number;
  fx: MatchEventFX[];
}

export interface PlayerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  jumpPressed: boolean;
  crouch: boolean;
  aimAngle: number;
  attackPressed: boolean;
  attackHeld: boolean;
  shiftHeld?: boolean;
  chargeHeld?: boolean;
  chargeReleased?: boolean;
  grabPressed: boolean;
  throwPressed: boolean;
  kickPressed?: boolean;
  specialPressed: boolean;
  dashPressed: boolean;
  interactPressed: boolean;
  possessPressed?: boolean;
  switchClonePressed?: boolean;
}

export type AppCommand =
  | { kind: 'PAINT_SPAWN'; shape: 'rect' | 'circle' | 'line'; w: number; h: number; color: string }
  | { kind: 'NOTEPAD_FIRE'; text: string }
  | { kind: 'CALC_EVAL'; expr: string }
  | { kind: 'EXPLORER_EQUIP'; uid: string }
  | { kind: 'EXPLORER_FUSE'; uidA: string; uidB: string }
  | { kind: 'EXPLORER_DROP'; uid: string }
  | { kind: 'TERMINAL_CMD'; command: string }
  | { kind: 'TASK_KILL'; pid: string }
  | { kind: 'BROWSER_BUY'; itemId: 'MEDKIT' | 'ENERGY_CELL' | 'TXT' | 'ZIP' | 'PNG' | 'MP3' | 'EXE' | 'GIF' }
  | { kind: 'MEDIA_TOGGLE'; playing: boolean }
  | { kind: 'WINDOW_ACTION'; windowId: string; action: 'MINIMIZE' | 'MAXIMIZE' | 'RELAUNCH' };

export interface CommandResult {
  ok: boolean;
  message: string;
  appType?: AppType;
  data?: Record<string, unknown>;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  characterId: CharacterId;
  color: string;
  trimColor?: string;
  colorVariant?: 1 | 2 | 3 | 4;
  isHost: boolean;
  isCpu: boolean;
  connected: boolean;
  team: TeamId;
  ping: number;
}

export interface RoomState {
  code: string;
  hostId: string;
  phase: 'LOBBY' | 'PLAYING' | 'FINISHED';
  mode: GameMode;
  mapId: MapId;
  cpuFill: boolean;
  cpuDifficulty: CpuDifficulty;
  maxPlayers: number;
  players: LobbyPlayerInfo[];
}
