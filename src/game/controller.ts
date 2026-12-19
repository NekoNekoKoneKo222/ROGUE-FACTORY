import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import {
  FIGHTER_PALETTE,
  FIXED_DT,
  WEAPON_SELECT_SECONDS,
  createEmptyInput,
} from '../shared/types.ts';
import type {
  BonelessMode,
  FighterInput,
  GameEvent,
  GameMode,
  LobbyPlayer,
  MapId,
  MatchPhase,
  PaintInk,
  PhysicsLabSettings,
  PlatformSnapshot,
  RoomSettings,
  RoomState,
  SuctionMode,
  SuctionTargetKind,
  WeaponId,
  WeaponSkin,
  WeightMode,
  WorldSnapshot,
} from '../shared/types.ts';
import {
  assignBalancedSlots,
  createDefaultSettings,
  makeCpuPlayer,
  pickRandomWeapon,
  sanitizeName,
  sanitizeRoomCode,
  syncAutoFillCpus,
} from '../shared/defaults.ts';
import { MAP_IDS } from '../shared/maps.ts';
import { GameEngine } from '../shared/engine.ts';
import { WEAPONS_BY_ID } from '../shared/weapons.ts';
import { SoundEngine } from './audio.ts';
import { InkSystem } from './ink.ts';
import { GameRenderer } from './renderer.ts';
import type { AimActionKind, AimPreviewState } from './renderer.ts';
import { QUALITY_PRESETS, getMasteryEntry, getMasteryLevel, getMasteryTitle, loadMastery } from './storage.ts';
import type { UserSettings } from './storage.ts';

export type TouchPulseKey = 'jump' | 'leftAction' | 'rightAction' | 'ability' | 'modeSwitch' | 'polarityFlip' | 'interact';

export interface TouchPulseOptions {
  angle?: number;
  autoAim?: boolean;
  durationMs?: number;
}

export interface TouchAimGesture {
  active: boolean;
  kind: AimActionKind;
  angle: number;
  power: number;
  cancelled: boolean;
  autoAim: boolean;
}

export type ConnectionStatus = 'IDLE' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'OFFLINE';

export interface HudSnapshot {
  phase: MatchPhase;
  mode: GameMode;
  mapId: MapId;
  round: number;
  roundTimer: number;
  matchTimer: number;
  suddenDeath: boolean;
  overcolor: boolean;
  colorLevel: number;
  colorStage: WorldSnapshot['colorStage'];
  activeAnomalies: WorldSnapshot['activeAnomalies'];
  teamScoreA: number;
  teamScoreB: number;
  winPoints: number;
  roundWinnerText: string | null;
  roundWinnerColor: string | null;
  matchWinnerText: string | null;
  isSpectator: boolean;
  isOnline: boolean;
  isPaused: boolean;
  fighters: Array<{
    id: string;
    name: string;
    team: 'A' | 'B';
    color: string;
    hp: number;
    maxHp: number;
    impact: number;
    alive: boolean;
    score: number;
    isCpu: boolean;
  }>;
  local: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    impact: number;
    alive: boolean;
    polarity: 'BLACK' | 'WHITE';
    polarityCd: number;
    polarityMaxCd: number;
    airJumpsLeft?: number;
    heldWeaponType: WeaponId | null;
    chosenWeapon: WeaponId;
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
    gravActive: boolean;
    weightMode: WeightMode;
    massScale: number;
    rubberOn: boolean;
    wheelOn: boolean;
    bonelessMode: BonelessMode;
    statueActive: boolean;
    propellerActive: boolean;
    remoteInverted: boolean;
    remoteJumpInverted: boolean;
    frozen: boolean;
    paintInk: PaintInk;
    hasErasedPlat: boolean;
    iceSlideMode: boolean;
    glued: boolean;
    puppetActive: boolean;
    limp: boolean;
    stunTimer: number;
    inAttackRange: boolean;
    inGrabRange: boolean;
    pickupNearby: boolean;
  } | null;
}

export interface ControllerCallbacks {
  onRoomChange: (room: RoomState | null, localPlayerId: string | null) => void;
  onHudChange: (hud: HudSnapshot | null) => void;
  onMatchFinished: (snapshot: WorldSnapshot, localPlayerId: string | null, hasReplay: boolean) => void;
  onConnectionChange: (status: ConnectionStatus, error?: string | null) => void;
  onTogglePause: () => void;
}

interface BufferedSnapshot {
  recvAt: number;
  snap: WorldSnapshot;
}

const REPLAY_MAX_FRAMES = 140; // ~4.6s at 30fps

function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function interpolateSnapshot(a: WorldSnapshot, b: WorldSnapshot, t: number): WorldSnapshot {
  if (a.round !== b.round || a.mapId !== b.mapId) return b;
  const fMap = new Map(a.fighters.map((f) => [f.id, f]));
  const wMap = new Map(a.weapons.map((w) => [w.id, w]));
  const pMap = new Map(a.platforms.map((p) => [p.id, p]));

  return {
    ...b,
    colorLevel: a.colorLevel + (b.colorLevel - a.colorLevel) * t,
    fighters: b.fighters.map((fb) => {
      const fa = fMap.get(fb.id);
      if (!fa || !fa.alive || !fb.alive || fa.parts.length !== fb.parts.length) return fb;
      const snx = fa.suctionNormalX + (fb.suctionNormalX - fa.suctionNormalX) * t;
      const sny = fa.suctionNormalY + (fb.suctionNormalY - fa.suctionNormalY) * t;
      const snLen = Math.hypot(snx, sny) || 1;
      const sgx = fa.suctionGravX + (fb.suctionGravX - fa.suctionGravX) * t;
      const sgy = fa.suctionGravY + (fb.suctionGravY - fa.suctionGravY) * t;
      const sgLen = Math.hypot(sgx, sgy) || 1;
      return {
        ...fb,
        suctionNormalX: snx / snLen,
        suctionNormalY: sny / snLen,
        suctionGravX: sgx / sgLen,
        suctionGravY: sgy / sgLen,
        parts: fb.parts.map((pb, i) => {
          const pa = fa.parts[i];
          if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 220) return pb; // teleport guard
          return {
            ...pb,
            x: pa.x + (pb.x - pa.x) * t,
            y: pa.y + (pb.y - pa.y) * t,
            a: lerpAngle(pa.a, pb.a, t),
          };
        }),
      };
    }),
    weapons: b.weapons.map((wb) => {
      const wa = wMap.get(wb.id);
      if (!wa || Math.hypot(wb.x - wa.x, wb.y - wa.y) > 220) return wb;
      return {
        ...wb,
        x: wa.x + (wb.x - wa.x) * t,
        y: wa.y + (wb.y - wa.y) * t,
        a: lerpAngle(wa.a, wb.a, t),
      };
    }),
    platforms: b.platforms.map((pb) => {
      const pa = pMap.get(pb.id);
      if (!pa) return pb;
      return {
        ...pb,
        x: pa.x + (pb.x - pa.x) * t,
        y: pa.y + (pb.y - pa.y) * t,
        a: lerpAngle(pa.a, pb.a, t),
      };
    }),
    clones: b.clones?.map((cb) => {
      const ca = a.clones?.find((c) => c.id === cb.id);
      if (!ca || ca.parts.length !== cb.parts.length) return cb;
      return {
        ...cb,
        parts: cb.parts.map((pb, i) => {
          const pa = ca.parts[i];
          if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 200) return pb;
          return {
            ...pb,
            x: pa.x + (pb.x - pa.x) * t,
            y: pa.y + (pb.y - pa.y) * t,
            a: lerpAngle(pa.a, pb.a, t),
          };
        }),
      };
    }),
    events: [],
  };
}

export class GameController {
  private canvas: HTMLCanvasElement;
  private renderer: GameRenderer;
  private ink: InkSystem;
  public audio: SoundEngine;
  private callbacks: ControllerCallbacks;
  private settings: UserSettings;

  private rafId: number | null = null;
  private lastFrameAt = 0;
  private accumulator = 0;
  private lastHudAt = 0;
  private lastReplayAt = 0;
  private lastInputSendAt = 0;
  private inputSeq = 0;
  private lastRoundSeen = 0;
  private resultsEmitted = false;
  private paused = false;

  // Attract / local engine
  private attractEngine: GameEngine;
  private localEngine: GameEngine | null = null;
  private localRoom: RoomState | null = null;
  private localPlayerId: string | null = null;
  private weaponSelectInterval: number | null = null;
  private weaponSelectEndAt = 0;

  // Online multiplayer
  private socket: Socket | null = null;
  private isOnline = false;
  private onlineRoom: RoomState | null = null;
  private reconnectInfo: { code: string; playerId: string; token: string } | null = null;
  private snapBuffer: BufferedSnapshot[] = [];
  private cachedPlatforms: PlatformSnapshot[] = [];
  private lastRenderedSnap: WorldSnapshot | null = null;

  // Replay ring buffer
  private replayRing: WorldSnapshot[] = [];
  private savedHighlight: WorldSnapshot[] = [];
  private playingReplay = false;
  private replayCursor = 0;

  // Inputs
  private keys = new Set<string>();
  private mouseScreen = { x: 0, y: 0, active: false };
  private mouseLeft = false;
  private mouseRight = false;
  private touchInput: Partial<FighterInput> & { moveX: number; aimAngle: number; aimActive: boolean } = {
    moveX: 0,
    aimAngle: 0,
    aimActive: false,
    jump: false,
    leftAction: false,
    rightAction: false,
    ability: false,
    polarityFlip: false,
    limp: false,
    interact: false,
  };
  private touchControlsActive = false;
  private touchAimGesture: TouchAimGesture | null = null;
  private touchPulses: Record<TouchPulseKey, number> = {
    jump: 0,
    leftAction: 0,
    rightAction: 0,
    ability: 0,
    modeSwitch: 0,
    polarityFlip: 0,
    interact: 0,
  };
  private lockedAimAngle: number | null = null;
  private lockedAimUntil = 0;
  private lastAutoPickupAt = 0;
  private autoPickupPulseUntil = 0;
  private manualThrowSuppressUntil = 0;
  private inputEnabled = false;

  constructor(canvas: HTMLCanvasElement, settings: UserSettings, callbacks: ControllerCallbacks) {
    this.canvas = canvas;
    this.settings = settings;
    this.callbacks = callbacks;
    const preset = QUALITY_PRESETS[settings.quality];
    this.renderer = new GameRenderer(canvas, preset);
    this.renderer.attractOffset = true;
    this.ink = new InkSystem(preset);
    this.audio = new SoundEngine();
    this.audio.applySettings(settings);

    // Start lively background attract-mode demo
    this.attractEngine = new GameEngine(
      { ...createDefaultSettings('QUICK'), maxPlayers: 3, mapId: 'ROOFTOP' },
      { attract: true },
    );
    const demoPlayers: LobbyPlayer[] = [
      { ...makeCpuPlayer('demo_1', 0, 'A'), weaponId: 'HAMMER', color: FIGHTER_PALETTE[0] },
      { ...makeCpuPlayer('demo_2', 1, 'B'), weaponId: 'RECOIL_CANNON', color: FIGHTER_PALETTE[1] },
      { ...makeCpuPlayer('demo_3', 2, 'A'), weaponId: 'SPRING', color: FIGHTER_PALETTE[2] },
    ];
    this.attractEngine.startMatch(demoPlayers, 'ROOFTOP');

    this.bindEvents();
    this.lastFrameAt = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.weaponSelectInterval !== null) window.clearInterval(this.weaponSelectInterval);
    this.audio.stopBgm();
    this.unbindEvents();
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  public unlockAudio(): void {
    this.audio.unlock();
    this.audio.startBgm();
  }

  public applySettings(settings: UserSettings): void {
    const qualityChanged = this.settings.quality !== settings.quality;
    this.settings = settings;
    this.audio.applySettings(settings);
    if (qualityChanged) {
      const preset = QUALITY_PRESETS[settings.quality];
      this.renderer.setPreset(preset);
      this.ink.setPreset(preset);
    }
  }

  public setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRight = false;
      this.resetTouchState();
    }
  }

  private resetTouchState(): void {
    this.touchInput.moveX = 0;
    this.touchInput.aimActive = false;
    this.touchInput.jump = false;
    this.touchInput.leftAction = false;
    this.touchInput.rightAction = false;
    this.touchInput.ability = false;
    this.touchInput.polarityFlip = false;
    this.touchInput.limp = false;
    this.touchInput.interact = false;
    this.touchAimGesture = null;
    this.lockedAimAngle = null;
    this.lockedAimUntil = 0;
    this.touchPulses.jump = 0;
    this.touchPulses.leftAction = 0;
    this.touchPulses.rightAction = 0;
    this.touchPulses.ability = 0;
    this.touchPulses.modeSwitch = 0;
    this.touchPulses.polarityFlip = 0;
    this.touchPulses.interact = 0;
    this.autoPickupPulseUntil = 0;
    this.manualThrowSuppressUntil = 0;
  }

  public setTouchControlsActive(active: boolean): void {
    this.touchControlsActive = active;
    if (!active) {
      this.resetTouchState();
    }
  }

  public setAttractMode(active: boolean): void {
    this.renderer.attractOffset = active;
  }

  public setPaused(paused: boolean): void {
    if (this.isOnline) {
      // Online matches keep running on server; pause only opens the menu overlay
      this.paused = paused;
    } else {
      this.paused = paused;
    }
  }

  public updateTouchInput(patch: Partial<typeof this.touchInput>): void {
    Object.assign(this.touchInput, patch);
  }

  public setTouchAimPreview(gesture: TouchAimGesture | null): void {
    this.touchAimGesture = gesture;
  }

  public lockTouchAimAngle(angle?: number, autoAim = false, durationMs = 130): void {
    let resolved = angle;
    if (autoAim) {
      const target = this.findNearestEnemy(this.lastRenderedSnap);
      if (target) resolved = target.angle;
    }
    if (resolved !== undefined) {
      this.lockedAimAngle = resolved;
      this.lockedAimUntil = performance.now() + durationMs;
      this.touchInput.aimAngle = resolved;
      this.touchInput.aimActive = true;
    }
  }

  public triggerTouchPulse(key: TouchPulseKey, opts?: TouchPulseOptions): void {
    const now = performance.now();
    const duration = opts?.durationMs ?? 115;
    this.touchPulses[key] = Math.max(this.touchPulses[key], now + duration);

    if (opts?.autoAim) {
      const target = this.findNearestEnemy(this.lastRenderedSnap);
      if (target) {
        this.lockedAimAngle = target.angle;
        this.lockedAimUntil = now + duration + 30;
        this.touchInput.aimAngle = target.angle;
        this.touchInput.aimActive = true;
      } else if (opts.angle !== undefined) {
        this.lockedAimAngle = opts.angle;
        this.lockedAimUntil = now + duration + 30;
        this.touchInput.aimAngle = opts.angle;
        this.touchInput.aimActive = true;
      }
    } else if (opts?.angle !== undefined) {
      this.lockedAimAngle = opts.angle;
      this.lockedAimUntil = now + duration + 30;
      this.touchInput.aimAngle = opts.angle;
      this.touchInput.aimActive = true;
    }
  }

  private findNearestEnemy(snap: WorldSnapshot | null): { id: string; angle: number; dist: number } | null {
    if (!snap || !this.localPlayerId) return null;
    const me = snap.fighters.find((f) => f.id === this.localPlayerId && f.alive && f.parts.length >= 2);
    if (!me) return null;
    const mx = me.parts[1].x;
    const my = me.parts[1].y;
    let best: { id: string; angle: number; dist: number } | null = null;
    for (const f of snap.fighters) {
      if (!f.alive || f.id === me.id || f.parts.length < 2) continue;
      if (snap.mode === 'TEAM' && f.team === me.team) continue;
      const dx = f.parts[1].x - mx;
      const dy = f.parts[1].y - my;
      const dist = Math.hypot(dx, dy);
      if (!best || dist < best.dist) {
        best = { id: f.id, angle: Math.atan2(dy, dx), dist };
      }
    }
    return best;
  }

  private findNearbyPickupWeapon(snap: WorldSnapshot | null): { id: string; dist: number } | null {
    if (!snap || !this.localPlayerId) return null;
    const me = snap.fighters.find((f) => f.id === this.localPlayerId && f.alive && f.parts.length >= 2);
    if (!me || me.heldWeaponType) return null;
    const mx = me.parts[1].x;
    const my = me.parts[1].y;
    let best: { id: string; dist: number } | null = null;
    for (const w of snap.weapons) {
      if (w.holderId) continue;
      const dist = Math.hypot(w.x - mx, w.y - my);
      if (dist <= 116 && (!best || dist < best.dist)) {
        best = { id: w.id, dist };
      }
    }
    return best;
  }

  private buildAimPreview(
    snap: WorldSnapshot | null,
  ): {
    preview: AimPreviewState | null;
    passiveTargetId: string | null;
    inAttackRange: boolean;
    nearbyPickupWeaponId: string | null;
  } {
    if (!snap || !this.localPlayerId) {
      return { preview: null, passiveTargetId: null, inAttackRange: false, nearbyPickupWeaponId: null };
    }
    const nearest = this.findNearestEnemy(snap);
    const inAttackRange = Boolean(nearest && nearest.dist <= 190);
    const nearbyPickup = this.findNearbyPickupWeapon(snap);
    const passiveTargetId = nearest && (nearest.dist < 900 && (this.touchControlsActive || inAttackRange)) ? nearest.id : null;
    const g = this.touchControlsActive ? this.touchAimGesture : null;
    if (!g || !g.active) {
      return {
        preview: null,
        passiveTargetId,
        inAttackRange,
        nearbyPickupWeaponId: nearbyPickup?.id ?? null,
      };
    }
    const angle = g.autoAim && nearest ? nearest.angle : g.angle;
    return {
      preview: {
        active: true,
        kind: g.kind,
        angle,
        power: g.power,
        cancelled: g.cancelled,
        autoTargetId: g.autoAim && nearest ? nearest.id : null,
      },
      passiveTargetId,
      inAttackRange,
      nearbyPickupWeaponId: nearbyPickup?.id ?? null,
    };
  }

  public startReplay(): void {
    if (this.savedHighlight.length < 4) return;
    this.playingReplay = true;
    this.replayCursor = 0;
    this.ink.clear();
  }

  public stopReplay(): void {
    this.playingReplay = false;
  }

  // ---- Local / CPU / Training Lobby Management ----
  private getPlayerCosmetics(weaponId: WeaponId): { weaponSkin: WeaponSkin; masteryLevel: number; title: string } {
    const map = loadMastery();
    const entry = getMasteryEntry(map, weaponId);
    return {
      weaponSkin: entry.skin,
      masteryLevel: getMasteryLevel(entry.xp),
      title: getMasteryTitle(weaponId, entry.xp),
    };
  }

  public openLocalRoom(playerName: string, mode: GameMode, defaultWeapon: WeaponId): void {
    this.disconnectOnline();
    this.stopReplay();
    this.paused = false;
    this.localEngine = null;
    this.isOnline = false;
    this.resultsEmitted = false;
    const settings = createDefaultSettings(mode);
    const id = 'local_p1';
    this.localPlayerId = id;
    const cos = this.getPlayerCosmetics(defaultWeapon);
    const human: LobbyPlayer = {
      id,
      name: sanitizeName(playerName, 'PLAYER'),
      isCpu: false,
      isHost: true,
      isSpectator: false,
      connected: true,
      ready: true,
      team: 'A',
      slot: 0,
      color: FIGHTER_PALETTE[0],
      weaponId: defaultWeapon,
      weaponLocked: false,
      ...cos,
    };
    const players = mode === 'TRAINING'
      ? [human, { ...makeCpuPlayer('dummy_1', 1, 'B'), name: 'DUMMY', weaponId: 'EMPTY_HAND' as WeaponId }]
      : syncAutoFillCpus([human], settings);

    this.localRoom = {
      code: 'LOCAL',
      phase: 'LOBBY',
      settings,
      players,
      weaponSelectRemaining: 0,
      activeMapId: settings.mapId === 'RANDOM' ? 'ROOFTOP' : settings.mapId,
      isOnline: false,
    };
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, id);
  }

  public updateSettings(patch: Partial<RoomSettings>): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('room:updateSettings', patch);
      return;
    }
    if (!this.localRoom) return;
    const s = { ...this.localRoom.settings, ...patch };
    if (patch.mode && patch.mode !== this.localRoom.settings.mode) {
      if (patch.mode === 'TRAINING') {
        s.maxPlayers = 2;
        s.autoFillCpu = true;
        s.anomaliesEnabled = false;
      } else if (this.localRoom.settings.mode === 'TRAINING') {
        s.maxPlayers = 4;
        s.winPoints = 5;
        s.matchSeconds = 300;
        s.roundSeconds = 30;
      }
    }
    this.localRoom.settings = s;
    if (s.mode === 'TRAINING') {
      const human = this.localRoom.players.find((p) => !p.isCpu)!;
      this.localRoom.players = [human, { ...makeCpuPlayer('dummy_1', 1, 'B'), name: 'DUMMY', weaponId: 'EMPTY_HAND' }];
    } else if (s.autoFillCpu) {
      this.localRoom.players = syncAutoFillCpus(this.localRoom.players, s);
    }
    this.localRoom.activeMapId = s.mapId === 'RANDOM' ? this.localRoom.activeMapId : s.mapId;
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public addCpu(): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('room:addCpu');
      return;
    }
    if (!this.localRoom || this.localRoom.players.length >= this.localRoom.settings.maxPlayers) return;
    const a = this.localRoom.players.filter((p) => p.team === 'A').length;
    const b = this.localRoom.players.filter((p) => p.team === 'B').length;
    this.localRoom.players.push(makeCpuPlayer(`cpu_${Date.now()}_${Math.random()}`, this.localRoom.players.length, a <= b ? 'A' : 'B'));
    assignBalancedSlots(this.localRoom.players);
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public removeCpu(id?: string): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('room:removeCpu', { id });
      return;
    }
    if (!this.localRoom) return;
    const idx = id
      ? this.localRoom.players.findIndex((p) => p.id === id && p.isCpu)
      : [...this.localRoom.players].reverse().findIndex((p) => p.isCpu);
    const real = id ? idx : idx === -1 ? -1 : this.localRoom.players.length - 1 - idx;
    if (real === -1) return;
    this.localRoom.players.splice(real, 1);
    assignBalancedSlots(this.localRoom.players);
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public swapTeam(targetId?: string): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('room:swapTeam', { targetId });
      return;
    }
    if (!this.localRoom) return;
    const id = targetId ?? this.localPlayerId;
    const p = this.localRoom.players.find((pl) => pl.id === id);
    if (!p) return;
    p.team = p.team === 'A' ? 'B' : 'A';
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public toggleReady(): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('room:toggleReady');
    }
  }

  public startMatch(): Promise<{ ok: boolean; error?: string }> {
    if (this.isOnline && this.socket) {
      return new Promise((resolve) => {
        this.socket!.emit('room:startMatch', (res: { ok: boolean; error?: string }) => resolve(res ?? { ok: false }));
      });
    }
    if (!this.localRoom) return Promise.resolve({ ok: false, error: 'ルームがありません。' });
    if (this.localRoom.players.length < 2 && !this.localRoom.settings.autoFillCpu) {
      return Promise.resolve({ ok: false, error: '対戦には最低2人必要です。' });
    }
    this.localRoom.activeMapId =
      this.localRoom.settings.mapId === 'RANDOM'
        ? MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)]
        : this.localRoom.settings.mapId;

    for (const p of this.localRoom.players) {
      p.weaponLocked = p.isCpu;
      if (p.isCpu && this.localRoom.settings.mode !== 'TRAINING') {
        p.weaponId = pickRandomWeapon();
      }
    }

    if (this.localRoom.settings.mode === 'TRAINING') {
      this.beginLocalBattle();
      return Promise.resolve({ ok: true });
    }

    this.localRoom.phase = 'WEAPON_SELECT';
    this.localRoom.weaponSelectRemaining = WEAPON_SELECT_SECONDS;
    this.weaponSelectEndAt = Date.now() + WEAPON_SELECT_SECONDS * 1000;
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);

    if (this.weaponSelectInterval !== null) window.clearInterval(this.weaponSelectInterval);
    this.weaponSelectInterval = window.setInterval(() => {
      if (!this.localRoom || this.localRoom.phase !== 'WEAPON_SELECT') return;
      const remain = Math.max(0, Math.ceil((this.weaponSelectEndAt - Date.now()) / 1000));
      this.localRoom.weaponSelectRemaining = remain;
      if (remain <= 0) {
        this.beginLocalBattle();
      } else {
        this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
      }
    }, 300);

    return Promise.resolve({ ok: true });
  }

  public selectWeapon(weaponId: WeaponId): void {
    const cos = this.getPlayerCosmetics(weaponId);
    if (this.isOnline && this.socket) {
      this.socket.emit('weapon:select', { weaponId, ...cos });
      return;
    }
    if (!this.localRoom || !this.localPlayerId) return;
    const p = this.localRoom.players.find((pl) => pl.id === this.localPlayerId);
    if (!p) return;
    p.weaponId = weaponId;
    p.weaponSkin = cos.weaponSkin;
    p.masteryLevel = cos.masteryLevel;
    p.title = cos.title;
    if (this.localEngine && this.localRoom.settings.mode === 'TRAINING') {
      this.localEngine.updateRosterWeapon(this.localPlayerId, weaponId, cos.weaponSkin);
    }
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public lockWeapon(): void {
    if (this.isOnline && this.socket) {
      this.socket.emit('weapon:lock');
      return;
    }
    if (!this.localRoom || !this.localPlayerId || this.localRoom.phase !== 'WEAPON_SELECT') return;
    const p = this.localRoom.players.find((pl) => pl.id === this.localPlayerId);
    if (p) p.weaponLocked = true;
    this.beginLocalBattle();
  }

  private beginLocalBattle(): void {
    if (!this.localRoom) return;
    if (this.weaponSelectInterval !== null) {
      window.clearInterval(this.weaponSelectInterval);
      this.weaponSelectInterval = null;
    }
    if (this.localRoom.settings.autoFillCpu && this.localRoom.settings.mode !== 'TRAINING') {
      this.localRoom.players = syncAutoFillCpus(this.localRoom.players, this.localRoom.settings);
    }
    this.localRoom.phase = 'PLAYING';
    this.paused = false;
    this.resultsEmitted = false;
    this.replayRing = [];
    this.savedHighlight = [];
    this.playingReplay = false;
    this.ink.clear();
    this.renderer.attractOffset = false;
    this.localEngine = new GameEngine(this.localRoom.settings);
    this.localEngine.startMatch(this.localRoom.players, this.localRoom.activeMapId);
    this.lastRoundSeen = 1;
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public setTrainingColor(level: number, overcolor = false): void {
    if (this.localEngine && this.localEngine.mode === 'TRAINING') {
      this.localEngine.setTrainingColorLevel(level, overcolor);
    }
  }

  public resetTrainingDummy(): void {
    if (this.localEngine && this.localEngine.mode === 'TRAINING') {
      this.localEngine.resetTrainingDummy();
    }
  }

  public setTrainingDummyAggressive(aggressive: boolean): void {
    if (this.localEngine && this.localEngine.mode === 'TRAINING') {
      this.localEngine.trainingDummyAggressive = aggressive;
    }
  }

  public setPhysicsLabSettings(partial: Partial<PhysicsLabSettings>): void {
    if (this.localEngine && this.localEngine.mode === 'TRAINING') {
      this.localEngine.setLabSettings(partial);
    }
  }

  public getPhysicsLabSettings(): PhysicsLabSettings | null {
    if (this.localEngine && this.localEngine.mode === 'TRAINING') {
      return { ...this.localEngine.labSettings };
    }
    return null;
  }

  public labAddCpu(): void {
    this.localEngine?.addLabCpu();
  }

  public labRemoveCpu(): void {
    this.localEngine?.removeLabCpu();
  }

  public labSetCpuWeapon(weaponId: WeaponId): void {
    this.localEngine?.setLabCpuWeapon(weaponId);
  }

  public labTriggerRagdoll(): void {
    this.localEngine?.triggerLabRagdoll();
  }

  public labBreakTerrain(): void {
    this.localEngine?.breakLabTerrain();
  }

  public labSpawnProp(kind: 'STONE' | 'SPRING' | 'HAMMER' | 'BALLOON' | 'BLACK_HOLE'): void {
    this.localEngine?.spawnLabProp(kind);
  }

  public labResetStage(): void {
    this.localEngine?.resetLabStage();
  }

  public returnToLobby(): void {
    this.stopReplay();
    this.paused = false;
    if (this.isOnline && this.socket) {
      this.socket.emit('room:returnLobby');
      return;
    }
    if (!this.localRoom) return;
    if (this.weaponSelectInterval !== null) {
      window.clearInterval(this.weaponSelectInterval);
      this.weaponSelectInterval = null;
    }
    this.localEngine = null;
    this.localRoom.phase = 'LOBBY';
    this.resultsEmitted = false;
    for (const p of this.localRoom.players) p.weaponLocked = false;
    this.callbacks.onHudChange(null);
    this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
  }

  public leaveToTitle(): void {
    this.stopReplay();
    this.paused = false;
    this.setInputEnabled(false);
    if (this.weaponSelectInterval !== null) {
      window.clearInterval(this.weaponSelectInterval);
      this.weaponSelectInterval = null;
    }
    this.disconnectOnline();
    this.localEngine = null;
    this.localRoom = null;
    this.localPlayerId = null;
    this.renderer.attractOffset = true;
    this.callbacks.onHudChange(null);
    this.callbacks.onRoomChange(null, null);
  }

  // ---- Online Multiplayer (Socket.IO) ----
  private ensureSocket(): Promise<Socket> {
    if (this.socket && this.socket.connected) return Promise.resolve(this.socket);
    const serverUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim() || window.location.origin;
    this.callbacks.onConnectionChange('CONNECTING', null);

    return new Promise((resolve, reject) => {
      if (this.socket) {
        this.socket.removeAllListeners();
        this.socket.disconnect();
      }
      const socket = io(serverUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 1000,
        timeout: 6000,
      });
      this.socket = socket;

      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          this.callbacks.onConnectionChange('OFFLINE', 'サーバーに接続できませんでした。ローカル/CPU対戦を利用してください。');
          reject(new Error('timeout'));
        }
      }, 6500);

      socket.on('connect', () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(socket);
        }
        this.callbacks.onConnectionChange('CONNECTED', null);
        // Attempt automatic reconnect into active room if we hold an in-memory token
        if (this.isOnline && this.reconnectInfo) {
          const { code, playerId, token } = this.reconnectInfo;
          socket.emit('room:join', { code, playerId, reconnectToken: token }, (res: { ok?: boolean; room?: RoomState; snapshot?: WorldSnapshot }) => {
            if (res?.ok && res.room) {
              this.onlineRoom = res.room;
              this.callbacks.onRoomChange(res.room, playerId);
              if (res.snapshot) this.ingestRemoteSnapshot(res.snapshot);
            }
          });
        }
      });

      socket.on('connect_error', () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          this.callbacks.onConnectionChange('OFFLINE', 'オンラインサーバーに接続できません。ローカル/CPU対戦はいつでも遊べます。');
          reject(new Error('connect_error'));
        } else {
          this.callbacks.onConnectionChange('RECONNECTING', 'サーバーへ再接続中...');
        }
      });

      socket.on('disconnect', () => {
        if (this.isOnline) {
          this.callbacks.onConnectionChange('RECONNECTING', '通信が切断されました。再接続を試みています...');
        }
      });

      socket.on('room:state', (room: RoomState) => {
        this.onlineRoom = room;
        if (room.phase === 'PLAYING' && !this.playingReplay) {
          this.renderer.attractOffset = false;
          this.resultsEmitted = false;
        }
        if (room.phase === 'LOBBY') {
          this.snapBuffer = [];
          this.cachedPlatforms = [];
          this.resultsEmitted = false;
          this.stopReplay();
          this.callbacks.onHudChange(null);
        }
        this.callbacks.onRoomChange(room, this.localPlayerId);
      });

      socket.on('game:snapshot', (raw: WorldSnapshot & { platforms?: PlatformSnapshot[] }) => {
        this.ingestRemoteSnapshot(raw);
      });
    });
  }

  private ingestRemoteSnapshot(raw: WorldSnapshot & { platforms?: PlatformSnapshot[] }): void {
    if (raw.platforms) {
      this.cachedPlatforms = raw.platforms;
    }
    const snap: WorldSnapshot = {
      ...raw,
      platforms: raw.platforms ?? this.cachedPlatforms,
    };

    if (snap.round !== this.lastRoundSeen) {
      this.lastRoundSeen = snap.round;
      this.ink.clear();
    }
    if (snap.events && snap.events.length > 0) {
      this.processEvents(snap.events);
    }

    this.snapBuffer.push({ recvAt: performance.now(), snap });
    if (this.snapBuffer.length > 6) this.snapBuffer.shift();

    if (snap.phase === 'RESULTS' && !this.resultsEmitted) {
      this.resultsEmitted = true;
      if (this.replayRing.length > 6) {
        this.savedHighlight = [...this.replayRing];
      }
      this.callbacks.onMatchFinished(snap, this.localPlayerId, this.savedHighlight.length >= 4);
    }
  }

  public async createOnlineRoom(playerName: string, mode: GameMode, weaponId: WeaponId): Promise<{ ok: boolean; error?: string }> {
    try {
      const socket = await this.ensureSocket();
      const cos = this.getPlayerCosmetics(weaponId);
      return await new Promise((resolve) => {
        socket.emit(
          'room:create',
          { name: sanitizeName(playerName, 'PLAYER'), mode, weaponId, ...cos },
          (res: { ok: boolean; error?: string; playerId?: string; reconnectToken?: string; room?: RoomState }) => {
            if (res?.ok && res.room && res.playerId && res.reconnectToken) {
              this.localEngine = null;
              this.localRoom = null;
              this.isOnline = true;
              this.localPlayerId = res.playerId;
              this.onlineRoom = res.room;
              this.reconnectInfo = { code: res.room.code, playerId: res.playerId, token: res.reconnectToken };
              this.snapBuffer = [];
              this.cachedPlatforms = [];
              this.callbacks.onRoomChange(res.room, res.playerId);
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: res?.error ?? 'ルーム作成に失敗しました。' });
            }
          },
        );
      });
    } catch {
      return { ok: false, error: 'オンラインサーバーに接続できませんでした。' };
    }
  }

  public async joinOnlineRoom(code: string, playerName: string, weaponId: WeaponId): Promise<{ ok: boolean; error?: string }> {
    const clean = sanitizeRoomCode(code);
    if (clean.length < 4) return { ok: false, error: 'ルームコードを入力してください。' };
    try {
      const socket = await this.ensureSocket();
      const cos = this.getPlayerCosmetics(weaponId);
      return await new Promise((resolve) => {
        socket.emit(
          'room:join',
          { code: clean, name: sanitizeName(playerName, 'PLAYER'), weaponId, ...cos },
          (res: { ok: boolean; error?: string; playerId?: string; reconnectToken?: string; room?: RoomState; snapshot?: WorldSnapshot }) => {
            if (res?.ok && res.room && res.playerId && res.reconnectToken) {
              this.localEngine = null;
              this.localRoom = null;
              this.isOnline = true;
              this.localPlayerId = res.playerId;
              this.onlineRoom = res.room;
              this.reconnectInfo = { code: res.room.code, playerId: res.playerId, token: res.reconnectToken };
              this.snapBuffer = [];
              this.cachedPlatforms = [];
              this.callbacks.onRoomChange(res.room, res.playerId);
              if (res.snapshot) this.ingestRemoteSnapshot(res.snapshot);
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: res?.error ?? '参加に失敗しました。' });
            }
          },
        );
      });
    } catch {
      return { ok: false, error: 'オンラインサーバーに接続できませんでした。' };
    }
  }

  private disconnectOnline(): void {
    this.isOnline = false;
    this.onlineRoom = null;
    this.reconnectInfo = null;
    this.snapBuffer = [];
    this.cachedPlatforms = [];
    if (this.socket) {
      this.socket.emit('room:leave');
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.callbacks.onConnectionChange('IDLE', null);
  }

  // ---- Input Collection ----
  private sampleInput(snap: WorldSnapshot | null): FighterInput {
    const inp = createEmptyInput();
    if (!this.inputEnabled || (!this.isOnline && this.paused)) return inp;
    const now = performance.now();

    let mx = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
    if (Math.abs(this.touchInput.moveX) > 0.08) mx = this.touchInput.moveX;
    inp.moveX = mx;

    inp.jump =
      this.keys.has('Space') ||
      this.keys.has('KeyW') ||
      this.keys.has('ArrowUp') ||
      Boolean(this.touchInput.jump) ||
      now < this.touchPulses.jump;
    // Intuitive PC mapping: Left Click = Main Attack / Weapon Swing, Right Click = Grab / Throw
    inp.leftAction = this.mouseRight || Boolean(this.touchInput.leftAction) || now < this.touchPulses.leftAction;
    inp.rightAction = this.mouseLeft || Boolean(this.touchInput.rightAction) || now < this.touchPulses.rightAction;
    inp.ability = this.keys.has('KeyQ') || Boolean(this.touchInput.ability) || now < this.touchPulses.ability;
    inp.modeSwitch = this.keys.has('KeyR') || Boolean(this.touchInput.modeSwitch) || now < this.touchPulses.modeSwitch;
    inp.polarityFlip = this.keys.has('KeyE') || Boolean(this.touchInput.polarityFlip) || now < this.touchPulses.polarityFlip;
    inp.limp = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.touchInput.limp);
    const manualInteract = this.keys.has('KeyF') || Boolean(this.touchInput.interact) || now < this.touchPulses.interact;
    let autoInteract = false;

    if (snap && this.localPlayerId) {
      const me = snap.fighters.find((f) => f.id === this.localPlayerId && f.alive && f.parts.length >= 2);
      if (me) {
        // Avoid auto-catching a weapon the player just intentionally threw
        if (manualInteract && me.heldWeaponType) {
          this.manualThrowSuppressUntil = now + 750;
        }
        if (
          this.settings.autoPickup &&
          !manualInteract &&
          !me.heldWeaponType &&
          me.stunTimer <= 0 &&
          !inp.limp &&
          now >= this.manualThrowSuppressUntil
        ) {
          if (now < this.autoPickupPulseUntil) {
            autoInteract = true;
          } else if (now - this.lastAutoPickupAt >= 420 && this.findNearbyPickupWeapon(snap)) {
            this.lastAutoPickupAt = now;
            this.autoPickupPulseUntil = now + 95;
            autoInteract = true;
          }
        }
      }
    }

    inp.interact = manualInteract || autoInteract;

    // Aim calculation (locked release angle > active drag > auto-aim hold > PC mouse > facing)
    if (this.lockedAimAngle !== null && now < this.lockedAimUntil) {
      inp.aimAngle = this.lockedAimAngle;
    } else if (this.touchAimGesture?.active && !this.touchAimGesture.cancelled) {
      if (this.touchAimGesture.autoAim) {
        const nearest = this.findNearestEnemy(snap);
        inp.aimAngle = nearest ? nearest.angle : this.touchAimGesture.angle;
      } else {
        inp.aimAngle = this.touchAimGesture.angle;
      }
    } else if (this.touchInput.aimActive) {
      inp.aimAngle = this.touchInput.aimAngle;
    } else if (this.mouseScreen.active && snap && this.localPlayerId) {
      const me = snap.fighters.find((f) => f.id === this.localPlayerId && f.alive);
      if (me && me.parts.length >= 2) {
        const wPos = this.renderer.screenToWorld(this.mouseScreen.x, this.mouseScreen.y);
        inp.aimAngle = Math.atan2(wPos.y - me.parts[1].y, wPos.x - me.parts[1].x);
      }
    } else if (Math.abs(mx) > 0.2) {
      inp.aimAngle = mx > 0 ? 0 : Math.PI;
    }

    this.inputSeq += 1;
    inp.seq = this.inputSeq;
    return inp;
  }

  private processEvents(events: GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'ink':
          this.ink.spawnBurst(ev.x, ev.y, ev.vx, ev.vy, ev.color, ev.count, ev.forceColor, ev.size);
          break;
        case 'splat':
          this.ink.addSplat(ev.platformId, ev.lx, ev.ly, ev.r, ev.color);
          break;
        case 'hit':
          this.ink.addHitPop(ev.x, ev.y, ev.intensity, ev.color, ev.word);
          if (this.settings.screenShake && !this.renderer.attractOffset) {
            this.ink.shake = Math.min(18, this.ink.shake + ev.intensity * 6);
          }
          break;
        case 'break':
          this.ink.spawnShards(ev.x, ev.y, ev.w, ev.h, ev.color);
          if (this.settings.screenShake && !this.renderer.attractOffset) {
            this.ink.shake = Math.min(16, this.ink.shake + 7);
          }
          break;
        case 'shock':
          this.ink.addRing(ev.x, ev.y, ev.r, ev.color);
          break;
        case 'trail':
          this.ink.addTrail(ev.x1, ev.y1, ev.x2, ev.y2, ev.width, ev.color, Boolean(ev.fancy));
          break;
        case 'awaken':
          this.ink.triggerAwaken(ev.stage, ev.x ?? 800, ev.y ?? 480, this.settings.reducedFlash);
          break;
        case 'ko':
          if (this.settings.screenShake && !this.renderer.attractOffset) {
            this.ink.shake = Math.min(24, this.ink.shake + 14);
          }
          // Capture highlight moment in replay buffer!
          if (this.replayRing.length > 10) {
            this.savedHighlight = [...this.replayRing];
          }
          break;
        case 'sound':
          if (!this.renderer.attractOffset) {
            this.audio.playSfx(ev.name, ev.volume, ev.pitch);
          }
          break;
        case 'flip':
          this.ink.addRing(ev.x, ev.y, 46, ev.polarity === 'WHITE' ? '#71717A' : '#111113');
          break;
      }
    }
  }

  private pushHud(snap: WorldSnapshot): void {
    const me = this.localPlayerId ? snap.fighters.find((f) => f.id === this.localPlayerId) ?? null : null;
    const room = this.isOnline ? this.onlineRoom : this.localRoom;
    const isSpec = Boolean(room?.players.find((p) => p.id === this.localPlayerId)?.isSpectator);
    this.callbacks.onHudChange({
      phase: snap.phase,
      mode: snap.mode,
      mapId: snap.mapId,
      round: snap.round,
      roundTimer: snap.roundTimer,
      matchTimer: snap.matchTimer,
      suddenDeath: snap.suddenDeath,
      overcolor: snap.overcolor,
      colorLevel: snap.colorLevel,
      colorStage: snap.colorStage,
      activeAnomalies: snap.activeAnomalies,
      teamScoreA: snap.teamScoreA,
      teamScoreB: snap.teamScoreB,
      winPoints: snap.winPoints,
      roundWinnerText: snap.roundWinnerText,
      roundWinnerColor: snap.roundWinnerColor,
      matchWinnerText: snap.matchWinnerText,
      isSpectator: isSpec,
      isOnline: this.isOnline,
      isPaused: this.paused,
      fighters: snap.fighters.map((f) => ({
        id: f.id,
        name: f.name,
        team: f.team,
        color: f.color,
        hp: f.hp,
        maxHp: f.maxHp,
        impact: f.impact,
        alive: f.alive,
        score: f.score,
        isCpu: f.isCpu,
      })),
      local: me
        ? (() => {
            const nearest = this.findNearestEnemy(snap);
            const pickup = this.findNearbyPickupWeapon(snap);
            return {
              id: me.id,
              name: me.name,
              hp: me.hp,
              maxHp: me.maxHp,
              impact: me.impact,
              alive: me.alive,
              polarity: me.polarity,
              polarityCd: me.polarityCd,
              polarityMaxCd: me.polarityMaxCd,
              airJumpsLeft: me.airJumpsLeft,
              heldWeaponType: me.heldWeaponType,
              chosenWeapon: me.chosenWeapon,
              abilityCd: me.abilityCd,
              abilityMaxCd: me.abilityMaxCd,
              abilityActive: me.abilityActive,
              magnetMode: me.magnetMode,
              stoneHeavy: me.stoneHeavy,
              suctionOn: me.suctionOn,
              suctionMode: me.suctionMode,
              suctionActive: me.suctionActive,
              suctionTargetKind: me.suctionTargetKind,
              suctionNormalX: me.suctionNormalX,
              suctionNormalY: me.suctionNormalY,
              suctionGravX: me.suctionGravX,
              suctionGravY: me.suctionGravY,
              suctionCd: me.suctionCd,
              gravActive: Boolean(me.gravActive),
              weightMode: me.weightMode ?? 'NORMAL',
              massScale: me.massScale ?? 1,
              rubberOn: Boolean(me.rubberOn),
              wheelOn: Boolean(me.wheelOn),
              bonelessMode: me.bonelessMode ?? 'SOFT',
              statueActive: Boolean(me.statueActive),
              propellerActive: Boolean(me.propellerActive),
              remoteInverted: Boolean(me.remoteInverted),
              remoteJumpInverted: Boolean(me.remoteJumpInverted),
              frozen: Boolean(me.frozen),
              paintInk: me.paintInk ?? 'GRAY',
              hasErasedPlat: Boolean(me.hasErasedPlat),
              iceSlideMode: Boolean(me.iceSlideMode),
              glued: Boolean(me.glued),
              puppetActive: Boolean(me.puppetActive),
              limp: me.limp,
              stunTimer: me.stunTimer,
              inAttackRange: Boolean(nearest && nearest.dist <= 190),
              inGrabRange: Boolean(nearest && nearest.dist <= 95),
              pickupNearby: Boolean(pickup),
            };
          })()
        : null,
    });
  }

  // ---- Main RAF Loop (Zero React Re-Renders) ----
  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(50, Math.max(0, now - this.lastFrameAt));
    this.lastFrameAt = now;
    const dtSec = rawDt / 1000;

    if (document.hidden && !this.isOnline) {
      return;
    }

    // Highlight replay playback on RESULTS screen
    if (this.playingReplay && this.savedHighlight.length >= 4) {
      const progress = this.replayCursor / (this.savedHighlight.length - 1);
      // Smooth slow-motion during the final 30% of the highlight clip!
      const rate = progress > 0.7 ? 11 : 30;
      this.replayCursor += dtSec * rate;
      if (this.replayCursor >= this.savedHighlight.length) {
        this.replayCursor = 0;
        this.ink.clear();
      }
      const idx = Math.floor(this.replayCursor);
      const nextIdx = Math.min(this.savedHighlight.length - 1, idx + 1);
      const frac = this.replayCursor - idx;
      const frame = interpolateSnapshot(this.savedHighlight[idx], this.savedHighlight[nextIdx], frac);
      this.ink.update(dtSec * (progress > 0.7 ? 0.35 : 1));
      this.renderer.render(frame, this.ink, dtSec, this.localPlayerId, {
        shakeEnabled: false,
        isReplay: true,
        replayProgress: progress,
      });
      return;
    }

    let snapToRender: WorldSnapshot | null = null;
    const inOnlineMatch =
      this.isOnline &&
      this.onlineRoom &&
      (this.onlineRoom.phase === 'PLAYING' || this.onlineRoom.phase === 'ROUND_END');
    const inLocalMatch =
      !this.isOnline &&
      this.localEngine &&
      this.localRoom &&
      (this.localRoom.phase === 'PLAYING' || this.localRoom.phase === 'ROUND_END');

    if (inOnlineMatch) {
      // Send throttled input (~30Hz)
      if (this.socket && this.socket.connected && now - this.lastInputSendAt >= 32) {
        this.lastInputSendAt = now;
        const inp = this.sampleInput(this.lastRenderedSnap);
        this.socket.emit('game:input', inp);
      }

      // Interpolate remote snapshots at renderTime = now - 65ms
      if (this.snapBuffer.length >= 2) {
        const renderTime = now - 65;
        let older = this.snapBuffer[0];
        let newer = this.snapBuffer[this.snapBuffer.length - 1];
        for (let i = 0; i < this.snapBuffer.length - 1; i += 1) {
          if (this.snapBuffer[i].recvAt <= renderTime && this.snapBuffer[i + 1].recvAt >= renderTime) {
            older = this.snapBuffer[i];
            newer = this.snapBuffer[i + 1];
            break;
          }
        }
        const span = Math.max(1, newer.recvAt - older.recvAt);
        const alpha = Math.max(0, Math.min(1, (renderTime - older.recvAt) / span));
        snapToRender = interpolateSnapshot(older.snap, newer.snap, alpha);
      } else if (this.snapBuffer.length === 1) {
        snapToRender = this.snapBuffer[0].snap;
      }
      this.ink.update(dtSec);
    } else if (inLocalMatch && this.localEngine) {
      if (!this.paused) {
        if (this.localPlayerId) {
          this.localEngine.setInput(this.localPlayerId, this.sampleInput(this.lastRenderedSnap));
        }
        this.accumulator += rawDt;
        let steps = 0;
        while (this.accumulator >= FIXED_DT && steps < 4) {
          this.localEngine.step();
          this.accumulator -= FIXED_DT;
          steps += 1;
        }
      }
      const snap = this.localEngine.getSnapshot(true);
      if (snap.round !== this.lastRoundSeen) {
        this.lastRoundSeen = snap.round;
        this.ink.clear();
      }
      this.processEvents(snap.events);
      this.ink.update(dtSec * snap.timeScale);
      snapToRender = snap;

      if (snap.phase === 'RESULTS' && !this.resultsEmitted && this.localRoom) {
        this.resultsEmitted = true;
        this.localRoom.phase = 'RESULTS';
        if (this.replayRing.length > 6) {
          this.savedHighlight = [...this.replayRing];
        }
        this.callbacks.onRoomChange({ ...this.localRoom, players: [...this.localRoom.players] }, this.localPlayerId);
        this.callbacks.onMatchFinished(snap, this.localPlayerId, this.savedHighlight.length >= 4);
      }
    } else {
      // Background attract-mode ragdoll showcase
      this.accumulator += rawDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 3) {
        this.attractEngine.step();
        this.accumulator -= FIXED_DT;
        steps += 1;
      }
      const snap = this.attractEngine.getSnapshot(true);
      if (snap.round !== this.lastRoundSeen) {
        this.lastRoundSeen = snap.round;
        this.ink.clear();
      }
      this.processEvents(snap.events);
      this.ink.update(dtSec);
      snapToRender = snap;
    }

    if (snapToRender) {
      this.lastRenderedSnap = snapToRender;
      this.audio.setColorState(snapToRender.colorLevel, snapToRender.overcolor);

      // Update CSS accent variable smoothly (no React re-render)
      if ((inLocalMatch || inOnlineMatch) && now - this.lastHudAt >= 75) {
        this.lastHudAt = now;
        this.pushHud(snapToRender);
      }

      // Record replay ring buffer at ~30fps during active match
      if ((inLocalMatch || inOnlineMatch) && snapToRender.phase !== 'RESULTS' && now - this.lastReplayAt >= 33) {
        this.lastReplayAt = now;
        this.replayRing.push({ ...snapToRender, events: [] });
        if (this.replayRing.length > REPLAY_MAX_FRAMES) {
          this.replayRing.shift();
        }
      }

      const combatHints = inLocalMatch || inOnlineMatch
        ? this.buildAimPreview(snapToRender)
        : { preview: null, passiveTargetId: null, inAttackRange: false, nearbyPickupWeaponId: null };
      this.renderer.render(snapToRender, this.ink, dtSec, inLocalMatch || inOnlineMatch ? this.localPlayerId : null, {
        shakeEnabled: this.settings.screenShake,
        aimPreview: combatHints.preview,
        passiveTargetId: combatHints.passiveTargetId,
        inAttackRange: combatHints.inAttackRange,
        nearbyPickupWeaponId: combatHints.nearbyPickupWeaponId,
      });
    }
  };

  // ---- DOM Event Listeners ----
  private onResize = () => this.renderer.resize();

  private onKeyDown = (e: KeyboardEvent) => {
    this.unlockAudio();
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Escape') {
      if (this.localEngine || (this.isOnline && this.onlineRoom && (this.onlineRoom.phase === 'PLAYING' || this.onlineRoom.phase === 'ROUND_END'))) {
        e.preventDefault();
        this.callbacks.onTogglePause();
      }
      return;
    }
    if (this.inputEnabled && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreen.x = e.clientX - rect.left;
    this.mouseScreen.y = e.clientY - rect.top;
    this.mouseScreen.active = true;
    this.touchInput.aimActive = false;
  };

  private onMouseDown = (e: MouseEvent) => {
    this.unlockAudio();
    if (!this.inputEnabled) return;
    const target = e.target as HTMLElement | null;
    if (target && target !== this.canvas) return;
    if (e.button === 0) {
      this.mouseLeft = true;
    } else if (e.button === 2) {
      this.mouseRight = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseLeft = false;
    if (e.button === 2) this.mouseRight = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.inputEnabled && e.target === this.canvas) {
      e.preventDefault();
    }
  };

  private onBlur = () => {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
    this.resetTouchState();
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
  }
}

export { WEAPONS_BY_ID };
