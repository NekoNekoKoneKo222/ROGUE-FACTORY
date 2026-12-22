import Matter from 'matter-js';
import {
  APP_META,
  assignUniquePlayerColors,
  BASE_WEAPONS,
  BROWSER_SHOP_ITEMS,
  CAPTURE_WIN_SCORE,
  CPU_CONFIG,
  CPU_NAMES,
  FLOOR_Y,
  GAME_MODES,
  MAP_DEFS,
  MATCH_DURATION_BRAWL,
  MATCH_DURATION_CAPTURE,
  MATCH_DURATION_LAST,
  MATCH_DURATION_VIRUS,
  MAX_PAINT_PER_PLAYER,
  MAX_PROJECTILES,
  MAX_WINDOWS,
  PLAYER_COLORS,
  RESPAWN_INVULN_SECONDS,
  RESPAWN_SECONDS,
  SYSTEM_EVENT_META,
  TERMINAL_COSTS,
  WALL_THICKNESS,
  WEAPON_DEFS,
  WINDOW_DAMAGE_BY_CLASS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants';
import { resolveFusion } from './fusion';
import { evaluateSafeArithmetic } from './safeMath';
import { AbilityActor, AbilityController, AbilityHost, AbilityVirusRef, AbilityWindowRef } from './characters/AbilityController';
import { DEFAULT_CHARACTER_ID, getCharacterDef, pickCpuCharacterId, resolveCharacterColors } from './characters/CharacterRegistry';
import { ExtendedProjectileMeta, ProjectileDamageGroup, ProjectileManager } from './characters/ProjectileManager';
import { createPlayerAbilityState, createWindowAbilityStatus, PlayerAbilityState, StatusEffectManager, WindowAbilityStatus } from './characters/StatusEffectManager';
import {
  ActiveEventState,
  AppCommand,
  AppType,
  BaseWeaponType,
  BeamSnapshot,
  CaptureZoneSnapshot,
  CharacterId,
  CommandResult,
  CpuDifficulty,
  CursorBossState,
  DesktopIconSnapshot,
  FieldZoneSnapshot,
  FilePickupSnapshot,
  GameMode,
  GameSnapshot,
  IceWallSnapshot,
  LightningArcSnapshot,
  MapId,
  MatchEventFX,
  PaintShapeSnapshot,
  PlatformDef,
  PlayerInput,
  PlayerSnapshot,
  PortalPairSnapshot,
  ProcessEntry,
  ProjectileSnapshot,
  RagdollLimbSnapshot,
  StickmanAnimState,
  SummonSnapshot,
  SystemEventType,
  TeamId,
  TetherSnapshot,
  VirusSnapshot,
  WallpaperCrack,
  WeaponId,
  WeaponInventoryItem,
  WindowSizeClass,
  WindowSnapshot,
} from './types';

// Collision categories
const CAT_WORLD = 0x0001;
const CAT_PLAYER = 0x0002;
const CAT_WINDOW = 0x0004;
const CAT_RAGDOLL = 0x0008;
const CAT_PAINT = 0x0010;

interface InternalRagdoll {
  limbs: Record<'head' | 'torso' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg', { body: Matter.Body; w: number; h: number }>;
  constraints: Matter.Constraint[];
  timer: number;
  getUpTimer: number;
}

interface InternalPlayer {
  id: string;
  name: string;
  characterId: CharacterId;
  color: string;
  trimColor: string;
  colorVariant: 1 | 2 | 3 | 4;
  isCpu: boolean;
  cpuDifficulty: CpuDifficulty;
  connected: boolean;
  team: TeamId;
  body: Matter.Body;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aimAngle: number;
  crouching: boolean;
  grounded: boolean;
  coyoteTimer: number;
  dropThroughTimer: number;
  airJumpsLeft: number;
  wallContact: -1 | 0 | 1;
  wallSlideTimer: number;
  slideTimer: number;
  kickTimer: number;
  dodgeTimer: number;
  possessingWindowId: string | null;
  hangingWindowId: string | null;
  resizingWindowId: string | null;
  grabAnchorX: number | null;
  grabAnchorY: number | null;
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
  dashActiveTimer: number;
  attackCooldown: number;
  specialCooldown: number;
  hurtTimer: number;
  landTimer: number;
  punchTimer: number;
  throwTimer: number;
  grabbedWindowId: string | null;
  grabConstraint: Matter.Constraint | null;
  anim: StickmanAnimState;
  animTime: number;
  ragdoll: InternalRagdoll | null;
  equippedUid: string | null;
  inventory: WeaponInventoryItem[];
  kos: number;
  deaths: number;
  damageDealt: number;
  captures: number;
  cycles: number;
  buff: {
    damageMult: number;
    speedMult: number;
    defenseMult: number;
    jumpMult: number;
    expiresAt: number;
    label: string;
  } | null;
  orbitShieldAngle: number;
  mediaPlaying: boolean;
  mediaPulseTimer: number;
  terminalCooldowns: Record<string, number>;
  lastHitBy: string | null;
  lastHitAt: number;
  hitStreak: number;
  hitStreakResetAt: number;
  ability: PlayerAbilityState;
  input: PlayerInput;
  aiState: {
    decisionTimer: number;
    targetId: string | null;
    mode: 'SEEK_WEAPON' | 'CHASE' | 'COMBAT' | 'GRAB_WINDOW' | 'THROW_WINDOW' | 'EVADE' | 'CAPTURE' | 'DEFEND';
    jumpWait: number;
    strafeDir: 1 | -1;
    chargeTimer: number;
  };
  ping: number;
}

interface InternalWindow {
  id: string;
  appType: AppType;
  title: string;
  body: Matter.Body;
  w: number;
  h: number;
  baseW: number;
  baseH: number;
  mass: number;
  sizeClass: WindowSizeClass;
  hp: number;
  maxHp: number;
  ownerId: string | null;
  minimized: boolean;
  maximized: boolean;
  crashed: boolean;
  grabbedBy: string | null;
  thrownBy: string | null;
  thrownTimer: number;
  isPopup: boolean;
  isMetal: boolean;
  status: WindowAbilityStatus;
  occupantIds: string[];
}

interface InternalProjectile {
  id: string;
  ownerId: string;
  kind: ProjectileSnapshot['kind'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseVx: number;
  baseVy: number;
  angle: number;
  radius: number;
  damage: number;
  knockback: number;
  life: number;
  maxLife: number;
  text?: string;
  color: string;
  hitIds: Set<string>;
  hitCount: number;
  maxHits: number;
  returning?: boolean;
  explodes?: boolean;
  homing?: boolean;
  pushesWindows?: boolean;
  meta?: ExtendedProjectileMeta;
}

interface InternalIceWall {
  id: string;
  ownerId: string;
  body: Matter.Body;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  life: number;
  maxLife: number;
}

interface InternalSummon extends SummonSnapshot {
  attackTimer: number;
  body?: Matter.Body;
}

interface InternalPaint {
  id: string;
  ownerId: string;
  kind: 'rect' | 'circle' | 'line';
  body: Matter.Body;
  w: number;
  h: number;
  color: string;
  hp: number;
  maxHp: number;
}

interface InternalVirus {
  id: string;
  kind: 'TROJAN' | 'WORM' | 'RANSOM_CORE';
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  facing: 1 | -1;
  attackTimer: number;
}

const DEFAULT_INPUT: PlayerInput = {
  left: false,
  right: false,
  jump: false,
  jumpPressed: false,
  crouch: false,
  aimAngle: 0,
  attackPressed: false,
  attackHeld: false,
  shiftHeld: false,
  chargeHeld: false,
  chargeReleased: false,
  grabPressed: false,
  throwPressed: false,
  kickPressed: false,
  specialPressed: false,
  dashPressed: false,
  interactPressed: false,
  possessPressed: false,
  switchClonePressed: false,
};

let seqCounter = 1;
function nextId(prefix: string): string {
  seqCounter += 1;
  return `${prefix}_${seqCounter}`;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export class SimulationEngine {
  private engine: Matter.Engine;
  private world: Matter.World;
  private platforms: PlatformDef[] = [];
  private platformBodies: Matter.Body[] = [];
  private players: Map<string, InternalPlayer> = new Map();
  private windows: Map<string, InternalWindow> = new Map();
  private pickups: Map<string, FilePickupSnapshot & { age: number }> = new Map();
  private projectiles: Map<string, InternalProjectile> = new Map();
  private paintShapes: Map<string, InternalPaint> = new Map();
  private viruses: Map<string, InternalVirus> = new Map();
  private iceWalls: Map<string, InternalIceWall> = new Map();
  private portals: PortalPairSnapshot[] = [];
  private beams: BeamSnapshot[] = [];
  private lightningArcs: LightningArcSnapshot[] = [];
  private summons: Map<string, InternalSummon> = new Map();
  private zones: FieldZoneSnapshot[] = [];
  private tethers: TetherSnapshot[] = [];
  private desktopIcons: DesktopIconSnapshot[] = [];
  private wallpaperCracks: WallpaperCrack[] = [];
  private taskbarDamagedTimer = 0;
  private captureZones: CaptureZoneSnapshot[] = [];
  private fxQueue: MatchEventFX[] = [];
  private statusMgr = new StatusEffectManager();
  private projectileMgr = new ProjectileManager();
  private abilityCtrl = new AbilityController();

  public phase: 'LOBBY' | 'PLAYING' | 'FINISHED' = 'LOBBY';
  public mode: GameMode = 'DESKTOP_BRAWL';
  public mapId: MapId = 'DESKTOP_PRIME';
  private tickCount = 0;
  private elapsed = 0;
  private timeRemaining = MATCH_DURATION_BRAWL;
  private gravityDir: 1 | -1 = 1;
  private gravityRevertAt = 0;
  private safeZoneLeft = 24;
  private safeZoneRight = WORLD_WIDTH - 24;
  private teamScores: [number, number] = [0, 0];
  private virusWave = 0;
  private virusSpawnTimer = 0;
  private pickupSpawnTimer = 2.0;
  private eventCooldown = 18;
  private activeEvent: ActiveEventState | null = null;
  private popupSpawnTimer = 0;
  private lowMemory = false;
  private blueScreen = false;
  private cursorBoss: CursorBossState = {
    active: false,
    x: WORLD_WIDTH / 2,
    y: 120,
    targetX: WORLD_WIDTH / 2,
    targetY: 360,
    grabbingWindowId: null,
    clicking: false,
  };
  private winnerId: string | null = null;
  private winnerTeam: TeamId | null = null;
  private winnerLabel: string | null = null;

  public onNotify?: (title: string, body: string, severity: 'info' | 'warning' | 'error' | 'success') => void;
  public onFx?: (fx: MatchEventFX) => void;

  constructor() {
    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1.55, scale: 0.001 },
      positionIterations: 4,
      velocityIterations: 3,
      enableSleeping: false,
    });
    this.world = this.engine.world;
    this.buildArena(this.mapId);
  }

  private emitFx(fx: Omit<MatchEventFX, 'id' | 'time'>) {
    const entry: MatchEventFX = { ...fx, id: nextId('fx'), time: this.elapsed };
    this.fxQueue.push(entry);
    if (this.fxQueue.length > 48) this.fxQueue.shift();
    if (this.onFx) this.onFx(entry);
  }

  private notify(title: string, body: string, severity: 'info' | 'warning' | 'error' | 'success' = 'info') {
    if (this.onNotify) this.onNotify(title, body, severity);
  }

  private clearDynamicBodies() {
    for (const w of this.windows.values()) {
      Matter.World.remove(this.world, w.body);
    }
    this.windows.clear();

    for (const p of this.paintShapes.values()) {
      Matter.World.remove(this.world, p.body);
    }
    this.paintShapes.clear();

    for (const pl of this.players.values()) {
      this.releaseGrab(pl);
      this.clearRagdoll(pl);
      Matter.World.remove(this.world, pl.body);
    }
    this.players.clear();

    this.pickups.clear();
    this.projectiles.clear();
    this.viruses.clear();
    for (const iw of this.iceWalls.values()) Matter.World.remove(this.world, iw.body);
    this.iceWalls.clear();
    for (const s of this.summons.values()) {
      if (s.body) Matter.World.remove(this.world, s.body);
    }
    this.summons.clear();
    this.portals = [];
    this.beams = [];
    this.lightningArcs = [];
    this.zones = [];
    this.tethers = [];
    this.desktopIcons = [];
    this.wallpaperCracks = [];
    this.taskbarDamagedTimer = 0;
    this.fxQueue = [];
  }

  public destroy() {
    this.clearDynamicBodies();
    Matter.World.clear(this.world, false);
    Matter.Engine.clear(this.engine);
  }

  private buildArena(mapId: MapId) {
    for (const b of this.platformBodies) {
      Matter.World.remove(this.world, b);
    }
    this.platformBodies = [];

    this.mapId = mapId;
    const def = MAP_DEFS[mapId];
    this.platforms = def.platforms;

    // Static outer walls & taskbar floor
    const floor = Matter.Bodies.rectangle(WORLD_WIDTH / 2, FLOOR_Y + WALL_THICKNESS / 2, WORLD_WIDTH + 120, WALL_THICKNESS, {
      isStatic: true,
      friction: 0.9,
      restitution: 0.08,
      label: 'floor',
      collisionFilter: { category: CAT_WORLD },
    });
    const ceiling = Matter.Bodies.rectangle(WORLD_WIDTH / 2, -WALL_THICKNESS / 2, WORLD_WIDTH + 120, WALL_THICKNESS, {
      isStatic: true,
      friction: 0.5,
      restitution: 0.25,
      label: 'ceiling',
      collisionFilter: { category: CAT_WORLD },
    });
    const leftWall = Matter.Bodies.rectangle(-WALL_THICKNESS / 2, WORLD_HEIGHT / 2, WALL_THICKNESS, WORLD_HEIGHT + 160, {
      isStatic: true,
      friction: 0.3,
      restitution: 0.35,
      label: 'wall_left',
      collisionFilter: { category: CAT_WORLD },
    });
    const rightWall = Matter.Bodies.rectangle(WORLD_WIDTH + WALL_THICKNESS / 2, WORLD_HEIGHT / 2, WALL_THICKNESS, WORLD_HEIGHT + 160, {
      isStatic: true,
      friction: 0.3,
      restitution: 0.35,
      label: 'wall_right',
      collisionFilter: { category: CAT_WORLD },
    });

    this.platformBodies.push(floor, ceiling, leftWall, rightWall);

    for (const plat of this.platforms) {
      const body = Matter.Bodies.rectangle(plat.x, plat.y, plat.w, plat.h, {
        isStatic: true,
        friction: 0.85,
        restitution: 0.1,
        label: `plat_${plat.id}`,
        collisionFilter: { category: CAT_WORLD },
      });
      this.platformBodies.push(body);
    }

    Matter.World.add(this.world, this.platformBodies);

    this.captureZones = def.captureZones.map((cz) => ({
      id: cz.id,
      x: cz.x,
      y: cz.y,
      w: 150,
      h: 72,
      owner: null,
      progress: 0,
    }));
  }

  public startMatch(config: {
    mode: GameMode;
    mapId: MapId;
    players: { id: string; name: string; characterId?: CharacterId; color: string; colorVariant?: 1 | 2 | 3 | 4; isCpu: boolean; cpuDifficulty?: CpuDifficulty; team?: TeamId }[];
  }) {
    this.clearDynamicBodies();
    this.buildArena(config.mapId);

    this.mode = config.mode;
    this.phase = 'PLAYING';
    this.tickCount = 0;
    this.elapsed = 0;
    this.gravityDir = 1;
    this.gravityRevertAt = 0;
    this.engine.gravity.y = 1.55;
    this.safeZoneLeft = 24;
    this.safeZoneRight = WORLD_WIDTH - 24;
    this.teamScores = [0, 0];
    this.virusWave = 0;
    this.virusSpawnTimer = 1.2;
    this.pickupSpawnTimer = 1.5;
    this.eventCooldown = config.mode === 'TRAINING' ? 9999 : 16;
    this.activeEvent = null;
    this.lowMemory = false;
    this.blueScreen = false;
    this.cursorBoss = {
      active: false,
      x: WORLD_WIDTH / 2,
      y: 120,
      targetX: WORLD_WIDTH / 2,
      targetY: 360,
      grabbingWindowId: null,
      clicking: false,
    };
    this.winnerId = null;
    this.winnerTeam = null;
    this.winnerLabel = null;

    this.timeRemaining =
      config.mode === 'DESKTOP_BRAWL'
        ? MATCH_DURATION_BRAWL
        : config.mode === 'SYSTEM_CAPTURE'
        ? MATCH_DURATION_CAPTURE
        : config.mode === 'LAST_PROCESS'
        ? MATCH_DURATION_LAST
        : config.mode === 'VIRUS_INVASION'
        ? MATCH_DURATION_VIRUS
        : 999;

    const count = config.players.length;
    const usedColors = new Set<string>();
    config.players.forEach((p, idx) => {
      const spawnX = count === 1 ? WORLD_WIDTH / 2 : 180 + (idx * (WORLD_WIDTH - 360)) / Math.max(1, count - 1);
      const team: TeamId = p.team ?? ((idx % 2) as TeamId);
      const charId: CharacterId = p.characterId ?? (p.isCpu ? pickCpuCharacterId(idx) : DEFAULT_CHARACTER_ID);
      const charCols = resolveCharacterColors(charId, p.colorVariant ?? 1);
      const baseColor = p.characterId ? charCols.color : p.color;
      const resolved = assignUniquePlayerColors(baseColor, p.colorVariant ?? 1, usedColors);
      this.spawnPlayerInternal(
        p.id,
        p.name,
        charId,
        p.characterId ? charCols.color : resolved.color,
        p.characterId ? charCols.trimColor : resolved.trimColor,
        p.colorVariant ?? resolved.variant,
        p.isCpu,
        p.cpuDifficulty ?? 'NORMAL',
        spawnX,
        FLOOR_Y - 120,
        team
      );
    });

    // Spawn interactive/throwable desktop icons
    this.desktopIcons = [
      { id: nextId('ic'), label: 'BREAK_OS', x: 56, y: 112, vx: 0, vy: 0, color: '#3B82F6', broken: false, kind: 'SHORTCUT' },
      { id: nextId('ic'), label: 'Users', x: 56, y: 196, vx: 0, vy: 0, color: '#F59E0B', broken: false, kind: 'FOLDER' },
      { id: nextId('ic'), label: 'Logs', x: 56, y: 280, vx: 0, vy: 0, color: '#64748B', broken: false, kind: 'FILE' },
      { id: nextId('ic'), label: 'Manual', x: 56, y: 364, vx: 0, vy: 0, color: '#10B981', broken: false, kind: 'FILE' },
    ];

    // Give everyone a starting file weapon so action starts immediately!
    let wIdx = 0;
    for (const pl of this.players.values()) {
      const starter: BaseWeaponType = BASE_WEAPONS[wIdx % 3 === 0 ? 0 : wIdx % 3 === 1 ? 5 : 3];
      wIdx += 1;
      const item: WeaponInventoryItem = {
        uid: nextId('wp'),
        weaponId: starter,
        name: WEAPON_DEFS[starter].name,
      };
      pl.inventory.push(item);
      pl.equippedUid = item.uid;
      if (config.mode === 'TRAINING') {
        // Extra starter files in Training mode for instant fusion testing
        const extraA: WeaponInventoryItem = { uid: nextId('wp'), weaponId: 'ZIP', name: WEAPON_DEFS.ZIP.name };
        const extraB: WeaponInventoryItem = { uid: nextId('wp'), weaponId: 'PNG', name: WEAPON_DEFS.PNG.name };
        pl.inventory.push(extraA, extraB);
        pl.cycles = 300;
      }
    }

    // Spawn initial interactive BREAK OS windows across the desktop
    const initialWindows: { app: AppType; x: number; y: number }[] = [
      { app: 'NOTEPAD', x: 320, y: 500 },
      { app: 'EXPLORER', x: 720, y: 360 },
      { app: 'PAINT', x: 1090, y: 500 },
      { app: 'CALCULATOR', x: 520, y: 690 },
      { app: 'TERMINAL', x: 920, y: 690 },
      { app: 'MEDIA_PLAYER', x: 1210, y: 690 },
      { app: 'TASK_MANAGER', x: 430, y: 230 },
      { app: 'BROWSER', x: 1010, y: 230 },
    ];
    for (const iw of initialWindows) {
      this.spawnWindow(iw.app, iw.x, iw.y, null, false);
    }

    // Direct pickup file weapons (.txt / .zip / .png / .mp3 / .gif / .exe) — no app screens
    this.spawnPickup(420, 490, 'TXT');
    this.spawnPickup(720, 290, 'ZIP');
    this.spawnPickup(1020, 490, 'PNG');
    this.spawnPickup(620, 680, 'GIF');
    this.spawnPickup(830, 680, 'MP3');

    if (this.mode === 'VIRUS_INVASION') {
      this.spawnVirusWave();
    }

    const modeLabel = GAME_MODES.find((m) => m.id === this.mode)?.label ?? this.mode;
    this.notify('BREAK OS 起動', `${modeLabel} · ${MAP_DEFS[config.mapId].name}`, 'success');
  }

  private spawnPlayerInternal(
    id: string,
    name: string,
    characterId: CharacterId,
    color: string,
    trimColor: string,
    colorVariant: 1 | 2 | 3 | 4,
    isCpu: boolean,
    cpuDifficulty: CpuDifficulty,
    x: number,
    y: number,
    team: TeamId
  ): InternalPlayer {
    const body = Matter.Bodies.rectangle(x, y, 28, 62, {
      friction: 0.0,
      frictionAir: 0.02,
      restitution: 0.0,
      inertia: Infinity,
      density: 0.0022,
      label: `player_${id}`,
      collisionFilter: {
        category: CAT_PLAYER,
        mask: CAT_WORLD | CAT_WINDOW | CAT_PAINT,
      },
    });
    Matter.World.add(this.world, body);

    const player: InternalPlayer = {
      id,
      name,
      characterId,
      color,
      trimColor,
      colorVariant,
      isCpu,
      cpuDifficulty,
      connected: true,
      team,
      body,
      vx: 0,
      vy: 0,
      facing: 1,
      aimAngle: 0,
      crouching: false,
      grounded: false,
      coyoteTimer: 0,
      dropThroughTimer: 0,
      airJumpsLeft: 1,
      wallContact: 0,
      wallSlideTimer: 0,
      slideTimer: 0,
      kickTimer: 0,
      dodgeTimer: 0,
      possessingWindowId: null,
      hangingWindowId: null,
      resizingWindowId: null,
      grabAnchorX: null,
      grabAnchorY: null,
      hp: 100,
      maxHp: 100,
      energy: 100,
      maxEnergy: 100,
      shieldHp: 60,
      shieldMaxHp: 60,
      shieldBrokenUntil: 0,
      alive: true,
      respawnTimer: 0,
      invulnTimer: RESPAWN_INVULN_SECONDS,
      dashCooldown: 0,
      dashActiveTimer: 0,
      attackCooldown: 0,
      specialCooldown: 0,
      hurtTimer: 0,
      landTimer: 0,
      punchTimer: 0,
      throwTimer: 0,
      grabbedWindowId: null,
      grabConstraint: null,
      anim: 'Idle',
      animTime: 0,
      ragdoll: null,
      equippedUid: null,
      inventory: [],
      kos: 0,
      deaths: 0,
      damageDealt: 0,
      captures: 0,
      cycles: 50,
      buff: null,
      orbitShieldAngle: 0,
      mediaPlaying: false,
      mediaPulseTimer: 0,
      terminalCooldowns: {},
      lastHitBy: null,
      lastHitAt: 0,
      hitStreak: 0,
      hitStreakResetAt: 0,
      ability: createPlayerAbilityState(characterId),
      input: { ...DEFAULT_INPUT },
      aiState: {
        decisionTimer: 0.2,
        targetId: null,
        mode: 'CHASE',
        jumpWait: 0,
        strafeDir: 1,
        chargeTimer: 0,
      },
      ping: isCpu ? 0 : 12,
    };

    this.players.set(id, player);
    return player;
  }

  public addLatePlayer(id: string, name: string, color: string, colorVariant: 1 | 2 | 3 | 4 = 1, characterId: CharacterId = DEFAULT_CHARACTER_ID) {
    if (this.players.has(id)) {
      const existing = this.players.get(id)!;
      existing.connected = true;
      return existing;
    }
    const idx = this.players.size;
    const cols = resolveCharacterColors(characterId, colorVariant);
    return this.spawnPlayerInternal(
      id,
      name,
      characterId,
      cols.color || color || PLAYER_COLORS[idx % PLAYER_COLORS.length].hex,
      cols.trimColor,
      colorVariant,
      false,
      'NORMAL',
      WORLD_WIDTH / 2 + (Math.random() - 0.5) * 320,
      FLOOR_Y - 160,
      (idx % 2) as TeamId
    );
  }

  public setPlayerConnected(id: string, connected: boolean) {
    const p = this.players.get(id);
    if (p) {
      p.connected = connected;
      if (!connected) {
        this.releaseGrab(p);
      }
    }
  }

  public setPlayerPing(id: string, ping: number) {
    const p = this.players.get(id);
    if (p) p.ping = Math.max(0, Math.round(ping));
  }

  public setPlayerInput(id: string, input: Partial<PlayerInput>) {
    const p = this.players.get(id);
    if (!p || p.isCpu) return;
    p.input = {
      left: Boolean(input.left),
      right: Boolean(input.right),
      jump: Boolean(input.jump),
      jumpPressed: p.input.jumpPressed || Boolean(input.jumpPressed),
      crouch: Boolean(input.crouch),
      aimAngle: Number.isFinite(input.aimAngle) ? clamp(input.aimAngle as number, -Math.PI, Math.PI) : p.input.aimAngle,
      attackPressed: p.input.attackPressed || Boolean(input.attackPressed),
      attackHeld: Boolean(input.attackHeld),
      shiftHeld: Boolean(input.shiftHeld),
      chargeHeld: Boolean(input.chargeHeld),
      chargeReleased: p.input.chargeReleased || Boolean(input.chargeReleased),
      grabPressed: p.input.grabPressed || Boolean(input.grabPressed),
      throwPressed: p.input.throwPressed || Boolean(input.throwPressed),
      kickPressed: p.input.kickPressed || Boolean(input.kickPressed),
      specialPressed: p.input.specialPressed || Boolean(input.specialPressed),
      dashPressed: p.input.dashPressed || Boolean(input.dashPressed),
      interactPressed: p.input.interactPressed || Boolean(input.interactPressed),
      possessPressed: p.input.possessPressed || Boolean(input.possessPressed),
      switchClonePressed: p.input.switchClonePressed || Boolean(input.switchClonePressed),
    };
  }

  public spawnWindow(appType: AppType, x: number, y: number, ownerId: string | null, isPopup = false): InternalWindow | null {
    if (this.lowMemory && !isPopup) {
      this.notify('メモリ不足', '現在、新規ウィンドウを生成できません。', 'warning');
      return null;
    }
    if (this.windows.size >= MAX_WINDOWS) {
      // Recycle oldest popup or crashed window first
      let recycled: InternalWindow | null = null;
      for (const w of this.windows.values()) {
        if (w.isPopup || w.crashed) {
          recycled = w;
          break;
        }
      }
      if (!recycled) return null;
      this.removeWindow(recycled.id);
    }

    const meta = APP_META[appType];
    const w = isPopup ? 102 : meta.w;
    const h = isPopup ? 66 : meta.h;
    const maxHp = isPopup ? 28 : meta.hp;
    const density = meta.sizeClass === 'SMALL' ? 0.0012 : meta.sizeClass === 'MEDIUM' ? 0.0022 : 0.0036;

    const body = Matter.Bodies.rectangle(
      clamp(x, w / 2 + 12, WORLD_WIDTH - w / 2 - 12),
      clamp(y, h / 2 + 12, FLOOR_Y - h / 2 - 6),
      w,
      h,
      {
        friction: 0.65,
        frictionAir: 0.025,
        restitution: 0.22,
        density: isPopup ? 0.0009 : density,
        chamfer: { radius: 4 },
        label: `window_${appType}`,
        collisionFilter: {
          category: CAT_WINDOW,
          mask: CAT_WORLD | CAT_WINDOW | CAT_PLAYER | CAT_RAGDOLL | CAT_PAINT,
        },
      }
    );
    Matter.World.add(this.world, body);

    const win: InternalWindow = {
      id: nextId('win'),
      appType,
      title: isPopup ? '警告.EXE' : meta.title,
      body,
      w,
      h,
      baseW: w,
      baseH: h,
      mass: Math.round(body.mass * 10) / 10,
      sizeClass: isPopup ? 'SMALL' : meta.sizeClass,
      hp: maxHp,
      maxHp,
      ownerId,
      minimized: false,
      maximized: false,
      crashed: false,
      grabbedBy: null,
      thrownBy: null,
      thrownTimer: 0,
      isPopup,
      isMetal: appType === 'TASK_MANAGER' || appType === 'TERMINAL' || appType === 'CALCULATOR',
      status: createWindowAbilityStatus(0.65),
      occupantIds: [],
    };
    this.windows.set(win.id, win);
    return win;
  }

  private removeWindow(id: string) {
    const win = this.windows.get(id);
    if (!win) return;
    // Safely eject any possessing players
    for (const pid of win.occupantIds) {
      const p = this.players.get(pid);
      if (p) {
        p.possessingWindowId = null;
        p.invulnTimer = Math.max(p.invulnTimer, 0.7);
      }
    }
    if (win.grabbedBy) {
      const p = this.players.get(win.grabbedBy);
      if (p) this.releaseGrab(p);
    }
    if (this.cursorBoss.grabbingWindowId === id) {
      this.cursorBoss.grabbingWindowId = null;
    }
    Matter.World.remove(this.world, win.body);
    this.windows.delete(id);
  }

  private damageWindow(win: InternalWindow, amount: number, attackerId: string | null) {
    if (win.crashed) return;
    // CYAN passive: reduce damage when holding window as shield
    if (win.grabbedBy) {
      const holder = this.players.get(win.grabbedBy);
      if (holder?.characterId === 'CYAN') amount *= 0.55;
    }
    win.hp -= amount;
    if (win.hp <= 0) {
      win.hp = 0;
      win.crashed = true;
      const { x, y } = win.body.position;
      this.emitFx({
        type: 'WINDOW_BREAK',
        x,
        y,
        color: APP_META[win.appType].color,
        value: win.title,
        size: win.maximized ? 2 : 1,
      });
      // Desktop destruction wallpaper crack
      this.wallpaperCracks.push({ id: nextId('crk'), x, y, size: win.maximized ? 78 : 48, life: 14 });
      if (this.wallpaperCracks.length > 12) this.wallpaperCracks.shift();
      if (y > FLOOR_Y - 120) this.taskbarDamagedTimer = Math.max(this.taskbarDamagedTimer, 3.5);
      this.notify('アプリクラッシュ', `${win.title}が破損しました！タスクバーから再起動できます。`, 'warning');
      if (attackerId) {
        const atk = this.players.get(attackerId);
        if (atk) atk.cycles += 12;
      }
      this.removeWindow(win.id);
    }
  }

  private spawnPickup(x: number, y: number, forced?: BaseWeaponType) {
    if (this.pickups.size >= 6) return;
    const weaponId = forced ?? BASE_WEAPONS[Math.floor(Math.random() * BASE_WEAPONS.length)];
    const id = nextId('file');
    this.pickups.set(id, {
      id,
      weaponId,
      x: clamp(x, 60, WORLD_WIDTH - 60),
      y: clamp(y, 80, FLOOR_Y - 40),
      vy: 0,
      label: WEAPON_DEFS[weaponId].ext,
      age: 0,
    });
  }

  private spawnVirusWave() {
    this.virusWave += 1;
    const count = Math.min(10, 2 + this.virusWave * 2);
    for (let i = 0; i < count; i += 1) {
      const isBoss = this.virusWave >= 3 && i === 0;
      const kind: InternalVirus['kind'] = isBoss ? 'RANSOM_CORE' : i % 2 === 0 ? 'TROJAN' : 'WORM';
      const maxHp = kind === 'RANSOM_CORE' ? 140 : kind === 'TROJAN' ? 55 : 35;
      const vid = nextId('vir');
      this.viruses.set(vid, {
        id: vid,
        kind,
        x: 120 + Math.random() * (WORLD_WIDTH - 240),
        y: 120 + Math.random() * 140,
        vx: 0,
        vy: 0,
        hp: maxHp,
        maxHp,
        radius: kind === 'RANSOM_CORE' ? 32 : kind === 'TROJAN' ? 22 : 16,
        facing: Math.random() > 0.5 ? 1 : -1,
        attackTimer: 1.5 + Math.random() * 1.5,
      });
    }
    this.notify('ウイルス襲来', `ウェーブ ${this.virusWave} が BREAK OS に侵入！`, 'error');
  }

  private getEquippedWeapon(p: InternalPlayer): WeaponId | null {
    if (!p.equippedUid) return null;
    const item = p.inventory.find((i) => i.uid === p.equippedUid);
    return item ? item.weaponId : null;
  }

  private giveWeapon(p: InternalPlayer, weaponId: WeaponId) {
    if (p.inventory.length >= 6) {
      p.inventory.shift();
    }
    const item: WeaponInventoryItem = {
      uid: nextId('wp'),
      weaponId,
      name: WEAPON_DEFS[weaponId].name,
      durability: weaponId === 'PNG' ? 60 : undefined,
      maxDurability: weaponId === 'PNG' ? 60 : undefined,
    };
    p.inventory.push(item);
    p.equippedUid = item.uid;
    if (weaponId === 'PNG' || weaponId === 'ORBIT_SHIELD') {
      p.shieldHp = 60;
      p.shieldBrokenUntil = 0;
    }
  }

  private releaseGrab(p: InternalPlayer) {
    if (p.grabConstraint) {
      Matter.World.remove(this.world, p.grabConstraint);
      p.grabConstraint = null;
    }
    if (p.grabbedWindowId) {
      const w = this.windows.get(p.grabbedWindowId);
      if (w) {
        w.grabbedBy = null;
        // Restore standard friction
        w.body.frictionAir = 0.025;
      }
      p.grabbedWindowId = null;
    }
  }

  private tryGrabOrReleaseWindow(p: InternalPlayer) {
    if (p.grabbedWindowId) {
      this.releaseGrab(p);
      return;
    }
    const px = p.body.position.x;
    const py = p.body.position.y;
    let best: InternalWindow | null = null;
    let bestD = 92; // Stickman must be physically close! No remote dragging.
    for (const w of this.windows.values()) {
      if (w.crashed || w.grabbedBy) continue;
      const dx = Math.max(0, Math.abs(px - w.body.position.x) - w.w / 2);
      const dy = Math.max(0, Math.abs(py - w.body.position.y) - w.h / 2);
      const d = Math.hypot(dx, dy);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    if (best) {
      // Attach physical constraint between stickman hand and window titlebar/edge
      const localOffset = {
        x: clamp(px - best.body.position.x, -best.w * 0.42, best.w * 0.42),
        y: -best.h * 0.35,
      };
      const constraint = Matter.Constraint.create({
        bodyA: p.body,
        pointA: { x: p.facing * 20, y: -12 },
        bodyB: best.body,
        pointB: localOffset,
        stiffness: best.sizeClass === 'SMALL' ? 0.36 : best.sizeClass === 'MEDIUM' ? 0.24 : 0.14,
        damping: 0.18,
        length: 8,
      });
      Matter.World.add(this.world, constraint);
      p.grabbedWindowId = best.id;
      p.grabConstraint = constraint;
      best.grabbedBy = p.id;
      best.ownerId = p.id;
      best.body.frictionAir = 0.06;
    }
  }

  private throwGrabbedWindow(p: InternalPlayer) {
    if (!p.grabbedWindowId) return;
    const w = this.windows.get(p.grabbedWindowId);
    this.releaseGrab(p);
    if (!w) return;

    const dirX = Math.cos(p.aimAngle);
    const dirY = Math.sin(p.aimAngle);
    const speedFactor = w.sizeClass === 'SMALL' ? 22 : w.sizeClass === 'MEDIUM' ? 16 : 11.5;
    const boost = w.maximized ? 0.85 : 1.0;
    Matter.Body.setVelocity(w.body, {
      x: dirX * speedFactor * boost,
      y: dirY * speedFactor * boost - 2.5 * this.gravityDir,
    });
    Matter.Body.setAngularVelocity(w.body, (dirX >= 0 ? 1 : -1) * 0.14);
    w.thrownBy = p.id;
    w.thrownTimer = 1.65;
    p.throwTimer = 0.28;
    p.anim = 'Throw';
  }

  private triggerRagdoll(p: InternalPlayer, impulseX: number, impulseY: number, duration = 1.05) {
    if (p.ragdoll || !p.alive) return;
    this.releaseGrab(p);

    const cx = p.body.position.x;
    const cy = p.body.position.y;
    const limbFilter = { category: CAT_RAGDOLL, mask: CAT_WORLD | CAT_WINDOW | CAT_PAINT };

    const head = Matter.Bodies.circle(cx, cy - 22, 9, { friction: 0.6, restitution: 0.35, density: 0.002, collisionFilter: limbFilter });
    const torso = Matter.Bodies.rectangle(cx, cy - 2, 12, 24, { friction: 0.6, restitution: 0.25, density: 0.003, collisionFilter: limbFilter });
    const lArm = Matter.Bodies.rectangle(cx - 10, cy - 8, 6, 18, { friction: 0.5, restitution: 0.25, density: 0.0014, collisionFilter: limbFilter });
    const rArm = Matter.Bodies.rectangle(cx + 10, cy - 8, 6, 18, { friction: 0.5, restitution: 0.25, density: 0.0014, collisionFilter: limbFilter });
    const lLeg = Matter.Bodies.rectangle(cx - 5, cy + 18, 6, 22, { friction: 0.6, restitution: 0.2, density: 0.0018, collisionFilter: limbFilter });
    const rLeg = Matter.Bodies.rectangle(cx + 5, cy + 18, 6, 22, { friction: 0.6, restitution: 0.2, density: 0.0018, collisionFilter: limbFilter });

    const joints = [
      Matter.Constraint.create({ bodyA: head, pointA: { x: 0, y: 8 }, bodyB: torso, pointB: { x: 0, y: -12 }, stiffness: 0.85, length: 2 }),
      Matter.Constraint.create({ bodyA: lArm, pointA: { x: 0, y: -8 }, bodyB: torso, pointB: { x: -6, y: -10 }, stiffness: 0.72, length: 1 }),
      Matter.Constraint.create({ bodyA: rArm, pointA: { x: 0, y: -8 }, bodyB: torso, pointB: { x: 6, y: -10 }, stiffness: 0.72, length: 1 }),
      Matter.Constraint.create({ bodyA: lLeg, pointA: { x: 0, y: -10 }, bodyB: torso, pointB: { x: -4, y: 12 }, stiffness: 0.8, length: 1 }),
      Matter.Constraint.create({ bodyA: rLeg, pointA: { x: 0, y: -10 }, bodyB: torso, pointB: { x: 4, y: 12 }, stiffness: 0.8, length: 1 }),
    ];

    Matter.World.remove(this.world, p.body);
    Matter.World.add(this.world, [head, torso, lArm, rArm, lLeg, rLeg, ...joints]);

    const applyX = clamp(impulseX, -22, 22);
    const applyY = clamp(impulseY, -18, 12);
    for (const b of [head, torso, lArm, rArm, lLeg, rLeg]) {
      Matter.Body.setVelocity(b, {
        x: applyX + (Math.random() - 0.5) * 3,
        y: applyY + (Math.random() - 0.5) * 2.5,
      });
    }
    Matter.Body.setAngularVelocity(torso, (applyX >= 0 ? 1 : -1) * 0.25);

    p.ragdoll = {
      limbs: {
        head: { body: head, w: 18, h: 18 },
        torso: { body: torso, w: 12, h: 24 },
        lArm: { body: lArm, w: 6, h: 18 },
        rArm: { body: rArm, w: 6, h: 18 },
        lLeg: { body: lLeg, w: 6, h: 22 },
        rLeg: { body: rLeg, w: 6, h: 22 },
      },
      constraints: joints,
      timer: duration,
      getUpTimer: 0,
    };
    p.anim = 'Ragdoll';
  }

  private clearRagdoll(p: InternalPlayer) {
    if (!p.ragdoll) return;
    const tx = clamp(p.ragdoll.limbs.torso.body.position.x, 42, WORLD_WIDTH - 42);
    const ty = clamp(p.ragdoll.limbs.torso.body.position.y - 12, 60, FLOOR_Y - 38);
    const toRemove: (Matter.Body | Matter.Constraint)[] = [...p.ragdoll.constraints];
    Object.values(p.ragdoll.limbs).forEach((l) => toRemove.push(l.body));
    Matter.World.remove(this.world, toRemove);
    p.ragdoll = null;

    Matter.World.add(this.world, p.body);
    Matter.Body.setPosition(p.body, { x: tx, y: ty });
    Matter.Body.setVelocity(p.body, { x: 0, y: -2 * this.gravityDir });
    Matter.Body.setAngle(p.body, 0);
  }

  private buildAbilityHost(): AbilityHost {
    return {
      elapsed: this.elapsed,
      gravityDir: this.gravityDir,
      status: this.statusMgr,
      projectiles: this.projectileMgr,
      getActors: () =>
        Array.from(this.players.values()).map((p): AbilityActor => ({
          id: p.id,
          name: p.name,
          characterId: p.characterId,
          color: p.color,
          team: p.team,
          alive: p.alive,
          isCpu: p.isCpu,
          body: p.body,
          ragdollTorsoPos: p.ragdoll ? { x: p.ragdoll.limbs.torso.body.position.x, y: p.ragdoll.limbs.torso.body.position.y } : null,
          aimAngle: p.aimAngle,
          facing: p.facing,
          grounded: p.grounded,
          attackCooldown: p.attackCooldown,
          specialCooldown: p.specialCooldown,
          punchTimer: p.punchTimer,
          grabbedWindowId: p.grabbedWindowId,
          ability: p.ability,
        })),
      getWindows: () =>
        Array.from(this.windows.values()).map((w): AbilityWindowRef => ({
          id: w.id,
          body: w.body,
          w: w.w,
          h: w.h,
          mass: w.mass,
          sizeClass: w.sizeClass,
          isMetal: w.isMetal,
          ownerId: w.ownerId,
          crashed: w.crashed,
          grabbedBy: w.grabbedBy,
          occupantIds: w.occupantIds,
          heatUp: (ownerId, duration) => {
            w.status.heatedTimer = Math.max(w.status.heatedTimer, duration);
            w.status.heatedBy = ownerId;
          },
          freeze: (duration) => {
            w.status.frozenTimer = Math.max(w.status.frozenTimer, duration);
            w.body.friction = 0.01;
          },
          disable: (duration) => {
            w.status.disabledTimer = Math.max(w.status.disabledTimer, duration);
          },
          vibrate: (duration) => {
            w.status.vibrateTimer = Math.max(w.status.vibrateTimer, duration);
          },
          stick: (duration) => {
            w.status.stickyTimer = Math.max(w.status.stickyTimer, duration);
            w.body.friction = 0.99;
          },
          repair: (amount) => {
            w.hp = Math.min(w.maxHp, w.hp + amount);
          },
          damage: (amount, attackerId) => this.damageWindow(w, amount, attackerId),
          markThrown: (ownerId, duration) => {
            w.thrownBy = ownerId;
            w.thrownTimer = Math.max(w.thrownTimer, duration);
          },
        })),
      getViruses: () =>
        Array.from(this.viruses.values()).map((v): AbilityVirusRef => ({
          id: v.id,
          x: v.x,
          y: v.y,
          radius: v.radius,
          damage: (amt, attackerId) => this.damageVirus(v, amt, attackerId),
        })),
      getSummons: (ownerId, kind) =>
        Array.from(this.summons.values()).filter((s) => s.ownerId === ownerId && (!kind || s.kind === kind)),
      applyDamage: (targetId, rawDmg, attackerId, knockX, knockY, forceRagdoll, group) => {
        const target = this.players.get(targetId);
        if (!target) return 0;
        const clamped = this.projectileMgr.clampGroupDamage(group, targetId, rawDmg);
        if (clamped <= 0) return 0;
        this.applyDamage(target, clamped, attackerId, knockX, knockY, forceRagdoll);
        return clamped;
      },
      applySlowToPlayer: (targetId, duration, mult, isChill) => {
        const target = this.players.get(targetId);
        if (target) this.statusMgr.applySlow(target.ability, duration, mult, isChill);
      },
      spawnAbilityProjectile: (ownerId, kind, x, y, vx, vy, radius, damage, knockback, life, opts) => {
        const p = this.players.get(ownerId);
        if (!p) return;
        this.spawnProjectile(p, kind, x, y, vx, vy, radius, damage, knockback, life, {
          color: opts.color,
          text: opts.text,
          maxHits: opts.maxHits,
          meta: opts.meta,
        });
      },
      spawnBeam: (ownerId, x1, y1, x2, y2, width, color, accentColor, life) => {
        this.beams.push({ id: nextId('bm'), ownerId, x1, y1, x2, y2, width, color, accentColor, life, maxLife: life });
        if (this.beams.length > 24) this.beams.shift();
      },
      spawnLightningArc: (ownerId, points, color, life) => {
        this.lightningArcs.push({ id: nextId('lt'), ownerId, points, color, life, maxLife: life });
        if (this.lightningArcs.length > 16) this.lightningArcs.shift();
      },
      spawnIceWall: (ownerId, x, y, w, h, hp, life) => {
        if (this.iceWalls.size >= 6) {
          const oldest = this.iceWalls.values().next().value;
          if (oldest) {
            Matter.World.remove(this.world, oldest.body);
            this.iceWalls.delete(oldest.id);
          }
        }
        const body = Matter.Bodies.rectangle(x, y, w, h, {
          isStatic: true,
          friction: 0.05,
          restitution: 0.15,
          label: 'ice_wall',
          collisionFilter: { category: CAT_WINDOW, mask: CAT_WORLD | CAT_PLAYER | CAT_WINDOW | CAT_RAGDOLL | CAT_PAINT },
        });
        Matter.World.add(this.world, body);
        const id = nextId('ice');
        this.iceWalls.set(id, { id, ownerId, body, x, y, w, h, hp, maxHp: hp, life, maxLife: life });
      },
      spawnPortalPair: (ownerId, ax, ay, bx, by, life, color) => {
        this.portals = this.portals.filter((p) => p.ownerId !== ownerId);
        this.portals.push({ id: nextId('ptl'), ownerId, ax, ay, bx, by, radius: 30, life, maxLife: life, color });
      },
      spawnSummon: (ownerId, kind, x, y, w, h, hp, life, color, facing) => {
        const same = Array.from(this.summons.values()).filter((s) => s.ownerId === ownerId && s.kind === kind);
        const cap = kind === 'REMOTE_BOMB' ? 3 : kind === 'CLONE' ? 2 : kind === 'TURRET' ? 2 : kind === 'AFTERIMAGE' ? 2 : 1;
        if (same.length >= cap) {
          const drop = same[0];
          if (drop.body) Matter.World.remove(this.world, drop.body);
          this.summons.delete(drop.id);
        }
        let body: Matter.Body | undefined;
        if (kind === 'STONE_PILLAR' || kind === 'REFLECT_WALL' || kind === 'MIRROR_WALL') {
          body = Matter.Bodies.rectangle(x, y, w, h, {
            isStatic: true,
            friction: 0.85,
            collisionFilter: { category: CAT_WINDOW, mask: CAT_WORLD | CAT_PLAYER | CAT_WINDOW | CAT_RAGDOLL | CAT_PAINT },
          });
          Matter.World.add(this.world, body);
        }
        const id = nextId('sum');
        this.summons.set(id, { id, ownerId, kind, x, y, w, h, hp, maxHp: hp, facing, color, life, maxLife: life, attackTimer: 0.65, body });
      },
      detonateOwnerBombs: (ownerId) => {
        let count = 0;
        for (const s of Array.from(this.summons.values())) {
          if (s.ownerId === ownerId && s.kind === 'REMOTE_BOMB') {
            this.explodeAt(s.x, s.y, 130, 14, 15, ownerId, '#F97316', false);
            this.summons.delete(s.id);
            count += 1;
          }
        }
        return count;
      },
      swapTwoWindows: (ownerId, aRef, bRef) => {
        const wa = this.windows.get(aRef.id);
        const wb = this.windows.get(bRef.id);
        if (!wa || !wb) return;
        const ax = wa.body.position.x;
        const ay = wa.body.position.y;
        const bx = wb.body.position.x;
        const by = wb.body.position.y;
        Matter.Body.setPosition(wa.body, { x: bx, y: by });
        Matter.Body.setPosition(wb.body, { x: ax, y: ay });
        this.emitFx({ type: 'PORTAL_WARP', x: ax, y: ay, color: '#D946EF', value: '入替!' });
        this.emitFx({ type: 'PORTAL_WARP', x: bx, y: by, color: '#D946EF' });
        for (const p of this.players.values()) {
          if (dist(p.body.position.x, p.body.position.y, ax, ay) < 48 || dist(p.body.position.x, p.body.position.y, bx, by) < 48) {
            p.invulnTimer = Math.max(p.invulnTimer, 0.35);
          }
        }
        void ownerId;
      },
      spawnZone: (ownerId, kind, x, y, radius, life, color) => {
        this.zones = this.zones.filter((z) => !(z.ownerId === ownerId && z.kind === kind));
        this.zones.push({ id: nextId('zn'), ownerId, kind, x, y, radius, life, maxLife: life, color });
      },
      spawnTether: (ownerId, x1, y1, x2, y2, color, life) => {
        this.tethers.push({ id: nextId('tth'), ownerId, x1, y1, x2, y2, color, life });
        if (this.tethers.length > 18) this.tethers.shift();
      },
      explodeAt: (x, y, radius, damage, force, ownerId, color, pushOnly) => this.explodeAt(x, y, radius, damage, force, ownerId, color, pushOnly),
      emitFx: (fx) => this.emitFx(fx),
      isFriendly: (aId, bId) => {
        const a = this.players.get(aId);
        const b = this.players.get(bId);
        if (!a || !b) return false;
        if (this.mode === 'SYSTEM_CAPTURE' && a.team === b.team) return true;
        if (this.mode === 'VIRUS_INVASION' && !a.isCpu && !b.isCpu) return true;
        return false;
      },
    };
  }

  private applyDamage(
    target: InternalPlayer,
    rawDmg: number,
    attackerId: string | null,
    knockX: number,
    knockY: number,
    forceRagdoll = false
  ) {
    if (!target.alive || target.invulnTimer > 0) return;

    const attacker = attackerId ? this.players.get(attackerId) : null;
    if (this.mode === 'SYSTEM_CAPTURE' && attacker && attacker.id !== target.id && attacker.team === target.team) {
      return;
    }
    if (this.mode === 'VIRUS_INVASION' && attacker && attacker.id !== target.id && !attacker.isCpu && !target.isCpu) {
      return;
    }

    // Cancel NAVY stealth on hit
    if (target.ability.stealthTimer > 0) target.ability.stealthTimer = 0;

    let dmg = rawDmg;
    // ORANGE Blast Jump passive: reduced self explosion damage
    if (attacker && attacker.id === target.id && target.characterId === 'ORANGE') {
      dmg *= 0.25;
      knockY = Math.min(knockY, -13.5 * this.gravityDir);
    }

    if (attacker?.buff) dmg *= attacker.buff.damageMult;
    if (target.buff) dmg /= target.buff.defenseMult;

    // CYAN Bubble Shield absorbs incoming damage
    if (target.ability.bubbleShieldHp > 0) {
      const absorbed = Math.min(target.ability.bubbleShieldHp, dmg);
      target.ability.bubbleShieldHp -= absorbed;
      dmg -= absorbed;
      this.emitFx({ type: 'REFLECT', x: target.body.position.x, y: target.body.position.y, color: '#22D3EE' });
      if (dmg <= 0) return;
    }

    // SILVER Counter Reflect absorbs & counters frontal hits
    if (target.ability.counterReflectTimer > 0 && attacker && attacker.id !== target.id) {
      target.ability.counterReflectTimer = 0;
      const actorObj = this.buildAbilityHost().getActors().find((a) => a.id === target.id);
      if (actorObj) this.abilityCtrl.chargeReflectionEnergy(actorObj, 60, this.buildAbilityHost());
      this.applyDamage(attacker, Math.round(rawDmg * 0.8), target.id, -knockX * 1.1, -5, false);
      this.emitFx({ type: 'REFLECT', x: target.body.position.x, y: target.body.position.y, color: '#FFFFFF' });
      return;
    }

    // MAGENTA Afterimage passive: 30% chance to spawn decoy on hit
    if (target.characterId === 'MAGENTA' && Math.random() < 0.3) {
      this.buildAbilityHost().spawnSummon(target.id, 'AFTERIMAGE', target.body.position.x, target.body.position.y, 26, 58, 1, 2.0, '#D946EF', target.facing);
    }

    // Image Shield / Orbit Shield mitigation
    const eq = this.getEquippedWeapon(target);
    const shieldReady = (eq === 'PNG' || eq === 'ORBIT_SHIELD') && target.shieldHp > 0 && this.elapsed >= target.shieldBrokenUntil;
    if (shieldReady && target.crouching) {
      target.shieldHp -= dmg;
      dmg *= 0.25;
      this.emitFx({ type: 'REFLECT', x: target.body.position.x + target.facing * 18, y: target.body.position.y - 6, color: '#10B981' });
      if (target.shieldHp <= 0) {
        target.shieldHp = 0;
        target.shieldBrokenUntil = this.elapsed + 8;
        this.notify('シールド破損', `${target.name} のイメージシールドが破壊されました！`, 'warning');
      }
    }

    // Anti-stunlock: track hit streak & apply diminishing combo damage scaling
    let isComboBreaker = false;
    if (attacker && attacker.id !== target.id) {
      if (this.elapsed <= target.hitStreakResetAt) {
        target.hitStreak += 1;
      } else {
        target.hitStreak = 1;
      }
      target.hitStreakResetAt = this.elapsed + 1.4;
      if (target.hitStreak === 2) {
        dmg *= 0.8;
      } else if (target.hitStreak >= 3) {
        dmg *= 0.6;
        isComboBreaker = true;
      }
    }

    // Prevent one-shot unfair bursts
    dmg = clamp(Math.round(dmg), 1, 34);
    target.hp = Math.max(0, target.hp - dmg);
    target.hurtTimer = 0.22;
    if (attacker && attacker.id !== target.id) {
      attacker.damageDealt += dmg;
      attacker.cycles += Math.min(18, Math.round(dmg * 0.8));
      target.lastHitBy = attacker.id;
      target.lastHitAt = this.elapsed;
    }

    const px = target.ragdoll ? target.ragdoll.limbs.torso.body.position.x : target.body.position.x;
    const py = target.ragdoll ? target.ragdoll.limbs.torso.body.position.y : target.body.position.y;
    this.emitFx({ type: 'HIT', x: px, y: py - 14, value: dmg, color: target.color });

    if (target.hp <= 0) {
      target.alive = false;
      target.deaths += 1;
      target.hitStreak = 0;
      target.respawnTimer = this.mode === 'LAST_PROCESS' ? 9999 : RESPAWN_SECONDS;
      target.anim = 'KO';
      this.triggerRagdoll(target, knockX * 1.35, knockY * 1.2 - 5, 2.2);
      this.emitFx({ type: 'KO', x: px, y: py - 24, value: 'KO!', color: '#F97316' });

      const killer = target.lastHitBy && this.elapsed - target.lastHitAt < 8 ? this.players.get(target.lastHitBy) : null;
      if (killer && killer.id !== target.id) {
        killer.kos += 1;
        killer.cycles += 35;
        this.notify('プロセス終了', `${killer.name} が ${target.name} を撃破！`, 'info');
      } else {
        this.notify('プロセス停止', `${target.name} がダウンしました`, 'info');
      }
      return;
    }

    // Automatic Combo Breaker on 3rd consecutive hit: burst attackers back & grant escape i-frames!
    if (isComboBreaker) {
      target.hitStreak = 0;
      target.hitStreakResetAt = 0;
      target.invulnTimer = Math.max(target.invulnTimer, 0.95);
      if (target.ragdoll) {
        this.clearRagdoll(target);
      }
      const escapeDirX = attacker
        ? (target.body.position.x >= attacker.body.position.x ? 1 : -1)
        : (knockX >= 0 ? 1 : -1);
      Matter.Body.setVelocity(target.body, {
        x: escapeDirX * 10.5,
        y: -7.5 * this.gravityDir,
      });
      for (const other of this.players.values()) {
        if (other.id === target.id || !other.alive || other.ragdoll) continue;
        const odx = other.body.position.x - px;
        const ody = other.body.position.y - py;
        const d = Math.hypot(odx, ody);
        if (d > 0 && d < 165) {
          const push = (1 - d / 165) * 14 + 5;
          Matter.Body.setVelocity(other.body, {
            x: (odx / d) * push,
            y: -4.5 * this.gravityDir,
          });
        }
      }
      this.emitFx({ type: 'EXPLOSION', x: px, y: py, color: '#38BDF8', size: 110 });
      this.emitFx({ type: 'TEXT_POP', x: px, y: py - 34, value: '脱出!', color: '#38BDF8' });
      return;
    }

    if (forceRagdoll || dmg >= 16 || Math.hypot(knockX, knockY) >= 14) {
      const ragDur = clamp(0.45 + dmg * 0.018, 0.48, 0.88);
      target.invulnTimer = Math.max(target.invulnTimer, 0.42);
      this.triggerRagdoll(target, knockX, knockY, ragDur);
    } else if (!target.ragdoll) {
      // Brief post-hit i-frames on every hit to prevent spam/stunlock
      target.invulnTimer = Math.max(target.invulnTimer, 0.28);
      Matter.Body.setVelocity(target.body, {
        x: target.body.velocity.x * 0.2 + knockX * 0.72,
        y: target.body.velocity.y * 0.2 + knockY * 0.6,
      });
    }
  }

  private toAbilityActor(p: InternalPlayer): AbilityActor {
    return {
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      color: p.color,
      team: p.team,
      alive: p.alive,
      isCpu: p.isCpu,
      body: p.body,
      ragdollTorsoPos: p.ragdoll ? { x: p.ragdoll.limbs.torso.body.position.x, y: p.ragdoll.limbs.torso.body.position.y } : null,
      aimAngle: p.aimAngle,
      facing: p.facing,
      grounded: p.grounded,
      attackCooldown: p.attackCooldown,
      specialCooldown: p.specialCooldown,
      punchTimer: p.punchTimer,
      grabbedWindowId: p.grabbedWindowId,
      ability: p.ability,
    };
  }

  private performAttack(p: InternalPlayer, isSpecial: boolean) {
    if (!p.alive || p.ragdoll) return;

    // R key ALWAYS uses character's unique Special ability!
    if (isSpecial) {
      const actor = this.toAbilityActor(p);
      if (this.abilityCtrl.performSpecial(actor, this.buildAbilityHost())) {
        p.specialCooldown = actor.specialCooldown;
        p.punchTimer = actor.punchTimer;
        p.facing = actor.facing;
      }
      return;
    }

    const eq = this.getEquippedWeapon(p);
    const def = eq ? WEAPON_DEFS[eq] : null;
    if (p.attackCooldown > 0) return;

    const px = p.body.position.x;
    const py = p.body.position.y - 6;
    const dx = Math.cos(p.aimAngle);
    const dy = Math.sin(p.aimAngle);
    p.facing = dx >= 0 ? 1 : -1;
    p.punchTimer = 0.22;

    if (!def || !eq) {
      // Unarmed -> Character unique NORMAL attack!
      const actor = this.toAbilityActor(p);
      if (this.abilityCtrl.performNormal(actor, this.buildAbilityHost())) {
        p.attackCooldown = actor.attackCooldown;
        p.punchTimer = actor.punchTimer;
        p.facing = actor.facing;
      }
      return;
    }

    if (!isSpecial) {
      p.attackCooldown = def.attackCooldown;
      switch (eq) {
        case 'TXT':
        case 'OVERCLOCK_BLADE':
          this.meleeSweep(p, eq === 'OVERCLOCK_BLADE' ? 88 : 76, def.damage, 8.5, -4, false);
          this.emitFx({ type: 'TEXT_POP', x: px + dx * 42, y: py + dy * 28, value: eq === 'OVERCLOCK_BLADE' ? '0xFF' : '/>', color: def.color });
          break;
        case 'ZIP':
        case 'VIRUS_ZIP':
          this.spawnProjectile(p, 'ZIP_BOMB', px + dx * 20, py + dy * 12, dx * 15, dy * 15 - 3, 12, def.damage, 14, 1.5, {
            explodes: true,
            color: def.color,
            text: eq === 'VIRUS_ZIP' ? '.vzp' : '.zip',
          });
          p.specialCooldown = Math.max(p.specialCooldown, def.specialCooldown);
          break;
        case 'PNG':
        case 'ORBIT_SHIELD':
          this.meleeSweep(p, 64, def.damage, 10, -3.5);
          break;
        case 'MP3':
        case 'SHOCK_HAMMER':
          this.spawnProjectile(p, 'SONIC_WAVE', px + dx * 24, py + dy * 16, dx * 16.5, dy * 16.5, 22, def.damage, eq === 'SHOCK_HAMMER' ? 18 : 15, 0.72, {
            pushesWindows: true,
            color: def.color,
            explodes: eq === 'SHOCK_HAMMER',
          });
          this.emitFx({ type: 'SONIC', x: px + dx * 22, y: py + dy * 14, color: def.color });
          break;
        case 'GIF':
        case 'DATA_SHURIKEN':
        case 'FIREWALL_BOOMERANG':
          this.spawnProjectile(
            p,
            eq === 'DATA_SHURIKEN' ? 'DATA_SHURIKEN' : eq === 'FIREWALL_BOOMERANG' ? 'FIREWALL_BOOMERANG' : 'GIF_BOOMERANG',
            px + dx * 24,
            py + dy * 14,
            dx * 17,
            dy * 17,
            13,
            def.damage,
            7,
            1.6,
            { returning: true, maxHits: 4, color: def.color, text: def.ext }
          );
          break;
        case 'EXE':
          this.meleeSweep(p, 68, def.damage, 9, -4);
          break;
        case 'EXPLOSIVE_TEXT':
          this.spawnProjectile(p, 'EXPLOSIVE_TEXT', px + dx * 22, py + dy * 14, dx * 16, dy * 16, 14, def.damage, 13, 1.35, {
            explodes: true,
            color: def.color,
            text: 'BOOM',
          });
          break;
        case 'HOMING_SONIC':
          this.spawnProjectile(p, 'HOMING_SONIC', px + dx * 24, py + dy * 14, dx * 12, dy * 12, 16, def.damage, 12, 2.5, {
            homing: true,
            pushesWindows: true,
            color: def.color,
          });
          break;
      }
      return;
    }

    // Special Ability (R)
    p.specialCooldown = def.specialCooldown;
    switch (eq) {
      case 'TXT':
      case 'OVERCLOCK_BLADE':
        this.spawnProjectile(p, 'TEXT_SLASH', px + dx * 28, py + dy * 16, dx * 18, dy * 18, 20, 14, 10, 1.2, {
          color: def.color,
          text: eq === 'OVERCLOCK_BLADE' ? 'EXEC//' : 'CUT::',
        });
        break;
      case 'ZIP':
      case 'VIRUS_ZIP':
        this.spawnProjectile(p, 'ZIP_BOMB', px + dx * 18, py + dy * 10, dx * 16, dy * 16 - 4, 14, 28, 17, 1.2, {
          explodes: true,
          color: def.color,
          text: '99GB',
        });
        break;
      case 'PNG':
      case 'ORBIT_SHIELD':
        p.shieldHp = p.shieldMaxHp;
        p.shieldBrokenUntil = 0;
        this.emitFx({ type: 'HEAL', x: px, y: py, value: 'SHIELD+', color: '#10B981' });
        break;
      case 'MP3':
      case 'SHOCK_HAMMER':
        this.explodeAt(px, py, 160, 14, 18, p.id, def.color, true);
        break;
      case 'EXE':
        this.executeRandomProgram(p);
        break;
      case 'GIF':
      case 'DATA_SHURIKEN':
      case 'FIREWALL_BOOMERANG':
        for (const offset of [-0.28, 0, 0.28]) {
          const a = p.aimAngle + offset;
          this.spawnProjectile(p, 'GIF_BOOMERANG', px + Math.cos(a) * 24, py + Math.sin(a) * 14, Math.cos(a) * 16, Math.sin(a) * 16, 12, 7, 7, 1.5, {
            returning: true,
            maxHits: 4,
            color: def.color,
            text: '.gif',
          });
        }
        break;
      case 'EXPLOSIVE_TEXT':
        for (const offset of [-0.18, 0.18]) {
          const a = p.aimAngle + offset;
          this.spawnProjectile(p, 'EXPLOSIVE_TEXT', px + Math.cos(a) * 24, py + Math.sin(a) * 14, Math.cos(a) * 16, Math.sin(a) * 16, 14, 18, 13, 1.4, {
            explodes: true,
            color: def.color,
            text: 'ERR!',
          });
        }
        break;
      case 'HOMING_SONIC':
        this.spawnProjectile(p, 'HOMING_SONIC', px + dx * 26, py + dy * 14, dx * 12, dy * 12, 18, 16, 14, 2.8, {
          homing: true,
          pushesWindows: true,
          color: def.color,
        });
        break;
    }
  }

  private executeRandomProgram(p: InternalPlayer) {
    const roll = Math.floor(Math.random() * 5);
    const px = p.body.position.x;
    const py = p.body.position.y;
    switch (roll) {
      case 0:
        p.energy = p.maxEnergy;
        p.buff = { damageMult: 1.2, speedMult: 1.25, defenseMult: 1.0, jumpMult: 1.15, expiresAt: this.elapsed + 6, label: 'BOOST' };
        this.emitFx({ type: 'TEXT_POP', x: px, y: py - 18, value: 'BOOST!', color: '#38BDF8' });
        break;
      case 1:
        p.buff = { damageMult: 1.35, speedMult: 1.28, defenseMult: 1.2, jumpMult: 1.15, expiresAt: this.elapsed + 7, label: 'OVERCLOCK' };
        this.emitFx({ type: 'TEXT_POP', x: px, y: py - 24, value: 'OVERCLOCK!', color: '#FACC15' });
        break;
      case 2:
        this.explodeAt(px, py, 190, 16, 16, p.id, '#EF4444', true);
        this.emitFx({ type: 'TEXT_POP', x: px, y: py - 24, value: 'KERNEL QUAKE', color: '#EF4444' });
        break;
      case 3:
        this.spawnWindow('NOTEPAD', px + 60, py - 90, p.id, true);
        this.spawnWindow('CALCULATOR', px - 60, py - 90, p.id, true);
        this.emitFx({ type: 'TEXT_POP', x: px, y: py - 24, value: 'SPAWN.EXE', color: '#38BDF8' });
        break;
      default:
        p.energy = p.maxEnergy;
        p.shieldHp = p.shieldMaxHp;
        p.shieldBrokenUntil = 0;
        this.emitFx({ type: 'TEXT_POP', x: px, y: py - 24, value: 'CACHE FLUSH', color: '#A855F7' });
        break;
    }
  }

  private meleeSweep(p: InternalPlayer, range: number, damage: number, knock: number, lift: number, knockSelf = false) {
    const px = p.body.position.x;
    const py = p.body.position.y - 6;
    const dx = Math.cos(p.aimAngle);
    const dy = Math.sin(p.aimAngle);
    const hitX = px + dx * (range * 0.55);
    const hitY = py + dy * (range * 0.45);

    for (const other of this.players.values()) {
      if (other.id === p.id || !other.alive) continue;
      const ox = other.ragdoll ? other.ragdoll.limbs.torso.body.position.x : other.body.position.x;
      const oy = other.ragdoll ? other.ragdoll.limbs.torso.body.position.y : other.body.position.y;
      if (dist(hitX, hitY, ox, oy) <= range * 0.72) {
        this.applyDamage(other, damage, p.id, dx * knock, lift, damage >= 14);
      }
    }

    for (const w of this.windows.values()) {
      if (w.crashed || w.grabbedBy === p.id) continue;
      if (dist(hitX, hitY, w.body.position.x, w.body.position.y) <= range * 0.7 + Math.max(w.w, w.h) * 0.35) {
        Matter.Body.setVelocity(w.body, {
          x: w.body.velocity.x + dx * (knock * 0.8),
          y: w.body.velocity.y - 2.5,
        });
        this.damageWindow(w, damage * 1.15, p.id);
      }
    }

    for (const v of this.viruses.values()) {
      if (dist(hitX, hitY, v.x, v.y) <= range * 0.75 + v.radius) {
        this.damageVirus(v, damage, p.id);
      }
    }

    if (knockSelf) {
      Matter.Body.setVelocity(p.body, { x: p.body.velocity.x - dx * 4, y: p.body.velocity.y });
    }
  }

  private spawnProjectile(
    p: InternalPlayer,
    kind: ProjectileSnapshot['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    damage: number,
    knockback: number,
    life: number,
    opts?: {
      returning?: boolean;
      maxHits?: number;
      explodes?: boolean;
      homing?: boolean;
      pushesWindows?: boolean;
      text?: string;
      color?: string;
      meta?: ExtendedProjectileMeta;
    }
  ) {
    if (this.projectiles.size >= MAX_PROJECTILES) {
      const oldest = this.projectiles.keys().next().value;
      if (oldest) this.projectiles.delete(oldest);
    }
    const id = nextId('proj');
    this.projectiles.set(id, {
      id,
      ownerId: p.id,
      kind,
      x,
      y,
      vx,
      vy,
      baseVx: vx,
      baseVy: vy,
      angle: Math.atan2(vy, vx),
      radius,
      damage,
      knockback,
      life,
      maxLife: life,
      text: opts?.text,
      color: opts?.color ?? p.color,
      hitIds: new Set<string>(),
      hitCount: 0,
      maxHits: opts?.maxHits ?? 1,
      returning: opts?.returning,
      explodes: opts?.explodes,
      homing: opts?.homing,
      pushesWindows: opts?.pushesWindows,
      meta: opts?.meta,
    });
  }

  private explodeAt(x: number, y: number, radius: number, damage: number, force: number, ownerId: string | null, color: string, pushOnly = false) {
    this.emitFx({ type: 'EXPLOSION', x, y, color, size: radius / 120 });

    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (pushOnly && p.id === ownerId) continue;
      const px = p.ragdoll ? p.ragdoll.limbs.torso.body.position.x : p.body.position.x;
      const py = p.ragdoll ? p.ragdoll.limbs.torso.body.position.y : p.body.position.y;
      const d = dist(x, y, px, py);
      if (d <= radius) {
        const falloff = 1 - d / radius;
        const a = Math.atan2(py - y, px - x);
        const selfFactor = p.id === ownerId ? 0.35 : 1.0;
        this.applyDamage(
          p,
          Math.max(4, Math.round(damage * falloff * selfFactor)),
          ownerId,
          Math.cos(a) * force * (0.55 + falloff),
          Math.sin(a) * force * (0.55 + falloff) - 4,
          falloff > 0.35 && p.id !== ownerId
        );
      }
    }

    for (const w of Array.from(this.windows.values())) {
      const d = dist(x, y, w.body.position.x, w.body.position.y);
      if (d <= radius + 40) {
        const a = Math.atan2(w.body.position.y - y, w.body.position.x - x);
        const falloff = Math.max(0.25, 1 - d / (radius + 40));
        Matter.Body.setVelocity(w.body, {
          x: w.body.velocity.x + Math.cos(a) * force * falloff * 0.9,
          y: w.body.velocity.y + Math.sin(a) * force * falloff * 0.9 - 3,
        });
        if (!pushOnly) {
          this.damageWindow(w, damage * falloff * 1.4, ownerId);
        }
      }
    }

    for (const v of Array.from(this.viruses.values())) {
      const d = dist(x, y, v.x, v.y);
      if (d <= radius + v.radius) {
        this.damageVirus(v, Math.max(6, damage * (1 - d / (radius + v.radius))), ownerId);
      }
    }
  }

  private damageVirus(v: InternalVirus, amount: number, attackerId: string | null) {
    v.hp -= amount;
    this.emitFx({ type: 'HIT', x: v.x, y: v.y - 10, value: Math.round(amount), color: '#22C55E' });
    if (v.hp <= 0) {
      this.viruses.delete(v.id);
      this.emitFx({ type: 'EXPLOSION', x: v.x, y: v.y, color: '#22C55E', size: 0.7 });
      if (attackerId) {
        const p = this.players.get(attackerId);
        if (p) {
          p.kos += 1;
          p.cycles += 28;
        }
      }
    }
  }

  public executeAppCommand(_playerId: string, _cmd: AppCommand): CommandResult {
    // Pure Battle Update: in-game app system is permanently removed.
    return { ok: false, message: 'アプリ機能は廃止されました' };
  }

  private _legacyAppCommandUnused(playerId: string, cmd: AppCommand): CommandResult {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, message: 'プレイヤーが見つかりません' };

    switch (cmd.kind) {
      case 'PAINT_SPAWN': {
        if (!p.alive) return { ok: false, message: '復活するまでお待ちください' };
        let ownCount = 0;
        for (const s of this.paintShapes.values()) {
          if (s.ownerId === p.id) ownCount += 1;
        }
        if (ownCount >= MAX_PAINT_PER_PLAYER) {
          return { ok: false, message: `図形の上限(${MAX_PAINT_PER_PLAYER}個)です。タスク管理で終了してください。` };
        }
        if (p.energy < 15) return { ok: false, message: 'エネルギーが15必要です' };
        p.energy -= 15;

        const w = clamp(Number(cmd.w) || 70, 26, 150);
        const h = clamp(Number(cmd.h) || 50, 14, 110);
        const sx = clamp(p.body.position.x + p.facing * 58, 60, WORLD_WIDTH - 60);
        const sy = clamp(p.body.position.y - 45, 70, FLOOR_Y - 50);
        const body =
          cmd.shape === 'circle'
            ? Matter.Bodies.circle(sx, sy, Math.min(w, h) / 2, {
                friction: 0.6,
                restitution: 0.45,
                density: 0.0018,
                collisionFilter: { category: CAT_PAINT, mask: CAT_WORLD | CAT_WINDOW | CAT_PLAYER | CAT_RAGDOLL | CAT_PAINT },
              })
            : Matter.Bodies.rectangle(sx, sy, w, cmd.shape === 'line' ? 12 : h, {
                friction: 0.7,
                restitution: 0.25,
                density: 0.0018,
                collisionFilter: { category: CAT_PAINT, mask: CAT_WORLD | CAT_WINDOW | CAT_PLAYER | CAT_RAGDOLL | CAT_PAINT },
              });
        Matter.World.add(this.world, body);
        const id = nextId('pnt');
        this.paintShapes.set(id, {
          id,
          ownerId: p.id,
          kind: cmd.shape,
          body,
          w,
          h: cmd.shape === 'line' ? 12 : h,
          color: /^#[0-9a-fA-F]{6}$/.test(cmd.color) ? cmd.color : p.color,
          hp: 55,
          maxHp: 55,
        });
        const shapeLabel = cmd.shape === 'rect' ? '四角形' : cmd.shape === 'circle' ? '円' : '線';
        return { ok: true, message: `${shapeLabel} (${Math.round(w)}×${Math.round(h)}) を実体化しました`, appType: 'PAINT' };
      }

      case 'NOTEPAD_FIRE': {
        if (!p.alive || p.ragdoll) return { ok: false, message: '今は発射できません' };
        const clean = String(cmd.text || '').trim().slice(0, 28);
        if (!clean) return { ok: false, message: '発射する文字を入力してください' };
        const cost = clamp(6 + clean.length * 1.4, 8, 35);
        if (p.energy < cost) return { ok: false, message: `エネルギーが${Math.round(cost)}必要です` };
        p.energy -= cost;
        const dmg = clamp(6 + Math.round(clean.length * 0.7), 7, 24);
        const radius = clamp(12 + clean.length * 0.85, 13, 30);
        const dx = Math.cos(p.aimAngle);
        const dy = Math.sin(p.aimAngle);
        this.spawnProjectile(
          p,
          'NOTEPAD_BULLET',
          p.body.position.x + dx * 28,
          p.body.position.y - 8 + dy * 18,
          dx * 15,
          dy * 15,
          radius,
          dmg,
          10 + clean.length * 0.25,
          1.75,
          { text: clean, color: '#38BDF8', pushesWindows: clean.length >= 10 }
        );
        return { ok: true, message: `「${clean}」を発射 (${dmg}ダメ)`, appType: 'NOTEPAD' };
      }

      case 'CALC_EVAL': {
        if (p.energy < 15) return { ok: false, message: 'エネルギーが15必要です' };
        const parsed = evaluateSafeArithmetic(cmd.expr);
        if (!parsed.ok || parsed.value === undefined) {
          return { ok: false, message: parsed.error || '数式が正しくありません', appType: 'CALCULATOR' };
        }
        p.energy -= 15;
        const abs = Math.abs(parsed.value);
        if (abs === 42 || abs === 100) {
          p.buff = { damageMult: 1.35, speedMult: 1.25, defenseMult: 1.25, jumpMult: 1.15, expiresAt: this.elapsed + 10, label: '全強化' };
          this.emitFx({ type: 'HEAL', x: p.body.position.x, y: p.body.position.y - 24, value: '全強化!', color: '#F59E0B' });
          return { ok: true, message: `= ${parsed.value} · 全ステータス強化 (10秒)`, appType: 'CALCULATOR', data: { result: parsed.value } };
        }
        if (abs % 2 === 0) {
          p.buff = { damageMult: 1.28, speedMult: 1.05, defenseMult: 1.0, jumpMult: 1.0, expiresAt: this.elapsed + 8, label: '攻撃+28%' };
          return { ok: true, message: `= ${parsed.value} · 偶数: 攻撃力+28% (8秒)`, appType: 'CALCULATOR', data: { result: parsed.value } };
        }
        p.buff = { damageMult: 1.05, speedMult: 1.25, defenseMult: 1.18, jumpMult: 1.18, expiresAt: this.elapsed + 8, label: '速度+25%' };
        return { ok: true, message: `= ${parsed.value} · 奇数: 速度&ジャンプ強化 (8秒)`, appType: 'CALCULATOR', data: { result: parsed.value } };
      }

      case 'EXPLORER_EQUIP': {
        const found = p.inventory.find((i) => i.uid === cmd.uid);
        if (!found) return { ok: false, message: 'ファイルが見つかりません' };
        p.equippedUid = found.uid;
        return { ok: true, message: `${found.name} を装備しました`, appType: 'EXPLORER' };
      }

      case 'EXPLORER_DROP': {
        const idx = p.inventory.findIndex((i) => i.uid === cmd.uid);
        if (idx === -1) return { ok: false, message: 'ファイルが見つかりません' };
        const [removed] = p.inventory.splice(idx, 1);
        if (p.equippedUid === removed.uid) {
          p.equippedUid = p.inventory[0]?.uid ?? null;
        }
        if (BASE_WEAPONS.includes(removed.weaponId as BaseWeaponType)) {
          this.spawnPickup(p.body.position.x + p.facing * 42, p.body.position.y - 10, removed.weaponId as BaseWeaponType);
        }
        return { ok: true, message: `${removed.name} をドロップしました`, appType: 'EXPLORER' };
      }

      case 'EXPLORER_FUSE': {
        if (cmd.uidA === cmd.uidB) return { ok: false, message: '異なる2つのファイルを選んでください' };
        const a = p.inventory.find((i) => i.uid === cmd.uidA);
        const b = p.inventory.find((i) => i.uid === cmd.uidB);
        if (!a || !b) return { ok: false, message: '選択ファイルが見つかりません' };
        const fused = resolveFusion(a.weaponId, b.weaponId);
        if (!fused) return { ok: false, message: 'この組み合わせは合成できません' };
        p.inventory = p.inventory.filter((i) => i.uid !== a.uid && i.uid !== b.uid);
        this.giveWeapon(p, fused);
        this.emitFx({ type: 'TEXT_POP', x: p.body.position.x, y: p.body.position.y - 34, value: `合成 ${WEAPON_DEFS[fused].ext}`, color: WEAPON_DEFS[fused].color });
        return { ok: true, message: `${WEAPON_DEFS[fused].name} を合成しました！`, appType: 'EXPLORER' };
      }

      case 'TERMINAL_CMD': {
        const command = String(cmd.command || '').trim().toLowerCase();
        if (command === 'help') {
          return {
            ok: true,
            message: Object.keys(TERMINAL_COSTS).join(' | '),
            appType: 'TERMINAL',
          };
        }
        const cfg = TERMINAL_COSTS[command];
        if (!cfg) {
          return { ok: false, message: `不明なコマンド: "${command}"。"help" で一覧表示。`, appType: 'TERMINAL' };
        }
        const cdUntil = p.terminalCooldowns[command] ?? 0;
        if (this.elapsed < cdUntil) {
          return { ok: false, message: `クールダウン中: 残り ${Math.ceil(cdUntil - this.elapsed)}秒`, appType: 'TERMINAL' };
        }
        if (p.energy < cfg.cost) {
          return { ok: false, message: `エネルギーが${cfg.cost}必要です`, appType: 'TERMINAL' };
        }
        p.energy -= cfg.cost;
        p.terminalCooldowns[command] = this.elapsed + cfg.cd;

        if (command === 'gravity reverse') {
          this.gravityDir = this.gravityDir === 1 ? -1 : 1;
          this.engine.gravity.y = 1.55 * this.gravityDir;
          this.gravityRevertAt = this.elapsed + 6;
          this.notify('重力反転', `${p.name} が重力を反転させました！`, 'warning');
          return { ok: true, message: `重力を${this.gravityDir === -1 ? '上向き' : '下向き'}に反転 (6秒)`, appType: 'TERMINAL' };
        }
        if (command === 'spawn window') {
          const apps: AppType[] = ['NOTEPAD', 'PAINT', 'CALCULATOR', 'TERMINAL', 'MEDIA_PLAYER'];
          const pick = apps[Math.floor(Math.random() * apps.length)];
          const w = this.spawnWindow(pick, p.body.position.x + p.facing * 50, p.body.position.y - 95, p.id, false);
          return w
            ? { ok: true, message: `${w.title} ウィンドウを生成しました`, appType: 'TERMINAL' }
            : { ok: false, message: 'ウィンドウ上限またはメモリ不足です', appType: 'TERMINAL' };
        }
        if (command === 'shield enable') {
          p.shieldHp = Math.min(p.shieldMaxHp, Math.max(p.shieldHp, 50));
          p.shieldBrokenUntil = 0;
          this.emitFx({ type: 'HEAL', x: p.body.position.x, y: p.body.position.y - 16, value: 'シールドON', color: '#10B981' });
          return { ok: true, message: 'シールドを50HPまで回復しました', appType: 'TERMINAL' };
        }
        if (command === 'repair self') {
          p.hp = Math.min(p.maxHp, p.hp + 35);
          this.emitFx({ type: 'HEAL', x: p.body.position.x, y: p.body.position.y - 16, value: '+35 HP', color: '#10B981' });
          return { ok: true, message: 'HPを +35 修復しました', appType: 'TERMINAL' };
        }
        if (command === 'process scan') {
          const enemyCount = Array.from(this.players.values()).filter((o) => o.id !== p.id && o.alive).length;
          return {
            ok: true,
            message: `稼働中: 敵${enemyCount}人 / 窓${this.windows.size}枚 / ファイル${this.pickups.size}個 / ウイルス${this.viruses.size}体`,
            appType: 'TERMINAL',
          };
        }
        return { ok: true, message: '実行完了', appType: 'TERMINAL' };
      }

      case 'TASK_KILL': {
        // Strict rule: Players can ONLY kill their own spawned processes, never enemy players!
        const pid = String(cmd.pid || '');
        if (this.windows.has(pid)) {
          const w = this.windows.get(pid)!;
          if (w.ownerId !== p.id) return { ok: false, message: 'アクセス拒否: 自分のプロセスのみ終了可能', appType: 'TASK_MANAGER' };
          this.removeWindow(pid);
          return { ok: true, message: `${w.title} を終了しました`, appType: 'TASK_MANAGER' };
        }
        if (this.paintShapes.has(pid)) {
          const s = this.paintShapes.get(pid)!;
          if (s.ownerId !== p.id) return { ok: false, message: 'アクセス拒否: 自分の図形のみ削除可能', appType: 'TASK_MANAGER' };
          Matter.World.remove(this.world, s.body);
          this.paintShapes.delete(pid);
          return { ok: true, message: 'ペイント図形を削除しました', appType: 'TASK_MANAGER' };
        }
        if (pid === `media_${p.id}`) {
          p.mediaPlaying = false;
          return { ok: true, message: 'メディア再生を停止しました', appType: 'TASK_MANAGER' };
        }
        return { ok: false, message: 'システムまたは敵本体は終了できません', appType: 'TASK_MANAGER' };
      }

      case 'BROWSER_BUY': {
        const shopItem = BROWSER_SHOP_ITEMS.find((i) => i.id === cmd.itemId);
        if (!shopItem) return { ok: false, message: '商品が見つかりません', appType: 'BROWSER' };
        if (p.cycles < shopItem.cost) {
          return { ok: false, message: `${shopItem.cost} C 必要です (所持 ${p.cycles} C)`, appType: 'BROWSER' };
        }
        p.cycles -= shopItem.cost;
        if (shopItem.id === 'MEDKIT') {
          p.hp = Math.min(p.maxHp, p.hp + 45);
          this.emitFx({ type: 'HEAL', x: p.body.position.x, y: p.body.position.y - 20, value: '+45 HP', color: '#10B981' });
        } else if (shopItem.id === 'ENERGY_CELL') {
          p.energy = Math.min(p.maxEnergy, p.energy + 60);
          this.emitFx({ type: 'HEAL', x: p.body.position.x, y: p.body.position.y - 20, value: '+60 EN', color: '#38BDF8' });
        } else {
          this.giveWeapon(p, shopItem.id);
        }
        this.emitFx({ type: 'PURCHASE', x: p.body.position.x, y: p.body.position.y - 28, value: shopItem.name, color: '#F59E0B' });
        return { ok: true, message: `${shopItem.name} を購入しました`, appType: 'BROWSER' };
      }

      case 'MEDIA_TOGGLE': {
        p.mediaPlaying = Boolean(cmd.playing);
        return { ok: true, message: p.mediaPlaying ? '音楽再生中 · 音波を発生' : '再生を停止しました', appType: 'MEDIA_PLAYER' };
      }

      case 'WINDOW_ACTION': {
        if (cmd.action === 'RELAUNCH') {
          const appTypes = Object.keys(APP_META) as AppType[];
          const candidate = appTypes.find((t) => cmd.windowId === t) ?? 'NOTEPAD';
          const spawned = this.spawnWindow(candidate, p.body.position.x + p.facing * 70, p.body.position.y - 80, p.id, false);
          return spawned
            ? { ok: true, message: `${spawned.title} を再起動しました` }
            : { ok: false, message: '再起動できません（メモリ不足または上限）' };
        }
        const win = this.windows.get(cmd.windowId);
        if (!win) return { ok: false, message: 'ウィンドウが見つかりません' };
        if (cmd.action === 'MINIMIZE') {
          win.minimized = !win.minimized;
          return { ok: true, message: win.minimized ? `${win.title} を最小化しました` : `${win.title} を復元しました` };
        }
        if (cmd.action === 'MAXIMIZE') {
          win.maximized = !win.maximized;
          const targetW = win.maximized ? win.baseW * 1.38 : win.baseW;
          const targetH = win.maximized ? win.baseH * 1.38 : win.baseH;
          const sx = targetW / win.w;
          const sy = targetH / win.h;
          Matter.Body.scale(win.body, sx, sy);
          win.w = targetW;
          win.h = targetH;
          win.mass = Math.round(win.body.mass * 10) / 10;
          return { ok: true, message: win.maximized ? `${win.title} を最大化 (投擲35ダメ！)` : `${win.title} を元のサイズに戻しました` };
        }
        return { ok: false, message: '不明な操作です' };
      }
    }
  }

  public getPlayerProcesses(playerId: string): ProcessEntry[] {
    const list: ProcessEntry[] = [];
    for (const w of this.windows.values()) {
      if (w.ownerId === playerId) {
        list.push({
          pid: w.id,
          ownerId: playerId,
          name: `${w.title}.win`,
          kind: 'WINDOW',
          memoryMb: Math.round(w.mass * 18 + 24),
          hp: Math.round(w.hp),
          maxHp: w.maxHp,
        });
      }
    }
    for (const s of this.paintShapes.values()) {
      if (s.ownerId === playerId) {
        list.push({
          pid: s.id,
          ownerId: playerId,
          name: `paint_${s.kind}.obj`,
          kind: 'PAINT',
          memoryMb: 12,
          hp: Math.round(s.hp),
          maxHp: s.maxHp,
        });
      }
    }
    const p = this.players.get(playerId);
    if (p?.mediaPlaying) {
      list.push({
        pid: `media_${playerId}`,
        ownerId: playerId,
        name: 'media_synth.svc',
        kind: 'MEDIA',
        memoryMb: 18,
        hp: 100,
        maxHp: 100,
      });
    }
    return list;
  }

  public getNearestWindow(playerId: string): WindowSnapshot | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    const px = p.body.position.x;
    const py = p.body.position.y;
    let best: InternalWindow | null = null;
    let bestD = 96;
    for (const w of this.windows.values()) {
      if (w.crashed) continue;
      const d = dist(px, py, w.body.position.x, w.body.position.y);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    return best ? this.toWindowSnapshot(best) : null;
  }

  public step(dt: number) {
    if (this.phase !== 'PLAYING') return;

    this.tickCount += 1;
    this.elapsed += dt;
    if (this.mode !== 'TRAINING') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    }

    // Revert temporary terminal gravity
    if (this.gravityRevertAt > 0 && this.elapsed >= this.gravityRevertAt && this.activeEvent?.type !== 'GRAVITY_ERROR') {
      this.gravityRevertAt = 0;
      this.gravityDir = 1;
      this.engine.gravity.y = 1.55;
    }

    // Shrinking safe zone in LAST_PROCESS
    if (this.mode === 'LAST_PROCESS') {
      const shrink = Math.min(460, this.elapsed * 3.1);
      this.safeZoneLeft = 24 + shrink;
      this.safeZoneRight = WORLD_WIDTH - 24 - shrink;
    }

    // Update CPU AI state machines
    for (const p of this.players.values()) {
      if (p.isCpu) this.updateCpuAI(p, dt);
    }

    // Update players before physics step
    for (const p of this.players.values()) {
      this.updatePlayer(p, dt);
    }

    // Step Matter.js physics
    Matter.Engine.update(this.engine, dt * 1000);

    // Clamp players & windows against tunneling
    this.enforceBoundaries();

    // Check thrown window impacts
    this.updateWindows(dt);

    // Update projectiles
    this.updateProjectiles(dt);

    // Update pickups
    this.updatePickups(dt);

    // Update viruses (VIRUS_INVASION mode)
    if (this.mode === 'VIRUS_INVASION') {
      this.updateViruses(dt);
    }

    // Update capture zones (SYSTEM_CAPTURE mode)
    if (this.mode === 'SYSTEM_CAPTURE') {
      this.updateCaptureZones(dt);
    }

    // Update system events
    this.updateSystemEvents(dt);

    // Update character world objects (ice walls, portals, beams, lightning, summons, zones, icons)
    this.updateAbilityWorldObjects(dt);

    // Check win conditions
    if (this.mode !== 'TRAINING') {
      this.checkWinConditions();
    }
  }

  public cycleWeapon(playerId: string): WeaponId | null {
    const p = this.players.get(playerId);
    if (!p) return null;
    if (p.inventory.length === 0) {
      p.equippedUid = null;
      return null;
    }
    if (!p.equippedUid) {
      p.equippedUid = p.inventory[0].uid;
    } else {
      const idx = p.inventory.findIndex((i) => i.uid === p.equippedUid);
      if (idx === -1 || idx === p.inventory.length - 1) {
        p.equippedUid = null; // Cycle back to barehanded character normal attack
      } else {
        p.equippedUid = p.inventory[idx + 1].uid;
      }
    }
    return this.getEquippedWeapon(p);
  }

  private tryKickWindow(p: InternalPlayer) {
    const px = p.body.position.x;
    const py = p.body.position.y;
    const dx = Math.cos(p.aimAngle);
    const dy = Math.sin(p.aimAngle);
    p.kickTimer = 0.24;
    for (const w of this.windows.values()) {
      if (w.crashed || w.grabbedBy === p.id) continue;
      if (dist(px, py, w.body.position.x, w.body.position.y) < Math.max(w.w, w.h) * 0.65 + 48) {
        const massScale = w.sizeClass === 'SMALL' ? 21 : w.sizeClass === 'MEDIUM' ? 15 : 10;
        const boost = p.characterId === 'BROWN' ? 1.25 : 1.0;
        Matter.Body.setVelocity(w.body, {
          x: dx * massScale * boost,
          y: dy * massScale * boost - 3 * this.gravityDir,
        });
        Matter.Body.setAngularVelocity(w.body, (dx >= 0 ? 1 : -1) * 0.18);
        Matter.Body.setVelocity(p.body, { x: p.body.velocity.x - dx * 3.5, y: p.body.velocity.y });
        w.thrownBy = p.id;
        w.thrownTimer = 1.6;
        this.emitFx({ type: 'KICK', x: w.body.position.x, y: w.body.position.y, color: p.color, value: '蹴り!' });
        break;
      }
    }
  }

  private tryTogglePossessWindow(p: InternalPlayer) {
    // Pure Battle Update: entering inside windows is permanently disabled.
    p.possessingWindowId = null;
  }

  private trySwitchClone(p: InternalPlayer) {
    if (p.characterId !== 'WHITE' || p.ability.cloneSwitchCooldown > 0) return;
    const clone = Array.from(this.summons.values()).find((s) => s.ownerId === p.id && s.kind === 'CLONE');
    if (!clone) return;
    const ox = p.body.position.x;
    const oy = p.body.position.y;
    Matter.Body.setPosition(p.body, { x: clone.x, y: clone.y });
    clone.x = ox;
    clone.y = oy;
    p.ability.cloneSwitchCooldown = 12;
    this.emitFx({ type: 'PORTAL_WARP', x: p.body.position.x, y: p.body.position.y, color: '#F8FAFC', value: '位置交換!' });
  }

  private updateAbilityWorldObjects(dt: number) {
    this.taskbarDamagedTimer = Math.max(0, this.taskbarDamagedTimer - dt);
    this.wallpaperCracks = this.wallpaperCracks.filter((c) => {
      c.life -= dt;
      return c.life > 0;
    });
    this.beams = this.beams.filter((b) => {
      b.life -= dt;
      return b.life > 0;
    });
    this.lightningArcs = this.lightningArcs.filter((l) => {
      l.life -= dt;
      return l.life > 0;
    });
    this.tethers = this.tethers.filter((t) => {
      t.life -= dt;
      return t.life > 0;
    });

    // Ice walls decay
    for (const iw of Array.from(this.iceWalls.values())) {
      iw.life -= dt;
      if (iw.life <= 0 || iw.hp <= 0) {
        Matter.World.remove(this.world, iw.body);
        this.iceWalls.delete(iw.id);
      }
    }

    // Portals decay & teleport players/pickups/small windows
    for (let i = this.portals.length - 1; i >= 0; i -= 1) {
      const ptl = this.portals[i];
      ptl.life -= dt;
      if (ptl.life <= 0) {
        this.portals.splice(i, 1);
        continue;
      }
      for (const pl of this.players.values()) {
        if (!pl.alive || pl.ragdoll || pl.ability.portalCooldown > 0) continue;
        const px = pl.body.position.x;
        const py = pl.body.position.y;
        if (dist(px, py, ptl.ax, ptl.ay) < ptl.radius + 14) {
          Matter.Body.setPosition(pl.body, { x: ptl.bx, y: ptl.by });
          pl.ability.portalCooldown = 0.8;
          if (pl.characterId === 'PURPLE') this.statusMgr.applyPortalMomentum(pl.ability, 3.0, 1.38);
          this.emitFx({ type: 'PORTAL_WARP', x: ptl.bx, y: ptl.by, color: ptl.color });
        } else if (dist(px, py, ptl.bx, ptl.by) < ptl.radius + 14) {
          Matter.Body.setPosition(pl.body, { x: ptl.ax, y: ptl.ay });
          pl.ability.portalCooldown = 0.8;
          if (pl.characterId === 'PURPLE') this.statusMgr.applyPortalMomentum(pl.ability, 3.0, 1.38);
          this.emitFx({ type: 'PORTAL_WARP', x: ptl.ax, y: ptl.ay, color: ptl.color });
        }
      }
      for (const w of this.windows.values()) {
        if (w.crashed || w.sizeClass !== 'SMALL' || w.grabbedBy) continue;
        if (dist(w.body.position.x, w.body.position.y, ptl.ax, ptl.ay) < ptl.radius + 22) {
          Matter.Body.setPosition(w.body, { x: ptl.bx, y: ptl.by - 20 });
        }
      }
    }

    // Field zones (STRING_NET, STICKY_SLIME, TIME_SLOW)
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const zn = this.zones[i];
      zn.life -= dt;
      if (zn.life <= 0) {
        this.zones.splice(i, 1);
        continue;
      }
      for (const pl of this.players.values()) {
        if (!pl.alive || pl.id === zn.ownerId) continue;
        if (dist(pl.body.position.x, pl.body.position.y, zn.x, zn.y) <= zn.radius) {
          if (zn.kind === 'STRING_NET' || zn.kind === 'STICKY_SLIME') {
            this.statusMgr.applySlow(pl.ability, 0.25, 0.58, false);
          } else if (zn.kind === 'TIME_SLOW') {
            this.statusMgr.applySlow(pl.ability, 0.25, 0.45, false);
          }
        }
      }
      if (zn.kind === 'TIME_SLOW') {
        for (const w of this.windows.values()) {
          if (dist(w.body.position.x, w.body.position.y, zn.x, zn.y) <= zn.radius) {
            Matter.Body.setVelocity(w.body, { x: w.body.velocity.x * 0.9, y: w.body.velocity.y * 0.9 });
          }
        }
      }
    }

    // Summons (CLONE, TURRET, REMOTE_BOMB, STONE_PILLAR, AFTERIMAGE, REFLECT_WALL, MIRROR_WALL)
    for (const s of Array.from(this.summons.values())) {
      s.life -= dt;
      if (s.life <= 0 || s.hp <= 0) {
        if (s.body) Matter.World.remove(this.world, s.body);
        this.summons.delete(s.id);
        continue;
      }
      if (s.kind === 'CLONE' || s.kind === 'TURRET') {
        s.attackTimer -= dt;
        let target: InternalPlayer | null = null;
        let bestD = s.kind === 'TURRET' ? 420 : 320;
        for (const pl of this.players.values()) {
          if (!pl.alive || pl.id === s.ownerId) continue;
          if (this.mode === 'SYSTEM_CAPTURE' && pl.team === this.players.get(s.ownerId)?.team) continue;
          const d = dist(s.x, s.y, pl.body.position.x, pl.body.position.y);
          if (d < bestD) {
            bestD = d;
            target = pl;
          }
        }
        if (target) {
          const dx = target.body.position.x - s.x;
          const dy = target.body.position.y - s.y;
          s.facing = dx >= 0 ? 1 : -1;
          if (s.kind === 'CLONE' && Math.abs(dx) > 90) {
            s.x = clamp(s.x + s.facing * 2.4, 36, WORLD_WIDTH - 36);
          }
          if (s.attackTimer <= 0) {
            s.attackTimer = s.kind === 'TURRET' ? 1.05 : 1.15;
            const owner = this.players.get(s.ownerId);
            if (owner) {
              const a = Math.atan2(dy, dx);
              this.spawnProjectile(owner, s.kind === 'TURRET' ? 'TURRET_SHOT' : 'LIGHT_SHOT', s.x, s.y - 4, Math.cos(a) * 14, Math.sin(a) * 14, 7, s.kind === 'TURRET' ? 6 : 3, 5, 1.3, {
                color: s.color,
                meta: { fromCharacter: true, passesPortal: true },
              });
            }
          }
        }
      }
    }

    // Update desktop icon simple physics
    for (const ic of this.desktopIcons) {
      if (ic.broken) continue;
      if (Math.abs(ic.vx) > 0.1 || Math.abs(ic.vy) > 0.1) {
        ic.x = clamp(ic.x + ic.vx, 28, WORLD_WIDTH - 28);
        ic.y = clamp(ic.y + ic.vy, 36, FLOOR_Y - 22);
        ic.vy += 0.25 * this.gravityDir;
        ic.vx *= 0.96;
        if (ic.y >= FLOOR_Y - 22) {
          ic.vy *= -0.35;
          ic.vx *= 0.8;
        }
      }
    }
  }

  private updateCpuAI(p: InternalPlayer, dt: number) {
    if (!p.alive || p.ragdoll) {
      p.input = { ...DEFAULT_INPUT };
      return;
    }
    const cfg = CPU_CONFIG[p.cpuDifficulty];
    p.aiState.decisionTimer -= dt;
    p.aiState.jumpWait = Math.max(0, p.aiState.jumpWait - dt);

    const px = p.body.position.x;
    const py = p.body.position.y;

    // Pick closest target (enemy player or virus)
    let targetX = WORLD_WIDTH / 2;
    let targetY = FLOOR_Y - 120;
    let targetDist = Infinity;

    if (this.mode === 'VIRUS_INVASION' && this.viruses.size > 0) {
      for (const v of this.viruses.values()) {
        const d = dist(px, py, v.x, v.y);
        if (d < targetDist) {
          targetDist = d;
          targetX = v.x;
          targetY = v.y;
        }
      }
    } else {
      for (const o of this.players.values()) {
        if (o.id === p.id || !o.alive) continue;
        if (this.mode === 'SYSTEM_CAPTURE' && o.team === p.team) continue;
        const ox = o.ragdoll ? o.ragdoll.limbs.torso.body.position.x : o.body.position.x;
        const oy = o.ragdoll ? o.ragdoll.limbs.torso.body.position.y : o.body.position.y;
        const d = dist(px, py, ox, oy);
        if (d < targetDist) {
          targetDist = d;
          targetX = ox;
          targetY = oy;
        }
      }
    }

    // Find nearby pickup if unarmed
    if (!this.getEquippedWeapon(p) && this.pickups.size > 0) {
      let bestPick: FilePickupSnapshot | null = null;
      let bestPD = 420;
      for (const pk of this.pickups.values()) {
        const d = dist(px, py, pk.x, pk.y);
        if (d < bestPD) {
          bestPD = d;
          bestPick = pk;
        }
      }
      if (bestPick) {
        p.aiState.mode = 'SEEK_WEAPON';
        targetX = bestPick.x;
        targetY = bestPick.y;
        targetDist = bestPD;
      }
    } else if (p.aiState.decisionTimer <= 0) {
      p.aiState.decisionTimer = cfg.react + Math.random() * 0.45;
      p.aiState.strafeDir = Math.random() > 0.5 ? 1 : -1;

      if (this.mode === 'SYSTEM_CAPTURE' && Math.random() < 0.55) {
        const uncapped = this.captureZones.find((z) => z.owner !== p.team) ?? this.captureZones[0];
        if (uncapped) {
          targetX = uncapped.x;
          targetY = uncapped.y;
          p.aiState.mode = 'CAPTURE';
        }
      } else if (p.hp < 28 && Math.random() < cfg.accuracy) {
        p.aiState.mode = 'EVADE';
      } else if (p.grabbedWindowId) {
        p.aiState.mode = 'THROW_WINDOW';
      } else if (Math.random() < 0.22 * cfg.aggression) {
        p.aiState.mode = 'GRAB_WINDOW';
      } else if (targetDist < 220) {
        p.aiState.mode = 'COMBAT';
      } else {
        p.aiState.mode = 'CHASE';
      }
    }

    // Stay inside shrinking safe zone
    if (px < this.safeZoneLeft + 60) targetX = this.safeZoneLeft + 180;
    if (px > this.safeZoneRight - 60) targetX = this.safeZoneRight - 180;

    const dx = targetX - px;
    const dy = targetY - py;
    const aimNoise = (1 - cfg.accuracy) * (Math.random() - 0.5) * 0.4;
    const aimAngle = Math.atan2(dy, dx) + aimNoise;

    const input: PlayerInput = {
      left: false,
      right: false,
      jump: false,
      jumpPressed: false,
      crouch: false,
      aimAngle,
      attackPressed: false,
      attackHeld: false,
      grabPressed: false,
      throwPressed: false,
      specialPressed: false,
      dashPressed: false,
      interactPressed: false,
    };

    if (p.aiState.mode === 'EVADE') {
      input.left = dx > 0;
      input.right = dx < 0;
      if (p.dashCooldown <= 0 && targetDist < 180) input.dashPressed = true;
    } else {
      if (Math.abs(dx) > 48 || p.aiState.mode === 'SEEK_WEAPON' || p.aiState.mode === 'CAPTURE') {
        input.left = dx < -18;
        input.right = dx > 18;
      } else if (p.aiState.mode === 'COMBAT') {
        input.left = p.aiState.strafeDir < 0;
        input.right = p.aiState.strafeDir > 0;
      }
    }

    if (dy < -75 && p.grounded && p.aiState.jumpWait <= 0) {
      input.jump = true;
      input.jumpPressed = true;
      p.aiState.jumpWait = 0.55;
    } else if (p.grounded && Math.random() < 0.008) {
      input.jump = true;
      input.jumpPressed = true;
    }

    // CPU AI 2.0: respect character preferred range, NAVY stealth, and use unique abilities!
    const charDef = getCharacterDef(p.characterId);
    const inPrefRange = targetDist >= charDef.aiPreferredRange.min && targetDist <= charDef.aiPreferredRange.max;
    if (p.aiState.mode === 'GRAB_WINDOW' && !p.grabbedWindowId) {
      const nearest = this.getNearestWindow(p.id);
      if (nearest) {
        if (dist(px, py, nearest.x, nearest.y) < 84) {
          input.grabPressed = true;
          p.aiState.mode = 'THROW_WINDOW';
        } else {
          input.left = nearest.x < px;
          input.right = nearest.x > px;
        }
      } else {
        p.aiState.mode = 'CHASE';
      }
    } else if (p.aiState.mode === 'THROW_WINDOW' && p.grabbedWindowId) {
      if (targetDist < 540) input.throwPressed = true;
    } else if (targetDist < 480) {
      if (p.specialCooldown <= 0 && Math.random() < 0.025 * cfg.aggression) {
        input.specialPressed = true;
      } else if (p.aiState.chargeTimer > 0) {
        p.aiState.chargeTimer -= dt;
        input.chargeHeld = true;
        if (p.aiState.chargeTimer <= 0) {
          input.chargeHeld = false;
          input.chargeReleased = true;
        }
      } else if (inPrefRange && Math.random() < 0.01 * cfg.aggression) {
        p.aiState.chargeTimer = 0.75 + Math.random() * 0.5;
        input.chargeHeld = true;
      } else if (targetDist < charDef.aiPreferredRange.max + 80 && Math.random() < 0.1 * cfg.aggression) {
        input.attackPressed = true;
        input.attackHeld = true;
      }
      // Keep preferred distance for ranged archetypes
      if (charDef.aiStyle === 'RANGED' && targetDist < charDef.aiPreferredRange.min * 0.75) {
        input.left = dx > 0;
        input.right = dx < 0;
      }
    }

    p.input = input;
  }

  private updatePlayer(p: InternalPlayer, dt: number) {
    p.animTime += dt;
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashActiveTimer = Math.max(0, p.dashActiveTimer - dt);
    p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    p.specialCooldown = Math.max(0, p.specialCooldown - dt);
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hurtTimer = Math.max(0, p.hurtTimer - dt);
    p.landTimer = Math.max(0, p.landTimer - dt);
    p.punchTimer = Math.max(0, p.punchTimer - dt);
    p.throwTimer = Math.max(0, p.throwTimer - dt);
    p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    p.energy = Math.min(p.maxEnergy, p.energy + 11 * dt);
    p.orbitShieldAngle += dt * 3.8;

    if (p.buff && this.elapsed >= p.buff.expiresAt) {
      p.buff = null;
    }

    // Passive HP & shield regeneration over time disabled per pure battle rules.

    // Media Player passive sonic pulse
    if (p.alive && p.mediaPlaying) {
      p.mediaPulseTimer -= dt;
      if (p.mediaPulseTimer <= 0) {
        p.mediaPulseTimer = 1.35;
        this.explodeAt(p.body.position.x, p.body.position.y, 130, 6, 10, p.id, '#A855F7', true);
      }
    }

    // Respawn handling
    if (!p.alive) {
      if (p.ragdoll) {
        p.ragdoll.timer -= dt;
        this.clampRagdoll(p.ragdoll);
      }
      if (this.mode !== 'LAST_PROCESS') {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          this.clearRagdoll(p);
          p.alive = true;
          p.hp = p.maxHp;
          p.energy = p.maxEnergy;
          p.shieldHp = p.shieldMaxHp;
          p.invulnTimer = RESPAWN_INVULN_SECONDS;
          const rx = clamp(200 + Math.random() * (WORLD_WIDTH - 400), this.safeZoneLeft + 60, this.safeZoneRight - 60);
          Matter.Body.setPosition(p.body, { x: rx, y: FLOOR_Y - 220 });
          Matter.Body.setVelocity(p.body, { x: 0, y: 0 });
          this.emitFx({ type: 'HEAL', x: rx, y: FLOOR_Y - 220, value: 'RESPAWN', color: p.color });
        }
      }
      p.anim = 'KO';
      return;
    }

    // Ragdoll state update
    if (p.ragdoll) {
      this.clampRagdoll(p.ragdoll);
      p.ragdoll.timer -= dt;
      if (p.ragdoll.timer <= 0) {
        this.clearRagdoll(p);
        p.anim = 'GetUp';
        p.hurtTimer = 0.2;
        p.invulnTimer = Math.max(p.invulnTimer, 0.55); // Wake-up protection against knockback trapping
      } else {
        p.anim = 'Ragdoll';
      }
      this.resetOneShotInputs(p);
      return;
    }

    // Safe zone damage in LAST_PROCESS
    const px = p.body.position.x;
    if (this.mode === 'LAST_PROCESS' && (px < this.safeZoneLeft || px > this.safeZoneRight)) {
      if (this.tickCount % 20 === 0) {
        this.applyDamage(p, 4, null, 0, -2, false);
      }
    }

    const input = p.input;
    p.aimAngle = input.aimAngle;
    p.facing = Math.cos(p.aimAngle) >= 0 ? 1 : -1;
    p.crouching = input.crouch && p.grounded;

    // Tick character ability status effects & record GOLD rewind buffer
    this.statusMgr.tickPlayer(p.ability, dt);
    p.kickTimer = Math.max(0, p.kickTimer - dt);
    p.slideTimer = Math.max(0, p.slideTimer - dt);
    p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
    this.statusMgr.recordRewind(p.ability, this.elapsed, px, p.body.position.y, p.body.velocity.x, p.body.velocity.y);

    // GOLD Time Sense passive: slow nearby enemy projectiles
    if (p.characterId === 'GOLD' && p.ability.timeSenseCooldown <= 0) {
      for (const pr of this.projectiles.values()) {
        if (pr.ownerId !== p.id && !pr.meta?.timeSlowed && dist(px, p.body.position.y, pr.x, pr.y) < 120) {
          pr.vx *= 0.45;
          pr.vy *= 0.45;
          pr.meta = { ...(pr.meta ?? {}), timeSlowed: true };
          p.ability.timeSenseCooldown = 6.0;
          this.emitFx({ type: 'TEXT_POP', x: px, y: p.body.position.y - 30, value: '時間感知!', color: '#FBBF24' });
          break;
        }
      }
    }

    // Window Possession tracking (move player with possessed window; escape button V)
    if (input.possessPressed) {
      this.tryTogglePossessWindow(p);
    }
    if (input.switchClonePressed) {
      this.trySwitchClone(p);
    }
    if (p.possessingWindowId) {
      const pw = this.windows.get(p.possessingWindowId);
      if (!pw || pw.crashed) {
        p.possessingWindowId = null;
      } else {
        Matter.Body.setPosition(p.body, { x: pw.body.position.x, y: pw.body.position.y });
        Matter.Body.setVelocity(p.body, { x: 0, y: 0 });
        if (input.attackPressed || input.specialPressed) {
          this.performAttack(p, Boolean(input.specialPressed));
        }
        p.anim = 'Idle';
        this.resetOneShotInputs(p);
        return;
      }
    }

    // Ground & wall detection
    const wasGrounded = p.grounded;
    const footY = this.gravityDir === 1 ? p.body.position.y + 33 : p.body.position.y - 33;
    const checkBodies: Matter.Body[] = [...this.platformBodies];
    for (const w of this.windows.values()) {
      if (!w.crashed && w.grabbedBy !== p.id) checkBodies.push(w.body);
    }
    for (const iw of this.iceWalls.values()) checkBodies.push(iw.body);
    for (const s of this.paintShapes.values()) checkBodies.push(s.body);
    for (const sm of this.summons.values()) {
      if (sm.body) checkBodies.push(sm.body);
    }

    const hits = Matter.Query.point(checkBodies, { x: p.body.position.x, y: footY });
    const hitsL = Matter.Query.point(checkBodies, { x: p.body.position.x - 10, y: footY });
    const hitsR = Matter.Query.point(checkBodies, { x: p.body.position.x + 10, y: footY });
    p.grounded = (hits.length > 0 || hitsL.length > 0 || hitsR.length > 0) && (this.gravityDir === 1 ? p.body.velocity.y >= -1.2 : p.body.velocity.y <= 1.2);
    if (p.grounded) {
      p.coyoteTimer = 0.1;
      p.airJumpsLeft = 1;
      if (!wasGrounded) p.landTimer = 0.12;
      // Window surf: inherit horizontal velocity of moving window underfoot
      const surfWin = Array.from(this.windows.values()).find(
        (w) => !w.crashed && Math.abs(p.body.position.x - w.body.position.x) < w.w / 2 && Math.abs(footY - (w.body.position.y - w.h / 2)) < 14
      );
      if (surfWin && Math.abs(surfWin.body.velocity.x) > 0.6) {
        Matter.Body.setPosition(p.body, { x: p.body.position.x + surfWin.body.velocity.x * 0.45, y: p.body.position.y });
      }
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    // Wall contact detection (for Wall Slide / Wall Jump / LIME Wall Crawl)
    p.wallContact = 0;
    if (!p.grounded) {
      if (Matter.Query.point(checkBodies, { x: p.body.position.x - 18, y: p.body.position.y }).length > 0) p.wallContact = -1;
      else if (Matter.Query.point(checkBodies, { x: p.body.position.x + 18, y: p.body.position.y }).length > 0) p.wallContact = 1;
      if (p.characterId === 'LIME' && p.wallContact !== 0 && input.jump) {
        Matter.Body.setVelocity(p.body, { x: p.body.velocity.x, y: -5.2 * this.gravityDir });
      } else if (p.wallContact !== 0 && p.body.velocity.y > 2.2) {
        Matter.Body.setVelocity(p.body, { x: p.body.velocity.x, y: 2.2 });
      }
    }

    // Heated window contact DoT (BLACK passive HEAT UP, non-stacking)
    for (const w of this.windows.values()) {
      if (w.crashed) continue;
      if (w.status.heatedTimer > 0 && w.status.heatedBy !== p.id && p.ability.burnCooldown <= 0) {
        if (Math.abs(p.body.position.x - w.body.position.x) < w.w / 2 + 18 && Math.abs(p.body.position.y - w.body.position.y) < w.h / 2 + 32) {
          p.ability.burnCooldown = 0.85;
          this.applyDamage(p, 3, w.status.heatedBy, 0, -2, false);
        }
      }
    }

    // Drop through one-way platform on S press
    if (input.crouch && p.grounded && p.body.position.y < FLOOR_Y - 50) {
      Matter.Body.setPosition(p.body, { x: p.body.position.x, y: p.body.position.y + 18 * this.gravityDir });
      p.grounded = false;
      p.dropThroughTimer = 0.25;
    }

    // Horizontal movement (including status effects, carry weight, and BROWN/GRAY heavy-lifter bonuses)
    const carryFactor = p.grabbedWindowId
      ? p.characterId === 'BROWN' || p.characterId === 'GRAY'
        ? 0.94
        : 0.78
      : 1;
    const speedMult = (p.buff?.speedMult ?? 1) * carryFactor * (p.crouching ? 0.55 : 1) * this.statusMgr.getSpeedMultiplier(p.ability);
    const maxSpeed = 6.9 * speedMult;
    let targetVx = 0;
    if (input.left) targetVx -= maxSpeed;
    if (input.right) targetVx += maxSpeed;

    if (p.dashActiveTimer <= 0) {
      const accel = p.grounded ? 0.28 : 0.16;
      const nextVx = p.body.velocity.x + (targetVx - p.body.velocity.x) * accel;
      Matter.Body.setVelocity(p.body, { x: nextVx, y: p.body.velocity.y });
    }

    // Dash / Crouch Slide (Q)
    if (input.dashPressed && p.dashCooldown <= 0) {
      p.dashCooldown = 1.1;
      p.dashActiveTimer = 0.16;
      p.dodgeTimer = 0.18;
      if (p.crouching) p.slideTimer = 0.26;
      const dir = input.left ? -1 : input.right ? 1 : p.facing;
      Matter.Body.setVelocity(p.body, { x: dir * 15.5, y: p.body.velocity.y * 0.25 });
      p.invulnTimer = Math.max(p.invulnTimer, 0.26);
      this.emitFx({ type: 'TEXT_POP', x: px, y: p.body.position.y, value: '>>', color: p.color });
    }

    // Variable Jump + Double Jump + Wall Jump (W / Space)
    const jumpMult = p.buff?.jumpMult ?? 1;
    if (input.jumpPressed) {
      if (p.coyoteTimer > 0) {
        Matter.Body.setVelocity(p.body, { x: p.body.velocity.x, y: -13.6 * jumpMult * this.gravityDir });
        p.grounded = false;
        p.coyoteTimer = 0;
      } else if (p.wallContact !== 0) {
        Matter.Body.setVelocity(p.body, { x: -p.wallContact * 11, y: -12.6 * jumpMult * this.gravityDir });
        p.wallContact = 0;
      } else if (p.airJumpsLeft > 0) {
        p.airJumpsLeft -= 1;
        Matter.Body.setVelocity(p.body, { x: p.body.velocity.x, y: -12.2 * jumpMult * this.gravityDir });
        this.emitFx({ type: 'TEXT_POP', x: px, y: p.body.position.y + 18, value: '▲', color: p.color });
      }
    }
    if (!input.jump && (this.gravityDir === 1 ? p.body.velocity.y < -5.2 : p.body.velocity.y > 5.2)) {
      Matter.Body.setVelocity(p.body, { x: p.body.velocity.x, y: p.body.velocity.y * 0.85 });
    }

    // Grab / Throw / Kick window
    if (input.grabPressed) {
      this.tryGrabOrReleaseWindow(p);
    }
    if (input.throwPressed && p.grabbedWindowId) {
      this.throwGrabbedWindow(p);
    }
    if (input.kickPressed) {
      this.tryKickWindow(p);
    }

    // Keep grab constraint hand anchor updated & export anchor coordinates for procedural IK
    if (p.grabConstraint && p.grabbedWindowId) {
      p.grabConstraint.pointA = { x: p.facing * 20, y: -14 };
      const gw = this.windows.get(p.grabbedWindowId);
      if (gw) {
        p.grabAnchorX = gw.body.position.x + (p.grabConstraint.pointB?.x ?? 0);
        p.grabAnchorY = gw.body.position.y + (p.grabConstraint.pointB?.y ?? 0);
      }
    } else {
      p.grabAnchorX = null;
      p.grabAnchorY = null;
    }

    // Shift + LMB Charging for Character Charge Attack
    const charDef = getCharacterDef(p.characterId);
    const chargeMax = charDef.charge.maxCharge ?? 1.5;
    p.ability.chargeMax = chargeMax;
    if (input.chargeHeld) {
      p.ability.isCharging = true;
      p.ability.chargeSlowMult = p.characterId === 'BLACK' ? 0.58 : 0.72;
      p.ability.chargeTime = Math.min(chargeMax, p.ability.chargeTime + dt);
    } else if (input.chargeReleased || (p.ability.isCharging && !input.chargeHeld)) {
      const ratio = p.ability.chargeTime / Math.max(0.2, chargeMax);
      p.ability.isCharging = false;
      p.ability.chargeSlowMult = 1;
      p.ability.chargeTime = 0;
      if (ratio >= 0.16) {
        const actor = this.toAbilityActor(p);
        this.abilityCtrl.performChargeRelease(actor, this.buildAbilityHost(), ratio);
        p.punchTimer = actor.punchTimer;
      }
    } else {
      // Standard Attacks (Normal or File Weapon on LMB; Special on R)
      if (input.attackPressed || input.attackHeld) {
        this.performAttack(p, false);
      }
    }
    if (input.specialPressed) {
      this.performAttack(p, true);
    }

    // Animation state selection (covers all 22 states)
    const absVx = Math.abs(p.body.velocity.x);
    if (p.kickTimer > 0) p.anim = 'Kick';
    else if (p.throwTimer > 0) p.anim = 'Throw';
    else if (p.slideTimer > 0) p.anim = 'Slide';
    else if (p.dodgeTimer > 0) p.anim = 'Dodge';
    else if (p.punchTimer > 0) p.anim = p.grounded ? 'Punch' : 'AirAttack';
    else if (p.hurtTimer > 0) p.anim = 'Hurt';
    else if (p.grabbedWindowId) p.anim = absVx > 1.1 ? 'Carry' : 'Grab';
    else if (p.wallContact !== 0 && !p.grounded) p.anim = p.characterId === 'LIME' && input.jump ? 'WallClimb' : 'WallSlide';
    else if (!p.grounded) p.anim = (this.gravityDir === 1 ? p.body.velocity.y < 0 : p.body.velocity.y > 0) ? (p.airJumpsLeft === 0 ? 'DoubleJump' : 'Jump') : 'Fall';
    else if (p.landTimer > 0) p.anim = 'Land';
    else if (absVx > 4.6) p.anim = 'Run';
    else if (absVx > 0.7) p.anim = 'Walk';
    else p.anim = 'Idle';

    p.vx = p.body.velocity.x;
    p.vy = p.body.velocity.y;
    this.resetOneShotInputs(p);
  }

  private resetOneShotInputs(p: InternalPlayer) {
    p.input.jumpPressed = false;
    p.input.attackPressed = false;
    p.input.chargeReleased = false;
    p.input.grabPressed = false;
    p.input.throwPressed = false;
    p.input.kickPressed = false;
    p.input.specialPressed = false;
    p.input.dashPressed = false;
    p.input.interactPressed = false;
    p.input.possessPressed = false;
    p.input.switchClonePressed = false;
  }

  private clampRagdoll(r: InternalRagdoll) {
    for (const limb of Object.values(r.limbs)) {
      const b = limb.body;
      const x = clamp(b.position.x, 22, WORLD_WIDTH - 22);
      const y = clamp(b.position.y, 24, FLOOR_Y - 10);
      if (x !== b.position.x || y !== b.position.y) {
        Matter.Body.setPosition(b, { x, y });
        Matter.Body.setVelocity(b, { x: b.velocity.x * 0.4, y: b.velocity.y * 0.4 });
      }
    }
  }

  private enforceBoundaries() {
    for (const p of this.players.values()) {
      if (!p.alive || p.ragdoll) continue;
      const b = p.body;
      const x = clamp(b.position.x, 22, WORLD_WIDTH - 22);
      const y = clamp(b.position.y, 36, FLOOR_Y - 31);
      if (x !== b.position.x || y !== b.position.y) {
        Matter.Body.setPosition(b, { x, y });
      }
      if (Math.abs(b.velocity.x) > 24 || Math.abs(b.velocity.y) > 24) {
        Matter.Body.setVelocity(b, { x: clamp(b.velocity.x, -24, 24), y: clamp(b.velocity.y, -24, 24) });
      }
    }
    for (const w of this.windows.values()) {
      const b = w.body;
      const x = clamp(b.position.x, w.w / 2 + 6, WORLD_WIDTH - w.w / 2 - 6);
      const y = clamp(b.position.y, w.h / 2 + 6, FLOOR_Y - w.h / 2 - 2);
      if (x !== b.position.x || y !== b.position.y) {
        Matter.Body.setPosition(b, { x, y });
        Matter.Body.setVelocity(b, { x: b.velocity.x * -0.3, y: b.velocity.y * -0.2 });
      }
    }
  }

  private updateWindows(dt: number) {
    for (const w of Array.from(this.windows.values())) {
      if (w.crashed) continue;
      const exp = this.statusMgr.tickWindow(w.status, dt);
      if (exp.frozenExpired || exp.stickyExpired) {
        w.body.friction = w.status.originalFriction;
      }
      if (w.thrownTimer > 0) {
        w.thrownTimer -= dt;
        const speed = Math.hypot(w.body.velocity.x, w.body.velocity.y);
        if (speed > 4.2) {
          const baseDmg = w.maximized ? WINDOW_DAMAGE_BY_CLASS.MAXIMIZED : WINDOW_DAMAGE_BY_CLASS[w.sizeClass];
          const dmg = Math.min(38, Math.round(baseDmg * clamp(speed / 12, 0.75, 1.4)));

          for (const p of this.players.values()) {
            if (!p.alive || p.id === w.thrownBy) continue;
            const px = p.ragdoll ? p.ragdoll.limbs.torso.body.position.x : p.body.position.x;
            const py = p.ragdoll ? p.ragdoll.limbs.torso.body.position.y : p.body.position.y;
            if (dist(px, py, w.body.position.x, w.body.position.y) < Math.max(w.w, w.h) * 0.58 + 18) {
              this.applyDamage(p, dmg, w.thrownBy, w.body.velocity.x * 0.9, w.body.velocity.y * 0.6 - 5, true);
              this.damageWindow(w, 24, w.thrownBy);
              w.thrownTimer = 0;
              break;
            }
          }
          for (const v of this.viruses.values()) {
            if (dist(v.x, v.y, w.body.position.x, w.body.position.y) < Math.max(w.w, w.h) * 0.58 + v.radius) {
              this.damageVirus(v, dmg * 1.1, w.thrownBy);
              this.damageWindow(w, 20, w.thrownBy);
              w.thrownTimer = 0;
              break;
            }
          }
        }
        if (w.thrownTimer <= 0) {
          w.thrownBy = null;
        }
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (const pr of Array.from(this.projectiles.values())) {
      pr.life -= dt;
      if (pr.life <= 0) {
        if (pr.explodes) {
          this.explodeAt(pr.x, pr.y, 130, pr.damage, pr.knockback, pr.ownerId, pr.color);
        }
        this.projectiles.delete(pr.id);
        continue;
      }

      if (pr.kind === 'ZIP_BOMB') {
        pr.vy += 0.32 * this.gravityDir;
      }
      if (pr.meta?.gravity) {
        pr.vy += pr.meta.gravity * this.gravityDir;
      }
      if (pr.meta?.glitchAmp && pr.meta?.glitchFreq) {
        const perp = Math.atan2(pr.baseVy, pr.baseVx) + Math.PI / 2;
        const osc = Math.sin(this.elapsed * pr.meta.glitchFreq + (pr.meta.glitchPhase ?? 0)) * pr.meta.glitchAmp;
        pr.vx = pr.baseVx + Math.cos(perp) * osc;
        pr.vy = pr.baseVy + Math.sin(perp) * osc;
      }

      if (pr.homing) {
        let bestX = pr.x + pr.vx;
        let bestY = pr.y + pr.vy;
        let bestD = 560;
        for (const p of this.players.values()) {
          if (p.id === pr.ownerId || !p.alive) continue;
          const d = dist(pr.x, pr.y, p.body.position.x, p.body.position.y);
          if (d < bestD) {
            bestD = d;
            bestX = p.body.position.x;
            bestY = p.body.position.y;
          }
        }
        const desiredA = Math.atan2(bestY - pr.y, bestX - pr.x);
        const speed = Math.max(10, Math.hypot(pr.vx, pr.vy));
        pr.vx += (Math.cos(desiredA) * speed - pr.vx) * 0.1;
        pr.vy += (Math.sin(desiredA) * speed - pr.vy) * 0.1;
      }

      if (pr.returning && pr.life < pr.maxLife * 0.55) {
        const owner = this.players.get(pr.ownerId);
        if (owner) {
          const a = Math.atan2(owner.body.position.y - pr.y, owner.body.position.x - pr.x);
          pr.vx += (Math.cos(a) * 18 - pr.vx) * 0.22;
          pr.vy += (Math.sin(a) * 18 - pr.vy) * 0.22;
          if (dist(pr.x, pr.y, owner.body.position.x, owner.body.position.y) < 34) {
            this.projectiles.delete(pr.id);
            continue;
          }
        }
      }

      // Portal teleport for projectiles
      if (pr.meta?.passesPortal) {
        pr.meta.portalCooldown = Math.max(0, (pr.meta.portalCooldown ?? 0) - dt);
        if ((pr.meta.portalCooldown ?? 0) <= 0) {
          for (const ptl of this.portals) {
            if (dist(pr.x, pr.y, ptl.ax, ptl.ay) < ptl.radius) {
              pr.x = ptl.bx;
              pr.y = ptl.by;
              pr.meta.portalCooldown = 0.45;
              break;
            } else if (dist(pr.x, pr.y, ptl.bx, ptl.by) < ptl.radius) {
              pr.x = ptl.ax;
              pr.y = ptl.ay;
              pr.meta.portalCooldown = 0.45;
              break;
            }
          }
        }
      }

      pr.x += pr.vx * dt * 60;
      pr.y += pr.vy * dt * 60;
      pr.angle = Math.atan2(pr.vy, pr.vx);

      // Reflect Walls & Mirror Walls interaction
      let reflectedByWall = false;
      for (const sm of this.summons.values()) {
        if ((sm.kind === 'REFLECT_WALL' || sm.kind === 'MIRROR_WALL') && sm.ownerId !== pr.ownerId) {
          if (Math.abs(pr.x - sm.x) < sm.w / 2 + pr.radius && Math.abs(pr.y - sm.y) < sm.h / 2 + pr.radius) {
            pr.vx *= -1.05;
            pr.ownerId = sm.ownerId;
            sm.hp -= pr.damage * 0.5;
            this.emitFx({ type: 'REFLECT', x: pr.x, y: pr.y, color: sm.color });
            const owner = this.players.get(sm.ownerId);
            if (owner?.characterId === 'SILVER') {
              const actor = this.toAbilityActor(owner);
              this.abilityCtrl.chargeReflectionEnergy(actor, 40, this.buildAbilityHost());
            }
            reflectedByWall = true;
            break;
          }
        }
      }
      if (reflectedByWall) continue;

      // Arena bounds check
      if (pr.x < 12 || pr.x > WORLD_WIDTH - 12 || pr.y < 12 || pr.y > FLOOR_Y) {
        if (pr.explodes || pr.meta?.explodesOnImpact || pr.meta?.heatsOnExplode) {
          const rad = pr.meta?.explosionRadius ?? 135;
          const edmg = pr.meta?.explosionDamage ?? pr.damage;
          this.explodeAt(clamp(pr.x, 20, WORLD_WIDTH - 20), clamp(pr.y, 20, FLOOR_Y - 10), rad, edmg, pr.knockback, pr.ownerId, pr.color);
          this.projectiles.delete(pr.id);
          continue;
        }
        if (pr.kind === 'ZIP_BOMB') {
          pr.vy *= -0.45;
          pr.vx *= 0.7;
          pr.y = clamp(pr.y, 18, FLOOR_Y - 10);
        } else if (!pr.returning) {
          this.projectiles.delete(pr.id);
          continue;
        }
      }

      let removed = false;
      // Check player hits
      for (const p of this.players.values()) {
        if (!p.alive || (p.id === pr.ownerId && pr.kind !== 'VIRUS_SPIT')) continue;
        const px = p.ragdoll ? p.ragdoll.limbs.torso.body.position.x : p.body.position.x;
        const py = p.ragdoll ? p.ragdoll.limbs.torso.body.position.y : p.body.position.y;
        if (dist(pr.x, pr.y, px, py) < pr.radius + 22) {
          const eq = this.getEquippedWeapon(p);
          if ((eq === 'PNG' || eq === 'ORBIT_SHIELD') && p.crouching && p.shieldHp > 0 && this.elapsed >= p.shieldBrokenUntil && !pr.explodes) {
            pr.vx *= -1.1;
            pr.vy *= -0.8;
            pr.ownerId = p.id;
            p.shieldHp -= pr.damage * 0.5;
            this.emitFx({ type: 'REFLECT', x: pr.x, y: pr.y, color: '#10B981' });
            continue;
          }

          if (pr.hitIds.has(p.id) && pr.hitCount < pr.maxHits) continue;
          if (pr.explodes || pr.meta?.explodesOnImpact || pr.meta?.heatsOnExplode) {
            const rad = pr.meta?.explosionRadius ?? 135;
            const dDmg = this.projectileMgr.clampGroupDamage(pr.meta?.group, p.id, pr.meta?.directDamage ?? pr.damage);
            if (dDmg > 0) this.applyDamage(p, dDmg, pr.ownerId === 'VIRUS' ? null : pr.ownerId, Math.sign(pr.vx || 1) * pr.knockback, -5, true);
            this.explodeAt(pr.x, pr.y, rad, pr.meta?.explosionDamage ?? pr.damage, pr.knockback, pr.ownerId, pr.color);
            this.projectiles.delete(pr.id);
            removed = true;
            break;
          }
          const a = Math.atan2(pr.vy, pr.vx);
          const appliedDmg = this.projectileMgr.clampGroupDamage(pr.meta?.group, p.id, pr.damage);
          if (appliedDmg > 0) {
            this.applyDamage(p, appliedDmg, pr.ownerId === 'VIRUS' ? null : pr.ownerId, Math.cos(a) * pr.knockback, Math.sin(a) * pr.knockback - 3, pr.knockback >= 13);
            if (pr.meta?.appliesSlow) this.statusMgr.applySlow(p.ability, 2.5, 0.72, Boolean(pr.meta.appliesChill));
            if (pr.meta?.grantsStaticOnHit) {
              const owner = this.players.get(pr.ownerId);
              if (owner) this.abilityCtrl.chargeStaticGauge(this.toAbilityActor(owner), 25, this.buildAbilityHost());
            }
          }
          pr.hitIds.add(p.id);
          pr.hitCount += 1;
          if (pr.hitCount >= pr.maxHits && !pr.returning) {
            this.projectiles.delete(pr.id);
            removed = true;
            break;
          }
        }
      }
      if (removed) continue;

      // Check window collisions (NOTE bounce, FIREBALL heat up, SOUND WAVE vibrate, TEAL repair, LIME stick!)
      for (const w of Array.from(this.windows.values())) {
        if (w.crashed || w.grabbedBy === pr.ownerId) continue;
        if (dist(pr.x, pr.y, w.body.position.x, w.body.position.y) < pr.radius + Math.max(w.w, w.h) * 0.45) {
          if (pr.meta?.repairsOwnedWindow && w.ownerId === pr.ownerId) {
            w.hp = Math.min(w.maxHp, w.hp + 12);
            this.projectiles.delete(pr.id);
            removed = true;
            break;
          }
          if (pr.meta?.bouncesLeft && pr.meta.bouncesLeft > 0) {
            pr.meta.bouncesLeft -= 1;
            pr.meta.bouncesCount = (pr.meta.bouncesCount ?? 0) + 1;
            if (Math.abs(pr.x - w.body.position.x) > Math.abs(pr.y - w.body.position.y)) pr.vx *= -1;
            else pr.vy *= -1;
            this.emitFx({ type: 'NOTE', x: pr.x, y: pr.y, color: pr.color, value: pr.meta.bouncesCount });
            continue;
          }
          if (pr.pushesWindows || pr.meta?.vibratesWindows) {
            Matter.Body.setVelocity(w.body, {
              x: w.body.velocity.x + pr.vx * 0.55,
              y: w.body.velocity.y + pr.vy * 0.4 - 1.5,
            });
            if (pr.meta?.vibratesWindows) w.status.vibrateTimer = 0.7;
          }
          if (pr.meta?.sticksWindow) {
            w.status.stickyTimer = 6.0;
            w.body.friction = 0.99;
          }
          if (pr.explodes || pr.meta?.explodesOnImpact || pr.meta?.heatsOnExplode) {
            if (pr.meta?.heatsOnExplode) {
              w.status.heatedTimer = 5.0;
              w.status.heatedBy = pr.ownerId;
            }
            this.explodeAt(pr.x, pr.y, pr.meta?.explosionRadius ?? 135, pr.meta?.explosionDamage ?? pr.damage, pr.knockback, pr.ownerId, pr.color);
            this.projectiles.delete(pr.id);
            removed = true;
            break;
          }
          this.damageWindow(w, pr.damage * 0.85, pr.ownerId === 'VIRUS' ? null : pr.ownerId);
          if (!pr.pushesWindows && !pr.returning) {
            this.projectiles.delete(pr.id);
            removed = true;
            break;
          }
        }
      }
      if (removed) continue;

      // Check virus hits
      if (pr.ownerId !== 'VIRUS') {
        for (const v of Array.from(this.viruses.values())) {
          if (dist(pr.x, pr.y, v.x, v.y) < pr.radius + v.radius) {
            this.damageVirus(v, pr.damage, pr.ownerId);
            if (!pr.returning && pr.hitCount >= pr.maxHits) {
              this.projectiles.delete(pr.id);
              break;
            }
            pr.hitCount += 1;
          }
        }
      }
    }
  }

  private updatePickups(dt: number) {
    this.pickupSpawnTimer -= dt;
    if (this.pickupSpawnTimer <= 0) {
      this.pickupSpawnTimer = 8.0;
      this.spawnPickup(120 + Math.random() * (WORLD_WIDTH - 240), 120);
    }

    for (const pk of Array.from(this.pickups.values())) {
      pk.age += dt;
      pk.vy = Math.min(8, pk.vy + 0.3 * this.gravityDir);
      pk.y = clamp(pk.y + pk.vy, 60, FLOOR_Y - 18);
      if (pk.y === FLOOR_Y - 18) pk.vy = 0;

      // Rest on static platforms
      for (const plat of this.platforms) {
        if (Math.abs(pk.x - plat.x) < plat.w / 2 && Math.abs(pk.y - (plat.y - plat.h / 2 - 16)) < 10 && pk.vy >= 0) {
          pk.y = plat.y - plat.h / 2 - 16;
          pk.vy = 0;
        }
      }

      // Check player pickup
      for (const p of this.players.values()) {
        if (!p.alive || p.ragdoll) continue;
        if (dist(p.body.position.x, p.body.position.y, pk.x, pk.y) < 42) {
          this.giveWeapon(p, pk.weaponId);
          this.emitFx({ type: 'TEXT_POP', x: pk.x, y: pk.y - 16, value: WEAPON_DEFS[pk.weaponId].ext, color: WEAPON_DEFS[pk.weaponId].color });
          this.pickups.delete(pk.id);
          break;
        }
      }
    }
  }

  private updateViruses(dt: number) {
    if (this.viruses.size === 0) {
      this.virusSpawnTimer -= dt;
      if (this.virusSpawnTimer <= 0) {
        this.virusSpawnTimer = 3.0;
        this.spawnVirusWave();
      }
      return;
    }

    for (const v of this.viruses.values()) {
      let target: InternalPlayer | null = null;
      let bestD = Infinity;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const d = dist(v.x, v.y, p.body.position.x, p.body.position.y);
        if (d < bestD) {
          bestD = d;
          target = p;
        }
      }
      if (target) {
        const dx = target.body.position.x - v.x;
        const dy = target.body.position.y - v.y;
        const a = Math.atan2(dy, dx);
        const speed = v.kind === 'WORM' ? 3.2 : v.kind === 'RANSOM_CORE' ? 1.5 : 2.2;
        v.vx = Math.cos(a) * speed;
        v.vy = Math.sin(a) * speed + Math.sin(this.elapsed * 4) * 0.6;
        v.x = clamp(v.x + v.vx, 40, WORLD_WIDTH - 40);
        v.y = clamp(v.y + v.vy, 70, FLOOR_Y - 30);
        v.facing = dx >= 0 ? 1 : -1;

        v.attackTimer -= dt;
        if (bestD < v.radius + 26 && v.attackTimer <= 0) {
          v.attackTimer = 1.1;
          this.applyDamage(target, v.kind === 'RANSOM_CORE' ? 14 : 8, null, Math.cos(a) * 9, -4, v.kind === 'RANSOM_CORE');
        } else if (v.kind === 'RANSOM_CORE' && v.attackTimer <= 0) {
          v.attackTimer = 2.6;
          this.projectiles.set(nextId('vsp'), {
            id: nextId('vs'),
            ownerId: 'VIRUS',
            kind: 'VIRUS_SPIT',
            x: v.x,
            y: v.y,
            vx: Math.cos(a) * 9,
            vy: Math.sin(a) * 9,
            baseVx: Math.cos(a) * 9,
            baseVy: Math.sin(a) * 9,
            angle: a,
            radius: 10,
            damage: 9,
            knockback: 8,
            life: 2.0,
            maxLife: 2.0,
            color: '#22C55E',
            hitIds: new Set(),
            hitCount: 0,
            maxHits: 1,
          });
        }
      }
    }
  }

  private updateCaptureZones(dt: number) {
    for (const cz of this.captureZones) {
      let blue = 0;
      let orange = 0;
      for (const p of this.players.values()) {
        if (!p.alive || p.ragdoll) continue;
        if (Math.abs(p.body.position.x - cz.x) < cz.w / 2 && Math.abs(p.body.position.y - cz.y) < cz.h / 2 + 24) {
          if (p.team === 0) blue += 1;
          else orange += 1;
        }
      }
      if (blue > orange) cz.progress = clamp(cz.progress + (blue - orange) * 24 * dt, -100, 100);
      if (orange > blue) cz.progress = clamp(cz.progress - (orange - blue) * 24 * dt, -100, 100);

      if (cz.progress >= 100 && cz.owner !== 0) {
        cz.owner = 0;
        this.notify('拠点確保', `ブルーチームが ${cz.id} を占領！`, 'info');
      } else if (cz.progress <= -100 && cz.owner !== 1) {
        cz.owner = 1;
        this.notify('拠点確保', `オレンジチームが ${cz.id} を占領！`, 'warning');
      }

      if (cz.owner === 0) this.teamScores[0] = Math.min(CAPTURE_WIN_SCORE, this.teamScores[0] + dt * 3.8);
      if (cz.owner === 1) this.teamScores[1] = Math.min(CAPTURE_WIN_SCORE, this.teamScores[1] + dt * 3.8);
    }
  }

  private updateSystemEvents(dt: number) {
    if (!this.activeEvent) {
      this.eventCooldown -= dt;
      if (this.eventCooldown <= 0) {
        const types: SystemEventType[] = [
          'BLUE_SCREEN',
          'LOW_MEMORY',
          'GRAVITY_ERROR',
          'FILE_CORRUPTION',
          'POPUP_STORM',
          'SYSTEM_UPDATE',
          'CURSOR_INVASION',
        ];
        const chosen = types[Math.floor(Math.random() * types.length)];
        this.activeEvent = {
          type: chosen,
          label: SYSTEM_EVENT_META[chosen].label,
          description: SYSTEM_EVENT_META[chosen].desc,
          phase: 'WARNING',
          remaining: 3.0,
        };
        this.notify('イベント警告', `${this.activeEvent.label} まであと3秒`, 'warning');
      }
      return;
    }

    this.activeEvent.remaining -= dt;

    if (this.activeEvent.phase === 'WARNING' && this.activeEvent.remaining <= 0) {
      this.activeEvent.phase = 'ACTIVE';
      this.activeEvent.remaining = SYSTEM_EVENT_META[this.activeEvent.type].duration;
      this.onEventStart(this.activeEvent.type);
    } else if (this.activeEvent.phase === 'ACTIVE') {
      this.onEventTick(this.activeEvent.type, dt);
      if (this.activeEvent.remaining <= 0) {
        this.onEventEnd(this.activeEvent.type);
        this.activeEvent = null;
        this.eventCooldown = 20 + Math.random() * 10;
      }
    }
  }

  private onEventStart(type: SystemEventType) {
    if (type === 'BLUE_SCREEN') {
      this.blueScreen = true;
      for (const w of this.windows.values()) {
        Matter.Body.setVelocity(w.body, { x: (Math.random() - 0.5) * 14, y: -8 - Math.random() * 6 });
      }
    } else if (type === 'LOW_MEMORY') {
      this.lowMemory = true;
    } else if (type === 'GRAVITY_ERROR') {
      this.gravityDir = -1;
      this.engine.gravity.y = -1.15;
    } else if (type === 'FILE_CORRUPTION') {
      for (const pk of this.pickups.values()) {
        const nextW = BASE_WEAPONS[Math.floor(Math.random() * BASE_WEAPONS.length)];
        pk.weaponId = nextW;
        pk.label = WEAPON_DEFS[nextW].ext;
      }
      for (const p of this.players.values()) {
        if (p.inventory.length > 0) {
          const randW = BASE_WEAPONS[Math.floor(Math.random() * BASE_WEAPONS.length)];
          p.inventory[0] = { uid: p.inventory[0].uid, weaponId: randW, name: WEAPON_DEFS[randW].name };
        }
      }
    } else if (type === 'SYSTEM_UPDATE') {
      const apps: AppType[] = ['NOTEPAD', 'PAINT', 'CALCULATOR', 'EXPLORER'];
      for (let i = 0; i < 3; i += 1) {
        this.spawnWindow(apps[i % apps.length], 300 + i * 400, 180, null, false);
      }
    } else if (type === 'CURSOR_INVASION') {
      this.cursorBoss.active = true;
      this.cursorBoss.x = WORLD_WIDTH / 2;
      this.cursorBoss.y = 90;
    }
    this.notify('システムイベント', `${SYSTEM_EVENT_META[type].label} 発生中`, 'error');
  }

  private onEventTick(type: SystemEventType, dt: number) {
    if (type === 'POPUP_STORM') {
      this.popupSpawnTimer -= dt;
      if (this.popupSpawnTimer <= 0) {
        this.popupSpawnTimer = 1.1;
        this.spawnWindow('NOTEPAD', 120 + Math.random() * (WORLD_WIDTH - 240), 70, null, true);
      }
    } else if (type === 'CURSOR_INVASION') {
      const cb = this.cursorBoss;
      if (!cb.grabbingWindowId) {
        const list = Array.from(this.windows.values()).filter((w) => !w.crashed && !w.grabbedBy);
        if (list.length > 0) {
          const target = list[Math.floor(this.elapsed * 0.5) % list.length];
          cb.targetX = target.body.position.x;
          cb.targetY = target.body.position.y;
          if (dist(cb.x, cb.y, cb.targetX, cb.targetY) < 48) {
            cb.grabbingWindowId = target.id;
            cb.clicking = true;
            cb.targetX = 160 + Math.random() * (WORLD_WIDTH - 320);
            cb.targetY = 180 + Math.random() * 240;
          }
        }
      } else {
        const w = this.windows.get(cb.grabbingWindowId);
        if (!w) {
          cb.grabbingWindowId = null;
          cb.clicking = false;
        } else {
          Matter.Body.setPosition(w.body, { x: cb.x, y: cb.y });
          if (dist(cb.x, cb.y, cb.targetX, cb.targetY) < 30) {
            Matter.Body.setVelocity(w.body, { x: (Math.random() - 0.5) * 20, y: 8 });
            w.thrownTimer = 1.4;
            cb.grabbingWindowId = null;
            cb.clicking = false;
          }
        }
      }
      cb.x += (cb.targetX - cb.x) * Math.min(1, dt * 3.8);
      cb.y += (cb.targetY - cb.y) * Math.min(1, dt * 3.8);
    }
  }

  private onEventEnd(type: SystemEventType) {
    if (type === 'BLUE_SCREEN') this.blueScreen = false;
    if (type === 'LOW_MEMORY') this.lowMemory = false;
    if (type === 'GRAVITY_ERROR') {
      this.gravityDir = 1;
      this.engine.gravity.y = 1.55;
    }
    if (type === 'CURSOR_INVASION') {
      this.cursorBoss.active = false;
      this.cursorBoss.grabbingWindowId = null;
      this.cursorBoss.clicking = false;
    }
  }

  private checkWinConditions() {
    if (this.mode === 'DESKTOP_BRAWL') {
      if (this.timeRemaining <= 0) {
        const sorted = Array.from(this.players.values()).sort((a, b) => b.kos - a.kos || b.damageDealt - a.damageDealt);
        const top = sorted[0];
        this.finishMatch(top?.id ?? null, null, top ? `${top.name} 勝利 (${top.kos} KO)` : '引き分け');
      }
    } else if (this.mode === 'LAST_PROCESS') {
      const alive = Array.from(this.players.values()).filter((p) => p.alive);
      if (alive.length <= 1 && this.players.size > 1) {
        const top = alive[0] ?? null;
        this.finishMatch(top?.id ?? null, null, top ? `${top.name} 生存勝利！` : '全滅');
      } else if (this.timeRemaining <= 0) {
        const top = alive.sort((a, b) => b.hp - a.hp)[0] ?? null;
        this.finishMatch(top?.id ?? null, null, top ? `${top.name} 生存勝利！` : '引き分け');
      }
    } else if (this.mode === 'SYSTEM_CAPTURE') {
      if (this.teamScores[0] >= CAPTURE_WIN_SCORE) {
        this.finishMatch(null, 0, 'ブルーチーム勝利！');
      } else if (this.teamScores[1] >= CAPTURE_WIN_SCORE) {
        this.finishMatch(null, 1, 'オレンジチーム勝利！');
      } else if (this.timeRemaining <= 0) {
        const t: TeamId = this.teamScores[0] >= this.teamScores[1] ? 0 : 1;
        this.finishMatch(null, t, t === 0 ? 'ブルーチーム勝利！' : 'オレンジチーム勝利！');
      }
    } else if (this.mode === 'VIRUS_INVASION') {
      const alive = Array.from(this.players.values()).filter((p) => p.alive);
      if (alive.length === 0) {
        this.finishMatch(null, null, `ウイルス侵攻失敗 (ウェーブ ${this.virusWave})`);
      } else if (this.timeRemaining <= 0) {
        this.finishMatch(alive[0].id, null, `システム防衛成功！ (ウェーブ ${this.virusWave})`);
      }
    }
  }

  private finishMatch(winnerId: string | null, winnerTeam: TeamId | null, label: string) {
    this.phase = 'FINISHED';
    this.winnerId = winnerId;
    this.winnerTeam = winnerTeam;
    this.winnerLabel = label;
    this.notify('試合終了', label, 'success');
  }

  private toWindowSnapshot(w: InternalWindow): WindowSnapshot {
    return {
      id: w.id,
      appType: w.appType,
      title: w.title,
      x: Math.round(w.body.position.x * 10) / 10,
      y: Math.round(w.body.position.y * 10) / 10,
      w: w.w,
      h: w.h,
      angle: Math.round(w.body.angle * 1000) / 1000,
      vx: Math.round(w.body.velocity.x * 10) / 10,
      vy: Math.round(w.body.velocity.y * 10) / 10,
      mass: w.mass,
      sizeClass: w.sizeClass,
      hp: Math.round(w.hp),
      maxHp: w.maxHp,
      ownerId: w.ownerId,
      minimized: w.minimized,
      maximized: w.maximized,
      crashed: w.crashed,
      grabbedBy: w.grabbedBy,
      isPopup: w.isPopup,
      isMetal: w.isMetal,
      heatedTimer: Math.round(w.status.heatedTimer * 10) / 10,
      frozenTimer: Math.round(w.status.frozenTimer * 10) / 10,
      disabledTimer: Math.round(w.status.disabledTimer * 10) / 10,
      vibrateTimer: Math.round(w.status.vibrateTimer * 10) / 10,
      stickyTimer: Math.round(w.status.stickyTimer * 10) / 10,
      occupantIds: w.occupantIds.slice(),
    };
  }

  public getSnapshot(includeStatic = true): GameSnapshot {
    const players: PlayerSnapshot[] = [];
    for (const p of this.players.values()) {
      let limbs: RagdollLimbSnapshot[] | null = null;
      if (p.ragdoll) {
        limbs = (Object.entries(p.ragdoll.limbs) as [RagdollLimbSnapshot['kind'], { body: Matter.Body; w: number; h: number }][]).map(
          ([kind, l]) => ({
            id: `${p.id}_${kind}`,
            x: Math.round(l.body.position.x * 10) / 10,
            y: Math.round(l.body.position.y * 10) / 10,
            angle: Math.round(l.body.angle * 1000) / 1000,
            w: l.w,
            h: l.h,
            kind,
          })
        );
      }

      const px = p.ragdoll ? p.ragdoll.limbs.torso.body.position.x : p.body.position.x;
      const py = p.ragdoll ? p.ragdoll.limbs.torso.body.position.y : p.body.position.y;
      const charDef = getCharacterDef(p.characterId);

      players.push({
        id: p.id,
        name: p.name,
        characterId: p.characterId,
        color: p.color,
        trimColor: p.trimColor,
        colorVariant: p.colorVariant,
        isCpu: p.isCpu,
        cpuDifficulty: p.cpuDifficulty,
        connected: p.connected,
        team: p.team,
        x: Math.round(px * 10) / 10,
        y: Math.round(py * 10) / 10,
        vx: Math.round(p.vx * 10) / 10,
        vy: Math.round(p.vy * 10) / 10,
        facing: p.facing,
        aimAngle: Math.round(p.aimAngle * 100) / 100,
        crouching: p.crouching,
        grounded: p.grounded,
        hp: Math.round(p.hp),
        maxHp: p.maxHp,
        energy: Math.round(p.energy),
        maxEnergy: p.maxEnergy,
        shieldHp: Math.round(p.shieldHp),
        shieldMaxHp: p.shieldMaxHp,
        shieldBrokenUntil: p.shieldBrokenUntil,
        alive: p.alive,
        respawnTimer: Math.max(0, Math.round(p.respawnTimer * 10) / 10),
        invulnTimer: Math.max(0, Math.round(p.invulnTimer * 10) / 10),
        dashCooldown: Math.round(p.dashCooldown * 10) / 10,
        attackCooldown: Math.round(p.attackCooldown * 10) / 10,
        specialCooldown: Math.round(p.specialCooldown * 10) / 10,
        specialMaxCooldown: charDef.special.cooldown ?? 8.0,
        chargeRatio: p.ability.isCharging ? Math.round((p.ability.chargeTime / Math.max(0.2, p.ability.chargeMax)) * 100) / 100 : 0,
        isCharging: p.ability.isCharging,
        passiveGauge: Math.round(p.ability.passiveGauge),
        passiveStacks: p.ability.passiveStacks,
        passiveReady: p.ability.passiveReady,
        passiveLabel: this.statusMgr.getPassiveLabel(p.ability),
        comboStep: p.ability.comboStep,
        slowed: p.ability.slowTimer > 0,
        speedBoosted: p.ability.speedBoostTimer > 0,
        playingMusic: p.ability.musicAnimTimer > 0,
        stealthActive: p.ability.stealthTimer > 0,
        bubbleShieldHp: Math.round(p.ability.bubbleShieldHp),
        counterReflectTimer: Math.round(p.ability.counterReflectTimer * 10) / 10,
        possessingWindowId: p.possessingWindowId,
        hangingWindowId: p.hangingWindowId,
        resizingWindowId: p.resizingWindowId,
        grabAnchorX: p.grabAnchorX !== null ? Math.round(p.grabAnchorX) : null,
        grabAnchorY: p.grabAnchorY !== null ? Math.round(p.grabAnchorY) : null,
        airJumpsLeft: p.airJumpsLeft,
        wallContact: p.wallContact,
        grabbedWindowId: p.grabbedWindowId,
        anim: p.anim,
        animTime: Math.round(p.animTime * 100) / 100,
        ragdollLimbs: limbs,
        equippedWeapon: this.getEquippedWeapon(p),
        inventory: p.inventory,
        kos: p.kos,
        deaths: p.deaths,
        damageDealt: p.damageDealt,
        captures: p.captures,
        cycles: p.cycles,
        buff: p.buff,
        orbitShieldAngle: Math.round(p.orbitShieldAngle * 100) / 100,
        mediaPlaying: p.mediaPlaying,
        ping: p.ping,
      });
    }

    const fxOut = this.fxQueue.slice();
    this.fxQueue = [];

    return {
      tick: this.tickCount,
      phase: this.phase,
      mode: this.mode,
      mapId: this.mapId,
      timeRemaining: Math.round(this.timeRemaining),
      elapsed: Math.round(this.elapsed * 100) / 100,
      gravityDir: this.gravityDir,
      safeZoneLeft: Math.round(this.safeZoneLeft),
      safeZoneRight: Math.round(this.safeZoneRight),
      teamScores: [Math.round(this.teamScores[0]), Math.round(this.teamScores[1])],
      virusWave: this.virusWave,
      virusRemaining: this.viruses.size,
      winnerId: this.winnerId,
      winnerTeam: this.winnerTeam,
      winnerLabel: this.winnerLabel,
      activeEvent: this.activeEvent ? { ...this.activeEvent, remaining: Math.max(0, Math.round(this.activeEvent.remaining * 10) / 10) } : null,
      lowMemory: this.lowMemory,
      blueScreen: this.blueScreen,
      cursorBoss: { ...this.cursorBoss },
      players,
      windows: Array.from(this.windows.values()).map((w) => this.toWindowSnapshot(w)),
      pickups: Array.from(this.pickups.values()).map(({ age: _age, ...rest }) => rest),
      projectiles: Array.from(this.projectiles.values()).map((pr) => ({
        id: pr.id,
        ownerId: pr.ownerId,
        kind: pr.kind,
        x: Math.round(pr.x * 10) / 10,
        y: Math.round(pr.y * 10) / 10,
        vx: Math.round(pr.vx * 10) / 10,
        vy: Math.round(pr.vy * 10) / 10,
        angle: Math.round(pr.angle * 100) / 100,
        radius: pr.radius,
        text: pr.text,
        color: pr.color,
        returning: pr.returning,
        life: Math.round(pr.life * 100) / 100,
        noteVariant: pr.meta?.noteVariant,
        bounces: pr.meta?.bouncesCount,
        chargeRatio: pr.meta?.chargeRatio,
      })),
      paintShapes: Array.from(this.paintShapes.values()).map((s) => ({
        id: s.id,
        ownerId: s.ownerId,
        kind: s.kind,
        x: Math.round(s.body.position.x * 10) / 10,
        y: Math.round(s.body.position.y * 10) / 10,
        w: s.w,
        h: s.h,
        angle: Math.round(s.body.angle * 1000) / 1000,
        color: s.color,
        hp: Math.round(s.hp),
        maxHp: s.maxHp,
      })),
      viruses: Array.from(this.viruses.values()).map((v) => ({
        id: v.id,
        kind: v.kind,
        x: Math.round(v.x * 10) / 10,
        y: Math.round(v.y * 10) / 10,
        hp: Math.round(v.hp),
        maxHp: v.maxHp,
        radius: v.radius,
        facing: v.facing,
      })),
      captureZones: this.captureZones.map((cz) => ({ ...cz })),
      platforms: includeStatic ? this.platforms : [],
      iceWalls: Array.from(this.iceWalls.values()).map((iw) => ({
        id: iw.id,
        ownerId: iw.ownerId,
        x: iw.x,
        y: iw.y,
        w: iw.w,
        h: iw.h,
        hp: Math.round(iw.hp),
        maxHp: iw.maxHp,
        life: Math.round(iw.life * 10) / 10,
        maxLife: iw.maxLife,
      })),
      portals: this.portals.map((ptl) => ({
        ...ptl,
        ax: Math.round(ptl.ax),
        ay: Math.round(ptl.ay),
        bx: Math.round(ptl.bx),
        by: Math.round(ptl.by),
        life: Math.round(ptl.life * 10) / 10,
      })),
      beams: this.beams.map((b) => ({
        ...b,
        x1: Math.round(b.x1),
        y1: Math.round(b.y1),
        x2: Math.round(b.x2),
        y2: Math.round(b.y2),
        life: Math.round(b.life * 100) / 100,
      })),
      lightningArcs: this.lightningArcs.map((l) => ({
        ...l,
        points: l.points.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) })),
        life: Math.round(l.life * 100) / 100,
      })),
      summons: Array.from(this.summons.values()).map(({ attackTimer: _a, body: _b, ...rest }) => ({
        ...rest,
        x: Math.round(rest.x),
        y: Math.round(rest.y),
        hp: Math.round(rest.hp),
        life: Math.round(rest.life * 10) / 10,
      })),
      zones: this.zones.map((z) => ({
        ...z,
        x: Math.round(z.x),
        y: Math.round(z.y),
        life: Math.round(z.life * 10) / 10,
      })),
      tethers: this.tethers.map((t) => ({
        ...t,
        x1: Math.round(t.x1),
        y1: Math.round(t.y1),
        x2: Math.round(t.x2),
        y2: Math.round(t.y2),
        life: Math.round(t.life * 10) / 10,
      })),
      desktopIcons: this.desktopIcons.map((ic) => ({
        ...ic,
        x: Math.round(ic.x),
        y: Math.round(ic.y),
        vx: Math.round(ic.vx),
        vy: Math.round(ic.vy),
      })),
      wallpaperCracks: this.wallpaperCracks.slice(-16).map((c) => ({
        ...c,
        x: Math.round(c.x),
        y: Math.round(c.y),
        life: Math.round(c.life * 10) / 10,
      })),
      taskbarDamagedTimer: Math.round(this.taskbarDamagedTimer * 10) / 10,
      fx: fxOut.slice(-24),
    };
  }
}
