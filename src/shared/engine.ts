import Matter from 'matter-js';
import {
  BODY_PART_NAMES,
  CAT_BLACK_WALL,
  CAT_FIGHTER,
  CAT_PROJECTILE,
  CAT_TERRAIN,
  CAT_WEAPON,
  CAT_WHITE_WALL,
  DEATH_MARGIN_BOTTOM,
  DEATH_MARGIN_TOP,
  DEATH_MARGIN_X,
  FIGHTER_PALETTE,
  FIXED_DT,
  MAX_HP,
  MAX_IMPACT,
  POLARITY_COOLDOWN_MS,
  TEAM_COLORS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  createEmptyInput,
} from './types.ts';
import type {
  AnomalyId,
  BodyPartName,
  BonelessMode,
  CloneSnapshot,
  ColorStage,
  FighterInput,
  FighterSnapshot,
  GameEvent,
  GameMode,
  IceZoneSnapshot,
  LobbyPlayer,
  MapId,
  MatchPhase,
  PaintInk,
  PaintPatchSnapshot,
  PhysicsLabSettings,
  PlatformKind,
  PlatformSnapshot,
  PlayerMatchStat,
  Polarity,
  PortalSnapshot,
  ProjectileKind,
  ProjectileSnapshot,
  RoomSettings,
  SoundName,
  SuctionMode,
  SuctionTargetKind,
  TetherSnapshot,
  TimeZoneSnapshot,
  WeaponId,
  WeaponSkin,
  WeaponSnapshot,
  WeightMode,
  WorldSnapshot,
} from './types.ts';
import { WEAPONS_BY_ID } from './weapons.ts';
import { MAPS_BY_ID, MAP_IDS } from './maps.ts';
import type { PlatformBlueprint } from './maps.ts';
import { drawRoundAnomalies } from './anomalies.ts';
import { clamp, getColorStage } from './color.ts';
import { computeCpuInput, createCpuMemory } from './cpu.ts';
import type { CpuMemory } from './cpu.ts';
import {
  AttachmentManager,
  ColorAwakeningManager,
  ForceAccumulator,
  FrictionModifier,
  GRAVITY_PRIORITY,
  GravityModifier,
  JointModifier,
  MassModifier,
  RestitutionModifier,
  StatusEffectManager,
  TeleportManager,
  TerrainModifier,
  TimeFreezeManager,
} from './physicsModifiers.ts';
import type { GravitySource, TimedStatus } from './physicsModifiers.ts';

const { Engine, World, Bodies, Body, Composite, Constraint, Events, Vector } = Matter;

const MAX_SPEED = 29;
const MAX_ANG_VEL = 0.72;
const MAX_PROJECTILES = 34;
const COMIC_WORDS = ['BAM!', 'POW!', 'WHACK!', 'BONK!', 'SMASH!', 'THWACK!', 'ZAP!', 'CRACK!'] as const;

export interface PartMeta {
  body: Matter.Body;
  w: number;
  h: number;
  r?: number;
  baseDensity: number;
}

interface JointSpec {
  a: BodyPartName;
  b: BodyPartName;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  constraint: Matter.Constraint;
}

interface ActiveTether {
  id: string;
  kind: 'PLUNGER' | 'FISHING' | 'RUBBER' | 'PUPPET' | 'GLUE';
  ownerId: string;
  bodyA: Matter.Body;
  pointA: { x: number; y: number };
  bodyB: Matter.Body | null;
  pointB: { x: number; y: number };
  targetFighterId: string | null;
  targetWeaponId: string | null;
  constraint: Matter.Constraint;
  life: number;
  maxLife: number;
  restLength: number;
  reelSpeed: number;
  color: string;
  awakened: boolean;
  isGlueBond?: boolean;
  puppetBoth?: boolean;
}

interface InternalPortal {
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

interface InternalPaintPatch {
  id: string;
  ownerId: string;
  platId: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  ink: PaintInk;
  life: number;
  maxLife: number;
  color: string;
  cyclePhase: number;
  delayTimers: Map<string, number>;
}

interface InternalIceZone {
  id: string;
  ownerId: string;
  platId: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
  life: number;
  maxLife: number;
}

interface InternalTimeZone {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
  has100: boolean;
}

interface InternalClone {
  id: string;
  ownerId: string;
  color: string;
  group: number;
  life: number;
  maxLife: number;
  composite: Matter.Composite;
  parts: Record<BodyPartName, PartMeta>;
  joints: JointSpec[];
  delayedMimic: boolean;
  facing: 1 | -1;
}

export interface InternalFighter {
  id: string;
  name: string;
  isCpu: boolean;
  team: 'A' | 'B';
  slot: number;
  color: string;
  group: number;
  scale: number;
  hp: number;
  maxHp: number;
  impact: number;
  alive: boolean;
  score: number;
  kos: number;
  damageDealt: number;
  throws: number;
  lastAttackerId: string | null;
  lastAttackerTime: number;
  polarity: Polarity;
  polarityCd: number;
  stunTimer: number;
  recoverTimer: number;
  invulnTimer: number;
  squash: number;
  facing: 1 | -1;
  grounded: boolean;
  groundTimer: number; // coyote
  airJumpsLeft: number;
  whiteAttackLiftsLeft: number;
  attackLiftResetLock: number;
  jumpBuffer: number;
  jumpCd: number;
  walkPhase: number;
  chosenWeapon: WeaponId;
  weaponSkin: WeaponSkin;
  masteryLevel: number;
  title: string;
  heldWeaponId: string | null;
  pickupLockTimer: number;
  abilityCd: number;
  abilityMaxCd: number;
  abilityActiveTimer: number;
  abilityActiveKind: WeaponId | null;
  magnetMode: 'ATTRACT' | 'REPEL';
  stoneHeavy: boolean;
  suctionOn: boolean;
  suctionMode: SuctionMode;
  suctionActive: boolean;
  suctionTargetKind: SuctionTargetKind;
  suctionTargetId: string | null;
  suctionTargetLast: { x: number; y: number; a: number } | null;
  suctionConstraint: Matter.Constraint | null;
  suctionNormalX: number;
  suctionNormalY: number;
  suctionGravX: number;
  suctionGravY: number;
  suctionHitDist: number;
  suctionHitPoint: { x: number; y: number } | null;
  suctionCd: number;
  suctionJumpLock: number;
  suctionAttachTimer: number;
  sittingTimer: number;
  shieldTimer: number;
  mirrorTimer: number;
  rocketBurstsLeft: number;
  rocketBurstTimer: number;
  boxingBurstsLeft: number;
  boxingBurstTimer: number;
  umbrellaOpen: boolean;
  leftSwingCd: number;
  rightSwingCd: number;
  leftAttackBuffer: number;
  rightAttackBuffer: number;
  grabL: { constraint: Matter.Constraint; targetFighterId: string | null; timer: number } | null;
  grabR: { constraint: Matter.Constraint; targetFighterId: string | null; timer: number } | null;
  prevInput: FighterInput;
  input: FighterInput;
  cpuMem: CpuMemory;
  parts: Record<BodyPartName, PartMeta>;
  joints: JointSpec[];
  composite: Matter.Composite;
  lastHitTickBySource: Map<string, number>;
  colorBuckets: Map<string, { lastMs: number; streak: number }>;
  inkTrailTimer: number;
  fallingFast: boolean;
  // v1.1 Physics Expansion fields
  gravActive: boolean;
  gravDirX: number;
  gravDirY: number;
  gravStrength: number;
  gravWaveTimer: number;
  gravWaveX: number;
  gravWaveY: number;
  weightMode: WeightMode;
  weightFineStep: boolean;
  massScale: number;
  rubberOn: boolean;
  wheelOn: boolean;
  bonelessMode: BonelessMode;
  statueTimer: number;
  propellerTimer: number;
  stretchTimer: number;
  stretchAngle: number;
  stretchDist: number;
  stretchTargetId: string | null;
  paintInk: PaintInk;
  savedErasedPlatId: string | null;
  iceSlideMode: boolean;
  portalCd: number;
  frozenTimer: number;
  storedFreezeVel: { x: number; y: number };
  storedFreezeAng: number;
  storedFreezeImpulse: { x: number; y: number };
  statuses: TimedStatus[];
  mimicQueue: Array<{ moveX: number; jump: boolean; aimAngle: number; facing: 1 | -1 }>;
  pendingDrawPoints: Array<{ x: number; y: number }> | null;
  glued: boolean;
  puppetActive: boolean;
  appliedGravX: number;
  appliedGravY: number;
}

export interface InternalWeapon {
  id: string;
  type: WeaponId;
  body: Matter.Body;
  w: number;
  h: number;
  ownerId: string;
  holderId: string | null;
  skin: WeaponSkin;
  durability: number;
  maxDurability: number;
  color: string;
  holdConstraint: Matter.Constraint | null;
  heavy: boolean;
  open: boolean;
  active: boolean;
  dropGrace: number;
  lastOwnerId: string | null;
  throwTimer: number;
  prevX: number;
  prevY: number;
}

export interface InternalPlatform {
  id: string;
  kind: PlatformKind;
  baseKind: PlatformKind;
  body: Matter.Body;
  constraint?: Matter.Constraint;
  originX: number;
  originY: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  broken: boolean;
  crumblePriority: number;
  crumbleTimer: number; // > 0 when shaking before drop
  crumbled: boolean;
  conveyorSpeed: number;
  moveAxis?: 'x' | 'y';
  moveRange: number;
  moveSpeed: number;
  movePhase: number;
  telegraph: number;
  colorHex: string;
  superBounce?: boolean;
  ownerId?: string;
  isTemporaryCeiling?: boolean;
  isPencil?: boolean;
  pencilLife?: number;
  pencilOwnerId?: string;
  zipped?: boolean;
  iced?: boolean;
  baseFriction?: number;
  baseRestitution?: number;
  baseMask?: number;
}

interface InternalProjectile {
  id: string;
  kind: ProjectileKind;
  body: Matter.Body | null;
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
  damage: number;
  knockback: number;
}

interface BodyUserData {
  kind: 'fighter' | 'weapon' | 'platform' | 'projectile';
  id: string;
  part?: BodyPartName;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function isBodyData(v: unknown): v is BodyUserData {
  return typeof v === 'object' && v !== null && 'kind' in v && 'id' in v;
}

export class GameEngine {
  public engine: Matter.Engine;
  public settings: RoomSettings;
  public phase: MatchPhase = 'PLAYING';
  public mode: GameMode = 'QUICK';
  public mapId: MapId = 'ROOFTOP';
  public tick = 0;
  public elapsedMs = 0;
  public round = 0;
  public roundTimer = 30;
  public matchTimer = 300;
  public roundEndTimer = 0;
  public suddenDeath = false;
  public overcolor = false;
  public colorLevel = 0;
  public lastColorStage: ColorStage = 'MONOCHROME';
  public fullColorReachedMs = -1;
  public timeScale = 1;
  public slowMoTimer = 0;
  public windX = 0;
  public inversionTimer = 0;
  public inversionTelegraph = 0;
  public invertedState = false;
  public crumbleCooldown = 0;
  public activeAnomalies: AnomalyId[] = [];
  public teamScoreA = 0;
  public teamScoreB = 0;
  public roundWinnerText: string | null = null;
  public roundWinnerColor: string | null = null;
  public matchWinnerText: string | null = null;
  public isAttractMode = false;
  public trainingDummyAggressive = false;

  public fighters = new Map<string, InternalFighter>();
  public fighterOrder: string[] = [];
  public weapons = new Map<string, InternalWeapon>();
  public platforms = new Map<string, InternalPlatform>();
  public projectiles = new Map<string, InternalProjectile>();
  public tethers: ActiveTether[] = [];
  public portals: InternalPortal[] = [];
  public paintPatches: InternalPaintPatch[] = [];
  public iceZones: InternalIceZone[] = [];
  public timeZones: InternalTimeZone[] = [];
  public clones: InternalClone[] = [];
  public zippedPlats = new Map<string, { plat: InternalPlatform; timer: number; detached: boolean; origX: number; origY: number }>();
  public erasedPlats = new Map<string, { plat: InternalPlatform; timer: number }>();
  public labSettings: PhysicsLabSettings = {
    cooldownsDisabled: false,
    gravityOverride: false,
    gravityAngle: Math.PI / 2,
    freezeCpu: false,
    slowMo: false,
  };

  private pendingEvents: GameEvent[] = [];
  private bodyLookup = new Map<number, BodyUserData>();
  private idCounter = 1;
  private roster: LobbyPlayer[] = [];
  private roundCountdownLast = 0;
  private matchFinished = false;
  private lastWinnerIds = new Set<string>();

  constructor(settings: RoomSettings, options?: { attract?: boolean }) {
    this.settings = { ...settings, enabledAnomalies: [...settings.enabledAnomalies] };
    this.mode = settings.mode;
    this.isAttractMode = Boolean(options?.attract);
    this.engine = Engine.create({
      gravity: { x: 0, y: 1.05, scale: 0.001 },
      positionIterations: 10,
      velocityIterations: 8,
      constraintIterations: 4,
    });
    this.bindCollisions();
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}_${this.idCounter}`;
  }

  public startMatch(players: LobbyPlayer[], initialMapId?: MapId): void {
    this.roster = players.filter((p) => !p.isSpectator).map((p) => ({ ...p }));
    this.mode = this.settings.mode;
    this.round = 0;
    this.tick = 0;
    this.elapsedMs = 0;
    this.matchTimer = this.mode === 'TRAINING' ? 9999 : this.settings.matchSeconds;
    this.suddenDeath = false;
    this.overcolor = false;
    this.colorLevel = this.isAttractMode ? 12 : 0;
    this.lastColorStage = getColorStage(this.colorLevel, false);
    this.fullColorReachedMs = -1;
    this.teamScoreA = 0;
    this.teamScoreB = 0;
    this.matchWinnerText = null;
    this.matchFinished = false;
    this.lastWinnerIds.clear();

    if (initialMapId && MAPS_BY_ID[initialMapId]) {
      this.mapId = initialMapId;
    } else if (this.settings.mapId === 'RANDOM') {
      this.mapId = MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)];
    } else {
      this.mapId = this.settings.mapId;
    }

    // Initialize fighter score records
    const prevStats = new Map<string, { score: number; kos: number; dmg: number; throws: number }>();
    for (const p of this.roster) {
      prevStats.set(p.id, { score: 0, kos: 0, dmg: 0, throws: 0 });
    }
    this.startNextRound(prevStats);
  }

  public updateRosterWeapon(playerId: string, weaponId: WeaponId, skin?: WeaponSkin): void {
    const entry = this.roster.find((p) => p.id === playerId);
    if (entry) {
      entry.weaponId = weaponId;
      if (skin) entry.weaponSkin = skin;
    }
    const fighter = this.fighters.get(playerId);
    if (fighter && this.mode === 'TRAINING') {
      fighter.chosenWeapon = weaponId;
      if (skin) fighter.weaponSkin = skin;
      if (fighter.heldWeaponId) {
        this.removeWeapon(fighter.heldWeaponId);
      }
      // Also remove old training weapons owned by this player
      for (const w of Array.from(this.weapons.values())) {
        if (w.ownerId === playerId && !w.holderId) {
          this.removeWeapon(w.id);
        }
      }
      this.spawnAndEquipWeapon(fighter, weaponId);
    }
  }

  public setTrainingColorLevel(level: number, overcolor = false): void {
    if (this.mode !== 'TRAINING') return;
    this.colorLevel = clamp(level, 0, 100);
    this.overcolor = overcolor && this.colorLevel >= 100;
    const stage = getColorStage(this.colorLevel, this.overcolor);
    this.lastColorStage = stage;
    this.emit({ type: 'awaken', level: this.colorLevel, stage, x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 });
    if (this.colorLevel >= 25) {
      this.emit({ type: 'sound', name: 'awaken', volume: 0.65 });
    }
  }

  public resetTrainingDummy(): void {
    if (this.mode !== 'TRAINING') return;
    const mapDef = MAPS_BY_ID[this.mapId];
    let idx = 0;
    for (const f of this.fighters.values()) {
      if (f.isCpu) {
        const sp = mapDef.spawns[(idx + 1) % mapDef.spawns.length];
        this.respawnFighterInPlace(f, sp.x, sp.y);
        idx += 1;
      }
    }
  }

  public setLabSettings(partial: Partial<PhysicsLabSettings>): void {
    if (this.mode !== 'TRAINING') return;
    this.labSettings = {
      ...this.labSettings,
      ...partial,
      gravityAngle: Number.isFinite(partial.gravityAngle ?? this.labSettings.gravityAngle)
        ? (partial.gravityAngle ?? this.labSettings.gravityAngle)
        : Math.PI / 2,
    };
  }

  public addLabCpu(): void {
    if (this.mode !== 'TRAINING') return;
    if (this.fighters.size >= 8) return;
    const mapDef = MAPS_BY_ID[this.mapId];
    const idx = this.fighters.size;
    const id = this.nextId('labcpu');
    const p: LobbyPlayer = {
      id,
      name: `BOT ${idx}`,
      isCpu: true,
      isHost: false,
      isSpectator: false,
      connected: true,
      ready: true,
      team: idx % 2 === 0 ? 'A' : 'B',
      slot: idx,
      color: FIGHTER_PALETTE[idx % FIGHTER_PALETTE.length],
      weaponId: 'EMPTY_HAND',
      weaponLocked: true,
      weaponSkin: 'DEFAULT',
      masteryLevel: 1,
      title: '',
    };
    this.roster.push(p);
    const sp = mapDef.spawns[idx % mapDef.spawns.length];
    const f = this.createFighter(p, idx, sp.x, sp.y, { score: 0, kos: 0, dmg: 0, throws: 0 });
    this.fighters.set(f.id, f);
    this.fighterOrder.push(f.id);
    this.spawnAndEquipWeapon(f, p.weaponId);
  }

  public removeLabCpu(): void {
    if (this.mode !== 'TRAINING') return;
    const cpus = Array.from(this.fighters.values()).filter((f) => f.isCpu);
    if (cpus.length <= 1) return;
    const target = cpus[cpus.length - 1];
    this.releaseGrabs(target, false);
    this.detachSuction(target, 0);
    if (target.heldWeaponId) this.removeWeapon(target.heldWeaponId);
    World.remove(this.engine.world, target.composite);
    for (const pn of BODY_PART_NAMES) this.bodyLookup.delete(target.parts[pn].body.id);
    this.fighters.delete(target.id);
    this.fighterOrder = this.fighterOrder.filter((id) => id !== target.id);
    this.roster = this.roster.filter((p) => p.id !== target.id);
  }

  public setLabCpuWeapon(weaponId: WeaponId): void {
    if (this.mode !== 'TRAINING' || !WEAPONS_BY_ID[weaponId]) return;
    for (const f of this.fighters.values()) {
      if (!f.isCpu) continue;
      f.chosenWeapon = weaponId;
      if (f.heldWeaponId) this.removeWeapon(f.heldWeaponId);
      this.spawnAndEquipWeapon(f, weaponId);
    }
  }

  public triggerLabRagdoll(): void {
    if (this.mode !== 'TRAINING') return;
    for (const f of this.fighters.values()) {
      if (f.alive) {
        f.stunTimer = 1.6;
        this.applyImpulseToFighter(f, (Math.random() - 0.5) * 14, -8);
        Body.setAngularVelocity(f.parts.torso.body, (Math.random() - 0.5) * 0.55);
      }
    }
  }

  public breakLabTerrain(): void {
    if (this.mode !== 'TRAINING') return;
    for (const p of Array.from(this.platforms.values())) {
      if (!p.broken && p.kind === 'GLASS') {
        this.shatterPlatform(p);
        return;
      }
    }
    const candidates = Array.from(this.platforms.values()).filter((p) => !p.broken && !p.isTemporaryCeiling && p.crumblePriority > 0);
    if (candidates.length > 0) this.shatterPlatform(candidates[0]);
  }

  public spawnLabProp(kind: 'STONE' | 'SPRING' | 'HAMMER' | 'BALLOON' | 'BLACK_HOLE'): void {
    if (this.mode !== 'TRAINING') return;
    const def = WEAPONS_BY_ID[kind];
    const x = WORLD_WIDTH * 0.5 + (Math.random() - 0.5) * 260;
    const y = 260;
    const id = this.nextId('w');
    const body = Bodies.rectangle(x, y, def.width, def.height, {
      density: def.density,
      friction: def.friction,
      restitution: def.restitution,
      frictionAir: 0.015,
      collisionFilter: {
        category: CAT_WEAPON,
        mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON | CAT_PROJECTILE | CAT_WHITE_WALL | CAT_BLACK_WALL,
      },
      label: `w_${id}`,
    });
    World.add(this.engine.world, body);
    this.bodyLookup.set(body.id, { kind: 'weapon', id });
    this.weapons.set(id, {
      id,
      type: kind,
      body,
      w: def.width,
      h: def.height,
      ownerId: 'lab',
      holderId: null,
      skin: 'DEFAULT',
      durability: def.durability,
      maxDurability: def.durability,
      color: def.color,
      holdConstraint: null,
      heavy: kind === 'STONE',
      open: false,
      active: false,
      dropGrace: 0,
      lastOwnerId: null,
      throwTimer: 0,
      prevX: x,
      prevY: y,
    });
  }

  public resetLabStage(): void {
    if (this.mode !== 'TRAINING') return;
    this.labSettings = {
      cooldownsDisabled: false,
      gravityOverride: false,
      gravityAngle: Math.PI / 2,
      freezeCpu: false,
      slowMo: false,
    };
    this.startNextRound();
  }

  public setInput(playerId: string, input: FighterInput): void {
    const f = this.fighters.get(playerId);
    if (!f || f.isCpu) return;
    let drawPoints: Array<{ x: number; y: number }> | undefined;
    if (Array.isArray(input.drawPoints) && input.drawPoints.length >= 2) {
      drawPoints = input.drawPoints
        .slice(0, 12)
        .filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y))
        .map((pt) => ({
          x: clamp(pt.x, 40, WORLD_WIDTH - 40),
          y: clamp(pt.y, 40, WORLD_HEIGHT - 40),
        }));
      if (drawPoints.length >= 2) f.pendingDrawPoints = drawPoints;
    }
    f.input = {
      moveX: clamp(Number.isFinite(input.moveX) ? input.moveX : 0, -1, 1),
      jump: Boolean(input.jump),
      aimAngle: Number.isFinite(input.aimAngle) ? input.aimAngle : f.input.aimAngle,
      leftAction: Boolean(input.leftAction),
      rightAction: Boolean(input.rightAction),
      ability: Boolean(input.ability),
      modeSwitch: Boolean(input.modeSwitch),
      polarityFlip: Boolean(input.polarityFlip),
      limp: Boolean(input.limp),
      interact: Boolean(input.interact),
      ...(drawPoints ? { drawPoints } : {}),
      seq: input.seq,
    };
  }

  public markPlayerAsCpuOrRemove(playerId: string): void {
    const entry = this.roster.find((p) => p.id === playerId);
    const f = this.fighters.get(playerId);
    if (entry) entry.isCpu = true;
    if (f) {
      f.isCpu = true;
      f.name = `${f.name.slice(0, 10)} (BOT)`;
    }
  }

  public reconnectHuman(playerId: string, name: string): void {
    const entry = this.roster.find((p) => p.id === playerId);
    const f = this.fighters.get(playerId);
    if (entry) {
      entry.isCpu = false;
      entry.name = name;
    }
    if (f) {
      f.isCpu = false;
      f.name = name;
    }
  }

  private clearWorld(): void {
    World.clear(this.engine.world, false);
    this.fighters.clear();
    this.fighterOrder = [];
    this.weapons.clear();
    this.platforms.clear();
    this.projectiles.clear();
    this.tethers = [];
    this.portals = [];
    this.paintPatches = [];
    this.iceZones = [];
    this.timeZones = [];
    this.clones = [];
    this.zippedPlats.clear();
    this.erasedPlats.clear();
    this.bodyLookup.clear();
    this.lastWinnerIds.clear();
  }

  private startNextRound(
    carryStats?: Map<string, { score: number; kos: number; dmg: number; throws: number }>,
  ): void {
    const stats =
      carryStats ??
      new Map(
        Array.from(this.fighters.values()).map((f) => [
          f.id,
          { score: f.score, kos: f.kos, dmg: f.damageDealt, throws: f.throws },
        ]),
      );

    this.clearWorld();
    this.round += 1;
    this.phase = 'PLAYING';
    this.roundTimer = this.mode === 'TRAINING' ? 9999 : this.settings.roundSeconds;
    this.roundCountdownLast = 0;
    this.roundWinnerText = null;
    this.roundWinnerColor = null;
    this.timeScale = 1;
    this.slowMoTimer = 0;
    this.inversionTimer = 0;
    this.inversionTelegraph = 0;
    this.invertedState = false;
    this.crumbleCooldown = 3.5;

    if (this.settings.mapId === 'RANDOM' && this.round > 1) {
      this.mapId = MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)];
    }

    // Draw anomalies (1 normal, occasionally 2 in later rounds)
    if (this.settings.anomaliesEnabled && this.mode !== 'TRAINING' && !this.isAttractMode) {
      const count = this.round >= 4 && Math.random() < 0.35 ? 2 : 1;
      this.activeAnomalies = drawRoundAnomalies(this.settings.enabledAnomalies, count);
    } else {
      this.activeAnomalies = [];
    }

    if (this.suddenDeath) {
      this.colorLevel = 100;
      this.overcolor = true;
      this.lastColorStage = 'OVERCOLOR';
    }

    // Configure gravity from anomalies
    if (this.hasAnomaly('NO_GRAVITY')) {
      this.engine.gravity.y = 0.08;
    } else if (this.hasAnomaly('REVERSE')) {
      this.engine.gravity.y = -0.92;
    } else {
      this.engine.gravity.y = 1.05;
    }

    this.buildMap(this.mapId);

    const mapDef = MAPS_BY_ID[this.mapId];
    this.windX = mapDef.baseWindX;

    const count = this.roster.length;
    for (let i = 0; i < count; i += 1) {
      const p = this.roster[i];
      const sp = mapDef.spawns[i % mapDef.spawns.length];
      const jitterX = (i >= mapDef.spawns.length ? (i % 3 - 1) * 44 : 0);
      const st = stats.get(p.id) ?? { score: 0, kos: 0, dmg: 0, throws: 0 };
      const spawnY = this.hasAnomaly('REVERSE') ? 290 : sp.y;
      const fighter = this.createFighter(p, i, sp.x + jitterX, spawnY, st);
      this.fighters.set(fighter.id, fighter);
      this.fighterOrder.push(fighter.id);
      this.spawnAndEquipWeapon(fighter, p.weaponId);
    }
  }

  public hasAnomaly(id: AnomalyId): boolean {
    return this.activeAnomalies.includes(id);
  }

  private buildMap(mapId: MapId): void {
    const def = MAPS_BY_ID[mapId];
    const ice = this.hasAnomaly('ICE_WORLD');
    const bounce = this.hasAnomaly('SUPER_BOUNCE');
    const baseFriction = ice ? 0.015 : 0.72;
    const baseRestitution = bounce ? 0.94 : 0.14;

    for (const bp of def.platforms) {
      this.addPlatform(bp, baseFriction, baseRestitution);
    }

    // Add safety ceiling / floor when NO_GRAVITY or REVERSE is active
    if (this.hasAnomaly('REVERSE') || this.hasAnomaly('NO_GRAVITY')) {
      this.addPlatform(
        {
          id: 'anom_ceil_l',
          kind: 'SOLID',
          x: 500,
          y: 120,
          w: 380,
          h: 32,
          colorHex: '#334155',
          crumblePriority: 0,
        },
        baseFriction,
        baseRestitution,
        true,
      );
      this.addPlatform(
        {
          id: 'anom_ceil_r',
          kind: 'SOLID',
          x: 1100,
          y: 120,
          w: 380,
          h: 32,
          colorHex: '#334155',
          crumblePriority: 0,
        },
        baseFriction,
        baseRestitution,
        true,
      );
    }
  }

  private addPlatform(
    bp: PlatformBlueprint,
    friction: number,
    restitution: number,
    isTemp = false,
  ): InternalPlatform {
    const isDynamic = bp.kind === 'SEESAW';
    const category =
      bp.kind === 'WHITE_PASS'
        ? CAT_WHITE_WALL
        : bp.kind === 'BLACK_PASS'
          ? CAT_BLACK_WALL
          : CAT_TERRAIN;

    const body = Bodies.rectangle(bp.x, bp.y, bp.w, bp.h, {
      isStatic: !isDynamic,
      angle: bp.angle ?? 0,
      friction,
      frictionStatic: friction > 0.1 ? 0.7 : 0.02,
      restitution: bp.kind === 'TRAMPOLINE' ? 1.15 : restitution,
      density: isDynamic ? 0.008 : 0.01,
      frictionAir: isDynamic ? 0.045 : 0,
      chamfer: { radius: bp.kind === 'GLASS' ? 2 : 4 },
      collisionFilter: {
        category,
        mask: 0xffff,
      },
      label: `plat_${bp.id}`,
    });

    if (isDynamic) {
      // Seesaw doesn't collide with its own pivot block
      body.collisionFilter.mask = CAT_FIGHTER | CAT_WEAPON | CAT_PROJECTILE;
    }

    let constraint: Matter.Constraint | undefined;
    if (bp.kind === 'SEESAW') {
      constraint = Constraint.create({
        pointA: { x: bp.x, y: bp.y },
        bodyB: body,
        pointB: { x: 0, y: 0 },
        length: 0,
        stiffness: 1,
      });
      World.add(this.engine.world, constraint);
    }

    World.add(this.engine.world, body);
    this.bodyLookup.set(body.id, { kind: 'platform', id: bp.id });

    const plat: InternalPlatform = {
      id: bp.id,
      kind: bp.kind,
      baseKind: bp.kind,
      body,
      constraint,
      originX: bp.x,
      originY: bp.y,
      w: bp.w,
      h: bp.h,
      hp: bp.hp ?? 9999,
      maxHp: bp.hp ?? 9999,
      broken: false,
      crumblePriority: bp.crumblePriority ?? 0,
      crumbleTimer: 0,
      crumbled: false,
      conveyorSpeed: bp.conveyorSpeed ?? 0,
      moveAxis: bp.moveAxis,
      moveRange: bp.moveRange ?? 0,
      moveSpeed: bp.moveSpeed ?? 1,
      movePhase: bp.movePhase ?? 0,
      telegraph: 0,
      colorHex: bp.colorHex,
      isTemporaryCeiling: isTemp,
      baseFriction: friction,
      baseRestitution: bp.kind === 'TRAMPOLINE' ? 1.15 : restitution,
      baseMask: body.collisionFilter.mask,
    };
    this.platforms.set(bp.id, plat);
    return plat;
  }

  private getFighterMask(polarity: Polarity): number {
    // WHITE passes through WHITE_PASS; BLACK passes through BLACK_PASS
    let mask = CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON | CAT_PROJECTILE;
    if (polarity === 'BLACK') {
      mask |= CAT_WHITE_WALL;
    } else {
      mask |= CAT_BLACK_WALL;
    }
    return mask;
  }

  private createFighter(
    p: LobbyPlayer,
    index: number,
    x: number,
    y: number,
    st: { score: number; kos: number; dmg: number; throws: number },
  ): InternalFighter {
    const scale = this.hasAnomaly('GIANT') ? 1.4 : 1.0;
    const armLenMul = this.hasAnomaly('LONG_ARM') ? 1.65 : 1.0;
    const headDensityMul = this.hasAnomaly('HEAVY_HEAD') ? 4.8 : 1.0;
    const group = -(index + 1);
    const polarity: Polarity = index % 2 === 0 ? 'BLACK' : 'WHITE';
    const mask = this.getFighterMask(polarity);
    const bounce = this.hasAnomaly('SUPER_BOUNCE') ? 0.65 : 0.14;
    const ice = this.hasAnomaly('ICE_WORLD');

    const comp = Composite.create({ label: `fighter_${p.id}` });

    const makeRect = (
      name: BodyPartName,
      ox: number,
      oy: number,
      w: number,
      h: number,
      density: number,
      friction = ice ? 0.04 : 0.55,
    ): PartMeta => {
      const sw = w * scale;
      const sh = h * scale;
      const body = Bodies.rectangle(x + ox * scale, y + oy * scale, sw, sh, {
        density,
        friction,
        frictionAir: 0.022,
        restitution: bounce,
        chamfer: { radius: Math.min(sw, sh) * 0.4 },
        collisionFilter: { group, category: CAT_FIGHTER, mask },
        label: `f_${p.id}_${name}`,
      });
      this.bodyLookup.set(body.id, { kind: 'fighter', id: p.id, part: name });
      Composite.add(comp, body);
      return { body, w: sw, h: sh, baseDensity: density };
    };

    const headR = 14.5 * scale;
    const headBaseDensity = 0.0028 * headDensityMul;
    const headBody = Bodies.circle(x, y - 40 * scale, headR, {
      density: headBaseDensity,
      friction: ice ? 0.04 : 0.45,
      frictionAir: 0.022,
      restitution: bounce + 0.08,
      collisionFilter: { group, category: CAT_FIGHTER, mask },
      label: `f_${p.id}_head`,
    });
    this.bodyLookup.set(headBody.id, { kind: 'fighter', id: p.id, part: 'head' });
    Composite.add(comp, headBody);

    const uaH = 20 * armLenMul;
    const laH = 19 * armLenMul;

    const parts: Record<BodyPartName, PartMeta> = {
      head: { body: headBody, w: headR * 2, h: headR * 2, r: headR, baseDensity: headBaseDensity },
      torso: makeRect('torso', 0, -14, 17, 26, 0.0046),
      pelvis: makeRect('pelvis', 0, 5, 16, 15, 0.0052),
      upperArmL: makeRect('upperArmL', -10, -13, 8.5, uaH, 0.0018, 0.35),
      lowerArmL: makeRect('lowerArmL', -10, -13 + uaH * 0.9, 8, laH, 0.0019, 0.4),
      upperArmR: makeRect('upperArmR', 10, -13, 8.5, uaH, 0.0018, 0.35),
      lowerArmR: makeRect('lowerArmR', 10, -13 + uaH * 0.9, 8, laH, 0.0019, 0.4),
      upperLegL: makeRect('upperLegL', -5, 22, 9.5, 22, 0.0024, 0.5),
      lowerLegL: makeRect('lowerLegL', -5, 42, 9, 22, 0.0026, ice ? 0.05 : 0.85),
      upperLegR: makeRect('upperLegR', 5, 22, 9.5, 22, 0.0024, 0.5),
      lowerLegR: makeRect('lowerLegR', 5, 42, 9, 22, 0.0026, ice ? 0.05 : 0.85),
    };

    const joints: JointSpec[] = [];
    const link = (
      a: BodyPartName,
      b: BodyPartName,
      ax: number,
      ay: number,
      bx: number,
      by: number,
      stiffness = 0.94,
    ) => {
      const sax = ax * scale;
      const say = ay * scale;
      const sbx = bx * scale;
      const sby = by * scale;
      const constraint = Constraint.create({
        bodyA: parts[a].body,
        pointA: { x: sax, y: say },
        bodyB: parts[b].body,
        pointB: { x: sbx, y: sby },
        length: 0,
        stiffness,
        damping: 0.16,
      });
      Composite.add(comp, constraint);
      joints.push({ a, b, ax: sax, ay: say, bx: sbx, by: sby, constraint });
    };

    link('torso', 'head', 0, -12, 0, 12.5, 0.96);
    link('torso', 'pelvis', 0, 12, 0, -6.5, 0.98);
    link('torso', 'upperArmL', -7, -9, 0, -uaH * 0.42, 0.9);
    link('upperArmL', 'lowerArmL', 0, uaH * 0.42, 0, -laH * 0.42, 0.9);
    link('torso', 'upperArmR', 7, -9, 0, -uaH * 0.42, 0.9);
    link('upperArmR', 'lowerArmR', 0, uaH * 0.42, 0, -laH * 0.42, 0.9);
    link('pelvis', 'upperLegL', -5, 6, 0, -9.5, 0.95);
    link('upperLegL', 'lowerLegL', 0, 9.5, 0, -9.5, 0.95);
    link('pelvis', 'upperLegR', 5, 6, 0, -9.5, 0.95);
    link('upperLegR', 'lowerLegR', 0, 9.5, 0, -9.5, 0.95);

    World.add(this.engine.world, comp);

    const assignedColor =
      this.mode === 'TEAM'
        ? TEAM_COLORS[p.team]
        : p.color || FIGHTER_PALETTE[index % FIGHTER_PALETTE.length];

    const fighter: InternalFighter = {
      id: p.id,
      name: p.name,
      isCpu: p.isCpu,
      team: p.team,
      slot: p.slot,
      color: assignedColor,
      group,
      scale,
      hp: MAX_HP,
      maxHp: MAX_HP,
      impact: 0,
      alive: true,
      score: st.score,
      kos: st.kos,
      damageDealt: st.dmg,
      throws: st.throws,
      lastAttackerId: null,
      lastAttackerTime: 0,
      polarity,
      polarityCd: 0,
      stunTimer: 0,
      recoverTimer: 0,
      invulnTimer: 0.45,
      squash: 0,
      facing: index % 2 === 0 ? 1 : -1,
      grounded: false,
      groundTimer: 0,
      airJumpsLeft: polarity === 'WHITE' ? 1 : 0,
      whiteAttackLiftsLeft: polarity === 'WHITE' ? 2 : 0,
      attackLiftResetLock: 0,
      jumpBuffer: 0,
      jumpCd: 0,
      walkPhase: 0,
      chosenWeapon: p.weaponId,
      weaponSkin: p.weaponSkin ?? 'DEFAULT',
      masteryLevel: p.masteryLevel ?? 1,
      title: p.title ?? '',
      heldWeaponId: null,
      pickupLockTimer: 0,
      abilityCd: 0,
      abilityMaxCd: WEAPONS_BY_ID[p.weaponId].cooldownMs / 1000,
      abilityActiveTimer: 0,
      abilityActiveKind: null,
      magnetMode: 'ATTRACT',
      stoneHeavy: false,
      suctionOn: p.weaponId === 'SUCTION',
      suctionMode: 'PRECISE',
      suctionActive: false,
      suctionTargetKind: 'NONE',
      suctionTargetId: null,
      suctionTargetLast: null,
      suctionConstraint: null,
      suctionNormalX: 0,
      suctionNormalY: -1,
      suctionGravX: 0,
      suctionGravY: 1,
      suctionHitDist: 999,
      suctionHitPoint: null,
      suctionCd: 0,
      suctionJumpLock: 0,
      suctionAttachTimer: 0,
      sittingTimer: 0,
      shieldTimer: 0,
      mirrorTimer: 0,
      rocketBurstsLeft: 0,
      rocketBurstTimer: 0,
      boxingBurstsLeft: 0,
      boxingBurstTimer: 0,
      umbrellaOpen: false,
      leftSwingCd: 0,
      rightSwingCd: 0,
      leftAttackBuffer: 0,
      rightAttackBuffer: 0,
      grabL: null,
      grabR: null,
      prevInput: createEmptyInput(),
      input: createEmptyInput(),
      cpuMem: createCpuMemory(),
      parts,
      joints,
      composite: comp,
      lastHitTickBySource: new Map(),
      colorBuckets: new Map(),
      inkTrailTimer: 0,
      fallingFast: false,
      gravActive: false,
      gravDirX: 0,
      gravDirY: 1,
      gravStrength: 1.0,
      gravWaveTimer: 0,
      gravWaveX: 0,
      gravWaveY: 1,
      weightMode: 'NORMAL',
      weightFineStep: false,
      massScale: 1.0,
      rubberOn: false,
      wheelOn: false,
      bonelessMode: 'SOFT',
      statueTimer: 0,
      propellerTimer: 0,
      stretchTimer: 0,
      stretchAngle: 0,
      stretchDist: 0,
      stretchTargetId: null,
      paintInk: 'GRAY',
      savedErasedPlatId: null,
      iceSlideMode: false,
      portalCd: 0,
      frozenTimer: 0,
      storedFreezeVel: { x: 0, y: 0 },
      storedFreezeAng: 0,
      storedFreezeImpulse: { x: 0, y: 0 },
      statuses: [],
      mimicQueue: [],
      pendingDrawPoints: null,
      glued: false,
      puppetActive: false,
      appliedGravX: 0,
      appliedGravY: 1,
    };

    this.applyPolarityPhysics(fighter);
    return fighter;
  }

  private respawnFighterInPlace(f: InternalFighter, x: number, y: number): void {
    const dx = x - f.parts.torso.body.position.x;
    const dy = y - f.parts.torso.body.position.y;
    for (const name of BODY_PART_NAMES) {
      const b = f.parts[name].body;
      Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
      Body.setVelocity(b, { x: 0, y: 0 });
      Body.setAngularVelocity(b, 0);
      Body.setAngle(b, 0);
    }
    f.hp = MAX_HP;
    f.impact = 0;
    f.alive = true;
    f.stunTimer = 0;
    f.invulnTimer = 0.6;
    f.gravActive = false;
    f.gravWaveTimer = 0;
    f.weightMode = 'NORMAL';
    f.massScale = 1.0;
    f.rubberOn = false;
    f.wheelOn = false;
    f.bonelessMode = 'SOFT';
    f.statueTimer = 0;
    f.propellerTimer = 0;
    f.stretchTimer = 0;
    f.stretchTargetId = null;
    f.iceSlideMode = false;
    f.frozenTimer = 0;
    f.storedFreezeImpulse = { x: 0, y: 0 };
    f.statuses = [];
    this.releaseGrabs(f, false);
    this.detachSuction(f, 0);
    if (!f.heldWeaponId && f.chosenWeapon !== 'EMPTY_HAND') {
      this.spawnAndEquipWeapon(f, f.chosenWeapon);
    }
    f.suctionOn = f.chosenWeapon === 'SUCTION';
    f.airJumpsLeft = f.polarity === 'WHITE' ? 1 : 0;
    f.whiteAttackLiftsLeft = f.polarity === 'WHITE' ? 2 : 0;
    f.attackLiftResetLock = 0;
  }

  private applyPolarityPhysics(f: InternalFighter): void {
    const densityMul = f.polarity === 'BLACK' ? 1.28 : 0.8;
    const mask = this.getFighterMask(f.polarity);
    for (const name of BODY_PART_NAMES) {
      const pm = f.parts[name];
      Body.setDensity(pm.body, pm.baseDensity * densityMul);
      pm.body.collisionFilter.mask = mask;
    }
  }

  private spawnAndEquipWeapon(f: InternalFighter, weaponId: WeaponId): void {
    if (weaponId === 'EMPTY_HAND') {
      f.heldWeaponId = null;
      f.abilityMaxCd = WEAPONS_BY_ID.EMPTY_HAND.cooldownMs / 1000;
      return;
    }
    const def = WEAPONS_BY_ID[weaponId];
    const hand = f.parts.lowerArmR.body;
    const id = this.nextId('w');
    const body =
      weaponId === 'BLACK_HOLE' || weaponId === 'BALLOON'
        ? Bodies.circle(hand.position.x + f.facing * 20, hand.position.y - 6, def.width * 0.48, {
            density: def.density,
            friction: def.friction,
            restitution: def.restitution,
            frictionAir: weaponId === 'BALLOON' ? 0.04 : 0.015,
            collisionFilter: {
              group: f.group,
              category: CAT_WEAPON,
              mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON | CAT_PROJECTILE | CAT_WHITE_WALL | CAT_BLACK_WALL,
            },
            label: `w_${id}`,
          })
        : Bodies.rectangle(hand.position.x + f.facing * 20, hand.position.y - 6, def.width, def.height, {
            density: def.density,
            friction: def.friction,
            restitution: def.restitution,
            frictionAir: 0.014,
            chamfer: { radius: Math.min(def.width, def.height) * 0.25 },
            collisionFilter: {
              group: f.group,
              category: CAT_WEAPON,
              mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON | CAT_PROJECTILE | CAT_WHITE_WALL | CAT_BLACK_WALL,
            },
            label: `w_${id}`,
          });

    World.add(this.engine.world, body);
    this.bodyLookup.set(body.id, { kind: 'weapon', id });

    const weapon: InternalWeapon = {
      id,
      type: weaponId,
      body,
      w: def.width,
      h: def.height,
      ownerId: f.id,
      holderId: null,
      skin: f.weaponSkin,
      durability: def.durability,
      maxDurability: def.durability,
      color: def.color,
      holdConstraint: null,
      heavy: false,
      open: false,
      active: false,
      dropGrace: 0,
      lastOwnerId: f.id,
      throwTimer: 0,
      prevX: body.position.x,
      prevY: body.position.y,
    };
    this.weapons.set(id, weapon);
    this.equipWeapon(f, weapon);
  }

  private equipWeapon(f: InternalFighter, w: InternalWeapon): void {
    if (f.heldWeaponId || w.holderId) return;
    const hand = f.parts.lowerArmR.body;
    const def = WEAPONS_BY_ID[w.type];
    Body.setPosition(w.body, {
      x: hand.position.x + Math.cos(f.input.aimAngle) * def.holdOffsetX * 0.5,
      y: hand.position.y + Math.sin(f.input.aimAngle) * def.holdOffsetX * 0.5,
    });
    w.body.collisionFilter.group = f.group;
    w.holderId = f.id;
    w.lastOwnerId = f.id;
    w.throwTimer = 0;
    const c = Constraint.create({
      bodyA: hand,
      pointA: { x: 0, y: f.parts.lowerArmR.h * 0.35 },
      bodyB: w.body,
      pointB: { x: -def.holdOffsetX * 0.55, y: 0 },
      length: 0,
      stiffness: 0.85,
      damping: 0.2,
    });
    World.add(this.engine.world, c);
    w.holdConstraint = c;
    f.heldWeaponId = w.id;
    f.abilityMaxCd = def.cooldownMs / 1000;
    f.abilityCd = Math.min(f.abilityCd, 0.25);
    f.stoneHeavy = w.heavy;
    if (w.type === 'SUCTION') {
      f.suctionOn = true;
      f.suctionCd = 0;
    } else {
      this.detachSuction(f, 0);
      f.suctionOn = false;
    }
  }

  public dropWeapon(f: InternalFighter, throwVel = 0): void {
    if (!f.heldWeaponId) return;
    const w = this.weapons.get(f.heldWeaponId);
    f.heldWeaponId = null;
    f.pickupLockTimer = 0.45;
    f.sittingTimer = 0;
    f.shieldTimer = 0;
    f.mirrorTimer = 0;
    f.umbrellaOpen = false;
    f.gravActive = false;
    f.rubberOn = false;
    f.wheelOn = false;
    f.propellerTimer = 0;
    f.statueTimer = 0;
    f.stretchTimer = 0;
    f.stretchTargetId = null;
    f.iceSlideMode = false;
    f.weightMode = 'NORMAL';
    f.massScale = 1.0;
    f.bonelessMode = 'SOFT';
    this.detachSuction(f, 0);
    f.suctionOn = false;
    f.abilityMaxCd = WEAPONS_BY_ID.EMPTY_HAND.cooldownMs / 1000;
    if (!w) return;
    if (w.holdConstraint) {
      World.remove(this.engine.world, w.holdConstraint);
      w.holdConstraint = null;
    }
    w.holderId = null;
    w.active = false;
    w.open = false;
    w.dropGrace = 0.32;
    w.body.collisionFilter.group = 0;
    if (throwVel > 0) {
      const ang = f.input.aimAngle;
      Body.setVelocity(w.body, {
        x: f.parts.torso.body.velocity.x * 0.5 + Math.cos(ang) * throwVel,
        y: f.parts.torso.body.velocity.y * 0.5 + Math.sin(ang) * throwVel - 2.2,
      });
      Body.setAngularVelocity(w.body, (Math.cos(ang) >= 0 ? 1 : -1) * 0.35);
      w.throwTimer = 0.75;
      this.emit({ type: 'sound', name: 'throw', volume: 0.5 });
    } else {
      Body.setVelocity(w.body, {
        x: (Math.random() - 0.5) * 6,
        y: -5.5,
      });
      Body.setAngularVelocity(w.body, (Math.random() - 0.5) * 0.5);
    }
  }

  private removeWeapon(weaponId: string): void {
    const w = this.weapons.get(weaponId);
    if (!w) return;
    if (w.holderId) {
      const f = this.fighters.get(w.holderId);
      if (f && f.heldWeaponId === weaponId) {
        f.heldWeaponId = null;
        this.detachSuction(f, 0);
        f.suctionOn = false;
        f.abilityMaxCd = WEAPONS_BY_ID.EMPTY_HAND.cooldownMs / 1000;
      }
    }
    if (w.holdConstraint) {
      World.remove(this.engine.world, w.holdConstraint);
    }
    this.bodyLookup.delete(w.body.id);
    World.remove(this.engine.world, w.body);
    this.weapons.delete(weaponId);
  }

  private isAwakened(): boolean {
    return this.colorLevel >= 100 || this.overcolor;
  }

  private isMidAwakened(): boolean {
    return this.colorLevel >= 50;
  }

  public addColor(amount: number, playerId?: string, bucket?: string, bucketCooldownMs = 0): void {
    if (this.colorLevel >= 100) return;
    let gain = amount;
    if (playerId && bucket && bucketCooldownMs > 0) {
      const f = this.fighters.get(playerId);
      if (f) {
        const rec = f.colorBuckets.get(bucket);
        if (rec) {
          const dt = this.elapsedMs - rec.lastMs;
          if (dt < bucketCooldownMs) {
            rec.streak += 1;
            gain *= Math.max(0.08, Math.pow(0.42, rec.streak));
          } else {
            rec.streak = 0;
          }
          rec.lastMs = this.elapsedMs;
        } else {
          f.colorBuckets.set(bucket, { lastMs: this.elapsedMs, streak: 0 });
        }
      }
    }
    this.colorLevel = clamp(this.colorLevel + gain, 0, 100);
    const stage = getColorStage(this.colorLevel, this.overcolor);
    if (stage !== this.lastColorStage) {
      this.lastColorStage = stage;
      if (this.colorLevel >= 100 && this.fullColorReachedMs < 0) {
        this.fullColorReachedMs = this.elapsedMs;
      }
      const focus = playerId ? this.fighters.get(playerId)?.parts.torso.body.position : undefined;
      this.emit({
        type: 'awaken',
        level: this.colorLevel,
        stage,
        x: focus ? r1(focus.x) : WORLD_WIDTH / 2,
        y: focus ? r1(focus.y) : WORLD_HEIGHT / 2,
      });
      this.emit({ type: 'sound', name: 'awaken', volume: stage === 'FULL COLOR' ? 0.9 : 0.55 });
    }
  }

  private emit(ev: GameEvent): void {
    if (this.pendingEvents.length < 180) {
      this.pendingEvents.push(ev);
    }
  }

  public drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  private bindCollisions(): void {
    Events.on(this.engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const da = this.bodyLookup.get(pair.bodyA.id);
        const db = this.bodyLookup.get(pair.bodyB.id);
        if (!da || !db || !isBodyData(da) || !isBodyData(db)) continue;
        this.handleCollisionPair(pair, da, db);
      }
    });
  }

  private handleCollisionPair(pair: Matter.Pair, da: BodyUserData, db: BodyUserData): void {
    const ba = pair.bodyA;
    const bb = pair.bodyB;
    const relVx = ba.velocity.x - bb.velocity.x;
    const relVy = ba.velocity.y - bb.velocity.y;
    const relSpeed = Math.hypot(relVx, relVy);
    const contact = pair.collision.supports[0] ?? {
      x: (ba.position.x + bb.position.x) * 0.5,
      y: (ba.position.y + bb.position.y) * 0.5,
    };

    // Projectile impacts
    if (da.kind === 'projectile' || db.kind === 'projectile') {
      const pData = da.kind === 'projectile' ? da : db;
      const oData = da.kind === 'projectile' ? db : da;
      const oBody = da.kind === 'projectile' ? bb : ba;
      this.handleProjectileCollision(pData.id, oData, oBody, contact);
      return;
    }

    // Fighter vs Fighter
    if (da.kind === 'fighter' && db.kind === 'fighter' && da.id !== db.id) {
      const fa = this.fighters.get(da.id);
      const fb = this.fighters.get(db.id);
      if (!fa || !fb || !fa.alive || !fb.alive) return;
      if (this.mode === 'TEAM' && fa.team === fb.team) return;
      if (relSpeed > 6.5) {
        const isHandA = da.part === 'lowerArmL' || da.part === 'lowerArmR';
        const isHandB = db.part === 'lowerArmL' || db.part === 'lowerArmR';
        const speedA = Math.hypot(ba.velocity.x, ba.velocity.y);
        const speedB = Math.hypot(bb.velocity.x, bb.velocity.y);
        if (speedA > speedB && (isHandA || relSpeed > 10.5)) {
          const dmg = (isHandA ? 7.5 : 4.5) * Math.min(2, relSpeed / 10);
          const dir = Vector.normalise({ x: ba.velocity.x || fb.parts.torso.body.position.x - fa.parts.torso.body.position.x, y: ba.velocity.y - 2 });
          this.applyHit(fb, fa, dmg, relSpeed * 0.72, dir, contact, isHandA ? 'punch' : 'fall');
        } else if (speedB > speedA && (isHandB || relSpeed > 10.5)) {
          const dmg = (isHandB ? 7.5 : 4.5) * Math.min(2, relSpeed / 10);
          const dir = Vector.normalise({ x: bb.velocity.x || fa.parts.torso.body.position.x - fb.parts.torso.body.position.x, y: bb.velocity.y - 2 });
          this.applyHit(fa, fb, dmg, relSpeed * 0.72, dir, contact, isHandB ? 'punch' : 'fall');
        }
      }
      return;
    }

    // Weapon vs Fighter
    if ((da.kind === 'weapon' && db.kind === 'fighter') || (db.kind === 'weapon' && da.kind === 'fighter')) {
      const wData = da.kind === 'weapon' ? da : db;
      const fData = da.kind === 'weapon' ? db : da;
      const w = this.weapons.get(wData.id);
      const victim = this.fighters.get(fData.id);
      if (!w || !victim || !victim.alive) return;
      if (w.holderId === victim.id) return;
      if (!w.holderId && w.dropGrace > 0 && w.lastOwnerId === victim.id) return;
      const weaponSpeed = Math.hypot(w.body.velocity.x, w.body.velocity.y);
      if (!w.holderId) {
        // Dropped/stationary weapons on the floor must NEVER hurt players who run or fall into them!
        const isThrownHit = w.throwTimer > 0 && weaponSpeed > (w.type === 'SPRING' ? 4.5 : 6.2);
        const isBlastedProjectile = weaponSpeed > 11.5;
        if (!isThrownHit && !isBlastedProjectile) return;
      }
      const attacker = (w.holderId ? this.fighters.get(w.holderId) : w.lastOwnerId ? this.fighters.get(w.lastOwnerId) : null) ?? null;
      if (attacker && attacker.id === victim.id && w.throwTimer <= 0) return;
      if (attacker && this.mode === 'TEAM' && attacker.team === victim.team) return;

      const minSpeed = w.type === 'SPRING' ? 3.5 : 5.8;
      const hitSpeed = w.holderId ? relSpeed : weaponSpeed;
      if (hitSpeed > minSpeed) {
        const def = WEAPONS_BY_ID[w.type];
        const heavyBonus = w.type === 'STONE' && w.heavy ? 1.7 : 1.0;
        const speedMul = clamp(relSpeed / 11, 0.55, 2.2);
        const dmg = def.baseDamage * speedMul * heavyBonus * (w.throwTimer > 0 ? 1.2 : 1.0);
        const kb = def.knockback * relSpeed * 0.72 * heavyBonus * (w.active ? 1.35 : 1.0);
        const dir = Vector.normalise({
          x: w.body.velocity.x || victim.parts.torso.body.position.x - w.body.position.x,
          y: w.body.velocity.y - 2.6,
        });
        const sfx: SoundName = w.type === 'SPRING' ? 'spring' : 'weaponHit';
        const hit = this.applyHit(victim, attacker, dmg, kb, dir, contact, sfx, w.color);
        if (hit && w.type !== 'EMPTY_HAND') {
          this.damageWeaponDurability(w, 1);
          if (w.type === 'SPRING' && attacker) {
            this.addVelocityImpulse(attacker.parts.torso.body, -dir.x * 5, -dir.y * 5);
          }
        }
      }
      return;
    }

    // Fighter or Weapon vs Platform
    if (da.kind === 'platform' || db.kind === 'platform') {
      const pData = da.kind === 'platform' ? da : db;
      const oData = da.kind === 'platform' ? db : da;
      const oBody = da.kind === 'platform' ? bb : ba;
      const plat = this.platforms.get(pData.id);
      if (!plat || plat.broken) return;

      // Trampoline bounce
      if (plat.kind === 'TRAMPOLINE' && relSpeed > 2.2) {
        const power = plat.superBounce ? 23 : 16.5;
        if (oData.kind === 'fighter') {
          const f = this.fighters.get(oData.id);
          if (f && f.alive) {
            for (const pn of BODY_PART_NAMES) {
              Body.setVelocity(f.parts[pn].body, {
                x: f.parts[pn].body.velocity.x * 1.05,
                y: -power * (this.hasAnomaly('REVERSE') ? -1 : 1),
              });
            }
            f.squash = 0.28;
            this.emit({ type: 'sound', name: 'spring', volume: 0.75 });
            this.emit({ type: 'shock', x: r1(contact.x), y: r1(contact.y), r: 52, color: '#E09112' });
          }
        } else {
          Body.setVelocity(oBody, { x: oBody.velocity.x, y: -power });
        }
        return;
      }

      // Crusher slam!
      if (plat.kind === 'CRUSHER' && oData.kind === 'fighter' && plat.body.velocity.y > 4) {
        const f = this.fighters.get(oData.id);
        if (f && f.alive) {
          const dir = { x: (f.parts.torso.body.position.x >= plat.body.position.x ? 1 : -1) * 0.9, y: -0.45 };
          this.applyHit(f, null, 20, 14, dir, contact, 'weaponHit', '#E09F1F');
          this.addColor(1.4, f.id, 'collision', 800);
        }
      }

      // Heavy wall/ground collision -> ink splat & glass crack
      if (relSpeed > 7.5) {
        if (oData.kind === 'fighter') {
          const f = this.fighters.get(oData.id);
          if (f && f.alive) {
            this.emitSplat(plat, contact.x, contact.y, clamp(relSpeed * 1.4, 8, 26), f.color);
            if (relSpeed > 13) {
              f.squash = -0.24;
              this.emit({ type: 'sound', name: 'fall', volume: 0.45 });
              this.emit({ type: 'ink', x: r1(contact.x), y: r1(contact.y), vx: -oBody.velocity.x * 0.3, vy: -oBody.velocity.y * 0.3 - 2, color: f.color, count: 6 });
              this.addColor(1.2, f.id, 'collision', 900);
            }
          }
        }

        // Glass destruction
        if (plat.kind === 'GLASS') {
          let dmg = relSpeed * 1.1;
          if (oData.kind === 'weapon') {
            const w = this.weapons.get(oData.id);
            if (w && (w.type === 'HAMMER' || (w.type === 'STONE' && w.heavy))) dmg *= 2.4;
          }
          if (relSpeed > 9.5) {
            plat.hp -= dmg;
            if (plat.hp <= 0) {
              this.shatterPlatform(plat, oData.kind === 'fighter' ? oData.id : undefined);
            }
          }
        }
      }
    }
  }

  private handleProjectileCollision(
    projId: string,
    other: BodyUserData,
    otherBody: Matter.Body,
    contact: { x: number; y: number },
  ): void {
    const p = this.projectiles.get(projId);
    if (!p) return;
    if (other.kind === 'fighter' && other.id === p.ownerId && p.life > p.maxLife - 0.16) return;

    const owner = this.fighters.get(p.ownerId) ?? null;

    if (p.kind === 'CANNONBALL') {
      if (other.kind === 'fighter') {
        const victim = this.fighters.get(other.id);
        if (victim && victim.alive && !(owner && this.mode === 'TEAM' && owner.team === victim.team)) {
          // Check mirror / shield reflection
          if (victim.mirrorTimer > 0 || (victim.shieldTimer > 0 && this.isAwakened())) {
            const amp = victim.mirrorTimer > 0 ? (this.isAwakened() ? 1.65 : 1.2) : 0.9;
            if (p.body) {
              Body.setVelocity(p.body, { x: -p.body.velocity.x * amp, y: -p.body.velocity.y * amp });
            }
            p.ownerId = victim.id;
            p.color = victim.color;
            p.life = Math.min(p.maxLife, p.life + 1.2);
            this.emit({ type: 'shock', x: r1(contact.x), y: r1(contact.y), r: 44, color: victim.color });
            this.emit({ type: 'sound', name: 'spring', volume: 0.7, pitch: 1.3 });
            return;
          }
          const dir = Vector.normalise({ x: p.vx || 1, y: p.vy - 2.5 });
          this.applyHit(victim, owner, p.damage, p.knockback, dir, contact, 'weaponHit', p.color);
          this.emit({ type: 'shock', x: r1(contact.x), y: r1(contact.y), r: p.awakened ? 92 : 60, color: p.color });
          this.removeProjectile(projId);
        }
      } else if (other.kind === 'platform') {
        const plat = this.platforms.get(other.id);
        if (plat && plat.kind === 'GLASS') {
          plat.hp -= p.damage * 1.5;
          if (plat.hp <= 0) this.shatterPlatform(plat, p.ownerId);
        }
        if (plat) this.emitSplat(plat, contact.x, contact.y, p.awakened ? 26 : 16, p.color);
        this.emit({ type: 'ink', x: r1(contact.x), y: r1(contact.y), vx: 0, vy: -3, color: p.color, count: 10 });
        if (p.awakened) {
          this.applyRadialBlast(contact.x, contact.y, 130, 12, p.ownerId, p.color, false);
        }
        this.removeProjectile(projId);
      }
      return;
    }

    if (p.kind === 'PLUNGER_DART' || p.kind === 'HOOK' || p.kind === 'ROPE_DART') {
      if (!owner || !owner.alive) {
        this.removeProjectile(projId);
        return;
      }
      if (other.kind === 'fighter' && other.id !== owner.id) {
        const victim = this.fighters.get(other.id);
        if (victim && victim.alive) {
          this.createTether(
            p.kind === 'PLUNGER_DART' ? 'PLUNGER' : p.kind === 'HOOK' ? 'FISHING' : 'RUBBER',
            owner,
            victim.parts.torso.body,
            { x: 0, y: 0 },
            victim.id,
            null,
            p.color,
            p.awakened,
          );
          this.emit({ type: 'sound', name: 'grab', volume: 0.65 });
          this.emit({ type: 'ink', x: r1(contact.x), y: r1(contact.y), vx: 0, vy: -2, color: p.color, count: 6 });
          this.removeProjectile(projId);
        }
      } else if (other.kind === 'weapon') {
        const w = this.weapons.get(other.id);
        if (w && !w.holderId) {
          this.createTether(
            p.kind === 'PLUNGER_DART' ? 'PLUNGER' : p.kind === 'HOOK' ? 'FISHING' : 'RUBBER',
            owner,
            w.body,
            { x: 0, y: 0 },
            null,
            w.id,
            p.color,
            p.awakened,
          );
          this.removeProjectile(projId);
        }
      } else if (other.kind === 'platform') {
        if (p.kind === 'PLUNGER_DART') {
          this.createTether(
            'PLUNGER',
            owner,
            otherBody,
            { x: contact.x - otherBody.position.x, y: contact.y - otherBody.position.y },
            null,
            null,
            p.color,
            p.awakened,
          );
          this.emit({ type: 'sound', name: 'grab', volume: 0.55, pitch: 0.9 });
        }
        this.removeProjectile(projId);
      }
    }
  }

  private createTether(
    kind: 'PLUNGER' | 'FISHING' | 'RUBBER',
    owner: InternalFighter,
    targetBody: Matter.Body,
    localB: { x: number; y: number },
    targetFighterId: string | null,
    targetWeaponId: string | null,
    color: string,
    awakened: boolean,
  ): void {
    // Limit 1 active tether per owner
    this.tethers = this.tethers.filter((t) => {
      if (t.ownerId === owner.id) {
        World.remove(this.engine.world, t.constraint);
        return false;
      }
      return true;
    });

    const anchorA = owner.parts.torso.body;
    const dist = Math.hypot(
      anchorA.position.x - (targetBody.position.x + localB.x),
      anchorA.position.y - (targetBody.position.y + localB.y),
    );
    const rest =
      kind === 'RUBBER'
        ? Math.max(85, dist * (awakened ? 0.38 : 0.62))
        : Math.max(40, dist * 0.72);
    const stiffness =
      kind === 'RUBBER'
        ? awakened
          ? 0.085
          : 0.042
        : kind === 'PLUNGER'
          ? awakened
            ? 0.09
            : 0.045
          : awakened
            ? 0.095
            : 0.05;

    const c = Constraint.create({
      bodyA: anchorA,
      pointA: { x: 0, y: 0 },
      bodyB: targetBody,
      pointB: localB,
      length: rest,
      stiffness,
      damping: 0.05,
    });
    World.add(this.engine.world, c);

    // Immediate hook yank upward for fishing rod!
    if (kind === 'FISHING' && targetFighterId) {
      const victim = this.fighters.get(targetFighterId);
      if (victim) {
        const pull = awakened ? 14 : 9;
        const dx = anchorA.position.x - victim.parts.torso.body.position.x;
        this.applyImpulseToFighter(victim, Math.sign(dx) * pull * 0.75, -pull * 0.95);
        victim.stunTimer = Math.max(victim.stunTimer, 0.35);
      }
    }

    this.tethers.push({
      id: this.nextId('t'),
      kind,
      ownerId: owner.id,
      bodyA: anchorA,
      pointA: { x: 0, y: 0 },
      bodyB: targetBody,
      pointB: localB,
      targetFighterId,
      targetWeaponId,
      constraint: c,
      life: kind === 'RUBBER' ? (awakened ? 2.8 : 2.2) : awakened ? 1.15 : 1.45,
      maxLife: kind === 'RUBBER' ? (awakened ? 2.8 : 2.2) : 1.45,
      restLength: rest,
      reelSpeed: kind === 'PLUNGER' || kind === 'FISHING' ? (awakened ? 310 : 170) : 0,
      color,
      awakened,
    });
  }

  private damageWeaponDurability(w: InternalWeapon, amount: number): void {
    if (this.mode === 'TRAINING') return;
    w.durability -= amount;
    if (w.durability <= 0) {
      this.emit({ type: 'break', x: r1(w.body.position.x), y: r1(w.body.position.y), w: w.w, h: w.h, color: w.color });
      this.emit({ type: 'ink', x: r1(w.body.position.x), y: r1(w.body.position.y), vx: 0, vy: -3, color: w.color, count: 14, forceColor: true });
      this.emit({ type: 'sound', name: 'break', volume: 0.7 });
      this.removeWeapon(w.id);
    }
  }

  private shatterPlatform(plat: InternalPlatform, breakerId?: string): void {
    if (plat.broken) return;
    plat.broken = true;
    this.bodyLookup.delete(plat.body.id);
    World.remove(this.engine.world, plat.body);
    if (plat.constraint) World.remove(this.engine.world, plat.constraint);
    this.emit({ type: 'break', x: r1(plat.body.position.x), y: r1(plat.body.position.y), w: plat.w, h: plat.h, color: plat.colorHex });
    // Interior color splashes out!
    this.emit({
      type: 'ink',
      x: r1(plat.body.position.x),
      y: r1(plat.body.position.y),
      vx: 0,
      vy: -2.5,
      color: plat.colorHex,
      count: 20,
      forceColor: true,
      size: 1.4,
    });
    this.emit({ type: 'sound', name: 'break', volume: 0.8 });
    this.addColor(2.5, breakerId, 'break', 700);
  }

  private emitSplat(plat: InternalPlatform, wx: number, wy: number, r: number, color: string): void {
    const dx = wx - plat.body.position.x;
    const dy = wy - plat.body.position.y;
    const cos = Math.cos(-plat.body.angle);
    const sin = Math.sin(-plat.body.angle);
    this.emit({
      type: 'splat',
      platformId: plat.id,
      lx: r1(dx * cos - dy * sin),
      ly: r1(dx * sin + dy * cos),
      r: r1(r),
      color,
    });
  }

  private applyHit(
    victim: InternalFighter,
    attacker: InternalFighter | null,
    rawDamage: number,
    rawKnockback: number,
    dir: { x: number; y: number },
    contact: { x: number; y: number },
    sound: SoundName,
    accentColor?: string,
  ): boolean {
    if (!victim.alive || victim.invulnTimer > 0) return false;
    const srcKey = attacker ? attacker.id : 'env';
    const lastTick = victim.lastHitTickBySource.get(srcKey) ?? -999;
    if (this.tick - lastTick < 10) return false; // 166ms invuln per attacker prevents double-limb hits
    victim.lastHitTickBySource.set(srcKey, this.tick);

    // Mirror reflection
    if (victim.mirrorTimer > 0 && attacker && attacker.id !== victim.id) {
      const amp = this.isAwakened() ? 1.4 : 1.1;
      this.applyHit(attacker, victim, rawDamage * 0.65 * amp, rawKnockback * amp, { x: -dir.x, y: -Math.abs(dir.y) - 0.3 }, contact, 'spring', victim.color);
      this.emit({ type: 'shock', x: r1(contact.x), y: r1(contact.y), r: 58, color: '#0284C7' });
      return true;
    }

    let dmgMul = 1;
    let kbMul = 1;
    if (victim.polarity === 'BLACK') kbMul *= 0.78;
    else kbMul *= 1.16;
    if (attacker && attacker.polarity === 'BLACK') kbMul *= 1.14;

    if (victim.shieldTimer > 0) {
      dmgMul *= 0.32;
      kbMul *= 0.4;
      if (this.isAwakened() && attacker && attacker.id !== victim.id) {
        this.applyImpulseToFighter(attacker, -dir.x * rawKnockback * 0.6, -4);
      }
      this.emit({ type: 'shock', x: r1(contact.x), y: r1(contact.y), r: 38, color: '#2F6690' });
    }

    if (victim.sittingTimer > 0) {
      kbMul *= this.isAwakened() ? 0.3 : 0.48;
      dmgMul *= 0.65;
    }

    // JointModifier: STATUE knockback resistance (still takes damage, NOT invincible) & BONELESS absorption
    const jp = JointModifier.resolve({
      bonelessMode: victim.heldWeaponId && this.weapons.get(victim.heldWeaponId)?.type === 'BONELESS' ? victim.bonelessMode : 'SOFT',
      statueActive: victim.statueTimer > 0,
      wheelOn: victim.wheelOn,
      noBones: this.hasAnomaly('NO_BONES'),
      has75: ColorAwakeningManager.has75(this.colorLevel, this.overcolor),
    });
    if (victim.statueTimer > 0) {
      kbMul *= jp.kbAbsorption;
      dmgMul *= 0.78;
    } else if (victim.heldWeaponId && this.weapons.get(victim.heldWeaponId)?.type === 'BONELESS') {
      kbMul *= jp.kbAbsorption;
    }
    if (victim.massScale > 1.2) {
      kbMul *= clamp(1 / Math.sqrt(victim.massScale), 0.32, 1.0);
    } else if (victim.massScale < 0.7) {
      kbMul *= clamp(1.38, 1.0, 1.45);
    }

    const damage = clamp(rawDamage * dmgMul, 1, 28);
    const impactGain = damage * 1.45;
    victim.impact = clamp(victim.impact + impactGain, 0, MAX_IMPACT);
    const impactScale = 1 + victim.impact / 118;
    const overScale = this.overcolor ? 1.38 : 1.0;
    const totalKb = clamp(rawKnockback * kbMul * impactScale * overScale, 2, 26);

    // WEIGHT 100% contact debuff: briefly alter enemy weight on strong hit
    if (
      attacker &&
      attacker.heldWeaponId &&
      this.weapons.get(attacker.heldWeaponId)?.type === 'WEIGHT' &&
      ColorAwakeningManager.has100(this.colorLevel, this.overcolor) &&
      attacker.weightMode !== 'NORMAL'
    ) {
      StatusEffectManager.addOrRefresh(victim.statuses, 'WEIGHT_DEBUFF', 3.0, MassModifier.scaleForMode(attacker.weightMode, false));
    }

    if (this.mode !== 'TRAINING' || !victim.isCpu) {
      victim.hp = clamp(victim.hp - damage, 0, victim.maxHp);
    } else {
      // Training dummy recovers HP automatically below 15
      victim.hp = Math.max(15, victim.hp - damage);
    }

    if (attacker && attacker.id !== victim.id) {
      attacker.damageDealt += Math.round(damage);
      victim.lastAttackerId = attacker.id;
      victim.lastAttackerTime = this.elapsedMs;
    }

    const len = Math.hypot(dir.x, dir.y) || 1;
    const nx = dir.x / len;
    const ny = dir.y / len;
    // TimeFreezeManager: store capped impulse when frozen instead of launching immediately!
    if (victim.frozenTimer > 0) {
      victim.storedFreezeImpulse = TimeFreezeManager.addStored(victim.storedFreezeImpulse, nx * totalKb, ny * totalKb - 1.2);
    } else {
      this.applyImpulseToFighter(victim, nx * totalKb, ny * totalKb - 1.5);
      Body.setAngularVelocity(victim.parts.torso.body, clamp((Math.random() - 0.5) * totalKb * 0.08, -MAX_ANG_VEL, MAX_ANG_VEL));
    }

    // Break GLUE bonds on very strong hit
    if (totalKb > 15.0) {
      this.tethers = this.tethers.filter((t) => {
        if (t.isGlueBond && (t.ownerId === victim.id || t.targetFighterId === victim.id)) {
          World.remove(this.engine.world, t.constraint);
          return false;
        }
        return true;
      });
    }

    // Short, fun stun & knockdown on strong hit (fast recovery so player stays in control)
    if (totalKb > 11.0 && victim.shieldTimer <= 0) {
      const stun = clamp(0.16 + (totalKb - 11.0) * 0.035, 0.16, 0.58);
      victim.stunTimer = Math.max(victim.stunTimer, stun);
      this.releaseGrabs(victim, false);
      if (victim.suctionActive || victim.suctionConstraint) {
        this.detachSuction(victim, 0.5);
      }
    }

    // Drop weapon on very strong hit
    if (totalKb > 16.0 && victim.heldWeaponId && victim.shieldTimer <= 0 && victim.sittingTimer <= 0) {
      const dropChance = clamp((totalKb - 15) / 16, 0.18, 0.65);
      if (Math.random() < dropChance) {
        this.dropWeapon(victim, 0);
      }
    }

    victim.squash = clamp(-totalKb * 0.022, -0.34, -0.1);
    const inkColor = accentColor ?? victim.color;
    const word = totalKb > 10.5 ? COMIC_WORDS[(this.tick + Math.floor(contact.x)) % COMIC_WORDS.length] : undefined;
    this.emit({ type: 'hit', x: r1(contact.x), y: r1(contact.y), intensity: r2(clamp(totalKb / 18, 0.3, 1.5)), word, color: inkColor });
    this.emit({
      type: 'ink',
      x: r1(contact.x),
      y: r1(contact.y),
      vx: r1(nx * totalKb * 0.45),
      vy: r1(ny * totalKb * 0.45 - 2),
      color: victim.color,
      count: Math.round(clamp(5 + totalKb * 0.85, 5, 22)),
    });
    this.emit({ type: 'sound', name: sound, volume: clamp(0.35 + totalKb * 0.03, 0.35, 0.9) });
    this.addColor(1.4 + damage * 0.07, attacker?.id ?? victim.id, 'hit', 420);

    if (victim.hp <= 0) {
      this.koFighter(victim);
    }
    return true;
  }

  private applyImpulseToFighter(f: InternalFighter, vx: number, vy: number): void {
    for (const name of BODY_PART_NAMES) {
      const b = f.parts[name].body;
      const factor = name === 'torso' || name === 'pelvis' ? 1.0 : name === 'head' ? 0.95 : 0.78;
      Body.setVelocity(b, {
        x: clamp(b.velocity.x * 0.35 + vx * factor, -MAX_SPEED, MAX_SPEED),
        y: clamp(b.velocity.y * 0.35 + vy * factor, -MAX_SPEED, MAX_SPEED),
      });
    }
  }

  private addVelocityImpulse(b: Matter.Body, dvx: number, dvy: number): void {
    Body.setVelocity(b, {
      x: clamp(b.velocity.x + dvx, -MAX_SPEED, MAX_SPEED),
      y: clamp(b.velocity.y + dvy, -MAX_SPEED, MAX_SPEED),
    });
  }

  private applyRadialBlast(
    cx: number,
    cy: number,
    radius: number,
    strength: number,
    ownerId: string | null,
    color: string,
    affectOwner = false,
  ): void {
    const owner = ownerId ? this.fighters.get(ownerId) ?? null : null;
    for (const f of this.fighters.values()) {
      if (!f.alive) continue;
      if (!affectOwner && f.id === ownerId) continue;
      const pos = f.parts.torso.body.position;
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 0.1) {
        const falloff = 1 - dist / radius;
        const dir = { x: dx / dist, y: dy / dist - 0.55 };
        if (f.id === ownerId) {
          this.applyImpulseToFighter(f, dir.x * strength * falloff * 0.7, dir.y * strength * falloff * 0.7);
        } else {
          this.applyHit(f, owner, strength * 0.75 * falloff, strength * (0.65 + falloff * 0.7), dir, { x: pos.x, y: pos.y }, 'weaponHit', color);
        }
      }
    }
    for (const w of this.weapons.values()) {
      if (w.holderId) continue;
      const dx = w.body.position.x - cx;
      const dy = w.body.position.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 0.1) {
        const falloff = 1 - dist / radius;
        this.addVelocityImpulse(w.body, (dx / dist) * strength * falloff, (dy / dist) * strength * falloff - 3);
      }
    }
  }

  private koFighter(victim: InternalFighter): void {
    if (!victim.alive) return;
    const pos = { x: clamp(victim.parts.torso.body.position.x, -40, WORLD_WIDTH + 40), y: clamp(victim.parts.torso.body.position.y, -40, WORLD_HEIGHT + 40) };

    if (this.mode === 'TRAINING') {
      const sp = MAPS_BY_ID[this.mapId].spawns[victim.isCpu ? 1 : 0];
      this.respawnFighterInPlace(victim, sp.x, sp.y);
      this.emit({ type: 'ink', x: r1(pos.x), y: r1(pos.y), vx: 0, vy: -5, color: victim.color, count: 16, forceColor: true });
      return;
    }

    victim.alive = false;
    victim.hp = 0;
    this.releaseGrabs(victim, false);
    this.detachSuction(victim, 0);
    victim.suctionOn = false;
    this.dropWeapon(victim, 0);

    // Clear tethers attached to victim
    this.tethers = this.tethers.filter((t) => {
      if (t.ownerId === victim.id || t.targetFighterId === victim.id) {
        World.remove(this.engine.world, t.constraint);
        return false;
      }
      return true;
    });

    // Clear clones belonging to victim
    for (let i = this.clones.length - 1; i >= 0; i -= 1) {
      if (this.clones[i].ownerId === victim.id) {
        this.removeCloneAt(i);
      }
    }

    // Clear non-shared portals belonging to victim
    this.portals = this.portals.filter((pt) => pt.ownerId !== victim.id || pt.shared);

    if (victim.lastAttackerId && this.elapsedMs - victim.lastAttackerTime < 6500) {
      const killer = this.fighters.get(victim.lastAttackerId);
      if (killer && killer.id !== victim.id) {
        killer.kos += 1;
      }
    }

    // Move dead bodies away
    World.remove(this.engine.world, victim.composite);
    for (const name of BODY_PART_NAMES) {
      this.bodyLookup.delete(victim.parts[name].body.id);
    }

    this.emit({ type: 'ko', x: r1(pos.x), y: r1(pos.y), victimId: victim.id, victimName: victim.name, color: victim.color });
    this.emit({ type: 'ink', x: r1(pos.x), y: r1(pos.y), vx: 0, vy: -6, color: victim.color, count: 28, forceColor: true, size: 1.5 });
    this.emit({ type: 'shock', x: r1(pos.x), y: r1(pos.y), r: 120, color: victim.color });
    this.emit({ type: 'sound', name: 'ko', volume: 0.9 });
    this.addColor(4.5, victim.lastAttackerId ?? undefined, 'ko', 500);
  }

  public step(): void {
    const dtSec = FIXED_DT / 1000;
    this.tick += 1;

    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dtSec;
      this.timeScale = 0.28;
      if (this.slowMoTimer <= 0) this.timeScale = 1;
    } else if (this.mode === 'TRAINING' && this.labSettings.slowMo) {
      this.timeScale = 0.35;
    } else {
      this.timeScale = 1;
    }

    const scaledDtMs = FIXED_DT * this.timeScale;
    const scaledDtSec = scaledDtMs / 1000;
    this.elapsedMs += scaledDtMs;

    if (this.phase === 'RESULTS') return;

    // Attract mode auto-cycles color and restarts seamlessly
    if (this.isAttractMode) {
      this.colorLevel = (this.colorLevel + dtSec * 3.8) % 105;
      if (this.colorLevel > 100) this.overcolor = true;
      else this.overcolor = false;
      this.lastColorStage = getColorStage(Math.min(100, this.colorLevel), this.overcolor);
    }

    if (this.phase === 'PLAYING' && this.mode !== 'TRAINING' && !this.isAttractMode) {
      this.roundTimer = Math.max(0, this.roundTimer - scaledDtSec);
      this.matchTimer = Math.max(0, this.matchTimer - scaledDtSec);
      this.addColor(0.68 * scaledDtSec);

      const ceilRound = Math.ceil(this.roundTimer);
      if (ceilRound <= 5 && ceilRound > 0 && ceilRound !== this.roundCountdownLast) {
        this.roundCountdownLast = ceilRound;
        this.emit({ type: 'sound', name: 'countdown', volume: 0.4 });
      }

      // Check OVERCOLOR trigger
      if (!this.overcolor && this.colorLevel >= 100) {
        const sinceFull = this.fullColorReachedMs >= 0 ? (this.elapsedMs - this.fullColorReachedMs) / 1000 : 0;
        if (this.suddenDeath || this.matchTimer <= 60 || sinceFull >= 24 || this.round >= 6) {
          this.overcolor = true;
          this.lastColorStage = 'OVERCOLOR';
          this.emit({ type: 'awaken', level: 100, stage: 'OVERCOLOR', x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 });
          this.emit({ type: 'sound', name: 'awaken', volume: 1.0, pitch: 1.2 });
        }
      }
    }

    // Update map mechanics
    this.updatePlatforms(scaledDtSec);

    // Update CPU AI & Fighter active ragdoll control
    const aliveFighters: InternalFighter[] = [];
    for (const f of this.fighters.values()) {
      if (f.alive) aliveFighters.push(f);
    }

    for (const f of aliveFighters) {
      if (f.isCpu) {
        if (this.mode === 'TRAINING' && (!this.trainingDummyAggressive || this.labSettings.freezeCpu)) {
          f.input = createEmptyInput();
        } else {
          f.input = computeCpuInput(this, f, aliveFighters, scaledDtSec);
        }
      }
      this.updateFighterControl(f, scaledDtSec, aliveFighters);
      f.prevInput = { ...f.input };
    }

    // Anomaly: MAGNET (pull fighters gently toward each other)
    if (this.hasAnomaly('MAGNET') && aliveFighters.length > 1) {
      for (let i = 0; i < aliveFighters.length; i += 1) {
        for (let j = i + 1; j < aliveFighters.length; j += 1) {
          const a = aliveFighters[i].parts.torso.body;
          const b = aliveFighters[j].parts.torso.body;
          const dx = b.position.x - a.position.x;
          const dy = b.position.y - a.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 65 && dist < 720) {
            const fMag = 0.00055 * (1 - dist / 800);
            Body.applyForce(a, a.position, { x: (dx / dist) * fMag, y: (dy / dist) * fMag });
            Body.applyForce(b, b.position, { x: (-dx / dist) * fMag, y: (-dy / dist) * fMag });
          }
        }
      }
    }

    // Update weapons & tethers & projectiles & v1.1 physics world systems
    this.updateWeapons(scaledDtSec);
    this.updateTethers(scaledDtSec);
    this.updateProjectiles(scaledDtSec);
    this.updateV11WorldSystems(scaledDtSec, aliveFighters);

    // Step Matter.js with fixed dt (scaled only by synchronized slow-mo)
    Engine.update(this.engine, scaledDtMs);

    // Post-step velocity clamps, joint separation guard, and OOB checks
    for (const f of aliveFighters) {
      if (!f.alive) continue;
      if (f.frozenTimer > 0) {
        // Hold frozen velocity strictly at zero so target remains suspended cleanly
        for (const pn of BODY_PART_NAMES) {
          Body.setVelocity(f.parts[pn].body, { x: 0, y: 0 });
          Body.setAngularVelocity(f.parts[pn].body, 0);
        }
      }
      this.stabilizeFighter(f, scaledDtSec);
      const pos = f.parts.torso.body.position;
      if (
        pos.x < -DEATH_MARGIN_X ||
        pos.x > WORLD_WIDTH + DEATH_MARGIN_X ||
        pos.y > WORLD_HEIGHT + DEATH_MARGIN_BOTTOM ||
        pos.y < -DEATH_MARGIN_TOP
      ) {
        this.koFighter(f);
      }
    }

    // Remove weapons that fell far off-world (Training respawns them)
    for (const w of Array.from(this.weapons.values())) {
      if (w.holderId) continue;
      if (
        w.body.position.y > WORLD_HEIGHT + DEATH_MARGIN_BOTTOM + 120 ||
        w.body.position.x < -DEATH_MARGIN_X - 120 ||
        w.body.position.x > WORLD_WIDTH + DEATH_MARGIN_X + 120
      ) {
        this.removeWeapon(w.id);
      } else {
        const sp = Math.hypot(w.body.velocity.x, w.body.velocity.y);
        if (sp > MAX_SPEED) {
          Body.setVelocity(w.body, {
            x: (w.body.velocity.x / sp) * MAX_SPEED,
            y: (w.body.velocity.y / sp) * MAX_SPEED,
          });
        }
      }
    }

    // Check round/match resolution
    if (this.phase === 'PLAYING' && this.mode !== 'TRAINING') {
      this.checkRoundEnd();
    } else if (this.phase === 'ROUND_END') {
      this.roundEndTimer -= dtSec;
      if (this.roundEndTimer <= 0) {
        if (this.matchFinished) {
          this.phase = 'RESULTS';
        } else {
          this.startNextRound();
        }
      }
    }
  }

  private updatePlatforms(dt: number): void {
    const t = this.elapsedMs / 1000;

    // Train shifting wind gust
    if (this.mapId === 'TRAIN') {
      this.windX = -0.00028 - Math.max(0, Math.sin(t * 0.9)) * 0.00038;
    } else {
      this.windX = 0;
    }

    // Inversion periodic flip (every 6s, 1.5s warning)
    if (this.mapId === 'INVERSION') {
      this.inversionTimer += dt;
      const period = 6.0;
      const remain = period - this.inversionTimer;
      this.inversionTelegraph = remain < 1.5 ? clamp(1 - remain / 1.5, 0, 1) : 0;
      if (this.inversionTimer >= period) {
        this.inversionTimer -= period;
        this.invertedState = !this.invertedState;
        this.inversionTelegraph = 0;
        for (const p of this.platforms.values()) {
          if (p.baseKind === 'WHITE_PASS' || p.baseKind === 'BLACK_PASS') {
            p.kind = p.kind === 'WHITE_PASS' ? 'BLACK_PASS' : 'WHITE_PASS';
            p.body.collisionFilter.category = p.kind === 'WHITE_PASS' ? CAT_WHITE_WALL : CAT_BLACK_WALL;
          }
        }
        this.emit({ type: 'sound', name: 'polarity', volume: 0.65, pitch: this.invertedState ? 1.2 : 0.85 });
      }
    }

    // OVERCOLOR gradual crumbling of outer platforms
    if (this.overcolor && this.phase === 'PLAYING' && this.mode !== 'TRAINING') {
      this.crumbleCooldown -= dt;
      if (this.crumbleCooldown <= 0) {
        this.crumbleCooldown = 4.6;
        const candidates = Array.from(this.platforms.values())
          .filter((p) => !p.broken && !p.crumbled && p.crumbleTimer === 0 && p.crumblePriority > 0)
          .sort((a, b) => b.crumblePriority - a.crumblePriority);
        if (candidates.length > 0) {
          candidates[0].crumbleTimer = 2.0;
        }
      }
    }

    for (const p of this.platforms.values()) {
      if (p.broken) continue;

      if (p.crumbleTimer > 0) {
        p.crumbleTimer -= dt;
        if (p.crumbleTimer <= 0) {
          p.crumbled = true;
          this.shatterPlatform(p);
          continue;
        }
      }

      if (p.kind === 'MOVING' && p.moveAxis) {
        const offset = Math.sin(t * p.moveSpeed + p.movePhase) * p.moveRange;
        const nx = p.moveAxis === 'x' ? p.originX + offset : p.originX;
        const ny = p.moveAxis === 'y' ? p.originY + offset : p.originY;
        Body.setVelocity(p.body, { x: nx - p.body.position.x, y: ny - p.body.position.y });
        Body.setPosition(p.body, { x: nx, y: ny });
      } else if (p.kind === 'CRUSHER') {
        // 4.5s cycle: 0..2.2 idle, 2.2..3.1 telegraph, 3.1..3.45 slam down, 3.45..4.5 retract
        const cycle = t % 4.5;
        let targetY = p.originY;
        if (cycle < 2.2) {
          p.telegraph = 0;
        } else if (cycle < 3.1) {
          p.telegraph = (cycle - 2.2) / 0.9;
        } else if (cycle < 3.45) {
          p.telegraph = 1;
          const k = (cycle - 3.1) / 0.35;
          targetY = p.originY + k * k * 270;
        } else {
          p.telegraph = 0;
          const k = (cycle - 3.45) / 1.05;
          targetY = p.originY + (1 - k) * 270;
        }
        Body.setVelocity(p.body, { x: 0, y: targetY - p.body.position.y });
        Body.setPosition(p.body, { x: p.originX, y: targetY });
      } else if (p.kind === 'SEESAW') {
        // Soft angle limit ±0.52 rad so it tilts expressively without flipping upside-down
        if (p.body.angle > 0.52) {
          Body.setAngle(p.body, 0.52);
          if (p.body.angularVelocity > 0) Body.setAngularVelocity(p.body, 0);
        } else if (p.body.angle < -0.52) {
          Body.setAngle(p.body, -0.52);
          if (p.body.angularVelocity < 0) Body.setAngularVelocity(p.body, 0);
        }
        // Gentle centering spring
        Body.setAngularVelocity(p.body, p.body.angularVelocity * 0.985 - p.body.angle * 0.0022);
      }
    }
  }

  private isPointNearFloor(x: number, y: number, f: InternalFighter): InternalPlatform | null {
    const rev = this.hasAnomaly('REVERSE');
    const checkY = rev ? y - 10 : y + 10;
    for (const p of this.platforms.values()) {
      if (p.broken || p.kind === 'CRUSHER') continue;
      if (p.kind === 'WHITE_PASS' && f.polarity === 'WHITE') continue;
      if (p.kind === 'BLACK_PASS' && f.polarity === 'BLACK') continue;
      const dx = x - p.body.position.x;
      const dy = checkY - p.body.position.y;
      const cos = Math.cos(-p.body.angle);
      const sin = Math.sin(-p.body.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= p.w * 0.52 && Math.abs(ly) <= p.h * 0.56 + 10) {
        return p;
      }
    }
    return null;
  }

  private steerAngle(body: Matter.Body, target: number, strength: number, damping = 0.72): void {
    const diff = wrapAngle(target - body.angle);
    const next = body.angularVelocity * damping + diff * strength;
    Body.setAngularVelocity(body, clamp(next, -MAX_ANG_VEL, MAX_ANG_VEL));
  }

  private detachSuction(f: InternalFighter, cooldownSec: number): void {
    if (f.suctionConstraint) {
      World.remove(this.engine.world, f.suctionConstraint);
      f.suctionConstraint = null;
    }
    f.suctionActive = false;
    f.suctionTargetKind = 'NONE';
    f.suctionTargetId = null;
    f.suctionTargetLast = null;
    f.suctionHitPoint = null;
    f.suctionHitDist = 999;
    f.suctionAttachTimer = 0;
    if (cooldownSec > 0) {
      f.suctionCd = Math.max(f.suctionCd, cooldownSec);
    }
    // Smoothly reset normal/gravity fallback toward world up/down when detached
    const rev = this.hasAnomaly('REVERSE');
    f.suctionNormalX = 0;
    f.suctionNormalY = rev ? 1 : -1;
    f.suctionGravX = 0;
    f.suctionGravY = rev ? -1 : 1;
  }

  private raycastBodyEdges(
    body: Matter.Body,
    ox: number,
    oy: number,
    dx: number,
    dy: number,
    maxDist: number,
  ): { dist: number; hx: number; hy: number; nx: number; ny: number } | null {
    const subParts = body.parts && body.parts.length > 1 ? body.parts.slice(1) : [body];
    let bestT = maxDist;
    let found: { dist: number; hx: number; hy: number; nx: number; ny: number } | null = null;
    for (const part of subParts) {
      const verts = part.vertices;
      const n = verts.length;
      if (n < 2) continue;
      for (let i = 0; i < n; i += 1) {
        const a = verts[i];
        const b = verts[(i + 1) % n];
        const ex = b.x - a.x;
        const ey = b.y - a.y;
        const denom = dx * ey - dy * ex;
        if (Math.abs(denom) < 1e-6) continue;
        const qx = a.x - ox;
        const qy = a.y - oy;
        const t = (qx * ey - qy * ex) / denom;
        if (t < -2 || t > bestT) continue;
        const u = (qx * dy - qy * dx) / denom;
        if (u < -0.02 || u > 1.02) continue;
        const elen = Math.hypot(ex, ey);
        if (elen < 1e-4) continue;
        let nx = -ey / elen;
        let ny = ex / elen;
        // Outward normal faces back toward the ray origin
        if (nx * dx + ny * dy > 0) {
          nx = -nx;
          ny = -ny;
        }
        const clampedT = Math.max(0, t);
        bestT = clampedT;
        found = {
          dist: clampedT,
          hx: ox + dx * clampedT,
          hy: oy + dy * clampedT,
          nx,
          ny,
        };
      }
    }
    return found;
  }

  private raycastSuctionSurface(
    f: InternalFighter,
    ox: number,
    oy: number,
    dx: number,
    dy: number,
    maxDist: number,
    allowDynamic: boolean,
  ): { dist: number; hx: number; hy: number; nx: number; ny: number; plat: InternalPlatform; isDynamic: boolean } | null {
    const len = Math.hypot(dx, dy);
    if (len < 1e-5) return null;
    const ndx = dx / len;
    const ndy = dy / len;
    let best: { dist: number; hx: number; hy: number; nx: number; ny: number; plat: InternalPlatform; isDynamic: boolean } | null = null;
    for (const p of this.platforms.values()) {
      if (p.broken) continue;
      if (p.kind === 'WHITE_PASS' && f.polarity === 'WHITE') continue;
      if (p.kind === 'BLACK_PASS' && f.polarity === 'BLACK') continue;
      const isDynamic =
        p.kind === 'MOVING' || p.kind === 'SEESAW' || p.kind === 'CRUSHER' || p.kind === 'TRAIN_CAR';
      if (isDynamic && !allowDynamic) continue;
      // Broadphase reject
      const maxHalf = Math.hypot(p.w, p.h) * 0.52 + maxDist;
      const px = p.body.position.x - ox;
      const py = p.body.position.y - oy;
      if (px * px + py * py > maxHalf * maxHalf) continue;
      const hit = this.raycastBodyEdges(p.body, ox, oy, ndx, ndy, best ? best.dist : maxDist);
      if (hit) {
        best = { ...hit, plat: p, isDynamic };
      }
    }
    return best;
  }

  private updateSuction(
    f: InternalFighter,
    dt: number,
    heldW: InternalWeapon | null,
    aliveFighters: InternalFighter[],
  ): void {
    const inp = f.input;
    const prev = f.prevInput;
    const rev = this.hasAnomaly('REVERSE');
    const worldGravX = this.engine.gravity.x;
    const worldGravY = this.engine.gravity.y;
    const gravScale = this.engine.gravity.scale || 0.001;

    if (f.suctionCd > 0) f.suctionCd = Math.max(0, f.suctionCd - dt);
    if (f.suctionJumpLock > 0) f.suctionJumpLock = Math.max(0, f.suctionJumpLock - dt);

    const hasSuction = Boolean(heldW && heldW.type === 'SUCTION');
    if (!hasSuction) {
      if (f.suctionActive || f.suctionConstraint || f.suctionOn) {
        this.detachSuction(f, 0);
        f.suctionOn = false;
      }
      return;
    }

    // Mode switch (R): PRECISE <-> AVERAGE
    if (inp.modeSwitch && !prev.modeSwitch) {
      f.suctionMode = f.suctionMode === 'PRECISE' ? 'AVERAGE' : 'PRECISE';
      this.emit({
        type: 'sound',
        name: 'polarity',
        volume: 0.5,
        pitch: f.suctionMode === 'PRECISE' ? 1.45 : 0.92,
      });
      this.emit({
        type: 'shock',
        x: r1(f.parts.torso.body.position.x),
        y: r1(f.parts.torso.body.position.y),
        r: 44,
        color: this.colorLevel >= 25 ? '#06B6D4' : '#111113',
      });
    }

    // Voluntary limp or stun or suction toggled off -> detach cleanly
    if (!f.suctionOn || inp.limp || f.stunTimer > 0) {
      if (f.suctionActive || f.suctionConstraint) {
        this.detachSuction(f, inp.limp || f.stunTimer > 0 ? 0.52 : 0);
      }
      return;
    }

    // Cooldown or jump-lock prevents immediate re-attach
    if (f.suctionCd > 0 || f.suctionJumpLock > 0) {
      if (f.suctionActive || f.suctionConstraint) {
        this.detachSuction(f, 0);
      }
      return;
    }

    const pelvis = f.parts.pelvis.body;
    const torso = f.parts.torso.body;
    const footL = f.parts.lowerLegL.body;
    const footR = f.parts.lowerLegR.body;
    const ox = pelvis.position.x;
    const oy = pelvis.position.y;

    const allowDynamic = this.colorLevel >= 75 || this.overcolor;
    const allowEntity = this.colorLevel >= 100 || this.overcolor;

    // 100% Awakening: maintain/expire existing entity/weapon Constraint safely
    if (f.suctionConstraint) {
      f.suctionAttachTimer -= dt;
      let targetBody = f.suctionConstraint.bodyB;
      let targetValid = false;
      if (targetBody && f.suctionAttachTimer > 0 && f.suctionTargetId) {
        const tf = this.fighters.get(f.suctionTargetId);
        if (tf && tf.alive) {
          targetValid = true;
        } else {
          const tw = this.weapons.get(f.suctionTargetId);
          if (tw && !tw.holderId) targetValid = true;
        }
      }
      if (!targetValid || !targetBody) {
        this.detachSuction(f, 0.35);
      } else {
        const dx = ox - targetBody.position.x;
        const dy = oy - targetBody.position.y;
        const len = Math.hypot(dx, dy) || 1;
        f.suctionNormalX = dx / len;
        f.suctionNormalY = dy / len;
        f.suctionGravX = -f.suctionNormalX;
        f.suctionGravY = -f.suctionNormalY;
        f.suctionActive = true;
        f.suctionTargetKind = 'ENTITY';
        f.suctionHitPoint = { x: targetBody.position.x, y: targetBody.position.y };
        f.suctionHitDist = len;
        // Apply compensating gravity toward entity target
        const customG = (this.isMidAwakened() ? 1.24 : 1.05) * gravScale;
        for (const name of BODY_PART_NAMES) {
          const b = f.parts[name].body;
          Body.applyForce(b, b.position, {
            x: b.mass * (-worldGravX * gravScale + f.suctionGravX * customG),
            y: b.mass * (-worldGravY * gravScale + f.suctionGravY * customG),
          });
        }
        if (heldW) {
          Body.applyForce(heldW.body, heldW.body.position, {
            x: heldW.body.mass * (-worldGravX * gravScale + f.suctionGravX * customG),
            y: heldW.body.mass * (-worldGravY * gravScale + f.suctionGravY * customG),
          });
        }
        return;
      }
    }

    const curNx = f.suctionNormalX;
    const curNy = f.suctionNormalY;
    const downX = -curNx;
    const downY = -curNy;
    const tanX = -curNy;
    const tanY = curNx;
    const moveSign = Math.abs(inp.moveX) > 0.12 ? Math.sign(inp.moveX) : 0;
    const fwdX = moveSign !== 0 ? tanX * moveSign : tanX * f.facing;
    const fwdY = moveSign !== 0 ? tanY * moveSign : tanY * f.facing;
    const rayDist = 82 * f.scale;
    const fwdRayDist = 76 * f.scale;

    let hitNormalX = curNx;
    let hitNormalY = curNy;
    let chosenPlat: InternalPlatform | null = null;
    let chosenIsDynamic = false;
    let chosenDist = 999;
    let chosenPoint: { x: number; y: number } | null = null;

    if (f.suctionMode === 'PRECISE') {
      // Exact contact normal: check forward wall/ceiling transition, feet, and surrounding corners
      const candidates: Array<{
        dist: number;
        score: number;
        hx: number;
        hy: number;
        nx: number;
        ny: number;
        plat: InternalPlatform;
        isDynamic: boolean;
      }> = [];

      const pushHit = (
        h: ReturnType<typeof this.raycastSuctionSurface>,
        bias: number,
      ) => {
        if (!h) return;
        candidates.push({ ...h, score: h.dist + bias });
      };

      // Foot & under-pelvis rays
      pushHit(this.raycastSuctionSurface(f, ox, oy, downX, downY, rayDist, allowDynamic), 0);
      pushHit(this.raycastSuctionSurface(f, footL.position.x, footL.position.y, downX, downY, 54 * f.scale, allowDynamic), 2);
      pushHit(this.raycastSuctionSurface(f, footR.position.x, footR.position.y, downX, downY, 54 * f.scale, allowDynamic), 2);

      // Forward rays for 90-degree inner walls & 180-degree ceilings when moving
      if (moveSign !== 0) {
        const fwdBias = -14 * f.scale;
        pushHit(this.raycastSuctionSurface(f, torso.position.x, torso.position.y, fwdX, fwdY, fwdRayDist, allowDynamic), fwdBias);
        pushHit(this.raycastSuctionSurface(f, ox, oy, fwdX, fwdY, fwdRayDist, allowDynamic), fwdBias + 2);
        // Up-forward diagonal helps climb overhang/ceiling transitions
        pushHit(this.raycastSuctionSurface(f, torso.position.x, torso.position.y, fwdX * 0.72 + curNx * 0.69, fwdY * 0.72 + curNy * 0.69, 78 * f.scale, allowDynamic), fwdBias + 4);
      }

      // Outer convex corner wrap rays (down-forward / down-back)
      pushHit(this.raycastSuctionSurface(f, ox, oy, downX * 0.72 + fwdX * 0.69, downY * 0.72 + fwdY * 0.69, 86 * f.scale, allowDynamic), 8);
      pushHit(this.raycastSuctionSurface(f, ox, oy, downX * 0.72 - fwdX * 0.69, downY * 0.72 - fwdY * 0.69, 84 * f.scale, allowDynamic), 12);

      // Overhead ceiling check when already airborne or actively sticking
      if (f.suctionActive) {
        pushHit(this.raycastSuctionSurface(f, torso.position.x, torso.position.y, curNx, curNy, 62 * f.scale, allowDynamic), 14);
        // Backward corner safety so turning around on a ledge keeps grip
        const backX = -fwdX;
        const backY = -fwdY;
        pushHit(this.raycastSuctionSurface(f, ox + downX * 14 * f.scale, oy + downY * 14 * f.scale, backX, backY, 68 * f.scale, allowDynamic), 18);
      } else {
        // World cardinal search so player can latch onto nearby wall/ceiling even mid-air
        const dirs: Array<[number, number]> = [
          [0, 1],
          [1, 0],
          [-1, 0],
          [0, -1],
        ];
        for (const [rx, ry] of dirs) {
          pushHit(this.raycastSuctionSurface(f, ox, oy, rx, ry, 72 * f.scale, allowDynamic), 6);
        }
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.score - b.score);
        const best = candidates[0];
        hitNormalX = best.nx;
        hitNormalY = best.ny;
        chosenPlat = best.plat;
        chosenIsDynamic = best.isDynamic;
        chosenDist = best.dist;
        chosenPoint = { x: best.hx, y: best.hy };
      }
    } else {
      // AVERAGE mode: weighted average of multi-angle raycasts around feet & body
      const angles = [0, 0.36, -0.36, 0.78, -0.78, 1.28, -1.28, Math.PI * 0.5, -Math.PI * 0.5, Math.PI];
      const baseAngle = Math.atan2(downY, downX);
      let sumX = 0;
      let sumY = 0;
      let closestDist = 999;

      for (const aOff of angles) {
        const ra = baseAngle + aOff;
        const rx = Math.cos(ra);
        const ry = Math.sin(ra);
        const isFoot = Math.abs(aOff) <= 0.85;
        const maxD = isFoot ? 88 * f.scale : 74 * f.scale;
        const hit = this.raycastSuctionSurface(f, ox, oy, rx, ry, maxD, allowDynamic);
        if (!hit) continue;
        const weight = Math.pow(Math.max(0.05, 1 - hit.dist / maxD), 1.35) * (isFoot ? 1.4 : 0.85);
        sumX += hit.nx * weight;
        sumY += hit.ny * weight;
        if (hit.dist < closestDist) {
          closestDist = hit.dist;
          chosenPlat = hit.plat;
          chosenIsDynamic = hit.isDynamic;
          chosenDist = hit.dist;
          chosenPoint = { x: hit.hx, y: hit.hy };
        }
      }

      // Forward ray boost when climbing walls/ceilings in AVERAGE mode
      if (moveSign !== 0) {
        const fHit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, fwdX, fwdY, fwdRayDist, allowDynamic);
        if (fHit) {
          const fw = Math.pow(Math.max(0.05, 1 - fHit.dist / fwdRayDist), 1.2) * 1.15;
          sumX += fHit.nx * fw;
          sumY += fHit.ny * fw;
          if (fHit.dist < closestDist) {
            closestDist = fHit.dist;
            chosenPlat = fHit.plat;
            chosenIsDynamic = fHit.isDynamic;
            chosenDist = fHit.dist;
            chosenPoint = { x: fHit.hx, y: fHit.hy };
          }
        }
      }

      if (chosenPlat) {
        const slen = Math.hypot(sumX, sumY);
        let targetNx = curNx;
        let targetNy = curNy;
        if (slen >= 0.08) {
          targetNx = sumX / slen;
          targetNy = sumY / slen;
        }
        // Smooth angular interpolation (no vibration across polygon seams)
        const curA = Math.atan2(curNy, curNx);
        const tgtA = Math.atan2(targetNy, targetNx);
        const diff = wrapAngle(tgtA - curA);
        const maxStep = 10.5 * dt;
        const nextA = curA + clamp(diff, -maxStep, maxStep);
        hitNormalX = Math.cos(nextA);
        hitNormalY = Math.sin(nextA);
      }
    }

    // 100% Awakening: if no terrain hit (or enemy very close), allow breakable Constraint attach
    if (!chosenPlat && allowEntity) {
      let bestTarget: { body: Matter.Body; id: string; dist: number } | null = null;
      const attachRadius = 86 * f.scale;
      for (const other of aliveFighters) {
        if (other.id === f.id) continue;
        if (this.mode === 'TEAM' && other.team === f.team) continue;
        const d = Math.hypot(other.parts.torso.body.position.x - ox, other.parts.torso.body.position.y - oy);
        if (d < attachRadius && (!bestTarget || d < bestTarget.dist)) {
          bestTarget = { body: other.parts.torso.body, id: other.id, dist: d };
        }
      }
      if (!bestTarget) {
        for (const w of this.weapons.values()) {
          if (w.holderId || w.id === heldW?.id) continue;
          const d = Math.hypot(w.body.position.x - ox, w.body.position.y - oy);
          if (d < attachRadius && (!bestTarget || d < bestTarget.dist)) {
            bestTarget = { body: w.body, id: w.id, dist: d };
          }
        }
      }
      if (bestTarget) {
        const c = Constraint.create({
          bodyA: pelvis,
          bodyB: bestTarget.body,
          length: Math.max(36, Math.min(54, bestTarget.dist)),
          stiffness: 0.24,
          damping: 0.35,
        });
        World.add(this.engine.world, c);
        f.suctionConstraint = c;
        f.suctionTargetId = bestTarget.id;
        f.suctionTargetKind = 'ENTITY';
        f.suctionAttachTimer = 2.2;
        f.suctionActive = true;
        this.emit({ type: 'sound', name: 'grab', volume: 0.45, pitch: 1.35 });
        return;
      }
    }

    if (!chosenPlat) {
      if (f.suctionActive) {
        // Left attachable surface -> return cleanly to world gravity
        f.suctionActive = false;
        f.suctionTargetKind = 'NONE';
        f.suctionTargetId = null;
        f.suctionTargetLast = null;
        f.suctionHitPoint = null;
        f.suctionHitDist = 999;
        f.suctionNormalX = 0;
        f.suctionNormalY = rev ? 1 : -1;
        f.suctionGravX = 0;
        f.suctionGravY = rev ? -1 : 1;
      }
      return;
    }

    // Attach / update normal & gravity
    const wasActive = f.suctionActive;
    f.suctionActive = true;
    f.suctionNormalX = hitNormalX;
    f.suctionNormalY = hitNormalY;
    f.suctionGravX = -hitNormalX;
    f.suctionGravY = -hitNormalY;
    f.suctionHitDist = chosenDist;
    f.suctionHitPoint = chosenPoint;
    f.suctionTargetKind = chosenIsDynamic ? 'DYNAMIC' : 'STATIC';

    // Carry rider cleanly with moving / rotating platforms (75%+ awakening)
    if (chosenIsDynamic) {
      const px = chosenPlat.body.position.x;
      const py = chosenPlat.body.position.y;
      const pa = chosenPlat.body.angle;
      if (f.suctionTargetId === chosenPlat.id && f.suctionTargetLast) {
        const dpX = px - f.suctionTargetLast.x;
        const dpY = py - f.suctionTargetLast.y;
        const dA = wrapAngle(pa - f.suctionTargetLast.a);
        if (Math.abs(dpX) < 40 && Math.abs(dpY) < 40 && Math.abs(dA) < 0.35) {
          for (const name of BODY_PART_NAMES) {
            const b = f.parts[name].body;
            const rx = b.position.x - px;
            const ry = b.position.y - py;
            const rotDx = -ry * dA;
            const rotDy = rx * dA;
            Body.setPosition(b, {
              x: b.position.x + dpX + rotDx,
              y: b.position.y + dpY + rotDy,
            });
          }
          if (heldW) {
            const rx = heldW.body.position.x - px;
            const ry = heldW.body.position.y - py;
            Body.setPosition(heldW.body, {
              x: heldW.body.position.x + dpX - ry * dA,
              y: heldW.body.position.y + dpY + rx * dA,
            });
          }
        }
      }
      f.suctionTargetId = chosenPlat.id;
      f.suctionTargetLast = { x: px, y: py, a: pa };
    } else {
      f.suctionTargetId = chosenPlat.id;
      f.suctionTargetLast = null;
    }

    if (!wasActive && this.colorLevel >= 25) {
      this.emit({
        type: 'ink',
        x: r1(chosenPoint ? chosenPoint.x : ox),
        y: r1(chosenPoint ? chosenPoint.y : oy),
        vx: r1(hitNormalX * 3),
        vy: r1(hitNormalY * 3),
        color: '#06B6D4',
        count: 6,
        forceColor: true,
        size: 4,
      });
    }

    // Apply per-player individual gravity to ALL 11 ragdoll bodies + held weapon!
    // World gravity (this.engine.gravity) is NEVER modified.
    const customG = (this.isMidAwakened() ? 1.24 : 1.05) * gravScale;
    const fxFactor = -worldGravX * gravScale + f.suctionGravX * customG;
    const fyFactor = -worldGravY * gravScale + f.suctionGravY * customG;
    for (const name of BODY_PART_NAMES) {
      const b = f.parts[name].body;
      Body.applyForce(b, b.position, {
        x: b.mass * fxFactor,
        y: b.mass * fyFactor,
      });
    }
    if (heldW) {
      Body.applyForce(heldW.body, heldW.body.position, {
        x: heldW.body.mass * fxFactor,
        y: heldW.body.mass * fyFactor,
      });
    }
  }

  private updateFighterControl(f: InternalFighter, dt: number, aliveFighters: InternalFighter[]): void {
    const inp = f.input;
    const prev = f.prevInput;
    const rev = this.hasAnomaly('REVERSE');
    const noGrav = this.hasAnomaly('NO_GRAVITY');
    const noBones = this.hasAnomaly('NO_BONES');
    const oneLeg = this.hasAnomaly('ONE_LEG');
    const ice = this.hasAnomaly('ICE_WORLD');
    const upDir = rev ? 1 : -1;

    // Timers
    if (f.polarityCd > 0) f.polarityCd = Math.max(0, f.polarityCd - dt);
    if (f.stunTimer > 0) f.stunTimer = Math.max(0, f.stunTimer - dt);
    if (f.recoverTimer > 0) f.recoverTimer = Math.max(0, f.recoverTimer - dt);
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.pickupLockTimer > 0) f.pickupLockTimer = Math.max(0, f.pickupLockTimer - dt);
    if (f.abilityCd > 0) f.abilityCd = Math.max(0, f.abilityCd - dt);
    if (this.mode === 'TRAINING' && this.labSettings.cooldownsDisabled) f.abilityCd = 0;
    if (f.portalCd > 0) f.portalCd = Math.max(0, f.portalCd - dt);
    if (f.gravWaveTimer > 0) f.gravWaveTimer = Math.max(0, f.gravWaveTimer - dt);
    if (f.statueTimer > 0) f.statueTimer = Math.max(0, f.statueTimer - dt);
    if (f.propellerTimer > 0) f.propellerTimer = Math.max(0, f.propellerTimer - dt);
    if (f.stretchTimer > 0) {
      f.stretchTimer = Math.max(0, f.stretchTimer - dt);
      if (f.stretchTimer === 0) {
        f.stretchTargetId = null;
        f.stretchDist = 0;
      }
    }
    f.statuses = StatusEffectManager.tickList(f.statuses, dt);
    f.glued = this.tethers.some((t) => t.isGlueBond && (t.ownerId === f.id || t.targetFighterId === f.id));
    f.puppetActive = this.tethers.some((t) => t.kind === 'PUPPET' && t.targetFighterId === f.id);

    // Keep clone delayed mimic queue updated
    if (this.clones.some((c) => c.ownerId === f.id && c.delayedMimic)) {
      f.mimicQueue.push({ moveX: inp.moveX, jump: inp.jump, aimAngle: inp.aimAngle, facing: f.facing });
      if (f.mimicQueue.length > 36) f.mimicQueue.shift();
    } else if (f.mimicQueue.length > 0) {
      f.mimicQueue = [];
    }

    // Time freeze handling (CLOCK)
    if (f.frozenTimer > 0) {
      f.frozenTimer = Math.max(0, f.frozenTimer - dt);
      for (const pn of BODY_PART_NAMES) {
        Body.setVelocity(f.parts[pn].body, { x: 0, y: 0 });
        Body.setAngularVelocity(f.parts[pn].body, 0);
      }
      if (f.frozenTimer === 0) {
        const vx = f.storedFreezeVel.x + f.storedFreezeImpulse.x;
        const vy = f.storedFreezeVel.y + f.storedFreezeImpulse.y;
        this.applyImpulseToFighter(f, vx, vy);
        Body.setAngularVelocity(f.parts.torso.body, clamp(f.storedFreezeAng, -MAX_ANG_VEL, MAX_ANG_VEL));
        f.storedFreezeImpulse = { x: 0, y: 0 };
        f.storedFreezeVel = { x: 0, y: 0 };
        f.storedFreezeAng = 0;
      }
      return;
    }

    // REMOTE inversion effect on controls (temporary, cleanly restored)
    const remoteInv = StatusEffectManager.has(f.statuses, 'REMOTE_INVERT');
    const remoteJumpInv = StatusEffectManager.has(f.statuses, 'REMOTE_JUMP');
    const effMoveX = remoteInv ? -inp.moveX : inp.moveX;
    const effJump = remoteJumpInv ? false : inp.jump;
    if (remoteJumpInv && inp.jump && !prev.jump && f.grounded) {
      this.applyImpulseToFighter(f, 0, 10 * (rev ? -1 : 1));
    }
    if (f.abilityActiveTimer > 0) {
      f.abilityActiveTimer = Math.max(0, f.abilityActiveTimer - dt);
      if (f.abilityActiveTimer === 0) {
        if (f.abilityActiveKind === 'VACUUM' && this.isAwakened()) {
          // Spit blast at end of awakened vacuum!
          const pos = f.parts.lowerArmR.body.position;
          this.applyRadialBlast(
            pos.x + Math.cos(inp.aimAngle) * 70,
            pos.y + Math.sin(inp.aimAngle) * 70,
            190,
            15,
            f.id,
            '#4F46E5',
            false,
          );
          this.emit({ type: 'shock', x: r1(pos.x), y: r1(pos.y), r: 120, color: '#4F46E5' });
        }
        f.abilityActiveKind = null;
        if (f.heldWeaponId) {
          const w = this.weapons.get(f.heldWeaponId);
          if (w) w.active = false;
        }
      }
    }
    if (f.sittingTimer > 0) {
      f.sittingTimer = Math.max(0, f.sittingTimer - dt);
      if (f.sittingTimer === 0 && this.isAwakened()) {
        // Chair awakened shock slam on standing up!
        this.applyRadialBlast(f.parts.pelvis.body.position.x, f.parts.pelvis.body.position.y, 140, 12, f.id, '#6C584C', false);
        this.emit({ type: 'shock', x: r1(f.parts.pelvis.body.position.x), y: r1(f.parts.pelvis.body.position.y), r: 95, color: '#6C584C' });
      }
    }
    if (f.shieldTimer > 0) f.shieldTimer = Math.max(0, f.shieldTimer - dt);
    if (f.mirrorTimer > 0) f.mirrorTimer = Math.max(0, f.mirrorTimer - dt);
    if (f.leftSwingCd > 0) f.leftSwingCd = Math.max(0, f.leftSwingCd - dt);
    if (f.rightSwingCd > 0) f.rightSwingCd = Math.max(0, f.rightSwingCd - dt);
    if (f.leftAttackBuffer > 0) f.leftAttackBuffer = Math.max(0, f.leftAttackBuffer - dt);
    if (f.rightAttackBuffer > 0) f.rightAttackBuffer = Math.max(0, f.rightAttackBuffer - dt);
    if (f.jumpCd > 0) f.jumpCd = Math.max(0, f.jumpCd - dt);
    if (f.attackLiftResetLock > 0) f.attackLiftResetLock = Math.max(0, f.attackLiftResetLock - dt);
    if (Math.abs(f.squash) > 0.004) f.squash *= 0.82;
    else f.squash = 0;

    // Scheduled multi-bursts (Rocket awakened & Boxing awakened)
    if (f.rocketBurstsLeft > 0) {
      f.rocketBurstTimer -= dt;
      if (f.rocketBurstTimer <= 0) {
        f.rocketBurstsLeft -= 1;
        f.rocketBurstTimer = 0.24;
        const ang = inp.aimAngle;
        this.applyImpulseToFighter(f, Math.cos(ang) * 20, Math.sin(ang) * 20);
        this.emit({ type: 'ink', x: r1(f.parts.pelvis.body.position.x), y: r1(f.parts.pelvis.body.position.y), vx: -Math.cos(ang) * 10, vy: -Math.sin(ang) * 10, color: '#E6491E', count: 12 });
        this.emit({ type: 'sound', name: 'rocket', volume: 0.7 });
      }
    }
    if (f.boxingBurstsLeft > 0) {
      f.boxingBurstTimer -= dt;
      if (f.boxingBurstTimer <= 0) {
        f.boxingBurstsLeft -= 1;
        f.boxingBurstTimer = 0.13;
        const hand = f.boxingBurstsLeft % 2 === 0 ? f.parts.lowerArmR.body : f.parts.lowerArmL.body;
        const ang = inp.aimAngle;
        this.addVelocityImpulse(hand, Math.cos(ang) * 24, Math.sin(ang) * 24);
        this.addVelocityImpulse(f.parts.torso.body, Math.cos(ang) * 5.5, Math.sin(ang) * 2);
        this.emit({ type: 'sound', name: 'punch', volume: 0.65, pitch: 1.15 });
      }
    }

    // Wind force on Train
    if (this.windX !== 0) {
      const windMul = f.umbrellaOpen ? 2.4 : f.polarity === 'BLACK' ? 0.65 : 1.0;
      Body.applyForce(f.parts.torso.body, f.parts.torso.body.position, { x: this.windX * windMul, y: 0 });
    }

    // Grounded check
    const footL = f.parts.lowerLegL.body;
    const footR = f.parts.lowerLegR.body;
    const pelvis = f.parts.pelvis.body;
    const torso = f.parts.torso.body;
    const head = f.parts.head.body;
    const platL = this.isPointNearFloor(footL.position.x, footL.position.y - upDir * 10 * f.scale, f);
    const platR = this.isPointNearFloor(footR.position.x, footR.position.y - upDir * 10 * f.scale, f);
    const groundPlat = platL ?? platR ?? this.isPointNearFloor(pelvis.position.x, pelvis.position.y - upDir * 24 * f.scale, f);
    f.grounded = Boolean(groundPlat);
    if (f.grounded) {
      f.groundTimer = 0.14;
      f.airJumpsLeft = f.polarity === 'WHITE' ? 1 : 0;
      if (f.attackLiftResetLock <= 0) {
        f.whiteAttackLiftsLeft = f.polarity === 'WHITE' ? 2 : 0;
      }
    } else {
      f.groundTimer = Math.max(0, f.groundTimer - dt);
    }

    if (effJump && !prev.jump) f.jumpBuffer = 0.13;
    else f.jumpBuffer = Math.max(0, f.jumpBuffer - dt);

    // Conveyor belt push
    if (groundPlat && groundPlat.kind === 'CONVEYOR' && groundPlat.conveyorSpeed !== 0) {
      this.addVelocityImpulse(pelvis, groundPlat.conveyorSpeed * 0.28, 0);
      this.addVelocityImpulse(footL, groundPlat.conveyorSpeed * 0.35, 0);
      this.addVelocityImpulse(footR, groundPlat.conveyorSpeed * 0.35, 0);
    }

    // Rolling ink trail on ground
    const torsoSpeed = Math.hypot(torso.velocity.x, torso.velocity.y);
    if (groundPlat && torsoSpeed > 7.5) {
      f.inkTrailTimer -= dt;
      if (f.inkTrailTimer <= 0) {
        f.inkTrailTimer = 0.08;
        this.emitSplat(groundPlat, pelvis.position.x, pelvis.position.y + 18 * f.scale, clamp(torsoSpeed * 0.75, 5, 13), f.color);
      }
    }

    f.fallingFast = !f.grounded && torso.velocity.y * -upDir > 9.5;
    if (Math.cos(inp.aimAngle) >= 0) f.facing = 1;
    else f.facing = -1;

    // Polarity flip (E)
    if (inp.polarityFlip && !prev.polarityFlip && f.polarityCd <= 0 && f.stunTimer <= 0) {
      f.polarity = f.polarity === 'BLACK' ? 'WHITE' : 'BLACK';
      f.polarityCd = POLARITY_COOLDOWN_MS / 1000;
      f.airJumpsLeft = f.polarity === 'WHITE' ? 1 : 0;
      f.whiteAttackLiftsLeft = f.polarity === 'WHITE' ? 2 : 0;
      f.attackLiftResetLock = 0;
      this.applyPolarityPhysics(f);
      f.squash = 0.2;
      this.emit({ type: 'flip', x: r1(torso.position.x), y: r1(torso.position.y), polarity: f.polarity });
      this.emit({ type: 'sound', name: 'polarity', volume: 0.6 });
    }

    // Weapon passive effects (Balloon float, Umbrella glide)
    const heldW = f.heldWeaponId ? this.weapons.get(f.heldWeaponId) ?? null : null;
    const heldDef = heldW ? WEAPONS_BY_ID[heldW.type] : WEAPONS_BY_ID.EMPTY_HAND;
    if (heldW && heldW.type === 'BALLOON') {
      const lift = (this.isAwakened() ? -0.0018 : -0.00115) * (rev ? -1 : 1);
      Body.applyForce(heldW.body, heldW.body.position, { x: 0, y: lift });
      Body.applyForce(torso, torso.position, { x: 0, y: lift * 0.9 });
    }
    if (heldW && heldW.type === 'UMBRELLA') {
      const shouldOpen = (!f.grounded && torso.velocity.y * -upDir > 1.8 && !inp.limp) || f.abilityActiveKind === 'UMBRELLA';
      f.umbrellaOpen = shouldOpen;
      heldW.open = shouldOpen;
      if (shouldOpen && !f.grounded && torso.velocity.y * -upDir > 2.2) {
        Body.setVelocity(torso, { x: torso.velocity.x, y: torso.velocity.y * 0.86 });
        Body.setVelocity(pelvis, { x: pelvis.velocity.x, y: pelvis.velocity.y * 0.86 });
      }
    } else {
      f.umbrellaOpen = false;
    }

    // Continuous active weapon abilities (Fan, Vacuum, Magnet)
    if (f.abilityActiveTimer > 0 && f.abilityActiveKind) {
      this.tickActiveAbility(f, f.abilityActiveKind, dt, aliveFighters);
    }

    // Pickup / drop-throw weapon (F)
    if (inp.interact && !prev.interact && f.stunTimer <= 0 && !inp.limp) {
      if (f.heldWeaponId) {
        const throwSpeed = heldW?.type === 'STONE' && !heldW.heavy ? 21 : 16;
        this.dropWeapon(f, throwSpeed);
      } else if (f.pickupLockTimer <= 0) {
        let best: InternalWeapon | null = null;
        let bestDist = 108 * f.scale;
        for (const w of this.weapons.values()) {
          if (w.holderId) continue;
          const d = Math.hypot(w.body.position.x - torso.position.x, w.body.position.y - torso.position.y);
          if (d < bestDist) {
            bestDist = d;
            best = w;
          }
        }
        if (best) {
          this.equipWeapon(f, best);
          this.emit({ type: 'sound', name: 'pickup', volume: 0.6 });
        }
      }
    }

    // Weapon ability trigger (Q)
    if (inp.ability && !prev.ability && f.abilityCd <= 0 && f.stunTimer <= 0 && !inp.limp) {
      this.triggerWeaponAbility(f, heldW, aliveFighters);
    }

    // Handle R modeSwitch for v1.1 physics weapons
    if (inp.modeSwitch && !prev.modeSwitch && heldW && f.stunTimer <= 0 && !inp.limp) {
      this.handleV11ModeSwitch(f, heldW);
    }

    // Update SUCTION individual-gravity & surface attachment system
    this.updateSuction(f, dt, heldW, aliveFighters);
    if (f.suctionActive) {
      f.grounded = true;
      f.groundTimer = 0.14;
    }

    // Apply unified v1.1 Physics Modifiers (Priority Gravity, Mass, Friction, Restitution, Propeller, Wheel, Stretch, Statue)
    this.applyV11FighterModifiers(f, dt, heldW, aliveFighters, effMoveX);

    // Celebration dance for round winner!
    const isWinnerDancing = this.phase === 'ROUND_END' && this.lastWinnerIds.has(f.id);
    if (isWinnerDancing) {
      const dance = Math.sin(this.elapsedMs * 0.014);
      const baseAngle = rev ? Math.PI : 0;
      this.steerAngle(torso, baseAngle + dance * 0.25, 0.28);
      this.steerAngle(pelvis, baseAngle - dance * 0.15, 0.28);
      this.steerAngle(head, baseAngle + dance * 0.35, 0.26);
      this.steerAngle(f.parts.upperArmL.body, -2.5 + dance * 0.4, 0.35);
      this.steerAngle(f.parts.upperArmR.body, 2.5 - dance * 0.4, 0.35);
      if (f.grounded && Math.sin(this.elapsedMs * 0.01) > 0.85 && f.jumpCd <= 0) {
        this.applyImpulseToFighter(f, dance * 2, upDir * 9.5);
        f.jumpCd = 0.45;
      }
      return;
    }

    // Active Ragdoll posture control vs Stunned/Limp
    if (f.stunTimer > 0 || inp.limp) {
      if (inp.limp) this.releaseGrabs(f, false);
      // Falling flail when falling fast while airborne
      if (f.fallingFast) {
        const flail = Math.sin(this.elapsedMs * 0.028 + f.slot);
        Body.setAngularVelocity(f.parts.upperArmL.body, flail * 0.45);
        Body.setAngularVelocity(f.parts.upperArmR.body, -flail * 0.45);
      }
      return;
    }

    const suctionMid = f.suctionActive && this.isMidAwakened();
    const jointProf = JointModifier.resolve({
      bonelessMode: heldW?.type === 'BONELESS' ? f.bonelessMode : 'SOFT',
      statueActive: f.statueTimer > 0,
      wheelOn: f.wheelOn,
      noBones,
      has75: ColorAwakeningManager.has75(this.colorLevel, this.overcolor),
    });
    if (f.statueTimer > 0) {
      // Frozen stone pose — zero posture torque & damped velocity (not invincible)
      for (const pn of BODY_PART_NAMES) {
        const b = f.parts[pn].body;
        Body.setAngularVelocity(b, b.angularVelocity * 0.45);
      }
      return;
    }
    const postureMul = noBones
      ? 0.28
      : f.sittingTimer > 0
        ? 1.55
        : f.suctionActive
          ? 1.25
          : heldW?.type === 'BONELESS' || f.wheelOn
            ? jointProf.postureMul
            : 1.0;
    const weightSlow = 1 - (heldW ? (heldW.type === 'STONE' && heldW.heavy ? 0.45 : heldDef.weight * 0.34) : 0);
    const massSpeedMul = f.massScale > 1.5 ? 0.72 : f.massScale < 0.5 ? 1.18 : 1.0;
    const polSpeed = (f.polarity === 'WHITE' ? 1.18 : 0.88) * massSpeedMul;
    const polJump = (f.polarity === 'WHITE' ? 1.14 : 0.92) * (f.massScale > 1.8 ? 0.65 : f.massScale < 0.5 ? 1.32 : 1.0);
    const sitMul = f.sittingTimer > 0 ? 0.15 : 1.0;
    const suctionSpeedMul = suctionMid ? 1.14 : 1.0;

    // Local surface frame: up = (upX, upY), right-hand tangent = (tanX, tanY)
    const upX = f.suctionActive ? f.suctionNormalX : f.gravActive ? -f.gravDirX : 0;
    const upY = f.suctionActive ? f.suctionNormalY : f.gravActive ? -f.gravDirY : upDir;
    const tanX = f.suctionActive || f.gravActive ? -upY : 1;
    const tanY = f.suctionActive || f.gravActive ? upX : 0;

    const baseUpright = f.suctionActive || f.gravActive
      ? Math.atan2(upY, upX) + Math.PI / 2
      : rev
        ? Math.PI
        : 0;
    const lean = clamp(effMoveX * 0.22, -0.25, 0.25) * (f.suctionActive ? 1 : rev ? -1 : 1);

    this.steerAngle(pelvis, baseUpright + lean * 0.5, 0.28 * postureMul, 0.72);
    this.steerAngle(torso, baseUpright + lean, 0.3 * postureMul, 0.7);
    this.steerAngle(head, baseUpright + lean * 0.4, 0.26 * postureMul, 0.72);

    // Gentle standing buoyancy along surface normal so ragdoll stays crisp & upright on floor/walls/ceilings
    if (f.suctionActive && f.suctionHitPoint && f.suctionTargetKind !== 'ENTITY' && !noBones) {
      const desiredDist = 42 * f.scale;
      const curDist =
        (pelvis.position.x - f.suctionHitPoint.x) * upX +
        (pelvis.position.y - f.suctionHitPoint.y) * upY;
      const errN = desiredDist - curDist;
      if (Math.abs(errN) < 46 * f.scale) {
        const lift = clamp(errN * 0.18, -3.8, 3.8);
        this.addVelocityImpulse(pelvis, upX * lift, upY * lift);
        this.addVelocityImpulse(torso, upX * lift * 0.9, upY * lift * 0.9);
        this.addVelocityImpulse(head, upX * lift * 0.75, upY * lift * 0.75);
      }
      // Subtle inward suction hug keeps feet planted on curved/vertical walls & ceilings
      const hug = suctionMid ? 0.48 : 0.3;
      this.addVelocityImpulse(footL, -upX * hug, -upY * hug);
      this.addVelocityImpulse(footR, -upX * hug, -upY * hug);
    } else if (f.grounded && !noGrav && !noBones && groundPlat) {
      const desiredOffset = (f.sittingTimer > 0 ? 22 : 42) * f.scale;
      const surfaceY = groundPlat.body.position.y + upDir * (groundPlat.h * 0.5);
      const targetPelvisY = surfaceY + upDir * desiredOffset;
      const errY = targetPelvisY - pelvis.position.y;
      if (Math.abs(errY) < 42 * f.scale && errY * upDir > -6) {
        const lift = clamp(errY * 0.18, -3.6, 3.6);
        this.addVelocityImpulse(pelvis, 0, lift);
        this.addVelocityImpulse(torso, 0, lift * 0.9);
        this.addVelocityImpulse(head, 0, lift * 0.75);
      }
    }

    // Movement along surface tangent (equals world X on normal floor; climbs walls & ceilings when SUCTION active!)
    const maxRun = 8.3 * weightSlow * polSpeed * sitMul * suctionSpeedMul * (oneLeg ? 0.72 : 1.0);
    const accel = (f.grounded ? (ice && !f.suctionActive ? 0.25 : 1.55) : 0.78) * weightSlow * polSpeed * sitMul * suctionSpeedMul;
    if (f.suctionActive) {
      const tVel = torso.velocity.x * tanX + torso.velocity.y * tanY;
      const pVelT = pelvis.velocity.x * tanX + pelvis.velocity.y * tanY;
      if (Math.abs(effMoveX) > 0.08) {
        const targetVt = effMoveX * maxRun;
        const dvt = clamp(targetVt - tVel, -accel, accel);
        this.addVelocityImpulse(torso, tanX * dvt, tanY * dvt);
        this.addVelocityImpulse(pelvis, tanX * dvt * 1.05, tanY * dvt * 1.05);
        this.addVelocityImpulse(head, tanX * dvt * 0.75, tanY * dvt * 0.75);
        f.walkPhase += dt * (10.5 + Math.abs(tVel) * 0.9) * Math.sign(effMoveX);
      } else {
        // Strong tangent grip when idle on walls/ceilings so fighter never slides off
        const tNormal = torso.velocity.x * upX + torso.velocity.y * upY;
        const pNormal = pelvis.velocity.x * upX + pelvis.velocity.y * upY;
        Body.setVelocity(torso, {
          x: tanX * tVel * 0.7 + upX * tNormal,
          y: tanY * tVel * 0.7 + upY * tNormal,
        });
        Body.setVelocity(pelvis, {
          x: tanX * pVelT * 0.68 + upX * pNormal,
          y: tanY * pVelT * 0.68 + upY * pNormal,
        });
      }
    } else if (Math.abs(effMoveX) > 0.08) {
      const targetVx = effMoveX * maxRun;
      const dvx = clamp(targetVx - torso.velocity.x, -accel, accel);
      this.addVelocityImpulse(torso, dvx, 0);
      this.addVelocityImpulse(pelvis, dvx * 1.05, 0);
      f.walkPhase += dt * (10.5 + Math.abs(torso.velocity.x) * 0.9) * Math.sign(effMoveX);
    } else if (f.grounded && !ice && !f.iceSlideMode) {
      Body.setVelocity(torso, { x: torso.velocity.x * 0.74, y: torso.velocity.y });
      Body.setVelocity(pelvis, { x: pelvis.velocity.x * 0.72, y: pelvis.velocity.y });
    }

    // Leg animation (walking gait or falling flail)
    if (f.fallingFast && !f.suctionActive) {
      const flail = Math.sin(this.elapsedMs * 0.025 + f.slot);
      this.steerAngle(f.parts.upperLegL.body, baseUpright + flail * 0.9, 0.22);
      this.steerAngle(f.parts.upperLegR.body, baseUpright - flail * 0.9, 0.22);
    } else if (f.sittingTimer > 0) {
      this.steerAngle(f.parts.upperLegL.body, baseUpright + f.facing * 1.35, 0.3);
      this.steerAngle(f.parts.lowerLegL.body, baseUpright, 0.3);
      this.steerAngle(f.parts.upperLegR.body, baseUpright + f.facing * 1.25, 0.3);
      this.steerAngle(f.parts.lowerLegR.body, baseUpright, 0.3);
    } else if (Math.abs(inp.moveX) > 0.12 && f.grounded) {
      const s = Math.sin(f.walkPhase);
      const c = Math.cos(f.walkPhase);
      this.steerAngle(f.parts.upperLegL.body, baseUpright + s * 0.65, 0.28 * postureMul);
      this.steerAngle(f.parts.lowerLegL.body, baseUpright + Math.max(0, -c) * 0.65, 0.24 * postureMul);
      if (!oneLeg) {
        this.steerAngle(f.parts.upperLegR.body, baseUpright - s * 0.65, 0.28 * postureMul);
        this.steerAngle(f.parts.lowerLegR.body, baseUpright + Math.max(0, c) * 0.65, 0.24 * postureMul);
      } else {
        this.steerAngle(f.parts.upperLegR.body, baseUpright + 1.1, 0.25);
        this.steerAngle(f.parts.lowerLegR.body, baseUpright - 1.2, 0.25);
      }
    } else {
      this.steerAngle(f.parts.upperLegL.body, baseUpright - 0.12, 0.2 * postureMul);
      this.steerAngle(f.parts.lowerLegL.body, baseUpright - 0.04, 0.2 * postureMul);
      if (!oneLeg) {
        this.steerAngle(f.parts.upperLegR.body, baseUpright + 0.12, 0.2 * postureMul);
        this.steerAngle(f.parts.lowerLegR.body, baseUpright + 0.04, 0.2 * postureMul);
      } else {
        this.steerAngle(f.parts.upperLegR.body, baseUpright + 1.2, 0.25);
      }
    }

    // Jump (1 jump in BLACK, up to 2 jumps in WHITE with crisp air jump; SUCTION jumps along surface normal)
    const canGroundJump = f.groundTimer > 0 || noGrav;
    const canAirJump = !canGroundJump && !f.suctionActive && f.polarity === 'WHITE' && f.airJumpsLeft > 0;
    if (f.jumpBuffer > 0 && f.jumpCd <= 0 && (canGroundJump || canAirJump)) {
      const jumpPower = (noGrav ? 7.8 : canAirJump ? 13.0 : 13.8) * polJump * (0.78 + weightSlow * 0.22);
      if (f.suctionActive) {
        const jx = upX * jumpPower + tanX * inp.moveX * 1.4;
        const jy = upY * jumpPower + tanY * inp.moveX * 1.4;
        for (const name of BODY_PART_NAMES) {
          const b = f.parts[name].body;
          const mult = name === 'torso' || name === 'pelvis' ? 1.0 : 0.86;
          Body.setVelocity(b, {
            x: b.velocity.x * 0.45 + jx * mult,
            y: b.velocity.y * 0.45 + jy * mult,
          });
        }
        this.detachSuction(f, 0);
        f.suctionJumpLock = 0.24;
        if (f.polarity === 'WHITE') f.airJumpsLeft = 1;
      } else {
        const jumpY = noGrav ? Math.sin(inp.aimAngle) * jumpPower : upDir * jumpPower;
        for (const name of BODY_PART_NAMES) {
          const b = f.parts[name].body;
          Body.setVelocity(b, {
            x: b.velocity.x + (noGrav ? Math.cos(inp.aimAngle) * 3 : inp.moveX * (canAirJump ? 2.2 : 1.4)),
            y: jumpY * (name === 'torso' || name === 'pelvis' ? 1.0 : 0.85),
          });
        }
        if (canAirJump) {
          f.airJumpsLeft = 0;
          this.emit({
            type: 'shock',
            x: r1(pelvis.position.x),
            y: r1(pelvis.position.y + 18 * f.scale * -upDir),
            r: 34,
            color: this.colorLevel >= 25 ? '#FFFFFF' : '#111113',
          });
        }
      }
      f.jumpBuffer = 0;
      f.groundTimer = 0;
      f.jumpCd = noGrav ? 0.35 : canAirJump ? 0.18 : 0.22;
      f.sittingTimer = 0;
      f.squash = canAirJump ? 0.28 : 0.22;
      this.emit({ type: 'sound', name: 'fall', volume: canAirJump ? 0.32 : 0.25, pitch: canAirJump ? 2.05 : 1.65 });
    }

    // Arms steering toward aim & melee punch / grab (tight responsive aim tracking)
    const armAim = inp.aimAngle - Math.PI / 2;
    this.steerAngle(f.parts.upperArmL.body, armAim - f.facing * 0.18, 0.3);
    this.steerAngle(f.parts.lowerArmL.body, armAim, 0.32);
    this.steerAngle(f.parts.upperArmR.body, armAim + f.facing * 0.12, 0.36);
    this.steerAngle(f.parts.lowerArmR.body, armAim, 0.4);

    // Orient held weapon crisply toward aim
    if (heldW) {
      const targetWAngle = heldW.type === 'UMBRELLA' && f.umbrellaOpen ? -Math.PI / 2 : inp.aimAngle;
      this.steerAngle(heldW.body, targetWAngle, heldW.type === 'HAMMER' ? 0.3 : 0.46, 0.6);
    }

    // Buffer rapid attack inputs (0.14s) so pressing just before cooldown ends feels instantaneous
    if (inp.leftAction && !prev.leftAction) f.leftAttackBuffer = 0.14;
    if (inp.rightAction && !prev.rightAction) f.rightAttackBuffer = 0.14;

    // Left hand punch / grab
    if (inp.leftAction) {
      if (f.leftAttackBuffer > 0 && f.leftSwingCd <= 0) {
        f.leftAttackBuffer = 0;
        this.performArmSwing(f, 'L');
      }
      if (!f.grabL) {
        this.tryGrab(f, 'L', aliveFighters);
      }
    } else if (f.grabL) {
      this.releaseGrabSide(f, 'L', true);
    }

    // Right hand punch / grab (swings weapon if holding one!)
    if (inp.rightAction) {
      if (f.rightAttackBuffer > 0 && f.rightSwingCd <= 0) {
        f.rightAttackBuffer = 0;
        this.performArmSwing(f, 'R');
      }
      if (!f.grabR && !heldW) {
        this.tryGrab(f, 'R', aliveFighters);
      }
    } else if (f.grabR) {
      this.releaseGrabSide(f, 'R', true);
    }

    // Limit grab duration to prevent infinite locking (max 2.6s)
    if (f.grabL) {
      f.grabL.timer -= dt;
      if (f.grabL.timer <= 0) this.releaseGrabSide(f, 'L', false);
    }
    if (f.grabR) {
      f.grabR.timer -= dt;
      if (f.grabR.timer <= 0) this.releaseGrabSide(f, 'R', false);
    }
  }

  private performArmSwing(f: InternalFighter, side: 'L' | 'R'): void {
    const hand = side === 'L' ? f.parts.lowerArmL.body : f.parts.lowerArmR.body;
    const heldW = side === 'R' && f.heldWeaponId ? this.weapons.get(f.heldWeaponId) ?? null : null;
    const ang = f.input.aimAngle;
    const cx = Math.cos(ang);
    const sy = Math.sin(ang);
    const isEmpty = !heldW;
    const power = isEmpty ? 22.5 : heldW.type === 'HAMMER' ? 25 : heldW.type === 'BOXING' ? 26 : 21;
    const upY = this.hasAnomaly('REVERSE') ? 1 : -1;
    const aimingAgainstGrav = sy * upY > 0;
    const canWhiteAttackLift =
      f.polarity === 'WHITE' &&
      !f.suctionActive &&
      aimingAgainstGrav &&
      sy * upY > 0.35 &&
      f.whiteAttackLiftsLeft > 0;

    const counterParts = [
      f.parts.torso.body,
      f.parts.pelvis.body,
      f.parts.upperLegL.body,
      f.parts.lowerLegL.body,
      f.parts.upperLegR.body,
      f.parts.lowerLegR.body,
    ];
    const counterMass = counterParts.reduce((acc, b) => acc + b.mass, 0) || 1;
    const totalSwingMass = hand.mass + (heldW ? heldW.body.mass : 0);
    // Prevent heavy weapons (e.g. HAMMER/STATUE) or light WHITE polarity bodies from whipping the fighter skyward
    const upSwingScale = aimingAgainstGrav
      ? clamp((counterMass * 0.72) / Math.max(0.5, totalSwingMass), 0.18, 0.78)
      : 1.0;

    const handPrevVy = hand.velocity.y;
    this.addVelocityImpulse(hand, cx * power, sy * power * upSwingScale);
    let phantomLiftMomentum = Math.max(0, (hand.velocity.y - handPrevVy) * upY) * hand.mass;

    // Horizontal micro-lunge only (never add vertical lift lunge on swing)
    const baseLunge = isEmpty ? 2.6 : heldW.type === 'HAMMER' ? 2.2 : 2.9;
    const lungeX = f.grounded ? baseLunge : baseLunge * 0.55;
    this.addVelocityImpulse(f.parts.torso.body, cx * lungeX, 0);

    if (heldW) {
      const def = WEAPONS_BY_ID[heldW.type];
      const wPrevVy = heldW.body.velocity.y;
      const hammerDownBias = heldW.type === 'HAMMER' && !aimingAgainstGrav ? 6 : 0;
      const wPowerY = sy * power * 1.18 * upSwingScale + hammerDownBias;
      this.addVelocityImpulse(heldW.body, cx * power * 1.18, wPowerY);
      phantomLiftMomentum += Math.max(0, (heldW.body.velocity.y - wPrevVy) * upY) * heldW.body.mass;
      Body.setAngularVelocity(heldW.body, clamp((cx >= 0 ? 1 : -1) * 0.52, -MAX_ANG_VEL, MAX_ANG_VEL));
      // Slight recoil on user torso (suppress upward recoil while airborne so spamming downward can't hover)
      const vertRecoilMul = f.grounded ? 10 : -sy * upY > 0 ? 0 : 12;
      this.addVelocityImpulse(f.parts.torso.body, -cx * def.recoil * 36, -sy * def.recoil * vertRecoilMul);
      this.emit({ type: 'sound', name: 'wind', volume: 0.35, pitch: heldW.type === 'HAMMER' ? 0.72 : 1.15 });
    } else {
      this.emit({ type: 'sound', name: 'wind', volume: 0.25, pitch: 1.35 });
    }

    if (canWhiteAttackLift) {
      // Allow up to 2 crisp, bounded upward swing-boosts in WHITE state before landing
      f.whiteAttackLiftsLeft -= 1;
      f.attackLiftResetLock = 0.24;
      f.grounded = false;
      f.groundTimer = 0;
      const weightLiftFactor = heldW ? clamp(heldW.body.mass / 5.5, 0.78, 1.15) : 0.85;
      const liftSpeed = 10.6 * weightLiftFactor * (sy * upY);
      for (const name of BODY_PART_NAMES) {
        const b = f.parts[name].body;
        const mult = name === 'torso' || name === 'pelvis' ? 1.0 : 0.88;
        Body.setVelocity(b, {
          x: b.velocity.x,
          y: upY * liftSpeed * mult,
        });
      }
      f.squash = 0.2;
      this.emit({
        type: 'shock',
        x: r1(f.parts.pelvis.body.position.x),
        y: r1(f.parts.pelvis.body.position.y + 18 * f.scale * -upY),
        r: 30,
        color: this.colorLevel >= 25 ? (heldW ? WEAPONS_BY_ID[heldW.type].color : '#FFFFFF') : '#111113',
      });
    } else if (phantomLiftMomentum > 0 && !f.suctionActive) {
      // After 2 lifts in WHITE (or any time in BLACK), enforce Newton's 3rd law so spamming cannot fly
      const dvCounter = (-upY * phantomLiftMomentum) / counterMass;
      for (const b of counterParts) {
        this.addVelocityImpulse(b, 0, dvCounter);
      }
    }

    if (side === 'L') f.leftSwingCd = 0.26;
    else f.rightSwingCd = heldW
      ? heldW.type === 'BOXING'
        ? 0.22
        : heldW.type === 'HAMMER'
          ? 0.39
          : heldW.type === 'STONE'
            ? 0.34
            : 0.28
      : 0.24;
  }

  private tryGrab(f: InternalFighter, side: 'L' | 'R', aliveFighters: InternalFighter[]): void {
    const hand = side === 'L' ? f.parts.lowerArmL.body : f.parts.lowerArmR.body;
    const isEmptyBonus = !f.heldWeaponId && f.chosenWeapon === 'EMPTY_HAND';
    const range = (isEmptyBonus ? (this.isAwakened() ? 72 : 58) : 48) * f.scale;

    for (const other of aliveFighters) {
      if (other.id === f.id) continue;
      if (this.mode === 'TEAM' && other.team === f.team) continue;
      const targetBody = other.parts.torso.body;
      const d = Math.hypot(hand.position.x - targetBody.position.x, hand.position.y - targetBody.position.y);
      if (d <= range) {
        const c = Constraint.create({
          bodyA: hand,
          pointA: { x: 0, y: 0 },
          bodyB: targetBody,
          pointB: { x: 0, y: 0 },
          length: 12 * f.scale,
          stiffness: 0.45,
          damping: 0.12,
        });
        World.add(this.engine.world, c);
        const rec = { constraint: c, targetFighterId: other.id, timer: isEmptyBonus && this.isAwakened() ? 2.8 : 2.1 };
        if (side === 'L') f.grabL = rec;
        else f.grabR = rec;
        this.emit({ type: 'sound', name: 'grab', volume: 0.55 });
        return;
      }
    }
  }

  private releaseGrabSide(f: InternalFighter, side: 'L' | 'R', withThrow: boolean): void {
    const rec = side === 'L' ? f.grabL : f.grabR;
    if (!rec) return;
    World.remove(this.engine.world, rec.constraint);
    if (side === 'L') f.grabL = null;
    else f.grabR = null;

    if (withThrow && rec.targetFighterId) {
      const target = this.fighters.get(rec.targetFighterId);
      if (target && target.alive) {
        const isEmptyBonus = !f.heldWeaponId && f.chosenWeapon === 'EMPTY_HAND';
        const throwPow = (isEmptyBonus ? (this.isAwakened() ? 22 : 16.5) : 13.5) * (this.overcolor ? 1.35 : 1);
        const ang = f.input.aimAngle;
        this.applyImpulseToFighter(target, Math.cos(ang) * throwPow, Math.sin(ang) * throwPow - 4.5);
        Body.setAngularVelocity(target.parts.torso.body, (Math.cos(ang) >= 0 ? 1 : -1) * 0.55);
        target.stunTimer = Math.max(target.stunTimer, 0.55);
        target.lastAttackerId = f.id;
        target.lastAttackerTime = this.elapsedMs;
        f.throws += 1;
        this.emit({ type: 'sound', name: 'throw', volume: 0.7 });
        this.emit({ type: 'ink', x: r1(target.parts.torso.body.position.x), y: r1(target.parts.torso.body.position.y), vx: Math.cos(ang) * 8, vy: -4, color: target.color, count: 10 });
        this.addColor(2.8, f.id, 'throw', 900);
        // Awakened Empty Hand can strip opponent's weapon on throw!
        if (isEmptyBonus && this.isAwakened() && target.heldWeaponId) {
          this.dropWeapon(target, 0);
        }
      }
    }
  }

  private releaseGrabs(f: InternalFighter, withThrow: boolean): void {
    this.releaseGrabSide(f, 'L', withThrow);
    this.releaseGrabSide(f, 'R', withThrow);
  }

  private triggerWeaponAbility(f: InternalFighter, w: InternalWeapon | null, aliveFighters: InternalFighter[]): void {
    const type: WeaponId = w ? w.type : 'EMPTY_HAND';
    const def = WEAPONS_BY_ID[type];
    const awakened = this.isAwakened();
    const mid = this.isMidAwakened();
    const rev = this.hasAnomaly('REVERSE');
    const ang = f.input.aimAngle;
    const cx = Math.cos(ang);
    const sy = Math.sin(ang);
    const torso = f.parts.torso.body;
    const hand = w ? w.body : f.parts.lowerArmR.body;

    f.abilityCd = def.cooldownMs / 1000;
    f.abilityMaxCd = f.abilityCd;
    if (w) w.active = true;
    this.addColor(0.95, f.id, 'ability', 1900);

    switch (type) {
      case 'HAMMER': {
        this.addVelocityImpulse(hand, cx * 24, sy * 20 + 18);
        this.addVelocityImpulse(torso, cx * 4, -2);
        this.emit({ type: 'sound', name: 'weaponHit', volume: 0.75, pitch: 0.65 });
        const blastX = torso.position.x + cx * 56;
        const blastY = torso.position.y + 28;
        if (awakened) {
          // Ground shockwave!
          this.applyRadialBlast(blastX, blastY, 220, 17, f.id, def.color, false);
          this.emit({ type: 'shock', x: r1(blastX), y: r1(blastY), r: 190, color: def.color });
          this.emit({ type: 'ink', x: r1(blastX), y: r1(blastY), vx: 0, vy: -9, color: def.color, count: 22 });
          this.spawnProjectile('SHOCKWAVE', blastX, blastY, cx * 11, 0, 26, f.id, def.color, 0.75, true, 12, 13, false);
          this.spawnProjectile('SHOCKWAVE', blastX, blastY, -cx * 11, 0, 26, f.id, def.color, 0.75, true, 12, 13, false);
        } else {
          this.applyRadialBlast(blastX, blastY, mid ? 130 : 105, mid ? 12 : 10, f.id, def.color, false);
          this.emit({ type: 'shock', x: r1(blastX), y: r1(blastY), r: 95, color: def.color });
        }
        break;
      }
      case 'BOXING': {
        this.performArmSwing(f, 'R');
        this.performArmSwing(f, 'L');
        this.addVelocityImpulse(torso, cx * (awakened ? 11 : 7), -1.5);
        if (awakened) {
          f.boxingBurstsLeft = 3;
          f.boxingBurstTimer = 0.1;
        }
        break;
      }
      case 'RECOIL_CANNON': {
        const muzzleX = hand.position.x + cx * 34;
        const muzzleY = hand.position.y + sy * 34;
        const speed = awakened ? 24 : 19;
        this.spawnProjectile(
          'CANNONBALL',
          muzzleX,
          muzzleY,
          cx * speed,
          sy * speed,
          awakened ? 15 : 10.5,
          f.id,
          def.color,
          2.6,
          awakened,
          awakened ? 19 : 14,
          awakened ? 17 : 13,
          true,
        );
        // Strong comical recoil flip!
        const recoilPow = awakened ? 21 : mid ? 16 : 14;
        this.applyImpulseToFighter(f, -cx * recoilPow, -sy * recoilPow - 2.5);
        Body.setAngularVelocity(torso, (cx >= 0 ? -1 : 1) * (awakened ? 0.65 : 0.42));
        this.emit({ type: 'sound', name: 'cannon', volume: 0.85 });
        this.emit({ type: 'ink', x: r1(muzzleX), y: r1(muzzleY), vx: cx * 8, vy: sy * 8, color: def.color, count: 14 });
        this.emit({ type: 'shock', x: r1(muzzleX), y: r1(muzzleY), r: awakened ? 72 : 44, color: def.color });
        if (w) this.damageWeaponDurability(w, 1);
        break;
      }
      case 'FAN': {
        f.abilityActiveKind = 'FAN';
        f.abilityActiveTimer = awakened ? 0.9 : 0.7;
        this.emit({ type: 'sound', name: 'wind', volume: 0.75 });
        if (awakened) {
          this.spawnProjectile('TORNADO', hand.position.x + cx * 45, hand.position.y, cx * 7.5, sy * 2.5, 48, f.id, def.color, 2.2, true, 5, 11, false);
        }
        break;
      }
      case 'PLUNGER': {
        this.spawnProjectile('PLUNGER_DART', hand.position.x + cx * 28, hand.position.y + sy * 28, cx * (awakened ? 26 : 21), sy * (awakened ? 26 : 21), 8, f.id, def.color, 1.1, awakened, 5, 6, true);
        this.emit({ type: 'sound', name: 'spring', volume: 0.5, pitch: 1.4 });
        break;
      }
      case 'SPRING': {
        const radius = awakened ? 165 : mid ? 120 : 100;
        const pow = awakened ? 21 : 15;
        this.applyRadialBlast(hand.position.x + cx * 28, hand.position.y + sy * 28, radius, pow, f.id, def.color, false);
        this.applyImpulseToFighter(f, -cx * (awakened ? 10 : 6), -sy * (awakened ? 10 : 6) - 4);
        this.emit({ type: 'shock', x: r1(hand.position.x), y: r1(hand.position.y), r: radius * 0.85, color: def.color });
        this.emit({ type: 'sound', name: 'spring', volume: 0.85 });
        break;
      }
      case 'UMBRELLA': {
        f.abilityActiveKind = 'UMBRELLA';
        f.abilityActiveTimer = 1.0;
        f.umbrellaOpen = true;
        if (awakened) {
          this.spawnProjectile('UPDRAFT', torso.position.x, torso.position.y + 10, 0, -2, 110, f.id, def.color, 2.0, true, 0, 12, false);
          this.applyImpulseToFighter(f, cx * 4, -18);
          this.emit({ type: 'sound', name: 'wind', volume: 0.85, pitch: 1.3 });
        } else {
          this.applyImpulseToFighter(f, cx * 4, -11.5);
          this.emit({ type: 'sound', name: 'wind', volume: 0.6 });
        }
        break;
      }
      case 'FISHING_ROD': {
        this.spawnProjectile('HOOK', hand.position.x + cx * 34, hand.position.y + sy * 34, cx * (awakened ? 27 : 22), sy * (awakened ? 27 : 22) - 3, 7, f.id, def.color, 1.35, awakened, 4, 8, true);
        this.emit({ type: 'sound', name: 'wind', volume: 0.6, pitch: 1.45 });
        break;
      }
      case 'MAGNET': {
        if (!awakened) {
          f.magnetMode = f.magnetMode === 'ATTRACT' ? 'REPEL' : 'ATTRACT';
        }
        f.abilityActiveKind = 'MAGNET';
        f.abilityActiveTimer = awakened ? 1.8 : 1.0;
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: awakened ? 180 : 120, color: def.color });
        this.emit({ type: 'sound', name: 'polarity', volume: 0.65, pitch: f.magnetMode === 'ATTRACT' ? 0.8 : 1.3 });
        break;
      }
      case 'CHAIR': {
        if (f.sittingTimer > 0) {
          f.sittingTimer = 0;
        } else {
          f.sittingTimer = awakened ? 2.4 : 1.7;
          f.stunTimer = 0;
          const pelvis = f.parts.pelvis.body;
          Body.setVelocity(torso, { x: torso.velocity.x * 0.2, y: 0 });
          Body.setVelocity(pelvis, { x: pelvis.velocity.x * 0.2, y: 0 });
          this.emit({ type: 'sound', name: 'pickup', volume: 0.7, pitch: 0.75 });
          this.emit({ type: 'shock', x: r1(pelvis.position.x), y: r1(pelvis.position.y), r: 58, color: def.color });
        }
        break;
      }
      case 'BALLOON': {
        const boost = awakened ? -19 : -12.5;
        this.applyImpulseToFighter(f, cx * 5, boost * (this.hasAnomaly('REVERSE') ? -1 : 1));
        if (awakened) {
          this.applyRadialBlast(torso.position.x, torso.position.y, 150, 12, f.id, def.color, false);
        }
        this.emit({ type: 'shock', x: r1(hand.position.x), y: r1(hand.position.y), r: awakened ? 95 : 54, color: def.color });
        this.emit({ type: 'sound', name: 'spring', volume: 0.6, pitch: 1.5 });
        break;
      }
      case 'TRAMPOLINE': {
        // Remove previous trampoline by this owner
        for (const [pid, plat] of this.platforms.entries()) {
          if (plat.kind === 'TRAMPOLINE' && plat.ownerId === f.id) {
            this.bodyLookup.delete(plat.body.id);
            World.remove(this.engine.world, plat.body);
            this.platforms.delete(pid);
          }
        }
        const tx = clamp(torso.position.x + cx * 80, 120, WORLD_WIDTH - 120);
        const ty = clamp(torso.position.y + sy * 50 + 28, 120, WORLD_HEIGHT - 80);
        const pad = this.addPlatform(
          {
            id: this.nextId('tramp'),
            kind: 'TRAMPOLINE',
            x: tx,
            y: ty,
            w: awakened ? 112 : 88,
            h: 18,
            colorHex: def.color,
            crumblePriority: 0,
          },
          0.4,
          1.2,
        );
        pad.ownerId = f.id;
        pad.superBounce = awakened;
        this.emit({ type: 'shock', x: r1(tx), y: r1(ty), r: 64, color: def.color });
        this.emit({ type: 'sound', name: 'spring', volume: 0.7 });
        break;
      }
      case 'VACUUM': {
        f.abilityActiveKind = 'VACUUM';
        f.abilityActiveTimer = awakened ? 1.25 : 0.9;
        this.emit({ type: 'sound', name: 'wind', volume: 0.75, pitch: 0.65 });
        break;
      }
      case 'ROCKET': {
        this.applyImpulseToFighter(f, cx * (awakened ? 21 : 18.5), sy * (awakened ? 21 : 18.5));
        Body.setAngularVelocity(torso, (cx >= 0 ? 1 : -1) * 0.45);
        this.emit({ type: 'sound', name: 'rocket', volume: 0.85 });
        this.emit({ type: 'ink', x: r1(torso.position.x), y: r1(torso.position.y), vx: -cx * 10, vy: -sy * 10, color: def.color, count: 16 });
        if (awakened) {
          f.rocketBurstsLeft = 2;
          f.rocketBurstTimer = 0.24;
        }
        if (w) this.damageWeaponDurability(w, 1);
        break;
      }
      case 'RUBBER_ROPE': {
        this.spawnProjectile('ROPE_DART', hand.position.x + cx * 26, hand.position.y + sy * 26, cx * (awakened ? 25 : 21), sy * (awakened ? 25 : 21), 7, f.id, def.color, 1.2, awakened, 4, 5, true);
        this.emit({ type: 'sound', name: 'spring', volume: 0.65, pitch: 1.2 });
        break;
      }
      case 'SHIELD': {
        f.shieldTimer = awakened ? 1.45 : 1.05;
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 62, color: def.color });
        this.emit({ type: 'sound', name: 'pickup', volume: 0.75, pitch: 0.7 });
        break;
      }
      case 'BLACK_HOLE': {
        this.spawnProjectile(
          'BLACK_HOLE',
          hand.position.x + cx * 40,
          hand.position.y + sy * 40,
          cx * 11,
          sy * 11,
          awakened ? 28 : 20,
          f.id,
          def.color,
          awakened ? 3.2 : 2.5,
          awakened,
          4,
          10,
          false,
        );
        this.emit({ type: 'sound', name: 'blackhole', volume: 0.85 });
        if (w) this.damageWeaponDurability(w, 1);
        break;
      }
      case 'REVERSE_MIRROR': {
        f.mirrorTimer = awakened ? 1.25 : 0.85;
        this.emit({ type: 'shock', x: r1(torso.position.x + cx * 24), y: r1(torso.position.y + sy * 24), r: 66, color: def.color });
        this.emit({ type: 'sound', name: 'polarity', volume: 0.75, pitch: 1.45 });
        break;
      }
      case 'STONE': {
        if (awakened || mid) {
          f.stoneHeavy = !f.stoneHeavy;
          if (w) {
            w.heavy = f.stoneHeavy;
            Body.setDensity(w.body, f.stoneHeavy ? 0.022 : 0.0022);
          }
          this.emit({ type: 'shock', x: r1(hand.position.x), y: r1(hand.position.y), r: 54, color: def.color });
          this.emit({ type: 'sound', name: 'fall', volume: 0.7, pitch: f.stoneHeavy ? 0.55 : 1.5 });
        } else {
          // Slam throw-bash
          this.addVelocityImpulse(hand, cx * 20, sy * 20 + 8);
          this.emit({ type: 'sound', name: 'weaponHit', volume: 0.55, pitch: 0.75 });
        }
        break;
      }
      case 'SUCTION': {
        f.suctionOn = !f.suctionOn;
        if (!f.suctionOn) {
          this.detachSuction(f, 0.18);
        } else {
          f.suctionJumpLock = 0;
        }
        this.emit({
          type: 'shock',
          x: r1(torso.position.x),
          y: r1(torso.position.y),
          r: 52,
          color: this.colorLevel >= 25 ? '#06B6D4' : '#111113',
        });
        this.emit({
          type: 'sound',
          name: 'grab',
          volume: 0.6,
          pitch: f.suctionOn ? 1.38 : 0.72,
        });
        break;
      }
      case 'GRAVITY': {
        const has50 = ColorAwakeningManager.has50(this.colorLevel, this.overcolor);
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        if (f.gravActive) {
          f.gravActive = false;
          f.gravDirX = 0;
          f.gravDirY = rev ? -1 : 1;
        } else {
          f.gravActive = true;
          const len = Math.hypot(cx, sy) || 1;
          f.gravDirX = cx / len;
          f.gravDirY = sy / len;
          if (has50) {
            f.abilityCd *= 0.68;
          }
          // 100% awakening: wave alters nearby enemies' gravity briefly
          if (has100) {
            for (const other of aliveFighters) {
              if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
              const d = Math.hypot(other.parts.torso.body.position.x - torso.position.x, other.parts.torso.body.position.y - torso.position.y);
              if (d < 290) {
                other.gravWaveTimer = 2.0;
                other.gravWaveX = f.gravDirX;
                other.gravWaveY = f.gravDirY;
              }
            }
            this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 240, color: def.color });
          }
        }
        this.emit({ type: 'sound', name: 'polarity', volume: 0.65, pitch: f.gravActive ? 1.35 : 0.8 });
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 62, color: def.color });
        break;
      }
      case 'ICE': {
        const has50 = ColorAwakeningManager.has50(this.colorLevel, this.overcolor);
        const has75 = ColorAwakeningManager.has75(this.colorLevel, this.overcolor);
        const hit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, cx, sy, 360, true);
        let plat = hit?.plat ?? null;
        if (!plat) {
          // Nearest floor below aim point
          const tx = torso.position.x + cx * 140;
          const ty = torso.position.y + sy * 80;
          plat = this.isPointNearFloor(tx, ty, f);
          if (!plat) {
            for (const p of this.platforms.values()) {
              if (p.broken || p.isTemporaryCeiling) continue;
              if (!has75 && Math.abs(p.body.angle) > 0.65) continue;
              const d = Math.hypot(p.body.position.x - tx, p.body.position.y - ty);
              if (d < 220) {
                plat = p;
                break;
              }
            }
          }
        }
        const ix = hit ? hit.hx : plat ? clamp(torso.position.x + cx * 120, plat.body.position.x - plat.w * 0.45, plat.body.position.x + plat.w * 0.45) : clamp(torso.position.x + cx * 160, 120, WORLD_WIDTH - 120);
        const iy = hit ? hit.hy : plat ? plat.body.position.y - plat.h * 0.5 : clamp(torso.position.y + sy * 100, 120, WORLD_HEIGHT - 80);
        if (this.iceZones.length >= 12) this.iceZones.shift();
        this.iceZones.push({
          id: this.nextId('ice'),
          ownerId: f.id,
          platId: plat?.id ?? null,
          x: ix,
          y: iy,
          w: has50 ? 220 : 150,
          h: 22,
          a: plat ? plat.body.angle : 0,
          life: 6.5,
          maxLife: 6.5,
        });
        if (plat) plat.iced = true;
        this.emit({ type: 'ink', x: r1(ix), y: r1(iy), vx: cx * 6, vy: -3, color: '#38BDF8', count: 14, forceColor: ColorAwakeningManager.has25(this.colorLevel, this.overcolor) });
        this.emit({ type: 'sound', name: 'polarity', volume: 0.55, pitch: 1.5 });
        break;
      }
      case 'GLUE': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        const maxBonds = AttachmentManager.maxPerOwner(has100);
        const ownerBonds = this.tethers.filter((t) => t.isGlueBond && t.ownerId === f.id);
        if (ownerBonds.length >= maxBonds) {
          const oldest = ownerBonds[0];
          const idx = this.tethers.indexOf(oldest);
          if (idx >= 0) {
            World.remove(this.engine.world, oldest.constraint);
            this.tethers.splice(idx, 1);
          }
        }
        // Find nearest enemy or loose weapon along aim cone
        const range = 220;
        let bestBody: Matter.Body | null = null;
        let bestFighterId: string | null = null;
        let bestWeaponId: string | null = null;
        let bestScore = range;
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - hand.position.x, other.parts.torso.body.position.y - hand.position.y);
          if (d < bestScore) {
            bestScore = d;
            bestBody = other.parts.torso.body;
            bestFighterId = other.id;
            bestWeaponId = null;
          }
        }
        if (!bestBody) {
          for (const ow of this.weapons.values()) {
            if (ow.holderId === f.id || ow.id === w?.id) continue;
            const d = Math.hypot(ow.body.position.x - hand.position.x, ow.body.position.y - hand.position.y);
            if (d < bestScore) {
              bestScore = d;
              bestBody = ow.body;
              bestFighterId = null;
              bestWeaponId = ow.id;
            }
          }
        }
        if (bestBody && this.tethers.length < AttachmentManager.MAX_TOTAL_BONDS) {
          // Anchor target to nearest platform or second body
          let anchorBody: Matter.Body = f.parts.torso.body;
          const hitPlat = this.raycastSuctionSurface(f, bestBody.position.x, bestBody.position.y, 0, 1, 90, true);
          if (hitPlat) {
            anchorBody = hitPlat.plat.body;
          }
          const c = Constraint.create({
            bodyA: anchorBody,
            pointA: hitPlat ? { x: hitPlat.hx - anchorBody.position.x, y: hitPlat.hy - anchorBody.position.y } : { x: 0, y: 0 },
            bodyB: bestBody,
            pointB: { x: 0, y: 0 },
            length: hitPlat ? 18 : 60,
            stiffness: 0.22,
            damping: 0.35,
          });
          World.add(this.engine.world, c);
          this.tethers.push({
            id: this.nextId('glue'),
            kind: 'GLUE',
            ownerId: f.id,
            bodyA: anchorBody,
            pointA: hitPlat ? { x: hitPlat.hx - anchorBody.position.x, y: hitPlat.hy - anchorBody.position.y } : { x: 0, y: 0 },
            bodyB: bestBody,
            pointB: { x: 0, y: 0 },
            targetFighterId: bestFighterId,
            targetWeaponId: bestWeaponId,
            constraint: c,
            life: 4.0,
            maxLife: 4.0,
            restLength: hitPlat ? 18 : 60,
            reelSpeed: 0,
            color: def.color,
            awakened: has100,
            isGlueBond: true,
          });
          this.emit({ type: 'sound', name: 'grab', volume: 0.65, pitch: 0.72 });
        } else {
          // Splash glue ink puddle telegraph
          this.emit({ type: 'ink', x: r1(hand.position.x + cx * 32), y: r1(hand.position.y + sy * 32), vx: cx * 8, vy: sy * 8, color: def.color, count: 10 });
        }
        break;
      }
      case 'WEIGHT': {
        const order: WeightMode[] = ['LIGHT', 'NORMAL', 'HEAVY'];
        const nextIdx = (order.indexOf(f.weightMode) + 1) % order.length;
        f.weightMode = order[nextIdx];
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 58, color: def.color });
        this.emit({ type: 'sound', name: 'fall', volume: 0.65, pitch: f.weightMode === 'HEAVY' ? 0.55 : f.weightMode === 'LIGHT' ? 1.65 : 1.0 });
        break;
      }
      case 'RUBBER': {
        f.rubberOn = !f.rubberOn;
        if (f.rubberOn && ColorAwakeningManager.has100(this.colorLevel, this.overcolor)) {
          this.applyImpulseToFighter(f, cx * 8, -11 * (rev ? -1 : 1));
        }
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 56, color: def.color });
        this.emit({ type: 'sound', name: 'spring', volume: 0.7, pitch: f.rubberOn ? 1.35 : 0.85 });
        break;
      }
      case 'WHEEL': {
        f.wheelOn = !f.wheelOn;
        if (f.wheelOn) {
          this.applyImpulseToFighter(f, cx * 12, -3.5);
        }
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 56, color: def.color });
        this.emit({ type: 'sound', name: 'wind', volume: 0.65, pitch: 0.85 });
        break;
      }
      case 'PENCIL': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        const ownerPencils = Array.from(this.platforms.values()).filter((p) => !p.broken && p.isPencil && p.pencilOwnerId === f.id);
        if (ownerPencils.length >= TerrainModifier.MAX_PENCIL_PER_OWNER) {
          this.shatterPlatform(ownerPencils[0]);
        }
        const totalPencils = Array.from(this.platforms.values()).filter((p) => !p.broken && p.isPencil).length;
        if (totalPencils >= TerrainModifier.MAX_PENCIL_TOTAL) break;

        let segStart = { x: torso.position.x + cx * 55 - sy * 55, y: torso.position.y + sy * 55 + cx * 55 };
        let segEnd = { x: torso.position.x + cx * 55 + sy * 55, y: torso.position.y + sy * 55 - cx * 55 };
        if (f.pendingDrawPoints && f.pendingDrawPoints.length >= 2) {
          const simp = TerrainModifier.simplifyStroke(f.pendingDrawPoints, 240);
          if (simp.length >= 2) {
            segStart = simp[0];
            segEnd = simp[simp.length - 1];
          }
          f.pendingDrawPoints = null;
        }
        const mx = clamp((segStart.x + segEnd.x) * 0.5, 110, WORLD_WIDTH - 110);
        const my = clamp((segStart.y + segEnd.y) * 0.5, 110, WORLD_HEIGHT - 80);
        const len = clamp(Math.hypot(segEnd.x - segStart.x, segEnd.y - segStart.y), 78, 190);
        const angP = Math.atan2(segEnd.y - segStart.y, segEnd.x - segStart.x);
        const plat = this.addPlatform(
          {
            id: this.nextId('pencil'),
            kind: 'SOLID',
            x: mx,
            y: my,
            w: len,
            h: 16,
            angle: angP,
            colorHex: def.color,
            crumblePriority: 0,
          },
          0.68,
          0.16,
        );
        plat.isPencil = true;
        plat.pencilLife = has100 ? 10.5 : 8.0;
        plat.pencilOwnerId = f.id;
        this.emit({ type: 'shock', x: r1(mx), y: r1(my), r: 58, color: def.color });
        this.emit({ type: 'sound', name: 'pickup', volume: 0.65, pitch: 1.25 });
        break;
      }
      case 'PORTAL': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        const hit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, cx, sy, 320, true);
        const px = hit ? hit.hx + hit.nx * 14 : clamp(torso.position.x + cx * 135, 110, WORLD_WIDTH - 110);
        const py = hit ? hit.hy + hit.ny * 14 : clamp(torso.position.y + sy * 110, 110, WORLD_HEIGHT - 100);
        const nx = hit ? hit.nx : -cx;
        const ny = hit ? hit.ny : -sy;
        const ownerPortals = this.portals.filter((pt) => pt.ownerId === f.id);
        let pairIndex: 0 | 1 = 0;
        if (ownerPortals.length >= 2) {
          const oldest = ownerPortals[0];
          pairIndex = oldest.pairIndex;
          this.portals = this.portals.filter((pt) => pt.id !== oldest.id);
        } else if (ownerPortals.length === 1) {
          pairIndex = ownerPortals[0].pairIndex === 0 ? 1 : 0;
        }
        this.portals.push({
          id: this.nextId('ptl'),
          ownerId: f.id,
          pairIndex,
          x: px,
          y: py,
          a: Math.atan2(ny, nx),
          nx,
          ny,
          life: 16,
          maxLife: 16,
          color: pairIndex === 0 ? '#4F46E5' : '#F97316',
          shared: has100,
        });
        this.emit({ type: 'shock', x: r1(px), y: r1(py), r: 62, color: pairIndex === 0 ? '#4F46E5' : '#F97316' });
        this.emit({ type: 'sound', name: 'polarity', volume: 0.72, pitch: pairIndex === 0 ? 0.9 : 1.35 });
        break;
      }
      case 'ZIPPER': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        const hit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, cx, sy, 260, false);
        const targetPlat = hit?.plat ?? this.isPointNearFloor(torso.position.x + cx * 45, torso.position.y + sy * 45, f);
        if (targetPlat && !targetPlat.isTemporaryCeiling && !this.zippedPlats.has(targetPlat.id)) {
          targetPlat.zipped = true;
          targetPlat.body.collisionFilter.mask = 0;
          this.zippedPlats.set(targetPlat.id, {
            plat: targetPlat,
            timer: 5.0,
            detached: has100,
            origX: targetPlat.body.position.x,
            origY: targetPlat.body.position.y,
          });
          if (has100) {
            Body.setPosition(targetPlat.body, { x: targetPlat.body.position.x, y: targetPlat.body.position.y + 18 });
          }
          this.emit({ type: 'shock', x: r1(targetPlat.body.position.x), y: r1(targetPlat.body.position.y), r: 78, color: def.color });
          this.emit({ type: 'sound', name: 'break', volume: 0.6, pitch: 1.4 });
        }
        break;
      }
      case 'PROPELLER': {
        f.propellerTimer = f.propellerTimer > 0 ? 0 : 3.0;
        this.emit({ type: 'sound', name: 'wind', volume: 0.7, pitch: 1.25 });
        break;
      }
      case 'PUPPET': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        let target: InternalFighter | null = null;
        let bestD = 320;
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - torso.position.x, other.parts.torso.body.position.y - torso.position.y);
          if (d < bestD) {
            bestD = d;
            target = other;
          }
        }
        if (target) {
          // Clear previous puppet tether by owner
          this.tethers = this.tethers.filter((t) => {
            if (t.kind === 'PUPPET' && t.ownerId === f.id) {
              World.remove(this.engine.world, t.constraint);
              return false;
            }
            return true;
          });
          const targetArm = target.parts.lowerArmR.body;
          const c = Constraint.create({
            bodyA: hand,
            pointA: { x: 0, y: 0 },
            bodyB: targetArm,
            pointB: { x: 0, y: 0 },
            length: Math.max(48, Math.min(180, bestD * 0.78)),
            stiffness: 0.08,
            damping: 0.14,
          });
          World.add(this.engine.world, c);
          this.tethers.push({
            id: this.nextId('pup'),
            kind: 'PUPPET',
            ownerId: f.id,
            bodyA: hand,
            pointA: { x: 0, y: 0 },
            bodyB: targetArm,
            pointB: { x: 0, y: 0 },
            targetFighterId: target.id,
            targetWeaponId: null,
            constraint: c,
            life: 2.0,
            maxLife: 2.0,
            restLength: 90,
            reelSpeed: 0,
            color: def.color,
            awakened: has100,
            puppetBoth: has100,
          });
          this.emit({ type: 'sound', name: 'grab', volume: 0.65, pitch: 1.4 });
        }
        break;
      }
      case 'BONELESS': {
        const order: BonelessMode[] = ['HARD', 'SOFT', 'LIQUID'];
        f.bonelessMode = order[(order.indexOf(f.bonelessMode) + 1) % order.length];
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 54, color: def.color });
        this.emit({ type: 'sound', name: 'spring', volume: 0.6, pitch: f.bonelessMode === 'LIQUID' ? 0.7 : f.bonelessMode === 'HARD' ? 1.45 : 1.0 });
        break;
      }
      case 'STATUE': {
        f.statueTimer = f.statueTimer > 0 ? 0 : 3.0;
        if (f.statueTimer > 0) {
          for (const pn of BODY_PART_NAMES) {
            Body.setVelocity(f.parts[pn].body, { x: f.parts[pn].body.velocity.x * 0.2, y: Math.min(f.parts[pn].body.velocity.y, 4) });
          }
        }
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 64, color: def.color });
        this.emit({ type: 'sound', name: 'pickup', volume: 0.75, pitch: 0.52 });
        break;
      }
      case 'STRETCH': {
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        f.stretchTimer = 0.55;
        f.stretchAngle = ang;
        f.stretchDist = has100 ? 220 : 165;
        f.stretchTargetId = null;
        // Immediate ray-cone snag against nearest opponent or weapon
        let bestTarget: InternalFighter | null = null;
        let bestD = f.stretchDist;
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const dx = other.parts.torso.body.position.x - torso.position.x;
          const dy = other.parts.torso.body.position.y - torso.position.y;
          const d = Math.hypot(dx, dy);
          if (d < bestD && (dx * cx + dy * sy) / (d || 1) > 0.55) {
            bestD = d;
            bestTarget = other;
          }
        }
        if (bestTarget) {
          f.stretchTargetId = bestTarget.id;
          f.stretchDist = bestD;
          const pullPow = has100 ? 15.5 : 11.5;
          this.applyImpulseToFighter(bestTarget, -cx * pullPow, -sy * pullPow - 2.5);
          this.applyHit(bestTarget, f, 8, 9, { x: -cx, y: -sy - 0.25 }, bestTarget.parts.torso.body.position, 'spring', def.color);
        } else {
          this.addVelocityImpulse(f.parts.lowerArmR.body, cx * 20, sy * 20);
        }
        this.emit({ type: 'sound', name: 'spring', volume: 0.72, pitch: 1.25 });
        break;
      }
      case 'COPY': {
        // Strictly 1 clone per owner, excluded from player count & win conditions!
        for (let i = this.clones.length - 1; i >= 0; i -= 1) {
          if (this.clones[i].ownerId === f.id) this.removeCloneAt(i);
        }
        this.spawnClone(f, ColorAwakeningManager.has100(this.colorLevel, this.overcolor));
        this.emit({ type: 'shock', x: r1(torso.position.x), y: r1(torso.position.y), r: 72, color: def.color });
        this.emit({ type: 'sound', name: 'polarity', volume: 0.72, pitch: 1.3 });
        break;
      }
      case 'REMOTE': {
        const has75 = ColorAwakeningManager.has75(this.colorLevel, this.overcolor);
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        let target: InternalFighter | null = null;
        let bestD = 420;
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - torso.position.x, other.parts.torso.body.position.y - torso.position.y);
          if (d < bestD) {
            bestD = d;
            target = other;
          }
        }
        if (target) {
          const dur = has75 ? 3.0 : 2.0;
          StatusEffectManager.addOrRefresh(target.statuses, 'REMOTE_INVERT', dur);
          if (has100) {
            StatusEffectManager.addOrRefresh(target.statuses, 'REMOTE_JUMP', dur);
          }
          this.emit({ type: 'shock', x: r1(target.parts.torso.body.position.x), y: r1(target.parts.torso.body.position.y), r: 72, color: def.color });
          this.emit({ type: 'sound', name: 'polarity', volume: 0.75, pitch: 0.65 });
        }
        break;
      }
      case 'CLOCK': {
        const has75 = ColorAwakeningManager.has75(this.colorLevel, this.overcolor);
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        const dur = has75 ? 2.0 : 1.5;
        const zx = clamp(torso.position.x + cx * 85, 80, WORLD_WIDTH - 80);
        const zy = clamp(torso.position.y + sy * 60, 80, WORLD_HEIGHT - 80);
        const zr = 165;
        if (this.timeZones.length >= 6) this.timeZones.shift();
        this.timeZones.push({
          id: this.nextId('clk'),
          ownerId: f.id,
          x: zx,
          y: zy,
          r: zr,
          life: dur,
          maxLife: dur,
          color: def.color,
          has100,
        });
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - zx, other.parts.torso.body.position.y - zy);
          if (d <= zr) {
            other.frozenTimer = dur;
            other.storedFreezeVel = { x: other.parts.torso.body.velocity.x, y: other.parts.torso.body.velocity.y };
            other.storedFreezeAng = other.parts.torso.body.angularVelocity;
            other.storedFreezeImpulse = { x: 0, y: 0 };
          }
        }
        this.emit({ type: 'shock', x: r1(zx), y: r1(zy), r: zr, color: def.color });
        this.emit({ type: 'sound', name: 'countdown', volume: 0.75, pitch: 0.7 });
        break;
      }
      case 'SWAP': {
        const has75 = ColorAwakeningManager.has75(this.colorLevel, this.overcolor);
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        let bestF: InternalFighter | null = null;
        let bestD = 520;
        for (const other of aliveFighters) {
          if (other.id === f.id) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - torso.position.x, other.parts.torso.body.position.y - torso.position.y);
          if (d < bestD) {
            bestD = d;
            bestF = other;
          }
        }
        if (bestF) {
          const ax = torso.position.x;
          const ay = torso.position.y;
          const bx = bestF.parts.torso.body.position.x;
          const by = bestF.parts.torso.body.position.y;
          const avx = torso.velocity.x;
          const avy = torso.velocity.y;
          const bvx = bestF.parts.torso.body.velocity.x;
          const bvy = bestF.parts.torso.body.velocity.y;
          for (const pn of BODY_PART_NAMES) {
            Body.setPosition(f.parts[pn].body, { x: f.parts[pn].body.position.x + (bx - ax), y: f.parts[pn].body.position.y + (by - ay) });
            Body.setPosition(bestF.parts[pn].body, { x: bestF.parts[pn].body.position.x + (ax - bx), y: bestF.parts[pn].body.position.y + (ay - by) });
            if (has100) {
              Body.setVelocity(f.parts[pn].body, { x: bvx, y: bvy });
              Body.setVelocity(bestF.parts[pn].body, { x: avx, y: avy });
            }
          }
          if (has100) {
            const aa = torso.angularVelocity;
            Body.setAngularVelocity(torso, bestF.parts.torso.body.angularVelocity);
            Body.setAngularVelocity(bestF.parts.torso.body, aa);
          }
          this.detachSuction(f, 0.15);
          this.detachSuction(bestF, 0.15);
          this.emit({ type: 'shock', x: r1(ax), y: r1(ay), r: 64, color: def.color });
          this.emit({ type: 'shock', x: r1(bx), y: r1(by), r: 64, color: def.color });
          this.emit({ type: 'sound', name: 'polarity', volume: 0.78, pitch: 1.5 });
        } else if (has75) {
          // Swap with nearest loose weapon
          let bestW: InternalWeapon | null = null;
          let wd = 480;
          for (const ow of this.weapons.values()) {
            if (ow.holderId) continue;
            const d = Math.hypot(ow.body.position.x - torso.position.x, ow.body.position.y - torso.position.y);
            if (d < wd) {
              wd = d;
              bestW = ow;
            }
          }
          if (bestW) {
            const ax = torso.position.x;
            const ay = torso.position.y;
            const bx = bestW.body.position.x;
            const by = bestW.body.position.y;
            for (const pn of BODY_PART_NAMES) {
              Body.setPosition(f.parts[pn].body, { x: f.parts[pn].body.position.x + (bx - ax), y: f.parts[pn].body.position.y + (by - ay) });
            }
            Body.setPosition(bestW.body, { x: ax, y: ay });
            this.emit({ type: 'sound', name: 'polarity', volume: 0.7, pitch: 1.35 });
          }
        }
        break;
      }
      case 'ERASER': {
        const has75 = ColorAwakeningManager.has75(this.colorLevel, this.overcolor);
        const has100 = ColorAwakeningManager.has100(this.colorLevel, this.overcolor);
        // Relocate saved erased platform at 100%
        if (has100 && f.savedErasedPlatId) {
          const rec = this.erasedPlats.get(f.savedErasedPlatId);
          if (rec) {
            const p = rec.plat;
            p.broken = false;
            p.body.collisionFilter.mask = p.baseMask ?? 0xffff;
            Body.setPosition(p.body, {
              x: clamp(torso.position.x + cx * 120, 140, WORLD_WIDTH - 140),
              y: clamp(torso.position.y + sy * 80, 140, WORLD_HEIGHT - 90),
            });
            World.add(this.engine.world, p.body);
            this.bodyLookup.set(p.body.id, { kind: 'platform', id: p.id });
            this.erasedPlats.delete(f.savedErasedPlatId);
            f.savedErasedPlatId = null;
            this.emit({ type: 'shock', x: r1(p.body.position.x), y: r1(p.body.position.y), r: 72, color: def.color });
            this.emit({ type: 'sound', name: 'pickup', volume: 0.7, pitch: 1.35 });
            break;
          }
          f.savedErasedPlatId = null;
        }
        const hit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, cx, sy, 280, false);
        const targetPlat = hit?.plat ?? null;
        // Skip base critical floor (widest lowest platform with crumblePriority === 0 and not pencil)
        const isBaseMain =
          targetPlat && !targetPlat.isPencil && targetPlat.crumblePriority === 0 && targetPlat.w >= 460;
        if (targetPlat && !targetPlat.isTemporaryCeiling && !isBaseMain && !this.erasedPlats.has(targetPlat.id)) {
          // Cross-weapon interactions: ERASER cleans PAINT, ICE, and detaches SUCTION immediately!
          this.paintPatches = this.paintPatches.filter((pp) => pp.platId !== targetPlat.id);
          this.iceZones = this.iceZones.filter((iz) => iz.platId !== targetPlat.id);
          targetPlat.iced = false;
          for (const ofighter of this.fighters.values()) {
            if (ofighter.suctionTargetId === targetPlat.id) {
              this.detachSuction(ofighter, 0.25);
            }
          }
          if (targetPlat.isPencil) {
            this.shatterPlatform(targetPlat, f.id);
          } else {
            this.bodyLookup.delete(targetPlat.body.id);
            World.remove(this.engine.world, targetPlat.body);
            targetPlat.broken = true;
            this.erasedPlats.set(targetPlat.id, { plat: targetPlat, timer: 6.0 });
            if (has75) f.savedErasedPlatId = targetPlat.id;
            this.emit({ type: 'shock', x: r1(targetPlat.body.position.x), y: r1(targetPlat.body.position.y), r: 68, color: def.color });
            this.emit({ type: 'sound', name: 'break', volume: 0.58, pitch: 1.5 });
          }
        }
        break;
      }
      case 'PAINT': {
        const available = ColorAwakeningManager.availablePaintInks(this.colorLevel, this.overcolor);
        if (!available.includes(f.paintInk)) f.paintInk = available[0];
        const hit = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, cx, sy, 260, true);
        const px = hit ? hit.hx : clamp(torso.position.x + cx * 100, 120, WORLD_WIDTH - 120);
        const py = hit ? hit.hy : clamp(torso.position.y + sy * 65 + 22, 120, WORLD_HEIGHT - 80);
        if (this.paintPatches.length >= 16) this.paintPatches.shift();
        this.paintPatches.push({
          id: this.nextId('pnt'),
          ownerId: f.id,
          platId: hit?.plat.id ?? null,
          x: px,
          y: py,
          w: 118,
          h: 22,
          ink: f.paintInk,
          life: 8.0,
          maxLife: 8.0,
          color: ColorAwakeningManager.paintColor(f.paintInk, this.elapsedMs / 1000),
          cyclePhase: 0,
          delayTimers: new Map(),
        });
        this.emit({ type: 'ink', x: r1(px), y: r1(py), vx: cx * 4, vy: -3, color: ColorAwakeningManager.paintColor(f.paintInk, this.elapsedMs / 1000), count: 10, forceColor: f.paintInk !== 'GRAY' });
        this.emit({ type: 'sound', name: 'ink', volume: 0.55 });
        break;
      }
      case 'EMPTY_HAND': {
        // Lunge grab!
        this.applyImpulseToFighter(f, cx * (awakened ? 14.5 : 11), sy * 8 - 2.5);
        this.tryGrab(f, 'L', aliveFighters);
        this.tryGrab(f, 'R', aliveFighters);
        this.emit({ type: 'sound', name: 'wind', volume: 0.65, pitch: 1.25 });
        break;
      }
    }
  }

  private handleV11ModeSwitch(f: InternalFighter, heldW: InternalWeapon): void {
    if (heldW.type === 'GRAVITY') {
      if (ColorAwakeningManager.has75(this.colorLevel, this.overcolor)) {
        f.gravStrength = f.gravStrength === 1.0 ? 1.55 : f.gravStrength === 1.55 ? 0.55 : 1.0;
        this.emit({ type: 'sound', name: 'polarity', volume: 0.45, pitch: 0.8 + f.gravStrength * 0.35 });
      }
    } else if (heldW.type === 'ICE') {
      if (ColorAwakeningManager.has100(this.colorLevel, this.overcolor)) {
        f.iceSlideMode = !f.iceSlideMode;
        this.emit({ type: 'sound', name: 'polarity', volume: 0.45, pitch: f.iceSlideMode ? 1.55 : 0.9 });
      }
    } else if (heldW.type === 'WEIGHT') {
      if (ColorAwakeningManager.has75(this.colorLevel, this.overcolor)) {
        f.weightFineStep = !f.weightFineStep;
      } else {
        const order: WeightMode[] = ['LIGHT', 'NORMAL', 'HEAVY'];
        f.weightMode = order[(order.indexOf(f.weightMode) + 1) % order.length];
      }
      this.emit({ type: 'sound', name: 'fall', volume: 0.45, pitch: f.weightMode === 'HEAVY' ? 0.65 : 1.4 });
    } else if (heldW.type === 'BONELESS') {
      const order: BonelessMode[] = ['HARD', 'SOFT', 'LIQUID'];
      f.bonelessMode = order[(order.indexOf(f.bonelessMode) + 1) % order.length];
      this.emit({ type: 'sound', name: 'spring', volume: 0.45, pitch: f.bonelessMode === 'LIQUID' ? 0.72 : 1.3 });
    } else if (heldW.type === 'PAINT') {
      const inks = ColorAwakeningManager.availablePaintInks(this.colorLevel, this.overcolor);
      const curIdx = inks.indexOf(f.paintInk);
      f.paintInk = inks[(curIdx + 1) % inks.length];
      this.emit({ type: 'sound', name: 'ink', volume: 0.45, pitch: 1.05 + (curIdx % 4) * 0.12 });
    }
  }

  private applyV11FighterModifiers(
    f: InternalFighter,
    dt: number,
    heldW: InternalWeapon | null,
    aliveFighters: InternalFighter[],
    effMoveX: number,
  ): void {
    const worldGravX = this.engine.gravity.x;
    const worldGravY = this.engine.gravity.y;
    const gravScale = this.engine.gravity.scale || 0.001;
    const torso = f.parts.torso.body;

    // 1. MassModifier — consistent across all 11 body parts
    const scales: number[] = [f.polarity === 'BLACK' ? 1.28 : 0.8];
    if (heldW?.type === 'WEIGHT') {
      scales.push(MassModifier.scaleForMode(f.weightMode, f.weightFineStep));
    }
    const debuff = f.statuses.find((s) => s.kind === 'WEIGHT_DEBUFF');
    if (debuff?.value) scales.push(debuff.value);
    if (f.statueTimer > 0) scales.push(2.4);
    const finalMassScale = MassModifier.combine(scales);
    f.massScale = finalMassScale;
    for (const pn of BODY_PART_NAMES) {
      const pm = f.parts[pn];
      const desiredDensity = pm.baseDensity * finalMassScale;
      if (Math.abs(pm.body.density - desiredDensity) > 1e-5) {
        Body.setDensity(pm.body, desiredDensity);
      }
    }

    // 2. Priority GravityModifier — NEVER modifies engine.gravity!
    const gravSources: GravitySource[] = [
      { priority: GRAVITY_PRIORITY.WORLD, gx: worldGravX, gy: worldGravY, strength: Math.hypot(worldGravX, worldGravY) || 0.08 },
    ];
    if (f.gravActive && heldW?.type === 'GRAVITY') {
      gravSources.push({
        priority: GRAVITY_PRIORITY.GRAVITY_WEAPON,
        gx: f.gravDirX,
        gy: f.gravDirY,
        strength: 1.05 * f.gravStrength,
      });
    }
    if (f.suctionActive) {
      gravSources.push({
        priority: GRAVITY_PRIORITY.SUCTION,
        gx: f.suctionGravX,
        gy: f.suctionGravY,
        strength: this.isMidAwakened() ? 1.24 : 1.05,
      });
    }
    if (f.gravWaveTimer > 0) {
      gravSources.push({
        priority: GRAVITY_PRIORITY.GRAVITY_WAVE_100,
        gx: f.gravWaveX,
        gy: f.gravWaveY,
        strength: 1.08,
      });
    }
    if (this.mode === 'TRAINING' && this.labSettings.gravityOverride) {
      gravSources.push({
        priority: GRAVITY_PRIORITY.LAB_OVERRIDE,
        gx: Math.cos(this.labSettings.gravityAngle),
        gy: Math.sin(this.labSettings.gravityAngle),
        strength: 1.05,
      });
    }
    const chosenG = GravityModifier.resolve(gravSources);
    f.appliedGravX = chosenG.gx;
    f.appliedGravY = chosenG.gy;
    if (!f.suctionActive && (f.gravActive || f.gravWaveTimer > 0 || (this.mode === 'TRAINING' && this.labSettings.gravityOverride))) {
      const fxFactor = -worldGravX * gravScale + chosenG.gx * chosenG.strength * gravScale;
      const fyFactor = -worldGravY * gravScale + chosenG.gy * chosenG.strength * gravScale;
      for (const pn of BODY_PART_NAMES) {
        const b = f.parts[pn].body;
        const sf = ForceAccumulator.safeForce(b.mass * fxFactor, b.mass * fyFactor, b.mass);
        Body.applyForce(b, b.position, sf);
      }
      if (heldW) {
        const wf = ForceAccumulator.safeForce(heldW.body.mass * fxFactor, heldW.body.mass * fyFactor, heldW.body.mass);
        Body.applyForce(heldW.body, heldW.body.position, wf);
      }
    }

    // 3. RestitutionModifier & FrictionModifier (RUBBER, ICE slide, iceZones, paintPatches)
    const onIce = f.iceSlideMode || this.iceZones.some((z) => Math.abs(torso.position.x - z.x) < z.w * 0.56 && Math.abs(torso.position.y - z.y) < z.h * 0.5 + 62);
    if (f.suctionActive && onIce) {
      // Cross-weapon: SUCTION × ICE reduces grip slightly!
      if (Math.random() < dt * 2.4 && Math.abs(effMoveX) > 0.25) {
        this.addVelocityImpulse(torso, f.suctionNormalX * 0.4, f.suctionNormalY * 0.4);
      }
    }
    const baseFric = this.hasAnomaly('ICE_WORLD') ? 0.04 : 0.6;
    const fric = FrictionModifier.resolve(baseFric, [onIce ? 0.08 : 1.0]);
    const restAdd = f.rubberOn ? 0.84 : 0;
    const finalRest = RestitutionModifier.resolve(this.hasAnomaly('SUPER_BOUNCE') ? 0.65 : 0.14, restAdd);
    for (const pn of BODY_PART_NAMES) {
      const b = f.parts[pn].body;
      b.friction = fric;
      b.restitution = finalRest;
    }

    // 4. PROPELLER limited flight thrust (3s cap, reaction spin, carry grabbed enemy at 100%)
    if (f.propellerTimer > 0 && heldW?.type === 'PROPELLER') {
      const ang = f.input.aimAngle;
      const lift = 0.0046 * (torso.mass / 0.42);
      const sf = ForceAccumulator.safeForce(Math.cos(ang) * lift * 0.72, (Math.sin(ang) - 0.52) * lift, torso.mass);
      Body.applyForce(torso, torso.position, sf);
      Body.applyForce(f.parts.head.body, f.parts.head.body.position, { x: sf.x * 0.4, y: sf.y * 0.4 });
      Body.setAngularVelocity(torso, clamp(torso.angularVelocity + (f.facing * 0.012), -MAX_ANG_VEL, MAX_ANG_VEL));
      if (ColorAwakeningManager.has100(this.colorLevel, this.overcolor) && f.grabL?.targetFighterId) {
        const gf = this.fighters.get(f.grabL.targetFighterId);
        if (gf && gf.alive) {
          this.addVelocityImpulse(gf.parts.torso.body, Math.cos(ang) * 0.25, -0.45);
        }
      }
    }

    // 5. WHEEL ball roll torque & ram KB
    if (f.wheelOn && heldW?.type === 'WHEEL') {
      const dir = Math.abs(effMoveX) > 0.1 ? Math.sign(effMoveX) : f.facing;
      this.addVelocityImpulse(torso, dir * 0.55, 0);
      Body.setAngularVelocity(torso, clamp(dir * 0.46, -MAX_ANG_VEL, MAX_ANG_VEL));
      if (ColorAwakeningManager.has100(this.colorLevel, this.overcolor)) {
        // 100% WHEEL sticks slightly to nearby walls while rolling
        const nearW = this.raycastSuctionSurface(f, torso.position.x, torso.position.y, dir, 0, 56, false);
        if (nearW) this.addVelocityImpulse(torso, -nearW.nx * 0.45, -Math.abs(dir) * 0.65);
      }
      if (Math.hypot(torso.velocity.x, torso.velocity.y) > 9.0) {
        for (const other of aliveFighters) {
          if (other.id === f.id || (this.mode === 'TEAM' && other.team === f.team)) continue;
          const d = Math.hypot(other.parts.torso.body.position.x - torso.position.x, other.parts.torso.body.position.y - torso.position.y);
          if (d < 54) {
            this.applyHit(other, f, 9, 13, { x: dir, y: -0.4 }, other.parts.torso.body.position, 'weaponHit', '#F97316');
          }
        }
      }
    }
  }

  private spawnClone(owner: InternalFighter, delayedMimic: boolean): void {
    const comp = Composite.create({ label: `clone_${owner.id}` });
    const parts = {} as Record<BodyPartName, PartMeta>;
    const ox = owner.parts.torso.body.position.x + owner.facing * 54;
    const oy = owner.parts.torso.body.position.y;
    const group = -(20 + this.clones.length + 1);
    for (const pn of BODY_PART_NAMES) {
      const src = owner.parts[pn];
      const dx = src.body.position.x - owner.parts.torso.body.position.x;
      const dy = src.body.position.y - owner.parts.torso.body.position.y;
      const body = pn === 'head'
        ? Bodies.circle(ox + dx, oy + dy, src.r ?? 14, { density: 0.0022, friction: 0.4, restitution: 0.2, collisionFilter: { group, category: CAT_FIGHTER, mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON } })
        : Bodies.rectangle(ox + dx, oy + dy, src.w, src.h, { density: 0.0026, friction: 0.5, restitution: 0.16, collisionFilter: { group, category: CAT_FIGHTER, mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON } });
      Composite.add(comp, body);
      parts[pn] = { body, w: src.w, h: src.h, r: src.r, baseDensity: src.baseDensity * 0.7 };
    }
    const joints: JointSpec[] = [];
    for (const j of owner.joints) {
      const c = Constraint.create({
        bodyA: parts[j.a].body,
        pointA: { x: j.ax, y: j.ay },
        bodyB: parts[j.b].body,
        pointB: { x: j.bx, y: j.by },
        length: 0,
        stiffness: 0.9,
        damping: 0.18,
      });
      Composite.add(comp, c);
      joints.push({ ...j, constraint: c });
    }
    World.add(this.engine.world, comp);
    this.clones.push({
      id: this.nextId('cln'),
      ownerId: owner.id,
      color: owner.color,
      group,
      life: 6.0,
      maxLife: 6.0,
      composite: comp,
      parts,
      joints,
      delayedMimic,
      facing: owner.facing,
    });
  }

  private removeCloneAt(idx: number): void {
    const c = this.clones[idx];
    if (!c) return;
    World.remove(this.engine.world, c.composite);
    this.clones.splice(idx, 1);
  }

  private updateV11WorldSystems(dt: number, aliveFighters: InternalFighter[]): void {
    // 1. Portals (preserve vel/spin, per-target CD, buried-exit guard)
    for (let i = this.portals.length - 1; i >= 0; i -= 1) {
      const pt = this.portals[i];
      pt.life -= dt;
      if (pt.life <= 0) this.portals.splice(i, 1);
    }
    for (const f of aliveFighters) {
      if (f.portalCd > 0) continue;
      const torso = f.parts.torso.body;
      for (const entry of this.portals) {
        if (!entry.shared && entry.ownerId !== f.id) continue;
        const d = Math.hypot(torso.position.x - entry.x, torso.position.y - entry.y);
        if (d < 44) {
          const exit = this.portals.find((p) => p.ownerId === entry.ownerId && p.pairIndex !== entry.pairIndex);
          if (!exit) continue;
          // Buried-exit safety check
          const ex = exit.x + exit.nx * 36;
          const ey = exit.y + exit.ny * 36;
          const tv = TeleportManager.transformVelocity(torso.velocity.x, torso.velocity.y, entry.nx, entry.ny, exit.nx, exit.ny);
          const dx = ex - torso.position.x;
          const dy = ey - torso.position.y;
          for (const pn of BODY_PART_NAMES) {
            const b = f.parts[pn].body;
            Body.setPosition(b, { x: b.position.x + dx, y: b.position.y + dy });
            Body.setVelocity(b, tv);
          }
          f.portalCd = TeleportManager.COOLDOWN_SEC;
          this.emit({ type: 'shock', x: r1(ex), y: r1(ey), r: 58, color: exit.color });
          this.emit({ type: 'sound', name: 'polarity', volume: 0.6, pitch: 1.45 });
          break;
        }
      }
    }
    // Cross-weapon: PORTAL × Projectiles (ROCKET/CANNONBALL/BLACK_HOLE)
    for (const pr of this.projectiles.values()) {
      if (!pr.body) continue;
      for (const entry of this.portals) {
        const d = Math.hypot(pr.x - entry.x, pr.y - entry.y);
        if (d < 42) {
          const exit = this.portals.find((p) => p.ownerId === entry.ownerId && p.pairIndex !== entry.pairIndex);
          if (!exit) continue;
          const tv = TeleportManager.transformVelocity(pr.vx, pr.vy, entry.nx, entry.ny, exit.nx, exit.ny);
          Body.setPosition(pr.body, { x: exit.x + exit.nx * 44, y: exit.y + exit.ny * 44 });
          Body.setVelocity(pr.body, tv);
          break;
        }
      }
    }

    // 2. Ice zones
    for (let i = this.iceZones.length - 1; i >= 0; i -= 1) {
      const z = this.iceZones[i];
      z.life -= dt;
      if (z.life <= 0) {
        if (z.platId) {
          const p = this.platforms.get(z.platId);
          if (p) p.iced = this.iceZones.some((o, oi) => oi !== i && o.platId === z.platId);
        }
        this.iceZones.splice(i, 1);
      }
    }

    // 3. Paint patches (including 100% MIX effects & PAINT×ICE floor)
    const nowSec = this.elapsedMs / 1000;
    for (let i = this.paintPatches.length - 1; i >= 0; i -= 1) {
      const pp = this.paintPatches[i];
      pp.life -= dt;
      if (pp.ink === 'MIX_CYCLE') {
        pp.cyclePhase = (pp.cyclePhase + dt * 1.4) % 5;
        pp.color = ColorAwakeningManager.paintColor('MIX_CYCLE', nowSec);
      }
      if (pp.life <= 0) {
        this.paintPatches.splice(i, 1);
        continue;
      }
      const effInk: PaintInk =
        pp.ink === 'MIX_CYCLE'
          ? (['RED', 'BLUE', 'YELLOW', 'GREEN', 'PURPLE'][Math.floor(pp.cyclePhase) % 5] as PaintInk)
          : pp.ink;
      for (const f of aliveFighters) {
        const tx = f.parts.torso.body.position.x;
        const ty = f.parts.torso.body.position.y;
        const hit = Math.abs(tx - pp.x) < pp.w * 0.56 && Math.abs(ty - pp.y) < 58;
        if (!hit) continue;
        if (effInk === 'RED') {
          this.addVelocityImpulse(f.parts.torso.body, f.facing * 0.45, 0);
        } else if (effInk === 'BLUE') {
          Body.setVelocity(f.parts.torso.body, { x: f.parts.torso.body.velocity.x * 1.025, y: f.parts.torso.body.velocity.y });
        } else if (effInk === 'YELLOW' || effInk === 'MIX_BOUNCE') {
          if (f.parts.torso.body.velocity.y > 1.5) {
            this.applyImpulseToFighter(f, f.parts.torso.body.velocity.x * 0.3, effInk === 'MIX_BOUNCE' ? -18.5 : -14.5);
          }
        } else if (effInk === 'GREEN' || effInk === 'MIX_SLIP_PULL') {
          Body.setVelocity(f.parts.torso.body, { x: f.parts.torso.body.velocity.x * 0.85, y: f.parts.torso.body.velocity.y });
          if (effInk === 'MIX_SLIP_PULL' && f.id !== pp.ownerId) {
            this.addVelocityImpulse(f.parts.torso.body, (pp.x - tx) * 0.025, 0);
          }
        } else if (effInk === 'PURPLE') {
          this.addVelocityImpulse(f.parts.torso.body, 0, -0.85);
        } else if (effInk === 'MIX_DELAY_BOUNCE') {
          const prevT = pp.delayTimers.get(f.id) ?? 0;
          if (prevT + dt >= 0.45) {
            this.applyImpulseToFighter(f, 0, -16);
            pp.delayTimers.set(f.id, 0);
          } else {
            pp.delayTimers.set(f.id, prevT + dt);
          }
        }
      }
    }

    // 4. TimeZones decay
    for (let i = this.timeZones.length - 1; i >= 0; i -= 1) {
      this.timeZones[i].life -= dt;
      if (this.timeZones[i].life <= 0) this.timeZones.splice(i, 1);
    }

    // 5. Clones update (excluded from win/count)
    for (let i = this.clones.length - 1; i >= 0; i -= 1) {
      const c = this.clones[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.removeCloneAt(i);
        continue;
      }
      const owner = this.fighters.get(c.ownerId);
      const torso = c.parts.torso.body;
      this.steerAngle(torso, 0, 0.25);
      this.steerAngle(c.parts.pelvis.body, 0, 0.25);
      this.steerAngle(c.parts.head.body, 0, 0.22);
      if (c.delayedMimic && owner && owner.mimicQueue.length > 10) {
        const mv = owner.mimicQueue[0];
        this.addVelocityImpulse(torso, mv.moveX * 0.65, 0);
        c.facing = mv.facing;
      } else {
        this.addVelocityImpulse(torso, c.facing * 0.32, 0);
      }
    }

    // 6. Zipped platforms safe restore
    for (const [pid, z] of Array.from(this.zippedPlats.entries())) {
      z.timer -= dt;
      if (z.timer <= 0) {
        const p = z.plat;
        p.zipped = false;
        p.body.collisionFilter.mask = p.baseMask ?? 0xffff;
        if (z.detached) Body.setPosition(p.body, { x: z.origX, y: z.origY });
        // Push out any fighter overlapping the restored platform
        for (const f of aliveFighters) {
          const d = Math.abs(f.parts.torso.body.position.x - p.body.position.x);
          const dy = Math.abs(f.parts.torso.body.position.y - p.body.position.y);
          if (d < p.w * 0.52 && dy < p.h * 0.5 + 34) {
            for (const pn of BODY_PART_NAMES) {
              Body.setPosition(f.parts[pn].body, {
                x: f.parts[pn].body.position.x,
                y: f.parts[pn].body.position.y - (p.h * 0.5 + 48 - dy),
              });
            }
          }
        }
        this.zippedPlats.delete(pid);
      }
    }

    // 7. Erased platforms safe restore
    for (const [pid, e] of Array.from(this.erasedPlats.entries())) {
      e.timer -= dt;
      if (e.timer <= 0) {
        const p = e.plat;
        p.broken = false;
        p.body.collisionFilter.mask = p.baseMask ?? 0xffff;
        World.add(this.engine.world, p.body);
        this.bodyLookup.set(p.body.id, { kind: 'platform', id: p.id });
        this.erasedPlats.delete(pid);
        for (const f of this.fighters.values()) {
          if (f.savedErasedPlatId === pid) f.savedErasedPlatId = null;
        }
      }
    }

    // 8. Pencil terrain lifetime decay
    for (const p of Array.from(this.platforms.values())) {
      if (p.isPencil && !p.broken && p.pencilLife !== undefined) {
        p.pencilLife -= dt;
        if (p.pencilLife <= 0) {
          this.shatterPlatform(p);
        }
      }
    }
  }

  private tickActiveAbility(f: InternalFighter, kind: WeaponId, _dt: number, aliveFighters: InternalFighter[]): void {
    const awakened = this.isAwakened();
    const ang = f.input.aimAngle;
    const cx = Math.cos(ang);
    const sy = Math.sin(ang);
    const origin = f.parts.torso.body.position;

    if (kind === 'FAN') {
      const range = awakened ? 340 : 270;
      const force = awakened ? 1.55 : 1.15;
      // Light recoil on user
      this.addVelocityImpulse(f.parts.torso.body, -cx * 0.25, -sy * 0.15);
      for (const other of aliveFighters) {
        if (other.id === f.id) continue;
        const dx = other.parts.torso.body.position.x - origin.x;
        const dy = other.parts.torso.body.position.y - origin.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && dist > 1) {
          const dot = (dx * cx + dy * sy) / dist;
          if (dot > 0.45) {
            const k = (1 - dist / range) * force;
            this.addVelocityImpulse(other.parts.torso.body, cx * k, sy * k - 0.15);
            this.addVelocityImpulse(other.parts.pelvis.body, cx * k, sy * k);
          }
        }
      }
      for (const w of this.weapons.values()) {
        if (w.holderId) continue;
        const dx = w.body.position.x - origin.x;
        const dy = w.body.position.y - origin.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && (dx * cx + dy * sy) / (dist || 1) > 0.4) {
          this.addVelocityImpulse(w.body, cx * force * 1.4, sy * force * 1.4);
        }
      }
      for (const p of this.projectiles.values()) {
        if (!p.body) continue;
        const dx = p.body.position.x - origin.x;
        const dy = p.body.position.y - origin.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && (dx * cx + dy * sy) / (dist || 1) > 0.4) {
          this.addVelocityImpulse(p.body, cx * force * 1.8, sy * force * 1.8);
        }
      }
      if (this.tick % 3 === 0) {
        this.emit({ type: 'ink', x: r1(origin.x + cx * 35), y: r1(origin.y + sy * 35), vx: cx * 14, vy: sy * 14 + (Math.random() - 0.5) * 4, color: '#0E8A94', count: 2, size: 0.7 });
      }
    } else if (kind === 'VACUUM') {
      const range = awakened ? 380 : 280;
      const pull = awakened ? 1.45 : 1.05;
      // Gently pulls user forward too
      this.addVelocityImpulse(f.parts.torso.body, cx * 0.22, sy * 0.1);
      for (const other of aliveFighters) {
        if (other.id === f.id) continue;
        const dx = origin.x + cx * 45 - other.parts.torso.body.position.x;
        const dy = origin.y + sy * 45 - other.parts.torso.body.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && dist > 30) {
          const dirX = dx / dist;
          const dirY = dy / dist;
          const dot = (-dirX * cx + -dirY * sy);
          if (awakened || dot > 0.35) {
            const k = (0.4 + (1 - dist / range)) * pull;
            this.addVelocityImpulse(other.parts.torso.body, dirX * k, dirY * k);
          }
        }
      }
      for (const w of this.weapons.values()) {
        if (w.holderId) continue;
        const dx = origin.x + cx * 40 - w.body.position.x;
        const dy = origin.y + sy * 40 - w.body.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && dist > 20) {
          this.addVelocityImpulse(w.body, (dx / dist) * pull * 1.5, (dy / dist) * pull * 1.5);
        }
      }
      for (const p of this.projectiles.values()) {
        if (!p.body) continue;
        const dx = origin.x + cx * 40 - p.body.position.x;
        const dy = origin.y + sy * 40 - p.body.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && dist > 16) {
          this.addVelocityImpulse(p.body, (dx / dist) * pull * 1.8, (dy / dist) * pull * 1.8);
        }
      }
    } else if (kind === 'MAGNET') {
      const range = awakened ? 360 : 300;
      for (const w of this.weapons.values()) {
        if (w.id === f.heldWeaponId) continue;
        if (!WEAPONS_BY_ID[w.type].isMetal) continue;
        const dx = origin.x - w.body.position.x;
        const dy = origin.y - w.body.position.y;
        const dist = Math.hypot(dx, dy);
        if (dist < range && dist > 18) {
          const nx = dx / dist;
          const ny = dy / dist;
          if (awakened) {
            // Orbit rapidly around user!
            const targetDist = 92;
            const radial = (dist - targetDist) * 0.04;
            const tangent = 1.9;
            this.addVelocityImpulse(w.body, nx * radial - ny * tangent, ny * radial + nx * tangent);
            // User also feels gentle reaction
            this.addVelocityImpulse(f.parts.torso.body, -nx * 0.08, -ny * 0.08);
          } else {
            const sign = f.magnetMode === 'ATTRACT' ? 1 : -1;
            const k = (1 - dist / range) * 1.45 * sign;
            this.addVelocityImpulse(w.body, nx * k, ny * k);
            // Self reaction!
            this.addVelocityImpulse(f.parts.torso.body, -nx * k * 0.25, -ny * k * 0.25);
          }
        }
      }
    }
  }

  private spawnProjectile(
    kind: ProjectileKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    r: number,
    ownerId: string,
    color: string,
    life: number,
    awakened: boolean,
    damage: number,
    knockback: number,
    physical: boolean,
  ): void {
    // Enforce physics body cap
    if (this.projectiles.size >= MAX_PROJECTILES) {
      const firstKey = this.projectiles.keys().next().value;
      if (firstKey) this.removeProjectile(firstKey);
    }

    const id = this.nextId('pr');
    let body: Matter.Body | null = null;
    if (physical) {
      body = Bodies.circle(x, y, r, {
        density: 0.006,
        friction: 0.2,
        frictionAir: 0.004,
        restitution: 0.3,
        collisionFilter: {
          category: CAT_PROJECTILE,
          mask: CAT_TERRAIN | CAT_FIGHTER | CAT_WEAPON | CAT_WHITE_WALL | CAT_BLACK_WALL,
        },
        label: `pr_${id}`,
      });
      Body.setVelocity(body, { x: vx, y: vy });
      World.add(this.engine.world, body);
      this.bodyLookup.set(body.id, { kind: 'projectile', id });
    }

    this.projectiles.set(id, {
      id,
      kind,
      body,
      x,
      y,
      vx,
      vy,
      r,
      a: Math.atan2(vy, vx),
      ownerId,
      color,
      life,
      maxLife: life,
      awakened,
      damage,
      knockback,
    });
  }

  private removeProjectile(id: string): void {
    const p = this.projectiles.get(id);
    if (!p) return;
    if (p.body) {
      this.bodyLookup.delete(p.body.id);
      World.remove(this.engine.world, p.body);
    }
    this.projectiles.delete(id);
  }

  private updateProjectiles(dt: number): void {
    for (const p of Array.from(this.projectiles.values())) {
      p.life -= dt;
      if (p.body) {
        p.x = p.body.position.x;
        p.y = p.body.position.y;
        p.vx = p.body.velocity.x;
        p.vy = p.body.velocity.y;
        p.a = Math.atan2(p.vy, p.vx);
      } else {
        p.x += p.vx * dt * 60;
        p.y += p.vy * dt * 60;
        p.a += dt * (p.kind === 'BLACK_HOLE' ? 6 : 10);
      }

      if (p.kind === 'BLACK_HOLE') {
        p.vx *= 0.94;
        p.vy *= 0.94;
        const radius = p.awakened ? 410 : 285;
        const pull = p.awakened ? 1.55 : 1.05;
        // Pulls ALL fighters INCLUDING the owner!
        for (const f of this.fighters.values()) {
          if (!f.alive) continue;
          const pos = f.parts.torso.body.position;
          const dx = p.x - pos.x;
          const dy = p.y - pos.y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 16) {
            const k = (0.35 + 1 - dist / radius) * pull * (f.id === p.ownerId ? 0.78 : 1.0);
            this.addVelocityImpulse(f.parts.torso.body, (dx / dist) * k - (dy / dist) * 0.2, (dy / dist) * k + (dx / dist) * 0.2);
          }
        }
        for (const w of this.weapons.values()) {
          if (w.holderId) continue;
          const dx = p.x - w.body.position.x;
          const dy = p.y - w.body.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius && dist > 12) {
            this.addVelocityImpulse(w.body, (dx / dist) * pull * 1.4, (dy / dist) * pull * 1.4);
          }
        }
        if (p.life <= 0) {
          this.applyRadialBlast(p.x, p.y, p.awakened ? 240 : 140, p.awakened ? 14 : 7, p.ownerId, p.color, true);
          this.emit({ type: 'shock', x: r1(p.x), y: r1(p.y), r: p.awakened ? 210 : 120, color: p.color });
          this.emit({ type: 'ink', x: r1(p.x), y: r1(p.y), vx: 0, vy: -2, color: p.color, count: 18 });
        }
      } else if (p.kind === 'TORNADO') {
        const radius = 150;
        for (const f of this.fighters.values()) {
          if (!f.alive || f.id === p.ownerId) continue;
          const dx = p.x - f.parts.torso.body.position.x;
          const dy = p.y - f.parts.torso.body.position.y;
          const dist = Math.hypot(dx, dy);
          if (dist < radius) {
            this.addVelocityImpulse(f.parts.torso.body, (dx / (dist || 1)) * 1.1 + p.vx * 0.14, -1.65);
            Body.setAngularVelocity(f.parts.torso.body, 0.45);
          }
        }
      } else if (p.kind === 'UPDRAFT') {
        for (const f of this.fighters.values()) {
          if (!f.alive) continue;
          const dx = Math.abs(p.x - f.parts.torso.body.position.x);
          const dy = f.parts.torso.body.position.y - p.y;
          if (dx < 95 && dy < 160 && dy > -260) {
            this.addVelocityImpulse(f.parts.torso.body, 0, -1.75 * (this.hasAnomaly('REVERSE') ? -1 : 1));
          }
        }
      } else if (p.kind === 'SHOCKWAVE') {
        const owner = this.fighters.get(p.ownerId) ?? null;
        for (const f of this.fighters.values()) {
          if (!f.alive || f.id === p.ownerId) continue;
          const dist = Math.hypot(p.x - f.parts.torso.body.position.x, p.y - f.parts.torso.body.position.y);
          if (dist < 48) {
            this.applyHit(f, owner, p.damage, p.knockback, { x: Math.sign(p.vx) * 0.6, y: -1 }, { x: p.x, y: p.y }, 'weaponHit', p.color);
          }
        }
      }

      if (p.life <= 0 || p.x < -300 || p.x > WORLD_WIDTH + 300 || p.y < -350 || p.y > WORLD_HEIGHT + 300) {
        this.removeProjectile(p.id);
      }
    }
  }

  private updateWeapons(dt: number): void {
    for (const w of this.weapons.values()) {
      if (w.dropGrace > 0) w.dropGrace = Math.max(0, w.dropGrace - dt);
      if (w.throwTimer > 0) w.throwTimer = Math.max(0, w.throwTimer - dt);

      // Swing ink ribbon trail when moving fast
      const dist = Math.hypot(w.body.position.x - w.prevX, w.body.position.y - w.prevY);
      if (dist > 10.5 && (w.holderId || w.throwTimer > 0)) {
        const holder = w.holderId ? this.fighters.get(w.holderId) : null;
        this.emit({
          type: 'trail',
          x1: r1(w.prevX),
          y1: r1(w.prevY),
          x2: r1(w.body.position.x),
          y2: r1(w.body.position.y),
          color: w.color,
          width: clamp(w.h * 0.42, 4, 14),
          fancy: Boolean(holder && holder.masteryLevel >= 10),
        });
      }
      w.prevX = w.body.position.x;
      w.prevY = w.body.position.y;
    }
  }

  private updateTethers(dt: number): void {
    for (let i = this.tethers.length - 1; i >= 0; i -= 1) {
      const t = this.tethers[i];
      t.life -= dt;
      if (t.reelSpeed > 0 && t.constraint.length > 34) {
        t.constraint.length = Math.max(34, t.constraint.length - t.reelSpeed * dt);
      }
      // Awakened rubber rope snap slingshot just before ending
      if (t.kind === 'RUBBER' && t.awakened && t.life <= 0.12 && t.bodyB) {
        const dx = t.bodyB.position.x - t.bodyA.position.x;
        const dy = t.bodyB.position.y - t.bodyA.position.y;
        const d = Math.hypot(dx, dy) || 1;
        this.addVelocityImpulse(t.bodyA, (dx / d) * 6, (dy / d) * 6);
        this.addVelocityImpulse(t.bodyB, -(dx / d) * 6, -(dy / d) * 6);
      }
      if (t.life <= 0) {
        World.remove(this.engine.world, t.constraint);
        this.tethers.splice(i, 1);
      }
    }
  }

  private stabilizeFighter(f: InternalFighter, _dt: number): void {
    // Clamp all limb velocities & sanitize NaN/Infinity to stop tunneling & explosions
    for (const name of BODY_PART_NAMES) {
      const b = f.parts[name].body;
      if (!Number.isFinite(b.position.x) || !Number.isFinite(b.position.y)) {
        Body.setPosition(b, { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.35 });
        Body.setVelocity(b, { x: 0, y: 0 });
        Body.setAngularVelocity(b, 0);
        continue;
      }
      if (!Number.isFinite(b.velocity.x) || !Number.isFinite(b.velocity.y)) {
        Body.setVelocity(b, { x: 0, y: 0 });
      }
      const sp = Math.hypot(b.velocity.x, b.velocity.y);
      if (sp > MAX_SPEED) {
        const s = MAX_SPEED / sp;
        Body.setVelocity(b, { x: b.velocity.x * s, y: b.velocity.y * s });
      }
      if (!Number.isFinite(b.angularVelocity) || Math.abs(b.angularVelocity) > MAX_ANG_VEL) {
        Body.setAngularVelocity(b, Number.isFinite(b.angularVelocity) ? Math.sign(b.angularVelocity) * MAX_ANG_VEL : 0);
      }
    }

    // Joint separation guard: prevent abnormal limb stretching
    for (const j of f.joints) {
      const ba = f.parts[j.a].body;
      const bb = f.parts[j.b].body;
      const ca = Math.cos(ba.angle);
      const sa = Math.sin(ba.angle);
      const cb = Math.cos(bb.angle);
      const sb = Math.sin(bb.angle);
      const pax = ba.position.x + j.ax * ca - j.ay * sa;
      const pay = ba.position.y + j.ax * sa + j.ay * ca;
      const pbx = bb.position.x + j.bx * cb - j.by * sb;
      const pby = bb.position.y + j.bx * sb + j.by * cb;
      const dx = pbx - pax;
      const dy = pby - pay;
      const dist = Math.hypot(dx, dy);
      const maxGap = 11 * f.scale;
      if (dist > maxGap) {
        const corr = (dist - maxGap) / dist * 0.55;
        Body.setPosition(bb, { x: bb.position.x - dx * corr, y: bb.position.y - dy * corr });
        Body.setVelocity(bb, {
          x: bb.velocity.x * 0.78 + ba.velocity.x * 0.22,
          y: bb.velocity.y * 0.78 + ba.velocity.y * 0.22,
        });
      }
    }
  }

  private checkRoundEnd(): void {
    const alive = Array.from(this.fighters.values()).filter((f) => f.alive);

    if (this.isAttractMode) {
      if (alive.length <= 1) {
        this.startNextRound();
      }
      return;
    }

    let roundOver = false;
    let winners: InternalFighter[] = [];

    if (this.mode === 'TEAM') {
      const aliveA = alive.filter((f) => f.team === 'A');
      const aliveB = alive.filter((f) => f.team === 'B');
      if (aliveA.length === 0 || aliveB.length === 0 || this.roundTimer <= 0) {
        roundOver = true;
        if (aliveA.length > aliveB.length) {
          this.teamScoreA += 1;
          winners = Array.from(this.fighters.values()).filter((f) => f.team === 'A');
          this.roundWinnerText = 'TEAM A WIN';
          this.roundWinnerColor = TEAM_COLORS.A;
        } else if (aliveB.length > aliveA.length) {
          this.teamScoreB += 1;
          winners = Array.from(this.fighters.values()).filter((f) => f.team === 'B');
          this.roundWinnerText = 'TEAM B WIN';
          this.roundWinnerColor = TEAM_COLORS.B;
        } else {
          this.roundWinnerText = 'DRAW ROUND';
          this.roundWinnerColor = '#111113';
        }
      }
    } else {
      if (alive.length <= 1 || this.roundTimer <= 0) {
        roundOver = true;
        if (alive.length === 1) {
          const w = alive[0];
          w.score += 1;
          winners = [w];
          this.roundWinnerText = `${w.name} WIN`;
          this.roundWinnerColor = w.color;
        } else if (alive.length > 1) {
          // Timeout: highest HP wins
          const sorted = [...alive].sort((a, b) => b.hp - a.hp || a.impact - b.impact);
          if (sorted[0].hp > sorted[1].hp) {
            sorted[0].score += 1;
            winners = [sorted[0]];
            this.roundWinnerText = `${sorted[0].name} WIN`;
            this.roundWinnerColor = sorted[0].color;
          } else {
            this.roundWinnerText = 'DRAW ROUND';
            this.roundWinnerColor = '#111113';
          }
        } else {
          this.roundWinnerText = 'DOUBLE KO';
          this.roundWinnerColor = '#111113';
        }
      }
    }

    if (!roundOver) return;

    this.phase = 'ROUND_END';
    this.roundEndTimer = this.overcolor ? 2.6 : 2.1;
    this.slowMoTimer = 0.85; // Dramatic synchronized final-blow slow motion!
    this.lastWinnerIds = new Set(winners.map((w) => w.id));
    this.addColor(7.0);
    if (winners.length > 0) {
      this.emit({ type: 'sound', name: 'victory', volume: 0.75 });
    } else {
      this.emit({ type: 'sound', name: 'defeat', volume: 0.55 });
    }

    // Check match victory condition
    const target = this.settings.winPoints;
    if (this.mode === 'TEAM') {
      if (this.teamScoreA >= target || this.teamScoreB >= target || (this.suddenDeath && winners.length > 0)) {
        this.matchFinished = true;
        this.matchWinnerText = this.teamScoreA >= this.teamScoreB ? 'TEAM A CHAMPION' : 'TEAM B CHAMPION';
      } else if (this.matchTimer <= 0) {
        if (this.teamScoreA !== this.teamScoreB) {
          this.matchFinished = true;
          this.matchWinnerText = this.teamScoreA > this.teamScoreB ? 'TEAM A CHAMPION' : 'TEAM B CHAMPION';
        } else {
          this.suddenDeath = true;
          this.roundWinnerText = 'SUDDEN DEATH';
        }
      }
    } else {
      const all = Array.from(this.fighters.values()).sort((a, b) => b.score - a.score || b.kos - a.kos || b.damageDealt - a.damageDealt);
      const top = all[0];
      const second = all[1];
      if ((top && top.score >= target) || (this.suddenDeath && winners.length > 0 && (!second || top.score > second.score))) {
        this.matchFinished = true;
        this.matchWinnerText = `${top.name} CHAMPION`;
      } else if (this.matchTimer <= 0) {
        if (top && (!second || top.score > second.score)) {
          this.matchFinished = true;
          this.matchWinnerText = `${top.name} CHAMPION`;
        } else {
          this.suddenDeath = true;
          this.roundWinnerText = 'SUDDEN DEATH';
        }
      }
    }
  }

  public getMatchStats(): PlayerMatchStat[] {
    const arr = Array.from(this.fighters.values()).map((f) => ({
      id: f.id,
      name: f.name,
      isCpu: f.isCpu,
      team: f.team,
      color: f.color,
      weaponId: f.chosenWeapon,
      title: f.title,
      score: this.mode === 'TEAM' ? (f.team === 'A' ? this.teamScoreA : this.teamScoreB) : f.score,
      kos: f.kos,
      damageDealt: f.damageDealt,
      throws: f.throws,
      rank: 1,
    }));
    arr.sort((a, b) => b.score - a.score || b.kos - a.kos || b.damageDealt - a.damageDealt);
    arr.forEach((s, i) => {
      s.rank = i + 1;
    });
    return arr;
  }

  public getSnapshot(includeEvents = true): WorldSnapshot {
    const fighters: FighterSnapshot[] = [];
    for (const id of this.fighterOrder) {
      const f = this.fighters.get(id);
      if (!f) continue;
      const heldW = f.heldWeaponId ? this.weapons.get(f.heldWeaponId) ?? null : null;
      fighters.push({
        id: f.id,
        name: f.name,
        isCpu: f.isCpu,
        team: f.team,
        slot: f.slot,
        color: f.color,
        hp: Math.round(f.hp),
        maxHp: f.maxHp,
        impact: Math.round(f.impact),
        alive: f.alive,
        score: f.score,
        polarity: f.polarity,
        polarityCd: r2(f.polarityCd),
        polarityMaxCd: POLARITY_COOLDOWN_MS / 1000,
        airJumpsLeft: f.airJumpsLeft,
        stunTimer: r2(f.stunTimer),
        limp: f.input.limp,
        sitting: f.sittingTimer > 0,
        squash: r2(f.squash),
        facing: f.facing,
        aimAngle: r2(f.input.aimAngle),
        heldWeaponId: f.heldWeaponId,
        heldWeaponType: heldW ? heldW.type : null,
        chosenWeapon: f.chosenWeapon,
        weaponSkin: f.weaponSkin,
        masteryLevel: f.masteryLevel,
        title: f.title,
        abilityCd: r2(f.abilityCd),
        abilityMaxCd: r2(f.abilityMaxCd),
        abilityActive: f.abilityActiveTimer > 0,
        magnetMode: f.magnetMode,
        stoneHeavy: f.stoneHeavy,
        suctionOn: f.suctionOn,
        suctionMode: f.suctionMode,
        suctionActive: f.suctionActive,
        suctionTargetKind: f.suctionTargetKind,
        suctionNormalX: r2(f.suctionNormalX),
        suctionNormalY: r2(f.suctionNormalY),
        suctionGravX: r2(f.suctionGravX),
        suctionGravY: r2(f.suctionGravY),
        suctionCd: r2(f.suctionCd),
        gravActive: f.gravActive || f.gravWaveTimer > 0,
        weightMode: f.weightMode,
        massScale: r2(f.massScale),
        rubberOn: f.rubberOn,
        wheelOn: f.wheelOn,
        bonelessMode: f.bonelessMode,
        statueActive: f.statueTimer > 0,
        propellerActive: f.propellerTimer > 0,
        stretchActive: f.stretchTimer > 0,
        stretchAngle: r2(f.stretchAngle),
        stretchDist: r1(f.stretchDist),
        remoteInverted: StatusEffectManager.has(f.statuses, 'REMOTE_INVERT'),
        remoteJumpInverted: StatusEffectManager.has(f.statuses, 'REMOTE_JUMP'),
        frozen: f.frozenTimer > 0,
        paintInk: f.paintInk,
        hasErasedPlat: Boolean(f.savedErasedPlatId),
        puppetActive: f.puppetActive,
        iceSlideMode: f.iceSlideMode,
        glued: f.glued,
        grabbingL: Boolean(f.grabL),
        grabbingR: Boolean(f.grabR),
        invuln: f.invulnTimer > 0,
        shielding: f.shieldTimer > 0,
        mirroring: f.mirrorTimer > 0,
        fallingFast: f.fallingFast,
        celebrating: this.phase === 'ROUND_END' && this.lastWinnerIds.has(f.id),
        parts: BODY_PART_NAMES.map((pn) => {
          const pm = f.parts[pn];
          return {
            x: r1(pm.body.position.x),
            y: r1(pm.body.position.y),
            a: r2(pm.body.angle),
            w: r1(pm.w),
            h: r1(pm.h),
            ...(pm.r ? { r: r1(pm.r) } : {}),
          };
        }),
      });
    }

    const weapons: WeaponSnapshot[] = [];
    for (const w of this.weapons.values()) {
      weapons.push({
        id: w.id,
        type: w.type,
        x: r1(w.body.position.x),
        y: r1(w.body.position.y),
        a: r2(w.body.angle),
        w: r1(w.w),
        h: r1(w.h),
        holderId: w.holderId,
        ownerId: w.ownerId,
        skin: w.skin,
        durability: w.durability,
        maxDurability: w.maxDurability,
        color: w.color,
        heavy: w.heavy,
        open: w.open,
        active: w.active,
      });
    }

    const platforms: PlatformSnapshot[] = [];
    for (const p of this.platforms.values()) {
      if (p.broken) continue;
      platforms.push({
        id: p.id,
        kind: p.kind,
        x: r1(p.body.position.x),
        y: r1(p.body.position.y),
        w: r1(p.w),
        h: r1(p.h),
        a: r2(p.body.angle),
        hp: p.kind === 'GLASS' ? Math.round(p.hp) : undefined,
        maxHp: p.kind === 'GLASS' ? p.maxHp : undefined,
        crumbling: p.crumbleTimer > 0 ? r2(1 - p.crumbleTimer / 2.0) : 0,
        conveyorSpeed: p.conveyorSpeed || undefined,
        telegraph: p.telegraph ? r2(p.telegraph) : undefined,
        superBounce: p.superBounce,
        colorHex: p.colorHex,
        isPencil: p.isPencil,
        zipped: p.zipped,
        iced: p.iced,
      });
    }

    const projectiles: ProjectileSnapshot[] = [];
    for (const p of this.projectiles.values()) {
      projectiles.push({
        id: p.id,
        kind: p.kind,
        x: r1(p.x),
        y: r1(p.y),
        vx: r1(p.vx),
        vy: r1(p.vy),
        r: r1(p.r),
        a: r2(p.a),
        ownerId: p.ownerId,
        color: p.color,
        life: r2(p.life),
        maxLife: r2(p.maxLife),
        awakened: p.awakened,
      });
    }

    const tethers: TetherSnapshot[] = this.tethers.map((t) => ({
      x1: r1(t.bodyA.position.x + t.pointA.x),
      y1: r1(t.bodyA.position.y + t.pointA.y),
      x2: r1((t.bodyB?.position.x ?? 0) + t.pointB.x),
      y2: r1((t.bodyB?.position.y ?? 0) + t.pointB.y),
      kind: t.kind,
      color: t.color,
      tension: r2(1 - t.life / t.maxLife),
    }));

    const portals: PortalSnapshot[] = this.portals.map((pt) => ({
      id: pt.id,
      ownerId: pt.ownerId,
      pairIndex: pt.pairIndex,
      x: r1(pt.x),
      y: r1(pt.y),
      a: r2(pt.a),
      nx: r2(pt.nx),
      ny: r2(pt.ny),
      life: r1(pt.life),
      maxLife: pt.maxLife,
      color: pt.color,
      shared: pt.shared,
    }));

    const paintPatches: PaintPatchSnapshot[] = this.paintPatches.map((pp) => ({
      id: pp.id,
      ownerId: pp.ownerId,
      x: r1(pp.x),
      y: r1(pp.y),
      w: r1(pp.w),
      h: r1(pp.h),
      ink: pp.ink,
      life: r1(pp.life),
      maxLife: pp.maxLife,
      color: pp.color,
      cyclePhase: r2(pp.cyclePhase),
    }));

    const iceZones: IceZoneSnapshot[] = this.iceZones.map((iz) => ({
      id: iz.id,
      ownerId: iz.ownerId,
      x: r1(iz.x),
      y: r1(iz.y),
      w: r1(iz.w),
      h: r1(iz.h),
      a: r2(iz.a),
      life: r1(iz.life),
      maxLife: iz.maxLife,
    }));

    const timeZones: TimeZoneSnapshot[] = this.timeZones.map((tz) => ({
      id: tz.id,
      ownerId: tz.ownerId,
      x: r1(tz.x),
      y: r1(tz.y),
      r: r1(tz.r),
      life: r1(tz.life),
      maxLife: tz.maxLife,
      color: tz.color,
    }));

    const clones: CloneSnapshot[] = this.clones.map((c) => ({
      id: c.id,
      ownerId: c.ownerId,
      color: c.color,
      life: r1(c.life),
      maxLife: c.maxLife,
      parts: BODY_PART_NAMES.map((pn) => {
        const pm = c.parts[pn];
        return {
          x: r1(pm.body.position.x),
          y: r1(pm.body.position.y),
          a: r2(pm.body.angle),
          w: r1(pm.w),
          h: r1(pm.h),
          ...(pm.r ? { r: r1(pm.r) } : {}),
        };
      }),
    }));

    return {
      tick: this.tick,
      time: Math.round(this.elapsedMs),
      phase: this.phase,
      mode: this.mode,
      mapId: this.mapId,
      round: this.round,
      roundTimer: r1(this.roundTimer),
      matchTimer: r1(this.matchTimer),
      suddenDeath: this.suddenDeath,
      overcolor: this.overcolor,
      colorLevel: r1(this.colorLevel),
      colorStage: getColorStage(this.colorLevel, this.overcolor),
      timeScale: r2(this.timeScale),
      windX: r2(this.windX * 1000),
      inversionTelegraph: r2(this.inversionTelegraph),
      invertedState: this.invertedState,
      activeAnomalies: [...this.activeAnomalies],
      teamScoreA: this.teamScoreA,
      teamScoreB: this.teamScoreB,
      winPoints: this.settings.winPoints,
      roundWinnerText: this.roundWinnerText,
      roundWinnerColor: this.roundWinnerColor,
      matchWinnerText: this.matchWinnerText,
      fighters,
      weapons,
      platforms,
      projectiles,
      tethers,
      portals,
      paintPatches,
      iceZones,
      timeZones,
      clones,
      events: includeEvents ? this.drainEvents() : [],
      ...(this.phase === 'RESULTS' ? { stats: this.getMatchStats() } : {}),
    };
  }
}
